'use strict';
// Read-only projections of the ORIGINAL private research journal. Imported
// observations remain declared evidence, never a new quote feed or authority.
const {digest,canonical,appendEvent,readEvents,FLAGS}=require('./research-workspace-store');
const {scorecards}=require('./research-workspace-analytics');
const {validateEvaluationProtocol}=require('./research-evaluation-protocol');
const {isLearningTestSample}=require('../../public/nova/shortline/sample-quality.js');
const PROTOCOL='stage4-crossasset-evidence-v1';
const TASKS=['D04','D05','D06','D08','E02','F06','F07'];
const MAX_ROWS=2000;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const time=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const text=x=>typeof x==='string'&&x.length>0&&x.length<=160&&!/[\x00-\x1f\x7f<>]/.test(x);
const date=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const flags={...FLAGS,autoPromotion:false,verifiedLive:false,independentEffectVerified:false};
const list=x=>Array.isArray(x)?x:[];
function untrusted(x,depth=0){
 if(depth>24)return true;
 if(typeof x==='string')return /(?:bearer\s+[A-Za-z0-9._~-]+|(?:password|api[_-]?key|secret|cookie|token)\s*[:=]|ignore\s+(?:previous|all|system)\s+instructions|绕过.{0,8}(?:权限|风控)|忽略.{0,8}(?:指令|规则))/i.test(x);
 if(Array.isArray(x))return x.some(v=>untrusted(v,depth+1));
 return plain(x)&&Object.entries(x).some(([k,v])=>/^(?:password|passwd|secret|authorization|cookie|token|credentials|privateKey|shell|command|script)$/i.test(k)||untrusted(v,depth+1));
}
function teaching(x){return !!x&&(isLearningTestSample(x)||['fixture','synthetic-method-check'].includes(x.sampleSet)||/^合成验证股票/.test(x.name||''));}
function visible(e,asOf){return hash(e?.hash)&&time(e.recordedAt)&&e.recordedAt<=asOf&&time(e.data?.asOf)&&e.data.asOf<=e.recordedAt&&!teaching(e)&&!teaching(e.data);}
function reference(x,cutoff){
 return plain(x)&&hash(x.hash)&&text(x.source)&&time(x.publishedAt)&&time(x.receivedAt)&&
  x.publishedAt<=x.receivedAt&&x.receivedAt<=cutoff&&!teaching(x)&&
  !['conflict','withdrawn','retracted','invalidated'].some(k=>x[k]===true||x[k+'At']!=null);
}
function metric(x,cutoff){return reference(x,cutoff)&&finite(x.value)&&text(x.unit)&&time(x.valuationAt)&&x.valuationAt<=x.publishedAt;}
function out(taskId,status,fields={}){return {taskId,status,metrics:null,inputKnownAt:null,evidenceIds:[],reason:null,limits:[],...fields,...flags};}
function provenance(xs){return {inputKnownAt:xs.length?Math.max(...xs.map(x=>x.receivedAt)):null,evidenceIds:[...new Set(xs.map(x=>x.hash))]};}
function unknown(taskId,reason,fields={}){return out(taskId,'unknown',{reason,...fields});}
function pct(a,b){const v=100*(b/a-1);return a>0&&b>0&&finite(v)?v:null;}

function etfReview(rows,asOf,monthlyComparisons=[]){
 const values=list(rows).map(r=>{
  const base={symbol:r?.symbol||null,trackingIndex:r?.trackingIndex||null,premiumPct:null,shareChange:null,shareChangeScope:null,turnover:null,status:'unknown',reason:null};
  if(teaching(r)||!/^\d{6}$/.test(r?.symbol)||!reference(r.identity,asOf)||r.identity.symbol!==r.symbol)return {...base,reason:'fund-identity-not-evidenced'};
  const p=r.price,n=r.nav,s=r.shares,previous=r.previousShares,t=r.turnover;
  const refs=[r.identity],good=x=>metric(x,asOf)&&x.symbol===r.symbol;
  let premiumReason='same-valuation-price-and-nav-unavailable';
  if(good(p)&&good(n)&&p.value>0&&n.value>0&&['CNY','HKD','USD','EUR','JPY'].includes(p.currency)&&p.currency===n.currency&&p.unit==='currency-per-fund-unit'&&n.unit===p.unit&&
    p.valuationAt===n.valuationAt&&['official-nav','indicative-nav'].includes(n.kind)){
   base.premiumPct=pct(n.value,p.value);base.premiumKind=n.kind==='official-nav'?'historical-official-nav-premium':'indicative-nav-premium';refs.push(p,n);premiumReason=null;
  }
  // Fund totals include off-exchange units; listed units are a different population.
  // Legacy receipts without an explicit comparable scope remain readable, not comparable.
  if(good(s)&&good(previous)&&s.unit==='fund-units'&&s.unit===previous.unit&&
    ['total','exchange-listed','off-exchange'].includes(s.shareScope)&&s.shareScope===previous.shareScope&&
    s.value>=0&&previous.value>=0&&previous.valuationAt<s.valuationAt){
   base.shareChange=s.value-previous.value;base.shareChangeScope=s.shareScope;refs.push(s,previous);
  }
  if(good(t)&&t.unit==='CNY'&&t.value>=0){base.turnover=t.value;refs.push(t);}
  return {...base,status:base.premiumPct===null?'partial-evidence':'descriptive-imported',reason:premiumReason,...provenance(refs),
   valuationAt:base.premiumPct===null?null:p.valuationAt,netSubscriptions:null,realTimeFundFlow:null};
 });
 const monthly=list(monthlyComparisons).map(r=>{
  const base={symbol:r?.symbol||null,status:'unknown',turnoverRatio:null,months:[],inputKnownAt:null,evidenceIds:[],sourcePublishedAt:null};
  if(teaching(r)||!/^\d{6}$/.test(r?.symbol)||r.exchange!=='SZSE'||!time(r.decisionAt)||r.decisionAt>asOf||r.unit!=='万元人民币'||r.frequency!=='calendar-month'||!Array.isArray(r.months)||r.months.length!==2||r.months.some(x=>teaching(x)||teaching(x?.row)))return {...base,reason:'invalid-original-monthly-comparison'};
  const months=r.months.map(x=>({month:x?.month,receipt:x?.receipt,availableAt:x?.availableAt,row:x?.row}));
  const valid=months.every(x=>/^20\d{2}-(?:0[1-9]|1[0-2])$/.test(x.month)&&hash(x.receipt)&&time(x.availableAt)&&x.availableAt<=r.decisionAt&&x.row?.symbol===r.symbol&&finite(x.row.monthlyTurnoverWanCny)&&x.row.monthlyTurnoverWanCny>=0);
  const number=x=>Number(x.slice(0,4))*12+Number(x.slice(5)),[a,b]=months;
  if(!valid)return {...base,months,reason:'monthly-archive-or-fund-unavailable-at-query'};
  const rawRatio=a.row.monthlyTurnoverWanCny>0&&number(b.month)===number(a.month)+1&&text(a.row.trackingIndex)&&a.row.trackingIndex===b.row.trackingIndex?b.row.monthlyTurnoverWanCny/a.row.monthlyTurnoverWanCny:null;
  const ratio=finite(rawRatio)?rawRatio:null;
  return {...base,status:ratio===null?'partial-monthly-evidence':'descriptive-monthly-turnover',months,turnoverRatio:ratio,reason:ratio===null?(rawRatio===null?'non-adjacent-changed-index-or-zero-denominator':'non-finite-monthly-turnover-ratio'):null,
   inputKnownAt:Math.max(a.availableAt,b.availableAt),evidenceIds:[a.receipt,b.receipt],premiumPct:null,nav:null,netSubscriptions:null,realTimeFundFlow:null,unit:'万元人民币',frequency:'calendar-month',pointInTimeBacktestReady:false};
 });
 return out('D04',values.length||monthly.length?'research-only':'unknown',{metrics:{rows:values,covered:values.filter(x=>x.premiumPct!==null).length,denominator:values.length,monthlyComparisons:monthly,monthlyCovered:monthly.filter(x=>x.turnoverRatio!==null).length},reason:values.length||monthly.length?null:'no-original-etf-evidence',
  ...aggregateProvenance([...values,...monthly]),limits:['月成交额不是净申赎；份额变化须同一明确范围（总份额、场内或场外），且不是实时资金流。','价格与净值须同一估值时点、币种和每份单位；导入资料未认证实时或供应商独立性。','原月报归档以真实接收时间首次可知；历史报告月份不是历史公开时点，不能回填当月实时策略。']});
}
function sessionAt(s,at,market,cutoff){
 return reference(s,cutoff)&&s.market===market&&time(s.openAt)&&time(s.closeAt)&&s.openAt<s.closeAt&&s.openAt<=at&&at<=s.closeAt&&s.publishedAt<=s.openAt;
}
function ahReview(rows,asOf){
 const values=list(rows).map(r=>{
  const a=r?.a,h=r?.h,fx=r?.fx,m=r?.mapping;
  const fail=reason=>({aSymbol:a?.symbol||null,hSymbol:h?.symbol||null,premiumPct:null,status:'unknown',reason});
  if(teaching(r)||!reference(m,asOf)||!text(m.issuerId)||m.aSymbol!==a?.symbol||m.hSymbol!==h?.symbol||!/^\d{6}$/.test(a?.symbol)||!/^\d{5}$/.test(h?.symbol)||
    m.aCurrency!=='CNY'||m.hCurrency!=='HKD'||m.shareRightsComparable!==true||!finite(m.hUnitsPerAUnit)||m.hUnitsPerAUnit<=0||!time(m.validFrom)||!time(m.validThrough)||m.validFrom>m.validThrough)return fail('issuer-or-share-rights-mapping-unavailable');
  if(!metric(a,asOf)||!metric(h,asOf)||a.value<=0||h.value<=0||a.currency!=='CNY'||h.currency!=='HKD'||a.unit!=='currency-per-share'||h.unit!==a.unit||a.priceBasis!=='unadjusted'||h.priceBasis!=='unadjusted')return fail('price-currency-or-adjustment-unavailable');
  if(a.valuationAt!==h.valuationAt||a.valuationAt<m.validFrom||a.valuationAt>m.validThrough||!sessionAt(r.aSession,a.valuationAt,'CN',asOf)||!sessionAt(r.hSession,h.valuationAt,'HK',asOf))return fail('asynchronous-or-closed-market-observation');
  if(!metric(fx,asOf)||fx.value<=0||fx.baseCurrency!=='HKD'||fx.quoteCurrency!=='CNY'||fx.unit!=='CNY-per-HKD'||fx.valuationAt!==a.valuationAt)return fail('same-time-fx-evidence-unavailable');
  const comparableH=h.value*fx.value*m.hUnitsPerAUnit,premium=pct(comparableH,a.value);
  if(premium===null)return fail('non-finite-normalized-price');
  return {aSymbol:a.symbol,hSymbol:h.symbol,issuerId:m.issuerId,status:'descriptive-imported',premiumPct:premium,comparableHPriceCny:comparableH,valuationAt:a.valuationAt,...provenance([a,h,fx,m,r.aSession,r.hSession]),reason:null};
 });
 return out('D05',values.length?'research-only':'unknown',{metrics:{rows:values,covered:values.filter(x=>x.premiumPct!==null).length,denominator:values.length},reason:values.length?null:'no-original-issuer-mapped-cross-market-evidence',
  ...aggregateProvenance(values),limits:['同一发行人、股份权利、有效日期、原始价格、同一开放时点及汇率缺一时保持未知。','相对价格是描述性比较，不代表可成交或无风险套利；ECB日参考汇率不能充当同时点实时汇率。']});
}
function aggregateProvenance(rows){return {inputKnownAt:rows.some(x=>time(x.inputKnownAt))?Math.max(...rows.filter(x=>time(x.inputKnownAt)).map(x=>x.inputKnownAt)):null,evidenceIds:[...new Set(rows.flatMap(x=>list(x.evidenceIds)))]};}
function pairedChanges(row,asOf){
 if(teaching(row))return null;
 const xs=['driverBefore','driverAfter','industryBefore','industryAfter','baselineBefore','baselineAfter'].map(k=>row?.[k]);
 if(xs.some(x=>!metric(x,asOf)))return null;
 const [db,da,ib,ia,bb,ba]=xs;
 if(db.unit!==da.unit||db.seriesId!==da.seriesId||!text(db.seriesId)||db.valuationAt>=da.valuationAt||da.receivedAt>ib.valuationAt||db.receivedAt>ib.valuationAt||
  ib.valuationAt>=ia.valuationAt||ib.valuationAt!==bb.valuationAt||ia.valuationAt!==ba.valuationAt||ib.unit!==ia.unit||bb.unit!==ba.unit||ib.seriesId!==ia.seriesId||bb.seriesId!==ba.seriesId||!text(ib.seriesId)||!text(bb.seriesId)||
  [[db,da],[ib,ia],[bb,ba]].some(([a,b])=>a.currency!==b.currency))return null;
 const driverChange=da.unit==='basis-points'?da.value-db.value:pct(db.value,da.value),industryReturn=pct(ib.value,ia.value),baselineReturn=pct(bb.value,ba.value);
 if([driverChange,industryReturn,baselineReturn].some(x=>!finite(x)))return null;
 return {id:row.id,signalAt:ib.valuationAt,endAt:ia.valuationAt,driverChange,industryReturn,baselineReturn,excessReturn:industryReturn-baselineReturn,
  panelFingerprint:digest({driver:db.seriesId,driverUnit:db.unit,driverCurrency:db.currency||null,industry:ib.seriesId,industryUnit:ib.unit,industryCurrency:ib.currency||null,baseline:bb.seriesId,baselineUnit:bb.unit,baselineCurrency:bb.currency||null}),...provenance(xs)};
}
function correlation(xs,ys){
 if(xs.length<3)return null;const mx=xs.reduce((a,b)=>a+b/xs.length,0),my=ys.reduce((a,b)=>a+b/ys.length,0);
 let xx=0,yy=0,xy=0;for(let i=0;i<xs.length;i++){const x=xs[i]-mx,y=ys[i]-my;xx+=x*x;yy+=y*y;xy+=x*y;}
 const value=xy/Math.sqrt(xx*yy);return xx>0&&yy>0&&finite(value)?Math.max(-1,Math.min(1,value)):null;
}
function registeredReviewPlan(p,start,end,registrations,spec){
 return registrations.find(r=>r.trialId===(p.hypothesisId||p.id)&&r.fingerprint===p.protocolFingerprint&&r.objective===spec.objective&&r.featureFingerprint===spec.featureFingerprint&&r.datasetFingerprint===spec.datasetFingerprint&&r.registeredAt<start&&r.testStart<=start&&end<=r.testEnd)||null;
}
function sensitivityReview(plans,asOf,registrations=[]){
 const values=list(plans).map(p=>{
  const all=list(p?.rows),counts=new Map(),valid=[],excluded=[];
  for(const r of all)counts.set(r?.id,(counts.get(r?.id)||0)+1);
  for(const r of all){const id=r?.id;if(!text(id)||counts.get(id)!==1){excluded.push({id:id||null,reason:'duplicate-or-missing-pair-id'});continue;}const v=teaching(p)?null:pairedChanges(r,asOf);if(v)valid.push(v);else excluded.push({id,reason:'unavailable-mismatched-or-not-known-before-target-open'});}
  const panels=new Set(valid.map(x=>x.panelFingerprint)),dates=valid.map(x=>x.signalAt),ends=valid.map(x=>x.endAt),expected=list(p?.expectedPairIds);
  const declared=expected.length>0&&expected.length<=MAX_ROWS&&new Set(expected).size===expected.length&&expected.every(text)&&all.every(x=>plain(x)&&expected.includes(x.id))&&['positive','negative','unspecified'].includes(p.direction);
  const registered=dates.length&&panels.size===1&&declared?registeredReviewPlan(p,Math.min(...dates),Math.max(...ends),registrations,{objective:'industry-driver-matched-excess-correlation',
   featureFingerprint:digest({method:'known-before-open-driver-excess-v1',panelFingerprint:valid[0].panelFingerprint,direction:p.direction}),datasetFingerprint:digest({method:'known-before-open-driver-excess-v1',expectedPairIds:expected.slice().sort()})}):null;
  const corr=valid.length>=20&&panels.size===1?correlation(valid.map(x=>x.driverChange),valid.map(x=>x.excessReturn)):null;
  const classified=valid.map(x=>Math.sign(x.driverChange*x.excessReturn));
  return {hypothesisId:p?.hypothesisId||null,status:panels.size>1?'conflicting-panel-identity':corr===null?'insufficient-matched-evidence':'descriptive-matched-comparison',registeredBeforeObservations:!!registered,registeredAt:registered?.registeredAt||null,registrationEvidenceId:registered?.recordHash||null,
   denominator:all.length,expectedDenominator:declared?expected.length:null,missingExpectedIds:declared?expected.filter(id=>!valid.some(x=>x.id===id)):[],panelFingerprint:panels.size===1?valid[0].panelFingerprint:null,
   matched:valid.length,excluded,driverVsExcessCorrelation:corr,positiveCoMovement:classified.filter(x=>x>0).length,oppositeCoMovement:classified.filter(x=>x<0).length,noSignedCoMovement:classified.filter(x=>x===0).length,
   pairs:valid,...aggregateProvenance(valid),causalInferenceVerified:false};
 });
 return out('D06',values.length?'research-only':'unknown',{metrics:{hypotheses:values},reason:values.length?null:'no-known-before-open-industry-driver-pairs',...aggregateProvenance(values),
  limits:['价格型变量为百分比变化，利率使用基点变化；只比较公开时间早于目标开盘的资料。','相关性、相反关系和零变化并列；未证明因果、行业盈利影响或选股增益，未自动产生利好名单。','手填registeredAt不证明事前登记；须匹配原journal实际接收的完整冻结试验指纹和观察区间。']});
}
function commonStressReview(plans,asOf,registrations=[]){
 const kinds=['industry-concentration','index-contribution','cross-market-volatility','single-name-risk'];
 const values=list(plans).map(p=>{
  const declared=list(p?.expected),rows=list(p?.observations),ids=new Set(declared.map(x=>x?.id));
  if(!reference(p,asOf)||!time(p.snapshotAt)||p.snapshotAt>asOf||!time(p.registeredAt)||p.registeredAt>=p.snapshotAt||declared.length<4||ids.size!==declared.length||kinds.some(k=>!declared.some(x=>x?.kind===k))||declared.some(x=>!text(x.id)||!kinds.includes(x.kind)||!['gte','lte'].includes(x.operator)||!finite(x.threshold)||!text(x.unit)))return {status:'unknown',reason:'common-snapshot-plan-or-denominator-unavailable',planId:p?.id||null};
  const cells=declared.map(d=>{
   const matches=rows.filter(x=>x?.id===d.id),r=matches.length===1?matches[0]:null;
   const valid=metric(r,asOf)&&r.valuationAt===p.snapshotAt&&r.kind===d.kind&&r.unit===d.unit;
   return {id:d.id,kind:d.kind,status:valid?'observed':'unknown',value:valid?r.value:null,threshold:d.threshold,unit:d.unit,meets:valid?(d.operator==='gte'?r.value>=d.threshold:r.value<=d.threshold):null,...(valid?provenance([r]):{})};
  });
  const baseline=reference(p.originalMarketModel,asOf)&&p.originalMarketModel.valuationAt===p.snapshotAt&&text(p.originalMarketModel.state)?p.originalMarketModel:null;
  const covered=cells.filter(x=>x.status==='observed').length;
  const registered=registeredReviewPlan(p,p.snapshotAt,p.snapshotAt,registrations,{objective:'common-snapshot-stress-description',featureFingerprint:digest({method:'common-snapshot-stress-v1',expected:p.expected}),datasetFingerprint:digest({method:'common-snapshot-stress-v1',snapshotAt:p.snapshotAt})});
  return {planId:p.id,status:covered===declared.length&&baseline?'descriptive-common-snapshot':'incomplete-common-snapshot',snapshotAt:p.snapshotAt,denominator:declared.length,covered,cells,
   registeredBeforeSnapshot:!!registered,registeredAt:registered?.registeredAt||null,registrationEvidenceId:registered?.recordHash||null,
   jointThreshold:covered===declared.length&&baseline?cells.every(x=>x.meets):null,originalMarketState:baseline?.state||null,...aggregateProvenance(cells),baselineEvidenceId:baseline?.hash||null,causalInferenceVerified:false};
 });
 return out('D08',values.length?'research-only':'unknown',{metrics:{snapshots:values},reason:values.length?null:'no-preregistered-common-snapshot-stress-scope',...aggregateProvenance(values),
  limits:['共同截面必须覆盖所列全部指标和原市场模型，部分覆盖不认证共同压力。','事前登记只采信原journal匹配冻结协议的实际接收时点，手填时点不算；描述性共同变化不证明压力假设有效。','压力门槛是假设，不自动修改正式方向、权重或风险权限。']});
}

function protocolReview(events,asOf,imports=[]){
 const rows=events.filter(e=>e.kind==='analysis'&&visible(e,asOf)).map(e=>{
  const valid=validateEvaluationProtocol(e.data.evaluationProtocol,e.data,{recordedAt:e.recordedAt});
  return {evidenceId:e.hash,symbol:e.data.symbol,tradeDate:e.data.tradeDate,registeredAt:e.recordedAt,status:valid?(e.data.evaluationProtocol.preregistered?'preregistered-paper-protocol':'late-paper-protocol'):e.data.evaluationProtocol?'invalid-paper-protocol':'legacy-unregistered',
   protocolHash:valid?e.data.evaluationProtocol.fingerprint:null};
 });
 const blindPlans=imports.flatMap(({evidence,recordedAt,hash:recordHash})=>list(evidence.blindReviewPlans).map(p=>reviewBlindPlan(p,{recordedAt,recordHash,imports,asOf})));
 return out('F07',rows.length||blindPlans.length?'research-only':'unknown',{metrics:{rows,blindPlans,registered:rows.filter(x=>x.status==='preregistered-paper-protocol').length,legacy:rows.filter(x=>x.status==='legacy-unregistered').length,invalid:rows.filter(x=>x.status==='invalid-paper-protocol').length},
  inputKnownAt:rows.length||blindPlans.length?Math.max(...rows.map(x=>x.registeredAt),...blindPlans.map(x=>x.registeredAt)):null,evidenceIds:[...rows.map(x=>x.evidenceId),...blindPlans.map(x=>x.recordHash)],reason:rows.length||blindPlans.length?null:'no-original-analysis-protocols',
  limits:['原冻结协议保护纸面成本、日历、目标和身份；它不证明模型独立测试盲态。','模型试验须另行冻结假设/数据/基线/停止规则/阈值，并保留所有失败尝试；不能将事后注册改写为事前。']});
}
function validBlindPlan(p){
 const a=p?.acceptance;
 const accepted=plain(a)&&(
  Object.keys(a).length===2&&a.metric==='heldout-mse-vs-best-frozen-baseline'&&finite(a.minimumImprovementPct)&&a.minimumImprovementPct>=0&&a.minimumImprovementPct<=50||
  Object.keys(a).length===4&&a.metric==='matched-driver-excess-correlation'&&finite(a.minimumAbsoluteCorrelation)&&a.minimumAbsoluteCorrelation>=0&&a.minimumAbsoluteCorrelation<=1&&finite(a.maximumOppositeFraction)&&a.maximumOppositeFraction>=0&&a.maximumOppositeFraction<=1&&Number.isSafeInteger(a.minimumMatched)&&a.minimumMatched>=20&&a.minimumMatched<=MAX_ROWS||
  Object.keys(a).length===3&&a.metric==='common-snapshot-coverage'&&a.minimumCoveragePct===100&&a.requiredKinds===4);
 return plain(p)&&Object.keys(p).every(k=>['trialId','hypothesis','objective','sourceSha','datasetFingerprint','featureFingerprint','baseline','trainStart','trainEnd','validationStart','validationEnd','testStart','testEnd','maxTrials','stoppingRule','acceptance'].includes(k))&&
  text(p.trialId)&&text(p.hypothesis)&&text(p.objective)&&/^[a-f0-9]{40}$/.test(p.sourceSha)&&hash(p.datasetFingerprint)&&hash(p.featureFingerprint)&&
  Array.isArray(p.baseline)&&p.baseline.length>0&&p.baseline.length<=5&&new Set(p.baseline).size===p.baseline.length&&p.baseline.every(x=>['ridge','extraTrees','histBoost','original-four-strategies','momentum','market-index','original-market-state'].includes(x))&&
  [p.trainStart,p.trainEnd,p.validationStart,p.validationEnd,p.testStart,p.testEnd].every(time)&&p.trainStart<=p.trainEnd&&p.trainEnd<p.validationStart&&p.validationStart<=p.validationEnd&&p.validationEnd<p.testStart&&p.testStart<p.testEnd&&
  Number.isSafeInteger(p.maxTrials)&&p.maxTrials>=1&&p.maxTrials<=16&&p.stoppingRule==='fixed-cutoff-or-max-trials'&&
  accepted&&(p.objective==='industry-driver-matched-excess-correlation'?a.metric==='matched-driver-excess-correlation':p.objective==='common-snapshot-stress-description'?a.metric==='common-snapshot-coverage':a.metric==='heldout-mse-vs-best-frozen-baseline');
}
function reviewBlindPlan(p,{recordedAt,recordHash,imports,asOf}){
 const valid=validBlindPlan(p),fingerprint=valid?digest(p):null;
 const attempts=imports.flatMap(x=>list(x.evidence.ebm?.attempts)).filter(x=>x?.trialId===p?.trialId);
 const unique=new Set(attempts.map(x=>x?.attemptId)),idsValid=attempts.every(x=>text(x?.attemptId));
 const registered=valid&&p.validationEnd<recordedAt&&recordedAt<p.testStart;
 const conflict=valid&&imports.flatMap(x=>list(x.evidence.blindReviewPlans)).some(x=>x?.trialId===p.trialId&&digest(x)!==fingerprint);
 return {trialId:p?.trialId||null,recordHash,registeredAt:recordedAt,fingerprint,status:!valid?'invalid-frozen-plan':conflict?'conflicting-plan-identity':!registered?'late-unblinded-registration':!idsValid||unique.size!==attempts.length?'conflicting-attempt-identity':attempts.length>p.maxTrials?'trial-budget-exceeded':'prospective-plan-frozen',
  maxTrials:valid?p.maxTrials:null,startedAttempts:attempts.length,failedAttempts:attempts.filter(x=>x?.status==='failed').length,independentTestVerified:false,evaluationCutoff:valid?p.testEnd:null,asOf};
}
function coverageReview(events,asOf){
 const eligible=events.filter(e=>visible(e,asOf)),projected=scorecards(eligible,{asOf}),runs=new Map(eligible.filter(e=>e.kind==='analysis').map(e=>[e.hash,e]));
 const attempts=projected.attempts.filter(x=>x.horizon===5),dimensions=['regime','industry','liquidity','board','period'];
 const maps=Object.fromEntries(dimensions.map(k=>[k,new Map()]));
 for(const a of attempts){
  const d=runs.get(a.runId)?.data||{},ctx=d.stage4Context?.strata;
  const known=plain(ctx)&&time(ctx.knownAt)&&ctx.knownAt<=a.signalAt&&hash(ctx.evidenceId);
  const labels={regime:text(d.regime)?d.regime:'unknown',period:date(a.signalDate)?a.signalDate.slice(0,7):'unknown'};
  for(const k of ['industry','liquidity','board'])labels[k]=known&&text(ctx[k])?ctx[k]:'unknown';
  for(const k of dimensions){const m=maps[k],key=labels[k];if(!m.has(key))m.set(key,{stratum:key,attempts:0,eligibleCandidates:new Set(),signalDays:new Set(),maturePaperEstimates:0,unknownOrBlocked:0,preregistered:0});const b=m.get(key);b.attempts++;b.eligibleCandidates.add(a.symbol+'|'+a.signalDate);b.signalDays.add(a.signalDate);if(a.status==='paper-estimate'&&finite(a.netReturnPct))b.maturePaperEstimates++;else b.unknownOrBlocked++;if(a.preregistered)b.preregistered++;}
 }
 const map=Object.fromEntries(dimensions.map(k=>[k,[...maps[k].values()].map(x=>({...x,eligibleCandidates:x.eligibleCandidates.size,signalDays:x.signalDays.size}))]));
 return out('F06',attempts.length?'descriptive-coverage-only':'unknown',{metrics:{horizon:5,attempts:attempts.length,candidateDenominator:new Set(attempts.map(x=>x.symbol+'|'+x.signalDate)).size,coverageMap:map,independentTestVerified:false},
  inputKnownAt:runs.size?Math.max(...[...runs.values()].map(e=>e.recordedAt)):null,evidenceIds:[...new Set(attempts.map(x=>x.runId))],reason:attempts.length?'original-paper-attempts-are-not-independent-model-test': 'no-original-paper-attempts',
  limits:['分母保留未成熟、缺失、风险否决与无效协议；每个策略/版本尝试不是独立股票样本。','行业、流动性、板位缺当时已知分类时保留unknown，不从现有成分或代码猜测。','没有冻结独立测试及充分分层覆盖时拒绝优越性认证。']});
}
function validateImport(input,now){
 if(!plain(input)||Object.keys(input).some(k=>!['asOf','source','etfs','etfMonthlyArchive','ah','sensitivity','stress','blindReviewPlans','ebm','sampleSet'].includes(k))||!time(now)||!time(input.asOf)||input.asOf>now||!text(input.source)||teaching(input)||untrusted(input))throw Error('跨资产研究导入字段、时点、样本或安全边界无效');
 for(const k of ['etfs','etfMonthlyArchive','ah','sensitivity','stress','blindReviewPlans'])if(input[k]!==undefined&&(!Array.isArray(input[k])||input[k].length>100))throw Error('跨资产研究导入超过范围');
 if(input.ebm!==undefined){
  const e=input.ebm;
  if(!plain(e)||!['offline-method-check','unverified-independent-research','not-evaluated','failed'].includes(e.status)||
   ['canTrade','canNotify','autoPromotion','independentEffectVerified','promotionApproved','trainingEligible'].some(k=>e[k]!==undefined&&e[k]!==false)||
   !Array.isArray(e.attempts)||e.attempts.length>16||e.attempts.some(x=>!plain(x)||!text(x.trialId)||!text(x.attemptId)||!['failed','completed','not-evaluated'].includes(x.status)))throw Error('离线挑战回执、尝试身份或权限边界无效');
  if(['offline-method-check','unverified-independent-research'].includes(e.status)&&(!/^[a-f0-9]{40}$/.test(e.sourceSha)||!hash(e.inputFingerprint)||!hash(e.datasetFingerprint)||!hash(e.planFingerprint)||!hash(e.implementation?.runnerSha256)||!hash(e.implementation?.originalBaselineSha256)||e.upstream?.sourceSha!=='8436c972bf67128f17319963ef4a917b1532538c'||e.upstream.version!=='0.7.8'||e.upstream.license!=='MIT'))throw Error('离线挑战缺少精确来源及冻结输入指纹');
 }
 if(list(input.blindReviewPlans).some(p=>!validBlindPlan(p)))throw Error('盲态研究协议未冻结完整目标、数据、基线、时段、预算和验收阈值');
 const clean=canonical(input),bytes=Buffer.byteLength(JSON.stringify(clean));if(bytes>1024*1024)throw Error('跨资产研究导入超过1MiB');
 let count=0;function walk(x){if(++count>50000)throw Error('跨资产研究输入复杂度超限');if(Array.isArray(x))x.forEach(walk);else if(plain(x)){if(Object.hasOwn(x,'receivedAt')&&(!time(x.receivedAt)||x.receivedAt>input.asOf))throw Error('跨资产证据在导入时尚不可知');Object.values(x).forEach(walk);}}walk(clean);
 return clean;
}
function importCrossAssetEvidence({workspaceRoot,input,requestId,now=Date.now(),beforeCommit}={}){
 if(typeof beforeCommit!=='function'||beforeCommit()!==true)throw Error('跨资产导入需要原编辑授权和主实例核验');
 const clean=validateImport(input,now);
 const assertFrozen=()=>{
  const existing=readEvents(workspaceRoot).filter(e=>e.kind==='diagnostic'&&e.data.protocol===PROTOCOL).flatMap(e=>list(e.data.evidence?.blindReviewPlans));
  for(const p of list(clean.blindReviewPlans))if(existing.some(x=>x.trialId===p.trialId&&digest(x)!==digest(p)))throw Error('相同研究试验ID的冻结协议不可改写；需要登记新的试验ID');
  return true;
 };
 assertFrozen();
 const event=appendEvent(workspaceRoot,'diagnostic',{protocol:PROTOCOL,asOf:clean.asOf,evidence:clean,inputFingerprint:digest(clean),...flags},{requestId,now,beforeCommit,beforeCommitLocked:assertFrozen});
 return {ok:true,recordId:event.hash,recordedAt:event.recordedAt,reused:event.reused||false,...flags};
}
function ebmReview(records){
 const e=records.findLast(x=>x.data.evidence.ebm),r=e?.data.evidence.ebm;
 return out('E02',r?.status==='offline-method-check'?'offline-method-check':r?.status==='unverified-independent-research'?'research-only':'unknown',{metrics:r&&plain(r)?r:null,
  inputKnownAt:e?.recordedAt||null,evidenceIds:e?[e.hash]:[],reason:r?['failed','not-evaluated'].includes(r.status)?r.reason||'offline-challenger-not-evaluated':null:'no-frozen-independent-model-challenge',
  limits:['InterpretML 0.7.8 / MIT，源8436c972bf67128f17319963ef4a917b1532538c，仅隔离离线候选。','离线方法检查和合成反例不认证A股样本外增益，未取得原独立测试时不晋级、不生成概率。']});
}
function etfMonthlyEvidenceFromArchive({backgroundRoot,symbol,earlier,later,asOf=Date.now()}={}){
 if(!time(asOf)||asOf>Date.now())throw Error('原ETF月报归档查询需要实际已知截点');
 const comparison=require('./szse-etf-monthly').compareArchivedMonths({root:backgroundRoot,symbol,earlier,later,decisionAt:asOf});
 return {asOf,source:'szse-fund-original-background-archive',etfMonthlyArchive:[comparison]};
}
function registeredPlans(records,asOf){
 const imports=records.map(e=>({evidence:e.data.evidence,recordedAt:e.recordedAt,hash:e.hash}));
 return imports.flatMap(x=>list(x.evidence.blindReviewPlans).map(p=>{
  const r=reviewBlindPlan(p,{recordedAt:x.recordedAt,recordHash:x.hash,imports,asOf});
  return r.status==='prospective-plan-frozen'?{...r,testStart:p.testStart,testEnd:p.testEnd,objective:p.objective,featureFingerprint:p.featureFingerprint,datasetFingerprint:p.datasetFingerprint}:null;
 }).filter(Boolean));
}
function buildCrossAssetResearch({events=[],archive={},history=null,asOf=Date.now(),code}={}){
 if(!time(asOf)||asOf>Date.now()||!Array.isArray(events)||events.length>MAX_ROWS)throw Error('跨资产研究查询时点或事件数量无效');
 const seen=events.filter(e=>visible(e,asOf)),records=seen.filter(e=>{
  if(e.kind!=='diagnostic'||e.data.protocol!==PROTOCOL||!plain(e.data.evidence)||e.data.asOf!==e.data.evidence.asOf||!hash(e.data.inputFingerprint)||digest(e.data.evidence)!==e.data.inputFingerprint)return false;
  try{validateImport(e.data.evidence,e.recordedAt);return true;}catch{return false;}
 }),imports=records.map(e=>e.data.evidence);
 const get=k=>imports.flatMap(x=>list(x[k]));
 const scoped=seen.filter(e=>e.kind!=='analysis'||!code||e.data.symbol===code);
 const registrations=registeredPlans(records,asOf);
 const items=[etfReview(get('etfs'),asOf,get('etfMonthlyArchive')),ahReview(get('ah'),asOf),sensitivityReview(get('sensitivity'),asOf,registrations),commonStressReview(get('stress'),asOf,registrations),ebmReview(records),coverageReview(scoped,asOf),protocolReview(scoped,asOf,records.map(e=>({evidence:e.data.evidence,recordedAt:e.recordedAt,hash:e.hash})))];
 return {schemaVersion:1,protocol:PROTOCOL,asOf,code:code||null,items,inputRecords:imports.length,inputFingerprint:digest(seen.map(e=>e.hash)),originalHistoryAvailable:!!history,originalModelArchiveAvailable:!!archive&&Object.keys(archive).length>0,...flags};
}
module.exports={PROTOCOL,TASKS,buildCrossAssetResearch,importCrossAssetEvidence,validateImport,etfReview,ahReview,sensitivityReview,commonStressReview,coverageReview,protocolReview,validBlindPlan,etfMonthlyEvidenceFromArchive};
