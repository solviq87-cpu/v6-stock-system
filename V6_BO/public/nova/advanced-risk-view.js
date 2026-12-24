import {h,button,section,field,note,empty,table,format,dateTime,professionalDetails} from './ui.js';
import {authorityReconciliationReadout} from './account-readout.mjs';
const arr=x=>Array.isArray(x)?x:[],finite=x=>typeof x==='number'&&Number.isFinite(x),val=x=>x==null?'未知':String(x);
const num=x=>finite(x)?format(x,2):'未知',pct=x=>finite(x)?format(x*100,2)+'%':'未知';
const facts=rows=>h('dl',{class:'fy-facts'},rows.map(([label,value])=>h('div',{class:'fy-fact'},h('dt',{},label),h('dd',{},val(value)))));
const reasons={
 ORIGINAL_HISTORY_UNAVAILABLE:'原历史档案尚无足够记录',ORIGINAL_HISTORY_VERSION_UNAVAILABLE:'原历史版本或接收凭据不完整',ORIGINAL_HISTORY_GATE_REJECTED:'历史未通过原多源门禁',
 ORIGINAL_TRADING_CALENDAR_UNAVAILABLE:'连续交易日日历证据不足',MISSING_HELD_OR_PLANNED_HISTORY:'部分持仓或计划缺少同口径历史',
 FEWER_THAN_SIXTY_ALIGNED_RETURNS:'少于60个对齐的历史回报样本',INSUFFICIENT_ALIGNED_EVIDENCE:'同口径、同日期的历史回报不足',FEWER_THAN_TEN_TAIL_OBSERVATIONS:'尾部不足10个样本，VaR和ES保持未知',
 ORIGINAL_PLAN_RECEIPTS_UNAVAILABLE:'尚无5秒内、匹配当前账本和原报价的计划检查回执',ORIGINAL_PLAN_SIZING_UNAVAILABLE:'原计划尚未确认数量、费用或全部门禁',
 MISSING_AUTHORITATIVE_EQUITY_BOUNDARIES:'缺少同一收益期内每次入出金前后的完整原权益边界',NO_UNIQUE_BOUNDED_XIRR:'现金流不能确认唯一的年化内部收益率',
 CAPITAL_QUOTE_OR_POLICY_UNAVAILABLE:'当前原报价、权益或压力假设尚不齐备',PRIOR_LIQUIDITY_UNAVAILABLE:'前一交易日原始成交量额证据不足',
 NO_OPEN_POSITION_RISK:'当前没有持仓可计算组合历史风险',CURRENT_PORTFOLIO_VALUATION_UNAVAILABLE:'持仓当前原始报价不齐，无法确认组合权重',
 PORTFOLIO_HISTORY_SYMBOL_BUDGET:'本次历史标的超过有界读取预算',PORTFOLIO_CONTEXT_OVER_BUDGET:'本次组合上下文超出读取预算',
 SAME_TIME_EXIT_OR_ENTRY_COST_UNAVAILABLE:'同一时点的退出、买入及成本条件不足',COMPARABLE_CANDIDATE_ALLOCATION_UNAVAILABLE:'候选无法在同等资本和原计划数量内形成可比方案',
 FEWER_THAN_TWELVE_PAIRED_HORIZONS:'少于12个相互独立、期限相同的历史区间',MISSING_CONTINUOUS_DAILY_EQUITY_EVIDENCE:'缺少连续交易日的完整权益边界',
 PENDING_CASH_RESERVATION_MISMATCH:'待买委托含费冻结资金超出账户现金',PENDING_BUY_BUDGET_UNKNOWN:'待买委托含费预算未知',
 PENDING_SELL_RESERVATION_MISMATCH:'待卖委托冻结数量与持仓不一致',ORPHAN_SELL_RESERVATION:'待卖冻结没有对应持仓',
 CORPORATE_SETTLEMENT_AMOUNT_CONFLICT:'权益结算现金与成本金额存在已证矛盾，原账户进入只读保护',
 SHARED_CASH_BUDGET_EXCEEDED:'共同可用资金不足',SHARED_GROSS_LIMIT_EXCEEDED:'共同总敞口超出原限额',
 SHARED_AFTER_FEE_GROSS_LIMIT_EXCEEDED:'含费后共同总敞口超出原限额',SHARED_AFTER_FEE_PLAN_CAP_EXCEEDED:'含费后原计划额度不足',
 SHARED_AFTER_FEE_SINGLE_LIMIT_EXCEEDED:'含费后单股额度不足',SHARED_SECTOR_BUDGET_RECHECK_REQUIRED:'共同行业额度仍需重新核验',
 SHARED_STRATEGY_BUDGET_RECHECK_REQUIRED:'共同策略额度仍需重新核验',ORIGINAL_GROSS_BASELINE_CONFLICT:'原总敞口基准不一致',
 BATCH_INDIVIDUAL_PREVIEW_UNAVAILABLE:'单笔预演尚未齐备或已被阻断',BATCH_DUPLICATE_PLAN_OR_SYMBOL:'计划、证券或原回执存在重复',
 BATCH_CASH_OR_EQUITY_UNRECONCILED:'共同现金或权益尚未对账',BATCH_OR_ACCOUNT_EVIDENCE_UNAVAILABLE:'原账户或共同预算证据不足'
};
const reason=x=>reasons[x]||(/^[A-Z0-9_]+$/.test(x||'')?'所需原始证据尚未齐备':x)||'证据不足，保持未知';
const gaps=value=>{const rows=[...new Set(arr(value).filter(Boolean))];return rows.length?h('ul',{class:'fy-muted'},rows.map(x=>h('li',{},reason(x)))):null;};
function disclosure(title,...children){return h('details',{class:'fy-details'},h('summary',{},title),...children);}
function batchBudgetView(batch){
 if(!batch)return note('尚未取得共同预算证据，逐笔重新核验。');
 const jointFlag= batch.jointlyApproved===false||batch.status==='unknown'&&batch.jointlyApproved===undefined;
 if(batch.canTrade!==false||batch.writesAccount!==false||batch.reservesCash!==false||
    batch.requiresSequentialRecheck!==true||!jointFlag)
  return note('共同预算研究用途不符，逐笔重新核验。');
 const state=batch.status==='estimated-unverified'?batch.jointBudgetStatus:'unknown';
 const status=state==='conditional-budget-exceeded'?'共同预算冲突':
  state==='conditional-cash-and-known-caps-within-limit'?'条件预算范围内，尚未获得联合审批':'共同预算证据不足';
 const codes=arr(batch.reasonCodes).slice(0,20),reference=batch.equalNotionalReference;
 const hasReference=state==='conditional-cash-and-known-caps-within-limit'&&reference?.status==='descriptive-reference'&&
  reference.canTrade===false&&reference.executionFeasibleCertified===false&&reference.covarianceOptimized===false&&
  Array.isArray(reference.rows)&&reference.rows.length>0&&reference.rows.length<=20;
 // Only read the original backend result. No browser summation, sizing,
 // reservation, policy decision or transaction is introduced here.
 return h('div',{class:'fy-stack'},note(status+'；'+codes.map(reason).join('；')+(codes.length?'；':'')+'逐笔重新核验。'),
  disclosure('共同资金与风险预算',facts([['原账户版本',batch.accountRevision],['原可用资金',num(batch.originalAvailableCash)],
   ['原冻结资金',num(batch.existingReservedCash)],['候选计划数',batch.planCount],['共同新增金额',num(batch.totalAdditionalNotional)],
   ['共同估计费用',num(batch.totalEstimatedFees)],['预演后可用资金',num(batch.availableCashAfter)],['含费后权益',num(batch.afterFeeEquity)]]),
   batch.reason?note(reason(batch.reason)):null,
   note('尚未获得联合审批；每笔仍须原账户事务逐笔重新核验。本预演不冻结资金或提交订单。'),
   hasReference?disclosure('等额研究参考',facts([['后端每项金额参考',num(reference.notionalPerPlan)],['参考后未用资金',num(reference.unusedAvailableCash)]]),
    table([{label:'原计划',value:x=>x.planId},{label:'证券',value:x=>x.symbol},{label:'原计划金额',value:x=>num(x.originalNotional)},
     {label:'后端等额参考',value:x=>num(x.referenceNotional)}],reference.rows),
    note('未按可成交手数取整；费用沿原参考预算，未进行协方差优化，不能作为成交数量。')):null));
}
function riskBudgetView(title,budget){
 if(!budget)return null;
 return disclosure(title,budget.reason?note(reason(budget.reason)):null,
  facts([['额度依据',budget.policyScope==='original-plan-effective-position-cap'?'原计划与原后台检查共同确认的有效单股上限':'原账户统一风险政策'],['政策版本',budget.policyVersion]]),
  table([{label:'额度',value:x=>({single:'单股',gross:'总敞口',sector:'行业',strategy:'策略'})[x.kind]||x.kind},{label:'上限',value:x=>finite(x.limitPct)?num(x.limitPct)+'%':'未知'},{label:'原权益下剩余额度',value:x=>num(x.remainingAtOriginalEquity)},{label:'含费后剩余额度',value:x=>num(x.remainingAfterEstimatedFee)}],arr(budget.budgets)));
}

function defensiveControls(ctx,account,onChanged){
 const state=account.defensive?.state,canEdit=ctx.role==='edit'||ctx.canEdit===true;
 const root=section('原账户防御控制','限制会在原提交、成交与自动模拟写入时检查；解除后仍须通过原报价、仓位、亏损和交易时钟门禁。');
 root.append(facts([['当前状态',state==='restricted'?'已限制新增风险':state==='open'?'未加附加限制':'未知'],['最近变更',account.defensive?.changedAt?dateTime(account.defensive.changedAt):'尚无防御审批'],['依据',account.defensive?.reason||'沿用原账户门禁']]));
 if(!canEdit||!['open','restricted'].includes(state)||!Number.isSafeInteger(account.revision))return root;
 const explanation=h('textarea',{rows:2,maxlength:240,'aria-label':'防御审批理由',placeholder:'填写检查依据与本次操作理由'}),status=note('先核对本次账户版本，再准备操作。'),review=h('div',{}),form=h('div',{class:'fy-stack','data-result-action':'defense'});
 let proposal=null,busy=false;
 const clear=()=>{proposal=null;review.replaceChildren();};
 for(const event of ['input','change'])form.addEventListener(event,e=>{e.stopPropagation();clear();});
 const stage=next=>{
  if(busy||ctx.signal?.aborted)return;
  const text=explanation.value.trim();if(!text){status.textContent='请填写本次防御操作理由。';explanation.focus();return;}
  proposal=Object.freeze({action:'set-defense',accountId:account.account,expectedRevision:account.revision,state:next,reason:text,...(next==='open'?{acknowledge:'RELEASE_DEFENSIVE_RESTRICTION'}:{})});
  const captured=proposal;
  const confirm=button(next==='open'?'确认审批解除':'确认限制新增',async()=>{
   if(busy||proposal!==captured||ctx.signal?.aborted)return;busy=true;confirm.disabled=true;cancel.disabled=true;
   try{
    await ctx.api('/api/research/order-account',{method:'POST',body:captured,signal:ctx.signal});
    if(ctx.signal?.aborted)return;clear();onChanged('防御操作已记录到原账户，请重新读取最新风险与审批回执。');
   }catch(error){if(!ctx.signal?.aborted){clear();status.textContent=(error.message||'操作未完成')+'。请重新读取并核对，不会自动重试或更新审批版本。';}}
   finally{busy=false;}
  },next==='open'?'primary':'danger');
  const cancel=button('取消',clear,'quiet');
  const box=h('section',{class:'fy-review',role:'alertdialog','aria-label':next==='open'?'审批解除防御':'限制新增风险',tabindex:'-1'},h('h3',{},next==='open'?'审批解除防御':'限制新增风险'),
   facts([['账户',account.account==='pool'?'精选模拟账户':'预选模拟账户'],['本次账户版本',account.revision],['理由',captured.reason]]),
   note(next==='open'?'服务端将重新核对原账本、冻结预算、未完成买单和原亏损证据；本次审批不会生成委托。':'确认后会阻止新增买入、待买单继续成交和新增认购支出。原撤单与符合条件的卖出仍可使用。'),h('div',{class:'fy-toolbar'},confirm,cancel));
  review.replaceChildren(box);box.focus();
 };
 form.append(field('操作理由',explanation),h('div',{class:'fy-toolbar'},button(state==='restricted'?'准备审批解除':'准备限制新增',()=>stage(state==='restricted'?'open':'restricted'),'secondary')),status,review);
 root.append(form);ctx.signal?.addEventListener('abort',clear,{once:true});return root;
}

// One identity contract for every read-only defense readout: the backend
// result must be bound to the exact original account version and fingerprint.
function defenseIdentity(r){
 const d=r?.defense;
 if(!d||d.version!=='fayo-portfolio-defense-research-v1'||d.canTrade!==false||d.writesAccount!==false||
    d.canNotify!==false||d.researchOnly!==true||!r.account||!Number.isSafeInteger(r.accountRevision)||
    !Number.isSafeInteger(r.checkedAt)||!/^[a-f0-9]{64}$/.test(r.accountEvidenceRef||'')||
    !['account','accountRevision','accountEvidenceRef','checkedAt'].every(key=>r[key]===d[key]))return null;
 return d;
}
function concentrationView(r){
 const d=defenseIdentity(r),stress=d?.reverseStress;
 const missing=why=>section('持仓集中度核对','原账户风险标准不变',note(why));
 if(!d)return missing('原账户、版本、证据指纹或核对时间无法匹配，集中度未知。');
 if(!stress||stress.canTrade!==false||stress.writesAccount!==false)return missing(reason(d.reason));
 const points=x=>finite(x)?num(x)+'%':'未知';
 const scenario=(title,rows,unavailable)=>!Array.isArray(rows)?note(unavailable):disclosure(title,
  rows.length?table([{label:'证券',value:x=>x.symbol},{label:'本股敞口（元）',value:x=>num(x.unchangedExposure)},
   {label:'其他敞口（元）',value:x=>num(x.otherExposure)},{label:'当前权重',value:x=>points(x.currentPct)},
   {label:'原门槛核对',value:x=>x.alreadyAboveLimit===true?'已超限':x.alreadyAboveLimit!==false?'未知':
     x.touchReachable===false?'假设内无法触线':x.touchReachable!==true?'未知':
     x.lossToTouch===0&&x.currentPct===stress.singlePositionLimitPct?'已触线，未超限':'未超限'},
   {label:'触线损失（元）',value:x=>num(x.lossToTouch)},{label:'其他持仓共同跌幅',value:x=>points(x.otherDeclineToTouchPct)}],rows):note('本情景无持仓记录。'));
 return section('持仓集中度核对','仅作原模拟账户压力研究，冻结买单全部成交是假设。',
  facts([['单股上限',points(stress.singlePositionLimitPct)],['原规则版本',stress.policyVersion],
    ['账户版本',d.accountRevision],['检查时间',dateTime(d.checkedAt)],['原凭据',d.accountEvidenceRef],
    ['单日亏损暂停线',points(stress.maxDailyLossPausePct)],['回撤暂停线',points(stress.maxDrawdownPausePct)]]),
  scenario('仅现有持仓',stress.heldOnly,'未取得原持仓集中度证据'),
  scenario('假设冻结买单全部成交',stress.allPendingFill,'未取得冻结买单全成证据'),
  note(stress.lossPauseReason||'缺少原前收权益或峰值时，不推算剩余风险额度。'),
  note('单股价格不变，其他持仓共同下跌。公告与避险证据须另行核对，不能据此判定安全。'));
}
// Read-only display of the five defense evidence groups already computed by
// src/core/portfolio-defense-evidence.js. No fetch, no account write, no new
// status, score or weight: a missing/incorrect field stays unknown with a reason.
function defenseReadout(r){
 const d=defenseIdentity(r);
 const root=section('组合攻防研究证据（只读）','仅原模拟账户压力研究，非概率、非成交、非权重认证');
 if(!d){root.append(note('原账户、版本、证据指纹或核对时间无法匹配，攻防证据未知。'));return root;}
 const flags=x=>x?.canTrade===false&&x.writesAccount===false;
 const points=x=>finite(x)?num(x)+'%':'未知';
 const branch=x=>x===true?'是':x===false?'否':'未知';
 const pick=(ok,x)=>ok?x:null;
 const why=x=>x?reason(x):'所需原始证据尚未齐备';
 const missing=(title,detail)=>disclosure(title,note(detail+'；保持未知。'));
 // liquidityStress: only case-level fields are read. The core strips
 // residualCents from case.rows; null/undefined is never coerced to zero.
 const liq=d.liquidityStress;
 if(!flags(liq)||liq.status!=='research-scenarios'||!Array.isArray(liq.cases))
  root.append(missing('流动性剩余敞口研究','情景状态、只读标志或情景字段不符合原研究合同：'+why(liq?.reason)));
 else root.append(disclosure('流动性剩余敞口研究',
  table([{label:'历史容量比例',value:x=>pct(x.fraction)},{label:'剩余持仓敞口（元）',value:x=>num(x.residual)},
   {label:'最大主题剩余权重',value:x=>points(x.theme)},{label:'最大单券剩余权重',value:x=>points(x.largest)},
   {label:'未知持仓数',value:x=>val(x.unknown)},
   {label:'情景状态',value:x=>x.state==='estimated-unverified'?'后端估计未验证':x.state==='partial'?'部分未知':'未知'}],
   liq.cases.map(c=>{
    const ok=c?.status==='estimated-unverified'||c?.status==='partial';
    return {fraction:pick(ok,c?.historicalCapacityFraction),residual:pick(ok,c?.residualHoldingExposure),
     theme:pick(ok,c?.largestThemeResidualWeightPct),largest:pick(ok,c?.largestResidualWeightPct),
     unknown:pick(ok,c?.unknownPositions),state:pick(ok,c?.status)};
   })),
  note('剩余持仓权重以剩余持仓市值为分母，不是账户权益仓位；不同容量情景不可相加。'+(liq.note?' '+liq.note:''))));
 // jointLoss: a historical same-day descriptive fraction, never a probability.
 const joint=d.jointLoss;
 if(!flags(joint)||joint.status!=='descriptive-unverified'||joint.independenceCertified!==false||!Array.isArray(joint.pairs))
  root.append(missing('历史同日共跌比例 / 最差十分位描述','状态、独立认证标志或证券对字段不符合原研究合同：'+why(joint?.reason)));
 else root.append(disclosure('历史同日共跌比例 / 最差十分位描述',
  table([{label:'证券对',value:x=>arr(x.symbols).length?arr(x.symbols).join(' / '):'未知'},
   {label:'最差十分位同日共跌比例（描述）',value:x=>pct(x.worstDecileCoLossFraction)},
   {label:'最差十分位样本天数',value:x=>val(x.worstDecileDays)},
   {label:'历史同日共跌比例',value:x=>pct(x.coLossFraction)},
   {label:'申报主题对照',value:x=>x.classificationComparison==='same-declared-theme'?'同一申报主题':
     x.classificationComparison==='different-declared-themes'?'不同申报主题':'未知'}],joint.pairs),
  note('历史同日共跌比例/最差十分位描述；事后统计，不是概率、危机标签、共同因子归因或独立危机认证。')));
 // heldProfitRisk: only observed-unverified, read-only rows carry values.
 const held=arr(d.heldProfitRisk),holdOk=x=>x?.status==='observed-unverified'&&flags(x);
 root.append(disclosure('浮盈回吐观察（原账本批次成本）',
  held.length?table([{label:'证券',value:x=>val(x.symbol)},
   {label:'证据状态',value:x=>holdOk(x)?'原账本观察未验证':'未知 / 证据不足'},
   {label:'抹平浮盈所需跌幅',value:x=>points(holdOk(x)?x.priceDeclineToErasePositiveUnrealizedPnlPct:null)},
   {label:'未实现盈亏（元）',value:x=>num(holdOk(x)?x.unrealizedPnl:null)},
   {label:'盯市市值（元）',value:x=>num(holdOk(x)?x.marketValue:null)}],held):note('未取得原持仓批次成本证据；保持未知。'),
  note('以原剩余批次成本与当前盯市价描述，缺项一律未知；浮盈不释放原风控，也不证明可卖。')));
 // additions: only estimated-unverified, canTrade=false, canAdd=false rows.
 const adds=arr(d.additions),addOk=x=>x?.status==='estimated-unverified'&&x.canTrade===false&&x.canAdd===false&&x.writesAccount===false;
 const addState=x=>x?.status==='estimated-unverified'&&!addOk(x)?'未知（标志不符）':
  ({'estimated-unverified':'估计未验证，不可加仓','exposure-only':'仅敞口已知，保持未知',
   'not-existing-holding':'非现有持仓，保持未知'})[x?.status]||'未知';
 root.append(disclosure('原计划追加成本研究',
  adds.length?table([{label:'原计划 / 证券',value:x=>val(x.planId)+' / '+val(x.symbol)},
   {label:'证据状态',value:addState},
   {label:'每 1% 跌幅追加损失（元）',value:x=>num(addOk(x)?x.additionalLossPerOnePct:null)},
   {label:'均价下降',value:x=>addOk(x)?branch(x.averageCostFalls):'未知'},
   {label:'追加前均价',value:x=>num(addOk(x)?x.beforeAverageCost:null)},
   {label:'追加后均价',value:x=>num(addOk(x)?x.afterAverageCost:null)}],adds):note('未取得原计划与持仓共同证据；保持未知。'),
  note('仅估计未验证行显示数值；unknown / exposure-only / not-existing-holding 保持未知，canAdd=false 不是可加仓入口。')));
 const pending=d.pending,pendingKnown=pending&&finite(pending.orderCount)&&finite(pending.remainingNotional)&&finite(pending.estimatedReservedFees);
 root.append(disclosure('未完成买单资金占用（原账户）',
  facts([['委托数',finite(pending?.orderCount)?pending.orderCount:'未知'],
   ['剩余委托金额（元）',num(pending?.remainingNotional)],['估计含费冻结（元）',num(pending?.estimatedReservedFees)]]),
  pendingKnown?note('仅为原账本未完成买单描述，不生成委托、不冻结新资金。'):
   note('未取得原待买委托证据或字段缺项，保持未知。')));
 root.append(note('仅原模拟账户压力研究，非概率、非成交、非权重认证；沿用原 FLAGS 只读标志，不生成可操作入口、不加分、不改权重、不新增费用。'));
 return root;
}
function portfolioView(r){
 if(r?.mode!=='original-account-portfolio-evidence'||r.canTrade!==false||r.writesAccount!==false)return section('组合证据','',note(reason(r?.reason)));
 const root=h('div',{class:'fy-stack'}),coverage=r.coverage||{},tail=r.tail||{},performance=r.performance||{},observed=r.observedEquityPerformance;
 if(observed?.scope==='original-observed-equity-window-v1'&&observed.canTrade===false&&observed.accountMutated===false&&observed.fullPeriodCertified===false){
  const known=observed.status==='observed-unverified';
  root.append(section('最近连续权益观察','只比较原模拟账本已对账的连续采样区间；外部入出金、完整收益期仍未知。',
   facts([['开始',known?dateTime(observed.from):'未知'],['结束',known?dateTime(observed.to):'未知'],['权益变动',known?num(observed.equityChange):'未知'],['区间权益变动率',known?pct(observed.returnRatio):'未知'],['观察点最大回撤',known&&finite(observed.observedMaxDrawdownPct)?num(observed.observedMaxDrawdownPct)+'%':'未知'],['样本数',known?observed.sampleCount:'未知']]),
   known?note('只显示最近连续区间，不代表完整收益期或连续账户最大回撤。'):note(reason(observed.reason))));
 }
 root.append(section('历史风险与证据覆盖','按当前持仓权重分析同日历史场景。后复权价格变动单独标注，不能替代账户实际净值或总收益。',
  facts([['对齐样本',tail.sampleCount??coverage.alignedSamples],['样本区间',coverage.start&&coverage.end?coverage.start+' 至 '+coverage.end:'未知'],['已核对计划回执',val(coverage.verifiedPlanReceipts)+' / '+val(coverage.planCount)],['日波动',pct(tail.dailyVolatility)],['日下行偏差',pct(tail.dailyDownsideDeviation)],['历史 VaR',pct(tail.historicalVaR)],['历史 ES',pct(tail.historicalES)],['尾部样本',tail.tailCount],['置信水平',pct(tail.confidence)]]),
  tail.reason||tail.tailReason?note(reason(tail.reason||tail.tailReason)):null,gaps(coverage.missing),
  professionalDetails('来源、版本和假设',facts([['来源',coverage.source],['数据版本',coverage.dataVersion],['指标版本',tail.factorVersion],['最近可知时点',dateTime(coverage.availableAt)]]),gaps([...arr(r.assumptions),...arr(tail.assumptions)])),
  arr(tail.contributions).length?disclosure('逐股风险贡献',table([{label:'代码',value:x=>x.symbol},{label:'当前权重',value:x=>pct(x.weight)},{label:'波动贡献',value:x=>pct(x.volatilityContribution)},{label:'下行贡献',value:x=>pct(x.downsideContribution)},{label:'VaR 场景贡献',value:x=>pct(x.varScenarioContribution)},{label:'ES 贡献',value:x=>pct(x.tailLossContribution)}],tail.contributions)):null,
  arr(tail.industryContributions).length?disclosure('行业与主题风险贡献',...['industryContributions','themeContributions'].map(key=>table([{label:key==='industryContributions'?'行业':'主题',value:x=>x.group},{label:'权重',value:x=>pct(x.weight)},{label:'波动贡献',value:x=>pct(x.volatilityContribution)},{label:'下行贡献',value:x=>pct(x.downsideContribution)},{label:'VaR 场景贡献',value:x=>pct(x.varScenarioContribution)},{label:'ES 贡献',value:x=>pct(x.tailLossContribution)}],arr(tail[key])))):null,
  tail.correlationClusters?.status==='descriptive-unverified'?disclosure('同窗相关性分组（研究）',facts([['最近30期分组',tail.correlationClusters.recent.map(g=>g.join(' / ')).join('；')],['此前30期分组',tail.correlationClusters.previous.map(g=>g.join(' / ')).join('；')],['同组关系稳定性',pct(tail.correlationClusters.pairAgreement)],['行业一致性',pct(tail.correlationClusters.industryPairAgreement)]]),note('固定0.7相关阈值；统计分组不是产业关系或因果传播。')):null,
  arr(tail.correlations).length?disclosure('相关性变化',table([{label:'股票组合',value:x=>arr(x.symbols).join(' / ')},{label:'最近30期',value:x=>num(x.recent30)},{label:'此前30期',value:x=>num(x.previous30)},{label:'变化',value:x=>num(x.change)}],tail.correlations)):null));
 root.append(concentrationView(r));
 root.append(defenseReadout(r));
 const style=r.defense?.styleShock;
 if(style?.canTrade===false&&style.writesAccount===false){
  const valid=style.status==='conditional-style-scenarios'&&arr(style.scenarios).length===2&&style.scenarios.every(x=>x.canTrade===false&&x.writesAccount===false&&x.actualLoss===null);
  root.append(section('规模风格联合压力（研究）','原冻结候选相对规模，仅估值压力情景，不代表全市场风格或实际成交。',
   valid?facts([['原分组日期',style.signalDay],['账户观察日期',style.accountObservationDay],['分组参考',style.referenceKind==='adjacent-prior-session-frozen'?'相邻上一交易日冻结参考，非当前分类':'同日冻结参考'],['假设版本',style.assumptionVersion]]):note('未取得原完整规模分组、原持仓及冻结买单的共同证据，保持未知。'),
   valid?table([{label:'独立情景',value:x=>x.group==='relatively-smaller'?'相对较小规模组':'相对较大规模组'},
    {label:'现持仓估值损失（元）',value:x=>num(x.heldMarkLoss)},{label:'剩余买单追加损失（元）',value:x=>num(x.additionalPendingMarkLoss)},
    {label:'原估计冻结费用（元）',value:x=>num(x.originalEstimatedFees)},{label:'假设全成损失（元）',value:x=>num(x.allPendingFillLoss)},
    {label:'假设全成权益（元）',value:x=>num(x.allPendingFillEquityAfter)}],style.scenarios):null,
   note('每个规模组为独立冲击，其他组价格不动；不同情景不可相加，未认证当前风格分类，不能用于放宽原风控。')));
 }
 const capacities=arr(r.capacity);
 root.append(section('资金规模与容量压力','按原账户权益的不同倍数、前日原始量额参与率、原费用及冲击假设比较。',capacities.length?capacities.map(item=>disclosure(item.symbol+' · 容量情景',item.reason?note(reason(item.reason)):table([{label:'情景资本',value:x=>num(x.capital)},{label:'期望股数',value:x=>val(x.desiredShares)},{label:'容量内估计股数',value:x=>val(x.estimatedShares)},{label:'满足比例',value:x=>pct(x.fillFraction)},{label:'费用',value:x=>num(x.estimatedFee)},{label:'冲击压力',value:x=>num(x.estimatedMarketImpact)}],arr(item.rows)),facts([['历史日',item.observedDate],['参与率上限',r.scenarioPolicy?.maxParticipationPct==null?'未知':num(r.scenarioPolicy.maxParticipationPct)+'%'],['费用版本',item.feeVersion]]),arr(item.participationSensitivity).length?disclosure('同源量额参与率敏感性',table([{label:'参与率',value:x=>num(x.rate)+'%'},{label:'情景资本',value:x=>num(x.capital)},{label:'估计股数',value:x=>val(x.estimatedShares)},{label:'估计费用和冲击',value:x=>num(x.estimatedCost)}],item.participationSensitivity.flatMap(s=>arr(s.rows).map(x=>({...x,rate:s.participationPct}))))):null)):empty('尚无可核对的持仓或原计划'),note('冲击是压力假设，真实成交和净收益保持未知。')));
 root.append(section('原计划仓位预演','使用原后台计划、同一原始报价和有时效的原门禁回执；本页不提交订单。',arr(r.previews).length?r.previews.map(item=>disclosure(item.symbol+' · 计划预演',item.reason?note(reason(item.reason)):facts([['假设数量',item.quantity],['假设价格',num(item.price)],['费用',num(item.estimatedFee)],['成交后现金',num(item.cashAfter)],['成交后可用现金',num(item.availableCashAfter)],['总仓位',pct(item.totalWeight)],['单股仓位',pct(item.symbolWeight)],['原门禁',item.originalGateStatus==='allowed'?'本次原检查通过，仍非执行授权':'未通过 / 未知']]),
  ...['industry','theme','strategy'].map((key,i)=>arr(item[key]).length?table([{label:['行业','主题','策略'][i],value:x=>x.group},{label:'假设成交后权重',value:x=>pct(x.weight)}],item[key]):null),
  riskBudgetView('原风险额度',item.riskBudgetAfter),
  item.planAllocationBudgetAfter&&item.riskBudgetAfter?.policyScope!=='original-plan-effective-position-cap'?riskBudgetView('原计划有效额度',item.planAllocationBudgetAfter):null,
  item.marginalMarkedReturn?note('同原账户权益、扣入场费的单日历史均值差 '+pct(item.marginalMarkedReturn.difference)+'；退出费未知，非已实现净收益'):null,
  item.incrementalPortfolioRisk?.metrics?disclosure('同一样本下的增量风险',table([{label:'指标',value:x=>x.label},{label:'当前',value:x=>pct(x.before)},{label:'假设成交后',value:x=>pct(x.after)},{label:'变化',value:x=>pct(x.change)}],Object.entries(item.incrementalPortfolioRisk.metrics).map(([key,row])=>({...row,label:({dailyVolatility:'日波动',dailyDownsideDeviation:'日下行',historicalVaR:'历史 VaR',historicalES:'历史 ES'})[key]})))):null)):note(reason('ORIGINAL_PLAN_RECEIPTS_UNAVAILABLE')),
  batchBudgetView(r.batchPreview)));
 root.append(section('继续持有与候选机会成本','同等资本、相同历史区间和持有期，计入持有或替换路径的费用与冲击。结果不构成自动换仓。',arr(r.opportunityComparisons).length?table([{label:'原持仓 / 候选',value:x=>x.holdSymbol+' / '+x.candidateSymbol},{label:'比较资本',value:x=>num(x.capital)},{label:'可卖比较 / 冻结股数',value:x=>val(x.comparedShares)+' / '+val(x.lockedOrFrozenShares)},{label:'持有期 / 样本',value:x=>val(x.horizonSessions)+' / '+val(x.sampleCount)},{label:'继续持有历史均值',value:x=>pct(x.hold?.meanNetReturn)},{label:'候选历史均值',value:x=>pct(x.candidate?.meanNetReturn)},{label:'增量交易成本',value:x=>num(x.incrementalTransactionCost)},{label:'原持仓冻结逻辑',value:x=>x.originalHoldingProtection?.status==='observed-unverified'?'原保护条件 '+num(x.originalHoldingProtection.stop)+' / '+num(x.originalHoldingProtection.target):'原计划归属未知'},{label:'状态',value:x=>x.reason?reason(x.reason):'可比历史压力场景'}],r.opportunityComparisons):empty('尚无同时满足原门禁与可比证据的组合')));
 const cash=r.cashBaseline||{};
 root.append(section('保留可用现金与新增机会','同一原账户可用现金作为比较基准，冻结资金和持仓假设卖出所得不纳入；各候选独立比较，不代表可同时执行。',
  facts([['原可用资金',num(cash.availableCash)],['原冻结资金',num(cash.reservedCash)]]),
  note('现金利息设为零仅供历史对照，实际现金收益未知；原风险门禁与成交资格保持独立。'),
  arr(r.cashComparisons).length?table([{label:'候选',value:x=>val(x.symbol)},{label:'比较资本',value:x=>num(x.capital)},
   {label:'候选历史净收益均值',value:x=>pct(x.candidate?.meanNetReturn)},{label:'现金假设收益',value:x=>pct(x.cashBaseline?.meanNetReturn)},
   {label:'持有期 / 样本',value:x=>val(x.horizonSessions)+' / '+val(x.sampleCount)},
   {label:'历史对照状态',value:x=>x.reason?'证据不足 / 不可比较':x.historicalMeanAboveCash===true?'历史均值高于现金（非预测）':x.historicalMeanAboveCash===false?'历史均值未超过现金':'比较结果未知'}],r.cashComparisons):
  empty('未取得可比较的原计划；保留现金为比较方案，不强制推荐。')));
 root.append(section('现金流调整后的绩效','外部入出金与投资盈亏分别计算。重置或修改本金开启新的原账户收益期。',facts([['投资盈亏',num(performance.investmentPnl)],['外部净现金流',num(performance.externalNetFlow)],['时间加权收益 TWR',pct(performance.timeWeightedReturn)],['资金加权年化收益 MWR',pct(performance.moneyWeightedAnnualReturn)],['同区间基准',pct(performance.benchmarkReturn)],['基准差额',pct(performance.benchmarkExcess)],['夏普比率',num(performance.riskAdjustedReturn?.sharpe)],['索提诺比率',num(performance.riskAdjustedReturn?.sortino)]]),performance.reason?note(reason(performance.reason)):null,gaps(performance.missing),performance.moneyWeightedReason?note(reason(performance.moneyWeightedReason)):null,performance.riskAdjustedReason?note(reason(performance.riskAdjustedReason)):null));
 return root;
}

export function renderAdvancedAccountRisk(ctx,data,{onChanged=()=>{}}={}){
 const root=section('权威模拟账户 · 退出、对账与组合风险','沿用原账本、原报价和风险门禁；所有估计都有来源与缺项，成交能力不能由报告确认。');root.classList.remove('fy-panel','fy-section');
 if(ctx.role!=='edit'&&ctx.canEdit!==true){root.append(note('需要原编辑身份才能查看私有账户风险证据。'));return root;}
 if(data?.mode!=='advanced-account-risk-readonly'||data.canTrade!==false||data.writesAccount!==false){root.append(note('高级账户风险证据尚未取得，保持未知。'));return root;}
 root.append(facts([['读取状态',({observed:'已读取原账户证据',incomplete:'部分证据不足',replica:'副本，需在原主实例核对',busy:'已有读取任务，请稍后重试',timeout:'读取超时','role-changed':'实例角色已变化'})[data.status]||'证据不足'],['本进程读取样本',data.telemetry?.sampleCount],['读取 P50 / P95 (ms)',data.telemetry?.sampleCount?val(data.telemetry.p50Ms)+' / '+val(data.telemetry.p95Ms):'未知']]));
 for(const account of arr(data.accounts)){
  const name=account.account==='pool'?'精选模拟账户':'预选模拟账户',box=section(name,'原账户版本 '+val(account.revision)+' · '+dateTime(account.checkedAt));
  box.classList.remove('fy-panel','fy-section');const reconciliation=account.reconciliation;
  const safety=authorityReconciliationReadout(reconciliation?.accountRevision===account.revision?reconciliation:null);
  box.append(...[facts([['原账本检查',account.originalReadValidation===true?'已通过':'未知 / 需核对'],['账务核验状态',safety.label],['新增风险',safety.exposure],['权益金额证据',safety.corporate],['内部对账',safety.state==='consistent'?'一致（仅已列明范围）':safety.state==='restricted'?'当前受限；内部结构一致不能解除限制':'未知 / 异常'],['期初至当前数量流水',reconciliation?.quantityFlowVerified===true?'已核对':'历史凭据不足'],['现金',num(account.cash)],['冻结资金',num(account.reservedCash)],['可用资金',num(account.availableCash)],['原始报价权益估计',num(account.equity)]]),gaps(reconciliation?.missing),gaps(safety.reasonCodes)].filter(Boolean));
  const candidate=account.portfolioEvidence;
  const portfolio=candidate&&candidate.account===account.account&&candidate.accountRevision===account.revision&&
   candidate.day===account.day&&candidate.checkedAt===account.checkedAt&&candidate.canTrade===false&&candidate.writesAccount===false?candidate:null;
  const exits=new Map(arr(portfolio?.exits).map(row=>[row.symbol,row])),rows=arr(account.positions).map(row=>({...row,exit:exits.get(row.symbol)}));
  box.append(rows.length?table([{label:'代码',value:x=>x.symbol},{label:'持有 / 可卖批次',value:x=>val(x.quantity)+' / '+val(x.sellable)},{label:'卖单冻结',value:x=>val(x.orderFrozen)},{label:'退出费用',value:x=>num(x.estimatedFee)},{label:'冲击压力',value:x=>num(x.exit?.estimatedMarketImpact)},{label:'条件退出天数',value:x=>val(x.exit?.conditionalSessions)},{label:'原始报价',value:x=>x.quoteAt?dateTime(x.quoteAt):'未知'}],rows):empty(account.status==='observed-unverified'?'原账本暂无持仓':'持仓证据未知'));
  const alerts=[...arr(account.alerts),...rows.flatMap(row=>arr(row.alerts)),...arr(portfolio?.exits).flatMap(row=>arr(row.alerts))];
  if(alerts.length)box.append(section('需要关注的持仓与账户风险','以下为原报告列出的风险，不是独立风险事件计数。',...alerts.map(x=>h('article',{class:'fy-item'},h('strong',{},val(x.object)+' · '+(({critical:'严重',high:'高',warning:'警告'})[x.severity]||'待核对')),h('p',{},'限制：'+val(x.restriction)),h('p',{},'建议检查：'+val(x.check)),professionalDetails('触发依据与解除条件',facts([['触发依据',x.basis],['解除条件',x.release]]))))));
  box.append(defensiveControls(ctx,account,onChanged),portfolioView(portfolio));root.append(box);
 }
 for(const [account,governance] of Object.entries(data.governance||{}))if(['pool','pre'].includes(account)&&governance){
  root.append(section((account==='pool'?'精选':'预选')+'账户 · 原历史与隔离回放','按本账户相关证券读取原档案，各账户的重叠记录不相加。原始接收时点、入库时点和复核记录分别保留。',
   facts([['档案状态',Number.isSafeInteger(governance.captures)&&governance.captures>=0?(governance.captures>0?'已有原始归档，供应商时钟仍有缺项':'尚无归档'):'原始归档数量未知'],['采集批次',governance.captures],['有原始字节的回执',governance.rawReceipts],['原始字节缺项',governance.missingRawReceipts],['数据版本',governance.dataVersions],['发现修订',governance.revisionCount],['仍在隔离',governance.quarantine?.open],['已有复核',governance.quarantine?.reviewed]]),gaps(governance.missing),
   arr(governance.quarantine?.entries).length?disclosure('隔离范围与复核状态',table([{label:'代码 / 截至日期',value:x=>x.code+' / '+x.day},{label:'状态',value:x=>x.status==='reviewed-original-gates-passed'?'复核后通过原门禁':'仍在隔离'},{label:'影响记录',value:x=>val(x.affectedRows)},{label:'原始字节',value:x=>x.rawEvidencePreserved?'已保留':'不完整'},{label:'复核次数',value:x=>val(x.reviewCount)},{label:'最后复核',value:x=>dateTime(x.lastReviewAt)}],governance.quarantine.entries)):null,
   arr(governance.versions).length?disclosure('最近数据版本的时间证据',table([{label:'代码 / 日期',value:x=>x.code+' / '+x.day},{label:'来源 / 版本',value:x=>x.source+' / '+x.version},{label:'本系统收到',value:x=>dateTime(x.receivedAt)},{label:'可用时点',value:x=>dateTime(x.availableAt)},{label:'供应商原发布时点',value:x=>dateTime(x.originalAt)}],governance.versions)):null));
 }
 return root;
}
