'use strict';
// D07 跨市场时间先后与休市错配（离线研究）。
// 以"决策时点"为基准构造已知信息集：观测的实际取得时间早于决策时点
// 才可见；海外市场的本地收盘时间按各自时区/夏令时由调用方换算为
// 绝对时间传入（本模块不内置夏令时表，避免过期规则误导）。
// 显式拦截：当晚海外市场收盘价不得写入当天 A 股早盘信号——即
// observedAt >= decisionInstant 的观测一律不可见并计数上报。
const time=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
function knownInfoSet(observations,{decisionInstant}){
 // observations: [{id, market, observedAt(ms), tradingDay?}]
 if(!Array.isArray(observations)||observations.length>200000||!time(decisionInstant))return {status:'unknown',reason:'invalid-input'};
 const known=[],future=[],invalid=[];
 const seen=new Set();
 for(const o of observations){
  if(!o||typeof o.id!=='string'||!o.id||typeof o.market!=='string'||!o.market||!time(o.observedAt)){invalid.push(o?.id??null);continue;}
  if(seen.has(o.id)){invalid.push(o.id);continue;} // 重复观测不得双计
  seen.add(o.id);
  if(o.observedAt<decisionInstant)known.push({id:o.id,market:o.market,observedAt:o.observedAt,ageMs:decisionInstant-o.observedAt});
  else future.push({id:o.id,market:o.market,observedAt:o.observedAt,leadMs:o.observedAt-decisionInstant});
 }
 return {status:'ok',decisionInstant,known,future,invalid,
  counts:{known:known.length,futureBlocked:future.length,invalid:invalid.length},
  note:'futureBlocked 中的观测对本次决策不可见；把当晚海外收盘写入当天A股早盘属未来数据'};
}
module.exports={knownInfoSet};
