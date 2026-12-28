import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {quantUniverse,quantCoverage} from '../src/core/candidate-scan-coverage.js';
import {createV6MatchesSnapshotStore} from '../src/core/v6-matches-snapshot.js';
import {auditP1aRealPayloads,dispatchP1a,P1A_ALL_EXTRACTOR_IDS} from '../public/nova/muse-p1a-closeout.mjs';
import {deriveP1aLiveSupply} from '../public/nova/muse-p1a-live-supply.mjs';
import {fetchP1aPublicSupply,adjudicateP1a116Closure,classifyP1aMissing103,
 P1A_MISSING103_CLASSIFICATION} from '../public/nova/muse-p1a-public-supply.mjs';

// Only the original test data and offline fetch stubs. The archived tests
// themselves run separately, byte for byte, in card_supply_legacy.py.
function fixture(file){
 const text=readFileSync(new URL('../test/muse-12-'+file+'.test.mjs',import.meta.url),'utf8');
 const start=text.indexOf('const D ='),end=text.indexOf("\ntest('");
 assert.ok(start>0&&end>start);
 return Function(text.slice(start,end)+'\nreturn {baseline,fakeFetch,D,NOW};')();
}
const archived=fixture('public-supply103'),closure=fixture('closure116');
const Q='/api/quant-picks',M='/api/v6/matches',S='/api/state';
const day='2026-12-18',at=Date.parse(day+'T14:59:00+08:00'),version='e'.repeat(64);
function scan(hits=1){
 const {counts}=quantUniverse([],at);
 Object.assign(counts,{receivedRows:100,evaluated:100,missingHistory:0,stockSnapshotAt:at-10,
  stockSnapshotVersion:version,expectedListed:100,listedWithoutSource:0,outsideListing:0,rosterHash:'a'.repeat(64)});
 const items=Array.from({length:hits},(_,i)=>({code:String(600000+i),name:'离线样本'+i,price:13,pct:1,totalCap:[29,200,500][i%3]*1e8,floatCap:25e8,quoteAt:at-500,
  quoteSource:'tencent',receivedAt:at-200,tradeDate:day,hitIds:[1],hit:[{id:1,text:'条件一'}]}));
 const c=quantCoverage(counts,counts.evaluated,true,hits);
 const store=createV6MatchesSnapshotStore();
 const saved=store.publish({items,totalScanned:c.evaluated,board:'all',asOf:at,evidence:{scanCoverage:c,hotSectorsReady:true}});
 assert.equal(saved.ok,true);
 const first=store.page({limit:50});
 return {first,store,quant:{ok:true,board:'all',asOf:at,snapshotDay:day,snapshotId:first.snapshotId,
  stockSnapshotVersion:version,stockSnapshotAt:at-10,totalScanned:c.evaluated,scanCoverage:c,
  completeForScope:c.completeForScope,count:hits,items:items.slice(0,50)}};
}

function published(hits=1){
 const {first,quant,store}=scan(hits),table=structuredClone(archived.baseline);
 table[Q]=quant;table[M]=first;
 const row={code:'600000',name:'离线样本',focused:true,price:13,tradeDate:day,quoteAt:at-500,
  quoteSource:'tencent',receivedAt:at-200,priceBasis:'unadjusted'};
 table[S].dashboard={totalStocks:100,rows:[row],counts:{focused:1,candidates:1},snapshotVersion:version,
  observedAt:at-10,snapshotDay:day,candidateDisplay:{snapshotVersion:version,receivedAt:at-10,
   finishedAt:at,observed:100,scored:100,published:1}};
 return {table,store};
}
const ctx={tradeDay:day,role:'edit',now:at+1000};
const record=(id,table,opts=ctx)=>dispatchP1a(id,table,opts);
function audit(routeTable,payloadById={},options=ctx,sourceKind='fetched'){
 const {poolDenominators}=deriveP1aLiveSupply(routeTable,options);
 return auditP1aRealPayloads({routeTable,poolDenominators,payloadById,sourceKind},options);
}
const getPublic=(f,failZt=false)=>fetchP1aPublicSupply({fetchFn:f.fakeFetch({failZt}),
 tradeDay:f.D,code:'600000',now:f.NOW});
const publicIds=['C02','C05','C06','EV13','FN084','R04','R05','REVIEW01','REVIEW02',
 'REVIEW03','REVIEW04','REVIEW05','REVIEW06','REVIEW07'];
const zt=['REVIEW02','REVIEW05','REVIEW06','REVIEW07'];
const shapeOnly=['FN003','FN009'];
const withdrawn=['POOL02','POOL10','POOL11'];

test('POOL02 and POOL11 preserve coverage, distinct hit totals and page length, including an empty publication',()=>{
 for(const n of [0,1,3,62]){
  const {table,store}=published(n),before=structuredClone(table);
  const supply=deriveP1aLiveSupply(table,ctx);
  for(const [id,route,fn] of [['POOL02',Q,'FN003'],['POOL11',M,'FN009']]){
   assert.equal(supply.poolDenominators[id]?.denominator,100,id);
   assert.equal(supply.poolDenominators[id]?.source,route+'.totalScanned=100',id);
   const p=record(id,table),f=record(fn,table);
   assert.equal(p.denominatorSupply?.value,100,id);
   assert.deepEqual(p.conflicts,[],id);assert.equal(p.state,'partial',id);
   assert.equal(f.state,'partial',fn+' '+f.reason);
   assert.deepEqual([f.scanPublication.totalScanned,f.scanPublication.reported,f.scanPublication.returned],
    [100,n,Math.min(n,50)],fn);
   assert.equal(f.scanPublication.snapshotId,table[M].snapshotId);
   assert.equal(f.ok,false);assert.equal(f.formallyAcceptedNew,0);
  }
  assert.deepEqual(table,before);
  if(n===3)assert.deepEqual(table[Q].items.map(r=>[r.totalCap/1e8,r.floatCap/1e8]),[[29,25],[200,25],[500,25]]);
  if(n>50){
   const next=store.page({limit:50,cursor:table[M].nextCursor});
   const f=record('FN009',{[M]:next});
   assert.equal(f.state,'partial');
   assert.deepEqual([f.scanPublication.offset,f.scanPublication.limit,f.scanPublication.returned,
    f.scanPublication.reported],[50,50,12,62]);
  }
 }
});

test('FN003 FN009 and both pool scopes withhold missing, conflicting, expired or revoked receipts independently',()=>{
 const {table}=published(3);
 for(const [route,pool,fn] of [[Q,'POOL02','FN003'],[M,'POOL11','FN009']]){
  const original=table[route];
  for(const [name,patch] of Object.entries({
   absent:{scanCoverage:null},rejected:{ok:false},future:{asOf:ctx.now+1},malformed:{asOf:NaN},
   late:{firstKnownAt:ctx.now+1},expired:{validUntil:ctx.now-1},old:{snapshotDay:'2026-12-17'},
   day:{day:'2026-12-17'},withdrawn:{feed:{quality:{revoked:true}}},
   evaluated:{totalScanned:3},other:{totalStocks:4},badCount:{reportedCount:1},identity:{snapshotId:'1234'},
   access:{sessionRole:'view'},denied:{authenticated:false},
   floatCap:{scanCoverage:{...original.scanCoverage,missingFloatCap:1}},
   research:{scanCoverage:{...original.scanCoverage,baseResearchUntil:at+10,
     quoteUse:'base-research-only',canNotify:false,canTrade:false}},
   row:{items:[{...original.items[0],feed:{quality:{revoked:true}}},...original.items.slice(1)]},
   ...(route===M?{page:{page:4},size:{pageSize:1},rawCoverage:{coverage:{...original.coverage,fullMarketCertified:true}}}:{}),
  })){
   const data={[route]:{...original,...patch}},label=route+' '+name;
   assert.equal(deriveP1aLiveSupply(data,ctx).poolDenominators[pool],undefined,label);
   assert.equal(record(pool,data,{...ctx,poolDenominators:{[pool]:100}}).denominatorSupply,undefined,label);
   const r=record(fn,data);
   assert.notEqual(r.state,'partial',label);
   assert.equal(r.scanPublication,undefined,label);
  }
 }
 const allowed=audit(table);
 for(const id of [...shapeOnly,...withdrawn])assert.ok(allowed.verifiedIds.includes(id),id);
 for(const bad of [{role:'view'},{role:null},{sessionRole:'view'},{sessionRole:null},
  {authenticated:false},{authenticated:0},{fetchedCrossDay:true}]){
  const denied=audit(table,{}, {...ctx,...bad});
  for(const id of [...shapeOnly,...withdrawn])assert.ok(!denied.verifiedIds.includes(id),id);
 }
 for(const kind of ['manual','synthetic','injected'])assert.equal(audit(table,{},ctx,kind).realPayloadVerified,0);
 const mixed=audit(table,{FN003:table[Q],POOL11:{[M]:table[M]}});
 assert.ok(!mixed.verifiedIds.includes('FN003')&&!mixed.verifiedIds.includes('POOL11'));
});

test('POOL10 a dated focused observation is distinct from a missing, rejected, contradictory or unjudged list',()=>{
 const {table}=published();
 for(const patch of [{focused:undefined},{focused:false},{withdrawn:true},{firstKnownAt:ctx.now+1},
  {expiresAt:ctx.now-1},{quoteAt:ctx.now+1,receivedAt:ctx.now+2},
  {tradeDate:'2026-12-17'},{feed:{sourceConflict:true}}]){
  const bad=structuredClone(table);Object.assign(bad[S].dashboard.rows[0],patch);
  const r=record('POOL10',bad);
  assert.equal(r.state,'missing');assert.ok(r.missing.includes('items'));assert.ok(r.missing.includes('count'));
  assert.equal(record('POOL02',bad).denominatorSupply?.value,100);
 }
 const empty=structuredClone(table);
 empty[S].dashboard.rows[0].focused=false;empty[S].dashboard.counts.focused=0;
 assert.equal(record('POOL10',empty).state,'partial');
 delete empty[S].dashboard.candidateDisplay;
 assert.equal(record('POOL10',empty).state,'missing');
});

test('P1A old conditions stay separate from the three source receipts, with all 116 IDs accounted for',async()=>{
 assert.deepEqual(archived.baseline,closure.baseline);
 const historical=classifyP1aMissing103();
 assert.equal(historical.total,103);assert.deepEqual(historical.retiredIds,['FN072']);
 assert.deepEqual(historical.byCategory,{'public-fetch':14,'public-partial':31,'login-backend':31,
  retired:1,'internal-ledger':22,'view-device':4});
 const previous=audit(archived.baseline);
 const legacy=deriveP1aLiveSupply(archived.baseline,ctx);
 for(const id of ['POOL02','POOL11']){
  assert.equal(legacy.poolDenominators[id]?.publicationUnconfirmed,true);
  assert.equal(legacy.denominatorSources.find(x=>x.id===id)?.publicationUnconfirmed,true);
 }
 assert.deepEqual(deriveP1aLiveSupply({[M]:{day,totalStocks:5582}},ctx).poolDenominators,{});
 const ownerOnly=['POOL05','POOL06','POOL07','POOL20','POOL21','POOL22'];
 const separate=[...ownerOnly,...withdrawn];
 assert.deepEqual(previous.items.filter(r=>separate.includes(r.id)&&r.state==='missing').map(r=>r.id).sort(),separate.sort());
 assert.deepEqual(previous.items.filter(r=>r.state==='retired'||r.state==='missing'&&!separate.includes(r.id))
  .map(r=>r.id).sort(),Object.keys(P1A_MISSING103_CLASSIFICATION).sort());
 for(const id of shapeOnly){
  const item=previous.items.find(i=>i.id===id);
  assert.equal(item.state,'partial');assert.equal(item.realPayloadVerified,false);
 }
 const {table}=published();
 for(const scenario of ['empty','full','zt-down']){
  const fail=scenario==='zt-down',empty=scenario==='empty';
  const payload=empty?{}:(await getPublic(archived,fail)).supplyById;
  const ids=empty?[]:publicIds.filter(id=>!(fail&&zt.includes(id)));
  assert.deepEqual(Object.keys(payload).sort(),ids);
  if(!empty){
   const second=await getPublic(closure,fail);
   assert.deepEqual(second.suppliedIds,ids);
   assert.deepEqual(second.errors.map(e=>e.source),fail?['eastmoney-zt-pool']:[]);
   assert.equal(payload.REVIEW01.sampleTotal,5);assert.equal(payload.REVIEW01.upCount,2);
   assert.equal(payload.REVIEW01.downCount,2);assert.match(payload.FN084.source,/cninfo/);
   if(!fail)assert.equal(payload.REVIEW06.claimedTheme,false);
  }
  const old=audit(archived.baseline,payload),now=audit(table,payload);
  const ready=empty?0:fail?3:5,missing=108-ids.length,partial=115-missing-ready;
  assert.deepEqual(old.byState,{retired:1,missing:missing+3,partial:partial-3,...(ready?{ready}:{})});
  assert.deepEqual(now.byState,{retired:1,missing,partial,...(ready?{ready}:{})});
  const original=['FN010','POOL01',...ids].sort();
  assert.deepEqual([...old.verifiedIds].sort(),original);
  assert.deepEqual([...now.verifiedIds].sort(),[...original,...shapeOnly,...withdrawn].sort());
  assert.deepEqual(now.items.filter((r,i)=>r.state!==old.items[i].state).map(r=>r.id).sort(),withdrawn);
  for(const a of [old,now]){
   assert.equal(a.total,116);assert.equal(a.extractorWired,115);
   assert.deepEqual(a.items.map(i=>i.id),P1A_ALL_EXTRACTOR_IDS);
   assert.equal(new Set(a.items.map(i=>i.id)).size,116);assert.deepEqual(a.retired,['FN072']);
   assert.equal(a.realPayloadVerified+a.realPayloadUnverified,116);
   assert.ok(a.items.every(i=>!i.formallyAcceptedNew&&!i.signoffDelta&&i.acceptance==='not-formally-accepted'));
   const c=adjudicateP1a116Closure(a,payload);
   const complete=empty?[]:fail?['C02','FN084','REVIEW01']:['C02','FN084','REVIEW01','REVIEW07'];
   assert.deepEqual(c.completeIds.sort(),complete);
   assert.equal(c.byVerdict['last-step'],a.realPayloadVerified-complete.length);
   assert.equal(c.byVerdict['external-blocked'],57);
   assert.equal(c.byVerdict.incomplete,116-58-a.realPayloadVerified);
   assert.equal(c.byVerdict.retired,1);assert.deepEqual(c.retiredIds,['FN072']);
   assert.equal(c.formallyAcceptedNew,0);assert.equal(c.signoffDelta,0);
   assert.ok(c.verdicts.every(v=>v.verdict==='complete'||v.lacking));
  }
 }
});
