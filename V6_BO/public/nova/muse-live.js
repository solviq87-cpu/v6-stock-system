import {strategyHistory} from './strategy-match-history.mjs';
import {isRuntime,previousSuccess} from './learning-readout.mjs';
import {backupPublicationBreakdown} from './market-batch-timing.mjs';
import {exchangeTurnoverSummary,exchangeTurnoverPanel} from './exchange-turnover.mjs';
import {issuerNote,stockResearchLines} from './news-risk-receipt.mjs';
import {validWatchList} from './account-write.mjs';
import {focusReceipt,comparisonReceipt} from './focus-receipt.mjs';
// Isolated read-only entry. Frozen layout and chart renderer from #1146 fd1d898.
// Never import the prototype's generated quotes, positions, timers or signals.
import {firstRadarOrigin,scanReadout,publicationProgress} from './radar-receipt-view.mjs';
import {createExpiryRepaint} from './ui.js';
import {groupRoles} from './stock-roles.js';
import {projectCardPrices,projectForwardTracking,requirePoolReady,firstSealTime,limitReasonEvidence,reviewSupplier} from './market-evidence.js';
import {createSnapshotPoller,SNAPSHOT_POLL_MS,SNAPSHOT_POLL_CLOSED_MS,assertAuthoritySnapshot,createClient,createWorkspaceReader} from './client.js';
import {poolExpiry,shortlineScope,poolReportedCount,poolMatchFirst,poolMatchAppend,poolMatchUrl,independentCardQuote,independentCardBaseQuote,forwardObservationPanel,marketOverviewCards,nextPlanCards,closingWatch,closingWatchPanel,fastMovesPanel,renderPulse,renderMarket,POOLS,poolStateResult,reviewDate,rowsFrom,closedPoolArchiveState,emptyPoolOutcome,systemPicks} from './market.js';
const {api}=createClient({onUnauthorized:()=>{retireNavigation();document.body.replaceChildren();location.replace('/nova/index.html')}});
const main=$('#main'), num=(n,u='')=>Number.isFinite(n)?n.toLocaleString('zh-CN',{maximumFractionDigits:4})+u:'未知';
const stamp=t=>Number.isSafeInteger(t)&&t>0&&t<=8e15?new Date(t+28800000).toISOString().slice(0,19).replace('T',' '):'时点未知';
const text=x=>esc(x??'未知'),valid=c=>typeof c==='string'&&/^\d{6}$/.test(c);
const catalog=[
["C01", "刷新与时点状态胶囊", "交易日、行情时点、收件时间分列，切后台再返回不能刷新旧时点", "全局指挥/刷新栏详情"],
["C02", "市场脉冲", "同一批次核对两端指数、涨跌家数、样本范围和更新时间，缺数保留未判定", "市场分析"],
["C03", "机会池（七池）", "七池分别核日期、状态、分母、分页与去重。锁页、未发布、快照和零命中可区分", "智能选股/22池目录"],
["C04", "竞价复盘", "同代码与竞价日核对冻结信号、日线字段和下个交易日，缺档显示原因", "复盘13/竞价复盘"],
["C05", "全局搜索", "保留六位代码前导零，快速连搜只显示最后一次的结果", "顶栏搜索"],
["C06", "个股详情", "日线与标注按所选日期对齐。无成交量或资金流保持未知，只读不展示私有成交", "个股深度"],
["C07", "自动推送偏好与实发", "按通道和规则展示实际范围，配置版本冲突须重读，未经确认不得外发", "消息飞书/偏好"],
["C08", "持仓资产簿", "持仓申报与其他账户分开。资本、仓位与缺价状态一致，修改受权限与回读保护", "持仓风险"],
["C09", "风控巡检", "静音按 muted 布尔值回读，风险证据缺失时不报安全，巡检与通知分别核对", "持仓风险/巡检"],
["C10", "模拟盘", "按独立模拟账户及原始交易日核委托、成交和拒绝。杜绝切换后显示上一账户结果", "持仓风险/模拟盘"],
["C11", "推送记录与回执", "以 log 和单条真实回执为准。受理、拒绝、超时、未知与终端确认分列", "消息飞书/记录详情"],
["C12", "检测中心", "采集退避、行情覆盖、归档状态及上次成功时点与原始应答一致", "数字孪生/高级管理检测"],
["C13", "身份与访问", "退出或失效时立即清除受保护状态，旧请求返回不得恢复旧身份数据", "设置/账户安全"],
["C14", "口令安全（修改密码）", "校验原操作步骤和权限，未完成验证前不得提示修改成功。使用隔离身份", "设置/账户安全表单"],
["C15", "设备授权与管理", "授权、整理及撤销均需二次确认，核对目标唯一性、返回计数并回读", "设置/设备授权"],
["C16", "找回手机", "校验绑定状态与脱敏展示。隔离验证取消、过期和错码，禁止实发", "设置/手机改绑(原系统表单缺失已补设计)"],
["C17", "板块主线与指数", "板块日期只传一次，与成分生效范围、个股、指数交易日匹配", "市场分析"],
["C18", "ETF 及大资金", "资金金额和比例带单位、来源、时钟，不能把估计值当作成交记录", "量化研究"],
["C19", "政策事件与新闻公告", "区分发布时间与可知时间，撤回、失效、缺源时不得生成确定判断", "量化研究"],
["C20", "策略竞争", "按策略版本和样本量展示竞争结果，未校准分值不称为胜率", "量化研究/六大策略"],
["C21", "AI 研究与因子", "当前模型、样本外验证、缺失因子与未启用功能分别列示", "量化研究"],
["C22", "历史回测", "核对任务身份和结果归属，查询取消不能显示已停止后台作业", "量化研究/回测"],
["C23", "复盘进化与学习", "按原交易日和 days 键核对五期限，未到期、无法估值与已观察零变化分列", "复盘/量化研究"],
["C24", "研究档案", "指定工作台 mode 后再读，标明原件、来源与不可用原因", "量化研究"],
["C25", "通知路由与通道", "仅核验本人私密通道和绑定状态。失败或超时不转发、不重复发送", "消息飞书/路由"],
["C26", "数据采集与研究证据", "股票代码与 provider 同时提供。区分已有档案读取和主动采集、导入，核实影响", "量化研究/高级管理"],
["C27", "权威账本", "以各自权威账本为准，模拟、申报和正式账户不可拼接或互写", "模拟盘/账本"],
["C28", "风险证据导入", "导入校验、拒绝和重复提交给出实际结果，未接入能力不生成成功提示", "量化研究/导入"],
["C29", "36 规则", "各规则观察记录与正式选股分列，未运行、无证据和零命中分列", "量化研究"],
["C30", "自适应与完整实验", "验证任务、进度、失败和完成时点，关闭页面不等于终止后台任务", "量化研究/实验"],
["C31", "缓存磁盘实验", "区分扫描、缓存及持久化，写入须确认并回读，失败保留原状态", "高级管理"],
["C32", "模型运行与容量检测", "资源不足时展示拒绝原因和上次成功，实验可用性与生产就绪分列", "高级管理"],
["C33", "系统就绪与版本", "页面版本、服务运行版本、部署提交独立显示。未知版本不能标为已更新", "数字孪生/高级管理"],
["C34", "受控源码", "核对授权显示与受限状态，不抓取受控源码作为页面示例，不在附件保留内容", "高级管理(权限提示)"],
["C35", "发布收件箱", "本阶段只对照权限与流程，不入发布队列或触发命令。正式部署仅限 WorkBuddy", "高级管理"],
["C36", "外观与本机偏好", "只核本机偏好与不同屏幕适配，保留定版设计，不声称云端同步", "设置"],
["C37", "决策中心与每日选股复盘", "按决策、批次和版本追踪入选、拒绝、待回验及实际到账结果，保留分母", "指挥/复盘"],
["C38", "机会雷达与异动盯盘", "雷达接收与异动订阅区分。目标身份、启用状态和支持的触发条件必须可回读", "Radar"],
["C39", "投资助手", "只读预览与配置保存分开。历史不可用或分页变化时不显示空历史与送达", "量化研究/助手"],
["C40", "证据工作台与深度研究", "提供代码、日期和实际模式，区分长任务超时和查无证据，确认回包归属后展示", "量化研究/工作台"]
];
let state={},request=0,query=0,chartTurn=0,series=null,current='',selectedPool='limits',origin=null;
let fastMoveFrame=null;
const fastMovePanels=new WeakMap();
const periods={day:'日',month:'月',year:'年'};
Object.assign(window,{navStack:[],kZoom:0,kPeriod:'day',kMAoff:{},go,goBack,openSearch,closeSearch,renderSearch,
 clearSearch(){ $('#searchInput').value='';renderSearch('') },
 openSheet(s){$('#sheet').innerHTML=s;$('#mask').classList.add('show')},
 closeSheet(){$('#mask').classList.remove('show')},
 genSeries:()=>series,stockQuote:()=>({date:series.dates.at(-1),perName:periods[kPeriod],arrow:''}),
 redrawKlines:draw,openStock,selectPool,loadChart:period=>loadChart(period)});
$('#navToggle').onclick=()=>matchMedia('(max-width:820px)').matches?bottomGo('more'):document.body.classList.toggle('nav-collapsed');
$('#mask').onclick=e=>{if(e.target===$('#mask'))closeSheet()};
function closeSearch(){query++;$('#searchOverlay').classList.remove('show')}
function openSearch(){$('#searchOverlay').classList.add('show');$('#searchInput').focus();renderSearch($('#searchInput').value)}
function link(r,context){return valid(r.code)?'<button class="btn text stock-link" '+(context==='comparison'?'data-extra':'data-code')+'="'+r.code+'" data-review="'+(context==='review'?'yes':context==='pool'?'pool':context==='comparison'?'comparison':'no')+'" onclick="openStock(this.dataset.code||this.dataset.extra,this.dataset.review)">'+text(r.name)+' · '+r.code+'</button>':''}
// Repaint the original observation in place, including after a hidden tab wakes.
const quoteExpiry=createExpiryRepaint({repaint:refreshQuoteLabels});
function refreshQuoteLabels(){
 const deadlines=[],now=Date.now();
 for(const node of document.querySelectorAll('[data-observation-expiry]')){
  const end=Number(node.dataset.observationExpiry);
  if(now>=end||now<end-15001){
   node.textContent='暂无有效报价';node.removeAttribute('data-observation-expiry');
  }else deadlines.push(end);
 }
 for(const node of document.querySelectorAll('[data-base-expiry]')){
  const end=Number(node.dataset.baseExpiry);
  if(now>=end||now<Number(node.dataset.baseOrigin)){
   node.textContent='基础窗口已结束 · 仅保留原记录';node.removeAttribute('data-base-expiry');
  }else deadlines.push(end);
 }
 for(const node of document.querySelectorAll('[data-minute-speed-expiry]')){
  const end=Number(node.dataset.minuteSpeedExpiry);
  if(now>=end||now<end-15001){
   node.textContent='历史观察 · 非实时';node.removeAttribute('data-minute-speed-expiry');
  }else deadlines.push(end);
 }
 for(const node of document.querySelectorAll('[data-native-speed-expiry]')){
  const end=Number(node.dataset.nativeSpeedExpiry);
  if(now>=end||now<Number(node.dataset.nativeSpeedOrigin)){
   node.hidden=true;node.removeAttribute('data-native-speed-expiry');
   const panel=node.closest('[data-native-speed-panel]');
   if(panel&&!panel.querySelector('[data-native-speed-expiry]'))panel.hidden=true;
  }else deadlines.push(end);
 }
 quoteExpiry.watch(deadlines);
}
function observationStatus(q,disputed){
 if(disputed||q?.quoteStatus==='conflict'||q?.sourceConflict||q?.quoteSourceConflict)return '待核对 · 来源冲突，暂无有效报价';
 const now=Date.now();
 if(Number.isSafeInteger(q?.baseUntil)&&Number.isSafeInteger(q.quoteAt)&&Number.isSafeInteger(q.receivedAt)&&
    q.baseUntil>=now&&q.baseUntil-q.quoteAt<=600000&&q.receivedAt>=q.quoteAt&&q.receivedAt<=now&&
    q.tradeDate===stamp(now).slice(0,10)&&q.tradeDate===stamp(q.quoteAt).slice(0,10)&&q.price>0&&Number.isFinite(q.price)&&
    q.canTrade===false&&q.canNotify===false)
   return '<span data-base-expiry="'+(q.baseUntil+1)+'" data-base-origin="'+q.receivedAt+'">10 分钟基础观察 · 即时判断须定向复取</span>';
 if(q?.quoteStatus==='stale'&&q.missingReason==='stale-original-time')return '暂无有效报价 · 已超出实时有效期';
 if(q?.quoteStatus==='unknown'&&q.missingReason==='observation-only-source')return '暂无有效报价 · 原始记录仅供观察';
 if(q?.quoteStatus!=='recent-unverified'||q.missingReason||!Number.isSafeInteger(q.quoteAt)||
    !Number.isSafeInteger(q.receivedAt)||q.receivedAt<q.quoteAt||q.receivedAt>now||
    q.quoteAt<=0||now-q.quoteAt>15000||q.tradeDate!==stamp(q.quoteAt).slice(0,10)||
    q.tradeDate!==stamp(now).slice(0,10)||!Number.isFinite(q.price)||q.price<=0)return '暂无有效报价';
 return '<span data-observation-expiry="'+(q.quoteAt+15001)+'">未独立核验</span>';
}
function searchObservation(row){
 const q=row.currentQuote;
 if(!q||q.code!==row.code)return '暂无有效报价 · 缺同股记录';
 const conflict=q.quoteStatus==='conflict'||q.sourceConflict||q.quoteSourceConflict||
  (Number.isFinite(row.price)&&Number.isFinite(q.price)&&row.price!==q.price);
 const value=conflict?'':num(q.price,' 元')+' · '+num(q.pct,'%')+' · ';
 return value+observationStatus(q,conflict)+'<br>原时点观察 · '+text(q.quoteSource)+' · '+stamp(q.quoteAt)+' · '+text(q.priceBasis)+' · 接收 '+stamp(q.receivedAt)+
  (q.quoteRecordId?'<br><small style="overflow-wrap:anywhere">报价编号 '+text(q.quoteRecordId)+'</small>':'');
}
async function renderSearch(value){
 const id=++query,box=$('#searchResults'),q=value.trim();
 box.textContent=q?'查询中…':'输入名称或六位代码，查看行情与证据';
 if(!q){box.innerHTML=directory();return;}
 const cards=directory(q);box.innerHTML=cards;
 if(/^c[0-9]{0,2}$/i.test(q))return;
 await new Promise(r=>setTimeout(r,240));if(id!==query)return;
 try{
  const data=await api('/api/search?q='+encodeURIComponent(q));
  if(id!==query)return;
  const items=Array.isArray(data.items)?data.items:[];
  box.innerHTML=cards+(items.length?items.map(r=>'<div class="kv">'+link(r)+'<span>'+searchObservation(r)+'</span></div>').join('')
   :'<p>当前行情名册未匹配，请核对代码或名称</p>');
  refreshQuoteLabels();
 }catch{if(id===query)box.textContent='搜索失败，请检查网络后重试'}
}
function directory(filter=''){
 const rows=catalog.filter(row=>row.join(' ').toLowerCase().includes(filter.toLowerCase()));
 return rows.map(([id,name])=>'<button class="navitem" data-card="'+id+'" onclick="inspectCard(this.dataset.card)">'+id+' · '+text(name)+'</button>').join('');
}
// Mounted under the isolated entry only. The session transport and server
// enforce identity; this projection additionally rejects all writes.
const views={
 C02:'pulse/market-overview',C04:'market/auction-review',C07:'settings/preferences',C08:'assets/holdings',C09:'assets/risk',
 C10:'assets/paper',C11:'inbox/push',C13:'identity',C14:'settings/security',C15:'settings/devices',
 C16:'settings/security',C17:'market/sectors',C18:'pulse/etf',C19:'pulse/events',C20:'scores',
 C21:'lab/strategies',C22:'lab/backtest',C23:'lab/learning',C24:'lab/records',C25:'settings/channels',
 C26:'lab/sources',C27:'assets/ledger',C28:'assets/authority',C29:'lab/strategies',C30:'lab/experiments',
 C31:'lab/backtest',C32:'lab/models',C33:'identity',C34:'settings/source',C35:'settings/release',C36:'theme',
 C37:'market/review',C38:'receiver',C39:'inbox/assistant',C40:'lab/evidence'
};
const modules={
 market:['C02','C17','C18','C19','C04'],strategy:['C20','C21','C22','C29','C30'],
 position:['C08','C09','C10','C27','C28'],review:['C37','C04','C23','C24','C40'],
 notify:['C07','C11','C25','C39'],settings:['C36','C13','C14','C15','C16','C34','C35'],
 radar:['C38'],twin:['C33','C26','C31','C32']
};
let moduleId=null,moduleFlight=null,selectionFlight=null;
function visitModule(id){
 const dest=Object.keys(modules).find(c=>modules[c].includes(id));
 if(!dest)return;
 go(dest,false,()=>{moduleId=id});
}
function theme(){
 document.body.classList.toggle('light');
 try{localStorage.setItem('fayo.muse.theme',document.body.classList.contains('light')?'light':'dark')}catch{toast('当前浏览器无法保存偏好')}
}
try{document.body.classList.toggle('light',localStorage.getItem('fayo.muse.theme')==='light')}catch{}
Object.assign(window,{visitModule,theme});
function panelMarkup(){
 const ids=modules[cur];
 if(!ids)return '';
 const id=ids.includes(moduleId)?moduleId:ids[0];
 const tabs=ids.map(k=>'<button data-work="'+k+'" class="btn sm '+(id===k?'':'ghost')+'" onclick="visitModule(this.dataset.work)">'+k+' '+text(catalog.find(row=>row[0]===k)[1])+'</button>').join(' ');
 return card('工作区','沿用原权限 · 只读联调','<div class="acts">'+tabs+'</div><div id="nativeView" data-id="'+id+'"></div>','span12');
}
function datedBreadth(listing){
 const q=listing?.quotes;
 if(!dateOf(listing?.day)||!q||![q.rising,q.falling,q.flat,q.changeUnknown,q.dated,listing.listed].every(v=>Number.isSafeInteger(v)&&v>=0))return '';
 const denominator=q.rising+q.falling+q.flat;
 if(!denominator||denominator+q.changeUnknown!==q.dated||q.dated>listing.listed)return '';
 const pct=(100*q.rising/denominator).toFixed(2);
 return '<details data-breadth-sample><summary>同日样本上涨占比 '+pct+'% · '+text(listing.day)+'</summary>'+
  '<p>按 C02 同一名册快照计算，涨 ÷（涨 + 跌 + 平）。零成交及无法判断的记录不入分母。仅供查档，不回填实时市场宽度评分。</p>'+
  kv([['上涨',num(q.rising)],['下跌',num(q.falling)],['平盘',num(q.flat)],['可判',num(denominator)],['同日未判',num(q.changeUnknown)],['名册',num(listing.listed)],['采集结束',stamp(q.batchAt)],['计算时点',stamp(q.evaluatedAt)]])+
  '<p style="overflow-wrap:anywhere">来源 /api/state · exchangeListing.quotes · 名册摘要 '+text(listing.sha256)+'</p></details>';
}
function strategyView(d,listing){
 const labels={breadthScore:'市场宽度',indexTrendScore:'指数趋势',marketVolumeScore:'市场成交量',sentimentScore:'情绪',volatilityScore:'波动',riskScore:'风险'};
 const metrics=Object.entries(labels).map(([key,name])=>[name,num(d.market?.[key])]);
 const missing=Object.keys(labels).filter(k=>!Number.isFinite(d.market?.[k]));
 const rows=Array.isArray(d.items)?d.items:[];
 return '<h3>策略竞争</h3><p class="hint">'+text(d.evidence?.source)+' · 原始时点 '+stamp(d.evidence?.sourceAt)+' · 计算 '+stamp(d.updatedAt)+'</p>'+
 kv(metrics)+datedBreadth(listing)+'<p>候选记录 '+num(d.evidence?.candidateRows)+' · '+(missing.length?'缺少'+missing.map(k=>labels[k]).join('、')+'，不进行排名。':text(d.error||'按原策略截面展示'))+'</p>'+
 '<p>原池 '+num(d.evidence?.sourceRows)+' 行 · 最多取前 '+num(d.evidence?.sampleLimit)+' 行评分，展示前 '+num(d.evidence?.displayLimit)+' 行。分值不是胜率，来源时点未核实不得用于交易或通知。</p>'+
 (missing.length||!d.ok?'':rows.length?rows.map(strategyRow).join(''):'<p>没有可展示的候选记录，无法判定命中数。</p>');
}
function strategyRow(r){
 const rules=Array.isArray(r.rulesByStrategy)?r.rulesByStrategy:[];
 const decision=value=>value===true?'通过':value===false?'未通过':'未知';
 const observation={'negative-weight-match':'负权命中','condition-not-met':'未满足','input-unavailable':'缺少输入'};
 return '<details><summary>'+text(r.code)+' '+text(r.name)+' · 综合分 '+num(r.finalScore)+'</summary>'+
  '<p>研究判定 '+decision(r.pass)+' · 风控拦截 '+(r.blocked===true?'是':r.blocked===false?'否':'未知')+' · 风险扣分 '+num(r.riskPenalty)+'</p>'+
  '<p style="overflow-wrap:anywhere">策略版本 '+text(r.strategyVersion)+' · 配置摘要 '+text(r.strategyConfigHash)+' · '+text(r.aggregationStatus)+'</p>'+
  (rules.length?rules.map(q=>'<details><summary>'+text(q.name)+' · '+(q.valid===false?'配置无效':decision(q.pass))+'</summary>'+
   '<p>规则分 '+num(q.score)+' · 门槛 '+num(q.minScore)+' · 权重 '+num(q.weight)+' · 环境倍数 '+num(q.multiplier)+' · 调整分 '+num(q.adjusted)+'</p>'+
   (Array.isArray(q.hits)?q.hits:[]).map(h=>'<p>命中 '+text(h.label)+' · '+text(h.id)+' · 权重 '+num(h.weight)+'</p>').join('')+
   (Array.isArray(q.counterEvidence)?q.counterEvidence:[]).map(h=>'<p>'+text(observation[h.status]||'待核对')+' · '+text(h.label)+' · '+text(h.field)+' · 观测 '+num(h.observedValue)+'</p>').join('')+'</details>').join(''):'<p>缺逐策略判据</p>')+'</details>';
}
async function diagnostics(host,signal){
 try{
  const d=await api('/api/diag',{signal}).catch(e=>{
   if(e.status===200&&e.body?.ok===false&&e.body?.financial?.error)return e.body;
   throw e;
  });
  if(signal.aborted)return;
  const sources=d.backoff?.marketRequests;
  if(!Array.isArray(sources))throw Error('缺少来源状态');
  const readout=blocks=>blocks.map(block=>
   block.rows?kv(block.rows):block.title?'<h4>'+text(block.title)+'</h4>':'<p>'+text(block.message)+'</p>').join('');
  const breaker=c=>!c?'未知':c.probing?'正在试读':c.resumeAt==null?'未熔断':
   !Number.isSafeInteger(d.at)?'时点未知':d.at<c.resumeAt?'暂停请求':'等待下一次普通请求试读';
  const f=d.financial,delivered=d.notificationArchive?.receiverDeliveryCertified;
  const generated=d.ts==null||d.at==null?'生成时点缺失':
   Number.isSafeInteger(d.at)&&d.at>0&&d.at<=8e15&&new Date(d.at).toISOString()===d.ts?
    d.ts:'生成时点不一致，待核对';
  const finance=!f?'暂无财报档案':f.error?'源或档案读取失败':f.stale?'已过期 · 仅留档':!f.receivedAt?'收件时点未知':'仅供查档';
  host.innerHTML='<h3>诊断快照</h3><div id="diagEvidence">'+kv([
   ['自检',d.ok===true?'正常':'部分异常'],['生成时间（UTC）',text(generated)],
   ['终端送达认证',delivered===false?'未认证':delivered===true?'有认证记录，逐笔另核':'未知'],
   ['财报档案',finance],['财报来源',f?.source==='eastmoney'?'东方财富':'未知'],
   ['报告期',text(f?.season)],['来源更新',text(f?.updated)],['财报收件',stamp(f?.receivedAt)],
   ['本页财报记录',num(f?.total)]])+'<p>财报仅统计来源当页。诊断生成时间不代表财报更新或消息实收。</p></div>'+
   readout(comparisonReceipt(d))+
   '<h3>行情请求与排队</h3><p class="hint">'+stamp(d.at)+' · 本进程启动以来的传输统计。熔断暂停结束后仅用下一次普通请求试读，仍须遵守来源冷却。传输恢复不能证明行情有效。</p>'+
   kv([['全市场分页与日线补采轮次',num(d.backoff?.batchWork?.started)],['尚未结束',num(d.backoff?.batchWork?.active)],
    ['受限后等待收尾',num(d.backoff?.batchWork?.draining)],['因受限停止派发',num(d.backoff?.batchWork?.restricted)],
    ['日线批内重复代码',num(d.backoff?.batchWork?.historyDuplicates)],['共用在途请求次数',num(d.backoff?.logicalInflight?.reused)]])+
   '<p>轮次仅统计进入并发池的批次，排除首页预探和串行补漏。活动与受限状态也仅统计并发阶段。共用次数按本进程全部合并调用统计，不等于节省的网络请求数。</p>'+
   sources.map(s=>'<details><summary>'+text(s.provider)+' · 排队 '+num(s.queued)+' · 冷却 '+num(s.cooldownLeftMs,' 毫秒')+
     (s.sharedStartWaitMs>0?' · 共享限频等待 '+num(s.sharedStartWaitMs,' 毫秒'):'')+'</summary>'+
    kv([['运行中',num(s.active)],['最近发起',stamp(s.lastStartAt)],['HTTP 403',num(s.responses403)],['HTTP 429',num(s.responses429)],['累计提交',num(s.measurement?.submitted)],['累计入队',num(s.measurement?.queued)],['调度',num(s.measurement?.dispatched)],
     ['队满或等待超时',num(s.measurement?.queueRejected)],['来源受限拦截',num(s.measurement?.cooldownRejected)],['治理状态异常拦截',num(s.measurement?.stateRejected)],['启动前拒绝',num(s.measurement?.rejectedBeforeStart)],['启动后拒绝',num(s.measurement?.rejectedAfterStart)],
     ['近期传输样本（最多128）',num(s.measurement?.recent?.count)],['传输任务完成率',num(s.measurement?.recent?.completionPct,'%')],
     ['供应商整体熔断',breaker(s.measurement?.circuit)],['连续故障阈值',num(s.measurement?.circuit?.failureLimit,' 次')],
     ['供应商整体连续失败最近一次 HTTP 状态',Number.isInteger(s.measurement?.circuit?.lastFailureStatus)?String(s.measurement.circuit.lastFailureStatus):'未记录'],
     ['整体熔断暂停时长',num(s.measurement?.circuit?.recoveryDelay,' 毫秒')],['供应商整体熔断次数',num(s.measurement?.circuit?.openings)],
     ['整体熔断拦截次数',num(s.measurement?.circuit?.refused)],['整体熔断恢复次数',num(s.measurement?.circuit?.recoveries)],
     ['整体允许试读时点',s.measurement?.circuit?.resumeAt===null?'未安排':stamp(s.measurement?.circuit?.resumeAt)],
     ['连续传输任务失败',num(s.measurement?.recent?.consecutiveFailures)],['提交至发起 P95',num(s.measurement?.recent?.queueP95Ms,' 毫秒')],
     ['发起至结束 P95',num(s.measurement?.recent?.transportP95Ms,' 毫秒')]])+readout(focusReceipt(d,s.provider))+'</details>').join('')+
    '<h3>日线检查</h3>'+kv([['丢弃',num(d.dayGuard?.dropped)],['复权不一致',num(d.dayGuard?.adjMismatch)],['未核实',num(d.dayGuard?.unverified)],['无快照',num(d.dayGuard?.noSnap)],
     ['重建',num(d.dayGuard?.rebuilt)],['补入日线',num(d.dayGuard?.appended)],
     ['最近修正或丢弃',Number.isSafeInteger(d.dayGuard?.lastAt)&&d.dayGuard.lastAt>0&&d.dayGuard.lastAt<=d.at?stamp(d.dayGuard.lastAt):'未记录']]);
 }catch(e){if(!signal.aborted)host.textContent='诊断未取得 · '+e.message}
}
async function identityPanel(host,signal,id){
 const label=key=>document.querySelector('meta[name="'+key+'"]')?.content;
 const status=await api('/api/lock/status',{signal});
 if(signal.aborted)return;
 if(status.role!=='edit'||status.role!==state.sessionRole||status.local!==false||status.hasPassword!==true)throw Error('会话身份已变化，请重新载入');
 host.innerHTML=kv([['当前会话','所有者（本页限制写入）'],
  ['状态结构版本',num(state.snapshotSchemaVersion)],['服务端日期（北京）',text(state.marketClock.day)],
  ['下一开市',stamp(state.marketClock.nextOpenAt)],['页面版本',text(label('application-version'))],
  ['服务端版本',text(status.appVer)]]);
 if(id!=='C33')return;
 // 部署提交只读既有 /api/lock/status.installedSource（编辑身份才返回，
 // 启动时安装清单声明）；长期采样/验收记录无后端接口，标后端阻塞不假绿。
 const src=typeof status.installedSource==='string'&&/^(?!0{40}$)[a-f0-9]{40}$/.test(status.installedSource)
  ?status.installedSource:null;
 host.insertAdjacentHTML('beforeend',kv([
  ['长期采样','暂无长期采样记录，未取得不判通过']]));
}
const readWorkspace=createWorkspaceReader(api);
function openRadarStock(code,row){
 const first=firstRadarOrigin(row,dateOf(row?.radarDay||row?.poolDay),Date.now());
 if(!first||first.code!==code){toast('缺少唯一可核对的首次雷达信号，请展开各来源依据');return}
 openStock(code,first);
}
async function receiverStatus(host,ctx){
 const flag=value=>value===true?'开启':value===false?'关闭':'未知';
 const radar=ctx.state.opportunityRadar;
 const r=radar?.receiver,p=r?.preferences;
 host.innerHTML='<h3>雷达接收设置</h3>'+kv([['当前身份',ctx.canEdit?'所有者':'身份待核验'],['状态',r?.status==='available'?'可读取':text(r?.status)],
  ['设置版本',num(r?.revision)],['关注记录',Array.isArray(r?.focus)?num(r.focus.length):'未知'],
  ['页面提示',flag(p?.popup)],['声音',flag(p?.sound)],['最低优先级',num(p?.minimumPriority)]])+
  '<p>读取当前快照的接收偏好，不能证明设备已收到通知。</p><h3>异动盯盘条件</h3>';
 const moves=document.createElement('details');
 moves.id='moveOrigins';
 moves.innerHTML='<summary>重点股涨速与原始异动来源</summary>'+
  '<p>重点股定向采集目标为 5–10 秒，计划按 5 秒调度。达标须核对实际采集间隔和来源更新时间，尚缺盘中连续采样证据。实时判断、风控、信号与通知采用 15 秒报价时效门槛。</p>'+
  '<p>原始盘口异动、板块异动均未取得可核实的事件回执。无法确认事件数量，本地涨速不计入原始事件。</p>';
 const panel=document.createElement('div');
 panel.id='radarFastMoves';
 moves.append(panel);
 fastMovePanels.set(panel,ctx);
 host.prepend(moves);
 renderFastMoveEvidence(panel,fastMoveFrame??ctx.state);
 refreshQuoteLabels();
 const history=document.createElement('div');history.id='radarHistory';
 host.prepend(history);
 import('./opportunity-radar.js').then(({opportunityRadarPanel})=>{
  if(ctx.signal.aborted)return;
  history.append(opportunityRadarPanel({...ctx,
   navigate:(view,sub)=>view==='opportunities'&&sub==='intraday'?selectPool('intraday'):ctx.navigate(view,sub),
   selectStock:openRadarStock
   },{preview:true,expandEvidence:true}));
 }).catch(()=>{if(!ctx.signal.aborted)history.textContent='雷达历史工作区加载失败，请重新进入。'});
 const check=document.createElement('button'),readout=document.createElement('div');
 check.id='receiverRead';check.className='btn ghost';check.textContent='核对接收配置与关注代码';
 readout.id='receiverResult';readout.setAttribute('role','status');
 host.lastElementChild.before(check,readout);
 check.onclick=async()=>{
  check.disabled=true;readout.textContent='核对当前身份的接收设置…';
  try{
   const reply=await ctx.api('/api/opportunity-radar/receiver');
   if(ctx.signal.aborted)return;
   const latest=reply.result?.receiver;
   if(!latest||latest.status!=='available'||!Number.isSafeInteger(latest.revision)||!Array.isArray(latest.focus)||!latest.focus.every(valid))
    throw Error('接收设置或关注代码未就绪');
   readout.innerHTML=kv([['来源','/api/opportunity-radar/receiver'],['读取时点',stamp(reply.result.asOf)],['当前版本',num(latest.revision)],
    ['最低优先级',num(latest.preferences?.minimumPriority)],['关注数量',num(latest.focus.length)]])+
    '<p>'+(r?.revision===latest.revision?'版本相同，未发送通知。':'版本不同或快照缺失，请刷新后复核。')+'</p>'+
    latest.focus.map(code=>'<button class="btn text" data-focus="'+code+'" onclick="openStock(this.dataset.focus)">'+code+'</button>').join('');
  }catch(e){if(!ctx.signal.aborted)readout.textContent='接收设置待核对 · '+e.message}
  finally{check.disabled=false}
 };
 return watchReadout(host,ctx);
}
async function watchReadout(host,ctx){
 const watch=document.createElement('div');watch.id='watchReadout';host.append(watch);
 if(!ctx.canEdit){watch.textContent='条件与自选需核验所有者身份。';return}
 watch.textContent='读取盯盘记录…';
 try{
  const data=await ctx.api('/api/fast-stock-moves/watch');
  if(ctx.signal.aborted)return;
  if(!validWatchList(data))throw Error();
  watch.innerHTML=kv([['记录数',num(data.items.length)],['上限',num(data.limit)]])+data.items.map(item=>{
   const c=item.condition;
   const direction=c?.direction==='above'?'价格不低于':c?.direction==='below'?'价格不高于':null;
   return '<p>'+link(item)+' · '+(!c?'原自选，未附价格条件':direction?direction+' '+num(c.price,' 元')+
    ' · 接近差值 '+num(c.approachDistance,' 元')+' · 截止 '+stamp(c.expiresAt)+
    (Number.isSafeInteger(c.expiresAt)&&c.expiresAt<=Date.now()?'（已到期）':''):'条件类型待核对')+'</p>';
  }).join('');
 }catch{if(!ctx.signal.aborted)watch.textContent='无法取得盯盘记录，不能判为没有订阅。'}
}
// GET-only 联调页的死按钮系统性处理：原工作区渲染器按编辑身份启用写操作，
// 但本页 ctx.api 只放行 GET，点下去只会报错。按卡禁用写按钮并给出编辑
// 工作区 handoff；敏感表单（webhook/secret/密码/OTP）整表只读。
// 纯判定函数保持无 DOM 依赖，供 phoenix-live 回归测试抽取核对。
/* phoenix-live-pure:start */
const PHOENIX_READONLY_ACTIONS={
 C07:[/保存/,/发送/,/预览通知/],
 C08:[/^保存/,/记录持仓/,/加入资产簿/,/锁定一笔仓位/,/确认锁仓/,/移除所选/,/清空资产簿/,
  /^编辑$/,/^(暂停|恢复)提醒$/,/(静音|恢复)该持仓提醒/,/^(锁定仓位|解除锁定|设置锁仓偏好|解除锁仓偏好)$/,
  /^移除$/, /立即巡检/,/^确认执行$/],
 C09:[/立即巡检/,/保存边界/],
 C10:[/创建.*条件单/,/撤销此条件单/,/模拟买入/,/模拟卖出/,
  /^预览本金调整$/, /^重新开始账户$/, /^改本金并清空记录$/,
  /^核对并修复仓位$/, /^归档多余流水$/, /^确认执行$/],
 C17:[/重算/],
 // C21 与 C29 共用 lab/strategies 渲染器，写按钮清单必须两卡一致。
 C21:[/计算公开因子/,/计算因子/,/^对照四套规则$/, /^采集并检验所选股票$/, /^检验导入证据$/],
 C29:[/计算公开因子/,/计算因子/,/^对照四套规则$/, /^采集并检验所选股票$/, /^检验导入证据$/],
 // C23 内嵌战法校验（strategies+backtest）与研究进化工作台，清单取并集。
 C23:[/处理已到期/,/模型摘要/,/^保存.*布局/,/^运行因果与稳定性检查$/,
  /计算公开因子/,/^对照四套规则$/, /^采集并检验所选股票$/, /^检验导入证据$/,
  /^运行完整实验$/, /^仅扫描形态与条件$/, /^仅重建研究账本$/,
  /^原策略历史对照$/, /^原策略同条件回放$/, /^多期限原回测$/, /^恢复账本$/,
  /形态扫描/,/账本实验/,/保存指定历史/,/明确更新历史/,/启动历史评分检验/],
 C24:[/^比较已存股票$/, /^保存偏好$/, /^恢复所选历史版本$/, /^保存当前筛选为模板$/,
  /^恢复模板历史$/, /^封存这份预测$/, /^撤回此知识版本$/, /^登记所选知识来源$/],
 C25:[/保存/,/发送/,/自检/],
 C26:[/冻结目录/,/分析所选冻结/,/加入关系实验/,/^移除 /],
 C28:[/^预览风险配置$/, /^确认执行$/],
 C31:[/形态扫描/,/账本实验/,/保存指定历史/,/明确更新历史/,/启动历史评分检验/,/逐日运行四套原生策略/,
  /^运行完整实验$/, /^仅扫描形态与条件$/, /^仅重建研究账本$/,
  /^原策略历史对照$/, /^原策略同条件回放$/, /^多期限原回测$/,
  /^恢复账本$/, /^追加历史至模拟账本$/],
 C34:[/^读取文件$/, /^下载已读取文件$/, /^下载源代码汇总$/, /^预览保存$/, /^确认执行$/],
 C35:[/^发布所选请求$/, /^更新所选处理阶段$/, /^确认执行$/],
 C38:[/^保存观察条件$/, /^移除条件$/],
 C39:[/^保存$/, /^确认保存$/],
 C19:[/^补发新闻摘要$/, /^发送新闻摘要$/],
 C22:[/形态扫描/,/账本实验/,/保存指定历史/,/明确更新历史/,/启动历史评分检验/,/逐日运行四套原生策略/,
  /^运行完整实验$/, /^仅扫描形态与条件$/, /^仅重建研究账本$/,
  /^原策略历史对照$/, /^原策略同条件回放$/, /^多期限原回测$/,
  /^恢复账本$/, /^追加历史至模拟账本$/],
 C27:[/^预览风险配置$/, /^确认执行$/],
 C30:[/^运行自适应研究$/, /形态扫描/,/账本实验/,/保存指定历史/,/明确更新历史/,/启动历史评分检验/,
  /^运行完整实验$/, /^仅扫描形态与条件$/, /^仅重建研究账本$/, /^原策略历史对照$/,
  /^原策略同条件回放$/, /^多期限原回测$/, /^恢复账本$/],
 C37:[/补发.*复盘/, /发送.*复盘/]
};
function phoenixReadOnlyAction(id,label){
 const patterns=PHOENIX_READONLY_ACTIONS[id];
 if(!patterns||typeof label!=='string')return null;
 const name=label.trim();
 return patterns.some(pattern=>pattern.test(name))?name:null;
}
/* phoenix-live-pure:end */
const PHOENIX_HANDOFF_NOTES={
 C07:'本页仅核对推送偏好，请到设置工作区修改。',
 C09:'本页为只读联调：立即巡检与保存风险边界已禁用（巡检可能外发提醒）。部分子接口失败会在下方交叉风险区逐项列示，不以空结果冒充安全。',
 C10:'本页为只读联调：模拟买入/卖出、条件单创建/撤销与账户维护（本金调整、重新开始、修复仓位、归档流水）已禁用，账户维护表单整表只读，仅核对已有委托与成交。请到编辑工作区操作。',
 C17:'本页为只读联调：板块等专项重算已禁用，仅读取已有板块与指数证据。请到编辑工作区重算。',
 C21:'本页为只读联调：计算因子、对照四套规则、采集并检验与检验导入证据已禁用，导入证据输入只读；研究股票与收盘日期仍可用于只读核对。下方定位到「因子与研究代理」。请到编辑工作区计算。',
 C23:'本页为只读联调：处理到期证据、核对模型摘要、保存布局与运行因果与稳定性检查已禁用，内嵌战法校验的写按钮与研究写输入一并只读，默认落在学习进度。请到编辑工作区操作。',
 C25:'仅核对本人私密飞书状态。通道凭据由安全部署环境管理。',
 C26:'本页为只读联调：冻结板块目录与关系分析为 POST-only，已禁用且不在此页发起。请到编辑工作区分析。',
 C29:'本页为只读联调：下方定位到「战法实验台」核对 36 规则观察记录；对照四套规则、采集并检验、检验导入证据与因子计算已禁用，导入证据输入只读。请到编辑工作区操作。',
 C31:'本页为只读联调说明态：完整实验、形态扫描、账本重建/恢复、原策略对照/回放、多期限回测与保存到磁盘已禁用，导入与研究写输入只读；此处仅核对已有历史库说明与已保存结果。请到编辑工作区扫描/保存。',
 C37:'本页为只读联调：决策与每日复盘仅供核对入选、拒绝、待回验与分母，不在此页写入或确认到账。请到编辑工作区处理。',
 C08:'本页为只读联调：记录/编辑/锁定/移除/清空资产簿等写按钮已禁用，仅核对已有申报与估值。请到编辑工作区操作。',
 C24:'本页为只读联调：保存偏好、封存预测、保存/恢复模板与撤回知识等写按钮已禁用，读取、导出与分页保留。请到编辑工作区操作。',
 C28:'本页为只读联调：「统一新增仓位边界」表单已整表只读，证据覆盖与对账仍可读取核对。请到编辑工作区修改边界。',
 C34:'本页为只读联调：仅显示受控源码授权清单，不读取、不下载、不保存源码内容。请到编辑工作区处理。',
 C35:'本页为只读联调：发布所选请求与更新处理阶段已禁用，本阶段不入发布队列，仅核对请求列表。请到编辑工作区处理。',
 C38:'本页为只读联调：自定义价格观察表单已整表只读，接收偏好、异动证据与盯盘记录仍可核对。请到编辑工作区设置。',
 C39:'本页为只读联调：助理订阅设置表单已整表只读、保存已禁用，发送条件与历史查询保留。请到编辑工作区修改。',
 C19:'本页为只读联调：补发新闻摘要已禁用（会向通知通道真实发送），新闻与公告证据仍可核对。请到编辑工作区补发。',
 C22:'本页为只读联调说明态：完整实验、形态扫描、账本重建/恢复、原策略对照/回放、多期限回测与保存到磁盘已禁用；此处仅核对已有回测结果。请到编辑工作区运行。',
 C27:'本页为只读联调：「统一新增仓位边界」表单已整表只读，权威账本与对账仍可读取核对。请到编辑工作区修改边界。',
 C30:'本页为只读联调说明态：运行自适应研究与完整实验等写动作已禁用；此处仅核对已有实验结果。请到编辑工作区运行。'
};
// Handoff 落点必须是 app.js parseRoute 可解析的真实路由；views 内部落点
// （market/*、identity、scores、theme、receiver）不可直接作深链（M5）。
const PHOENIX_HANDOFF_VIEWS={
 C04:'pulse/auction-review',C13:'settings/security',C17:'pulse/sectors',
 C20:'lab/strategies',C33:'settings/diagnostics',C36:'settings/preferences',
 C37:'pulse/review',C38:'opportunities/intraday'
};
function applyPhoenixReadOnlyGuard(host,id,signal){
 const note=PHOENIX_HANDOFF_NOTES[id];
 if(!note||signal.aborted)return;
 let focused=false,interacted=false;
 for(const type of ['pointerdown','keydown','wheel','touchstart'])
  host.addEventListener(type,()=>{interacted=true;},{capture:true,passive:true});
 const disable=(control,label)=>{
  if(control.dataset.phoenixReadonly!==label){
   control.dataset.phoenixReadonly=label;
   control.title='只读联调已禁用：'+label+'。请到编辑工作区操作。';
   control.setAttribute('aria-disabled','true');
  }
  if(!control.disabled)control.disabled=true;
 };
 const apply=()=>{
  if(signal.aborted||!host.isConnected)return;
  if(!host.querySelector('[data-phoenix-handoff]')){
   const handoffBanner=document.createElement('div');
   handoffBanner.className='fy-note';handoffBanner.dataset.phoenixHandoff=id;
   handoffBanner.setAttribute('role','note');
   const textNode=document.createElement('span');textNode.textContent=note+' ';
   const link=document.createElement('a');
   link.href='/nova/index.html#/'+(PHOENIX_HANDOFF_VIEWS[id]||views[id]);link.textContent='前往编辑工作区';
   link.referrerPolicy='no-referrer';
   handoffBanner.append(textNode,link);
   if(id==='C09'){
    const at=document.createElement('span');
    at.dataset.phoenixReadAt='';at.textContent=' 本卡读取时点 '+stamp(Date.now())+'（北京时间）。';
    const refresh=document.createElement('button');
    refresh.type='button';refresh.className='btn ghost sm';refresh.textContent='刷新本卡（只读）';
    refresh.onclick=()=>{if(!signal.aborted){moduleFlight?.abort();mountPanel();}};
    handoffBanner.append(at,refresh);
   }
   host.prepend(handoffBanner);
  }
  for(const control of host.querySelectorAll('button')){
   if(control.closest('[data-phoenix-handoff]'))continue;
   const label=phoenixReadOnlyAction(id,control.textContent);
   if(label)disable(control,label);
  }
  // 写表单整表只读：只禁表单内控件，卡内读取/核对入口保留。
  const lockForm=form=>{
   form.dataset.phoenixReadonlyForm='';
   for(const control of form.querySelectorAll('input,select,textarea,button'))
    disable(control,control.textContent.trim()||'只读表单字段');
  };
  if(id==='C27'||id==='C28')for(const form of host.querySelectorAll('form'))
   if(form.querySelector('h3')?.textContent.trim()==='统一新增仓位边界')lockForm(form);
  if(id==='C38')for(const details of host.querySelectorAll('details'))
   if(details.querySelector(':scope > summary')?.textContent.trim()==='自定义价格观察')
    for(const form of details.querySelectorAll('form'))lockForm(form);
  if(id==='C39')for(const form of host.querySelectorAll('form[data-setting-form]'))
   if(form.querySelector('h3')?.textContent.trim()==='助理订阅设置')lockForm(form);
  // 批次L：写表单输入一并禁用，只读读取输入（研究股票/收盘日期/
  // 档案证券代码/进化筛选）保留。C09 阈值、C10 本金整表只读。
  if(id==='C09')for(const form of host.querySelectorAll('form'))
   if(form.querySelector('h3')?.textContent.trim()==='风险边界')lockForm(form);
  if(id==='C10')for(const form of host.querySelectorAll('form'))
   if(form.querySelector('h3')?.textContent.trim()==='账户维护')lockForm(form);
  const lockFields=(exact,prefix=[])=>{
   for(const label of host.querySelectorAll('label.fy-field')){
    const name=label.querySelector(':scope > span')?.textContent.trim();
    if(name&&(exact.includes(name)||prefix.some(head=>name.startsWith(head))))
     for(const control of label.querySelectorAll('input,select,textarea'))
      disable(control,name+'（只读表单字段）');
   }
  };
  // 导入证据（文件/粘贴 JSON）只服务写检验；同区代码文本输入是读取参数，保留。
  const lockImports=()=>{
   for(const details of host.querySelectorAll('details'))
    if(details.querySelector(':scope > summary')?.textContent.trim().startsWith('补充自己的历史资料'))
     for(const control of details.querySelectorAll('input[type="file"],textarea'))
      disable(control,'导入证据输入');
  };
  if(['C21','C29','C31','C23','C22','C30'].includes(id))lockImports();
  if(['C21','C29','C23'].includes(id)){
   // 规则目录的纳入/权重/阈值只服务采集检验（渲染器已禁，守卫再兜底）。
   lockFields(['纳入研究','研究权重']);
   for(const control of host.querySelectorAll('input[aria-label$="阈值"]'))
    disable(control,'研究阈值（只读表单字段）');
  }
  if(['C31','C23','C22','C30'].includes(id))
   lockFields(['验证公开规则','加入联动规则','加入质量规则','股票代码（逗号分隔）','研究账户ID'],
    ['磁盘账本按共同交易日回测']);
  if(id==='C23'){
   lockFields(['本次最多处理']);
   // 布局与筛选模板是保存布局的写输入，整区只读；进化筛选/搜索保留。
   for(const details of host.querySelectorAll('details'))
    if(details.querySelector(':scope > summary')?.textContent.trim()==='我的布局与筛选模板')
     for(const control of details.querySelectorAll('input,select,textarea,button'))
      disable(control,control.textContent.trim()||'布局表单字段');
  }
  // C35 发布/阶段表单与 C34 源码选择/内容区：控件整表只读，仅核对清单。
  if(id==='C35')for(const control of host.querySelectorAll('input,select,textarea'))
   disable(control,'发布/处理阶段表单字段');
  if(id==='C34'){
   for(const control of host.querySelectorAll('select,textarea'))
    disable(control,'受控源码授权清单');
   const handoffBanner=host.querySelector('[data-phoenix-handoff]');
   const select=host.querySelector('select');
   if(handoffBanner&&select&&!handoffBanner.querySelector('[data-phoenix-auth-count]')){
    const count=document.createElement('span');
    count.dataset.phoenixAuthCount='';
    count.textContent=' 授权文件 '+select.options.length+' 个（仅清单，不读内容）。';
    handoffBanner.append(count);
   }
  }
  // 敏感表单整表只读：含密码输入或 webhook/secret/OTP 字段的 form，
  // 全部控件禁用且拦截提交，避免在本页填入或外发凭据。
  if(id==='C07')for(const form of host.querySelectorAll('form'))lockForm(form);
  if(id==='C07'||id==='C25'){
   for(const form of host.querySelectorAll('form')){
    const sensitive=form.querySelector('input[type="password"]')||
     [...form.querySelectorAll('input,select,textarea')].some(field=>
      /webhook|secret|password|otp|token/i.test(field.name||field.id||field.getAttribute('aria-label')||''));
    if(!sensitive)continue;
    form.dataset.phoenixSensitiveForm='';
    for(const control of form.querySelectorAll('input,select,textarea,button'))
     disable(control,control.textContent.trim()||'敏感表单字段');
   }
  }
  if(!focused&&!interacted&&(id==='C21'||id==='C29')){
   const target=[...host.querySelectorAll('h2,h3,strong')].find(node=>
    node.textContent.includes(id==='C21'?'因子与研究代理':'战法实验台'));
   if(target){focused=true;target.dataset.phoenixFocus=id;target.scrollIntoView({block:'center'});}
  }
  if(!focused&&!interacted&&id==='C23'){
   const tab=[...host.querySelectorAll('button')].find(node=>node.textContent.trim()==='已有学习进度');
   if(tab){focused=true;tab.click();}
  }
 };
 host.addEventListener('submit',event=>{
  if(event.target.closest?.('[data-phoenix-sensitive-form],[data-phoenix-readonly-form]')){
   event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();
  }
 },true);
 apply();
 const observer=new MutationObserver(apply);
 observer.observe(host,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['disabled']});
 signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
}
async function mountPanel(){
 const host=$('#nativeView');
 if(!host)return;
 moduleFlight=new AbortController();
 const signal=moduleFlight.signal,id=host.dataset.id,[view,sub]=views[id].split('/');
 host.textContent='正在读取原工作区…';
 if($('#runtimeDiag'))diagnostics($('#runtimeDiag'),signal);
 if(view==='theme'){
  host.innerHTML='<p>深浅色仅保存到本机，其他设备的设置保持不变。</p><button class="btn ghost" onclick="theme()">切换深浅色</button>';return;
 }
 try{
  if(view==='identity')return await identityPanel(host,signal,id);
  if(view==='scores'){
   const d=await api('/api/strategy/dashboard',{signal}).catch(e=>{if(e.body?.code==='MARKET_INPUTS_INCOMPLETE')return e.body;throw e});
   if(signal.aborted)return;
   host.innerHTML=strategyView(d,state.exchangeListing);
   try{
    const {referenceStats}=await import('./research-extensions.js');
    if(!signal.aborted)host.append(referenceStats({api,signal,role:state.sessionRole}));
   }catch{if(!signal.aborted)host.insertAdjacentHTML('beforeend','<p>策略归属组件加载失败，请重试。</p>');}
   return;
  }
  const edit=state.authenticated===true&&state.sessionRole==='edit';
  if(!edit){host.textContent='所有者身份待核验。';return;}
  const ctx={readOnlyPreview:true,accountProjection:true,state,role:state.sessionRole,canEdit:edit,signal,workspaceNavigation:true,viewMemory:{},stock:current,
   notify:toast,openStock,selectStock:(code,row)=>{
    if(id==='C37'&&row?.code===code&&dateOf(row.poolDay)){
     const match=review().find(item=>item.code===code&&dateOf(item.tradeDate)===dateOf(row.poolDay)&&
       item.receivedAt===row.receivedAt&&item.price===row.price&&item.src===row.quoteSource);
     if(match&&Number.isSafeInteger(match.receivedAt)&&match.receivedAt<=Date.now())return openStock(code,'yes');
    }
    openStock(code);
   },refresh:()=>location.reload(),
   navigate:(v,s)=>{
    if(v==='opportunities')return go('radar');
    if(v==='inbox'&&s==='signals')return visitModule('C19');
    if(v==='pulse'&&['global','events'].includes(s)){
     Promise.resolve(s==='global'?renderMarket({view:'market',sub:s},ctx):import('./capital-policy-workspaces.mjs').then(m=>m.renderCapitalPolicy({view:v,sub:s},ctx))).then(content=>{if(!signal.aborted)host.replaceChildren(content)}).catch(()=>{if(!signal.aborted)toast('国际市场资料不可用')});return;
    }
    const target=(v==='pulse'&&s==='sectors'?'C17':v==='lab'&&s==='desk'?'C24':null)||Object.keys(views).find(k=>views[k]===v+'/'+s);if(target)visitModule(target);else toast('此入口需要在原工作区打开')},
   api:async(path,opts={})=>{
    const url=new URL(path,location.href);
    if((opts.method||'GET').toUpperCase()!=='GET'||opts.body!=null||
      /(?:^|\/)(?:test-push|publish|update|command|wash-trend|refresh|send|trigger|revoke|grant|unlock|logout|forgot|bind-phone)(?:\/|$)/.test(url.pathname)||
      [...url.searchParams.keys()].some(k=>/token|password|force|secret|refresh|write|send|action|trigger/i.test(k)))
      throw Error('只读联调禁止写入、外发和触发任务');
    const scope=opts.signal&&opts.signal!==signal&&typeof AbortSignal.any==='function'
     ?AbortSignal.any([signal,opts.signal]):signal;
    return readWorkspace(path,opts,scope);
   }};
  if(edit&&id==='C09'){
   // Reuse the authenticated configuration readout, scoped to this risk view.
   const {createChannelStatusReader}=await import('./push-log-readout.mjs');
   if(signal.aborted)return;
   ctx.channelReader=createChannelStatusReader({
    active:()=>state.sessionRole==='edit'&&!signal.aborted&&navigator.onLine!==false,
    read:options=>ctx.api('/api/settings/feishu',options)
   });
  }
  if(id==='C34'&&edit){
   // ctx 补 auth：只取既有 /api/lock/status 的 role+editableFiles 授权清单；
   // 守卫随后禁用读取/下载/保存，本页不读源码内容。失败则渲染器走私人空态。
   try{
    const status=await api('/api/lock/status',{signal});
    if(signal.aborted)return;
    if(status?.role==='edit'&&status.role===state.sessionRole&&Array.isArray(status.editableFiles))
     ctx.auth={role:'edit',editableFiles:status.editableFiles};
   }catch{if(signal.aborted)return}
  }
  if(id==='C38'){
   const pending=receiverStatus(host,ctx);
   applyPhoenixReadOnlyGuard(host,id,signal);
   return await pending;
  }
  const render=id==='C02'?renderPulse:view==='pulse'?(await import('./capital-policy-workspaces.mjs')).renderCapitalPolicy:view==='market'?renderMarket:view==='lab'?(await import('./research.js')).renderResearch:(await import('./operations.js')).renderOperations;
  if(signal.aborted)return;
  const result=await render({view,sub},ctx);
  if(signal.aborted)return;
  host.replaceChildren(result);
  applyPhoenixReadOnlyGuard(host,id,signal);
  if(id==='C07'){
   const title=document.createElement('h3');title.textContent='异动盯盘条件 · 与机会雷达共用，仅核对配置';
   host.append(title);
   return await watchReadout(host,ctx);
  }
  if(id==='C02'&&!main.querySelector('#sourceCoverage'))host.insertAdjacentHTML('afterbegin',sourceMeasurements());
  if(id==='C23'){
   const section=document.createElement('details'),label=document.createElement('summary');
   label.textContent='展开研究进化工作台';
   section.append(label);
   let pending=false;
   section.ontoggle=async()=>{
    if(!section.open||pending||signal.aborted||section.querySelector('.fy-evolution'))return;
    pending=true;
    try{
     const workspace=await render({view:'lab',sub:'evolution'},ctx);
     if(!signal.aborted)section.replaceChildren(label,workspace);
    }catch{if(!signal.aborted)section.replaceChildren(label,'研究模块未能加载，请折叠后重试。');}
    finally{pending=false;}
   };
   host.append(section);
  }
  if(id==='C09'||id==='C22'){
   const ext=await import('./research-extensions.js');
   if(signal.aborted)return;
   if(id==='C09')host.append(ext.riskCenter(ctx));
   else host.prepend(ext.legacyBacktest({...ctx,role:null,canEdit:false}));
  }
  if(id==='C40'){
   const archive=document.createElement('details'),label=document.createElement('summary');
   label.textContent='查看个股研究记忆';
   archive.append(label);
   archive.ontoggle=async()=>{
    if(!archive.open||signal.aborted||archive.children.length>1)return;
    try{
     const pane=await render({view:'lab',sub:'memory'},ctx);
     if(!signal.aborted)archive.replaceChildren(label,pane);
    }catch{if(!signal.aborted)toast('研究记忆未能读取，请折叠后重试');}
   };
   host.append(archive);
  }
  if(id==='C27'){
   const authority=await render({view:'assets',sub:'authority'},ctx);
   if(!signal.aborted)host.prepend(authority);
  }
  if(id==='C19'){
   const {renderOperations}=await import('./operations.js');
   if(!signal.aborted)host.append(await renderOperations({view:'inbox',sub:'all'},ctx));
  }
  if(id==='C37'){
   const readout=document.createElement('details');
   readout.id='reviewDaily';readout.className='fy-details';
   const label=document.createElement('summary');label.textContent='每日市场复盘与下一交易日观察';
   readout.append(label,marketOverviewCards(state));
   const note=document.createElement('p'),watch=closingWatch(state);
   const d=dateOf(state.closeSession?.day||state.marketRecovery?.referenceDay);
   const panel=d&&watch?.day===d?closingWatchPanel(watch,ctx):null;
   note.textContent=(d||'交易日待核验')+' · '+
    (state.marketRecovery?.missingFields?.includes('downLimit')?'缺少可核对的全市场跌停统计。':'')+
    '跌停原因、所属板块及连续跌停天数须逐股核实，不能由下跌家数推断。'+
    (panel?'以下仅为同日收盘观察。':'未取得同日可复核的收盘观察清单。')+
    '次日观察条件、风险和失效依据未齐时不生成计划。';
   readout.append(note);if(panel)readout.append(panel);
   const plans=document.createElement('details'),title=document.createElement('summary');
   plans.id='reviewNextPlan';plans.className='fy-details';title.textContent='明日观察计划 · 评分与失效条件';
   plans.append(title,nextPlanCards(state,d,ctx));readout.append(plans);
   host.prepend(readout);
  }
  if(id==='C37'&&edit){
   const {createDailyPickReview}=await import('./daily-pick-review.mjs');
   if(!signal.aborted){const review=createDailyPickReview(ctx).node;host.prepend(review);review.querySelector('.fy-pick-review-detail').open=true;}
  }
  if(id==='C37'){
   const handoffBanner=host.querySelector('[data-phoenix-handoff]');
   if(handoffBanner)host.prepend(handoffBanner);
  }
  if(id==='C32'){
   const slot=document.createElement('section');slot.className='fy-panel';host.prepend(slot);
   slot.textContent='读取研究代理与模型配置，不调用模型…';
   // 既有只读接口：learning-runtime（容量/拒绝/上次成功）+ capabilities，
   // 与 agent-status、model-status 并列；任一失败保持未知，不补零不假绿。
   const [config,agent,runtime,capabilities]=await Promise.allSettled([
    ctx.api('/api/research/evidence-workbench?mode=model-status'),ctx.api('/api/research/agent-status'),
    ctx.api('/api/research/learning-runtime'),ctx.api('/api/research/capabilities')]);
   if(signal.aborted)return;
   const m=config.value?.result,a=agent.value?.agent;
   const r=runtime.value?.ok===true&&isRuntime(runtime.value.result)?runtime.value.result:null,refusal=runtime.value?.ok===false?runtime.value:runtime.reason?.body;
   const capacity=r?.capacity??refusal?.capacity;
   const lastSuccess=previousSuccess(r?.lastSuccessfulCheck??refusal?.lastSuccessfulCheck,r?.checkedAt??refusal?.checkedAt);
   const caps=capabilities.value;
   slot.innerHTML='<h3>模型配置与运行证据</h3>'+kv([
    ['本地模型',m?.configured===true?text(m.model):m?.configured===false?text(m.reason||'未配置'):'未取得配置'],
    ['研究代理',a?.status==='unconfigured'?'未配置':text(a?.status)],['研究版本',text(a?.version)],
    ['采集天数',num(a?.captureDays)],['状态检查',stamp(a?.checkTime)],
    ['运行预检',r?text(r.overall):refusal?'未通过预检':'未取得'],
    ['拒绝/受阻原因',refusal?text(refusal.reason):r?.overall&&r.overall!=='ready-for-research'?text(r.nextAction):'本次未报告'],
    ['工作进程容量',capacity?num(capacity.active)+' / '+num(capacity.maxWorkers)+(capacity.paused?' · 已暂停准入':''):'未知'],
    ['上次成功预检',lastSuccess?.checkedAt?stamp(lastSuccess.checkedAt):'无记录'],
    ['预检读取时点',r?.checkedAt?stamp(r.checkedAt):'未知'],
    ['内存 K 线条目',num(caps?.memoryKlineCount)],
    ['磁盘证券文件',caps?.diskError?'未知':num(caps?.diskKlineCountAtMost100)],
    ['实时供应商已验证',caps?.capabilities?text(caps.capabilities.liveProviderVerified):'未知']])+
    '<p>本页未启动模型。实验可用性与生产就绪分列，生产就绪仍待运行证据，不以预检通过冒充。</p>';
  }
  if(id==='C31'){
   // C31 正式卡面：GET capabilities 计数/能力旗结构化呈现；扫描/账本/保存/
   // 历史刷新 POST-only 只给说明态，本页不触发。原工作区保留在下方（只读守卫）。
   const slot=document.createElement('section');slot.className='fy-panel';host.prepend(slot);
   slot.textContent='读取缓存与磁盘能力…';
   const [caps,readout]=await Promise.allSettled([
    ctx.api('/api/research/capabilities'),import('./phoenix-card-readouts.mjs')]);
   if(signal.aborted)return;
   if(readout.status!=='fulfilled'){
    slot.innerHTML='<h3>缓存磁盘实验</h3><p>结构化呈现组件未取得，待核验；未触发扫描或写磁盘。</p>';
   }else{
    const {rows,issues}=readout.value.cacheCardReadout(
     caps.status==='fulfilled'?caps.value:null);
    slot.innerHTML='<h3>缓存磁盘实验</h3>'+kv(rows)+
     (issues.length?'<p>'+issues.map(x=>text(x)).join('；')+'</p>':'')+
     '<p>本页为只读联调：扫描、账本、保存与历史刷新已禁用，请到编辑工作区操作并回读。</p>';
   }
   Array.from(host.querySelectorAll('h2,h3,strong')).find(h=>h.textContent==='服务端历史库')?.scrollIntoView({block:'center'});
  }
  if(id==='C40'){
   const {createResearchReplay}=await import('./evidence-workbench.mjs');
   if(!signal.aborted)host.prepend(createResearchReplay(ctx,{signal}));
  }
  if(id==='C16'){
   // Only an existing authenticated editor may leave this read-only view.
   // Never carry phone data, tokens or challenge state across the boundary.
   const pointToRecovery=()=>{
    if(signal.aborted||!host.isConnected||state.sessionRole!=='edit')return true;
    const status=host.querySelector('[data-recovery-phone-status]');
    if(!status)return false;
    const link=document.createElement('a');
    link.className='btn ghost sm';link.id='openRecoveryWorkspace';
    link.href='/nova/index.html#/settings/security?focus=recovery-phone';
    link.textContent='前往安全工作区管理找回手机';
    link.referrerPolicy='no-referrer';
    status.append(link);status.scrollIntoView({block:'center'});
    return true;
   };
   if(!pointToRecovery()){
    const observer=new MutationObserver(()=>{if(pointToRecovery())observer.disconnect()});
    observer.observe(host,{childList:true,subtree:true});
    signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
   }
  }
 }catch(e){if(!signal.aborted)host.textContent='工作区未能读取 · '+e.message}
}

function inspectCard(id){
 const [,name,check,path]=catalog.find(row=>row[0]===id);
 const destinations={C01:'command',C02:'market',C03:'pick',C05:'stock',C06:'stock',C12:'twin',C26:'twin',C33:'twin',C37:'review',C38:'radar'};
 const dest=views[id]?id:destinations[id];
 const note=id==='C16'?'预览只显示脱敏状态。所有者可前往安全工作区，按原权限验证。这里不发码、不换绑。':
 dest?'仅开放部分只读信息，仍需逐项验证下列原要求。':'尚未接入可核验的业务数据与操作回执。待原权限和同场景数据核对后复验。';
 closeSearch();
 openSheet('<button class="btn ghost sm" onclick="closeSheet()">关闭</button><h2>'+id+' '+text(name)+'</h2><p>'+text(path)+'</p><p class="hint">'+note+'</p><p>'+text(check)+'</p>'+
 (dest?'<button class="btn" data-to="'+dest+'" onclick="closeSheet();if(this.dataset.to===&quot;stock&quot;){clearSearch();openSearch()}else if(this.dataset.to.startsWith(&quot;C&quot;))visitModule(this.dataset.to);else go(this.dataset.to)">查看已接入部分</button>':'')+
 '<button class="btn ghost" onclick="showDirectory()">全部卡片</button>');
}
function showDirectory(){openSheet('<button class="btn ghost sm" onclick="closeSheet()">关闭</button><h2>40 卡目录</h2>'+directory())}
Object.assign(window,{inspectCard,showDirectory});
// navStack contains prior views for the shared back button. Browser history
// carries only this page generation and a position; all view data stays here.
let navigationKey=null,forwardNavigation=[],backPending=false,navigationReady=false,navigationRetired=false;
// The history request belongs to the active navigation, including popstate
// and session retirement before a new pool has ever been mounted.
let archiveFlight=null;
function navigationFrame(){
 return {id:cur,top:main.scrollTop||scrollY,pool:selectedPool,code:current,origin,moduleId,poolQuery,poolGroup,poolLevel,poolOrder};
}
function resetNavigation(){
 navStack.length=0;forwardNavigation=[];backPending=false;
 try{
  navigationKey=Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');
  history.scrollRestoration='manual';
  history.replaceState({muse:navigationKey,position:0},'');
 }catch{navigationKey=null}
}
function clearNavigationContext(){
 moduleId=null;matchPage=null;current='';origin=null;detailQuote=null;focusTurn++;
 selectedPool='limits';poolQuery='';poolGroup='';poolLevel='';poolOrder='original';
 $('#searchInput').value='';$('#searchResults').replaceChildren();
}
function retireNavigation(){
 if(navigationRetired)return;
 navigationRetired=true;
 navigationReady=false;navigationKey=null;navStack.length=0;forwardNavigation=[];backPending=false;
 request++;chartTurn++;refreshTurn++;series=null;selection=[];
 moduleFlight?.abort();poolFlight?.abort();selectionFlight?.abort();archiveFlight?.abort();
 clearNavigationContext();closeKlineFull();closeSearch();closeSheet();
 $('#sheet').replaceChildren();main.replaceChildren();
}
function go(id,back=false,prepare){
 if(!navigationReady||backPending)return;
 if(!back&&cur!==id){
  navStack.push(navigationFrame());forwardNavigation=[];
  if(navigationKey)try{history.pushState({muse:navigationKey,position:navStack.length},'')}
  catch{navigationKey=null}
 }
 prepare?.();
 closeKlineFull();
 if(!back&&id==='review'){selectedPool='limits';poolQuery='';poolGroup='';poolLevel='';poolOrder='original'}
 moduleFlight?.abort();poolFlight?.abort();selectionFlight?.abort();archiveFlight?.abort();selection=[];cur=id;request++;chartTurn++;series=null;closeSearch();closeSheet();renderNav();
 main.scrollTop=0;scrollTo(0,0);
 if(id==='command'&&navStack.length)void poll();
 if(id==='stock'&&current)return detail(current);
 if(id==='stock')openSearch();
 render();
}
function goBack(){
 if(!navigationReady||backPending||!navStack.length)return;
 if(navigationKey){backPending=true;history.back();return}
 restoreNavigation(navStack.pop());
}
function restoreNavigation(frame){
 ({moduleId,poolQuery,poolGroup,poolLevel,poolOrder}=frame);
 selectedPool=frame.pool;current=frame.code;origin=frame.origin;go(frame.id,true);
 const turn=request;
 requestAnimationFrame(()=>{if(turn===request){main.scrollTop=frame.top;scrollTo(0,frame.top)}});
}
function onNavigationPop(event){
 if(!navigationReady)return;
 backPending=false;
 const position=event.state?.position,currentPosition=navStack.length;
 if(!navigationKey||event.state?.muse!==navigationKey||!Number.isSafeInteger(position)||
    position<0||position>currentPosition+forwardNavigation.length){
  // Entries from older page loads or identities cannot restore in-memory routes.
  clearNavigationContext();resetNavigation();go('command',true);return;
 }
 if(position===currentPosition)return;
 const frames=[...navStack,navigationFrame(),...forwardNavigation];
 navStack.length=0;
 for(const frame of frames.slice(0,position))navStack.push(frame);
 forwardNavigation=frames.slice(position+1);
 restoreNavigation(frames[position]);
}
function dateOf(value){
 if(typeof value!=='string'||!/^\d{4}(?:-\d{2}-\d{2}|\d{4})$/.test(value))return null;
 const d=reviewDate(value),at=Date.parse(d+'T00:00:00Z');
 return Number.isFinite(at)&&new Date(at).toISOString().slice(0,10)===d?d:null;
}
function sameDayRows(rows,day){
 const byCode=new Map();
 if(!day||!Array.isArray(rows))return [];
 for(const r of rows){
  if(!valid(r?.code))continue;
  const bad=byCode.has(r.code)||[r.tradeDate,r.sourceTradeDate,r.poolDay].some(d=>d!=null&&dateOf(d)!==day)||
   [r,r.currentCardObservation?.quote].some(q=>q&&(
    [q.mock,q.simulated,q.synthetic,q.fixture,q.conflict,q.priceConflict,q.sourceConflict,q.quoteSourceConflict,q.withdrawn,q.retracted].includes(true)||
    ['conflict','withdrawn','retracted'].includes(q.quoteStatus)||['conflict','withdrawn','retracted'].includes(q.evidenceStatus)||
    q.tradeDate!=null&&dateOf(q.tradeDate)!==day||q.quoteAt!=null&&
      (stamp(q.quoteAt).slice(0,10)!==day||q.quoteAt>Date.now()||Number.isSafeInteger(q.receivedAt)&&q.quoteAt>q.receivedAt)))||
   r.sourceDateStatus==='mismatch';
  byCode.set(r.code,bad?null:r);
 }
 return [...byCode.values()].filter(Boolean);
}
function review(){
 const day=dateOf(state.ztReviewPoolMeta?.tradeDate);
 return sameDayRows(state.ztReviewPool,day).filter(r=>dateOf(r.tradeDate)===day&&r.canNotify===false&&r.canTrade===false);
}
let matchPage=null,selection=[],poolQuery='',poolGroup='',poolLevel='',poolOrder='original',poolFlight;
function archivedLevel(row){
 if(row.src==='em'&&boardWindowMismatch(row.streak,row.limitUpCount))return 'unknown';
 return row.streakCont!==false&&Number.isSafeInteger(row.limitUpCount)&&row.limitUpCount>0?String(row.limitUpCount):'unknown';
}
function levelLabel(level){
 return level==='unknown'?'板位未知':level==='1'?'首板':level+' 连板';
}
function boardWindowMismatch(days,limitUpCount){
 return days!=null&&(!Number.isSafeInteger(days)||days<1||Number.isSafeInteger(limitUpCount)&&days<limitUpCount);
}
function archiveBoardReadout(row){
 return [['连续板位',levelLabel(archivedLevel(row))],
  ...(row.src==='em'?[['原始统计区间',boardWindowMismatch(row.streak,row.limitUpCount)?'待核对':num(row.streak,' 天')]]:[])];
}
function selectPool(id){
 go('pick',false,()=>{
  if(id!==selectedPool){poolQuery='';poolGroup='';poolLevel='';poolOrder='original'}
  selectedPool=id;
 });
}
async function mountSelection(){
 const host=$('#selectionWorkspace');
 if(!host)return;
 selectionFlight?.abort();
 selectionFlight=new AbortController();
 const {signal}=selectionFlight,snapshot=state;
 try{
  const {createCommandSelection,selectionCommandDay}=await import('./command-selection.mjs');
  if(signal.aborted||!host.isConnected)return;
  const day=selectionCommandDay(snapshot);
  const panel=createCommandSelection({state:snapshot,signal,readOnlyPreview:true,
   api:(path,opts={})=>{
    const url=new URL(path,location.href);
    if(url.origin!==location.origin||(opts.method||'GET')!=='GET'||opts.body!=null||
      !(url.pathname==='/api/selection-command/context'||
        url.pathname==='/api/opportunity-radar'&&url.searchParams.get('view')==='market-frame'))
     throw Error('仅可读取已有筛选依据');
    return api(path,{signal});
   },
   selectStock:(code,row)=>{
    if(!signal.aborted&&row?.code===code&&row.commandDay===day&&row.commandObservation===true)
     openStock(code,{...row,fromPool:'一句话选股',poolSource:'已接收候选',why:row.selectionWhy});
   }});
  host.replaceChildren(panel);
 }catch{if(!signal.aborted)host.textContent='选股查询暂不可用，请重新打开股票池。'}
}
function poolCard(){
 const def=POOLS.find(p=>p[0]===selectedPool);
 const tabs=POOLS.map(([id,name])=>'<button class="btn sm '+(id===selectedPool?'':'ghost')+'" data-pool="'+id+'" onclick="selectPool(this.dataset.pool)">'+text(name)+'</button>').join(' ');
 return card('股票池 · '+text(def?.[1]),text(def?.[2])+' · 仅查阅，不发信号。','<div id="selectionWorkspace"></div><details><summary>切换股票池</summary><div class="acts">'+tabs+'</div></details>'+bigMoneyEvidence(state)+'<div id="poolBody" aria-live="polite">核对数据中…</div>','span12');
}
// Re-read only the archived first page on request. The original evidence stays
// pinned even if a new scan is published while the comparison is in flight.
function archiveCheck(detail,def){
 const [kind,,,path,role]=def,base=state.closeSession?.cards?.[kind];
 if(!base||state.closeSession.archiveOnlyRead!==true||role==='edit'&&state.sessionRole!=='edit'||kind==='matches'&&base.ok!==true)return;
 const action=document.createElement('button'),out=document.createElement('p');
 action.id='verifyArchive';action.className='btn ghost';action.textContent='核对原接口首屏归档';
 out.setAttribute('role','status');out.id='archiveResult';
 detail.append(action,out);
 action.onclick=async()=>{
  if(action.disabled)return;
  action.disabled=true;out.textContent='正在查档…';
  const controller=poolFlight&&!poolFlight.signal.aborted?poolFlight:(poolFlight=new AbortController());
  try{
   const fresh=await api(path+(kind==='matches'?'?limit=50':'?archiveOnly=1'),{signal:controller.signal});
   if(!detail.isConnected||controller.signal.aborted)return;
   if(fresh.locked){out.textContent='当前身份无权核对。';return}
   if(fresh.freezeUnavailable||base.freezeUnavailable){
    out.textContent=fresh.freezeUnavailable&&base.freezeUnavailable?'原接口和页面均缺归档，不能判作零命中。':'原接口与页面归档可用性已变，请刷新后核查。';return;
   }
   requirePoolReady(fresh);
   const date=dateOf(fresh.snapshotDay);
   if(!date||!dateOf(base.snapshotDay)){out.textContent='无可核验的归档日期。';return}
   const project=d=>rowsFrom(d).map(x=>[x.code,x.price,x.pct,x.quoteAt,x.quoteSource,x.profitRatio,x.profitRatioBasis,x.historyThrough,x.historyReceivedAt,Array.isArray(x.hit)?x.hit.map(h=>[h?.id,h?.text]):null]);
   const rows=project(fresh);
   const same=date===dateOf(base.snapshotDay)&&fresh.snapshotId===base.snapshotId&&
    JSON.stringify(rows)===JSON.stringify(project(base));
   out.textContent=!same?'日期、快照或首屏证据发生变化，已保留原页，请刷新核对。':
    !rows.length?'同日首屏均无记录，不能单凭空页确认零命中。':
    date+' · '+rows.length+' 条首屏代码、价格、涨幅、时点、来源和返回的命中条件比对相同。缺失字段仍待核验。';
  }catch(e){if(!controller.signal.aborted)out.textContent='未能核对归档 · '+e.message}
  finally{action.disabled=false}
 };
}
function fourteenReadout(row,day){
 const conflict='<p>十四条件的记录与日期、数量或判定不一致，暂不展示命中。</p>';
 if(!day||!valid(row?.code)||!sameDayRows([row],day).length||!Array.isArray(row.items)||row.items.length!==14||
    row.evaluatorVersion!=='v6-fourteen-native-2'||row.historyThrough!=null&&dateOf(row.historyThrough)!==day||
    row.tradeDate!=null&&dateOf(row.tradeDate)!==day||row.evaluatedAt!=null&&
    (!Number.isSafeInteger(row.evaluatedAt)||row.evaluatedAt>Date.now()||stamp(row.evaluatedAt).slice(0,10)<day||
     [row.historyReceivedAt,row.receivedAt].some(t=>t!=null&&(!Number.isSafeInteger(t)||t<=0||t>row.evaluatedAt))))return conflict;
 const ordered=[...row.items].sort((a,b)=>a?.i-b?.i);
 if(!ordered.every((r,i)=>r?.i===i+1&&typeof r.name==='string'&&r.name.trim()&&typeof r.ok==='boolean'&&
    (r.unknown===undefined||typeof r.unknown==='boolean')&&!(r.unknown&&r.ok)))return conflict;
 const groups=[ordered.filter(r=>r.ok),ordered.filter(r=>!r.ok&&!r.unknown),ordered.filter(r=>r.unknown)];
 const [hits,miss,unknown]=groups;
 const ids=[row.hitList,row.missList,row.unknownList];
 if(groups.some((g,i)=>!Array.isArray(ids[i])||g.length!==ids[i].length||g.some((x,j)=>ids[i][j]!==x.i))||
    row.hits!==hits.length||row.known!==hits.length+miss.length||row.unknown!==unknown.length||
    !['pass','fail','unknown'].includes(row.verdict)||row.pass!==(row.verdict==='pass')||
    row.pass&&(!ordered[10].ok||row.minHits!=null&&row.hits<row.minHits))return conflict;
 if(row.minHits!=null){
  const limit=row.minHits,exclude=ordered[10];
  const expected=exclude.unknown?'unknown':!exclude.ok?'fail':hits.length>=limit?'pass':hits.length+unknown.length<limit?'fail':'unknown';
  if(!Number.isSafeInteger(limit)||limit<1||limit>14||expected!==row.verdict)return conflict;
 }
 if(!ordered[11].unknown&&(!row.seatSource||!dateOf(row.seatDate)||dateOf(row.seatDate)>day||
    !Number.isSafeInteger(row.seatReceivedAt)||stamp(row.seatReceivedAt).slice(0,10)<dateOf(row.seatDate)||
    !row.evaluatedAt||row.seatReceivedAt>row.evaluatedAt))return conflict;
 const formatValue=value=>value==null?'未知':typeof value==='object'?
  Object.entries(value).map(([key,v])=>text(key)+' '+text(v)).join(' · '):text(value);
 return '<details class="rule-proof"><summary>十四条件 · '+row.code+' · 命中 '+hits.length+' · 未命中 '+miss.length+' · 未判定 '+unknown.length+'</summary>'+
  kv([['交易日',text(day)],['版本',text(row.evaluatorVersion)],[row.retrospective?'复算判定':'原判定',({pass:'符合体系',fail:'未达标',unknown:'待核对'})[row.verdict]],
    ['最低命中数',num(row.minHits)],['计算时间',stamp(row.evaluatedAt)],['股票来源',text(row.inputSource)],
    ['源报价时间',stamp(row.quoteAt)],['记录接收',stamp(row.receivedAt)],['日线来源',text(row.historySource)],
    ['日线口径',text(row.historyPriceBasis)],['日线截至',text(row.historyThrough)],['日线接收',stamp(row.historyReceivedAt)],
    ...(ordered[11].unknown?[]:[['龙虎榜来源',text(row.seatSource)],['席位归属日',text(row.seatDate)],['席位接收',stamp(row.seatReceivedAt)]])])+
  ordered.map(x=>'<p><b>'+x.i+' · '+text(x.name)+' · '+(x.unknown?'未判定':x.ok?'命中':'未命中')+'</b><br>'+
    text(x.note||'缺少原始说明')+'<br>原始判定值 '+formatValue(x.val)+'</p>').join('')+
  '<p class="hint">第 11 条为排除条件，缺失项不按未命中计。未取得的数据不从当前行情回填。</p></details>';
}
function orderSizeEvidence(r,day){
 const flow=r.candidateFlow;
 const bound=day&&flow&&flow.code===r.code&&flow.day===day&&flow.quoteAt===r.quoteAt&&
  Number.isSafeInteger(flow.checkedAt)&&flow.checkedAt<=Date.now()&&stamp(flow.checkedAt).slice(0,10)===day;
 const qualified=bound&&flow.source==='eastmoney'&&flow.method==='vendor-order-size-estimate'&&
  flow.unit==='CNY'&&['eligible','amount-only'].includes(flow.status)&&Number.isFinite(r.mainInflow)&&
  Number.isSafeInteger(flow.sourceAt)&&flow.sourceAt===r.quoteAt&&stamp(flow.sourceAt).slice(0,10)===day&&
  Number.isSafeInteger(flow.receivedAt)&&flow.receivedAt>=flow.sourceAt&&flow.receivedAt<=flow.checkedAt&&
  flow.checkedAt-flow.sourceAt<=(flow.scope==='base'?600000:flow.scope==='instant'?15000:-1)&&
  (flow.status==='amount-only'?r.mainPct==null:Number.isFinite(r.mainPct)&&Math.abs(r.mainPct)<=100&&
    r.mainPct*r.mainInflow>=0&&(r.mainInflow!==0||r.mainPct===0));
 const note=qualified?'东财按订单规模估算，限入池当时分析。'+(flow.status==='amount-only'?'来源未提供净占比。':''):
  !flow?'缺当日资金核对记录。':!bound?'资金记录与个股、交易日或报价时点未对齐。':
  flow.status==='conflict'?'同刻资金记录冲突，未计分。':flow.status==='missing'?'未取得当日资金，未计分。':'资金时点或口径未核实，未计分。';
 return {qualified,checkedAt:bound?flow.checkedAt:null,note};
}
function orderSizeReadout(r,day,proof,reason){
 const flow=r.candidateFlow, show=proof.qualified&&!reason;
 return '<p class="hint">'+text(reason||proof.note)+'</p>'+kv([
  ['证券代码',text(r.code)],['入池交易日',text(day)],['资金来源',show?'东财':'未知'],
  ['资金源时点',stamp(show?flow.sourceAt:null)],['资金接收',stamp(show?flow.receivedAt:null)],
  ['入池核对',stamp(proof.checkedAt)],['主力净额',num(show?r.mainInflow:null,' 元')],['主力净占比',num(show?r.mainPct:null,'%')]
 ]);
}
function activeOrderBound(r,day){
 const event=r.trendEvidence;
 if(r.fundSource==='ths'&&event&&(
   event.code!==r.code||event.quoteAt!==r.quoteAt||!Number.isSafeInteger(event.computedAt)||
   event.computedAt>Date.now()||event.computedAt<r.retrievedAt||event.computedAt-r.providerUpdatedAt>180000||
   stamp(event.computedAt).slice(0,10)!==day||r.activeNetAmt!==r.thsNetAmt))return false;
 return Number.isSafeInteger(r.providerUpdatedAt)&&Number.isSafeInteger(r.retrievedAt)&&
  r.providerUpdatedAt>0&&r.providerUpdatedAt<=r.retrievedAt&&r.retrievedAt<=Date.now()&&
  r.retrievedAt-r.providerUpdatedAt<=180000&&stamp(r.retrievedAt).slice(0,10)===day&&
  stamp(r.providerUpdatedAt).slice(0,10)===day&&r.providerTradeDate===day&&r.sourceTimestamp==null;
}
function poolJudgement(r){
 if(!r?.fromPool||r.archive||r.radar||r.commandObservation)return '';
 const day=dateOf(r.poolDay);
 if(!day||!sameDayRows([r],day).length)return '<p>入池记录待核对。</p>';
 if(r.poolSource==='/api/preseal')return '<p>'+esc(r.via)+' · '+esc(r.result)+' · '+(r.priorAt?'提前留档 '+stamp(r.priorAt):'未确认提前发现')+'</p>';
 if(r.poolSource==='state:myrules')return fourteenReadout(r,day);
 const reasons=Array.isArray(r.reasons)?r.reasons.filter(s=>typeof s==='string'&&s.trim()):[];
 const checks=Array.isArray(r.conditionEvidence)?r.conditionEvidence:[];
 const gaps=Array.isArray(r.conditionCoverage?.missing)?r.conditionCoverage.missing:[];
 const active=r.source==='ths'||r.fundSource==='ths';
 const activeBound=active&&activeOrderBound(r,day);
 const hasOrderSize=r.candidateFlow&&!active;
 if(!r.candidateFlow&&!active&&!reasons.length&&!checks.length&&!gaps.length)return '';
 const records=checks.map(x=>{
  if(!x||x.code!=null&&x.code!==r.code||x.tradeDate!=null&&dateOf(x.tradeDate)!==day||
     !Number.isSafeInteger(x.updatedAt)||x.updatedAt>Date.now()||stamp(x.updatedAt).slice(0,10)!==day||
     r.quoteAt!=null&&x.updatedAt<r.quoteAt)return '<p>条件身份或时点待核对，未采用。</p>';
  return '<p>'+text(x.label||x.id)+' · '+num(x.value)+' '+text(x.operator)+' '+num(x.threshold)+
   '<br>'+text(x.source)+' · '+stamp(x.updatedAt)+'</p>';
 });
 return '<details class="pool-proof"><summary>入池评分及条件依据 · '+r.code+'</summary>'+
  kv([['原始分',num(r.rawScore)],['展示分',num(r.score)],['评分趋势',text(r.trendText)],
    ['报价来源',text(r.quoteSource)],['报价时间',stamp(r.quoteAt)],['涨速',num(r.speed,'%')],
    ['成交额',num(r.amount,' 元')],['距涨停',num(r.gapToLimit,'%')],
    ...(hasOrderSize?[]:[['主力净额',num(active?null:r.mainInflow,' 元')],['主力净占比',num(active?null:r.mainPct,'%')]])])+
  (hasOrderSize?orderSizeReadout(r,day,orderSizeEvidence(r,day)):'')+
  (r.fundsPercentOnly===true?'<p>仅取得原始资金占比，净额缺失。占比只供查阅，未计入评分。</p>':'')+
  (!hasOrderSize&&!active&&r.fundsMethod==='vendor-order-size-estimate'&&r.fundsSource==='eastmoney'?
    kv([['订单规模估算来源','东财'],['资金源时点',stamp(r.fundsSourceTimestamp)],['资金接收',stamp(r.fundsRetrievedAt)]]):'')+
  (active?'<h4>同花顺主动买卖估算 · 入池时观察</h4>'+kv([
    ['主动净买额',num(activeBound?r.activeNetAmt:null,' 元')],['主动净买占比',num(activeBound?r.activePct:null,'%')],
    ['来源更新',activeBound&&r.providerTimePrecision==='minute'?stamp(r.providerUpdatedAt).slice(0,16)+'（分钟）':stamp(activeBound?r.providerUpdatedAt:null)],['系统接收',stamp(activeBound?r.retrievedAt:null)]])+
    '<p>仅保留入池时的证据，不能用于当前主力资金判断。</p>':'')+
  reasons.map(s=>'<p>'+text(s)+'</p>').join('')+records.join('')+
  gaps.map(g=>'<p class="hint">尚缺依据 · '+text(g?.id)+' · '+text(g?.source)+'</p>').join('')+
  '<p class="hint">仅展示原池已记录的依据，不代表完整策略或交易授权。</p></details>';
}
// Show the existing scan as evidence within C03. It does not extend the 22-pool catalog.
function bigMoneySnapshot(snapshot){
 const pool=snapshot.bigMoney,a=pool?.fundsReview,day=dateOf(a?.day);
 const fieldDay=snapshot.snapshotFieldDays?.bigMoney;
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 if(!day||fieldDay!=null&&dateOf(fieldDay)!==day||!Array.isArray(pool.items)||pool.items.length>12||
    !count(a.asOf)||!count(a.publishAt)||a.asOf>a.publishAt||a.publishAt>Date.now()||
    stamp(a.asOf).slice(0,10)!==day||stamp(a.publishAt).slice(0,10)!==day||
    !count(a.shortlisted)||a.shortlisted>20||!count(a.expiredOrWithdrawn)||
    a.shortlisted-a.expiredOrWithdrawn<pool.items.length||!['em','ths','none'].includes(pool.source))return null;
 const counts=a.flowStatus;
 const keys=['eligible','amount-only','unverified','missing','conflict'];
 if(!counts||!Object.keys(counts).length||!Object.entries(counts).every(([k,v])=>keys.includes(k)&&count(v)))return null;
 const total=Object.values(counts).reduce((x,y)=>x+y,0);
 if(!Number.isSafeInteger(total)||total<a.shortlisted||pool.source==='em'&&!(counts.eligible>=a.shortlisted))return null;
 const label=pool.source==='em'?'东财按订单规模估算':pool.source==='ths'?'同花顺主动买卖估算':'量价筛选';
 const rows=sameDayRows(pool.items,day).filter(r=>{
  if(r.source!==pool.source||!Number.isSafeInteger(r.quoteAt)||!Number.isSafeInteger(r.receivedAt)||
     r.receivedAt>a.asOf||a.publishAt-r.quoteAt>600000||!Number.isFinite(r.price)||r.price<=0)return false;
  if(pool.source==='em')return r.candidateFlow?.checkedAt===a.asOf&&r.candidateFlow.status==='eligible'&&
    orderSizeEvidence(r,day).qualified&&r.mainInflow>0&&r.mainPct>0;
  if(r.mainInflow!=null||r.mainPct!=null||r.candidateFlow!=null)return false;
  if(pool.source==='ths')return r.fundsMethod==='vendor-active-order-estimate'&&activeOrderBound(r,day)&&
    r.retrievedAt<=a.publishAt&&a.publishAt-r.providerUpdatedAt<=180000&&
    Number.isFinite(r.activeNetAmt)&&r.activeNetAmt>0&&Number.isFinite(r.activePct)&&r.activePct>0;
  const speed=r.speedEvidence;
  return speed?.kind==='native'&&speed.field==='f22'&&speed.source==='eastmoney'&&speed.unit==='percent'&&
    speed.code===r.code&&speed.quoteAt===r.quoteAt&&speed.price===r.price&&Number.isFinite(r.speed)&&r.speed===speed.value;
 }).map(r=>({...r,fromPool:'大单流入观察',poolDay:day,poolSource:'state:bigMoney',
    heldRecord:true,canNotify:false,canTrade:false}));
 return {a,day,label,counts,total,rows,rejected:pool.items.length-rows.length};
}
function bigMoneyEvidence(snapshot){
 const report=bigMoneySnapshot(snapshot);
 const title='<details id="orderSizeScan"><summary>大单流入 · 扫描依据</summary>';
 if(!report)return title+'<p>缺少可核对的大单扫描回执。无法判断入池数量，待同日报价与资金来源核实。</p></details>';
 const {a,label,counts,total,rows,rejected}=report;
 const detail=rows.map(r=>'<div class="kv"><button class="btn text stock-link" data-code="'+r.code+
  '" data-review="order-size" onclick="openStock(this.dataset.code,this.dataset.review)">'+text(r.name)+' · '+r.code+
  '</button><span>入池价 '+num(r.price,' 元')+' · 加权分 '+num(r.bmScore)+'</span></div>'+poolJudgement(r)).join('');
 return title+kv([['入池口径',label],['扫描时点',stamp(a.asOf)],['发布时点',stamp(a.publishAt)],
  ['本批初筛',num(total)],['主力净额与占比可核',num(counts.eligible??0)],['仅净额可核',num(counts['amount-only']??0)],
  ['时点或口径未核',num(counts.unverified??0)],['未取得资金',num(counts.missing??0)],['同刻冲突',num(counts.conflict??0)],
  ['补资料时过期或撤回',num(a.expiredOrWithdrawn)],['入池可查',num(rows.length)],['入池依据不符',num(rejected)]])+
  (a.expiredOrWithdrawn||rejected?'<p>部分候选依据失效，本次排名不完整，待下一轮复核。</p>':'')+
  '<p>仅查入池当时依据。主动买卖和量价筛选均不能补作主力资金。资金缺失时无法核验原资金条件。</p>'+detail+'</details>';
}
function rulesBatch(m,day){
 if(!day||dateOf(m?.date)!==day||m.error||m.pending||m.ok===false||m.retrospective||m.withdrawn||m.conflict||
   ![m.scanned,m.evaluated,m.undecided,m.count,m.withoutInputs,m.candidates].every(n=>Number.isSafeInteger(n)&&n>=0)||
   m.scanned<1||m.evaluated!==m.scanned||m.candidates!==m.scanned+m.withoutInputs||m.undecided+m.count>m.evaluated||
   !Number.isSafeInteger(m.evaluatedAt)||m.evaluatedAt>Date.now()||stamp(m.evaluatedAt).slice(0,10)!==day||
   !Array.isArray(m.items)||m.items.length!==Math.min(m.count,12)||!Array.isArray(m.all)||
   m.all.length!==Math.min(m.evaluated,30)||sameDayRows(m.all,day).length!==m.all.length)return null;
 const validSample=r=>r?.evaluatedAt===m.evaluatedAt&&dateOf(r.tradeDate)===day&&dateOf(r.historyThrough)===day&&
   !r.retrospective&&fourteenReadout(r,day).startsWith('<details');
 if(!m.all.every(validSample)||!m.items.every(r=>validSample(r)&&r.pass)||sameDayRows(m.items,day).length!==m.items.length)return null;
 const passes=m.all.filter(x=>x.pass).slice(0,12);
 if(passes.some((r,i)=>m.items[i]?.code!==r.code||fourteenReadout(m.items[i],day)!==fourteenReadout(r,day))||m.items.some((r,i)=>i>=passes.length&&m.all.some(x=>x.code===r.code)))return null;
 const totals=[m.count,m.undecided,m.evaluated-m.count-m.undecided];
 if(['pass','unknown','fail'].some((v,i)=>m.all.filter(x=>x.verdict===v).length>totals[i]))return null;
 return m;
}
function poolReceipt(data,def,box){
 if(def[0]==='conditions'){
  const m=state.myrules,day=dateOf(data.snapshotDay);
  if(!day||day!==dateOf(m?.date)||day>state.marketClock.day)return;
  const samples=sameDayRows(m.all,day),batch=rulesBatch(m,day);
  const detail=document.createElement('details');detail.id='poolReceipt';
  detail.innerHTML='<summary>查看十四条件逐股判定 · '+samples.length+' 条可核记录</summary>'+
   kv([['策略归属日',text(day)],['批次计算',stamp(m.evaluatedAt)],['送评',num(m.scanned)],['完成判定',num(m.evaluated)],
    ['输入不足未送评',num(m.withoutInputs)],['送评范围内符合体系',num(batch?.count)],['结论待核对',num(batch?.undecided)]])+
   '<p>包含未入选和待核对样本，仅列原批次留存记录，不代表全市场覆盖。</p>'+
   samples.map(r=>'<h4>'+text(r.name)+' · '+r.code+'</h4>'+fourteenReadout(r,day)).join('');
  box.append(detail);return;
 }
 if(def[0]==='ztpre'||def[0]==='scan'){
  const pre=def[0]==='ztpre',p=pre?state.ztPreProg:state.trendScanProg,b=pre?state.ztPreBasis:state.trendScanBasis;
  const model=pre?state.ztPreModel:state.learnall;
  const attempted=Number.isSafeInteger(p?.t)&&p.t>0&&p.t<=Date.now(),ok=attempted&&p.ok===true&&data.status!=='unavailable';
  const detail=document.createElement('details');detail.id='poolReceipt';
  const count=v=>Number.isSafeInteger(v)&&v>=0?num(v):'未知';
  const status=ok?'最近扫描已返回':attempted?'本轮未完成':p?.t?'扫描时点待核对':'未见扫描回执';
  const items=[['来源',text('/api/state · '+def[3].slice(6))],['学习库',pre?'涨停前形态 ztpre':'全市场 learnall'],
   ['当前载入样本',model?.n>0?count(model.n):'缺少可核实样本'],['当前库版本',count(model?.ver)],
   ['扫描时间',stamp(p?.t)],['该轮样本数',ok?count(p.n):'未知'],['该轮模型版本',ok?count(p.ver):'未知'],
   ['枚举日线文件',ok?count(p.scanned):'未知'],['截取前入选数',ok?count(p.total):'未知'],
   ['原榜主要日线日',text(dateOf(b?.day))],['原榜预期日',text(dateOf(b?.expect))],['原榜同日数',count(b?.freshN)],['原榜基准分母',count(b?.totalN)]];
  if(pre){
   const rec=p?.ingest;
   const reasons={'legacy-index':'旧库只有行号，需原始日期锚点','window-gap':'日线窗口缺衔接记录','invalid-day-order':'日线日期重复或无序','invalid-cursor':'历史日期游标异常','incomplete-sample':'次日标签或指标证据不足','invalid-code':'证券代码待核','short-history':'预热历史不足'};
   items.push(['学习入库',text(({saved:'已核对',partial:'部分待核',unavailable:'无法读写'})[rec?.status]||'未见入库回执')],
    ['入库核对时间',stamp(rec?.at)],['核对证券',count(rec?.checked)],['本轮新增样本',count(rec?.added)]);
   if(rec?.reason)items.push(['入库异常',text(rec.reason)]);
   for(const [key,n] of Object.entries(rec?.groups||{}))items.push([reasons[key]||'原因未识别',count(n)+' 只']);
  }
  detail.innerHTML='<summary>模型与扫描依据 · '+status+'</summary>'+kv(items)+
   '<p>'+(!ok?'旧榜不能当成本轮结果。'+text(p?.error||'缺少有效扫描凭据。'):'')+
   '枚举文件数不等于有效判断数，未证实完整名册覆盖。当前模型不能替代原扫描版本。</p>';
  box.append(detail);return;
 }
 if(!def[3].startsWith('/api/'))return;
 const flag=x=>x===true?'是':x===false?'否':'未知';
 const items=[['来源',text(def[3]+(data.publishedOnly?'/published':''))],['归档日',text(dateOf(data.snapshotDay))],['冻结',flag(data.marketFrozen)],
  ['保留快照',flag(data.snapshotRetained)],['未获得归档',flag(data.freezeUnavailable)],['板块回退',flag(data.boardFallback)],
  ['来源声明数量',num(['intraday','wash'].includes(def[0])?
   poolReportedCount(data,def[0],closedPoolArchiveState(data,state.closeSession?.day)):data.count)],['说明',text(data.note||data.error)]];
 if(def[0]==='quant'){
  const c=data.scanCoverage;
  items.push(['原行情批次',stamp(data.stockSnapshotAt)],['分析时点',stamp(data.asOf)],
   ['原批次版本',text(data.stockSnapshotVersion)],['名册摘要',text(c?.rosterHash)],
   ['名册总数',num(c?.expectedListed)],['名册内缺报',num(c?.listedWithoutSource)],['名册外',num(c?.outsideListing)],['排名前剔除名册外',c?.rosterHash?num(c?.excludedOutsideListing):'无同批名册，待核对'],
   ['收到的行情行数',num(c?.receivedRows)],['代码无效',num(c?.invalidIdentifiers)],['重复行',num(c?.duplicateRows)],
   ['代码存在歧义',num(c?.ambiguousSymbols)],['报价无效',num(c?.invalidQuote)],['不在当前板块',num(c?.outsideBoard)],
   ['规则排除',num(c?.excludedByPolicy)],['缺历史',num(c?.missingHistory)],['历史无效',num(c?.invalidHistory)],
   ['实际判断',num(c?.evaluated)],['涨跌幅缺失（可重叠）',num(c?.missingPct)],['换手缺失（可重叠）',num(c?.missingTurnover)],
   ['时点缺失（可重叠）',num(c?.missingQuoteTime)],['来源缺失（可重叠）',num(c?.missingQuoteSource)],
   ['历史不足（可重叠）',num(c?.shortHistory)],['换手排名缺失（可重叠）',num(c?.missingTurnoverRank)],
   ['条件五板块依据',c?.rule5==='available'?'可用':c?.rule5==='not-evaluated'?'未判定':'未知'],
   ['全市场认证',flag(c?.fullMarketCertified)],['零命中已核实',flag(c?.zeroHitsVerified)]);
 }
 if(def[0]==='wash'){
  const c=data.washCoverage,r=c?.reasons;
  items.push(['预筛',num(data.total)],['深判',num(c?.judged)],['未判定',num(c?.unjudged)],
   ['行情不足',num(r?.quote)],['板块不足',num(r?.sector)],['缺历史',num(r?.history)],
   ['缺资金',num(r?.funds)],['延后',num(r?.deferred)],['计算异常',num(r?.error)]);
 }
 if(def[0]==='intraday'){
  const c=data.momentumScope;
  items.push(['原行情批次',stamp(data.stockSnapshotAt)],['统计交易日',text(c?.day)],
   ['同日名册摘要',text(c?.rosterHash)],['同日名册总数',num(c?.expectedListed)],
   ['名册内缺报',num(c?.listedWithoutSource)],['名册外股票',num(c?.outsideListing,' 只')],['名册外返回行数',num(c?.outsideRows,' 行')],
   ['全批收到的行情行数',num(c?.receivedRows)],['全批无效报价数',num(c?.invalidQuote)],
   ['全批合格报价数',num(c?.eligibleQuotes)],['分板后缺必需指标股票数',num(c?.missingInputs)],
   ['规则排除',num(c?.ruleExcluded)],['未判定',num(c?.undetermined)],['其中缺原生涨速',num(c?.missingSpeed)]);
 }
 if(def[0]==='auction'){
  const a=data.auctionEvidence;
  items.push(['竞价归属日',text(dateOf(a?.auctionDay))],['行情归属日',text(dateOf(a?.stockSnapshotDay))],
   ['竞价阶段',num(a?.phase)],['来源时间',stamp(a?.providerQuoteAt)],['采集时间',stamp(a?.capturedAt)],
   ['可用于竞价判断',flag(a?.eligibleForAuctionEvidence)],['实际成交额认证',flag(a?.executedAmountCertified)],
   ['实时认证',flag(a?.verifiedLive)],['核验依据',text(a?.reason)]);
 }
 if(data.publishedOnly)items.push(['采集批次',stamp(data.stockSnapshotAt)],['批次版本',text(data.stockSnapshotVersion)],['分析时点',stamp(data.asOf)],['实时认证','否，仅供观察']);
 if(def[0]==='matches')items.push(['快照标识',text(data.snapshotId)],['已扫描',num(data.totalScanned)],['已知命中股数',num(data.totalStocks)],
  ['信号数',num(data.totalSignals)],['还有分页',flag(data.hasMore)],['当前范围完整',flag(data.completeForScope)],['实时认证',flag(data.liveCertified)]);
 if(def[0]==='matches'&&data.source==='dated-close-scan'){
  items.push(['类型','仅收盘复算，非盘中原榜'],['当日名册',num(data.scan.counts.roster)],
   ['取得行情',num(data.scan.counts.observed)],['缺历史',num(data.scan.counts.missingHistory)]);
 }
 if(def[0]==='preseal')items.push(['交易日',text(dateOf(data.day))],['封板数',num(data.sealedN)],['封板前发现',num(data.preN)],['占在池比例',num(data.preRate,'%')]);
 if(def[0]==='shortline')items.push(['原池范围',text(shortlineScope(data))],['原批次',stamp(data.screening?.stockSnapshotAt)],
  ['候选来源',text(data.screening?.source)],['同批绑定',flag(data.screening?.bound)],
  ['规则排除',num(data.screening?.excluded)],['未判定',num(data.screening?.unjudged)],['生成时间',stamp(data.generatedAt)],['择时',text(data.timing?.label||data.timing?.status)],['周期',text(data.cycle?.label||data.cycle?.stage)]);
 const detail=document.createElement('details');detail.id='poolReceipt';
 detail.innerHTML='<summary>查看来源、快照与扫描范围</summary>'+kv(items)+'<p>来源记录不等于逐股有效覆盖。缺档时不能判作零命中。</p>';
 if(def[0]==='intraday')detail.innerHTML+='<p>'+(data.momentumScope?.rosterHash?
  '名册外股票不参与筛选，也不计入无效报价。':'本池缺少同日名册核对回执，不能据此判断覆盖率。')+'本次统计未做全市场认证。</p>';
 if(['quant','intraday'].includes(def[0])){
  const groups=data.sectorView;
  const valid=Number.isSafeInteger(data.asOf)&&data.asOf>0&&data.asOf<=Date.now()&&Array.isArray(groups)&&groups.length>0&&groups.length<=4&&!data.boardFallback&&
   !data.freezeUnavailable&&data.ok!==false&&!data.locked&&!data.needAuth&&
   groups.every(g=>typeof g?.name==='string'&&g.name.trim()&&!/^(未知|其他|暂无|待核验|行业待核实|未分类|全A|全市场|[-—]+)$/.test(g.name.trim())&&
    dateOf(g.heatEvidence?.day)&&g.heatEvidence.day===new Date(data.asOf+28800000).toISOString().slice(0,10).replace(/-/g,'')&&
    (g.heatEvidence.rank===null||Number.isSafeInteger(g.heatEvidence.rank)&&g.heatEvidence.rank>0)&&
    (g.heatEvidence.limitCount===null||Number.isSafeInteger(g.heatEvidence.limitCount)&&g.heatEvidence.limitCount>=0)&&
    (g.hot?g.heatEvidence.limitCount>0||g.heatEvidence.rank!==null&&g.heatEvidence.rank<=25:
      g.heatEvidence.limitCount===0&&g.heatEvidence.rank>25)&&
    Number.isSafeInteger(g.n)&&g.n>0&&Number.isFinite(g.avgPct)&&typeof g.hot==='boolean'&&
    Number.isSafeInteger(g.secScore)&&g.secScore===Math.round(g.n*10+Math.max(0,g.avgPct)*3+(g.hot?15:0)));
  detail.innerHTML+='<h4>板块强度 · '+(def[0]==='quant'?'本轮量化命中':'本轮动量展示样本')+'</h4>'+
   (valid?'<p>仅列板块和涨幅齐备的组，最多四组。组内只数 × 10 ＋ 正平均涨幅百分点 × 3 ＋ 热门加 15，四舍五入。仅反映原批次。</p>'+
     groups.map(g=>'<p>'+text(g.name)+' · '+num(g.n,' 只')+' · 平均涨幅 '+num(g.avgPct,'%')+
      ' · '+(g.hot?'热门加 15':'未加热门分')+' · 强度 '+num(g.secScore)+' · 依据日 '+text(g.heatEvidence.day)+' · 资金排名 '+num(g.heatEvidence.rank)+' · 涨停组内 '+num(g.heatEvidence.limitCount,' 只')+'</p>').join(''):
    '<p>缺少可核验的同范围板块评分，暂不排名。需补齐本轮板块、涨幅和热度依据。</p>');
 }
 archiveCheck(detail,def);box.append(detail);
}
// A provider total is not the denominator of a deduplicated multi-provider pool.
function reviewGroupCoverage(meta,items,day){
 const merged=meta?.completenessScope==='observed-provider-union';
 const count=Number.isSafeInteger(meta?.uniqueCount)&&meta.uniqueCount>=0?meta.uniqueCount:null;
 const retained=meta?.status==='retained'||items.some(r=>r.heldRecord===true);
 const scope=merged?'东财与财联社同日去重范围':meta?.source==='eastmoney'?'东财当日来源范围':'来源范围待核对';
 const finish=reason=>({complete:!reason,count,scope,retained,reason});
 if(!day||meta?.tradeDate!==day||!items.length||meta.providerComplete!==true||meta.partial===true||
    !['ready','retained'].includes(meta.status))return finish('缺少同日完整来源回执');
 if(count!==items.length||meta.rowCount!==count||new Set(items.map(r=>r.code)).size!==count||
    items.some(r=>r.tradeDate!==day||r.sourceTradeDate!==day||!/^\d{6}$/.test(r.code))||
    meta.invalidCount!==0||meta.duplicateCount!==0||meta.derivedCount!==0)
  return finish('记录数量、日期、重复项或推导记录待核对');
 if(!merged)return finish(meta.source==='eastmoney'&&meta.completenessScope==='provider-response-only'&&
   meta.totalCount===count&&meta.fetchedCount===count&&items.every(r=>r.src==='em')?null:'单源返回数量或来源待核对');
 const sources=meta.sources;
 if(!Array.isArray(sources)||sources.length!==2||meta.totalCount!==null||retained||
    meta.heldSourceRecordCount!==0||items.some(r=>r.currentSourceConfirmed!==true||
     !Array.isArray(r.sources)||!r.sources.length||r.sources.some(s=>!['eastmoney','cls'].includes(s))||
     new Set(r.sources).size!==r.sources.length))
  return finish('双源记录有留存或来源未确认，需重新核对');
 for(const name of ['eastmoney','cls']){
  const source=sources.find(s=>s?.source===name);
  const observed=items.filter(r=>r.sources.includes(name)).length;
  if(!observed||source?.status!=='available'||source.providerComplete!==true||source.tradeDate!==day||
     [source.totalCount,source.uniqueCount,source.fetchedCount].some(n=>n!==observed))
   return finish('分来源返回数与实际证券集合不符');
 }
 const both=items.filter(r=>r.sources.length===2).length;
 return finish(meta.intersectionCount===both&&meta.fetchedCount===count+both?null:'交集与去重分母不符');
}
function sourceReviewDetails(items,day,known){
 const opened=known.filter(r=>r.breakCount>0);
 const groupRows=new Map();
 for(const row of items){
  const sector=typeof row.sector==='string'?row.sector.trim():'';
  if(!sector||/^(未知|其他|暂无|待核验|行业待核实|全A|全市场|未分类|[-—]+)$/.test(sector))continue;
  if(!groupRows.has(sector))groupRows.set(sector,[]);
  groupRows.get(sector).push(row);
 }
 const meta=state.ztReviewPoolMeta;
 const audit=reviewGroupCoverage(meta,items,day),complete=audit.complete;
 const seal=row=>{
  const at=row.poolEvidence?.receivedAt??row.receivedAt;
  if(!Number.isSafeInteger(at)||at<=0||at>Date.now()||
    row.receivedAt!=null&&row.receivedAt!==at||row.poolEvidence?.tradeDate!=null&&dateOf(row.poolEvidence.tradeDate)!==day)return null;
  return firstSealTime(row.firstSeal,day,at);
 };
 const leaders=[],pending=[];
 const inputs=row=>levelLabel(archivedLevel(row))+' · 首封 '+text(seal(row)||'时点待核')+' · 成交额 '+num(row.amount,' 元')+' · 流通市值 '+num(row.floatCap,' 元');
 const waiting=(row,reason)=>pending.push('<p>'+link(row,'review')+' · '+text(row.sector)+' · 角色待判：'+reason+'<br>'+inputs(row)+'</p>');
 const grouped=new Set();
 for(const [sector,rows] of groupRows){
  const roles=complete&&rows.every(r=>archivedLevel(r)!=="unknown")?groupRoles(rows.map(r=>({...r,firstSeal:seal(r),level:r.limitUpCount,lb:null})),sector):new Map();
  for(const row of rows){
   grouped.add(row.code);
   const role=roles.get(row.code);
   if(role)leaders.push('<p>'+link(row,'review')+' · '+text(role.label)+' · '+text(role.evidence)+
     (role.also?'<br>'+text(role.also.label)+' · '+text(role.also.evidence):'')+'<br>'+inputs(row)+'</p>');
   else waiting(row,!complete?'原池完整性未确认':rows.length<2?'同组仅一只，缺比较对象':'现有板位、首封时序或金额与市值证据不能确定角色');
  }
 }
 for(const row of items)if(!grouped.has(row.code))waiting(row,'缺有效板块名称');
 const scope='<p class="hint">'+text(day)+' · '+text(audit.scope)+' · 去重分母 '+num(audit.count,' 只')+
  (audit.retained?' · 含启动后未复核记录':'')+'。仅反映来源档案。</p>'+
  (complete?'':'<p>原池完整性未确认 · '+text(audit.reason)+'</p>');
 const buttonList=opened.map(r=>'<p>'+link(r,'review')+' · 开板 '+r.breakCount+' 次 · 首封 '+text(r.firstSeal)+'</p>').join('');
 return '<details id="reviewReclosed"><summary>开板后回封记录 · '+(known.length?opened.length+' 只':'次数未知')+'</summary>'+scope+
  '<p>可核对开板次数 '+known.length+'/'+items.length+'。来源不含全部未回封股票，缺开板时点、原因与完整触板分母，封板率和炸板率待核验。</p>'+buttonList+'</details>'+
  '<details id="reviewGroups"><summary>题材分布与组内角色依据</summary>'+scope+
  '<p>按来源板块分组。分类名可能截短，缺跨日强度、联动与持续性证据，不能确认市场主线、全市场龙头或补涨关系。</p>'+
  [...groupRows].sort((a,b)=>b[1].length-a[1].length).map(([name,rows])=>'<p>'+text(name)+' · '+rows.length+' 只</p>').join('')+
  '<p>来源 '+text(meta?.source)+' · 接收 '+stamp(meta?.receivedAt)+' · 有角色依据 '+leaders.length+' 只 · 待判 '+pending.length+' 只。后排缺独立认定依据，不以跟风代替。</p>'+
  (leaders.join('')||'<p>没有可核对的组内角色依据。</p>')+
  (pending.length?'<details id="reviewRolesPending"><summary>逐股查看角色待判原因与原值</summary>'+pending.join('')+'</details>':'')+'</details>';
}
function trendDetails(r){
 const e=r.trendEvidence,day=dateOf(r.poolDay);
 const rowBound=sameDayRows([r],day).length===1;
 const proof=orderSizeEvidence(r,rowBound?day:null);
 const bound=rowBound&&e&&e.code===r.code&&Number.isSafeInteger(r.quoteAt)&&r.quoteAt>0&&e.quoteAt===r.quoteAt&&
  Number.isSafeInteger(e.computedAt)&&e.computedAt>=e.quoteAt&&e.computedAt<=Date.now()&&
  stamp(e.computedAt).slice(0,10)===day&&(proof.checkedAt===null||e.computedAt>=proof.checkedAt);
 const days=bound&&!e.proxy&&Number.isFinite(r.fund3dSum)&&Array.isArray(e.days)&&e.days.length===3&&e.days.every((d,i)=>d&&
  typeof d.date==='string'&&dateOf(d.date)===d.date&&(!i||e.days[i-1].date<d.date)&&d.unit==='CNY'&&Number.isFinite(d.main)&&
  d.source&&d.source===e.days[0].source&&Number.isSafeInteger(d.retrievedAt)&&d.retrievedAt>0&&d.retrievedAt<=e.quoteAt)
  &&e.days[2].date===dateOf(e.historyThrough)&&
  +(e.days.reduce((n,d)=>n+d.main,0)/10000).toFixed(0)===r.fund3dSum?e.days:null;
 const activeBuy='同花顺主动净买（外内盘估算，非主力净额）';
 const activeBound=bound&&r.fundSource==='ths'&&activeOrderBound(r,day);
 const basis=days?'三日供应商估算':bound&&e.proxy?'量价代理，未核实资金流入':activeBound?activeBuy:
  Number.isFinite(r.fund3dSum)?'三日汇总，缺原始明细':bound&&proof.qualified?'当日订单规模估算':'资金依据待核验';
 const flowReason=proof.qualified&&!bound?'趋势计算与当日资金记录的身份或时点未对齐。':null;
 return '<details class="trend-proof"><summary>趋势依据 · '+text(r.code)+'</summary>'+
  '<p>'+text(r.why||'缺入池说明')+'</p>'+kv([
   ['原始报价',stamp(r.quoteAt)],['计算时间',stamp(bound?e.computedAt:null)],
   ['通道',text(r.channel)],['趋势评分',num(r.trendScore)],['5日乖离',num(r.dev,'%')],
   ...[5,20,60].map(n=>[n+'日均线',num(r['ma'+n],' 元')]),
   ['20日涨幅',num(r.r20,'%')],['距60日高点回撤',num(r.dd60,'%')],['20日平均振幅',num(r.amp20,'%')],
   ['近8日小阳',num(r.yang8,' 天')],['最长连涨',num(r.runMax,' 天')],
   ['KDJ',text(r.kdj?.txt)],['分型',text(r.fenxing?.last)],['量价',text(r.volPrice?.kind)],
   ['历史来源',text(bound?e.historySource:null)],['历史截至',text(bound?e.historyThrough:null)],
   ['历史接收',stamp(bound?e.historyReceivedAt:null)],['资金依据',basis],
   ['三日净额（万元，取整）',num(r.fund3dSum)],[activeBuy,num(activeBound?r.activeNetAmt:null,' 元')],
   ...(r.fundSource==='ths'?[['主动净买占比',num(activeBound?r.activePct:null,'%')],
    ['主动买卖源时点',activeBound&&r.providerTimePrecision==='minute'?stamp(r.providerUpdatedAt).slice(0,16)+'（分钟）':stamp(activeBound?r.providerUpdatedAt:null)],
    ['主动买卖接收',stamp(activeBound?r.retrievedAt:null)]]:[])
  ])+orderSizeReadout(r,day,proof,flowReason)+(days?days.map(d=>'<p>'+text(d.date)+' · '+text(d.source)+' · '+num(d.main,' 元')+
   '<br>源时点 '+stamp(d.sourceTimestamp)+' · 接收 '+stamp(d.retrievedAt)+'</p>').join(''):
   '<p>缺同股同报价的完整三日明细，不据此确认连续流入。</p>')+'</details>';
}
// Display-only quote, kept separate from the pool's immutable entry price.
// Both the price and its time label expire with the original source clock.
function poolQuoteEvidence(row){
 if(!row.currentCardObservation||state.marketClock?.trading!==true||state.trading===false||state.closeSession||
    state.isSnapshot||row.poolDay!==state.marketClock.day)return '';
 const now=Date.now(),quote=independentCardQuote(state,row,now);
 const {current,reason}=projectCardPrices(row,quote,now);
 const proof=q=>num(q.price,' 元')+' · '+num(q.pct,'%')+' · '+text(q.quoteSource)+' · 源端 '+stamp(q.quoteAt)+' · 接收 '+stamp(q.receivedAt);
 if(current)return '<p class="hint" data-observation-expiry="'+(current.quoteAt+15001)+'">独立报价 · '+proof(quote)+' · 未独立核验</p>';
 const base=independentCardBaseQuote(state,row,now);
 if(base)return '<p class="hint" data-base-origin="'+base.quote.receivedAt+'" data-base-expiry="'+base.expiresAt+'">10 分钟基础观察 · '+proof(base.quote)+' · 即时判断须定向复取</p>';
 return '<p class="hint">'+text(reason)+'</p>';
}
function poolReadout(data,def,box){
 const archive=def[0]==='limits',day=dateOf(data.snapshotDay);
 const scope=closedPoolArchiveState(data,state.closeSession?.day);
 const raw=rowsFrom(data);
 const message=msg=>{box.textContent=msg+' · '+def[1]+' · '+def[3]};
 const outcome=emptyPoolOutcome(data,def[0],scope);
 if(data.freezeUnavailable===true||!raw.length&&outcome.state==='not-run')return message(outcome.label);
 if(def[0]==='auction'&&data.auctionEvidence?.stale===true&&!state.closeSession)
  return message(data.auctionEvidence.reason||'竞价依据待核实，暂不作为当日结果');
 if(!day||scope.state==='date-conflict'||day>state.marketClock.day)return message(raw.length?'日期缺失或冲突，已隔离':'缺可验证日期和扫描回执，不能判作零命中');
 const items=sameDayRows(raw,day);
 const rejected=raw.length-items.length;
 if(!items.length&&!rejected&&def[0]==='conditions'){
  const batch=rulesBatch(state.myrules,day);
  if(batch?.count===0)return message(day+' · 送评 '+batch.scanned+' 只，'+(batch.undecided||batch.withoutInputs?'未判定，尚无已确认命中':'送评范围内零命中')+'，结论待核对 '+batch.undecided+' 只，输入不足未送评 '+batch.withoutInputs+' 只。仅限本批次，非全市场结论');
 }
 if(!items.length)return message(rejected?'存在重复、冲突或跨日记录，未作为有效结果':day+' · '+outcome.label);
 const provider=archive?state.ztReviewPoolMeta?.source:def[3];
 selection=items.map(r=>({...r,fromPool:def[1],poolSource:provider,poolDay:day,archive}));
 const held=items.filter(r=>r.heldRecord||r.currentSourceConfirmed===false).length;
 const groups=new Map();
 for(const r of items)if(typeof r.sector==='string'&&r.sector.trim())groups.set(r.sector,(groups.get(r.sector)||0)+1);
 const known=items.filter(r=>Number.isSafeInteger(r.breakCount)&&r.breakCount>=0);
 const seals=items.filter(r=>Number.isFinite(r.sealAmount)&&r.sealAmount>=0);
 const levels=new Map();
 if(archive)for(const item of items){
  const level=archivedLevel(item);levels.set(level,(levels.get(level)||0)+1);
 }
 const ladder=[...levels].sort(([a],[b])=>(Number(a)||Infinity)-(Number(b)||Infinity));
 const probed=state.ztDayProbed===true?dateOf(state.ztDay):null;
 const stats=archive?kv([['复盘档案日',text(day)],['涨停池数据日探测',!probed?'未核实，仅看档案':probed===day?text(probed)+' · 与档案同日':text(probed)+' · 与档案分列'],
  ['无开板记录（次数为零）',known.length?known.filter(r=>r.breakCount===0).length+' / '+known.length+' 只有次数数据':'未知'],
  ['开板后回封',known.length?known.filter(r=>r.breakCount>0).length+' 只':'未知'],['封单合计',seals.length?num(seals.reduce((a,r)=>a+r.sealAmount,0),' 元')+'（'+seals.length+' 只）':'未知']])+
  '<p class="hint" id="limitLadder">原池连板分布 · '+ladder.map(([k,n])=>levelLabel(k)+' '+n+' 只').join(' · ')+'。按来源连续板数分组，未把统计天数或池外补充当作板位。</p>'+sourceReviewDetails(items,day,known):'';
 box.innerHTML='<p class="hint">'+day+' · '+text(provider)+' · 可查看 '+items.length+' 只 · 排除 '+rejected+' 条'+
  (def[0]==='quant'&&data.scanCoverage?.fullMarketCertified!==true?' · 仅限本次样本，未证实全市场覆盖':'')+
  (data.source==='dated-close-scan'?' · 收盘复算，非盘中原榜':'')+
  (data.publishedOnly?' · '+stamp(data.asOf)+' 观察记录，非实时价格':'')+(held?' · '+held+' 条为保留档案，启动后未复核':'')+(scope.state==='historical'?' · 历史交易日':'')+'</p>'+stats+
  '<div class="acts"><input id="poolFind" aria-label="池内搜索" placeholder="代码或名称"><select id="poolSector" aria-label="板块筛选"><option value="">全部板块</option></select>'+
  (archive?'<select id="poolLevel" aria-label="连板筛选"><option value="">全部板位</option></select>':'')+
  '<select id="poolOrder" aria-label="池内排序"><option value="original">来源顺序</option><option value="pct">涨幅从高到低</option><option value="sealAmount">封单从高到低</option></select></div><p class="hint" id="poolCount"></p><div id="poolRows"></div>';
 const level=$('#poolLevel');
 if(level){
  for(const [k,n] of ladder)level.add(new Option(levelLabel(k)+'（'+n+'）',k));
  level.value=levels.has(poolLevel)?poolLevel:'';
 }
 const find=$('#poolFind'),group=$('#poolSector'),order=$('#poolOrder');
 for(const [name,count] of [...groups].sort((a,b)=>b[1]-a[1]))group.add(new Option(name+'（'+count+'）',name));
 find.value=poolQuery;group.value=groups.has(poolGroup)?poolGroup:'';order.value=poolOrder;
 function paint(){
  poolQuery=find.value;poolGroup=group.value;poolLevel=level?.value||'';poolOrder=order.value;
  const subset=selection.filter(r=>(!poolLevel||archivedLevel(r)===poolLevel)&&(!poolGroup||r.sector===poolGroup)&&(r.code+' '+(r.name||'')).toLowerCase().includes(poolQuery.trim().toLowerCase()));
  const value=r=>Number.isFinite(r[poolOrder])?r[poolOrder]:-Infinity;
  if(poolOrder!=='original')subset.sort((a,b)=>value(b)-value(a));
  $('#poolCount').textContent='筛选结果 '+subset.length+' / '+selection.length+' · 价格为入池记录，详情报价另列';
  $('#poolRows').innerHTML=subset.map(r=>'<div class="kv">'+link(r,'pool')+'<span>'+(archive?levelLabel(archivedLevel(r))+' · ':'')+text(r.sector)+' · '+num(r.price,' 元')+' · '+num(r.pct,'%')+'</span></div>'+(def[0]==='trend'?trendDetails(r):'')+
   (['quant','intraday','auction'].includes(def[0])&&!data.marketFrozen&&!data.isSnapshot&&!data.snapshotRetained?poolQuoteEvidence(r):'')).join('');
  refreshQuoteLabels();
 }
 if(level)level.onchange=paint;
 find.oninput=group.onchange=order.onchange=paint;paint();
}
async function readPool(){
 const box=$('#poolBody'),def=POOLS.find(p=>p[0]===selectedPool);
 if(!box||!def)return;
 const [id,,,path,role]=def,turn=request;
 archiveFlight?.abort();
 box.parentElement.querySelector(':scope > .fy-match-history')?.remove();
 if(id==='matches'&&state.sessionRole==='edit'&&state.authenticated===true){
  archiveFlight=new AbortController();
  box.before(strategyHistory({state,api,signal:archiveFlight.signal,
   get role(){return state.authenticated===true?state.sessionRole:null;},selectStock:(code,row)=>openStock(code,row)}));
 }
 if(role==='edit'&&state.sessionRole!=='edit'){box.textContent='所有者身份待核验，未请求私密数据。';return}
 try{
  let data;
  if(id==='limits')data={items:review(),snapshotDay:state.ztReviewPoolMeta?.tradeDate};
  else if(id==='ranked')data=systemPicks(state);
  else if(path.startsWith('state:'))data=poolStateResult(def,state);
  else if(state.closeSession){
   data=state.closeSession.cards?.[id];
   if(!data){box.textContent='收盘快照未包含此池，未触发主动扫描。';return}
  }else{
   poolFlight=new AbortController();
   data=await api(path+(id==='matches'?'?limit=50':id==='wash'?'/published?board=all&max=30':'?board=all&max=50'),{signal:poolFlight.signal,timeoutMs:60000});
   if(turn!==request)return;
  }
  if(id==='matches'){
   try{data=poolMatchFirst(state,data,matchPage);matchPage=data;}
   catch(error){matchPage=null;throw error;}
  }
  try{
   requirePoolReady(data);
   const limit=(data.dailyWindow||id==='shortline'&&!state.closeSession)?poolExpiry(id,data):null;
   poolReadout(data,def,box);
   if(limit){
    if(!poolFlight||poolFlight.signal.aborted)poolFlight=new AbortController();
    const signal=poolFlight.signal;
    const repaint=()=>{if(!signal.aborted&&turn===request&&box.isConnected)box.textContent=limit.message;};
    if(Date.now()>=limit.deadline)return repaint();
    createExpiryRepaint({signal,repaint}).watch([limit.deadline]);
   }
  }
  catch(error){box.textContent='未取得可核验结果 · '+error.message;poolReceipt(data,def,box);return}
  poolReceipt(data,def,box);
  if(data.hasMore&&data.nextCursor&&data.snapshotId&&id==='matches'&&dateOf(data.snapshotDay)){
   if(!poolFlight||poolFlight.signal.aborted)poolFlight=new AbortController();
   const more=document.createElement('button');more.className='btn ghost';more.textContent='加载更多';box.append(more);
   more.onclick=async()=>{
    more.disabled=true;
    try{
     const next=await api(poolMatchUrl(state,data),{signal:poolFlight.signal});
     if(turn!==request)return;
     data=matchPage=poolMatchAppend(state,data,next);
     poolReadout(data,def,box);poolReceipt(data,def,box);
     if(data.hasMore&&data.nextCursor)box.append(more);
    }catch(e){if(turn===request)toast(e.message)}finally{more.disabled=false}
   };
  }
 }catch(e){if(turn===request)box.textContent='未取得可核验结果 · '+e.message}
}
function comparisonRows(){
 const c=state.limitCloseComparison;
 if(!c||c.day!==state.ztReviewPoolMeta?.tradeDate||c.day!==state.exchangeListing?.day||
    c.canTrade!==false||c.canNotify!==false||c.receivedAt!==state.exchangeListing?.quotes?.batchAt||
    !Array.isArray(c.extra)||!Array.isArray(c.quotePublishers)||c.verifiedIndependent!==false||
    c.source!=='eastmoney'||![c.receivedAt,c.providerReceivedAt].every(t=>Number.isSafeInteger(t)&&
     stamp(t).slice(0,10)===c.day&&t>=Date.parse(c.day+'T15:00:00+08:00')&&t<=Date.now())||
    ![c.reported,c.matched,c.conflicting,c.unknown].every(x=>Number.isSafeInteger(x)&&x>=0)||
    c.matched+c.conflicting+c.unknown!==c.reported)return null;
 return sameDayRows(c.extra,c.day).filter(r=>r.canTrade===false&&r.canNotify===false).map(r=>({
   ...r,fromPool:'收盘价核对 · 原池以外',poolSource:r.quoteSource,
   why:'来源池未收录，按原规则核对同日未复权收盘价。报价 '+stamp(r.quoteAt)+'，前收 '+num(r.preClose,' 元')+'，收盘 '+num(r.price,' 元')+'。'+(r.streakMissingReason||'不推断板位')+'。不计入原池或选股信号。'
 }));
}
function comparisonCard(){
 const c=state.limitCloseComparison,extra=comparisonRows();
 if(!c||!extra||!Array.isArray(c.extra)||extra.length!==c.extra.length||!c.reported||c.day!==state.ztReviewPoolMeta?.tradeDate)return '';
 return card('收盘价独立核对',text(c.day)+' · 东财来源池与原收盘快照 · 仅观察',
 kv([['东财接收',stamp(c.providerReceivedAt)+(c.retained?' · 保留档案':'')],['收盘批次接收',stamp(c.receivedAt)],
  ['收盘报价上游',text(c.quotePublishers.join('、')||'未核实')],['可比前剔除同上游',num(c.sameUpstream)],
  ['可比前剔除上游待核',num(c.unverifiedUpstream)],['东财收录',num(c.reported)],['同价',num(c.matched)],['冲突',num(c.conflicting)],['无法比对',num(c.unknown)],['可比收盘记录',num(c.compared)],['符合上市时长要求',num(c.screened)]])+
 '<p>按登记上游排除同源报价，未认证独立行情。'+(c.screened>0?'原池以外另有 '+extra.length+' 只符合封板价格条件。':'缺可筛查的异源收盘样本。')+
 '仅列出差异，不推断首板、主线或策略命中。</p>'+
 extra.map(r=>'<div class="kv">'+link(r,'comparison')+'<span>'+num(r.price,' 元')+' · '+num(r.pct,'%')+'</span></div>').join(''),'span12');
}
function sourceMeasurements(){
 const listing=displayRoster(),q=rosterQuotes(listing);
 if(!Array.isArray(q?.measurements)||!q.measurements.length)return '';
 const labels={price:'最新价',preClose:'前收',open:'开盘',high:'最高',low:'最低',volumeShares:'成交量（股）',amountYuan:'成交额（元）',turnover:'换手率',pct:'涨跌幅',floatCap:'流通市值（元）',mktcap:'总市值（元）'};
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 const venues={'沪市主板':'SSE','科创板':'SSE','深市主板':'SZSE','创业板':'SZSE','北交所':'BSE'};
 const boardNames=Object.keys(venues);
 const verified=listing.identity?.verifiedMembership===true&&listing.receivedAt<=q.batchAt&&
  /^[a-f0-9]{64}$/.test(listing.sha256)&&count(q.dated)&&q.dated<=listing.listed&&
  boardNames.every(b=>count(listing.byBoard?.[b]))&&boardNames.reduce((n,b)=>n+listing.byBoard[b],0)===listing.listed&&
  q.measurements.every(r=>count(r?.dated)&&typeof r.provider==='string'&&r.provider.trim())&&
  new Set(q.measurements.map(r=>r.provider)).size===q.measurements.length&&
  q.measurements.reduce((n,r)=>n+r.dated,0)===q.dated&&q.measurements.every(r=>{
   const c=r.boardCoverage;
   return c?.scope==='cn-a-share-observations'&&c.rosterSha256===listing.sha256&&c.day===listing.day&&c.batchAt===q.batchAt&&
    Array.isArray(c.rows)&&c.rows.length===boardNames.length&&new Set(c.rows.map(b=>b?.board)).size===boardNames.length&&
    c.rows.every(b=>b&&boardNames.includes(b.board)&&b.exchange===venues[b.board]&&b.listed===listing.byBoard[b.board]&&
      [b.dated,b.withVolume,b.zeroVolume,b.withAmount,b.withTurnover].every(count)&&b.dated<=b.listed&&
      b.withVolume<=b.dated&&b.zeroVolume<=b.withVolume&&b.withAmount<=b.withVolume-b.zeroVolume&&b.withTurnover<=b.withAmount)&&
    c.rows.reduce((n,b)=>n+b.dated,0)===r.dated;
  })&&boardNames.every(b=>q.measurements.reduce((n,r)=>n+r.boardCoverage.rows.find(x=>x.board===b).dated,0)<=listing.byBoard[b]);
 const markets=r=>verified?'<details data-venue-coverage><summary>沪深北 A 股 · 按板块核对</summary>'+
  '<p>同日唯一报价以各板块完整名册为分母。来源分工不同，未见报价不等于该源不支持，也不能推断行情授权。金额只计有成交且报送金额未与当笔高低价矛盾的记录。</p>'+
  r.boardCoverage.rows.map(b=>'<h4>'+b.board+'</h4>'+kv([['同日报价 / 板块名册',num(b.dated)+' / '+num(b.listed)],
   ['同股量价齐备',num(b.withVolume)],['其中成交量为零',num(b.zeroVolume)],
   ['其中有成交及金额',num(b.withAmount)],['其中有报送换手率',num(b.withTurnover)]])).join('')+'</details>':
  r.boardCoverage?'<p>来源与交易所名册未能逐项核对。</p>':'';
 const inputs=r=>Object.entries({speed:'来源涨速',volumeRatio:'供应商量比',fiveMinuteChangePct:'五分钟涨跌幅',
  mainInflow:'主力净额估算',mainPct:'主力净占比估算'}).map(([key,label])=>{
   const f=r.screeningFields?.[key],a=r.screeningAttribution?.[key];
   if(!f||!a||![f.present,f.zero,f.missing,f.noVerifiedField,f.invalid,f.unverified,f.notEligible,a.native,a.supplemented].every(count)||
     f.present+f.zero+f.missing+f.noVerifiedField+f.invalid+f.unverified+f.notEligible!==r.dated||
     a.native+a.supplemented!==f.present+f.zero)return '';
   return '<details data-screening-field="'+key+'"><summary>'+label+' · 初筛可核 '+num(f.present+f.zero)+' / '+num(r.dated)+'</summary>'+
    kv([['来源原报',num(a.native)],['同刻另笔补入（东财）',num(a.supplemented)],['其中零值',num(f.zero)],
      ['当前接口无已核字段',num(f.noVerifiedField)],['未提供',num(f.missing)],['值无效',num(f.invalid)],
      ['来源或时点未核',num(f.unverified)],['本批不符合初筛用途',num(f.notEligible)]])+'</details>';
  }).join('');
 return '<details class="card span12" id="sourceCoverage"><summary>同日行情 · 按来源核对字段与过期原因</summary>'+
   '<p class="hint">按原批次同日唯一代码统计。列出非零与零值，排除估算金额；单一来源未报冲突不能证明独立校验通过。</p>'+
   q.measurements.map(r=>'<h3>'+text(r.provider)+' · '+num(r.dated)+' 只</h3>'+
   '<p>来源时点 '+stamp(r.earliest)+' 至 '+stamp(r.latest)+' · 采集结束 '+stamp(q.batchAt)+'</p>'+
   '<p>有效成交量原始单位 · '+(Object.entries(r.volumeUnits||{}).map(([unit,count])=>text(({lots:'手（每手 100 股）',shares:'股',share:'股'})[unit]||unit)+' '+num(count)+' 只').join(' · ')||'未取得')+'</p>'+
   markets(r)+inputs(r)+exchangeTurnoverSummary(r,q,listing.day,{kv,num,stamp,text})+
   '<details><summary>旧版 15 秒时差诊断 · 不计基础失败</summary>'+kv([['到达时已过期',num(r.staleOnArrival)],['等待期间过期',num(r.expiredWhileWaiting)],['原批次时间窗内',num(r.inWindowAtBatch)]])+'</details>'+
   (r.zeroVolume?.length?'<details id="zero-'+text(r.provider)+'"><summary>来源报零成交量 · '+num(r.zeroVolume.length)+' 只</summary><p>不计入涨跌平，缺少公告不能推断停牌。点代码查看个股最新可查记录，注意核对时点。</p>'+
    r.zeroVolume.filter(x=>valid(x.code)).map(x=>'<div><button class="btn text" data-observed="'+x.code+'" onclick="openStock(this.dataset.observed)">'+x.code+'</button> · 来源 '+stamp(x.quoteAt)+' · 接收 '+stamp(x.receivedAt)+(x.zeroAmount?' · 成交额 0 元':'')+(x.invalidPrices?.length?' · 无效价格 '+x.invalidPrices.map(k=>text(labels[k])).join('、'):'')+'</div>').join('')+'</details>':'')+
   Object.entries(labels).map(([key,label])=>{
    const f=r.fields?.[key];
    return '<details id="measure-'+text(r.provider)+'-'+key+'"><summary>'+label+' · 来源有值 '+num(Number.isSafeInteger(f?.present)&&Number.isSafeInteger(f?.zero)?f.present+f.zero:null)+' / '+num(r.dated)+'</summary>'+
      kv([['非零',num(f?.present)],['来源零值',num(f?.zero)],['缺失',num(f?.missing)],['格式或单位无效',num(f?.invalid)],['估算',num(f?.estimated)],['冲突',num(f?.conflict)]])+'</details>';
   }).join('')).join('')+'</details>';
}
function displayRoster(){
 const l=state.exchangeListing,clock=state.marketClock;
 const day=dateOf(l?.day),today=dateOf(clock?.day);
 if(!day||day!==l.day||!today||day>today||clock.trading&&day!==today||
    stamp(l.receivedAt).slice(0,10)!==day)return null;
 return l;
}
function rosterQuotes(l){
 const q=l?.quotes;
 return l?.changes?.status!=='differences-pending'&&Number.isSafeInteger(l?.listed)&&l.listed>0&&
  stamp(q?.batchAt).slice(0,10)===l.day&&Number.isSafeInteger(q.evaluatedAt)&&q.evaluatedAt>=q.batchAt?q:null;
}
function rosterDetail(l,q){
 const count=n=>Number.isSafeInteger(n)&&n>=0?n:null;
 const labelCount=n=>num(count(n));
 const boards=['沪市主板','科创板','深市主板','创业板','北交所'];
 const parts=boards.map(name=>count(l.byBoard?.[name]));
 const verifiedBoards=l.changes?.status!=='differences-pending'&&parts.every(n=>n!==null)&&
  parts.reduce((sum,n)=>sum+n,0)===l.listed&&l.listed>0;
 const [shMain,star,szMain,gem,bse]=parts;
 const regions=verifiedBoards?[shMain+star,szMain+gem,bse]:[];
 const i=l.identity;
 const n=l.announcements;
 const announcements=n?.scope==='reported-suspension-intervals'&&n.source==='eastmoney-suspension-announcements'&&
  stamp(n.receivedAt).slice(0,10)===l.day?n:null;
 const change=l.changes;
 const prior=dateOf(change?.previousDay);
 const comparable=prior&&prior===change.previousDay&&prior<l.day&&
  ['reconciled','differences-pending'].includes(change.status);
 const codeList=codes=>Array.isArray(codes)&&codes.every(valid)&&new Set(codes).size===codes.length?codes:null;
 const changeRows=comparable?[
  ['名册新增',change.added],['从名册移除',change.removed],['待核新增',change.unexplainedAdded],['移除原因待核（退市未证）',change.unexplainedRemoved]
 ]:[];
 const absent=codeList(q?.absentCodes);
 const changes=comparable?'<h4>名册变化 · 对比 '+prior+'</h4>'+changeRows.map(([label,codes])=>{
  const rows=codeList(codes);
  return '<p style="overflow-wrap:anywhere">'+label+' '+num(rows?.length,' 只')+(rows?.length?' · '+rows.join('、'):'')+'</p>';
 }).join(''):'<p>名册变化待核对，缺少可比的前一期档案。</p>';
 return '<details id="rosterDetail"><summary>五板块、沪深北分母与名册变化</summary>'+
  '<h4>沪深北挂牌 A 股分母</h4>'+kv(['上交所','深交所','北交所'].map((name,k)=>[name,labelCount(regions[k])]))+
  kv(boards.map((name,k)=>[(name==='北交所'?'北交所板块':name),labelCount(verifiedBoards?parts[k]:null)]))+
  '<h4>名册身份与挂牌日期</h4>'+kv([
   ['普通 ST',labelCount(i?.st)],['*ST',labelCount(i?.starSt)],['当日上市',labelCount(i?.newListings)],
   ['剔除存托凭证',labelCount(i?.excludedDepositary)],['原档份数',labelCount(i?.archiveCount)],
   ['按交易所原档重算成员',i?.verifiedMembership===true?'一致':i?.verifiedMembership===false?'未确认':'未知']
  ])+'<p>ST、*ST 按挂牌简称识别，与所属板块和上市日期可重叠。挂牌分母按证券代码去重。上市日按名册日期字段核对。</p>'+
  '<h4>停复牌披露</h4>'+kv([
   ['东财停复牌披露记录',labelCount(announcements?.datedReportRows)],['披露停牌区间覆盖该日的名册证券',labelCount(announcements?.overlappingListed)],
   ['披露收取',announcements?stamp(announcements.receivedAt):'未知']
  ])+'<p>全市场实际停牌数待独立核对。停复牌披露仅代表来源收录的公告区间。</p>'+
  changes+'<p>仅凭名册移除无法确认退市。</p>'+
  '<h4>该交易日批次缺码</h4>'+kv([['名册内未返回',labelCount(q?.absent)]])+
  '<p style="overflow-wrap:anywhere">'+(absent&&absent.length===q.absent?(absent.length?absent.join('、'):'本批未发现缺码'):'本批缺码清单未知')+'</p>'+
  '<p>缺码按本批有无返回代码计。已返回但属于其他日期、冲突或无有效报价的记录另计。</p></details>';
}
function overview(){
 const l=displayRoster(),q=rosterQuotes(l);
 if(!l)return card('市场范围待核','缺可核对的交易所名册。','仍可搜索带日期的个股或查看历史复盘。','span12');
 const pending=l.changes?.status==='differences-pending';
 const b=q?.base10m;
 const base=b?.maxAgeMs===600000&&b.expected===l.listed&&b.checkedAt===q.evaluatedAt&&
   [b.eligible,b.expired,b.unverified].every(v=>Number.isSafeInteger(v)&&v>=0)&&b.eligible+b.expired+b.unverified===l.listed;
 const vals=[['名册',pending?null:l.listed],['同日报价',q?.dated],['涨',q?.rising,'up'],['跌',q?.falling,'down'],['平',q?.flat],['未判',q?.changeUnknown],['冲突',q?.conflict],['基础有效 · 10 分钟',base?b.eligible:null]];
 const head=text(l.day)+(l.day===state.marketClock.day?'':' · 保留交易日')+'　交易所名册';
 const times='<span>名册接收 '+stamp(l.receivedAt)+'</span>'+(q?'<span>采集结束 '+stamp(q.batchAt)+'　核对 '+stamp(q.evaluatedAt)+'</span>':'');
 const hint=pending?'名册变化待核对，暂缺经核对的挂牌分母。':!q?'缺少与名册同交易日的有效行情批次。':
  (base?'读取时基础覆盖 '+num(100*b.eligible/l.listed,'%')+' · 超过 10 分钟 '+num(b.expired)+' · 未核 '+num(b.unverified):
   '本批未核实 10 分钟基础覆盖')+'。涨跌统计按本批同日报价，可能含超窗记录。即时判断须定向复取，按原始时点复核 15 秒。';
 return '<section class="market-strip span12"><div class="ms-head"><b>'+head+'</b>'+times+'</div><div class="ms-grid">'+vals.map(([name,n,c])=>'<div class="ms-cell"><div class="ms-name">'+name+'</div><div class="ms-val '+(c||'')+'">'+num(n)+'</div></div>').join('')+'</div><p class="hint">'+hint+'</p>'+rosterDetail(l,q)+'</section>';
}
// The server calendar, retained data date and dashboard collection time
// have independent meanings. None of these is an individual quote timestamp.
function snapshotReadout(s){
 const day=dateOf(s.snapshotDay),clock=s.marketClock;
 const retained=s.snapshotDay==null||s.snapshotDay===''?'未提供':
   day&&day<=clock.day?day:'日期异常，待核对';
 const t=s.dashboard?.observedAt;
 const observed=t==null?'未知':Number.isSafeInteger(t)&&t>0&&Number.isSafeInteger(s.now)&&t<=s.now?
  stamp(t):'时点异常，待核对';
 return '服务端日期 '+text(clock.day)+' · '+(clock.trading?'交易时段内':'非交易时段')+
  ' · 快照日期 '+retained+' · 面板采集 '+observed+'（非个股报价时间）'+
  ' · 快照结构版本 '+num(s.snapshotSchemaVersion)+' · '+(s.sessionRole==='edit'?'所有者（本页只读）':'所有者身份待核验');
}
function render(){
 const page=PAGES.find(p=>p.id===cur)||PAGES[0];
 let body='';
 if(['command','market','pick','review'].includes(cur)){
  body=overview()+sourceMeasurements()+card('市场与选股','上海、深圳、北京 · 仅供查阅','<div class="acts"><button class="btn" id="limits" onclick="selectPool(\'limits\')">涨停复盘</button><button class="btn ghost" onclick="openSearch()">搜索股票</button><button class="btn ghost" onclick="location.reload()">刷新</button><button class="btn ghost" onclick="showDirectory()">40 卡目录</button></div>','span12');
  if(cur==='pick'||cur==='review')body+=poolCard();
  else body+=card('最近一次涨停复盘',text(state.ztReviewPoolMeta?.tradeDate)+' · 保留档案，非实时，点击查看封板依据',review().slice(0,6).map(r=>'<div class="kv">'+link(r,'review')+'<b>'+num(r.price,' 元')+'</b></div>').join('')||'暂无原始记录，需重新核对来源。','span12');
 }else if(cur==='twin'){
  const l=state.exchangeListing,m=state.marketRecovery;
  body=card('采集与恢复','仅展示当前所有者的服务端记录',kv([['会话',text(state.sessionRole)],['快照结构版本',num(state.snapshotSchemaVersion)],['名册接收',stamp(l?.receivedAt)],['数据日',text(l?.day)],['恢复阶段',text(m?.phase)],['最近成功',stamp(m?.lastSuccessAt)]])+'<p>市场缺项 · '+text(m?.missingFields?.join('、'))+'</p>','span12');
 }else if(cur==='radar'){
  const r=state.opportunityRadar;
  const now=Date.now(),progress=publicationProgress(r,now);
  body=card('机会雷达','来源日期 '+text(r?.day)+' · '+stamp(r?.asOf),
   kv([['快照任务状态',text(scanReadout(r,now)[0])],['已处理 / 名册',progress?progress.processed+'/'+progress.listed:'待核验'],
    ['实算 / 名册',progress?progress.evaluated+'/'+progress.listed:'待核验'],['全市场核验','未确认']])+
   '<div id="radarLinks">'+((r?.items||[]).filter(row=>valid(row?.code)).map(row=>'<button class="btn text stock-link" data-code="'+row.code+'">'+text(row.name)+' · '+row.code+'</button>').join('')||'没有可展示的信号证据，待盘中扫描，不能判定全市场无命中。')+'</div>','span12');
 }else if(!modules[cur]){
  body=card(page.name,'暂无可用数据','本页暂缺对应的真实数据、权限或操作回执。未接通内容不提供判断或写入。<button class="btn ghost" onclick="showDirectory()">40 卡目录</button><div class="acts"><a class="btn ghost" href="/nova/tianshu.html?live=1">打开原版</a></div>','span12');
 }
 if(cur==='review'||cur==='market'||cur==='pick'&&selectedPool==='limits')body+=comparisonCard();
 if(cur==='strategy'||cur==='radar'||cur==='twin')body+=acquisitionPanel();
 if(cur==='twin')body+=card('来源监测','独立区分传输、原始时点和业务质量','<div id="runtimeDiag"></div>','span12');
 body+=panelMarkup();
 const clockNote=['command','market','radar'].includes(cur)?'<br><span id="snapshotReadout">'+snapshotReadout(state)+'</span>':'';
 const cadenceNote=cur==='command'?'<br><span id="cadenceReadout">'+cadenceReadout(state)+'</span><br><span id="speedCoverageReadout">'+speedCoverageReadout(state)+'</span>':'';
 const evidenceLink=cur==='command'?' <button class="btn ghost sm" id="inspectDiag">核对字段、时点与来源</button>':'';
 main.innerHTML=head(page,'绯曜 FAYO · 北京时间 · 只读，不执行交易和发送'+clockNote+cadenceNote+evidenceLink)+'<div class="grid">'+body+'</div>';
 if(cur==='command')$('#inspectDiag').onclick=()=>{
  go('twin');
  $('#runtimeDiag')?.scrollIntoView({block:'start'});
 };
 if(cur==='radar'){
  const snapshot=state.opportunityRadar;
  const rows=(snapshot?.items||[]).filter(row=>valid(row?.code));
  main.querySelectorAll('#radarLinks button').forEach((b,i)=>b.onclick=()=>openRadarStock(b.dataset.code,{...rows[i],radarDay:snapshot.day}));
 }
 if($('#poolBody')){readPool();void mountSelection();}
 mountPanel();
}
function openStock(code,context){
 if(!navigationReady||backPending||!valid(code))return;
 const selected=(context?.radar===true||context?.commandObservation===true)&&context.code===code?context:context==='comparison'?(comparisonRows()||[]).find(r=>r.code===code):context==='pool'?selection.find(r=>r.code===code):context==='order-size'?bigMoneySnapshot(state)?.rows.find(r=>r.code===code):context==='yes'?review().find(r=>r.code===code):null;
 go('stock',false,()=>{origin=selected||null;current=code});
}
function analysisPanel(d){
 const day=dateOf(d.historyThrough),brief=d.brief,w=d.wash;
 const selector='<label>历史日线核查 <select id="focusDate" aria-label="历史日线核查"><option value="">选择交易日</option></select></label><div id="focusBody" aria-live="polite"></div>';
 if(!day||!brief||dateOf(brief.date)!==day||day!==dateOf(d.asOf))
  return card('策略与量价证据','缺少同日分析','<p>'+text(d.historyReason||'分析日期无法核对，暂不展示结论。')+'</p>'+
   '<button id="retryAnalysis" type="button" class="btn ghost">重新读取分析</button>'+selector,'span12');
 const yes=value=>value===true?'是':value===false?'否':'未知';
 const signals=Array.isArray(brief.buy)?brief.buy.filter(b=>dateOf(b.date)===day):null;
 const reasons=Array.isArray(w?.reasons)?w.reasons.filter(r=>typeof r.text==='string'&&r.text.trim()):[];
 const verdict=({mixed:'方向不明确',wash:'偏洗盘',distribute:'偏出货',neutral:'中性'})[w?.verdict];
 return card('策略与量价证据',day+' · '+text(d.historySource)+' · 日线接收 '+stamp(d.historyReceivedAt)+' · 仅作历史观察',
  stockResearchLines(d,d.code).map(line=>'<p data-stock-research>'+text(line)+'</p>').join('')+
  '<div id="issuerEvidence"></div><p class="hint" data-ma-basis>均线按截至该交易日的日线收盘价做算术平均，含当日。'+
   (d.historyPriceBasis==='qfq'?'前复权':'复权口径待核对')+' · 计算于 '+stamp(d.maCalculatedAt)+' · 样本不足时显示未知。</p>'+
  kv([...[5,10,20,60].map(n=>['日线 MA'+n,num(d.ma?.['ma'+n],' 元')]),['收盘高于 MA5',yes(brief.above5)],['收盘高于 MA10',yes(brief.above10)],['MA20 上行',yes(brief.ma20Up)],
   ['做 T 区（高低差 ÷ 收盘 ≥ 4%）',yes(brief.t)],['趋势锁仓标记',yes(brief.lock)],
   ['当日算法标记',signals?num(signals.length,' 条'):'未知']])+
  (signals||[]).map(b=>'<p>'+text(b.label)+' · '+num(b.price,' 元')+' · '+text(b.type)+'</p>').join('')+
  '<h3>量价研判 · '+text(reasons.length&&verdict?verdict:'依据不足')+'</h3>'+
  reasons.map(r=>'<p>'+text(r.text)+'</p>').join('')+
  '<p class="hint">资金流 · '+text(d.flowWhy|| (d.flow?'取得资金记录':'未取得'))+'。未取得当时的策略版本与完整扫描证据前，不据此判断正式入选。</p>'+
  selector,'span12');
}
let focusTurn=0,detailQuote=null;
function closeMeasuresPanel(m,code,date,bar,receipt){
 if(!m||m.code!==code||m.tradeDate!==date||m.source!=='tencent'||m.scope!=='market-close'||
    m.historySource!=='tx'||m.historySource!==receipt.source||m.historyReceivedAt!==receipt.receivedAt||
    m.retrospective!==true||m.canTrade!==false||m.canTrain!==false||m.canNotify!==false||
    bar.periodComplete!==true||bar.volumeStatus!=='reported'||m.price!==bar.close||m.volumeShares!==bar.volumeShares||
    !Number.isFinite(m.price)||m.price<=0||!Number.isSafeInteger(m.volumeShares)||m.volumeShares<=0||
    m.amountUnit!=='CNY'||m.turnoverUnit!=='percent')return '';
 const closeAt=Date.parse(date+'T15:00:00+08:00'),dayEnd=Date.parse(date+'T23:59:59.999+08:00');
 if(![m.quoteAt,m.receivedAt,m.publishedAt,m.historyReceivedAt].every(at=>Number.isSafeInteger(at)&&at>=closeAt&&at<=dayEnd)||
    m.receivedAt<m.quoteAt||m.publishedAt<m.receivedAt||m.historyReceivedAt<closeAt+600000||
    m.availableAt!==Math.max(m.receivedAt,m.publishedAt,m.historyReceivedAt)||
    !Number.isSafeInteger(m.checkedAt)||m.checkedAt<m.availableAt||m.checkedAt>Date.now()||
    ![m.quoteRecordId,m.snapshotVersion].every(id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id)))return '';
 const amountLabels={within:'实报金额在按日内高低价折算的区间内',review:'实报金额超出折算区间，待核对',unknown:'折算精度不足，待核对',unusable:'金额口径不符或有冲突，未采用',missing:'来源未提供实报金额',
  different:'实报金额与日线实报不同，待核对'};
 const turnoverLabels={consistent:'与复算值保留两位小数一致',different:'实报与复算值或日线实报不同，待核对',
  unknown:'缺少复算依据，待核对',unusable:'换手口径不符或有冲突，未采用',missing:'来源未提供实报换手率'};
 if(typeof m.amountStatus!=='string'||!Object.hasOwn(amountLabels,m.amountStatus)||
    typeof m.turnoverStatus!=='string'||!Object.hasOwn(turnoverLabels,m.turnoverStatus)||
    (['missing','unusable'].includes(m.amountStatus)?m.amountYuan!==null:!Number.isFinite(m.amountYuan)||m.amountYuan<0)||
    (['missing','unusable'].includes(m.turnoverStatus)?m.turnover!==null:!Number.isFinite(m.turnover)||m.turnover<0)||
    (m.floatCapYuan!==null&&(!Number.isFinite(m.floatCapYuan)||m.floatCapYuan<=0)))return '';
 const recomputed=m.floatCapYuan===null?null:m.volumeShares*m.price/m.floatCapYuan*100;
 if(recomputed===null?m.recomputedTurnover!==null:!Number.isFinite(recomputed)||
    !Number.isFinite(m.recomputedTurnover)||m.recomputedTurnover<0||
    Math.round(recomputed*100)!==Math.round(m.recomputedTurnover*100))return '';
 const consistent=m.turnover!==null&&recomputed!==null&&Math.round(recomputed*100)===Math.round(m.turnover*100);
 if((m.turnoverStatus==='consistent'&&!consistent)||(m.turnoverStatus==='unknown'&&recomputed!==null))return '';
 // An intact quote identity does not bind the amount or turnover labels.
 // Check each positive claim against the chart already on screen. Keep
 // disagreements visible without deleting the other field's evidence.
 const cents=value=>{
  if(!Number.isFinite(value)||value<=0)return null;
  const n=Math.round(value*100);
  return Number.isSafeInteger(n)&&n/100===value?n:null;
 };
 const low=cents(bar.low),high=cents(bar.high),amount=cents(m.amountYuan);
 const inside=low!==null&&high!==null&&amount!==null&&bar.low<=bar.close&&bar.close<=bar.high&&
    Number.isSafeInteger(high*m.volumeShares)&&amount>=low*m.volumeShares&&amount<=high*m.volumeShares;
 const amountCheck=m.amountStatus==='within'&&(!inside||bar.amountYuan!=null&&bar.amountYuan!==m.amountYuan)?
    '成交额核对结果与当前日线不符，待核对':amountLabels[m.amountStatus];
 const turnoverCheck=m.turnoverStatus==='consistent'&&bar.turnover!=null&&
    (!Number.isFinite(bar.turnover)||Math.round(bar.turnover*100)!==Math.round(m.turnover*100))?
    '换手核对结果与当前日线不符，待核对':turnoverLabels[m.turnoverStatus];
 return '<div data-close-measures><h4>腾讯收盘实报 · 盘后复盘</h4>'+
  kv([['原交易日',date],['收盘报价',num(m.price,' 元')],['成交量',num(m.volumeShares,' 股')],['同日流通市值',num(m.floatCapYuan,' 元')],
   ['腾讯实报成交额',num(m.amountYuan,' 元')],['成交额核对',amountCheck],
   ['腾讯实报换手率',num(m.turnover,'%')],['复算换手率',recomputed===null?'未知':(Math.round(recomputed*100)/100).toFixed(2)+'%'],
   ['换手率核对',turnoverCheck],['原始报价时点（北京时间）',stamp(m.quoteAt)],['报价接收',stamp(m.receivedAt)],
   ['快照发布',stamp(m.publishedAt)],['腾讯日线接收',stamp(m.historyReceivedAt)],['证据首次可知',stamp(m.availableAt)],['核实时点',stamp(m.checkedAt)]])+
  '<p style="overflow-wrap:anywhere">凭证编号 · '+text(m.quoteRecordId)+'<br>快照版本 · '+text(m.snapshotVersion)+'</p>'+
  '<p>腾讯日线与收盘报价同源对照，独立验证尚缺。换手率按成交股数 × 收盘价 ÷ 流通市值 × 100% 复算。成交额单列来源实报，日线估算额另有口径。仅供盘后复盘。</p>'+
  exchangeTurnoverPanel(m,dayEnd,{kv,num,stamp,text})+'</div>';
}
function wireHistory(code,rows,volumeMAUnit,receipt){
 const select=$('#focusDate'),body=$('#focusBody');
 if(!select)return;
 focusTurn++;body.textContent='';
 select.replaceChildren(new Option('选择交易日',''));
 for(const r of [...rows].reverse())select.add(new Option(r.date,r.date));
 select.onchange=async()=>{
  const t=++focusTurn,turn=request,date=select.value;
  const minuteSpeed=$('#stockMinuteSpeed');
  if(minuteSpeed)minuteSpeed.hidden=!!date||minuteSpeed.dataset?.historicalPage==='true';
  body.textContent=date?'核对日线…':'';
  if(!date)return;
  try{
   let data=null;
   try{data=await api('/api/kline-marks?code='+code+'&date='+date);}catch{}
   if(t!==focusTurn||turn!==request)return;
   const bar=rows.find(row=>row.date===date);
   if(!bar)throw Error();
   // A second request can observe a revised adjusted bar on the same day.
   // Never bind that explanation to the previously loaded chart.
   const anchor=data?.focusBar;
   const equal=data?.ok===true&&data.code===code&&dateOf(data.asOf)===date&&dateOf(data.focus?.date)===date&&
    typeof receipt?.source==='string'&&!!receipt.source.trim()&&data.historySource===receipt.source&&
    Number.isSafeInteger(receipt.receivedAt)&&receipt.receivedAt>0&&receipt.receivedAt<=Date.now()&&
    data.historyReceivedAt===receipt.receivedAt&&data.priceBasis==='qfq'&&anchor?.date===date&&[anchor.code,anchor.symbol,data.focus.code,data.focus.symbol].every(v=>v==null||v===code)&&
    ['open','close','high','low','volume','volumeUnit','volumeShares','volumeStatus','amount','amountYuan','amountUnit','amountMethod','amountStatus','turnover','periodComplete','adjustedPreviousClose','changeBasis','chg','pct','amp']
     .every(key=>anchor[key]===bar[key]);
   const brief=equal&&typeof data.focus.brief==='string'&&data.focus.brief.trim()?
    data.focus.brief+' · '+(data.flowWhy||'仅展示当日简析'):
    data?.ok===true&&!equal?'简析与图表的证券、日期、来源、接收时间或价量口径不一致，待核对。下列仅为原图表记录。':
    '简析暂不可用，保留已加载日线。恢复后可重新选择日期。';
   const m=equal?data.poolMeasures:null;
   const fromPool=m&&m.source==='eastmoney'&&m.scope==='eastmoney-limit-up-pool'&&
    m.code===code&&m.tradeDate===date&&m.historySource==='tx'&&m.historySource===receipt.source&&
    m.historyReceivedAt===receipt.receivedAt&&Number.isSafeInteger(m.receivedAt)&&
    m.receivedAt>=Date.parse(date+'T15:00:00+08:00')&&m.receivedAt<=Date.parse(date+'T23:59:59.999+08:00')&&
    m.availableAt===Math.max(m.historyReceivedAt,m.receivedAt)&&Number.isSafeInteger(m.checkedAt)&&
    m.checkedAt>=m.availableAt&&m.checkedAt<=Date.now()&&bar.periodComplete===true&&bar.volumeStatus==='reported'&&
    m.price===bar.close&&m.volumeShares===bar.volumeShares&&Number.isSafeInteger(m.volumeShares)&&m.volumeShares>0&&
    m.turnoverUnit==='percent'&&m.amountUnit==='CNY'&&Number.isFinite(m.reportedTurnover)&&m.reportedTurnover>0&&
    Number.isFinite(m.floatCapYuan)&&m.floatCapYuan>0&&
    Math.round(m.volumeShares*m.price/m.floatCapYuan*10000)===Math.round(m.reportedTurnover*100)&&
    (m.turnover===null||bar.turnover==null&&m.turnover===m.reportedTurnover)&&
    (m.amountYuan===null||bar.amountYuan==null&&Number.isFinite(m.amountYuan)&&m.amountYuan>0)&&
    m.retrospective===true&&m.canTrain===false&&m.canNotify===false&&m.canTrade===false;
   const review=equal?data.dailyReview:null;
   const closeAt=Date.parse(date+'T15:00:00+08:00');
   const turnoverLabels={check:'与原值一致，仍待独立核实',different:'与原值不同，待核对',reported:'候选来源单方实报',missing:'候选来源未报'};
   const showReview=review&&review.source==='ashareapi'&&review.scope==='historical-research'&&
    review.code===code&&review.tradeDate===date&&review.historyReceivedAt===receipt.receivedAt&&
    receipt.receivedAt>=closeAt&&bar.periodComplete===true&&Number.isSafeInteger(review.receivedAt)&&
    review.receivedAt>=closeAt&&review.receivedAt<=Date.now()&&
    ['lots','shares'].includes(review.volumeBasis)&&typeof review.turnoverStatus==='string'&&Object.hasOwn(turnoverLabels,review.turnoverStatus)&&
    (['missing','different'].includes(review.turnoverStatus)?review.turnover===null:Number.isFinite(review.turnover)&&review.turnover>=0)&&
    ['different','same','unchecked'].includes(review.amountStatus)&&
    review.canTrade===false&&review.canNotify===false&&review.canTrain===false;
   const poolAmount=fromPool&&m.amountYuan!=null;
   const amountNeedsCheck=showReview&&review.amountStatus==='different';
   const amountLabel=(poolAmount?'东财归档实报成交额':'日线实际成交额')+
    (amountNeedsCheck&&(poolAmount||bar.amountYuan!=null)?'（待核对）':'');
   const metrics=[['开盘',num(bar.open,' 元')],['最高',num(bar.high,' 元')],['最低',num(bar.low,' 元')],['收盘',num(bar.close,' 元')],
    ['成交量',num(bar.volumeShares,' 股')],[amountLabel,num(bar.amountYuan??(fromPool?m.amountYuan:null),' 元')],
    [fromPool&&m.turnover!=null?'东财归档换手率':'日线换手率',num(bar.turnover??(fromPool?m.turnover:null),'%')],
    ...[5,10,20].map(n=>[n+' 日均量',num(volumeMAUnit==='shares'&&bar.periodComplete===true?bar['volumeMA'+n]:null,' 股')])];
   if(bar.changeBasis==='qfq-adjacent-session')metrics.push(['前一交易日收盘',num(bar.adjustedPreviousClose,' 元')],
    ['涨跌额',num(bar.chg,' 元')],['涨跌幅',num(bar.pct,'%')],['振幅',num(bar.amp,'%')]);
   body.innerHTML='<p>'+text(date)+(bar.periodComplete===true?'':' · 未确认完整，仅供查档')+' · '+text(brief)+'</p>'+
    '<p>日线前复权 · 均量含当日 · 涨跌幅及振幅以相邻交易日前复权收盘为分母 · 金额排除估算值</p>'+kv(metrics);
   if(fromPool)body.innerHTML+='<div data-daily-pool-proof><h4>东财涨停归档 · 历史字段补充</h4>'+
    kv([['原交易日',text(date)],['补充字段',[m.turnover!=null?'换手率':'',m.amountYuan!=null?'成交额':''].filter(Boolean).join('、')],
     ['归档收盘价',num(m.price,' 元')],['同日流通市值',num(m.floatCapYuan,' 元')],
     ['归档接收',stamp(m.receivedAt)],['腾讯日线接收',stamp(m.historyReceivedAt)],['两份证据齐备',stamp(m.availableAt)],
     ['交叉核对',stamp(m.checkedAt)]])+
    '<p>补充成交额按归档实报列示，未独立验证。原日线简析未改写。用当日成交股数 × 归档收盘价 ÷ 同日流通市值 × 100 核对换手率，保留两位小数一致。只供查档，不回填历史信号。</p></div>';
   if(equal&&data.closeMeasures)body.innerHTML+=closeMeasuresPanel(data.closeMeasures,code,date,bar,receipt);
   if(showReview)body.innerHTML+='<div data-supplement-review><h4>AShareAPI · 历史候选复核</h4>'+
    kv([['观察交易日',text(review.tradeDate)],['候选数据接收（北京时间）',stamp(review.receivedAt)],
     ['候选来源实报换手率',num(review.turnover,'%')],['换手率核对',turnoverLabels[review.turnoverStatus]],
     ['成交量单位',review.volumeBasis==='lots'?'文档标为股，观察值以手计（不采纳成交量）':'观察值以股计（不采纳成交量）']])+
    '<p>汇集多个上游，来源是否独立待核实。仅供历史研究。'+
    (amountNeedsCheck?'候选来源与原记录的成交额有差异，保留原实报值并标记待核对，暂不计入已核实数据。':'')+'</p></div>';
   const q=detailQuote;
   if(q?.code===code&&q.tradeDate===date&&q.priceBasis==='unadjusted'&&q.quoteSource&&bar.periodComplete===true&&
      Number.isSafeInteger(q.quoteAt)&&Number.isSafeInteger(q.receivedAt)&&q.receivedAt>=q.quoteAt&&q.receivedAt<=Date.now()&&
      stamp(q.quoteAt).slice(0,10)===date&&stamp(q.quoteAt).slice(11,16)>='15:00'){
    const match=q.price===bar.close&&q.open===bar.open&&q.high===bar.high&&q.low===bar.low&&
      Number.isSafeInteger(q.volumeShares)&&q.volumeShares===bar.volumeShares;
    const units={lots:' 手',shares:' 股','手':' 手','股':' 股','万手':' 万手'};
    const sourceVolume=Object.hasOwn(units,q.volumeUnit)?num(q.volume,units[q.volumeUnit]):'未知';
    const diff=Number.isSafeInteger(q.volumeShares)&&Number.isSafeInteger(bar.volumeShares)?
     num(q.volumeShares-bar.volumeShares,' 股'):'未知';
    // Keep the distinct original scales even for sub-lot differences.
    // Never impute the adjusted series from the quote or infer rounding.
    const separate=match?'':'<p>两种口径的价量未能对齐，保留各自记录，不补写日线。差异原因待核对。</p>'+
     kv([['不复权开盘',num(q.open,' 元')],['不复权最高',num(q.high,' 元')],['不复权最低',num(q.low,' 元')],
      ['不复权报价',num(q.price,' 元')],['来源成交量',sourceVolume],['折合股数',num(q.volumeShares,' 股')],
      ['股数差（报价减日线）',diff]]);
    body.insertAdjacentHTML('beforeend','<h3>同日不复权观察 · '+text(q.quoteSource)+'</h3><p>原始 '+stamp(q.quoteAt)+' · 接收 '+stamp(q.receivedAt)+
     ' · 不用于实时判断</p>'+separate+kv([['来源报送成交额',num(q.amountUnit==='CNY'&&q.amountMethod==='reported'?q.amountYuan:null,' 元')],
       ['来源换手率',num(q.turnover,'%')],['不复权前收',num(q.preClose,' 元')]])+
     '<p style="overflow-wrap:anywhere">报价编号 · '+text(q.quoteRecordId)+'</p>');
   }
  }catch{if(t===focusTurn&&turn===request)body.textContent='没有可核实的同股同日日线简析，请重新选择。'}
 };
}
function wireTrackingArchive(code,turn){
 const button=$('#readTracking'),out=$('#trackingArchive');
 button.onclick=async()=>{
  if(button.disabled)return;
  button.disabled=true;out.textContent='正在核对原量化归档…';
  try{
   const data=await api('/api/quant-picks?archiveOnly=1');
   if(turn!==request||!out.isConnected||code!==current)return;
   if(data.locked){out.textContent='当前身份无权核对。';return}
   if(data.ok===false||data.isMock||data.simulated||data.freezeUnavailable||data.snapshotRetained===false||!Array.isArray(data.items)){
    out.textContent='原量化归档缺失或无效，跟踪状态未知。';return;
   }
   if(!data.items.some(item=>(item?.code||item?.symbol)===code)){
    out.textContent='量化首屏归档未含该股，不能据此判断是否命中或是否已通知。';return;
   }
   const report=data.forwardTracking;
   if(report&&(!Number.isSafeInteger(report.observedAt)||report.feed?.source!=='imported'||report.feed?.priceBasis!=='unadjusted')){
    out.textContent='缺少原始导入来源、未复权口径或实际观察时点，暂不展示。';return;
   }
   out.replaceChildren(forwardObservationPanel(projectForwardTracking(report,code)));
  }catch{out.textContent='原量化归档读取失败，未取得跟踪证据。'}
  finally{button.disabled=false}
 };
}
function sameAnalysisHistory(code,d,chart){
 const meta=chart?.dataQuality;
 return !!chart&&meta?.securityIdentity==='matched'&&chart.code===code&&chart.period==='day'&&chart.priceBasis==='qfq'&&
  d?.code===code&&d.historyThrough===chart.asOf&&Number.isSafeInteger(meta?.receivedAt)&&
  meta.receivedAt>0&&meta.receivedAt<=Date.now()&&d.historyReceivedAt===meta.receivedAt&&
  typeof meta.source==='string'&&!!meta.source.trim()&&d.historySource===meta.source;
}
function closedRulesPanel(code,d,chart){
 const r=d?.fourteenReview,q=d?.currentQuote;
 if(d?.quoteReview?.status==='conflict')return '报价冲突，未采用复算结果。';
 if(!r||r.status!=='available'){
  const reason=text(r?.reason||'缺少可核验的同日收盘报价或日线，未复算。');
  const a=r?.archivedInputs,b=a?.board,meta=chart?.dataQuality;
  if(!a||r.status!=='unavailable'||!sameAnalysisHistory(code,d,chart)||r.retrospective!==true||
     r.canTrade!==false||r.canNotify!==false||r.canTrain!==false||a.code!==code||a.tradeDate!==chart.asOf||
     a.source!==meta.source||a.receivedAt!==meta.receivedAt||a.priceBasis!=='qfq'||meta.learningEligible!==true||
     !Number.isSafeInteger(a.evaluatedAt)||a.evaluatedAt>Date.now()||a.receivedAt>a.evaluatedAt||
     !q||q.code!==code||!q.quoteRecordId||!(q.tradeDate>a.tradeDate)||stamp(q.quoteAt).slice(0,10)!==q.tradeDate||
     !Number.isSafeInteger(q.quoteAt)||!Number.isSafeInteger(q.receivedAt)||q.receivedAt<q.quoteAt||q.receivedAt>a.evaluatedAt||
     meta.dailyBarFinalityUsable!==true||stamp(a.receivedAt).slice(0,10)!==a.tradeDate||
     b?.source!=='eastmoney'||b.code!==code||b.tradeDate!==a.tradeDate||!Number.isSafeInteger(b.receivedAt)||
     stamp(b.receivedAt).slice(0,10)!==a.tradeDate||b.receivedAt<Date.parse(a.tradeDate+'T15:00:00+08:00')||
     b.receivedAt>a.evaluatedAt||!Number.isFinite(b.price)||b.price!==chart.rows?.at(-1)?.close||
     !Array.isArray(a.items)||a.items.length!==14||
     a.items.some((v,i)=>v?.i!==i+1||typeof v.name!=='string'||typeof v.ok!=='boolean'||
       (v.unknown===true?v.ok:![3,4,9,10,11,13].includes(v.i))))return reason;
  const ix9=a.items[8],ix11=a.items[10];
  if(!ix9.unknown&&(ix9.val?.lb!==b.limitUpCount||ix9.val?.brk!==b.breakCount)||
     !ix11.unknown&&ix11.val!==b.limitUpCount)return reason;
  const format=v=>v==null?'未知':typeof v==='object'?Object.entries(v).map(([k,x])=>text(k)+' '+text(x)).join(' · '):text(v);
  return '<p>'+reason+'</p><details class="rule-proof"><summary>仅核对 '+text(a.tradeDate)+' 的十四项输入 · '+
   a.items.filter(x=>!x.unknown).length+' 项有独立依据</summary>'+
   kv([['日线来源',text(a.source)+' · 前复权'],['日线接收',stamp(a.receivedAt)],['东财涨停池接收',stamp(b.receivedAt)],
    ['开板次数',num(b.breakCount)],['连板数',num(b.limitUpCount)],['封单金额',num(b.sealAmount,' 元')],
    ['成交金额',num(b.amount,' 元')],['规则版本',text(a.evaluatorVersion)],['核对时点',stamp(a.evaluatedAt)]])+
   a.items.map(v=>'<p><b>'+v.i+' · '+text(v.name)+' · '+(v.unknown?'未判定':v.ok?'单项满足':'单项不满足')+
    '</b><br>'+text(v.note)+'<br>原始值 '+format(v.val)+'</p>').join('')+
   '<p>第 9、11 条按当日涨停池核对，其余有据项按当日前复权日线计算。未使用后一天的报价或市值，不用于筛选、通知或学习。</p></details>';
 }
 if(!sameAnalysisHistory(code,d,chart)||r.code!==code||q?.code!==code||r.retrospective!==true||
    r.canTrade!==false||r.canNotify!==false||r.canTrain!==false||r.historyPriceBasis!=='qfq'||
    !q.quoteRecordId||q.quoteRecordId!==r.quoteRecordId||r.quoteAt!==q.quoteAt||r.receivedAt!==q.receivedAt||
    r.inputSource!==q.quoteSource||q.price!==r.price||q.tradeDate!==r.tradeDate||r.tradeDate!==d.historyThrough||
    r.historyThrough!==d.historyThrough||r.historyReceivedAt!==d.historyReceivedAt||r.historySource!==d.historySource||
    !Number.isSafeInteger(r.evaluatedAt)||!Number.isSafeInteger(r.quoteAt)||r.quoteAt<Date.parse(r.tradeDate+'T15:00:00+08:00')||
    !Number.isSafeInteger(r.receivedAt)||r.receivedAt<r.quoteAt||!sameDayRows([q],r.tradeDate).length)
  return '报价、日线或复算记录未能对齐，暂不展示。';
 const b=r.board;
 if(b&&(b.code!==code||b.tradeDate!==r.tradeDate||b.source!=='eastmoney'||b.price!==r.price||
    !Number.isSafeInteger(b.receivedAt)||b.receivedAt>r.evaluatedAt||stamp(b.receivedAt).slice(0,10)!==r.tradeDate||
    b.receivedAt<Date.parse(r.tradeDate+'T15:00:00+08:00')))return '涨停记录未能对齐，暂不展示。';
 if(b&&(boardWindowMismatch(b.windowDays,b.limitUpCount)||
    b.limitUpCount!=null&&(!Number.isSafeInteger(b.limitUpCount)||b.limitUpCount<1)||
    b.breakCount!=null&&(!Number.isSafeInteger(b.breakCount)||b.breakCount<0)))
  return '涨停记录的连板数、统计区间或开板次数未能对齐，暂不展示。';
 const items=Array.isArray(r.items)?r.items:[];
 const rule9=items.find(item=>item?.i===9),rule11=items.find(item=>item?.i===11);
 if(rule9&&!rule9.unknown&&(b?.limitUpCount==null||b.breakCount==null||
    rule9.val?.lb!==b.limitUpCount||rule9.val?.brk!==b.breakCount)||
    rule11&&!rule11.unknown&&(b?.limitUpCount==null||rule11.val!==b.limitUpCount))
  return '第 9、11 条与原始涨停记录未能对齐，暂不展示。';
 const industry=b?.industry,strategy=b?.strategySector;
 const hasName=name=>typeof name==='string'&&!!name.trim();
 const sameBoardGroup=(group,scope)=>{
  if(group.scope!==scope||group.tradeDate!==b.tradeDate||group.receivedAt!==b.receivedAt||!hasName(group.name)||group.name.trim()==='未知'||
     !Array.isArray(group.members)||!Number.isSafeInteger(group.reportedCount)||group.reportedCount<group.members.length)
   return false;
  const codes=new Set();
  for(const member of group.members){
   if(!valid(member?.code)||!hasName(member.name)||codes.has(member.code))return false;
   codes.add(member.code);
  }
  return codes.has(code);
 };
 if(industry!=null&&!sameBoardGroup(industry,'eastmoney-limit-up-pool'))
  return '东方财富原始行业记录未能对齐，暂不展示。';
 if(strategy!=null&&(!sameBoardGroup(strategy,'mapped-strategy-sector')||
    !Number.isSafeInteger(strategy.threshold)||strategy.threshold<1||
    industry!=null&&industry.reportedCount!==strategy.reportedCount||
    strategy.ztCount!==(strategy.members.length>=strategy.threshold?strategy.members.length:null)))
  return '第 5 条策略题材记录未能对齐，暂不展示。';
 const rule5=items.find(item=>item?.i===5);
 if(rule5?.ok===true&&(!strategy||strategy.ztCount===null||rule5.val?.zt!==strategy.ztCount))
  return '第 5 条原判定与策略题材记录未能对齐，暂不展示。';
 const board=b?'<p>第 9、11 条另据东方财富涨停池 · '+stamp(b.receivedAt)+(b.retained?' · 保留档案，启动后未复核':'')+'</p>'+
   kv([['连板数',num(b.limitUpCount,' 板')],['原始统计区间',num(b.windowDays,' 天')],['开板次数',num(b.breakCount,' 次')],
    ['封单金额',num(b.sealAmount,' 元')],['涨停池成交额',num(b.amount,' 元')]]):'';
 const members=group=>'<p>'+group.members.map(member=>text(member.name)+'（'+text(member.code)+'）').join('、')+'</p>';
 const industryReview=industry?'<p>东方财富涨停池 · 原始行业 '+text(industry.name)+' · '+stamp(industry.receivedAt)+'（北京时间）</p>'+
  kv([['同标签观察只数',num(industry.members.length,' 只')],['全池来源返回总数',num(industry.reportedCount,' 只')]])+
  members(industry)+'<p class="hint">非市场全量，仅作同标签观察，不折算第 5 条。</p>':'';
 const strategyReview=strategy?'<p>第 5 条策略题材 · '+text(strategy.name)+' · 系统题材归类 · 涨停记录来自东方财富涨停池 · '+stamp(strategy.receivedAt)+'（北京时间）</p>'+
  kv([['同题材观察只数',num(strategy.members.length,' 只')],['全池来源返回总数',num(strategy.reportedCount,' 只')],
   ['涨停数门槛',num(strategy.threshold,' 只')],['达到门槛的涨停数',num(strategy.ztCount,' 只')]])+members(strategy):'';
 return '<p>'+text(r.tradeDate)+' · 收盘 '+num(r.price,' 元')+' · 按当日定稿日线与收盘记录复算，非当时入池依据。未取得的输入保留未判定。</p>'+board+industryReview+strategyReview+
  (Number.isFinite(r.profitRatio)?'<p>第 10 条获利盘 · 按最近至多 90 根日线换手估算 '+num(r.profitRatio*100,'%')+'</p>':'')+
  '<p style="overflow-wrap:anywhere">报价记录 '+text(r.quoteRecordId)+'</p>'+fourteenReadout(r,r.tradeDate);
}
async function detail(code,recovered=null){
 detailQuote=null;
 const turn=++request;
 main.innerHTML='<p role="status">正在核对 '+code+' 行情与日线…</p>';
 try{
 let d=recovered?.analysis;
 if(!d)try{d=await api('/api/analyze?code='+code);}
 catch(error){
  if(turn!==request)return;
  // The chart and pool have separate receipts. Do not use these paths
  // after access denial, identity change or a rejected business result.
  if(error?.status===403){
   main.innerHTML='<button class="btn" onclick="goBack()">返回</button><p>当前身份无权查看个股分析，已停止读取。</p>';return;
  }
  if(error?.body?.locked||error?.body?.needAuth||error?.body?.invalid||error?.body?.needPassword||
     !([502,503,504].includes(error?.status)||error?.name==='TypeError'||error?.name==='TimeoutError'))throw error;
  d={code,name:origin?.code===code?origin.name:null,historyStatus:'analysis-outage',
    historyReason:'分析接口暂不可用。仅列独立读取的日线和原入池记录，不能确认策略命中。'};
 }
 if(turn!==request)return;
 if(d.code!==code||d.currentQuote&&d.currentQuote.code!==code)throw Error('证券不匹配');
 const disputed=d.quoteReview?.status==='conflict';
 detailQuote=disputed?null:d.currentQuote;
 const conflictLabels={speed:'原生涨速（%）',volumeRatio:'供应商量比',fiveMinuteChangePct:'五分钟涨跌幅（%）',price:'价格（元）',pct:'涨跌幅（%）',preClose:'前收（元）',high:'最高（元）',low:'最低（元）',open:'开盘（元）',amountYuan:'成交额（元）',volumeShares:'成交量（股）',turnover:'换手率（%）',floatCap:'流通市值',mktcap:'总市值',priceBasis:'复权口径'};
 const conflictFields=Object.keys(conflictLabels).filter(k=>d.quoteReview?.conflictFields?.includes(k));
 const q=detailQuote||{},review=q.closeReview,r=origin?.code===code?origin:null;
 const archive=review?.retrospective===true&&review.canTrade===false&&review.canNotify===false&&
  review.code===code&&review.tradeDate===q.tradeDate&&q.quoteRecordId&&review.quoteRecordId===q.quoteRecordId&&
  review.quoteAt===q.quoteAt&&review.volumeStats?.quoteAt===q.quoteAt&&review.volumeStats.status==='close'&&
  Number.isSafeInteger(review.computedAt)&&review.volumeStats.historyReceivedAt>q.quoteAt&&
  review.volumeStats.historyReceivedAt<=review.computedAt&&review.computedAt<=Date.now()?review:null;
 const v=archive?.volumeStats||q.volumeStats||{},levels=archive?archive.levels:q.levels;
 const metrics=[['前收',num(q.preClose)],['开盘',num(q.open)],['最高',num(q.high)],['最低',num(q.low)],['成交量',num(q.volumeShares,' 股')],['成交额',q.amountStatus==='reported'&&q.amountMethod==='reported'&&q.amountUnit==='CNY'?num(q.amountYuan,' 元')+'（实报）':
  q.amountStatus==='conflict'?'未知（量额或口径冲突）':q.amountStatus==='unverified-zero'?'未知（无法核对零值）':
  q.amountStatus==='estimate'?'未知（估算非实报）':'未知'],['换手率',num(q.turnover,'%')],[archive?'盘后复算量比':v.status==='close'?'收盘量比':'盘中量比',num(v.status==='close'?v.dayVolumeMultiple:v.liveVolumeRatio)],['流通市值',num(Number.isFinite(q.floatCap)?q.floatCap/1e8:null,' 亿')],[archive?'复盘支撑':'支撑',num(levels?.supports?.[0]?.price)],[archive?'复盘压力':'压力',num(levels?.resistances?.[0]?.price)]];
 const fieldProofs=nativeQuoteFields(q);
 metrics.push(['涨跌额',num(q.change,' 元')],['振幅',num(q.amplitudePct,'%')],['总市值',num(Number.isFinite(q.mktcap)?q.mktcap/1e8:null,' 亿')],
  ['原时点涨速',num(fieldProofs.speed?.value,'%')],['原时点五分钟涨跌幅',num(fieldProofs.fiveMinuteChangePct?.value,'%')],
  ['原时点供应商量比',num(fieldProofs.volumeRatio?.value,' 倍')]);
 const levelsHtml=['supports','resistances'].map((key,i)=>(levels?.[key]||[]).map(level=>
  '<p>'+(i?'压力':'支撑')+' '+num(level.price,' 元')+' · '+text(level.status)+' · 距现价 '+num(level.distancePct,'%')+'</p>'+
  (level.reasons||[]).map(reason=>'<p class="hint">'+text(({ 'swing-low':'波段低点','swing-high':'波段高点'})[reason.kind]||reason.kind)+' · '+text(reason.date)+' · 确认日 '+text(reason.confirmed)+' · 相对前五日均量 '+num(reason.volumeVsPrior5,' 倍')+'</p>').join('')).join('')).join('');
 const basis=card('量价计算依据',(archive?'盘后复算 '+stamp(archive.computedAt)+' · 日线晚于报价收到，不作为当时信号依据。':'')+'量价历史截至 '+text(v.historyThrough)+' · '+text(v.historySource)+' · 接收 '+stamp(v.historyReceivedAt),
 '<p class="hint">涨跌额按现价减前收计算，振幅按最高与最低价之差除以前收计算。测算于 '+stamp(q.measuredAt)+'。原时点涨速和五分钟涨跌幅分别列示，供应商量比与本地量比分开核对。</p>'+
 (q.amountRangeStatus==='review'?'<p class="hint" data-amount-warning>成交额待核对。报送金额除以股数超出同笔未复权高低价范围。保留报送值，未计算成交额倍数。请复核来源的金额精度与单位。</p>':'')+
 (q.tencentFieldCheck?.candidateOnly===true&&q.tencentFieldCheck.quoteAt===q.quoteAt&&q.tencentFieldCheck.receivedAt===q.receivedAt?
  '<p data-tx-ratio-check>腾讯报价第 49 号字段与本地量比核对 · '+text(({'same-at-2dp':'两位小数一致',different:'数值有差异，待核对'})[q.tencentFieldCheck.comparison]||'缺少有效对照')+
  '。供应商口径未确认，不参与评分。</p>':'')+
 Object.values(fieldProofs).map(f=>'<p style="overflow-wrap:anywhere">'+text(f.source)+' · '+text(f.field)+' · 原始 '+stamp(f.quoteAt)+' · 接收 '+stamp(f.receivedAt)+' · '+text(f.recordId)+'</p>').join('')+
 kv([['前五日均量',num(v.avgVolume5,' 股')],['前十日均量',num(v.avgVolume10,' 股')],['前二十日均量',num(v.avgVolume20,' 股')],['累计交易分钟',num(v.tradingMinutes)],['全日成交量 ÷ 前五日均量',num(v.dayVolumeMultiple)],['盘中量比',num(v.liveVolumeRatio)],['五日均量 ÷ 二十日均量',num(v.averageVolume5To20)],['成交额 ÷ 前五日均额',num(v.amountMultiple)],['换手率 ÷ 前五日均换手率',num(v.turnoverMultiple)],['量价变化',text(v.volumeChange)+' · '+text(v.priceChange)]])+
 '<p class="hint" id="ratioBasis">行情时点 '+stamp(v.quoteAt)+' · 收盘量比按全日成交量除以前五个完整交易日均量。盘中量比按累计成交量除以同期基准（前五日均量 × 已交易分钟 ÷ 240）。换手率倍数单列。'+
 (v.status==='close'?'已收盘，仅显示收盘量比。':text(v.reason||''))+
 (v.amountMultiple==null||v.turnoverMultiple==null?' 金额或换手率缺少可核对的当日值或有效五日基准时，对应倍数保留未知。':'')+'</p>'+
 '<p>支撑与压力 · 历史截至 '+text(levels?.throughDay)+'</p>'+(levelsHtml||text((archive||q).levelReason||'缺少已确认的历史价位')),'span12');
 const hits=Array.isArray(r?.hit)?r.hit.filter(h=>h&&typeof h.text==='string'&&h.text.trim()):[];
 const profitSource=({'snapshot-ratio':'原快照比例','snapshot-percent':'原快照百分数','turnover-model':'近90根日线换手筹码估算'})[r?.profitRatioBasis];
 const profitText=hits.length&&r?.fromPool&&Object.hasOwn(r,'profitRatioBasis')?kv([
  ['六条件获利盘',profitSource&&Number.isFinite(r.profitRatio)&&r.profitRatio>=0&&r.profitRatio<=1?num(100*r.profitRatio,'%'):'未知'],
  ['获利盘口径',text(profitSource||'缺可核验输入')],['原始报价',stamp(r.quoteAt)],['报价来源',text(r.quoteSource)],
  ['日线截至',text(r.historyThrough)],['日线接收',stamp(r.historyReceivedAt)]
 ]):'';
 const hitText=poolJudgement(r)+profitText+hits.map(h=>'<p>'+text(h.id)+' · '+text(h.text)+'</p>').join('');
 const limitArchive=r&&(r.archive||!r.fromPool);
 const limitReason=limitArchive?limitReasonEvidence(r,r.reason,r.poolDay||r.tradeDate):null;
 const archiveReason=limitReason?'涨停原因 · '+limitReason.reason+' · '+reviewSupplier(limitReason.reasonSource)+' · '+limitReason.reasonDay+
  (r.reasonSourceStatus==='retained'?' · 保留档案':''):'未取得可核对的同日涨停原因';
 const openingCount=limitArchive&&(!Number.isSafeInteger(r.breakCount)||r.breakCount<0)?null:r?.breakCount;
 const evidence=r?.radar?kv([['雷达交易日',text(r.poolDay)],['首次来源',text(r.poolSource)],['原始行情',stamp(r.quoteAt)],
  ['首次发现',stamp(r.firstDiscoveredAt)],['首次价格',num(r.price,' 元')],['阶段',text(r.stage)],['策略版本',text(r.strategyVersion)]])+
  '<p style="overflow-wrap:anywhere">归档标识 · '+text(r.signalId)+'</p><p>仅列原始观察，缺少策略条件不得推断命中。</p>':r?kv([['来源',text(r.poolDay||r.tradeDate)+' · '+text(r.src||r.poolSource)],['入口',text(r.fromPool||'涨停复盘')],['归档价',num(r.price,' 元')],['来源状态',r.heldRecord||r.currentSourceConfirmed===false?'启动后未复核，保留档案':'来源记录'],['记录接收',stamp(r.receivedAt)],['板块',text(r.sector)],...(r.archive||r.poolEvidence?[
   ...archiveBoardReadout(r),['池内成交额',num(r.amount,' 元')],['池内换手率',num(r.turnover,'%')],['流通市值',num(r.floatCap,' 元')]
  ]:[]),['首次封板',text(r.firstSeal)],['开板次数',num(openingCount,' 次')],['封单金额',num(r.sealAmount,' 元')]])+hitText+'<p>'+text(limitArchive?archiveReason:r.why||r.reason||r.pathWhy||(hits.length||r.reasons?.length||r.poolSource==='state:myrules'?'仅列原池判断记录，未作交易判断':'缺少具体判断依据，不能推断策略命中'))+'</p>':'当前入口没有携带涨停复盘证据。请从对应交易日的涨停复盘进入，其他策略命中需独立证据。';
 const historical=r?.archive||r?.heldRecord||[r?.poolDay,r?.tradeDate,q.tradeDate].some(day=>day!=null&&dateOf(day)!==state.marketClock.day);
 const minuteSpeed=historical?'':'<div id="stockMinuteSpeed" class="card span12" data-code="'+code+'">'+fastMoveReadout(fastMoveFrame??state,code)+'</div>';
 main.innerHTML=head(PAGES.find(p=>p.id==='stock'),'行情与历史入池依据分时点显示')+
 '<section class="stock-hero"><div class="sh-top"><div class="sh-id"><span class="sh-name">'+text(d.name)+'</span> <span class="sh-code">'+code+'</span><div class="sh-sub">'+text(q.quoteSource)+' · '+stamp(q.quoteAt)+' · '+text(q.priceBasis)+' · 仅作原时点观察</div><div class="hint" style="overflow-wrap:anywhere">'+
 (q.quoteRecordId?'报价编号 '+text(q.quoteRecordId)+' · ':'')+
 observationStatus(q,disputed)+'</div></div><button class="btn ghost sm" onclick="openSearch()">切换股票</button></div>'+
 (disputed?'<details><summary>冲突原价 · 不参与判断</summary>'+(d.quoteReview.observations||[]).map(x=>'<p style="overflow-wrap:anywhere">'+text(x.quoteSource)+' · '+stamp(x.quoteAt)+' · '+num(x.price,' 元')+' · '+text(x.priceBasis)+' · 接收 '+stamp(x.receivedAt)+' · '+text(x.quoteRecordId)+
   conflictFields.map(k=>'<br>'+conflictLabels[k]+' '+text(x[k])).join('')+'</p>').join('')+'</details>':'')+
 '<div class="sh-price-row"><span class="sh-price '+(q.pct>0?'up':q.pct<0?'down':'')+'">'+num(q.price)+'</span><span class="sh-chg">'+num(q.pct,'%')+'</span></div><div class="ind-strip">'+metrics.map(([k,n])=>'<div class="ind-cell"><div class="ic-name">'+k+'</div><div class="ic-val">'+n.replace(/,(?=\d{3}(?!\d))/g,',<wbr>')+'</div></div>').join('')+'</div><p class="hint">接收 '+stamp(q.receivedAt)+(q.volumeShares===0?' · 来源报零成交量，不判定涨跌平或停牌':'')+' · '+text(v.reason||(v.status==='close'?'盘后按全日成交量与前五日均量之比展示':'量比按对应交易时段计算，缺数不作零处理'))+'</p></section>'+
 '<div class="grid">'+card('K 线','日线来源 '+text(d.historySource)+' · 截至 '+text(d.historyThrough)+' · 均线仅按已取得周期计算','<div class="k-toolbar"><div class="seg sm">'+Object.entries(periods).map(([k,n])=>'<button data-period="'+k+'" onclick="loadChart(this.dataset.period)">'+n+'线</button>').join('')+'</div><button class="btn ghost sm" id="full">全屏</button></div><div id="kline"></div><div class="kline-read" id="kread"></div><div id="kBasis" class="hint"></div><div id="kPages" class="actions"></div>','span8')+
 card('判断证据','涨停池收录与策略推荐分开，历史记录不用于当前交易。',evidence,'span4')+minuteSpeed+basis+analysisPanel(d)+
 card('收盘后十四条件复算','固定于标注交易日，不随图表切换。仅供复核，不参与筛选、通知或学习。','<div id="fourteenReview">正在核对日线与收盘记录…</div>','span12')+fundsPanel(d)+
 card('同股冻结跟踪','查阅截至读取时的独立档案，不随历史日线切换。不证明本次入池、飞书送达或成交。',
  '<button class="btn ghost" id="readTracking">核对同股冻结跟踪</button><div id="trackingArchive" role="status"></div>','span12')+'</div>';
 wireTrackingArchive(code,turn);
 let retryChart=null;
 const retry=$('#retryAnalysis');
 if(retry)retry.onclick=async()=>{
  if(turn!==request||code!==current||retry.disabled)return;
  retry.disabled=true;
  await detail(code,retryChart&&chartTurn===retryChart.turn?{retryChart:retryChart.chart}:null);
 };
 refreshQuoteLabels();
 if($('#issuerEvidence'))$('#issuerEvidence').append(issuerNote(api,code,{day:d.asOf,snapshot:d.closeSnapshotId,quoteId:d.currentQuote?.quoteRecordId}));
 $('#full').onclick=()=>openKlineFull(d,q);
 const retained=recovered?.chart??(sameAnalysisHistory(code,d,recovered?.retryChart)?recovered.retryChart:null);
 const firstTurn=chartTurn+1;
 const chart=await loadChart('day','',[],retained);
 if(turn===request&&current===code&&$('#fourteenReview')){
  $('#fourteenReview').innerHTML=firstTurn===chartTurn?closedRulesPanel(code,d,chart):'图表已切换，未能对齐初始日线。请重新打开个股核对。';
 }
 if(chart&&turn===request&&firstTurn===chartTurn)retryChart={chart,turn:firstTurn};
 // A cold history request can outlive detailBars' bounded wait. If the
 // next read found bars, resolve the original evidence once, without
 // reloading the chart or changing a newer selection.
 if(!recovered&&d.historyStatus==='unavailable'&&chart&&turn===request&&q.quoteRecordId){
  const chartId=chartTurn,focusId=focusTurn;
  const unchanged=()=>turn===request&&current===code&&chartId===chartTurn&&focusId===focusTurn&&
    !$('#klineFull')&&!kZoom;
  if(!unchanged())return;
  const next=await api('/api/analyze?code='+code).catch(()=>null);
  if(!unchanged())return;
  if(next?.code===code&&next.currentQuote?.code===code&&next.currentQuote.quoteRecordId===q.quoteRecordId&&
     !disputed&&next.quoteReview?.status!=='conflict'&&sameAnalysisHistory(code,next,chart)){
   return detail(code,{analysis:next,chart});
  }
  $('#kBasis').textContent+=' · 日线已返回，分析与报价或日线回执未对齐，请重新查询。';
 }
 }catch{if(turn===request)main.innerHTML='<button class="btn" onclick="goBack()">返回</button><p>个股资料缺失或响应异常，已停止展示。请重新查询。</p>'}
}
async function loadChart(period,end='',stack=[],retainedChart=null){
 if(!Object.hasOwn(periods,period))return;
 const t=++chartTurn,code=current;
 series=null;kPeriod=period;kZoom=0;
 const minuteSpeed=$('#stockMinuteSpeed');
 if(minuteSpeed){minuteSpeed.hidden=!!end;minuteSpeed.dataset.historicalPage=String(!!end);}
 document.querySelectorAll('[data-period]').forEach(b=>{
  b.classList.toggle('on',b.dataset.period===period);b.setAttribute('aria-pressed',String(b.dataset.period===period));
 });
 $('#full').disabled=true;
 if($('#kIdentityFull'))$('#kIdentityFull').textContent='';
 if($('#klineFull')){$('#klineFull').textContent='读取中…';$('#kreadFull').textContent=''}
 $('#kline').textContent='读取中…';$('#kread').textContent='';$('#kBasis').textContent='';$('#kPages').replaceChildren();
 wireHistory(code,[]);
 if($('#focusDate'))$('#focusDate').disabled=true;
 try{
  const k=retainedChart??await api('/api/kline?code='+code+'&period='+period+'&n=120'+(end?'&end='+encodeURIComponent(end):''));
  if(t!==chartTurn)return;
  if(k.code!==code||k.period!==period||k.priceBasis!=='qfq'||!k.rows?.length)throw Error();
  const first=k.rows[0].date?.replaceAll('-',''),last=k.rows.at(-1).date;
  if(k.n!==k.rows.length||k.dataQuality?.priceBasis!==k.priceBasis||k.dataQuality?.tradeDate!==last||
     k.dataQuality?.mode!=='historical-bars'||k.asOf!==last||end&&last.replaceAll('-','')>=end||
     typeof k.hasMore!=='boolean'||k.nextEnd!==(k.hasMore?first:null))throw Error();
  const meta=k.dataQuality,bound=meta.securityIdentity==='matched';
  if(meta.securityIdentity==='conflict')throw Error();
  const data=k.rows.map((r,i)=>{
   if(!dateOf(r.date)||r.code!=null&&r.code!==code||r.date>state.marketClock.day||i&&r.date<=k.rows[i-1].date||
      ![r.open,r.high,r.low,r.close].every(x=>Number.isFinite(x)&&x>0)||r.low>Math.min(r.open,r.close)||r.high<Math.max(r.open,r.close)||
      r.volumeShares!==null&&(!Number.isSafeInteger(r.volumeShares)||r.volumeShares<0))throw Error();
   return {o:r.open,c:r.close,h:r.high,l:r.low,v:r.volumeShares===null?null:r.volumeShares/1e6,partial:!bound||r.periodComplete!==true,
    volumeShares:r.volumeShares,volume:r.volume,volumeUnit:r.volumeUnit,volumeStatus:r.volumeStatus,
    amount:r.amountStatus==='reported'&&r.amountMethod==='reported'&&r.amountUnit==='CNY'?r.amountYuan:null,
    amountStatus:r.amountStatus,estimated:period==='day'&&r.amountStatus==='estimate'&&r.amountMethod==='close-times-volume-estimate'&&
     r.amountUnit==='CNY'?r.amount:null,turnover:period==='day'?r.turnover:null,
    vm:k.volumeMAUnit==='shares'&&r.periodComplete===true?[r.volumeMA5,r.volumeMA10,r.volumeMA20]:null};
  });
  series={data,dates:k.rows.map(r=>r.date),total:data.length,n:Math.min(data.length,{day:36,month:24,year:14}[period])};
  series.identityWarning=bound?'':'日线证券标识未核实，仅供查阅。暂停个股判断和学习。';
  if(period==='day'&&bound){wireHistory(code,k.rows,k.volumeMAUnit,meta);if($('#focusDate'))$('#focusDate').disabled=false;}
  const archiveOnly=meta.quoteAt===null?'无实时行情时点':'行情时点待核对';
  const eligible=bound&&meta.learningEligible===true&&meta.quoteAt===null?'通过历史日线门槛':'未通过或待核对';
  $('#kBasis').textContent=(series.identityWarning?series.identityWarning+' ':'')+k.rows[0].date+' 至 '+last+' · '+periods[period]+'线 '+k.n+' 根 · 前复权 · '+(meta.source||'来源未知')+' · 接收 '+stamp(meta.receivedAt)+
   ' · '+archiveOnly+' · 底层日线学习资格 '+eligible+'（不代表已学习）'+
   (k.rows.at(-1).periodComplete===true?'':' · 末周期尚未确认完整')+
   (meta.freshness==='source-lagging'&&!end?' · 未达到目标日 '+(meta.targetDate||'未知'):'')+
   (meta?.amountMethod==='close-times-volume-estimate'?' · 仅有估算金额，未按实际成交额展示':'')+
   (k.hasMore?' · 还有更早记录，下一页截止 '+k.nextEnd+'（不含）':' · 已到当前档案起点，暂无更早记录')+
   (end?' · 历史翻页，上方报价与入池依据保留各自原时点':'');
  const action=(label,run)=>{const b=document.createElement('button');b.className='btn sm ghost';b.textContent=label;b.onclick=run;$('#kPages').append(b)};
  if(k.hasMore)action('更早记录',()=>loadChart(period,k.nextEnd,[...stack,end]));
  if(stack.length)action('更新记录',()=>loadChart(period,stack.at(-1),stack.slice(0,-1)));
  draw();$('#full').disabled=false;return k;
 }catch{
  if(t!==chartTurn||current!==code)return;
  series=null;
  wireHistory(code,[]);
  if($('#focusDate'))$('#focusDate').disabled=true;
  $('#kBasis').textContent='';$('#kPages').replaceChildren();
  for(const host of [$('#kline'),$('#klineFull')]){
   if(!host)continue;
   host.textContent='缺少可核对的前复权量价记录。';
   const retry=document.createElement('button');retry.className='btn sm ghost';
   retry.textContent=end?'重试本页历史记录':'重试当前周期';
   retry.onclick=()=>{if(t===chartTurn&&current===code)loadChart(period,end,stack)};
   host.append(retry);
  }
 }
}
function openKlineFull(d,q){
 var box=$('#kFull');
 if(!series||d.code!==current)return;
 box.innerHTML='<div class="kfull-inner" style="display:flex;flex-direction:column;flex:1;min-height:0">'+
  '<button class="btn sm kfull-close" onclick="closeKlineFull()" aria-label="关闭全屏">✕ 关闭</button>'+
  '<div class="kfull-head"><b>'+text(d.name)+" "+text(d.code)+"</b>"+
  '<span class="num">'+num(q.price,' 元')+' '+num(q.pct,'%')+'</span><span class="hint">'+stamp(q.quoteAt)+'</span>'+
  '<div class="seg sm" role="group" aria-label="K线周期">'+[["day","日线"],["month","月线"],["year","年线"]].map(function(pp){
   return '<button class="'+(kPeriod===pp[0]?"on":"")+'" aria-pressed="'+(kPeriod===pp[0])+'" data-period="'+pp[0]+'" onclick="loadChart(\''+pp[0]+'\')">'+pp[1]+"</button>"}).join("")+"</div>"+
  '<span class="k-zoom" role="group" aria-label="K线缩放">'+
  '<button class="btn ghost sm" onclick="kZoomSet(-6)" aria-label="放大K线">放大</button>'+
  '<button class="btn ghost sm" onclick="kZoomSet(6)" aria-label="缩小K线">缩小</button>'+
  '<button class="btn ghost sm" onclick="kZoom=0;redrawKlines()">重置</button></span>'+
  '<span class="sp"></span>'+
  '<button class="btn ghost sm" id="kRotBtn" onclick="rotateKlineFull()">'+"横屏"+'</button></div>'+
  '<div id="kIdentityFull" role="status" class="hint"></div>'+
  '<div class="kfull-body"><div id="klineFull"></div><div class="kline-read" id="kreadFull"></div></div></div>';
 box.classList.add('show');
 for(const node of box.parentElement.children)if(node!==box&&!node.inert){node.inert=true;node.dataset.kPaused='';}
 draw();
 var c=box.querySelector(".kfull-close");if(c)c.focus();
}
function kDeviceLandscape(){
 /* 设备/预览容器是否已横屏：真实设备看视口方向，手机预览看横屏预览开关 */
 if(document.body.classList.contains("frame"))return document.body.classList.contains("land");
 return window.innerWidth>window.innerHeight;
}
function kSyncOrientBtn(){
 var box=$("#kFull"),b=$("#kRotBtn");if(!b)return;
 var devLand=kDeviceLandscape(),rot=box.classList.contains("rot");
 if(devLand&&!rot){b.textContent="已横屏";b.disabled=true;b.setAttribute("aria-label","设备已横屏，无需旋转")}
 else{b.disabled=false;b.textContent=rot?"竖屏":"横屏";b.setAttribute("aria-label",rot?"恢复竖屏查看":"横屏查看")}
}
function rotateKlineFull(){
 var box=$("#kFull");
 /* 已横屏（设备横屏且未做内部旋转）禁止重复旋转，避免叠加 90° 裁切 */
 if(kDeviceLandscape()&&!box.classList.contains("rot")){
  toast("设备已横屏，图表已按横屏尺寸显示，无需再次旋转");
  draw();return;
 }
 var rot=box.classList.toggle("rot");
 kSyncOrientBtn();
 requestAnimationFrame(draw);
}

function closeKlineFull(){
 const box=$('#kFull');
 if(!box.classList.contains('show'))return;
 box.classList.remove('show','rot');box.replaceChildren();
 for(const node of box.parentElement.querySelectorAll('[data-k-paused]')){node.inert=false;delete node.dataset.kPaused}
 $('#full')?.focus({preventScroll:true});
}
Object.assign(window,{closeKlineFull,rotateKlineFull});
function draw(){
 const box=$('#kFull');
 if(series&&$('#kline'))drawKline();
 if(!box.classList.contains('show'))return;
 if(kDeviceLandscape())box.classList.remove('rot');
 kSyncOrientBtn();
 if($('#kIdentityFull'))$('#kIdentityFull').textContent=series?.identityWarning||'';
 if(series)drawKline('#klineFull','#kreadFull',true);
}

window.addEventListener('resize',draw);
document.addEventListener('fullscreenchange',draw);
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeKlineFull();closeSearch();closeSheet()}});
function cadenceReadout(s,detail=false){
 const a=s.marketAcquisition,c=a?.cadence;
 const policy='全市场 10 分钟一轮 · 重点股定向采集目标 5–10 秒（计划按 5 秒调度） · 15 秒为实时判断、风控、信号与通知的报价时效门槛';
 const verified=a?.snapshotVersion&&stamp(a.publishedAt).slice(0,10)===s.marketClock.day&&
  (!Number.isSafeInteger(s.now)||a.publishedAt<=s.now)&&c?.baseMs===600000&&c.focusMs===5000&&
  c.focusMaxGapMs===10000&&c.instantMaxAgeMs===15000;
 const configured=verified?'本批配置已记录':'运行配置未核';
 if(!detail)return '分层采集 · '+configured+' · '+policy+(verified?' · 回执发布 '+stamp(a.publishedAt):'');
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 const elapsed=verified&&Number.isSafeInteger(a.startedAt)&&a.startedAt>0&&count(c.elapsedMs)&&
  c.elapsedMs===a.publishedAt-a.startedAt?c.elapsedMs:null;
 const gap=verified&&count(c.publicationGapMs)?c.publicationGapMs:null;
 const missing=verified&&count(c.missing)?c.missing:null;
 const budget=elapsed!==null&&c.withinBudget===(elapsed<=c.baseMs)?(c.withinBudget?'在 10 分钟内':'超过 10 分钟'):'未核';
 const f=a?.baseInputs,haveInputs=verified&&count(f?.sameRound)&&f.sameRound<=a.listings?.expected&&
   count(f.complete)&&count(f.missingSpeed)&&f.missingSpeed+f.complete<=f.sameRound;
 const b=a?.base10m;
 const checked=verified&&b?.maxAgeMs===c.baseMs&&b.checkedAt===a.publishedAt&&b.expected===a.listings?.expected&&
  count(b.expected)&&b.expected>0&&[b.eligible,b.expired,b.unverified].every(count)&&b.eligible+b.expired+b.unverified===b.expected;
 const audit=checked&&b.backupAudit!==undefined&&a.listings.day===s.marketClock.day&&backupPublicationBreakdown(a);
 const backup=audit?kv([['备用可核请求（去重）',num(audit.requested)],['其中主源已覆盖',num(audit.alreadyCovered)],
   ['补回主源缺报',num(audit.recoveredAbsent)],['补回主源不完整报价',num(audit.recoveredIncomplete)]])+
   '<p class="hint">仅计同轮同股实际请求、原报文和发布结果一致，且价格与涨幅有效的记录。上游独立性未核，独立净补回未知。</p>':
   checked&&b.backupAudit!==undefined?'<p>备用请求与补回明细待核。</p>':'';
 const coverage=checked?kv([['本轮基础有效 / 名册',num(b.eligible)+' / '+num(b.expected)],
  ['10 分钟基础覆盖',num(100*b.eligible/b.expected,'%')],['超过基础窗口',num(b.expired)],['其他未核',num(b.unverified)],
  ['主源基础有效',num(b.primaryEligible)],['备用实际补回',num(b.backupAudit===undefined||audit?b.backupRecovered:null)]])+backup+'<p>按同轮名册、接收和原始报价时点计算。基础有效不代表字段齐全或允许发送信号。</p>':
  '<p>本轮 10 分钟基础有效覆盖待核。重点股实收及 15 秒有效率在检测中心按来源单列。</p>';
 const roster=verified&&c.rosterComplete===false?'不完整':verified&&c.rosterComplete===true&&missing===0?'完整':'未核';
 return '<h3>分层采集</h3><p class="hint">'+configured+' · '+policy+'。</p>'+
  coverage+(verified?kv([['本轮开始至发布',num(elapsed,' 毫秒')],['本轮耗时核对',budget],
   ['相邻发布间隔（同一连续竞价时段及名册）',num(gap,' 毫秒')+(gap!==null&&gap>c.baseMs?' · 超过 10 分钟':'')],
   ['名册覆盖',roster],['本轮名册缺码',num(missing)],['本轮有同日报价',num(haveInputs?f.sameRound:null)],
   ['原异动初筛五字段齐备',num(haveInputs?f.complete:null)],['缺来源涨速',num(haveInputs?f.missingSpeed:null)]])+'<p class="hint">依据 /api/state 的全市场发布回执。涨幅、涨速、换手率、成交额、流通市值逐股核对。缺项不计未命中，字段齐备仍须核实用途与时效。</p>':'')+
  '<p class="hint">按轮核对名册覆盖。两轮扫描之间及未覆盖股票会有盲区。重点股达标须核对实际请求间隔及来源更新时间。原始盘口异动、板块异动未核实。全市场 15 秒覆盖仅作历史批次诊断。</p>';
}
function speedCoverageReadout(s,detail=false){
 const a=s.marketAcquisition,r=a?.speedCoverage;
 const title=r?.baseMaxAgeMs===600000?'基础初筛涨速 · 10 分钟':'本轮涨速覆盖';
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 const keys=['expected','received','sourceReported','sourceUsable','expired','computed','backup','usable','missing'];
 const validReceipt=a?.snapshotVersion&&stamp(a.publishedAt).slice(0,10)===s.marketClock.day&&
  (!Number.isSafeInteger(s.now)||a.publishedAt<=s.now)&&r&&keys.every(k=>count(r[k]))&&
  r.expected>0&&r.expected===a.listings?.expected&&r.received<=r.expected&&r.sourceReported<=r.received&&
  r.sourceUsable<=r.sourceReported&&r.expired<=r.sourceReported&&r.backup<=r.sourceUsable&&
  r.usable===r.sourceUsable+r.computed&&r.usable<=r.received&&r.missing===r.expected-r.usable;
 const post=a?.captureSession?.startWindow==='post-market'&&a.captureSession.endWindow==='post-market';
 const tx=validReceipt?r.tencentFieldCheck:post&&a?.snapshotVersion&&a.rosterSha256&&stamp(a.publishedAt).slice(0,10)===s.marketClock.day&&
  (!Number.isSafeInteger(s.now)||a.publishedAt<=s.now)&&a.tencentFieldCheck;
 const txCheck=tx&&[tx.observed,tx.ratioNumbers,tx.ratioZero,tx.limitsWithin,tx.limitsOutside].every(count)&&
  tx.observed>0&&tx.observed<=(validReceipt?r.received:a.listings?.expected)&&tx.ratioNumbers<=tx.observed&&tx.ratioZero<=tx.ratioNumbers&&tx.limitsWithin+tx.limitsOutside<=tx.observed;
 const extra=txCheck?'<p data-tx-optional>腾讯'+(post?'盘后':'盘中')+'同笔核对 '+num(tx.observed)+' 条 · 量比候选有数 '+num(tx.ratioNumbers)+'，含零 '+num(tx.ratioZero)+
   '。涨跌停价区间内 '+num(tx.limitsWithin)+'，区间外 '+num(tx.limitsOutside)+'，未核 '+num(tx.observed-tx.limitsWithin-tx.limitsOutside)+
   '。仅核对报文字段，未计入合格覆盖和信号。</p>':'';
 if(!validReceipt)return detail?'<h3>'+title+'</h3><p>本轮回执或名册分母无法核对，覆盖与缺项未知。</p>'+extra:title+' · 未核';
 const fields={price:'最新价',mktcap:'总市值',preClose:'前收',open:'开盘',high:'最高',low:'最低',pct:'涨跌幅',change:'涨跌额',
  amplitudePct:'振幅',speed:'来源涨速',volume:'成交量',amount:'成交额',turnover:'换手率',floatCap:'流通市值',
  volumeRatio:'量比',fiveMinuteChangePct:'五分钟涨跌幅',mainInflow:'主力净额',mainPct:'主力净占比',
  superNet:'超大单净额',bigNet:'大单净额',midNet:'中单净额',smallNet:'小单净额'};
 const fieldRows=Object.entries(fields).map(([key,label])=>{
  const n=r.missingFields?.[key];return [label,count(n)&&n<=r.received?n:null];
 });
 const checked=fieldRows.filter(([,n])=>n!==null);
 const fieldSummary=checked.length?' · 行情字段 '+num(checked.filter(([,n])=>n>0).length)+' 项有缺 / '+num(checked.length)+' 项有统计'+
  (checked.length<fieldRows.length?' · '+num(fieldRows.length-checked.length)+' 项未核':''):' · 行情字段缺项未核';
 if(!detail)return title+(r.baseMaxAgeMs===600000?' · 基础可用 ':' · 原策略可用 ')+num(r.usable)+' / '+num(r.expected)+' · 缺 '+num(r.missing)+
  ' · 供应商原速可用 '+num(r.sourceUsable)+'（备用 '+num(r.backup)+'）'+fieldSummary;
 const providerRows=Array.isArray(r.providers)?r.providers.filter(p=>typeof p?.source==='string'&&p.source.trim()&&
  ['received','reported','usable','noField','invalid'].every(k=>count(p[k]))&&
  p.reported<=p.received&&p.usable<=p.reported&&p.noField<=p.received&&p.invalid<=p.received):[];
 const paired=(m,total)=>m&&[m.priceVolume,m.zeroVolume,m.withAmount,m.withTurnover].every(count)&&
  m.priceVolume<=total&&m.zeroVolume<=m.priceVolume&&m.withAmount<=m.priceVolume-m.zeroVolume&&m.withTurnover<=m.withAmount;
 const pair=r.sameStock,base=a.base10m;
 const joint=r.baseMaxAgeMs===600000&&a.captureSession?.status==='continuous'&&a.listings.day===s.marketClock.day&&
  [a.snapshotVersion,a.rosterSha256].every(id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id))&&
  base?.expected===r.expected&&base.checkedAt===a.publishedAt&&base.maxAgeMs===r.baseMaxAgeMs&&
  count(base.eligible)&&base.eligible<=r.received&&paired(pair,base.eligible)&&
  [['price',pair.priceVolume],['volume',pair.priceVolume],['amount',pair.withAmount],['turnover',pair.withTurnover]].every(([k,n])=>{
   const f=r.byField?.[k];
   return count(f?.usable)&&f.usable>=n&&f.usable<=base.eligible;
  })&&providerRows.length===r.providers?.length&&new Set(providerRows.map(p=>p.source)).size===providerRows.length&&
  providerRows.every(p=>paired(p.sameStock,p.received))&&providerRows.reduce((n,p)=>n+p.received,0)===r.received&&
  ['priceVolume','zeroVolume','withAmount','withTurnover'].every(k=>providerRows.reduce((n,p)=>n+p.sameStock[k],0)===pair[k]);
 const sameStock=joint?'<h4>同股量价核对</h4>'+kv([
  ['同股价格与成交量 / 名册',num(pair.priceVolume)+' / '+num(r.expected)],['其中成交量为零',num(pair.zeroVolume)],
  ['有成交且有报送金额',num(pair.withAmount)],['其中有报送换手率',num(pair.withTurnover)]])+
  '<p class="hint">逐股核对本轮 10 分钟内的原始报价。金额剔除与同笔高低价矛盾的记录。换手率按来源报送统计，流通股本独立复算另列。</p>':
  r.baseMaxAgeMs===600000?'<p>同股量价覆盖待核。</p>':'';
 return '<h3>'+title+'</h3>'+kv([['本轮名册',num(r.expected)],['收到报价',num(r.received)],['供应商原速有值',num(r.sourceReported)],
  ['供应商原速可用',num(r.sourceUsable)],['原速因时效过期',num(r.expired)],['备用来源原速可用（子集）',num(r.backup)],
  [r.baseMaxAgeMs===600000?'基础初筛可用 / 名册':'原策略可用 / 名册',num(r.usable)+' / '+num(r.expected)],[r.baseMaxAgeMs===600000?'未取得基础涨速':'未取得原策略可用涨速',num(r.missing)],['原策略同窗补算可用',num(r.computed)]])+
  '<p class="hint">系统精确 60 秒涨幅在重点股观察中另列。供应商原速保留原字段口径，备用来源计入可用原速。</p>'+
  '<details><summary>各来源与字段缺项</summary><p>按基础报价来源分组。跨来源补入的原速单列，归属东财 f22，不作为基础报价源自产。</p>'+(providerRows.length?providerRows.map(p=>'<h4>'+text(p.source)+'</h4>'+kv([
   ['收到报价',num(p.received)],...(joint?[['同股价格与成交量',num(p.sameStock.priceVolume)],['量价、金额及换手率齐备',num(p.sameStock.withTurnover)]]:[]),['原速有值',num(p.reported)],['原速可用',num(p.usable)],['其中同刻补入',num(p.supplemented)],['缺原速字段',num(p.noField)],['原速无效',num(p.invalid)]])).join(''):
   '<p>来源明细未知。</p>')+sameStock+'<h4>已返回名册股的字段缺项</h4>'+
  '<p class="hint">每项以本轮收到报价的 '+num(r.received)+' 只名册股为分母。同一只股票可能有多个字段缺项。</p>'+
  kv(fieldRows.map(([label,n])=>[label,num(n)]))+
  extra+
  (r.amountRange&&[r.amountRange.within,r.amountRange.review,r.amountRange.unknown].every(count)&&
   r.amountRange.within+r.amountRange.review+r.amountRange.unknown===r.received?
   '<p data-amount-range>报送成交额除以股数，按同笔未复权高低价核对。区间内 '+num(r.amountRange.within)+'，区间外待核对 '+num(r.amountRange.review)+
   '，无法核对 '+num(r.amountRange.unknown)+'。区间外金额仍保留原报送值，不计入本项合格数。需复核单位和报送精度。</p>':'')+
  (r.byField?'<h4>发布时逐字段核验</h4><p>按原时点核验，零值和补齐均为子集。有效时差不能证明数据授权。主力资金须另有来源时间。涨跌额与振幅按同一报价前收计算。</p>'+
    Object.entries(fields).map(([key,label])=>{
     const f=r.byField[key];
     if(!f||![f.valid,f.zero,f.invalid,f.missing,f.usable,f.supplemented].every(count)||
       f.valid+f.invalid+f.missing!==r.received||f.zero>f.valid||f.usable>f.valid||f.supplemented>f.usable)return '';
     return '<details data-quote-field="'+key+'"><summary>'+label+' · 发布时合格 '+num(f.usable)+' / '+num(r.expected)+'</summary>'+
      kv([['有值',num(f.valid)],['其中零值',num(f.zero)],['未提供',num(f.missing)],['无效',num(f.invalid)],['合格中同口径补齐',num(f.supplemented)]])+'</details>';
    }).join(''):'')+'</details>';
}
const nativeQuoteSpecs={speed:['f22','percent','原生涨速','%'],
 fiveMinuteChangePct:['f11','percent','原生五分钟涨跌幅','%'],volumeRatio:['f10','ratio','供应商量比',' 倍']};
function nativeQuoteFields(q,now=Date.now()){
 const id=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
 const instant=t=>Number.isSafeInteger(t)&&t>0&&t<=now;
 if(!valid(q?.code)||!id(q.quoteRecordId)||!['eastmoney','tencent'].includes(q.quoteSource)||
    q.priceBasis!=='unadjusted'||!Number.isFinite(q.price)||q.price<=0||!instant(q.quoteAt)||
    !instant(q.receivedAt)||q.receivedAt<q.quoteAt)return {};
 const fields={};
 for(const [key,[field,unit]] of Object.entries(nativeQuoteSpecs)){
  const f=q.sourceFields?.[key];
  if(!f||f.kind!=='native'||f.field!==field||f.unit!==unit||f.source!=='eastmoney'||
     f.code!==q.code||f.price!==q.price||f.priceBasis!==q.priceBasis||f.quoteAt!==q.quoteAt||
     f.priceRecordId!==q.quoteRecordId||!id(f.recordId)||!instant(f.receivedAt)||
     f.receivedAt<f.quoteAt||f.receivedAt-f.quoteAt>15000||f.canNotify!==false||f.canTrade!==false||
     !Number.isFinite(f.value)||key==='volumeRatio'&&f.value<0||
     (f.supplemented!==true&&(f.supplemented!==false||q.quoteSource!==f.source||
      f.recordId!==q.quoteRecordId||f.receivedAt!==q.receivedAt)))continue;
  fields[key]=f;
 }
 return fields;
}
const fastQuoteClock=t=>new Date(t+28800000).toISOString().slice(11,23);
function fastQuoteSession(t){
 const local=fastQuoteClock(t);
 if(local>='09:30:00.000'&&local<'11:30:00.000')return 'am';
 if(local>='13:00:00.000'&&local<'14:57:00.000')return 'pm';
 return null;
}
function fastQuoteSessionEnd(t,session){
 const localDayStart=t-(t+28800000)%86400000;
 return localDayStart+(session==='am'?690:897)*60000;
}
function focusedNativeReadout(s,code,now){
 const marketDay=s.marketClock.day,session=fastQuoteSession(now);
 if(!session||s.marketClock.trading!==true||stamp(now).slice(0,10)!==marketDay||
    !Array.isArray(s.fastStockMoves?.nativeTicks))return '';
 const rows=[];
 for(const q of s.fastStockMoves.nativeTicks){
  if(code&&q?.code!==code||q?.canNotify!==false||q?.canTrade!==false||!Number.isSafeInteger(q.quoteAt)||
     q.quoteAt<=0||q.quoteAt>now||now-q.quoteAt>15000||stamp(q.quoteAt).slice(0,10)!==marketDay||
     fastQuoteSession(q.quoteAt)!==session)continue;
  const fields=Object.entries(nativeQuoteFields(q,now));
  if(!fields.length)continue;
  const end=Math.min(q.quoteAt+15001,fastQuoteSessionEnd(q.quoteAt,session));
  const latestReceipt=Math.max(q.receivedAt,...fields.map(([,field])=>field.receivedAt));
  rows.push('<details data-fast-interval="native-'+q.code+'" data-native-speed-expiry="'+end+'" data-native-speed-origin="'+latestReceipt+'">'+
   '<summary>'+q.code+' · '+stamp(q.quoteAt)+' · '+fields.map(([key,f])=>nativeQuoteSpecs[key][2]+' '+num(f.value,nativeQuoteSpecs[key][3])).join(' · ')+'</summary>'+
   kv([['报价来源',text(q.quoteSource)],['报价及接收',stamp(q.quoteAt)+' / '+stamp(q.receivedAt)],['原始报价',num(q.price,' 元')]])+
   '<p style="overflow-wrap:anywhere">报价编号 '+text(q.quoteRecordId)+'</p>'+
   fields.map(([,f])=>'<p style="overflow-wrap:anywhere">'+text(f.source)+' '+text(f.field)+' · 接收 '+stamp(f.receivedAt)+' · 字段记录 '+text(f.recordId)+'</p>').join('')+'</details>');
 }
 return rows.length?'<section data-native-speed-panel><h4>重点批供应商原字段</h4><p class="hint">按重点批原始报价单列，仅供观察。</p>'+rows.join('')+'</section>':'';
}
function fastMoveReadout(s,code=null,now=Date.now()){
 return focusedNativeReadout(s,code,now)+minuteSpeedReadout(s,code,now);
}
function minuteSpeedReadout(s,code=null,now=Date.now()){
 const day=s.marketClock.day, data=s.fastStockMoves;
 const hasText=v=>typeof v==='string'&&v.trim().length>0;
 const instant=t=>Number.isSafeInteger(t)&&t>0&&t<=now;
 const sameDay=t=>instant(t)&&stamp(t).slice(0,10)===day;
 // The final morning quote may arrive and be computed within its original
 // second. It is retained as a historical observation from the outset.
 const morningClose=t=>fastQuoteClock(t)==='11:30:00.000';
 const intervalSessionValid=r=>{
  const start=fastQuoteSession(r.baseAt);
  if(morningClose(r.quoteAt))return start==='am'&&r.computedAt-r.quoteAt<1000;
  return !!start&&start===fastQuoteSession(r.quoteAt)&&start===fastQuoteSession(r.computedAt);
 };
 function interval(items,windowMs,kind,label,note){
 const rows=Array.isArray(items)?items.filter(r=>{
  if(!valid(r?.code)||code&&r.code!==code||r.kind!==kind||r.windowMs!==windowMs||
     r.priceBasis!=null&&r.priceBasis!=='unadjusted'||r.unit!=null&&r.unit!=='percent'||
     r.canTrade===true||r.canNotify===true||
     !hasText(r.source)||!hasText(r.baseRecordId)||!hasText(r.recordId)||r.baseRecordId===r.recordId||
     ![r.baseAt,r.baseReceivedAt,r.quoteAt,r.receivedAt,r.computedAt].every(sameDay)||r.quoteAt-r.baseAt!==windowMs||
     !intervalSessionValid(r)||
     r.baseAt>r.baseReceivedAt||r.baseReceivedAt-r.baseAt>15000||r.baseReceivedAt>=r.receivedAt||
     r.quoteAt>r.receivedAt||r.receivedAt>r.computedAt||r.computedAt-r.quoteAt>15000||
     ![r.basePrice,r.price].every(p=>Number.isFinite(p)&&p>0)||!Number.isFinite(r.value))return false;
  return Math.abs(r.value-(r.price/r.basePrice-1)*100)<=0.00005;
 }):[];
 const precise=t=>stamp(t)+'.'+String(t%1000).padStart(3,'0');
 return '<h4>系统精确 '+label+'涨幅</h4><p class="hint">以同源端点价格计算百分比，仅供观察。'+note+'</p>'+
  (rows.length?rows.map(r=>{
   const sourceSession=fastQuoteSession(r.quoteAt);
   const sessionEnd=fastQuoteSessionEnd(r.quoteAt,sourceSession);
   const end=Math.min(r.quoteAt+15000,sessionEnd);
   const fresh=s.marketClock.trading===true&&sourceSession!==null&&sourceSession===fastQuoteSession(now)&&now<end;
   return '<details data-fast-interval="'+kind+'-'+r.code+'"><summary>'+r.code+' · '+num(r.value,'%')+' · <span'+(fresh?' data-minute-speed-expiry="'+end+'"':'')+'>'+
    (fresh?'原时点观察':'历史观察 · 非实时')+'</span></summary>'+kv([
     ['来源',text(r.source)],['起点报价时点',precise(r.baseAt)],['起点价格',num(r.basePrice,' 元')],['起点接收',precise(r.baseReceivedAt)],
     ['末端报价时点',precise(r.quoteAt)],['末端价格',num(r.price,' 元')],['末端接收',precise(r.receivedAt)],['计算时间',precise(r.computedAt)]])+
    '<p style="overflow-wrap:anywhere">起点记录 '+text(r.baseRecordId)+'<br>末端记录 '+text(r.recordId)+'</p></details>';
  }).join(''):'<p>尚无可核对的同日精确 '+label+'端点。</p>');
 }
 return interval(data?.minuteSpeeds,60000,'computed-60s','60 秒','东财原生 f22 的计算窗口未核实，仍单列原速。')+
  interval(data?.fiveMinuteReturns,300000,'computed-300s','5 分钟','只取相距 300 秒的两笔未复权报价。供应商五分钟涨跌幅 f11 单列，计算结果不触发信号。');
}
function renderFastMoveEvidence(panel,frame){
 const details='details[data-fast-interval],details[data-fast-section]';
 const detailKey=d=>d.dataset.fastInterval??d.dataset.fastSection;
 const open=new Set([...panel.querySelectorAll(details)].filter(d=>d.open).map(detailKey));
 const focused=document.activeElement?.closest(details);
 const focusKey=focused&&panel.contains(focused)?detailKey(focused):null;
 panel.innerHTML=fastMoveReadout(frame,panel.dataset.code??null);
 const ctx=fastMovePanels.get(panel);
 if(ctx){
  panel.insertAdjacentHTML('beforeend','<h4>5–60 秒低点急涨</h4><p class="hint">下列规则随低点与末端的实际间隔变化，按原批次单独展示。</p>');
  try{panel.append(fastMovesPanel({fastStockMoves:frame.fastStockMoves,isSnapshot:true},ctx,false,open));}
  catch{panel.append('涨速快照结构异常，无法核对。');}
 }
 for(const d of panel.querySelectorAll(details)){
  const key=detailKey(d);
  if(open.has(key))d.open=true;
  if(key===focusKey)d.querySelector('summary')?.focus({preventScroll:true});
 }
}
function updateFastMoveFrame(next){
 const before=fastMoveFrame??state;
 fastMoveFrame={now:next.now,marketClock:next.marketClock,fastStockMoves:next.fastStockMoves};
 if(next.fastStockMoves?.checkedAt===before.fastStockMoves?.checkedAt&&
    next.marketClock.trading===before.marketClock.trading&&
    !!next.fastStockMoves===!!before.fastStockMoves)return;
 const panel=cur==='radar'?$('#radarFastMoves'):cur==='stock'?$('#stockMinuteSpeed'):null;
 if(!panel||cur==='stock'&&panel.dataset.code!==current)return;
 renderFastMoveEvidence(panel,fastMoveFrame);
 refreshQuoteLabels();
}
function quoteGovernanceReadout(g){
 const missing=g?.normalized?.missingFields||{};
 const fields=g?.normalized?.missingFields?(Object.entries(missing).filter(([,count])=>Number.isSafeInteger(count)&&count>0)
  .map(([key,count])=>text(key)+' '+num(count)).join(' · ')||'无已计数缺值'):'未知';
 const conflicts=(g?.consistency?.batches||[]).flatMap(batch=>Array.isArray(batch?.conflicts)?batch.conflicts:[]);
 const dispatch=g?.coverage?.primaryFailure===true?'主源失败':g?.coverage?.undispatched===true?'主源未派发':
  g?.dispatchStatus==='unknown'||!g?'回执未知':text(g.dispatchStatus);
 return '<details id="quoteGovernance"><summary>规范行情与来源覆盖 · '+(g?.complete===true?'本批计账一致':'未完整认证')+'</summary>'+
  (g?kv([['名册分母',num(g.coverage?.denominator)],['发布时有效观察',num(g.coverage?.covered)],
   ['发布时未覆盖',num(g.coverage?.missing)],['无效身份或字段',num(g.coverage?.invalid)],
   ['过期 / 未知',num(g.observationStates?.stale)+' / '+num(g.observationStates?.unknown)],
   ['来源或价格冲突',num(g.coverage?.conflictCount)],['重复记录',num(g.duplicateRows)],
   ['未解析上游',num(g.normalized?.unresolvedUpstream)],['主源回执',dispatch],['规范缺值（含过期与未知）',fields],
   ['同批一致性',conflicts.length?conflicts.map(text).join('、'):g.consistency?'未发现单位、复权或交易日混用':'未知']])+
  '<p>首次可知时点按本次原始市场发布记录，不代表上游或其他进程的首次可见时点。规范缺值保留为空，不补零；本批计账一致也不是独立行情、实时交易或最终成交量认证。</p>':
  '<p>本次发布未提供规范行情投影，不能以报价条数代替有效覆盖。</p>')+'</details>';
}
function acquisitionPanel(){
 const a=state.marketAcquisition,topGovernance=state.marketQuoteGovernance;
 const governance=a?.quoteGovernance||(!a||topGovernance?.snapshotVersion===a.snapshotVersion?topGovernance:null);
 const cadence=cadenceReadout(state,true)+speedCoverageReadout(state,true);
 if(!a||!a.snapshotVersion||stamp(a.publishedAt).slice(0,10)!==state.marketClock.day)
  return card('全市场分批回执','未取得本交易日对应版本的发布回执',cadence+quoteGovernanceReadout(governance)+'<p>无法核算主备救回、时效及六形态命中。名册报价数不能代替有效覆盖。</p>','span12');
 const l=a.listings,c=a.sourceComparison,q=a.rosterQuality;
 const session=a.captureSession;
 const windows={'pre-market':'盘前','pre-open-or-auction-window':'开盘前或竞价时段',
  'morning-continuous-window':'上午连续竞价','lunch-break':'午间休市','afternoon-continuous-window':'下午连续竞价',
  'closing-auction-window':'收盘竞价','post-market':'盘后',weekend:'周末'};
 const continuous=session?.status==='continuous'&&session.startWindow===session.endWindow&&
  ['morning-continuous-window','afternoon-continuous-window'].includes(session.startWindow);
 const sessionLabel=continuous?'同一连续竞价时段':session?.status==='closed'?'休市 · 不计入盘中':
  session?.status==='crossed'?'跨时段 · 不计入盘中':session?.status==='outside'?
   (session.startWindow==='lunch-break'&&session.endWindow==='lunch-break'?'午间休市':'非连续竞价')+' · 不计入盘中':
   '采集时段未核 · 不计入盘中';
 const count=value=>Number.isSafeInteger(value)&&value>=0?num(value):'无法核算';
 const sessionCount=value=>continuous?count(value):'无法核算';
 const hasSessionSample=continuous&&Number.isSafeInteger(session.sameSessionFresh)&&session.sameSessionFresh>0;
 // A decision may have been made before a batch crossed the close. Keep
 // that fact separate from the publication's eligibility for live use.
 const signalCount=(hasChecks,hits)=>hasChecks&&Number.isSafeInteger(hits)&&hits>=0?
  num(hits)+(hasSessionSample?'':'（仅批内记录）'):'未判定';
 const sessionPanel=kv([['采集开始与发布时段',[session?.startWindow,session?.endWindow]
  .map(window=>Object.hasOwn(windows,window)?windows[window]:'未核').join(' → ')],
  ['发布时同一连续时段内且符合 15 秒及基础字段',sessionCount(session?.sameSessionFresh)],
  ['同一连续时段腾讯补回（仅时效与基础字段）',sessionCount(session?.backupInSession)]])+
  '<p class="hint">这两项仅作时段、原始报价时点和基础字段诊断。全市场覆盖按轮核对名册，独立价格校验须另核。</p>';
 const current=state.exchangeListing;
 const sameRoster=!!(l&&a.rosterSha256&&current?.sha256===a.rosterSha256&&current.day===l.day&&
  current.listed===l.expected&&current.receivedAt===l.receivedAt);
 const rosterMatch=!l||!a.rosterSha256||!current?.sha256?'缺少摘要，不能跨批对比':
  sameRoster?'同日、同版本':'名册版本不同，仅展示原批次，不与当前名册合计';
 const validInstant=t=>Number.isSafeInteger(t)&&t>0&&t<=8e15;
 const prior=a.previousContinuous;
 const previousPanel=!continuous&&sameRoster&&prior&&prior.day===l.day&&prior.day===state.marketClock.day&&
  prior.rosterSha256===a.rosterSha256&&prior.expected===l.expected&&Number.isSafeInteger(prior.expected)&&prior.expected>0&&
  typeof prior.snapshotVersion==='string'&&prior.snapshotVersion&&prior.snapshotVersion!==a.snapshotVersion&&
  validInstant(a.startedAt)&&validInstant(prior.publishedAt)&&prior.publishedAt<a.startedAt&&stamp(prior.publishedAt).slice(0,10)===prior.day?
   '<h3>上次连续竞价回执 · 历史记录</h3>'+kv([
    ['上次发布',stamp(prior.publishedAt)],['上次快照版本',text(prior.snapshotVersion)],['名册应有',count(prior.expected)],
    ['上次发布时同一连续时段符合时效及基础字段',count(prior.sameSessionFresh)],
    ['上次同一连续时段腾讯补回',count(prior.backupInSession)],['接收即过期',count(prior.beforeReceipt)],
    ['等待后过期',count(prior.afterReceipt)],['过期原因未明',count(prior.unclassified)],
    ['名册缺码',count(prior.absent)],['名册外',count(prior.outside)],['冲突',count(prior.conflict)],
    ['东财缺码',count(prior.primaryAbsent)]])+'<p class="hint">仅供回看同名册的上一份回执，本轮统计单列。</p>':'';
 const instant=t=>validInstant(t)?new Date(t+28800000).toISOString().slice(11,23):'未记录';
 const timingIssue=(start,end)=>{
  if(start==null||end==null)return '时点缺失';
  if(!validInstant(start)||!validInstant(end))return '时点异常';
  return '';
 };
 const elapsed=(start,end)=>timingIssue(start,end)||(end<start?'时点顺序异常':num(end-start,' 毫秒'));
 const historyLead=({historyStartedAt,firstHistoryDecisionAt,historyCompletedAt})=>{
  const issue=timingIssue(firstHistoryDecisionAt,historyCompletedAt);
  if(issue)return issue;
  if(historyStartedAt!=null&&!validInstant(historyStartedAt))return '时点异常';
  if(validInstant(historyStartedAt)&&Math.min(firstHistoryDecisionAt,historyCompletedAt)<historyStartedAt)return '时点顺序异常';
  const delta=historyCompletedAt-firstHistoryDecisionAt;
  if(delta===0)return '同一毫秒';
  return (delta>0?'提前 ':'晚于末组返回 ')+num(Math.abs(delta),' 毫秒');
 };
 const outcomes={'circuit-held':'熔断未发出','admission-held':'请求受限未发出',empty:'空结果',failed:'请求失败',restricted:'访问受限',invalid:'响应无有效记录','no-winner':'没有可新增的名册报价',returned:'有返回'};
 const timing=Array.isArray(a.batchTimings)&&a.batchTimings.length?
  '<details id="batchTiming"><summary>逐批时点 · 北京时间</summary><p>批次开始含排队，收到时点取本批最晚接收记录。整轮发布前等待包含其他批次的取数和处理，不等于策略排队。整轮发布 '+instant(a.publishedAt)+'。</p>'+
  a.batchTimings.map((t,i)=>'<h4>第 '+(i+1)+' 批 · '+text(t.provider)+(t.page?' 第 '+num(t.page)+' 页':'')+' · '+(outcomes[t.outcome]||'')+' · 提交 '+num(t.returned)+' 条'+(t.failed?' · 计算异常':'')+'</h4>'+
   kv([...(t.repairRound?[['补页轮次',num(t.repairRound)],['补页新增证券',num(t.newSymbols)],['同名册发布时初筛有效',num(t.recoveredAtPublication)]]:[]),
       ['批次开始',instant(t.startedAt)],['请求结束',instant(t.attemptEndedAt)],['原响应记录数',num(t.sourceRows)],['原报价范围',instant(t.firstQuoteAt)+' 至 '+instant(t.lastQuoteAt)],['收到',instant(t.receivedAt)],
       ['进入计算队列',instant(t.enqueuedAt)],['开始处理',instant(t.workStartedAt)],['计算排队耗时',elapsed(t.enqueuedAt,t.workStartedAt)],
       ['日线开始读取',instant(t.historyStartedAt)],['日线读取组数',num(t.historyGroups)],['末组日线返回',instant(t.historyCompletedAt)],
       ['批内初筛状态',({inactive:'本轮未启用批内判定',pending:'未取得读取证据','quote-blocked':'报价用途或时效未通过',read:'已有策略读取时点',failed:'计算异常'})[t.screening]||'未记录'],
       ['开始处理时报价门禁通过',num(t.admittedAtRead)],['策略首次读取',instant(t.strategyReadAt)],['首次判定（含初筛排除）',instant(t.firstDecisionAt)],['首条有日线的判定',instant(t.firstHistoryDecisionAt)],
       ['开始读日线至首条有日线的判定',elapsed(t.historyStartedAt,t.firstHistoryDecisionAt)],['首条有日线的判定与末组返回相比',historyLead(t)],
       ['计算结束',instant(t.completedAt)],
       ['本批末笔收到至策略首次读取',elapsed(t.receivedAt,t.strategyReadAt)],
       ['本批末笔收到至整轮发布',elapsed(t.receivedAt,a.publishedAt)],
       ['本批处理完成至整轮发布',elapsed(t.completedAt,a.publishedAt)]] )).join('')+'</details>':'';
 const quality=q&&l?.expected>0?'<h3>同一名册 · 发布时按时差逐股核对</h3>'+kv([
  ['仅即时窗口外或未核',num(Number.isSafeInteger(q.usableTime)?l.expected-q.usableTime:null)],
  ['名册内源时间范围',stamp(a.firstQuoteAt)+' 至 '+stamp(a.lastQuoteAt)],['缺码',num(q.absent)],['重复无法确定',num(q.duplicate)],['价格或来源冲突',num(q.conflict)],
  ['到达时已过期',num(q.beforeReceipt)],['到达后等待过期',num(q.afterReceipt)],['过期原因未明',num(q.unclassified)],
  ['时点未知',num(q.unknown)],['时差窗口内字段不足',num(q.incomplete)],['通过时差及基础字段检查',num(q.usableTime)+' / '+num(l.expected)],
  ['另计名册外',num(q.outside)]])+
  '<p>这里按报价与发布的时间差统计，仅供批次诊断。交易许可须另核。</p>':'';
 const pub=a.movement?.publication;
 const movePanel='<h3>本地异动计算 · 名册内候选</h3>'+(pub?kv([
  ['本轮返回的候选',num(pub.candidates)],['接收即过期',num(pub.beforeReceipt)],['等待后过期',num(pub.afterReceipt)],
  ['其中判断后过期',num(pub.expiredAfterEvaluation)],['冲突',num(pub.conflict)],['其他未判定',num(pub.unresolved)],
  ['发布时符合异动报价门槛',num(pub.withinWindow)],['其中已判定',num(pub.evaluated)],['其中已知命中',signalCount(pub.evaluated>0,pub.hits)]])+
  '<p>按该轮发布时点复核。未返回的股票不推断候选资格。未完整判定时仅列已知命中，不能据此排全市场名次。此处没有供应商原始异动或实时信号。</p>':
  '<p>缺同轮名册或异动回执，无法比较。</p>');
 const grid='<h3>批次接收</h3>'+kv([['进入计算的批次',num(a.batches)],['接收条数',num(a.received)],['不同代码',num(a.distinct)],['重复代码',num(a.duplicateCodes)],
  ['发布批次名册摘要',text(a.rosterSha256||'未记录')],['本批名册收到时间',stamp(l?.receivedAt)],['与当前名册核对',rosterMatch],
  ['名册应有',num(l?.expected)],['名册匹配',num(l?.covered)],['名册缺失',num(l?.missing)]])+
  '<h3>快照发布 · 历史时差诊断</h3>'+kv([['名册内报价距发布 15 秒内',num(a.listingWithinWindow)],
  ['发布时已过期',num(a.staleAtPublication)],['接收即过期（含传输）',num(a.expiry?.beforeReceipt)],['等待后过期',num(a.expiry?.afterReceipt)],
  ['过期原因未知',num(a.expiry?.unclassified)],['时效未知',num(a.unknownAtPublication)]]);
 const patterns=Array.isArray(a.patterns)?a.patterns:null;
 const decisions=kv([['已评估',num(a.assessedInBatches)],['排除',num(a.excluded)],['数据不足',num(a.insufficient)],
  ['完成计算',num(a.completed)],['本地观察命中股票',signalCount(patterns?.some(p=>p.checked>0),a.matchedStocks)]]);
 const independent=a.primarySkipped==='transport-circuit'?'东财首批请求被熔断拦截，未向主源发出请求。备用报价单列，无法核算主源缺码或独立补回。':
  a.primarySkipped==='not-dispatched'?'东财首批请求未发出，暂停期或排队限制不代表本轮收到供应商应答。无法核算主源缺码或独立补回。':
  c?.outcome==='failed'&&!c.returned?'东财本轮请求失败，缺少可供对照的东财报价，无法独立校价。':'本回执未提供独立校价证据。';
 return card('全市场分批回执','快照 '+text(a.snapshotVersion)+' · 开始 '+stamp(a.startedAt)+' · 发布 '+stamp(a.publishedAt),
  cadence+quoteGovernanceReadout(governance)+'<details><summary>原 15 秒时差诊断 · 不计全市场基础失败</summary>'+sessionPanel+'<p class="hint">'+independent+'</p>'+previousPanel+grid+quality+
  '<h3>同一名册 · 东财主源与腾讯补读的时差诊断</h3>'+(c?kv([
   ['东财本轮状态',outcomes[c.outcome]||'未记录'],['东财本轮耗时',num(c.durationMs,' 毫秒')],['东财缺码',num(c.absent)],['东财有记录但不可用',num(c.primaryUnusable)],
   ['其中重复代码',num(c.duplicatePrimary)],['东财取回时符合时差',num(c.primaryFresh)],['东财名册外',num(c.outside)],
   ['发布时东财符合时差',num(c.primaryPublished)],['发布时腾讯符合时差',num(c.backupPublished)],['腾讯补回且符合发布时差',num(c.backupRescued)],
   ['名册内来源冲突',num(c.conflicts)],['最终名册外',num(c.outsidePublished)]])+'<p>时差补回仅统计同轮主源缺少符合时差报价、备用符合时差的唯一代码，排除重复主记录与已知冲突。</p>':'缺同一发布名册的主源回执，无法核算时差补回。')+
  '</details><h3>本地判定 · 六形态分批观察</h3>'+decisions+(patterns?patterns.map(p=>'<div class="kv"><span>'+text(p.id)+' · '+text(p.version)+'</span><span>已查 '+num(p.checked)+' · 命中 '+signalCount(p.checked>0,p.hits)+'</span></div>').join(''):'缺少判定明细')+
  '<p class="hint">各批判定时点不同，命中仅限有判定的样本。发布的是回执，实际信号与来源许可须另核。</p>'+movePanel+timing,
  'span12',[sessionLabel,continuous?'info':'warn']);
}
function fundsPanel(d,now=Date.now()){
 const f=d.flowObservation||d.flow;
 const unknown=note=>card('资金流观察','资金字段未知','<p>'+text(note)+'</p>','span12');
 if(!f)return d.flowWhy?unknown(d.flowWhy):'';
 if(f.code!=null&&f.code!==d.code)return unknown('资金回执证券代码与当前页面不符');
 const instant=t=>Number.isSafeInteger(t)&&t>0&&t<=now&&t<=8e15;
 const day=t=>stamp(t).slice(0,10);
 const received=instant(f.retrievedAt)?f.retrievedAt:null;
 if(f.source==='ths'){
  const updated=instant(f.providerUpdatedAt)?f.providerUpdatedAt:null;
  const clocks=updated!==null&&received!==null&&updated<=received&&day(updated)===day(received)&&
   f.providerTradeDate===day(updated);
  const current=clocks&&day(now)===day(updated)&&now-updated<=180000&&
   valid(d.code)&&f.code===d.code&&f.fundsMethod==='vendor-active-order-estimate'&&f.sourceTimestamp==null;
  return card('资金流观察','同花顺 · 主动买卖估算',
   kv([['来源更新',updated!==null&&f.providerTimePrecision==='minute'?stamp(updated).slice(0,16)+'（分钟）':stamp(updated)],['系统接收',stamp(received)],
    ['主动净买额',num(current?f.activeNetAmt:null,' 元')],['主动净买占比',num(current?f.activePct:null,'%')]])+
   '<p>'+ (current?'按同花顺主动买卖口径估算。':clocks?'观察已过期或回执口径待核。':'来源更新和系统接收时点无法核对。')+
   '主力净额和四级分类未提供。</p>','span12');
 }
 if(!['em','eastmoney'].includes(f.source))return unknown('资金回执来源待核对');
 const sourceAt=instant(f.sourceTimestamp)&&received!==null&&f.sourceTimestamp<=received?f.sourceTimestamp:null;
 if(!received||f.sourceTimestamp!=null&&!sourceAt)return unknown('资金流时点无效，字段待核对');
 const current=sourceAt!==null&&day(sourceAt)===day(now)&&now-sourceAt<=15000&&!d.flowObservation;
 const status=current?'原始时点已记录':sourceAt?'保留观察 · 时效待核或已过期':'保留观察 · 原始时点未知';
 return card('资金流观察','东方财富 · 订单分类估算 · '+status,
  kv([['原始时点',stamp(sourceAt)],['系统接收',stamp(received)],['主力净额',num(f.today,' 元')],['主力净占比',num(f.mainPct,'%')],
   ['超大单净额',num(f.superNet,' 元')],['大单净额',num(f.bigNet,' 元')],['中单净额',num(f.midNet,' 元')],['小单净额',num(f.smallNet,' 元')]])+
  (d.flowWhy?'<p>'+text(d.flowWhy)+'</p>':''),'span12');
}
const banner=document.createElement('div');
banner.className='hint';banner.id='snapshotNotice';banner.setAttribute('role','status');
banner.hidden=true;main.closest('.shell').before(banner);
function notice(message){
 banner.hidden=!message;banner.textContent=message||'';
}
function disconnected(){notice('网络已断开 · 仅保留原时点记录，恢复后重新核对')}
window.addEventListener('offline',disconnected);
let refreshTurn=0;
async function poll(){
 if(!navigationReady)return;
 const turn=++refreshTurn;
 try{
  const next=assertAuthoritySnapshot(await api('/api/state'));
  if(turn!==refreshTurn)return;
  if(next.snapshotSchemaVersion!==1||next.sessionRole!==state.sessionRole){
   retireNavigation();location.reload();return;
  }
  if(!Number.isSafeInteger(next.now)||next.now<Math.max(state.now,fastMoveFrame?.now??state.now)||next.marketClock.day<state.marketClock.day||
     (next.exchangeListing?.day===state.exchangeListing?.day&&next.exchangeListing?.quotes?.batchAt<state.exchangeListing?.quotes?.batchAt)){
    notice('新响应早于当前快照，已拒绝覆盖');return;
  }
  if(next.marketClock.day!==state.marketClock.day){
    // A verified new Shanghai day must retire the prior active view,
    // including delayed stock responses and the back stack. Frozen
    // evidence remains available via its original history controls.
    if(stamp(next.now).slice(0,10)!==next.marketClock.day){
     notice('服务端日期与快照时点不符，暂停更新');return;
    }
    state=next;fastMoveFrame=null;clearNavigationContext();resetNavigation();
    go('command',true);quoteExpiry.watch([]);
    notice('北京时间已跨日，已清除前一日页面。历史记录请按日期查看。');return;
  }
  updateFastMoveFrame(next);
  const changed=next.exchangeListing?.quotes?.batchAt!==state.exchangeListing?.quotes?.batchAt||
    next.exchangeListing?.day!==state.exchangeListing?.day||next.exchangeListing?.sha256!==state.exchangeListing?.sha256||
    next.stocksAt!==state.stocksAt||next.ztReviewPoolMeta?.receivedAt!==state.ztReviewPoolMeta?.receivedAt||
    next.marketClock.trading!==state.marketClock.trading||next.snapshotDay!==state.snapshotDay||
    next.dashboard?.observedAt!==state.dashboard?.observedAt;
  if(cur==='command'){
   state=next;
   const rosterOpen=$('#rosterDetail')?.open;
   if(changed){
    const expanded=[...document.querySelectorAll('#sourceCoverage[open],#sourceCoverage details[open]')].map(d=>d.id);
    render();
    for(const id of expanded){const d=document.getElementById(id);if(d?.tagName==='DETAILS')d.open=true;}
   }
   else if($('.market-strip')){
    const template=document.createElement('template');template.innerHTML=overview();
    $('.market-strip').replaceWith(template.content);
   }
   const rosterDetails=$('#rosterDetail');
   if(rosterDetails&&rosterOpen)rosterDetails.open=true;
   const cadence=$('#cadenceReadout');
   if(cadence)cadence.textContent=cadenceReadout(state);
   const speedCoverage=$('#speedCoverageReadout');
   if(speedCoverage)speedCoverage.textContent=speedCoverageReadout(state);
   notice('');
  }else notice(changed?'服务器快照有更新。为保留当前证据，请返回指挥中心核对新时点。':'');
 }catch{if(turn===refreshTurn)notice('暂时无法核对行情 · 当前内容保留原始时点，等待恢复')}
}

window.addEventListener('popstate',onNavigationPop);
window.addEventListener('storage',event=>{
 if(event.storageArea===window.localStorage&&[null,'qd_device','qd_token'].includes(event.key)&&
    !(event.key==='qd_token'&&window.localStorage.getItem('qd_device')))retireNavigation();
},true);
window.addEventListener('pagehide',event=>{if(event.persisted)retireNavigation()});
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
main.textContent='正在读取市场快照…';
try{state=assertAuthoritySnapshot(await api('/api/state'));if(state.snapshotSchemaVersion!==1||navigationRetired)throw Error();resetNavigation();navigationReady=true;go('command');$('.search-entry').disabled=false;createSnapshotPoller({read:poll,delay:()=>state.marketClock.trading?SNAPSHOT_POLL_MS:SNAPSHOT_POLL_CLOSED_MS})}
catch{if(!navigationRetired)main.innerHTML='行情读取失败，未使用演示数据。<button class="btn" onclick="location.reload()">重试</button>'}
