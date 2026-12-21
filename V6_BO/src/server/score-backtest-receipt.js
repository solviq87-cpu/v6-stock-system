'use strict';
// Only the last successfully published research result. Never replay a pending job on boot.
const path=require('node:path');
const {privateRoot,digest}=require('../core/research-workspace-store');
const {readBoundedJsonEvidence}=require('../core/bounded-evidence-json');
const {writePrivateSettings}=require('./settings-paths');
const limit=2*1024*1024;
const count=n=>Number.isSafeInteger(n)&&n>=0;
const bands=['80-100','60-79','40-59','0-39'];

function validate(record,now){
 const {version,runId,recordedAt,result:r}=record,q=r?.inputQuality;
 if(version!==1||typeof runId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(runId)||
    !count(recordedAt)||recordedAt>now||!count(q?.asOf)||!q.asOf||q.asOf>recordedAt||
    typeof q.scoreVersion!=='string'||!/^[a-f0-9]{64}$/.test(q.scoreVersion)||
    q.scope!=='settled-original-observations-only'||q.providerFinalityCertified!==false||
    !count(q.excludedBars)||!count(q.eligibleStocks)||q.eligibleStocks!==r.股票数||r.股票数!==r.observedUniverseSize||
    r.schemaVersion!==2||r.kind!=='historical-event-frequency'||r.target!=='next-observed-bar-close-limit-up-or-close-gain-5pct'||
    r.calibrationCertified!==false||r.executionSimulated!==false||r.historicalUniverseVerified!==false||
    !count(r.总样本)||!count(r.unknownOutcomeCount)||r.总样本+r.unknownOutcomeCount!==39*r.股票数||
    !count(r.高分样本数)||r.高分样本数>r.总样本||!count(r.交易日数)||r.交易日数>r.总样本||
    !Array.isArray(r.明细样本)||r.明细样本.length!==Math.min(30,r.总样本)||
    Object.keys(r.分数段命中率||{}).length!==bands.length||
    ['error','empty','pending','failedRunId','pendingRunId','runId','recordedAt'].some(k=>Object.hasOwn(r,k)))
   throw Error('回测结果结构异常');
 if(Object.hasOwn(q,'archive')){
   const a=q.archive;
   if(!a||!require('../core/a-share-calendar').isAShareCalendarDate(a.day)||
      !require('../core/learning-outcome-integrity').tradeDay(a.day)||Date.parse(a.day+'T15:10:00+08:00')>q.asOf||
      typeof a.snapshotId!=='string'||!/^[0-9a-f]{24}$/.test(a.snapshotId)||
      ![a.roster,a.observed,a.verifiedHistories,a.insufficient].every(count)||
      Object.hasOwn(a,'sessionCloses')&&(!count(a.sessionCloses)||a.sessionCloses>q.eligibleStocks)||
      a.roster<a.observed||a.observed<a.verifiedHistories||!q.eligibleStocks||
      a.verifiedHistories!==q.eligibleStocks+a.insufficient)throw Error('收盘批次或回测分母不符');
 }
 let total=0;
 for(const band of bands){
   const row=r.分数段命中率[band];
   if(!count(row?.样本数)||!count(row.事件数)||row.事件数>row.样本数)throw Error('评分段统计异常');
   total+=row.样本数;
 }
 if(total!==r.总样本)throw Error('回测样本数不符');
}

function restore(root,now=Date.now()){
 const file=path.join(privateRoot(root),'latest.json');
 let receipt;
 try{receipt=readBoundedJsonEvidence(file,{maxBytes:limit,rejectPublic:true,requireMode600:true});}
 catch(error){if(error.code==='ENOENT')return null;throw error;}
 const {integrity,...record}=receipt.data;
 if(receipt.stat.nlink!==1n||integrity!==digest(record))throw Error('回测结果校验失败');
 validate(record,now);
 return record;
}

function save(root,{runId,recordedAt,result},beforeRename){
 const record={version:1,runId,recordedAt,result};
 validate(record,Date.now());
 const text=JSON.stringify({...record,integrity:digest(record)});
 if(Buffer.byteLength(text)>limit)throw Error('回测结果过大');
 writePrivateSettings(path.join(privateRoot(root,true),'latest.json'),text,{beforeRename});
}
module.exports={restore,save};
