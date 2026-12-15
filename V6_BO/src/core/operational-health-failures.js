'use strict';
// Consumer status (batch40 #15, verified): WIRED. server.js _pushHealthTick
// is the production consumer — it calls operationalHealthFailures for task/
// trace scan faults, last-push delivery faults, funds-supplement faults and
// news-coverage faults, each under its own daily alert key. This module is
// not an orphan; tests/ops-consumer-status.test.js locks that wiring so it
// cannot silently regress to test-only.
// Only fixed labels leave the process. Supplier bodies and task error strings
// may contain private configuration and must never enter an operations notice.
function operationalHealthFailures({tasks={},labels={},news,lastPush,fundsSupplement,trace,quoteSsot,now}={}) {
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
 if(lastPush?.ret===true&&lastPush.sent===false&&recent(lastPush.t))rows.push(
  /未知|未确认/.test(String(lastPush.why||''))
   ?'最近发送结果未知；尚无可核验的受理证明，保留原去重，不自动重放股票信号。'
   :'最近排队发送未成功；请核对原通道回执和对应信号状态，入队不代表发送完成。');
 const funds=fundsSupplement;
 if(funds?.schemaVersion===1&&funds.provider==='eastmoney'&&recent(funds.finishedAt)&&
    Number.isSafeInteger(funds.startedAt)&&funds.startedAt>0&&funds.startedAt<=funds.finishedAt&&
    Number.isSafeInteger(funds.requested)&&funds.requested>0&&funds.requested<=700&&
    Number.isSafeInteger(funds.completeTodayRows)&&funds.completeTodayRows>=0&&funds.completeTodayRows<=funds.requested&&
    ['partial','unavailable'].includes(funds.status)&&funds.completeTodayRows<funds.requested){
  rows.push('东财资金补采不完整：当日净额及占比有效 '+funds.completeTodayRows+'/'+funds.requested+
   '；采集结束 '+new Date(funds.finishedAt).toISOString()+'；接收时间不代表原始资金时点，独立技术扫描保持自身门禁。');
 }
 // Batch41 #1: quote SSOT diagnostic (read-only, not in the decision chain)
 // alerts ONLY on same-instant price conflicts. time-skew/unknown counts are
 // report-only and never become a health fault; only a fixed label + count
 // leave the process, never supplier bodies or per-stock detail.
 const ssot=quoteSsot;
 if(ssot?.diagnosticOnly===true&&ssot?.canTrade===false&&recent(ssot.generatedAt)&&
    Number.isSafeInteger(ssot.summary?.conflict)&&ssot.summary.conflict>0){
  rows.push('报价SSOT冲突：同截点价格不一致 '+ssot.summary.conflict+
   ' 只；仅只读诊断告警，不修正报价、不改变选股与交易资格。');
 }
 return rows.slice(0,12);
}
module.exports={operationalHealthFailures};
