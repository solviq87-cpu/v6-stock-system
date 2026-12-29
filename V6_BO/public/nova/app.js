import {verifyAccessReceipt,verifyLoginReceipt} from './access-receipts.mjs';
import {returnToTianshu} from './tianshu-session.mjs';
import {attachMarketDisplay} from './market-display.mjs';
import {createRadarNotifier} from './opportunity-radar.js';
import {PRODUCT_GROUPS,visibleProductRows,activeProduct,distinctDestinations,workspaceSubLabel,researchNavigationIntent,createResearchNavigation} from './product-workspaces.mjs';
import {createQuoteTrail} from './stock-timeline.js';
import {readContext} from './shortline/context.mjs';
import {h,button,field,formButton,icon,note,empty,dateTime,dayLabel,privateChallenge,createReadingMode,createThemePreference,createExpiryRepaint,scrubSensitiveString} from './ui.js';
import {projectSearchResults,searchObservation} from './search-evidence.mjs';
import {createClient,localDashboard,createWorkspaceReader,getSession,saveSession,deviceId,retainMarket,createSnapshotPoller,SNAPSHOT_POLL_MS,SNAPSHOT_POLL_CLOSED_MS,createStateRefreshQueue,createLatestReadGuard,subscribeReadListener,runReadConsumer,publishReadListeners,stateEventReadOptions,stateEventAffectsRoute,stateResearchChanged,followStateStream,createSessionRead,createTransportMonitor,assertAuthoritySnapshot,createNetworkStream,initialSnapshot,createRevisionHintGate} from './client.js';
import {renderPulse,renderOpportunities,createStockDrawer,rowsFrom,POOLS,renderDailyReview,reviewDate,projectClosingWorkspace} from './market.js';
import {renderTerminalOverview,renderReferenceReview} from './terminal-workbench.js';
import {createChannelStatusReader} from './push-log-readout.mjs';
import {attachMobileViewport} from './mobile-viewport.mjs';
import {createLinkedStockChart} from './linked-stock-chart.mjs';
import {attachStationCards} from './station-cards.mjs';

const root=document.getElementById('fayo-root');
const quoteTrail=createQuoteTrail();
const MAIN=[['pulse','脉冲','pulse'],['opportunities','机会','spark'],['lab','实验室','lab'],['assets','资产','assets'],['settings','中枢','settings']];
/* Two user-supplied reference screens. Labels are navigation only, never trading commands. */
const REFERENCE_TOP=[
 ['市场','pulse','overview','pulse'],['选股','opportunities','ranked','spark'],
 ['持仓','assets','holdings','user'],['推送','inbox','all','bell'],['复盘','pulse','review','lab']
];
const REFERENCE_MOBILE=REFERENCE_TOP;
// User-approved original V6 business navigation. Every entry points to an existing route;
// the internal five-space model, authentication and all legacy recovery URLs remain intact.
const BUSINESS_NAV=[
 ['首页总览','pulse','overview'],['实时行情','pulse','market-overview'],
 ['AI选股','opportunities','ranked'],['策略中心','lab','strategies'],
 ['板块资金','pulse','sectors'],['新闻因子','inbox','all'],
 ['涨停复盘','pulse','review'],['龙头榜','opportunities','relay-first'],
 ['市场情绪','pulse','market-overview'],['K线图谱','pulse','market-overview'],
 ['回测研究','lab','backtest'],['模拟交易','assets','paper'],
 ['风控系统','assets','risk'],['资产账户','assets','holdings'],
 ['系统设置','settings','preferences'],['外部市场 · 选股核心','pulse','global'],
 ['明日计划','pulse','plans'],['我的十四条','opportunities','conditions'],
 ['研究工作台','lab','desk'],['发布看板','settings','release'],
 ['我的持仓 · 盯盘与加减仓触发','assets','holdings'],['消息面 · 数据联动','inbox','all'],
 ['复盘 · 学习','pulse','review'],['工具','settings','diagnostics']
];
// Each route keeps its original renderer and permissions. This catalog owns
// the public tab grouping, secondary navigation and feature search.
const [systemPicksRoute,...otherPoolRoutes]=POOLS.map(([sub,label,,,access])=>[label,'opportunities',sub,access]);
const WORKSPACE_ROUTES={
 首页:[],
 行情:[['市场概览','pulse','market-overview'],['全球行情','pulse','global'],['个股研究','pulse','stock'],['专业图表','pulse','chart'],['ETF 及大资金','pulse','etf'],['政策事件','pulse','events'],['行情数据与来源','lab','sources']],
 选股:[systemPicksRoute,['全部候选','opportunities','all'],...otherPoolRoutes],
 策略:[['策略与因子','lab','strategies'],['研究决策','lab','desk'],['研究档案','lab','records'],['模型资料','lab','models'],['市场记忆','lab','memory'],['明日计划','pulse','plans'],['短线研究总览','lab','shortline-overview','edit'],['短线自动校验','lab','shortline-new','edit'],['校验记录','lab','shortline-checks','edit'],['95项战法因子','lab','shortline-library','edit'],['参数验证与审批','lab','shortline-versions','edit'],['参数与黑名单','lab','shortline-settings','edit'],['因子代号词典','lab','shortline-dictionary','edit'],['题材梯队','lab','shortline-structure','edit'],['公告压力与筹码','lab','shortline-pressure','edit']],
 回测:[['回测验证','lab','backtest'],['自适应与完整实验','lab','experiments','edit'],['研究进化工作台','lab','evolution','edit'],['K线样本回测','lab','shortline-backtest','edit'],['数据导入','lab','shortline-import','edit']],
 复盘:[['盘后总览','pulse','review'],['完整来源池','pulse','review-details'],['竞价复盘','pulse','auction-review'],['今日交易复盘','assets','daily-review','edit'],['历史学习','lab','learning'],['人工执行记录','assets','closure','edit'],['交易样本学习','lab','shortline-trades','edit'],['结构化复盘','lab','shortline-review','edit'],['纪律与错题','lab','shortline-mistakes','edit'],['日志与打包','lab','shortline-journal','edit'],['开始使用','lab','shortline-setup','edit']],
 资讯:[['新闻与公告','inbox','all'],['投资助理','inbox','assistant','edit'],['利空线索','inbox','alerts'],['策略信号','inbox','signals'],['新闻证据','lab','evidence'],['投递追踪','inbox','push','edit'],['写通知','inbox','compose','edit']],
 资金流:[['板块强度与资金','pulse','sectors']],
 风控:[['持仓风控','assets','risk','edit'],['主账户风控','assets','authority','edit']],
 模拟盘:[['模拟跟踪','assets','paper','edit'],['模拟账务','assets','ledger','edit']],
 我的:[['我的持仓','assets','holdings','edit'],['资产总览','assets','overview','edit'],['资产变更与恢复','assets','history','edit'],['系统偏好','settings','preferences','edit'],['运行状态','settings','diagnostics','edit'],['通知路由','settings','channels','edit'],['设备授权','settings','devices','edit'],['访问安全','settings','security','edit'],['受控源文件','settings','source','edit'],['发布收件箱','settings','release','edit']]
};
const workspaceIndex=new Map(Object.entries(WORKSPACE_ROUTES).flatMap(([category,destinations])=>
 destinations.map(([,view,sub])=>[view+'/'+sub,category])));
function workspaceFor(view,sub){
 if(view==='pulse'&&(!sub||sub==='overview'))return '首页';
 if(view==='assets'&&sub==='daily-review')return '复盘';
 return workspaceIndex.get(view+'/'+sub)||({pulse:'行情',opportunities:'选股',lab:'策略',assets:'我的',inbox:'资讯',settings:'我的'})[view];
}
const brandMark='/nova/mark.svg';
const mobileLabels={};
const primaryOf={首页:'市场',行情:'市场',资金流:'市场',选股:'选股',我的:'持仓',模拟盘:'持仓',风控:'持仓',资讯:'推送',策略:'复盘',回测:'复盘',复盘:'复盘'};
function secondary(leaf,view,sub){
 const r=WORKSPACE_ROUTES,lab=['实验室','lab','strategies'];
 if(['策略','回测'].includes(leaf)||view==='opportunities'&&sub==='scan')return [lab,...r.策略.filter(x=>x[2]!=='strategies'),...r.回测,['全市场评分','opportunities','scan'],['返回复盘','pulse','review']];
 switch(primaryOf[leaf]){
  case '市场':return [['首页总览','pulse','overview'],...r.行情,...r.资金流];
  case '选股':return [...r.选股.filter(x=>x[2]!=='scan'),lab];
  case '持仓':return [...r.我的,...r.模拟盘,...r.风控];
  case '推送':return [...r.资讯,['飞书通知','settings','channels','edit']];
  default:return [r.复盘[0],lab,...r.复盘.slice(1)];
 }
}
const ALIASES={
 '/picks.html':['opportunities','quant'],'/auction-picks.html':['opportunities','auction'],
 '/research.html':['lab','desk'],'/model-library.html':['lab','models'],
 '/v6-studio.html':['pulse','overview'],'/v6-matches.html':['opportunities','matches'],
 '/v6-research.html':['lab','strategies'],'/v6-validation.html':['lab','backtest'],
 '/v6-paper.html':['assets','paper'],'/v6-market-radar.html':['pulse','sectors'],
 '/reference-dashboard.html':['pulse','sectors']
};
const LEGACY_ANCHORS={holdSec1:['assets','holdings'],holdSec2:['assets','holdings'],'v6-paper':['assets','paper'],'v6-market':['pulse','sectors'],'v6-stock':['opportunities','quant'],'v6-news':['inbox','all'],'v6-plan':['pulse','plans'],'v6-review':['pulse','review'],'v6-strategy':['lab','strategies'],'v6-release':['settings','release'],'workspace-settings':['settings','preferences'],researchWorkspace:['lab','records'],decisionWorkspace:['lab','desk'],newsEvidence:['lab','evidence'],stockCapture:['lab','sources'],linkedIntelligence:['lab','memory'],completeHeading:['lab','backtest'],learningWorkbench:['lab','learning']};
let authInfo=null,state=null,role=null,route={view:'pulse',sub:'overview'},selectedStock=(/^\d{6}$/.test(new URLSearchParams(location.search).get('symbol')||'')?new URLSearchParams(location.search).get('symbol'):''),frame=null,main=null,workspaceNav=null,connection=null,snapshot=null,toast=null,drawer=null,routeController=null,sessionController=null,refreshQueue=null,online=true,lastRead=0,poll=null,searchController=null,gateGeneration=0,gateController=null;
const poolReadGuard=createLatestReadGuard(),connectionListeners=new Set(),listeners=new Set(),configListeners=new Set(),stockListeners=new Set();
const commandReturnTargets=new WeakMap();
let stockSelectionRevision=0;
let lastReadMonotonic=-Infinity;
let restoreController=null,gateActionBusy=false;
function cancelRestore(){const c=restoreController;restoreController=null;c?.abort();}
const decisionPools={},decisionListeners=new Set(),viewMemories=new Map();
const researchNavigation=createResearchNavigation();
let decisionSelection=null,decisionOrigin='pulse/overview',activeViewKey='';
const decisionDataListeners=new Set();
let decisionPayload=null,decisionPending=null,decisionReadAt=0;
const fastMoveListeners=new Set();
let fastFrame=null,fastRequest=null,fastReadMonotonic=-Infinity;
const transportMonitor=createTransportMonitor();
const streamReady=new EventTarget();
const client=createClient({monitor:transportMonitor,onReplacement:()=>{logout('登录会话已更新，正在核对授权。',true);void restoreSession();},onUnauthorized:()=>logout('本次授权已失效，请重新登录。')});
let channelReader=null,configReads=null;
const revisionHints=createRevisionHintGate();
const verifyAccess=(path,options,data)=>verifyAccessReceipt(path,(options.method||'GET').toUpperCase(),options.body,data);
const api=(path,options={})=>{
 const reads=configReads;
 if(path!=='/api/config'||!reads)return client.api(path,options).then(data=>verifyAccess(path,options,data));
 const method=(options.method||'GET').toUpperCase();
 if(method==='GET'&&Object.keys(options).every(key=>key==='method'||key==='signal'))return reads.request(options.signal);
 // A write is never joined or retried. Reads started before/during it cannot
 // stand in for the original explicit post-write authority verification.
 if(method!=='GET'){reads.invalidate();return client.api(path,options).finally(()=>reads.invalidate());}
 return client.api(path,options);
};
const reportReadFailure=scope=>error=>console.error('FAYO '+scope+' update failed',error?.name||'Error');
// Pool errors belong to the issuing route. A later global alert must not
// disappear when that route is disposed.
let toastScope;
function dismissToast(){
 clearTimeout(notify.timer);
 toastScope?.removeEventListener('abort',dismissToast);
 toastScope=null;
 if(toast)toast.hidden=true;
}
function notify(message,tone='',scope=null) {
 if(scope?.aborted)return;
 dismissToast();
 toastScope=scope;
 toastScope?.addEventListener('abort',dismissToast,{once:true});
 if(!toast){toast=h('div',{class:'fy-toast',role:'status','aria-live':'polite'});document.body.append(toast);}
 toast.className='fy-toast '+tone;toast.textContent=String(message||'');toast.hidden=false;
 notify.timer=setTimeout(dismissToast,6000);
}
function parseRoute() {
 const hash=location.hash.slice(1);
 if(hash.startsWith('/')){const [pathname,query='']=hash.slice(1).split('?'),[view='pulse',sub='',code='',date='']=pathname.split('/');
  if(view==='lab'&&sub.startsWith('shortline-'))return {view,sub,...(/^\d{6}$/.test(code)?{code,date}:{}),...readContext(query)};
  if([...MAIN.map(x=>x[0]),'inbox'].includes(view))return {view,sub};}
 if(LEGACY_ANCHORS[hash])return {view:LEGACY_ANCHORS[hash][0],sub:LEGACY_ANCHORS[hash][1]};
 const alias=ALIASES[location.pathname]||['pulse','overview'];return {view:alias[0],sub:alias[1]};
}
function pendingSettings(){
 return !!role&&!!main?.querySelector('[data-setting-form][data-dirty="true"]');
}
function leaveSettings(){
 return !pendingSettings()||window.confirm('设置尚未保存，放弃修改并离开？');
}
let approvedHashUrl='';
function changeHash(hash){
 const url=new URL(hash,location.href);
 if(url.href===location.href||!leaveSettings())return;
 researchNavigation.clear();
 approvedHashUrl=url.href;
 location.hash=url.hash;
}
function navigateResearch(target,input){
 const intent=researchNavigationIntent(target,input,{role});
 if(!intent){notify('原证券、日期或研究身份待核验，未跳转。');return false;}
 const url=new URL('#/'+intent.target,location.href);
 if(!leaveSettings())return false;
 if(url.href===location.href&&!window.confirm('切换研究范围将清除当前页面未保存的研究草稿，继续？'))return false;
 researchNavigation.prepare(target,input,{role});
 drawer?.close();
 if(url.href===location.href){void renderRoute();return true;}
 approvedHashUrl=url.href;location.hash=url.hash;return true;
}
function navigate(view,sub='') {
 const target='#/'+view+(sub?'/'+sub:'');
 changeHash(target);
}
function findStock(code) {
 const candidates=[...rowsFrom(state?.dashboard?.rows),...rowsFrom(state?.pool),...rowsFrom(state?.trendPool),...rowsFrom(state?.ztPool),...rowsFrom(state?.ztReviewPool)];
 return candidates.find(row=>row.code===code)||null;
}
function setReadingStock(code){
 if(!role||!/^\d{6}$/.test(code||''))return false;
 if(selectedStock===code)return true;
 selectedStock=code;stockSelectionRevision++;
 const controller=sessionController;
 publishReadListeners(stockListeners,[{code,revision:stockSelectionRevision}],{active:()=>!!role&&controller===sessionController&&!controller?.signal.aborted,report:reportReadFailure('stock context')});
 return true;
}
function selectStock(code,row,trigger){if(!setReadingStock(code))return;drawer.open(code,row,trigger);}
// research-records owns disclosure state within one selected archive revision.
const archiveDisclosure=node=>!!node.closest('[data-storage-review]');
function rememberView(){
 if(!main||!activeViewKey)return;
 const memory=viewMemories.get(activeViewKey)||{};
 memory.scrollY=window.scrollY;
 memory.readingMode=frame?.dataset.readingMode||'plain';
 const cards=main.querySelector('.fy-decision-cards');
 if(cards)memory.decisionScrollLeft=cards.scrollLeft;
 memory.open=[...main.querySelectorAll('details[open]')].filter(node=>!archiveDisclosure(node)).map(node=>node.id||node.querySelector('summary')?.textContent).filter(Boolean);
 viewMemories.set(activeViewKey,memory);
}
function restoreView(controller,key){
 const memory=viewMemories.get(key);if(!memory)return;
 requestAnimationFrame(()=>{
  if(controller.signal.aborted||activeViewKey!==key)return;
  for(const node of main.querySelectorAll('details'))if(!archiveDisclosure(node)&&(!node.matches('[data-fy-professional]')||memory.readingMode===frame?.dataset.readingMode)&&memory.open?.includes(node.id||node.querySelector('summary')?.textContent))node.open=true;
  requestAnimationFrame(()=>{if(!controller.signal.aborted&&activeViewKey===key)window.scrollTo({top:memory.scrollY||0,behavior:'instant'});});
 });
}
function setDecision(value){
 if(!role||!/^\d{6}$/.test(value?.code||'')||!/^\d{4}-\d{2}-\d{2}$/.test(value?.day||''))return null;
 const source=value.row||value,plan={...value.plan};
 const row={...source,poolDay:value.day,decisionDay:value.day,decisionPlan:plan};
 if(activeViewKey==='pulse/overview'){rememberView();decisionOrigin=activeViewKey;}
 decisionSelection={code:value.code,day:value.day,row,plan,authority:value.authority||plan.authority,
  decisionId:value.decisionId||plan.decisionId};setReadingStock(value.code);
 const controller=sessionController;
 publishReadListeners(decisionListeners,[decisionSelection],{active:()=>!!role&&controller===sessionController&&!controller?.signal.aborted,report:reportReadFailure('selection')});
 return decisionSelection;
}
function chooseDecision(card,trigger){const selection=setDecision(card);if(selection)drawer?.open(selection.code,selection.row,trigger);}
function prefillPaper(card){if(!role||role!=='edit')return;const selection=setDecision(card);if(!selection)return;drawer?.close();navigate('assets','paper');}
function returnToDecision(){drawer?.close();const [view,sub]=decisionOrigin.split('/');navigate(view||'pulse',sub||'overview');}
function invalidateDecision(){
 const hadResult=decisionPayload!==null;decisionPayload=null;decisionReadAt=0;
 poolReadGuard.begin('@decision');
 if(hadResult)publishReadListeners(decisionDataListeners,[null],{active:()=>!!role&&!sessionController?.signal.aborted,report:reportReadFailure('decision invalidation')});
}
async function loadDecisionCenter(){
 if(!role)return null;
 if(decisionPending){
  const pending=decisionPending,controller=sessionController,session=gateGeneration;
  await pending;
  if(!role||controller!==sessionController||controller?.signal.aborted||session!==gateGeneration)return null;
  return decisionPayload||loadDecisionCenter();
 }
 if(decisionPayload&&performance.now()-decisionReadAt<2500)return decisionPayload;
 const controller=sessionController,session=gateGeneration,ticket=poolReadGuard.begin('@decision');
 const pending=(async()=>{
  const value=await api('/api/decision-center',{signal:controller?.signal,timeoutMs:4500});
  if(!role||controller?.signal.aborted||session!==gateGeneration||!poolReadGuard.current('@decision',ticket))return null;
  decisionPayload=value;decisionReadAt=performance.now();
  const active=()=>!!role&&controller===sessionController&&!controller?.signal.aborted&&session===gateGeneration&&poolReadGuard.current('@decision',ticket);
  publishReadListeners(decisionDataListeners,[value],{active,report:reportReadFailure('decision readout')});
  runReadConsumer(()=>drawer?.update?.(),[],{active,report:reportReadFailure('decision drawer')});return active()?value:null;
 })();
 decisionPending=pending;
 try{return await pending;}finally{if(decisionPending===pending)decisionPending=null;poolReadGuard.finish('@decision',ticket);}
}
async function readPool(key,loader,{append=false,recalculate=false,signal}={}) {
 const controller=sessionController,scope=poolScope(state);
 const assertScope=()=>{
  const clock=state?.marketClock,until=clock?.nextOpenAt;
  if(recalculate&&!online)throw new DOMException('连接中断，等待最新状态后再重算','AbortError');
  if(recalculate&&(role!=='edit'||state?.trading!==true||state.closeSession||clock?.trading===false))
   throw new DOMException('当前时段或权限不允许重算','AbortError');
  if(poolScope(state)!==scope||clock?.trading===false&&until!=null&&(!Number.isSafeInteger(until)||Date.now()>=until))
   throw new DOMException('交易时段或收盘批次已变化','AbortError');
 };
 const assertActive=()=>{
  if(!role||controller!==sessionController||controller?.signal.aborted||signal?.aborted)throw new DOMException('读取已取消','AbortError');
 };
 assertActive();assertScope();
 const token=append?null:poolReadGuard.begin(key);
 try{
  const [kind,board]=key.split(':');
  const archived=!recalculate&&board==='all'&&!append&&state?.closeSession?.cards?.[kind];
  const result=archived||await loader();
  assertActive();assertScope();
  // A superseded response is obsolete for the caller as well as shared views.
  if(!append&&!poolReadGuard.current(key,token))throw new DOMException('读取已被较新结果取代','AbortError');
  return result;
 }finally{if(!append)poolReadGuard.finish(key,token);}
}
function poolScope(s){
 return JSON.stringify([s?.marketClock?.day,s?.marketClock?.trading,s?.marketClock?.nextOpenAt,
  s?.closeSession?.day,s?.closeScan?.snapshotId,s?.pushLogRevision?.boot]);
}
function scopedViewApi(signal) {
 // Share the existing bounded busy policy within this route only. The reader
 // checks the exact read-only paths and never retries exports or mutations.
 const readWorkspace=createWorkspaceReader(api);
 return (path,options={})=>signal&&options.signal===signal&&
  typeof path==='string'&&path.startsWith('/api/research/')&&(options.method||'GET').toUpperCase()==='GET'
   ?readWorkspace(path,options,signal):api(path,options);
}
function context(signal,researchLink=null) {
 const channels=channelReader,viewRoute={...route},memoryKey=activeViewKey;
 const api=scopedViewApi(signal);
 return {
  sessionSignal:sessionController?.signal,
  channelReader:channels,get channelRuntimeState(){return role==='edit'&&online?state:null;},
  get state(){return ['pulse','opportunities'].includes(route.view)?projectClosingWorkspace(state):state;},get auth(){return authInfo;},get role(){return role;},get canEdit(){return role==='edit';},get stock(){return researchLink?.code||selectedStock;},
  researchLink,
  get lastRead(){return lastRead;},get fastFrame(){return fastFrame;},
  waitForDeviceStream(){
   if(signal.aborted||transportMonitor.snapshot().stream?.state==='connected')return Promise.resolve();
   return new Promise(resolve=>{
    const done=()=>{
     clearTimeout(timer);
     signal.removeEventListener('abort',done);
     streamReady.removeEventListener('connected',done);
     resolve();
    };
    const timer=setTimeout(done,1200);
    signal.addEventListener('abort',done,{once:true});
    streamReady.addEventListener('connected',done,{once:true});
   });
  },
  get transportDiagnostics(){
   if(role!=='edit')return null;
   const label=v=>typeof v==='string'&&/^[A-Za-z0-9._-]{1,100}$/.test(v)&&
    !/^(?:unknown|undefined|null|none|n\.?a\.?|[-_.]+)$/i.test(v)?v:null;
   const frontend=label(document.querySelector('meta[name="application-version"]')?.content),backend=label(authInfo?.appVer);
   return {...transportMonitor.snapshot(),networkHint:navigator.onLine!==false,lastStateRead:lastRead||null,
    version:{frontend,backend,installedSource:/^(?!0{40}$)[a-f0-9]{40}$/.test(authInfo?.installedSource||'')?authInfo.installedSource:null,revision:label(document.querySelector('meta[name="frontend-revision"]')?.content),status:!frontend||!backend?'unknown':frontend===backend?'label-match':'mismatch'}};
  },
  get connected(){return online;},
  onConnection(fn){return subscribeReadListener(connectionListeners,fn,signal);},
  get decisionSelection(){return decisionSelection;},get decisionPools(){return decisionPools;},
  get decisionPayload(){return decisionPayload;},get decisionResonance(){return decisionPayload?.resonanceByCode||null;},loadDecisionCenter,
  get viewMemory(){const key=signal?memoryKey:activeViewKey;if(!viewMemories.has(key))viewMemories.set(key,{});return viewMemories.get(key);},
  signal,api,workspaceNavigation:true,refresh:options=>refresh(true,options),navigate,selectStock,setReadingStock,findStock,notify,logout,passwordCreated:()=>{authInfo={...authInfo,hasPassword:true};},
  navigateResearch:(target,input)=>!signal?.aborted&&navigateResearch(target,input),
  chooseDecision,prefillPaper,returnToDecision,closeStock:()=>drawer?.close(),setDecisionPool(key,value){decisionPools[key]=value;},
  onDecisionSelection(fn){return subscribeReadListener(decisionListeners,fn,signal);},
  onStockSelection(fn){return subscribeReadListener(stockListeners,fn,signal);},
  onDecisionCenter(fn){return subscribeReadListener(decisionDataListeners,fn,signal);},
  quoteTrail,readPool:(key,loader,options)=>readPool(key,loader,{...options,signal}),onState(fn){return subscribeReadListener(listeners,(value,options)=>{if(stateEventAffectsRoute(viewRoute,options?.domains))return fn(value,options);},signal);},
  onConfigChange(fn){return subscribeReadListener(configListeners,fn,signal);},
  onFastMoves(fn){return subscribeReadListener(fastMoveListeners,fn,signal);}
 };
}
// The refresh countdown only reads an explicit next-refresh timestamp from
// state/scheduling fields. The snapshot poll cadence and the last page read
// are never turned into a fabricated countdown; without a real next point
// the resident label stays 未判定.
function nextRefreshAt(){
 const candidates=[state?.nextRefreshAt,state?.refreshCountdown?.nextDueAt,state?.marketClock?.nextRefreshAt];
 for(const value of candidates)if(Number.isSafeInteger(value)&&value>0)return value;
 return null;
}
function paintCountdown(){
 if(!statusCountdown)return;
 const due=nextRefreshAt();
 if(due===null){statusCountdown.textContent='刷新 未判定';statusCountdown.title='后端未下发下一次刷新时点，不以页面读取节奏推算。';return;}
 const remain=Math.ceil((due-Date.now())/1000);
 statusCountdown.textContent=remain>0?'刷新 '+remain+'s':'刷新 到期';
 statusCountdown.title='下一次刷新时点（后端调度字段）：'+new Date(due).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
}
const clockText=at=>new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(at);
function snapshotStatus() {
 publishReadListeners(connectionListeners,[online],{active:()=>!!role,report:reportReadFailure('connection')});
 if(!connection||!snapshot)return;
 connection.textContent=!online?'连接中断 · 保留上次内容':lastRead?'最近读取 '+new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(lastRead):'正在读取云端';
 connection.dataset.offline=String(!online);
 connection.title='最近完整状态读取时间。异动卡另有轻量读取时间，报价仍按原始时点判断。';
 const historical=state?.trading===false||state?.isSnapshot===true||state?.dashboard?.isSnapshot===true;
 const tradeDay=reviewDate(historical?(state?.closeSession?.day||state?.dashboard?.snapshotDay||state?.snapshotFieldDays?.dashboard||state?.snapshotDay||state?.marketRecovery?.referenceDay):
   (state?.marketClock?.day||state?.dashboard?.snapshotDay||state?.snapshotDay));
 snapshot.hidden=false;
 snapshot.textContent='数据基准日 · '+(tradeDay||(!lastRead?'加载中…':'源端未提供交易日'))+
  (!online?' · 连接中断，保留上次快照':historical?' · 最近交易日快照':state?.trading===true?' · 今日盘中':'');
 // Resident one-line status: market state, last update, real countdown only.
 const trading=state?.marketClock?.trading??state?.trading;
 const marketLabel=!online?'连接中断':trading===true?'盘中':trading===false?'休市':'市场未判定';
 if(statusMarket){statusMarket.textContent=marketLabel;statusMarket.dataset.state=!online?'offline':trading===true?'open':trading===false?'closed':'unknown';}
 if(statusUpdated)statusUpdated.textContent=lastRead?'读取 '+clockText(lastRead):online?'加载中…':'读取失败';
 statusMarket?.parentElement?.setAttribute('aria-label',marketLabel+'，'+statusUpdated.textContent+'，数据来源与运行状态');
 statusUpdated.title='最近完整状态读取时间（北京时间），报价请看行情原始时点';
 paintCountdown();
 if(sidebarStatus)sidebarStatus.textContent=marketLabel+(tradeDay?' · 基准日 '+tradeDay:'');
 if(diagnosticsBody){
  const source=typeof state?.dashboard?.source==='string'&&state.dashboard.source?state.dashboard.source:'源端未提供';
  const observed=Number.isSafeInteger(state?.dashboard?.observedAt)&&state.dashboard.observedAt>0?clockText(state.dashboard.observedAt):'未判定';
  const nextOpen=Number.isSafeInteger(state?.marketClock?.nextOpenAt)&&state.marketClock.nextOpenAt>0?
   new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(state.marketClock.nextOpenAt):'未判定';
  const components=Array.isArray(state?.systemReadiness?.components)?state.systemReadiness.components:null;
  const running=components?'运行状态 · 组件 '+components.length+' 项'+
    ' · 正常 '+components.filter(row=>row?.status==='ready'||row?.status==='ok').length+
    ' · 待核对 '+components.filter(row=>row?.status!=='ready'&&row?.status!=='ok').length:
    '运行状态 · 当前身份未下发组件状态';
  diagnosticsBody.replaceChildren(
   h('span',{},'行情来源 · '+source),h('span',{},'行情观察时间 · '+observed),
   h('span',{},'下一开盘 · '+nextOpen),h('span',{},running));
 }
}
function revealCurrentTab(nav) {
 if(!nav.clientWidth||nav.scrollWidth<=nav.clientWidth)return;
 const tab=nav.querySelector('[aria-current]');
 if(!tab)return;
 const bounds=nav.getBoundingClientRect(),item=tab.getBoundingClientRect();
 const left=bounds.left+nav.clientLeft,right=left+nav.clientWidth;
 // Move this strip only. A tab reached from the dock or a link must not scroll the document.
 if(item.left<left)nav.scrollLeft+=item.left-left-4;
 else if(item.right>right)nav.scrollLeft+=item.right-right+4;
}
let productBar=null, favoriteButton=null;
let statusMarket=null,statusUpdated=null,statusCountdown=null,diagnosticsBody=null,sidebarStatus=null;
const recentWorkspaces=[];
let favorites=[];
let favoritesRevision=null,favoritesReadTurn=0;
function rememberProduct(key){
 const i=recentWorkspaces.indexOf(key);
 if(i>=0)recentWorkspaces.splice(i,1);
 recentWorkspaces.unshift(key);
 if(recentWorkspaces.length>6)recentWorkspaces.pop();
}
async function readFavoriteWorkspaces(signal){
 const session=sessionController,turn=++favoritesReadTurn;
 const value=await api('/api/config',{signal});
 if(signal.aborted||session!==sessionController||session?.signal.aborted||role!=='edit'||turn!==favoritesReadTurn)return;
 if(value.ok!==true||!Number.isSafeInteger(value.revision)||value.revision<0||!Array.isArray(value.favoriteWorkspaces))throw Error('设置版本或收藏数据待核验');
 if(favoritesRevision!==null&&value.revision<favoritesRevision)throw Error('设置版本回退，请核对当前服务器');
 favorites=value.favoriteWorkspaces;
 favoritesRevision=value.revision;
 paintFavorite();
}
function paintFavorite(){
 if(!favoriteButton || !role)return;
 const [id]=activeProduct(route.view,route.sub||'overview');
 const selected=favorites.includes(id);
 favoriteButton.textContent=selected?'已收藏':'收藏工作区';
 favoriteButton.setAttribute('aria-pressed',String(selected));
}
async function toggleFavorite(){
 if(role!=='edit' || favoriteButton.disabled)return;
 const signal=sessionController.signal;
 const [id]=activeProduct(route.view,route.sub||'overview');
 const control=favoriteButton;
 control.disabled=true;
 try{
  if(favoritesRevision===null)await readFavoriteWorkspaces(signal);
  if(signal.aborted || role!=='edit')return;
  if(favoritesRevision===null)throw Error('请先核对最新收藏设置');
  const next=favorites.includes(id)?favorites.filter(key=>key!==id):[...favorites,id];
  await api('/api/config',{method:'POST',body:{favoriteWorkspaces:next,expectedRevision:favoritesRevision},signal});
  await readFavoriteWorkspaces(signal);
  if(!signal.aborted)notify('工作区收藏已保存');
 }catch(error){
  if(!signal.aborted){notify(error.message,'error');favoritesRevision=null;}
 }finally{control.disabled=false;}
}
// #1146 frozen navigation. Resolve destinations from the authenticated app,
// never from the prototype's sample account or simulated data.
const CENTERS=[
 ['市场分析',[['market','◈','市场分析中心']]],
 ['智能选股',[['picks','◎','智能选股中心'],['radar','◉','Radar 实时雷达中心']]],
 ['智能决策',[['home','⌂','全局指挥中心'],['stock','◍','个股深度分析中心']]],
 ['成绩与复盘',[['evolution','↺','复盘与绩效中心']]],
 ['运行状态',[['ops','⬡','系统运行状态中心']]],
 ['量化研究',[['strategy','◆','六大策略中心']]],
 ['风险管理',[['portfolio','⬢','持仓与风险管理中心']]],
 ['系统运行',[['notice','✉','消息与飞书通知中心'],['settings','⚙','系统设置与管理中心']]]
];
function centerRoutes(){
 const rows=new Map(visibleProductRows(role).map(row=>[row[0],row]));
 for(const [id,route] of [['radar','intraday'],['settings','preferences']]){
  const dest=Object.values(WORKSPACE_ROUTES).flat().find(([, ,sub,access])=>sub===route&&(!access||access===role));
  if(dest)rows.set(id,[id,...dest]);
 }
 return rows;
}
function productNav(){
 const nav=h('nav',{class:'fy-product-nav','aria-label':'全系统导航'});
 const rows=centerRoutes(),primary=new Set();
 for(const [group,items] of CENTERS){
  const links=[];
  for(const [id,glyph,name] of items){
   if(!rows.has(id))continue;
   const [,,view,sub]=rows.get(id);
   primary.add(id);
   links.push(h('a',{href:'#/'+view+'/'+sub,'data-product':id},
    h('span',{'aria-hidden':'true'},glyph),h('span',{},name)));
  }
  if(links.length)nav.append(h('details',{open:true},h('summary',{},group),links));
 }
 const extra=h('details',{},h('summary',{},'其他工作区'));
 for(const [group,items] of PRODUCT_GROUPS){
  const permitted=items.filter(([id])=>rows.has(id)&&!primary.has(id));
  if(!permitted.length)continue;
  extra.append(h('div',{class:'fy-product-group'},group),...permitted.map(([id,name,view,sub,glyph])=>
   h('a',{href:'#/'+view+'/'+sub,'data-product':id},icon(glyph),h('span',{},name))));
 }
 nav.append(extra);
 // The single-file review artifact has no sibling HTML files.
 if(!document.querySelector('meta[name="fayo-artifact-scope"]')){
  nav.append(h('a',{href:'/nova/muse-live.html'},'数据状态与证据'));
 }
 return nav;
}
function createFrame() {
 quoteTrail.clear();
 const brand=h('a',{class:'fy-brand',href:'#/pulse/overview','aria-label':'绯曜 FAYO 首页'},h('img',{src:brandMark,width:'40',height:'40',alt:''}),h('span',{},h('strong',{},'绯曜 FAYO'),h('small',{},'天枢智策')));
 const nav=h('nav',{class:'fy-nav','aria-label':'主要工作空间'}),dock=h('nav',{class:'fy-dock','aria-label':'手机主要工作空间'});
 for(const[view,label,key]of MAIN){
  nav.append(h('button',{type:'button','data-fy-route':view,onClick:()=>navigate(view)},icon(key),h('span',{},label)));
  // Original internal five-space navigation remains available on wide views and via URLs.
 }
 for(const [label,view,sub,key] of REFERENCE_MOBILE){
  dock.append(h('button',{type:'button','data-fy-route':view,'data-fy-sub':sub,'data-workspace-tab':label,onClick:()=>navigate(view,sub)},icon(key),h('span',{},label)));
 }
 const referenceTop=h('nav',{class:'fy-reference-topnav','aria-label':'主要导航'},
  REFERENCE_TOP.map(([label,view,sub,key])=>h('button',{type:'button','data-reference-view':view,'data-reference-sub':sub,'data-workspace-tab':label,onClick:()=>navigate(view,sub)},icon(key),
   h('span',{class:'fy-desktop-tab-label'},label),h('span',{class:'fy-mobile-tab-label'},mobileLabels[label]||label))));
 connection=h('span',{class:'fy-status','aria-live':'polite'});
 const search=button([icon('search'),h('span',{},'搜股票')],openSearch,'quiet');search.classList.add('fy-stock-search-entry');search.setAttribute('aria-label','搜索股票与功能');search.setAttribute('aria-keyshortcuts','Control+K Meta+K');
 const refreshButton=button(icon('refresh'),()=>refresh(true),'quiet');refreshButton.setAttribute('aria-label','刷新云端数据');
 const badge=h('b',{class:'fy-radar-unread',hidden:true});const inbox=button(icon('bell'),()=>navigate('inbox','all'),'quiet');inbox.append(badge);
 const notifier=createRadarNotifier(notify);subscribeReadListener(listeners,()=>{const radar=state?.opportunityRadar,n=radar?.system?.unreadCount;badge.hidden=!(n>0);badge.textContent=n>99?'99+':String(n??'');notifier.update(radar);},sessionController?.signal);sessionController?.signal.addEventListener('abort',()=>notifier.stop(),{once:true});inbox.setAttribute('aria-label','资讯与通知');
 const identity=button(icon('user'),openIdentity,'quiet');identity.setAttribute('aria-label','账户与授权');identity.setAttribute('title',role==='edit'?'所有者':'身份待核验');
 const actions=h('div',{class:'fy-actions'},search,refreshButton,inbox,identity);
 const centerSheet=h('dialog',{class:'fy-center-sheet','aria-label':'全部中心'},
  h('button',{type:'button',onClick:()=>centerSheet.close()},'关闭'),productNav());
 centerSheet.addEventListener('click',event=>{if(event.target.closest('a'))centerSheet.close();});
 const toggle=h('button',{type:'button',class:'fy-center-toggle','aria-label':'收起或展开导航',onClick:()=>{
  if(getComputedStyle(dock).display!=='none')centerSheet.showModal();
  else frame.classList.toggle('fy-centers-hidden');
 }},'☰');
 statusMarket=h('span',{class:'fy-topbar-market','data-state':'unknown'},'市场未判定');
 statusUpdated=h('span',{class:'fy-topbar-updated'},'加载中…');
 statusCountdown=h('span',{class:'fy-topbar-countdown'},'刷新 未判定');
 const diagnosticsPanel=h('section',{id:'fy-status-details',class:'fy-topbar-diagnostics',hidden:true,'aria-label':'数据来源与运行状态'});
 const statusCluster=h('button',{type:'button',class:'fy-topbar-status','aria-expanded':'false','aria-controls':'fy-status-details',
  'aria-label':'市场状态，展开数据来源与运行状态',onClick:()=>{
   diagnosticsPanel.hidden=!diagnosticsPanel.hidden;
   statusCluster.setAttribute('aria-expanded',String(!diagnosticsPanel.hidden));
  }},statusMarket,statusUpdated,statusCountdown,h('span',{class:'fy-topbar-caret','aria-hidden':'true'},'▾'));
 // The same live countdown follows the disclosure on narrow screens.
 const compactStatus=window.matchMedia('(max-width: 520px)');
 const placeCountdown=()=>{
  if(compactStatus.matches)diagnosticsPanel.prepend(statusCountdown);
  else statusUpdated.after(statusCountdown);
 };
 compactStatus.addEventListener('change',placeCountdown,{signal:sessionController.signal});
 placeCountdown();
 const header=h('header',{class:'fy-header'},toggle,brand,referenceTop,nav,statusCluster,actions);
 const sidebar=h('aside',{class:'fy-product-sidebar'},h('a',{class:'fy-product-brand',href:'#/pulse/overview','aria-label':'绯曜首页'},h('i',{'aria-hidden':'true'}),h('b',{},'FAYO'),h('span',{},'绯曜')),productNav(),h('div',{class:'fy-sidebar-status'},h('span',{},'数据状态'),sidebarStatus=h('span',{class:'fy-sidebar-status-value'},'加载中…')));
 productBar=h('div',{class:'fy-product-title'});
 favoriteButton=role==='edit'?button('收藏工作区',toggleFavorite,'quiet'):null;
 let reading;
 const readingButtons=new Map();
 for(const [mode,label]of [['plain','普通模式'],['professional','专业模式']]){
  const control=button(label,()=>{
   if(!reading?.setMode(mode))return;
   frame.dataset.readingMode=reading.mode;
   for(const [key,b]of readingButtons)b.setAttribute('aria-pressed',String(key===mode));
  },'quiet');control.setAttribute('aria-pressed',String(mode==='plain'));readingButtons.set(mode,control);
 }
 const readingControls=h('div',{class:'fy-reading-mode',role:'group','aria-label':'信息展示模式','aria-describedby':'fy-reading-mode-description'},...readingButtons.values(),h('span',{class:'fy-mode-description',id:'fy-reading-mode-description'},'普通模式先读结论、依据与风险；专业模式展开已标记的被动证据。两种模式使用同一数据，不改变权限、交易规则或实际操作。'));
 readingButtons.get('plain').title='先读结论、依据与风险；原始资料仍可展开';
 readingButtons.get('professional').title='展开已标记的专业证据，不改变业务数据或权限';
 const theme=createThemePreference(document.documentElement,{signal:sessionController.signal});
 const themeSelect=h('select',{class:'fy-theme-select','aria-label':'外观主题',title:'仅保存本机外观，不修改账户配置',onChange:e=>theme.setMode(e.currentTarget.value)},
  ...[['system','跟随系统'],['light','浅色'],['dark','深色']].map(([value,label])=>h('option',{value},label)));
 themeSelect.value=theme.mode;
 window.addEventListener('storage',event=>{
  if(event.storageArea===window.localStorage&&event.key==='fayo-ui-theme-v2')themeSelect.value=theme.reload();
 },{signal:sessionController.signal});
 const workspaceTitle=h('div',{class:'fy-workspace-heading'},productBar,h('div',{class:'fy-workspace-actions'},readingControls,themeSelect,favoriteButton));
 // The compact dock uses the same role-filtered destinations as the desktop.
 const destinations=centerRoutes();
 dock.replaceChildren(...[['home','⌂','指挥'],['market','◈','市场'],['picks','◎','选股'],['radar','◉','雷达']]
  .filter(([id])=>destinations.has(id)).map(([id,glyph,label])=>{
   const [,,view,sub]=destinations.get(id);
   return h('button',{type:'button','data-product':id,onClick:()=>navigate(view,sub)},h('b',{'aria-hidden':'true'},glyph),h('span',{},label));
  }),h('button',{type:'button',onClick:()=>centerSheet.showModal()},h('b',{'aria-hidden':'true'},'☰'),h('span',{},'更多')));
 const businessNav=h('nav',{class:'fy-business-nav','aria-label':'V6 原业务功能导航'},BUSINESS_NAV.map(([label,view,sub])=>
  h('button',{type:'button','data-business-view':view,'data-business-sub':sub,onClick:()=>navigate(view,sub)},
   icon(({pulse:'pulse',opportunities:'spark',lab:'lab',inbox:'bell',assets:'assets',settings:'settings'})[view]),h('span',{},label))));
 main=h('main',{class:'fy-main',id:'fayo-content',tabindex:'-1'});
 workspaceNav=h('nav',{class:'fy-workspace-nav','aria-label':'当前标签功能',hidden:true});
 snapshot=h('div',{class:'fy-snapshot',role:'status',hidden:true});
 diagnosticsBody=h('div',{class:'fy-topbar-diagnostics-body'});
 const meta=h('div',{class:'fy-connection-bar'},connection);
 if(role==='edit')meta.append(h('a',{class:'fy-deployment-guide fy-button secondary',
  href:'https://github.com/solviq87-cpu/v6-stock-system/blob/dev/DEPLOYMENT.md',target:'_blank',rel:'noopener noreferrer'},'部署交接文档'));
 diagnosticsPanel.append(meta,snapshot,diagnosticsBody);
  frame=h('div',{class:'fayo-app fy-reference-shell fy-product-shell'},h('a',{class:'fy-skip',href:'#fayo-content'},'跳转到主要内容'),sidebar,header,diagnosticsPanel,businessNav,workspaceTitle,workspaceNav,main,dock);
 frame.append(centerSheet);
 frame.dataset.design='research';
 root.replaceChildren(frame);
 if(location.hash==='#/pulse/market-overview?focus=appearance')themeSelect.focus();
 frame.dataset.readingMode='plain';reading=createReadingMode(root,{signal:sessionController.signal});
 if(role==='edit')void readFavoriteWorkspaces(sessionController.signal).catch(()=>{});
 let previousWidth=window.innerWidth;
 window.addEventListener('resize',()=>{
  if(window.innerWidth===previousWidth)return;
  previousWidth=window.innerWidth;
  revealCurrentTab(referenceTop);revealCurrentTab(workspaceNav);
 },{signal:sessionController.signal});
 drawer=createStockDrawer(context(null));root.append(drawer.element);
 const countdownTimer=setInterval(paintCountdown,1000);
 sessionController.signal.addEventListener('abort',()=>clearInterval(countdownTimer),{once:true});
 attachFoldMemory(main,sessionController.signal);
 snapshotStatus();
}
// Card fold memory: only booleans under route-scoped keys are persisted.
// Keys use a stable element id when present, otherwise a hash of the summary
// text plus its occurrence index among same-summary cards, so same-named
// cards never share state and no card content is stored.
const FOLD_STORE_KEY='fayo-card-fold-v1',FOLD_STORE_MAX=500;
function readFoldStore(){
 try{
  const parsed=JSON.parse(localStorage.getItem(FOLD_STORE_KEY)||'{}');
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return {};
  return Object.fromEntries(Object.entries(parsed).filter(([key,value])=>key.length<=200&&typeof value==='boolean'));
 }catch{return {};}
}
function writeFoldStore(store){
 try{
  const keys=Object.keys(store);
  for(const key of keys.slice(0,Math.max(0,keys.length-FOLD_STORE_MAX)))delete store[key];
  localStorage.setItem(FOLD_STORE_KEY,JSON.stringify(store));
 }catch{}
}
const foldHash=text=>{let hash=0x811c9dc5;for(let i=0;i<text.length;i++){hash^=text.charCodeAt(i);hash=Math.imul(hash,0x01000193)>>>0;}return hash.toString(36);};
function foldKeyFor(node,siblings){
 const route=activeViewKey||'unknown';
 if(node.id){
  const same=siblings.filter(item=>item.id===node.id);
  return route+'|id:'+node.id+'#'+same.indexOf(node);
 }
 const label=(node.querySelector(':scope > summary')?.textContent||'').replace(/\s+/g,' ').trim().slice(0,80);
 const hash=foldHash(label);
 const same=siblings.filter(item=>!item.id&&foldHash((item.querySelector(':scope > summary')?.textContent||'').replace(/\s+/g,' ').trim().slice(0,80))===hash);
 return route+'|s:'+hash+'#'+same.indexOf(node);
}
function applyFoldMemory(scope){
 if(!scope||!activeViewKey)return;
 const store=readFoldStore(),nodes=[...scope.querySelectorAll('details')];
 for(const node of nodes){
  // Professional-mode disclosures are owned by the reading mode, not fold memory.
  if(archiveDisclosure(node)||node.dataset.fyFoldKey||node.matches('[data-fy-professional]')||node.querySelector('input[type="password"]'))continue;
  const key=foldKeyFor(node,nodes);
  node.dataset.fyFoldKey=key;
  if(Object.hasOwn(store,key))node.open=store[key];
 }
}
function attachFoldMemory(scope,signal){
 let queued=false;
 const observer=new MutationObserver(()=>{
  if(queued)return;queued=true;
  requestAnimationFrame(()=>{queued=false;if(!signal.aborted)applyFoldMemory(scope);});
 });
 observer.observe(scope,{childList:true,subtree:true});
 const onToggle=event=>{
  const node=event.target;
  if(!(node instanceof HTMLDetailsElement)||!scope.contains(node)||!node.dataset.fyFoldKey||archiveDisclosure(node)||node.matches('[data-fy-professional]'))return;
  const store=readFoldStore();
  delete store[node.dataset.fyFoldKey];
  store[node.dataset.fyFoldKey]=node.open;
  writeFoldStore(store);
 };
 // toggle does not bubble; capture sees card folds without touching nav/gate details.
 document.addEventListener('toggle',onToggle,true);
 signal.addEventListener('abort',()=>{observer.disconnect();document.removeEventListener('toggle',onToggle,true);},{once:true});
 applyFoldMemory(scope);
}
async function renderRoute() {
 if(!role||!main)return;
 rememberView();
 route=parseRoute();if(route.view==='lab'&&!workspaceIndex.has('lab/'+route.sub))route.sub='desk';routeController?.abort();listeners.clear();fastMoveListeners.clear();fastFrame=null;fastRequest=null;fastReadMonotonic=-Infinity;routeController=new AbortController();
 activeViewKey=route.view+'/'+(route.sub||'overview');
 const researchLink=researchNavigation.take(activeViewKey,role);
 const controller=routeController,ctx=context(controller.signal,researchLink);
 frame.dataset.terminalView=route.view==='pulse'&&route.sub==='review'?'review':
  route.view==='pulse'&&(!route.sub||route.sub==='overview')?'home':'';
 const sub=route.sub||({opportunities:'ranked',assets:'overview',inbox:'all',settings:'preferences'}[route.view]||'');
 const workspace=workspaceFor(route.view,sub);
 frame.dataset.workspace=workspace;
 const [productId,productTitle]=activeProduct(route.view,sub||'overview');
 rememberProduct(productId);
 const productGroup=PRODUCT_GROUPS.find(([,items])=>items.some(([id])=>id===productId))?.[0]||'工作区';
 const leafLabel=workspaceSubLabel(Object.values(WORKSPACE_ROUTES).flat(),role,route.view,sub||'overview');
 productBar.replaceChildren(h('small',{},productGroup+(leafLabel&&leafLabel!==productTitle?' / '+leafLabel:'')),h('h1',{},productTitle));
 main.dataset.fyCurrentRoute=route.view+'/'+(sub||'overview');
 paintFavorite();
 for(const link of frame.querySelectorAll('[data-product]')){
  const selected=route.view==='opportunities'&&sub==='intraday'?'radar':route.view==='settings'&&sub!=='diagnostics'?'settings':productId;
  if(link.dataset.product===selected)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
 }
 frame.querySelectorAll('.fy-nav [data-fy-route]').forEach(node=>{const active=node.dataset.fyRoute===route.view&&(!node.dataset.fySub||node.dataset.fySub===route.sub);node.dataset.current=String(active);if(active)node.setAttribute('aria-current','page');else node.removeAttribute('aria-current');});
 frame.querySelectorAll('[data-business-view]').forEach(node=>{
  const active=route.view===node.dataset.businessView&&route.sub===node.dataset.businessSub;
  node.dataset.current=String(active);
  if(active)node.setAttribute('aria-current','page');else node.removeAttribute('aria-current');
 });
 frame.querySelectorAll('[data-workspace-tab]').forEach(node=>{
  const active=node.dataset.workspaceTab===(route.view==='opportunities'&&sub==='scan'?'复盘':primaryOf[workspace]);
  node.dataset.current=String(active);
  if(active)node.setAttribute('aria-current','true');
  else node.removeAttribute('aria-current');
 });
 const destinations=distinctDestinations(secondary(workspace,route.view,sub),role);
 workspaceNav.hidden=destinations.length<2;
 const navKey=destinations.map(x=>x[1]+'/'+x[2]).join('|');
 if(workspaceNav.dataset.workspace!==navKey){
  workspaceNav.dataset.workspace=navKey;
  workspaceNav.replaceChildren(...destinations.map(([label,view,target])=>h('button',{type:'button',
   'data-workspace-route':view+'/'+target,onClick:()=>navigate(view,target)},label)));
 }
 for(const tab of workspaceNav.children){
  if(tab.dataset.workspaceRoute===route.view+'/'+sub)tab.setAttribute('aria-current','page');
  else tab.removeAttribute('aria-current');
 }
 revealCurrentTab(frame.querySelector('.fy-reference-topnav'));
 revealCurrentTab(workspaceNav);
 document.title=productTitle+' · 绯曜 FAYO';
 window.scrollTo({top:0,behavior:'instant'});
 try {
  if(route.view==='pulse'&&(!route.sub||route.sub==='overview'))main.replaceChildren(renderTerminalOverview(ctx));
  else if(route.view==='pulse'&&route.sub==='review')main.replaceChildren(renderReferenceReview(ctx));
  else if(route.view==='pulse'&&route.sub==='review-details')main.replaceChildren(renderDailyReview(ctx));
  else if(route.view==='pulse'&&['etf','events'].includes(sub)){
   main.replaceChildren(h('div',{class:'fy-loading',role:'status','data-pending-route':route.view+'/'+sub},'正在打开工作空间…'));
   const requestedRoute={...route};
   const {renderCapitalPolicy}=await import('./capital-policy-workspaces.mjs');
   if(controller.signal.aborted)return;
   const content=await renderCapitalPolicy(requestedRoute,ctx);
   if(!controller.signal.aborted)main.replaceChildren(content);
  }
  else if(route.view==='pulse'&&['stock','chart'].includes(sub)){
   const choices=h('section',{class:'fy-panel fy-product-stock'},
    button('查找证券',openSearch,'primary'),createLinkedStockChart(ctx));
   main.replaceChildren(choices);
  }
  else if(route.view==='pulse')main.replaceChildren(renderPulse(route,ctx));
  else if(route.view==='opportunities')main.replaceChildren(renderOpportunities(route,ctx));
  else {
   main.replaceChildren(h('div',{class:'fy-loading',role:'status','data-pending-route':route.view+'/'+sub},'正在打开工作空间…'));
   const module=route.view==='lab'?await import('./research.js'):await import('./operations.js');
   if(controller.signal.aborted)return;
   const view=route.view==='lab'?await module.renderResearch(route,ctx):await module.renderOperations(route,ctx);
   if(controller.signal.aborted)return;
   main.replaceChildren(view);
   if(route.view==='settings'&&sub==='diagnostics'&&ctx.canEdit){
    const {cardAuditPanel}=await import('./card-audit.mjs');
    if(!controller.signal.aborted)view.prepend(cardAuditPanel(ctx));
   }
   if(route.view==='lab'){const extra=await import('./research-extensions.js');if(!controller.signal.aborted)extra.appendResearchExtensions(view,route,ctx);}
  }
 }catch(error){if(controller.signal.aborted)return;main.replaceChildren(empty('该工作空间暂时未能打开',error.message),button('重新打开',renderRoute));notify(error.message,'error');}
 if(!controller.signal.aborted){attachStationCards(main,{route:activeViewKey,signal:controller.signal});if(drawer?.element)attachStationCards(drawer.element,{route:'pulse/stock',scope:'drawer',signal:controller.signal});}
 if(!researchLink)restoreView(controller,activeViewKey);
}
function refresh(manual=false,{showSuccess=true,invalidate=false,config=manual,domains}={}) {
 if(!role||!refreshQueue)return Promise.resolve(false);
 if(manual||invalidate&&(!domains||domains.some(domain=>['market','strategy','risk','account','evidence','research','model','archive'].includes(domain))))invalidateDecision();
 return refreshQueue.request({manual,showSuccess,invalidate,config,domains});
}
async function readState({manual,showSuccess,config=false,domains,invalidate=false},controller,current=()=>true) {
 const requestedInvalidation=invalidate;
 // A successful manual read should not cover controls in the next workspace.
 // The read itself and transport failures still belong to the whole session.
 const readScope=routeController?.signal;
 const active=()=>!!role&&controller===sessionController&&!controller.signal.aborted&&current();
 if(!active())return false;
 // Full authority refresh supersedes an in-flight lightweight read.
 cancelFastRead();
 // Configuration reads are independent of market snapshot success and still
 // pass the original protected API and revision checks.
 let channelsRefreshed=false;
 const syncConfig=()=>{
  runReadConsumer(()=>{
   if(channelReader?.hasSubscribers()){channelsRefreshed=true;return channelReader.refresh(true);}
  },[],{active,report:reportReadFailure('channels')});
  // Never satisfy a newer invalidation with a pre-event response.
  configReads?.invalidate();
  runReadConsumer(()=>readFavoriteWorkspaces(controller.signal),[],{active,report:reportReadFailure('favorites')});
  publishReadListeners(configListeners,[],{active,report:reportReadFailure('config')});
 };
 if(config&&role==='edit'){revisionHints.shouldRead(state?.configRevisionHint,favoritesRevision,{force:true});syncConfig();}
 if(!active())return false;
 const oldState=state;
 let incoming,next;
 try{
  incoming=await api('/api/state',{signal:controller.signal});
  if(!active())return false;
  if(incoming?.sessionRole!==role||incoming?.authenticated!==true){
   logout('服务端身份或权限已变化，请重新登录。');return false;
  }
  assertAuthoritySnapshot(incoming);
  next=retainMarket(state,incoming);
 }catch(error){
  if(!active())return false;
  online=false;poolReadGuard.reset();
  runReadConsumer(()=>{
   channelReader?.runtimeChanged();
   if(!channelsRefreshed&&channelReader?.hasSubscribers())return channelReader.refresh(manual);
  },[],{active,report:reportReadFailure('channels')});
  runReadConsumer(snapshotStatus,[],{active,report:reportReadFailure('connection label')});
  if(manual)runReadConsumer(()=>notify(error.message,'error'),[],{active,report:reportReadFailure('notification')});
  return false;
 }
 if(!active())return false;
 // Only an accepted authority read updates transport freshness. A local
 // component exception must never be reported as a failed server request.
 const bootChanged=!!oldState&&oldState.pushLogRevision?.boot!==next.pushLogRevision?.boot;
 if(bootChanged)domains=undefined;
 if(oldState&&(bootChanged||oldState.pushLogRevision?.revision!==next.pushLogRevision?.revision)){
  invalidate=true;
  if(domains)domains=[...new Set([...domains,'push'])];
  // An ordinary poll learning about a new delivery receipt is not an unknown
  // authority reset. Preserve full recovery for explicit unknown events/boots.
  else if(!requestedInvalidation&&!bootChanged)domains=['push'];
 }
 const researchReceiptChanged=stateResearchChanged(oldState,next);
 const oldReceipts=oldState?.systemReadiness?.components,newReceipts=next.systemReadiness?.components;
 const researchReceiptLost=researchReceiptChanged&&(typeof oldState?.learningRevision==='string'&&typeof next.learningRevision!=='string'||
  Array.isArray(oldReceipts)&&(!Array.isArray(newReceipts)||oldReceipts.some(row=>!row||typeof row.id!=='string'||['history-financial','feedback','model-evidence'].includes(row.id)&&!newReceipts.some(nextRow=>nextRow?.id===row.id)))||
  Array.isArray(newReceipts)&&newReceipts.some(row=>!row||typeof row.id!=='string'));
 if(researchReceiptChanged){invalidateDecision();invalidate=true;if(domains)domains=[...new Set([...domains,'research','evidence','model','risk'])];}
 if(oldState&&poolScope(oldState)!==poolScope(next)){
  poolReadGuard.reset();
  invalidateDecision();
  for(const key of Object.keys(decisionPools))delete decisionPools[key];
  invalidate=true;
  domains=undefined;
 }
 state=next;lastRead=Date.now();lastReadMonotonic=performance.now();online=true;
 if(bootChanged)controller.quotes?.clear();
 controller.quotes?.request(!requestedInvalidation||manual);
 if(returnToTianshu({url:location.href,snapshot:incoming}))return true;
 // A missed event can be repaired by the next ordinary authority snapshot.
 if(!config&&role==='edit'&&revisionHints.shouldRead(incoming.configRevisionHint,favoritesRevision))syncConfig();
 runReadConsumer(()=>{
  if(!channelsRefreshed&&channelReader?.hasSubscribers())return channelReader.refresh(manual||oldState?.feishuSecReady!==state?.feishuSecReady);
 },[],{active,report:reportReadFailure('channels')});
 runReadConsumer(()=>{
  for(const row of [...rowsFrom(incoming.dashboard?.rows),...rowsFrom(incoming.pool),...rowsFrom(incoming.ztPool)])
   runReadConsumer(()=>quoteTrail.add(row),[],{active,report:reportReadFailure('quote trail')});
 },[],{active,report:reportReadFailure('quote trail input')});
 runReadConsumer(snapshotStatus,[],{active,report:reportReadFailure('connection label')});
 if(!active())return false;
 try{
  if(!main?.firstElementChild||main.firstElementChild.matches('.fy-loading:not([data-pending-route])'))await renderRoute();
 }catch(error){if(active())reportReadFailure('workspace')(error);}
 if(!active())return false;
 publishReadListeners(listeners,[state,{manual,...(invalidate?{invalidate:true}:{}),...(domains?{domains}:{}),...(researchReceiptChanged&&!requestedInvalidation&&!bootChanged&&!researchReceiptLost?{receiptOnlyResearchChange:true}:{})}],{active,report:reportReadFailure('view')});
 runReadConsumer(()=>drawer?.update?.({manual}),[],{active,report:reportReadFailure('drawer')});
 if(!active())return false;
 if(manual&&showSuccess)runReadConsumer(()=>notify('已读取云端状态，报价原始时点见页面','',readScope),[],{active,report:reportReadFailure('notification')});
 return active();
}
function cancelFastRead(){
 const request=fastRequest;fastRequest=null;request?.controller.abort();
}
async function refreshAutomatically() {
 if(!role||document.visibilityState!=='visible')return;
 const isFastRoute=route.view==='opportunities'&&['auction','movement'].includes(route.sub);
 if(!online||refreshQueue?.pending||state?.marketClock?.trading===false||!isFastRoute||drawer?.isOpen()||!lastRead||performance.now()-lastReadMonotonic>=10000)return refresh(false);
 if(refreshQueue?.busy||fastRequest||performance.now()-fastReadMonotonic<4000)return;
 const controller=routeController,session=sessionController,started=performance.now(),request={controller:new AbortController()};fastRequest=request;
 const stop=()=>request.controller.abort();
 controller.signal.addEventListener('abort',stop,{once:true});session.signal.addEventListener('abort',stop,{once:true});
 const active=()=>!!role&&controller===routeController&&session===sessionController&&!controller.signal.aborted&&!session.signal.aborted&&!request.controller.signal.aborted&&fastRequest===request;
 try {
  if(!active())return;
  const frame=await api('/api/fast-stock-moves',{signal:request.controller.signal,timeoutMs:4000});
  if(!active())return;
  // A newer HTTP response may still contain an older completed sampler round.
  const checked=frame?.fastStockMoves?.checkedAt;
  const previous=Math.max(state?.fastStockMoves?.checkedAt??0,fastFrame?.fastStockMoves?.checkedAt??0);
  if(frame?.schemaVersion!==1||!Number.isSafeInteger(frame.servedAt)||frame.servedAt<=0||
     frame.servedAt<Math.max(state?.now??0,fastFrame?.servedAt??0)||
     (checked!=null&&(!Number.isSafeInteger(checked)||checked<=0||checked>frame.servedAt||checked<previous))){
   cancelFastRead();return refresh(false);
  }
  fastReadMonotonic=performance.now();
  fastFrame={...frame,readAt:Date.now(),readMs:fastReadMonotonic-started};
  publishReadListeners(fastMoveListeners,[],{active,report:reportReadFailure('fast moves')});
 }catch {
  if(active()){cancelFastRead();await refresh(false);}
 }finally{
  controller.signal.removeEventListener('abort',stop);session.signal.removeEventListener('abort',stop);
  if(fastRequest===request)fastRequest=null;
 }
}
function logout(message='',preserveSession=false) {
 cancelRestore();gateActionBusy=false;
 dismissToast();toast?.remove();toast=null;
 authInfo=typeof authInfo?.hasPassword==='boolean'?{hasPassword:authInfo.hasPassword}:null;
 configReads?.stop();configReads=null;revisionHints.reset();
 favorites=[];favoritesRevision=null;favoritesReadTurn++;configListeners.clear();stockListeners.clear();stockSelectionRevision=0;recentWorkspaces.length=0;
 decisionSelection=null;decisionPayload=null;decisionPending=null;decisionReadAt=0;decisionDataListeners.clear();decisionListeners.clear();researchNavigation.clear();viewMemories.clear();activeViewKey='';for(const key of Object.keys(decisionPools))delete decisionPools[key];
 gateGeneration++;role=null;state=null;
 channelReader?.invalidate('会话已结束');channelReader=null;
 refreshQueue?.stop();refreshQueue=null;lastRead=0;lastReadMonotonic=-Infinity;fastFrame=null;fastRequest=null;fastReadMonotonic=-Infinity;quoteTrail.clear();poolReadGuard.reset();listeners.clear();fastMoveListeners.clear();routeController?.abort();sessionController?.abort();client.invalidate();poll?.();poll=null;drawer?.clear();drawer=null;searchController?.abort();document.querySelector('.fy-command-layer')?.remove();if(!preserveSession)saveSession('','');client.bindSession();selectedStock='';showGate(message);
}
async function enter(nextRole) {
 cancelRestore();gateActionBusy=false;
 if(nextRole!=='edit'||!getSession())return logout('请验证所有者身份。');
 gateController?.abort();gateGeneration++;role=nextRole;sessionController?.abort();poll?.();poll=null;sessionController=new AbortController();transportMonitor.reset();revisionHints.reset();const controller=sessionController;
 channelReader?.invalidate('会话已切换');
 channelReader=createChannelStatusReader({active:()=>role==='edit'&&navigator.onLine!==false&&!controller.signal.aborted,read:options=>client.api('/api/settings/feishu',options)});
 // An offline browser hint does not prove the authenticated same-origin backend
 // is unreachable (for example a local Windows/WSL deployment). Read it once.
 configReads=role==='edit'?createSessionRead({signal:controller.signal,read:signal=>client.api('/api/config',{signal})}):null;refreshQueue=createStateRefreshQueue({signal:controller.signal,interval:250,visible:()=>document.visibilityState==='visible'&&(navigator.onLine!==false||localDashboard()),read:(job,current)=>readState(job,controller,current)});createFrame();main.replaceChildren(h('div',{class:'fy-loading',role:'status'},'正在读取你的云端状态…'));
 controller.quotes=attachMarketDisplay({api,signal:controller.signal,receipt:()=>state});
 await initialSnapshot({signal:controller.signal,online:navigator.onLine!==false,
  subscribe:first=>subscribeChanges(controller,first),
  read:sync=>refresh(true,{showSuccess:false,config:sync,invalidate:sync})});
 if(!role||controller.signal.aborted)return;
 if(!state)await renderRoute();
 if(!role||controller.signal.aborted)return;
 // The existing snapshot endpoint is an internal read, not a provider poll.
 // Closed sessions still need authorization, task and business state refresh.
 poll=createSnapshotPoller({signal:controller.signal,
  read:refreshAutomatically,
  resume:()=>refresh(false,{invalidate:true,config:true}),
  delay:()=>state?.marketClock?.trading===false?SNAPSHOT_POLL_CLOSED_MS:SNAPSHOT_POLL_MS});
 if(role==='edit')void import('./shortline/web-notices.mjs').then(m=>{
  if(!controller.signal.aborted&&role==='edit')m.startNoticePolling(context(controller.signal));
 }).catch(()=>{});
}
function subscribeChanges(controller,first) {
 // A preview only invalidates displayed symbols. A commit, reconnect or
 // legacy frame still invalidates the authoritative snapshot.
 return createNetworkStream({signal:controller.signal,
  localReady:()=>role==='edit'&&controller===sessionController&&!client.changed(),
  run:streamSignal=>followStateStream({
  signal:streamSignal,
  observe:(kind,value)=>{if(role&&controller===sessionController&&!controller.signal.aborted&&!streamSignal.aborted){
   transportMonitor.observe(kind,value);
   if(kind==='connected')streamReady.dispatchEvent(new Event('connected'));
  }},
  invalidate:(type,preview)=>{
   if(!role||controller!==sessionController||controller.signal.aborted||streamSignal.aborted||first(type))return;
   if(type==='market'){
    controller.quotes?.request(true);
    if(preview&&state)return;
   }
   void refresh(false,stateEventReadOptions(type)).catch(reportReadFailure('stream refresh'));},
  open:signal=>{
   const token=getSession();
   if(client.changed(token))throw new DOMException('身份已更新','AbortError');
   const query=new URLSearchParams({dev:deviceId(),dname:'绯曜设备'});
   return fetch('/api/stream?'+query,{headers:{Accept:'text/event-stream',...(token?{Authorization:'Bearer '+token,'X-QD-Token':token}:{})},cache:'no-store',credentials:'same-origin',signal});
  }
 }),onError:reportReadFailure('stream lifecycle')});
}

function showGate(message='') {
 cancelRestore();gateActionBusy=false;
 const turn=++gateGeneration;poll?.();poll=null;role=null;
 gateController?.abort();gateController=new AbortController();
 const signal=gateController.signal,active=()=>!signal.aborted&&turn===gateGeneration;
 const fp=deviceId();
 const settingUp=authInfo?.hasPassword===false;
 const password=h('input',{type:'password',name:'password',autocomplete:settingUp?'new-password':'current-password',required:true,maxlength:200});
 const setupToken=h('input',{type:'password',name:'setupToken',required:true,autocomplete:'off',maxlength:256});
 const name=h('input',{name:'device-name',autocomplete:'off',placeholder:'例如：我的手机',maxlength:80,value:'绯曜研究设备'});
 const status=note(message||(settingUp?
  '首次使用请创建所有者口令。Windows 本机安装请在本人 WSL 账户中读取 ~/.tian-shu-local/run/owner-setup-token，仅填入上方凭证栏。':
  '请使用所有者口令登录。新设备需通过私密飞书验证。'));
 const submit=formButton(settingUp?'创建口令并进入绯曜':'进入绯曜');
 const trust=settingUp?null:h('button',{type:'submit',class:'fy-button quiet'},'信任本设备并登录');
 const code=h('input',{type:'password',inputmode:'numeric',autocomplete:'one-time-code',maxlength:6});
 const newPassword=h('input',{type:'password',autocomplete:'new-password',minlength:4,maxlength:200,required:true});
 const repeat=h('input',{type:'password',autocomplete:'new-password',minlength:4,maxlength:200,required:true});
 const deviceOtp=privateChallenge({api,purpose:'new-device',context:()=>({fp,password:password.value,authCode:code.value}),signal});
 deviceOtp.element.hidden=true;
 const resetOtp=privateChallenge({api,purpose:'reset-password',signal});
 const emergencyKey=h('input',{type:'password',autocomplete:'off',maxlength:256});
 const recoveryHelp=note('无法使用原口令及私密飞书时，可使用部署管理员在私有终端签发的一次性找回凭证。');
 const emergency=h('details',{class:'fy-details'},h('summary',{},'应急恢复'),recoveryHelp,
   field('一次性找回凭证',emergencyKey));
 emergency.addEventListener('toggle',()=>{if(!emergency.open)emergencyKey.value='';});
 let busy=false;
 const loginResult=async (result,current=active)=>{
   if(!current())return;
   const receipt=verifyLoginReceipt(result);
   // Keep the candidate out of browser storage until the server confirms its role.
   const candidate=createClient({getToken:()=>receipt.token});
   const auth=verifyAccess('/api/lock/status',{},await candidate.api('/api/lock/status',{signal}));
   if(!current())return;
   if(auth.role!==receipt.role)throw Error('身份尚未确认，请重新登录。');
   saveSession(receipt.token,auth.role);client.bindSession();
   authInfo=auth;await enter(auth.role);
 };
 const withGate=async run=>{
   if(busy||!active())return;
   cancelRestore();gateActionBusy=true;busy=true;submit.disabled=redeem.disabled=reset.disabled=true;if(trust)trust.disabled=true;
   try{await run();}
   catch(error){
     if(active()){
       if(error.body?.code==='OTP_REQUIRED'&&error.body?.purpose==='new-device'){
         deviceOtp.element.hidden=false;
         status.textContent='请完成本设备的私密飞书验证，再次提交登录。';
       }else if(error.body?.code==='OTP_CHANNEL_UNAVAILABLE'&&error.body?.purpose==='new-device'&&
                error.body?.recovery==='windows-local'&&location.protocol==='http:'&&location.hostname==='127.0.0.1'){
         // The desktop still requires its own credential. Never retry the password or request a private message.
         password.value=code.value='';
         resetOtp.clear();resetOtp.element.hidden=true;
         status.textContent='本机副本无法发送私密飞书验证码。请在本机完成应急恢复，重设本机口令并授权当前浏览器。';
         recoveryHelp.replaceChildren('请在安装时使用的 Ubuntu 账户中进入应用目录（默认为 ~/.tian-shu-local/app），在交互终端运行 ',
           h('code',{},'node scripts/issue-owner-recovery.js reset-password'),
           '。一次性凭据只填写在下方，30 分钟内有效。此操作仅恢复本机账户。');
         recovery.open=emergency.open=true;
         emergencyKey.focus();
       }else status.textContent=error.message||'请求失败';
       status.className='fy-note error';
     }
   }finally{busy=false;if(active()){gateActionBusy=false;submit.disabled=redeem.disabled=reset.disabled=false;if(trust)trust.disabled=false;}}
 };
 const form=h('form',{onSubmit:event=>{
   event.preventDefault();
   const path=settingUp?'/api/lock/setup':event.submitter===trust?'/api/lock/trust':'/api/lock/unlock';
   void withGate(async()=>{
     const grant=deviceOtp.take();
     const body={password:password.value,role:'edit',fp,name:name.value||'绯曜设备',
       ...(settingUp?{setupToken:setupToken.value}:grant?{otpToken:grant}:{})};
     status.textContent='正在验证…';
     try{
       const r=await api(path,{method:'POST',body,signal});
       if(!active())return;
       password.value=setupToken.value='';await loginResult(r);
     }catch(error){
       if(!settingUp||!active())throw error;
       // A lost setup response can follow a committed write. Never replay credentials.
       password.value=setupToken.value='';
       let latest;
       try{latest=verifyAccess('/api/lock/status',{},await api('/api/lock/status',{signal}));}
       catch{throw error;}
       if(!active())return;
       if(!latest.hasPassword)throw error;
       authInfo=latest;
       showGate('服务器已有访问口令，请重新登录以核验身份。');
     }
   });
 }},field('访问口令',password),settingUp&&field('私有初始化凭证',setupToken),field('这台设备的名称',name),submit,trust);
 const redeem=button('兑换并登录',()=>withGate(async()=>{
   if(!/^\d{6}$/.test(code.value))throw Error('请输入六位设备授权码');
   const grant=deviceOtp.take();
   const r=await api('/api/auth/redeem',{method:'POST',body:{code:code.value,name:name.value,fp,...(grant?{otpToken:grant}:{})},signal});
   if(!active())return;
   code.value='';await loginResult(r);
 }));
 const codePanel=h('details',{class:'fy-details'},h('summary',{},'使用设备授权码'),field('设备授权码',code),redeem);
 const reset=button('重设口令',()=>withGate(async()=>{
   if(!newPassword.reportValidity()||!repeat.reportValidity())return;
   if(newPassword.value!==repeat.value)throw Error('两次输入的新口令不一致。');
   const recoveryCode=emergency.open?emergencyKey.value.trim():'';
   const resetToken=recoveryCode?'':resetOtp.take();
   if(!resetToken&&!recoveryCode)throw Error(resetOtp.element.hidden?'请在应急恢复中填写一次性找回凭证。':'请先完成找回身份验证');
   emergencyKey.value='';
   const r=await api('/api/lock/reset-pwd',{method:'POST',body:{...(recoveryCode?{recoveryCode}:{resetToken}),newPassword:newPassword.value,fp,name:name.value},signal});
   if(!active())return;
   newPassword.value=repeat.value='';await loginResult(r);
 }));
 const recovery=h('details',{class:'fy-details'},h('summary',{},'找回访问口令'),resetOtp.element,emergency,field('新口令',newPassword),field('再次输入新口令',repeat),reset);
 recovery.addEventListener('toggle',()=>{if(!recovery.open){resetOtp.clear();emergencyKey.value=newPassword.value=repeat.value='';}});
 const content=h('section',{class:'fy-gate-form fy-stack'},h('img',{src:brandMark,width:56,height:56,alt:''}),h('h1',{},'欢迎来到绯曜。'),
   form,status,deviceOtp.element,codePanel,recovery);
 root.replaceChildren(h('main',{class:'fy-gate'},h('div',{class:'fy-gate-art'},h('img',{src:brandMark,width:88,height:88,alt:''}),h('strong',{},'绯曜'),h('span',{},'FAYO'),h('p',{},'市场 · 机会 · 证据 · 资产')),content));
}
function replaceCommandLayer(){
 const previousLayer=document.querySelector('.fy-command-layer');
 const previous=commandReturnTargets.get(previousLayer)||document.activeElement;
 previousLayer?.remove();searchController?.abort();
 return previous?.isConnected?previous:null;
}
function openIdentity(){
 const previous=replaceCommandLayer();
 const close=()=>{layer.remove();previous?.focus?.();};
 const dialog=h('section',{class:'fy-command',role:'dialog','aria-modal':'true','aria-label':'身份与访问'},h('header',{class:'fy-inline'},h('h2',{},'身份与访问'),button('关闭',close,'quiet')),note(role==='edit'?'当前身份：所有者':'身份待核验'),h('div',{class:'fy-stack'},button('访问安全与设备',()=>{close();navigate('settings','security');}),button('退出当前会话',()=>{if(leaveSettings()){close();logout('已退出此浏览器会话。');}},'quiet')));
 const layer=h('div',{class:'fy-command-layer'},dialog);commandReturnTargets.set(layer,previous);layer.addEventListener('click',event=>{if(event.target===layer)close();});
 dialog.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();close();}if(event.key==='Tab'){const nodes=[...dialog.querySelectorAll('button')].filter(n=>!n.disabled),first=nodes[0],last=nodes.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}});
 document.body.append(layer);dialog.querySelector('button').focus();
}

function searchQuoteValues(row){
 const price=typeof row.price==='number'&&Number.isFinite(row.price)?row.price:null;
 const pct=typeof row.pct==='number'&&Number.isFinite(row.pct)?row.pct:null;
 return price===null&&pct===null?null:{price,pct};
}

function paintSearchQuote(node,row){
 const {current,reason}=searchObservation(row);
 const values=current&&searchQuoteValues(current);
 node.className='fy-search-quote';
 if(values?.price==null){
  node.textContent=reason||'报价缺失';
  node.removeAttribute('title');
  return;
 }
 const {price,pct}=values,{quoteAt,receivedAt,source}=current;
 if(pct>0)node.classList.add('fy-up');
 if(pct<0)node.classList.add('fy-down');
 const change=pct===null?'涨跌幅缺失':(pct>0?'+':'')+pct.toFixed(2)+'%';
 node.textContent=(row.currentQuote?.priorObservation?'上轮 · ':'')+'¥'+price.toFixed(2)+' · '+change+' · 未核实 · '+scrubSensitiveString(source)+' · '+dateTime(quoteAt);
 node.title='源端 '+dateTime(quoteAt)+' · 接收 '+dateTime(receivedAt);
}

function searchSelection(row){
 // A click may arrive after expiry but before a pending repaint. Keep the
 // selected security and its close archive binding independent of this price.
 const {current}=searchObservation(row);
 const {code,name,closeDay,closeSnapshotId,historicalOnly}=row;
 const selection={code,name,closeDay,closeSnapshotId,historicalOnly,canTrade:false,canNotify:false};
 if(current)Object.assign(selection,{price:current.price,pct:current.pct,quoteAt:current.quoteAt,receivedAt:current.receivedAt,
  quoteSource:current.source,tradeDate:current.day,priceBasis:current.priceBasis,currentQuote:row.currentQuote});
 return selection;
}

function openSearch() {
 const existing=document.querySelector('.fy-command-layer [role="dialog"][aria-label="全局搜索"]');
 // Repeated shortcuts return to the same draft and original return target.
 if(existing){existing.querySelector('input[type="search"]')?.focus();return;}
 const previous=replaceCommandLayer();
 const controller=new AbortController();searchController=controller;
 const results=h('div',{class:'fy-command-results'}),input=h('input',{type:'search',class:'fy-search-input',placeholder:'搜索股票、观察池或工作空间','aria-label':'搜索股票与工作空间'}),status=note('输入名称或六位代码；也可以直接打开一个工作空间。');
  const close=()=>{controller.abort();input.blur();layer.remove();previous?.focus?.({preventScroll:true});};
 const closeButton=button(icon('close'),close,'quiet');closeButton.setAttribute('aria-label','关闭搜索');
 const dialog=h('section',{class:'fy-command',role:'dialog','aria-modal':'true','aria-label':'全局搜索'},h('header',{class:'fy-inline'},icon('search'),input,closeButton),status,results);
 const layer=h('div',{class:'fy-command-layer'},dialog);commandReturnTargets.set(layer,previous);layer.addEventListener('click',event=>{if(event.target===layer)close();});dialog.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();close();}if(event.key==='Tab'){const nodes=[...dialog.querySelectorAll('button,input,a[href],select')].filter(n=>!n.disabled&&n.getClientRects().length),first=nodes[0],last=nodes.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}});
 const products=visibleProductRows(role);
 let destinationsPending=false;
 function showDestinations(query=''){
  destinationsPending=false;
  const priority=[...new Set([...favorites,...recentWorkspaces])].map(id=>products.find(row=>row[0]===id)).filter(Boolean);
  const sections=[],seen=new Set();
  function section(title,rows){
   const choices=distinctDestinations(rows,role,{query,seen});
   if(!choices.length)return;
   sections.push(h('section',{class:'fy-command-section'},h('h3',{},title),h('div',{class:'fy-command-grid'},choices.map(([label,view,sub])=>
    button(label,()=>{close();navigate(view,sub);},'quiet')))));
  }
  section('常用与最近',priority.map(([id,label,v,s,,access])=>[label,v,s,access]));
  for(const [group,items] of PRODUCT_GROUPS)section(group,items.map(([,label,v,s,,access])=>[label,v,s,access]));
  const routes=[['专业图表','pulse','chart'],['首页总览','pulse','overview'],...Object.values(WORKSPACE_ROUTES).flat()];
  section('全部功能',routes);
  results.replaceChildren(...sections);
  status.textContent=query?(sections.length?'匹配的工作区与功能':'没有匹配的工作区'):'按工作区浏览，或输入股票名称及代码。';
 }
 if(role==='edit')void readFavoriteWorkspaces(controller.signal).then(()=>{
  if(!controller.signal.aborted && !input.value.trim()){
   // A passive preference receipt must not detach a destination being used.
   // Apply the latest order when the reader returns to the search input.
   if(results.contains(document.activeElement))destinationsPending=true;
   else showDestinations();
  }
 }).catch(()=>{if(!controller.signal.aborted&&!input.value.trim())status.textContent='常用工作区同步失败，可重开搜索重试。';});
 input.addEventListener('focus',()=>{if(destinationsPending&&!input.value.trim())showDestinations();});
 let timer,epoch=0,quotes=[];
 const expiry=createExpiryRepaint({signal:controller.signal,repaint:paintQuotes});
 function paintQuotes(){
  // Arm before rendering so a deadline crossed during formatting is not lost.
  expiry.watch(quotes.map(({row})=>searchObservation(row).current?.quoteAt+15001));
  for(const {row,node} of quotes)paintSearchQuote(node,row);
 }
 controller.signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
 input.addEventListener('input',()=>{
  const query=input.value.trim(),turn=++epoch;
  clearTimeout(timer);quotes=[];expiry.watch([]);showDestinations(query);
  if(query.length<1)return;
  timer=setTimeout(async()=>{try{status.textContent='搜索中…';
    const r=await api('/api/search?q='+encodeURIComponent(query),{signal:controller.signal});
    if(turn!==epoch||controller.signal.aborted)return;
    const {items:rows}=projectSearchResults(r,query);
    status.textContent='找到 '+rows.length+' 只股票';
    if(rows.length)results.prepend(h('div',{class:'fy-list'},rows.map(row=>{
     const quote=h('span',{style:'max-width:100%;white-space:normal;overflow-wrap:anywhere'});
     quotes.push({row,node:quote});
     const display=row.historicalOnly?null:h('small',{class:'fy-search-quote',hidden:true,
      'data-batch-code':row.code,'data-record-at':row.currentQuote?.quoteAt??0,
      'data-record-price':row.currentQuote?.price??''});
     const choice=button([h('span',{class:'fy-search-main'},h('span',{class:'fy-search-name'},row.name),h('span',{class:'fy-search-code'},row.code)),quote,display],()=>{
      if(turn!==epoch||controller.signal.aborted)return;
      close();selectStock(row.code,searchSelection(row));
     },'quiet');
     choice.classList.add('fy-search-row');return choice;
    })));
    paintQuotes();
   }catch(error){if(turn===epoch&&!controller.signal.aborted)status.textContent=error.message;}
  },/^\d{6}$/.test(query)?0:90);
 });
 showDestinations();document.body.append(layer);input.focus();
}
document.addEventListener('click',event=>{
 if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.altKey||event.shiftKey||event.metaKey)return;
 const link=event.target.closest?.('a[href^="#/"]');
 if(!link||link.target==='_blank'||!pendingSettings())return;
 event.preventDefault();changeHash(link.hash);
});
addEventListener('hashchange',event=>{
 if(!role||event.newURL!==location.href)return;
 const approved=approvedHashUrl===event.newURL;approvedHashUrl='';
 if(!approved&&!leaveSettings()){researchNavigation.clear();history.replaceState(history.state,'',event.oldURL);return;}
 if(drawer?.isOpen())drawer.close();
 renderRoute();
});
addEventListener('beforeunload',event=>{
 if(pendingSettings()){event.preventDefault();event.returnValue='';}
});
addEventListener('offline',()=>{online=false;poolReadGuard.reset();cancelFastRead();channelReader?.invalidate('网络已断开，配置待核验');if(role){transportMonitor.observe('fault','network');transportMonitor.observe('retry',null);}snapshotStatus();});
addEventListener('online',()=>{if(role&&!online)void refresh(false);else if(!role&&getSession())void restoreSession();});
document.addEventListener('keydown',event=>{if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'&&role){event.preventDefault();openSearch();}});
async function restoreSession(){
 if(role||gateActionBusy||restoreController)return;
 const controller=new AbortController(),generation=gateGeneration,token=getSession();
 restoreController=controller;
 const active=()=>restoreController===controller&&!controller.signal.aborted&&!gateActionBusy&&!role&&gateGeneration===generation&&getSession()===token;
 let status;
 try{
  status=await api('/api/lock/status',{signal:controller.signal});
  if(!active())return;
  authInfo=status;
 }catch(error){
  if(active())showGate(error.message);return;
 }finally{if(restoreController===controller)restoreController=null;}
 // No async gap between the successful identity check and entering. Manual
 // login, logout or a newer gate aborts the earlier automatic restoration.
 if(token&&status?.role==='edit')await enter(status.role);
 else if(token)logout('本次授权已失效，请重新登录。');
 else showGate();
}
attachMobileViewport();
void restoreSession();
if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
