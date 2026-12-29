import {holdingNewsReceipt} from './news-risk-receipt.mjs';
import {paperOrderStatus} from './execution-evidence.mjs';
import {h,button,format,money,dateTime,scrubSensitiveString,updateReadout} from './ui.js';
import {riskHoldingConcentration,riskAssetComposition,riskAssessmentReadout,riskEquityChartRuns} from './account-readout.mjs';
import {channelStatusFor,channelFlag,watchChannelStatus} from './push-log-readout.mjs';
import {validateRiskRead,createRiskReceiptTracker,remainingRiskViewMs,riskViewMatches,createRiskScope,boundRiskResearch,boundRiskAction,watchRiskVisibility,boundRiskAlerts,matchesRiskUpdate,buildRiskAlertMutation,createRiskMutationGate,projectRiskNotificationHistory,riskMissingFields,riskSummaryCount} from './risk-workbench-read-scope.mjs';
const monotonicNow=()=>globalThis.performance.now();
const expiredMessage='本次风险证据展示窗口已过期，需重新读取；原风险未解除。';

const riskEvent=meta=>meta?.manual===true||meta?.invalidate===true&&(!meta.domains||meta.domains.some(domain=>['risk','account','evidence','research','market'].includes(domain)));

const list=value=>Array.isArray(value)?value:[];
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const val=value=>finite(value)?format(value):'未知';
const yuan=value=>finite(value)?money(value)+' 元':'未知';
const percent=value=>finite(value)?format(value,2)+'%':'未知';
const edit=ctx=>ctx.role==='edit';
const category={data:'数据',market:'市场',stock:'个股',portfolio:'组合',strategy:'策略',execution:'执行',system:'系统'};
const severity={critical:'关键风险',warning:'需要处理',unknown:'风险未知',info:'一般信息'};
const levels={1:'一级：风险苗头',2:'二级：风险积累',3:'三级：风险触发',4:'四级：紧急防御'};
const assessment={'risk-detected':'命中已定义风险','not-triggered':'未命中已定义风险','unable-to-assess':'无法评估'};
const evidenceStates={complete:'证据完整',partial:'证据部分完整',conflict:'证据存在冲突',unverified:'证据尚未验证'};
const dataStates={valid:'数据有效',stale:'数据过期',missing:'数据缺失',interrupted:'数据断流'};
const actionStates={allowed:'动作检查允许',blocked:'动作被阻止',unconfirmed:'动作无法确认'};
const contractMissing={'original-evidence-time':'原始证据时间','first-knowable-time':'首次可知时间','rule-version':'规则版本',
  'input-version':'输入快照版本',
  'validated-accumulation-window-or-effective-rule':'已验证的积累窗口或生效规则依据','current-action-permission':'当前原后端动作许可'};
const evidence={available:'证据可用',partial:'部分证据',missing:'证据缺失',stale:'证据过期',conflict:'来源冲突',unknown:'证据未知'};
const execution={'not-applicable':'不涉及执行','condition-triggered':'条件触发',allowed:'当前检查允许',submitted:'已提交',
  'partially-filled':'部分成交',filled:'成交完成',failed:'失败','pending-reconciliation':'待核对',observing:'继续观察',unknown:'执行未知'};
const delivery={'not-queued':'未排队',queued:'已排队','gateway-accepted':'网关已受理','gateway-rejected':'网关拒绝',unconfirmed:'结果未确认','receiver-confirmed':'接收端已确认'};
const notificationLabel=value=>[delivery[value?.status]||'尚无回执',
  value?.admissionStatus==='daily-limit'?'已达每日限额':value?.admissionStatus==='cooldown'?'普通提醒冷却中':null].filter(Boolean).join(' · ');
const configuration={active:'已启用','not-configured':'未配置 / 未启用',invalid:'配置未通过验证',disabled:'已停用',unknown:'配置未知'};
const metric=(label,value,note)=>h('div',{class:'fy-metric'},h('span',{},label),h('strong',{},value),note?h('small',{},note):null);
const section=(title,...children)=>h('section',{class:'fy-panel'},h('h2',{},title),...children);
const note=text=>h('p',{class:'fy-muted',role:'status'},text);
const detail=(label,value)=>h('div',{},h('dt',{},label),h('dd',{},value));
function table(headers,rows){return h('div',{class:'fy-table-wrap'},h('table',{class:'fy-table'},
  h('thead',{},h('tr',{},headers.map(label=>h('th',{},label)))),h('tbody',{},rows.map(row=>h('tr',{},row.map(value=>h('td',{},value??'未知')))))));}
const unknown=message=>note(message||'风险证据尚不可用，当前风险未知。');
let viewSequence=0;

// A disconnected page cannot retain current private execution evidence. Route
// disposal removes every listener; pageshow rereads after a bfcache return.
function watchConnectivity(ctx,invalidate,refresh){
  let online=globalThis.navigator?.onLine!==false,pageActive=true;
  const events=new AbortController();
  let visibility=null;
  const available=()=>online&&pageActive&&!events.signal.aborted&&!ctx.signal?.aborted&&visibility?.visible()!==false;
  const listen=(name,fn)=>globalThis.addEventListener?.(name,fn,{signal:events.signal});
  const resume=()=>{if(available()&&edit(ctx))refresh();};
  visibility=watchRiskVisibility(globalThis.document,{signal:events.signal,
    onHidden:()=>invalidate('页面已进入后台，当前风险需重新读取；原风险未解除。'),onVisible:resume});
  listen('offline',()=>{online=false;invalidate('连接已断开，当前风险待重新核对。');});
  listen('pagehide',()=>{pageActive=false;invalidate('页面已离开，风险证据需重新读取。');});
  listen('online',()=>{online=true;resume();});
  listen('pageshow',()=>{pageActive=true;online=globalThis.navigator?.onLine!==false;resume();});
  function dispose(){events.abort();visibility.dispose();ctx.signal?.removeEventListener('abort',dispose);}
  ctx.signal?.addEventListener('abort',dispose,{once:true});
  if(ctx.signal?.aborted)dispose();
  return {available,dispose};
}

async function read(ctx,{accountId='pool',code,signal}={}){
  if(!edit(ctx))throw Error('请登录后查看账户风险');
  const query=new URLSearchParams({account:accountId});if(code)query.set('code',code);
  const reply=await ctx.api('/api/risk-workbench?'+query,{signal:signal||ctx.signal});
  if(reply?.ok!==true)throw Error(reply?.error||'未取得同一账户的完整风险回执');
  const report=validateRiskRead(reply,accountId,code??null);
  // A valid core report does not make a separately mismatched alert archive
  // readable or editable. Do not display its root causes or preferences.
  return report.alerts&&!boundRiskAlerts(report)?{...report,alerts:null}:report;
}

function riskCard(risk,report,{ctx,compact=false,mutate,scope='workbench',canAct=()=>false}={}){
  const group=list(report.alerts?.groups).find(row=>row.rootCauseId===risk.rootCauseId);
  const previous=risk.lastValidRisk||group?.lastValidRisk;
  const original=holdingNewsReceipt(risk,report);
  const currentLabel=levels[risk.riskLevel]||assessment[risk.assessmentState]||'无法评估';
  const card=h('article',{class:'fy-risk-item','data-risk-id':risk.id,'data-risk-root':risk.rootCauseId,
    'data-risk-severity':risk.severity,'data-risk-state':risk.status,'data-risk-level':risk.riskLevel??'',
    'data-risk-assessment':risk.assessmentState||'unable-to-assess','data-risk-contract':risk.riskContract?.version||'unknown'},
    h('div',{class:'fy-item-head'},h('strong',{},risk.object?.label||risk.object?.id||'风险事项'),
      h('span',{class:'fy-tag'},currentLabel)),
    h('div',{class:'fy-risk-statuses',role:'group','aria-label':'独立风险证据、数据及动作状态'},h('span',{'data-risk-axis':'evidence'},evidenceStates[risk.evidenceState]||'证据尚未验证'),
      h('span',{'data-risk-axis':'data'},dataStates[risk.dataState]||'数据缺失'),h('span',{'data-risk-axis':'action'},actionStates[risk.actionState]||'动作无法确认'),
      ['warning','critical'].includes(risk.severity)?h('span',{},'原提醒：'+severity[risk.severity]):null,
      risk.executionStatus!=='not-applicable'?h('span',{},execution[risk.executionStatus]||'执行未知'):null,
      group?.muted?h('span',{},'通知静音 · 站内限制保留'):null),
    h('p',{},risk.facts?.[0]||'缺少具体事实'),
    original?note(original):null,
    h('p',{class:'fy-muted'},'影响：'+(risk.impact||'原回执未明确影响范围')),
    list(risk.riskContract?.missing).length?h('p',{class:'fy-note'},'需要补齐：'+list(risk.riskContract.missing).map(value=>contractMissing[value]||value).join('；')):null,
    list(risk.checks).length?h('p',{},'建议检查：'+list(risk.checks).join('；')):null,
    risk.restrictions?.length?h('p',{},'当前限制：'+risk.restrictions.join('；')):null,
    risk.assessmentState==='not-triggered'?note('仅表示本次检查未发现已定义条件，不代表没有风险。'):null,
    risk.assessmentState==='unable-to-assess'?note('当前无法评估：'+(evidenceStates[risk.evidenceState]||'证据尚未验证')+' / '+
      (dataStates[risk.dataState]||'数据缺失')+'；本次原始数据时间：'+dateTime(risk.riskContract?.dataAt??risk.sourceAt)):null,
    previous&&(risk.assessmentState==='unable-to-assess'||group?.observationGap)?note('上次有效风险：'+
      (levels[previous.riskLevel]||'等级未知')+' · '+dateTime(previous.sourceAt)+'；当前无法继续判断，原风险未解除。'):null,
    risk.resolutionBlockedReason||group?.resolutionBlockedReason?note(risk.resolutionBlockedReason||group.resolutionBlockedReason):null);
  const missing=riskMissingFields(risk.riskContract);
  const details=h('details',{class:'fy-details',id:'risk-proof-'+scope+'-'+risk.id},h('summary',{},'来源、检查与解除条件'),
    h('ul',{},list(risk.facts).slice(1).map(value=>h('li',{},value))),
    h('dl',{class:'fy-detail-grid'},detail('来源',risk.source),detail('来源时点',dateTime(risk.sourceAt)),
      detail('首次可知时间',dateTime(risk.riskContract?.firstKnowableAt)),detail('原始数据时间',dateTime(risk.riskContract?.dataAt)),
      detail('本次评估时间',dateTime(report.generatedAt)),
      detail('建议检查',list(risk.checks).join('；')),detail('解除条件',list(risk.releaseConditions).join('；')),
      detail('动作核验原因',list(risk.actionReasons).join('；')),detail('规则版本',risk.riskContract?.ruleVersion||'尚未取得'),
      detail('待补证据',missing===null?'待补清单未返回，证据完整性待核验':missing.length?missing.map(value=>contractMissing[value]||value).join('；'):'本合同未列待补必需字段，不代表风险解除'),
      detail('后续状态',risk.followUp||risk.status)),
    list(risk.sources).length>1?table(['证据来源','来源时点'],risk.sources.map(row=>[row.source,dateTime(row.sourceAt)])):null,
    list(risk.evidenceReferences).length?table(['原计划 / 观察','开仓事件 / 规则','原订单'],risk.evidenceReferences.map(ref=>[
      [ref?.planId,ref?.observationId].filter(Boolean).join(' / ')||'未关联',
      [ref?.entryEventId,ref?.ruleId].filter(Boolean).join(' / ')||'未关联',list(ref?.orderIds).join('、')||'未关联'])):null,
    risk.references?.planId?note('原计划 '+risk.references.planId):null,
    list(risk.references?.orderIds).length?note('原订单 '+risk.references.orderIds.join('、')):null,
    group?h('dl',{class:'fy-detail-grid'},detail('首次出现',dateTime(group.firstSeenAt)),detail('最后观察',dateTime(group.lastSeenAt)),
      detail('查看状态',group.viewed?'已查看':'未查看'),detail('通知状态',notificationLabel(group.notification)),
      detail('接收端确认',group.notification?.receiverConfirmed===true&&group.notification?.status==='receiver-confirmed'?'已有确认':'尚无接收证据')):note('尚未持久记录提醒生命周期'),
    group?.notification?.admissionReason?note(group.notification.admissionReason):null,
    group?.observationGap?note('后续观察缺档，尚未解除原风险。'):null);
  card.append(details);
  if(!compact&&group&&ctx&&mutate){
    const act=async(action,extra={})=>{
      if(!edit(ctx)||ctx.signal?.aborted||!canAct())return;
      await mutate({action,rootCauseId:risk.rootCauseId,...extra});
    };
    const categoryMuted=(report.alerts?.preferences?.[group.classification+'MutedUntil']||0)>Date.now();
    const rootMuted=(group.rootMutedUntil??(!categoryMuted?group.mutedUntil:0))>Date.now();
    const muteButton=button(categoryMuted&&!rootMuted?'已随类别静音':rootMuted?'恢复通知':'静音30分钟',
      ()=>act('mute',{mutedUntil:rootMuted?null:Date.now()+30*60000}),'quiet');
    muteButton.disabled=categoryMuted&&!rootMuted;
    card.append(h('div',{class:'fy-toolbar'},button(group.viewed?'已查看':'标为已查看',()=>act('view'),'quiet'),muteButton));
    if(categoryMuted)card.append(note('所属提醒类别仍在静音；可在“提醒与查看闭环”恢复该类别通知。'));
  }
  return card;
}

export function createRiskSummary(ctx,{title='需要处理的风险',code=null,autoload=true}={}){
  const scope='summary-'+(++viewSequence);
  const host=h('section',{class:'fy-panel fy-risk-summary','data-risk-summary':true},h('h2',{},title));
  let epoch=0,controller=null,lastRead=0,currentCode=code,requested=autoload,scopeSignal=null,receipt=null,expiryTimer=null;
  function dropReceipt(){clearTimeout(expiryTimer);expiryTimer=null;receipt=null;}
  function invalidate(message){
    epoch++;controller?.abort();dropReceipt();lastRead=0;
    host.replaceChildren(h('h2',{},title),...(message&&requested?[unknown(message)]:[]));host.hidden=!message||!requested;
  }
  function clear(){requested=false;scopeSignal=null;scopeBinding.detach();invalidate();}
  const scopeBinding=createRiskScope(clear),receiptTracker=createRiskReceiptTracker();
  const connection=watchConnectivity(ctx,message=>edit(ctx)?invalidate(message):invalidate(),()=>{if(requested)void refresh();});
  function expire(token){
    if(receipt!==token)return;
    dropReceipt();lastRead=0;host.replaceChildren(h('h2',{},title),unknown(expiredMessage));host.hidden=!requested;
  }
  async function refresh(options={}){
    const changed=options.code!==undefined&&options.code!==currentCode,scopeChanged=options.signal!==undefined&&options.signal!==scopeSignal;
    if(options.code!==undefined)currentCode=options.code;
    if(changed&&options.signal===undefined){scopeSignal=null;scopeBinding.detach();}
    if(options.signal!==undefined){
      scopeSignal=options.signal;
      if(scopeSignal){if(!scopeBinding.set(scopeSignal))return;}else scopeBinding.detach();
    }
    if(ctx.signal?.aborted||scopeSignal?.aborted){clear();return;}
    if(!edit(ctx)){invalidate();return;}
    requested=true;
    if(!connection.available()){invalidate('连接已断开，当前风险待重新核对。');return;}
    const selected=currentCode??null,turn=++epoch;controller?.abort();controller=new AbortController();
    const active=controller,startedAt=monotonicNow();
    host.hidden=false;
    if(changed||scopeChanged){dropReceipt();host.replaceChildren(h('h2',{},title),unknown('正在读取所选标的风险…'));}
    try{
      const report=await read(ctx,{code:selected,signal:active.signal});
      if(turn!==epoch||active.signal.aborted||scopeSignal?.aborted||!connection.available()||!edit(ctx))return;
      const next=receiptTracker.accept({report,accountId:'pool',selectedCode:selected,startedAt,receivedAt:monotonicNow()});
      if(!next)throw Error(expiredMessage);
      dropReceipt();receipt=next;expiryTimer=setTimeout(()=>expire(next),remainingRiskViewMs(next,monotonicNow()));
      lastRead=Date.now();const risks=report.risks.filter(row=>row.status!=='resolved');
      const detail=selected?report.securitySummary:null;
      const totals=selected?report.accountSummary:report.summary;
      const direct=selected?risks.filter(r=>detail.roots.includes(r.rootCauseId)):[];
      const shared=selected?risks.filter(r=>!detail.roots.includes(r.rootCauseId)):risks;
      updateReadout(host,h('h2',{},title),note(report.account.label+' · '+dateTime(report.generatedAt)),
        selected?note(selected+' · '+(detail.counts?
          '本股需处理 '+riskSummaryCount(detail.counts.actionable)+' 项 · 证据未知 '+riskSummaryCount(detail.counts.unknown)+' 项':
          '暂无本股专属风险记录，风险仍待核验')):null,
        ...direct.slice(0,3).map(row=>riskCard(row,report,{compact:true,scope})),
        selected&&shared.length?note('共享风险与账户约束'):null,
        ...shared.slice(0,3).map(row=>riskCard(row,report,{compact:true,scope})),
        !risks.length?note('本次未返回待处理事项；仅代表已核对的证据范围。'):null,
        note((selected?'全账户':'')+'需处理 '+riskSummaryCount(totals.actionable)+' 项 · 证据未知 '+riskSummaryCount(totals.unknown)+' 项'),
        button('打开风险中心',()=>ctx.navigate('assets','risk'),'quiet'));
    }catch(error){if(!edit(ctx))invalidate();else if(turn===epoch&&!active.signal.aborted&&connection.available()){
      dropReceipt();lastRead=0;updateReadout(host,h('h2',{},title),unknown(error.message));
    }}
  }
  ctx.signal?.addEventListener('abort',clear,{once:true});
  ctx.onState?.((_state,meta)=>{if(!edit(ctx))invalidate();else if(autoload&&requested&&connection.available()&&(riskEvent(meta)||Date.now()-lastRead>=10000)){if(riskEvent(meta))invalidate('风险依据已变化，正在重新核对；原风险未解除。');void refresh();}});
  if(autoload)queueMicrotask(()=>{if(requested)void refresh();});
  host.refresh=refresh;host.clear=clear;host.dispose=()=>{connection.dispose();clear();};return host;
}

function riskCompositionView(report){
 const r=riskAssetComposition(report);
 const largest=riskHoldingConcentration(report);
 if(!r)return note('资产结构待核验：缺少同账户、同阶段的完整估值或现金对账；不按部分持仓估算占比。');
 return h('section',{class:'fy-risk-asset-composition','aria-label':'本账户已核验权益结构'},
  h('h3',{},'本账户权益结构'),h('p',{class:'fy-muted'},'权威现金与完整持仓市值；可用资金另列，冻结资金不是第三份资产。'),
  r.cashPct===null?note('原权益为零，无有效占比分母。'):h('div',{class:'fy-risk-composition-track','aria-hidden':'true'},h('i',{'data-asset-part':'cash',style:'width:'+r.cashPct.toFixed(4)+'%'}),h('i',{'data-asset-part':'market',style:'width:'+r.marketPct.toFixed(4)+'%'})),
  h('div',{class:'fy-grid two'},metric('权威现金',yuan(r.cash),r.cashPct===null?'占比不适用':percent(r.cashPct)),metric('已核验持仓市值',yuan(r.marketValue),r.marketPct===null?'占比不适用':percent(r.marketPct))),
  largest?metric('最大单股占权益 · '+largest.code,percent(largest.pct),
   '估值时点 '+dateTime(report.generatedAt)+' · '+(largest.links?
    '关联原文 '+largest.links+' 条，最近归档 '+dateTime(largest.lastKnownAt)+'，仅供核对':'未取得关联原文，风险未判定')):
   r.positions?note('单股集中度待核验。'):null,
  note('估值持仓 '+r.positions+' 个；不含手工申报或其他账户。'));
}
function riskAssessmentView(report){
 const r=riskAssessmentReadout(report);if(!r)return note('原风险记录分布待核验。');
 return h('section',{class:'fy-risk-assessment-reading','aria-label':'原未解除记录的评估状态'},
  h('h3',{},'未解除记录 · 评估状态'),note('仅本账户返回的 '+r.total+' 条未解除记录。此分布不等于全账户风险概率，不受下方分类筛选影响。'),
  h('div',{class:'fy-grid three'},metric('命中已定义风险',String(r.counts.detected)),metric('未命中已定义风险',String(r.counts.notTriggered)),metric('无法评估',String(r.counts.unable))),
  note('未命中不代表安全；缺档和历史风险仍按原证据单独核对。'));
}
function riskHistoryFigure(r,runs,kind){
 const points=runs.flat();if(!points.length)return note(kind==='equity'?'缺少可绘制的权益采样。':'缺少可绘制的原观察回撤。');
 const isDD=kind==='drawdown',values=points.map(p=>p.value);
 let lo=isDD?0:Math.min(...values),hi=Math.max(...values);
 const span=hi-lo,ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 svg.setAttribute('viewBox','0 0 320 112');svg.setAttribute('role','img');svg.setAttribute('aria-label',isDD?'原观察回撤分段图':'原账户权益分段图');
 const position=p=>[5+310*(p.at-r.from)/Math.max(1,r.to-r.from),span?(isDD?6+100*(p.value-lo)/span:106-100*(p.value-lo)/span):56];
 for(const run of runs){
  if(run.length===1){const [x,y]=position(run[0]),dot=document.createElementNS(ns,'circle');dot.setAttribute('cx',x.toFixed(3));dot.setAttribute('cy',y.toFixed(3));dot.setAttribute('r','2.2');dot.setAttribute('fill','currentColor');svg.append(dot);continue;}
  const line=document.createElementNS(ns,'polyline');line.setAttribute('points',run.map(p=>position(p).map(v=>v.toFixed(3)).join(',')).join(' '));
  line.setAttribute('fill','none');line.setAttribute('stroke','currentColor');line.setAttribute('stroke-width','1.7');line.setAttribute('vector-effect','non-scaling-stroke');svg.append(line);
 }
 return h('figure',{class:'fy-risk-history-figure','data-history-kind':kind},
  h('figcaption',{},isDD?'原观察回撤 · 非连续全账户回撤':'原核验权益 · 人民币元'),
  h('div',{class:'fy-risk-history-axis'},h('span',{},'范围 '+(isDD?percent(lo):yuan(lo))),h('span',{},isDD?percent(hi):yuan(hi))),svg,
  h('small',{},dateTime(r.from)+' 至 '+dateTime(r.to)+' · '+points.length+' 个有效观察点 / '+runs.length+' 段；缺档处不连线。'));
}
function riskHistoryView(report){
 const r=riskEquityChartRuns(report);
 if(!r||!r.samples)return note('原账户历史采样待核验，不以已结算盈亏替代权益或回撤。');
 return h('section',{class:'fy-risk-history-visual','aria-label':'原账户权益观察分段'},
  h('h3',{},'权益与回撤观察'),note('原窗口 '+r.samples+' 个采样 · 缺档 '+r.gapCount+' 条'+(r.truncated?' · 有界截取':'')+'；仅展示原始观察范围。'),
  riskHistoryFigure(r,r.equityRuns,'equity'),riskHistoryFigure(r,r.drawdownRuns,'drawdown'));
}
function equityPanel(report){
  const e=report.equity,history=report.equityHistory?.history;
  return section('账户权益与观察回撤',
    note('来源为原权威模拟账户。手工申报持仓单独保留，不并入此权益。'),
    note('本页账户：'+(report.account?.label||report.account?.id||'未知')+'；账户修订 '+(report.accountRevision??'未知')+'；本次读取 '+dateTime(report.generatedAt)+'。可用资金与账面现金是不同口径。'),
    h('div',{class:'fy-metrics'},metric('可用资金',yuan(report.rules?.occupancy?.availableCash),'原风控占用回执，不用现金替代'),metric('核验时点权益',e?.status==='complete'?yuan(e.equity):'未知',
      '有效估值 '+(e?.coverage?.pricedPositions??'未知')+' / '+(e?.coverage?.positions??'未知')+' 个持仓'),
      metric('已结算盈亏',yuan(e?.settledPnl),'原成交及公司行为证据'),metric('持仓浮盈亏',yuan(e?.unrealizedPnl),'缺报价保留未知'),
      metric('已观察最大回撤',percent(history?.observedMaxDrawdownPct),'仅覆盖已记录采样时点')),
    riskCompositionView(report),riskHistoryView(report),
    h('dl',{class:'fy-detail-grid'},detail('权威现金',yuan(e?.cash)),detail('已观察持仓市值',yuan(e?.observedMarketValue)),
      detail('费用',yuan(e?.fees?.total)),detail('账户修订',report.accountRevision??'未知'),
      detail('权益证据时点',dateTime(e?.observedAt)),
      detail('当前观察回撤',percent(history?.currentObservedDrawdownPct)),detail('连续全账户最大回撤',percent(history?.continuousAccountMaxDrawdownPct))),
    note(e?.cashMovements?.note||'资金变动证据不足时不计算连续收益。'),
    ...list(report.equityMissingMessages).map(value=>note(value)),
    note(history?.note||'权益观察尚未形成连续区间，已结算收益曲线不能替代账户回撤。'),
    h('details',{class:'fy-details','data-fy-professional':'true',id:'risk-equity-history'},h('summary',{},'权益来源、观察区间与缺档'),
      note('观察 '+dateTime(history?.from)+' 至 '+dateTime(history?.to)+' · '+(history?.sampleCount??'未知')+' 个采样'),
      note('常规采样间隔 '+(finite(history?.samplingIntervalMs)?history.samplingIntervalMs/1000+' 秒':'未知')+'；缺档单列，不补造中间权益。'),
      history?.truncated?note('当前仅展示有界窗口，不能代表全历史最大回撤。'):null,
      note('账户来源指纹 '+(e?.source?.snapshotFingerprint||'未知')),
      table(['观察时点','权益（元）','观察回撤','计算分段（缺档另列）'],list(history?.points).slice(-40).map(row=>[dateTime(row.at),yuan(row.equity),percent(row.drawdownPct),row.segment])),
      table(['缺档起点','缺档终点','原因'],list(history?.gaps).slice(-20).map(row=>[dateTime(row.from),dateTime(row.to),row.code]))));
}
function rulePanel(report){
  const rules=report.rules,auto=rules?.automaticRules;
  return section('当前账户实际生效规则',
    note('规则版本 '+(rules?.policyVersion||(rules?.policyConfigured===false?'未配置统一限额':'配置版本未知'))+' · 测量 '+dateTime(rules?.generatedAt)),
    note(Array.isArray(rules?.rules)?'本次回执列出 '+rules.rules.length+' 条规则；未列出或未启用不表示允许交易。':'规则清单尚未返回，实际限制未知。'),
    table(['规则','状态','限额','占用','剩余','证据'],list(rules?.rules).map(row=>[
      row.label,configuration[row.configurationStatus]||'配置未知',row.enabled?val(row.limit)+' '+row.unit:row.configurationStatus==='not-configured'?'未启用':'未知',
      val(row.used),val(row.remaining),[evidence[row.evidenceStatus],...list(row.missing)].filter(Boolean).join('；')])),
    h('div',{class:'fy-metrics'},metric('持仓风险占用',yuan(rules?.occupancy?.heldValue)),metric('未成交买单敞口',yuan(rules?.occupancy?.pendingBuyValue)),
      metric('委托冻结资金',yuan(rules?.occupancy?.reservedCash)),metric('剩余可用资金',yuan(rules?.occupancy?.availableCash))),
    note(rules?.note||'提交和执行仍由原账户重新核对，不因卡片存在启用新规则。'),
    h('details',{class:'fy-details',id:'risk-automatic-rules'},h('summary',{},'原自动账户参数与来源'),
      note('来源 '+(auto?.source||'未知')+' · 版本 '+(auto?.version||'未知')+' · '+(auto?.enabled===true?'已启用':auto?.enabled===false?'已暂停':'状态未知')),
      h('dl',{class:'fy-detail-grid'},detail('最大持仓只数',val(auto?.parameters?.maxPos)),detail('原止损幅度',percent(finite(auto?.parameters?.sl)?auto.parameters.sl*100:null)),
        detail('原止盈幅度',percent(finite(auto?.parameters?.tp)?auto.parameters.tp*100:null)),detail('原持有交易日',val(auto?.parameters?.expireDays))),
      note(auto?.note||'配置缺失时不推定启用'),note('规则指纹 '+(rules?.policyFingerprint||'未配置'))));
}
function actionStamp(at){
  return at==null?'未取得':h('time',{datetime:new Date(at).toISOString()},dateTime(at)+'.'+String(at%1000).padStart(3,'0'));
}
function actionPanel(report){
  return section('风险动作与实际可执行性',
    note('计划止损价不是成交承诺。条件、执行许可、订单提交与成交分别保留证据。'),
    ...list(report.actions?.items).map(row=>{
      const reading=boundRiskAction(report,row),price=reading?.price,checkedAt=reading?.checkedAt;
      const orderStatus=order=>paperOrderStatus(order.orderId,order.status,
        reading&&order.source==='original-paper-order'&&order.evidenceStatus==='available'?{...order,checkedAt}:null,checkedAt);
      return h('article',{class:'fy-risk-action-reading'},
      h('h3',{},(row.name||row.code)+' · '+(execution[row.status]||'执行未知')+(row.continueObserving?' · 剩余持仓继续观察':'')),
      note(row.execution?.reason||'原执行许可未知'),
      h('div',{class:'fy-metrics'},metric('可卖数量',finite(row.constraints?.sellableQuantity)?val(row.constraints.sellableQuantity)+' 股':'未知'),metric('当日买入限制',finite(row.constraints?.todayLockedQuantity)?val(row.constraints.todayLockedQuantity)+' 股':'未知'),metric('冻结数量',finite(row.constraints?.frozenQuantity)?val(row.constraints.frozenQuantity)+' 股':'未知')),
      note('这些是本次原回执的限制，不是下单许可；执行前仍由原账户核对。'),
      h('details',{class:'fy-details',id:'risk-action-'+row.id.replace(/[^a-zA-Z0-9_-]/g,'-'),'data-risk-action':row.id},
      h('summary',{},(row.name||row.code)+' · '+(execution[row.status]||'执行未知')+(row.continueObserving?' · 剩余持仓继续观察':'')+' · 查看完整依据'),
      h('dl',{class:'fy-detail-grid'},detail('可卖数量',val(row.constraints?.sellableQuantity)+' 股'),
        detail('当日买入限制',val(row.constraints?.todayLockedQuantity)+' 股'),detail('冻结数量',val(row.constraints?.frozenQuantity)+' 股'),
        detail('剩余持仓',val(row.constraints?.remainingQuantity)+' 股'),
        detail('连续竞价',row.constraints?.session?.continuous===true?'当前属于连续竞价':row.constraints?.session?.continuous===false?'当前不满足连续竞价条件':'交易时段未知'),
        detail('当前核验价',yuan(price?.current)),detail('计划止损',yuan(row.constraints?.price?.stop)),detail('计划目标',yuan(row.constraints?.price?.target)),
        detail('原流动性可参与数量',val(row.constraints?.liquidity?.capacityQuantity)+' 股'),
        detail('报价来源',scrubSensitiveString(price?.source)||'未取得'),detail('原始报价',actionStamp(price?.quoteAt)),
        detail('报价接收',actionStamp(price?.receivedAt)),detail('计算时点',actionStamp(checkedAt))),
      note('原计划 '+(row.planId||'未关联冻结计划')+' · 原开仓事件 '+(row.entryEventId||'尚未核对')),
      note(row.observationCoverage?.note||'观察覆盖未知'),...list(row.missing).map(value=>note(value)),
      table(['原订单','状态核对','已成交','未成交'],list(row.orders).map(order=>[order.orderId,orderStatus(order),val(order.filledQuantity),val(order.remainingQuantity)])),
      table(['成交事件','原订单','成交时点','数量','实际成交价'],list(row.fills).map(fill=>[
        fill.eventId,fill.orderId,dateTime(fill.executionAt),val(fill.quantity),yuan(fill.price)]))));
    }),
    !report.actions?.items?.length?unknown('没有已读取的计划或可核验持仓动作；不据此断言无风险。'):null);
}
function adversePathPanel(stress){
  const path=stress?.adversePaths,odds=stress?.planOdds,theme=path?.simultaneousThemeRetreat,budget=path?.pendingBudget,protection=path?.heldProtection;
  const rangeLabel={'below-frozen-entry':'低于原区间','above-frozen-entry':'超过原上界','inside-frozen-entry':'区间内（非许可）','not-applicable-held':'持仓，不适用入场'};
  const stageLabel={'estimated-unverified':'原整仓检查通过，情景非许可','original-full-exit-blocked':'原整仓退出受限','unknown':'证据不足'};
  const statusLabel={unknown:'证据不足',partial:'部分证据',estimated:'固定假设估算','price-geometry-only':'未扣费价格空间',
    'entry-range-expired':'原买入区间失效','stop-reached':'原止损触及','target-reached':'原目标触及','already-held-unlinked':'已有持仓，未关联计划'};
  return h('details',{class:'fy-details',id:'risk-adverse-paths'},h('summary',{},'隔夜、连续下跌及冻结买单压力'),
    note('当前状态：'+(statusLabel[path?.status]||'证据不足')+' · 版本 '+(path?.assumptions?.version||'未知')+
      ' · 每段价格冲击 '+percent(path?.assumptions?.shockPerStepPct)+'；不代表真实逐股跌停价或成交保证。'),
    table(['假设路径','持仓盯市损失','当前受限批次损失','买单全成后情景损失（含费）','情景权益'],
      list(path?.paths).map(row=>[row.title,yuan(row.heldMarkLoss),yuan(row.currentlyRestrictedLotLoss),yuan(row.allPendingFillLoss),yuan(row.allPendingFillEquityAfter)])),
    note('原剩余买单金额 '+yuan(budget?.remainingBuyNotional)+' · 原估算费用 '+yuan(budget?.estimatedRemainingFees)+' · 原冻结现金 '+yuan(budget?.reservedCash)),
    note('原总仓位限额 '+percent(path?.grossLimit?.limitPct)+'；当前原占用 '+percent(path?.grossLimit?.currentOriginalUsedPct)+'。情景不是额度释放回执。'),
    table(['假设路径','假设全部成交后仓位','是否超原限额'],list(path?.paths).map(row=>[row.title,percent(row.allPendingFillGrossAfterPct),row.aboveOriginalGrossLimit===true?'是（情景）':row.aboveOriginalGrossLimit===false?'否（情景，非执行许可）':'未知'])),
    note('共同题材同时退潮（按股票去重，未含买单）：'+(theme?.status==='no-observed-overlap'?'未观察到重叠；不等于无风险':theme?.status==='estimated'?list(theme.symbols).join('、')+' · '+val(theme.themeCount)+' 个题材':'证据不足')+' · 假设损失 '+yuan(theme?.loss)),
    note(path?.note||'缺少同一时点原账户及行情，不能确认情景损失。'),
    h('h4',{},'冻结计划当前价格赔率'),
    table(['标的','适用范围','当前/止损/目标','未扣费收益风险比','状态'],list(odds?.rows).map(row=>[
      row.symbol,row.scope==='held-position'?'持仓':row.scope==='held-unlinked'?'持仓（未关联）':'未持仓候选',[yuan(row.currentPrice),yuan(row.stopPrice),yuan(row.targetPrice)].join(' / '),val(row.grossRewardRiskRatio),statusLabel[row.status]||'证据不足'])),
    h('h4',{},'原冻结保护条件与当前价格距离'),
    table(['标的','原买入区间','距上界余量','距止损 / 目标','适用状态'],list(odds?.rows).map(row=>{
      const p=row.priceReview;
      return [row.symbol,p?.entryRangeStatus==='not-applicable-held'?'不适用':[yuan(p?.frozenEntryMin),yuan(p?.frozenEntryMax)].join(' / '),
        percent(p?.remainingRiseToFrozenEntryCapPct),[percent(p?.signedDistanceToStopPct),percent(p?.signedDistanceToTargetPct)].join(' / '),
        rangeLabel[p?.entryRangeStatus]||'证据不足'];
    })),
    note('价格距离只基于原冻结条件，负值表示已越过相应边界；不自动修改止损、重新入场或解除风险。'),
    h('h4',{},'持仓浮盈回吐及无退出压力'),
    table(['标的','原剩余成本','当前浮盈亏','回吐至成本跌幅','第一段 / 第三段情景浮盈亏'],list(protection?.rows).map(row=>[
      row.symbol,yuan(row.originalRemainingCostBasis),yuan(row.currentUnrealizedPnl),percent(row.priceDeclineToErasePositivePnlPct),
      [yuan(row.scenarios?.[0]?.unrealizedPnlAfter),yuan(row.scenarios?.[2]?.unrealizedPnlAfter)].join(' / ')])),
    protection?.omittedPositions?note('另有 '+protection.omittedPositions+' 只持仓未展示，不代表无风险。'):null,
    note(protection?.note||'缺少同一原账户成本及当前估值，浮盈回吐未知。'),
    h('h4',{},'持仓分段防御假设（非委托）'),
    table(['标的','原整仓检查','假设移除 / 剩余股数','剩余市值'],list(odds?.rows).filter(row=>row.scope==='held-position').flatMap(row=>{
      const d=row.stagedDefense;
      if(d?.status!=='estimated-unverified')return [[row.symbol,stageLabel[d?.status]||'证据不足','不推定部分成交','未知']];
      return list(d.scenarios).map(s=>[row.symbol,stageLabel[d.status],val(s.hypotheticalRemovedQuantity)+' / '+val(s.residualQuantity),yuan(s.residualMarketValue)]);
    })),
    note('各分段是同一时点独立假设，不是连续订单、实际卖出金额、费用或可执行权限；原整仓检查受限时不推断部分可执行。'),
    odds?.omittedPlans?note('受界面范围限制另有 '+odds.omittedPlans+' 条计划未展示，不能据此判定其他计划安全。'):null,
    note(odds?.note||'尚未取得可用冻结计划与当时报价；胜率及期望收益未知。'));
}
function stressPanel(report){
  const original=report.stress;
  const stress=original?{...original,adversePaths:boundRiskResearch(report,'adversePaths'),planOdds:boundRiskResearch(report,'planOdds')}:original;
  const coverage=stress?.classificationCoverage;
  return section('多题材重叠与压力情景',
    note('权益与分类核验时点 '+dateTime(stress?.asOf)+' · '+(stress?.current===true?'输入处于本次有效估值窗口':'当前有效估值尚未确认')),
    note('分类有效覆盖 '+(coverage?.classified??'未知')+' / '+(coverage?.positions??'未知')+' 个持仓 · 分类及价格双覆盖 '+percent(coverage?.marketValuePct)),
    table(['共同题材','持仓','已观察敞口'],list(stress?.groups).map(group=>[group.theme,list(group.symbols).join('、'),yuan(group.marketValue)])),
    table(['情景假设','损失估计','可卖部分','暂不可卖部分','覆盖'],list(stress?.scenarios).map(row=>[
      row.title,yuan(row.estimatedLoss),yuan(row.potentiallySellableLoss),yuan(row.temporarilyUnsellableLoss),
      finite(row.coveredPositions)?row.coveredPositions+' / '+(row.affectedPositions??row.portfolioPositions??'未知')+' 个持仓':row.status==='unknown'?'证据不足':'见情景证据'])),
    adversePathPanel(stress),
    report.recoveryReview?.accountId===report.account?.id&&report.recoveryReview?.accountEpoch===report.accountEpoch&&report.recoveryReview?.accountRevision===report.accountRevision&&report.recoveryReview?.observedAt===report.generatedAt&&report.recoveryReview?.authoritySnapshotFingerprint===report.equity?.source?.snapshotFingerprint&&report.recoveryReview?.riskCleared===false?note('账户与报价复核：'+(report.recoveryReview.status==='account-and-quote-reobserved'?'本次覆盖已重新观察':'仍有证据缺口')+'；'+(report.recoveryReview.unfilledRiskRetained===true?'剩余持仓、委托或风险仍待原状态机处理。':'不能据此自动解除风险。')):null,
    ...list(report.stressMissingMessages).map(value=>note(value)),
    note(stress?.note||'压力情景证据不足；不能将估计值视为最大损失保证。'),
    h('details',{class:'fy-details',id:'risk-stress-assumptions'},h('summary',{},'假设版本、来源与逐仓可卖约束'),
      note('固定研究假设版本 '+(stress?.assumptions?.version||'未知')+' · '+(stress?.assumptions?.source||'未提供来源')),
      note(stress?.assumptions?.note||'假设尚未用独立历史样本校准，不自动修改账户风险阈值。'),
      ...list(stress?.scenarios).map(row=>h('div',{},h('strong',{},row.title),
        note('价格冲击 '+percent(row.priceShockPct)+'；额外流动性成本 '+val(row.additionalLiquidationCostBps)+' 基点'),
        note(row.note||'可卖数量尚须原时段、价格、流动性及权限门禁核验，不保证成交。'),
        row.estimatedLoss===null?note('已覆盖部分损失估计 '+yuan(row.coveredLossEstimate)+'；完整情景损失仍未知。'):null,
        table(['股票','估计损失','可卖数量','暂不可卖数量'],list(row.positions||row.rows).map(p=>[p.symbol,yuan(p.estimatedLoss),val(p.sellableQuantity),val(finite(p.quantity)&&finite(p.sellableQuantity)?p.quantity-p.sellableQuantity:null)]))))),
    h('details',{class:'fy-details','data-fy-professional':'true',id:'risk-classification-sources'},h('summary',{},'当时有效的分类来源'),
      ...list(stress?.classifications).map(row=>h('div',{},h('strong',{},row.symbol+' · '+(evidence[row.status]||'分类未知')),
        ...list(row.reasons).map(reason=>note(reason)),
        table(['来源 / 原始引用','版本','首次已知','发布时点','生效起点','有效截止'],list(row.sourceRefs).map(ref=>[
          ref.source+' / '+ref.sourceRecordId,ref.version,dateTime(ref.knownAt),dateTime(ref.publishedAt),
          dateTime(ref.effectiveFrom),dateTime(ref.effectiveTo)]))))));
}

function notificationHistoryPanel(report){
  const history=projectRiskNotificationHistory(report);
  const kinds={'first-seen':'首次记录',escalated:'升级',resolved:'解除记录',reopened:'再次出现'};
  const clock=value=>value===null?'未知':dateTime(value);
  const delay=value=>finite(value)?format(value/1000,3)+' 秒':'未知';
  return h('details',{class:'fy-details',id:'risk-notification-history'},
    h('summary',{},'历史提醒时间链（只读）'),
    note('这是原提醒档案中的历史证据，不是当前风险等级或处置许可。接收回执、站内查看、用户行动与实际成交是不同事实。'),
    history.status==='unknown'?note('历史提醒证据尚未完成同账户、时点与版本核对。'):null,
    history.totalGroups!==null?note('原提醒根因 '+history.totalGroups+' 组；本区显示 '+history.groups.length+' 组，另 '+history.omittedGroups+' 组未展开投影。'):null,
    history.totalGroups===0?note('原提醒档案本次未返回事件；不代表没有风险。'):null,
    ...history.groups.map(group=>h('details',{class:'fy-details',id:'risk-history-'+report.account.id+'-'+group.rootCauseId},
      h('summary',{},group.rootCauseId+' · '+(group.status==='unknown'?'时间链未知':group.shownEvents+' 条历史事件')),
      group.status==='unknown'?note('该组历史证据缺失或冲突，不能确认送达或效果；原风险及档案保留。'):null,
      group.omittedEvents>0?note('另有 '+group.omittedEvents+' 条较早历史事件未展示，原档案不删。'):null,
      ...group.rows.map(row=>h('article',{class:'fy-risk-item','data-risk-history-event':row.eventId},
        h('div',{class:'fy-item-head'},h('strong',{},kinds[row.kind]),h('span',{class:'fy-tag'},notificationLabel(row))),
        h('dl',{class:'fy-detail-grid'},detail('事件记档',clock(row.eventRecordedAt)),detail('原发送预留',clock(row.reservedAt)),
          detail('预留延迟',delay(row.reservationDelayMs)),detail('首次回执记录',clock(row.firstReceiptRecordedAt)),
          detail('最近回执记录',clock(row.lastReceiptRecordedAt)),detail('网关受理回执',clock(row.gatewayAcceptedReceiptAt)),
          detail('接收端实际接收时点',clock(row.receiverReceivedAt)),detail('接收回执记录时点',clock(row.receiverReceiptRecordedAt)),
          detail('相对事件记档的接收延迟',delay(row.receiverObservationDelayMs))),
        row.conflictingGatewayReceipts?note('网关回执冲突，不能确认网关受理。'):null)))),
    note('实际用户行动、可执行退出及减少损失：未知。记档至接收延迟不代表市场预警提前量，不据此训练或解除风险。'));
}

// WB-92: read-only presentation of the reserved-dedup diagnostic already put
// on report.runtime by the original risk-workbench runtime. This is a strict
// contract projection of that one receipt only: no request, no reserved-key
// source, no cooldown/send/trade conclusion. A missing, forged or inconsistent
// field collapses the whole segment to one unknown with a checkable reason;
// counts are never zero-filled and null is never rendered as zero.
const DEDUP_LIFECYCLE_KINDS=new Set(['first-seen','escalated','resolved','reopened']);
const DEDUP_HYPOTHETICAL_KINDS=new Set(['ordinary','enhanced','risk','correction']);
const DEDUP_VERDICTS=new Set(['unknown','reservation-observed']);
const DEDUP_HYPOTHETICAL_VERDICTS=new Set(['eligible','duplicate','independent-eligible']);
const DEDUP_REPORT_FIELDS=['schemaVersion','kind','diagnosticOnly','canTrade','canNotify','cooldownCoverage','summary','rows'];
const DEDUP_SUMMARY_FIELDS=['inputEvents','events','invalid','reservedKeys','reservationObserved','unknown'];
const DEDUP_LIFECYCLE_FIELDS=['index','kind','verdict'];
const DEDUP_HYPOTHETICAL_FIELDS=['index','key','kind','verdict','hypotheticalVerdict'];
const DEDUP_UNKNOWN_FIELDS=[...DEDUP_REPORT_FIELDS,'status','reason','verdict'];
const dedupObject=(value,fields)=>!!value&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).length===fields.length&&fields.every(key=>Object.hasOwn(value,key));
const dedupCount=value=>Number.isSafeInteger(value)&&value>=0;
const dedupText=value=>typeof value==='string'&&value.length>0&&value.length<=200;
export function dedupAuditReadout(runtime){
 const unknown=reason=>({status:'unknown',reason,summary:null,rows:null});
 const report=runtime?.notificationDedupAudit;
 const shape=dedupObject(report,DEDUP_REPORT_FIELDS)||
  dedupObject(report,[...DEDUP_REPORT_FIELDS,'status'])&&report.status==='unknown'||
  dedupObject(report,DEDUP_UNKNOWN_FIELDS)&&report.status==='unknown';
 if(!shape)return unknown('DEDUP_AUDIT_RECEIPT_UNAVAILABLE');
 if(report.schemaVersion!==1||report.kind!=='notification-dedup-audit'||report.diagnosticOnly!==true||
    report.canTrade!==false||report.canNotify!==false||report.cooldownCoverage!=='unknown'||
    (report.status!==undefined&&report.status!=='unknown'))return unknown('DEDUP_AUDIT_CONTRACT_INVALID');
 // dedupUnknown(reason) is the exact backend shape: summary/rows stay null.
 if(report.status==='unknown'&&report.summary===null&&report.rows===null){
  if(!dedupObject(report,DEDUP_UNKNOWN_FIELDS)||!dedupText(report.reason)||report.verdict!=='unknown')
   return unknown('DEDUP_AUDIT_UNKNOWN_SHAPE_INVALID');
  return unknown(report.reason);
 }
 const s=report.summary,rows=report.rows;
 if(!dedupObject(s,DEDUP_SUMMARY_FIELDS)||!Array.isArray(rows)||
    !dedupObject(s.reservedKeys,['supplied','invalid','duplicate'])||
    s.reservedKeys.supplied!==null||s.reservedKeys.invalid!==0||s.reservedKeys.duplicate!==0)
   return unknown('DEDUP_AUDIT_SUMMARY_INVALID');
 if(![s.inputEvents,s.events,s.invalid,s.reservationObserved,s.unknown].every(dedupCount)||
    s.events!==rows.length||s.invalid+rows.length!==s.inputEvents||s.unknown!==rows.length-s.reservationObserved)
   return unknown('DEDUP_AUDIT_SUMMARY_INVALID');
 const seen=new Set();let observed=0;
 for(const row of rows){
  if(!Number.isSafeInteger(row?.index)||row.index<0||row.index>=s.inputEvents||seen.has(row.index))
   return unknown('DEDUP_AUDIT_ROW_INVALID');
  seen.add(row.index);
  const hypothetical=dedupObject(row,DEDUP_HYPOTHETICAL_FIELDS);
  if((!hypothetical&&!dedupObject(row,DEDUP_LIFECYCLE_FIELDS))||!DEDUP_VERDICTS.has(row.verdict)||
     (!DEDUP_LIFECYCLE_KINDS.has(row.kind)&&!DEDUP_HYPOTHETICAL_KINDS.has(row.kind)))
   return unknown('DEDUP_AUDIT_ROW_INVALID');
  if(hypothetical){
   if(row.verdict!=='unknown'||DEDUP_LIFECYCLE_KINDS.has(row.kind)||!dedupText(row.key)||
      !DEDUP_HYPOTHETICAL_VERDICTS.has(row.hypotheticalVerdict))return unknown('DEDUP_AUDIT_ROW_INVALID');
   continue;
  }
  if(!DEDUP_LIFECYCLE_KINDS.has(row.kind))return unknown('DEDUP_AUDIT_ROW_INVALID');
  if(row.verdict==='reservation-observed')observed++;
 }
 if(observed!==s.reservationObserved)return unknown('DEDUP_AUDIT_SUMMARY_INVALID');
 return {status:'observed',reason:null,summary:s,rows};
}
export function dedupAuditPanel(report){
 const readout=dedupAuditReadout(report?.runtime);
 const kinds={'first-seen':'首次记录',escalated:'升级',resolved:'解除记录',reopened:'再次出现',
  ordinary:'普通提醒',enhanced:'增强提醒',risk:'风险提醒',correction:'更正提醒'};
 const verdicts={'unknown':'未知（未观察到原预留）','reservation-observed':'观察到原预留（仅研究）'};
 const hypotheticals={eligible:'假设性判定：可入选（未执行）',duplicate:'假设性判定：重复（未执行）',
  'independent-eligible':'假设性判定：独立可入选（未执行）'};
 const root=h('details',{class:'fy-details',id:'risk-notification-dedup-audit','data-risk-dedup-status':readout.status},
  h('summary',{},'预留去重只读审计（描述性）'),
  note('仅为原提醒生命周期视图同一次读取的只读诊断投影：diagnosticOnly=true，冷却覆盖仍未知；不提供预留键、不新增请求或读取，不构成通知、静音、冷却或交易依据。'));
 if(readout.status!=='observed'){
  root.append(note('未知 · '+readout.reason+'。本次整段保持未知，不展示任何计数、不补零，不写已验证冷却、已去重或已送达。'));
  return root;
 }
 const s=readout.summary;
 root.append(h('dl',{class:'fy-detail-grid'},detail('诊断范围','仅描述性（diagnosticOnly=true）'),
   detail('冷却覆盖','未知（cooldownCoverage=unknown）'),detail('输入事件',String(s.inputEvents)),
   detail('已产出行',String(s.events)),detail('无效输入',String(s.invalid)),detail('预留键提供','未提供（null）'),
   detail('预留键无效 / 重复',String(s.reservedKeys.invalid)+' / '+String(s.reservedKeys.duplicate)),
   detail('观察到原预留（仅研究）',String(s.reservationObserved)),detail('未知行',String(s.unknown))),
  table(['原事件序号','类别','原生命周期类型 / 去重键','判定','假设性判定'],readout.rows.map(row=>[
   String(row.index),DEDUP_LIFECYCLE_KINDS.has(row.kind)?'原提醒生命周期':'假设性比较场景',
   kinds[row.kind]||row.key,verdicts[row.verdict]||'未知',
   DEDUP_HYPOTHETICAL_FIELDS.every(key=>Object.hasOwn(row,key))?hypotheticals[row.hypotheticalVerdict]||'未知':'不适用（非假设性行）'])),
  note('假设性判定只是同一档案的比较场景，不是去重结果、通知冷却、发送记录、接收确认或交易许可；未知不等于未发生或已送达，也不解除原风险。'));
 return root;
}

// WB-113 C4: read-only projection of the original risk-workbench runtime
// diagnostic status (src/server/risk-workbench-runtime.js:130-133, :256-260)
// and the optional original authority / observation rows (:190-200,
// :255-257). This describes one already-returned receipt only: no request,
// timer, control, write, endpoint or second engine. A missing, forged or
// inconsistent field collapses the whole segment to one unknown with a
// checkable reason; null is never zero-filled and no other field substitutes
// for a missing one. This is not the notificationDedupAudit readout above.
const RISK_RUNTIME_FIELDS=['lastObservedAt','lastAttemptAt','running','attemptSequence','completedSequence',
  'lastError','accountErrors','accountChecks','privateChannel','readOnly','plansObservedAt',
  'observationsReadAt','notificationSource','notificationDedupAudit'];
const RISK_RUNTIME_ACCOUNTS=['pool','pre'];
const RISK_RUNTIME_CHANNELS=new Set(['configured','unconfigured']);
const RISK_RUNTIME_HEALTH_ROW=['accountId','error','checkedAt','summary'];
const RISK_RUNTIME_AUTHORITY_ROW=['kind','source','checkedAt','success'];
const RISK_RUNTIME_AUTHORITY_OPTIONAL=['dataAt','recoveryConfirmed'];
const RISK_RUNTIME_AUTHORITY_SOURCES={'authority-unavailable':'original-paper-account-service',
  'quote-reader-failed':'original-quote-reader'};
const runtimeShape=(value,fields)=>!!value&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).length===fields.length&&fields.every(key=>Object.hasOwn(value,key));
const runtimeCount=value=>Number.isSafeInteger(value)&&value>=0;
const runtimeNullableCount=value=>value===null||runtimeCount(value);
const runtimeText=value=>typeof value==='string'&&value.length>0&&value.length<=500;
const runtimeNullableText=value=>value===null||runtimeText(value);
const runtimeUnknown=reason=>({status:'unknown',reason,runtime:null,observationHealth:null,authorityChecks:null});
export function riskRuntimeReadout(report){
 const runtime=report?.runtime;
 if(!runtimeShape(runtime,RISK_RUNTIME_FIELDS))return runtimeUnknown('RISK_RUNTIME_TOP_LEVEL_KEYS_INVALID');
 if(![runtime.lastObservedAt,runtime.lastAttemptAt,runtime.attemptSequence,runtime.completedSequence,
      runtime.plansObservedAt,runtime.observationsReadAt].every(runtimeNullableCount))
  return runtimeUnknown('RISK_RUNTIME_TIME_OR_SEQUENCE_INVALID');
 if(typeof runtime.running!=='boolean'||typeof runtime.readOnly!=='boolean'||runtime.readOnly!==true)
  return runtimeUnknown('RISK_RUNTIME_FLAGS_INVALID');
 if(!runtimeNullableText(runtime.lastError))return runtimeUnknown('RISK_RUNTIME_LAST_ERROR_INVALID');
 if(!RISK_RUNTIME_CHANNELS.has(runtime.privateChannel)||runtime.notificationSource!=='original-private-push-queue')
  return runtimeUnknown('RISK_RUNTIME_SOURCE_INVALID');
 const errors=runtime.accountErrors,checks=runtime.accountChecks;
 if(!runtimeShape(errors,RISK_RUNTIME_ACCOUNTS)||!runtimeShape(checks,RISK_RUNTIME_ACCOUNTS))
  return runtimeUnknown('RISK_RUNTIME_ACCOUNT_KEYS_INVALID');
 for(const id of RISK_RUNTIME_ACCOUNTS)
  if(!runtimeNullableText(errors[id])||!runtimeNullableCount(checks[id]))
   return runtimeUnknown('RISK_RUNTIME_ACCOUNT_VALUES_INVALID');
 const system=report?.system;
 if(system!==undefined&&system!==null&&(typeof system!=='object'||Array.isArray(system)))
  return runtimeUnknown('RISK_RUNTIME_SYSTEM_INVALID');
 const health=system?.observationHealth,authority=system?.authorityChecks;
 if(health!==undefined&&health!==null&&!Array.isArray(health))
  return runtimeUnknown('RISK_RUNTIME_OBSERVATION_HEALTH_INVALID');
 if(authority!==undefined&&authority!==null&&!Array.isArray(authority))
  return runtimeUnknown('RISK_RUNTIME_AUTHORITY_CHECKS_INVALID');
 const healthRows=health??null,authorityRows=authority??null;
 if(healthRows){
  const expected=RISK_RUNTIME_ACCOUNTS.filter(id=>checks[id]!==null),seen=new Set();
  if(healthRows.length!==expected.length)return runtimeUnknown('RISK_RUNTIME_OBSERVATION_HEALTH_INVALID');
  for(const row of healthRows){
   if(!runtimeShape(row,RISK_RUNTIME_HEALTH_ROW)||!RISK_RUNTIME_ACCOUNTS.includes(row.accountId)||
      seen.has(row.accountId)||checks[row.accountId]===null||row.checkedAt!==checks[row.accountId]||
      row.error!==errors[row.accountId]||row.summary!==runtime.lastError)
    return runtimeUnknown('RISK_RUNTIME_OBSERVATION_HEALTH_ROW_INVALID');
   seen.add(row.accountId);
  }
 }
 if(authorityRows){
  for(const row of authorityRows){
   if(!row||typeof row!=='object'||Array.isArray(row))return runtimeUnknown('RISK_RUNTIME_AUTHORITY_ROW_INVALID');
   const keys=Object.keys(row);
   if(!RISK_RUNTIME_AUTHORITY_ROW.every(key=>Object.hasOwn(row,key))||
      keys.some(key=>!RISK_RUNTIME_AUTHORITY_ROW.includes(key)&&!RISK_RUNTIME_AUTHORITY_OPTIONAL.includes(key))||
      !Object.hasOwn(RISK_RUNTIME_AUTHORITY_SOURCES,row.kind)||
      RISK_RUNTIME_AUTHORITY_SOURCES[row.kind]!==row.source||
      !runtimeCount(row.checkedAt)||typeof row.success!=='boolean'||
      Object.hasOwn(row,'dataAt')&&!runtimeNullableCount(row.dataAt)||
      Object.hasOwn(row,'recoveryConfirmed')&&typeof row.recoveryConfirmed!=='boolean')
    return runtimeUnknown('RISK_RUNTIME_AUTHORITY_ROW_INVALID');
  }
 }
 return {status:'observed',reason:null,runtime:{...runtime,accountErrors:{...errors},accountChecks:{...checks}},
  observationHealth:healthRows,authorityChecks:authorityRows};
}
export function riskRuntimePanel(report){
 const readout=riskRuntimeReadout(report);
 const root=h('details',{class:'fy-details',id:'risk-runtime-diagnostics','data-risk-runtime-status':readout.status},
  h('summary',{},'原运行时诊断回执（只读明细）'),
  note('仅为原运行时诊断回执的只读描述，不等于账户授权、风险解除、通知送达或交易依据。'));
 if(readout.status!=='observed'){
  root.append(note('未知 · '+readout.reason+'。本次整段保持未知，不展示任何逐项明细、不补零、不拿其他字段代入。'));
  return root;
 }
 const r=readout.runtime;
 const raw=value=>value===null?'未知（原回执为 null）':String(value);
 const clock=value=>value===null?'未知（原回执为 null）':String(value)+' · '+dateTime(value);
 const flag=value=>value===true?'true':value===false?'false':'未知';
 root.append(note('以下逐项为同一次原账户读取所附运行时状态的原样只读投影；不新增请求、不重算时点、不推断账户授权或风险解除。'),
  h('dl',{class:'fy-detail-grid'},
   detail('最近观察时点',clock(r.lastObservedAt)),detail('最近尝试时点',clock(r.lastAttemptAt)),
   detail('运行中',flag(r.running)),detail('尝试序号',raw(r.attemptSequence)),
   detail('已完成序号',raw(r.completedSequence)),detail('最近错误',raw(r.lastError)),
   detail('账户错误 · pool',raw(r.accountErrors.pool)),detail('账户错误 · pre',raw(r.accountErrors.pre)),
   detail('检查时点 · pool',clock(r.accountChecks.pool)),detail('检查时点 · pre',clock(r.accountChecks.pre)),
   detail('计划观察读取时点',clock(r.plansObservedAt)),detail('观察档读取时点',clock(r.observationsReadAt)),
   detail('私密通道',r.privateChannel),detail('只读',flag(r.readOnly)),detail('通知来源',r.notificationSource)),
  readout.observationHealth?table(['账户','账户错误','检查时点','原运行时最近错误（summary）'],readout.observationHealth.map(row=>[
   row.accountId,raw(row.error),clock(row.checkedAt),raw(row.summary)])):
   note('本次回执未返回逐账户观察健康行；不补零，不以账户检查时点代入生成明细。'),
  readout.authorityChecks?table(['核验类别','来源','检查时点','成功'],readout.authorityChecks.map(row=>[
   row.kind,row.source,clock(row.checkedAt),flag(row.success)])):
   note('本次回执未返回权威核验逐行明细；不补零，不以风险事项代入。'),
  note('来源与原错误逐字保留；观察、尝试、检查时点只是原状态快照，不等于账户授权、风险解除、通知送达或交易依据。'));
 return root;
}

// 申报持仓展开：后端 manualHoldings 已透传 positions/alerts（见
// research-risk-center / manual-holding-risk-watch）。逐票只回显后端字段；
// 盈亏金额仅由申报成本×股数与现价同票推导并标注口径。仓位上限/失效位/
// 止损/最大风险四件套后端有字段才显数值，缺失逐项标未判定待补，不编造。
export const MANUAL_HOLDINGS_DISCLAIMER='申报≠正式成交：以下为手工申报持仓观察，未认证为权威账户，不并入模拟盘权益，也不证明券商实际持仓、成交或到账。';
export const MANUAL_UNJUDGED='未判定 · 待补';
const manualPick=(row,keys)=>{
  const scopes=[row,row?.risk,row?.discipline,row?.plan,row?.limits].filter(v=>v&&typeof v==='object');
  for(const scope of scopes)for(const key of keys)if(finite(scope[key]))return scope[key];
  return null;
};
export function manualHoldingRows(manual){
  const alerts=list(manual?.alerts);
  return list(manual?.positions).map(row=>{
    const cost=finite(row?.cost)&&row.cost>0?row.cost:null;
    const price=finite(row?.price)&&row.price>0?row.price:null;
    const shares=Number.isSafeInteger(row?.shares)&&row.shares>0?row.shares:null;
    const pnlPct=finite(row?.drawdownFromCostPct)?row.drawdownFromCostPct:
      price!==null&&cost!==null?100*(price-cost)/cost:null;
    const pnlYuan=price!==null&&cost!==null&&shares!==null?(price-cost)*shares:null;
    const limit=manualPick(row,['positionLimitPct','maxPositionPct','positionCapPct','weightLimitPct']);
    const invalidation=manualPick(row,['invalidationPrice','invalidPrice','failurePrice','invalidation']);
    const stop=manualPick(row,['stopPrice','stopLossPrice','stopLoss']);
    const maxRiskPct=manualPick(row,['maxRiskPct','maxLossPct']);
    const maxRiskYuan=manualPick(row,['maxRiskYuan','maxRiskAmount','maxLossYuan','maxRisk']);
    return {
      symbol:typeof row?.symbol==='string'?row.symbol:'代码待核验',
      name:typeof row?.name==='string'&&row.name?row.name:null,
      cost:cost===null?MANUAL_UNJUDGED:yuan(cost),
      price:price===null?MANUAL_UNJUDGED:yuan(price),
      shares:shares===null?MANUAL_UNJUDGED:shares+' 股（申报）',
      pnl:pnlYuan===null&&pnlPct===null?MANUAL_UNJUDGED:
        [pnlYuan===null?null:yuan(pnlYuan),pnlPct===null?null:percent(pnlPct)].filter(Boolean).join(' · ')+
        '（按申报成本推导，未含费）',
      weight:finite(row?.weightPct)?percent(row.weightPct)+'（申报）':MANUAL_UNJUDGED,
      positionLimit:limit===null?MANUAL_UNJUDGED:percent(limit),
      invalidation:invalidation===null?MANUAL_UNJUDGED:yuan(invalidation),
      stop:stop===null?MANUAL_UNJUDGED:yuan(stop),
      maxRisk:maxRiskPct!==null?percent(maxRiskPct):maxRiskYuan!==null?yuan(maxRiskYuan):MANUAL_UNJUDGED,
      quoteStatus:typeof row?.quoteStatus==='string'?row.quoteStatus:null,
      quoteAt:row?.quoteAt??null,
      alerts:alerts.filter(a=>a?.symbol===row?.symbol)
        .map(a=>typeof a?.message==='string'?a.message:null).filter(Boolean)
    };
  });
}
export function manualHoldingsPanel(report,ctx){
  const manual=report?.manualHoldings;
  if(!manual||typeof manual!=='object')return section('手工申报持仓观察',
    note(MANUAL_HOLDINGS_DISCLAIMER),
    note(MANUAL_UNJUDGED+'：本次风险回执未透传 manualHoldings，逐票成本/现价/盈亏/仓位与四件套均未判定，不以模拟盘持仓替代。'),
    button('管理原申报持仓',()=>ctx.navigate('assets','holdings'),'quiet'));
  const rows=manualHoldingRows(manual);
  const alerts=list(manual.alerts);
  const status={evaluated:'已评估',unconfigured:'未配置申报观察资料',unavailable:'申报资料不可读或校验失败'}[manual.status]||('状态 '+(manual.status||'未知'));
  const quoteLabels={'recent-provider-unverified':'现价为供应商报价，未经独立认证','source-conflict':'双源报价冲突，停止浮亏计算',
    'quote-unusable':'报价不可用','quote-missing':'报价缺失'};
  return section('手工申报持仓观察',
    note(typeof manual.label==='string'&&manual.label?manual.label:'手工申报持仓，非权威账户'),
    note(MANUAL_HOLDINGS_DISCLAIMER),
    note(status+(manual.asOf?' · 评估时点 '+dateTime(manual.asOf):'')+
      (manual.counts&&Number.isSafeInteger(manual.counts.positions)?' · 申报 '+manual.counts.positions+' 只':'')+
      ' · 与模拟盘分开呈现，不并入上方权益。'),
    rows.length?table(['股票','成本（申报）','现价','股数','盈亏','仓位','仓位上限','失效位','止损','最大风险'],
      rows.map(row=>[(row.name?row.name+' ':'')+row.symbol,row.cost,row.price,row.shares,row.pnl,row.weight,
        row.positionLimit,row.invalidation,row.stop,row.maxRisk])) :
      note('未返回申报持仓逐票记录；不能据此确认实际账户为空，仓位上限/失效位/止损/最大风险'+MANUAL_UNJUDGED+'。'),
    ...rows.filter(row=>row.quoteStatus||row.alerts.length).map(row=>note(row.symbol+'：'+
      [quoteLabels[row.quoteStatus]||null,row.quoteAt?'报价时点 '+dateTime(row.quoteAt):null,...row.alerts]
        .filter(Boolean).join('；'))),
    alerts.length?table(['申报提醒股票','级别','提醒','证据口径'],alerts.map(a=>[a.symbol||'—',
      severity[a.severity]||a.severity||'未知',a.message||'—',a.evidence||'—'])):null,
    typeof manual.note==='string'&&manual.note?note(manual.note):null,
    button('管理原申报持仓',()=>ctx.navigate('assets','holdings'),'quiet'));
}

export function renderRiskWorkbench(ctx){
  const host=h('div',{class:'fy-stack','data-risk-workbench':true});
  if(!edit(ctx))return h('section',{class:'fy-empty'},h('h2',{},'这是你的私人工作区'),note('请登录后查看账户风险与提醒记录。'));
  let accountId='pool',epoch=0,activeCategory='',lastRead=0,busy=false,controller=null;
  const chooser=h('select',{class:'fy-input','aria-label':'风险账户'},h('option',{value:'pool'},'A·跟单盘'),h('option',{value:'pre'},'B·预选盘'));
  const content=h('div',{class:'fy-stack'},unknown('正在读取原账户风险证据…'));
  const filters=h('div',{class:'fy-toolbar fy-signal-risk-filters',role:'group','aria-label':'风险范围'});
  let report=null,receipt=null,expiryTimer=null;
  const receiptTracker=createRiskReceiptTracker(),mutationGate=createRiskMutationGate();
  function dropReceipt(){clearTimeout(expiryTimer);expiryTimer=null;receipt=null;}
  function expire(token=receipt){
    if(token!==receipt)return;
    dropReceipt();report=null;lastRead=0;content.replaceChildren(unknown(expiredMessage));
  }
  const connection=watchConnectivity(ctx,clear,()=>{void load();});
  const render=()=>{
    if(!report||!edit(ctx)||!connection.available())return;
    if(!remainingRiskViewMs(receipt,monotonicNow())){expire();return;}
    const renderedReport=report;
    const canAct=()=>!busy&&mutationGate.available()&&!!boundRiskAlerts(renderedReport)&&report===renderedReport&&riskViewMatches(receipt,{report:renderedReport,accountId,
      now:monotonicNow(),available:connection.available(),editable:edit(ctx),aborted:ctx.signal?.aborted===true});
    // Both root-cause and category controls share one in-flight gate. A
    // completed old request must not refresh or mutate a newer account view.
    const mutate=async input=>{
      if(!canAct())return;
      const body=buildRiskAlertMutation(renderedReport,input);if(!body)return;
      const token=mutationGate.begin();if(!token)return;
      let failure=null;
      try{
        const result=await ctx.api('/api/risk-workbench/alerts',{method:'POST',signal:ctx.signal,body});
        if(!matchesRiskUpdate(renderedReport,body,result))throw Error('无法确认本次提醒变更，正在重新读取原账户。');
      }catch(error){failure=error;}
      finally{mutationGate.end(token);}
      if(!canAct())return;
      if(failure)ctx.notify?.(failure.message,'error');
      // The write may already have committed. Read back once, never replay it.
      await load();
    };
    const open=new Set([...content.querySelectorAll('details[open][id]')].map(node=>node.id));
    const unresolved=report.risks.filter(row=>row.status!=='resolved');
    const active=unresolved.filter(row=>!activeCategory||row.category===activeCategory);
    const urgent=active.filter(row=>['critical','warning'].includes(row.severity)||row.riskLevel>0||row.lastValidRisk?.riskLevel>0);
    const primary=(urgent.length?urgent:active).slice(0,urgent.length?5:2),primaryIds=new Set(primary.map(row=>row.id));
    const secondary=active.filter(row=>!primaryIds.has(row.id));
    const lifecycle=list(report.alerts?.groups),represented=new Set(report.risks.map(row=>row.rootCauseId));
    const unseen=lifecycle.filter(row=>row.status!=='resolved'&&!represented.has(row.rootCauseId));
    const riskList=section('需要处理的事项',note(report.account.label+' · 来源读取 '+dateTime(report.generatedAt)),
      h('div',{class:'fy-metrics'},metric('需要处理',riskSummaryCount(report.summary.actionable)),metric('证据未知',riskSummaryCount(report.summary.unknown)),
        metric('风险读取时私密通知',report.runtime?.privateChannel==='configured'?'已配置':report.runtime?.privateChannel==='unconfigured'?'未就绪':'配置未知','当前配置见通道状态；无接收证据不称送达')),
      report.summary.status==='incomplete-evidence'?note('当前风险证据不完整，仍需核验。'):null,
      riskAssessmentView(report),
      h('p',{class:'fy-signal-collection-receipt'},'筛选：'+(category[activeCategory]||'全部')+' · 原未解除风险记录 '+active.length+' / '+unresolved.length+' 条；下方另保留缺档风险，不表示已解除或安全。'),
      ...primary.map(row=>riskCard(row,report,{ctx,mutate,canAct})),
      secondary.length?h('details',{class:'fy-details',id:'risk-other-evidence'},h('summary',{},'其他风险与证据缺口（'+secondary.length+'）'),
        ...secondary.map(row=>riskCard(row,report,{ctx,mutate,canAct}))):null,
      ...unseen.flatMap(group=>list(group.risks).slice(0,1).map(row=>riskCard({...row,status:'unknown',evidenceStatus:'unknown',
        riskLevel:null,assessmentState:'unable-to-assess',evidenceState:'unverified',dataState:'missing',actionState:'unconfirmed',
        lastValidRisk:group.lastValidRisk,
        facts:['后续观察缺档，原风险未解除',...row.facts]},report,{ctx,mutate,canAct}))),
      !active.length?note('此范围未返回待处理事项；其他证据仍可在下方核对。'):null);
    const history=h('details',{class:'fy-details',id:'risk-resolved'},h('summary',{},'已解除与一般证据'),
      ...report.risks.filter(row=>row.status==='resolved').map(row=>riskCard(row,report,{ctx,mutate,canAct})));
    const mute=(classification,mutedUntil)=>mutate({action:'mute',classification,mutedUntil});
    updateReadout(content,riskList,history,equityPanel(report),rulePanel(report),actionPanel(report),stressPanel(report),
      section('提醒与查看闭环',note('静音只影响通知，站内风险和原后端限制继续保留。'),
        !boundRiskAlerts(renderedReport)?note('原提醒档案尚未完成账户与期间核对；查看与静音操作不可用。'):null,
        h('div',{class:'fy-toolbar'},...Object.entries({general:'一般信息',critical:'关键风险'}).map(([classification,label])=>{
          const muted=(report.alerts?.preferences?.[classification+'MutedUntil']||0)>Date.now();
          const control=button(muted?'恢复'+label+'通知':label+'静音30分钟',()=>mute(classification,muted?null:Date.now()+30*60000),'quiet');
          control.disabled=!boundRiskAlerts(renderedReport);return control;
        })),
        table(['根因','首次出现','生命周期','通知','查看'],lifecycle.map(row=>[row.risks?.[0]?.facts?.[0]||row.rootCauseId,
          dateTime(row.firstSeenAt),[...list(row.events),...list(row.levelChanges)].sort((a,b)=>a.at-b.at)
            .map(e=>({'first-seen':'首次',escalated:'升级',deescalated:'降级',resolved:'解除',reopened:'再次出现'})[e.kind]||e.kind).join(' → '),
          notificationLabel(row.notification),row.viewed?'已查看':'未查看'])),
        note('网关受理仍未证明接收端收到；本页不提供伪造接收确认的入口。'),
        notificationHistoryPanel(report),
        dedupAuditPanel(report)),
      manualHoldingsPanel(report,ctx),
      riskRuntimePanel(report));
    for(const node of content.querySelectorAll('details[id]'))if(open.has(node.id))node.open=true;
  };
  function clear(message='请登录后查看账户风险与提醒记录。'){
    epoch++;controller?.abort();dropReceipt();report=null;busy=false;lastRead=0;content.replaceChildren(unknown(message));
  }
  async function load(){
    if(!edit(ctx)||ctx.signal?.aborted){clear();return;}
    if(!connection.available()){clear('连接已断开，当前风险待重新核对。');return;}
    const turn=++epoch,account=accountId,startedAt=monotonicNow();busy=true;
    controller?.abort();const active=controller=new AbortController();
    try{const value=await read(ctx,{accountId:account,signal:active.signal});if(turn!==epoch||active.signal.aborted||!connection.available()||!edit(ctx))return;
      const next=receiptTracker.accept({report:value,accountId:account,startedAt,receivedAt:monotonicNow()});
      if(!next)throw Error(expiredMessage);
      dropReceipt();receipt=next;report=value;lastRead=Date.now();
      expiryTimer=setTimeout(()=>expire(next),remainingRiskViewMs(next,monotonicNow()));render();}
    catch(error){if(turn===epoch&&!active.signal.aborted&&connection.available()){dropReceipt();report=null;lastRead=0;content.replaceChildren(unknown(error.message));}}
    finally{if(turn===epoch)busy=false;}
  }
  const filterControls=new Map([['','全部'],...Object.entries(category)].map(([id,label])=>{
    const control=button(label,()=>{activeCategory=id;for(const [key,node] of filterControls)node.setAttribute('aria-pressed',String(key===activeCategory));render();},'quiet');
    control.setAttribute('aria-pressed',String(id===activeCategory));return [id,control];
  }));
  filters.append(...filterControls.values());
  chooser.addEventListener('change',()=>{accountId=chooser.value;dropReceipt();report=null;content.replaceChildren(unknown('正在读取所选原账户…'));void load();});
  const channelInfo=h('div',{'aria-live':'polite'});
  watchChannelStatus(ctx,()=>{const v=channelStatusFor(ctx,'private',channelFlag(report?.runtime?.privateChannel));channelInfo.replaceChildren(note('私密推送 · '+v.label+'；'+v.reason));});
  host.append(section('统一风险工作台',channelInfo,note('风险等级、证据状态、数据状态与动作状态分别展示；具体提交仍由原后端核验。'),h('div',{class:'fy-toolbar'},chooser,button('刷新风险',load,'quiet')),filters),content);
  ctx.onState?.((_state,meta)=>{if(!edit(ctx))clear();else if(connection.available()&&(riskEvent(meta)||!busy&&Date.now()-lastRead>=10000)){if(riskEvent(meta))clear('风险依据已变化，正在重新核对；原风险未解除。');void load();}});
  ctx.signal?.addEventListener('abort',()=>{clear();content.replaceChildren();},{once:true});
  host.dispose=()=>{connection.dispose();clear();content.replaceChildren();};
  queueMicrotask(load);return host;
}
