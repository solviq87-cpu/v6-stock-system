'use strict';
// Isolated, synthetic registrations only. Invoke directly to exercise the
// original 20,000-cell ceiling with all five GPT child strategies passing.
const pack=require('../../strategies/a-share-strategy-pack.json');
const dates=Array.from({length:70},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10));
const symbol='600000',day=dates[68],last=dates[69];
const at=(date,time='15:00:00')=>Date.parse(date+'T'+time+'+08:00');
const fields=[...new Set(pack.strategies.flatMap(s=>s.rules.map(r=>r.field)))];
function experimentInput(root){
 const bars=dates.map(date=>({date,open:10,high:10.1,low:9.9,close:10,volume:10000,amount:1e8}));
 bars[68].quoteAt=at(day);
 const history={source:'fixture',asOf:last,stocks:[{code:symbol,name:'测试证券',bars}]};
 const snapshot=date=>({symbol,observedThrough:date,knownAt:at(date),
  gptSnapshotObservedThrough:date,gptSnapshot:Object.fromEntries(fields.map(f=>[f,f==='riskScore'?10:90])),
  market:{breadthScore:80,indexTrendScore:80,marketVolumeScore:80,riskScore:10,volatilityScore:20,sentimentScore:80}});
 const snapshots=Object.fromEntries([day,last].map(d=>[symbol+'/'+d,snapshot(d)]));
 Object.assign(snapshots[symbol+'/'+day],{floatCap:5e9,fourteenEvidence:{symbol,date:day,knownAt:at(day),source:'isolated-fixture',
  stock:{limitUpCount:0,breakCount:0,amount:1e8,sealAmount:0},sector:{pct:3,ztCount:5},
  auction:{auctionAmount:5e7,auctionPct:4.5},lhb:{whale:true,whaleNet:1e7,why:'fixture'}}});
 const options={snapshots,experiment:{root,experimentId:'registered'}};
 return {history,options,bars};
}
module.exports={experimentInput,dates,symbol,day,last,at};
if(require.main===module){
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
 const W=require('../../src/core/research-workspace-store');
 const {readExperimentMatches}=require('../../src/core/native-experiment-matches');
 const {runUnifiedStrategyProject}=require('../../src/core/unified-strategy-project');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'native-match-density-'));
 try{
  const count=500,days=dates.slice(0,40),{options,bars}=experimentInput(root),snap=options.snapshots[symbol+'/'+last];
  const data={source:'fixture',asOf:days.at(-1),stocks:Array.from({length:count},(_,i)=>({code:String(600000+i),bars:bars.slice(0,40)}))};
  const opts={snapshots:{},experiment:{root,experimentId:'bounded'}};
  for(const {code}of data.stocks)for(const date of days)opts.snapshots[code+'/'+date]={...snap,symbol:code,
   observedThrough:date,knownAt:at(date),gptSnapshotObservedThrough:date,marketObservedThrough:date};
  runUnifiedStrategyProject(data,opts);
  const receipt=W.readEventReceipt(root),event=receipt.rows[1],eventBytes=receipt.records[1].bytes;
  assert.ok(eventBytes<=2*1024*1024);
  const r=readExperimentMatches(receipt.rows,days[35],Date.now());
  const distinctStocks=new Set(r.signals.map(s=>s.code)).size;
  assert.equal(r.signals.length,count*6);assert.equal(distinctStocks,count);
  assert.equal(new Set(r.signals.map(s=>s.code+'/'+s.strategyId)).size,count*6);
  assert.ok(r.signals.every(s=>s.reference===event.hash&&s.source==='fixture'));
  assert.deepEqual(W.readEvents(root),receipt.rows);
  console.log(JSON.stringify({source:'fixture',cells:count*days.length,matchBytes:Buffer.byteLength(JSON.stringify(event.data.matches)),
   eventBytes,passesOnDay:r.signals.length,distinctStocks,unchanged:true}));
 }finally{fs.rmSync(root,{recursive:true,force:true});}
}
