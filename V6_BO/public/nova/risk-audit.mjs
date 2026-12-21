import {observationSimulated,payloadRejection} from './muse-wiring-state.mjs';
import {validateRiskRead} from './risk-workbench-read-scope.mjs';

const count=value=>Number.isSafeInteger(value)&&value>=0;
const time=value=>Number.isSafeInteger(value)&&value>0&&value<8e15;
const formatTime=value=>new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});

// Results here are diagnostic facts. The audit's original rejection still
// owns success and the native risk workbench still owns its display window.
export function riskAuditReadout(raw,code){
  if(typeof code!=='string'||!/^\d{6}$/.test(code)||raw?.ok!==true)return [];
  const {result: body,...envelope}=raw;
  if(!body||payloadRejection(envelope)||observationSimulated('/api/risk-workbench',envelope))return [];
  let result;
  try{result=validateRiskRead(raw,'pool',code);}catch{return [];}
  const {summary,accountSummary,securitySummary,generatedAt}=result;
  if(result.readOnly!==true||result.canTrade!==false||result.writesAccount!==false||result.instance?.role!=='primary'||
    ![summary,accountSummary,...(securitySummary.counts?[securitySummary.counts]:[])].every(s=>
      ['incomplete-evidence','observed'].includes(s.status)&&count(s.unknown)&&count(s.actionable))||
    generatedAt>Date.now()||!result.risks.every(row=>row&&typeof row.id==='string'))return [];
  const facts=['A·跟单盘 · '+code+' · 风险回执 '+formatTime(generatedAt),
    '账户汇总 · 待处理 '+accountSummary.actionable+' 项 · 证据未知 '+accountSummary.unknown+' 项',
    securitySummary.counts?'本股专属 · 待处理 '+securitySummary.counts.actionable+' 项 · 证据未知 '+securitySummary.counts.unknown+' 项':
      '暂无本股专属风险记录，风险仍待核验',
    '含共享约束的标的范围返回 '+result.risks.length+' 条记录'];
  if([summary,accountSummary].some(s=>s.status==='incomplete-evidence'||s.unknown>0))facts.push('风险证据不完整，当前风险待核验。');
  else facts.push('仅核对原回执覆盖的风险条件。');
  if(result.runtime?.privateChannel==='unconfigured')facts.push('私密通知未就绪；送达另查投递回执。');
  return facts;
}

export function riskCloseCoverageFacts(coverage,generatedAt){
  if(coverage?.historicalOnly!==true||coverage.canTrade!==false||coverage.canNotify!==false||coverage.source!=='tencent'||
    !count(coverage.sampleCount)||coverage.sampleCount<1||coverage.sampleCount>20||
    typeof coverage.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(coverage.day)||
    ![coverage.latestQuoteAt,coverage.latestReceivedAt,coverage.asOf].every(time)||
    coverage.latestQuoteAt>coverage.latestReceivedAt||coverage.latestReceivedAt>coverage.asOf||coverage.asOf!==generatedAt)return [];
  const close=Date.parse(coverage.day+'T15:00:00+08:00');
  if(!Number.isFinite(close)||new Date(close+28800000).toISOString().slice(0,10)!==coverage.day||
    coverage.latestQuoteAt<close||coverage.latestQuoteAt>=close+32400000||coverage.asOf<close+32400000)return [];
  return ['历史收盘样本 · '+coverage.day+' · 腾讯行情 '+coverage.sampleCount+' 条',
    '最近原报价 '+formatTime(coverage.latestQuoteAt)+' · 最近采集 '+formatTime(coverage.latestReceivedAt)+'。实时风险仍需当前证据。'];
}
