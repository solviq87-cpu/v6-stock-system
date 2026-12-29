'use strict';
// Isolated synthetic responses and an isolated clock. No supplier requests,
// production files, changes to access or notifications.
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),crypto=require('node:crypto');
const {freezeResearchEvidenceBundle}=require('../src/core/research-evidence-bundle');
const {attachLimits,files}=require('../src/selection/limit-input');
const {evaluateRelay}=require('../src/selection/relay');
const {presealPool}=require('../src/core/limit-pool-observation');
const {fixture,day,compact,stamp,now,receivedAt,codes}=require('./fixtures/personal-relay.cjs');
const hash=raw=>crypto.createHash('sha256').update(raw).digest('hex');
const url='https://push2ex.eastmoney.com/getTopicZTPool?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt&Pageindex=0&pagesize=10000&sort=fbt%3Aasc&date='+compact;
function isolate(t){
  t.mock.timers.enable({apis:['Date'],now});
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'rank-limit-'));
  t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
  return root;
}
function source(){
  const {ztPool,...state}=fixture(),pool=ztPool.map(z=>({
    c:z.code,n:z.name,p:11000,zdp:z.pct,lbc:z.limitUpCount,zttj:{days:z.limitUpCount+2},
    hs:z.turnover,hybk:z.sector,fbt:95000,amount:z.amount,fund:z.sealAmount,zbc:z.breakCount,
    ltsz:z.floatCap,tshare:z.mktCap
  }));
  return {state:{day,breadth:state.breadth,klines:state.klines,stocks:[]},
    json:{rc:0,data:{qdate:+compact,tc:pool.length,pool}}};
}
function capture(root,json,mutate=()=>{},symbol=codes[0]){
  const raw=Buffer.from(JSON.stringify(json)),sha256=hash(raw),dir=path.join(root,files[1]);
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const file=path.join(dir,sha256+'.json');
  fs.writeFileSync(file,raw,{mode:0o600});
  const ref={source:'eastmoney:sealed',url,sha256,receivedAt,byteLength:raw.length};
  const symbols=json.data.pool.map(r=>r.c);
  const sealed={tradeDate:day,symbols,complete:true,retrievedAt:receivedAt,originalReceiptDeclared:true,
    fetchedCount:symbols.length,totalCount:symbols.length};
  const context={source:'eastmoney',status:'observed-unverified',tradeDate:day,retrievedAt:receivedAt+100,
    sentiment:{tradeDate:day,complete:true,status:'descriptive-unverified',sealed}};
  mutate(ref,context);
  const b=freezeResearchEvidenceBundle(path.join(root,files[0]),{
    symbol,provider:'tencent',priceBasis:'unadjusted',decisionAt:now-100,observationHash:'a'.repeat(64),
    trigger:'manual-research',sourceRefs:[ref],marketContext:context
  });
  return {file,b};
}

test('private raw pool and authoritative receipts recover the exact original limit and relay rows',t=>{
  const root=isolate(t),{state,json}=source(),before=structuredClone(state);
  const {b}=capture(root,json);
  const next=attachLimits(state,root,now);
  assert.notStrictEqual(next,state);
  assert.deepEqual(state,before);
  assert.equal(next.ztPoolFetchedAt,receivedAt);
  assert.equal(next.ztPoolSourceStatus.evidenceHash,b.hash);
  assert.equal(next.ztObservationOnly,true);
  assert.equal(next.ztDay,compact);
  const [row]=next.ztPool;
  assert.equal(row.price,11);assert.equal(row.limitUpCount,1);assert.equal(row.streak,3);
  assert.equal(row.totalCap,29e8);assert.equal(row.floatCap,26e8);
  assert.equal(row.verifiedLive,false);assert.equal(row.canTrade,false);
  assert.equal(row.canRecommend,false);assert.equal(row.canNotify,false);
  assert.equal(row.quoteAt,undefined);
  assert.equal(presealPool(next,day,now).seals.get(row.code),stamp('09:50'));
  const pools=evaluateRelay(next,now);
  assert.equal(pools.limits.items.length,8);
  assert.equal(pools.limits.receipt.wholeMarketCertified,false);
  assert.deepEqual(pools['relay-first'].items.map(r=>r.code),[codes[0],codes[3],codes[4]]);
  assert.deepEqual(pools['relay-next'].items.map(r=>r.code),[codes[1],codes[2],codes[5],codes[7]]);
  assert.strictEqual(attachLimits({...state,ztPoolFetchedAt:now-1},root,now).ztPool,undefined);
});

test('old snapshot flags are not supplier evidence and stale data cannot become a close receipt',t=>{
  const root=isolate(t),{state,json}=source();
  fs.writeFileSync(path.join(root,'ztPool_snapshot.json'),JSON.stringify(fixture()),{mode:0o600});
  assert.strictEqual(attachLimits(state,root,now),state);
  capture(root,json,(ref,c)=>{ref.receivedAt=c.sentiment.sealed.retrievedAt=stamp('14:59');});
  assert.strictEqual(attachLimits(state,root,now),state);
  assert.strictEqual(attachLimits(state,root,now+86400000),state);
});

test('raw bytes, original URL, pool date, cardinality and per-member clocks are indivisible',t=>{
  const root=isolate(t);
  const cases=[
    x=>x.rc=1,x=>x.data.qdate=20261224,x=>x.data.tc++,x=>x.data.pool[0].c=x.data.pool[1].c,
    x=>x.data.pool[0].fbt=151005,x=>x.data.pool[0].synthetic=true,x=>x.data.pool[1].receivedAt=now+1,
    x=>x.data.pool[2].sourceConflict=true,x=>x.data.pool[3].retracted=true
  ];
  for(const [i,mutate] of cases.entries()){
    const dir=path.join(root,'case'+i),{state,json}=source();
    mutate(json);
    capture(dir,json);
    assert.strictEqual(attachLimits(state,dir,now),state,mutate.toString());
  }
  for(const [i,mutate] of [
    r=>r.url=r.url.replace('eastmoney.com','invalid.local'),r=>r.receivedAt++,
    (r,c)=>c.sentiment.sealed.symbols.reverse(),(r,c)=>c.sentiment.complete=false
  ].entries()){
    const dir=path.join(root,'receipt'+i),{state,json}=source();
    capture(dir,json,mutate);
    assert.strictEqual(attachLimits(state,dir,now),state,mutate.toString());
  }
});

test('tampering, public permissions, symlinks and two contradictory simultaneous captures are refused',t=>{
  const root=isolate(t),{state,json}=source();
  const {file}=capture(root,json);
  const original=fs.readFileSync(file);
  fs.chmodSync(file,0o644);
  assert.strictEqual(attachLimits(state,root,now),state);
  fs.chmodSync(file,0o600);
  fs.writeFileSync(file,Buffer.from(original.toString().replace('11000','10000')));
  assert.strictEqual(attachLimits(state,root,now),state);
  fs.writeFileSync(file,original);
  fs.renameSync(file,file+'.old');
  fs.symlinkSync(file+'.old',file);
  assert.strictEqual(attachLimits(state,root,now),state);
  fs.unlinkSync(file);fs.renameSync(file+'.old',file);
  json.data.pool[0].lbc++;
  capture(root,json,undefined,codes[1]);
  assert.strictEqual(attachLimits(state,root,now),state);
});

function crossSection(count=200){
  const stocksAt=stamp('14:50'),codes=Array.from({length:count},(_,i)=>String(600100+i));
  const stocks=codes.map((code,i)=>({code,name:'隔离测试'+i,quoteSource:'tencent',priceBasis:'unadjusted',canTrade:true,
    quoteAt:stocksAt-1000,receivedAt:stocksAt,tradeDate:day,pct:i%4===0?0:i%4===1?-2:2,preClose:10,
    price:i%4===0?10:i%4===1?9.8:10.2,volume:100,volumeUnit:'shares'}));
  const roster={identity:{verifiedMembership:true},sha256:'a'.repeat(64),codes:new Set(codes),
    boards:new Map(codes.map((code,i)=>[code,i%2?'甲':'乙'])),day,counts:{甲:count/2,乙:count/2},receivedAt:stocksAt-8000};
  const version=require('../src/server/market-snapshot-runtime').snapshotVersionOf({at:stocksAt,rows:stocks});
  const marketAcquisition={captureSession:{status:'continuous'},canTrade:false,canNotify:false,fullMarketCertified:false,
    snapshotVersion:version,stockSnapshotAt:stocksAt,startedAt:stocksAt-3000,publishedAt:stocksAt,rosterSha256:roster.sha256,
    listings:{day,receivedAt:roster.receivedAt,expected:count,covered:count,missing:0}};
  return {day,stocks,stocksAt,stocksVersion:version,roster,marketAcquisition};
}

test('market width uses the original denominator and 15 s clock; aged rows are dated close context only',t=>{
  const root=isolate(t);
  const {measureBreadth}=require('../src/selection/limit-input');
  const s=crossSection(),at=s.stocksAt;
  const live=measureBreadth(s,at);
  assert.ok(live);assert.equal(live.upRatio,67);assert.equal(live.avg,.5);assert.equal(live.med,2);
  assert.equal(live.up,100);assert.equal(live.down,50);assert.equal(live.n,200);
  assert.equal(live.decisionEligible,true);assert.equal(live.verifiedLive,false);
  assert.equal(measureBreadth(crossSection(100),at),null);
  const recovered={...s,marketAcquisition:null};
  assert.equal(measureBreadth(recovered,at+14000,live).decisionEligible,true);
  assert.equal(measureBreadth(recovered,at+14001,live),null);
  const dated=measureBreadth(recovered,now,live);
  assert.equal(dated.at,at-1000);assert.equal(dated.decisionEligible,false);
  for(const change of [
    r=>r.avg++,r=>r.upRatio--,r=>r.n--,r=>r.at++,r=>r.breadthQuality.decisionEligible=false,
    r=>r.breadthQuality.byDirection.flat--,r=>r.breadthQuality.snapshotVersion='b'.repeat(64),
    r=>r.breadthQuality.boardCoverage.甲.observed--,r=>r.breadthQuality.coverage=0.7]){
    const bad=structuredClone(live);change(bad);
    assert.equal(measureBreadth(recovered,now,bad),null,change.toString());
  }
  fs.writeFileSync(path.join(root,'breadth.json'),JSON.stringify({[day]:live}),{mode:0o600});
  // A caller-defined verifiedMembership switch never passes the production WeakMap witness.
  assert.strictEqual(attachLimits(recovered,root,now),recovered);
  s.stocks[0].pct=70;
  assert.equal(measureBreadth(s,at),null);
});
