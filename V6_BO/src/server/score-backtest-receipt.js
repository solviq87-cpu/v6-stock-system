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
 // Verify the published top rows against the same denominators used by
 // the cards. A digest alone cannot detect inconsistent producer output.
 const seen=new Set(),details=r.明细样本;
 const {isAShareCalendarDate:date}=require('../core/a-share-calendar');
 for(const [i,x] of details.entries()){
   if(typeof x?.code!=='string'||!/^\d{6}$/.test(x.code)||!date(x.date)||!date(x.nextDate)||
      x.nextDate<=x.date||Date.parse(x.nextDate+'T00:00:00+08:00')>q.asOf||seen.has(x.code+x.date)||
      !count(x.score)||x.score>100||i&&x.score>details[i-1].score||
      !Number.isFinite(x.nextPct)||typeof x.hit!=='boolean'||x.nextPct>=5&&!x.hit)
     throw Error('回测明细身份、时序或事件异常');
   seen.add(x.code+x.date);
 }
 let total=0;
 for(const band of bands){
   const row=r.分数段命中率[band];
   if(!count(row?.样本数)||!count(row.事件数)||row.事件数>row.样本数)throw Error('评分段统计异常');
   const rate=row.样本数?+(row.事件数/row.样本数*100).toFixed(1):null;
   const label=rate===null?'-':rate+'%';
   if(row.frequencyPct!==rate||row.历史事件频率!==label||row.次日涨停或涨5pct概率!==label)
     throw Error('评分段事件频率与分母不符');
   const [low,high]=band.split('-').map(Number);
   const shown=details.slice(total,total+row.样本数),hits=shown.filter(x=>x.hit).length;
   if(shown.some(x=>x.score<low||x.score>high)||hits>row.事件数||shown.length-hits>row.样本数-row.事件数)
     throw Error('评分段与明细不符');
   total+=row.样本数;
 }
 if(total!==r.总样本)throw Error('回测样本数不符');
 // Only the top 30 are retained. The 70+ subset contains all of 80+
 // and a bounded part of 60–79. Never infer missing outcomes from the page.
 const high=details.filter(x=>x.score>=70),n=r.高分样本数;
 const upper=r.分数段命中率['80-100'],middle=r.分数段命中率['60-79'];
 const extra=n-upper.样本数,shownHits=high.filter(x=>x.hit).length;
 if(extra<0||extra>middle.样本数||high.length!==Math.min(n,details.length)||r.高分胜率!==r.高分事件频率)
   throw Error('高分样本与明细不符');
 const least=Math.max(shownHits,upper.事件数+Math.max(0,extra-(middle.样本数-middle.事件数)));
 const most=Math.min(n-high.length+shownHits,upper.事件数+Math.min(extra,middle.事件数));
 const pct=Number(String(r.高分事件频率).slice(0,-1));
 const hits=Math.min(most,Math.max(least,Math.round(pct*n/100)));
 const expected=n?+(hits/n*100).toFixed(1)+'%':'-';
 if(least>most||n&&!Number.isFinite(pct)||r.高分事件频率!==expected)
   throw Error('高分事件频率或明细不符');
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
