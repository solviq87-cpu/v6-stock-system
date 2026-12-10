import {h,updateReadout} from '/nova/ui.js';
import {cardSurface,evidenceFacts} from '/nova/card-system.mjs';
import {createWorkbenchEditor} from '/nova/workbench-editor.mjs';
import {createWorkbenchContext} from '/nova/workbench-context.mjs';
import {renderers} from './cards/index.mjs';
const params=new URLSearchParams(location.search),direction=['a','b','c'].includes(params.get('direction'))?params.get('direction'):'b';
let theme=['light','dark'].includes(params.get('theme'))?params.get('theme'):matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
document.body.dataset.direction=direction;document.body.dataset.theme=theme;
const controller=new AbortController(),context=createWorkbenchContext({signal:controller.signal}),details=new Set();
const names={a:['绯曜晨报','让市场信息，回到清晰的阅读顺序。','摘要先行 / 纸面阅读'],b:['绯曜研究终端','看见机会，也看见它背后的证据。','并列比较 / 证据分层'],c:['绯曜专业交易台','更短的检索路径，更完整的决策上下文。','高密观察 / 快速检索']};
function icon(kind){const paths={market:'M3 16l5-5 4 3 6-9M14 5h4v4',spark:'M11 2l-2 7H3l8 11 2-8h6z',chart:'M4 3v16h16M8 13V8m5 8V5m5 7V8',shield:'M11 2l8 3v6c0 5-8 9-8 9s-8-4-8-9V5z',bell:'M5 15h12l-2-3V8a4 4 0 0 0-8 0v4zM9 18h4',settings:'M5 5h12v12H5zM8 8h6v6H8z'};const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 22 22');svg.setAttribute('class','icon');svg.setAttribute('aria-hidden','true');const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',paths[kind]||paths.chart);svg.append(p);return svg;}
let toastTimer;const toast=h('div',{class:'toast',role:'status',hidden:true});
function notify(text){toast.textContent=text;toast.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.hidden=true,4500);}
const labelScope=()=>context.value?context.value.market+' '+context.value.code+' · '+(context.value.from||'不限起点')+' → '+(context.value.to||'不限终点'):'全局证券尚未选择';
function openProof(def){
 const close=()=>dialog.close();const selected=context.value;
 const dialog=h('dialog',{class:'dialog','aria-label':def.label+'详情'},h('header',{},h('h2',{},def.label+' · 数据依据'),h('button',{type:'button',onClick:close,'aria-label':'关闭详情'},'关闭')),
  h('div',{class:'proof'},evidenceFacts([['证券范围',labelScope()],['数据状态','未连接原业务接口'],['数据时点','未提供'],['数据口径','沿用原业务reader，不重新计算']])),
  h('p',{class:'help-text'},'此处是设计预览。行情、资金、策略、风险、通知与复盘必须来自各自的原始证据，不借用其他卡片的时间或结论。'),
  h('p',{class:'help-text'},selected?'统一选择只改变阅读上下文，未产生任何交易或推送。':'选择证券后，工作台卡片同步切换阅读上下文。'),
  selected?h('section',{class:'journey'},h('h3',{},'逐股追溯'),
   ...[['为什么选中','未取得该证券的原始正式入选记录。'],['为什么未选中','汇总排除数量不能证明本股原因，等待原逐股扫描证据。'],['为什么没有推送','未取得对应信号身份的原发送/拒绝/未知回执。'],['为什么退出观察','未取得原观察生命周期与退出依据。']].map(([title,reason])=>h('div',{class:'line-row'},h('div',{},h('strong',{},title),h('p',{class:'help-text'},reason)),h('small',{},'未提供')))):null);
 document.body.append(dialog);details.add(dialog);dialog.addEventListener('close',()=>{details.delete(dialog);dialog.remove();},{once:true});dialog.showModal();
}
const board=h('div',{class:'board','aria-label':'可组合研究卡片'}),layoutStatus=h('span',{class:'layout-status'}),selectionStatus=h('p',{class:'selection-status'},labelScope());
function renderCard(def){
 const body=h('div',{class:'card-body'}),selection=h('span',{class:'card-selection'});
 const node=cardSurface(def.kind,{class:'work-card','aria-label':def.label},
  h('header',{class:'card-head'},icon(def.id==='risk'?'shield':def.id==='delivery'?'bell':'chart'),h('h2',{},def.label),h('span',{class:'kicker'},'FAYO / '+def.kind.toUpperCase())),
  selection,body,h('footer',{class:'card-foot'},h('span',{},def.id==='health'?'页面状态 / 非生产健康':'原时点未提供'),h('button',{type:'button',class:'quiet',onClick:()=>openProof(def)},'查看依据 ↗')));
 function paint(){updateReadout(body,renderers[def.id](context.value));selection.textContent=labelScope();node.dataset.security=context.value?context.value.market+':'+context.value.code:'';node.dataset.contextRevision=context.revision;}
 node.dispose=context.subscribe(paint);paint();return node;
}
const links=[['市场与决策','market','market'],['机会与策略','spark','resonance'],['个股研究','chart','chart'],['风险与复盘','shield','risk'],['通知与运行','bell','delivery']];
const navItems=()=>links.map(([name,key,id],i)=>h('a',{href:'#card-'+id,'aria-current':i===0?'page':null,onClick:()=>{const target=board.querySelector(`[data-card-id="${id}"]`);if(target){target.scrollIntoView({behavior:'auto',block:'start'});target.setAttribute('tabindex','-1');target.focus({preventScroll:true});}else notify('此卡片已移除，可从卡片库添加。');}},icon(key),h('span',{},name)));
const themeButton=h('button',{type:'button',class:'theme-label',onClick:()=>{theme=theme==='light'?'dark':'light';document.body.dataset.theme=theme;themeButton.textContent=theme==='light'?'切换深色':'切换浅色';const url=new URL(location.href);url.searchParams.set('theme',theme);history.replaceState(null,'',url);for(const link of document.querySelectorAll('.direction-tabs a')){const next=new URL(link.href);next.searchParams.set('theme',theme);link.href=next.href;}}},theme==='light'?'切换深色':'切换浅色');
const editButton=h('button',{type:'button','aria-pressed':'false',onClick:()=>{editor.setEditing(!editor.editing);editButton.setAttribute('aria-pressed',String(editor.editing));editButton.textContent=editor.editing?'完成布局':'编辑布局';help.hidden=!editor.editing;}},'编辑布局');
const saveButton=h('button',{type:'button',class:'primary',onClick:()=>editor.save()},'保存布局');
const resetButton=h('button',{type:'button',onClick:()=>openReset()},'恢复默认');
const help=h('p',{id:'layout-help',class:'help-text',hidden:true},'拖动手柄排序或调整尺寸；也可用上移、下移和尺寸菜单。手机保持单列。更改仅作用于本浏览器，需点击保存。');
const market=h('select',{'aria-label':'证券市场'},h('option',{value:'XSHG'},'沪市'),h('option',{value:'XSHE'},'深市'),h('option',{value:'XBSE'},'北交所'));
const code=h('input',{type:'text',inputmode:'numeric',pattern:'[0-9]{6}',maxlength:6,placeholder:'六位证券代码','aria-label':'证券代码',required:true});
const from=h('input',{type:'date','aria-label':'起始交易日'}),to=h('input',{type:'date','aria-label':'结束交易日'});
const filter=h('select',{'aria-label':'证据筛选'},[['all','全部证据'],['technical','技术证据'],['funds','资金证据'],['risk','风险证据']].map(([v,t])=>h('option',{value:v},t)));
const traceButton=h('button',{type:'button',disabled:true,onClick:()=>openProof({label:'逐股追溯'})},'查看逐股追溯');
const selectionForm=h('form',{class:'selection-form',onSubmit:e=>{e.preventDefault();if(context.set({market:market.value,code:code.value.trim(),from:from.value||null,to:to.value||null,filter:filter.value})){notify('全部适用卡片已同步阅读上下文；原业务状态未改变。');}else notify('请核对六位代码与起止日期。');}},h('label',{},h('span',{},'统一证券'),market,code),h('label',{},h('span',{},'时间范围'),from,to),filter,h('button',{type:'submit'},'联动查看'),traceButton,h('button',{type:'button',class:'quiet',onClick:()=>{context.clear();code.value='';from.value='';to.value='';filter.value='all';}},'清除选择'));
context.subscribe(()=>{traceButton.disabled=!context.value;selectionStatus.textContent=labelScope();for(const dialog of details){dialog.close();} });
const root=h('div',{},h('div',{class:'lab-bar'},h('span',{class:'lab-name'},'FAYO DESIGN / 设计预览'),h('nav',{class:'direction-tabs','aria-label':'设计方向'},Object.entries(names).map(([id,[name]])=>h('a',{href:'/?direction='+id+'&theme='+theme,'aria-current':id===direction?'page':null},id.toUpperCase()+' · '+name))),h('div',{class:'lab-actions'},h('a',{href:'/gallery.html',class:'gallery-link'},'完整截图'),themeButton)),
 h('div',{class:'frame'},h('aside',{class:'rail'},h('div',{class:'brand'},h('span',{class:'brand-mark','aria-hidden':'true'}),h('div',{},'绯曜 FAYO',h('small',{},'RESEARCH TERMINAL'))),h('div',{class:'rail-label'},'RESEARCH WORKSPACE'),h('nav',{'aria-label':'工作区'},navItems()),h('div',{class:'rail-foot'},'统一上下文 · 独立卡片',h('p',{},'设计预览 / 零外部取数'))),
 h('main',{class:'main',id:'main'},h('header',{class:'page-head'},h('div',{},h('p',{class:'eyebrow'},'INSIGHT, WITH EVIDENCE.'),h('h1',{},names[direction][0]),h('p',{class:'head-meta'},names[direction][2])),h('div',{class:'toolbar'},editButton,h('button',{type:'button',onClick:()=>editor.add()},'＋ 卡片库'),saveButton,resetButton)),
 h('div',{class:'status-strip'},h('span',{class:'status-dot','aria-hidden':'true'}),h('span',{},'设计预览 · 未连接行情、账户和通知数据'),layoutStatus),
 h('section',{class:'intro'},h('div',{},h('p',{class:'eyebrow'},'FAYO / DAILY WORKSPACE'),h('h2',{},names[direction][1]),h('p',{},'市场、策略、个股、风险与复盘共享阅读上下文。每个结论都应能回到原始事实；没有合格数据时，明确保留未知。')),h('div',{class:'intro-note'},h('strong',{},'01—08'),h('span',{},'8张默认卡片 · 11类组件'))),
 h('details',{class:'selection-controls',open:innerWidth>700},h('summary',{},'证券、时间与证据筛选'),selectionForm),selectionStatus,help,board,h('p',{class:'notice'},'预览用于比较布局、层次及交互。布局保存在此浏览器；跨设备共享须使用现有授权配置接口，当前未接入。行情图未连接合格数据，因此没有绘制示例走势。'))),h('nav',{class:'mobile-nav','aria-label':'手机工作区'},navItems()),toast);
 document.getElementById('app').append(root);
 const editor=createWorkbenchEditor({host:board,renderCard,layoutProfile:direction,signal:controller.signal,notify});
 board.addEventListener('layoutchange',()=>{layoutStatus.textContent=editor.dirty?'布局未保存':'本机布局已就绪';saveButton.disabled=!editor.dirty;});
 layoutStatus.textContent='本机布局已就绪';saveButton.disabled=true;
 function openReset(){const dialog=h('dialog',{class:'dialog','aria-label':'恢复默认布局'},h('header',{},h('h2',{},'恢复默认布局'),h('button',{type:'button',onClick:()=>dialog.close()},'取消')),h('p',{},'将恢复八类默认卡片、顺序和尺寸。当前未保存的布局会被替换；行情、账户及后台任务不受影响。'),h('button',{type:'button',onClick:()=>{editor.restore();dialog.close();}},'确认恢复'));document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();}
 window.addEventListener('beforeunload',e=>{if(editor.dirty){e.preventDefault();e.returnValue='';}});
 window.addEventListener('pagehide',event=>{if(!event.persisted)controller.abort();});
 // Exposed read-only observation for deterministic QA; no mutator or business API.
 Object.defineProperty(window,'fayoPreviewState',{get:()=>({layout:editor.layout,context:context.value,revision:context.revision})});
