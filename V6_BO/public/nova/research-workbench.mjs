import {h,button} from './ui.js';
import {createWorkbenchEditor} from './workbench-editor.mjs';
import {createWorkbenchSync} from './workbench-sync.mjs';

export const terminalDefaultLayout=()=>({version:1,cards:[
 {id:'opportunity',w:8,h:1},{id:'risk',w:4,h:1},{id:'market',w:6,h:1},{id:'sector',w:6,h:1},
 {id:'resonance',w:12,h:1},{id:'chart',w:8,h:2},{id:'delivery',w:4,h:1},
 {id:'performance',w:8,h:1},{id:'health',w:4,h:1}
]});

// The registry receives mounted, original business readouts. Rebuilding a card
// changes its presentation container while keeping each original consumer and
// disclosure alive exactly once. A layout cannot load executable URLs.
export function createResearchWorkbench(ctx,slots){
 const host=h('div',{class:'fy-live-workbench-grid','data-live-workbench':true}),message=h('p',{role:'status',class:'fy-layout-status'});
 const help=h('p',{id:'layout-help',class:'fy-muted',hidden:true},'使用拖动手柄或上移/下移排序，用尺寸菜单或手柄调整。手机保持单列。有效正式计划优先显示，保存的研究顺序仍保留；不改变数据、策略或后台运行。');
 const editing=button('编辑布局',()=>{editor.setEditing(!editor.editing);editing.textContent=editor.editing?'完成布局':'编辑布局';editing.setAttribute('aria-pressed',String(editor.editing));help.hidden=!editor.editing;},'quiet');
 editing.setAttribute('aria-pressed','false');
 const add=button('卡片库',()=>editor.add(),'quiet');
 const local=button('保存本机草稿',()=>{editor.save();paintSync(sync.state);},'quiet');
 const save=button('同步布局到其他设备',()=>{void sync.save();},'primary');save.disabled=true;
 const reload=button('读取云端布局',()=>{
  if((editor.dirty||editor.localDraft)&&!window.confirm('读取云端布局将替换当前本机布局草稿，继续？'))return;
  void sync.read({apply:true,force:true});
 },'quiet');reload.disabled=true;
 const reset=button('恢复默认布局',()=>{if(window.confirm('恢复默认卡片顺序和尺寸？保存前不会更改云端布局。'))editor.restore();},'quiet');
 const settings=h('details',{class:'fy-workbench-settings'},h('summary',{},'调整工作台布局'),
  h('div',{class:'fy-workbench-toolbar',role:'group','aria-label':'工作台布局'},editing,add,local,save,reload,reset),message,help);
 const node=h('section',{class:'fy-research-workbench','aria-label':'绯曜研究终端工作台'},settings,host);
 const editor=createWorkbenchEditor({host,signal:ctx.signal,notify:ctx.notify,layoutProfile:'b',storageKey:'fayo-live-research-workbench-v1',defaultLayoutFactory:terminalDefaultLayout,
  renderCard:def=>h('article',{class:'fy-live-work-card','data-fy-card-kind':def.kind,'aria-label':def.label},...(slots[def.id]||[
   h('h2',{},def.label),h('p',{},'本模块原始读出尚未提供。'),button('查看原工作区',()=>ctx.navigate('lab','strategies'),'quiet')]))});
 // Original accepted plans temporarily lead the reading order. This never
 // rewrites the saved research layout or recomputes a business decision.
 const decision=slots.resonance?.[0];
 const prioritize=()=>{if(ctx.signal?.aborted)return;const plans=decision?.dataset.hasPlans==='true';editor.setPriority(plans?'resonance':null);host.dataset.formalPriority=String(plans);};
 const priorityObserver=decision&&typeof globalThis.MutationObserver==='function'?new MutationObserver(prioritize):null;
 priorityObserver?.observe(decision,{attributes:true,attributeFilter:['data-has-plans']});
 ctx.signal?.addEventListener('abort',()=>priorityObserver?.disconnect(),{once:true});prioritize();
 const labels={loading:'正在核对云端布局…',unsupported:'当前服务尚不支持云端布局；本机草稿可用，未宣称跨端同步。',
  readonly:'当前身份可调整本机布局；云端保存需要原编辑权限。',unconfigured:'云端尚未配置工作台布局；可显式同步当前布局。',
  synced:'云端布局已读回核对。',draft:'本机布局尚有未同步修改。',saving:'正在保存并读回核对云端布局…',
  conflict:'云端版本或保存结果有变化，当前布局保留；请读取云端后重新编辑。',error:'云端布局暂不可核对，本机布局仍保留。'};
 function paintSync(value){
  message.textContent=(labels[value.status]||'布局状态待核验')+(value.revision!==null?' · 配置版本 '+value.revision:'')+(value.error?' · '+value.error:'');
  save.disabled=!value.supported||!value.writable||['loading','saving','conflict','error','readonly'].includes(value.status);
  reload.disabled=!value.supported||value.status==='saving';local.disabled=value.status==='saving';
 }
 const sync=createWorkbenchSync({api:ctx.api,role:()=>ctx.role,signal:ctx.signal,getLayout:()=>editor.layout,
  applyLayout:value=>editor.acceptLayout(value),markSaved:value=>editor.markSaved(value),
  hasDraft:()=>editor.dirty||editor.editing||editor.localDraft,onChange:paintSync,
  onError:()=>ctx.notify?.('布局反馈暂未更新，原保存回执保持。','error')});
 host.addEventListener('layoutchange',()=>{if(editor.dirty)message.textContent='本机布局已修改，尚未同步；后台业务继续独立运行。';});
 const page=globalThis.document;
 const visible=()=>page?.visibilityState==='visible';
 const readVisible=()=>{if(visible())void sync.read({initial:sync.state.status==='loading'});};
 ctx.onConfigChange?.(readVisible);
 if(ctx.role==='edit'){
  page?.addEventListener?.('visibilitychange',readVisible);
  ctx.signal?.addEventListener('abort',()=>page?.removeEventListener?.('visibilitychange',readVisible),{once:true});
  readVisible();
 }else void sync.read();
 return {node,editor,sync};
}
