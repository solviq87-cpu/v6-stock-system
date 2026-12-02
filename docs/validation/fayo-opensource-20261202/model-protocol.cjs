// Deterministic, synthetic panel for checking the original JS → Python → ledger path.
const fs=require('node:fs'), path=require('node:path');
const {modelExperiment}=require('../../../V6_BO/src/strategy/model-experiment');
const dates=[];
for(let d=0;dates.length<108;d++){
 const t=new Date(Date.UTC(2025,0,1+d));
 if(t.getUTCDay()%6!==0)dates.push(t.toISOString().slice(0,10));
}
const stocks=Array.from({length:7},(_,j)=>({
 symbol:String(600000+j),market:'main',bars:dates.map((date,i)=>{
  const open=15+j+i*.015+1.25*Math.sin(i/(2.5+j)+j),close=open+.08*Math.cos(i+j);
  return {date,open,close,high:Math.max(open,close)+.03,low:Math.min(open,close)-.03,
   volume:300000+i*101+j*203,amount:1e7,availableAt:date+'T15:11:00+08:00'};
 })
}));
const universeHistory=stocks.map(s=>({symbol:s.symbol,from:dates[0],through:dates.at(-1),knownAt:'2024-12-01T00:00:00Z',eligible:true,source:'synthetic'}));
const r=modelExperiment({stocks,universeHistory,source:'simulated',splitDay:89,models:['ridge','extraTrees','histBoost','lightgbmRanker']});
fs.writeFileSync(path.join(__dirname,'model-protocol.json'),JSON.stringify({
 scope:'synthetic-date-grouped-execution-test',models:r.modelVersions,protocol:r.protocol,
 trainingDays:r.trainingDays,trainingRows:r.trainingRows,sampleAudit:r.sampleAudit,
 lastTrainingLabelDate:r.lastTrainingLabelDate,firstEvaluationDate:r.firstEvaluationDate,
 summaries:r.summaries,actualMarketPerformanceVerified:false},null,2)+'\n');
