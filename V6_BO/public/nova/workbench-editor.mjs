import {h} from './ui.js';
import {CARD_DEFINITIONS,defaultLayout,changeLayout,readLayout,saveLayout,validateLayout,LAYOUT_KEY} from './workbench-layout.mjs';

// Renderers are injected, never loaded from layout URLs or user scripts.
// DOM moves preserve open disclosures, focus and each card's local state.
export function createWorkbenchEditor({host,renderCard,signal,notify=()=>{},layoutProfile='b',storage,storageKey,defaultLayoutFactory}){
 const profile=['a','b','c'].includes(layoutProfile)?layoutProfile:'b',key=storageKey||LAYOUT_KEY+':'+profile;
 const defaults=()=>validateLayout(defaultLayoutFactory?.())||defaultLayout(profile);
 let layout=defaults(),editing=false,dirty=false,gesture=null,localDraft=false,priorityId=null,stopped=false;
 const nodes=new Map(),definitions=new Map(CARD_DEFINITIONS.map(d=>[d.id,d]));
 const live=()=>!stopped&&!signal?.aborted;
 try{storage=storage??globalThis.localStorage;const saved=readLayout(storage.getItem(key));if(saved){layout=saved;localDraft=true;}}catch{notify('浏览器未允许读取布局；使用默认布局。');}
 function restoreFocus(id,action){queueMicrotask(()=>{if(live())nodes.get(id)?.querySelector(`[data-action="${action}"]`)?.focus();});}
 function apply(action){
  if(!live())return false;const next=action?.type==='reset'?defaults():changeLayout(layout,action);if(!next)return false;
  layout=next;dirty=true;paint();return true;
 }
 function tools(id){
  const def=definitions.get(id),index=layout.cards.findIndex(c=>c.id===id);
  const act=(label,name,fn,attrs={})=>h('button',{type:'button','data-action':name,'aria-label':def.label+' · '+label,onClick:fn,...attrs},label);
  const size=h('select',{'aria-label':def.label+'尺寸','data-action':'size',onChange:e=>{const [w,height]=e.target.value.split(':').map(Number);apply({type:'resize',id,w,h:height});restoreFocus(id,'size');}},
   [[4,1,'紧凑'],[6,1,'半宽'],[8,1,'宽幅'],[8,2,'宽幅加高'],[12,1,'整行'],[12,2,'整行加高']].map(([w,height,label])=>
    h('option',{value:w+':'+height},label)));
  const c=layout.cards[index];size.value=c.w+':'+c.h;
  if(![...size.options].some(o=>o.value===size.value)){size.append(h('option',{value:c.w+':'+c.h},'自定义尺寸'));size.value=c.w+':'+c.h;}
  const drag=act('拖动排序','drag',()=>{}, {class:'drag-handle','aria-describedby':'layout-help'});
  drag.addEventListener('pointerdown',e=>begin(e,id,'move'));
  const resize=act('拖动调尺寸','resize',()=>{}, {class:'resize-handle','aria-describedby':'layout-help'});
  resize.addEventListener('pointerdown',e=>begin(e,id,'resize'));
  return h('div',{class:'editor-tools'},drag,
   act('上移','up',()=>{if(apply({type:'move',id,to:index-1}))restoreFocus(id,'up');},{disabled:index===0}),
   act('下移','down',()=>{if(apply({type:'move',id,to:index+1}))restoreFocus(id,'down');},{disabled:index===layout.cards.length-1}),size,resize,
   act('重建卡片','regenerate',()=>{if(rebuild(id)){notify('已从原组件定义重建 '+def.label+'；业务数据与其他卡片未改动。');restoreFocus(id,'regenerate');}}),
   !def.required?act('替换','replace',()=>openCatalog(id)):null,
   !def.required?act('移除','remove',()=>{apply({type:'remove',id});notify(def.label+'已移除，可从卡片库恢复。');host.querySelector('[data-action=drag]')?.focus();}):h('span',{class:'help-text'},'风险卡固定保留'));
 }
 function build(id){
  const def=definitions.get(id),node=renderCard(def);node.dataset.cardId=id;
  const slot=h('div',{class:'editor-slot'});node.append(slot);nodes.set(id,node);return node;
 }
 function paint(){
  if(!live())return;
  const ordered=priorityId?[...layout.cards.filter(c=>c.id===priorityId),...layout.cards.filter(c=>c.id!==priorityId)]:layout.cards;
  const visible=new Set(layout.cards.map(c=>c.id));
  for(const [id,node] of nodes)if(!visible.has(id))node.remove();
  for(const c of ordered){
   const node=nodes.get(c.id)||build(c.id);node.dataset.w=c.w;node.dataset.h=c.h;
   if(!node.isConnected)host.append(node);
   const slot=node.querySelector('.editor-slot');slot.replaceChildren(...(editing?[tools(c.id)]:[]));slot.hidden=!editing;
  }
  // Reorder only the nodes whose position changed. No full renderer reset.
  for(const [i,c]of ordered.entries()){const node=nodes.get(c.id),before=host.children[i];if(before!==node){if(host.moveBefore&&node.isConnected)host.moveBefore(node,before||null);else host.insertBefore(node,before||null);}}
  host.dispatchEvent(new CustomEvent('layoutchange',{detail:{dirty,editing}}));
 }
 function dispose(node){try{node.dispose?.();}catch{notify('卡片清理未完成；其他展示组件继续清理。');}}
 function rebuild(id){
  const old=nodes.get(id);if(!live()||!old||!layout.cards.some(c=>c.id===id))return false;
  let next;
  try{next=renderCard(definitions.get(id));if(!next||next.nodeType!==1||next===host||next.contains(host)||next!==old&&next.isConnected)throw Error('Invalid card renderer');}
  catch{notify('卡片重建失败，保留原组件及输入；请稍后重试。');return false;}
  if(next===old)return true;
  next.dataset.cardId=id;next.dataset.w=old.dataset.w;next.dataset.h=old.dataset.h;
  next.append(h('div',{class:'editor-slot'}));old.replaceWith(next);nodes.set(id,next);dispose(old);paint();return true;
 }
 let catalog=null;
 function openCatalog(replaceId=null){
  if(!live())return;const previous=document.activeElement;let selected=null;
  catalog?.remove();const title=replaceId?'替换卡片':'卡片库';
  const close=()=>{const current=catalog;if(current){current.close();current.remove();if(catalog===current)catalog=null;}};
  const items=CARD_DEFINITIONS.filter(d=>!layout.cards.some(c=>c.id===d.id));
  catalog=h('dialog',{class:'dialog','aria-label':title},h('header',{},h('h2',{},title),h('button',{type:'button',onClick:close,'aria-label':'关闭卡片库'},'关闭')),
   h('p',{class:'help-text'},'每类卡片独立维护，布局只保存组件身份与尺寸。'),
   items.length?items.map(def=>h('div',{class:'catalog-row'},h('div',{},h('strong',{},def.label),h('p',{},def.kind)),h('button',{type:'button',onClick:()=>{if(apply(replaceId?{type:'replace',id:replaceId,with:def.id}:{type:'add',id:def.id})){selected=def.id;close();notify('已'+(replaceId?'替换':'添加')+def.label);}}},replaceId?'替换为此卡片':'添加卡片'))):h('p',{},'全部卡片已在工作台。可先移除非风险卡，再添加或替换。'));
  const current=catalog;document.body.append(current);current.addEventListener('close',()=>{current.remove();if(catalog===current)catalog=null;queueMicrotask(()=>{if(!live())return;const card=nodes.get(selected),target=card?.querySelector('[data-action=replace]')||card?.querySelector('button,input,select,a[href],summary')||card||previous;if(target?.isConnected){if(target===card&&!target.hasAttribute('tabindex'))target.tabIndex=-1;target.focus();}});},{once:true});current.showModal();
 }
 function begin(e,id,type){
  if(!editing||!live()||e.button!==0)return;e.preventDefault();finish(false);
  const node=nodes.get(id),rect=node.getBoundingClientRect();
  const ghost=h('div',{class:'drag-ghost'},(type==='move'?'移动 · ':'调整尺寸 · ')+definitions.get(id).label);document.body.append(ghost);
  gesture={id,type,startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,ghost,target:null,rect};
  move(e);node.classList.add('dragging');
 }
 function move(e){
  if(!gesture)return;const g=gesture;g.x=e.clientX;g.y=e.clientY;
  g.ghost.style.left=Math.min(Math.max(0,e.clientX+10),Math.max(0,innerWidth-180))+'px';g.ghost.style.top=Math.max(0,e.clientY-24)+'px';
  if(g.type==='move'){
   const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-card-id]');
   for(const node of nodes.values())node.classList.remove('drop-target');
   g.target=target&&host.contains(target)&&target.dataset.cardId!==g.id?target.dataset.cardId:null;
   if(g.target)nodes.get(g.target).classList.add('drop-target');
   if(e.clientY>innerHeight-70)window.scrollBy(0,18);else if(e.clientY<70)window.scrollBy(0,-18);
  }else{
   const base=layout.cards.find(c=>c.id===g.id),unit=host.clientWidth/12;
   g.w=[4,6,8,12].reduce((a,b)=>Math.abs(b-(base.w+(g.x-g.startX)/unit))<Math.abs(a-(base.w+(g.x-g.startX)/unit))?b:a,4);
   g.h=g.y-g.startY>50?2:g.y-g.startY< -50?1:base.h;g.ghost.textContent=`${definitions.get(g.id).label} · ${g.w}/12宽 · ${g.h===2?'加高':'标准'}`;
  }
 }
 function finish(commit){
  const g=gesture;if(!g)return;gesture=null;g.ghost.remove();for(const node of nodes.values())node.classList.remove('dragging','drop-target');
  if(commit&&live()){
   if(g.type==='move'&&g.target){apply({type:'move',id:g.id,to:layout.cards.findIndex(c=>c.id===g.target)});notify('卡片顺序已更新，记得保存布局。');}
   if(g.type==='resize'&&g.w){apply({type:'resize',id:g.id,w:g.w,h:g.h});notify('尺寸已更新，手机始终保持单列。');}
  }
 }
 const up=()=>finish(true),cancel=()=>finish(false),escape=e=>{if(e.key==='Escape')cancel();};
 window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',cancel);window.addEventListener('keydown',escape);
 const stop=()=>{if(stopped)return;stopped=true;cancel();for(const node of nodes.values())dispose(node);catalog?.remove();window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',cancel);window.removeEventListener('keydown',escape);};signal?.addEventListener('abort',stop,{once:true});
 if(signal?.aborted)stop();else paint();
 return {get layout(){return structuredClone(layout);},get dirty(){return dirty;},get editing(){return editing;},get localDraft(){return localDraft;},setEditing(v){if(!live())return false;cancel();editing=!!v;paint();return true;},add:()=>openCatalog(),apply,rebuild,
 setPriority(id){const next=definitions.has(id)?id:null;if(!live()||next===priorityId)return;priorityId=next;paint();},
 acceptLayout(value){const next=validateLayout(value);if(!live()||!next)return false;cancel();layout=next;dirty=false;localDraft=false;saveLayout(storage,layout,key);paint();return true;},
 markSaved(value){const safe=validateLayout(value);if(!live()||!safe||JSON.stringify(safe)!==JSON.stringify(layout))return false;dirty=false;localDraft=false;saveLayout(storage,layout,key);host.dispatchEvent(new CustomEvent('layoutchange',{detail:{dirty,editing}}));return true;},
 save(){if(!live())return {ok:false,reason:'工作台已停止，未保存布局。'};const r=saveLayout(storage,layout,key);if(r.ok){dirty=false;localDraft=true;paint();notify('布局已保存到此浏览器；不改变账户或其他设备。');}else notify(r.reason);return r;},
 restore(){if(!live())return;layout=defaults();dirty=true;paint();notify('已恢复默认布局，点击保存后覆盖本机旧布局。');},stop};
}
