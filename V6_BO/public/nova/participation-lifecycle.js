import {h,button,empty,section,field,format,dateTime,note,createExpiryRepaint} from './ui.js';

// This panel consumes the shared server journal. It never manufactures prices,
// holdings, delivery receipts, or a second browser-owned copy of those records.
const ENDPOINT='/api/participation-lifecycle';
const list=value=>Array.isArray(value)?value.filter(Boolean):[];
const number=value=>typeof value==='number'&&Number.isFinite(value)?value:null;
const text=value=>typeof value==='string'&&value.trim()?value:'—';
const amount=value=>number(value)===null?'未知':format(value,2)+' 元';
const cents=value=>number(value)===null?'未知':amount(value/100);
const at=value=>typeof value==='number'?value:typeof value==='string'?Date.parse(value):NaN;
const identifier=value=>typeof value==='string'&&/^[A-Za-z0-9_.:/-]{1,240}$/.test(value);
const monitorLabel=value=>({current:'有效原报价',degraded:'监测降级',closed:'已清仓',observed:'已执行监测',
  'not-yet-observed':'等待后台首次监测','replica-readonly':'副本只读'}[value]||text(value));
const sameStructure=(left,right)=>{
  if(left===right)return true;
  if(!left||!right||typeof left!=='object'||typeof right!=='object'||Array.isArray(left)!==Array.isArray(right))return false;
  const keys=Object.keys(left);return keys.length===Object.keys(right).length&&keys.every(key=>Object.hasOwn(right,key)&&sameStructure(left[key],right[key]));
};
const sameSetting=(name,left,right)=>name==='costAssumptions'?sameStructure(left,right):left===right;
const localBeijing=value=>Number.isFinite(at(value))?new Date(at(value)+8*3600000).toISOString().slice(0,19):'';
let pendingManualPlan=null;
const manualSelections=new Set();

export function selectParticipationManualPlan(id){
  if(!identifier(id))return;
  pendingManualPlan=id;
  for(const listener of manualSelections)listener(id);
}
export function consumeParticipationManualPlan(){const id=pendingManualPlan;pendingManualPlan=null;return id;}
export function onParticipationManualPlan(listener,signal){
  if(typeof listener!=='function'||signal?.aborted)return ()=>{};
  manualSelections.add(listener);
  const stop=()=>manualSelections.delete(listener);
  signal?.addEventListener('abort',stop,{once:true});return stop;
}

export function lifecycleDeliveryLabel(delivery){
  const labels={reserved:'已预留，尚未确认入队',queued:'已确认入队，等待网关',accepted:'网关已受理，用户尚未确认收到',
    'gateway-accepted':'网关已受理，用户尚未确认收到','gateway-rejected':'网关拒绝或本次未外发',
    rejected:'网关拒绝或本次未外发',failed:'发送失败',unconfirmed:'投递结果未知，未自动重发',
    unknown:'投递结果未知，未自动重发','pending-unknown':'投递结果未知，未自动重发',
    'receiver-confirmed':'用户已确认收到','not-queued':'本次未入队',muted:'按原偏好静音',
    expired:'原结论已过期',revoked:'原结论已撤回'};
  return labels[delivery?.status]||'投递状态待核对';
}

export function participationPlanState(plan,now=Date.now()){
  if(Number.isFinite(at(plan?.expiresAt))&&at(plan.expiresAt)<=now)return '计划失效';
  if(plan?.state==='invalid')return '计划失效';
  if(plan?.state==='ready'||plan?.stateLabel==='满足参与条件'){
    const quoteAt=at(plan?.quoteQuality?.quoteAt),confirmationAt=at(plan?.confirmation?.observedAt);
    if(plan.monitoringDegraded===true||plan.quoteQuality?.canNotify!==true||
      !Number.isFinite(quoteAt)||quoteAt>now||now-quoteAt>15000||
      !Number.isFinite(confirmationAt)||confirmationAt>now||now-confirmationAt>15000||plan.confirmation?.satisfied!==true)
      return '仅观察（监测降级）';
  }
  return text(plan?.stateLabel)==='—'?'仅观察':plan.stateLabel;
}

export function participationView(response){
  const value=response?.result;
  if(response?.ok!==true||!value||!Array.isArray(value.candidates)||!value.manual||!value.monitor||
    !Array.isArray(value.manual.plans)||!Array.isArray(value.manual.positions))
    throw Error('参与记录未返回完整结果，已有资料需重新核对');
  return value;
}

// One explicit retry reuses the same request ID and revision. An uncertain
// write cannot silently become a second freeze or preference change.
export function createParticipationActions({write,read,authorized=()=>true,requestId=()=>('lifecycle_'+crypto.randomUUID())}){
  let pending=null,busy=false;
  return {async submit(input,revision,expected={}){
    if(authorized()!==true)throw Error('编辑身份已结束，请重新登录');
    if(busy)throw Error('上一笔保存仍在处理');
    if(!input||!['freeze','revise','withdraw-plan','preferences','settings','confirm-received'].includes(input.action))throw Error('参与操作无效');
    if(input.action!=='confirm-received'&&(!Number.isSafeInteger(revision)||revision<0))throw Error('保存版本不可用，请重新读取');
    const key=JSON.stringify([input,revision,expected]);
    if(pending&&pending.key!==key)throw Error('上一笔保存结果尚未核对，请先重试原操作或重新读取');
    pending??={key,body:{...input,...(input.action==='confirm-received'?{}:{expectedRevision:revision,requestId:requestId()})},written:false,reply:null};
    busy=true;
    try{
      if(!pending.written){
        const reply=await write(pending.body);
        if(reply?.ok!==true)throw Error(reply?.error||'服务端未确认保存');
        pending.written=true;pending.reply=reply;
      }
      if(authorized()!==true)throw Error('保存期间编辑身份已结束，请重新登录核对');
      const snapshot=participationView(await read());
      if(authorized()!==true)throw Error('读取期间编辑身份已结束，请重新登录核对');
      if(input.action==='preferences'){
        const row=list(snapshot.monitor.positions).find(p=>p.positionId===input.positionId);
        if(!row||['muted','locked'].some(name=>Object.hasOwn(input,name)&&row[name]!==input[name]))
          throw Error('保存后的偏好与回读不一致，请重新核对');
      }
      if(input.action==='settings'&&Object.entries(input.settings||{}).some(([name,value])=>!sameSetting(name,snapshot.monitor.settings?.[name],value)))
        throw Error('保存后的计划参数与回读不一致，请重新核对');
      if(input.action==='confirm-received'){
        const row=list(snapshot.monitor.deliveries).find(p=>(p.deliveryId||p.id)===input.deliveryId);
        if(row?.status!=='receiver-confirmed')throw Error('接收确认尚未在服务端回读中核对');
      }
      const recordId=pending.reply.result?.recordId||pending.reply.recordId||null;
      if(input.action==='freeze'&&(!recordId||!snapshot.manual.plans.some(p=>p.id===recordId)))
        throw Error('计划保存后未在原人工执行账本中找到，请重新核对');
      if(input.action==='revise'){
        const row=snapshot.manual.plans.find(p=>p.id===input.planId);
        const version=list(row?.planVersions).find(v=>v.recordId===recordId&&v.reason===input.reason);
        const revision=version?.plan?.revision;
        if(!version||!revision||revision.reason!==input.reason||
          version.plan.planVersion!==revision.previousVersion+1||
          Object.hasOwn(expected,'previousVersion')&&revision.previousVersion!==expected.previousVersion||
          expected.candidatePlanId&&revision.sourceCandidatePlanId!==expected.candidatePlanId||
          expected.candidateVersion&&revision.sourceCandidateVersion!==expected.candidateVersion||
          row.participationPlan?.termsHash!==version.plan.termsHash)
          throw Error('新版本与服务端修订记录尚未核对，或已出现后续版本，请重新核对');
      }
      if(input.action==='withdraw-plan'){
        const signalId=expected.signalId||snapshot.candidates.find(p=>p.candidateKey===input.candidateKey)?.signalId;
        const signal=signalId&&snapshot.monitor.signalUpdates?.[signalId];
        if(!signal||signal.status!=='withdrawn'||signal.source!=='authenticated-user-plan-withdrawal'||
          signal.reason!==input.reason||!(signal.requestId===pending.body.requestId||list(signal.evidence).some(e=>e.requestId===pending.body.requestId)))
          throw Error('本次用户撤回尚未在服务端记录中核对，请重新读取；不能据其他失效原因确认已撤回');
      }
      const result={snapshot,recordId,reply:pending.reply};pending=null;return result;
    }finally{busy=false;}
  },clearAfterRead(){if(!busy)pending=null;},get busy(){return busy;}};
}

function facts(rows){
  return h('dl',{class:'fy-detail-grid'},rows.map(([label,value])=>h('div',{},h('dt',{},label),h('dd',{},value))));
}
function evidenceText(value){
  if(typeof value==='string')return value;
  if(number(value)!==null)return String(value);
  if(!value||typeof value!=='object')return '';
  return [value.label,value.description,value.reason,value.text,value.condition,value.source,
    number(value.price)!==null?'价位 '+format(value.price):null,
    number(value.value)!==null?'数值 '+format(value.value):null].filter(v=>typeof v==='string'&&v).join(' · ');
}
function evidence(value,fallback='尚缺可核验依据'){
  const rows=(Array.isArray(value)?value:[value]).map(evidenceText).filter(Boolean);
  return rows.length?h('ul',{},rows.map(row=>h('li',{},row))):note(fallback);
}
function priceRange(value){
  if(number(value?.low)!==null&&number(value?.high)!==null)return amount(value.low)+' — '+amount(value.high);
  if(number(value?.price)!==null)return amount(value.price);
  return evidenceText(value)||'尚未生成';
}
function planDetails(plan){
  const protection=plan.profitProtection||{},rr=plan.riskReward||{},cost=plan.costAssumptions||{},calculation=plan.calculationEvidence;
  const targets=list(plan.targets);
  const supporting=plan.supportEvidence||plan.supportingEvidence||plan.evidence?.supporting||calculation?.supporting;
  const opposing=plan.counterEvidence||plan.opposingEvidence||plan.evidence?.opposing||calculation?.opposing;
  const confirmation=plan.signal?.confirmation?.conditions||plan.entry?.confirmationConditions||plan.entry?.confirmation||plan.confirmationConditions;
  return h('div',{class:'fy-stack'},facts([
    ['参考参与区间',plan.entry?priceRange(plan.entry):'依据不足，保持观察'],
    ['参与方式',plan.entry?.mode==='pullback'?'回调确认':plan.entry?.mode==='breakout'?'突破确认':'仅观察'],
    ['触发参考价',amount(plan.entry?.trigger)],['不追高上限',amount(plan.entry?.noChase)],
    ['初始风险线',amount(plan.risk?.initialStop)],['风险预警线',amount(plan.risk?.warningLine)],
    ['数据时间',dateTime(plan.dataAt)],['有效期至',dateTime(plan.expiresAt)],
    ['策略 / 版本',text(plan.strategyName)+' / '+text(String(plan.strategyVersion??''))],
    ['计划版本',String(plan.planVersion??plan.version??'未知')],
    ['适用周期',number(plan.horizon?.tradingDays)!==null?String(plan.horizon.tradingDays)+' 个交易日':evidenceText(plan.horizon)||'未指定']
  ]),h('details',{class:'fy-details'},h('summary',{},'确认条件、风险和计算依据'),
    h('h3',{},'确认条件'),evidence(confirmation,'进入区间仍需原计划确认条件；条件未提供时保持观察'),
    note(plan.entry?.aboveRangeAction||'超过参与上限后停止原参与提示，等待新证据和新版本；低于区间须重新核对原判断。'),
    h('h3',{},'止损或原判断失效条件'),evidence(plan.risk?.invalidation),
    h('h3',{},'阶段目标'),targets.length?evidence(targets.map((target,i)=>`阶段 ${target.stage??i+1}：${priceRange(target)}${target.condition?' · '+evidenceText(target.condition):''}`)):note('尚无足够依据形成目标区间'),
    h('h3',{},'利润保护'),evidence(protection.basis||protection.description||protection.rule||protection.rules||protection.reason,
      '仅使用本次确认建仓后的有效报价；保护规则未确认时不生成保护价'),
    facts([['利润保护启动',amount(protection.activationPrice??protection.startPrice)],['冻结跟踪距离',amount(protection.trailingDistance)],
      ['成本后收益 / 风险',number(rr.ratio)===null?'未知':format(rr.ratio)],['情景盈利空间',amount(rr.gainSpace)],['情景损失空间',amount(rr.lossSpace)],
      ['成本比较数量',number(cost.referenceQuantity)!==null?String(cost.referenceQuantity)+' 股（情景假设）':'未提供'],
      ['滑点假设',number(cost.slippageBps)!==null?String(cost.slippageBps)+' 基点':'未提供'],
      ['成本依据',text(cost.source)],['买入费用 / 退出费用',amount(rr.entryFee)+' / '+amount(rr.stopExitFee)] ]),
    h('h3',{},'支持证据'),evidence(supporting),h('h3',{},'反面证据'),evidence(opposing,'尚未返回反面证据列表'),
    h('h3',{},'主要风险'),evidence(plan.majorRisks||plan.risks),
    h('h3',{},'价位计算'),calculation&&typeof calculation==='object'&&!Array.isArray(calculation)?facts([
      ['计算来源',text(calculation.source)],['历史截止日',text(calculation.throughDay)],['已知数据截点',dateTime(calculation.cutoff)],
      ['确认支撑',amount(calculation.support?.value)],['支撑确认时间',dateTime(calculation.support?.confirmedAt)],
      ['突破结构',amount(calculation.breakout?.value)],['历史典型波动',amount(calculation.medianTrueRange)],
      ['计划区间距离',amount(calculation.rangeDistance)],['历史成交额中位数',amount(calculation.medianAmount)],
      ['回看长度',number(calculation.lookbackBars)!==null?String(calculation.lookbackBars)+' 根':'未知'],
      ['市场环境',({favorable:'有利',neutral:'中性',adverse:'不利'})[calculation.market?.regime]||'待核对']
    ]):evidence(calculation,'价位计算依据尚未返回'),
    calculation?.validation?note(calculation.validation):null,
    plan.revision?note('版本变更：'+text(plan.revision.reason)+' · '+dateTime(plan.revision.recordedAt)):null,
    list(plan.missing).length?note('缺少：'+list(plan.missing).map(evidenceText).filter(Boolean).join('；')):null,
    note('盈亏空间为当前假设下的比较；触发条件、通知和实际成交分别记录，价格触碰不代表成交。')));
}

export function renderParticipationLifecycle(ctx,{scope='all'}={}){
  if(ctx.role!=='edit')return empty('私人参与与持仓记录','登录具有编辑权限的身份后查看。');
  const host=h('section',{class:'fy-stack','data-participation-lifecycle':scope}),body=h('div',{class:'fy-stack'}),status=note('正在读取参与计划与确认成交记录…');
  let current=null,generation=0,loading=false,dirty=false,lastRead=0,observationLabels=[];
  const expiry=createExpiryRepaint({signal:ctx.signal,repaint:()=>{
    if(!authorized())return;
    for(const item of observationLabels)item.node.textContent=item.read();
    expiry.watch(observationLabels.flatMap(item=>item.deadlines));
  }});
  const authorized=()=>ctx.role==='edit'&&!ctx.signal?.aborted;
  function readout(read,deadlines=[]){
    const node=h('span',{},read());observationLabels.push({node,read,deadlines});return node;
  }
  function observedPlan(plan){
    const withdrawal=current.monitor.signalUpdates?.[plan.signalId];
    if(withdrawal?.status==='withdrawn'&&withdrawal.source==='authenticated-user-plan-withdrawal')
      return {...plan,state:'invalid',stateLabel:'计划失效',stateReason:'用户本人撤回：'+text(withdrawal.reason),canParticipate:false};
    const observation=list(current.monitor.plans).find(row=>row.planId===plan.planId&&String(row.planVersion??row.version)===String(plan.planVersion??plan.version));
    if(!observation)return plan;
    return {...plan,...observation,stateReason:observation.reason||observation.stateReason||plan.stateReason,
      monitoringDegraded:current.monitor.status==='degraded'||observation.monitoringDegraded===true};
  }
  function stateReadout(plan){
    const observed=observedPlan(plan);
    return readout(()=>participationPlanState(observed),[at(observed.expiresAt),at(observed.quoteQuality?.quoteAt)+15001,
      at(observed.confirmation?.observedAt)+15001]);
  }
  const request=async options=>{
    const reply=await ctx.api(ENDPOINT,{...options,signal:ctx.signal});
    if(!authorized())throw Error('编辑身份已结束');
    if(reply?.ok!==true)throw Error(reply?.error||'参与记录读取失败');
    return reply;
  };
  const actions=createParticipationActions({write:body=>request({method:'POST',body}),read:()=>request(),authorized});
  async function load({explicit=false}={}){
    if(!authorized()){body.replaceChildren();current=null;observationLabels=[];expiry.watch([]);status.textContent='编辑身份已结束，请重新登录核对私密记录。';return;}
    if(loading||actions.busy||dirty&&!explicit)return;
    const turn=++generation;loading=true;
    try{
      const next=participationView(await request());
      if(!authorized()||turn!==generation||dirty&&!explicit)return;
      current=next;lastRead=Date.now();dirty=false;if(explicit)actions.clearAfterRead();paint();
      status.textContent='服务端记录已读取；参与条件和监测状态以各自原始时点为准。';
    }catch(error){if(authorized()&&turn===generation)status.textContent=error.message;}
    finally{if(turn===generation)loading=false;}
  }
  async function submit(input,revision,expected){
    status.textContent='正在保存并核对服务端记录…';
    try{
      const result=await actions.submit(input,revision,expected);
      if(!authorized())return null;
      current=result.snapshot;lastRead=Date.now();dirty=false;paint();status.textContent='已保存，服务端回读一致。';
      return result;
    }catch(error){if(authorized())status.textContent=error.message+'；当前输入保留。';return null;}
  }
  function goManual(id){if(identifier(id))selectParticipationManualPlan(id);ctx.navigate('assets','closure');}
  function candidateChanges(candidate){
    const matching=list(current.manual.plans).filter(row=>row.participationPlan&&row.symbol===candidate.code&&
      row.participationPlan.strategyId===candidate.strategyId);
    const editable=matching.filter(row=>!row.review&&!row.notExecuted);
    const box=h('details',{class:'fy-details'},h('summary',{},'修订已保存计划 / 用户撤回'));
    if(editable.length){
      const selected=h('select',{class:'fy-input',name:'revisePlan',value:'','aria-label':'选择需要修订的原计划'},
        h('option',{value:''},'请选择原计划'),editable.map(row=>h('option',{value:row.id},
          text(row.name||row.symbol)+' · '+text(row.participationPlan.strategyName)+' · 版本 '+row.participationPlan.planVersion+' · '+dateTime(row.frozenAt))));
      const reason=h('textarea',{class:'fy-input',name:'revisionReason',rows:2,required:true,minlength:4,maxlength:500,
        placeholder:'说明新证据和修改理由','aria-label':'计划修订理由'});
      const comparison=h('div',{class:'fy-stack'});
      selected.addEventListener('change',()=>{
        const prior=editable.find(row=>row.id===selected.value)?.participationPlan;
        comparison.replaceChildren(...(prior?[facts([
          ['原版本 / 新版本',String(prior.planVersion)+' → '+String(prior.planVersion+1)],
          ['原参与区间 / 候选区间',priceRange(prior.entry)+' / '+priceRange(candidate.entry)],
          ['原不追高上限 / 候选上限',amount(prior.entry?.noChase)+' / '+amount(candidate.entry?.noChase)],
          ['原风险线 / 候选风险线',amount(prior.risk?.initialStop)+' / '+amount(candidate.risk?.initialStop)]
        ])]:[]));
      });
      const revise=button('保存新版本（按此候选）',async()=>{
        if(revise.disabled)return;
        const original=editable.find(row=>row.id===selected.value),why=reason.value.trim();
        if(!original){status.textContent='请选择需要修订的原计划。';return;}
        if(why.length<4||why.length>500){status.textContent='计划修订理由须为 4–500 个字符。';return;}
        revise.disabled=true;
        const saved=await submit({action:'revise',candidateKey:candidate.candidateKey,planId:original.id,reason:why},current.manual.revision,
          {previousVersion:original.participationPlan.planVersion,candidatePlanId:candidate.planId,candidateVersion:candidate.planVersion});
        if(saved)goManual(original.id);else if(authorized())revise.disabled=false;
      });
      if(!identifier(candidate.candidateKey))revise.disabled=true;
      box.append(h('h3',{},'从此候选保存新版本'),
        note('选择同股同策略的原计划，并核对新旧价位。新版本只采用服务端候选；原版本和理由保留，不会确认成交或解除已触发风险。'),
        field('原计划',selected),comparison,field('修订理由',reason),revise);
    }else box.append(note(matching.length?'相关计划已复盘或记为未执行，请先在人工闭环中重开核对再修订。':'保存同股同策略的参与计划后，可在这里选择原计划生成新版本。'));
    const signal=current.monitor.signalUpdates?.[candidate.signalId];
    if(signal?.status==='withdrawn'&&signal.source==='authenticated-user-plan-withdrawal'){
      box.append(note('用户本人已撤回：'+text(signal.reason)+'。策略研究方的原始信号来源仍单独保留。'));
    }else{
      const reason=h('textarea',{class:'fy-input',name:'withdrawReason',rows:2,required:true,minlength:4,maxlength:500,
        placeholder:'说明你撤回参与计划的原因','aria-label':'用户撤回理由'});
      const withdraw=button('保存我的撤回',async()=>{
        if(withdraw.disabled)return;
        const why=reason.value.trim();if(why.length<4||why.length>500){status.textContent='用户撤回理由须为 4–500 个字符。';return;}
        withdraw.disabled=true;
        const saved=await submit({action:'withdraw-plan',candidateKey:candidate.candidateKey,reason:why},current.monitor.revision,{signalId:candidate.signalId});
        if(!saved&&authorized())withdraw.disabled=false;
      });
      if(!identifier(candidate.candidateKey)||!candidate.signalId)withdraw.disabled=true;
      box.append(h('h3',{},'用户撤回参与计划'),
        note('这是你本人撤回对该信号的参与计划，不代表策略研究方撤回信号。同一信号关联计划将停止原参与提示，已确认成交和已触发风险仍保留。'),
        field('撤回理由',reason),withdraw);
    }
    return box;
  }
  function candidateCard(candidate){
    const card=h('article',{class:'fy-panel fy-stack','data-participation-candidate':candidate.candidateKey},
      h('div',{class:'fy-item-head'},button(text(candidate.name||candidate.code),()=>ctx.selectStock?.(candidate.code,candidate),'text'),
        h('code',{},candidate.code),h('strong',{},stateReadout(candidate))),
      observedPlan(candidate).stateReason?note(evidenceText(observedPlan(candidate).stateReason)):null,planDetails(candidate));
    const quantity=h('input',{class:'fy-input',type:'number',name:'shares',min:1,max:10000000,step:1,
      placeholder:'选填，不代填仓位','aria-label':'计划股数（选填）'});
    const freeze=button('保存此版本计划',async()=>{
      if(freeze.disabled)return;
      const value=quantity.value.trim(),shares=value===''?null:Number(value);
      if(value!==''&&(!Number.isSafeInteger(shares)||shares<1||shares>10000000)){status.textContent='计划数量须为正整数，或留空。';return;}
      freeze.disabled=true;
      const saved=await submit({action:'freeze',candidateKey:candidate.candidateKey,...(shares===null?{}:{shares})},current.manual.revision);
      if(saved?.recordId)goManual(saved.recordId);else if(authorized())freeze.disabled=false;
    },'primary');
    if(!identifier(candidate.candidateKey))freeze.disabled=true;
    const existing=candidate.planId&&list(current.manual.plans).find(row=>row.participationPlan?.planId===candidate.planId);
    if(existing)card.append(button('查看已保存计划',()=>goManual(existing.id)),note('此计划已经保存；后续变动请生成有理由的新版本。'));
    else card.append(h('div',{class:'fy-toolbar'},field('计划股数',quantity),freeze),note('保存计划只建立观察记录；实际持仓以你随后确认的成交为准。'));
    card.append(candidateChanges(candidate));
    return card;
  }
  function positionCard(position){
    const observed=list(current.monitor.positions).find(row=>row.positionId===position.positionId)||{};
    const closed=position.quantity<=0;
    const currentQuote=()=>observed.quoteStatus==='current'&&Number.isFinite(at(observed.currentQuoteAt))&&
      at(observed.currentQuoteAt)<=Date.now()&&Date.now()-at(observed.currentQuoteAt)<=15000;
    const deadlines=[at(observed.currentQuoteAt)+15001];
    const card=h('article',{class:'fy-panel fy-stack fy-signal-confirmed-position','data-confirmed-position':position.positionId,'data-signal-account-scope':'confirmed'},
      h('h3',{},text(position.name)+' '+position.symbol+' · '+(position.quantity>0?'已确认持仓':'已清仓')),
      h('small',{class:'fy-signal-account-scope'},'用户确认成交 · 非券商认证 · 独立持仓周期'),
      h('p',{class:'fy-note'},readout(()=>closed?'本期已清仓':!currentQuote()?'当前报价或监测待核验，不代表风险解除':list(observed.alerts).length?'原监测有提醒，请先核对风险与限制':'本次原监测未列出提醒，不代表无风险',deadlines)),
      facts([['实际数量',format(position.quantity,0)+' 股'],['可卖数量',number(position.availableToSell)===null?'待核对':format(position.availableToSell,0)+' 股'],
        ['当前成本价',amount(position.costPrice)],['剩余成本',cents(position.costCents)],['已实现盈亏',cents(position.realizedPnlCents)],
        ['本期已申报总费用',cents(position.fees?.totalCents)],
        ['当前观察价',readout(()=>closed?'本期已清仓':currentQuote()?amount(observed.currentPrice):'未知（监测降级）',deadlines)],
        ['持仓浮动盈亏',readout(()=>closed?'本期已清仓，见已实现盈亏':currentQuote()?cents(observed.unrealizedPnlCents):'未知（监测降级）',deadlines)],
        ['本次建仓时间',dateTime(position.openedAt)],['本次持仓高点',amount(observed.highWater)],['当前利润保护线',amount(observed.protectionLine)],
        ...(closed?[['本次清仓时间',dateTime(position.closedAt)]]:[]),
        ['初始风险线',amount(observed.initialRiskLine)],['原报价时间',dateTime(observed.currentQuoteAt)],
        ['已达到目标阶段',list(observed.stageReached).length?String(observed.stageReached.length)+' 个阶段':'尚无已记录阶段'],
        ['监测状态',readout(()=>observed.quoteStatus==='current'&&!currentQuote()?'监测降级：原报价已过期':monitorLabel(observed.quoteStatus||current.monitor.status),deadlines)]]),
      note('来源：用户确认的逐笔成交，未经券商认证。可卖数量仍须核对证券规则、交易日和当前执行限制。'),
      note('成交成本按先买先卖（FIFO）分配并包含已申报费用；部分卖出保留剩余批次，全部清仓后重新买入建立新的持仓周期。'),
      evidence(observed.restrictions,'未返回额外执行限制；这不保证能按提示价格成交。'),
      list(observed.alerts).length?evidence(observed.alerts):null);
    const muted=observed.muted===true,locked=observed.locked===true;
    const change=(name,value)=>async()=>{await submit({action:'preferences',positionId:position.positionId,[name]:value},current.monitor.revision);};
    const mute=button(muted?'恢复该持仓提醒':'静音该持仓提醒',change('muted',!muted));
    const lock=button(locked?'解除锁仓偏好':'设置锁仓偏好',change('locked',!locked));
    if(!observed.positionId){mute.disabled=true;lock.disabled=true;card.append(note('后台尚未建立本次持仓的监测记录；首次监测后可保存本期偏好。'));}
    card.append(h('div',{class:'fy-toolbar'},mute,lock,
      button('登记成交 / 退出复盘',()=>goManual(list(position.planRefs).map(p=>typeof p==='string'?p:p.manualPlanId||p.recordId||p.id).find(identifier)))),
      note('静音影响该持仓的外发提醒，风险仍留在页面和记录中。锁仓保留你的持有偏好，不撤销已触发的风险，不放宽保护线。'));
    return card;
  }
  function settingsPanel(){
    const settings=current.monitor.settings||{};
    const specs=[
      ['lookbackBars','历史回看根数','随策略周期取 20–120 根',20,240,1],
      ['minNetRewardRisk','最低成本后收益 / 风险','研究默认 1.5',1,20,0.1],
      ['maxRiskPct','最大结构风险距离 / %','研究默认 8%',0.01,30,0.01],
      ['rangeFraction','区间占结构距离比例','研究默认 0.25',0.001,0.5,0.001],
      ['minMedianAmount','历史成交额中位数下限 / 元','研究默认 10000000',0.01,null,0.01],
      ['tickSize','最小价位单位 / 元','研究默认 0.01',0.0001,1,0.0001]
    ];
    const controls=new Map();
    const fields=specs.map(([name,label,placeholder,min,max,step])=>{
      const input=h('input',{class:'fy-input',type:'number',name,value:number(settings[name])===null?'':String(settings[name]),
        min,...(max===null?{}:{max}),step,placeholder,'aria-label':label});controls.set(name,input);return field(label,input);
    });
    const save=button('保存计划参数',async()=>{
      const patch={};
      for(const [name,label,,min,max,step] of specs){
        const raw=controls.get(name).value.trim();if(raw==='')continue;
        const value=Number(raw);
        if(!Number.isFinite(value)||value<min||max!==null&&value>max||step===1&&!Number.isSafeInteger(value)){
          status.textContent=label+'超出可保存范围，请核对。';return;
        }
        if(settings[name]!==value)patch[name]=value;
      }
      if(!Object.keys(patch).length){status.textContent='没有已填写且变化的计划参数。留空使用原已保存值或原研究规则。';return;}
      save.disabled=true;
      const saved=await submit({action:'settings',settings:patch},current.monitor.revision);
      if(!saved&&authorized())save.disabled=false;
    });
    const history=list(current.monitor.settingsHistory).slice().sort((a,b)=>(at(b.at||b.recordedAt)||0)-(at(a.at||a.recordedAt)||0));
    const labels=Object.fromEntries(specs.map(([name,label])=>[name,label]));
    return h('details',{class:'fy-details','data-lifecycle-settings':true},h('summary',{},'计划研究参数与保存记录'),
      note('当前值来自服务端。空白项只展示原研究默认规则，不代表已为你保存配置；留空保留原值。'),
      note('这些参数只供后续计划生成使用，不会自动改动已冻结计划。调整既有计划必须保留新版本和变化理由；缺少依据时继续观察。'),
      h('div',{class:'fy-form-grid'},fields),save,
      note(settings.costAssumptions?'成本假设沿用已有已保存配置；计算参数按钮不会修改费用，可在下方单独核对和保存研究成本。':'缺少成本假设；不会代填费用、滑点、资金或仓位，可在下方显式录入研究情景。无法可靠比较盈亏空间时保持观察。'),
      costSettingsPanel(settings),
      history.length?h('details',{},h('summary',{},'参数修改历史（最近 20 次）'),h('ul',{},history.slice(0,20).map(row=>{
        const after=row.after||row.settings||{};
        const changes=Object.entries(after).filter(([name,value])=>Object.hasOwn(labels,name)&&row.before?.[name]!==value)
          .map(([name,value])=>labels[name]+'：'+(row.before?.[name]??'原研究规则')+' → '+String(value));
        if(Object.hasOwn(after,'costAssumptions')&&!sameStructure(row.before?.costAssumptions,after.costAssumptions)){
          const cost=after.costAssumptions,fee=cost?.feePolicy;
          changes.push(cost?'研究成本假设：参考 '+cost.referenceQuantity+' 股，滑点 '+cost.slippageBps+' bps，佣金 '+fee?.feeBps+
            ' bps，最低佣金 '+fee?.minFee+' 元，卖出税 '+fee?.sellTaxBps+' bps，过户费 '+(fee?.transferBps??'未单列')+
            (fee?.transferBps==null?'':' bps')+'；来源 '+text(cost.source)+'；知悉 '+dateTime(cost.knownAt):'研究成本假设：未配置');
        }
        return h('li',{},dateTime(row.at||row.recordedAt)+' · '+(changes.join('；')||'已有参数记录')+(row.reason?' · '+row.reason:''));
      }))):note('尚无参数修改记录。'));
  }
  function costSettingsPanel(settings){
    const existing=settings.costAssumptions||null,fee=existing?.feePolicy||{},controls=new Map();
    const numeric=[
      ['referenceQuantity','情景参考数量 / 股',existing?.referenceQuantity,1,1000000000,1,true],
      ['slippageBps','滑点 / bps',existing?.slippageBps,0,1000,.0001,true],
      ['feeBps','佣金费率 / bps',fee.feeBps,0,100,.0001,true],
      ['minFee','最低佣金 / 元',fee.minFee,0,null,.01,true],
      ['sellTaxBps','卖出税 / bps',fee.sellTaxBps,0,100,.0001,true],
      ['transferBps','过户费率 / bps（选填，留空不单列）',fee.transferBps,0,100,.0001,false]
    ];
    const fields=numeric.map(([name,label,value,min,max,step,required])=>{
      const input=h('input',{class:'fy-input',name:'cost_'+name,type:'number',value:number(value)===null?'':String(value),min,
        ...(max===null?{}:{max}),step,required,placeholder:required?'请填写研究假设':'选填；不会代填为零','aria-label':label});
      controls.set(name,input);return field(label,input);
    });
    for(const [name,label,value,type,required] of [
      ['source','费用与滑点假设的来源',existing?.source,'text',true],
      ['version','费率版本或名称',fee.version,'text',true],
      ['knownAt','成本假设知悉时间（北京时间）',localBeijing(existing?.knownAt),'datetime-local',true],
      ['feeKnownAt','费率另有知悉时间（选填，北京时间）',localBeijing(fee.knownAt),'datetime-local',false]
    ]){
      const input=h('input',{class:'fy-input',name:'cost_'+name,type,value:value||'',required,...(type==='text'?{maxlength:300}:{step:1}),
        'aria-label':label});controls.set(name,input);fields.push(field(label,input));
    }
    const baseline=Object.fromEntries([...controls].map(([name,input])=>[name,input.value]));
    const save=button('保存研究成本假设',async()=>{
      if(save.disabled)return;
      const values={};
      for(const [name,label,,min,max,step,required] of numeric){
        const raw=controls.get(name).value.trim();
        if(!raw){if(required){status.textContent='请填写'+label+'，未填写不会自动保存成本假设。';return;}continue;}
        const value=Number(raw);
        if(!Number.isFinite(value)||value<min||max!==null&&value>max||step===1&&!Number.isSafeInteger(value)){
          status.textContent=label+'不在有效范围，请核对。';return;
        }
        values[name]=value;
      }
      const source=controls.get('source').value.trim(),version=controls.get('version').value.trim();
      if(!source||source.length>300||!version||version.length>300){status.textContent='请填写费用与滑点来源、费率版本或名称（各不超过 300 字符）。';return;}
      function timeInput(name,label,fallback=null){
        const raw=controls.get(name).value.trim();if(!raw&&fallback)return fallback;
        const normalized=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)?raw+':00':raw;
        const iso=normalized+'+08:00',instant=Date.parse(iso);
        if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(normalized)||!Number.isFinite(instant)||instant<=0||
          instant>Date.now()||localBeijing(iso)!==normalized)throw Error(label+'须为真实已知的北京时间，不能留空或晚于现在');
        return iso;
      }
      let knownAt,feeKnownAt;
      try{knownAt=timeInput('knownAt','成本假设知悉时间');feeKnownAt=timeInput('feeKnownAt','费率知悉时间',knownAt);}
      catch(error){status.textContent=error.message;return;}
      if(at(feeKnownAt)>at(knownAt)){status.textContent='成本假设的知悉时间不能早于其使用费率的知悉时间，请核对。';return;}
      if(existing&&[...controls].every(([name,input])=>input.value===baseline[name])){status.textContent='研究成本假设没有修改，保留原保存记录。';return;}
      const policy={...fee,version,feeBps:values.feeBps,minFee:values.minFee,sellTaxBps:values.sellTaxBps,knownAt:feeKnownAt};
      if(Object.hasOwn(values,'transferBps'))policy.transferBps=values.transferBps;else delete policy.transferBps;
      const costAssumptions={...(existing||{}),source,knownAt,referenceQuantity:values.referenceQuantity,slippageBps:values.slippageBps,feePolicy:policy};
      save.disabled=true;
      const saved=await submit({action:'settings',settings:{costAssumptions},
        reason:'用户显式保存研究成本假设；用于后续成本比较，不改个人仓位或已冻结计划'},current.monitor.revision);
      if(!saved&&authorized())save.disabled=false;
    });
    return h('details',{class:'fy-details','data-research-cost-assumptions':true},h('summary',{},'研究成本假设（不是个人仓位）'),
      note('参考数量只用于计算手续费和情景盈亏空间，不代表买入数量或个人仓位。费用、数量和时间均由你明确填写，不提供默认费率。'),
      note('1 bps 为万分之一。过户费率留空时本情景不单列该项，不会保存为你确认的零值；若缺少必要费用依据，请保持未保存。'),
      note('费率另有知悉时间可单独填写；留空表示你确认与本次成本假设为同一知悉时点。知悉时间不能代替原报价时间，也不能让较早信号借用后来才知道的费率。'),
      h('div',{class:'fy-form-grid'},fields),save,
      note('只有点击本按钮才保存完整成本情景。原版本继续保留原成本；后续计划仍需完整证据和合理风险空间。'));
  }
  function deliveryCard(delivery){
    const id=delivery.deliveryId||delivery.id;
    const admitted=delivery.queueAdmittedAt??delivery.queuedAt;
    const timing=Number.isFinite(at(admitted))?'入队时间 '+dateTime(admitted):'预留时间 '+dateTime(delivery.reservedAt);
    const card=h('article',{class:'fy-item','data-lifecycle-delivery':id},h('strong',{},lifecycleDeliveryLabel(delivery)),
      delivery.label?h('p',{},delivery.label):null,
      h('p',{},'事件 '+text(delivery.eventId)+' · '+timing));
    if(delivery.status!=='receiver-confirmed'&&identifier(id)&&['gateway-accepted','accepted','unknown','unconfirmed','pending-unknown'].includes(delivery.status)){
      const checkbox=h('input',{type:'checkbox',name:'received','aria-label':'我已在私密通道收到这条消息'});
      let receiptInput=null;
      const confirm=button('保存我的接收确认',async()=>{
        if(!checkbox.checked){status.textContent='请先核对该条消息，并勾选实际收到。';return;}
        confirm.disabled=true;
        receiptInput??={action:'confirm-received',deliveryId:id,confirmed:true,
          receiptId:'user_'+crypto.randomUUID(),receivedAt:new Date().toISOString()};
        const saved=await submit(receiptInput);
        if(!saved&&authorized())confirm.disabled=false;
      });
      card.append(field('我已在私密通道收到这条消息',checkbox),confirm);
    }
    return card;
  }
  function paint(){
    if(!authorized()||!current)return;
    observationLabels=[];
    const content=[];
    if(scope==='all'||scope==='candidates')content.push(settingsPanel(),section('候选与参与计划','区间、确认条件与风险逐项核对',
      list(current.candidates).length?h('div',{class:'fy-stack'},list(current.candidates).map(candidateCard)):empty('当前没有可保存的候选计划','缺少数据或依据时继续观察。')));
    if(scope==='all'||scope==='plans')content.push(section('已保存计划','保存计划与实际成交分别记录',
      list(current.manual.plans).length?h('div',{class:'fy-stack'},list(current.manual.plans).map(plan=>h('article',{class:'fy-panel fy-stack'},
        h('h3',{},text(plan.name||plan.symbol)+' · '+text(plan.status)),plan.participationPlan?h('div',{class:'fy-stack'},stateReadout(plan.participationPlan),planDetails(plan.participationPlan)):note('沿用原人工执行建议。'),
        button('查看本计划成交与复盘',()=>goManual(plan.id))))):empty('尚无已保存计划', '到交易计划中核对候选并保存版本。'),
      button('查看当前候选',()=>ctx.navigate('pulse','plans'))));
    if(scope==='all'||scope==='positions'){
      const positions=list(current.manual.positions).filter(p=>p.userConfirmed===true),opened=positions.filter(p=>p.quantity>0),closed=positions.filter(p=>!(p.quantity>0));
      content.push(section('用户确认成交持仓','逐笔用户确认成交派生，未经券商独立认证；与申报和模拟账户分开。',
        h('p',{},'当前确认持仓周期 '+opened.length+' 个 · 历史或非开放周期 '+closed.length+' 个'),
        opened.length?h('div',{class:'fy-stack'},opened.map(positionCard)):empty('当前没有开放的用户确认成交持仓','推送和观察记录不会自动变成真实持仓。'),
        closed.length?h('details',{class:'fy-details'},h('summary',{},'历史确认成交周期（'+closed.length+'）'),...closed.map(positionCard)):null,
        button('登记成交与复盘',()=>goManual(null))));
    }
    if(scope!=='candidates'){
      content.push(section('持续监测与通知','条件触发、网关受理和用户确认分别保留',
        note('监测状态：'+monitorLabel(current.monitor.status)),current.monitor.lastError?note(current.monitor.lastError):null,
        list(current.monitor.alerts).length?evidence(list(current.monitor.alerts).flatMap(group=>list(group.risks).length?
          list(group.risks).flatMap(risk=>list(risk.facts)):group.description?[group.description]:[])):
          note('当前未返回新增提醒；监测缺数或降级仍须核对。'),
        list(current.monitor.deliveries).length?h('div',{class:'fy-list'},list(current.monitor.deliveries).slice().sort((a,b)=>
          (at(b.queueAdmittedAt??b.queuedAt??b.reservedAt)||0)-(at(a.queueAdmittedAt??a.queuedAt??a.reservedAt)||0)).slice(0,30).map(deliveryCard)):note('尚无通知投递记录')));
    }
    body.replaceChildren(...content);
    expiry.watch(observationLabels.flatMap(item=>item.deadlines));
  }
  host.append(h('div',{class:'fy-toolbar'},button('重新读取参与记录',()=>load({explicit:true}))),status,body);
  host.addEventListener('input',()=>{dirty=true;});host.addEventListener('change',()=>{dirty=true;});
  ctx.onState?.(()=>{if(!authorized()||Date.now()-lastRead>=15000)void load();});
  ctx.signal?.addEventListener('abort',()=>{generation++;current=null;observationLabels=[];body.replaceChildren();},{once:true});
  void load();return host;
}
