'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),
 path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
const {fetchEastmoneyCurrentBoards}=require('../src/core/eastmoney-current-board-members');
const {readPublicSectorResearch,capturePublicSectorResearch}=require('../src/core/public-sector-research');
const {mergeLimitReviewPools}=require('../src/core/limit-review-pool');
const {sectorSessionLinkage}=require('../src/core/sector-session-linkage');
const day='2026-11-26',now=Date.parse(day+'T10:30:00+08:00'),before=now-86400000;
const codes=['600001','600002','600003','600004'],boards=[{category:'industry',code:'BK1034'},{category:'concept',code:'BK1234'}];
const wrap=data=>({raw:JSON.stringify({rc:0,data})});
const page=diff=>wrap({total:diff.length,diff});
let archive;
test.before(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-1151-sectors-'));
 try{
  // The same adapters, raw-byte receipts, membership fingerprints and disk
  // reader as the authenticated archive. Only transport is in-memory.
  const fetchBoards=(options,deps)=>fetchEastmoneyCurrentBoards(options,{...deps,requestJson:async target=>{
   const u=new URL(target),query=u.searchParams.get('fs');
   if(u.pathname.includes('daykline'))return wrap({code:u.searchParams.get('secid').slice(3),market:90,
    klines:[day+',0,1,2,3,-3,0,0,0,0,0,0,0,0,0']});
   if(query.startsWith('b:'))return page((query.includes('1034')?codes.slice(0,3):codes.slice(2)).map(f12=>({f12,f13:1})));
   const industry=query.includes('t:2');
   return page([{f12:industry?'BK1034':'BK1234',f14:industry?'行业样本':'概念样本',f3:industry?2:-1,
     f62:150,f6:5000,f124:(now-2000)/1000}]);
  }});
  await capturePublicSectorResearch(root,{boards},{fetchBoards,now:now-500});
  archive=readPublicSectorResearch(root,{now});
  assert.equal(archive.current.dailyHistoryAdmission.eligible,true);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
function state(){
 const stocks=codes.map((code,i)=>({code,tradeDate:day,price:10+i,pct:[10,-1,0,-4][i],
  quoteSource:'eastmoney',priceBasis:'unadjusted',quoteAt:now-400,receivedAt:now-300}));
 const idxRt={at:now-150,items:[['1.000001','上证',1],['0.399001','深成',0],
  ['0.399006','创业板',-1],['1.000688','科创50',2]].map(([code,name,pct])=>({code,name,price:3000,
   quoteSource:'tencent-index',quoteMode:'index-observation',quoteAt:now-450,receivedAt:now-350,pct,tradeDate:day}))};
 const receivedAt=now-100,eastmoneyRows=[{code:codes[0],src:'em',name:'样本甲',tradeDate:day,sourceTradeDate:day,receivedAt}];
 const {rows,meta}=mergeLimitReviewPools({eastmoneyRows,tradeDate:day,
  eastmoneyMeta:{receivedAt,totalCount:1,providerComplete:true},cls:null});
 return {stocks,stocksAt:now-200,stocksVersion:'a'.repeat(64),idxRt,
  ztDay:'20261126',ztReviewPool:rows,ztReviewPoolMeta:meta,ztPoolFetchOk:true,ztPoolFetchedAt:receivedAt,
  ztPoolSourceStatus:{status:'ready',requestedTradeDate:day,sourceTradeDate:day,receivedAt}};
}
test('MD25 one stored industry and an overlapping concept use distinct complete denominators and four identities',()=>{
 const s=state(),before=structuredClone({s,archive}),r=sectorSessionLinkage(archive,s,now);
 assert.equal(r.status,'observed',r.reason);
 assert.deepEqual(r.boards.map(b=>[b.category,b.memberCount,b.quotedCount,b.sectorAvgPct,b.limitUpCount,b.limitUpRatePct]),
  [['concept',2,2,-2,0,0],['industry',3,3,3,1,100/3]]);
 assert.equal(r.boards[1].reportedPct,2);assert.equal(r.boards[1].breadthPct,100/3);
 assert.deepEqual(r.boards[1].comparisons.map(c=>c.direction),['same','flat','opposite','same']);
 assert.equal(r.limitPoolCount,1);assert.equal(r.limitReceiptAt,s.ztPoolFetchedAt);
 for(const k of ['canTrain','canNotify','canTrade','verifiedLive','weightsChanged','rankingModified','fullMarketCertified'])assert.equal(r[k],false);
 assert.deepEqual({s,archive},before);
});
test('MD25 no linked result for mixed days, conflicting identity, revised members or partial provider counts',()=>{
 for(const change of [
   a=>a.current.boards[0].members.reverse(),a=>a.current.boards[0].members[0]='600099',
   a=>a.current.boards[0].membersObservedAt=before,a=>a.current.boards[0].quoteAt=before,
   a=>a.current.boards[0].provenance.membership.declaredTotal++,a=>a.current.snapshotHash=null,
   a=>a.current.recordedAt=now+1,a=>a.current.dailyHistoryAdmission.eligible=false,
   a=>a.current.boards[0].revoked=true,a=>a.rawRefs=[],a=>a.selection.reverse(),
   a=>a.rawRefs.find(r=>r.kind==='members').code='BK1235',
   a=>a.rawRefs.find(r=>r.kind==='catalogue').code='other',a=>a.canTrade=true,
   (a,s)=>s.ztReviewPoolMeta.withdrawn=true,
   (a,s)=>s.stocksAt=before,(a,s)=>s.stocksVersion=null,(a,s)=>s.idxRt.items.pop(),
   (a,s)=>s.idxRt.items[0].code='000001',(a,s)=>s.idxRt.items[0].name='平安银行',
   (a,s)=>s.idxRt.items[0].quoteAt=before,(a,s)=>s.idxRt.items[1].receivedAt=now+1,
   (a,s)=>s.idxRt.items[2].quoteSource='tencent',(a,s)=>s.idxRt.items[2].quoteSourceConflict=true,
   (a,s)=>s.ztDay='20261125',(a,s)=>s.ztPoolFetchOk=false,(a,s)=>s.ztPoolSourceStatus.receivedAt--,
   (a,s)=>s.ztReviewPool[0].tradeDate='2026-11-25',(a,s)=>s.ztReviewPool[0].currentSourceConfirmed=false,
   (a,s)=>s.ztReviewPool[0].src='derive',(a,s)=>s.ztReviewPool[0].receivedAt++,
   (a,s)=>s.ztReviewPoolMeta.sources[0].totalCount++,(a,s)=>s.ztReviewPoolMeta.sources[0].providerComplete=false,
   (a,s)=>s.ztReviewPoolMeta.sources[0].status='retained'
 ]){
  const a=structuredClone(archive),s=state();change(a,s);
  const r=sectorSessionLinkage(a,s,now);
  assert.equal(r.status,'unknown',change.toString());assert.deepEqual(r.boards,[]);
 }
 assert.equal(sectorSessionLinkage(archive,state(),now+86400000).status,'unknown');
});
test('MD25 a rejected member never creates a false zero or spills into an unrelated board',()=>{
 for(const change of [s=>s.stocks.shift(),s=>s.stocks.push({...s.stocks[0]}),s=>s.stocks[0].quoteAt=before,
    s=>s.stocks[0].pct=null,s=>s.stocks[0].suspended=true,s=>s.stocks[0].quality={withdrawn:true},
    s=>s.stocks[0].symbol='600888',s=>s.stocks[0].stockSnapshotVersion='f'.repeat(64)]){
  const s=state();change(s);const r=sectorSessionLinkage(archive,s,now);
  assert.equal(r.status,'partial',change.toString());assert.equal(r.boards[1].quotedCount,2);
  assert.equal(r.boards[1].limitUpCount,undefined);assert.equal(r.boards[1].sectorAvgPct,undefined);
  assert.equal(r.boards[0].status,'observed');assert.equal(r.boards[0].limitUpRatePct,0);
 }
});
const file=require.resolve('../server.js'),realRequire=createRequire(file),source=fs.readFileSync(file,'utf8');
async function readRoute({revoke=false}={}){
 const p='/api/research/public-sectors',a=source.indexOf("  if(p==='/api/research/public-sectors'){");
 const block=source.slice(a,source.indexOf('\n  }',a)+4);
 const result={calls:0};let allowed=true;
 await vm.runInNewContext('(async()=>{'+block+'\n})()',{p,req:{method:'GET'},body:'',Buffer,
  S:state(),Date:class extends Date{static now(){return now;}},u:new URL('http://localhost'+p),
  res:{writeHead(status,headers){Object.assign(result,{status,headers});},end(raw){result.body=JSON.parse(raw);}},
  isEditorReq:()=>allowed,requireEditor:()=>true,stockObservationOptions:()=>({}),
  require:path=>path==='./src/server/stock-observation-job'?{runStockObservationJob:async(input,options)=>{
   result.calls++;assert.equal(options.action,'read-public-sectors');if(revoke)allowed=false;
   return {ok:true,result:archive};
  }}:realRequire(path)});
 return result;
}
test('MD25 original editor route joins only the requested read and withholds both receipts upon revocation',async()=>{
 const {status,body,calls,headers}=await readRoute();
 assert.equal(status,200);assert.equal(calls,1);assert.equal(headers['Cache-Control'],'private, no-store');
 assert.equal(body.sessionLinkage.status,'observed');assert.equal(body.sessionLinkage.sectorSnapshotHash,body.result.current.snapshotHash);
 const denied=await readRoute({revoke:true});assert.equal(denied.status,403);
 assert.equal(denied.body.sessionLinkage,undefined);assert.equal(denied.body.result,undefined);
});
test('MD25 research page checks the original membership, ratios, index clocks and direction before display',async()=>{
 const {sectorSessionSummary}=await import('../public/nova/research.js');
 const {body}=await readRoute();
 assert.equal(sectorSessionSummary(body,now).status,'observed');
 assert.equal(sectorSessionSummary({result:body.result},now),null);
 for(const change of [r=>r.sectorSnapshotHash='b'.repeat(64),r=>r.boards[1].limitUpRatePct=0,
   r=>r.boards[0].sectorAvgPct=100,r=>r.boards[0].memberSetHash='f'.repeat(64),
   r=>r.boards[0].comparisons[1].direction='same',r=>r.boards[0].quotedCount=0,
   r=>r.indices[0].quoteAt=before,r=>r.indices[0].name='平安银行',r=>r.indices[2].receivedAt=now+1,
   r=>r.indices.reverse(),r=>r.asOf=now+1,r=>r.canTrade=true,r=>r.boards[1].upCount++,
   r=>r.boards[0].lastReceiptAt=r.boards[0].firstQuoteAt-1]){
  const changed=structuredClone(body);change(changed.sessionLinkage);
  assert.equal(sectorSessionSummary(changed,now).status,'unknown',change.toString());
 }
});
test('MD25 original index cutoff remains bounded in-session and a later historical read preserves its common clock',async()=>{
 const {sectorSessionSummary}=await import('../public/nova/research.js');
 const inspect=(s,at=now)=>({result:archive,sessionLinkage:sectorSessionLinkage(archive,s,at)});
 const off=Date.parse(day+'T16:00:00+08:00'),s=state();
 assert.equal(sectorSessionSummary(inspect(s,off),off).status,'observed');
 assert.equal(sectorSessionSummary(inspect(s),now+15000).status,'unknown');
 const r=state();r.idxRt.items[0].quoteAt=now-15000;
 assert.equal(inspect(r).sessionLinkage.status,'observed');
 r.idxRt.items[0].quoteAt--;
 assert.equal(inspect(r).sessionLinkage.status,'unknown');
 for(const row of s.idxRt.items){row.quoteAt-=3600000;row.receivedAt-=3600000;}
 s.idxRt.at-=3600000;
 assert.equal(inspect(s,off).sessionLinkage.status,'unknown');
});
test('MD25 original withdrawals and contradictory batches cannot be dropped during a same-day projection',async()=>{
 const {sectorSessionSummary}=await import('../public/nova/research.js');
 for(const mutate of [
  (a,s)=>s.idxRt.items[1].expiresAt=now-20,
  (a,s)=>{s.idxRt.items[0].batchId='1';s.idxRt.items[2].batchId='2';},
  (a,s)=>s.ztReviewPoolMeta.currentSourceConfirmed=false,
  (a,s)=>s.ztReviewPool[0].recordStatus='held-source-observation',
  (a,s)=>s.ztReviewPool[0].heldSources=['eastmoney'],
  (a,s)=>s.ztReviewPool[0].researchEvidence={source:'em',tradeDate:day,receivedAt:now+1},
  (a,s)=>s.ztReviewPool[0].factEvidence={kind:'provider-limit-up-pool-record',tradeDate:day,source:'cls',observedAt:now-100},
  (a,s)=>{s.ztReviewPoolMeta.batchId='old';s.ztReviewPoolMeta.sources[0].batchId='new';},
  a=>a.current.boards[0].provenance.membership.revoked=true,
  a=>a.current.sectorCurrent.sectors[0].members[0]='600090',
  a=>a.rawRefs.find(r=>r.kind==='members').withdrawn=true
 ]){
  const a=structuredClone(archive),s=state();mutate(a,s);
  const linked=sectorSessionLinkage(a,s,now);
  assert.equal(linked.status,'unknown',mutate.toString());
  assert.equal(sectorSessionSummary({sessionLinkage:linked,result:a},now).status,'unknown');
 }
 const s=state();s.stocks[0].validUntil=now-5;
 const mixed=sectorSessionLinkage(archive,s,now);
 assert.deepEqual(mixed.boards.map(b=>b.status),['observed','unknown']);
});
test('MD25 link the original catalogue CNY estimate separately from a daily history, including zero and omitted observations',async()=>{
 const {sectorSessionSummary}=await import('../public/nova/research.js');
 const s=state(),row=s.ztReviewPool[0];
 row.factEvidence={kind:'provider-limit-up-pool-record',tradeDate:day,source:row.src,observedAt:row.receivedAt};
 row.researchEvidence={source:row.src,tradeDate:day,receivedAt:row.receivedAt};
 for(const value of [0,-150,null]){
  const a=structuredClone(archive),b=a.current.boards[0];
  b.mainNetInflow=a.current.sectorCurrent.sectors[0].mainNetInflow=value;
  const linked=sectorSessionLinkage(a,s,now),r=sectorSessionSummary({result:a,sessionLinkage:linked},now);
  assert.equal(r.status,'observed');
  assert.equal(r.boards[0].catalogueFunds?.mainNetInflow??null,value);
  if(value!=null)assert.deepEqual(r.boards[0].catalogueFunds.rawHashes,b.provenance.catalogueRawHashes);
 }
 for(const edit of [v=>v.result.current.withdrawn=true,v=>v.result.current.requestedDate='2026-11-25',
   v=>v.result.current.boards[0].withdrawn=true,v=>v.sessionLinkage.indices[0].expiresAt=now-1,
   v=>v.sessionLinkage.indices[0].quoteAt-=3600000,v=>v.sessionLinkage.boards[0].catalogueFunds.mainNetInflow=0]){
  const value=structuredClone({result:archive,sessionLinkage:sectorSessionLinkage(archive,s,now)});
  edit(value);assert.equal(sectorSessionSummary(value,now).status,'unknown',edit.toString());
 }
});
