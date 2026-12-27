import {opportunityRadarPanel} from './opportunity-radar.js';
import {sectorRoles,roleBadge,recordedRole,observedBadge} from './stock-roles.js';
// V6 unified financial terminal: presentation only.
// All figures come from the existing authenticated state and retain their original evidence.
// No synthetic quotes, trade actions or new backend contracts are introduced here.
import {h,updateReadout,button,empty,section,format,money,percent,direction,dayLabel,dateTime,table,icon} from './ui.js';
import {quoteLabel,rowsFrom,summarizeReview,reviewCount,reviewBreakCount,reviewCoverage,reviewDate,projectDecisionBrief,selectResearchPicks,researchPickPanel,replaceKeepingStockFocus,recoveryDisclosure,observedMarketValues,coveragePanel,closeSessionDay,closingWatch,closingWatchPanel,distributionPanel,publishedReasons,sectorCapitalGroups,sectorMeter} from './market.js';
import {newsRows,stockReasons,limitReasonEvidence,reviewSupplier,recoveredMetric} from './market-evidence.js';
import {createDecisionBrief} from './decision-brief.mjs';
import {createTradingHome,homeEmpty,adaptivePanel} from './home-layout.js';
import {createDecisionHome} from './decision-view.mjs';
import {projectSectorFlows} from './decision-sector-context.mjs';
import {createIntelligenceCenter} from './intelligence-view.mjs';
import {renderCloseReview} from './close-review.js';
import {createRiskSummary} from './risk-workbench-view.mjs';
import {renderEvolutionPriority} from './evolution-view.js';
import {createResearchWorkbench} from './research-workbench.mjs';
import {createLinkedStockChart} from './linked-stock-chart.mjs';
import {renderCockpitCenters} from './cockpit-centers.mjs';

const valid = value => typeof value==='number' && Number.isFinite(value);
const number = value => valid(value)?format(value,0):'—';
const asDay = value => reviewDate(value)||'交易日待核验';
const nameOf = row => row?.name||row?.code||'名称待核验';
function sectorSources(rows,id){
 return rows.length?h('details',{class:'fy-details',id},h('summary',{},'资金来源与时点'),h('ul',{class:'fy-evidence-list'},rows.map(row=>h('li',{},
  row.name+' · '+row.source+' · 资金归属日 '+row.day+' · '+row.dateBasis+' · 取得 '+dateTime(row.retrievedAt)+
  ' · '+(row.sourceTimestamp?'源端 '+dateTime(row.sourceTimestamp):'源端资金时刻未提供')+' · 人民币元，按订单大小估算。')))):null;
}

function stat(label,value,detail,kind='') {
 return h('article',{class:'fy-terminal-stat '+kind},
  h('span',{},label),h('strong',{},value),h('small',{},detail));
}
function updateStats(host,values) {
 const cards=values.map(([label,value,detail,kind])=>stat(label,value,detail,kind));
 // Keep unchanged KPI cards in place across background reads and disclosures.
 if(host.children.length===cards.length&&cards.every((card,i)=>card.isEqualNode(host.children[i])))return;
 updateReadout(host,...cards);
}
function decisionStat(label,value,detail) {
 return h('article',{class:'fy-kpi'},h('span',{},label),h('strong',{},value),h('small',{},detail));
}
function moduleButton(label,view,sub,ctx) {
 return button(label,()=>ctx.navigate(view,sub),'secondary');
}
function panelTitle(label,key) {
 return [h('span',{class:'fy-reference-panel-icon'},icon(key)),label];
}
function quotePreview(row,ctx) {
 const score=observedBadge(row)?.value||'';
 const pct=percent(row.pct);
 const reasons=stockReasons(row).join('；');
 const card=h('button',{type:'button',class:'fy-stock-card fy-reference-candidate','data-code':row.code,
  'aria-label':'研究 '+nameOf(row),onClick:()=>ctx.selectStock(row.code,row,card)},
  h('span',{class:'fy-reference-candidate-name'},h('strong',{},nameOf(row)),h('small',{},row.code)),
  h('span',{class:'fy-reference-candidate-sector',title:reasons||null},row.sector||row.industry||'板块待核验'),
  h('span',{class:'fy-reference-candidate-score'},score),
  h('span',{class:'fy-reference-candidate-price '+direction(row.pct)},format(row.price),h('small',{},pct)),
  h('span',{class:'fy-reference-candidate-link'},'查看 ›'),
  h('small',{class:'fy-reference-candidate-source',title:quoteLabel(row)},row.poolDay?'结果 '+dayLabel(row.poolDay)+' · ':'',quoteLabel(row)));
 return card;
}
function referenceLinks(items,ctx,className) {
 return h('nav',{class:className,'aria-label':'常用研究入口'},items.map(([label,view,sub,symbol])=>
  button(h('span',{},icon(symbol),h('span',{},label)),()=>ctx.navigate(view,sub),'secondary')));
}
// The reference day selects a homepage period. A panel must still prove its own data day.
function firstDay(...values){
 for(const value of values){const day=reviewDate(value);if(day)return day;}
 return null;
}
function poolSourceDay(state){
 if(state.ztDayProbed===false)return null;
 const nested=reviewDate(state.ztPool?.day),field=reviewDate(state.snapshotFieldDays?.ztPool);
 if(nested&&field&&nested!==field)return null;
 return nested||field||reviewDate(state.ztDay);
}
function homeReferenceDay(state){
 return firstDay(state.review?.date,poolSourceDay(state),state.snapshotFieldDays?.dashboard,state.dashboard?.snapshotDay,state.snapshotDay);
}
function renderPanels(state,summary,reviewDay,ctx,compact) {
 const marketDay=reviewDate(state.snapshotFieldDays?.dashboard||state.dashboard?.snapshotDay||state.snapshotDay);
 const roles=Array.isArray(state.ztBySector)?state.ztBySector.filter(g=>g&&typeof g.sector==='string'&&g.sector.trim()):[];
 const roleDay=firstDay(state.snapshotFieldDays?.ztBySector,state.ztDayProbed===false?null:state.ztDay);
 let roleRows=reviewDay&&roleDay===reviewDay?roles:[];
 let categorySource='按源端题材与角色分类',fromPool=false;
 if(compact&&!roleRows.length&&reviewDay&&poolSourceDay(state)===reviewDay){
  const digest=Array.isArray(state.ztPool?.top);
  const entries=digest?state.ztPool.top:Array.isArray(state.ztPool)?state.ztPool:[];
  const rows=entries.filter(r=>r&&[r.tradeDate,r.sourceTradeDate,r.poolDay,r.poolEvidence?.tradeDate]
   .every(date=>!date||reviewDate(date)===reviewDay));
  roleRows=summarizeReview({items:rows}).groups.map(g=>({sector:g.name,count:g.count,stocks:g.items}));
  fromPool=roleRows.length>0;
  if(fromPool)categorySource=digest?'速览涨停池节选':'原始涨停池明细';
 }
 let groups=compact&&!reviewDate(state.review?.date)?[]:summary.groups;
 let groupSource='仅按当前复盘明细的题材归组';
 if(compact&&!groups.length&&roleRows.length){
  groups=roleRows.filter(g=>g.sector&&Number.isSafeInteger(g.count)&&g.count>0).map(g=>({
   name:g.sector,count:g.count,highest:Math.max(0,...(g.stocks||[]).filter(r=>!r.strong)
    .map(r=>r.lb??r.limitUpCount).filter(n=>Number.isSafeInteger(n)&&n>0))
  })).sort((a,b)=>b.count-a.count||b.highest-a.highest||a.name.localeCompare(b.name,'zh-CN'));
  groupSource=fromPool?categorySource:'同日涨停板块分类';
 }
 const mainline=section(panelTitle('市场主线排行','pulse'),[groupSource,reviewDay].filter(Boolean).join(' · '),
  groups.length?
   h('div',{class:'fy-terminal-lines'},
    h('div',{class:'fy-reference-rank-head','aria-hidden':'true'},['排名','题材','涨停样本','最高板'].map(label=>h('small',{},label))),
    groups.slice(0,5).map((g,i)=>
    h('div',{class:'fy-terminal-line fy-reference-ranked'},h('b',{class:'fy-reference-rank'},i+1),
     h('strong',{},g.name),h('span',{},g.count+' 只'),h('small',{},g.highest?g.highest+' 板':'高度未知')))):
   empty('缺少复盘板块证据','保留未知，不根据股票名称猜测所属题材。'),
  moduleButton('查看完整主线','pulse','review-details',ctx));
 const roleItems=roleRows.slice(0,5).map(group=>{
  const rolesByCode=fromPool?null:sectorRoles(state,reviewDay,group.sector);
  const members=(Array.isArray(group.stocks)?group.stocks:[]).slice(0,4).map(row=>{
   const info=rolesByCode?.get(row.code)||recordedRole(row,group.sector);
   const attrs={class:'fy-terminal-chip',title:info?.evidence};
   const height=row.lb??row.level??row.limitUpCount;
   const parts=[row.name||row.code,roleBadge(info)||(height>0?h('small',{},height+'板'):null)];
   return row.code?h('button',{...attrs,type:'button',onClick:()=>ctx.selectStock(row.code,{...row,sector:group.sector,poolDay:reviewDay})},...parts):h('span',attrs,...parts);
  });
  return h('div',{class:'fy-terminal-sector'},
   h('div',{class:'fy-terminal-line'},
    h('strong',{},group.sector||'板块待核验'),
    h('span',{},valid(group.count)?number(group.count)+' 只':'数量未知')),
   h('div',{class:'fy-terminal-chips'},members));
 });
 const board=section(panelTitle('涨停板 · 板块分类','spark'),
  [categorySource,roleItems.length?reviewDay:roleDay].filter(Boolean).join(' · '),
  roleItems.length?h('div',{class:'fy-terminal-lines'},
   fromPool?null:h('div',{class:'fy-reference-role-legend','aria-label':'题材角色'},[['leader','龙头'],['deputy','龙二'],['mid','中军'],['follow','跟风']].map(([role,label])=>
    roleBadge({key:role,label,evidence:'板块角色'}))),roleItems):
   empty('没有可核验的同日板块分类','本次复盘 '+(reviewDay||'日期未知')+
    '，板块分类 '+(roleDay||'日期未知')+'；日期不一致时不混用。'),
  moduleButton('查看全部板块','pulse','sectors',ctx));
 // The retained client may preserve sectors from an earlier trading day while
 // the dashboard and review advance. Only the field's own original day can
 // authorize this preview; a fresh receivedAt or page refresh cannot.
 const sectorDay=reviewDate(state.snapshotFieldDays?.sectors||state.sectorsDay);
 const aligned=Boolean(sectorDay&&marketDay&&sectorDay===marketDay&&(!reviewDay||sectorDay===reviewDay));
 const sectorEvidence=projectSectorFlows(state,{day:reviewDay||marketDay});
 const capital=sectorCapitalGroups(aligned?sectorEvidence.rows:[]);
 const shown=capital.groups.flatMap(group=>group.rows);
 const unclassified=aligned?sectorEvidence.rows.filter(row=>!['industry','theme'].includes(row.kind)).slice(0,5):[];
 const unclassifiedEvidence=unclassified.length?h('details',{class:'fy-details','data-sector-unclassified':'true'},
  h('summary',{},'分类未确认 · 同日原始资金记录（不排名）'),
  h('p',{class:'fy-muted'},'按原记录顺序展示 '+unclassified.length+' / '+capital.unclassified+' 条，不计算名次或相对强弱。'),
  h('ul',{class:'fy-evidence-list'},unclassified.map(row=>h('li',{},row.name+' · '+money(row.value)+'元')))):null;
 const dateIssue=!sectorDay?'板块资金原始交易日缺失':
  !marketDay?'大盘快照日期缺失，无法比较资金日期':
  sectorDay!==marketDay?'板块资金 '+sectorDay+' 与大盘 '+marketDay+' 不同日':
  reviewDay&&sectorDay!==reviewDay?'板块资金 '+sectorDay+' 与复盘 '+reviewDay+' 不同日':'';
 const flows=section(panelTitle('板块资金排行','assets'),
  '资金来源交易日 '+(sectorDay||'待核验'),
  !aligned?empty('资金来源交易日待核验',dateIssue+'；暂不展示排名，请进入原资金模块核对。'):
   shown.length?h('div',{class:'fy-terminal-flows fy-signal-capital-preview'},
    h('p',{class:'fy-muted'},'各类别已核对样本内按估算净额从高到低展示最多五条；左负右正，零值无条形，不可跨榜比较。'),
    capital.groups.map(group=>h('section',{class:'fy-signal-capital-group','data-sector-kind':group.kind},
      h('h3',{},group.label+' · 展示 '+group.rows.length+' / '+group.total+' 条'),
      group.rows.length?group.rows.map(row=>h('div',{class:'fy-terminal-flow fy-signal-capital-row'},
       h('span',{},row.name),sectorMeter(row.value,group.maxAbs),h('strong',{class:direction(row.value)},money(row.value)+'元'))):
       h('p',{class:'fy-muted'},'本次没有可比较的该类记录'))),
    capital.unclassified?h('p',{class:'fy-muted'},capital.unclassified+' 条分类未确认，未纳入榜单；原记录见资金证据入口。'):null):
    capital.unclassified?h('p',{class:'fy-muted'},'仅有 '+capital.unclassified+' 条分类未确认记录，暂不排名；原记录见资金证据入口。'):
    empty('尚无来源与单位完整的板块资金数据',sectorEvidence.missing.join('；')||
     [...new Set(sectorEvidence.rejected.flatMap(row=>row.missing))].join('；')||'尚未取得当日板块资金记录。'),
  unclassifiedEvidence,
  sectorSources([...shown,...unclassified],'fy-terminal-fund-sources'),
  moduleButton('查看资金证据','pulse','sectors',ctx));
 return h('div',{class:'fy-terminal-panels'},
  compact&&!groups.length?homeEmpty('市场主线','当期无已核对的题材',mainline):mainline,
  compact&&!roleItems.length?homeEmpty('涨停板分类','当期无同日板块记录',board):board,
  compact&&!shown.length&&!unclassified.length?homeEmpty('板块资金排行','当期无同日金额记录',flows):flows);
}
function renderReviewRows(summary,ctx,tradeDate,expanded=false,onExpand=()=>{}) {
 const data=summary.rows.slice(0,200);
 const select=row=>ctx.selectStock(row.code,{...row,poolDay:row.poolDay||tradeDate});
 const open=row=>button(nameOf(row)+' '+row.code,()=>select(row),'quiet');
 const reasonView=row=>{
  const source=limitReasonEvidence(row,row.reasonRaw,tradeDate);
  const inference=typeof row.reason==='string'?row.reason.trim():'';
  return h('span',{class:'fy-reference-review-basis'},source?.reason||'源端原因待核验',
   source?h('small',{},reviewSupplier(source.reasonSource)+' · '+source.reasonDay):null,
   inference&&inference!==source?.reason?h('small',{},'复盘推断 · '+inference):null);
 };
 const measured=(value,formatValue)=>Number.isFinite(value)?formatValue(value):'来源补采中';
 const columns=[
  {label:'股票 / 代码',value:open},
  {label:'板次',value:row=>h('span',{class:'fy-terminal-mobile-board'},Number.isInteger(row.limitUpCount)&&row.limitUpCount>0?row.limitUpCount+' 板':'未知')},
  {label:'封单金额',value:row=>measured(row.sealAmount,money)},
  {label:'开板次数',value:row=>measured(reviewBreakCount(row.breakCount),number)},
  {label:'换手率',value:row=>valid(row.turnover)?format(row.turnover,2)+'%':'来源补采中'},
  {label:'主力净额',value:row=>h('span',{class:direction(row.mainInflow)},measured(row.mainInflow,money),row.flowSource&&h('small',{class:'fy-muted'},' · '+row.flowSource))},
  {label:'5 日线',value:row=>typeof row.aboveMa5==='boolean'?h('span',{class:'fy-reference-ma', 'data-above':String(row.aboveMa5)},row.aboveMa5?'线上':'线下'):'均线采集中'},
  {label:'题材',value:row=>row.sector||'待核验'},
  {label:'涨停原因',value:reasonView},
  {label:'操作',value:row=>button('K 线',()=>select(row),'quiet')}
 ];
 if(!data.length)return empty('暂无可核验的涨停明细','没有数据不代表没有涨停；请检查源端池、返回上限和复盘任务。');
 const mobile=data.map(row=>{
  const level=Number.isInteger(row.limitUpCount)&&row.limitUpCount>0?row.limitUpCount+' 板':'板次待核验';
  const items=[
   ['封单金额',measured(row.sealAmount,money)],
   ['开板',measured(reviewBreakCount(row.breakCount),n=>number(n)+' 次')],
   ['换手率',valid(row.turnover)?format(row.turnover,2)+'%':'来源补采中'],
   ['主力净额',measured(row.mainInflow,money)]
  ];
  return h('article',{class:'fy-terminal-mobile-stock','data-code':row.code},
   h('div',{class:'fy-terminal-mobile-stock-head'},
    open(row),h('span',{class:'fy-terminal-mobile-board'},level)),
   h('p',{class:'fy-terminal-mobile-sector'},row.sector||'题材待核验',' · ',
    typeof row.aboveMa5==='boolean'?(row.aboveMa5?'5 日线上':'5 日线下'):'缺均线标记'),
   h('dl',{class:'fy-terminal-mobile-metrics'},items.map(([label,value])=>
    h('div',{},h('dt',{},label),h('dd',{},value)))),
   h('div',{class:'fy-terminal-mobile-basis'},h('strong',{},'涨停原因'),reasonView(row)),
   h('small',{class:'fy-terminal-mobile-source'},[tradeDate,row.detailSource||row.source,row.flowSource].filter(Boolean).join(' · ')||quoteLabel(row)));
 });
 const mobileGrid=h('div',{class:'fy-terminal-mobile-cards','aria-label':'iPhone 17 Pro 纵向复盘卡片'},expanded?mobile:mobile.slice(0,12));
 mobileGrid.id='fy-terminal-mobile-review-list';
 const remaining=data.length-12;
 const expand=remaining>0?button(expanded?'收起到前 12 条':'展开其余 '+remaining+' 条复盘明细',()=>onExpand(!expanded),'secondary'):null;
 if(expand){
  expand.className+=' fy-terminal-review-expand';
  expand.setAttribute('aria-controls','fy-terminal-mobile-review-list');expand.setAttribute('aria-expanded',String(expanded));
 }
 return h('div',{class:'fy-terminal-review-layout'},
  h('div',{class:'fy-terminal-desktop-table'},table(columns,data)),
  mobileGrid,
  expand?h('div',{class:'fy-terminal-review-more'},expand):null,
  summary.rows.length>data.length?h('p',{class:'fy-terminal-hint'},'当前页面最多展示200条原复盘明细；其余请打开详细复盘。'):null);
}

function reviewStat(summary,label,key,count,note='',kind=''){
 const item=reviewCount(summary,key,count);
 return [label,item.value,item.note+(note?' · '+note:''),kind];
}
function referenceReviewStats(review,summary,source) {
 const proofCount=summary.rows.filter(row=>limitReasonEvidence(row,row.reasonRaw,review?.date)).length;
 return [
  [source?'来源池涨停总数':'复盘涨停样本',source?number(source.reportedCount):review?number(summary.rows.length):'—',source?'源端 '+number(source.returnedCount)+' 条 · 明细 '+number(summary.rows.length)+' 只':review?.displayScope||'本次复盘明细','accent'],
  reviewStat(summary,'首板','level',summary.first),
  reviewStat(summary,'连板','level',summary.continued),
  reviewStat(summary,'题材数','sector',summary.groups.length,'按明细归组'),
  reviewStat(summary,'开板记录','opened',summary.opened.length,'不是全市场炸板率','calm'),
  summary.observed.ma?reviewStat(summary,'5日线上','ma',summary.observed.ma-summary.belowMa.length):['已核涨停原因',number(proofCount),'同日来源标注'],
  summary.observed.high?reviewStat(summary,'破前高','high',summary.newHigh.length):['最高连板',summary.highest?number(summary.highest)+' 板':'—','已知梯队']
 ];
}

const ownerLocked=()=>h('p',{class:'fy-muted',role:'status'},'请先验证本人身份。');
export function renderTerminalOverview(ctx,{reviewOnly=false}={}) {
 if(ctx?.role!=='edit'||ctx.signal?.aborted)return ownerLocked();
 const view=h('div',{class:'fy-terminal fy-stack','data-v6-workbench':'true'});
 const title=h('header',{class:'fy-terminal-title'},
  h('div',{},h('span',{class:'fy-terminal-eyebrow'},'FAYO / V6'),h(reviewOnly?'h1':'h2',{},'盘面总览')),
  h('div',{class:'fy-terminal-actions'},
   moduleButton('详细复盘','pulse','review',ctx),
   moduleButton('智能选股','opportunities','ranked',ctx),
   button('刷新云端数据',()=>ctx.refresh(),'primary')));
 const status=h('div',{class:'fy-terminal-provenance',role:'status','aria-live':'polite'});
 const indexHost=h('div',{class:'fy-terminal-index-sources'});
 const statsHost=h('div',{class:'fy-terminal-stats'});
 const prioritiesHost=h('section',{class:'fy-terminal-priorities','aria-label':'市场、机会、风险和下一步'});
 const decisionsHost=h('section',{class:'fy-section fy-panel fy-terminal-decisions','data-v6-decision-brief':'true','aria-label':'逐股决策仪表盘'});
 const panelsHost=h('div',{class:'fy-terminal-context'});
 const cockpitHost=h('div',{class:'fy-cockpit-host'});
 const reviewHost=h('section',{class:'fy-section fy-panel fy-terminal-review'});
 reviewHost.append(h('header',{class:'fy-terminal-review-head'},
  h('div',{},h('h2',{},'每日复盘 · 涨停形态与归因'),h('p',{},'按原报告明细展示。未独立核实的题材不是涨停因果证明。')),
  moduleButton('全部复盘与归因','pulse','review',ctx)));
 const reviewSnapshot=h('div',{class:'fy-reference-review-snapshot'});
 const list=h('div',{class:'fy-terminal-review-list'});
 const homeDetails=h('details',{class:'fy-reference-home-details'},h('summary',{},'查看逐股明细'),list);
 reviewHost.append(reviewSnapshot,homeDetails);
 let reviewFilter='all';
 const filters=h('div',{class:'fy-reference-review-filters','aria-label':'复盘明细筛选'});
 let reviewExpanded=false,reviewStamp='';
 function paintReview(summary) {
  const groups=[['all','全部',summary.rows],['first','首板',summary.rows.filter(r=>r.limitUpCount===1),'level'],
   ['continued','连板',summary.rows.filter(r=>Number.isInteger(r.limitUpCount)&&r.limitUpCount>1),'level'],
   ['opened','有开板记录',summary.opened,'opened'],['new-high','破前高',summary.newHigh,'high']];
  if(!filters.children.length){
   for(const [key,label] of groups){
    filters.append(button(label,()=>{reviewFilter=key;paintReview(summarizeReview(ctx.state?.review));},'quiet'));
   }
  }
  for(const [index,[key,label,rows,field]] of groups.entries()){
   const control=filters.children[index];
   control.textContent=label+' '+(field?reviewCount(summary,field,rows.length).text:rows.length);
   control.setAttribute('aria-pressed',String(key===reviewFilter));
  }
  const [,,rows,field]=groups.find(([key])=>key===reviewFilter);
  // An empty filter may stay empty while new evidence arrives. Update its
  // explanation as well, without resetting the user's selection.
  const coverage=field?reviewCount(summary,field,rows.length):null;
  const stamp=JSON.stringify([ctx.state?.review?.date,reviewFilter,reviewExpanded,rows,coverage?.note]);
  if(reviewStamp===stamp)return;
  reviewStamp=stamp;
  updateReadout(list,rows.length||reviewFilter==='all'?renderReviewRows({...summary,rows},ctx,ctx.state?.review?.date,reviewExpanded,open=>{reviewExpanded=open;paintReview(summarizeReview(ctx.state?.review));}):
   empty(coverage?.value==='缺项'?'无法判定是否命中':'该筛选下暂无复盘记录',coverage?.note));
 }
 reviewHost.children[0].append(filters);
 const quick=h('details',{class:'fy-terminal-quick'},
  h('summary',{},'更多业务功能'),
  h('nav',{class:'fy-terminal-shortcuts','aria-label':'业务功能快捷入口'},[
   ['选股核心','opportunities','ranked'],['涨停预选','opportunities','ztpre'],
   ['板次日接力','opportunities','relay-first'],['趋势票池','opportunities','trend'],
   ['盘中异动','opportunities','movement'],['风控系统','assets','risk'],
   ['模拟盘','assets','paper'],['我的持仓','assets','holdings'],
   ['十四条选股','opportunities','conditions'],['策略中心','lab','strategies'],
   ['明日计划','pulse','plans'],['消息面','inbox','all']
  ].map(([label,module,sub])=>moduleButton(label,module,sub,ctx))));
 const candidatePreview=h('div',{class:'fy-terminal-preview-cards'});
 const candidateHead=h('div',{class:'fy-reference-candidate-head','aria-hidden':'true'},['股票 / 代码','题材','评分','价格 / 涨幅','研判'].map(label=>h('span',{},label)));
 const candidates=h('section',{class:'fy-terminal-candidates fy-terminal-preview'},
  h('header',{class:'fy-terminal-preview-head'},
   h('div',{},h('h2',{},panelTitle('今日精选','spark')),h('p',{class:'fy-terminal-hint'},'云端候选 · 按原始报价展示')),
   moduleButton('查看系统精选','opportunities','ranked',ctx)),
  candidateHead,
  candidatePreview);
 // New sections project the same authenticated state; they never fetch, mutate or simulate trading.
 const signalContent=h('div',{class:'fy-reference-signal-body'});
 const fundsContent=h('div',{class:'fy-reference-funds-body'});
 const newsContent=h('div',{class:'fy-reference-news-body'});
 const accountContent=h('div',{class:'fy-reference-account-body'});
 const chartContent=h('div',{class:'fy-reference-chart-body'});
 const ladderContent=h('div',{class:'fy-reference-ladder-body'});
 const syncContent=h('div',{class:'fy-reference-sync-body'});
 let recoveryDetails,signalSignature='';
 const signalPanel=section(panelTitle('今日策略信号','pulse'),'',
  signalContent,h('div',{class:'fy-reference-actions'},
   moduleButton('查看风控','assets','risk',ctx),moduleButton('研究机会','opportunities','ranked',ctx)));
 signalPanel.classList.add('fy-reference-signal');
 let flowMode='in';
 const flowButtons=['in','out'].map((mode,i)=>button(i===0?'资金流入榜':'资金流出榜',()=>{
  flowMode=mode;paintFunds(ctx.state||{},reviewOnly?reviewDate(ctx.state?.review?.date):homeReferenceDay(ctx.state||{}));
 },'secondary'));
 const fundsPanel=section(panelTitle('板块资金流向','assets'),'',h('div',{class:'fy-reference-flow-switch','aria-label':'资金排名方向'},flowButtons),fundsContent,
  moduleButton('查看全部资金','pulse','sectors',ctx));
 fundsPanel.classList.add('fy-reference-funds');
 const ladderPanel=section('龙头梯队','按复盘板次排列',ladderContent,moduleButton('查看接力候选','opportunities','relay-first',ctx));
 const newsPanel=section('新闻因子','原消息标题与来源；未核对因果关系不认定为上涨或下跌原因。',newsContent,
  moduleButton('全部资讯','inbox','all',ctx));
 const accountPanel=section('我的账户','',h('span',{class:'fy-tag fy-paper-label'},'模拟盘'),accountContent,
  h('div',{class:'fy-reference-actions'},
   moduleButton('查看持仓','assets','holdings',ctx),moduleButton('模拟盘','assets','paper',ctx)));
 const chartPanel=section('大盘 K 线','',chartContent,
  moduleButton('查看指数与行情','pulse','sectors',ctx));
 const strategiesPanel=section('36种选股策略','',referenceLinks([
   ['多因子评分','lab','strategies','spark'],['十四条选股','opportunities','conditions','settings'],
   ['技术形态','opportunities','trend','pulse'],['策略实验室','lab','desk','lab'],
   ['回测研究','lab','backtest','pulse'],['更多策略（36）','lab','models','lab']
  ],ctx,'fy-reference-strategy-links'));
 const riskPanel=section('风险控制','旧报价、缺失来源或未认证数据不会升格为交易信号',
  h('div',{class:'fy-reference-risk-list'},
   h('span',{},'行情新鲜度：逐股核验'),h('span',{},'仓位与止损：查看原规则'),
   h('span',{},'订单许可：仅由独立交易门禁决定')),
  moduleButton('查看风控系统','assets','risk',ctx));
 const syncPanel=section('多端同步','',syncContent,moduleButton('查看连接诊断','settings','diagnostics',ctx));
 view.classList.add(reviewOnly?'fy-reference-review':'fy-reference-home');
 const mobileLinks=referenceLinks([
  ['涨停复盘','pulse','review','pulse'],['资金流向','pulse','sectors','pulse'],
  ['新闻因子','inbox','all','bell'],['板块排行','pulse','sectors','spark'],
  ['龙头榜','opportunities','relay-first','spark'],['K线图谱','pulse','market-overview','pulse'],
  ['回测','lab','backtest','lab'],['模拟盘','assets','paper','assets']
 ],ctx,'fy-reference-mobile-links');
 const brief=reviewOnly?null:createDecisionBrief(ctx,{separateWeather:true});
 const home=reviewOnly?null:createTradingHome(ctx,accountPanel,brief);
 const candidateSlot=adaptivePanel('收盘与策略精选',candidates),fundsSlot=adaptivePanel('板块资金',fundsPanel);
 if(reviewOnly){
  view.append(title,status,statsHost,panelsHost,reviewHost,quick);
 }else{
  view.classList.add('fy-home-layout');
  // Home keeps summaries only: the大盘K线 detail lives in the market window
  // (entries in quick/mobileLinks), not repeated as a second chart here.
  const researchBody=h('div',{class:'fy-home-research-body'},title,status,indexHost,statsHost,prioritiesHost,
   signalPanel,candidateSlot.host,fundsSlot.host,reviewHost,panelsHost,ladderPanel,newsPanel,
   strategiesPanel,decisionsHost,riskPanel,syncPanel,mobileLinks,quick);
  const more=h('details',{class:'fy-home-research'},h('summary',{},h('strong',{},'更多研究'),
   h('span',{},'复盘、策略与同步')),researchBody);
  brief.weather.classList.add('fy-radar-market-weather');
  const health=h('div',{class:'fy-workbench-health'},syncPanel);
  const briefReadout=h('details',{class:'fy-market-brief'},h('summary',{},'市场简报与完整判断依据'),brief.hero,brief.overview);
  const workbench=createResearchWorkbench(ctx,{
   market:[home.market,briefReadout],resonance:[createDecisionHome(ctx,brief,{detachedBrief:true})],
   chart:[createLinkedStockChart(ctx)],risk:[createRiskSummary(ctx),home.risk],
   opportunity:[opportunityRadarPanel(ctx,{preview:true,compactControls:true}),home.opportunity,moduleButton('统一机会池（正式与研究分层）','opportunities','all',ctx)],sector:[fundsSlot.host],
   delivery:[h('h2',{},'通知与账户回执'),brief.account,moduleButton('打开通知中心','inbox','push',ctx)],
   performance:[brief.review,createIntelligenceCenter(ctx),...(ctx.canEdit?[renderEvolutionPriority(ctx)]:[])],
   health:[health],strategy:[strategiesPanel],pattern:[ladderPanel]
  });
  view.append(h('div',{class:'fy-top-quote-strip',role:'region','aria-label':'主要指数与原始行情基准'},home.indices,brief.weather),workbench.node,cockpitHost,more);
  if(ctx.canEdit===true){
   const readinessBody=h('div',{'aria-live':'polite'}),readinessPanel=h('details',{class:'fy-details','data-system-readiness':true},
    h('summary',{},'系统运行就绪度'),readinessBody);
   health.append(readinessPanel);
   const readinessLabels={normal:'本项有回执','missing-data':'数据缺项',unconfigured:'未配置／非负责实例',failed:'最近运行失败','historical-snapshot':'历史快照',unverified:'待核验'};
   let readinessStamp='';
   const paintReadiness=()=>{
    if(ctx.canEdit!==true||ctx.signal?.aborted){readinessPanel.hidden=true;readinessBody.replaceChildren();readinessStamp='';return;}
    const result=ctx.state?.systemReadiness;
    const rows=result?.protocol==='fayo-system-readiness-v1'&&Array.isArray(result.components)?result.components:[];
    const trace=result?.runtimeTrace,hookLabels={'task.tick':'盘中巡检','task.pool':'候选池重建','market.snapshot':'原报价采集','market.universe':'股票范围读取','market.history':'历史数据读取','factor.evaluate':'因子计算','strategy.evaluate':'策略计算','candidate.publish':'候选池发布','risk.entry':'推荐风控','risk.notification':'风险通知','paper.transaction':'模拟账户事务','paper.publish':'模拟账户发布','paper.buy':'模拟买入','paper.sell':'模拟卖出','notification.digest':'快报合并','notification.queue':'通知排队','notification.attempt':'发送尝试','notification.delivery':'接收端回执','research.stage':'研究阶段','research.worker-dispatch':'研究线程派发','research.worker-execute':'研究线程执行','factor.worker-dispatch':'因子线程派发','factor.worker-execute':'因子线程执行','task.decision-background':'背景研究','task.decision-evidence':'决策观察','market.financials':'财务读取','risk.plan-context':'计划上下文','risk.plan-observation':'计划观察','risk.plan-persist':'计划存证','notification.dispatch':'通知派发'};
    const hooks=trace?.scope==='this-process-observed-stages'&&Array.isArray(trace.hooks)?trace.hooks.filter(r=>Object.hasOwn(hookLabels,r.stage)):[];
    const check=result?.selfCheck?.scope==='original-runtime-receipts-only'&&Array.isArray(result.selfCheck.modules)&&result.selfCheck.modules.length===8?result.selfCheck:null;
    const checkLabels={normal:'有回执',degraded:'降级／缺项',fault:'故障／冲突',unconfigured:'未配置',unchecked:'待核验'};
    const schedule=result?.scheduleTrace,publication=result?.runtimeTrace?.marketPublicationTiming;
    const stamp=JSON.stringify([rows,check,hooks,trace?.active,trace?.dropped,trace?.evicted,schedule])+JSON.stringify(publication);if(stamp===readinessStamp)return;readinessStamp=stamp;
    // Strict read-only gate for the original scheduler-callback projection. The
    // backend projector is fail-closed; a label alone is never business evidence.
    const scheduleScope='declared-original-scheduler-callbacks',
     scheduleStatuses=['not-configured','invalid-evidence','fault','unverified','callbacks-observed','warming'],
     scheduleStates=['awaiting-registration','registration-missed','awaiting-first-callback','callback-missed',
      'callback-overdue','callback-running','callback-overdue-running','callback-rejected','callback-returned',
      'clock-unverified','observation-incomplete'],
     scheduleFaults=['registration-missed','callback-missed','callback-overdue','callback-overdue-running','callback-rejected'],
     scheduleTop=['schemaVersion','scope','status','observedAt','tasks','businessSuccessCertified','externalSupervisorCertified','canTrade','canNotify'],
     scheduleKeys=['id','intervalMs','maxRunMs','status','expectedAt','registeredAt','lastCallbackAt','lastSettledAt',
      'lastReturnedAt','lastRejectedAt','calls','active','dropped','businessSuccessCertified'],
     scheduleTimes=['expectedAt','registeredAt','lastCallbackAt','lastSettledAt','lastReturnedAt','lastRejectedAt'],
     issueTime=v=>Number.isSafeInteger(v)&&v>0&&v<=8e15;
    const scheduleGate=(raw,now)=>{
     const reject=reason=>({reason});
     if(!raw||typeof raw!=='object'||Array.isArray(raw))return reject('原调度回执未取得');
     const stale=raw.reason==='SCHEDULE_RECEIPT_STALE',keys=Object.keys(raw);
     if(raw.schemaVersion!==1||raw.scope!==scheduleScope||!scheduleStatuses.includes(raw.status)||
        !Array.isArray(raw.tasks)||raw.tasks.length>64||scheduleTop.some(k=>!Object.hasOwn(raw,k))||
        keys.some(k=>!scheduleTop.includes(k)&&!(stale&&k==='reason'))||
        raw.businessSuccessCertified!==false||raw.externalSupervisorCertified!==false||
        raw.canTrade!==false||raw.canNotify!==false)return reject('版本、范围、状态枚举、字段白名单或权限标志不符');
     if(!issueTime(now))return reject('回执时点基准不可核验');
     if(['not-configured','invalid-evidence'].includes(raw.status)){
      if(raw.observedAt!==null||raw.tasks.length)return reject('不可用回执夹带时点或任务');
      return {status:raw.status,observedAt:null,tasks:[],stale:false};
     }
     if(!issueTime(raw.observedAt)||raw.observedAt>now)return reject('观察时点不可核验或超前');
     if(stale){
      if(raw.status!=='unverified'||raw.tasks.length||now-raw.observedAt<=11000)return reject('过期原因与状态或时点不符');
      return {status:'unverified',observedAt:raw.observedAt,tasks:[],stale:true};
     }
     const seen=new Set(),tasks=[];
     for(const t of raw.tasks){
      if(!t||typeof t!=='object'||Array.isArray(t)||
         Object.keys(t).length!==scheduleKeys.length||scheduleKeys.some(k=>!Object.hasOwn(t,k))||
         typeof t.id!=='string'||!/^[a-z][a-z0-9-]{0,63}$/.test(t.id)||seen.has(t.id)||
         !Number.isSafeInteger(t.intervalMs)||t.intervalMs<1000||t.intervalMs>3600000||
         !Number.isSafeInteger(t.maxRunMs)||t.maxRunMs<t.intervalMs||t.maxRunMs>3600000||
         !scheduleStates.includes(t.status)||t.businessSuccessCertified!==false||
         scheduleTimes.some(k=>t[k]!==null&&(!issueTime(t[k])||t[k]>raw.observedAt))||
         !issueTime(t.expectedAt)||!Number.isSafeInteger(t.calls)||t.calls<0||
         !Number.isSafeInteger(t.active)||t.active<0||t.active>32||
         !Number.isSafeInteger(t.dropped)||t.dropped<0||t.active+t.dropped>t.calls)return reject('逐任务字段、范围或计数不符');
      if(t.status!=='clock-unverified'){
       const {expectedAt:e,registeredAt:r,lastCallbackAt:c,lastSettledAt:s,lastReturnedAt:ok,lastRejectedAt:bad}=t;
       if(r!==null&&r<e||c!==null&&(r===null||c<r)||
          [s,ok,bad].some(v=>v!==null&&(r===null||v<r))||s!==(Math.max(ok??0,bad??0)||null)||
          t.calls===0&&[c,s,ok,bad].some(v=>v!==null)||t.calls>0&&c===null||
          t.dropped>0&&t.status!=='observation-incomplete'||
          t.status==='observation-incomplete'&&t.dropped===0)return reject('时点顺序或结算自洽不符');
       if(['awaiting-registration','registration-missed'].includes(t.status)){
        if(r!==null||t.calls!==0)return reject('注册状态与回执不符');
       }else if(['awaiting-first-callback','callback-missed'].includes(t.status)){
        if(r===null||t.calls!==0)return reject('首回调状态与回执不符');
       }else if(t.status!=='observation-incomplete'){
        if(r===null||t.calls===0||t.active===0&&(s===null||s<c)||
           ['callback-running','callback-overdue-running'].includes(t.status)&&t.active===0||
           ['callback-returned','callback-rejected'].includes(t.status)&&t.active!==0||
           t.status==='callback-returned'&&(ok===null||ok!==s)||
           t.status==='callback-rejected'&&(bad===null||bad!==s))return reject('回调状态与结算不符');
       }
      }
      seen.add(t.id);tasks.push(t);
     }
     const derived=!tasks.length?'not-configured':tasks.some(t=>scheduleFaults.includes(t.status))?'fault':
      tasks.some(t=>['clock-unverified','observation-incomplete'].includes(t.status))?'unverified':
      tasks.every(t=>['callback-returned','callback-running'].includes(t.status))?'callbacks-observed':'warming';
     if(raw.status!==derived)return reject('汇总状态与逐任务回执不符');
     if(tasks.length&&now-raw.observedAt>Math.min(...tasks.map(t=>Math.max(3*t.intervalMs,t.intervalMs+10000))))
      return reject('回执已过原时效');
     return {status:raw.status,observedAt:raw.observedAt,tasks,stale:false};
    };
    const scheduleView=scheduleGate(schedule,issueTime(result?.asOf)?result.asOf:Date.now());
    const scheduleNotes=[h('p',{class:'fy-muted'},'仅声明的原有调度回调回执，不等于业务成功或生产健康认证'),
     h('p',{class:'fy-muted'},'外部监督未认证'),h('p',{class:'fy-muted'},'不构成交易或通知依据')];
    const scheduleBlock=scheduleView.reason?[
     h('h4',{},'原调度回调回执'),h('p',{class:'fy-muted'},'未知 · 可核原因：'+scheduleView.reason),...scheduleNotes
    ]:[
     h('h4',{},'原调度回调回执 · '+scheduleView.status),
     h('p',{class:'fy-muted'},'观察时点 '+(scheduleView.observedAt?dateTime(scheduleView.observedAt):'未取得')+
      (scheduleView.stale?'；过期原因 SCHEDULE_RECEIPT_STALE':'')),
     ...(scheduleView.tasks.length?[h('ul',{class:'fy-evidence-list','data-system-schedule-trace':true},
      ...scheduleView.tasks.map(t=>h('li',{},h('strong',{},t.id+' · '+t.status),
       h('small',{},'间隔 '+t.intervalMs+' ms；回调 '+t.calls+'；运行中 '+t.active+'；容量丢弃 '+t.dropped),
       h('p',{},'期望 '+dateTime(t.expectedAt)+'；注册 '+dateTime(t.registeredAt)+'；最后回调 '+dateTime(t.lastCallbackAt)+
        '；最后结算 '+dateTime(t.lastSettledAt)+'；最后返回 '+dateTime(t.lastReturnedAt)+'；最后拒绝 '+dateTime(t.lastRejectedAt)))))]:[]),
     ...scheduleNotes
    ];
    // Strict read-only gate for the retained original pool-acquisition-to-
    // publication spans. Copy the backend projector's fail-closed shape:
    // counts, arithmetic, hook reconciliation and percentiles are checked
    // together; a status label alone is never a latency certificate.
    const publicationScope='retained-original-pool-acquisition-publication-spans-only',
     publicationStatuses=['not-observed','invalid-evidence','observed'],
     publicationTop=['scope','status','marketSpans','candidateSpans','pairedSamples','unpairedCandidateSpans',
      'p50Ms','p95Ms','externalMarketChangeAt','realRerankLatencyMs','endToEndCertified','rankingChangeCertified'],
     publicationCounts=['marketSpans','candidateSpans','pairedSamples','unpairedCandidateSpans'],
     publicationCount=v=>Number.isSafeInteger(v)&&v>=0&&v<=1024,
     publicationMs=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=8e15;
    const publicationGate=(raw,shownHooks)=>{
     const reject=reason=>({reason});
     if(!raw||typeof raw!=='object'||Array.isArray(raw))return reject('原行情到发布回执未取得');
     const observed=raw.status==='observed',top=observed?[...publicationTop,'clockBasis']:publicationTop,keys=Object.keys(raw);
     if(raw.scope!==publicationScope||!publicationStatuses.includes(raw.status)||
        keys.length!==top.length||top.some(k=>!Object.hasOwn(raw,k))||keys.some(k=>!top.includes(k))||
        raw.externalMarketChangeAt!==null||raw.realRerankLatencyMs!==null||
        raw.endToEndCertified!==false||raw.rankingChangeCertified!==false)
      return reject('范围、状态枚举、字段白名单或认证标志不符');
     if(!observed){
      if(publicationCounts.some(k=>raw[k]!==null)||raw.p50Ms!==null||raw.p95Ms!==null)
       return reject('不可用回执夹带计数或百分位');
      return {status:raw.status,counts:null};
     }
     if(raw.clockBasis!=='local-monotonic')return reject('时钟基准不可核验');
     const m=shownHooks.filter(r=>r?.stage==='market.universe'),c=shownHooks.filter(r=>r?.stage==='candidate.publish');
     if(m.length!==1||c.length!==1||!publicationCount(m[0]?.samples)||!publicationCount(m[0]?.completed)||
        !publicationCount(c[0]?.samples)||!publicationCount(c[0]?.completed))
      return reject('原运行链路阶段或样本回执不可核验');
     if(publicationCounts.some(k=>!publicationCount(raw[k]))||raw.pairedSamples===0||
        !publicationMs(raw.p50Ms)||!publicationMs(raw.p95Ms)||raw.p50Ms>raw.p95Ms||
        raw.pairedSamples+raw.unpairedCandidateSpans!==raw.candidateSpans||
        raw.marketSpans!==m[0].samples||raw.candidateSpans!==c[0].samples||
        raw.pairedSamples>m[0].completed||raw.pairedSamples>c[0].completed)
      return reject('计数、算术、链路对账或百分位不符');
     return {status:'observed',counts:{marketSpans:raw.marketSpans,candidateSpans:raw.candidateSpans,
      pairedSamples:raw.pairedSamples,unpairedCandidateSpans:raw.unpairedCandidateSpans,p50Ms:raw.p50Ms,p95Ms:raw.p95Ms}};
    };
    const publicationView=publicationGate(publication,hooks);
    const publicationNotes=[h('p',{class:'fy-muted'},'仅本进程保留的原始池采集到候选发布同批跨度，不推断外部行情变化时刻或真实重排耗时'),
     h('p',{class:'fy-muted'},'不等于端到端／真实重排延迟或外部行情变化认证、不构成交易或通知依据')];
    const publicationBlock=publicationView.reason?[
     h('h5',{},'原行情到候选发布回执'),h('p',{class:'fy-muted'},'未知 · 可核原因：'+publicationView.reason),...publicationNotes
    ]:[
     h('h5',{},'原行情到候选发布回执 · '+publicationView.status),
     ...(publicationView.counts?[h('ul',{class:'fy-evidence-list','data-system-market-publication':true},
      h('li',{},h('strong',{},'保留原始池采集到候选发布跨度'),
       h('small',{},'股票范围跨度 '+publicationView.counts.marketSpans+'；候选发布跨度 '+publicationView.counts.candidateSpans+
        '；同批配对 '+publicationView.counts.pairedSamples+'；未配对候选发布 '+publicationView.counts.unpairedCandidateSpans),
       h('p',{},'P50 '+publicationView.counts.p50Ms+' ms；P95 '+publicationView.counts.p95Ms+' ms')))]:[]),
     ...publicationNotes
    ];
    // Strict read-only gate for the bounded original-trace timing populations
    // and the same-stage diagnostic groups. Mirrors projectTimingBreakdown and
    // projectRuntimeIssues: label alone is never a latency, delivery or root
    // cause certificate; counts, arithmetic, stage reconciliation, percentiles
    // and group classification are checked together before anything is shown.
    const timingScope='bounded-original-trace-timing',
     timingStatuses=['not-observed','invalid-evidence','observed'],
     timingTop=['scope','status','hooks','endToEndCertified','receiverDeliveryCertified'],
     timingRowKeys=['stage','elapsedSpan','sumOfActualCalls'],
     timingValueKeys=['samples','timedSamples','p50Ms','p95Ms'],
     timingOutcomes=['completed','failed','blocked','unknown','skipped'],
     issueScope='bounded-original-trace-observations',
     issueStatuses=['not-observed','invalid-evidence','observed','no-classified-issues-in-retained-window'],
     issueTop=['scope','status','groups','grouping','rootCauseCertified','currentFaultCertified',
      'recoveryAuthorized','deliveryCertified','canTrade','canNotify'],
     issueFlags=['rootCauseCertified','currentFaultCertified','recoveryAuthorized','deliveryCertified','canTrade','canNotify'],
     issueRowKeys=['stage','outcome','reasonCode','observations','firstObservedAt','lastObservedAt',
      'unknownTimeCount','severity','affectedStage','nextAction','rootCauseStatus'],
     issueRules={
      SOURCE_UNAVAILABLE:{outcomes:['blocked','failed','unknown'],severity:'warning',nextAction:'核查原供应商和采集回执；原因未证实时保持未知'},
      STAGE_FAILED:{outcomes:['failed','blocked'],severity:'error',nextAction:'核查原任务的授权诊断及失败回执'},
      QUEUE_FULL:{outcomes:['blocked','failed','skipped'],severity:'warning',nextAction:'核查原队列容量与排队时间，不重复提交'},
      ALREADY_RUNNING:{outcomes:['skipped'],severity:'info',nextAction:'原并发保护已触发；核对运行任务，不强制重启'},
      AUTOMATIC_QUOTE_NOT_CURRENT:{outcomes:['blocked','skipped'],severity:'warning',nextAction:'等待通过原报价时点及来源门禁的证据'},
      DELIVERY_UNKNOWN:{outcomes:['unknown'],severity:'warning',nextAction:'核对实际接收回执；受理不代表送达，勿重复发送'},
      DELIVERY_FAILED:{outcomes:['failed'],severity:'error',nextAction:'核对原私密通知失败回执'},
      DELIVERY_RETRY:{outcomes:['failed'],severity:'warning',nextAction:'核对原有界重试；不再发起第二套重试'},
      UNCLASSIFIED_FAILURE:{outcomes:['failed'],severity:'error',nextAction:'原因待核实，核对原始失败回执'},
      UNCLASSIFIED_OUTCOME:{outcomes:['unknown'],severity:'warning',nextAction:'结果待核实，核对原始回执'}
     },
     timingCount=v=>Number.isSafeInteger(v)&&v>=0&&v<=1024,
     timingMs=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=8e15,
     timingIssueTime=v=>Number.isSafeInteger(v)&&v>0&&v<=8e15,
     exactKeys=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&
      Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k)),
     timingValue=value=>{
      if(!exactKeys(value,timingValueKeys)||!timingCount(value.samples)||!timingCount(value.timedSamples)||
         value.timedSamples>value.samples)return null;
      if(value.timedSamples===0?value.p50Ms!==null||value.p95Ms!==null:
         !timingMs(value.p50Ms)||!timingMs(value.p95Ms)||value.p50Ms>value.p95Ms)return null;
      return {samples:value.samples,timedSamples:value.timedSamples,p50Ms:value.p50Ms,p95Ms:value.p95Ms};
     };
    const timingDetailGate=(raw,shownHooks,shownTrace)=>{
     const reject=reason=>({reason});
     if(!exactKeys(raw,timingTop)||raw.scope!==timingScope||!timingStatuses.includes(raw.status)||
        !Array.isArray(raw.hooks)||raw.hooks.length>1024||
        raw.endToEndCertified!==false||raw.receiverDeliveryCertified!==false)
      return reject('范围、状态枚举、字段白名单或认证标志不符');
     if(shownTrace?.scope!=='this-process-observed-stages'||!Array.isArray(shownTrace.hooks)||
        shownTrace.hooks.length>1024||shownHooks.length!==shownTrace.hooks.length)
      return reject('逐阶段链路长度不符');
     const source=new Map();
     for(const hook of shownTrace.hooks){
      if(!hook||typeof hook!=='object'||Array.isArray(hook)||typeof hook.stage!=='string'||source.has(hook.stage)||
         !timingCount(hook.samples)||!timingCount(hook.timedSamples)||hook.timedSamples>hook.samples||
         timingOutcomes.some(k=>!timingCount(hook[k]))||
         timingOutcomes.reduce((n,k)=>n+hook[k],0)!==hook.samples||
         hook.status!==(hook.samples?'observed':'not-observed'))return reject('原链路阶段计数不符');
      source.set(hook.stage,hook);
     }
     if(raw.status!=='observed'){
      if(raw.hooks.length)return reject('不可用计时回执夹带逐阶段行');
      return {status:raw.status,rows:[],samples:0,source};
     }
     const byStage=new Map(),rows=[];let samples=0;
     for(const row of raw.hooks){
      if(!exactKeys(row,timingRowKeys)||typeof row.stage!=='string'||byStage.has(row.stage)||!source.has(row.stage))
       return reject('逐阶段字段或阶段不符');
      const elapsedSpan=timingValue(row.elapsedSpan),sumOfActualCalls=timingValue(row.sumOfActualCalls);
      if(!elapsedSpan||!sumOfActualCalls)return reject('计时样本或百分位不符');
      byStage.set(row.stage,{elapsedSpan,sumOfActualCalls});
     }
     if(byStage.size!==shownHooks.length)return reject('逐阶段对账缺行');
     for(const hook of shownHooks){
      const original=source.get(hook.stage),row=byStage.get(hook.stage);
      if(!original||!row||original.samples!==hook.samples||original.timedSamples!==hook.timedSamples||
         timingOutcomes.some(k=>original[k]!==hook[k])||
         row.elapsedSpan.samples+row.sumOfActualCalls.samples!==hook.samples||
         row.elapsedSpan.timedSamples+row.sumOfActualCalls.timedSamples!==hook.timedSamples)
       return reject('同源算术或逐阶段对账不符');
      samples+=hook.samples;
      rows.push({stage:hook.stage,elapsedSpan:row.elapsedSpan,sumOfActualCalls:row.sumOfActualCalls});
     }
     if(!timingCount(samples)||samples>1024||raw.status!==(samples?'observed':'not-observed')||
        Object.hasOwn(shownTrace,'observedSpanCount')&&shownTrace.observedSpanCount!==samples)
      return reject('保留观察跨度合计不符');
     return {status:'observed',rows,samples,source};
    };
    const issueGroupsGate=(issues,source,samples,asOf)=>{
     const reject=reason=>({reason});
     if(!exactKeys(issues,issueTop)||issues.scope!==issueScope||
        issues.grouping!=='same-stage-outcome-and-code-only'||!issueStatuses.includes(issues.status)||
        !Array.isArray(issues.groups)||issues.groups.length>1024||
        issueFlags.some(k=>issues[k]!==false)||!timingIssueTime(asOf)||
        !samples&&issues.groups.length)
      return reject('问题分组范围、字段白名单或认证标志不符');
     const seen=new Set(),used=new Map(),groups=[];
     for(const row of issues.groups){
      const rule=Object.hasOwn(issueRules,row?.reasonCode)?issueRules[row.reasonCode]:null;
      if(!exactKeys(row,issueRowKeys)||!rule||!source.has(row.stage)||
         !rule.outcomes.includes(row.outcome)||!timingCount(row.observations)||row.observations<1||
         !timingCount(row.unknownTimeCount)||row.unknownTimeCount>row.observations||
         row.severity!==rule.severity||row.nextAction!==rule.nextAction||
         row.affectedStage!==row.stage||row.rootCauseStatus!=='unverified')
       return reject('问题分组逐项字段或分类规则不符');
      const key=JSON.stringify([row.stage,row.outcome,row.reasonCode]),bucket=JSON.stringify([row.stage,row.outcome]);
      const available=source.get(row.stage)[row.outcome],n=row.observations,unknown=row.unknownTimeCount;
      if(seen.has(key)||(used.get(bucket)||0)+n>available)return reject('问题分组重复或观察数越界');
      const first=row.firstObservedAt,last=row.lastObservedAt;
      if(unknown===n?(first!==null||last!==null):(!timingIssueTime(first)||!timingIssueTime(last)||
         first>last||last>asOf||n-unknown===1&&first!==last))return reject('问题分组时点不符');
      seen.add(key);used.set(bucket,(used.get(bucket)||0)+n);
      groups.push({stage:row.stage,outcome:row.outcome,reasonCode:row.reasonCode,observations:n,
       firstObservedAt:first,lastObservedAt:last,unknownTimeCount:unknown,severity:row.severity,nextAction:row.nextAction});
     }
     for(const [stage,hook] of source)for(const outcome of ['failed','unknown'])
      if((used.get(JSON.stringify([stage,outcome]))||0)!==hook[outcome])return reject('失败／未知结果未被完整分类');
     const derived=groups.length?'observed':samples?'no-classified-issues-in-retained-window':'not-observed';
     if(issues.status!==derived)return reject('问题分组汇总状态与逐项回执不符');
     return {status:issues.status,groups};
    };
    const timingView=timingDetailGate(trace?.timingBreakdown,hooks,trace),
     issueView=timingView.reason?timingView:issueGroupsGate(trace?.diagnosticIssues,timingView.source,timingView.samples,result?.asOf),
     timingRows=timingView.rows||[],timingMsText=v=>Number.isFinite(v)?v+' ms':'未知';
    const timingNotes=[h('p',{class:'fy-muted'},'仅本进程有界的原始链路计时人群：阶段跨度与同批实际调用耗时分列，不推断端到端耗时或接收端送达'),
     h('p',{class:'fy-muted'},'问题分组只按同阶段、同结果、同原因码；根因与当前故障未认证，不授权恢复'),
     h('p',{class:'fy-muted'},'不构成交易或通知依据')];
    const timingDetailBlock=issueView.reason?[
     h('h6',{},'原始链路计时拆分与问题分组'),h('p',{class:'fy-muted'},'未知 · 可核原因：'+issueView.reason),...timingNotes
    ]:[
     h('h6',{},'原始链路计时拆分 · '+timingView.status),
     ...(timingRows.length?[h('ul',{class:'fy-evidence-list','data-system-timing-breakdown':true},
      ...timingRows.filter(row=>row.elapsedSpan.samples||row.sumOfActualCalls.samples).map(row=>h('li',{},
       h('strong',{},(hookLabels[row.stage]||row.stage)+' · 阶段跨度'),
       h('small',{},'样本 '+row.elapsedSpan.samples+'；计时样本 '+row.elapsedSpan.timedSamples+
        '；P50 '+timingMsText(row.elapsedSpan.p50Ms)+'；P95 '+timingMsText(row.elapsedSpan.p95Ms)),
       h('p',{},'同批实际调用合计 样本 '+row.sumOfActualCalls.samples+'；计时样本 '+row.sumOfActualCalls.timedSamples+
        '；P50 '+timingMsText(row.sumOfActualCalls.p50Ms)+'；P95 '+timingMsText(row.sumOfActualCalls.p95Ms)))))]:[]),
     ...(issueView.groups.length?[h('ul',{class:'fy-evidence-list','data-system-diagnostic-issues':true},
      ...issueView.groups.map(row=>h('li',{},
       h('strong',{},(hookLabels[row.stage]||row.stage)+' · '+row.outcome+' · '+row.reasonCode),
       h('small',{},'观察 '+row.observations+'；时点未知 '+row.unknownTimeCount+'；严重度 '+row.severity),
       h('p',{},'首次 '+dateTime(row.firstObservedAt)+'；最后 '+dateTime(row.lastObservedAt)+'；'+row.nextAction))))]:[]),
     ...timingNotes
    ];
    updateReadout(readinessBody,...(rows.length?[
     h('p',{class:'fy-muted'},'本项运行回执不等于数据授权、策略有效或交易许可。'),
     ...(check?[h('h4',{},'八组运行回执自检 · '+(checkLabels[check.status]||'待核验')),
      h('p',{class:'fy-muted'},'只读汇总已有运行回执，不新增采集、发送或交易，也不认证生产健康。'),
      h('ul',{class:'fy-evidence-list','data-system-self-check':true},...check.modules.map(m=>h('li',{},
       h('strong',{},m.label+' · '+(checkLabels[m.status]||'待核验')),
       h('small',{},'正常回执 '+m.observedNormal+'/'+m.expected))))]:[]),
     h('ul',{class:'fy-evidence-list'},...rows.map(row=>h('li',{},h('strong',{},row.label+' · '+(readinessLabels[row.status]||'待核验')),
      h('small',{},'最近尝试 '+(row.lastAttemptAt?dateTime(row.lastAttemptAt):'未知')+'；最后正常回执 '+(row.lastSuccessAt?dateTime(row.lastSuccessAt):'未知')),
      h('p',{},row.nextAction||'等待原回执'))))
    ]:[empty('原运行回执尚未取得','当前版本或资料尚未接入；不把未知显示为正常。')]),
     ...(hooks.length?[h('h4',{},'实际运行链路'),h('p',{class:'fy-muted'},'仅当前进程及已收到关联回执的工作线程阶段；计时为阶段耗时或同批实际调用耗时之和，不是端到端延迟。未观察不等于正常，发送尝试不等于用户接收。'),
      h('p',{class:'fy-muted'},'运行中 '+(trace.active??'未知')+'；容量丢弃 '+(trace.dropped??'未知')+'；旧记录淘汰 '+(trace.evicted??'未知')),
      h('ul',{class:'fy-evidence-list'},...hooks.map(row=>h('li',{},h('strong',{},hookLabels[row.stage]+' · '+(row.status==='observed'?'已观察':'待观察')),
       h('small',{},'样本 '+row.samples+'；完成 '+row.completed+'；失败 '+row.failed+'；拦截 '+row.blocked+'；未知 '+row.unknown+'；跳过 '+row.skipped),
       h('p',{},'计时样本 '+row.timedSamples+'；P50 '+(Number.isFinite(row.p50Ms)?row.p50Ms+' ms':'未知')+'；P95 '+(Number.isFinite(row.p95Ms)?row.p95Ms+' ms':'未知')))))]:[]),...timingDetailBlock,...publicationBlock,...scheduleBlock);
   };
   ctx.onState?.(paintReadiness);ctx.signal?.addEventListener('abort',paintReadiness,{once:true});paintReadiness();
   const body=h('div',{'aria-live':'polite'}),research=section('分环境战法绩效','多头、震荡和空头下的成熟样本',body);
   research.setAttribute('data-home-research','performance');researchBody.append(research);
   const authorized=()=>ctx.canEdit===true&&!ctx.signal?.aborted;
   const hide=()=>{research.hidden=true;body.replaceChildren();};
   const loadPerformance=()=>{
    if(!more.open||!authorized())return;
    more.removeEventListener('toggle',loadPerformance);
    import('./shortline/home-performance.mjs').then(m=>{if(authorized())return m.mountHomePerformance(body,ctx);})
     .catch(()=>{if(authorized())body.replaceChildren(h('p',{class:'fy-muted'},'绩效视图尚未加载。'));});
   };
   more.addEventListener('toggle',loadPerformance);
   ctx.signal?.addEventListener('abort',hide,{once:true});
   ctx.onState?.(()=>{if(!authorized())hide();});
  }
 }
 function paintFunds(state,day) {
  const sectorDay=reviewDate(state.snapshotFieldDays?.sectors||state.sectorsDay);
  // The reference card uses the same original-day gate as the existing
  // ranking: a newer review must never inherit older market/funds evidence.
  const marketDay=reviewDate(state.snapshotFieldDays?.dashboard||state.dashboard?.snapshotDay||state.snapshotDay);
  const aligned=Boolean(sectorDay&&marketDay&&sectorDay===marketDay&&(!day||sectorDay===day));
  const sectorEvidence=projectSectorFlows(state,{day:day||marketDay});
  if(brief)brief.sectors(sectorDay,aligned?sectorEvidence.rows:[]);
  const flows=aligned?sectorEvidence.rows
   .filter(r=>flowMode==='in'?r.value>0:r.value<0)
   .sort((a,b)=>flowMode==='in'?b.value-a.value:a.value-b.value).slice(0,5):[];
  const flowMax=Math.max(1,...flows.map(r=>Math.abs(r.value)));
  flowButtons.forEach((control,i)=>control.setAttribute('aria-pressed',String(flowMode===(i===0?'in':'out'))));
  if(home)fundsSlot.update(flows.length>0,!aligned?'当期无同日资金记录':flowMode==='in'?'当期无净流入记录':'当期无净流出记录');
  updateReadout(fundsContent,
   h('p',{class:'fy-terminal-hint'},[sectorDay?'板块交易日 '+sectorDay:'',marketDay?'大盘交易日 '+marketDay:''].filter(Boolean).join(' · ')),
   ...(!aligned?[empty('资金日期尚未匹配','不能用旧日资金冒充今日排行。')]:
    flows.length?flows.map(r=>h('div',{class:'fy-reference-flow'},
      h('span',{},r.name),h('i',{class:'fy-reference-flow-track'},h('b',{style:'width:'+Math.max(3,Math.abs(r.value)/flowMax*100).toFixed(1)+'%'})),
      h('strong',{class:direction(r.value)},money(r.value)+'元'))):[empty(flowMode==='in'?'暂无可展示的净流入':'暂无可展示的净流出',
       sectorEvidence.missing.join('；')||[...new Set(sectorEvidence.rejected.flatMap(row=>row.missing))].join('；')||'仅接受同日、来源与人民币单位明确的资金净额。')]),
   sectorSources(flows,'fy-reference-fund-sources'));
 }
 function paint() {
  if(ctx.role!=='edit'){view.replaceChildren(ownerLocked());return;}
  if(ctx.signal?.aborted)return;
  // Focused elements are not replaced while a keyboard user is interacting with them.

  const state=ctx.state||{},review=state.review,summary=summarizeReview(review),coverage=reviewCoverage(review);
  const day=reviewDate(review?.date),referenceDay=home?homeReferenceDay(state):day;
  const source=coverage.source,reported=valid(review?.ztN)?review.ztN:null;
  const marketDay=reviewDate(state.snapshotFieldDays?.dashboard||state.dashboard?.snapshotDay||state.snapshotDay);
  const previousOpen=!!recoveryDetails?.open;
  recoveryDetails=recoveryDisclosure(state);
  recoveryDetails.open=previousOpen;
  updateReadout(syncContent,recoveryDetails,h('dl',{class:'fy-reference-sync-values'},
   ...(marketDay?[h('div',{},h('dt',{},'行情快照'),h('dd',{},marketDay))]:[]),
   h('div',{},h('dt',{},'当前会话'),h('dd',{},'所有者'))));
  recoveryDetails=syncContent.firstElementChild;
  updateReadout(status,
   ...(day?[h('strong',{},'原始复盘日期：'+day)]:referenceDay?[h('strong',{},'盘面参考交易日 '+referenceDay)]:[]),
   ...(marketDay?[h('span',{},'大盘快照：'+marketDay)]:[]),
   h('span',{},source?'源端 '+number(source.reportedCount)+' 只 · 实收 '+number(source.returnedCount)+' 条 · 明细 '+number(coverage.analyzed)+' 只':reported!==null?'报告自述总数 '+number(reported)+' 只（未完成源端核验） · 明细 '+number(coverage.analyzed)+' 只':review?'复盘明细 '+number(coverage.analyzed)+' 只':''),
   h('span',{class:'fy-terminal-evidence-tag'},state.trading===false||state.isSnapshot===true||state.dashboard?.isSnapshot===true?'最近交易日快照 · 非实时交易信号':'每项仍需核对原始时点'));
  // No second index snapshot here: the home strip above already shows the
  // same quotes with unified provenance; detail lives in the market window.
  if(!indexHost.childElementCount)indexHost.append(
   moduleButton('指数行情 · 分时/日K与原始回执','pulse','market-overview',ctx));
  const recovery=state.marketRecovery,upObs=recoveredMetric(recovery,'upLimit'),heightObs=recoveredMetric(recovery,'height');
  const useUp=upObs&&(!source||!day||upObs.date>day),useHeight=heightObs&&(summary.highest==null||!day||heightObs.date>day);
  const sourceText=r=>(r.historical?'上次有效 · ':'')+r.date+' · '+r.source+' · 取得 '+dateTime(r.knownAt);
  updateStats(statsHost,view.classList.contains('fy-reference-review')?referenceReviewStats(review,summary,source):[
   ['历史收盘源端涨停',useUp?number(upObs.value):source?number(source.reportedCount):'—',useUp?sourceText(upObs):source?'东财源端记录 · '+day:'','accent'],
   ['复盘明细',review?number(summary.rows.length):'—','实际接收分析条目'],
   ...(review?[reviewStat(summary,'首板','level',summary.first),reviewStat(summary,'连板','level',summary.continued)]:[]),
   ['历史收盘最高板',useHeight?number(heightObs.value):summary.highest!==null?number(summary.highest):'—',useHeight?sourceText(heightObs):summary.highest!==null?'连板梯队 · '+day:''],
   ...(review?[reviewStat(summary,'涨停题材','sector',summary.groups.length,'按明细归组'),
    reviewStat(summary,'有开板记录','opened',summary.opened.length,'不等于全市场炸板数'),
    reviewStat(summary,'5日线上','ma',summary.observed.ma-summary.belowMa.length)]:[])
  ].filter(([,value])=>value!=='—'));
  const mismatch=source&&source.reportedCount!==summary.rows.length;
  const incomplete=coverage.sourceIncomplete===true;
  const reportGap=reported!==null&&reported!==summary.rows.length;
  const needsReview=incomplete||Boolean(mismatch)||reportGap;
  const marketMode=state.trading===false||state.isSnapshot===true||state.dashboard?.isSnapshot===true?'最近交易日快照':
   state.trading===true?'交易时段':'收盘观测';
  const riskHeadline=incomplete?'源端覆盖不完整':mismatch?'明细覆盖有缺口':reportGap?'报告数量不一致':
   !source?'复盘明细覆盖范围':'原始报价须逐股核验';
  const riskDetail=incomplete?'源端 '+number(source.reportedCount)+' 只 / 有效代码 '+number(source.uniqueCount)+' 只':
   mismatch?'源端 '+number(source.reportedCount)+' 只 / 复盘 '+number(summary.rows.length)+' 只':
   reportGap?'报告 '+number(reported)+' 只 / 明细 '+number(summary.rows.length)+' 只':
   !source?'当前仅有已回传的个股记录':'统计一致不等于行情实时或交易条件成立';
  updateReadout(reviewSnapshot,...(source?[h('strong',{},number(source.reportedCount)+' 只 · 源端涨停')]:[]),
   ...(day?[h('span',{},day)]:[]),...(review?[h('div',{},h('span',{},'首板 '+reviewCount(summary,'level',summary.first).text),h('span',{},'连板 '+reviewCount(summary,'level',summary.continued).text),summary.highest===null?null:h('span',{},'最高 '+number(summary.highest)+' 板'))]:[]));
  updateReadout(prioritiesHost,
   h('div',{class:'fy-terminal-priority','data-focus':'market'},
    h('span',{},'市场'),h('strong',{},marketMode),marketDay?h('small',{},'原始快照交易日 '+marketDay):null),
   ...(review?[h('div',{class:'fy-terminal-priority','data-focus':'opportunities'},
    h('span',{},'机会'),h('strong',{},review?'复盘明细 '+number(summary.rows.length)+' 条':'复盘数据待就绪'),
    h('small',{},'仅为已回传样本，不代表全市场推荐'))]:[]),
   ...(source||review?[h('div',{class:'fy-terminal-priority fy-terminal-priority-risk','data-focus':'risk'},
    h('span',{},'风险'),h('strong',{},riskHeadline),h('small',{},riskDetail))]:[]),
   h('div',{class:'fy-terminal-priority fy-terminal-priority-next','data-focus':'next'},
    h('span',{},'下一步'),
    moduleButton(needsReview?'核对复盘缺口':'查看机会证据',
     needsReview?'pulse':'opportunities',needsReview?'review':'all',ctx),
    h('small',{},'只进入研究页面，不触发下单')));

  // Price-sensitive visuals only use explicitly dated, source-valued records.
  const mood=state.dashboard?.mood||{};
 const classified=recoveredMetric(recovery,'emotion');
 const upRatio=state.marketClock?.trading!==true&&state.trading!==true&&marketDay&&(mood.source||state.dashboard?.source)&&valid(mood.upRatio)&&mood.upRatio>=0&&mood.upRatio<=100?mood.upRatio:null;
 const observations=observedMarketValues(recovery,[['breakRate','炸板率','%'],['downLimit','跌停',' 家'],['adv','上涨',' 家'],['dec','下跌',' 家'],['amount','成交额',' 亿元'],['trend','全A趋势',''],['sh','上证趋势',''],['cy','创业板趋势',''],['leader','高标反馈','%'],['diffusion','题材扩散度','%'],['premium','昨日涨停溢价','%'],['theme','题材','']]);
 const scopes=coveragePanel(recovery);
 const target=closeSessionDay(state),distribution=distributionPanel(state),reasonList=publishedReasons(state,ctx);
 const marketNotes=[classified?h('strong',{class:'fy-reference-signal-mood'},(classified.historical?'最近已判定 · ':'')+classified.value+' · '+classified.date+' · '+classified.source+' · 取得 '+dateTime(classified.knownAt)):null,
   upRatio!==null?h('p',{},'市场宽度 · '+marketDay+' · '+(mood.source||state.dashboard.source)):null,
   h('div',{class:'fy-reference-signal-facts'},state.trading===false?h('span',{},'休市快照'):null,source?h('span',{},'涨停源端 '+number(source.reportedCount)+' 只'):null)];
 const signature=JSON.stringify([target,marketDay,state.trading,upRatio,source?.reportedCount,classified,recovery?.metrics,recovery?.coverage,state.marketDistribution,state.localCloseBreadth,mood.scope?.snapAt,mood.upN,mood.downN,state.dabanke?.revision,!!distribution]);
 if(signalSignature!==signature){
  signalSignature=signature;
  const showFacts=upRatio!==null||classified||source||(!distribution&&state.trading===false);
  const expanded=new Set([...signalContent.querySelectorAll('details[open]')].map(d=>d.firstElementChild?.textContent));
  updateReadout(signalContent,...(showFacts?[h('div',{class:'fy-signal-summary'},
   upRatio!==null?h('div',{class:'fy-reference-signal-ring','data-valued':'true',style:'--fy-up-arc:'+upRatio+'%','aria-label':'上涨占比 '+upRatio+'%'},h('strong',{},format(upRatio,0)+'%'),h('small',{},'上涨占比')):null,
   h('div',{class:'fy-reference-signal-notes'},marketNotes))]:[]),...(distribution?[distribution]:[]),
   ...(!distribution&&observations.length?[h('div',{class:'fy-signal-metrics'},observations.slice(0,2))]:[]),
   ...((distribution?observations.length:observations.length>2)?[h('details',{class:'fy-details'},h('summary',{},'历史收盘参考（非盘中）'),h('div',{class:'fy-signal-metrics'},observations.slice(distribution?0:2)))]:[]),
   ...(scopes?[scopes]:[]),...(reasonList?[h('details',{class:'fy-details'},h('summary',{},'逐股涨停原因与同花顺复盘'),reasonList)]:[]));
  for(const d of signalContent.querySelectorAll('details'))if(expanded.has(d.firstElementChild?.textContent))d.open=true;
 }
 signalPanel.hidden=!reasonList&&!distribution&&upRatio===null&&!classified&&!source&&!observations.length&&!scopes;
  paintFunds(state,referenceDay);
  const good=new Set(Array.isArray(state.goodNews?.items)?state.goodNews.items:[]);
  const bad=new Set(Array.isArray(state.badNews?.items)?state.badNews.items:[]);
  const primaryNews=newsRows(state,'news');
  const rawNews=Array.isArray(state.news)?state.news:Array.isArray(state.news?.items)?state.news.items:[];
  const news=(primaryNews.length?primaryNews:rawNews).filter(item=>item&&
   typeof(item.title||item.headline)==='string'&&(item.title||item.headline).trim()).slice(0,4);
  const headlines=news.map(item=>h('article',{class:'fy-reference-news-item'},
   h('span',{class:'fy-reference-news-tag '+(bad.has(item)?'negative':good.has(item)?'positive':'')},
    bad.has(item)?'利空':good.has(item)?'利好':primaryNews.length?'公告':'资讯'),
   h('div',{},h('strong',{},item.title||item.headline),h('small',{},(item.source||item.src||'来源待核验')+' · '+dateTime(item.publishedAt??item.pubDate??item.t??item.time)))));
  newsPanel.hidden=!headlines.length;
  updateReadout(newsContent,...(headlines.length?headlines:[empty('暂无新闻记录')]));
  ladderPanel.hidden=!summary.ladder.length;
  updateReadout(ladderContent,...(summary.ladder.length?summary.ladder.flatMap(([level,rows])=>
   rows.map(row=>({level,row}))).slice(0,4).map(({level,row},index)=>
    h('div',{class:'fy-terminal-line fy-reference-ranked'},h('b',{class:'fy-reference-rank'},index+1),
     h('strong',{},button(nameOf(row),()=>ctx.selectStock(row.code,row),'quiet')),
     h('span',{class:'fy-terminal-mobile-board'},level+' 板'))):[empty('暂无连板梯队')]));
  const paper=ctx.role==='edit'&&state.paper?.hidden!==true?state.paper?.pool:null;
  const accountValues=[['参考权益',paper?.equity],['账面现金',paper?.cash],['可用资金',paper?.availableCash],['参考持仓市值',paper?.marketValue],['参考累计盈亏',paper?.totalPnl]];
  const hasPositions=Array.isArray(paper?.positions),hasAccount=hasPositions||accountValues.some(([,value])=>valid(value));
  updateReadout(accountContent,...(hasAccount?[
   h('small',{class:'fy-muted'},'A · 跟单盘 · 模拟盘口径，非申报持仓、非真实账户；申报持仓在持仓页单独核对，不相加'),
   h('dl',{class:'fy-reference-account-values'},accountValues.filter(([,value])=>valid(value)).map(([label,value])=>
    h('div',{},h('dt',{},label),h('dd',{class:label==='参考累计盈亏'?direction(value):null},format(value)))))
  ]:[h('div',{class:'fy-reference-account-status'},'暂无模拟盘估值')]));
  const rawBars=Array.isArray(state.indexKline)?state.indexKline:Array.isArray(state.indexKline?.items)?state.indexKline.items:[];
  const bars=rawBars.filter(r=>r&&[r.open,r.close,r.high,r.low].every(valid)&&r.low<=Math.min(r.open,r.close)&&r.high>=Math.max(r.open,r.close)).slice(-42);
  if(bars.length>=6){
   const hi=Math.max(...bars.map(r=>r.high)),lo=Math.min(...bars.map(r=>r.low)),spread=hi-lo||1;
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
   const chartWidth=bars.length*9+64;
   svg.setAttribute('viewBox','0 0 '+chartWidth+' 174');
   svg.setAttribute('role','img');svg.setAttribute('aria-label','服务端实际指数OHLC价格图');
   for(let i=0;i<=4;i++){
    const y=12+138*i/4;
    const guide=document.createElementNS(svg.namespaceURI,'line');
    for(const [k,v] of Object.entries({x1:47,x2:chartWidth,y1:y,y2:y,stroke:'#2d4770'}))guide.setAttribute(k,String(v));
    const label=document.createElementNS(svg.namespaceURI,'text');
    for(const [k,v] of Object.entries({x:0,y:y+3,fill:'#b4c9e7','font-size':9}))label.setAttribute(k,String(v));
    label.textContent=format(hi-(hi-lo)*i/4,1);
    svg.append(guide,label);
   }
   for(const [i,r] of bars.entries()){
    const x=54+i*9,top=12+138*(hi-r.high)/spread,bottom=12+138*(hi-r.low)/spread;
    const a=12+138*(hi-r.open)/spread,b=12+138*(hi-r.close)/spread;
    const shade=r.close>=r.open?'#ff7381':'#3de5b0';
    const line=document.createElementNS(svg.namespaceURI,'line');
    for(const [k,v] of Object.entries({x1:x,x2:x,y1:top,y2:bottom,stroke:shade}))line.setAttribute(k,String(v));
    const rect=document.createElementNS(svg.namespaceURI,'rect');
    for(const [k,v] of Object.entries({x:x-2.7,y:Math.min(a,b),width:5.4,height:Math.max(1,Math.abs(a-b)),fill:shade}))rect.setAttribute(k,String(v));
    svg.append(line,rect);
   }
   updateReadout(chartContent,svg);
  }else updateReadout(chartContent);
  chartPanel.hidden=bars.length<6;
  if(mismatch)status.append(h('strong',{class:'fy-terminal-warning'},'源端 '+source.reportedCount+' 只 / 本次明细 '+summary.rows.length+' 只；差额必须核查，不能混称全市场涨停。'));
  else if(reported!==null&&reported!==summary.rows.length)
   status.append(h('strong',{class:'fy-terminal-warning'},'报告自述 '+reported+' 只 / 实际明细 '+summary.rows.length+' 只；原始池覆盖仍需核验。'));

  // Existing authenticated dashboard only: no scanner, push, or order on page load.
  const digest=projectDecisionBrief(state);
  decisionsHost.hidden=!digest.total;
  updateReadout(decisionsHost,
   h('header',{class:'fy-section-head'},h('div',{},
    h('h2',{},'逐股决策仪表盘'),
    h('p',{},'买卖观望、利好利空、策略依据，全部按原始证据显示'))),
   h('p',{class:'fy-muted'},'原始行情日 '+(digest.marketDay||'待核验')+
    ' · 样本 '+(digest.total||'尚无')+' 只（仅首页候选，不是全市场）'+
    (digest.truncated?' · 仅统计服务端前200条':'') ),
   h('div',{class:'fy-grid four'},
    decisionStat('买入研究标签',digest.total?number(digest.counts.buy):'—','需同源原时点及真实服务端核验'),
    decisionStat('仅供观察',digest.total?number(digest.counts.watch):'—','现有证据只支持观察'),
    decisionStat('卖出研究标签',digest.total?number(digest.counts.sell):'—','服务端声明不等于交易认证')),
   digest.items.length?h('div',{class:'fy-stack'},
    digest.items.map(item=>h('article',{class:'fy-item','data-code':item.code},
     h('div',{class:'fy-inline'},
      button(item.name+' '+item.code,()=>ctx.selectStock(item.code,rowsFrom(state.dashboard?.rows).find(row=>row.code===item.code)),'quiet'),
      h('span',{class:'fy-tag'},item.label),
      item.score!==null?h('small',{class:'fy-muted'},'服务端原评分 '+format(item.score,1)):null),
     h('p',{class:'fy-muted'},'日期 '+(item.day||'未知')+' · '+item.quoteSource+
      ' · '+item.quoteStatus+' · '+(item.quoteAt?new Date(item.quoteAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}):'报价时间未知')),
     h('p',{},'利好线索：'+(item.positives.join('；')||'未取得可核验利好证据')),
     h('p',{},'利空 / 风险：'+item.risks.join('；')),
     h('p',{class:'fy-muted'},'策略依据：'+(item.signals.join('；')||'尚未返回逐条命中条件'))))):
    empty('暂无逐股决策证据','缺失数据不意味着无风险，也不能据此买入或卖出。'),
   h('p',{class:'fy-terminal-hint'},digest.note),
   moduleButton('查看完整策略研究','lab','desk',ctx));
  updateReadout(panelsHost,renderPanels(state,summary,referenceDay,ctx,!!home));
  paintReview(summary);
  const picks=selectResearchPicks(state);
  if(home){
   candidateSlot.update(picks.items.length>0,'当期无符合条件的标的');
   home.paint(state,picks,hasAccount,hasPositions?paper.positions.length:null);
  }
  candidateHead.hidden=!picks.items.length;
  updateReadout(candidatePreview,researchPickPanel(picks,ctx));
  if(home)updateReadout(cockpitHost,renderCockpitCenters(ctx,{
   state,summary,coverage,digest,picks,role:ctx.role,marketDay,referenceDay
  }));
 }
 ctx.onState?.(paint);paint();
 return view;
}

/** The first reference image is a dedicated review screen, not a second application. */
function renderReviewWorkspace(ctx) {
 const view=renderTerminalOverview(ctx,{reviewOnly:true});
 const title=view.querySelector('.fy-terminal-title'),status=view.querySelector('.fy-terminal-provenance');
 const stats=view.querySelector('.fy-terminal-stats'),panels=view.querySelector('.fy-terminal-context');
 const details=view.querySelector('.fy-terminal-review'),quick=view.querySelector('.fy-terminal-quick');
 const preview=details.querySelector('.fy-reference-home-details');
 preview.replaceWith(preview.querySelector('.fy-terminal-review-list'));
 title.querySelector('.fy-terminal-eyebrow').textContent='绯曜 FAYO / DAILY REVIEW';
 title.querySelector('h1').textContent='复盘资料与研究入口';
 title.querySelector('.fy-terminal-actions').replaceChildren(
  moduleButton('查看完整原始报告','pulse','review-details',ctx),
  moduleButton('AI策略研究','lab','strategies',ctx),
  button('刷新复盘',()=>ctx.refresh(),'primary'));
 details.querySelector('h2').textContent='每日复盘 · 涨停形态与归因';
 const reviewAction=details.querySelector('.fy-terminal-review-head .fy-button');
 if(reviewAction)reviewAction.replaceWith(moduleButton('查看完整原始复盘','pulse','review-details',ctx));
 const summary=summarizeReview(ctx.state?.review),coverage=reviewCoverage(ctx.state?.review);
 updateStats(stats,referenceReviewStats(ctx.state?.review,summary,coverage.source));
 const footer=h('div',{class:'fy-reference-review-footer'},[
  ['选股核心','opportunities','ranked','spark','候选与命中条件'],['涨停预选','opportunities','ztpre','pulse','涨停前形态'],
  ['板次日接力','opportunities','relay-first','spark','首板与连板机会'],['趋势票池','opportunities','trend','pulse','趋势跟踪'],
  ['盘中异动','opportunities','movement','pulse','量价变化与来源'],['风险控制','assets','risk','settings','账户风险边界']
 ].map(([label,v,sub,key,detail])=>h('button',{class:'fy-reference-mini-module',type:'button',onClick:()=>ctx.navigate(v,sub)},
  h('span',{class:'fy-reference-panel-icon'},icon(key)),h('span',{},h('strong',{},label),h('small',{},detail)),h('span',{'aria-hidden':'true'},'›'))));
 view.replaceChildren(title,status,stats,panels,details,footer,quick);
 return view;
}

export function renderReferenceReview(ctx) {
 if(ctx?.role!=='edit'||ctx.signal?.aborted)return ownerLocked();
 const more=h('details',{class:'fy-details fy-close-more'},h('summary',{},'更多复盘资料与研究入口'));
 more.addEventListener('toggle',()=>{
  if(more.open&&more.childElementCount===1&&ctx.role==='edit'&&!ctx.signal?.aborted)more.append(renderReviewWorkspace(ctx));
 });
 const review=renderCloseReview(ctx,more);
 ctx.onState?.(()=>{if(ctx.role!=='edit')review.replaceChildren(ownerLocked());});
 return review;
}
