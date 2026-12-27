// Presentation only: never mutate history or authorize a send.
// 信封判定接判定真源 payloadRejection+simulatedMarker；log 行内
// 失败投递/通道业务子对象是合法业务内容，故剥离业务键后只核
// 信封层（嵌套 meta 拒绝/键名变体/模拟标记不得绕过，getter
// 访问器 fail-closed 不触发）。
import { payloadRejection, simulatedMarker, receiptOk }
  from './muse-wiring-state.mjs';
function envelopeRejected(data,businessKeys){
 try{
  if(!data||typeof data!=='object'||Array.isArray(data))return true;
  const envelope={};
  for(const [key,desc] of
      Object.entries(Object.getOwnPropertyDescriptors(data))){
   if(desc.get||desc.set)return true;
   if(businessKeys.includes(key))continue;
   if('value' in desc)envelope[key]=desc.value;
  }
  return Boolean(payloadRejection(envelope)||
    simulatedMarker(envelope));
 }catch{return true;}
}
const settingsRejected=settings=>envelopeRejected(settings,
 ['private','diagnostics','continuity']);
export function pushLogTimestamp(value) {
 if (typeof value==='number') return Number.isSafeInteger(value)&&value>0&&value<8e15?value:null;
 const parts=typeof value==='string'&&/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
 if(!parts)return null;
 const [,year,month,day,hour,minute,second,,offsetHour,offsetMinute]=parts.map((v,i)=>i===0||i===7?v:v===undefined?0:Number(v));
 const leap=year%4===0&&(year%100!==0||year%400===0),days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
 // Date.parse normalizes e.g. February 30 and 24:00 to another date. Historical
 // message identity and date filters must retain unknown time instead.
 if(month<1||month>12||day<1||day>days[month-1]||hour>23||minute>59||second>59||offsetHour>23||offsetMinute>59)return null;
 const at=Date.parse(value);return Number.isSafeInteger(at)&&at>0&&at<8e15?at:null;
}

export function pushLogDay(at) {
 return Number.isSafeInteger(at)&&at>0&&at<8e15?new Date(at+28800000).toISOString().slice(0,10):'';
}

// Count only already projected, currently displayed receipts; not device delivery.
export function summarizePushDisplay(views){
 const keys=['accepted','queued','blocked','not-sent','failed','unknown','released','internal'];
 if(!Array.isArray(views))return {total:null,counts:null};
 const counts=Object.fromEntries(keys.map(key=>[key,0]));
 for(const view of views){const key=keys.includes(view?.category)?view.category:'unknown';counts[key]++;}
 return {total:views.length,counts};
}

// Only known transport deadlines qualify. Provider text and notes may be private.
function isReceiptTimeout(status,error){
 if(status==='timeout')return true;
 if(status==='⚠️ 送达结果未知(私密)')return error==='送达结果未知：请求超时（8 秒无响应）'||error==='送达结果未知：飞书请求超过8秒完整期限';
 if(status==='⚠️ 送达结果未知')return error==='送达结果未知：请求超时（15s 无响应）'||error==='送达结果未知：飞书请求超过15秒完整期限';
 return false;
}

// /api/test-push returns the request clock, a masked channel and a gateway
// outcome. Do not display raw provider details or infer a device receipt.
export function privateProbeReadout(data,completed){
 const result=(msg,tone='info',label='')=>({msg,tone,line:label+msg});
 const unknown='送达结果未知，请先核对飞书和投递记录，勿重复发送。';
 if(!data||typeof data!=='object'||Array.isArray(data))return result(unknown);
 if(!completed&&receiptOk(data)===false&&!Object.hasOwn(data,'gatewayStatus')){
  if(data.code==='PROBE_IN_PROGRESS')return result('已有私密自检进行中，请先核对原回执，勿重复发送。');
  if(data.error==='私密通道尚未配置，无法自检。')
    return result('私密通道尚未配置，本次未发送。','error');
 }
 if(Object.keys(data).some(k=>!['ok','channel','mask','time','gatewayStatus','detail','tip'].includes(k))||
    data.channel!=='飞书·私密'||typeof data.mask!=='string'||!/^(?:[\w-]{2}\*{4}|[\w-]{4}\*{4}[\w-]{4})$/.test(data.mask))return result(unknown);
 // Validate server-local calendar fields without assigning a time zone to the label.
 const parts=typeof data.time==='string'&&/^(\d{4})\/(\d{1,2})\/(\d{1,2}) (\d{1,2}):(\d{2}):(\d{2})$/.exec(data.time);
 if(!parts)return result(unknown);
 const [,year,month,day,hour,minute,second]=parts.map(s=>s.padStart(2,'0'));
 if(pushLogTimestamp(year+'-'+month+'-'+day+'T'+hour+':'+minute+':'+second+'Z')===null)return result(unknown);
 const prefix=[data.time,data.channel,data.mask].join(' · ')+' · ';
 if(completed===true&&receiptOk(data)===true&&data.gatewayStatus==='accepted'&&(data.tip==null||data.tip===''))
  return result('私密网关已受理，设备接收待确认。','success',prefix);
 if(completed===false&&receiptOk(data)===false&&data.gatewayStatus==='rejected'){
  const tip=typeof data.tip==='string'?data.tip:'';
  const hint=tip.startsWith('飞书拒绝了请求参数')?'请检查消息格式。':
   tip.startsWith('飞书限流了')?'请等待限流解除。':tip.startsWith('签名校验没过')?'请核对签名和服务器时间。':
   tip.startsWith('这个机器人地址已失效')?'请核对机器人地址。':'请核对私密通道配置。';
  return result('网关已拒绝，未发送。'+hint,'error',prefix);
 }
 return result(unknown,'info',prefix);
}

export function projectPushLogReadout(row={}) {
 row=row&&typeof row==='object'?row:{};
 const raw=typeof row.status==='string'?row.status:'';
 const proof=row.deliveryStatus;
 let category='unknown',label='投递状态未知 · 设备未确认';
 // Backend has no receiving-device attestation. Do not trust raw historical success text.
 if(proof==='gateway-accepted'&&row.gatewayAccepted===true&&row.attemptFailed!==true){
  category='accepted';label='服务商已接收 · 设备未确认';
 }else if(proof==='queued'&&row.gatewayAccepted!==true){
  category='queued';label='已排队 · 尚未取得网关回执';
 }else if(proof==='not-sent'&&row.gatewayAccepted!==true){
  category=/拦截|闸门|静默|不外发/.test(raw)?'blocked':'not-sent';label=category==='blocked'?'已拦截 · 未外发':'本次未发送';
  if(raw==='gateway-rejected'&&row.gatewayAccepted===false&&row.attemptFailed===false)label='网关已拒绝 · 本次未发送 · 设备未确认';
 }else if(proof==='unconfirmed'&&row.gatewayAccepted===null&&row.attemptFailed===false&&isReceiptTimeout(raw,row.error)){
  label='请求超时 · 投递状态未知 · 设备未确认';
 }else if(proof==='unconfirmed'&&row.attemptFailed===true&&row.gatewayAccepted!==true){
  category='failed';label='发送失败记录 · 设备未确认';
 }else if(proof==='unknown'&&row.gatewayAccepted!==true&&row.attemptFailed!==true){
  if(raw==='↩️ 占位已退回'){category='released';label='占位已退回 · 不代表设备回执';}
  else if(raw==='🧠 学习完成'){category='internal';label='仅内部学习记录';}
 }
 const recordedAt=pushLogTimestamp(row.ts)??pushLogTimestamp(row.time);
 return {category,label,recordedAt,day:pushLogDay(recordedAt),
  generatedAt:pushLogTimestamp(row.generatedAt),eventAt:pushLogTimestamp(row.eventAt),
  sentAt:pushLogTimestamp(row.sentAt),receiptAt:pushLogTimestamp(row.receiptAt),
  deviceConfirmed:false};
}


// Inspect only the response envelope. A failed delivery inside log is valid history.
// Older readers project just {log}. Preserve that contract when no status is provided.
function validHistoryResponse(data){
 if(!data || typeof data!=='object' || Array.isArray(data) ||
    !Object.hasOwn(data,'log') || !Array.isArray(data.log))return false;
 if(envelopeRejected(data,['log']))return false;
 // Older archives may omit all counters. A partial or contradictory receipt
 // cannot establish zero sends, a complete page or an empty history.
 if(['count','shown','sentToday'].some(key=>Object.hasOwn(data,key))){
  if(![data.count,data.shown,data.sentToday].every(n=>Number.isSafeInteger(n)&&n>=0)||
     data.shown!==data.log.length||data.shown>data.count||data.sentToday>data.count)return false;
 }
 for(const key of ['ok','success'])if(key in data && data[key]!==true)return false;
 for(const key of ['status','httpStatus']){
  if(!(key in data))continue;
  const status=data[key];
  if(status!=='ok' && status!=='success' &&
     !(Number.isInteger(status) && status>=200 && status<300))return false;
 }
 return true;
}

 // Keep the diagnostic sample independent from the server-filtered sent list.
 // Each response has its own availability; invalid/missing arrays are not empty history.
export async function readPushHistorySlices(read,onlySent=false){
 const fetchSlice=async suffix=>{
  try{
   const data=await read('/api/push-log?n=200'+suffix);
   return validHistoryResponse(data)?data:null;
  }catch{return null;}
 };
 const overview=fetchSlice('');
 if(!onlySent){const data=await overview;return {overview:data,list:data};}
 const [all,list]=await Promise.all([overview,fetchSlice('&only=sent')]);
 return {overview:all,list};
}

// A configured transport is unusable until the server confirms its owner.
// Do not infer a binding from a runtime flag, historical receipt or masked URL.
function verifiedChannel(settings){
 if(settings?.ok!==true||settingsRejected(settings)||!Number.isSafeInteger(settings.revision)||settings.revision<0)return null;
 const raw=settings.private;
 if(typeof raw?.configured!=='boolean'||typeof raw.ownerBound!=='boolean')return null;
 if(raw.configured)return raw.status===(raw.ownerBound?'configured':'unverified')?raw:null;
 return !raw.ownerBound&&['unconfigured','invalid'].includes(raw.status)?raw:null;
}
export function projectPrivateChannel(settings,replica) {
 const {status,label}=projectChannelOverview(settings,'private',replica);
 return {status,label:'当前私密通道'+label+(replica===true?' · 副本不外发':''),writable:false};
}

const configReasons={missing:'未发现有效配置', 'explicit-disabled':'已明确停用',
 'invalid-url':'配置格式异常', 'invalid-signature':'签名配置异常', 'same-bot-conflict':'与历史通道指向同一机器人，私密发送已阻止',
 'owner-unverified':'所有者绑定未核验，已禁止发送', 'configured-unverified':'已读取配置，尚无本次连接验证'};
const configSources={environment:'部署环境', 'private-volume':'私有部署卷', missing:'未找到配置'};
export function projectChannelOverview(settings,kind,replica,rows=[]){
 const raw=kind==='private'?verifiedChannel(settings):null;
 const valid=!!raw,diagnostic=valid?settings.diagnostics?.private:null;
 const status=!valid?'unknown':raw.status==='unconfigured'?'missing':raw.status;
 // A historical alternate-channel receipt never establishes private delivery.
 const names=kind==='private'?['飞书·私密','飞书(私密)','私密飞书']:[];
 const scoped=rows.filter(row=>names.includes(row?.channel)).map(row=>({row,view:projectPushLogReadout(row)}))
  .filter(item=>item.view.recordedAt!==null).sort((a,b)=>b.view.recordedAt-a.view.recordedAt);
 const accepted=scoped.find(item=>item.view.category==='accepted'), failed=scoped.find(item=>item.view.category==='failed');
 const probe=scoped.find(item=>item.row.title==='推送通道自检'&&item.view.category==='accepted');
 return {status,ownerBound:raw?.ownerBound??null,label:({unknown:'配置状态待核验',invalid:'配置异常',configured:'已配置 · 所有者绑定已核验',unverified:'所有者绑定未核验',missing:'未配置'})[status],
  read:valid?'已读取配置接口':'配置读取待核验',source:Object.hasOwn(configSources,diagnostic?.source)?configSources[diagnostic.source]:'来源未知',
  reason:status==='unverified'?configReasons['owner-unverified']:Object.hasOwn(configReasons,diagnostic?.reason)?configReasons[diagnostic.reason]:'当前连接未核验',
  connection:'尚未验证当前连接',persistence:valid&&settings.continuity?.strictRequired===true?'已启用连续性门禁；生产卷生命周期待核验':'生产卷生命周期待核验',migration:'迁移结果待核验',
  instance:replica===true?'副本（禁止外发）':replica===false?'主实例':'实例身份待核验',
  lastAcceptedLogAt:accepted?.view.recordedAt??null,lastProbeLogAt:probe?.view.recordedAt??null,
  lastSentAt:accepted?.view.sentAt??null,lastFailureLogAt:failed?.view.recordedAt??null,
  lastDeviceReceiptAt:null};
}

export function projectConfigurationHealth(settings,state,replica){
 const priv=projectChannelOverview(settings,'private',replica);
 const ready=typeof state?.feishuSecReady==='boolean'?state.feishuSecReady:null;
 const conflict=ready!==null&&priv.status!=='unknown'&&(ready!==(priv.status==='configured'));
 const issues=[];
 if(priv.status!=='configured')issues.push('私密推送 · '+priv.label);
 if(conflict)issues.push('共享运行状态与当前配置读取不一致，需核对实例、存储和配置修订');
 return {private:priv,conflict,issues,ready,healthy:false,
  label:issues.length?'配置需核对':'配置已读取；连接、持久化及设备送达仍待现场验证'};
}

const bool=value=>typeof value==='boolean'?value:null;
const runtimeFlag=(state,kind)=>kind==='private'?bool(state?.feishuSecReady):null;
export const channelFlag=value=>value==='configured'?true:value==='unconfigured'?false:null;
// Runtime readiness is a separate observation, never evidence of delivery.
export function channelReadout(snapshot,state,kind,replica,rows=[],alternate=null){
 const settings=snapshot?.status==='ready'?snapshot.settings:null;
 const v=projectChannelOverview(settings,kind,replica,rows);
 const runtime=runtimeFlag(state,kind),other=kind==='private'?bool(alternate):null;
 const observed=runtime??other,configured=v.status==='configured';
 const mismatch=(v.status!=='unknown'&&[runtime,other].some(x=>x!==null&&x!==configured))||
   (runtime!==null&&other!==null&&runtime!==other);
 if(v.status==='unknown'){
  v.label=observed===true?'运行状态就绪，所有者绑定待核验':observed===false?'运行状态未就绪':'配置状态待核验';
  v.read=snapshot?.status==='loading'?'正在读取配置接口':'配置接口待核验';
  v.reason=snapshot?.reason||'未取得当前配置接口的有效回执';
 }
 if(mismatch){
  v.reason='配置接口与运行状态不一致：配置 '+(v.status==='unknown'?'未知':configured?'已配置':v.status==='invalid'?'异常':v.status==='unverified'?'所有者绑定未核验':'未配置')+
   '，共享状态 '+(runtime===null?'未知':runtime?'已配置':'未就绪')+
   (other===null?'':'，业务状态 '+(other?'已配置':'未就绪'))+'；需核对实例及配置修订。';
 }
 return {...v,conflict:mismatch,runtime,alternate:other};
}
function safeSettings(value){
 const c=verifiedChannel(value);
 if(!c)return null;
 const d=value.diagnostics?.private;
 return {ok:true,revision:value.revision,continuity:{strictRequired:value.continuity?.strictRequired===true},
  private:{configured:c.configured,ownerBound:c.ownerBound,status:c.status},
  diagnostics:{private:{source:Object.hasOwn(configSources,d?.source)?d.source:null,
    reason:Object.hasOwn(configReasons,d?.reason)?d.reason:null}}};
}
// One in-memory, editor-session reader. Never persist this projection, store
// webhook/OTP fields, or derive sending permission from it.
export function createChannelStatusReader({read,active=()=>true,clock=Date.now,interval=60000}){
 let current={status:'unread',settings:null,reason:'尚未读取配置接口'},epoch=0,revision=-1,last=-Infinity,flight=null;
 const subscribers=new Set();
 function runtimeChanged(){
  for(const fn of [...subscribers])try{fn();}catch{/* a detached consumer cannot block other consumers */}
 }
 function publish(status,settings=null,reason=''){
  current={status,settings,reason};runtimeChanged();
  return current;
 }
 function invalidate(reason='配置读取待核验'){
  epoch++;flight?.controller.abort();flight=null;last=-Infinity;return publish('unavailable',null,reason);
 }
 function refresh(force=false){
  if(!active())return Promise.resolve(current);
  if(flight&&!force)return flight.promise;
  if(!force&&clock()-last<interval)return Promise.resolve(current);
  flight?.controller.abort();const controller=new AbortController(),turn=++epoch;
  last=clock();
  const alive=()=>active()&&turn===epoch&&!controller.signal.aborted;
  const promise=Promise.resolve().then(()=>alive()?read({signal:controller.signal}):null).then(value=>{
   if(!alive())return current;
   const settings=safeSettings(value);
   if(!settings)return publish('unavailable',null,'配置接口缺少有效字段或当前版本不支持');
   if(settings.revision<revision)return publish('unavailable',null,'配置修订低于本次会话已确认版本，可能是旧缓存、实例切换或回滚，需重新核对');
   revision=settings.revision;return publish('ready',settings);
  }).catch(error=>{
   if(!alive())return current;
   const reason=error?.status===403?'当前身份或副本无权读取配置接口':error?.status===404?'当前后端未提供配置接口':
    error?.name==='TimeoutError'?'配置接口读取超时':'配置接口暂时不可用';
   return publish('unavailable',null,reason);
  }).finally(()=>{if(turn===epoch)flight=null;});
  // Register before publishing: a synchronous consumer may cancel or refresh.
  flight={controller,promise};publish('loading',null,'正在读取当前配置');return promise;
 }
 function subscribe(fn,signal){
  if(signal?.aborted)return ()=>{};
  const reenter=subscribers.size===0;
  subscribers.add(fn);const stop=()=>{subscribers.delete(fn);signal?.removeEventListener('abort',stop);if(!subscribers.size&&flight){epoch++;flight.controller.abort();flight=null;last=-Infinity;}};
  signal?.addEventListener('abort',stop,{once:true});
  try{fn();}catch{/* one detached consumer must not block configuration reads */}
  if(subscribers.has(fn)&&!signal?.aborted)void refresh(reenter&&!flight);return stop;
 }
 return {snapshot:()=>current,refresh,subscribe,invalidate,runtimeChanged,hasSubscribers:()=>subscribers.size>0};
}
export function channelReplica(ctx){return ctx.auth?.pushRole==='replica'?true:ctx.auth?.pushRole==='primary'?false:null;}
export function channelRuntime(ctx){return 'channelRuntimeState'in ctx?ctx.channelRuntimeState:ctx.state;}
export function channelStatusFor(ctx,kind,alternate=null,rows=[]){
 return channelReadout(ctx.channelReader?.snapshot(),channelRuntime(ctx),kind,channelReplica(ctx),rows,alternate);
}
export function watchChannelStatus(ctx,paint){
 if(ctx.role!=='edit'||ctx.signal?.aborted)return;
 const live=()=>{if(ctx.role==='edit'&&!ctx.signal?.aborted)paint();};
 if(ctx.channelReader)ctx.channelReader.subscribe(live,ctx.signal);
 else live();
 ctx.onState?.(live);
}

// Display categories do not grant dispatch permission. Unmapped records remain
// in history; classification never changes the original delivery record.
export const PUSH_READING_GROUPS=Object.freeze([
 ['opportunity','重要机会'],['holding-risk','持仓风险'],['market-risk','市场风险'],['news','重要新闻与公告'],
 ['daily','每日市场总结'],['selection','选股结果及跟踪'],['operations','系统运行通知'],['history','历史推送及发送记录']
]);
const shortText=value=>typeof value==='string'?value.trim():'';
export function pushReadingGroup(row={}){
 const delivery=projectPushLogReadout(row);
 if(delivery.category==='internal'||delivery.category==='released')return 'internal';
 const kind=shortText(row?.kind),center=shortText(row?.center),title=shortText(row?.title);
 const cats=Array.isArray(row?.contentCategories)?row.contentCategories:[];
 if(cats.includes('operations')||center==='operations'||title==='推送通道自检')return 'operations';
 if(center==='portfolio'||row?.extra?.planNotice?.deliveryId)return 'holding-risk';
 if(cats.includes('news')||cats.includes('announcement')||['新闻摘要','公告摘要','新闻与公告'].includes(title))return 'news';
 if(['盘前计划','集合竞价分析','午间总结','收盘复盘','明日投资预案','本周总结与下周观察'].includes(title)||/^绯曜 FAYO · .+ · (盘前计划|集合竞价分析|午间总结|收盘复盘|明日投资预案|本周总结与下周观察)$/.test(title))return 'daily';
 if(center==='market'&&kind==='risk')return 'market-risk';
 if(center==='stock'&&kind==='intraday-recommendation')return 'opportunity';
 if(center==='stock'||center==='research')return 'selection';
 if(/^绯曜 FAYO · 持仓与账户风险$/.test(title))return 'holding-risk';
 if(/^绯曜 FAYO · 系统运维与账户安全$/.test(title))return 'operations';
 return 'history';
}
// Outline is a separate reading aid, never a replacement for reviewed bytes.
// Only a recognizable original four-part brief is split into sections.
export function projectSignalBriefOutline(value){
 if(typeof value!=='string'||!value.trim()||value.length>24000)return null;
 const lines=value.split(/\r?\n/),heading=lines[0].trim();
 if(!/^绯曜 FAYO · (市场|板块与资金|智能个股|持仓与账户风险|AI研究|系统运维与账户安全)( · (盘前计划|集合竞价分析|午间总结|收盘复盘|明日投资预案|本周总结与下周观察))?$/.test(heading))return null;
 const keys=['结论','依据','条件','风险'],sections=[],metadata=[];
 let current=null,footer=false;
 for(const line of lines.slice(1)){
  const hit=/^(结论|依据|条件|风险)：(.*)$/.exec(line);
  if(hit){
   if(footer||keys[sections.length]!==hit[1])return null;
   current={label:hit[1],lines:[hit[2]]};sections.push(current);continue;
  }
  if(/^详情：/.test(line)&&sections.length===4){footer=true;current=null;continue;}
  if(current)current.lines.push(line);
  else if(!footer&&/^(原资料时点|原判断时点|原始时点)：/.test(line))metadata.push(line);
 }
 if(sections.length!==4||sections.some(s=>!s.lines.join('\n').trim()))return null;
 const compact=value=>{const chars=[...value.trim()];return chars.length>240?chars.slice(0,239).join('')+'…（见原文）':chars.join('');};
 return {heading,metadata,sections:sections.map(s=>({label:s.label,text:compact(s.lines.join('\n'))}))};
}
export function projectPushContent(row={}){
 const original=typeof row?.text==='string'?row.text:'',body=shortText(original),parts={};let key='';
 for(const line of body.split(/\r?\n/)){
  const hit=/^(结论|依据|条件|风险|详情)：(.*)$/.exec(line);
  if(hit){key=hit[1];parts[key]=[parts[key],hit[2]].filter(Boolean).join('\n');}
  else if(key&&line.trim())parts[key]=[parts[key],line].filter(Boolean).join('\n');
 }
 const trim=value=>{const a=[...shortText(value)];return a.length>240?a.slice(0,239).join('')+'…（展开原文）':a.join('');};
 const summary=parts['结论']?trim(parts['结论']):body?trim(body):'服务端未提供消息正文';
 return {group:pushReadingGroup(row),summary,basis:trim(parts['依据']),risk:trim(parts['风险']),conditions:trim(parts['条件']),
  codes:[...new Set([row?.code,...(Array.isArray(row?.codes)?row.codes:[])].filter(x=>typeof x==='string'&&/^\d{6}$/.test(x)))],
  validUntil:pushLogTimestamp(row?.validUntil??row?.expiresAt),original};
}
// Local filtering only: the original server sent-only slice remains separate.
// Never send the typed search term to a server or derive a security from prose.
export function createPushHistoryFilter(rows){
 if(!Array.isArray(rows)||rows.some(row=>!row||typeof row!=='object'||Array.isArray(row)))return null;
 // Build exactly once for the accepted, page-local response. No global cache,
 // persistence or identity-only reuse across network responses.
 const entries=rows.map(row=>{
  const view=projectPushLogReadout(row),content=projectPushContent(row);
  return {entry:{row,view,content},fields:[row.title,...content.codes,content.original].filter(v=>typeof v==='string').map(v=>v.toLocaleLowerCase('zh-CN'))};
 });
 return ({category='',day='',group='',query=''}={})=>{
  const term=typeof query==='string'?query.trim().toLocaleLowerCase('zh-CN'):'';
  return entries.filter(({entry:{view,content},fields})=>
   (!category||category==='sent'||view.category===category)&&(!day||view.day===day)&&
   (group?content.group===group:category==='internal'||category==='released'?content.group==='internal':content.group!=='internal')&&
   (!term||fields.some(v=>v.includes(term)))).map(item=>item.entry);
 };
}
export function filterPushHistoryRows(rows,options={}){
 const filter=createPushHistoryFilter(rows);return filter?filter(options):null;
}
// The diagnostic window is always unfiltered. A sent-only list must not erase
// failed/blocked history from the channel summary or alter its instance proof.
// The cache is page-local and read-only; explicit refresh replaces it.
export function createPushHistoryReader({read,active=()=>true,onChange=()=>{}}){
 let current={status:'loading',data:null},generation=0,flight=null;
 const publish=(status,data=null)=>{current={status,data};onChange();return data;};
 const checked=data=>{
  if(!validHistoryResponse(data))throw Error('流水接口未返回有效记录集合');
  return data;
 };
 function full(force=false){
  if(!active())return Promise.resolve(null);
  if(!force&&flight)return flight;
  if(!force&&current.status==='ready')return Promise.resolve(current.data);
  const turn=++generation;
  const alive=()=>active()&&turn===generation;
  const pending=Promise.resolve().then(()=>alive()?read('/api/push-log?n=200'):null)
   .then(data=>alive()?publish('ready',checked(data)):null)
   .catch(()=>alive()?publish('unavailable'):null)
   .finally(()=>{if(turn===generation)flight=null;});
  flight=pending;publish('loading');return pending;
 }
 async function list(category,force=false){
  const diagnostic=full(force);
  if(!active())return null;
  // Do not wait for the diagnostic call or let its failure suppress the list.
  if(category==='sent'){
   const data=await read('/api/push-log?n=200&only=sent');
   return active()?checked(data):null;
  }
  return diagnostic;
 }
 return {snapshot:()=>current,list};
}

// The list and the plan review are separate original reads. A list row by
// itself cannot establish either a trigger price or a current observation.
export function planReceiptId(row){
 const ref=row?.extra?.planNotice;
 const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
 return ref&&[ref.deliveryId,ref.observationId,ref.alertId,ref.accountEpoch].every(hash)&&
   typeof ref.code==='string'&&/^\d{6}$/.test(ref.code)&&['stop','entry','target'].includes(ref.kind)&&
   Number.isSafeInteger(ref.quoteAt)&&ref.quoteAt>0&&Array.isArray(row.extra.signalRefs)&&
   row.extra.signalRefs.some(s=>s?.code===ref.code&&s.ts===ref.quoteAt&&s.signalId===ref.alertId&&s.type==='plan-'+ref.kind)
    ?ref.deliveryId:null;
}

// Retain every row returned by the server. Neither the status text nor a
// successful HTTP response proves that a message reached the recipient.
export function projectReceiptList(data){
 if(!validHistoryResponse(data))return null;
 return data.log.map(raw=>{
  const view=projectPushLogReadout(raw);
  const st=({accepted:'ok',failed:'fail',queued:'queue',blocked:'fail','not-sent':'fail'})[view.category]||'unknown';
  return {raw,st,stText:view.label,recordedAt:view.recordedAt,noticeId:planReceiptId(raw)};
 });
}

export function checkedNoticeReview(reply,row){
 const ref=row?.extra?.planNotice,r=reply?.result,old=r?.original;
 const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
 if(reply?.ok!==true||!planReceiptId(row)||reply.deliveryId!==ref.deliveryId||
    !Number.isSafeInteger(r?.checkedAt)||r.checkedAt<ref.quoteAt||r.canTrade!==false||r.accountMutated!==false||
    typeof r.reason!=='string'||!r.reason.trim())throw Error('投递凭据或复核范围不符，未展示计划。');
 if(old==null){
  if(r.current!=null||!['busy','unknown','unavailable'].includes(r.status))throw Error('缺少原始触发证据');
  return r;
 }
 if(!['code','kind','quoteAt','observationId','alertId'].every(k=>old[k]===ref[k])||
    !Number.isFinite(old.price)||old.price<=0||!['unknown','historical','waiting','blocked','observed'].includes(r.status))
  throw Error('计划与原始通知不一致');
 // Mirror the original observer's quote -> receipt -> observation order.
 // Legacy archives can lack the entire timing block, never just part of it.
 const timed=q=>Number.isSafeInteger(q.receivedAt)&&Number.isSafeInteger(q.observedAt)&&
   q.quoteAt<=q.receivedAt&&q.receivedAt<=q.observedAt&&q.observedAt<=r.checkedAt&&q.observedAt-q.quoteAt<=15000;
 if(['receivedAt','observedAt','originalQuoteValidUntil'].some(k=>Object.hasOwn(old,k))&&
    (!timed(old)||old.originalQuoteValidUntil!==old.quoteAt+15000))
  throw Error('原计划报价与观察时点不一致');
 const point=r.current;
 if(point==null){
  if(!['historical','unknown'].includes(r.status))throw Error('本次计划复核缺少同批次有效报价');
  return r;
 }
 if(!Number.isFinite(point.price)||point.price<=0||!hash(point.observationId)||!Number.isSafeInteger(point.quoteAt)||
    point.quoteAt<old.quoteAt||point.quoteAt===old.quoteAt&&point.price!==old.price||!timed(point)||
    point.validUntil!==point.quoteAt+15000||point.validUntil<r.checkedAt)
  throw Error('本次计划复核缺少同批次有效报价');
 // A precheck belongs only to the original lot. Its outcome is distinct
 // from whether the price condition still holds when the user reads it.
 if(typeof point.sameOriginalContext!=='boolean'||typeof point.conditionObserved!=='boolean'||
    ![true,false,null].includes(point.gate)||!point.sameOriginalContext&&(point.conditionObserved||point.gate!==null))
  throw Error('当前计划批次与预检不一致');
 const expected=!point.conditionObserved?'waiting':point.gate===true?'observed':point.gate===false?'blocked':'unknown';
 if(r.status!==expected)throw Error('计划状态与本次条件及预检不一致');
 return r;
}

// C25 displays verified status only. Never expose a robot identifier, a
// signature value or a challenge ticket, even if the backend echoes one.
export function channelSummary(settings){
 const view=projectChannelOverview(settings,'private',null);
 const row=verifiedChannel(settings);
 const valid=!!row&&typeof row.hasSecret==='boolean'&&(row.configured?
   typeof row.masked==='string'&&/^(?:[\w-]{2}\*{4}|[\w-]{4}\*{4}[\w-]{4})$/.test(row.masked):row.masked==='');
 const rows=[['私密飞书',valid?view.label:'配置状态待核验'],
   ['所有者绑定',valid?(row.ownerBound?'已核验':'未核验 · 禁止发送'):'待核验'],
   ['签名',valid?(row.hasSecret?'已设置':'未设置'):'待核验'],
   ['配置来源',valid?view.source:'待核验'],
   ['连接状态',valid?view.reason:'未取得有效配置回执']];
 return {card:'C25',revision:valid?settings.revision:null,rows};
}
