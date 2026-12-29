import {radarRowClock,recordedInvalidation,confirmsRadarRead,checkedRadarResult,validReceiver} from './radar-card-check.mjs';
import {writeWatch,validWatchList} from './account-write.mjs';
import {createDailyPickReview} from './daily-pick-review.mjs';
import {createRadarReceiptPanel,strategyReadout,publicReadoutClocks,notificationReceiptLines,radarDisplayClock,radarConfirmationTime,radarSourceRules} from './radar-receipt-view.mjs';
import {watchEditor} from './opportunity-watch.mjs';
import {deferredOpportunityMap,discoveryMap,createSignalField,radarEmptyMessage} from './discovery-map.mjs';
import {h,button,professionalDetails,dateTime,format,percent,createExpiryRepaint,updateReadout} from './ui.js';

let radarAudio=null;
export async function unlockRadarSound(){const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;if(!Audio)return false;radarAudio ||=new Audio();await radarAudio.resume();return radarAudio.state==='running';}
const marketDay=stamp=>new Date(stamp+28800000).toISOString().slice(0,10);
// Editor-only, identity-checked journal record. Never borrow the current
// radar quote, current rule values or a neighbouring signal's risk text.
export function frozenSignalSummary(e){
 const clock=ms=>Number.isSafeInteger(ms)&&ms>0&&ms<8e15?
  dateTime(ms)+'.'+String(ms%1000).padStart(3,'0'):'时点待核验';
 const number=n=>Number.isFinite(n)?String(n):'未判定';
 const q=e.quote||{},risk=e.risk||{};
 const conditions=(Array.isArray(e.conditions)?e.conditions:[]).map(c=>
  (c.label||c.id||'原条件')+' '+number(c.value)+' '+(c.operator||'比较方式未知')+' '+number(c.threshold)+
  '（'+(c.source||'来源未知')+'，计算 '+clock(c.updatedAt)+'）');
 return ['历史归档，未经独立认证，不作当前交易依据',
  '触发 '+clock(e.triggerAt)+' · '+(e.strategyVersion||'版本待核验'),
  e.supportingReasons?.join('、')||'未登记支持理由',
  '原报价 '+(Number.isFinite(q.price)&&q.price>0?q.price+' 元':'价格待核验')+' · '+(q.quoteSource||'来源未知')+
   ' · 行情 '+clock(q.quoteAt)+' · 接收 '+clock(q.receivedAt),
  '风险 '+(risk.text||'未登记')+' · 失效条件 '+(risk.invalidWhen||'未登记'),
  conditions.join('；')||'原条件未登记',
  ...(e.status==='partial'||e.missingReasons?.length?['证据不完整 · '+(e.missingReasons?.join('、')||'缺项待核验')]:[])
 ].join(' · ');
}
function currentRadarTime(at,radar,now){
 return Number.isSafeInteger(at)&&at>0&&at<=radar.asOf&&at<=now&&now-at<=15000&&marketDay(at)===radar.day;
}
function originalRadarNotifier(notify){
 let seeded=false;
 const versions=new Map();
 return {update(data,now){
  const prefs=data.receiver.preferences;
  let displayed=0;
  for(const row of data.items){
   if(!/^[a-f0-9]{64}$/.test(row.rootSignalId)||typeof row.readVersion!=='string'||!row.readVersion)continue;
   const previous=versions.get(row.rootSignalId);
   versions.set(row.rootSignalId,row.readVersion);
   if(!seeded||previous===row.readVersion||!row.unread)continue;
   const withdrawn=row.kind==='invalid'&&row.currentValid===false&&previous;
   if(withdrawn){
    if(prefs.minimumPriority<3||!currentRadarTime(row.invalidAt??row.watchCondition?.expiresAt,data,now))continue;
   }else if(row.kind!=='observed'||row.currentValid!==true||prefs.minimumPriority<2||
     !currentRadarTime(row.currentQuoteAt,data,now))continue;
   if(displayed++>=3)continue;
   const title=(withdrawn?'观察失效：':'新机会观察：')+row.name+' '+row.code;
   if(prefs.popup)notify(title,'info');if(prefs.sound&&radarAudio?.state==='running'){try{const o=radarAudio.createOscillator(),g=radarAudio.createGain();g.gain.value=.04;o.connect(g);g.connect(radarAudio.destination);o.frequency.value=660;o.start();o.stop(radarAudio.currentTime+.15);}catch{}}
  }
  seeded=true;
  if(versions.size>1200){
   const keep=new Set(data.items.map(r=>r.rootSignalId));
   for(const id of versions.keys())if(!keep.has(id))versions.delete(id);
  }
 },stop(){versions.clear();seeded=false;if(radarAudio){void radarAudio.close();radarAudio=null;}}};
}

// Coalesce private pool transitions into one ordinary receipt and one risk
// receipt per update. The original notifier retains its delivery preferences.
export function createRadarNotifier(notify){
 const original=originalRadarNotifier(notify),versions=new Map();let initialized=false,lastAt=0,lastDay=null;
 return {update(data){
  const now=Date.now(),today=marketDay(now);
  if(!data||data.asOf<lastAt||!currentRadarTime(data.asOf,data,now)||
     !checkedRadarResult({ok:true,result:data},today)||data.error||data.status==='partial')return;
  if(lastDay!==today){versions.clear();initialized=false;lastDay=today;}
  lastAt=data.asOf;
  original.update(data,now);
  const settings=data.studyPreferences,prefs=data.receiver.preferences;
  if(!settings||!Array.isArray(settings.watches)||!prefs){versions.clear();initialized=false;return;}
  const ordinary=[],risks=[];
  for(const w of settings.watches){
   if(!w||typeof w.id!=='string'||!Array.isArray(w.log)||!Number.isSafeInteger(w.sequence))continue;
   const previous=versions.get(w.id)||0,latest=new Map();
   for(const e of w.log){
    if(!e||!/^\d{6}$/.test(e.code)||!Number.isSafeInteger(e.sequence)||e.sequence>w.sequence||
       e.sequence<=(latest.get(e.code)?.sequence??0))continue;
    latest.set(e.code,e);
   }
   if(initialized&&prefs.popup)for(const e of latest.values()){
    if(e.sequence<=previous||!currentRadarTime(e.at,data,now))continue;
    if(e.kind==='blocked'){risks.push(w.name+' '+e.code);continue;}
    const quiet=settings.feedback?.[data.day+'/'+e.code]?.findLast(x=>x.kind==='quiet');
    if(e.kind==='entered'&&currentRadarTime(e.quoteAt,data,now)&&e.quoteAt<=e.at&&now<w.end&&prefs.minimumPriority>=3&&(!quiet||now-quiet.at>=86400000))ordinary.push(w.name+' '+e.code);
   }
   versions.set(w.id,Math.max(previous,w.sequence));
  }
  for(const k of versions.keys())if(!settings.watches.some(w=>w?.id===k))versions.delete(k);
  for(const [items,label] of [[risks,'风险门禁失效'],[ordinary,'条件成立']])if(items.length)notify?.(label+' '+items.length+' 项 · '+items.slice(0,3).join('、'),'info');
  initialized=true;
 },stop(){original.stop();versions.clear();initialized=false;lastAt=0;lastDay=null;}};
}
export function opportunityRadarPanel(ctx,{preview=false,compactControls=false,expandEvidence=false}={}) {
 const ownerActive=()=>ctx?.role==='edit'&&!ctx.signal?.aborted;
 const locked=()=>h('p',{class:'fy-muted',role:'status'},'请先验证本人身份。');
 if(!ownerActive())return locked();
 const body=h('div',{class:'fy-stack'}),status=h('p',{class:'fy-muted',role:'status'});
 const category=h('select',{'aria-label':'雷达机会分类'},h('option',{value:''},'全部机会与风险'),h('option',{value:'@unread'},'未读提醒'),h('option',{value:'@focus'},'重点关注'));
 const order=h('select',{'aria-label':'机会排序'},h('option',{value:'important'},'重要与最新优先'),h('option',{value:'latest'},'最新发现优先'));
 const query=h('input',{type:'search','aria-label':'搜索机会雷达',placeholder:'股票、板块或策略'});
 // Muse keeps the compact map and filters, but needs the original evidence.
 // Do not enable watch mutations or feedback by changing the panel mode.
 const evidence=!preview||expandEvidence;
 const receiptPanel=createRadarReceiptPanel(ctx,{preview:!evidence});
 const filters=h('div',{class:'fy-inline fy-radar-filters'},query,category,order);
 const filterDisclosure=compactControls?h('details',{class:'fy-details fy-radar-filter-disclosure'},h('summary',{},'筛选、排序与扫描范围'),filters):null;
 const receipts=preview&&compactControls?professionalDetails('扫描进度与运行记录',receiptPanel.host):receiptPanel.host;
 const counts=h('p',{class:'fy-muted','aria-live':'polite'}),summary=h('summary',{},'机会、筛选与跟踪'),content=h('div',{class:'fy-radar-content'},
  h('div',{class:'fy-inline fy-radar-actions'},
  ctx.readOnlyPreview?button('重新读取雷达快照',()=>ownerActive()&&ctx.refresh(false),'quiet'):button('刷新雷达',async()=>{if(!ownerActive())return;try{const reply=await ctx.api('/api/refresh',{method:'POST',body:{module:'stocks'},signal:ctx.signal});if(reply.ok===false)throw Error(reply.error);if(ownerActive())await ctx.refresh(false);}catch(e){receipt.textContent=e.message;}},'quiet'),button('形态、强度与样本外研究',()=>ctx.navigate('lab','backtest'),'quiet')),
  filterDisclosure||filters,status,receipts,body);
 // Keep the signal and its freshness warning ahead of the full scan receipt on compact home.
 if(preview&&filterDisclosure)content.insertBefore(body,filterDisclosure);
 const coverageText=preview?h('p',{class:'fy-muted'}):null;
 const marketOverview=button('查看原行情总览',()=>ctx.navigate('pulse','market-overview'),'quiet');
 const coverage=preview?h('details',{class:'fy-details'},h('summary',{},'采样范围与原行情时点'),coverageText,marketOverview):null;
 if(coverage)(filterDisclosure||content).append(coverage);
 else content.insertBefore(marketOverview,receiptPanel.host);
 const disclosure=preview?h('details',{class:'fy-details fy-radar-preview',open:true},summary,content):null;let chosen=false,hadPlans=null;summary.addEventListener('click',()=>{chosen=true;});
 const host=h('section',{class:'fy-panel fy-section fy-opportunity-radar','aria-label':'盘中新机会','data-opportunity-radar':true},
  h('header',{},h('h2',{},'实时机会雷达'),button('查看全部盘中记录',()=>ctx.navigate('opportunities','intraday'),'quiet')),counts,disclosure||content);
 let receiverUnavailable=false,saving=false,loadingHistory=false,historyRequest=0,preferenceDraft=false,draftRevision=null,historyData=null,syncArchiveDay;

 const archiveView=()=>!!historyData||ctx.state?.opportunityRadar?.day!==marketDay(Date.now());
 const historyDate=h('input',{type:'date','aria-label':'雷达历史日期'});
 const receiverUrl=day=>'/api/opportunity-radar/receiver'+(day?'?day='+encodeURIComponent(day):'');
 const receipt=h('p',{class:'fy-muted',role:'status'});
 // Editing the date invalidates a pending history read even before
 // the next submit. Save only the date actually displayed for restoration.
 historyDate.addEventListener('input',()=>{
  if(!loadingHistory)return;
  historyRequest++;loadingHistory=false;
  receipt.textContent='日期选择已变化，仍显示 '+(historyData?.day||ctx.state?.opportunityRadar?.day||'原快照');
  paint();
 });
 function returnToday(){
  pinned=false;historyRequest++;loadingHistory=false;historyDate.value='';historyData=null;
  remember();receipt.textContent='';paint();syncArchiveDay?.();
 }
 async function queryHistory(){
  if(!ownerActive())return;
  const day=historyDate.value;if(!day){receipt.textContent='请先选择历史日期，或返回当日机会。';historyDate.focus();return;}
  remember();
  const ticket=++historyRequest;
  loadingHistory=true;receipt.textContent='正在读取 '+day+' 的归档';paint();
  try{
   const reply=await ctx.api(receiverUrl(day),{signal:ctx.signal});
   if(ticket!==historyRequest||!ownerActive())return;
   if(reply?.result?.receiver?.status==='unavailable')receiverUnavailable=true;
   const result=checkedRadarResult(reply,day);
   if(!result)throw Error('归档日期、记录或接收设置无法核对。');
   receiverUnavailable=false;historyData=result;remember();receipt.textContent='';syncArchiveDay?.();return true;
  }catch(e){if(ticket===historyRequest&&ownerActive()){
    historyDate.value=historyData?.day||'';remember();
    receipt.textContent=day+' 查询失败，仍显示 '+(historyData?.day||ctx.state?.opportunityRadar?.day||'原快照')+' · '+e.message;
   }}
  finally{if(ticket===historyRequest){loadingHistory=false;paint();}}
 }
 async function update(payload){
  if(receiverUnavailable||ctx.readOnlyPreview||saving||loadingHistory||!ownerActive())return;
  const day=historyData?.day,ticket=historyRequest;
  const base=historyData||ctx.state?.opportunityRadar;
  const applies=()=>ticket===historyRequest&&ownerActive();
  if(!validReceiver(base?.receiver)){receipt.textContent='接收设置不可核对，请重新读取。';return;}
  saving=true;paint();
  try{
   const revision=payload.revision??(historyData||ctx.state?.opportunityRadar)?.receiver?.revision;
   if(!Number.isSafeInteger(revision)||revision<0)throw Error('接收版本待核对，请重新读取。');
   const reply=await ctx.api(receiverUrl(day),{method:'POST',body:{revision,...payload},signal:ctx.signal});
   if(!applies())return;
   const confirmed=result=>payload.action!=='read'||confirmsRadarRead(result,payload.items);
   const result=checkedRadarResult(reply,base.day);
   if(!confirmed(result))throw Error('已读回执与原信号版本不符，请重新读取。');
   if(reply?.result?.receiver?.status==='unavailable')receiverUnavailable=true;
   const saved=result?.receiver;
   if(!saved||saved.revision!==revision+1||
      Object.entries({...base.receiver.preferences,...payload.preferences}).some(([key,value])=>saved.preferences[key]!==value)||
      JSON.stringify(payload.focus??base.receiver.focus)!==JSON.stringify(saved.focus))
    throw Error('保存回执与提交内容不一致，请重新读取。');
   const fresh=await ctx.api(receiverUrl(day),{signal:ctx.signal,timeoutMs:15000});
   if(!applies())return;
   if(fresh?.result?.receiver?.status==='unavailable')receiverUnavailable=true;
   const checked=checkedRadarResult(fresh,base.day);
   const matches=r=>validReceiver(r)&&r.revision===saved.revision&&JSON.stringify(r.focus)===JSON.stringify(saved.focus)&&
      Object.keys(saved.preferences).every(key=>r.preferences[key]===saved.preferences[key]);
   if(!confirmed(checked)||!matches(checked?.receiver))throw Error('接收设置已变化，请重新读取后核对。');
   if(day)historyData=checked;
   else{
    await ctx.refresh(false);
    if(!applies())return;
    if(!confirmed(ctx.state?.opportunityRadar)||!matches(ctx.state?.opportunityRadar?.receiver))throw Error('页面尚未取得保存后的版本，请重新读取。');
   }
   receipt.textContent='已保存并读取权威接收状态。';
   return true;
  }catch(e){if(ticket===historyRequest&&ownerActive())receipt.textContent=e.message;}
  finally{saving=false;paint();}
 }
 const popup=h('input',{type:'checkbox','aria-label':'页面机会提醒'}),sound=h('input',{type:'checkbox','aria-label':'机会声音提醒'}),minimum=h('select',{'aria-label':'机会提醒级别'},h('option',{value:3},'包含提前观察'),h('option',{value:2},'已确认原条件'),h('option',{value:1},'仅正式重点机会（待独立资格）'));
 const savePreference=button('保存机会提醒',async()=>{
  if(saving||loadingHistory||!ownerActive())return;
  const ticket=historyRequest;
  const preferences={popup:popup.checked,sound:sound.checked,desktop:false,minimumPriority:Number(minimum.value)};
  const revision=draftRevision??(historyData||ctx.state?.opportunityRadar)?.receiver?.revision;
  if(preferences.sound)await unlockRadarSound();
  if(!ownerActive()||ticket!==historyRequest||preferences.popup!==popup.checked||preferences.sound!==sound.checked||
    preferences.minimumPriority!==Number(minimum.value))return;
  if(await update({revision,action:'preferences',preferences})){preferenceDraft=false;draftRevision=null;paint();}
 });
 const reread=button('重新读取提醒设置',async()=>{
  if(saving||loadingHistory||!ownerActive())return;
  const ticket=historyRequest;
  if(historyData){
   historyDate.value=historyData.day;
   if(!await queryHistory()||ticket+1!==historyRequest)return;
  }else{
   loadingHistory=true;paint();
   try{
    const ok=await ctx.refresh(false);
    if(ticket!==historyRequest||!ownerActive())return;
    if(!ok||!validReceiver(ctx.state?.opportunityRadar?.receiver))throw Error();
   }catch{
    if(ticket===historyRequest&&ownerActive())receipt.textContent='重新读取失败，已保留当前输入。';
    return;
   }finally{
    if(ticket===historyRequest){loadingHistory=false;paint();}
   }
  }
  receiverUnavailable=false;preferenceDraft=false;draftRevision=null;receipt.textContent='已重新读取提醒设置。';paint();
 },'quiet');
 const receiverState=h('p',{class:'fy-muted','data-radar-settings':''});
 content.append(receiverState);
 const receiverFocus=h('p',{class:'fy-muted','data-receiver-focus':''});
 const preference=h('details',{class:'fy-details'},h('summary',{},'提醒方式'),receiverFocus,
  h('div',{class:'fy-inline'},h('label',{},popup,'页面提示'),h('label',{},sound,'声音'),minimum),
  savePreference,reread,h('p',{class:'fy-muted'},'声音由本页播放，外发通知仅通过本人私密飞书。网关受理不代表已送达。'));
 for(const field of [popup,sound,minimum])field.addEventListener('input',()=>{if(!preferenceDraft)draftRevision=(historyData||ctx.state?.opportunityRadar)?.receiver?.revision;preferenceDraft=true;});
 content.append(h('div',{class:'fy-inline fy-radar-history'},h('label',{},'雷达历史日期',historyDate),button('查询历史机会',queryHistory,'quiet'),button('返回当日机会',returnToday,'quiet')),ctx.readOnlyPreview?h('p',{class:'fy-muted'},'只读查档，接收设置和已读状态不会变更。'):preference,receipt);
 if(!preview&&ctx.role==='edit')content.append(createDailyPickReview(ctx,{embedded:true}).node);
 if(ctx.role==='edit'&&!ctx.readOnlyPreview) {
  const code=h('input',{name:'radar-code',pattern:'[0-9]{6}',required:true,placeholder:'六位股票代码','aria-label':'条件股票代码'});
  const direction=h('select',{'aria-label':'价格方向'},h('option',{value:'above'},'价格不低于'),h('option',{value:'below'},'价格不高于'));
  const price=h('input',{type:'number',step:'0.001',min:'0.001',required:true,'aria-label':'观察价格',placeholder:'观察价格'});
  const distance=h('input',{type:'number',step:'0.001',min:'0',required:true,'aria-label':'接近差值',placeholder:'接近差值（元）'});
  const expires=h('input',{type:'datetime-local',required:true,'aria-label':'观察截止时间'});
  const result=h('p',{role:'status',class:'fy-muted'}),list=h('div');
  let busy=false;
  const expiryCheck=createExpiryRepaint({signal:ctx.signal,repaint:()=>render(lastItems)});
  let lastItems=[];
  function render(items){
   const now=Date.now();
   list.replaceChildren(...items.map(item=>{
    const c=item.condition;
    return h('p',{},item.code+' '+(item.name||'名称待核')+' · '+(c?
     (c.expiresAt>now?'条件启用':'已到期')+' · '+(c.direction==='above'?'不低于 ':'不高于 ')+c.price+' 元 · 接近差值 '+c.approachDistance+' 元 · '+dateTime(c.expiresAt):'仅自选，未设价格条件'),
     c&&button('移除条件',()=>sync({code:item.code,enabled:true,condition:null}),'quiet'));
   }));
   expiryCheck.watch(items.map(x=>x.condition?.expiresAt).filter(at=>at>now));
  }
  async function sync(input){
   if(busy||!ownerActive())return;
   busy=true;render(lastItems=[]);result.textContent='正在核对本人的自选监控…';
   try{
    const data=input?await writeWatch(ctx,input):await ctx.api('/api/fast-stock-moves/watch',{signal:ctx.signal});
    if(!ownerActive())return;
    if(!validWatchList(data))throw Error('自选监控回执不完整');
    render(lastItems=data.items);
    result.textContent=(input?(input.condition?'已保存并读回价格条件。满足价格条件后仍需独立策略及风险核验。':'已移除条件，保留自选。'):'')+
     (data.items.length?'编辑自选 '+data.items.length+' / '+data.limit+' 只':'暂无自选监控 · 0 / '+data.limit+' 只');
   }catch(e){if(ownerActive())result.textContent=e.message+'。请重新读取条件。';}
   finally{busy=false;}
  }
  const form=h('form',{class:'fy-form',onSubmit:async event=>{
   event.preventDefault();
   const at=Date.parse(expires.value+':00+08:00');
   if(!Number.isSafeInteger(at)||at<=Date.now()){result.textContent='请选择未来的北京时间';return;}
   const condition={direction:direction.value,price:Number(price.value),approachDistance:Number(distance.value),expiresAt:at};
   await sync({code:code.value,enabled:true,condition});
  }},h('div',{class:'fy-grid two'},h('label',{},'股票代码',code),h('label',{},'价格方向',direction),h('label',{},'观察价格（元）',price),h('label',{},'接近差值（元）',distance),h('label',{style:'grid-column:1/-1'},'截止时间（北京时间）',expires)),h('small',{class:'fy-muted'},'截止时间使用北京时间；接近差值由你设定，单位为元。'),h('button',{type:'submit',class:'fy-button primary'},'保存观察条件'));
  const settings=h('details',{class:'fy-details'},h('summary',{},'自定义价格观察'),form,
   button('重新读取条件',()=>sync(),'quiet'),result,list);
  settings.addEventListener('toggle',()=>{if(settings.open)sync();});
  (preview?content:host).append(settings);
 }
 const feedbackNames={valuable:'有研究价值',late:'发现太晚',frequent:'提醒过于频繁',evidence:'判断依据不足',uninterested:'不关注该类机会',track:'加入重点跟踪',quiet:'24 小时减少普通提醒'};
 let settings=ctx.state?.opportunityRadar?.studyPreferences;
 async function mutate(payload){
  if(!ownerActive()||ctx.readOnlyPreview)return;
  try{const current=settings||((await ctx.api('/api/opportunity-radar',{signal:ctx.signal})).result);
   if(!ownerActive()||ctx.readOnlyPreview)return;
   const r=await ctx.api('/api/opportunity-radar',{method:'POST',body:{...payload,revision:current.revision},signal:ctx.signal});
   if(!ownerActive())return;
   if(!r.ok)throw Error(r.error);settings=r.result;await ctx.refresh(false);
  }catch(e){if(ownerActive())ctx.notify?.(e.message,'error');}
 }
 const watches=!ctx.readOnlyPreview&&!preview?watchEditor(mutate,()=>ownerActive()&&ctx.api('/api/opportunity-radar?view=watch-groups',{signal:ctx.signal})):null;
 if(watches)host.append(watches.host);
 // Keep the original live opportunity rows ahead of the optional archive map.
 const fieldDisclosure=preview?h('details',{class:'fy-details fy-signal-field-disclosure'},h('summary',{},'信号场 · 归档机会地图')):null;
 const signalField=preview?createSignalField(ctx,()=>({data:historyData||ctx.state?.opportunityRadar,historical:archiveView()}),{visible:()=>disclosure.open&&fieldDisclosure.open}):null;
 if(signalField){fieldDisclosure.append(signalField.host);content.append(fieldDisclosure);fieldDisclosure.addEventListener('toggle',()=>signalField.paint());disclosure.addEventListener('toggle',()=>signalField.paint());}
 const map=preview?null:discoveryMap(ctx,()=>historyData||ctx.state?.opportunityRadar,deferredOpportunityMap(ctx,{getDay:()=>historyData?.day,onDayChange:fn=>{syncArchiveDay=fn;}}));
 if(map){
  content.insertBefore(map.panel,body);
  if(ctx.role==='edit')content.insertBefore(button('板块轮动与三线对比',()=>ctx.navigate('lab','learning'),'quiet'),body);
 }
 const linked=new URLSearchParams(globalThis.location?.search||'');
 const linkedCode=linked.get('symbol'),linkedSignal=linked.get('signal'),linkedDay=linked.get('day');
 let pinned=linked.has('signal')&&!preview;
 // updateReadout can retain the visible node while rebinding a new listener.
 // Keep the receipt on this pinned route, never on a detached render node.
 let linkedReceipt=null;
 const viewMemory=preview?null:ctx.viewMemory,stored=!pinned?viewMemory?.opportunityRadar:null;
 const linkedRow=row=>row.code===linkedCode&&/^[a-f0-9]{64}$/.test(linkedSignal||'')&&
  (row.signalIds?.includes(linkedSignal)||row.rootSignalId===linkedSignal||row.stateEvidenceId===linkedSignal);
 let lastRadar=null,receivedAt=0;let selected=typeof stored?.category==='string'?stored.category:'',search=linked.get('symbol')||(typeof stored?.search==='string'?stored.search:''),shown=preview?3:Number.isSafeInteger(stored?.shown)&&stored.shown>=24?stored.shown:24,categoriesLoaded=false;query.value=search;
 if(stored?.order==='latest')order.value='latest';
 function remember(){
  // Route-local UI preferences only. Original evidence is always read again
  // through the authorized API; logout clears the existing shared view memory.
  if(viewMemory&&!pinned)viewMemory.opportunityRadar={search,category:selected,order:order.value,shown,day:historyData?.day||''};
 }
 const more=button('显示更多雷达记录',()=>{shown+=24;remember();paint();});(preview?content:host).append(more);
 category.addEventListener('change',()=>{selected=category.value;remember();paint();});order.addEventListener('change',()=>{remember();paint();});
 query.addEventListener('input',()=>{pinned=false;search=query.value.trim().toLowerCase();remember();paint();});
 const expiry=createExpiryRepaint({signal:ctx.signal,repaint:paint});
 function rowAction(...args){const b=button(...args);b.disabled=!!ctx.readOnlyPreview||saving||loadingHistory;return b;}
 function paint() {
  if(!ownerActive()){
   historyRequest++;historyData=null;settings=null;linkedReceipt=null;
   host.replaceChildren(locked());
   return;
  }
  const radar=historyData||ctx.state?.opportunityRadar;
  const monotonicNow=performance.now();
  if(radar!==lastRadar){lastRadar=radar;receivedAt=monotonicNow;}
  const {valid:validClock,now}=radarDisplayClock(radar?.asOf,Date.now(),monotonicNow-receivedAt);
  map?.paint();
  const all=Array.isArray(radar?.items)?radar.items:[];
  const liveDay=!archiveView()&&radar?.day===marketDay(now);
  const validTime=at=>validClock&&liveDay&&currentRadarTime(at,radar,now);
  const uncertain=new Set(all.filter(row=>!radarRowClock(row,radar)||
   row.currentValid===true&&!Number.isSafeInteger(row.observedAt)));
  const isCurrent=row=>!uncertain.has(row)&&row.currentValid===true&&row.kind==='observed'&&validTime(row.currentQuoteAt);
  const active=all.filter(isCurrent).length;
  const counted=Array.isArray(radar?.items)&&!radar.error&&
   (all.length>0?radar.status==='observed':radar.status==='valid-empty');
  counts.textContent=(radar?.day?radar.day+' · ':'')+(liveDay?'当前有效观察 '+(counted&&!uncertain.size?active:'待核验'):historyData?'历史查档，不作实时判断':'当日雷达待核验，仅显示原日期快照')+' · 已归档 '+(counted?all.length:'待核验')+' · 未读 '+(radar?.system?.unreadCount??'待核验');
  const unavailable=receiverUnavailable||radar?.receiver?.status==='unavailable';
  const writable=!unavailable&&validReceiver(radar?.receiver);
  const identity='所有者';
  const channels=writable?['popup','sound'].map((k,i)=>['页面','声音'][i]+(radar.receiver.preferences[k]?'开':'关')).join('、'):'';
  const settingsText=identity+' · 雷达接收设置 · '+(writable?channels+' · 最低优先级 '+radar.receiver.preferences.minimumPriority+
   ' · 设置可用 · 版本 '+radar.receiver.revision+' · 雷达关注 '+radar.receiver.focus.length+' 只':unavailable?'不可用，请重新读取':'待核对')+
   '。雷达关注与自选价格条件分别保存。';
  const compactSettings=compactControls&&writable&&!ctx.readOnlyPreview;
  receiverState.textContent=compactSettings?'提醒方式 · '+channels:settingsText;
  receiverFocus.textContent=(compactSettings?settingsText+' ':'')+
   (writable?'本身份雷达关注代码 · '+(radar.receiver.focus.join('、')||'暂无'):'本身份雷达关注代码待核对');
  for(const field of [popup,sound,minimum,savePreference])field.disabled=!writable||saving||loadingHistory||!!ctx.readOnlyPreview;
  reread.disabled=saving||loadingHistory||!!ctx.readOnlyPreview;
  if(!preferenceDraft&&writable){const p=radar.receiver.preferences;popup.checked=p.popup;sound.checked=p.sound;minimum.value=String(p.minimumPriority);}
  if(preview){const plans=Array.isArray(ctx.decisionPayload?.cards)&&ctx.decisionPayload.cards.length>0;if(!chosen&&hadPlans!==plans)disclosure.open=!plans;hadPlans=plans;summary.textContent=(all[0]?'最新 '+all[0].name+' '+all[0].code+' · ':'')+'机会、筛选与跟踪';}

  signalField?.paint();
  if(radar?.studyPreferences&&ctx.role==='edit'){
   settings=radar.studyPreferences;watches?.paint(settings.watches);

  }
  if(!categoriesLoaded&&radar?.categories){for(const name of radar.categories)category.append(h('option',{value:name},name));categoriesLoaded=true;category.value=selected;if(category.value!==selected)selected=category.value;}
  const ruleFacts=row=>Array.isArray(row.sourceConclusions)?
   row.sourceConclusions.flatMap(source=>radarSourceRules(source,radar.day,radar.asOf)):[];
  const searchMatches=row=>!search||[row.code,row.name,row.sector,row.strategyVersion,...(row.strategies||[]),
   ...ruleFacts(row).flatMap(rule=>[rule.id,rule.version,rule.label])].join(' ').toLowerCase().includes(search);
  const filtered=all.filter(row=>(!pinned||linkedRow(row)&&(!linkedDay||radar?.day===linkedDay))&&(!selected||(selected==='@unread'?row.unread===true:selected==='@focus'?row.focused===true:row.categories.includes(selected)))&&searchMatches(row));
  filtered.sort((a,b)=>order.value==='latest'?b.firstDiscoveredAt-a.firstDiscoveredAt:Number(b.kind==='invalid')-Number(a.kind==='invalid')||Number(isCurrent(b))-Number(isCurrent(a))||b.observedAt-a.observedAt);
  const monitor=radar?.system?.monitor;
  const monitorAt=Number.isSafeInteger(monitor?.checkedAt)&&marketDay(monitor.checkedAt)===radar?.day&&
   monitor.checkedAt<=radar.asOf?monitor.checkedAt:null;
  const listing=radar?.system?.listing?.day===radar?.day?radar?.system?.listing:null;
  const q=listing?.quotes,queue=liveDay?radar?.system?.queue:null;
  status.textContent=(radar?.error||(counted?'原信号档案 · '+all.length+' 只，筛选 '+filtered.length+' 只':'档案总数待核验 · 已读取 '+all.length+' 只'))+
   ' · 最近采样 '+dateTime(monitorAt)+' · 挂牌 '+(listing?.listed??'待核验')+
   ' · 有时点行情 '+(q?.dated??'待核验')+' · 缺记录 '+(q?.absent??'待核验')+
   (liveDay?' · 原合并队列 '+(queue?queue.pendingSignals+' 条信号 / '+queue.pendingSegments+' 段':'待授权核验'):'')+
   ' · 未读 '+(radar?.system?.unreadCount??'待核验');
  // The legacy merged scanReceipt may describe a private batch. Only the
  // dedicated public receipt can describe the original public input queue.
  receiptPanel.sync(radar,now,loadingHistory);
  if(coverage){
   status.hidden=all.length>0&&!radar?.error;
   coverageText.textContent=compactControls||status.hidden?status.textContent:'';
   if(compactControls&&!status.hidden)status.textContent=radar?.error||
    (counted?'本次归档没有记录。':'档案总数待核验，请展开筛选查看采样范围。');
   coverageText.hidden=!compactControls&&!status.hidden;
  }
  expiry.watch([...all.flatMap(row=>[row.currentQuoteAt,radarConfirmationTime(row,radar),row.executionRestriction?.at]),...publicReadoutClocks(radar,now)].filter(Number.isSafeInteger).map(at=>Date.now()+Math.max(0,at+15001-now)));
  if(!pinned||ctx.role!=='edit'||linkedReceipt?.day!==radar?.day||!all.some(linkedRow))linkedReceipt=null;
  const rows=filtered.slice(0,shown).map(row=>{
   if(uncertain.has(row))return h('article',{class:'fy-stack','data-radar-code':row.code},
    h('strong',{},row.code+' · 记录时点待核验'),h('p',{},'当前快照无法核对这条观察及其来源，请重新读取。'));
   const reversal=recordedInvalidation(row,radar.day,radar.asOf);
   const fresh=validTime(row.currentQuoteAt);
   const price=fresh?row.currentPrice:null;
   const block=row.executionRestriction;
   const blockCurrent=block&&validTime(block.at);
   const feasibility=blockCurrent?'原行情标记'+(block.reason==='suspended'?'停牌':'不可交易')+' · '+block.source+' · '+dateTime(block.at):'成交可行性未知';
   const confirmedAt=radarConfirmationTime(row,radar);
   const priorQuote=confirmedAt??row.currentQuoteAt;
   const expired=validClock&&liveDay&&!fresh&&Number.isSafeInteger(priorQuote)&&
    priorQuote<=radar.asOf&&marketDay(priorQuote)===radar.day&&now-priorQuote>15000;
   const label=row.kind==='invalid'?'已失效':row.kind==='conflict'?'来源冲突':
    expired?(confirmedAt?'原确认已过时':'原报价已过时'):!fresh?'当前资料待核验':row.kind==='waiting'?'等待原条件':
    isCurrent(row)?'原始触发记录':'当前条件待复核';
   const detail=h('details',{class:'fy-details',open:pinned&&linkedRow(row)},h('summary',{},'依据、条件与跟踪历史'),
    h('p',{},'支持依据 '+(row.support.join('；')||'原规则细节待核验')),
    h('p',{},'反向证据 '+(row.opposition.join('；')||'尚无已核对反证')),
    h('p',{},'行情'+(fresh?'可用于观察':'待核验')+' · '+feasibility),
    fresh&&row.currentQuoteRecordId?h('p',{style:'overflow-wrap:anywhere'},'报价编号 '+row.currentQuoteRecordId):null,
    h('p',{},'当前未知 '+row.unknown.join('；')),
    h('p',{},'失效条件 '+(row.invalidWhen||'待原规则核对')),
    h('p',{},'同股信号 '+row.signalIds.length+' 项'),
    ...row.conditions.map(c=>h('p',{},(c.label||c.id)+' · '+(c.satisfied===null?'待核验':c.satisfied?'已满足':'未满足')+
      ' · 原值 '+format(c.value)+' '+c.operator+' '+format(c.threshold)+' · 有符号差值 '+format(c.gap)+' · '+dateTime(c.updatedAt))),
    h('p',{},'同板块当前候选 '+(row.peerCount??'未知')+' · '+(row.peerCodes||[]).join('、')),
    h('p',{},'独立强度、历史有效样本、完整价格路径与校准概率待原研究回执'),
    h('p',{},'完整路径最大涨跌 '+(row.extremaReason||'待核验')+' · 概率暂不输出'),
    h('p',{'data-radar-overnight-projection':'readonly'},'隔夜风险（只读投影）· 风险工作台「隔夜、连续下跌及冻结买单压力」段落口径 · G1 编排入口 '+({verified:'已验证',unverified:'未验证','insufficient-evidence':'证据不足'}[radar?.launchGapHoldoutValidation?.g1]||'证据不足')+' · G2 六类指标样本外验证 '+({verified:'已验证',unverified:'未验证','insufficient-evidence':'证据不足'}[radar?.launchGapHoldoutValidation?.g2]||'证据不足')+' · 不补零、不输出上涨概率或收益'),
    ...(reversal?[h('p',{},'同一信号相邻记录 · 确认 '+dateTime(reversal.confirmedAt)+' · 失效 '+dateTime(reversal.invalidAt)+
      ' · 间隔 '+reversal.elapsedMs+' 毫秒，原因以原证据为准')]:[]),
    ...row.history.map(event=>h('small',{class:'fy-muted'},dateTime(event.at)+' · '+event.kind+' · '+(event.price===null?'价格未知':format(event.price))+' · '+event.signalId.slice(0,12))),
    h('p',{},'提醒记录 '+(ctx.role==='edit'?'原通道与信号回执见下方':'仅编辑者可核对原通知流水')));
   if(evidence&&ctx.role==='edit')detail.append(h('details',{class:'fy-details'},h('summary',{},'飞书与历史通知回执'),notificationReceiptLines(row,ctx.role,now).map(line=>h('p',{class:'fy-muted'},line))));
   if(evidence&&row.sinceRead?.status==='changed'){
    const kinds={discovery:'新增',near:'接近',confirmed:'确认',strengthened:'增强',weakened:'减弱',risk:'风险',invalidated:'失效',corrected:'更正'};
    detail.append(h('p',{},'自上次已读 · '+(row.sinceRead.kinds.map(k=>kinds[k]||'条件变化').join('、')||'归档版本更新')+
     (row.sinceRead.complete?'':' · 部分旧版明细未留存')));
   }
   if(evidence&&row.sourceConclusions?.length){
    detail.append(h('details',{},h('summary',{},'各来源的首次发现与策略'),row.sourceConclusions.map(s=>
     h('div',{},h('p',{},({public:'公开发现',private:'私密观察'}[s.scope]||'来源范围待核验')+' · '+dateTime(s.firstDiscoveredAt)+' · '+(s.firstSource||'来源待核验')+
      ' · '+(s.strategies?.join('、')||'策略待核验')+' · '+(s.strategyVersion||'版本待核验')),
      radarSourceRules(s,radar.day,radar.asOf).map(hit=>h('small',{'data-radar-rule':hit.id},(hit.label||hit.id)+' · '+hit.id+' · '+hit.version+' · 规则首见 '+dateTime(hit.firstSeenAt)+' · 此版报价 '+dateTime(hit.quoteAt)+' · '+hit.source+' · '+(hit.targetHorizon||'目标期限未登记'))),
      h('small',{},'原机会 '+s.rootSignalId)))));
   }
   if(pinned&&linkedRow(row)){
    detail.append(h('p',{},'通知引用的归档 · '+radar.day+' · '+linkedSignal));
    if(ctx.role==='edit'){
     const out=h('p',{role:'status'},linkedReceipt?.text||'');
     detail.append(button('读取通知引用的冻结依据',async()=>{
      if(!ownerActive()||linkedReceipt?.pending)return;
      const request=linkedReceipt={day:radar.day,pending:true,text:'正在读取冻结依据'};
      paint();
      const args=new URLSearchParams({code:row.code,date:radar.day,id:linkedSignal});
      try{
       const r=await ctx.api('/api/signals/evidence?'+args,{signal:ctx.signal});
       const e=r?.records?.length===1&&r.records[0]?.evidence;
       const match=e&&e.signalId===linkedSignal&&e.code===row.code&&Number.isSafeInteger(e.triggerAt)&&
        marketDay(e.triggerAt)===request.day&&r.canTrade===false;
       request.text=match?frozenSignalSummary(e):'缺少该身份的冻结证据';
      }catch(err){request.text=err.message||'冻结依据读取失败';}
      request.pending=false;
      if(linkedReceipt===request&&ownerActive())paint();
     },'quiet'),out);
    }
   }
   if(evidence&&row.sourceConclusions?.length){
    const archived=row.sourceConclusions.filter(part=>part.stateEvidenceId).length;
    const changes=row.sinceRead;
    detail.append(h('p',{class:'fy-muted'},'状态档案可读 '+archived+' / '+row.sourceConclusions.length+
     ' · 本角色阅读状态 '+(row.unread===true?'未读':row.unread===false?'已读':'待核验')+
     (changes?.complete===false?' · 部分历史变更待核验':'')));
   }
   if(evidence){
    const originalReview=strategyReadout(row,radar?.day,now);
    if(originalReview.length){
     detail.append(h('details',{class:'fy-details'},h('summary',{},'公开策略证据审查'),originalReview.map(line=>h('p',{class:'fy-muted'},line))));
     if(ctx.role==='edit')detail.append(button('读取本股次日复盘',()=>receiptPanel.load(row.code,radar.day),'quiet'));
    }
   }
   const score=row.scoreReview;
   if(evidence&&score){
    const label=v=>v===true?'成立':v===false?'不成立':'未知';
    detail.append(h('details',{},h('summary',{},'评分与依据变化'),
     h('p',{},'原策略分数 '+(Number.isFinite(score.value)?format(score.value):'待核验')+' · 上次同口径 '+(Number.isFinite(score.prior)?format(score.prior):'待核验')),
     score.changes.length?h('figure',{},h('figcaption',{},'同策略条件变化（项）'),
      [true,false,null].map(state=>{const n=score.changes.filter(c=>c.to===state).length;
       return h('div',{},label(state)+' '+n+'　',h('meter',{min:0,max:score.changes.length,value:n,'aria-label':label(state)+'的条件项数'}));})):null,
     score.changes.map(c=>h('p',{},c.label+'　'+label(c.from)+' → '+label(c.to))),
     score.riskAdded.map(r=>h('p',{},'新增反向依据 · '+r)),
     h('small',{},'逐因子分值贡献待原模型归档。')));
   }
   const observation=row.labEvidence;
   if(evidence&&observation?.facts&&row.signalIds.includes(observation.signalId)){
    detail.append(h('details',{},h('summary',{},'原规则条件 · '+dateTime(observation.at)),
     observation.facts.map(f=>h('p',{},f.label+' · '+({yes:'成立',no:'不成立',conflict:'证据冲突',unknown:'未知'}[f.state]||'未知'),
      Number.isFinite(f.value)?'（'+format(f.value,2)+f.unit+'）':'',' · 条件 '+f.criteria.join('、')))));
   }
   const feedback=ctx.role==='edit'&&!preview?h('details',{class:'fy-details'},h('summary',{},'个人研究反馈'),Object.entries(feedbackNames).map(([k,n])=>button(n,()=>mutate({action:'feedback',feedback:k,code:row.code,day:radar.day}),'quiet')),
    h('small',{},feedbackNames[settings?.feedback?.[radar.day+'/'+row.code]?.at(-1)?.kind]||'尚无个人反馈')):null;
   return h('article',{class:'fy-stack','data-radar-code':row.code},feedback,
    button(row.name+' '+row.code,event=>ctx.selectStock(row.code,{...row,poolDay:radar.day,radarDay:radar.day,historicalClose:archiveView(),signalId:pinned?linkedSignal:row.stateEvidenceId||row.rootSignalId},event.currentTarget),'quiet'),
    h('strong',{},label+' · '+(fresh||row.kind==='invalid'?row.stage:'阶段待重新核验')),
    h('small',{class:'fy-muted'},(row.strategies||row.categories).join(' · ')+' · '+(row.sector||'板块待核验')),
    h('p',{},'当日涨跌幅 '+(fresh&&Number.isFinite(row.currentPct)?percent(row.currentPct):'待核验')+' · 风险等级 '+(row.riskLevel||'待独立核验')),
    h('p',{},'首次发现 '+dateTime(row.firstDiscoveredAt)+' · 当时 '+format(row.firstPrice)+' 元'),
    h('p',{},'当前有效价格 '+(price===null?'待核验':format(price)+' 元 · '+(row.currentQuoteSource||'来源待核验')+' · 行情 '+dateTime(row.currentQuoteAt)+' · 发现后 '+percent(row.changeSinceDiscoveryPct))),
    h('small',{class:'fy-muted'},'首次来源 '+row.firstSource+' · 首次行情 '+dateTime(row.firstQuoteAt)+' · 最近确认 '+dateTime(row.lastConfirmedAt)+(confirmedAt?' · 确认所用报价 '+dateTime(confirmedAt):'')),detail,h('div',{class:'fy-inline'},rowAction(row.unread?'标为已读':'已读',()=>update({action:'read',items:[{id:row.rootSignalId,version:row.readVersion}]}),'quiet'),rowAction(row.focused?'取消重点关注':'重点关注',()=>update({action:'preferences',focus:row.focused?radar.receiver.focus.filter(c=>c!==row.code):[...new Set([...(radar.receiver?.focus||[]),row.code])] }),'quiet')));
  });
  more.hidden=shown>=filtered.length;
  updateReadout(body,...(rows.length?rows:[h('p',{class:'fy-muted'},radarEmptyMessage(radar,{pinned,total:all.length}))]));
 }
 ctx.onState?.(paint);ctx.onDecisionCenter?.(paint);paint();
 if(pinned&&linkedDay){historyDate.value=linkedDay;if(historyDate.value===linkedDay)void queryHistory();}
 else if(/^\d{4}-\d{2}-\d{2}$/.test(stored?.day||'')){historyDate.value=stored.day;if(historyDate.value===stored.day)void queryHistory();}
 return host;
}

export function opportunityEventLabel(e){
 if(e.kind==='reference')return '研究参考';
 if(e.kind==='risk')return '风险触发';
 if(e.kind==='invalidated')return '机会失效';
 if(e.kind==='discovery')return '首次发现';
 if(e.kind==='enhanced')return '信号增强';
 if(e.kind==='weakened')return '信号减弱';
 if(e.kind==='near'||e.kind==='waiting')return '临界观察';
 if(e.kind==='observed')return '条件确认';
 return '条件更新';
}
