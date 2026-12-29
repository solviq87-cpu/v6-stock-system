import {h} from './ui.js';
import {pct,fmt} from './market.js';
const line=(value,cls='')=>h('p',{class:cls},value);
const fold=(title,...content)=>h('details',{},h('summary',{},title),...content);
const n=v=>Number.isSafeInteger(v)&&v>=0?v:'未知';
const events={accepted:'网关接受',rejected:'拒绝',blocked:'已拦截',unknown:'回执未知'};
const ops={gt:'>',lt:'<',gte:'≥',lte:'≤',eq:'=',between:'区间'};
const history=r=>r.day+' · 新增 '+n(r.added)+' · 成熟 '+n(r.matured)+' · 待核 '+n(r.pending)+' · 排除 '+n(r.excluded);
function metric(r){
 return line((r.name||r.type)+' · '+r.event+' · '+n(r.days)+' 日 · 目标命中 '+n(r.wins)+' / '+n(r.samples)+
  (Number.isFinite(r.averagePct)?' · 次日平均收盘变化 '+pct(r.averagePct):'')+' · '+r.strategyVersion);
}
export function renderLearning(host,result){
 const r=result.learning;
 host.replaceChildren(line('正式策略权重未自动调整。'));
 if(!r||r.weightsChanged!==false||r.canPromote!==false){
  host.append(line(result.learningUnavailable?'学习原件待核实':'暂无已核实的成熟样本日报','muted'));return;
 }
 host.append(line(history(r)),
  fold('策略效果',...r.strategies.map(metric)),
  fold('因子表现',...r.factors.map(metric)),
  fold('已核对样本',...r.samples.map(s=>line(s.name+' '+s.code+' · '+s.event+' · '+(s.hit?'达成':'未达成')+
   ' · 入选 '+fmt(s.price)+' 元 · '+s.result.date+(Number.isFinite(s.result.closeGain)?' · 收盘变化 '+pct(s.result.closeGain):'')))),
  fold('每日变化',...r.history.slice().reverse().map(d=>fold(history(d),...d.factors.map(metric)))));
}
export function createReports({api,active,$,pools,stamp,daily}){
 const labels=()=>new Map([...(pools.view()?.pools||[]).map(p=>[p.id,p.label]),['plan','次日计划']]);
 const read=()=>api(daily+'?view=preferences');
 let rules;
 function context(){
  const s=pools.view();
  for(const [id,rows] of [['marketBrief',s?.market],['auctionReview',s?.auction]]){
   const target=$(id);
   const items=Array.isArray(rows)?rows.filter(v=>typeof v==='string'&&v):[];
   target.hidden=id==='marketBrief'&&!items.length;
   target.replaceChildren(...(items.length?items.map(x=>line(x)):[line('暂无可核实的当日竞价凭证。','muted')]));
  }
  if($('researchPanel').open)void research();
 }
 async function research(){
  const host=$('researchRules');
  try{
   rules??=(await api(daily+'?view=rules')).rules;
   if(!active())return;
   if(rules.length!==36||rules.some(r=>!r.experimental||r.productionEnabled!==false))throw Error();
   const result=pools.view()?.research;
   const hits=result?.matches||[];
   host.replaceChildren(line('仅作研究，不改变正式评分和通知资格。','muted'),
    line(result?'入池股逐条核对 · 可判定 '+n(result.evaluated)+' 项 · 缺证 '+n(result.insufficient)+' 项':'本批规则凭证待核实'),
    ...rules.map(r=>{
     const match=hits.filter(m=>m.ids.includes(r.id)).map(m=>m.name+' '+m.code);
     return fold(r.name+' · '+r.familyLabel+(match.length?' · 命中 '+match.length+' 只':''),
      line(r.version+' · 研究权重 '+r.weight+(r.enabled?'':' · 已暂停')),
      ...r.rules.map(v=>line([v.field,ops[v.op]||v.op,String(v.value),v.unit].join(' '))),
      line('失效 · '+r.invalidation,'warn'),...match.map(name=>line(name)));
    }));
  }catch{host.textContent='原规则目录暂时无法核实';}
 }
 function diagnostic(state){
  const c=pools.view()?.coverage,m=state?.dailyScan?.market;
  const desc={'permission-pending':'待确认数据使用许可',standby:'待采集条件满足',received:'已接收原件',
   interrupted:'采集中断',idle:'等待采集'};
  $('health').replaceChildren(line('版本 '+(state?.appVersion||'未知')),line('行情 · '+(desc[m?.status]||'待核实')),
   line('本批可核行情 '+n(c?.quotes?.accepted)+' · 同日名册 '+n(c?.roster)),
   line('全市场日线覆盖'+(c?.completeDaily?'已核齐':'未核齐')),
   ...(c?.round?[line('本轮 '+n(c.round.pages)+' 页 · '+n(c.round.received)+' / '+n(c.round.total)+(c.round.complete?' · 全量核齐':' · 部分完成'))]:[]),
   ...(c?.warnings||[]).map(w=>line(w,'warn')));
 }
 async function deliveries(){
  const host=$('deliveryRows');
  const [prefs,log]=await Promise.allSettled([read(),api('/api/push-log?n=5')]);
  if(!active())return;
  const rows=prefs.value?.history,logs=log.value?.log;
  const names=labels();
  host.replaceChildren(...(Array.isArray(logs)?logs.map(r=>line(stamp(r.ts)+' · '+(r.deliveryLabel||'回执待核实'))):[line('原投递记录待核实')]),
   ...(Array.isArray(rows)?rows.map(r=>fold(stamp(r.completedAt)+' · '+(names.get(r.poolId)||'选股')+' · '+
    (r.offline?'隔离验证 · ':'')+(events[r.status]||'未知'),
    line(r.signals.map(s=>s.code).join('、')),line('入队 '+stamp(r.queuedAt)+' · 请求 '+stamp(r.requestStartedAt)),
    line('网关 '+stamp(r.gatewayReceiptAt)+' · 本人接收 '+stamp(r.ownerReceivedAt)))):[line('选股回执待核实')]));
  if(!host.childElementCount)host.append(line('暂无投递记录','muted'));
 }
 async function preferences(){
  const host=$('preferences');
  try{
   const {preferences:p,writable}=await read();
   if(!active())return;
   const paused=h('input',{type:'checkbox',checked:p.paused,disabled:!writable});
   const items=[...labels()].map(([id,label])=>({id,label,box:h('input',{type:'checkbox',checked:p.pausedPools.includes(id),disabled:!writable})}));
   const note=line(writable?'仅限制既有通道。保存不会授权或试发。':'请在本人安装设备上管理偏好。','muted');
   const save=h('button',{class:'btn small',type:'button',disabled:!writable,onClick:async()=>{
    save.disabled=true;
    try{
     const result=await api(daily,{method:'POST',body:{action:'preferences',preferences:{revision:p.revision,
      paused:paused.checked,pausedPools:items.filter(r=>r.box.checked).map(r=>r.id)}}});
     if(!result.ok)throw Error();
     p.revision=result.preferences.revision;note.textContent='偏好已保存，未发送消息。';
    }catch{note.textContent='保存未确认，请重新打开核对。';}
    finally{save.disabled=!writable;}
   }},'保存偏好');
   host.replaceChildren(h('label',{},paused,' 暂停全部选股提醒'),
    fold('按选股池暂停',...items.map(r=>h('label',{},r.box,' '+r.label))),note,save);
  }catch{host.textContent='推送偏好无法核实';}
 }
 return {research,context,deliveries,preferences,diagnostic};
}
