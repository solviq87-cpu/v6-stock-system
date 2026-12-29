import {createReports,renderLearning} from './selection-reports.js';
import {createSelectionPools} from './selection-pools.js';
import {h,icon,createThemePreference} from './ui.js';
import {createTianshuSession} from './tianshu-session.mjs';
import {getSession} from './client.js';
import {attachMobileViewport} from './mobile-viewport.mjs';
import {checkedDay,checkedReview,identity,stage,sign,positive,fmt,pct} from './market.js';

const $=id=>document.getElementById(id), all=selector=>document.querySelectorAll(selector);
const {api,end,observeMarket,active}=createTianshuSession();
const daily='/api/selection/daily',watch='/api/fast-stock-moves/watch';
const text=(id,value)=>{const el=$(id);if(el)el.textContent=value;};
const line=(value,cls='')=>h('p',{class:cls},value);
const action=(label,onClick,cls='text-btn',extra={})=>h('button',{type:'button',class:cls,onClick,...extra},label);
const stamp=ms=>Number.isSafeInteger(ms)&&ms>0&&ms<=Date.now()?new Date(ms+28800000).toISOString().slice(0,19).replace('T',' '):'未核实';
const status={idle:'未扫描',running:'扫描中',complete:'已扫描',partial:'部分完成',insufficient:'资料不足',unavailable:'缺数据',error:'扫描异常',standby:'等待主实例'};
let page='home',authority,scan,review,reviewTab='previous',filter='positive',rule=null;
let watchItems=null,watchGeneration=0,changingWatch=false,request=0,reading=false,refreshPending=false;
let selection={},timer;
const pools=createSelectionPools({api,active,$,navigate,action,symbol,copyButton,watchButton,stamp,line,onPrices(){
 reports.context();reports.diagnostic(authority);renderWatch();
 if(scan)renderResults();
 if($('searchFold').open)renderSearch();
}});
const reports=createReports({api,active,$,pools,stamp,daily});
function toast(message){
 if(!active())return;
 text('toast',message);$('toast').classList.add('show');
 clearTimeout(timer);timer=setTimeout(()=>$('toast')?.classList.remove('show'),1600);
}
function notice(message=''){
 $('dataNotice').hidden=!message;text('dataNotice',message);
}
function pressed(node,active){
 node.classList.toggle('active',active);
 node.setAttribute('aria-pressed',String(active));
}
function navigate(next){
 page=next;
 for(const el of all('[data-go]'))pressed(el,el.dataset.go===page);
 for(const el of all('.view'))el.classList.toggle('active',el.id==='view-'+page);
 const controls=page==='home'?'dailyControls':page==='strategies'?'ruleControls':'datedControls';
 $(controls).append($('dayToolbar'),$('dataNotice'));
 $('datedControls').hidden=page==='account';
 if(page==='review')void loadReview();
 if(page==='push')renderWatch();
 if(page==='account')renderAccount();
 window.scrollTo(0,0);
}
function setupShell(){
 attachMobileViewport();
 const width=matchMedia('(max-width:760px)'),light=matchMedia('(prefers-color-scheme:light)');
 const theme=createThemePreference(document.documentElement);
 function layout(){
  document.body.classList.toggle('mobi',width.matches);document.body.classList.toggle('desk',!width.matches);
  document.documentElement.dataset.theme=theme.mode==='system'?(light.matches?'light':'dark'):theme.mode;
  for(const el of all('#themeBar button'))pressed(el,el.dataset.theme===theme.mode);
 }
 for(const el of all('[data-icon]'))el.append(icon(el.dataset.icon));
 for(const el of all('[data-go]'))el.onclick=()=>navigate(el.dataset.go);
 for(const el of all('[data-dismiss]'))el.onclick=()=>el.closest('dialog').close();
 for(const el of all('#themeBar button'))el.onclick=()=>{theme.setMode(el.dataset.theme);layout();};
 for(const el of all('[data-review]'))el.onclick=()=>{reviewTab=el.dataset.review;renderReview();};
 for(const query of [width,light])query.addEventListener('change',layout);
 layout();navigate('home');
 $('closeAccount').onclick=()=>navigate('home');
 $('logout').onclick=()=>{if(confirm('退出后需要私密验证或一次性恢复凭证才能再次登录。确认退出本机？'))end();};
 $('devicePanel').ontoggle=()=>{if($('devicePanel').open)void loadDevices();};
 $('researchPanel').ontoggle=()=>{if($('researchPanel').open)void reports.research();};
 $('deliveryPanel').ontoggle=()=>{if($('deliveryPanel').open)void reports.deliveries();};
 $('privatePanel').ontoggle=()=>{if($('privatePanel').open)void loadPrivate();};
 $('reload').onclick=()=>void refresh();
 $('allPools').onclick=()=>navigate('strategies');
 $('selectionPlan').onclick=pools.showPlan;
 $('prevDay').onclick=()=>step(-1);
 $('nextDay').onclick=()=>step(1);
 $('sessionDay').onchange=e=>void choose({kind:scan.kind,day:e.target.value});
 $('searchBtn').onclick=$('addWatch').onclick=openSearch;
 $('searchInput').oninput=renderSearch;
 addEventListener('keydown',event=>{
  if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){
   event.preventDefault();openSearch();
  }
 });
 $('sourceBtn').onclick=$('importBtn').onclick=$('manageSource').onclick=openSources;
 $('saveFiles').onclick=importDaily;
 $('inboxToggle').onclick=toggleInbox;
 $('template').onclick=()=>{
  const link=h('a',{download:'FAYO.csv',href:'data:text/csv;charset=utf-8,'+encodeURIComponent('code,date,open,high,low,close,volumeShares,amountCNY\r\n')});
  link.click();
 };
}
function step(delta){
 const day=scan.days[scan.days.indexOf(scan.day)+delta];
 if(day)void choose({kind:scan.kind,day});
}
function dates(){
 const days=scan?.days||[],index=days.indexOf(scan?.day);
 $('sessionDay').replaceChildren(...(days.length?days.map(d=>new Option(d,d,false,d===scan.day)):[new Option('暂无日线','')]));
 $('sessionDay').disabled=!days.length||reading;
 $('prevDay').disabled=index<1||reading;$('nextDay').disabled=index<0||index===days.length-1||reading;
}
function copyButton(code){
 return action('复制代码',async()=>{
  try{await navigator.clipboard.writeText(code);toast('已复制 '+code);}
  catch{window.prompt('复制股票代码',code);}
 },'btn small copy',{'aria-label':'复制代码 '+code});
}
function checkedWatch(result){
 if(result?.ok!==true||!Array.isArray(result.items)||!result.items.every(r=>/^\d{6}$/.test(r?.code)&&typeof r.code==='string')||
    new Set(result.items.map(r=>r.code)).size!==result.items.length)throw Error('跟踪名单待核实');
 return new Map(result.items.map(r=>[r.code,r]));
}
function watchButton(code){
 const el=action('',()=>void toggleWatch(code),'btn small star',{'data-watch':code});
 paintWatchButton(el);return el;
}
function paintWatchButton(el){
 const added=watchItems?.has(el.dataset.watch);
 el.textContent=!watchItems?'名单待核实':added?'已跟踪':'＋ 跟踪';
 el.disabled=changingWatch||!watchItems||authority?.canEditWatch!==true;
 el.setAttribute('aria-pressed',String(!!added));
 el.setAttribute('aria-label',(added?'取消跟踪 ':'加入跟踪 ')+el.dataset.watch);
}
function updateWatch(){
 if(!active())return;
 for(const el of all('[data-watch]'))paintWatchButton(el);
 renderWatch();
}
async function readWatch(){
 if(changingWatch||!active())return;
 const id=++watchGeneration;
 try{
  const result=checkedWatch(await api(watch));
  if(id===watchGeneration)watchItems=result;
 }catch{if(id===watchGeneration)watchItems=null;}
 if(id===watchGeneration)updateWatch();
}
async function toggleWatch(code){
 if(changingWatch||!watchItems||!authority?.canEditWatch)return;
 changingWatch=true;watchGeneration++;
 for(const el of all('[data-watch]'))paintWatchButton(el);
 const enabled=!watchItems.has(code);
 try{
  const result=checkedWatch(await api(watch,{method:'POST',body:{code,enabled}}));
  if(result.has(code)!==enabled)throw Error('跟踪变更待核实');
  watchItems=result;toast((enabled?'已加入跟踪 ':'已取消跟踪 ')+code);
 }catch(e){toast(e.message);watchItems=null;}
 finally{changingWatch=false;updateWatch();if(!watchItems)void readWatch();}
}
function symbol(row){
 return h('div',{class:'symbol'},h('strong',{},row.name||'名称待核实'),h('span',{class:'num'},row.code));
}
function resultCard(row){
 const {code,signal:s}=row;
 const details=h('details',{},h('summary',{},'评分与判断依据'));
 const change=review?.outcomes.get(code);
 if(s){
  details.append(line(s.scoreBasis||'评分明细未提供'));
  for(const match of s.matchedStrategies)details.append(line([match.name,'单项 '+match.score+' 分','门槛 '+match.minScore+' 分'].join(' · ')));
  for(const r of s.reasons)details.append(line([r.pool,r.label,r.detail].filter(Boolean).join(' · ')));
  details.append(line('失效条件 · '+(s.invalidation.join('、')||'未提供')),
   line('未复权收盘 '+fmt(row.price)+' 元 · 相邻收盘变化 '+pct(row.changePct)+' · 量比 '+fmt(row.volumeRatio)),
   line('入选时间未提供 · 历史观察无正式入选记录','muted'));
  if(s.strategyVersion)details.append(line('策略版本 '+s.strategyVersion,'muted'));
 }
 return h('article',{class:'card pick-row',dataset:{code}},
  h('div',{class:'pool-head'},symbol(row),copyButton(code),watchButton(code)),
  pools.prices(row,!!row.day),
  h('div',{class:'badges'},h('span',{class:'tag'+(positive(row)?'':' amber')},stage(row)),
   h('span',{},row.day||scan?.day||'日期待核'),s&&h('strong',{class:'score'},Number.isFinite(s.score)?s.score+' 分':'未评分')),
  s?h('p',{class:'reason'},[...new Set(s.reasons.map(x=>x.label))].join(' · ')||'当日未命中观察规则'):
   line(row.unavailable||'所选日缺少这只股票的日线','muted'),
  !s&&line('策略与因子评分未核实','warn'),
  pools.riskPanel(row),
  s&&s.stage!=='none'&&line(change?.close!=null?'次日收盘 '+fmt(change.close)+' 元 · 未复权变化 '+pct(change.changePct):'次日表现待核实','muted'),
  s&&details);
}
function renderWatch(){
 text('watchCount',watchItems?'共 '+watchItems.size+' 只':'跟踪名单暂时无法核实');
 $('watchList').replaceChildren(...[...(watchItems?.values()||[])].map(r=>{
  const q=pools.view()?.prices.get(r.code);
  const historical=scan?.rows.get(r.code);
  // A private watch is not a new entry. Keep the dated close and its
  // original basis, with the current monitor bound by code and name.
  const archive=historical&&(!r.name||historical.name===r.name)?
   monitor=>resultCard({...historical,riskReview:monitor?.name===historical.name?monitor:null}):null;
  return pools.watchCard(r.code,r.name,archive)||resultCard(q&&(!r.name||q.name===r.name)?{code:q.code,name:q.name}:r);
 }));
 pools.monitored();
}
function renderResults(){
 if(!scan)return;
 const groups=[
  ['positive','形态观察',scan.signals.filter(positive)],
  ['risk','风险复核',scan.signals.filter(r=>r.signal.stage==='risk')],
  ['rest','其余样本',scan.market.filter(r=>!r.signal||r.signal.stage==='none')]
 ];
 $('poolTabs').replaceChildren(...groups.map(([key,name,rows])=>{
  const label=name+(scan.status==='complete'?' '+rows.length:'');
  const tab=action(label,()=>{rule=null;filter=key;renderResults();},'');
  pressed(tab,!rule&&filter===key);return tab;
 }));
 $('ruleFilter').hidden=!rule;
 if(rule)$('ruleFilter').replaceChildren(action(rule.label+' ×',()=>{rule=null;renderResults();}));
 const rows=rule?scan.signals.filter(r=>r.signal.reasons.some(x=>x.id===rule.id)):groups.find(g=>g[0]===filter)[2];
 const empty=scan.status!=='complete'?'数据不足，当前无法给出完整结论':filter==='positive'?'所选范围已核对，形态观察 0 只':'这一组没有记录';
 $('poolList').replaceChildren(...(rows.length?rows.map(resultCard):[line(empty,'empty')]));
}
function renderStrategies(){
 const rules=new Map();
 for(const r of scan?.signals||[])for(const reason of r.signal.reasons){
  if(!rules.has(reason.id))rules.set(reason.id,{...reason,codes:new Set()});
  rules.get(reason.id).codes.add(r.code);
 }
 $('ruleList').replaceChildren(...(rules.size?[...rules.values()].map(item=>
  action([h('span',{},item.label),h('span',{class:'muted'},item.codes.size+' 只 ›')],()=>{
   rule=item;navigate('home');renderResults();$('dailyTitle').scrollIntoView({block:'start'});
  },'stock-link')):[line('所选日暂无可查看的命中依据','empty')]));
 const steady=scan?.steadyUp;
 text('steady',steady?.reason||status[steady?.status]||'未判定');
}
function renderReview(){
 for(const el of all('[data-review]'))pressed(el,el.dataset.review===reviewTab);
 const group=review?.[reviewTab];
 $('reviewList').replaceChildren();
 if(!group){text('reviewStats',!scan?'缺少日线':review?'缺少相邻交易日记录':'复盘资料待核实');return;}
 text('reviewStats',group.day+' → '+(group.next||'下一交易日待核实')+' · 未复权收盘变化');
 for(const r of group.comparisons){
  const after=r.nextStage?stage({signal:{stage:r.nextStage}}):null;
  $('reviewList').append(h('div',{class:'review-row',dataset:{code:r.code}},
   symbol(r),h('span',{class:'num'},fmt(r.price)+' → '+fmt(r.close)),
   h('strong',{class:'num '+sign(r.changePct)},r.changePct==null?'待核实':pct(r.changePct)),copyButton(r.code),
   line([stage({signal:r})+(after?' → '+after:''),...r.reasons].join(' · '),'muted'),
   r.newRisks.length>0&&line('新增风险 · '+r.newRisks.join('、'),'warn')));
 }
 if(!group.comparisons.length)$('reviewList').append(line(group.status==='complete'?'所选范围未命中观察规则':'资料不足，无法判定','empty'));
}
async function loadReview(){
 renderReview();$('dailyLearning').replaceChildren();
 text('learningStatus','读取历史学习记录…');
 try{
  const result=await api('/api/learn-status');
  renderLearning($('dailyLearning'),result);
  const counts=result?.status?.counts;
  const absent=result.availability==='missing'?'尚未接入原学习档案。':'学习档案暂无记录。';
  text('learningStatus',counts?.total>0?
   '原档案 '+counts.total+' 条 · 标签已核验 '+counts.matured+' · 待核验 '+counts.pending+
   ' · 事后与回测 '+(counts.backtest+counts.posthoc)+' · 失效或异常 '+(counts.void+counts.invalid+counts.malformed)+
   '。标签核对不能证明策略收益。':absent);
 }catch{text('learningStatus','学习记录暂时无法核实。');}
}
function renderAccount(){
 reports.diagnostic(authority);
 text('accountInfo',authority?.replica?'个人副本 · 私密选股推送未开放':'个人工作台 · 历史观察不推送');
 text('accountSource',scan?scan.source+' · '+scan.day+' · 未复权':'来源待核实');
}
async function loadDevices(){
 text('deviceRows','正在读取设备…');
 try{
  const data=await api('/api/lock/devices');
  if(!data.ok||!Array.isArray(data.items))throw Error();
  $('deviceRows').replaceChildren(...data.items.map(r=>line((r.name||'已授权设备')+' · '+stamp(r.ts))));
 }catch{text('deviceRows','设备列表暂时无法核实');}
}
async function loadPrivate(){
 text('privateStatus','正在读取记录…');
 let binding='副本不发送私密消息';
 if(!authority.replica){
  binding='本人通道未核实';
  try{
   const channel=(await api('/api/settings/feishu')).private;
   if(channel?.ownerBound===true&&channel.configured===true)binding='本人私密通道已绑定，送达待核实';
  }catch{/* Delivery history is independent of current channel availability. */}
 }
 if(!active())return;
 text('privateStatus',binding);
 await reports.preferences();
}
function openSearch(){
 $('searchInput').value='';renderSearch();$('searchFold').showModal();$('searchInput').focus();
}
function searchDetails(row,hit){
 const s=row.signal;
 const historical=!hit&&!!row.day;
 const reasons=hit?row.reasons:s?.reasons?.map(x=>x.label);
 const score=hit?row.score:s?.score;
 return h('div',{class:'search-detail'},pools.prices(row,historical),
  pools.riskPanel(row),
  line((Number.isFinite(score)?score+' 分':'未评分')+' · '+(reasons?.join('、')||'无已核实命中')));
}
function renderSearch(){
 const keyword=$('searchInput').value.replace(/\s/g,'').toUpperCase();
 const published=pools.searchable();
 const rows=[...[...published.values()].filter(v=>!v.quoteOnly||!scan?.rows.has(v.row.code)).map(v=>v.row),
   ...(scan?.market||[]).filter(r=>!published.has(r.code)||published.get(r.code).quoteOnly)]
  .filter(r=>r.code.includes(keyword)||r.name.replace(/\s/g,'').toUpperCase().includes(keyword));
 text('searchHint',published.size||scan?(published.size?'选股池与历史日线':'当前档案 '+scan.day)+' · '+rows.length+' 只匹配'+(rows.length>30?'，仅展示前 30 只':''):'档案待核实');
 $('searchResults').replaceChildren(...rows.slice(0,30).map(row=>h('div',{class:'search-row'},
  action([symbol(row),h('span',{class:'muted'},row.signal?stage(row):published.get(row.code)?.label??stage(row))],()=>{
   const hit=published.get(row.code);
   if(hit?.quoteOnly&&!row.day){$('searchResults').querySelector('[data-watch="'+row.code+'"]')?.focus();return;}
   if(hit?.show){if(hit.show())$('searchFold').close();else renderSearch();return;}
   if(!scan||scan.rows.get(row.code)!==row){renderSearch();return;}
   $('searchFold').close();navigate('home');
   filter=positive(row)?'positive':row.signal?.stage==='risk'?'risk':'rest';rule=null;
   renderResults();
   const el=$('poolList').querySelector('[data-code="'+row.code+'"]');
   el?.scrollIntoView({block:'center'});el?.querySelector('.copy')?.focus({preventScroll:true});
  },'stock-link'),copyButton(row.code),watchButton(row.code),
   searchDetails(row,!!published.get(row.code)?.show))));
}
let uploading=false,importVersion=null;
async function toggleInbox(){
 if(!active()||uploading||!authority?.canImport)return;
 const enabled=authority.dailyScan?.inbox?.enabled!==true;
 if(enabled&&!$('authorizedImport').checked)return text('importStatus','请先勾选上方的数据使用确认。');
 uploading=true;$('inboxToggle').disabled=true;
 try{
  const result=await api(daily,{method:'POST',body:{action:'inbox',enabled,confirmed:true}});
  if(!active())return;
  if(!result.ok||result.enabled!==enabled)throw Error('设置未确认');
  authority=await api('/api/state');
  if(active()){$('authorizedImport').checked=false;openSources();}
 }catch(e){if(active())text('importStatus',e.message);}
 finally{uploading=false;if(active())$('inboxToggle').disabled=false;}
}
function openSources(){
 text('inboxToggle',authority?.dailyScan?.inbox?.enabled?'停用自动读取':'启用自动读取');
 const inbox=authority?.dailyScan?.inbox;
 text('importStatus',inbox?.needsRenewal?'原设备授权已失效，确认日线使用权后可重新启用自动读取。':inbox?.rejected?'有文件未通过核对，请检查内容与权限。':'');
 $('importPanel').hidden=authority?.canImport!==true;
 importVersion=scan?.localVersion;
 $('sources').replaceChildren(...[['local','本人导入日线'],['archive','新浪历史日线']].map(([kind,label])=>
  action([label,kind===scan?.kind?' · 当前':''],()=>{
   $('sourceDialog').close();navigate('home');void choose({kind});
  },'btn',{disabled:kind==='local'&&scan?.localAvailable===false})),
  line('仅作历史观察。成交量按股，价格未复权，缺失数据不补零。','small muted'));
 if(scan?.importedAt)$('sources').append(line('上次导入（北京时间） '+stamp(scan.importedAt),'small muted'));
 if(!importVersion&&authority?.canImport)text('importStatus','请先核实本人日线版本。');
 if(!$('sourceDialog').open)$('sourceDialog').showModal();
}
function toBase64(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve({name:file.name,data:reader.result.split(',')[1]});
  reader.onerror=()=>reject(Error('无法读取所选文件'));
  reader.readAsDataURL(file);
 });
}
async function importDaily(){
 if(uploading||!authority?.canImport)return;
 const files=Array.from($('dailyFiles').files),version=importVersion;
 if(!$('authorizedImport').checked||!files.length)return text('importStatus','请先选文件并确认数据授权和口径。');
 if(!version)return text('importStatus','请先刷新并核实本人日线版本。');
 if(files.length>256||files.reduce((sum,f)=>sum+f.size,0)>5*1024*1024)
  return text('importStatus','单批最多 256 个文件，合计不超过 5 MiB。');
 uploading=true;$('saveFiles').disabled=true;text('importStatus','正在核对文件…');
 try{
  const input=await Promise.all(files.map(toBase64));
  if(!active())return;
  const result=await api(daily,{method:'POST',body:{version,confirmed:true,files:input}});
  if(!result.ok||!Number.isSafeInteger(result.added)||!Number.isSafeInteger(result.unchanged))throw Error('导入结果待核实，请先刷新。');
  $('authorizedImport').checked=false;$('dailyFiles').value='';
  $('sourceDialog').close();navigate('home');toast('新增 '+result.added+' 条，重复 '+result.unchanged+' 条');
  await choose({kind:'local'});
 }catch(e){text('importStatus',e.message);}
 finally{uploading=false;if(active())$('saveFiles').disabled=false;}
}
function renderState(){
 const state=authority?.dailyScan;
 text('scanState','后台'+(state?.day&&state.day!==scan?.day?' '+state.day.slice(5):'')+' · '+(status[state?.status]||'状态待核实')+(state?.stale===true?' · 数据过期':''));
 $('scanState').title=[state?.day, state?.completedAt?'完成于 '+stamp(state.completedAt)+'（北京时间）':''].filter(Boolean).join(' · ');
 $('scanState').className='stamp '+(state?.status==='complete'&&state.stale===false?'ready':'warn');
 $('importBtn').hidden=authority?.canImport!==true;
 text('scanNote',scan?scan.source+' · 已核对 '+scan.assessed+'/'+scan.scope+' 只 · 仅回看，不推送':'');
}
function clearScan(){
 scan=null;review=null;rule=null;
 for(const id of ['poolTabs','ruleFilter','poolList','ruleList','steady','scanNote','reviewStats','reviewList','watchList','searchResults'])$(id).replaceChildren();
}
async function choose(wanted,background=false,initial=null){
 if(!active())return;
 const generation=++request;
 selection=wanted;reading=true;
 if(!background){clearScan();notice('正在核对日线…');dates();}
 try{
  const state=initial||await api('/api/state');
  if(request!==generation)return;
  if(!state.personal||state.intradayOpen!==false)throw Error('工作台版本需要更新，请重新打开。');
  authority=state;renderState();
  const next=checkedDay(await api(daily+'?'+new URLSearchParams(wanted)),wanted);
  if(request!==generation)return;
  notice(next.status==='complete'?'':(status[next.status]||'未判定')+'。缺少可用日线的样本不计作零命中。');
  if(background&&scan&&next.version===scan.version&&next.day===scan.day&&next.kind===scan.kind&&review){
   scan.localVersion=next.localVersion;scan.localAvailable=next.localAvailable;
   return;
  }
  scan=next;rule=null;review=null;filter='positive';
  try{const result=checkedReview(await api(daily+'?view=review&'+identity(next)),next);
   if(!active()||request!==generation)return;review=result;
  }catch{if(!active()||request!==generation)return;}
  renderState();renderResults();renderStrategies();renderWatch();renderReview();renderAccount();
  if($('searchFold').open)renderSearch();
 }catch(e){
  if(!active()||request!==generation||e.name==='AbortError')return;
  clearScan();renderState();renderWatch();renderAccount();notice(e.message||'日线读取失败，请重试');
 }finally{
  if(active()&&request===generation){
   reading=false;dates();
   if(refreshPending){refreshPending=false;void refresh();}
  }
 }
}
async function refresh(){
 if(!active())return;
 if(reading){refreshPending=true;return;}
 await Promise.all([choose(selection,true),readWatch(),pools.read()]);
}
async function start(){
 if(!getSession())return end();
 try{
  authority=await api('/api/state');
  if(authority?.personal!==true)throw Error('未确认个人工作台。');
 }catch(e){
  if(active()&&e.name!=='AbortError'&&$('bootStatus'))$('bootStatus').replaceChildren(line('本人授权暂时无法核实'),action('重试',()=>location.reload(),'btn'));
  return;
 }
 setupShell();document.body.classList.remove('booting');
 await Promise.all([readWatch(),choose({},false,authority),pools.read()]);
 observeMarket({read:refresh,visible:()=>document.visibilityState==='visible',readPersonal:()=>Promise.all([readWatch(),pools.read()])});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void refresh();});
 addEventListener('pageshow',e=>{if(e.persisted)void refresh();});
}
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
void start();
