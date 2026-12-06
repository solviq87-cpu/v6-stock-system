'use strict';
// Adapt existing monitor admission and trend predicates to observations only.
// No extra provider calls, future daily closes, new probability or model weight.
const A=require('../../analysis');
const {createSettledDailyResearchFilter}=require('../core/kline-source-continuity');
const {batchDiscoveryCodes}=require('../core/monitor-capacity');
const {signalFamily}=require('../server/opportunity-radar');
const {markRule}=require('../core/radar-rule-execution');
const versions=new WeakMap();let nextVersion=0;
function identity(x){if(!x||typeof x!=='object')return null;if(!versions.has(x))versions.set(x,++nextVersion);return versions.get(x);}
function createOpportunityEvaluator({quotes,now,getHistory=()=>null,getFundDays=()=>null,candidateRows=[],nativeSignals=[]}={}){
 const admitted=new Set(batchDiscoveryCodes({rows:quotes,receivedAt:now,now}));
 const candidates=new Map();for(const r of candidateRows||[]){if(!candidates.has(r?.code))candidates.set(r?.code,[]);candidates.get(r?.code).push(r);}
 const settled=createSettledDailyResearchFilter(now),today=new Date(now+28800000).toISOString().slice(0,10);
 const evaluate=(q,checks)=>{
  if(A.isJunkName(q.name||'')||q.suspended===true||q.tradable===false)return [];
  const sealed=Number.isFinite(q.pct)&&A.isLimitUp(q.code,q.name,q.pct);
  const native=nativeSignals.filter(s=>s.code===q.code&&s.originalQuote?.quoteAt===q.quoteAt);
  const earlyWindow=Number.isFinite(q.pct)&&q.pct>=-1&&q.pct<2;
  if(!admitted.has(q.code)&&!sealed&&!native.length&&!earlyWindow)return [];
  if(!native.length&&(![q.amount,q.turnover,q.floatCap].every(Number.isFinite)||q.amount<2e8||q.turnover<2||q.turnover>15||q.floatCap<35e8))return [];
  const out=[],add=(id,family,label,reason,risk,invalidWhen)=>out.push({id:'radar/'+id,family,label,reason,risk:risk||'流动性、公司风险与正式参与资格仍需原风控核验',invalidWhen,kind:'live-observation',source:q.quoteSource,importance:3});
  if(markRule(checks,'radar/market-discovery',admitted.has(q.code)))add('market-discovery','intraday','原全市场异动筛查','原监控规则：涨幅2~8%、速度为正、换手2~15%、成交额≥2亿、流通市值≥35亿。','这些条件是行情观察，不证明持续上涨。','不再满足原全市场异动筛查或行情超过15秒');
  const snapshot=getHistory(q.code),bars=snapshot?settled(snapshot).filter(b=>b.date<today).slice(-61):[];
  if(bars.length>=27&&bars.every(b=>[b.close,b.high,b.low,b.volume].every(Number.isFinite)&&b.close>0&&b.volume>0&&b.exRights!==true&&(b.corporateAction==null||b.corporateAction===false))){
   const funds=getFundDays(q.code),recentFunds=Array.isArray(funds)?funds.slice(-3):[];
   const datedFunds=recentFunds.length===3&&recentFunds.every((r,i)=>typeof r.date==='string'&&r.date<=today&&(!i||recentFunds[i-1].date<r.date))?recentFunds:null;
   const tr=A.trendCheck({rows:bars,fundDays:datedFunds,price:q.price});
   const hygiene=A.trendHygiene(bars,q.price,q.floatCap),gentle=hygiene.capOk===true&&!A.trendVerdict(hygiene,'温和').jumpy;
   // trendCheck expects its final row to be today's bar. Here every bar is a
   // closed historical row, so include yesterday in the resistance boundary.
   const priorHigh20=Math.max(...bars.slice(-20).map(b=>b.high));
   if(markRule(checks,'radar/prior-high',admitted.has(q.code)&&q.price>priorHigh20&&hygiene.capOk===true&&!A.trendVerdict(hygiene,'强势').jumpy))add('prior-high','trend','原趋势条件：突破前高','当前原始报价超过原趋势口径（含昨日）的前高 '+priorHigh20+'；参考K线截至 '+bars.at(-1).date+'。',null,'报价不再高于原参考前高，或参考行情/公司行为发生修订');
   if(markRule(checks,'radar/small-up',gentle&&earlyWindow&&tr?.aboveMa5&&tr.up3&&tr.shrinkUp))add('small-up','latent','原连续小阳线观察','沿用原trendCheck连续上涨、缩量且站在均线之上的条件；不是买入信号。',null,'不再满足连续上涨、缩量或均线条件');
   if(markRule(checks,'radar/flow-trend',gentle&&tr?.aboveMa5&&tr.fund3d))add('flow-trend','funds','原三日资金与均线观察','原资金记录连续三日为正且原趋势条件站上均线。','资金统计为供应商口径，不认定真实机构交易。','资金记录不连续、转负或价格失守均线');
  }
  if(markRule(checks,'radar/limit-observation',sealed))add('limit-observation','relay','涨停及连板观察','当前报价满足原涨停判据；板位与晋级研究沿用原连板模块。','涨停不代表可以买到；四连板及以上仍受原策略排除规则约束。','打开涨停、停牌、风险变化或报价过期');
  for(const c of candidates.get(q.code)||[]){
   // A current quote never renews an undated/old strategy conclusion.
   if(c.revoked===true||c.canNotify===false||['invalidated','expired','rejected'].includes(c.status)||now-c.quoteAt>15000||!Number.isSafeInteger(c.quoteAt)||new Date(c.quoteAt+28800000).toISOString().slice(0,10)!==today||c.quoteAt>now||!c.quoteSource)continue;
   const label=typeof c.strategy==='string'?c.strategy:typeof c.strategyName==='string'?c.strategyName:null;
   if(label)add('original-'+label,'resonance',label,'同日原候选策略 '+label+'，原策略报价 '+new Date(c.quoteAt).toISOString()+'。','各策略可能共享同一行情，不能按命中数量提高事实置信度。','原候选撤销、跨交易日或相应证据失效');
  }
  for(const s of native){if(typeof s.type!=='string'||!Array.isArray(s.conditionEvidence))continue;out.push({id:'native/'+s.type,family:signalFamily(s.type),label:s.type,kind:'native-observation',conditionShape:s.conditionEvidence.map(c=>[c.id,c.operator,c.threshold]),reason:s.logic||'原盘中策略命中；正式通知仍须原审核',risk:s.risk||'独立风险尚需核验',invalidWhen:s.invalidWhen||'原策略条件失效',source:q.quoteSource,importance:3});}
  return out.slice(0,24);
 };
 evaluate.contextFor=q=>{const h=getHistory(q.code),f=getFundDays(q.code);return [identity(h),h?.rows?.length,h?.rows?.at(-1)?.date,identity(f),f?.length,f?.at(-1)?.date,(candidates.get(q.code)||[]).map(c=>[identity(c),c.quoteAt,c.status,c.revoked,c.canNotify,c.strategy,c.strategyName,c.quoteSource,c.strategyVersion]),nativeSignals.filter(s=>s.code===q.code).map(s=>[s.type,s.originalQuote?.quoteAt,s.conditionEvidence?.map(c=>[c.id,c.value,c.threshold,c.operator])])];};
 return evaluate;
}
module.exports={createOpportunityEvaluator};
