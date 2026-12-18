'use strict';
// Adapt existing monitor admission and trend predicates to observations only.
// No extra provider calls, future daily closes, new probability or model weight.
const A=require('../../analysis');
const {createHash}=require('node:crypto');
const {createSettledDailyResearchFilter,dailyEvidenceAvailable,dailyKlineMetadataValid,dailyKlineResearchEvidenceValid}=require('../core/kline-source-continuity');
const {trendFundWindow}=require('../core/fund-history-cache');
const {batchDiscoveryCodes,discoverySpeedReceipt}=require('../core/monitor-capacity');
const {signalFamily}=require('../server/opportunity-radar');
const {markRule}=require('../core/radar-rule-execution');
const {quoteSourceIsLiveObservation}=require('../core/quote-observation-view');
const {patternConfig,capturePatternChecks}=require('../core/radar-pattern-execution');
const quoteFields=['code','name','quoteAt','receivedAt','quoteSource','priceBasis','price','pct','speed','amount','turnover','floatCap','suspended','tradable'];
const barFields=['date','close','high','low','volume','pct','exRights','corporateAction'];
const patternBarFields=[...barFields,'open','code','symbol','name','noPriceLimit','ipoNoLimit','complete','finalized','tradable','suspended','retracted','invalidated','sourceConflict','priceBasis','adjust','adjustment'];
const pick=(r,keys)=>Object.fromEntries(keys.map(k=>[k,r?.[k]]));
const historyFlags=['revoked','retracted','withdrawn','invalidated','conflict','sourceConflict','quoteSourceConflict','superseded','suspended','exRights'];
const historyFields=['code','symbol','priceBasis','adjust','adjustment','frequency','period','source','src','provider',
 'receivedAt','observedAt','complete','finalized','tradable','status','corporateAction','open',...historyFlags];
const patternIdentityFields=[...new Set([...historyFields,...patternBarFields])];
const historyMetadata=r=>[...historyFields.map(k=>r?.[k]),r?.priceAdjustment?.mode];
function historyIdentityValid(r,code){
 return r&&typeof r==='object'&&!Array.isArray(r)&&[r.code,r.symbol].every(v=>v==null||v===code)&&
  historyFlags.every(k=>r[k]==null||r[k]===false)&&(r.tradable==null||r.tradable===true)&&
  (r.corporateAction==null||r.corporateAction===false)&&
  !['invalidated','expired','rejected','withdrawn','conflict'].includes(r.status);
}
// The three existing daily adapters return qfq. Only closed history can be
// compared with itself. No current quote, limit, funds or signal may be projected
// onto these prices. The unadjusted five-branch gate below stays independent.
function providerShapeHistory(h,rows,code,now){
 if(!rows.length||!['tx','em','ths'].includes(h.src)||h.adjust!=='qfq'||h.frequency!=='1d'||
    h.volumeUnit!=='lots'||h.sharesPerLot!==100||
    !dailyKlineMetadataValid(h,{expectedBasis:'qfq',rows})||
    !dailyKlineResearchEvidenceValid(h,{rows,observedAt:h.receivedAt,now}))return false;
 const provider={tx:'tencent',em:'eastmoney',ths:'ths'}[h.src];
 return [h,...rows].every(r=>historyIdentityValid(r,code)&&
  [r.source,r.src,r.provider].every(v=>v==null||v===h.src||v===provider)&&
  (r.volumeUnit==null||r.volumeUnit==='lots')&&(r.sharesPerLot==null||r.sharesPerLot===100)&&
  ['mock','synthetic','fixture','simulated','imported'].every(k=>r[k]==null||r[k]===false));
}
function historyPricesValid(b){
 return [b.close,b.high,b.low,b.volume].every(v=>Number.isFinite(v)&&v>0)&&b.high>=b.close&&b.low<=b.close&&
  (b.open==null||Number.isFinite(b.open)&&b.open>0&&b.high>=b.open&&b.low<=b.open);
}
// Nonfinite/undefined values cannot collide with explicit null or numbers.
// Unrecognized object-valued data disables reuse instead of serializing it.
function contextKey(values){
 try{
  const encode=v=>Array.isArray(v)?['a',...v.map(encode)]:v===null?['null']:v===undefined?['undefined']:
   typeof v==='number'?['n',Object.is(v,-0)?'-0':String(v)]:typeof v==='string'?['s',v]:
   typeof v==='boolean'?['b',v]:(()=>{throw Error('non-scalar context');})();
  const raw=JSON.stringify(encode(values));
  return raw.length<=65536?createHash('sha256').update(raw).digest('hex'):null;
 }catch{return null;}
}
function samePrint(original,q,now){
 return original&&quoteSourceIsLiveObservation(original)&&Number.isSafeInteger(q.quoteAt)&&q.quoteAt<=now&&now-q.quoteAt<=15000&&original.quoteAt===q.quoteAt&&typeof original.quoteSource==='string'&&original.quoteSource.trim()&&
  original.quoteSource===q.quoteSource&&Number.isFinite(original.price)&&original.price>0&&original.price===q.price&&
  (original.code==null||original.code===q.code);
}
function revoked(r){
 return r.revoked===true||r.retracted===true||r.canNotify===false||r.sourceConflict===true||r.quoteSourceConflict===true||
  ['invalidated','expired','rejected','withdrawn','conflict'].includes(r.status);
}
function createOpportunityEvaluator({quotes,now,getHistory=()=>null,getFundDays=()=>null,candidateRows=[],nativeSignals=[]}={}){
 const admitted=new Set(batchDiscoveryCodes({rows:quotes,receivedAt:now,now}));
 // Bind admission to the price and f22 receipts captured in this batch.
 // A new row for the same code must go through a new evaluation.
 const admittedInputs=new Map();
 if(admitted.size)for(const row of quotes)if(admitted.has(row?.code)){
  const speed=discoverySpeedReceipt(row,now);
  if(speed)admittedInputs.set(row.code,[speed.recordId,speed.priceRecordId,...quoteFields.map(k=>row[k])]);
 }
 const candidates=new Map();for(const r of candidateRows||[]){if(!candidates.has(r?.code))candidates.set(r?.code,[]);candidates.get(r?.code).push(r);}
 const settled=createSettledDailyResearchFilter(now),today=new Date(now+28800000).toISOString().slice(0,10);
 function admission(input){
  // A synchronous prepared snapshot supplies BOTH cache identity and execution.
  // No object-identity shortcut for mutable K-line or fund cache rows.
  const q=pick(input,quoteFields),speed=discoverySpeedReceipt(input,now);
  const bound=admittedInputs.get(q.code);
  const admittedHere=!!(speed&&bound&&bound[0]===speed.recordId&&bound[1]===speed.priceRecordId&&
    quoteFields.every((k,i)=>Object.is(bound[i+2],q[k]))),blocked=A.isJunkName(q.name||'')||q.suspended===true||q.tradable===false;
  if(!speed)q.speed=null;
  const sealed=!blocked&&Number.isFinite(q.pct)&&A.isLimitUp(q.code,q.name,q.pct);
  const native=blocked?[]:nativeSignals.filter(s=>s?.code===q.code&&!revoked(s)&&samePrint(s.originalQuote,q,now)&&
   typeof s.type==='string'&&Array.isArray(s.conditionEvidence)).slice(0,24).map(s=>({
    type:s.type,logic:s.logic,risk:s.risk,invalidWhen:s.invalidWhen,version:s.strategyVersion,
    conditionShape:s.conditionEvidence.map(c=>[c?.id,c?.operator,c?.threshold]),
    conditionIdentity:s.conditionEvidence.map(c=>[c?.id,c?.operator,c?.threshold,c?.value,c?.source,c?.updatedAt]),signalId:s.signalId}));
  const earlyWindow=Number.isFinite(q.pct)&&q.pct>=-1&&q.pct<2;
  const eligible=!blocked&&(admittedHere||sealed||native.length>0||earlyWindow)&&
   (native.length>0||[q.amount,q.turnover,q.floatCap].every(Number.isFinite)&&q.amount>=2e8&&q.turnover>=2&&q.turnover<=15&&q.floatCap>=35e8);
  return {q,speed,admittedHere,blocked,sealed,native,earlyWindow,eligible};
 }
 function prepare(input){
  const {q,speed,admittedHere,blocked,sealed,native,earlyWindow,eligible}=admission(input);
  let bars=null,funds=null,original=[],historyRejected=false,
   patternRows=[],patternContext=null,patternRejected=false,adjustedShapes=false,patternReason=eligible?'history-missing':'evaluator-not-eligible';
  const shapeConfig=patternConfig(),noLimit=A.hasNoLimit(q.code);
  // A revised live price voids the original admission, not an independently
  // settled adjusted pattern. Do not lend the revised price to that pattern.
  const historyOnly=!eligible&&!blocked&&!!speed&&admittedInputs.has(q.code);
  if(eligible||historyOnly){
   const snapshot=getHistory(q.code);
   // Keep the two original lookbacks independent. Dropping a revoked tail
   // and silently moving the window back one session can recreate an old hit.
   const raw=Array.isArray(snapshot?.rows)?snapshot.rows:[];
   const ordered=raw.every((b,i)=>typeof b?.date==='string'&&(!i||raw[i-1].date<b.date));
   const prior=ordered?raw.filter(b=>b.date<today):[];
   const shapeRows=prior.slice(-80),rows=shapeRows.slice(-61);
   if(snapshot!=null){
    const cutoff=Math.min(now,q.quoteAt);
    const timely=r=>dailyEvidenceAvailable(r,cutoff)&&
     ['observedAt','receivedAt'].every(k=>r[k]==null||Number.isSafeInteger(r[k])&&r[k]<=cutoff);
    const validWindow=window=>{
     if(!ordered||!timely(snapshot)||!window.every(timely))return false;
     const page={...snapshot,rows:window};
     if(raw.at(-1)?.date>=today){delete page.complete;delete page.finalized;}
     return settled(page).length===window.length;
    };
    const shapeValid=validWindow(shapeRows);
    const trendValid=shapeValid||rows.length<shapeRows.length&&validWindow(rows);
    // Public quote prices are unadjusted. Legacy absent metadata stays
    // uncertified; an explicit conflict or withdrawal cannot supply a price.
    historyRejected=!trendValid||!dailyKlineMetadataValid(snapshot,{expectedBasis:'unadjusted',rows})||
     ![snapshot,...rows].every(r=>historyIdentityValid(r,q.code))||!rows.every(historyPricesValid);
    adjustedShapes=shapeValid&&providerShapeHistory(snapshot,shapeRows,q.code,now);
    patternRejected=!shapeValid||!adjustedShapes&&(!dailyKlineMetadataValid(snapshot,{expectedBasis:'unadjusted',rows:shapeRows})||
     ![snapshot,...shapeRows].every(r=>historyIdentityValid(r,q.code)));
    // The 80-bar identity covers the original 61-bar tail as well. Encode each
    // scalar once, retaining the existing bounded cache-key budget.
    patternContext=[historyMetadata(snapshot),shapeRows.map(r=>[...patternIdentityFields.map(k=>r[k]),r.priceAdjustment?.mode])];
    patternReason=patternRejected?'history-incompatible':null;
    if(!patternRejected&&(!historyOnly||adjustedShapes))patternRows=shapeRows.map(b=>adjustedShapes?
     {...pick(b,patternBarFields),priceBasis:'qfq'}:pick(b,patternBarFields));
   }
   if(!historyOnly&&!historyRejected&&rows.length>=27){
    bars=rows.map(b=>pick(b,barFields));
    // The cache may be revised between admission and evaluation. Recheck
    // the actual receipt and identity at the quote, including in-place edits.
    const recent=trendFundWindow(getFundDays(q.code),q,bars,now);
    if(recent){
     funds=recent.map(r=>({...pick(r,['date','main','retrievedAt','sourceTimestamp']),source:r.source||r.upstream}));
    }
   }
   // A candidate from a different original print remains in its owning
   // candidate archive; it must not be relabelled as this print's match.
   original=(candidates.get(q.code)||[]).filter(c=>!revoked(c)&&samePrint(c,q,now)&&
    Number.isSafeInteger(c.quoteAt)&&c.quoteAt<=now&&now-c.quoteAt<=15000&&new Date(c.quoteAt+28800000).toISOString().slice(0,10)===today)
    .map(c=>({label:typeof c.strategy==='string'?c.strategy:typeof c.strategyName==='string'?c.strategyName:null,quoteAt:c.quoteAt,version:c.strategyVersion}))
    .filter(c=>c.label).slice(0,24);
  }
  const key=patternRejected||(historyRejected&&!adjustedShapes)?null:contextKey([today,adjustedShapes,quoteFields.map(k=>q[k]),speed?.recordId,admittedHere,blocked,sealed,earlyWindow,eligible,
   funds?.map(r=>[r.date,r.main,r.source,r.retrievedAt,r.sourceTimestamp]),noLimit,shapeConfig.glueSpread,shapeConfig.volRatio,patternReason,patternContext,
   original.map(c=>[c.label,c.quoteAt,c.version]),
   native.map(s=>[s.type,s.logic,s.risk,s.invalidWhen,s.version,s.signalId,s.conditionIdentity])]);
  function run(checks){
   capturePatternChecks(checks,{stock:adjustedShapes?{code:q.code,name:q.name}:q,rows:patternRows,config:shapeConfig,reason:patternReason});
   if(adjustedShapes&&checks?.patternChecks){
    for(const r of checks.patternChecks){r.historyBasis='qfq';r.historyThrough=patternRows.at(-1).date;}
   }
   if(!eligible)return [];
   const out=[],add=(id,family,label,reason,risk,invalidWhen)=>out.push({id:'radar/'+id,family,label,reason,risk:risk||'流动性、公司风险与正式参与资格仍需原风控核验',invalidWhen,kind:'live-observation',source:q.quoteSource,importance:3});
   // A fallback can supply a price and no native speed. Do not record a
   // negative test of a condition we could not evaluate with its inputs.
   const discoveryReady=!!speed;
   if(discoveryReady&&markRule(checks,'radar/market-discovery',admittedHere))add('market-discovery','intraday','原全市场异动筛查','原监控规则：涨幅2~8%、速度为正、换手2~15%、成交额≥2亿、流通市值≥35亿。','这些条件是行情观察，不证明持续上涨。','不再满足原全市场异动筛查或行情超过15秒');
   if(bars){
    const tr=A.trendCheck({rows:bars,fundDays:funds,price:q.price});
    const hygiene=A.trendHygiene(bars,q.price,q.floatCap),gentle=hygiene.capOk===true&&!A.trendVerdict(hygiene,'温和').jumpy;
    // Retain the original closed-bar resistance boundary, including yesterday.
    const priorHigh20=Math.max(...bars.slice(-20).map(b=>b.high));
    if(discoveryReady&&markRule(checks,'radar/prior-high',admittedHere&&q.price>priorHigh20&&hygiene.capOk===true&&!A.trendVerdict(hygiene,'强势').jumpy))add('prior-high','trend','原趋势条件：突破前高','当前原始报价超过原趋势口径（含昨日）的前高 '+priorHigh20+'；参考K线截至 '+bars.at(-1).date+'。',null,'报价不再高于原参考前高，或参考行情/公司行为发生修订');
    if(markRule(checks,'radar/small-up',gentle&&earlyWindow&&tr?.aboveMa5&&tr.up3&&tr.shrinkUp))add('small-up','latent','原连续小阳线观察','沿用原trendCheck连续上涨、缩量且站在均线之上的条件；不是买入信号。',null,'不再满足连续上涨、缩量或均线条件');
    if(funds&&markRule(checks,'radar/flow-trend',gentle&&tr?.aboveMa5&&tr.fund3d))add('flow-trend','funds','原三日资金与均线观察','原趋势条件站上均线，三日资金净流入（元） '+funds.map(r=>r.date+' '+r.main).join('、')+'，来源 '+funds[0].source+'，末次接收 '+new Date(Math.max(...funds.map(r=>r.retrievedAt))).toISOString(),'资金统计为供应商口径，不认定真实机构交易。','资金记录不连续、转负或价格失守均线');
   }
   if(markRule(checks,'radar/limit-observation',sealed))add('limit-observation','relay','涨停及连板观察','当前报价满足原涨停判据；板位与晋级研究沿用原连板模块。','涨停不代表可以买到；四连板及以上仍受原策略排除规则约束。','打开涨停、停牌、风险变化或报价过期');
   for(const c of original)add('original-'+c.label,'resonance',c.label,'同日原候选策略 '+c.label+'，原策略报价 '+new Date(c.quoteAt).toISOString()+'。','各策略可能共享同一行情，不能按命中数量提高事实置信度。','原候选撤销、跨交易日或相应证据失效');
   for(const s of native)out.push({id:'native/'+s.type,family:signalFamily(s.type),label:s.type,kind:'native-observation',conditionShape:s.conditionShape.map(c=>[...c]),reason:s.logic||'原盘中策略命中；正式通知仍须原审核',risk:s.risk||'独立风险尚需核验',invalidWhen:s.invalidWhen||'原策略条件失效',source:q.quoteSource,importance:3});
   return out.slice(0,24);
  }
  return {key,run,eligible};
 }
 const evaluate=(q,checks)=>prepare(q).run(checks);
 evaluate.requiresHistory=q=>admission(q).eligible;
 evaluate.prepare=prepare;
 evaluate.contextFor=q=>prepare(q).key;
 return evaluate;
}
module.exports={createOpportunityEvaluator};
