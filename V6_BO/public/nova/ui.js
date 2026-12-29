// Phoenix shared sensitive-data filter (presentation/export layer only).
// Backend authorization remains the security boundary; this module only
// prevents credentials from being dumped into cards or downloaded JSON.
// One canonical key list + string scrubbing so every surface agrees.
export const SENSITIVE_KEY_RE =
  /otp|credential|bearer|api[-_]?key|webhook|authorization|token|secret|password|passwd|cookie|private[-_]?key|session[-_]?id|sharecode|signing[-_]?key|access[-_]?key|auth[-_]?code|machine[-_]?key|client[-_]?secret|refresh[-_]?token|id[-_]?token/i;

export const isSensitiveKey = key => SENSITIVE_KEY_RE.test(String(key ?? ''));

const REDACTED = '[已过滤]';

// Scrub secrets hiding under ordinary keys (url/endpoint/channel/...):
// URL userinfo, sensitive query params, Bearer tokens, webhook URLs,
// sharecode/token assignments in free text.
export function scrubSensitiveString(value) {
  if (typeof value !== 'string') return value;
  let out = value;
  // scheme://user:pass@host  ->  scheme://[已过滤]@host
  out = out.replace(/([a-z][a-z0-9+.-]*:\/\/)[^/@\s:]+(?::[^/@\s]*)?@/gi, '$1' + REDACTED + '@');
  // ?token=...&sharecode=... etc (query or fragment params)
  out = out.replace(
    /([?&#](?:otp|credential|bearer|api[-_]?key|webhook|authorization|token|secret|password|passwd|cookie|private[-_]?key|session[-_]?id|sharecode|signing[-_]?key|access[-_]?key|auth[-_]?code|machine[-_]?key|client[-_]?secret|refresh[-_]?token|id[-_]?token)=)[^&#\s]*/gi,
    '$1' + REDACTED);
  // Bearer <token>
  out = out.replace(/\bbearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer ' + REDACTED);
  // Feishu / generic webhook URLs carry the secret in the path.
  out = out.replace(/(https?:\/\/[^\s"']*\/hook\/)[^\s"'/?#]+/gi, '$1' + REDACTED);
  out = out.replace(/(https?:\/\/[^\s"']*webhook[^\s"']*\/)[A-Za-z0-9._~+/=-]{12,}/gi, '$1' + REDACTED);
  // key=value / key: value assignments in free text
  out = out.replace(
    /\b(otp|credential|api[-_]?key|webhook|authorization|token|secret|password|passwd|cookie|private[-_]?key|session[-_]?id|sharecode|signing[-_]?key|access[-_]?key|auth[-_]?code|machine[-_]?key|client[-_]?secret)\s*[:=]\s*[^\s,;"']+/gi,
    '$1=' + REDACTED);
  return out;
}

// Deep-copy with sensitive keys dropped and string values scrubbed.
// Cycles / non-plain values: keep primitives, drop functions/symbols.
export function redactSensitive(value, seen = new WeakSet()) {
  if (typeof value === 'string') return scrubSensitiveString(value);
  if (value === null || typeof value !== 'object') {
    return (typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint')
      ? undefined : value;
  }
  if (seen.has(value)) return '[循环引用已省略]';
  seen.add(value);
  let out;
  if (Array.isArray(value)) {
    out = value.map(item => {
      const redacted = redactSensitive(item, seen);
      return redacted === undefined ? null : redacted;
    });
  } else {
    out = {};
    for (const [key, item] of Object.entries(value)) {
      if (isSensitiveKey(key)) continue;
      const redacted = redactSensitive(item, seen);
      if (redacted !== undefined) out[key] = redacted;
    }
  }
  seen.delete(value);
  return out;
}

const eventBindings=new WeakMap();
// A single local deadline for a visible view. This only repaints existing
// evidence; it never fetches data, refreshes its source time or grants a permit.
export function createExpiryRepaint({repaint,signal,page=globalThis.document,now=Date.now,setTimeout:later=globalThis.setTimeout,clearTimeout:cancel=globalThis.clearTimeout}){
 let timer=null,deadline=null,stopped=false;
 const clear=()=>{if(timer!==null){cancel(timer);timer=null;}};
 function schedule(){
  clear();
  if(stopped||signal?.aborted||deadline===null||page?.visibilityState==='hidden')return;
  timer=later(()=>{timer=null;if(stopped||signal?.aborted)return;deadline=null;repaint();},Math.max(1,Math.min(2147483647,deadline-now())));
  timer?.unref?.();
 }
 function watch(deadlines=[]){
  if(stopped||signal?.aborted)return;
  const at=now(),future=deadlines.filter(t=>Number.isSafeInteger(t)&&t>at);
  deadline=future.length?Math.min(...future):null;schedule();
 }
 function visibility(){
  if(page?.visibilityState==='hidden'){clear();return;}
  if(stopped||signal?.aborted||deadline===null)return;
  if(deadline<=now()){clear();deadline=null;repaint();}else schedule();
 }
 function stop(){stopped=true;deadline=null;clear();page?.removeEventListener?.('visibilitychange',visibility);signal?.removeEventListener('abort',stop);}
 if(signal?.aborted)stop();
 else{page?.addEventListener?.('visibilitychange',visibility);signal?.addEventListener('abort',stop,{once:true});}
 return {watch,stop};
}
// Coalesce only local, user-driven presentation work. Source/authority expiry,
// permission changes and new response acceptance must still paint synchronously.
export function createLocalRenderQueue(render,{signal,
 requestFrame=fn=>typeof globalThis.requestAnimationFrame==='function'?globalThis.requestAnimationFrame(fn):globalThis.setTimeout(fn,0),
 cancelFrame=id=>typeof globalThis.cancelAnimationFrame==='function'?globalThis.cancelAnimationFrame(id):globalThis.clearTimeout(id)
}={}){
 let pending=null,stopped=false;
 function cancel(){const job=pending;pending=null;if(job?.id!=null)cancelFrame(job.id);}
 function schedule(){
  if(stopped||signal?.aborted||pending)return false;
  const job={id:null};pending=job;
  job.id=requestFrame(()=>{if(pending!==job)return;pending=null;if(!stopped&&!signal?.aborted)render();});
  return true;
 }
 function flush(){cancel();if(stopped||signal?.aborted)return false;render();return true;}
 function stop(){stopped=true;cancel();signal?.removeEventListener('abort',stop);}
 if(signal?.aborted)stop();else signal?.addEventListener('abort',stop,{once:true});
 return {schedule,cancel,flush,stop};
}
function bindEvent(node,name,handler){
 let events=eventBindings.get(node);
 if(!events){events=new Map();eventBindings.set(node,events);}
 if(!events.has(name))node.addEventListener(name,event=>events.get(name)?.(event));
 events.set(name,handler);
}
// Update presentation nodes in place. Keys keep the same security's row and
// keyboard focus across rank changes. Disclosure and form state belong to the reader.
export function updateReadout(parent,...children){
 const incoming=children.flat().filter(node=>node instanceof Node);
 if(!parent.firstChild){
  if(parent.children?.length&&parent.replaceChildren)parent.replaceChildren(...incoming);
  else parent.append(...incoming);
  return;
 }
 const key=node=>node?.nodeType===1?(node.dataset?.code||node.dataset?.radarCode||node.id||node.getAttribute('data-fast-section')||''):'';
 function sync(host,nodes){
  const keyed=new Map([...host.children].filter(node=>key(node)).map(node=>[key(node),node]));
  const incomingKeys=new Set(nodes.map(key).filter(Boolean));
  for(const [index,next] of nodes.entries()){
   let old=host.childNodes[index];
   const id=key(next),same=id&&keyed.get(id);
   if(same&&same!==old){
    if(host.moveBefore)host.moveBefore(same,old||null);else host.insertBefore(same,old||null);
    old=same;
   }
   if(!old){host.append(next);continue;}
   if(old===next)continue;
   if(old.nodeName!==next.nodeName||key(old)!==id){host.insertBefore(next,old);if(!key(old)||!incomingKeys.has(key(old)))old.remove();continue;}
   if(old.nodeType===3){if(old.data!==next.data)old.data=next.data;continue;}
   if(old.nodeType!==1)continue;
   const managed=eventBindings.get(next),previous=eventBindings.get(old);
   // Keep one listener per event name. Disable only handlers owned by h()
   // when the next readout no longer exposes them, without removing unrelated
   // listeners or adding duplicate wrappers if the action later returns.
   if(previous)for(const name of previous.keys())if(!managed?.has(name))previous.set(name,null);
   if(managed)for(const [name,fn] of managed)bindEvent(old,name,fn);
   if(old.matches('input,textarea,select')){
    // The user's draft/selection stays local. Availability and accessibility
    // attributes, however, belong to the newest view, not a previous render.
    for(const name of ['disabled','readonly','required','hidden','aria-disabled','aria-invalid','aria-label','aria-describedby','title']){
     if(next.hasAttribute(name)){if(old.getAttribute(name)!==next.getAttribute(name))old.setAttribute(name,next.getAttribute(name));}
     else if(old.hasAttribute(name))old.removeAttribute(name);
    }
    continue;
   }
   for(const attr of [...old.attributes])if(attr.name!=='open'&&!next.hasAttribute(attr.name))old.removeAttribute(attr.name);
   for(const {name,value} of next.attributes)if(name!=='open'&&old.getAttribute(name)!==value)old.setAttribute(name,value);
   sync(old,[...next.childNodes]);
  }
  while(host.childNodes.length>nodes.length)host.lastChild.remove();
 }
 sync(parent,incoming);
}
export function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key,value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class' || key === 'className') node.className=value;
    else if (key === 'dataset') Object.assign(node.dataset,value);
    else if (key.startsWith('on') && typeof value === 'function') bindEvent(node,key.slice(2).toLowerCase(),value);
    else if (key === 'value') node.value=value;
    else if (key === 'checked' || key === 'disabled' || key === 'hidden' || key === 'open') node[key]=!!value;
    else node.setAttribute(key,value===true?'':String(value));
  }
  function append(child) {
    if (Array.isArray(child)) child.forEach(append);
    else if (child !== null && child !== undefined && child !== false) node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  children.forEach(append);
  return node;
}

// Local appearance preference only. No account or server settings are written.
export function createThemePreference(element,{read=()=>globalThis.localStorage.getItem('fayo-ui-theme-v2'),write=value=>globalThis.localStorage.setItem('fayo-ui-theme-v2',value),signal}={}){
 const allowed=['system','light','dark'];
 let mode='system';
 function reload(){
  if(signal?.aborted)return mode;
  try{const saved=read();mode=allowed.includes(saved)?saved:'system';}catch{/* retain this page's local mode */}
  apply();return mode;
 }
 function apply(){if(mode==='system')delete element.dataset.fyTheme;else element.dataset.fyTheme=mode;}
 reload();
 return {reload,get mode(){return mode;},setMode(next){
  if(signal?.aborted||!allowed.includes(next))return false;
  if(mode===next)return true;
  mode=next;apply();
  try{write(mode);}catch{/* appearance still works for this page */}
  return true;
 }};
}

// Reading mode is presentation-only, scoped to the authenticated root. Only
// explicitly marked passive disclosures participate. Never trigger a fetch,
// click, navigation, approval or a second calculation when the mode changes.
export function createReadingMode(host,{signal,Observer=globalThis.MutationObserver}={}){
 const selector='details[data-fy-professional="true"]',seen=new WeakSet();
 const activeControls='form,button,input,select,textarea,[contenteditable]:not([contenteditable="false"]),[data-setting-form]';
 let mode='plain',stopped=!!signal?.aborted,observer;
 function sync(node,force=false){
  if(stopped||!node||!host.contains(node))return;
  const nodes=[...(node.matches?.(selector)?[node]:[]),...(node.querySelectorAll?.(selector)||[])];
  for(const detail of nodes){
   // An explicitly marked disclosure can acquire controls during reconciliation.
   // Never automatically open or close an action/form container.
   if(detail.querySelector?.(activeControls)){seen.delete(detail);continue;}
   if(force||!seen.has(detail)){seen.add(detail);detail.open=mode==='professional';}
  }
 }
 function stop(){if(stopped)return;stopped=true;observer?.disconnect();signal?.removeEventListener('abort',stop);}
 if(!stopped){
  sync(host);
  if(typeof Observer==='function'){
   observer=new Observer(records=>{
    for(const record of records){
     if(record.type==='attributes'){
      const node=record.target;if(!host.contains(node))continue;
      if(!node.matches?.(selector)){seen.delete(node);continue;}
      if(record.oldValue!=='true')seen.delete(node);
      sync(node);
     }else for(const node of record.addedNodes||[])sync(node);
    }
   });
   observer.observe(host,{childList:true,subtree:true,attributes:true,attributeFilter:['data-fy-professional'],attributeOldValue:true});
  }
  signal?.addEventListener('abort',stop,{once:true});
 }
 return {get mode(){return mode;},setMode(next){
  if(stopped||!['plain','professional'].includes(next))return false;
  if(mode!==next){mode=next;sync(host,true);}return true;
 },stop};
}
// These definitions explain existing terms only; they never infer a conclusion.
const plainResearchTerms=Object.freeze({
 '市场结构分歧':'不同指数、板块或股票的表现不一致，不能只看单个指数推断全市场。',
 '因子衰减':'过去有效的选股指标近期效果可能减弱，需要重新验证。',
 '证据冲突':'不同来源的记录不一致，不能把其中一项直接当成事实。',
 '流动性恶化':'成交或可买卖数量变少，成交可能更困难，滑点可能增加。',
 '量价背离':'价格方向与成交量表现不一致，需要核对趋势的支持力度。',
 '模型漂移':'近期规律可能不同于模型学习时的规律，需要新的样本验证。',
 '置信度不足':'现有依据不足以支持较确定的结论，不代表已知上涨概率。',
 '样本外验证不足':'缺少未用于训练或调参的独立样本，不能证明新行情仍有效。',
 '证据不足':'缺少足够可核对的数据，判断不能确认，不代表风险为零。',
 '有效零入选':'后台确认本轮筛选完成，但没有股票满足全部入选条件。',
 '市场宽度':'同一范围内上涨、下跌股票的分布，不等于个人盈利比例。',
 '炸板率':'触及涨停后未能封住的比例，需核对统计范围。',
 '连板高度':'样本中最高的连续涨停天数，不代表未来仍能涨停。',
 '高标反馈':'此前连续涨停较多股票的后续表现，不代表个股必然跟随。',
 '题材扩散度':'相关强势表现的覆盖范围，需要核对实际样本。',
 '主力净额':'供应商按订单大小等规则估算的净额，不是已认证机构真实资金流。',
 '情绪周期':'用多日涨跌停、开板和题材等数据判定市场情绪，不等于胜率。',
 '共振':'多套策略条件相符，可能共用报价，不等于独立验证。',
 '最大回撤':'从历史高点到之后低点的最大跌幅，不是未来损失上限。',
 '成交集中度（HHI）':'用各股票成交额占比的平方和衡量集中程度；需要同一统计范围和有效分母。',
 '滑点':'计划价格与实际成交价格的差额，可能增加交易成本。',
 'T+1':'A股普通股票当日买入通常不能当日卖出，实际可卖数量以原账户规则为准。',
 '独立成熟样本':'已经到达验证期限且具备独立统计依据的样本；同一股票多策略或多期限记录不能直接当成独立样本。',
 '样本外验证':'使用没有参与训练或调参的样本检验策略，不等于未来收益保证。',
 '可用资金':'账户当前按原规则可使用的资金，不等于未扣除冻结和其他限制的账面现金。'
});
export function plainResearchMeaning(term){return Object.hasOwn(plainResearchTerms,term)?plainResearchTerms[term]:null;}
export const professionalDetails=(label,...children)=>h('details',{class:'fy-details','data-fy-professional':'true'},h('summary',{},label),...children);

export const button = (label, onClick, kind='secondary') => h('button',{type:'button',class:'fy-button '+kind,onClick},label);
export const empty = (title,description='') => h('div',{class:'fy-empty',role:'status'},h('span',{class:'fy-empty-orbit','aria-hidden':'true'},'◌'),h('strong',{},title),description&&h('p',{},description));
export const section = (title,description,...children) => h('section',{class:'fy-section fy-panel'},h('header',{class:'fy-section-head'},h('div',{},h('h2',{},title),description&&h('p',{},description))),...children);
export const field = (label,input) => h('label',{class:'fy-field'},h('span',{},label),input);
export const formButton = label => h('button',{type:'submit',class:'fy-button primary'},label);
export const format = (value,d=2) => typeof value==='number' && Number.isFinite(value) ? value.toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d}) : '—';
export const money = value => typeof value==='number' && Number.isFinite(value) ? Math.abs(value)>=1e8?format(value/1e8)+' 亿':Math.abs(value)>=1e4?format(value/1e4)+' 万':format(value) : '—';
export const percent = value => typeof value==='number' && Number.isFinite(value) ? (value>0?'+':'')+format(value)+'%' : '—';
export const direction = value => typeof value==='number'&&Number.isFinite(value)?value>0?'fy-positive':value<0?'fy-negative':'':'';
export function table(columns, rows) {
  const normalized=columns.map(c=>typeof c==='string'?{label:c,value:r=>r?.[c]}:c);
  return h('div',{class:'fy-table-wrap'},h('table',{class:'fy-table'},h('thead',{},h('tr',{},normalized.map(c=>h('th',{scope:'col'},c.label)))),h('tbody',{},rows?.length?rows.map(row=>h('tr',{},normalized.map(c=>h('td',{},typeof c.value==='function'?c.value(row):row?.[c.key]??'—')))):h('tr',{},h('td',{colspan:columns.length},empty('暂无记录','读取成功后会显示服务端的实际结果。'))))));
}
export function tabs(items,active,onPick) {
  return h('div',{class:'fy-tabs',role:'tablist'},items.map(item=>{
    const key=typeof item==='string'?item:item.key??item.id??item.value;
    const label=typeof item==='string'?item:item.label;
    return h('button',{type:'button',role:'tab','aria-selected':String(key===active),class:key===active?'active':'',onClick:()=>onPick(key)},label);
  }));
}
export function safeLink(url,label) {
  try {
    const parsed=new URL(url,location.origin);
    if (!['https:','http:'].includes(parsed.protocol)) return h('span',{},label||'来源链接不可用');
    return h('a',{href:parsed.href,target:'_blank',rel:'noopener noreferrer'},label||parsed.hostname,' ↗');
  } catch { return h('span',{},label||'来源未知'); }
}
let shanghaiDateTime;
export function dateTime(value) {
  if(value==null||value==='')return '日期未知';
  const at=typeof value==='number'?value:Date.parse(value);
  if(!Number.isFinite(at)||at<=0||at>8.64e15)return '日期未知';
  shanghaiDateTime??=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'medium',hour12:false});
  return shanghaiDateTime.format(at);
}
export function dayLabel(value) {
  if(typeof value==='string'&&/^\d{8}$/.test(value)) return value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6);
  return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:'交易日待核验';
}
export const note = (text,tone='') => h('p',{class:'fy-note '+tone,role:'status'},text);
export function displayValue(value) {
  if(value==null)return '未知';
  if(typeof value==='number')return format(value);
  if(typeof value==='boolean')return value?'是':'否';
  if(Array.isArray(value))return value.map(displayValue).join(' · ');
  if(typeof value==='object')return Object.entries(value).filter(([k,v])=>!isSensitiveKey(k)&&v!=null&&typeof v!=='object').slice(0,10).map(([k,v])=>k+'：'+displayValue(v)).join(' · ');
  return scrubSensitiveString(String(value));
}
export function downloadJSON(filename,value) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(redactSensitive(value),null,2)],{type:'application/json'}));
  const a=h('a',{href:url,download:filename});a.click();setTimeout(()=>URL.revokeObjectURL(url),500);
}
export function icon(name,attrs={}) {
  const paths={stock:'M4 8v9h4V8H4m2-5v5m0 9v4M15 5v10h4V5h-4m2-3v3m0 10v4',watch:'m12 2 3.1 6.4 7 .9-5.1 5 .9 7L12 18l-6 3.3 1.1-7-5.1-5 7-.9Z',review:'M4 3h12a3 3 0 0 1 3 3v15H6a2 2 0 0 1-2-2V3Zm0 16c0-1.1 1-2 2-2h13M8 8h7m-7 4h5',pulse:'M2 12h5l3-8 4 16 3-8h5',spark:'m12 3 3 6 6 3-6 3-3 6-3-6-6-3 6-3Z',lab:'M9 3h6m-5 0v7L4 21h16l-6-11V3M8 15h8',assets:'M3 7h18v14H3V7Zm0 0 14-4v4m-2 6h6v4h-6Z',settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM9 3l1-2h4l1 2 4 2 2 1v4l-2 1v3l2 1v4l-2 1-4 2-1 2h-4l-1-2-4-2-2-1v-4l2-1v-3l-2-1V6l2-1Z',search:'m21 21-5-5M18 10a8 8 0 1 0-16 0 8 8 0 0 0 16 0Z',bell:'M5 17h14l-2-3V9a5 5 0 0 0-10 0v5l-2 3Zm5 3h4',refresh:'M20 7a9 9 0 1 0 1 9M20 2v6h-6',close:'m5 5 14 14M5 19 19 5',arrow:'M4 12h16m-6-6 6 6-6 6',user:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2'};
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const[k,v]of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',class:'fy-icon',...attrs}))svg.setAttribute(k,v);
  const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',paths[name]||paths.spark);svg.append(path);return svg;
}

// The ticket and one-use grant live only in this widget. A new request or
// disposal invalidates late replies before they can change the visible state.
export function privateChallenge({api,purpose,context=()=>({}),signal}) {
  const phoneNeeded=purpose==='reset-password';
  const phone=h('input',{type:'tel',autocomplete:'off',maxlength:32,'aria-label':'已登记的找回手机号'});
  const code=h('input',{type:'password',inputmode:'numeric',autocomplete:'one-time-code',maxlength:6,'aria-label':'六位验证码'});
  const status=note('');
  let turn=0,ticket='',grant='',busy=false,timer,deadline=0;
  const valid=value=>typeof value==='string'&&/^[a-f0-9]{48}$/.test(value);
  const deliveryLabel=data=>{
    const labels={pending:'正在提交',accepted:'网关已受理，终端收件待确认',gateway_accepted:'网关已受理，终端收件待确认',not_sent:'未发送',failed:'发送失败',rejected:'网关拒绝',unknown:'受理状态未知'};
    return '私密飞书 · '+(labels[data.deliveryStatus]||'受理状态待核对');
  };
  const post=(path,body)=>api(path,{method:'POST',body,signal});
  const render=()=>{
    send.disabled=busy;verify.disabled=busy||!ticket;poll.disabled=busy||!ticket;
    code.disabled=busy||!ticket;phone.disabled=busy;
  };
  const clear=()=>{
    clearTimeout(timer);deadline=0;turn++;ticket='';grant='';code.value='';phone.value='';
    busy=false;status.textContent='';render();
  };
  const expire=()=>{clear();status.textContent='本次核验已过期，请重新请求验证码。';};
  const limit=(r,start)=>{
    if(!Number.isInteger(r?.expiresIn)||r.expiresIn<1||r.expiresIn>300)return false;
    deadline=Math.min(deadline||Infinity,start+r.expiresIn*1000);
    const left=deadline-performance.now();
    if(left<=0)return false;
    clearTimeout(timer);timer=setTimeout(expire,left);
    return true;
  };
  if(phoneNeeded)phone.addEventListener('input',()=>{
    if(ticket||grant){const value=phone.value;clear();phone.value=value;}
  });
  const run=async work=>{
    if(busy||signal?.aborted)return;
    const generation=++turn;
    const current=()=>turn===generation&&!signal?.aborted;
    busy=true;render();
    try{await work(current);}
    catch(error){if(current())status.textContent=error.message||'身份核验失败，请重试';}
    finally{if(current()){busy=false;render();}}
  };
  const send=button('请求验证码',()=>run(async current=>{
    const body={...context(),purpose};
    if(phoneNeeded){
      if(!phone.value.trim())throw Error('请输入已登记的找回手机号');
      body.phone=phone.value.trim();
    }
    clearTimeout(timer);deadline=0;grant='';ticket='';code.value='';status.textContent='正在请求验证码…';
    const start=performance.now();
    const r=await post('/api/lock/forgot',body);
    if(!current())return;
    if(r?.ok!==true||!valid(r.ticket)||!limit(r,start))throw Error('服务端没有返回有效验证请求');
    ticket=r.ticket;status.textContent=deliveryLabel(r);
  }));
  const poll=button('查询发送状态',()=>run(async current=>{
    const {fp}=context();
    const r=await post('/api/lock/otp-delivery',{ticket,purpose,...(fp?{fp}:{})});
    if(current())status.textContent=deliveryLabel(r);
  }),'quiet');
  const verify=button('验证身份',()=>run(async current=>{
    if(!/^\d{6}$/.test(code.value))throw Error('请输入六位验证码');
    const {fp}=context();
    const start=performance.now(),entered=code.value;
    code.value='';
    if(!ticket||start>=deadline)return expire();
    const r=await post('/api/lock/verify-code',{ticket,code:entered,purpose,...(fp?{fp}:{})});
    if(!current())return;
    if(r?.ok!==true||!valid(r.otpToken)||(phoneNeeded?r.resetToken!==r.otpToken:r.resetToken!=null)){
      clearTimeout(timer);ticket='';grant='';
      throw Error('核验凭证与本次用途不符，请重新请求。');
    }
    if(!limit(r,start))return expire();
    grant=phoneNeeded?r.resetToken:r.otpToken;
    ticket='';status.textContent='身份已核验，可继续本次操作。';
  }));
  render();
  const element=h('div',{class:'fy-stack','data-auth-purpose':purpose},
    phoneNeeded?field('已登记的找回手机号',phone):null,
    note(phoneNeeded?'手机号用于匹配找回身份，验证码通过原私密飞书投递。':'验证码通过当前已配置的私密通道投递。'),
    h('div',{class:'fy-toolbar'},send,poll),field('六位验证码',code),verify,status);
  signal?.addEventListener('abort',clear,{once:true});
  return {element,clear,take(){
    if(!grant)return '';
    if(performance.now()>=deadline){expire();return '';}
    const token=grant;grant='';clearTimeout(timer);status.textContent='本次核验正在使用';return token;
  }};
}
