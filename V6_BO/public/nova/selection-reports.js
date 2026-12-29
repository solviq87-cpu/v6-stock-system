import {h,updateReadout,scrubSensitiveString} from './ui.js';
import {pct,fmt} from './market.js';
const line=(value,cls='')=>h('p',{class:cls},value);
const fold=(title,...content)=>h('details',{},h('summary',{},title),...content);
const n=v=>Number.isSafeInteger(v)&&v>=0?v:'未知';
const known=(t,now)=>Number.isSafeInteger(t)&&t>0&&t<=now;
const words=a=>Array.isArray(a)&&a.every(v=>typeof v==='string'&&v.trim());
const levels={unknown:'待核实',normal:'已核条件未触发',elevated:'风险偏高',high:'高风险'};
const clean=a=>a.map(scrubSensitiveString).join(' · ');
export function marketRiskView(r,now=Date.now()){
 const date=t=>new Date(t+28800000).toISOString().slice(0,10);
 const observed=known(r?.checkedAt,now)&&known(r.sourceAt,r.checkedAt)&&
  Number.isSafeInteger(r.expiresAt)&&r.expiresAt>r.sourceAt&&
  date(r.checkedAt)===date(r.sourceAt)&&r.day===date(r.checkedAt)&&
  Object.hasOwn(levels,r.level)&&typeof r.blocked==='boolean'&&words(r.reasons)&&words(r.missing);
 const expired=observed&&(r.expiresAt<=now||date(now)!==r.day);
 const level=observed&&!expired?r.level:'unknown';
 if(level==='unknown')return {level,label:expired?'大盘风险 · 证据已过期，暂无法判断':'大盘风险 · 资料不足，暂无法判断',
  missing:words(r?.missing)?clean(r.missing):'',impact:'个股仍须逐一审核'};
 const blocked=r.blocked?' · 已拦截':'';
 return {level,label:'大盘 · '+levels[level]+blocked,at:r.sourceAt,reasons:clean(r.reasons),
  impact:typeof r.impact==='string'?scrubSensitiveString(r.impact):'',
  coverage:typeof r.coverage==='string'?scrubSensitiveString(r.coverage):'',missing:clean(r.missing)};
}
export function riskHistory(rows,day,now=Date.now()){
 return (Array.isArray(rows)?rows:[]).filter(r=>r?.day===day&&known(r.recordedAt,now)&&
  known(r.at,r.recordedAt)&&r.learningEligible===false&&Object.hasOwn(levels,r.level)&&
  typeof r.label==='string'&&typeof r.reason==='string'&&words(r.originalReasons)&&
  (r.scope==='market'||r.scope==='stock'&&typeof r.code==='string'&&/^\d{6}$/.test(r.code)&&
   typeof r.name==='string'&&r.name.trim()&&typeof r.signalId==='string'&&r.signalId))
  .sort((a,b)=>b.recordedAt-a.recordedAt||b.at-a.at);
}
const events={accepted:'网关接受',rejected:'拒绝',blocked:'已拦截',unknown:'回执未知'};
const ops={gt:'>',lt:'<',gte:'≥',lte:'≤',eq:'=',between:'区间'};
const history=r=>r.day+' · 新增 '+n(r.added)+' · 成熟 '+n(r.matured)+' · 待核 '+n(r.pending)+' · 排除 '+n(r.excluded)+
 (r.risks?.learningEligible===false?' · 风险记录（个股 '+n(r.risks.stock)+' / 大盘 '+n(r.risks.market)+'）':'');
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
 let rules,changeLimit=8;
 function riskSummary(s){
  const market=$('marketRisk'),r=marketRiskView(s?.marketRisk);
  market.hidden=false;
  market.dataset.riskLevel=r.level;
  updateReadout(market,h('div',{class:'risk-verdict'},h('strong',{},r.label),
   r.impact&&' · '+r.impact),
   ...(r.at?[fold([stamp(r.at),r.coverage,'查看依据'].filter(Boolean).join(' · '),
    line(r.reasons),r.missing&&line('待核 '+r.missing,'small muted'))]:
   r.missing?[fold('查看缺项',line(r.missing,'small muted'))]:[]));
  const host=$('riskChanges'),changes=riskHistory(s?.riskChanges,s?.day);
  host.hidden=changes.length===0;
  if(host.hidden){host.replaceChildren();return;}
  const entries=changes.slice(0,changeLimit).map(c=>{
   const title=c.scope==='stock'?c.name+' '+c.code+' · '+c.label:c.label;
   const market=c.scope==='market';
   const price=Number.isFinite(c.price)&&c.price>0&&Number.isFinite(c.changePct)?
    fmt(c.price)+' 元 · '+pct(c.changePct):'当次价格与涨幅待核实';
   return h('div',{class:'risk-record',dataset:{riskLevel:c.level}},
    h('strong',{},scrubSensitiveString(title)),
    line(levels[c.level]+' · '+scrubSensitiveString(c.reason),'risk-verdict'),
    !market&&line('原依据 · '+(clean(c.originalReasons)||'待核实')),
    line('依据时间 '+stamp(c.at)+(market?'':' · 复核时 '+price),'small muted'));
  });
  updateReadout(host,h('h2',{class:'card-title'},'风险变化 · '+changes.length),
   line(s.day+' · 用于复盘，未计入策略胜率','small muted'),entries[0],
   ...(entries.length>1?[fold('其余 '+(changes.length-1)+' 条变化',...entries.slice(1),
    entries.length<changes.length&&h('button',{type:'button',class:'text-btn',onClick(){
     changeLimit+=12;riskSummary(pools.view());
    }},'继续查看 · 剩余 '+(changes.length-entries.length)+' 条'))]:[]));
 }
 function context(){
  const s=pools.view();
  riskSummary(s);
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
  const q=pools.view()?.qualification?.quotes;
  const desc={'permission-pending':'待确认数据使用许可',standby:'待采集条件满足',received:'已接收原件',
   interrupted:'采集中断',idle:'等待采集'};
  $('health').replaceChildren(line('版本 '+(state?.appVersion||'未知')),line('行情 · '+(desc[m?.status]||'待核实')),
   line('本批可核行情 '+n(c?.quotes?.accepted)+' · 同日名册 '+n(c?.roster)),
   ...(q?[line('本批收到 '+n(q.received)+' · 15 秒内 '+n(q.fresh)+' · 源端合格 '+n(q.sourceEligible)+' · 同刻资金合格 '+n(q.fundsEligible))]:[]),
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
