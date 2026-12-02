import {h,button,dateTime,format,percent,createExpiryRepaint,updateReadout} from './ui.js';
const families={intraday:'盘中新发现',latent:'潜伏启动',auction:'竞价强势',relay:'连板接力',leader:'潜在龙头',repair:'弱转强/反包',trend:'趋势突破',funds:'资金异动',sector:'板块轮动',event:'事件驱动',resonance:'多策略共振'};
const states={'research-reference':'原研究参考更新',observing:'有效观察',invalidated:'机会失效',expired:'报价已过期',historical:'历史记录','awaiting-revalidation':'等待重新核验'};
const value=x=>Number.isFinite(x)?format(x):'未知';
let audio=null;
export async function unlockOpportunitySound(){
 const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;if(!Audio)return false;
 audio ||=new Audio();await audio.resume();return audio.state==='running';
}
export function createOpportunityNotifier({notify,active=()=>true}={}){
 let initialized=false,stopped=false;const versions=new Map(),notifications=new Set();
 return {update(data){
  if(stopped||!active()||!Array.isArray(data?.items))return;
  const prefs=data.preferences;if(!prefs||!Array.isArray(prefs.families))return;
  for(const row of data.items){
   if(!row||typeof row.id!=='string'||!Number.isSafeInteger(row.version)||!Array.isArray(row.matches))continue;
   const previous=versions.get(row.id);versions.set(row.id,row.version);
   if(!initialized||previous===row.version||row.unread!==true||row.priority>prefs.minimumPriority)continue;
   if(row.status!=='observing'&&!(row.status==='invalidated'&&previous!==undefined))continue;
   if(row.status==='observing'&&(!Number.isSafeInteger(row.currentQuote?.quoteAt)||row.currentQuote.quoteAt>data.asOf||Math.max(Date.now(),data.asOf)-row.currentQuote.quoteAt>15000))continue;
   if(row.status!=='invalidated'&&!row.matches.some(m=>prefs.families.includes(m.family)))continue;
   const title=(row.status==='invalidated'?'观察失效：':'机会观察：')+row.name+' '+row.code;
   if(prefs.popup)notify?.(title+' · '+(row.matches[0]?.label||row.reason||'请核对最新风险'),'info');
   if(prefs.sound&&audio?.state==='running'){try{const oscillator=audio.createOscillator(),gain=audio.createGain();gain.gain.value=.045;oscillator.connect(gain);gain.connect(audio.destination);oscillator.frequency.value=row.status==='invalidated'?330:660;oscillator.start();oscillator.stop(audio.currentTime+.15);}catch{/* A device sound failure cannot break authoritative state refresh. */}}
   if(prefs.desktop&&globalThis.Notification?.permission==='granted'){
    try{const n=new Notification('绯曜 FAYO · '+title,{body:'研究观察，非买卖指令。请打开机会雷达核对原始时点、条件及风险。',tag:'fayo-opportunity-'+row.id});notifications.add(n);n.onclose=()=>notifications.delete(n);if(notifications.size>8){const first=notifications.values().next().value;first.close();notifications.delete(first);}}catch{/* Browser support is independent of a saved preference. */}
   }
  }
  initialized=true;if(versions.size>1200){const keep=new Set(data.items.map(x=>x.id));for(const k of versions.keys())if(!keep.has(k))versions.delete(k);}
 },stop(){stopped=true;versions.clear();for(const n of notifications)n.close();notifications.clear();if(audio){void audio.close();audio=null;}}};
}
export function createOpportunityRadarPanel(ctx,{preview=false}={}){
 const host=h('section',{class:'fy-opportunity-radar fy-panel','aria-label':'实时机会雷达','data-opportunity-radar':true});
 const actionReceipt=h('p',{class:'fy-muted','aria-live':'polite'}),status=h('p',{class:'fy-note',role:'status'}),counts=h('div',{class:'fy-radar-counts'}),list=h('div',{class:'fy-radar-list'}),history=h('div',{class:'fy-stack'});
 const query=h('input',{type:'search',placeholder:'名称、代码、板块或策略','aria-label':'搜索实时机会'});
 const family=h('select',{'aria-label':'机会分类'},h('option',{value:''},'全部机会'),Object.entries(families).map(([k,v])=>h('option',{value:k},v)));
 const state=h('select',{'aria-label':'机会状态'},[['','全部状态'],['observing','有效观察'],['unread','未读提醒'],['focus','重点关注'],['invalidated','已失效'],['expired','已过期'],['awaiting-revalidation','历史研究待复核'],['historical','历史记录']].map(([k,v])=>h('option',{value:k},v)));
 const sort=h('select',{'aria-label':'机会排序'},h('option',{value:'important'},'重要程度与最新发现'),h('option',{value:'latest'},'最新发现优先'));
 const day=h('input',{type:'date','aria-label':'机会历史日期'});
 let data=null,generation=0,reading=false,searchMode=false,historyDay='',lastRevision=null,pageOffset=0,lastData=null,receivedMono=0;
 const live=()=>!ctx.signal?.aborted;
 const expiry=createExpiryRepaint({signal:ctx.signal,repaint:paint});
 const search=()=>{searchMode=Boolean(query.value.trim()||family.value||state.value||sort.value!=='important');pageOffset=0;void historyRead();};
 const controls=h('div',{class:'fy-radar-controls'},query,button('搜索机会',search,'quiet'),family,state,sort),previewSummary=h('summary',{},'最新观察与完整资料'),previewList=h('details',{class:'fy-radar-preview-list',open:true},previewSummary,list);let previewChosen=false,previewPlans=null;previewSummary.addEventListener('click',()=>{previewChosen=true;});
 if(preview)host.dataset.radarPreview='true';
 const current=()=>historyDay||searchMode||!preview?data:ctx.state?.opportunityRadar;
 const params=()=>'?offset='+pageOffset+'&q='+encodeURIComponent(query.value)+'&family='+encodeURIComponent(family.value)+'&state='+encodeURIComponent(state.value)+'&sort='+encodeURIComponent(sort.value)+(historyDay?'&day='+encodeURIComponent(historyDay):'');
 async function historyRead(){const turn=++generation;reading=true;paint();status.textContent='正在读取原机会档案…';try{const r=await ctx.api('/api/opportunity-radar'+params(),{signal:ctx.signal});if(live()&&turn===generation){data=r.result;paint();}}catch(e){if(live()&&turn===generation)actionReceipt.textContent=e.message;}finally{if(turn===generation){reading=false;paint();}}}
 async function mutate(payload){const source=current();if(!source||reading)return;const turn=++generation;reading=true;paint();try{const r=await ctx.api('/api/opportunity-radar'+params(),{method:'POST',body:{...payload,revision:source.revision},signal:ctx.signal});if(live()&&turn===generation){data=r.result;if(!historyDay)await ctx.refresh(false);paint();}}catch(e){if(live()&&turn===generation)actionReceipt.textContent=e.message;}finally{if(turn===generation){reading=false;paint();}}}
 const preference=h('details',{class:'fy-details'},h('summary',{},'提醒方式与历史查询'));
 const popup=h('input',{type:'checkbox','aria-label':'页面内提醒'}),sound=h('input',{type:'checkbox','aria-label':'声音提醒'}),desktop=h('input',{type:'checkbox','aria-label':'浏览器系统通知'});
 const priority=h('select',{'aria-label':'最低提醒级别'},h('option',{value:3},'包含提前观察'),h('option',{value:2},'值得关注及以上'),h('option',{value:1},'仅原正式重点机会'));
 const permission=h('p',{class:'fy-muted'}),familyPrefs=Object.fromEntries(Object.keys(families).map(k=>[k,h('input',{type:'checkbox','aria-label':'提醒类别：'+families[k]})]));
 preference.append(h('div',{class:'fy-radar-controls'},day,button('查询历史',()=>{historyDay=day.value;pageOffset=0;void historyRead();}),button('回到今日',()=>{historyDay='';data=null;pageOffset=0;generation++;if(!preview)void historyRead();paint();})),
  h('div',{class:'fy-radar-controls'},h('label',{},popup,'页面提醒'),h('label',{},sound,'声音'),h('label',{},desktop,'浏览器通知'),priority),h('div',{class:'fy-radar-controls'},Object.entries(familyPrefs).map(([k,input])=>h('label',{},input,families[k]))),permission,
  button('保存提醒方式',async()=>{if(sound.checked){const supported=await unlockOpportunitySound();if(!supported){status.textContent='当前设备声音尚未获准，偏好仍可保存。';}}
   if(desktop.checked&&globalThis.Notification?.permission==='default'){try{await Notification.requestPermission();}catch{status.textContent='当前浏览器未批准系统通知，请使用页面提醒或原飞书通道。';}}
   await mutate({action:'preferences',preferences:{popup:popup.checked,sound:sound.checked,desktop:desktop.checked,minimumPriority:Number(priority.value),families:Object.keys(familyPrefs).filter(k=>familyPrefs[k].checked)}});
  }));
 const refresh=button('刷新机会',async()=>{try{if(historyDay)await historyRead();else{const reply=await ctx.api('/api/refresh',{method:'POST',body:{module:'stocks'},signal:ctx.signal});actionReceipt.textContent=reply.errors?.length?'原行情更新失败，保留原始报价时点：'+reply.errors.join('；'):reply.cached?.length?'原接口复用现有快照，未刷新供应商原始时间。':reply.note||'已请求原行情发布链路；机会仍以实际证据为准。';await ctx.refresh();}}catch(e){if(live())actionReceipt.textContent='原行情更新未完成：'+e.message;}},'quiet');
 const advanced=preview?h('details',{class:'fy-details fy-radar-advanced'},h('summary',{},'筛选与排序'),refresh,controls,preference,history):null;
 host.append(h('header',{class:'fy-radar-heading'},h('div',{},h('h2',{},'实时机会雷达'),!preview?h('p',{class:'fy-muted'},'全市场主动观察 · 沿用原策略与风险门禁'):null),preview?advanced:refresh),status,actionReceipt,counts,...(preview?[previewList]:[controls,list]),
  h('div',{class:'fy-inline'},button('查看全部机会',()=>ctx.navigate('opportunities','radar'),'primary'),button('消息与未读',()=>ctx.navigate('inbox','radar'),'quiet')),...(!preview?[preference,history]:[]));
 query.addEventListener('input',paint);query.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();search();}});for(const input of [family,state,sort])input.addEventListener('change',search);
 function busyButton(...args){const node=button(...args);node.disabled=reading;return node;}
 function paint(){
  if(!live())return;for(const node of host.querySelectorAll?.('button')||[])node.disabled=reading;const d=current();
  if(!d||!Array.isArray(d.items)){status.textContent=d?.status==='storage-error'?'机会档案暂不可用，不能当作零机会。':'正在等待权威机会状态…';updateReadout(counts);updateReadout(list);return;}
  
  if(d!==lastData){lastData=d;receivedMono=performance.now();}
  const now=Math.max(Date.now(),(d.asOf||0)+Math.max(0,performance.now()-receivedMono)),rows=d.items.map(x=>x.status==='observing'&&(!x.currentQuote||now-x.currentQuote.quoteAt>15000)?{...x,status:'expired',currentQuote:null}:x);
  expiry.watch(rows.map(x=>Date.now()+Math.max(0,x.currentQuote?.quoteAt+15001-now)).filter(Number.isFinite));
  const label={ 'history-unavailable':'该历史范围未留存完整扫描回执，不代表当日零机会','not-scanned':'本交易日尚未完成机会扫描','data-unavailable':'当前行情不可用，机会数量不能当作零','valid-empty':'本批已完成筛查，当前范围零机会','storage-error':'机会档案不可用',observed:'已读取原机会档案'}[d.status]||'机会状态待核验';
  status.textContent=label+' · '+d.day+(d.receipt?' · 原批次 '+dateTime(d.receipt.checkedAt)+' · 取得 '+d.receipt.received+' / 合格 '+d.receipt.qualified+' 条':'');
  const metrics=[['当前有效',rows.filter(x=>x.status==='observing').length],['行情发现',d.liveDiscovered],['待复核研究',d.referenceOnly],['未读',d.unread],['已失效',d.invalidated],['已过期',rows.filter(x=>x.status==='expired').length]];
  updateReadout(counts,...(preview?metrics.filter(([k])=>['当前有效','行情发现','未读'].includes(k)):metrics).map(([k,v])=>h('span',{},k+' ',h('b',{},v))));
  if(preview){const plans=Array.isArray(ctx.decisionPayload?.cards)&&ctx.decisionPayload.cards.length>0;if(!previewChosen&&previewPlans!==plans)previewList.open=!plans;previewPlans=plans;previewList.hidden=rows.length===0;previewSummary.textContent=rows[0]?'最新 '+rows[0].name+' '+rows[0].code+' · '+(states[rows[0].status]||rows[0].status):'最新观察与完整资料';}
  if(!preference.matches(':focus-within')){const p=d.preferences;if(p){popup.checked=p.popup;sound.checked=p.sound;desktop.checked=p.desktop;priority.value=String(p.minimumPriority);for(const [k,input]of Object.entries(familyPrefs))input.checked=p.families.includes(k);}}
  permission.textContent='浏览器通知：'+(globalThis.Notification?.permission||'本设备不支持')+'；网页关闭后的手机提醒由原后台飞书链路承担，网关受理不代表手机送达。';
  const q=query.value.trim().toLowerCase();let shown=rows.filter(x=>(!q||[x.name,x.code,x.sector,...x.matches.map(m=>m.label)].join(' ').toLowerCase().includes(q))&&(!family.value||x.matches.some(m=>m.family===family.value))&&(!state.value||state.value==='unread'?(!state.value||x.unread):state.value==='focus'?x.focused:x.status===state.value));
  shown.sort((a,b)=>sort.value==='latest'?(b.firstLiveAt||b.discoveredAt)-(a.firstLiveAt||a.discoveredAt):a.priority-b.priority||b.discoveredAt-a.discoveredAt);
  const visible=shown.slice(0,preview?1:100);
  updateReadout(history,...(!preview?[h('p',{class:'fy-muted'},'档案搜索结果 '+d.totalMatches+' 条；本页 '+d.items.length+' 条（最多保留 '+d.retention?.maxItems+' 条，非终身全量归档）'),button('查询全部档案',()=>{pageOffset=0;void historyRead();},'quiet'),button('上一页',()=>{pageOffset=Math.max(0,pageOffset-100);void historyRead();},'quiet'),button('下一页',()=>{if(pageOffset+100<d.totalMatches){pageOffset+=100;void historyRead();}},'quiet')]:[]));
  updateReadout(list,...(visible.length?visible.map(row=>{
   const quote=row.currentQuote||row.firstLiveQuote||row.discoveryQuote;
   return h('article',{class:'fy-radar-stock','data-radar-code':row.code,'data-code':row.code,'data-opportunity-status':row.status},
    h('div',{class:'fy-radar-stock-heading'},button((row.unread?'● ':'')+row.name+' '+row.code,event=>{ctx.selectStock(row.code,{...row,price:quote.price,quoteAt:quote.quoteAt,quoteSource:quote.quoteSource},event.currentTarget);},'quiet'),h('strong',{},states[row.status]||row.status)),
    h('p',{},(row.sector||'板块待核验')+' · '+(row.currentQuote?'当前有效价 ':'发现时历史价 ')+value(quote.price)+' · '+(Number.isFinite(quote.pct)?percent(quote.pct):'涨跌未知')),
    h('p',{class:'fy-muted'},(row.firstLiveAt?'行情发现 '+dateTime(row.firstLiveAt):'研究登记 '+dateTime(row.discoveredAt))+' · 原行情 '+dateTime(quote.quoteAt)+' · '+quote.quoteSource),
    h('p',{},row.matches.map(m=>m.label).join(' / ')||row.reason||'原条件已失效'),
    h('p',{class:'fy-muted'},row.delivery?'提醒：原推送队列 '+dateTime(row.delivery.queuedAt)+' · '+(row.delivery.receipt?.status||'尚无渠道回执')+' · 手机送达未知':'提醒：已进入原消息中心；外发须原策略、订阅、证据及风控审核通过'),
    h('p',{class:'fy-muted'},'研究风险：待独立核验 · 可成交性未知 · '+(row.matches[0]?.risk||'原观察不再有效')),
    h('details',{class:'fy-details'},h('summary',{},'依据、失效条件与跟踪'),row.matches.map(m=>h('div',{},h('b',{},m.label+(m.kind==='dated-reference'?' · 原研究参考':'')),m.kind==='dated-reference'?h('p',{class:'fy-muted'},'原行情 '+dateTime(m.originalAt)+' · 原价 '+value(m.originalPrice)+' · 系统获知 '+dateTime(m.knownAt)+'；新报价不续期原结论'):null,h('p',{},m.reason),h('p',{},'失效条件：'+(m.invalidWhen||'条件改变或证据撤回')))),h('p',{},row.independence),Array.isArray(row.missing)?h('p',{},row.missing.join('；')):null,h('p',{},'原证据归档：'+(row.evidence?.status==='archived'?(row.evidence.signalId+' · '+row.evidence.quality):'尚无完整归档回执；不代表已经核验通过')),row.history.map(e=>h('p',{class:'fy-muted'},dateTime(e.at)+' · '+(states[e.status]||e.status)+' · 原行情 '+dateTime(e.quoteAt))),h('p',{},'完整K线、资金、新闻与原策略请打开个股详情。')),
    h('div',{class:'fy-inline'},busyButton(row.unread?'标为已读':'已读',()=>mutate({action:'read',items:[{id:row.id,version:row.version}]}),'quiet'),
     busyButton(row.focused?'取消重点关注':'重点关注',()=>mutate({action:'preferences',preferences:{focus:row.focused?d.preferences.focus.filter(c=>c!==row.code):[...new Set([...(d.preferences?.focus||[]),row.code])]}}),'quiet')));
  }):[h('p',{class:'fy-muted'},shown.length?'本页范围无可显示记录':'当前筛选范围没有记录；请同时核对上方扫描及来源状态。')]));
 }
 ctx.onState?.(()=>{const d=ctx.state?.opportunityRadar;if((historyDay||searchMode||!preview)&&d?.revision!==lastRevision){lastRevision=d?.revision;void historyRead();}else paint();});if(!preview)void historyRead();paint();return host;
}
