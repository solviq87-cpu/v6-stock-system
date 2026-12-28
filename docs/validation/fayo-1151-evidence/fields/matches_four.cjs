'use strict';
// #168 SYS42. From V6_BO with Node22. Original producers in a private,
// synthetic fixture only. This checks archive coverage, not trading scope.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const {experimentInput,day,last,symbol,dates,at}=req('./tests/helpers/native-experiment-fixture.cjs');
const S=req('./src/core/research-workspace-store');
const {runUnifiedStrategyProject}=req('./src/core/unified-strategy-project');
const {readStrategyMatches}=req('./src/core/strategy-match-history');
const {createV6MatchesSnapshotStore}=req('./src/core/v6-matches-snapshot');
const {createHistoryReader}=req('./src/server/strategy-matches-read');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'sys42-four-'));
const roots={historyRoot:path.join(root,'history'),dailyRoot:path.join(root,'picks'),
 workspaceRoot:path.join(root,'workspace'),signalRoot:path.join(root,'signals'),displayFile:path.join(root,'latest.json')};
function evaluate(){
 const {history,options,bars}=experimentInput(roots.workspaceRoot);
 bars.forEach((b,i)=>{
  const close=10+i*.02+(i%2?-.06:.06);
  Object.assign(b,{open:close-.02,close,low:close-.2,high:close+.02,volume:i%2?10000:15000});
 });
 bars[69].quoteAt=at(last);
 for(const date of [day,last]){
  const initial=options.snapshots[symbol+'/'+day];
  const snap=options.snapshots[symbol+'/'+date];
  Object.assign(snap,{mainInflow:1e8,sectorInfo:{secZT:8,streak:4,leaderPct:7},floatCap:initial.floatCap,
   fourteenEvidence:{...structuredClone(initial.fourteenEvidence),date,knownAt:at(date)}});
 }
 options.pythonEvidence=Object.fromEntries(dates.map(date=>[symbol+'/'+date,{
  symbol,date,observedThrough:date,evaluatorVersion:'python-native/isolated-v1',provenance:'python-runtime:isolated-fixture',
  rounds:[1,2,3].map(round=>({round,observedThrough:date,verdict:[day,last].includes(date)?'pass':'fail',reason:'第'+round+'轮原判断'}))
 }]));
 const original=runUnifiedStrategyProject(history,{snapshots:options.snapshots,pythonEvidence:options.pythonEvidence});
 const registered=runUnifiedStrategyProject(history,options);
 return {original,registered};
}
const failures=[];
const writer=createV6MatchesSnapshotStore({file:roots.displayFile,historyRoot:roots.historyRoot,onError:e=>failures.push(e)});
function publish(date,n=250,delta=0){
 const asOf=at(date,'10:15:00')+delta;
 const {counts}=req('./src/core/candidate-scan-coverage').quantUniverse([],asOf);
 Object.assign(counts,{receivedRows:n,evaluated:n,stockSnapshotAt:asOf,stockSnapshotVersion:'a'.repeat(64)});
 const stocks=Array.from({length:n},(_,i)=>({
  code:['60','00','30','68'][i%4]+String(i).padStart(4,'0'),name:'受控样本'+i,
  sector:'受控行业'+i%7,price:10,pct:1,quoteAt:asOf-112,receivedAt:asOf-81,quoteSource:'tencent',
  priceBasis:'unadjusted',riskLevel:'仅研究观察',blocked:i%13===0,
  hit:Array.from({length:i===0?6:1},(_,j)=>({id:String(1+(i+j)%6),text:'受控原条件'+(1+(i+j)%6)}))
 }));
 const saved=writer.publish({items:stocks,asOf,totalScanned:n,board:'all',persist:true,
   evidence:{hotSectorsReady:true,scanCoverage:counts}});
 assert.equal(saved.ok,true);assert.deepEqual(failures,[]);
 const bucket=S.readEvents(path.join(roots.historyRoot,date)).at(-1);
 return {items:stocks,at:asOf,reference:bucket.data.checksum};
}
const read=createHistoryReader({run:async p=>({ok:true,result:readStrategyMatches(p.options)})});
const control='isolated-test-research';
const next=(d,cursor,credential=control)=>{
 const q=new URLSearchParams({scope:'strategies',day:d,limit:'50'});
 if(cursor)q.set('cursor',cursor);
 return read(q,{roots,credential,connected:()=>true});
};
async function main(){
 const {appendStrategyPage}=await import(require('node:url').pathToFileURL(path.resolve('public/nova/strategy-match-history.mjs')));
 const {original,registered}=evaluate();
 const source=new Map([day,last].map(d=>[d,[publish(d)]]));
 const expected=new Map(),versions=new Set();
 for(const d of [day,last]){
  const primary=original.native.signals.filter(s=>s.date===d && s.verdict==='pass');
  const secondary=original.native.subStrategyDetails.find(s=>s.date===d).subStrategies.filter(s=>s.verdict==='pass');
  assert.deepEqual(primary.map(s=>s.system),['fourteen','bazi','gpt','python']);
  assert.equal(secondary.length,5);
  expected.set(d,new Map([...primary.map(s=>[s.system,s.evaluatorVersion]),
   ...secondary.map(s=>[s.strategyId||s.identity,original.strategyRegistry.packVersion])]));
 }
 const answer=[];
 async function check(d){
  const wanted=new Map(expected.get(d)),raws=new Map(),raw=source.get(d);
  for(const batch of raw)for(const r of batch.items)for(const c of r.hit)
    raws.set([r.code,batch.reference,'quant-six/'+c.id].join('/'),{r,c,batch});
  const count=raws.size+9;
  let view,pages=0;
  do{
   const page=await next(d,view?.cursor);
   assert.equal(page.totalStocks,250);
   assert.equal(page.totalSignals,count);
   assert.equal(page.incompleteSignals,9);
   view=appendStrategyPage(view,page,d);
   pages++;
  }while(view.cursor);
  assert.equal(pages,5);assert.equal(view.ids.size,count);
  assert.equal(new Set(view.rows.map(r=>r.code)).size,250);
  const proof=original.native.details.find(v=>v.date===d).results;
  for(const item of view.rows){
   for(const signal of item.signals){
    const s=signal;
    assert.ok(s.version&&s.source&&s.quality);
    if(s.kind==='quant'){
     const k=[item.code,s.reference,s.strategyId].join('/');
     const {r,c,batch}=raws.get(k);
     raws.delete(k);
     assert.equal(s.at,batch.at);
     for(const key of ['quoteAt','receivedAt'])assert.equal(s[key],r[key]);
     assert.equal(s.source,r.quoteSource);
     assert.equal(s.risk,r.blocked?'原规则拦截':r.riskLevel);
     assert.equal(s.incomplete,false);
     assert.deepEqual(s.conditions,[c]);
     versions.add(s.version);
    }else{
     assert.equal(s.kind,'experiment');assert.equal(item.code,symbol);
     assert.equal(s.reference,registered.experiment.resultId);
     assert.equal(s.at,registered.experiment.completedAt);
     assert.equal(s.basisDay,d);assert.equal(s.quoteAt,at(d));
     assert.equal(s.version,wanted.get(s.strategyId));
     assert.equal(s.risk,null);assert.equal(s.incomplete,true);
     assert.ok(wanted.delete(s.strategyId));
     const ids=s.conditions.map(c=>c.id);
     assert.ok(s.conditions.every(c=>c.id&&c.text));
     if(s.strategyId==='python')assert.deepEqual(s.conditions,[1,2,3].map(n=>({id:String(n),text:'第'+n+'轮原判断'})));
     else if(s.strategyId==='bazi')assert.deepEqual(ids,['trend','fund','position','support']);
     else if(s.strategyId==='fourteen')assert.equal(s.conditions.length,proof.fourteen.hits);
     else if(s.strategyId==='gpt')assert.deepEqual(ids,['finalScore','regime']);
     else{
      const branch=original.strategyRegistry.gptSubStrategies.find(v=>(v.strategyId||v.identity)===s.strategyId);
      assert.deepEqual(ids,['score',...branch.ruleIds]);
     }
    }
   }
  }
  assert.equal(wanted.size,0);
  assert.equal(raws.size,0);
  assert.equal(view.rows.find(r=>r.code===symbol).signals.length,9+6*raw.length);
  answer.push({day:d,pages,stocks:view.rows.length,signals:count,core:4,children:5,quant:count-9,coreStock:9+6*raw.length});
 }
 const initial=await next(day),other=await next(last);
 await check(day);await check(last);
 assert.equal((await next(last,initial.nextCursor)).httpStatus,409);
 assert.equal((await next(day,initial.nextCursor,'another-test-session')).httpStatus,409);
 source.get(last).push(publish(last,13,100));
 assert.equal((await next(last,other.nextCursor)).httpStatus,409);
 assert.equal((await next(day,initial.nextCursor)).offset,50);
 await check(last);
 assert.equal(versions.size,1);
 console.log(JSON.stringify({synthetic:true,dispatch:false,allMarket:false,sectors:7,boards:4,checks:answer,
  deniedCrossDay:true,deniedCrossIdentity:true,deniedCrossSnapshot:true,unaffectedPreviousDay:true}));
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>fs.rmSync(root,{recursive:true,force:true}));
