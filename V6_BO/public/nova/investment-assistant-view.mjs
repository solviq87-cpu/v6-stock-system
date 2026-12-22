// Presentation and configuration drafts only. The existing backend owns every
// source observation, policy verdict, private channel and delivery transition.
import {channelStatusFor,watchChannelStatus,projectSignalBriefOutline} from './push-log-readout.mjs';
import {observationSimulated,payloadRejection} from './muse-wiring-state.mjs';
export const ASSISTANT_CATEGORY_LABELS=Object.freeze({market:'市场提醒',sector:'板块与资金',stock:'智能个股',
  portfolio:'持仓与账户通知',research:'AI 研究',operations:'系统运行',news:'新闻与政策',security:'账户安全'});
export const ASSISTANT_REPORT_LABELS=Object.freeze({premarket:'盘前计划',auction:'集合竞价分析',noon:'午间总结',close:'收盘复盘',evening:'明日投资预案'});
const MODE_LABELS=Object.freeze({'holdings-only':'只关注持仓','watchlist-only':'只关注自选股','industries-only':'关注指定行业',
  'important-opportunities':'只接收重要机会','risk-only':'只接收风险提醒','market-summary':'完整市场摘要','ai-research':'AI 研究总结',custom:'自定义组合'});
const HORIZONS=Object.freeze({unspecified:'暂不指定',intraday:'盘中观察',short:'短线',medium:'中期',long:'长期'});
const PRIORITIES=Object.freeze({P0:'仅 P0 紧急消息',P1:'P0—P1 重要消息',P2:'P0—P2 重要及常规消息',P3:'P0—P3 全部获准消息'});
const EVENT_CHANGE_LABELS=Object.freeze({first:'首次记录',update:'原事件更新',escalated:'风险升级',resolved:'风险解除',
  correction:'原事件更正',retraction:'原事件撤回',reopened:'原事件重新开启'});
const MODE_NOTES=Object.freeze({'holdings-only':'按后台已授权的真实持仓匹配；未知归属不纳入。',
  'watchlist-only':'按后台保存的自选股匹配；不会扩大到无关股票。','industries-only':'仅匹配所填行业；缺少行业归属的资料不纳入。',
  'important-opportunities':'仅保留通过原证据和独立风险审核的一级机会；没有机会时不强行推荐。',
  'risk-only':'仅保留风险与原判断修正；原持仓巡检仍沿用原配置。','market-summary':'汇总市场、板块及相关新闻。',
  'ai-research':'汇总现有研究和符合订阅范围的资料；训练日志不作为投资结论。',custom:'按下面的类别开关组合，正式规则继续决定是否允许发送。'});
const PATHS=['enabled','mode','industries','investmentHorizon','includeLowConfidence','minimumPriority',
  ...Object.keys(ASSISTANT_CATEGORY_LABELS).map(key=>'categories.'+key),
  ...Object.keys(ASSISTANT_REPORT_LABELS).flatMap(key=>['schedule.'+key+'.enabled','schedule.'+key+'.time']),
  'schedule.monitor','schedule.nonTradingResearch','schedule.weekendSummary',
  'quietHours.enabled','quietHours.start','quietHours.end','maxOrdinaryPerDay','cooldownMinutes'];
const clone=value=>JSON.parse(JSON.stringify(value));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const get=(value,path)=>path.split('.').reduce((item,key)=>item?.[key],value);
function put(value,path,next){const keys=path.split('.'),last=keys.pop();keys.reduce((item,key)=>item[key],value)[last]=clone(next);}
const rows=value=>Array.isArray(value)?value.filter(item=>item&&typeof item==='object'):[];
const label=value=>typeof value==='string'&&value.trim()?value:'未知';
const time=value=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const MESSAGE_ID=/^[a-f0-9]{64}$/;
const own=Object.hasOwn;
const HISTORY_SCOPE='assistant-scheduled-reports-v1';
const DELIVERY_SCOPE='assistant-scheduled-reports';
const HISTORY_STAGES=['generated','pending-review','approved','queued','sending','gateway-accepted',
  'failed','unknown','expired','revoked','blocked','deduplicated','unavailable'];
const count=value=>Number.isSafeInteger(value)&&value>=0;
const stamp=(value,now=Date.now())=>Number.isSafeInteger(value)&&value>0&&value<=now;

// Do not invent defaults when an older backend omits the canonical contract.
export function assistantPreferencesForUI(value){
  if(!object(value)||value.schemaVersion!==1||!object(value.categories)||!object(value.schedule)||!object(value.quietHours))
    throw Error('后台未返回完整投资助理设置，请核对后台版本后重新读取。');
  const boolPaths=['enabled','includeLowConfidence',...Object.keys(ASSISTANT_CATEGORY_LABELS).map(key=>'categories.'+key),
    ...Object.keys(ASSISTANT_REPORT_LABELS).map(key=>'schedule.'+key+'.enabled'),
    'schedule.monitor','schedule.nonTradingResearch','schedule.weekendSummary','quietHours.enabled'];
  if(boolPaths.some(path=>typeof get(value,path)!=='boolean')||
    !own(MODE_LABELS,value.mode)||!own(HORIZONS,value.investmentHorizon)||!own(PRIORITIES,value.minimumPriority)||
    !Array.isArray(value.industries)||value.industries.length>100||
    value.industries.some(item=>typeof item!=='string'||!item.trim()||item.length>80||/[\u0000-\u001f\u007f]/.test(item))||
    new Set(value.industries).size!==value.industries.length||
    !Number.isSafeInteger(value.maxOrdinaryPerDay)||value.maxOrdinaryPerDay<0||value.maxOrdinaryPerDay>200||
    !Number.isSafeInteger(value.cooldownMinutes)||value.cooldownMinutes<0||value.cooldownMinutes>10080||
    !time(value.quietHours.start)||!time(value.quietHours.end)||
    Object.keys(ASSISTANT_REPORT_LABELS).some(key=>!time(value.schedule[key]?.time)))
    throw Error('投资助理设置字段无效，草稿未保存。');
  const result={schemaVersion:1,categories:{},schedule:Object.fromEntries(Object.keys(ASSISTANT_REPORT_LABELS).map(key=>[key,{}])),quietHours:{}};
  for(const path of PATHS)put(result,path,get(value,path));
  return result;
}
function config(data){
  if(data?.ok!==true||!Number.isSafeInteger(data.revision)||data.revision<0||typeof data.writable!=='boolean')
    throw Error('缺少服务端配置版本与写入权限，请重新读取。');
  return {revision:data.revision,writable:data.writable,preferences:assistantPreferencesForUI(data.investmentAssistant)};
}
export function rebaseAssistantDraft(previous,draft,next){
  const original=assistantPreferencesForUI(previous),edited=assistantPreferencesForUI(draft),latest=assistantPreferencesForUI(next);
  const merged=clone(latest),conflicts=[];
  for(const path of PATHS)if(!same(get(original,path),get(edited,path))){
    if(!same(get(original,path),get(latest,path))&&!same(get(edited,path),get(latest,path)))conflicts.push(path);
    put(merged,path,get(edited,path));
  }
  return {merged,conflicts};
}
export function createAssistantSettingsSession(initial,{read,write}){
  let current=config(initial),receipt=null;
  return {
    current:()=>clone(current),
    async save(draft){
      const wanted=assistantPreferencesForUI(draft);
      if(!current.writable)throw Error('当前实例只读，设置未保存。');
      if(receipt&&!same(receipt.preferences,wanted))throw Error('已有写入回执待核对，请先同步最新版本；当前草稿保留。');
      if(!receipt)receipt=config(await write({expectedRevision:current.revision,investmentAssistant:wanted}));
      const verified=config(await read());
      if(receipt.revision!==verified.revision||!same(wanted,receipt.preferences)||!same(wanted,verified.preferences))
        throw Error('写入回执与最新配置不一致，请同步最新版本核对；当前草稿保留。');
      current=verified;receipt=null;return clone(current);
    },
    async inspectLatest(draft){
      const latest=config(await read());
      return {latest,...rebaseAssistantDraft(current.preferences,draft,latest.preferences)};
    },
    adopt(latest){current={...latest,preferences:assistantPreferencesForUI(latest.preferences)};receipt=null;return clone(current);}
  };
}
export function assistantSaveError(error){
  if(error?.status===409||error?.statusCode===409)return '另一端已修改配置（409）。当前草稿保留，请同步最新版本并核对后再保存。';
  return (error?.message||'保存未完成')+' 当前草稿保留，未自动重试。';
}
export function assistantIntegerDraft(value,title){
  if(typeof value!=='string'||!value.trim()||!Number.isSafeInteger(Number(value)))
    throw Error(title+'须填写整数；不设上限时需明确输入 0。');
  return Number(value);
}
export function assistantStageLabel(status){
  const labels={generated:'已生成','pending-review':'待审核',approved:'已通过当前审核',queued:'已入队',sending:'正在发送',
    'gateway-accepted':'网关已接受（接收未确认）',failed:'发送失败',unknown:'发送结果未知',
    expired:'已失效',revoked:'已撤销',blocked:'被拦截',deduplicated:'已有消息，未重复生成',
    unavailable:'资料或审核不可用'};
  return typeof status==='string'&&own(labels,status)?labels[status]:'状态待核验';
}
export function assistantEmptyPreview(view){
  const preview=view?.preview,schedule=preview?.schedule,session=view?.session;
  if(preview?.status!=='ready'||!Array.isArray(preview.reports)||preview.reports.length||typeof schedule?.enabled!=='boolean')return '消息预览暂不可用';
  if(!schedule.enabled)return '投资助理报告已关闭';
  const open=schedule.mode==='trading-day'?true:schedule.mode==='non-trading-research'?false:null;
  return open!==null&&session?.calendarKnown===true&&session.openDay===open&&schedule.calendarStatus===(open?'open':'closed')
    ?'当前没有到时报告':'交易日历待核验';
}
// Local framing only. A readable body never proves approval or device delivery.
export function assistantBriefLabel(kind){
  const labels={approved:'后台返回正文 · 不代表发送或送达',draft:'独立待审草稿 · 尚未批准发送',center:'原始中心资料 · 不代表发送许可'};
  return typeof kind==='string'&&own(labels,kind)?labels[kind]:'正文性质待核验 · 不代表发送许可';
}
export function assistantReasonLabel(reason){
  const labels={'report-unavailable':'原始资料不足，暂不能生成报告','report-expired':'报告已超过有效时段',
    'policy-denied':'未通过统一推送审核','policy-unavailable':'统一推送审核暂不可用',
    'priority-preference-denied':'低于已保存的接收优先级','preference-denied':'不符合已保存的订阅范围',
    'history-unavailable':'历史记录无法核验，暂停发送','existing-message':'已有同一事件记录，未重复发送',
    'storage-unavailable':'记录保存未获确认，暂停发送','dispatch-recheck-blocked':'发送前复核未通过',
    'restart-unconfirmed':'重启前的发送结果未确认，未自动补发','gateway-accepted':'飞书网关已接受，手机接收仍未确认',
    'gateway-rejected':'网关拒绝本次发送','transport-unknown':'发送结果未知，未自动重复发送',
    'dispatch-expired-before-send':'出队前已过期，未继续发送','dispatch-clock-unverified':'发送时钟无法核验',
    'queued':'已写入队列记录','dispatch-persisted':'发送状态已保存','reviewed':'已完成本次审核'};
  return own(labels,reason)?labels[reason]:label(reason);
}
export function assistantReadinessSummary(view){
  const state=view?.deliveryReadiness;
  if(state?.schemaVersion!==1||state.scope!=='assistant-scheduled-reports')
    return {state:'unknown',title:'摘要发送条件尚未核验',details:['请重新读取后台状态。设置保存成功不代表摘要已经可以发送。']};
  const titles={unconfigured:'尚未启用投资助理摘要',disabled:'投资助理摘要已关闭',
    blocked:'设置已启用，摘要暂不能发送','awaiting-report-review':'等待报告时段与逐条审核'};
  const labels={RULES_UNAVAILABLE:'统一推送规则未能读取',ISOLATED_RULES_NOT_PRODUCTION:'当前只有隔离测试规则',
    POLICY_PREREQUISITES_INCOMPLETE:'正式审核条件尚未完整接通',RULE_MODULE_MISSING:'缺少正式规则文件',
    RULE_EVENT_EVIDENCE_ADAPTER_MISSING:'原始事实与审核输入尚未接通',
    ORIGINAL_DELIVERY_REVIEW_MISSING:'原推送检查尚未接通',
    FINAL_MESSAGE_REVIEWS_MISSING:'尚无绑定最终摘要的来源、策略及独立风险审核',
    FINAL_MESSAGE_REVIEWS_UNVERIFIED:'最终摘要审核记录仍待核验',
    APPROVED_TIMING_POLICY_MISSING:'尚无正式批准的消息有效期规则',
    APPROVED_TIMING_POLICY_UNVERIFIED:'消息有效期批准记录仍待核验',
    RULE_ACTIVE_RESERVATION_UNSUPPORTED:'当前规则尚不支持同一消息完成排队后的复核',
    RULE_ACTIVE_RESERVATION_UNVERIFIED:'排队后复核合同仍待核验',
    PRIVATE_AUTHORITY_UNAVAILABLE:'主实例、当前授权或私密通道尚未就绪',
    TRADING_CALENDAR_UNAVAILABLE:'交易日历尚未核实',DELIVERY_HISTORY_UNAVAILABLE:'历史记录当前无法核验'};
  const codes=Array.isArray(state.blockerCodes)?state.blockerCodes:[];
  const details=[...new Set(codes.map(code=>labels[code]||'另有审核条件待核验'))];
  if(state.legacyDigestSuppressed===true)details.push('已保存的助理设置接管普通摘要；原摘要不会自动恢复发送。');
  if(!details.length)details.push('到时仍按原始资料、订阅范围和当前权限审核；通过后才可进入原发送队列。');
  return {state:own(titles,state.state)?state.state:'unknown',
    title:titles[state.state]||'摘要发送条件尚未核验',details};
}

function capturedCoverage(coverage,now=Date.now()){
  return object(coverage)&&stamp(coverage.fromAt,now)&&stamp(coverage.throughAt,now)&&
    coverage.throughAt>=coverage.fromAt&&coverage.priorHistory==='unknown';
}

// C39 receives a diagnostic readout. Readiness failures and archives with
// incomplete coverage remain visible without counting market observations,
// delivery, or message approvals that this read cannot establish.
export function assistantAuditReadout(raw){
  const error=()=>{throw Error('投资助理未返回可核验的只读概览。');};
  if(!object(raw)||![Object.prototype,null].includes(Object.getPrototypeOf(raw))||
    Reflect.ownKeys(raw).some(key=>{
      const descriptor=Object.getOwnPropertyDescriptor(raw,key);
      return typeof key!=='string'||!descriptor?.enumerable||!own(descriptor,'value');
    })||raw.ok!==true||raw.readOnly!==true||raw.canTrade!==false||!count(raw.revision))return error();
  const {center,rules,deliveryReadiness,preview,runtime,history,dispatch,historyCoverage,historyStatus,...envelope}=raw;
  const path='/api/investment-assistant';
  if(payloadRejection(envelope)||observationSimulated(path,envelope))return error();
  if(!Array.isArray(center?.cards)||center.cards.length!==6||center.canTrade!==false||
    !Array.isArray(history)||!Array.isArray(dispatch)||!['available','unavailable'].includes(historyStatus))return error();
  // Unknown center observations have no original source or candidate rows.
  // Keep their other fields in the simulation check, including any flags.
  const cards=center.cards.map(card=>{
    if(card?.mode!=='unknown'||card.ready!==false||!Array.isArray(card.sourceRefs)||card.sourceRefs.length!==0||
      card.message?.source!==null||card.message.sourceAt!==null||card.message.evidenceStatus!=='unknown'||
      card.message.canTrade!==false||card.message.authorizesDelivery!==false||card.message.stocks?.length!==0)return card;
    const {mode,...unknown}=card;
    return unknown;
  });
  if(observationSimulated(path,{center:{...center,cards},rules,deliveryReadiness,preview,runtime,history,dispatch,historyCoverage}))
    return error();
  const preferences=assistantPreferencesForUI(raw.preferences);
  const readiness=assistantReadinessSummary({deliveryReadiness});
  if(readiness.state==='unknown'||deliveryReadiness.scope!==DELIVERY_SCOPE||
    deliveryReadiness.enabled!==preferences.enabled||typeof deliveryReadiness.configured!=='boolean'||
    !Array.isArray(deliveryReadiness.blockerCodes)||!deliveryReadiness.blockerCodes.every(code=>typeof code==='string')||
    deliveryReadiness.messageApproved!==false||deliveryReadiness.gatewayAccepted!==false||
    deliveryReadiness.receiverConfirmed!==false||preview?.readOnly!==true||preview.canTrade!==false||
    runtime?.canTrade!==false||runtime.receiverConfirmed!==false||
    ![runtime.queued,runtime.inFlight].every(count))return error();
  if(historyCoverage?.wholeHistoryComplete!==false)return error();
  let archive=null;
  if(historyCoverage.status==='captured-range'){
    if(historyCoverage.scope!==HISTORY_SCOPE||!capturedCoverage(historyCoverage.coverage)||
      !count(historyCoverage.transitions)||!count(historyCoverage.legacyRecords))return error();
    if(historyStatus==='available')archive={...historyCoverage.coverage,
      transitions:historyCoverage.transitions,legacyRecords:historyCoverage.legacyRecords,wholeHistoryComplete:false};
  }else if(historyCoverage.status!=='unavailable'||historyStatus!=='unavailable')return error();
  return {ok:true,readOnly:true,canTrade:false,revision:raw.revision,preferences,
    deliveryReadiness:{title:readiness.title,details:readiness.details,receiverConfirmed:false},
    runtime:{queued:runtime.queued,inFlight:runtime.inFlight,receiverConfirmed:false},
    historyCoverage:archive,historyReadout:historyStatus==='available'&&archive?'captured-range':'unavailable'};
}

export function assistantAuditFacts(value){
  if(!value)return [];
  return ['只读预览 · 设置版本 '+value.revision,value.deliveryReadiness.title,
    ...value.deliveryReadiness.details,
    value.historyReadout==='captured-range'?
      '已保存历史区间 · '+(value.historyCoverage.transitions+value.historyCoverage.legacyRecords)+' 条原记录 · 归档起点前未知':
      '历史当前无法核验，原发送与接收情况未知'];
}

export function checkedAssistantHistoryPage(page,{q,status,cursor,previous,now=Date.now()}){
  const invalid=()=>{throw Error('后台未返回可核验的历史页。');};
  const changed=()=>{throw Object.assign(Error('历史记录已更新，请重新查询第一页。'),{status:409});};
  if(page?.ok!==true||page.readOnly!==true||page.canTrade!==false||page.schemaVersion!==1||
    page.scope!==HISTORY_SCOPE||page.wholeHistoryComplete!==false||page.priorHistory!=='unknown'||
    page.receiverConfirmed!==false||!capturedCoverage(page.coverage,now)||
    !Array.isArray(page.rows)||page.rows.length>100||
    ![page.archiveRevision,page.capturedTransitions,page.matchedTransitions,page.offset].every(count)||
    !MESSAGE_ID.test(page.archiveDigest||'')||page.matchedTransitions>page.capturedTransitions||
    page.matchedTransitions<page.offset+page.rows.length||page.query?.q!==q||page.query?.status!==status||
    page.query?.limit!==100||page.query.reportKey!==''||page.query.fromAt!==null||page.query.throughAt!==null||
    page.rows.length!==Math.min(100,page.matchedTransitions-page.offset)||
    (page.offset+page.rows.length===page.matchedTransitions?page.nextCursor!==null:
      typeof page.nextCursor!=='string'||page.nextCursor.length>1024||!/^[A-Za-z0-9_-]+$/.test(page.nextCursor)))
    return invalid();
  if(cursor){
    if(!previous||page.archiveRevision!==previous.archiveRevision||page.archiveDigest!==previous.archiveDigest||
      page.offset!==previous.offset+previous.rows.length||page.matchedTransitions!==previous.matchedTransitions||
      page.capturedTransitions!==previous.capturedTransitions)return changed();
  }else if(page.offset!==0)return invalid();
  if(page.rows.some(row=>!MESSAGE_ID.test(row?.eventId||'')||!MESSAGE_ID.test(row.messageId||'')||
    !own(ASSISTANT_REPORT_LABELS,row.reportKey)||!HISTORY_STAGES.includes(row.status)||
    !count(row.sequence)||row.sequence===0||
    !stamp(row.at,now)||row.at>page.coverage.throughAt||row.receiverConfirmed!==false||
    (row.status==='gateway-accepted'?row.gatewayAccepted!==true:row.gatewayAccepted===true)||
    q&&!row.eventId.includes(q)&&!row.messageId.includes(q)||status&&row.status!==status)||
    assistantHistoryRows({history:page.rows}).length!==page.rows.length)return invalid();
  return page;
}
function originalEventChange(row,policy){
  const scope=policy.deliveryScope,source=policy.sourcePolicy;
  if(!own(row,'policy')||!object(scope)||!object(source)||scope.schemaVersion!==1||source.schemaVersion!==1||
    !Number.isSafeInteger(scope.eventVersion)||scope.eventVersion<1||!own(EVENT_CHANGE_LABELS,scope.change)||
    source.eventVersion!==scope.eventVersion||source.phase!==scope.change||
    !MESSAGE_ID.test(row.eventId||'')||!MESSAGE_ID.test(row.messageId||'')||
    policy.eventId!==row.eventId||source.eventId!==row.eventId||
    policy.sourceMessageId!==row.messageId||source.messageId!==row.messageId)return {};
  // These scalar fields describe the original record. Do not expose its owner
  // or infer a predecessor message, complete history or receiving-device proof.
  return {eventVersion:scope.eventVersion,eventChange:scope.change};
}
export function assistantEventChangeLabel(row){
  return own(EVENT_CHANGE_LABELS,row?.eventChange)&&Number.isSafeInteger(row.eventVersion)&&row.eventVersion>0
    ?EVENT_CHANGE_LABELS[row.eventChange]+' · 版本 '+row.eventVersion:'未记录';
}
export function assistantHistoryRows(snapshot){
  const seen=new Set(),result=[];
  for(const row of [...rows(snapshot?.dispatch),...rows(snapshot?.history)]){
    const key=JSON.stringify([row.eventId,row.messageId,row.sequence,row.status,row.at]);
    if(seen.has(key))continue;seen.add(key);
    // Durable records keep these fields under policy. Legacy top-level fields
    // apply only when policy is absent, never to repair a missing/invalid value.
    const policy=own(row,'policy')?(object(row.policy)?row.policy:{}):row;
    const priority=['P0','P1','P2','P3'].includes(policy.priority)?policy.priority:undefined;
    const ruleVersion=typeof policy.ruleVersion==='string'&&policy.ruleVersion.length>0&&
      policy.ruleVersion.length<=180&&!/[^a-zA-Z0-9_.:/-]/.test(policy.ruleVersion)?policy.ruleVersion:undefined;
    result.push({eventId:typeof row.eventId==='string'&&MESSAGE_ID.test(row.eventId)?row.eventId:null,
      messageId:typeof row.messageId==='string'&&MESSAGE_ID.test(row.messageId)?row.messageId:null,reportKey:row.reportKey,
      sequence:row.sequence,at:row.at,status:row.status,reason:typeof row.reason==='string'?row.reason:null,
      priority,ruleVersion,...originalEventChange(row,policy),receiverConfirmed:false});
  }
  return result.sort((a,b)=>(Number.isSafeInteger(b.at)?b.at:0)-(Number.isSafeInteger(a.at)?a.at:0)).slice(0,100);
}

export function renderInvestmentAssistant(ctx,ui){
  const {el,action,empty,panel,metric,notice,field,input,select,toggle,table,date,privateView,request,asyncRegion,settingForm}=ui;
  if(ctx.role!=='edit')return privateView();
  const host=el('div',{class:'fy-stack fy-assistant','data-investment-assistant':'true'});
  const labels={...ASSISTANT_CATEGORY_LABELS,...ASSISTANT_REPORT_LABELS};
  const describePath=path=>labels[path.split('.')[1]]||({enabled:'助理推送开关',mode:'订阅模式',industries:'关注行业',
    maxOrdinaryPerDay:'每日上限',cooldownMinutes:'冷却时间',investmentHorizon:'投资周期',includeLowConfidence:'低置信度线索',minimumPriority:'接收优先级'})[path]||path;
  function readView(data){
    if(data?.ok!==true||data.readOnly!==true||data.canTrade!==false||!count(data.revision))
      throw Error('后台未返回可核验的助理概览，请核对版本后重新读取。');
    return data;
  }
  host.append(panel('投资助理推送中心','此页管理投资助理报告。持仓巡检、独立风险提醒和验证码继续沿用原任务与安全设置。',
    el('div',{class:'fy-toolbar'},action('飞书通道与测试',()=>ctx.navigate('settings','channels')),
      action('账户验证与找回',()=>ctx.navigate('settings','security')),action('设备授权',()=>ctx.navigate('settings','devices')),
      action('全部投递追踪',()=>ctx.navigate('inbox','push')))));
  const channelSummary=el('div',{'aria-live':'polite'});
  let businessReady=null,overviewRevision=0;
  const history=investmentAssistantHistory(ctx,ui);
  const paintChannel=()=>{const v=channelStatusFor(ctx,'private',businessReady);channelSummary.replaceChildren(notice('私密推送 · '+v.label),notice(v.reason+'；网关受理不等于设备送达。'));};
  watchChannelStatus(ctx,paintChannel);
  host.append(panel('当前通知通道','独立于助理报告及历史读取。',channelSummary));
  host.append(asyncRegion(ctx,async()=>{
    const turn=++overviewRevision;
    const readOverview=request(ctx,'/api/investment-assistant').then(readView).then(view=>{
      if(turn===overviewRevision)history.update(view);
      return view;
    },error=>{
      if(turn===overviewRevision)history.update(null);
      throw error;
    });
    const [configuration,view]=await Promise.all([request(ctx,'/api/config'),readOverview]);
    return {configuration,view};
  },({configuration,view},reload)=>{
    businessReady=typeof view.channel?.privateConfigured==='boolean'?view.channel.privateConfigured:null;paintChannel();
    // A post-write verification must survive unrelated shared-cache invalidation.
    // The existing explicit timeout path keeps session cancellation and auth.
    const session=createAssistantSettingsSession(configuration,{read:()=>request(ctx,'/api/config',{timeoutMs:15000}),
      write:body=>request(ctx,'/api/config',{method:'POST',body})});
    const initial=session.current(),controls=new Map(),controlLabels=new Map();
    const current=initial.preferences,wrap=el('div',{class:'fy-stack'});
    const version=notice('设置版本 '+initial.revision+' · 预览版本 '+view.revision+
      (initial.revision!==view.revision?' · 读取期间版本变化，保存将再次检查冲突':''));
    function control(path,node,title,kind='value'){
      node.setAttribute('aria-label',title);controls.set(path,{node,kind});controlLabels.set(path,title);return node;
    }
    function checked(path,title){const item=toggle(path,title,get(current,path));control(path,item.querySelector('input'),title,'checked');return item;}
    function item(path,title,type='text',attrs={},hint=''){
      return field(title,control(path,input(path,get(current,path),type,attrs),title),hint);
    }
    const mode=control('mode',select('mode',Object.entries(MODE_LABELS),current.mode),'订阅模式');
    const modeNote=notice(MODE_NOTES[current.mode]);
    mode.addEventListener('change',()=>{modeNote.textContent=MODE_NOTES[mode.value]||'订阅模式待核对';});
    const industries=control('industries',input('industries',current.industries.join('，'),'text',{maxlength:8099}),'关注行业','industries');
    const group=(title,...children)=>el('section',{class:'fy-assistant-fields'},el('h4',{},title),el('div',{class:'fy-form-grid'},children));
    const formControls=[
      group('订阅范围',checked('enabled','启用投资助理推送'),field('订阅模式',mode),modeNote,
        field('指定行业（行业模式使用）',industries,'使用逗号分隔；沿用系统已有行业名称。'),
        field('投资周期',control('investmentHorizon',select('investmentHorizon',Object.entries(HORIZONS),current.investmentHorizon),'投资周期')),
        checked('includeLowConfidence','允许汇总三级研究线索')),
      group('消息类别',Object.entries(ASSISTANT_CATEGORY_LABELS).map(([key,title])=>checked('categories.'+key,title))),
      group('定时报告 · 北京时间',Object.entries(ASSISTANT_REPORT_LABELS).map(([key,title])=>el('div',{class:'fy-assistant-time'},
        checked('schedule.'+key+'.enabled',title),item('schedule.'+key+'.time',title+'时间','time',
          {required:true,...(key==='auction'?{min:'09:25',max:'09:29'}:key==='premarket'?{max:'09:24'}:key==='close'?{min:'15:00'}:{})}))),
        checked('schedule.monitor','盘中监控推送'),checked('schedule.nonTradingResearch','非交易日研究报告'),
        checked('schedule.weekendSummary','周末研究总结偏好')),
      group('频率与免打扰',field('接收优先级',control('minimumPriority',select('minimumPriority',Object.entries(PRIORITIES),current.minimumPriority),'接收优先级'),
          '当前仅筛选五类助理摘要报告，按正式审核等级缩小接收范围，P0 始终包含。其他提醒继续沿用各自规则；独立风险提醒和验证码保留原安全设置。'),
        item('maxOrdinaryPerDay','普通消息每日上限','number',{required:true,min:0,max:200,step:1},'0 表示不设普通消息数量上限，平台限流与正式审核仍生效。'),
        item('cooldownMinutes','普通消息冷却（分钟）','number',{required:true,min:0,max:10080,step:1}),
        checked('quietHours.enabled','启用免打扰'),item('quietHours.start','免打扰开始','time',{required:true}),
        item('quietHours.end','免打扰结束','time',{required:true}))
    ];
    function draft(){
      const value=clone(current);
      for(const [path,{node,kind}] of controls){
        const next=kind==='checked'?node.checked:kind==='industries'?node.value.split(/[,，、\n]+/).map(x=>x.trim()).filter(Boolean):
          node.type==='number'?assistantIntegerDraft(node.value,controlLabels.get(path)):node.value;
        put(value,path,next);
      }
      return assistantPreferencesForUI(value);
    }
    function fill(values,baseline){
      for(const [path,{node,kind}] of controls){
        const value=get(values,path),original=baseline&&get(baseline,path);
        if(kind==='checked'){if(baseline)node.defaultChecked=original;node.checked=value;}
        else {
          const formatted=kind==='industries'?value.join('，'):String(value);
          if(baseline){
            const saved=kind==='industries'?original.join('，'):String(original);
            if(node.tagName==='SELECT')for(const option of node.options)option.defaultSelected=option.value===saved;
            else node.defaultValue=saved;
          }
          node.value=formatted;
        }
      }
      modeNote.textContent=MODE_NOTES[values.mode];
    }
    let form;
    form=settingForm(ctx,{title:'助理订阅设置',description:'设置保存在当前后台，电脑与手机共享。预览使用已保存的设置；下方草稿保存前不影响后台。',
      controls:formControls,cancel:()=>{modeNote.textContent=MODE_NOTES[mode.value];},
      confirmText:'保存本次助理订阅设置？正式推送仍需通过来源、风险、权限与统一规则审核。',
      save:async()=>{
        try{const saved=await session.save(draft());if(ctx.signal?.aborted)return '';
          fill(saved.preferences,saved.preferences);ctx.notify('投资助理设置已保存并读回。','success');await reload();return '已保存并读回。';
        }catch(error){throw Error(assistantSaveError(error));}
      },
      secondary:{label:'同步最新版本并保留草稿',run:async()=>{
        try{
          const inspected=await session.inspectLatest(draft());if(ctx.signal?.aborted)return '';
          if(inspected.conflicts.length&&!window.confirm('另一端也修改了以下设置：'+inspected.conflicts.map(path=>controlLabels.get(path)||describePath(path)).join('、')+'。保留这些字段的当前草稿，并同步其他最新设置？此操作尚不保存。'))
            return '已读取最新版本，未覆盖当前草稿。';
          const latest=session.adopt(inspected.latest);fill(inspected.merged,latest.preferences);
          form.dataset.dirty=String(!same(inspected.merged,latest.preferences));
          version.textContent='设置版本 '+latest.revision+' · 预览版本 '+view.revision+'，预览仍使用上次读取的已保存设置';
          return form.dataset.dirty==='true'?'已同步最新版本，当前草稿仍未保存。':'已同步最新版本，没有未保存的修改。';
        }catch(error){throw Error(assistantSaveError(error));}
      }}
    });
    const reset=action('恢复默认设置到草稿',()=>{
      if(form.querySelector('fieldset').disabled)return;
      try{
        fill(assistantPreferencesForUI(view.defaults));
        form.dispatchEvent(new Event('change',{bubbles:true}));
      }catch(error){ctx.notify(error.message,'error');}
    });
    if(!initial.writable){
      form.querySelector('fieldset').disabled=true;
      for(const button of form.querySelectorAll('button'))button.disabled=true;
      reset.disabled=true;version.textContent+=' · 当前实例只读';
    }
    wrap.append(version,form,el('div',{class:'fy-toolbar'},reset,action('放弃草稿并重新读取',()=>{
      if(form.dataset.dirty==='true'&&!window.confirm('放弃当前未保存的草稿并重新读取后台设置？'))return;
      reload();
    })));
    const readiness=assistantReadinessSummary(view);
    wrap.append(el('section',{class:'fy-assistant-readiness','data-assistant-readiness':readiness.state,'aria-live':'polite'},
      panel('摘要发送状态',readiness.title,readiness.details.map(text=>notice(text)))));
    const ruleState=view.rules?.available===true?(view.rules.sourceKind==='isolated-fixture'?'测试合同（待正式验收）':'已加载，仍需逐条审核'):'正式规则未就绪';
    const calendar=view.session?.calendarKnown===true?(view.session.openDay===true?'交易日':view.session.openDay===false?'非交易日研究':'日历待核验'):'日历待核验，暂停定时报告';
    wrap.append(panel('审核与通道状态','网关接受不代表手机已经收到；页面读取不会发送测试消息。',
      el('div',{class:'fy-metrics'},metric('统一推送规则',ruleState,view.rules?.ruleVersion||view.rules?.reason||'未返回规则版本'),
        metric('报告读取时私密通道',view.channel?.privateConfigured===true?'已配置':view.channel?.privateConfigured===false?'未就绪':'未知','当前配置见独立通知通道'),
        metric('网关连接',view.channel?.gatewayVerified===true?'接口记录已核验':'尚无核验记录'),
        metric('手机实际接收',view.channel?.receiverConfirmed===true?'确认标记待凭证核验':'尚无设备接收证据')),
      notice(calendar+' · '+(view.preview?.authorityReady===true?'当前实例可进入发送复核':'实例身份、授权或通道未就绪')),
      notice('消息优先级由正式规则裁决；偏好不会降低原风险门槛。')));
    const reports=rows(view.preview?.reports);
    // Render the exact original approved/blocked body; a local view must not
    // reformat reviewed text or imply a delivery receipt.
    const briefText=(text,kind)=>{
      const outline=projectSignalBriefOutline(text);
      return el('div',{class:'fy-signal-brief-frame','data-brief-frame':kind},
       el('div',{class:'fy-signal-brief-label'},assistantBriefLabel(kind)),
       outline?el('div',{class:'fy-signal-brief-outline','aria-label':'原文阅读摘要'},
        el('small',{},'阅读摘要 · 以下分区不替代原文或审核'),
        outline.metadata.map(line=>el('small',{class:'fy-signal-brief-meta'},line)),
        outline.sections.map(section=>el('div',{class:'fy-signal-brief-part','data-brief-part':section.label},el('strong',{},section.label),el('p',{},section.text)))):null,
       el('details',{class:'fy-details fy-signal-brief-original',open:!outline},el('summary',{},'完整原始正文'),
        el('pre',{class:'fy-assistant-text fy-signal-brief-text','data-brief-kind':kind,'aria-label':assistantBriefLabel(kind)},text)));
    };
    wrap.append(panel('实际消息预览','SIGNAL FIELD 信号简报 · 现有纯文本通道。已审核正文与独立待审草稿分开显示；待审不代表发送许可，发送前仍会复核。',
      reports.length?el('div',{class:'fy-stack'},reports.map(row=>el('article',{class:'fy-assistant-message fy-signal-brief-preview'},
        el('div',{class:'fy-item-head'},el('h3',{},ASSISTANT_REPORT_LABELS[row.reportKey]||'当前报告'),
          el('span',{class:'fy-tag'},assistantStageLabel(row.status))),
        notice([assistantReasonLabel(row.reason),Array.isArray(row.policy?.reasonCodes)?row.policy.reasonCodes.filter(code=>typeof code==='string').join('、'):'',
          row.policy?.priority,row.policy?.ruleVersion].filter(Boolean).join(' · ')||'后台未提供审核说明'),
        typeof row.text==='string'?briefText(row.text,'approved'):
          row.status==='blocked'&&row.reviewDraft?.scope==='scheduled-close-market-review-v1'&&
          row.reviewDraft.requiresIndependentReview===true&&row.reviewDraft.authorizesDelivery===false&&
          typeof row.reviewDraft.text==='string'?el('details',{class:'fy-details'},
            el('summary',{},'原始收盘待审草稿（尚未批准发送）'),
            notice('来源、策略和独立风险审核待完成；不是参与建议或发送回执。'),
            briefText(row.reviewDraft.text,'draft'),
            el('small',{},'消息编号 '+row.reviewDraft.messageId),
            el('small',{},'审核摘要 '+row.reviewDraft.payloadDigest)):
          notice('当前没有获准展示的消息正文。'),
        row.eventId&&el('small',{},'事件编号 '+row.eventId)))):empty(assistantEmptyPreview(view),view.preview?.reason||'仅在所设时段且具备有效来源时生成；日历未知、资料缺失或审核未通过时保持暂停。')));
    const cards=rows(view.center?.cards);
    wrap.append(panel('六中心资料观察','保留原始时点和缺失项；资料可见不等于形成参与建议或取得发送许可。',
      cards.length?el('div',{class:'fy-assistant-center-grid'},cards.map(card=>el('details',{class:'fy-details'},
        el('summary',{},ASSISTANT_CATEGORY_LABELS[card.id]||label(card.title),' · ',card.ready===true?'已有原始资料':'资料待核验'),
        notice(card.mode==='dated-observation'?'历史观察，不能作为当前参与条件':card.mode==='current-observation'?'原时点观察':'状态待核验'),
        typeof card.message?.text==='string'?briefText(card.message.text,'center'):notice('暂无可核验摘要')))):empty('暂无中心资料')));
    return wrap;
  }));
  host.append(history.element);
  return host;
}

// Keep the private history DOM and its cursor separate from preferences or
// preview reloads. No overview response can replace an explicitly read page.
function investmentAssistantHistory(ctx,ui){
  const {el,action,panel,notice,input,select,table,date,request}=ui;
  let history=null,requestRevision=0,nextCursor=null,previousPage=null,queried=false;
  const historyBox=el('div',{'data-assistant-history-rows':true});
  const status=el('p',{role:'status',class:'fy-note','data-assistant-history-status':true},'正在读取近期历史范围。');
  const coverageNotice=notice('归档范围待核验。');
  const filter=select('assistant-history-status',[['','全部阶段'],...HISTORY_STAGES.map(key=>[key,assistantStageLabel(key)])],'');
  filter.setAttribute('aria-label','查询推送阶段');
  const search=input('assistant-history-search','','search',{'aria-label':'查询消息或事件编号',placeholder:'查询消息或事件编号'});
  const first=action('查询已保存历史',()=>load(''));
  const next=action('下一页',()=>load(nextCursor));next.disabled=true;
  function show(rowsToShow){
    if(!rowsToShow.length){historyBox.replaceChildren();return;}
    historyBox.replaceChildren(table([['记录时点',row=>date(row.at)],['报告',row=>ASSISTANT_REPORT_LABELS[row.reportKey]||'报告待核对'],
      ['阶段',row=>assistantStageLabel(row.status)],['优先级',row=>row.priority||'未知'],
      ['原事件变更与版本',assistantEventChangeLabel],
      ['说明与审核版本',row=>el('div',{},el('span',{},assistantReasonLabel(row.reason)),row.ruleVersion&&el('small',{},row.ruleVersion))],
      ['消息与事件编号',row=>el('div',{},el('div',{},'消息：',row.messageId?el('code',{},row.messageId):'未记录'),
        el('div',{},'事件：',row.eventId?el('code',{},row.eventId):'未记录'))]],rowsToShow));
  }
  function showCoverage(coverage){
    coverageNotice.textContent='五类定时报告已记录区间：'+date(coverage.fromAt)+' 至 '+date(coverage.throughAt)+
      '。归档起点之前的历史未知。';
  }
  async function load(cursor){
    if(cursor===null||ctx.signal?.aborted)return;
    const q=search.value.trim(),stage=filter.value,turn=++requestRevision;
    queried=true;
    if(q&&!/^[a-f0-9]{1,64}$/.test(q)){
      nextCursor=null;next.disabled=true;
      status.textContent='消息或事件编号须为 1 至 64 位小写十六进制字符。';return;
    }
    const query=new URLSearchParams({limit:'100',q,status:stage});
    if(cursor)query.set('cursor',cursor);
    first.disabled=true;next.disabled=true;status.textContent='正在核验已保存历史…';
    try{
      const raw=await request(ctx,'/api/investment-assistant/history?'+query,{timeoutMs:15000});
      if(ctx.signal?.aborted||turn!==requestRevision)return;
      const page=checkedAssistantHistoryPage(raw,{q,status:stage,cursor,previous:previousPage});
      const saved=assistantHistoryRows({history:page.rows});
      previousPage=page;nextCursor=page.nextCursor;history=saved;
      showCoverage(page.coverage);show(history);
      status.textContent=page.rows.length?
        '已保存区间匹配 '+page.matchedTransitions+' 条状态记录；本页 '+(page.offset+1)+'—'+(page.offset+page.rows.length)+' 条。 更早历史完整性仍未知。':
        '已保存区间内没有匹配的状态记录。';
    }catch(error){
      if(ctx.signal?.aborted||turn!==requestRevision)return;
      nextCursor=null;
      status.textContent=(error?.status===409||error?.statusCode===409?'历史记录已更新，请重新查询第一页。':
        error?.message||'历史查询未完成。')+(history?.length?' 原列表保留，未自动重试。':' 尚无已核验的查询结果。');
    }finally{
      if(!ctx.signal?.aborted&&turn===requestRevision){first.disabled=false;next.disabled=!nextCursor;}
    }
  }
  function filterChanged(){
    requestRevision++;nextCursor=null;next.disabled=true;first.disabled=false;
    status.textContent='筛选已修改。点击“查询已保存历史”以应用，当前保留上一次已读记录。';
  }
  filter.addEventListener('change',filterChanged);search.addEventListener('input',filterChanged);
  const element=panel('助理推送历史','查询五类定时报告已保存的状态变化。手机接收仍需设备凭据。',
    coverageNotice,el('div',{class:'fy-toolbar'},filter,search,first,next),status,historyBox,
    el('div',{class:'fy-toolbar'},action('查看全部投递追踪',()=>ctx.navigate('inbox','push')),action('历史研究与结果跟踪',()=>ctx.navigate('lab','records'))));
  return {element,update(view){
    if(queried||ctx.signal?.aborted)return;
    const captured=view?.historyCoverage;
    if(view?.historyStatus!=='available'||captured?.scope!==HISTORY_SCOPE||
      captured.status!=='captured-range'||!capturedCoverage(captured.coverage)||
      ![captured.transitions,captured.legacyRecords].every(count)||
      !Array.isArray(view.history)||!Array.isArray(view.dispatch)){
      status.textContent='历史存储当前无法核验。'+(history?.length?' 仍显示上一次已核验记录。':' 请使用历史查询重试。');return;
    }
    const recent=assistantHistoryRows(view);
    if(!recent.length&&(view.history.length||view.dispatch.length||captured.transitions||captured.legacyRecords)){
      status.textContent='历史摘要缺少可显示的原记录。请查询已保存历史。';return;
    }
    history=recent;
    showCoverage(captured.coverage);show(history);
    status.textContent=history.length?'当前显示近期记录；可按下面的条件查询已保存区间。':
      '已核验的近期记录为 0 条。可查询已保存区间。';
  }};
}

// Both push cards compare the same public projection. Never copy channel credentials.
export function pushPolicySnapshot(data){
  const {revision,writable,preferences:a}=config(data);
  const settings={},ranges={},lines=[];
  const flag=v=>v?'开':'关';
  for(const key of ['auctionPreview','quietStart','quietEnd','viewIdleHours','digestSilent']){
    const s=data.cfgSet?.[key],v=s?.value;
    if(!s?.label||!(key==='viewIdleHours'?count(v):key.startsWith('quiet')?time(v):typeof v==='boolean'))
      throw Error('服务端开关不完整');
    settings[key]=v;
    lines.push(s.label+' '+(typeof v==='boolean'?flag(v):v));
  }
  const labels={probThreshold:'概率推送线',pushMinProb:'推送概率下限',pushMinProbPre:'预推送概率下限',
    simGate:'相似度',bigMoneyPct:'大单比例',activePctThreshold:'活跃比例',pushMaxPerDay:'每日推送上限',
    pushDailyMsgs:'每日消息上限',pushMaxPerCode:'单股每日上限',pushCooldownMin:'推送冷却'};
  for(const [key,label] of Object.entries(labels)){
    const {cur,using,min,max,bad,hint}=data.cfgRange?.[key]||{};
    if(![using,min,max].every(Number.isFinite)||using<min||using>max||typeof hint!=='string'||
       !(bad===''?cur===using:bad==='unset'?cur===null:bad==='bad'&&(cur===null||Number.isFinite(cur))))
      throw Error('服务端范围不完整');
    ranges[key]={cur,using,min,max,bad,hint};
    lines.push(label+' '+(bad==='unset'?'未设，':bad==='bad'?'原值异常，':'')+'生效 '+using+' ['+min+'–'+max+'] '+hint);
  }
  const q=a.quietHours;
  const summary='版本 '+revision+' · '+(writable?'可写':'只读');
  const details=['普通提醒 '+flag(a.enabled)+' · '+a.minimumPriority+' · 每日 '+a.maxOrdinaryPerDay+
    ' 条（0 关闭普通提醒） · 冷却 '+a.cooldownMinutes+' 分钟',
    '助理静默 '+flag(q.enabled)+' '+q.start+'–'+q.end,'服务端设置（保存偏好同步每日消息上限、推送冷却和静默时段）',...lines].join('\n');
  return {revision,writable,preferences:a,settings,ranges,summary,details};
}
