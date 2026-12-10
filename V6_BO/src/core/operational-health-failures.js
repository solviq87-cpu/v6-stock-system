'use strict';
// Only fixed labels leave the process. Supplier bodies and task error strings
// may contain private configuration and must never enter an operations notice.
function operationalHealthFailures({tasks={},labels={},news,lastPush,trace,now}={}) {
 if(!Number.isSafeInteger(now)||now<=0||now>8e15)return [];
 const recent=at=>Number.isSafeInteger(at)&&at>0&&at<=now&&now-at<=15*60*1000;
 const rows=[];
 for(const [key,state] of Object.entries(tasks)){
  if(!Object.hasOwn(labels,key)||state?.ok!==false||!recent(state.t))continue;
  rows.push('任务失败：'+String(labels[key]).slice(0,40)+'；最近尝试 '+new Date(state.t).toISOString());
 }
 // The original candidate scan is traced but absent from TASK_RULE. Read its
 // bounded original execution outcomes instead of manufacturing a task result.
 const stageLabels={'task.pool':'精选池扫描','market.universe':'全市场采集','market.history':'历史行情采集','market.snapshot':'行情快照采集'};
 const latest=new Map();
 if(trace?.scope==='this-process-observed-stages'&&trace.schemaVersion===1&&Array.isArray(trace.spans)&&trace.spans.length<=128){
  for(const span of trace.spans){
   if(!Object.hasOwn(stageLabels,span?.stage)||!recent(span.finishedAt)||
      !Number.isSafeInteger(span.startedAt)||span.startedAt<=0||span.startedAt>span.finishedAt)continue;
   const old=latest.get(span.stage);
   if(!old||span.finishedAt>=old.finishedAt)latest.set(span.stage,span);
  }
  for(const [stage,span] of latest){
   if(span.status==='failed'||(['blocked','unknown'].includes(span.status)&&span.reasonCode==='SOURCE_UNAVAILABLE'))
    rows.push('执行异常：'+stageLabels[stage]+'；最近执行 '+new Date(span.finishedAt).toISOString());
  }
 }
 if(news?.status==='unknown'&&recent(news.checkedAt))rows.push('新闻采集覆盖不完整；新闻驱动策略保持核验，技术观察独立审核已知风险。');
 if(lastPush?.ret===false&&recent(lastPush.t))rows.push('正式发送入口最近一次返回拒绝；请查看对应信号的拒绝原因，尚无受理证明。');
 return rows.slice(0,12);
}
module.exports={operationalHealthFailures};
