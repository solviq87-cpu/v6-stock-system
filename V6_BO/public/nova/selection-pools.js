import {h,updateReadout,scrubSensitiveString} from './ui.js';
import {poolArchiveDate} from './pool-receipt.mjs';
import {pricePanel,priceIndex} from './selection-prices.js';
import {checkPlanSummary} from './market.js';

const quick=['auction','relay-first','relay-second','relay-next'];
const stateNames={idle:'未扫描',running:'扫描中',ready:'扫描完成',unavailable:'缺少数据',
 partial:'部分完成',expired:'已过期',error:'扫描异常'};
const poolNames={complete:'已扫描',partial:'部分完成',unavailable:'缺少数据',insufficient:'资料不足',
 expired:'已过期',error:'扫描异常',retained:'留存记录'};
const text=value=>typeof value==='string'&&value.trim().length>0;
const words=values=>Array.isArray(values)&&values.every(text);
const describe=values=>values.map(scrubSensitiveString).join(' · ');
const time=(t,now)=>t===null||Number.isSafeInteger(t)&&t>0&&t<=now;
const distinct=(values,key)=>new Set(values.map(r=>r[key])).size===values.length;
const allowed=r=>r?.canNotify===false&&r.canRecommend===false&&r.canTrade!==true&&
 !r.withdrawn&&!r.revoked&&!r.conflict&&!r.invalid;
const known=(t,now)=>Number.isSafeInteger(t)&&t>0&&t<=now;
const riskLabels={high:'高风险',elevated:'风险偏高',unknown:'风险待核实'};
const distinctText=(...lists)=>[...new Set(lists.filter(words).flat())];
const currentDay=(day,t)=>day===new Date(t+28800000).toISOString().slice(0,10);
function checkedRisk(r,day,now){
 return allowed(r)&&r.day===day&&text(r.name)&&typeof r.code==='string'&&/^\d{6}$/.test(r.code)&&
  text(r.signalId)&&Object.hasOwn(riskLabels,r.level)&&typeof r.blocked==='boolean'&&
  known(r.checkedAt,now)&&currentDay(day,r.checkedAt)&&time(r.quoteAt,r.checkedAt)&&
  [r.reasons,r.invalidation,r.missing].every(words)&&Array.isArray(r.levels)&&Array.isArray(r.events);
}
// Never infer risk from a score or attach a different signal's price levels.
export function stockRiskView(row,review,now=Date.now()){
 const ok=checkedRisk(review,review?.day,now)&&review.code===row.code&&review.name===row.name&&
  (row.signalId==null||review.signalId===row.signalId);
 const expired=ok&&(!currentDay(review.day,now)||review.expiresAt!=null&&
  (!Number.isSafeInteger(review.expiresAt)||review.expiresAt<=now));
 const r=ok?review:null;
 const level=expired?'unknown':r?.level??'unknown';
 const label=(expired?'复核已过期 · ':r?.blocked?'已拦截 · ':'')+riskLabels[level];
 const prices=(r&&!expired?r.levels:[]).filter(v=>text(v?.label)&&Number.isFinite(v.price)&&v.price>0&&
  (v.at==null||known(v.at,r.checkedAt))&&(v.expiresAt==null||Number.isSafeInteger(v.expiresAt)&&v.expiresAt>now))
  .map(v=>v.label+' '+v.price+' 元');
 const reasons=distinctText(r?.reasons,ok||review==null?row.risks:null,row.signal?.risks);
 const invalidation=distinctText(r?.invalidation,row.invalidation,row.signal?.invalidation);
 const at=r?.events.reduce((last,e)=>known(e?.at,r.checkedAt)&&e.at>last?e.at:last,0);
 return {level,label,expired,reasons,prices,invalidation,missing:r?.missing??[],at,checkedAt:r?.checkedAt};
}
function checkedItems(rows,day,now){
 return Array.isArray(rows)&&rows.every(r=>allowed(r)&&typeof r.code==='string'&&/^\d{6}$/.test(r.code)&&
  (r.symbol==null||r.symbol===r.code)&&text(r.name)&&r.day===day&&text(r.signalId)&&
  (r.score===null||Number.isFinite(r.score))&&
  ['scoreBasis','reasons','risks','invalidation'].every(k=>words(r[k]))&&
  time(r.sourceAt,now)&&time(r.selectedAt,now)&&
  (r.sourceAt==null||r.selectedAt==null||r.sourceAt<=r.selectedAt))&&
  distinct(rows,'signalId');
}
function checkedPlans(plans,day,now){
 if(!plans)return {issue:'尚未取得可核实的次日计划。'};
 const valid=plans.day===day&&checkedItems(plans.main,day,now)&&checkedItems(plans.relay,day,now)&&
  distinct([...plans.main,...plans.relay],'signalId');
 if(!valid)return {issue:'计划日期或名单待核实。'};
 const review=checkPlanSummary({...plans,date:plans.day,picked:plans.main});
 if(review.issue)return review;
 return review.apply?{...plans,applyDate:review.apply}:{issue:'适用交易日待核实。'};
}
// Preserve each producer's scope. An unavailable pool has no numerical
// count. An incomplete sibling cannot erase an independently valid result.
export function checkedPools(data,now=Date.now()){
 const pools=data?.pools,day=data?.day;
 if(data?.ok!==true||data.canNotify!==false||data.canRecommend===true||
   !Object.hasOwn(stateNames,data.status)||!text(day)||poolArchiveDate(day)!==day||
   day>new Date(now+28800000).toISOString().slice(0,10)||!time(data.completedAt,now)||
   data.version!==null&&!text(data.version)||!Array.isArray(pools)||pools.length!==22||
   !pools.every(p=>text(p?.id)&&/^[a-z0-9-]+$/.test(p.id)&&text(p.label)&&text(p.group))||
   !distinct(pools,'id')||!quick.every(id=>pools.some(p=>p.id===id)))throw Error('选股日期或范围待核实');
 const published=['ready','partial'].includes(data.status);
 let malformed=false;
 const rows=pools.map(p=>{
  const asOf=p.day??day;
  if(!Object.hasOwn(poolNames,p.status)||!words(p.missing)||!checkedItems(p.items,asOf,now)||
    !text(asOf)||poolArchiveDate(asOf)!==asOf||asOf>day||asOf!==day&&p.status!=='retained'||
    (p.status==='complete'?p.count!==p.items.length:p.count!==null)||
    ['error','insufficient','unavailable'].includes(p.status)&&p.items.length||
    p.canNotify===true||p.canRecommend===true){
   malformed=true;
   return {id:p.id,label:p.label,group:p.group,status:'error',count:null,items:[],missing:['名单或凭证待重新核对']};
  }
  if(!published&&['partial','complete'].includes(p.status)){
   return {...p,status:data.status==='expired'?'expired':'retained',count:null};
  }
  return p;
 });
 const status=malformed&&published?'partial':data.status;
 const followUp=Array.isArray(data.followUp)?data.followUp.filter(r=>allowed(r)&&r.category==='observation'&&
   r.learningEligible===false&&text(r.code)&&/^\d{6}$/.test(r.code)&&text(r.name)&&text(r.signalId)&&
   words(r.labels)&&words(r.newRisks)&&r.next===day&&r.day<day&&poolArchiveDate(r.day)===r.day&&
   ['observed','unknown','absent'].includes(r.state)&&(!r.comparison||
   [r.comparison.close,r.comparison.before].every(x=>Number.isFinite(x)&&x>0)&&
   Number.isFinite(r.comparison.changePct)&&time(r.comparison.receivedAt,now))):[];
 // Owner watches and market evidence can arrive before a pool is ready.
 const monitors=Array.isArray(data.riskMonitors)?data.riskMonitors.filter(r=>
  checkedRisk(r,day,now)&&text(r.poolId)&&text(r.label)&&words(r.originalReasons)&&time(r.selectedAt,now)):[];
 return {day,prices:priceIndex(data.prices,day,now),market:data.market,coverage:data.coverage,research:data.research,auction:data.auction,completedAt:data.completedAt,status,active:published,pools:rows,followUp,
  monitors,marketRisk:data.marketRisk,qualification:data.qualification,riskChanges:data.riskChanges,
  plans:published?checkedPlans(data.plans,day,now):{issue:'当前批次未确认，暂无适用计划。'}};
}
export function resultLabel(pool){
 if(pool.status==='complete'&&pool.count===pool.items.length)return pool.count+' 只';
 if(pool.status==='partial'&&pool.items.length)return '已列 '+pool.items.length+' 只';
 return poolNames[pool.status]||'待核实';
}
const hasRows=p=>p.items.length>0&&['complete','partial'].includes(p.status);
const groupButtons=(rows)=>{
 const groups=new Map();
 for(const item of rows){
  if(!groups.has(item.group))groups.set(item.group,[]);
  groups.get(item.group).push(item);
 }
 return groups;
};

export function createSelectionPools({api,active,$,navigate,action,symbol,copyButton,watchButton,stamp,line,onPrices}){
 let snapshot=null,selected=null,generation=0,limit=4;
 let expiry;
 const prices=(row,history=false)=>pricePanel(row,snapshot?.prices??new Map(),stamp,history);
 function riskPanel(row,review=row.riskReview){
  const v=stockRiskView(row,review);
  const brief=describe(v.reasons);
  return h('div',{class:'risk-readout',dataset:{riskLevel:v.level}},
   h('div',{class:'risk-verdict'+(brief||v.level!=='unknown'?' warn':'')},h('strong',{},v.label),brief&&(v.expired?' · 上次记录 ':' · ')+brief),
   line('关键价位 · '+(describe(v.prices)||'待核实'),'small'),
   line('失效 · '+(describe(v.invalidation)||'条件待核实'),'small muted'),
   v.checkedAt&&line((v.at?'风险依据 '+stamp(v.at)+' · ':'')+'复核 '+stamp(v.checkedAt),'small muted'),
   v.missing.length>0&&h('details',{},h('summary',{},'待核实 '+v.missing.length+' 项'),line(describe(v.missing),'small muted')));
 }
 function expire(){
  clearTimeout(expiry);
  if(!snapshot||!active())return;
  const reviews=[...snapshot.monitors,...snapshot.pools.flatMap(p=>p.items.map(i=>i.riskReview))].filter(Boolean);
  const times=[snapshot.marketRisk?.expiresAt,...[...snapshot.prices.values()].map(q=>q.expiresAt),
   ...reviews.flatMap(r=>[r.expiresAt,...(Array.isArray(r.levels)?r.levels.map(v=>v?.expiresAt):[])])]
    .filter(t=>Number.isSafeInteger(t)&&t>Date.now());
  if(times.length)expiry=setTimeout(()=>{if(active()){renderDetail();onPrices();expire();}},Math.max(1,Math.min(...times)-Date.now()+1));
 }
 function card(item,label,review=item.riskReview){
  const watch=review?.poolId==='watch'&&item.selectedAt==null;
  const score=item.score==null?'评分待核实':item.score+' 分';
  return h('article',{class:'card pick-row',dataset:{code:item.code,signalId:item.signalId}},
   h('div',{class:'pool-head'},symbol(item),copyButton(item.code),watchButton(item.code)),
   prices(item),
   riskPanel(item,review),
   h('div',{class:'badges'},h('span',{class:'tag'},label),item.day,!watch&&h('strong',{class:'score'},score)),
   !watch&&line(describe(item.reasons)||'入选依据待核实','reason'),
   !watch&&line('观察入池 · '+stamp(item.selectedAt),'small muted'),
   !watch&&h('details',{},h('summary',{},'评分依据与数据时间'),
    line(describe(item.scoreBasis)||'评分依据待核实'),
    line('源端时间 · '+stamp(item.sourceAt)+'（北京时间）'),
    line('后台接收 · '+stamp(item.receivedAt),'small muted'),
    line('信号编号 '+item.signalId,'small muted'),
    ...(item.references||[]).map(ref=>line(ref.kind+' · '+stamp(ref.at)+' · '+ref.hash,'small muted'))));
 }
 function monitorRow(r){
  return {code:r.code,name:r.name,signalId:r.signalId,day:r.originDay||r.day,selectedAt:r.selectedAt,
   score:Number.isFinite(r.score)?r.score:null,entry:r.entry,scoreBasis:words(r.scoreBasis)?r.scoreBasis:[],
   reasons:r.originalReasons,risks:[],invalidation:r.invalidation,riskReview:r};
 }
 function watchCard(code,name,archiveCard){
  if(!snapshot)return null;
  const watch=snapshot.monitors.find(r=>r.poolId==='watch'&&r.code===code&&(!name||r.name===name));
  for(const pool of snapshot.pools){
   if(!hasRows(pool))continue;
   const row=pool.items.find(r=>r.code===code&&(!name||r.name===name));
   if(row){
    const el=card(row,pool.label);
    if(watch?.name===row.name&&watch.levels.some(v=>v?.basis==='watch'))
     el.append(h('div',{class:'small muted'},watch.label),riskPanel(monitorRow(watch)));
    return el;
   }
  }
  if(archiveCard)return archiveCard(watch);
  return watch?card(monitorRow(watch),watch.label):null;
 }
 function monitored(){
  const host=$('riskMonitors');
  const shown=new Set(snapshot?.pools.filter(hasRows).flatMap(p=>p.items.map(i=>i.signalId))??[]);
  const extra=(snapshot?.monitors??[]).filter(r=>r.poolId!=='watch'&&!shown.has(r.signalId));
  host.hidden=!extra.length;
  if(!extra.length){host.replaceChildren();return;}
  const critical=r=>r.blocked||r.level!=='unknown';
  const ordered=extra.sort((a,b)=>Number(critical(b))-Number(critical(a)));
  updateReadout(host,h('h2',{class:'card-title'},'原信号跟踪 · '+extra.length),
   h('div',{class:'selection-list'},ordered.slice(0,watchLimit).map(r=>h('div',{},card(monitorRow(r),r.label)))),
   ...(watchLimit<extra.length?[action('继续查看 · 剩余 '+(extra.length-watchLimit)+' 条',()=>{watchLimit+=8;monitored();})]:[]));
 }
 let watchLimit=4;
 function searchable(){
  const entries=new Map();
  for(const pool of snapshot?.pools||[]){
   if(!hasRows(pool)&&pool.status!=='retained')continue;
   for(const [i,row] of pool.items.entries()){
    if(entries.has(row.code))continue;
    const label=pool.label+(pool.status==='retained'?' · 留档':'');
    entries.set(row.code,{row,label,show(){
     if(!active()||!snapshot?.pools.includes(pool))return false;
     select(pool.id,i+1);
     const el=$('selectionDetail').querySelector('[data-code="'+row.code+'"]');
     el?.scrollIntoView({block:'center'});el?.querySelector('.copy')?.focus({preventScroll:true});
     return true;
    }});
   }
  }
  for(const r of snapshot?.monitors??[]){
   if(!entries.has(r.code))entries.set(r.code,{row:monitorRow(r),label:r.label,show(){
    if(!active()||!snapshot?.monitors.includes(r))return false;
    navigate('push');return true;
   }});
  }
  for(const q of snapshot?.prices.values()??[]){
   if(!entries.has(q.code))entries.set(q.code,{quoteOnly:true,row:{name:q.name,code:q.code},label:'无已核实命中'});
  }
  return entries;
 }
 function select(id,n=4){
  selected=id;limit=Math.max(4,n);
  navigate('home');render();
  const detail=$('selectionDetail');
  if(!detail.hidden)detail.focus({preventScroll:true});
 }
 function button(pool,shortcut=false){
  const size=hasRows(pool)||['complete','retained'].includes(pool.status)?resultLabel(pool):'';
  const label=shortcut&&pool.id==='auction'?'竞价共振':pool.label;
  return action([h('span',{},label),size&&h('strong',{},size)],()=>select(pool.id),'selection-choice',{
   dataset:{selectionPool:pool.id},'aria-controls':'selectionDetail',
   'aria-pressed':String(selected===pool.id),'aria-label':label+' · '+resultLabel(pool)});
 }
 function cards(items,label){
  return h('div',{class:'selection-list'},items.map(r=>card(r,label)));
 }
 function planNodes(){
  const p=snapshot.plans;
  if(p.issue)return [line(p.issue,'muted')];
  return [line('生成 '+p.day+' · 适用 '+p.applyDate+' · 收盘观察','small muted'),
   ...(words(p.missing)&&p.missing.length?[line(describe(p.missing),'small warn')]:[]),
   ...[['main','主推'],['relay','高风险接力']].map(([key,label])=>
    h('section',{dataset:{plan:key}},
     h('h3',{class:key==='relay'?'warn':''},label),
     p[key].length?cards(p[key],label):line('本次计划未列股票','muted')))];
 }
 function poolNodes(pool){
  const nodes=[];
  if(pool.missing.length)nodes.push(line(describe(pool.missing),'small warn'));
  if(pool.items.length){
   nodes.push(cards(pool.items.slice(0,limit),pool.label));
   if(limit<pool.items.length)nodes.push(action('继续查看 · 剩余 '+(pool.items.length-limit)+' 只',()=>{
    limit+=12;renderDetail();
   },'text-btn more-results'));
  }
  return nodes;
 }
 function renderDetail(){
  const host=$('selectionDetail'),plan=selected==='plan';
  const pool=snapshot?.pools.find(p=>p.id===selected);
  $('selectionPlan').setAttribute('aria-pressed',String(plan));
  if(!snapshot||!plan&&!pool){host.replaceChildren();host.hidden=true;return;}
  const title=plan?'次日计划':pool.label+' · '+resultLabel(pool);
  const extra=plan?'':pool.status==='partial'?'（部分完成）':
    pool.status==='retained'?' · '+(pool.day||snapshot.day):'';
  const close=action('收起',()=>{
   selected='';render();$('allPools').focus({preventScroll:true});
  });
  host.hidden=false;
  updateReadout(host,h('div',{class:'pool-head'},h('h2',{class:'card-title'},title+extra),close),
   ...(plan?planNodes():poolNodes(pool)));
 }
 function review(){
  const host=$('selectionReview'),rows=snapshot?.followUp;
  host.hidden=!rows?.length;
  if(host.hidden){host.replaceChildren();return;}
  const states={observed:'再次出现',absent:'本次完整名单中未见',unknown:'后续信号待核实'};
  const cards=rows.slice(0,reviewLimit).map(row=>{
   const r=row.comparison;
   const result=r?r.before.toFixed(2)+' → '+r.close.toFixed(2)+' · '+(r.changePct>0?'+':'')+r.changePct+'%':'缺可比收盘价';
   return h('div',{class:'pick-row'},h('div',{class:'pool-head'},symbol(row),copyButton(row.code)),
    line(describe(row.labels)+' · '+states[row.state]),line(result,'muted'),
    line('首次入池 '+stamp(row.selectedAt)+' · '+(row.entry?.price?row.entry.price+' 元':'价格待核实')+
     (Number.isFinite(row.sinceEntryPct)?' · 至次日收盘 '+row.sinceEntryPct+'%':'')),
    Array.isArray(row.reasons)&&line(describe(row.reasons),'small muted'),
    ...(row.newRisks.length?[line(describe(row.newRisks),'warn')]:[]));
  });
  if(reviewLimit<rows.length)cards.push(action('继续查看 · 剩余 '+(rows.length-reviewLimit)+' 条',()=>{
   reviewLimit+=12;review();
  }));
  updateReadout(host,h('h2',{class:'card-title'},'原池观察变化'),
    line(rows[0].day+' → '+snapshot.day+' · 未复权收盘变化，仅供回看','small muted'),...cards);
 }
 let reviewLimit=4;
 function render(){
  const groups=$('selectionGroups'),shortcuts=$('selectionShortcuts');
  $('selectionPlan').disabled=!snapshot;
  if(!snapshot){
   groups.replaceChildren(line('选股池名单待重新核对。','muted'));shortcuts.replaceChildren();
   $('selectionStatus').textContent='选股结果暂时无法核实，请刷新。';
   $('selectionStatus').title='';
   $('selectionDay').textContent='待核实';
   $('allPools').textContent='全部 22 池 ›';
  }else{
   const {pools,day,completedAt,status}=snapshot;
   const note=day+' · '+stateNames[status];
   const listed=pools.filter(hasRows).length;
   const history=pools.some(p=>p.status==='retained'&&p.items.length);
   $('allPools').textContent='全部 22 池'+(listed?' · '+listed+' 池有记录':history?' · 有留档':'')+' ›';
   $('selectionDay').textContent=note;
   $('selectionStatus').textContent=note+(completedAt?' · '+stamp(completedAt).slice(-8):'');
   $('selectionStatus').title=completedAt?'计算完成于 '+stamp(completedAt)+'（北京时间）':'未取得完成时间';
   const ordered=quick.map(id=>pools.find(p=>p.id===id));
   updateReadout(shortcuts,...ordered.map(p=>button(p,true)));
   const sections=Array.from(groupButtons(pools),([name,group])=>h('section',{},
    h('h2',{class:'selection-group-title'},name),h('div',{class:'selection-choices'},group.map(p=>button(p)))));
   updateReadout(groups,...sections);
  }
  renderDetail();
 }
 async function read(){
  if(!active())return;
  const request=++generation;
  try{
   const result=await api('/api/selection/pools');
   if(!active()||request!==generation)return;
   const next=checkedPools(result);
   if(!snapshot||next.day!==snapshot.day){selected=null;limit=4;}
   snapshot=next;
   if(selected===null&&next.active)selected=next.pools.find(hasRows)?.id??null;
  }catch{
   if(!active()||request!==generation)return;
   snapshot=null;
  }
  render();review();onPrices();expire();
 }
 return {read,prices,riskPanel,watchCard,monitored,searchable,view:()=>snapshot,showPlan:()=>select('plan')};
}
