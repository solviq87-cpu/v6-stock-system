'use strict';
// SYS42: exercise both shipped pagers with a post-period panel using measured values.
// Single-security conditions only, no overnight backdating and no all-strategy claim.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),os=require('node:os');
const req=require('node:module').createRequire(path.resolve('server.js'));
const {quantHistoryConditions}=req('./src/core/quant-history-conditions');
const {createV6MatchesSnapshotStore:create}=req('./src/core/v6-matches-snapshot');
const {page}=req('./src/server/close-scan-runtime');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),digest=o=>sha(JSON.stringify(o)),read=f=>fs.readFileSync(f);
const xraw=read('../docs/validation/fayo-wb122-real-market-input-20261225.json'),x=JSON.parse(xraw),events=read(process.argv[2]),a=JSON.parse(events),privateCache=process.argv[3];
assert.equal(a.unexpectedBreaks.length,0);assert.equal(a.exDatesInReport,11);
const days=x.tradeDates.slice(x.splitDay),stocks=new Map(),headers=[];
const out={sha:process.env.AUDIT_SHA,node:process.version,scope:'Offline post-period arithmetic on 24 WB122 symbols. Original single-stock conditions 2, 3, 4, 6 with raw archived unadjusted prices and Sina volume plus Sohu percent/turnover. Drop windows spanning supported ex events. Only a pager control. No full market prefilter, qfq, ranking, sector rule, historical real-time clock or original production hits.',
 wb122:sha(xraw),actionSource:'strategy/action-source.json',actionSourceSHA256:sha(events),sources:[],
 n:days.length,reportRows:days.length*x.stocks.length,omittedCorporate:0,evaluated:0,unknownTurnover:0,signals:{2:0,3:0,4:0,6:0},hits:0,withHits:0,empty:0,multiPage:0,
 storePages:0,closePages:0,crossDayCases:0,storeStaleRejected:0,closeStaleRejected:0,closeWrongChannel:0,reboot:0,sameDay:0,nonSixRuleRejected:0,fullStrategyEngineCases:0};
const toN=s=>{assert.match(s,/^[-+]?\d+(?:\.\d+)?%$/);return Number(s.slice(0,-1))};
for(const s of x.stocks){
 const symbol=s.symbol,file=path.join(privateCache,'sohu'+symbol+'.json'),raw=read(file);
 const head=a.receipts.find(h=>h.part==='sohu'&&h.symbol===symbol);assert.equal(sha(raw),head.sha256);headers.push(Date.parse(head.knownAt));
 const [feed]=JSON.parse(new TextDecoder('gb18030').decode(raw));assert.equal(feed.code,'cn_'+symbol);
 const prior=new Map(feed.hq.map(b=>[b[0],b]));
 const seq=s.bars.map((b,i)=>{
  if(i<x.splitDay-20)return null;
  const r=prior.get(b.date);assert.ok(r&&r[0]===x.tradeDates[i]);
  assert.deepEqual([b.open,b.high,b.low,b.close],[r[1],r[6],r[5],r[2]].map(Number));
  const turnover=toN(r[9]),pct=toN(r[4]);assert.ok(turnover>=0&&Number.isFinite(pct));
  return {...b,turnover,pct};
 });
 const ex=new Set(a.events.filter(e=>e.symbol===symbol&&e.independentNonzeroReferenceChange).map(e=>e.day));
 stocks.set(symbol,{seq,ex});out.sources.push({symbol,source:head.source,knownAt:head.knownAt,sha256:head.sha256});
}
function calculate(rows){
 const b=rows.at(-1),previous=rows.at(-2),m=n=>rows.slice(-n).reduce((v,r)=>v+r.close,0)/n;
 const ma5=m(5),ma10=m(10),ma20=m(20),five=rows.slice(-6,-1),t=b.turnover;
 const ratio=five.every(r=>r.turnover>0)?Number((t/(five.reduce((a,b)=>a+b.turnover,0)/5)).toFixed(2)):null;
 const high20=Math.max(...rows.slice(0,20).map(r=>r.high)),pct=b.pct;
 const meanVol=five.reduce((a,b)=>a+b.volume,0)/5;
 const own=[pct>0&&b.volume<previous.volume&&b.close>=ma5*0.995,
    ratio===null?null:(pct>3.1&&pct<7&&ratio>=0.7&&ratio<=1.92&&t>4.5&&t<10),
    ratio===null?null:(ratio>1.4&&t>5&&t<=10&&pct>3&&pct<=5),
    ma5>ma10&&ma10>ma20&&b.close>=high20&&b.volume>meanVol*1.3];
 const check=quantHistoryConditions(rows,pct,t);
 assert.deepEqual(own,[check.shrink,check.moderate,check.expansion,check.breakout]);assert.equal(check.turnoverRatio,ratio);
 if(ratio===null)out.unknownTurnover++;
 return [2,3,4,6].filter((id,i)=>own[i]===true);
}
const lock=fs.mkdtempSync(path.join(os.tmpdir(),'audit-109-days-')),file=path.join(lock,'matches.json');
const key=r=>[r.code,r.price,r.hit.map(h=>Number(h.id))];
const headersAt=Math.max(...headers);assert.ok(headersAt<=Date.now());
function checkAll(s,scan,mode){
 let cursor='',first=null,rows=[],pages=0,id;
 do{
  const r=mode==='store'?s.page({cursor,limit:2}):page(scan,'matches',2,cursor);
  assert.equal(r.ok,true);assert.equal(r.offset,rows.length);assert.equal(r.totalStocks,scan.items.length);assert.equal(r.totalSignals,scan.totalSignals);
  assert.equal(r.liveCertified,false);assert.equal(r.completeForScope,false);
  if(mode==='store'){
   assert.equal(r.coverage.allStrategyEngines,false);assert.equal(r.snapshotDay,null);assert.equal(r.scope,'quant-picks-six-rules');out.storePages++;
  }else{
   assert.equal(r.snapshotDay,scan.day);assert.equal(r.scope,'close-quant-six-rules');assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);out.closePages++;
  }
  if(!pages){first=r.nextCursor;id=r.snapshotId}
  assert.equal(r.snapshotId,id);rows.push(...r.items.map(key));pages++;
  assert.equal(r.hasMore,rows.length<scan.items.length);cursor=r.nextCursor;assert.ok(pages<=14);
 }while(cursor);
 assert.deepEqual(rows,scan.items.map(key));assert.equal(new Set(rows.map(r=>r[0])).size,rows.length);
 return {first,id,pages};
}
let store=create({file}),last=null;const checks=[];
try{
 for(const [ix,day] of days.entries()){
  const i=ix+x.splitDay,items=[];let evaluated=0;
  for(const [code,{seq,ex}] of stocks){
   const rows=seq.slice(i-20,i+1);assert.equal(rows.length,21);
   assert.equal(rows.at(-1).date,day);assert.ok(rows.every(b=>b.volume>0));
   if(rows.slice(1).some(b=>ex.has(b.date))){out.omittedCorporate++;continue;}
   const hit=calculate(rows);evaluated++;out.evaluated++;
   if(!hit.length)continue;
   for(const id of hit)out.signals[id]++;
   const b=rows.at(-1);items.push({code,price:b.close,pct:b.pct,turnover:b.turnover,historyThrough:day,hit:hit.map(id=>({id,text:'offline '+id}))});
  }
  const knownAt=Date.now(),totalSignals=items.reduce((a,b)=>a+b.hit.length,0);
  const scan={day,knownAt,items,totalSignals,snapshotId:digest([day,items]).slice(0,24),counts:{evaluated}};
  const input={items,board:'all',asOf:knownAt,totalScanned:evaluated};
  const pub=store.publish(input);assert.equal(pub.archiveStatus,'saved');
  if(last?.first){
    out.crossDayCases++;
    const sr=store.page({cursor:last.first}),cr=page(scan,'matches',2,last.close);
    assert.equal(sr.status,'snapshot-changed');assert.equal(sr.items,undefined);out.storeStaleRejected++;
    assert.equal(cr.ok,false);assert.equal(cr.items,undefined);out.closeStaleRejected++;
  }
  const p=checkAll(store,scan,'store'),c=checkAll(store,scan,'close');
  out.hits+=items.length;if(items.length)out.withHits++;else out.empty++;
  if(p.first){
    out.multiPage++;assert.ok(c.first);
    assert.equal(page(scan,'quant',2,c.first).ok,false);out.closeWrongChannel++;
    const wrong=store.publish({...input,items:[{...input.items[0],hit:[{id:7,text:'outside six'}]}]});
    assert.equal(wrong.ok,false);assert.equal(store.page().snapshotId,p.id);out.nonSixRuleRejected++;
    const next=store.publish({...input,asOf:Date.now()});assert.equal(next.archiveStatus,'saved');
    assert.equal(store.page({cursor:p.first}).status,'snapshot-changed');out.sameDay++;
    const before=store.page({limit:2});store=create({file});
    assert.equal(store.page({cursor:before.nextCursor}).status,'snapshot-changed');out.reboot++;
    assert.equal(store.page().matchArchiveChecksum,before.matchArchiveChecksum);assert.equal(store.page().archiveStatus,'restored');
    last={first:store.page({limit:2}).nextCursor,close:c.first};
  }else last=null;
  checks.push({day,evaluated,hits:items.length,signals:totalSignals,pages:p.pages,closePages:c.pages,id:scan.snapshotId});
 }
 assert.equal(out.evaluated+out.omittedCorporate,out.reportRows);assert.equal(out.storeStaleRejected,out.closeStaleRejected);
 assert.equal(out.multiPage,out.reboot);assert.equal(out.fullStrategyEngineCases,0);
 out.latestTwo=checks.slice(-2);out.checkDigest=digest(checks);
 console.log(JSON.stringify(out,null,2));
}finally{fs.rmSync(lock,{recursive:true,force:true});}
