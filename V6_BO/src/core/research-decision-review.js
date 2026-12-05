'use strict';
// Presentation projections only. No fetching, journal writes, trading or score mutation.
const flags = {researchOnly:true,canTrade:false,canNotify:false,productionWeightsChanged:false};
const {contextVisible}=require('../strategy/research-context-evidence');
const arr = x => Array.isArray(x) ? x : [];
const finite = x => typeof x === 'number' && Number.isFinite(x);
const text = (x, max=300) => typeof x === 'string' ? x.slice(0,max) : '';
const instant = x => Number.isSafeInteger(x) && x > 0 && x < 8640000000000000;
const known = (x, at) => instant(x) && x <= at;
const hash = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x) ? x : null;
const day = x => typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0,10) === x;
const dateAt = x => new Date(x + 8*3600000).toISOString().slice(0,10);
const safeDate = (x, at) => day(x) && x <= dateAt(at) ? x : null;

function buildHypothesisTimeline(state, asOf) {
  if (!instant(asOf)) throw Error('研究时间线需要明确时点');
  const hypotheses = arr(state?.hypotheses);
  if (hypotheses.length > 500 || arr(state?.outcomes).length > 500 || arr(state?.corrections).length > 1000) throw Error('研究时间线超限');
  const visible = hypotheses.filter(h => hash(h?.hypothesisHash) && known(h.decisionAt,asOf) && known(h.recordedAt,asOf) && h.decisionAt<=h.recordedAt);
  const ids = new Set();
  if (visible.some(h => ids.has(h.hypothesisHash) || !ids.add(h.hypothesisHash))) throw Error('研究时间线身份重复');
  visible.sort((a,b) => a.decisionAt-b.decisionAt || a.recordedAt-b.recordedAt || a.hypothesisHash.localeCompare(b.hypothesisHash));

  const outcomes = arr(state?.outcomes);
  const rows = visible.map((h,i) => {
    // Preserve the first label: an invalid receipt must not be replaced by a later duplicate.
    const first = outcomes.find(o => o?.hypothesisHash === h.hypothesisHash && o.targetDate === h.targetDate);
    // A scheduled review can run later than the actual daily-close receipt.
    // Validate label maturity against its target day, never the scheduler deadline.
    const targetClose = day(h.targetDate) ? Date.parse(h.targetDate+'T15:00:00+08:00') : null;
    const outcome = targetClose !== null && first && first.knownAt>=targetClose && known(first.knownAt,asOf) && known(first.recordedAt,asOf) &&
      first.knownAt>h.decisionAt && first.knownAt<=first.recordedAt && first.recordedAt>=h.recordedAt ? first:null;
    const previous = visible[i-1], before = new Set(arr(previous?.matchedPatternIds)), after = new Set(arr(h.matchedPatternIds));
    const changes = [];
    for (const key of ['prediction','state']) if (previous && previous[key] !== h[key]) changes.push({field:key,before:text(previous[key]),after:text(h[key])});
    return {id:h.hypothesisHash,targetDate:day(h.targetDate)?h.targetDate:null,signalDate:day(h.signalDate)?h.signalDate:null,
      decisionAt:h.decisionAt,recordedAt:h.recordedAt,dueAt:instant(h.dueAt)?h.dueAt:null,
      status:outcome?'evaluated':instant(h.dueAt)&&h.dueAt<=asOf?'awaiting-evidence':'pending',
      prediction:text(h.prediction),state:text(h.state),ruleVersion:text(h.ruleVersion),evidenceBundleHash:hash(h.evidenceBundleHash),
      observationHash:hash(h.observationHash),previousId:previous?.hypothesisHash||null,changes,
      addedPatterns:[...after].filter(x=>!before.has(x)).map(x=>text(x,90)),removedPatterns:[...before].filter(x=>!after.has(x)).map(x=>text(x,90)),
      outcome:outcome?{direction:text(outcome.outcome),matched:typeof outcome.matched==='boolean'?outcome.matched:null,knownAt:outcome.knownAt,recordedAt:outcome.recordedAt,evidenceBundleHash:hash(outcome.evidenceBundleHash)}:null,
      corrections:outcome?arr(state?.corrections).filter(c=>c?.hypothesisHash===h.hypothesisHash&&known(c.knownAt,asOf)&&known(c.recordedAt,asOf)&&c.knownAt>=targetClose&&c.knownAt>h.decisionAt&&c.knownAt<=c.recordedAt&&c.recordedAt>=outcome.recordedAt).length:0};
  });
  return {total:rows.length,limit:50,truncated:rows.length>50,rows:rows.slice(-50),...flags,
    meaning:'冻结研究判断的变化记录；不同目标日的差异不等于因果解释，结果修订不重写首次评价'};
}

// Review the reported condition against its original, decision-time reference.
// Keep the legacy reported counts for historical compatibility, but never let
// a raw pass flag substitute for a trace. No source or statistical certification.
function reviewConditionTraces(evaluations,{asOf,symbol}={}){
 const bounded=arr(evaluations),rows=[],refs=new Map();
 const counts={support:0,opposition:0,missing:0,disabled:0};
 const primitive=v=>finite(v)||typeof v==='boolean'||typeof v==='string'&&v.trim()!=='';
 function compare(c){
  const v=c.value,t=c.threshold;
  switch(c.op){
   case 'gt':case '>':return finite(v)&&finite(t)?v>t:null;
   case 'gte':case '>=':return finite(v)&&finite(t)?v>=t:null;
   case 'lt':case '<':return finite(v)&&finite(t)?v<t:null;
   case 'lte':case '<=':return finite(v)&&finite(t)?v<=t:null;
   case 'eq':case '===':return primitive(v)&&primitive(t)?v===t:null;
   case '!==':return primitive(v)&&primitive(t)?v!==t:null;
   case 'between':return finite(v)&&Array.isArray(t)&&t.length===2&&t.every(finite)&&t[0]<=t[1]?v>=t[0]&&v<=t[1]:null;
   default:return null;
  }
 }
 let omitted=Math.max(0,bounded.length-100);
 for(const rule of bounded.slice(0,100)){
  const checks=arr(rule?.checks);omitted+=Math.max(0,checks.length-100);
  if(!checks.length){rows.push({ruleId:text(rule?.id,90),field:null,status:rule?.status==='disabled'?'disabled':'missing',reason:'NO_ORIGINAL_CONDITIONS',source:null,evidenceId:null,version:text(rule?.version,120)||null,availableAt:null});continue;}
  for(const c of checks.slice(0,100)){
   const e=c?.evidence,field=text(c?.field,90)||null,source=text(e?.source,160).trim()||null,id=text(e?.evidenceId,200).trim()||null;
   let reason=null;
   if(rule?.status==='disabled')reason='DISABLED';
   else if(!c||c.missing||typeof c.pass!=='boolean')reason='ORIGINAL_CONDITION_UNKNOWN';
   else if(!field||!source||!id||!e||typeof e.evidenceId!=='string'||e.evidenceId.length>=200||typeof e.source!=='string'||e.source.length>160)reason='MISSING_ORIGINAL_REFERENCE';
   else if(!instant(asOf)||!contextVisible(e,asOf)||![e.observedAt,e.availableAt,e.recordedAt].every(t=>known(t,asOf))||e.observedAt>e.availableAt||e.availableAt>e.recordedAt)reason='INVALID_OR_LATE_EVIDENCE';
   else if(e.expiresAt!=null&&(!instant(e.expiresAt)||e.expiresAt<=asOf))reason='EXPIRED_EVIDENCE';
   else if(!/^\d{6}$/.test(symbol||'')||e.code!==symbol||e.symbol!=null&&e.symbol!==symbol)reason='UNBOUND_SECURITY_IDENTITY';
   else if(!primitive(c.value)||e.unit!=null&&c.unit!==e.unit||compare(c)!==c.pass)reason='CONDITION_VALUE_OR_VERDICT_CONFLICT';
   const row={ruleId:text(rule?.id,90),field,status:reason==='DISABLED'?'disabled':reason?'missing':c.pass?'support':'opposition',reason,
    source,evidenceId:id,version:text(rule?.version,120)||null,availableAt:!reason?e.availableAt:null};
   rows.push(row);
   if(!reason){
    const key=JSON.stringify([id,field]),fingerprint=JSON.stringify([c.value,c.unit??null]);
    if(!refs.has(key))refs.set(key,{fingerprints:new Set(),rows:[]});
    refs.get(key).fingerprints.add(fingerprint);refs.get(key).rows.push(row);
   }
  }
 }
 for(const g of refs.values())if(g.fingerprints.size>1)for(const row of g.rows){row.status='missing';row.reason='SAME_REFERENCE_FIELD_CONFLICT';row.availableAt=null;}
 for(const r of rows)counts[r.status]++;
 const complete=omitted===0&&counts.missing===0&&counts.support+counts.opposition>0;
 return {schemaVersion:1,scope:'reported-rule-condition-traces',asOf:instant(asOf)?asOf:null,counts,rows,omitted,complete,
  status:complete?'trace-complete-unverified':'incomplete',independenceCertified:false,independentConfirmations:null,
  providerVerified:false,calibrationCertified:false,canTrade:false,canNotify:false};
}
function summarizeConditions(evaluations,{asOf,symbol}={}) {
  const rows = arr(evaluations).slice(0,100).map(r => {
    const checks = arr(r.checks), support=checks.filter(c=>c.pass===true&&!c.missing), opposition=checks.filter(c=>c.pass===false&&!c.missing), missing=checks.filter(c=>c.missing||c.pass!==true&&c.pass!==false);

    const describe=c=>{
      const e=c.evidence,dated=instant(asOf)&&known(e?.observedAt,asOf)&&known(e?.availableAt,asOf)&&known(e?.recordedAt,asOf)&&
        e.observedAt<=e.availableAt&&e.availableAt<=e.recordedAt;
      return {field:text(c.field,90),value:c.missing?null:c.value??null,op:text(c.op,20),threshold:c.threshold??null,
        reason:text(c.missing),source:text(e?.source,160),evidenceId:text(e?.evidenceId,200),
        observedAt:dated?e.observedAt:null,availableAt:dated?e.availableAt:null,recordedAt:dated?e.recordedAt:null};
    };
    const status=r.status==='disabled'?'disabled':!checks.length||missing.length?'insufficient_data':opposition.length?'not_matched':'research_candidate';
    return {id:text(r.id,90),name:text(r.name,100),family:text(r.family,100),status,support:support.map(describe),opposition:opposition.map(describe),missing:missing.map(describe),invalidation:text(r.invalidation,500)};
  });
  const counts=Object.fromEntries(['disabled','insufficient_data','not_matched','research_candidate'].map(k=>[k,rows.filter(r=>r.status===k).length]));
  const needs=new Map();
  for(const r of rows.filter(r=>r.status!=='disabled'))for(const c of r.missing){if(!needs.has(c.field))needs.set(c.field,new Set());needs.get(c.field).add(r.id);}

  // Exact shared reference identity is a lower bound on shared data, not independence certification.
  const references=new Map();
  for(const row of rows.filter(r=>r.status!=='disabled'))for(const c of [...row.support,...row.opposition]){
    if(!c.source||!c.evidenceId||!instant(c.recordedAt)||c.evidenceId.length>=200)continue;
    if(!references.has(c.evidenceId))references.set(c.evidenceId,{strategies:new Set(),fields:new Set(),sources:new Set()});
    const ref=references.get(c.evidenceId);ref.strategies.add(row.id);ref.fields.add(c.field);ref.sources.add(c.source);
  }
  const sharedEvidenceGroups=[...references.entries()].filter(([,g])=>g.strategies.size>1)
    .slice(0,100).map(([evidenceId,g])=>({evidenceId,strategies:[...g.strategies],fields:[...g.fields],sources:[...g.sources]}));
  const counterfactual=sharedEvidenceGroups.map(g=>{
    const affected=rows.filter(r=>r.status!=='disabled'&&[...r.support,...r.opposition].some(c=>c.evidenceId===g.evidenceId&&instant(c.recordedAt)));
    const affectedIds=new Set(affected.map(r=>r.id));
    const after=Object.fromEntries(Object.keys(counts).map(k=>[k,0]));
    for(const row of rows)after[affectedIds.has(row.id)?'insufficient_data':row.status]++;
    return {evidenceId:g.evidenceId,affectedStrategies:[...affectedIds],before:{...counts},after,
      candidateCoverageChange:after.research_candidate-counts.research_candidate,
      returnDelta:null,causalContribution:null,canTrade:false};
  });
  return {counterfactual:{status:counterfactual.length?'shared-reference-withholding':'no-shared-reference',
      rows:counterfactual,scoreRecomputed:false,independentEconomicValueVerified:false,
      basis:'同一原规则条件，撤去一个已知共享证据引用后只标未知；不重新训练、不反转条件、不计算买卖许可',canTrade:false},
    reportedCountsOnly:true,traceReview:reviewConditionTraces(evaluations,{asOf,symbol}),
    total:rows.length,counts,rows,missingFields:[...needs].map(([field,ids])=>({field,strategies:[...ids]})),
    sharedEvidenceGroups,independenceCertified:false,independentConfirmations:null,
    independenceNote:'仅披露完全一致且时点有效的共享证据引用；不同引用或供应商不证明独立，未认证独立确认次数。',
    mixedConditions:rows.some(r=>r.status==='research_candidate')&&rows.some(r=>r.status==='not_matched'),
    meaning:'同一股票的规则覆盖分布；不是全市场选股淘汰数量，不将相关策略重复计为独立票数'};
}

function summarizeRuleDisagreement(systems) {
  const rows=[];
  function add(id,label,s,coverageOnly=false){
    const rules=arr(s?.rules||s?.dimensions), available=s?.available!==false && rules.length>0;
    const state=r=>available&&['pass','fail'].includes(r?.status)?r.status:'unknown';
    const labelOf=r=>text(r?.label||r?.id,100);
    const counts={pass:0,fail:0,unknown:0};
    for(const r of rules)counts[state(r)]++;
    rows.push({id,label,available,coverageOnly,counts,
      support:coverageOnly?[]:rules.filter(r=>state(r)==='pass').map(labelOf),
      opposition:coverageOnly?[]:rules.filter(r=>state(r)==='fail').map(labelOf),
      missing:rules.filter(r=>state(r)==='unknown').map(labelOf),
      reason:!available?text(s?.reason)||'未提供可核对条件':coverageOnly?'八字维度的pass表示有评分证据，不自动解释为看多':'条件命中与未命中分别保留'});
  }
  add('fourteen','十四条',systems?.fourteen);add('bazi','八字口诀',systems?.bazi,true);
  arr(systems?.gpt).forEach((s,i)=>add('gpt-'+i,'GPT · '+text(s.name,80),s));add('python','Python 三轮',systems?.python);
  return {rows,mixedConditions:rows.some(r=>r.support.length)&&rows.some(r=>r.opposition.length),
    rankingModified:false,combinedScore:null,probability:null,
    note:'显示条件分歧，不把不同门槛当作买卖投票；缺失保持未知，四体系评分不相加'};
}

function buildScreeningFunnel(items) {
  let remaining=arr(items).slice();
  const steps=[];
  const stages=[
    ['quality','来源与数据质量',x=>x.quality?.usable,x=>arr(x.quality?.errors).join('；')||'来源或数据证据不足'],
    ['risk','原有风险过滤',x=>typeof x.blockedBySafety==='boolean'?!x.blockedBySafety:null,x=>arr(x.strategy?.riskFilter?.reasons).join('；')||'原有安全条件未通过'],
    ['strategy','原有策略条件',x=>x.strategy?.pass,()=> '原有策略条件未通过或缺少评估'],
    ['eligibility','原有候选资格',x=>x.tradable,x=>x.quality?.fresh===false?'数据不满足原有时效要求':'候选资格未通过或未知']
  ];
  for(const [id,label,test,reason]of stages){
    const before=remaining.length,rejected=remaining.filter(x=>test(x)!==true);
    remaining=remaining.filter(x=>test(x)===true);
    steps.push({id,label,before,after:remaining.length,removed:rejected.length,unknown:rejected.filter(x=>test(x)!==false).length,
      samples:rejected.slice(0,5).map(x=>({symbol:text(x.symbol,20),name:text(x.name,100),reason:text(reason(x),500)}))});
  }
  // All predicates are original evaluations on the unchanged input pool.
  // Do not drop a hard gate in a trade or supply hypothetical return labels.
  const source=arr(items),knownRows=source.map(x=>stages.map(([, ,test])=>test(x)));
  const full=knownRows.filter(a=>a.every(v=>v===true)).length;
  const stageAblation=stages.map(([id,label],i)=>{
    const sole=knownRows.filter(a=>a[i]===false&&a.every((v,j)=>j===i||v===true)).length;
    const soleUnknown=knownRows.filter(a=>a[i]!==true&&a[i]!==false&&a.every((v,j)=>j===i||v===true)).length;
    const overlaps=stages.filter((_,j)=>j!==i).map(([other],k)=>{
      const j=stages.findIndex(s=>s[0]===other);
      return {stage:other,bothExplicitFailures:knownRows.filter(a=>a[i]===false&&a[j]===false).length};
    });
    return {stage:id,label,exclusiveExplicitFailures:sole,exclusiveUnknown:soleUnknown,
      sharedFailures:overlaps,completeInputPasses:full,diagnosticPassesWithoutOneExplicitGate:full+sole,
      netReturnDelta:null,canTrade:false};
  });
  return {total:source.length,remaining:remaining.length,steps,rankingModified:false,
    stageAblation:{status:source.length?'descriptive-only':'unknown',rows:stageAblation,
      knownAllStages:knownRows.filter(a=>a.every(v=>v===true||v===false)).length,
      baselinePasses:full,approvalChanged:false,canTrade:false,
      basis:'同一输入池已有原判定；未知不放行，重叠失败不相加；仅门禁敏感性，非收益消融'},
    meaning:'本次输入池按现有判定顺序对账；每只股票只在首次淘汰步骤计数，不扩张为全市场覆盖，不授予交易许可'};
}

function buildDecisionReview(result, {viewAt=result?.asOf}={}) {
  const r=result||{}, at=r.asOf;
  if(!instant(at)||!instant(viewAt)||viewAt<at)throw Error('研究详情缺少明确时点');
  const s=r.stock||{}, b=r.evidenceBundle||{}, h=r.history||{}, f=r.currentFormation||{};
  const validBundle=hash(b.hash)&&b.symbol===s.symbol&&b.provider===s.provider&&b.priceBasis===s.priceBasis&&
    
    b.observationHash===r.observation?.observationHash&&known(b.decisionAt,at)&&known(b.recordedAt,viewAt)&&b.decisionAt<=b.recordedAt;
  const refs=validBundle?arr(b.sourceRefs).slice(0,200).filter(x=>x&&hash(x.sha256)&&known(x.receivedAt,b.decisionAt))
    .map(x=>({source:text(x.source,160),sha256:x.sha256,receivedAt:x.receivedAt})):[];
  const evidence=[];
  function item(id,label,observed,source,publishedAt,receivedAt,reason,extra={}){
    evidence.push({id,label,status:observed?'observed-unverified':'unknown',source:text(source,160)||null,
      sourceTimestamp:known(publishedAt,at)?publishedAt:null,receivedAt:known(receivedAt,at)?receivedAt:null,reason,...extra});
  }
  item('daily','日K',arr(s.bars).length>0&&known(s.observedAt,at),h.source||s.source,h.sourceTimestamp,h.retrievedAt,
    '日K是历史观察；接收时间不代表供应商发布时间或实时可交易报价',{tradeDate:safeDate(h.tradeDate,at)});
  item('formation','当前价格形态',f.patterns?.usable===true&&known(f.availableAt,at),s.source,null,f.availableAt,'仅价格形态，交易资格及公司行为另验');
  item('calendar','交易日历',r.calendar?.status==='available',r.calendar?.source,null,null,text(r.calendar?.reason)||'下一交易日只取明确日历');
  item('context','市场与板块快照',!!validBundle&&b.marketContext?.status==='observed-unverified',b.marketContext?.source,b.marketContext?.sourceTimestamp,b.marketContext?.retrievedAt,
    validBundle?'与本次观察绑定的冻结上下文；各字段仍需核对日期':'封存引用与当前股票、来源、观察版本或时点不一致');
  const hypothesis=r.priceEventResearch?.currentHypothesis, frozen=r.hypothesisEvidence;
  const frozenOK=!!hash(hypothesis?.evidenceBundleHash)&&frozen?.hash===hypothesis.evidenceBundleHash&&frozen.symbol===s.symbol&&frozen.provider===s.provider&&frozen.priceBasis===s.priceBasis&&
    known(hypothesis.decisionAt,at)&&known(hypothesis.recordedAt,viewAt)&&hypothesis.decisionAt<=hypothesis.recordedAt&&
    known(frozen.decisionAt,hypothesis.decisionAt)&&known(frozen.recordedAt,hypothesis.recordedAt)&&frozen.decisionAt<=frozen.recordedAt;
  item('frozen','原判断封存证据',frozenOK,frozen?.provider,null,frozen?.recordedAt,frozenOK?'原判断单独保留，不用新上下文替换':'原判断封存证据缺失或引用不一致');
  const ruleOK=r.research36?.code===s.symbol&&known(r.research36?.asOf,at);
  const conditions=summarizeConditions(ruleOK?r.research36.evaluations:[],{asOf:ruleOK?r.research36.asOf:at,symbol:s.symbol});
  const linkage=r.linkage||{}, linkOK=linkage.tradeDate===h.tradeDate&&safeDate(h.tradeDate,at);
  const boards=linkOK?arr(linkage.memberBoards).slice(0,6).map(x=>{
    const dated=x.sameQuoteDate===true&&x.quoteDate===h.tradeDate&&known(x.membersObservedAt,at)&&known(x.quoteAt,at);
    return {code:text(x.code,30),name:text(x.name,100),category:text(x.category,30),quoteDate:safeDate(x.quoteDate,at),
      status:dated?'same-date-observation':'date-or-time-unknown',changePct:dated&&finite(x.changePct)?x.changePct:null,
      mainNetInflow:dated&&finite(x.mainNetInflow)?x.mainNetInflow:null,role:'unknown',phase:'unknown'};
  }):[];
  const event=r.priceEventResearch||{}, timeline=event.timeline||{total:0,limit:50,truncated:false,rows:[]};
  const current=arr(timeline.rows).find(x=>x.id===hypothesis?.hypothesisHash)||null;
  const blockers=arr(r.readiness?.blockers).map(x=>text(x)).filter(Boolean);
  const nextChecks=[...new Set([...blockers,...conditions.missingFields.map(x=>'补齐 '+x.field),...conditions.traceReview.rows.filter(x=>x.status==='missing').map(x=>'核对原条件证据 '+(x.field||x.ruleId)+'：'+x.reason),...(!frozenOK&&hypothesis?['核对原判断封存证据']:[])])].slice(0,50);
  const validation=event.forwardValidation||{};
  const diagnostics=[{stage:'行情观察',status:text(h.status)||'unknown'},{stage:'归档证据',status:validBundle?'linked':'unknown'},
    {stage:'研究记忆',status:text(r.memory?.status)||'unknown'},{stage:'冻结判断',status:text(event.status)||'unknown'},
    {stage:'复访安排',status:text(r.researchFollowups?.status)||'unknown'}];
  return {schemaVersion:1,mode:'research-decision-review',...flags,symbol:text(s.symbol,6),provider:text(s.provider,160),asOf:at,viewAt,
    observationRevision:r.observation?.revision??null,evidenceBundleHash:validBundle?b.hash:null,tradeDate:safeDate(h.tradeDate,at),
    evidence,sourceRefs:refs,conditions,timeline,current,
    evidenceConfidence:{schemaVersion:1,scope:'current-single-security-research-projection',asOf:at,
      dataAuthenticity:{grade:'D',reason:'本地引用与时点不等于独立供应商真实性认证'},
      engineeringReliability:{grade:'D',reason:'本报告不读取独立运行及CI回执'},
      strategyEffect:{grade:conditions.traceReview.complete?'C':'D',reason:'条件可追溯或不足，不等于独立样本外效果'},
      currentOpportunity:{grade:'D',reason:'本报告不拥有完整独立参与准入、风险及实证评价'},
      aggregateGrade:null,probability:null,canTrade:false,canNotify:false},
    action:{label:'仅研究观察',currentState:current?.status||'unknown',nextCheckAt:current?.status==='pending'?current.dueAt:null,
      dueAt:current?.dueAt||null,nextChecks,prohibited:['旧行情不能作为实时入场依据','条件分与历史匹配频率不能替代涨停概率','研究结果不触发下单或外部通知']},
    marketPosition:{boards,role:'unknown',phase:'unknown',reason:'板块归属与同日数据可解释背景；缺少角色及阶段证据时不推断龙头或主线'},
    scorecard:{objective:text(event.objective),evaluated:Number.isSafeInteger(validation.evaluated)?validation.evaluated:null,
      independentTargetDays:Number.isSafeInteger(validation.independentTargetDays)?validation.independentTargetDays:null,
      matchFrequency:finite(validation.rawCandleMatchFrequency)?validation.rawCandleMatchFrequency:null,
      brier:finite(validation.brier)?validation.brier:null,minIndependentDays:validation.minIndependentDays??null,
      meaning:'原始日K收盘相对开盘的冻结研究结果；不是账户收益、涨停概率或四体系收益排名'},
    diagnostics};
}
module.exports={buildDecisionReview,buildHypothesisTimeline,summarizeConditions,reviewConditionTraces,summarizeRuleDisagreement,buildScreeningFunnel};
