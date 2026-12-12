import { kLearningRows } from './backtest.mjs';
import { emotion,marketAsOf } from './market.mjs';
import { settingsAt } from './settings.mjs';
import { pressureLearningTags } from '../shortline-pressure.mjs';
import { isTestSample,isLearningTestSample,sampleMatches,sampleEvidenceTime,evidenceVisibleAt,learningIdentityVisibleAt,settlementObservation,verifiedLearningObservation,uniqueEvidenceRows,candidateEvidenceReview,approvedModelEvidenceReview } from '../sample-quality.mjs';
import { stats,weightedQuartile,groupedPerformance,decayAlerts,attributionCloud } from './factor-performance.mjs';
import {dictionaryVersion,factorDictionary} from '../shortline-factor-dictionary.mjs';
import {MODEL,readNumericCheck,fitNumericModel,numericScore,projectNumeric,validModel,fingerprint,stable} from '../numeric-factor-model.mjs';
export {stats};

const MINUTE = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/;
const stages = ['训练集验证','时间外验证','样本外测试','成本压力校验','风险检查'];
const round = x => Number.isFinite(x) ? +x.toFixed(2) : null;
const now = () => new Date().toISOString();
const localTime = (when = Date.now()) => new Date(when + 8 * 3600000).toISOString().slice(0,16);
const asDate = x => String(x || '').slice(0,10);
const unique = xs => [...new Set(xs.filter(Boolean))];
const words = x => unique((Array.isArray(x) ? x : String(x || '').split(/[,，、\n]/)).map(t => String(t).trim().slice(0,100))).slice(0,64);
const id = prefix => prefix + '-' + crypto.randomUUID();
const avg = xs => xs.length ? xs.reduce((a,b) => a+b,0)/xs.length : null;
const lastVersion = state => [...(state.versions || [])].reverse().find(v => v.approvedAt && v.weights&&(state.scope==='demo'||v.sampleScope!=='demo')) || null;
function required(s,label,max=200) {
  const v = String(s ?? '').trim();
  if (!v || v.length > max) throw Error('请填写有效的' + label);
  return v;
}
function num(s,label,min,max) {
  const v = Number(s);
  if (s == null || String(s).trim() === '' || !Number.isFinite(v) || v < min || v > max) throw Error(label+'须在 '+min+' 至 '+max+' 之间');
  return v;
}
function stamp(t,label) {
  const s=required(t,label);
  if (!MINUTE.test(s) || !Number.isFinite(Date.parse(s+'Z')) || new Date(s+'Z').toISOString().slice(0,16)!==s) throw Error(label+'格式无效');
  return s;
}
function symbol(s) {
  if (typeof s!=='string'||!/^\d{6}$/.test(s)) throw Error('股票代码须为六位数字');
  return s;
}
function ordered(rows) {
  return [...rows].filter(t => t.pnl!=null && Number.isFinite(+t.pnl)).sort((a,b) => String(a.exitTime || a.exitDate || a.date).localeCompare(String(b.exitTime || b.exitDate || b.date)));
}
function strategyList(r) {return words(r.strategies?.length ? r.strategies : r.strategy);}
const dictionaryCode=k=>/^[A-Z]{2,6}-\d{2,4}$/.test(k);
function evidenceCodes(check,at){return check&&Number.isFinite(Date.parse(check.createdAt))&&Date.parse(check.createdAt)<=at&&(!check.asOf||instant(check.asOf)<=at)?words(check.factorCodes).filter(dictionaryCode):[];}
function known(r) {return unique([...words(r.factors),...words(r.knownRiskFactors),...words(r.customTags).map(t=>'自定义·'+t)]);}
function cutAt(input=Date.now()){
  if(typeof input==='number'||typeof input==='string'&&/(?:Z|[+-]\d{2}:\d{2})$/i.test(input)){
    const ms=typeof input==='number'?input:Date.parse(input);
    return Number.isFinite(ms)?localTime(ms):'';
  }
  const s=String(input||'').replace(' ','T');
  const minute=/^\d{4}-\d{2}-\d{2}$/.test(s)?s+'T00:00':s.slice(0,16);
  return MINUTE.test(minute)&&Number.isFinite(Date.parse(minute+'Z'))&&new Date(minute+'Z').toISOString().slice(0,16)===minute?minute:'';
}
function instant(s){
  if(typeof s==='number')return s;
  if(typeof s==='string'&&/(?:Z|[+-]\d\d:\d\d)$/i.test(s))return Date.parse(s);
  const point=cutAt(s);return point?Date.parse(point+':00+08:00'):NaN;
}
function policyAt(state,asOf){
  const s=settingsAt(state,asOf);
  return {decayEnabled:s.decayEnabled===true,decayHalfLifeDays:s.decayHalfLifeDays||120,settingsVersion:s.version,asOf};
}
function settlementNumeric(state,row,check){
  const entry=instant(row.entryTimestamp??row.entryTime),exit=instant(row.exitTimestamp??row.exitTime),recorded=instant(row.createdAt);
  const plans=uniqueEvidenceRows((state.plans||[]).filter(item=>item?.id===row.planId&&
    isLearningTestSample(item)===isLearningTestSample(row)&&learningIdentityVisibleAt(item,entry,{frozen:true})),
    {requireIdentity:true,testSample:isLearningTestSample}).rows;
  const plan=plans.length===1&&evidenceVisibleAt(plans[0],entry)?plans[0]:null,frozen=instant(plan?.frozenAt);
  const synthetic=item=>!item||isLearningTestSample(item);
  if(synthetic(row)||synthetic(plan)||synthetic(check)||!row.snapshotVerified||!plan||plan.code!==row.code||!check||check.code!==row.code||
      !Number.isFinite(entry)||!Number.isFinite(exit)||!Number.isFinite(recorded)||!Number.isFinite(frozen)||
      frozen>entry||exit<=entry||exit>recorded||asDate(localTime(exit))<=asDate(localTime(entry))||
      ![row.entryPrice,row.exitPrice,row.shares,row.cost,row.pnl].every(Number.isFinite)||
      row.entryPrice<=0||row.exitPrice<=0||!Number.isSafeInteger(row.shares)||row.shares<=0||row.cost<0)return null;
  const amount=(row.exitPrice-row.entryPrice)*row.shares-row.cost,grossBasis=row.entryPrice*row.shares;
  let returnBasis=grossBasis;
  if(row.paperSettlement){
    const proof=row.paperSettlement;
    if(proof.symbol!==row.code||![proof.costBasisCents,proof.realizedCents,proof.exitGrossCents,proof.exitFeeCents].every(Number.isSafeInteger)||
        !Number.isFinite(row.costBasis)||Math.abs(row.costBasis*100-proof.costBasisCents)>.001||
        proof.costBasisCents<Math.round(grossBasis*100)||proof.costBasisCents<=0||
        proof.exitGrossCents-proof.exitFeeCents-proof.costBasisCents!==proof.realizedCents||
        Math.abs(amount*100-proof.realizedCents)>1||Math.abs(row.cost-(row.costBasis-grossBasis+proof.exitFeeCents/100))>.011)return null;
    returnBasis=proof.costBasisCents/100;
  }
  const net=amount/returnBasis*100;
  if(Math.abs(row.pnl-net)>.011||Number.isFinite(row.pnlAmount)&&Math.abs(row.pnlAmount-amount)>.011)return null;
  let vector=readNumericCheck(check,state.catalog||[],entry);
  const dictionary=factorDictionary(state.catalog||[]);
  for(const id of Object.keys(vector.values))if(!dictionary.byCode.has(id)){
    delete vector.values[id];delete vector.definitions[id];delete vector.evidence[id];
  }
  if(plan.decisionAuthority==='fayo-decision-center'){
    // A workbench plan learns only from the exact observations frozen by its
    // native preparation job. An old plan without this reference stays unknown;
    // replacing the contents of a check with the same id cannot backfill it.
    const ref=plan.researchFactorReference,point=instant(ref?.decisionAt),ids=ref?.factorIds;
    if(ref?.schema!=='fayo-plan-factor-reference-v1'||ref.status!=='linked'||ref.code!==row.code||
      ref.checkId!==check.id||ref.checkId!==plan.checkId||ref.checkId!==row.checkId||ref.signalDay!==check.date||
      ref.targetDay!==plan.intendedDate||ref.decisionId!==plan.decisionId||ref.frozenAt!==plan.frozenAt||
      ref.checkCreatedAt!==check.createdAt||ref.checkAsOf!==check.asOf||ref.dictionaryVersion!==dictionaryVersion||
      !Number.isFinite(point)||point>frozen||instant(check.createdAt)>point||
      plan.decisionEvidence?.calculatedAt!==ref.decisionAt||ref.checkFingerprint!==fingerprint(check)||
      !Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||!ref.numericFactors||
      !ref.calendarEvidence||ref.calendarEvidence.from!==check.date||ref.calendarEvidence.to!==plan.intendedDate||
      ref.calendarEvidenceFingerprint!==fingerprint(ref.calendarEvidence)||
      ids.some(id=>!Number.isFinite(vector.values[id])||!vector.definitions[id]||!vector.evidence[id]))return null;
    const values=Object.fromEntries(ids.map(id=>[id,vector.values[id]]));
    const definitions=Object.fromEntries(ids.map(id=>[id,vector.definitions[id]]));
    const evidence=Object.fromEntries(ids.map(id=>[id,vector.evidence[id]]));
    if(ref.factorDefinitionFingerprint!==fingerprint(definitions)||
      ref.observationFingerprint!==fingerprint({values,definitions,evidence})||
      stable(ref.numericFactors)!==stable({values,definitions}))return null;
    vector={values,definitions,evidence};
  }
  return Object.keys(vector.values).length?{values:vector.values,definitions:vector.definitions,evidence:vector.evidence,
    checkId:check.id,knownAt:check.createdAt,signalDay:check.date,settlementKnownAt:Math.max(exit,recorded),
    returnBasis:row.paperSettlement?'original-fee-inclusive-cost-basis':'recorded-entry-gross',
    settlementFingerprint:fingerprint({entryPrice:row.entryPrice,exitPrice:row.exitPrice,shares:row.shares,cost:row.cost,pnl:row.pnl,
      pnlAmount:row.pnlAmount,returnBasis,originalSettlement:row.paperSettlement||null})}:null;
}
function rowsFor(state,asOf=Date.now(),strict=false,{selection='standard',includeTest=false,numericOnly=false}={}) {
  const cut=cutAt(asOf),end=instant(asOf);
  if(!cut||!Number.isFinite(end))return [];
  const allowTests=state.scope==='demo'||includeTest===true;
  const accept=r=>sampleMatches(r,selection)&&(allowTests||!isLearningTestSample(r));
  const manual=[],checks=new Map(),numericSignals=new Set();
  for(const c of state.checks||[]){
    if(!c||typeof c.id!=='string')continue;
    if(!checks.has(c.id))checks.set(c.id,[]);
    checks.get(c.id).push(c);
  }
  // Resolve identity BEFORE filtering by outcome maturity or quality.
  const visibleTrades=(state.trades||[]).filter(r=>learningIdentityVisibleAt(r,end)&&(allowTests||!isLearningTestSample(r)));
  const settled=uniqueEvidenceRows(visibleTrades,{requireIdentity:true,settlements:true,testSample:isLearningTestSample});
  for(const r of settled.rows){
    if(!accept(r)||strict&&(typeof r.id!=='string'||!r.id.trim()))continue;
    const observation=strict?verifiedLearningObservation(r,end):settlementObservation(r,end,{requireReceipt:true});
    if(!observation)continue;
    const knownMinute=localTime(Math.ceil(observation.knownAt/60000)*60000);
    const matching=observation.entry===null?[]:uniqueEvidenceRows((checks.get(r.checkId)||[]).filter(c=>
      isLearningTestSample(c)===isLearningTestSample(r)&&learningIdentityVisibleAt(c,observation.entry)),
      {requireIdentity:true,testSample:isLearningTestSample}).rows;
    const check=matching.length===1&&matching[0].code===r.code&&evidenceVisibleAt(matching[0],observation.entry)?matching[0]:null;
    const codes=check?evidenceCodes(check,observation.entry):[];
    const signalKey=check?.code+'/'+check?.id;
    const numericFactors=numericSignals.has(signalKey)?null:settlementNumeric(state,r,check);
    if(numericFactors)numericSignals.add(signalKey);
    manual.push({...r,numericFactors,factors:numericOnly?[]:unique([...words(r.factors),...codes,...pressureLearningTags(state,r,r.entryTime)]),labelKnownAt:knownMinute,
      learningOutcomeBasis:'recorded-settlement',...(strict?{strategies:[r.strategy],labels:r.frozenLabels||{}}:{})});
  }
  if(numericOnly)return manual.filter(row=>row.numericFactors);
  const kr=kLearningRows(state,cut.replace('T',' '),{includeTests:allowTests,quality:selection});
  const k=uniqueEvidenceRows(kr.filter(r=>{
    const at=sampleEvidenceTime(r.exitTime??r.exitDate,{dateAtClose:true});
    return accept(r)&&typeof r.pnl==='number'&&Number.isFinite(r.pnl)&&at!==null&&at<end&&
      cutAt(r.exitTime||r.exitDate+'T15:00')<cut;
  }),{requireIdentity:true}).rows.map(r=>({...r,
    labelKnownAt:cutAt(r.exitTime||r.exitDate+'T15:00'),learningOutcomeBasis:'historical-kline-return',
    trend:r.trend||r.indexTrend||r.environment,factors:unique([...words(r.factors),...pressureLearningTags(state,r,r.decisionAt)])}));
  return [...manual,...k];
}
// Read-only diagnostics use the same settlement provenance and time gates as
// candidate fitting; exposing this projection does not approve or persist a model.
export function readLearningRows(state,asOf=Date.now(),{numericOnly=false}={}) { return rowsFor(state,asOf,true,{numericOnly}); }
function factorSet(r) {
  const labelNames={cycle:'情绪',volume:'指数量能',indexPosition:'指数位置',breadth:'广度',resonance:'共振',theme:'题材',ladder:'梯队',identity:'辨识度',stockPosition:'个股位置',turnover:'换手',stockVolume:'个股量能',support:'承接',shape:'K线形态',structure:'平台结构',maState:'均线排列',volumeRun:'连续量能',relation:'量价关系',themeCycle:'题材周期',chipExchange:'筹码交换'};
  const tags=Object.entries(labelNames).filter(([k])=>r.labels?.[k]&&!['未记录','未判定','缺失','—'].includes(r.labels[k])).map(([k,l])=>l+'·'+r.labels[k]);
  return unique([...known(r),...tags,...strategyList(r).map(x=>'战法·'+x),...(r.trend?['环境·'+r.trend]:[])]);
}
function weightedScore(weights,factors) {
  const vals=unique(factors).filter(f=>Object.hasOwn(weights||{},f)).map(f=>weights[f]);
  return vals.length?round(vals.reduce((a,b)=>a+b,0)/Math.sqrt(vals.length)):0;
}
export function predict(state,input={}) {
  const asOf=input.asOf||Date.now(),cut=cutAt(asOf), factors=words(input.factors), scope=strategyList(input);
  const v=[...(state.versions||[])].reverse().find(v=>(state.scope==='demo'||v.sampleScope!=='demo')&&v.approvedAt && v.weights && Date.parse(v.approvedAt)<=instant(asOf));
  const rows=rowsFor(state,asOf,true).filter(r=>(!input.trend||input.trend===r.trend)&&(!scope.length||strategyList(r).some(s=>scope.includes(s)))&&factors.every(f=>known(r).includes(f)));
  const gate=v?.strategyThresholds?.[scope[0]]??v?.threshold??-Infinity;
  const s=stats(rows,policyAt(state,cut));
  const numericResult=v?.numericModel?numericScore(v.numericModel,input.numericFactors):null;
  const modelValid=!v?.numericModel||v.numericModel.dictionaryVersion===dictionaryVersion&&validModel(v.numericModel)&&
    stable(v.weights)===stable(v.numericModel.weights)&&v.scoringFingerprint===fingerprint(scoringState(v));
  const modelEvidenceReview=approvedModelEvidenceReview(state,v,instant(asOf));
  const needsReview=modelEvidenceReview.status==='requires-revalidation';
  // Keep the approved model and its weights. Do not silently fall back or
  // substitute a zero score for unavailable research.
  const score=needsReview?null:numericResult?(modelValid&&Number.isFinite(numericResult.score)?round(numericResult.score):null):weightedScore(v?.weights||{},factorSet(input));
  const support=v?.minSupport||6;
  const experience={asOf:Number.isFinite(instant(asOf))?instant(asOf):null,mode:'historical-conditional-review',
    mixedOutcomeBases:true,calibratedProbability:null,canTrade:false,canPromote:false,
    cohorts:['recorded-settlement','historical-kline-return'].map(basis=>{
      const sample=rows.filter(r=>r.learningOutcomeBasis===basis);
      const result=stats(sample,policyAt(state,cut));
      const references=sample.slice().sort((a,b)=>String(b.labelKnownAt).localeCompare(String(a.labelKnownAt))||String(a.id).localeCompare(String(b.id))).slice(0,12)
        .map(r=>({id:r.id,code:r.code,signalDay:r.date,knownAt:r.labelKnownAt,
          outcome:r.pnl>0?'positive':r.pnl<0?'negative':'flat',returnPct:r.pnl}));
      return {basis,...result,flat:sample.length-result.wins-result.losses,
        supportSufficient:sample.length>=support,references,referenceLimit:12};
    }),
    note:'原汇总保留历史兼容；结算与K线纸面收益分别披露，不视为同一收益口径、校准概率或因果证据'};
  experience.mixedOutcomeBases=experience.cohorts.every(c=>c.n>0);
  return {...s,score,experience,modelEvidenceReview,version:v?.number||0,factorSchema:v?.numericModel?.schema||'legacy-presence-weights',
    ...(numericResult?{modelFingerprint:v.numericModel.fingerprint,numericMissing:modelValid?numericResult.missing:['获批模型/词典/评分指纹不一致']}:{}),
    risk:needsReview?'获批研究模型的来源样本已撤销或复核，须重新独立验证':numericResult&&score===null?'已审批数值模型缺少同定义的当时观察':s.n<support?'同类样本不足':s.lossRate>=60?'同类组合亏损频率偏高':score<=gate?'低于已审批候选评分阈值':'历史样本可供参考'};
}
const scoringState=value=>({weights:value.weights,threshold:value.threshold,strategyThresholds:value.strategyThresholds,minSupport:value.minSupport,numericModel:value.numericModel||null});
const validationState=value=>({...scoringState(value),baseVersion:value.baseVersion,sourceIds:value.sourceIds,
  start:value.start,trainEnd:value.trainEnd,validationEnd:value.validationEnd,end:value.end,steps:value.steps});
function attribution(t) {
  const keys=known(t);
  const choices=t.pnl>0 ? ['共振','发酵','辨识度','换手','承接'] : ['错配','利空','兑现','杀跌','流动性','退潮'];
  return keys.filter(f=>choices.some(k=>f.includes(k))).join('、') || '待人工复核';
}
function archivePlan(state,p) {
  const checked=p.checkId ? (state.checks||[]).find(c=>c.id===p.checkId) : null;
  if(p.checkId && !checked) throw Error('校验记录不存在');
  const code=symbol(p.code),strategy=required(p.strategy,'计划战法');
  if(checked && checked.code!==code)throw Error('关联的校验记录与计划标的不一致');
  const entryMax=num(p.entryMax,'开仓价格上限',0.001,100000);
  const entryMin=p.entryMin==null||p.entryMin===''?null:num(p.entryMin,'开仓价格下限',0.001,100000);
  const stop=num(p.stop,'止损价格',0.001,100000), target=num(p.target,'止盈价格',0.001,100000);
  if(!(stop<entryMax && target>entryMax))throw Error('价格应满足止损位 < 入场上限 < 止盈位');
  if(entryMin!==null && !(stop<entryMin && entryMin<=entryMax))throw Error('价格应满足止损位 < 入场下限 ≤ 入场上限');
  const frozenAt=now(), holdUntil=p.holdUntil?stamp(p.holdUntil,'最早计划离场时间'):'';
  if(holdUntil && holdUntil<=localTime(Date.parse(frozenAt)))throw Error('计划离场时间应晚于冻结时间');
  const tradingTime=localTime(Date.parse(frozenAt)),tradeDay=asDate(tradingTime);
  if(checked?.date>tradeDay||checked?.createdAt>frozenAt)throw Error('校验记录晚于计划冻结时点');
  const visible=marketAsOf(state,tradeDay,tradingTime),close=visible.at(-1);
  const labels=close?{cycle:emotion(visible,close.date).stage,volume:close.volume,indexPosition:close.indexPosition,resonance:close.resonance,theme:close.themeType}:{cycle:'未判定'};
  const intendedDate=p.intendedDate?asDate(stamp(p.intendedDate+'T09:30','计划执行日期')):null;
  if(intendedDate && intendedDate<tradeDay)throw Error('计划执行日期早于冻结时间');
  const expectedAuctionGap=p.expectedAuctionGap!=null&&p.expectedAuctionGap!==''?num(p.expectedAuctionGap,'预期竞价涨幅',-100,100):null;
  const allowedTags=settingsAt(state,frozenAt).customTags||[];
  const customTags=words(p.customTags);
  if(customTags.some(t=>!allowedTags.includes(t)))throw Error('自定义标签须在计划冻结时已经启用');
  const plan={id:id('plan'),customTags,sampleSet:state.scope==='demo'||isTestSample(p)||isTestSample(checked)?'test':'real',labels,frozenAt,code,intendedDate,expectedAuctionGap,name:required(p.name,'标的名称',40),strategy,entryMax,maxPosition:num(p.maxPosition,'仓位上限',0.01,100),stop,target,holdUntil,logic:required(p.logic,'开仓逻辑',2000),expectedRR:round((target-entryMax)/(entryMax-stop)),checkId:checked?.id||null,trend:required(p.trend,'指数趋势',20),factors:unique([...words(p.factors).filter(k=>!dictionaryCode(k)),...words(checked?.factors),...evidenceCodes(checked,Date.parse(frozenAt))]),knownRiskFactors:unique([...words(p.knownRiskFactors),...words(checked?.risks)])};
  if(entryMin!==null)plan.entryMin=entryMin;
  if(p.decisionId!=null||p.decisionAuthority!=null){
    throw Error('权威决策计划须通过服务端准备入口生成');
  }
  state.plans.push(plan); return plan;
}
export function auditTrade(plan,t) {
  const list=[];
  function record(rule,status,evidence){list.push({rule,status,evidence});}
  const verified=plan && Date.parse(plan.frozenAt)<=Date.parse(t.entryTime+':00+08:00');
  if (!verified) {
    record('计划外交易',t.planStatus==='无开仓计划'?'触发':'资料不足',t.planStatus==='无开仓计划'?'执行记录确认开仓时无计划':'缺少成交前冻结的计划，保留历史补录标记');
    for(const rule of ['追高','超仓','违反止损','过早离场'])record(rule,'资料不足','缺少事前冻结基准');
    return list;
  }
  record('计划外交易',plan.code!==t.code?'触发':t.strategy==='未判定'?'资料不足':(t.strategies||[t.strategy]).includes(plan.strategy)?'符合':'触发','计划 '+plan.code+' / '+plan.strategy+'；执行 '+t.code+' / '+t.strategy);
  if(plan.code!==t.code) {
    for(const rule of ['追高','超仓','违反止损','过早离场'])record(rule,'资料不足','实际标的与冻结计划不同，缺少该标的对应基准');
    return list;
  }
  record('追高',t.entryPrice>plan.entryMax?'触发':'符合','买入 '+t.entryPrice+' 元，计划上限 '+plan.entryMax+' 元');
  record('超仓',t.position>plan.maxPosition?'触发':'符合','执行 '+t.position+'%，计划上限 '+plan.maxPosition+'%');
  if(t.stopAction==='可成交后继续持有')record('违反止损','触发','执行事实记录为触及止损后存在可成交窗口，仍继续持仓');
  else if(t.stopAction==='触发并执行'||t.stopAction==='未触发'&&t.exitPrice>plan.stop)record('违反止损','符合',t.stopAction+'，计划止损价 '+plan.stop);
  else record('违反止损','资料不足','计划止损 '+plan.stop+' 元，离场 '+t.exitPrice+' 元，缺少可成交窗口或触发记录');
  if(!plan.holdUntil)record('过早离场','不适用','计划未限制最早离场时间');
  else if(t.exitTime>=plan.holdUntil)record('过早离场','符合','离场时间达到计划要求');
  else if(t.exitPrice>=plan.target||t.stopAction==='触发并执行')record('过早离场','符合','提前离场满足计划止盈或止损条件');
  else if(t.stopAction==='缺少记录')record('过早离场','资料不足','已提前离场，缺少是否满足止损豁免的记录');
  else record('过早离场','触发','实际 '+t.exitTime+'，计划最早 '+plan.holdUntil);
  return list;
}
function dayGap(a,b){return (Date.parse(b)-Date.parse(a))/86400000;}
function closeTrade(state,p){
  const entryTime=stamp(p.entryTime,'买入时间'),exitTime=stamp(p.exitTime,'卖出时间');
  const at=Date.parse(entryTime+':00+08:00'),day=asDate(entryTime),code=symbol(p.code);
  const practice=state.scope==='demo'||p.sampleSet==='test';
  const matchingPlans=(state.plans||[]).filter(v=>(practice||!isTestSample(v))&&v.code===code&&Date.parse(v.frozenAt)<=at&&(v.intendedDate||asDate(localTime(Date.parse(v.frozenAt))))===day);
  const plan=p.planId?(state.plans||[]).find(v=>v.id===p.planId):matchingPlans.length===1?matchingPlans[0]:null;
  if(p.planId&&!plan)throw Error('关联计划不存在');
  const visible=marketAsOf(state,day,entryTime),last=visible.at(-1);
  const lastSession=last?.date||day;
  const check=(state.checks||[]).filter(c=>(practice||isTestSample(plan)||!isTestSample(c))&&c.code===code&&Date.parse(c.createdAt)<=at&&c.date<=day&&dayGap(c.date,day)<=7&&
    (!c.asOf||c.asOf.replace(' ','T')<=entryTime)&&(c.date===lastSession||c.date===day||plan?.checkId===c.id))
    .sort((a,b)=>b.date.localeCompare(a.date)||Date.parse(b.createdAt)-Date.parse(a.createdAt))[0];
  const strategies=check?.matches||[];
  const detected=strategies[0]||'未判定',feature=check?.capture?.features||{};
  if(exitTime<=entryTime || exitTime>localTime())throw Error('卖出时间须晚于买入，且不得晚于当前时间');
  if(plan && Date.parse(plan.frozenAt)>Date.parse(entryTime+':00+08:00'))throw Error('只能关联买入之前已冻结的计划');
  const entryPrice=num(p.entryPrice,'买入均价',0.001,100000),exitPrice=num(p.exitPrice,'卖出均价',0.001,100000);
  const shares=num(p.shares,'数量',1,1e10),cost=num(p.cost??0,'总费用',0,1e10);
  if(!Number.isSafeInteger(shares))throw Error('成交数量应为整数股');
  const pnlAmount=round((exitPrice-entryPrice)*shares-cost), pnl=round(pnlAmount/(entryPrice*shares)*100);
  const matches=(state.trades||[]).some(t=>t.code===code&&t.entryTime===entryTime&&t.exitTime===exitTime&&t.entryPrice===entryPrice&&t.exitPrice===exitPrice&&t.shares===shares&&t.cost===cost&&isTestSample(t)===(practice||isTestSample(plan)||isTestSample(check)));
  if(matches)throw Error('相同成交记录已存在');
  const labels=Object.fromEntries(Object.entries({volume:last?.volume,indexPosition:last?.indexPosition,breadth:last?.breadth,
    resonance:feature.resonance,breakRate:last?.breakRate,downLimit:last?.downLimit,premium:last?.premium,height:last?.height,
    theme:last?.themeType,ladder:feature.ladder,themeDays:feature.themeAge,assist:feature.sectorAssists,stockPosition:feature.position,
    turnover:feature.turnover,stockVolume:feature.volume,chip:feature.chipPeak,overhang:feature.lockedRatio,
    shape:feature.shape,structure:feature.structure,maState:feature.maState,volumeRun:feature.volumeRun,
    relation:feature.relation,themeCycle:feature.themeCycle,chipExchange:feature.chipExchange,leader:feature.sectorLeader}).filter(([,v])=>v!=null&&v!=='缺失'));
  const heldBars=(state.bars||[]).filter(b=>(practice||isTestSample(plan)||!isTestSample(b))&&(b.role||'stock')==='stock'&&b.code===code&&b.date.slice(0,10)>=day&&b.date.slice(0,10)<=asDate(exitTime));
  const shock=heldBars.some(b=>sampleMatches(b,'blackSwan'));
  if(p.sampleSet!=null&&!['test','real'].includes(p.sampleSet))throw Error('样本用途须为正式或测试');
  const extreme=p.quality==='不可复制极端行情'||heldBars.some(b=>sampleMatches(b,'extreme'));
  const quality=shock||p.quality==='黑天鹅'?'黑天鹅':extreme?'不可复制极端行情':'可重复样本';
  const sampleSet=state.scope==='demo'||p.sampleSet==='test'||isTestSample(plan)||isTestSample(check)||heldBars.some(isTestSample)?'test':'real';
  const t={id:id('trade'),customTags:words(plan?.customTags),sampleSet,extreme,createdAt:now(),planId:plan?.id||null,planStatus:plan?'已冻结':(p.planStatus==='无开仓计划'?p.planStatus:'历史补录'),code,name:required(p.name,'股票名称',40),entryTime,exitTime,date:asDate(entryTime),exitDate:asDate(exitTime),entryPrice,exitPrice,shares,cost,position:num(p.position,'实际仓位',0.01,100),holdDays:Math.floor((Date.parse(asDate(exitTime))-Date.parse(asDate(entryTime)))/86400000),pnl,pnlAmount,repeatable:!['黑天鹅','不可复制极端行情'].includes(quality),blackSwan:quality==='黑天鹅',quality,exitReason:required(p.exitReason,'离场类型'),strategy:detected,strategies,checkId:check?.id||null,factors:unique([...words(check?.factors||plan?.factors),...evidenceCodes(check,at),...pressureLearningTags(state,{code,date:day},entryTime)]),knownRiskFactors:check?.risks||plan?.knownRiskFactors||[],trend:check?.market?.trend||last?.trend||plan?.trend||'未记录',stopAction:p.stopAction||'缺少记录',labels,snapshotVerified:Boolean(check&&strategies.length)};
  t.labels.cycle=check?.emotion?.stage||plan?.labels?.cycle||(last?emotion(visible,last.date,entryTime).stage:'未判定');
  t.labels.overnight=t.date!==t.exitDate?'是':'否';
  t.frozenLabels={...(plan?.labels||{}),...labels,cycle:t.labels.cycle};
  t.disciplineFacts=auditTrade(plan,t);
  t.violations=t.disciplineFacts.filter(r=>r.status==='触发').map(r=>r.rule);
  t.reviewable=t.disciplineFacts.some(r=>r.status==='触发'||r.status==='符合');
  t.attribution=attribution(t);
  const explanation=p.explanation?{id:id('note'),tradeId:t.id,text:required(p.explanation,'主观解释',3000),createdAt:now()}:null;
  state.trades.push(t);
  if(explanation)state.explanations.push(explanation);
  return t;
}
function groupStats(rows,getKeys,policy={}){
  const m=new Map();
  for(const r of rows)for(const k of unique(getKeys(r))) {
    if(!m.has(k))m.set(k,[]);m.get(k).push(r);
  }
  return [...m].map(([key,values])=>({key,...stats(values,policy)})).sort((a,b)=>b.n-a.n||b.expectedReturn-a.expectedReturn);
}
export function study(rows,policy={},options={}){
  const active=rows.filter(r=>sampleMatches(r,options.selection||'standard')&&(options.includeTest===true||!isTestSample(r)));
  const single=groupStats(active,factorSet,policy);
  const leaders=new Set(single.slice(0,14).map(s=>s.key));
  const combinations=groupStats(active,r=>{
    const fs=factorSet(r).filter(x=>leaders.has(x)).sort(),keys=[];
    for(let i=0;i<fs.length;i++)for(let j=i+1;j<fs.length;j++){
      keys.push(fs[i]+' + '+fs[j]);for(let k=j+1;k<fs.length;k++)keys.push(fs[i]+' + '+fs[j]+' + '+fs[k]);
    }return keys;
  },policy);
  const byTrend=groupStats(active,r=>strategyList(r).map(s=>s+' / '+(r.trend||'未记录')) ,policy);
  const risk=groupStats(active,r=>[String(words(r.knownRiskFactors).length)+' 项风险叠加'],policy);
  const frequent=[...single,...combinations].filter(x=>x.n>=6);
  const best=frequent.filter(x=>x.expectedReturn>0&&x.winRate>=60).sort((a,b)=>b.expectedReturn-a.expectedReturn);
  const danger=frequent.filter(x=>x.expectedReturn<0&&x.lossRate>=60).sort((a,b)=>a.expectedReturn-b.expectedReturn);
  return {single,combinations,byTrend,risk,best,danger};
}
function closedAt(r){return cutAt(r.exitTime || (r.exitDate || r.date)+'T15:00');}
const performanceFactors=r=>factorSet(r).filter(f=>!f.startsWith('战法·')&&!f.startsWith('环境·'));
export function learningSnapshot(state,options={}){
  const moment=options.asOf??Date.now(),asOf=cutAt(moment);
  if(!asOf)throw Error('无效的绩效观察时间');
  const policy=policyAt(state,asOf),rows=rowsFor(state,moment,false,options);
  return {asOf,decay:policy,totals:stats(rows,policy),factorByTrend:groupedPerformance(rows,performanceFactors,'factor',policy),
    strategyByTrend:groupedPerformance(rows,strategyList,'strategy',policy),alerts:decayAlerts(rows,performanceFactors,asOf,t=>policyAt(state,t)),
    attribution:attributionCloud(rows)};
}
// A view of the original five-stage/manual approval chain, not a new
// approval or rollback route. Historic reads must not see a later decision.
export function learningGovernanceReview(state,asOf=Date.now()){
  const cut=instant(asOf),validTime=t=>t!==undefined&&t!==null&&!(typeof t==='string'&&!t.trim())&&Number.isFinite(instant(t))&&instant(t)>0&&instant(t)<=cut;
  if(!Number.isFinite(cut)||cut<=0||cut>Date.now())throw Error('学习治理查询截点无效');
  const visible=(Array.isArray(state?.candidates)?state.candidates:[]).filter(c=>validTime(c?.createdAt)&&(state.scope==='demo'||c.sampleScope!=='demo'));
  const versions=(Array.isArray(state?.versions)?state.versions:[]).filter(v=>validTime(v?.approvedAt)&&v.weights&&(state.scope==='demo'||v.sampleScope!=='demo'));
  const active=versions.at(-1)||null,activeReview=approvedModelEvidenceReview(state,active,cut);
  const identity=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
  const rows=visible.slice(-20).reverse().map(c=>{
    const steps=stages.map((name,i)=>({name,status:c.steps?.[i]?.name===name&&['通过','未通过','未运行'].includes(c.steps[i].status)?c.steps[i].status:'未知'}));
    const allPassed=Array.isArray(c.steps)&&c.steps.length===5&&steps.every(x=>x.status==='通过');
    let fingerprintStatus='legacy-unverified';
    if(c.validationFingerprint!=null||c.numericModel)try{
      fingerprintStatus=identity(c.validationFingerprint)&&c.validationFingerprint===fingerprint(validationState(c))?'matched-original-validation':'invalid';
    }catch{fingerprintStatus='invalid';}
    const source=candidateEvidenceReview(state,c,cut),decisionAt=validTime(c.decision?.at)?instant(c.decision.at):null;
    const linked=versions.filter(v=>v.candidateId===c.id);
    const approvalMatches=decisionAt!==null&&linked.length===1&&instant(linked[0].approvedAt)===decisionAt&&
      c.decision.reviewer===linked[0].reviewer&&typeof c.decision.reviewer==='string'&&!!c.decision.reviewer.trim()&&
      c.decision.reason===linked[0].reason&&typeof c.decision.reason==='string'&&!!c.decision.reason.trim()&&
      Number.isSafeInteger(c.baseVersion)&&linked[0].number===c.baseVersion+1&&
      stable(scoringState(linked[0]))===stable(scoringState(c))&&
      (!c.numericModel||linked[0].validationFingerprint===c.validationFingerprint&&linked[0].scoringFingerprint===fingerprint(scoringState(linked[0])));
    const revoked=source.status==='requires-revalidation';
    let stage=!allPassed?'five-gates-incomplete':fingerprintStatus==='invalid'?'validation-identity-invalid':revoked?'source-revalidation-required':
      source.status!=='no-known-revocation'?'source-coverage-unavailable':decisionAt===null?'awaiting-manual-review':
      approvalMatches?'manual-approval-recorded':linked.length?'approval-identity-unverified':c.status==='人工驳回'?'manual-rejection-recorded':'decision-unverified';
    return {candidateId:c.id,createdAt:c.createdAt,baseVersion:c.baseVersion??null,steps,allFivePassed:allPassed,fingerprintStatus,
      sourceStatus:source.status,affectedSources:source.affectedSources,decisionAt,approvedVersion:approvalMatches?linked[0].number:null,
      stage,currentApproved:approvalMatches&&active===linked[0],approvalAuthorizedByThisView:false,productionReleaseCertified:false};
  });
  return {schemaVersion:1,status:activeReview.status==='requires-revalidation'?'approved-source-revalidation-required':active?'approved-research-version-observed':'original-baseline-only',
    asOf:cut,scope:state.scope==='demo'?'demo':'live',activeVersion:active?.number??null,activeCandidateId:active?.candidateId??null,
    approvedAt:active?.approvedAt??null,activeSourceStatus:activeReview.status,activeAffectedSources:activeReview.affectedSources,
    rollbackReviewRequired:activeReview.status==='requires-revalidation',candidateTotal:visible.length,omittedCandidates:Math.max(0,visible.length-rows.length),rows,
    approvalPath:'original-five-gates-plus-manual-approval',prospectiveReviewRequiredForNumericUpgrade:true,automaticRollback:false,automaticPromotion:false,
    historicalDecisionsChanged:false,canTrade:false,canTrain:false,productionWeightsChanged:false,
    note:'只复核原已保存候选、五关及人工批准；撤销标签后由原预测入口暂停得分、重新验证，不自动改用旧权重，不回写历史。无已知撤销不是成熟样本或正式放行认证。'};
}
function buildCandidate(state,automatic=false,centerProposal=null){
  const clock=centerProposal?.now??Date.now();
  const all=rowsFor(state,clock,true).map(r=>r.snapshotVerified?{...r,strategies:[r.strategy]}:r);
  const previous=state.candidates?.at(-1);
  // A tested holdout is never reused for a new parameter-search attempt.
  const ranges=centerProposal?.ranges;
  const allowedTradeIds=centerProposal?new Set(centerProposal.matureTradeIds):null;
  if(ranges&&previous?.end&&ranges.train.start<=previous.end)throw Error('中心提案包含已经测试过的留出时段，请等待新的独立窗口');
  const raw=all.filter(r=>(!previous?.end || r.date>previous.end)&&(!ranges||r.date>=ranges.train.start&&r.date<=ranges.test.end&&allowedTradeIds.has(r.id)));
  const days=unique(raw.map(r=>r.date)).sort();
  function unavailable(msg){if(automatic)return null;throw Error(msg);}
  if(days.length<15||raw.length<36)return unavailable('需至少 36 条已成熟的时点样本，覆盖 15 个独立信号日。重复使用过的验证时段已排除。');
  const a=ranges?.validation.start||days[Math.floor(days.length*0.55)], b=ranges?.test.start||days[Math.floor(days.length*0.78)];
  if(centerProposal&&(instant(centerProposal.baselineApprovedAt)>=instant(a)||!Number.isFinite(centerProposal.maxTrainingLabelKnownAt)||centerProposal.maxTrainingLabelKnownAt>=instant(a)))
    throw Error('中心拟合或获批基线晚于首个留出日，不能把后来可知的权重用于该验证窗口');
  const availableBefore=(r,boundary)=>asDate(closedAt(r))<boundary&&(!r.createdAt||localTime(Date.parse(r.createdAt))<boundary)&&
    typeof r.labelKnownAt==='string'&&r.labelKnownAt<boundary;
  const inRange=(r,phase)=>!ranges||r.date>=ranges[phase].start&&r.date<=ranges[phase].end;
  const train=raw.filter(r=>r.date<a&&inRange(r,'train')&&availableBefore(r,a));
  const validation=raw.filter(r=>r.date>=a&&r.date<b&&inRange(r,'validation')&&availableBefore(r,b));
  const test=raw.filter(r=>r.date>=b&&inRange(r,'test'));
  if(train.length<12||validation.length<6||test.length<6)return unavailable('清除跨分界持仓后样本不足，训练 / 时间外 / 样本外至少需要 12 / 6 / 6 条。');
  // The time weighting policy and the fit are frozen before the first holdout.
  const trainCut=new Date(Date.parse(a+'T00:00:00Z')-60000).toISOString().slice(0,16);
  const policy=policyAt(state,trainCut);
  const groups=groupStats(train,factorSet,policy).filter(g=>g.n>=4), baseline=stats(train,policy);
  // A numeric model is fitted only to actual, reconciled net settlements whose
  // frozen check was already known at entry. K-line return labels never enter it.
  const numericModel=centerProposal?.numericModel?structuredClone(centerProposal.numericModel):!centerProposal&&state.scope!=='demo'?
    fitNumericModel(train,{dictionaryVersion,trainCutoff:a+'T00:00:00+08:00'}):null;
  if(numericModel&&(!validModel(numericModel)||numericModel.dictionaryVersion!==dictionaryVersion))throw Error('数值模型定义或冻结指纹无效');
  if(!centerProposal&&lastVersion(state)?.numericModel&&!numericModel)return unavailable('数值模型缺少足够的同定义成熟成交，当前获批版本保持不变。');
  if(numericModel){
    const eligible=[train,validation,test].map(rows=>rows.filter(row=>row.numericFactors));
    if(eligible.flat().length<36||unique(eligible.flat().map(row=>row.date)).length<15||eligible.some((rows,i)=>rows.length<(i===0?12:6)))
      return unavailable('数值模型需至少36条已核对净费用的成熟成交、15个信号日及12/6/6独立样本；行情收益标签不计入。');
  }
  // Priors shrink sparse factors back toward the training mean.
  const weights=centerProposal?{...centerProposal.weights}:numericModel?{...numericModel.weights}:Object.fromEntries(groups.map(g=>[g.key,round(Math.max(-3,Math.min(3,(g.expectedReturn-baseline.expectedReturn)*g.effectiveN/(g.effectiveN+8))))]));
  if(numericModel&&stable(weights)!==stable(numericModel.weights))throw Error('验证权重与数值模型权重不一致');
  if(centerProposal&&centerProposal.changedFactorIds.some(key=>numericModel?!train.some(row=>Number.isFinite(row.numericFactors?.values[key])):!groups.some(group=>group.key===key)))throw Error('中心调整因子缺少原训练集中的同名已观察特征，禁止猜测映射');
  const reviewRefs=centerProposal||numericModel?[]:(state.notes||[]).filter(n=>n.factor&&Object.hasOwn(weights,n.factor)&&n.tradeId&&n.createdAt&&localTime(Date.parse(n.createdAt))<a&&train.some(r=>r.id===n.tradeId&&factorSet(r).includes(n.factor)));
  // Review hypotheses count only if already recorded and backed by an actual training feature.
  for(const f of unique(reviewRefs.map(n=>n.factor))) {
    const linked=new Set(reviewRefs.filter(n=>n.factor===f).map(n=>n.tradeId));
    if(linked.size>=3) {
      const score=stats(train.filter(t=>linked.has(t.id)),policy).expectedReturn;
      weights[f]=round(weights[f]+Math.max(-0.25,Math.min(0.25,(score-baseline.expectedReturn)/10)));
    }
  }
  const scoreCache=new WeakMap();
  const score=r=>{
    if(!numericModel)return weightedScore(weights,factorSet(r));
    if(scoreCache.has(r))return scoreCache.get(r);
    const projected=projectNumeric(r.numericFactors?.values,numericModel,r.numericFactors?.definitions||{}),ids=numericModel.parameters.map(p=>p.factorId);
    const value=ids.every(id=>Number.isFinite(projected[id]))?ids.reduce((sum,id)=>sum+projected[id]*weights[id],0)/Math.sqrt(ids.length):null;
    scoreCache.set(r,value);return value;
  };
  const scorable=rows=>numericModel?rows.filter(row=>Number.isFinite(score(row))):rows;
  const threshold=Math.max(0,weightedQuartile(scorable(train),score,policy)),minSupport=6;
  const strategyThresholds=Object.create(null);
  for (const strat of unique(train.flatMap(strategyList))) {
    const group=scorable(train.filter(r=>strategyList(r).includes(strat)));
    if(group.length>=12)strategyThresholds[strat]=Math.max(threshold,weightedQuartile(group,score,policy));
  }
  const passRows=rows=>rows.filter(r=>Number.isFinite(score(r))&&score(r)>(strategyThresholds[r.strategy]??threshold));
  const steps=[];
  function gate(i,pass,evidence){
    steps.push({name:stages[i],status:pass?'通过':'未通过',evidence});
    return pass;
  }
  let chosen=[];
  for(const [i,origin] of [train,validation,test].entries()){
    chosen=passRows(origin);
    const evaluation={...policy,asOf:i===0?trainCut:i===1?b:localTime(clock)};
    const s=stats(chosen,evaluation),base=stats(numericModel?origin.filter(row=>row.numericFactors):origin,evaluation),dates=unique(chosen.map(r=>r.date));
    const pass=s.n>=minSupport&&dates.length>=3&&s.expectedReturn>0&&s.expectedReturn>=base.expectedReturn&&(i!==0||Object.values(weights).some(x=>x>0));
    if(!gate(i,pass,'选中 '+s.n+' / '+base.n+' 条，'+dates.length+' 个信号日，均值 '+val(s.expectedReturn,'%')+'，同期基准 '+val(base.expectedReturn,'%')+'。要求至少 6 条、3 日且均值为正并达到基准。'))break;
  }
  if(steps.length===3&&steps.at(-1).status==='通过'){
    const stressed=stats(chosen.map(r=>({...r,pnl:r.pnl-0.6})),{...policy,asOf:localTime(clock)});
    gate(3,stressed.expectedReturn>0,'样本外每次加扣 0.60 个百分点，净均值 '+val(stressed.expectedReturn,'%')+'，须大于零。');
  }
  if(steps.length===4&&steps.at(-1).status==='通过'){
    const tail=stats(chosen.map(r=>({...r,position:100})));
    const concentration=Math.max(...groupStats(chosen,r=>[r.code||'未知']).map(g=>g.n))/chosen.length;
    gate(4,tail.maxDrawdown<=20&&tail.worst>=-10&&concentration<=0.5,'单位仓位回撤 '+val(tail.maxDrawdown,'%')+'（≤20%），最差单笔 '+val(tail.worst,'%')+'（≥−10%），单标的占比 '+val(round(concentration*100),'%')+'（≤50%）。');
  }
  while(steps.length<stages.length)steps.push({name:stages[steps.length],status:'未运行',evidence:'等待前置环节通过'});
  const candidate={id:id('candidate'),sampleScope:state.scope==='demo'?'demo':'live',decay:policy,createdAt:now(),baseVersion:lastVersion(state)?.number||0,start:days[0],trainEnd:a,validationEnd:b,end:raw.map(r=>asDate(closedAt(r))).sort().at(-1),weights,threshold,strategyThresholds,minSupport,steps,status:steps.every(s=>s.status==='通过')?'待人工审批':'验证未通过',counts:[train.length,validation.length,test.length],sourceIds:[...train,...validation,...test].map(r=>r.id),reviewRefs:reviewRefs.map(n=>n.id)};
  candidate.factorSchema=numericModel?MODEL:'legacy-presence-weights';
  candidate.numericModel=numericModel;
  candidate.numericCoverage={status:numericModel?'evaluated-by-same-five-gates':'missing-eligible-numeric-training-evidence',
    scorableCounts:[train,validation,test].map(rows=>rows.filter(row=>numericModel?Number.isFinite(score(row)):row.numericFactors&&Object.keys(row.numericFactors.values).length).length),
    klineLabelsUsed:false};
  if(centerProposal)candidate.centerFeedback={proposalFingerprint:centerProposal.proposalFingerprint,sourceFold:centerProposal.sourceFold,
    dictionaryVersion:centerProposal.dictionaryVersion,baselineFingerprint:centerProposal.baselineFingerprint,
    trainingFingerprint:centerProposal.trainingFingerprint,inputEvidenceFingerprint:centerProposal.inputEvidenceFingerprint,
    calendarEvidenceFingerprint:centerProposal.calendarEvidenceFingerprint,
    ranges:structuredClone(ranges),changedFactorIds:[...centerProposal.changedFactorIds],sameProposedWeights:true};
  candidate.validationFingerprint=fingerprint(validationState(candidate));
  state.candidates.push(candidate);return candidate;
}

// Server-only bridge callers reconstruct this object from the locked archive.
// No learningAction accepts client weights or this internal proposal argument.
export function validateCenterCandidate(state,proposal){
  if(!proposal||state.scope==='demo'||!proposal.weights||!proposal.ranges||!Array.isArray(proposal.matureTradeIds)||
      !Array.isArray(proposal.changedFactorIds)||!proposal.changedFactorIds.length||
      !/^[a-f0-9]{64}$/.test(proposal.proposalFingerprint)||proposal.baselineVersion!==lastVersion(state)?.number)
    throw Error('中心提案的服务端来源或获批基线无效');
  for(const phase of ['train','validation','test']){
    const range=proposal.ranges[phase];
    if(!range||!/^\d{4}-\d{2}-\d{2}$/.test(range.start)||!/^\d{4}-\d{2}-\d{2}$/.test(range.end)||range.start>range.end)
      throw Error('中心提案的验证时段无效');
  }
  if(!(proposal.ranges.train.end<proposal.ranges.validation.start&&proposal.ranges.validation.end<proposal.ranges.test.start)||
      Object.values(proposal.weights).some(value=>typeof value!=='number'||!Number.isFinite(value)))throw Error('中心提案的权重或隔离窗口无效');
  if(proposal.numericModel&&(proposal.factorSchema!==MODEL||!validModel(proposal.numericModel)||
      stable(proposal.numericModel.weights)!==stable(proposal.weights)))throw Error('中心数值提案模型、定义或权重指纹不一致');
  if(approvedModelEvidenceReview(state,lastVersion(state),proposal.now??Date.now()).status==='requires-revalidation')
    throw Error('中心获批基线的来源样本已撤销或复核，须重新独立验证');
  for(const key of ['candidates','versions'])state[key]||=[];
  return buildCandidate(state,false,proposal);
}
export function learningAction(state,action,p={}){
  if(!p||typeof p!=='object')throw Error('输入格式无效');
  // A refused decision is read-only, including on older archives lacking optional arrays.
  const initialize=()=>{for(const key of ['plans','trades','explanations','candidates','versions'])state[key]||=[];};
  if(action!=='learn:decision')initialize();
  if(action==='learn:plan')return archivePlan(state,p);
  if(action==='learn:trade'){
    const t=closeTrade(state,p);buildCandidate(state,true);return t;
  }
  if(action==='learn:note'){
    const target=p.planId&&!p.tradeId?{planId:p.planId}:{tradeId:p.tradeId};
    if(target.tradeId?!state.trades.some(t=>t.id===p.tradeId):!state.plans.some(t=>t.id===p.planId))throw Error('对应的冻结计划或成交不存在');
    const record={id:id('note'),...target,text:required(p.text,'主观解释',3000),createdAt:now()};state.explanations.push(record);return record;
  }
  if(action==='learn:candidate')return buildCandidate(state);
  if(action==='learn:auto-candidate')return buildCandidate(state,true);
  if(action==='learn:decision'){
    const c=(state.candidates||[]).find(x=>x.id===p.id);
    if(!c || c.status!=='待人工审批'||c.steps.length!==5||!c.steps.every((s,i)=>s.name===stages[i]&&s.status==='通过'))throw Error('仅允许审批五项验证均已通过的候选');
    if((c.validationFingerprint||c.numericModel)&&c.validationFingerprint!==fingerprint(validationState(c)))throw Error('候选模型、定义、权重或验证记录已变化，必须重新验证');
    const reviewer=required(p.reviewer,'审批人',50),reason=required(p.reason,'审批意见',2000);
    if(!['approve','reject'].includes(p.decision))throw Error('请选择审批结论');
    if(p.decision==='approve'&&state.scope!=='demo'&&(c.sampleScope==='demo'||(state.trades||[]).some(r=>isLearningTestSample(r)&&(c.sourceIds?.includes(r.id)||c.numericModel?.sourceIds?.includes(r.id)))))throw Error('含测试样本的候选仅用于演示档案');
    if(p.decision==='approve'&&candidateEvidenceReview(state,c,Date.now()).status==='requires-revalidation')
      throw Error('候选来源样本已撤销或复核，必须重新独立验证');
    if(p.decision==='approve'&&(c.centerFeedback||c.numericModel?.adjustment)&&
      approvedModelEvidenceReview(state,lastVersion(state),Date.now()).status==='requires-revalidation')
      throw Error('中心获批基线的来源样本已撤销或复核，须重新独立验证');
    const prev=lastVersion(state)?.number||0;
    if(p.decision==='approve' && c.baseVersion!==prev)throw Error('基线版本已变更，请基于当前版本重新验证');
    initialize();
    c.decision={reviewer,reason,at:now()};
    if(p.decision==='reject'){c.status='人工驳回';return c;}
    const ver={id:id('version'),sampleScope:c.sampleScope||'live',decay:c.decay,number:prev+1,candidateId:c.id,approvedAt:c.decision.at,reviewer,reason,weights:{...c.weights},strategyThresholds:{...c.strategyThresholds},minSupport:c.minSupport,threshold:c.threshold};
    if(c.numericModel){ver.numericModel=structuredClone(c.numericModel);ver.factorSchema=MODEL;ver.validationFingerprint=c.validationFingerprint;ver.scoringFingerprint=fingerprint(scoringState(ver));}
    state.versions.push(ver);c.status='已晋级';return ver;
  }
  throw Error('未知学习操作');
}
const val=(n,suffix='')=>n==null||!Number.isFinite(+n)?'—':n+suffix;
