'use strict';
// Only fixed labels leave the process. Supplier bodies and task error strings
// may contain private configuration and must never enter an operations notice.
function operationalHealthFailures({tasks={},labels={},news,lastPush,now}={}) {
 if(!Number.isSafeInteger(now)||now<=0)return [];
 const recent=at=>Number.isSafeInteger(at)&&at>0&&at<=now&&now-at<=15*60*1000;
 const rows=[];
 for(const [key,state] of Object.entries(tasks)){
  if(!Object.hasOwn(labels,key)||state?.ok!==false||!recent(state.t))continue;
  rows.push('任务失败：'+String(labels[key]).slice(0,40)+'；最近尝试 '+new Date(state.t).toISOString());
 }
 if(news?.status==='unknown'&&recent(news.checkedAt))rows.push('新闻采集覆盖不完整；新闻驱动策略保持核验，技术观察独立审核已知风险。');
 if(lastPush?.ret===false&&recent(lastPush.t))rows.push('正式发送入口最近一次返回拒绝；请查看对应信号的拒绝原因，尚无受理证明。');
 return rows.slice(0,12);
}
module.exports={operationalHealthFailures};
