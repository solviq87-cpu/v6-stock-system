'use strict';
// #168 SYS42. From V6_BO with Node22. Original retained six-rule journal in a private,
// synthetic fixture only. This checks archive coverage, not trading scope.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const {day,last,at}=req('./tests/helpers/native-experiment-fixture.cjs');
const S=req('./src/core/research-workspace-store');
const {readStrategyMatches}=req('./src/core/strategy-match-history');
const {createV6MatchesSnapshotStore}=req('./src/core/v6-matches-snapshot');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'sys42-four-'));
const roots={historyRoot:path.join(root,'history'),dailyRoot:path.join(root,'picks'),
 workspaceRoot:path.join(root,'workspace'),signalRoot:path.join(root,'signals'),displayFile:path.join(root,'latest.json')};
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
try{
 const executed=publish(day,17);
 const original=S.readEvents(path.join(roots.historyRoot,day))[0];
 const keys={
  canTrade:true,canNotify:true,productionWeightsChanged:true,researchOnly:false,
  withdrawn:true,revoked:true,superseded:true,invalidated:true,conflict:true,
  status:'withdrawn',quality:{usable:false},sourceReceipt:{revoked:true},
  sourceReceiptClock:{sourceReceipt:{firstKnownAt:original.data.asOf+1}},
  future:{firstKnownAt:original.data.asOf+1},asOf:original.data.asOf+1,
  checksum:'a'.repeat(64),day:last,type:'changed'
 };
 const hits=[],missed=[];
 let controls=0;
 for(const [i,[name,patch,valid]] of [
  ['original',{},true],...Object.entries(keys).map(([k,v])=>[k,['future','sourceReceiptClock'].includes(k)?v:{[k]:v}]),
  ['preserved',{},true]
 ].entries()){
  const historyRoot=path.join(root,'archived-'+i),partition=path.join(historyRoot,day);
  const stored=S.appendEvent(partition,'diagnostic',{...structuredClone(original.data),...patch},
    {requestId:original.requestId,now:original.recordedAt});
  // An older journal cannot rely on the same-day display cache.
  const result=readStrategyMatches({...roots,historyRoot,displayFile:null,tradeDate:day,now:Date.now(),limit:30});
  assert.equal(S.readEvents(partition)[0].hash,stored.hash);
  if(valid){
   controls++;
   if(result.totalStocks!==17||result.totalSignals!==22)missed.push(name);
   for(const item of result.items){
    const source=executed.items.find(r=>r.code===item.code);
    assert.deepEqual(item.signals.map(s=>s.conditions[0].id).sort(),source.hit.map(c=>c.id).sort());
    assert.ok(item.signals.every(s=>s.quoteAt===source.quoteAt&&s.reference===executed.reference));
   }
  }else if(result.items.length||result.totalStocks!=null||result.totalSignals!=null)hits.push(name);
 }
 console.log(JSON.stringify({controlled:true,dispatch:false,controls,denials:Object.keys(keys).length,missed,hits}));
 if(hits.length||missed.length)process.exitCode=1;
}finally{fs.rmSync(root,{recursive:true,force:true});}
