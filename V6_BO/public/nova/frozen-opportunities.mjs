import {h,dateTime,format} from './ui.js';
import {PRODUCER_LABELS,readProducerReview,currentStates} from './producer-review-readout.mjs';

const id=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const code=value=>typeof value==='string'&&/^\d{6}$/.test(value);
const stamp=t=>Number.isSafeInteger(t)&&t>0&&t<=8e15;
const dayOf=t=>new Date(t+28800000).toISOString().slice(0,10);
const text=value=>typeof value==='string'?value.trim():'';

// Join identities only. A research publication never adds a decision, a
// live signal or a return to the central sample. Keep prior versions visible.
export function frozenOpportunities(data,counts){
 if(!stamp(data?.asOf)||!/^\d{4}-\d\d-\d\d$/.test(data.day)||data.day>dayOf(data.asOf))return null;
 const groups=new Map(),producerData=readProducerReview(data.producerReview);
 const add=(row,source)=>{
  let group=groups.get(row.code);
  if(!group){
   group={code:row.code,names:[],central:false,records:[]};
   groups.set(row.code,group);
  }
  if(text(row.name)&&!group.names.includes(text(row.name)))group.names.push(text(row.name));
  group.central ||= source.central;
  group.records.push({...source,price:Number.isFinite(row.price)&&row.price>0?row.price:null,source:text(row.source)});
 };
 const selected=Array.isArray(data.rows)?data.rows.filter(row=>row?.role==='selected'):[];
 const centralKnown=Number.isSafeInteger(counts?.selected)&&counts.selected===selected.length&&
  new Set(selected.map(row=>row.code)).size===selected.length&&new Set(selected.map(row=>row.decisionId)).size===selected.length&&
  selected.every(r=>code(r.code)&&id(r.decisionId)&&id(r.freezeHash)&&stamp(r.at)&&r.at<=data.asOf&&dayOf(r.at)===data.day);
 if(centralKnown)for(const row of selected){
  const labels=Array.isArray(row.strategies)?row.strategies.map(s=>text(s?.label)||text(s?.id)).filter(Boolean):[];
  add(row,{central:true,at:row.at,title:'正式入选',status:labels.join('、')||'原策略名称待核',
   identity:row.decisionId,hash:row.freezeHash});
 }
 const hashes=new Set(producerData?.sourceHashes),seen=new Set(),byProducer=new Map();
 let excluded=producerData?.omitted||0;
 for(const row of producerData?.rows||[]){
  if(!code(row.code)||row.sourceDay!==data.day||!hashes.has(row.firstFreezeHash)||!stamp(row.firstCapturedAt)||
     !stamp(row.firstRecordedAt)||row.firstCapturedAt>row.firstRecordedAt||row.firstRecordedAt>data.asOf||
     dayOf(row.firstCapturedAt)<data.day||seen.has(row.signalId)){
   excluded++;continue;
  }
  seen.add(row.signalId);
  byProducer.set(row.producer,(byProducer.get(row.producer)||0)+1);
  const valid=Object.hasOwn(currentStates,row.currentStatus)&&
   (row.currentStatus!=='selected'||row.canObserve===true&&row.status==='selected');
  add(row,{central:false,at:row.firstCapturedAt,title:PRODUCER_LABELS[row.producer],
   status:valid?currentStates[row.currentStatus]:'发布状态待核',identity:row.signalId,hash:row.firstFreezeHash});
 }
 const sources=(producerData?.producers||[]).map(({id,label,counts:c})=>{
  const visible=byProducer.get(id)||0;
  const known=c?.status==='observed-publications'&&c.publications>0;
  const state=known&&visible===c.uniqueSignalVersions?'matched':c?.status==='unobserved'&&
   c.publications===0&&c.uniqueSignalVersions===0&&!visible?'unobserved':'partial';
  return {label,state,visible,expected:known?c.uniqueSignalVersions:null};
 });
 const rows=[...groups.values()];
 return {day:data.day,rows,selected:centralKnown?selected.length:null,sources,excluded,
  publicationVersions:producerData?.status==='recorded'?seen.size:null,
  shared:rows.filter(g=>g.central&&g.records.length>1).length};
}

export function createFrozenOpportunities(ctx,filterByCode){
 const title=h('summary',{}),coverage=h('div',{}),status=h('p',{role:'status'}),list=h('div',{class:'fy-producer-rows'});
 const query=h('input',{type:'search','aria-label':'查找同股来源',placeholder:'代码、名称或策略',style:'width:100%;min-width:0;max-width:100%'});
 const more=h('button',{type:'button',class:'fy-button quiet'},'显示更多股票');
 const node=h('details',{class:'fy-details','data-frozen-opportunities':true,style:'min-width:0;overflow-wrap:anywhere'},
  title,coverage,query,status,list,more);
 let input=null,model=null,limit=12;
 const live=()=>ctx.role==='edit'&&!ctx.signal?.aborted;
 function clear(){
  input=model=null;node.hidden=true;node.open=false;query.value='';
  coverage.replaceChildren();list.replaceChildren();status.textContent=title.textContent='';
 }
 function draw(){
  if(!live()||!model){clear();return;}
  if(!node.open)return;
  const term=query.value.trim().toLowerCase();
  const matches=model.rows.filter(g=>[g.code,...g.names,...g.records.flatMap(r=>[r.title,r.status])].some(v=>v.toLowerCase().includes(term)));
  status.textContent='可核对 '+matches.length+' 只 · 显示 '+Math.min(matches.length,limit)+' 只';
  more.hidden=matches.length<=limit;
  const generation=model;
  list.replaceChildren(...matches.slice(0,limit).map(group=>{
   const select=h('button',{type:'button',class:'fy-button quiet',onClick:()=>{
    if(live()&&model===generation&&node.isConnected)filterByCode(group.code);
   }},'查看同股回验');
   const detail=h('details',{},h('summary',{},'查阅原始身份与冻结凭据'));
   detail.addEventListener('toggle',()=>{
    if(!live()||!detail.open||model!==generation)return;
    for(const r of group.records)detail.append(h('p',{},r.title+' · '+(r.central?'决策 ':'信号 ')+r.identity+' · 冻结 '+r.hash));
   },{once:true});
   return h('article',{class:'fy-producer-row','data-frozen-code':group.code},
    h('header',{},h('strong',{},group.code+' '+group.names.join(' / ')),select),
    group.records.map(r=>h('p',{},h('strong',{},r.title),' · '+r.status+' · '+dateTime(r.at)+' · '+
     (r.price===null?'记录价未知':format(r.price)+' 元')+' · '+(r.source||'来源待核'))),detail);
  }));
 }
 query.addEventListener('input',()=>{limit=12;draw();});
 more.addEventListener('click',()=>{limit+=12;draw();});
 node.addEventListener('toggle',draw);
 ctx.signal?.addEventListener('abort',clear,{once:true});
 return {node,update(data,counts){
  if(!data||!live()){clear();return;}
  if(data===input)return;
  model=frozenOpportunities(data,counts);
  if(!model){clear();return;}
  input=data;limit=12;query.value='';node.hidden=false;list.replaceChildren();
  title.textContent='同股来源对账 · '+model.day+' · 可查 '+model.rows.length+' 只';
  const matched=model.sources.filter(p=>p.state==='matched').length;
  coverage.replaceChildren(h('p',{},'首次正式入选 '+(model.selected===null?'未知':model.selected+' 只')+
   ' · 同日研究版本 '+(model.publicationVersions===null?'未知':model.publicationVersions+' 条')+
   (model.selected!==null&&model.publicationVersions!==null?' · 两侧均有记录 '+model.shared+' 只':'')),
   h('p',{class:'fy-muted'},'按原日期和代码归集。研究记录含撤回及旧版，不增加正式入选数。'),
   h('details',{},h('summary',{},'研究版本数相符 '+matched+' / '+Object.keys(PRODUCER_LABELS).length+' 类'),
    model.sources.map(p=>h('p',{},p.label+' · '+(p.state==='unobserved'?'无发布档案':
     '同日可查 '+p.visible+' / '+(p.expected??'未知')+' 条'+(p.state==='partial'?' · 待核':'')))),
    model.excluded?h('p',{},model.excluded+' 条跨日、重复或依据不足，未并入同日记录。'):null));
  draw();
 }};
}
