'use strict';

const time=value=>Number.isSafeInteger(value)&&value>0&&value<8e15;
const count=value=>Number.isSafeInteger(value)&&value>=0;
const chinaTime=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});

function closingQuoteFacts(coverage,now){
  if(coverage?.historicalOnly!==true||coverage.source!=='tencent'||coverage.canTrade!==false||coverage.canNotify!==false||
    coverage.asOf!==now||!count(coverage.sampleCount)||!coverage.sampleCount||
    !time(coverage.latestQuoteAt)||!time(coverage.latestReceivedAt)||
    coverage.latestQuoteAt>coverage.latestReceivedAt||coverage.latestReceivedAt>now)return [];
  return ['历史收盘档案 '+coverage.day+' · 腾讯行情 '+coverage.sampleCount+' 条',
    '最近原报价 '+chinaTime.format(coverage.latestQuoteAt)+' · 最近采集 '+chinaTime.format(coverage.latestReceivedAt)+'；当前风险仍需当前证据。'];
}

function originalNewsFacts(news,now){
  const {summary,rows}=news??{};
  const keys=['currentEvents','unknownEvents','eligibleForResearchSupport'];
  if(!summary||!keys.every(key=>count(summary[key]))||summary.unknownEvents>summary.currentEvents||
    summary.eligibleForResearchSupport>summary.currentEvents||!Array.isArray(rows)||rows.length>50)return [];
  const current=rows.filter(row=>row?.current===true&&row.kind!=='retracted'&&time(row.recordedAt)&&row.recordedAt<=now);
  const results=['新闻档案证据未知 '+summary.unknownEvents+' 项 · 可进入研究核验 '+summary.eligibleForResearchSupport+' 项'];
  const window=news.holdingWindow;
  if(count(window?.total)&&Array.isArray(window.rows)&&window.rows.length===Math.min(window.total,50)){
    results.push('原持仓关联的当前版本 '+window.total+' 条，核对最近 '+window.rows.length+' 条（含撤回）；缺少发布时间的记录不作时序判断。');
    if(window.total>window.rows.length)results.push('另有 '+(window.total-window.rows.length)+' 条未展开，不能据此排除风险。');
  }
  if(current.length)results.push('最近可见原档案记录 '+chinaTime.format(Math.max(...current.map(row=>row.recordedAt)))+
    '；所示时点是归档时间，证据资格沿用原新闻核验。');
  return results;
}

function originalEquityFacts(equityHistory,now){
  const history=equityHistory?.history;
  if(!history||!count(history.sampleCount)||!count(history.completeSampleCount)||
    history.completeSampleCount>history.sampleCount||!history.sampleCount||
    !time(history.from)||!time(history.to)||history.from>history.to||history.to>now)return [];
  return ['原账户权益观察 '+history.sampleCount+' 个 · 完整 '+history.completeSampleCount+' 个',
    '原观察区间 '+chinaTime.format(history.from)+' 至 '+chinaTime.format(history.to)+'；只覆盖留存的采样时点。'];
}

module.exports={closingQuoteFacts,originalNewsFacts,originalEquityFacts};
