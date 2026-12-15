import {layoutLicense} from './treemap-binary.mjs';
import {h,button,updateReadout,dateTime,format} from './ui.js';
import {marketRectangles} from './intelligence-view.mjs';

// Empty-state wording for the opportunity radar (batch-40 #6). The server
// view() status distinguishes a legitimate zero result from missing data;
// panels must not collapse them into "no filter matches". This only labels
// the existing status field; it never re-judges the scan. Statuses come
// from src/server/opportunity-radar.js view(): observed / valid-empty /
// scanning / data-unavailable / not-yet-observed / partial.
export function radarEmptyMessage(radar,{pinned=false,total=null}={}){
 if(pinned)return '当前日期与权限下未找到通知所引用的机会。';
 const count=Number.isSafeInteger(total)&&total>=0?total:Array.isArray(radar?.items)?radar.items.length:null;
 // Rows exist but search/category filtered them all out: only then is
 // "no filter matches" the truthful explanation.
 if(count!==null&&count>0)return '当前筛选没有记录。';
 switch(radar?.status){
  case 'valid-empty':return '原批次有合格行情但零入选：合法空结果，不代表全市场无机会。';
  case 'scanning':return '原扫描正在处理，机会数量尚未确认，不能当作零机会。';
  case 'data-unavailable':return '行情数据不可用，暂时无法确认机会，不能当作零机会。';
  case 'partial':return '原信号档案部分不可读，机会清单不完整，不能当作零机会。';
  case 'not-yet-observed':return '暂未取得可归档的研究机会，请结合扫描覆盖和数据状态查看。';
  // Includes 'observed' with zero rows and any missing/unknown status: an
  // unexplained empty list is unknown, never a legitimate zero.
  default:return '机会状态待核验，不能当作零机会。';
 }
}

// The server has already selected one archived public trigger per security.
export function discoveryMap(ctx,readRadar=()=>ctx.state?.opportunityRadar,study=null){
 const memory=ctx.viewMemory,saved=memory?.discoveryMap;
 const panel=h('details',{class:'fy-details'},h('summary',{},'机会热力图'));
 const mode=h('select',{'aria-label':'机会分组'},h('option',{value:'sector'},'按板块'),h('option',{value:'categories'},'按主机会类别'),h('option',{value:'stage'},'按信号阶段'),h('option',{value:'risk'},'按风险状态'));
 if(['sector','categories','stage','risk'].includes(saved?.mode))mode.value=saved.mode;
 const tiles=h('div',{class:'fy-discovery-map'}),list=h('div',{'aria-live':'polite'});
 const live=h('div',{},mode,tiles,list);
 if(study)study.addEventListener('toggle',()=>{live.hidden=study.open;if(!study.open)paint();});
 panel.append(live);if(study)panel.append(study);
 panel.append(h('details',{},h('summary',{},'布局算法许可'),h('p',{},layoutLicense)));
 let selected=typeof saved?.selected==='string'?saved.selected:null,lastDay=saved?.day||null,lastSignature=null;
 const remember=()=>{if(memory)memory.discoveryMap={mode:mode.value,selected,day:lastDay};};
 function paint(){
  if(!panel.open||study?.open||ctx.signal?.aborted)return;
  const data=readRadar(),groups=new Map();
  if(lastDay!==data?.day){selected=null;lastDay=data?.day;lastSignature=null;}
  for(const row of data?.items||[]){
   const name=mode.value==='categories'?row.categories?.[0]:mode.value==='stage'?({unknown:'待核验',conflict:'证据冲突',waiting:'观察',observed:'确认',invalid:'失效'}[row.kind]):mode.value==='risk'?(row.categories?.includes('风险警报')?'有风险警报':'未归入警报'):row.sector;
   const group=name||'未归类';
   if(!groups.has(group))groups.set(group,[]);
   groups.get(group).push(row);
  }
  const signature=JSON.stringify([mode.value,...Array.from(groups,([name,rows])=>[name,rows.map(r=>[r.code,r.name,r.rootSignalId,r.revision,r.kind,r.currentQuoteAt])])]);
  if(signature===lastSignature)return;
  lastSignature=signature;
  const weights=Array.from(groups,([name,rows])=>({name,count:rows.length})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name));
  const show=()=>{
   const rows=groups.get(selected)||[];
   list.replaceChildren(...(rows.length?[h('strong',{},selected+' · '+rows.length+' 只'),...rows.map(row=>
    button(row.code+' · '+row.name,e=>ctx.selectStock(row.code,{...row,poolDay:data.day,radarDay:data.day,historicalClose:data!==ctx.state?.opportunityRadar&&data.day!==ctx.state?.opportunityRadar?.day,signalId:row.stateEvidenceId||row.rootSignalId},e.currentTarget),'quiet'))]:
    [h('p',{},groups.size?'面积表示所选日期雷达已归档的股票数。选择分组查看股票。':radarEmptyMessage(data))]));
  };
  const buttons=marketRectangles(weights,{width:100,height:100,weight:'count'}).map(cell=>{
   const tile=button(cell.name+' · '+cell.count,()=>{selected=cell.name;remember();show();},'quiet');
   Object.assign(tile.style,{left:cell.x+'%',top:cell.y+'%',width:cell.width+'%',height:cell.height+'%'});
   tile.title=cell.name+' · '+cell.count+' 只';return tile;
  });
  tiles.replaceChildren(...buttons);tiles.hidden=!buttons.length;remember();show();
 }
 mode.addEventListener('change',()=>{selected=null;remember();paint();});
 panel.addEventListener('toggle',()=>{if(!panel.open&&study)study.open=false;paint();});
 return {panel,paint};
}

// Signal Field: read-only grouping of the original radar snapshot; no requests or permits.
export function projectSignalField(radar,dimension='sector'){
 const date=radar?.day;
 const day=typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date+'T00:00:00Z'))&&new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date?date:null;
 const rows=day&&Array.isArray(radar?.items)?radar.items:[];
 const counts=new Map();
 for(const row of rows){if(typeof row?.code==='string'&&/^\d{6}$/.test(row.code))counts.set(row.code,(counts.get(row.code)||0)+1);}
 const clean=rows.filter(r=>counts.get(r?.code)===1);
 const stage={unknown:'待核验',conflict:'证据冲突',waiting:'观察',observed:'原条件确认',invalid:'失效'};
 const groups=new Map();
 for(const row of clean){
  const raw=dimension==='categories'?row.categories?.[0]:dimension==='stage'?(Object.hasOwn(stage,row.kind)?stage[row.kind]:null):
   dimension==='risk'?(Array.isArray(row.categories)?row.categories.includes('风险警报')?'有风险警报':'未归入警报（不代表安全）':null):row.sector;
  const name=typeof raw==='string'&&raw.trim()?raw.trim():'未归类';
  if(!groups.has(name))groups.set(name,[]);
  groups.get(name).push(row);
 }
 return {day,total:clean.length,rejected:rows.length-clean.length,knownEmpty:!!day&&Array.isArray(radar?.items)&&radar.items.length===0&&radar.status==='valid-empty',
  status:radar?.status,groups:[...groups].map(([name,rows])=>({name,rows,count:rows.length})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'zh'))};
}

// Compact touch layouts open the complete, large-target list by default.
// A deliberate selection is never overridden by a viewport change.
export function signalFieldPresentation(saved,compact=false){
 return saved==='map'||saved==='list'?saved:compact?'list':'map';
}

export function createSignalField(ctx,readSnapshot,{visible=()=>true}={}){
 const memory=ctx.viewMemory,saved=memory?.signalField,role=ctx.role;
 const modes=[['sector','行业板块'],['categories','主机会类别'],['stage','归档阶段'],['risk','风险归类']];
 let dimension=modes.some(([key])=>key===saved?.dimension)?saved.dimension:'sector';
 const compact=globalThis.matchMedia?.('(max-width: 620px), (max-width: 1024px) and (pointer: coarse)')?.matches===true;
 let presentation=signalFieldPresentation(saved?.presentation,compact);
 let selectedDay=saved?.day||null,selectedGroup=saved?.group||'',selectedCode=saved?.code||'',shown=24;
 const stageLabel={unknown:'待核验',conflict:'证据冲突',waiting:'原观察',observed:'原条件确认',invalid:'原失效'};
 const alive=()=>!ctx.signal?.aborted&&ctx.role===role;
 const dim=h('select',{class:'fy-signal-dimension','aria-label':'信号场分组'},modes.map(([value,label])=>h('option',{value},label)));dim.value=dimension;
 const map=h('div',{class:'fy-signal-map','aria-label':'按已归档证券数量分区'}),list=h('div',{class:'fy-signal-groups','aria-label':'全部分组列表'});
 const pages=h('nav',{class:'fy-signal-controls','aria-label':'地图分组分页'});
 const status=h('p',{class:'fy-signal-status fy-muted',role:'status'}),caption=h('p',{class:'fy-signal-caption fy-muted'});
 const members=h('div',{class:'fy-signal-members','aria-label':'选中分组的证券'}),inspector=h('div',{class:'fy-signal-inspector','aria-label':'选中证券的原始证据'});
 const toggles=[['map','地图'],['list','列表']].map(([key,label])=>h('button',{type:'button',class:'fy-button quiet','data-field-view':key,'aria-pressed':String(presentation===key),onClick:()=>{if(!alive())return;presentation=key;paint();}},label));
 const host=h('section',{class:'fy-signal-field','data-signal-field':'','aria-label':'信号场 · 归档机会地图'},
  h('header',{class:'fy-signal-heading'},h('div',{},h('small',{class:'fy-signal-kicker'},'SIGNAL FIELD / 01'),h('h3',{},'信号场 · 归档机会')),h('div',{class:'fy-signal-controls'},dim,...toggles)),
  status,h('div',{class:'fy-signal-workbench'},h('div',{class:'fy-signal-map-column'},map,pages,list,caption,members),inspector));
 const remember=()=>{if(alive()&&memory)memory.signalField={dimension,presentation,day:selectedDay,group:selectedGroup,code:selectedCode};};
 function snapshot(){const value=readSnapshot?.();return {data:value?.data,historical:value?.historical===true};}
 function paint(){
  if(!visible()||!alive())return;
  const {data,historical}=snapshot(),field=projectSignalField(data,dimension);
  if(selectedDay!==field.day){selectedDay=field.day;selectedGroup='';selectedCode='';shown=24;}
  const group=field.groups.find(g=>g.name===selectedGroup)||field.groups[0];
  // Keep the selected group reachable in either view without unbounding map DOM.
  const offset=Math.floor(Math.max(0,field.groups.indexOf(group))/24)*24;
  if(selectedGroup!==group?.name){selectedGroup=group?.name||'';selectedCode='';shown=24;}
  const row=group?.rows.find(r=>r.code===selectedCode)||group?.rows[0];selectedCode=row?.code||'';
  const onGroup=(name,day)=>{if(!alive()||snapshot().data?.day!==day)return;selectedGroup=name;selectedCode='';shown=24;paint();};
  const onStock=(code,day,name)=>{if(!alive()||snapshot().data?.day!==day||selectedGroup!==name)return;selectedCode=code;paint();};
  for(let i=0;i<toggles.length;i++)toggles[i].setAttribute('aria-pressed',String((i===0?'map':'list')===presentation));
  map.hidden=presentation!=='map'||!field.groups.length;list.hidden=presentation!=='list'||!field.groups.length;
  pages.hidden=presentation!=='map'||field.groups.length<=24;
  const whyEmpty=field.knownEmpty?'原批次明确零机会':field.status==='scanning'?'原扫描正在处理，数量尚未确认':field.status==='data-unavailable'?'行情不可用，不能当作零机会':'尚无可读归档，不能当作零机会';
  status.textContent=(field.day?'原交易日 '+field.day+(historical?' · 历史归档':' · 本期归档'):'原交易日待核验')+' · '+(field.total?'可读唯一证券 '+field.total+' 只 / '+field.groups.length+' 组':whyEmpty)+(field.rejected?' · '+field.rejected+' 条代码缺失或重复记录未进入地图，请查看原雷达':'');
  caption.textContent='面积仅比较本页已归档的股票数量，不代表全量占比、市值、涨跌概率或因果关系。'+(compact?' 触屏可使用列表逐组核对。':'');
  const tile=(g,isMap)=>h('button',{type:'button',class:isMap?'fy-signal-tile':'fy-signal-group',id:'fy-sf-'+(isMap?'map-':'list-')+encodeURIComponent(g.name),
   'aria-label':g.name+' · '+g.count+' 只','aria-pressed':String(g.name===selectedGroup),title:g.name+' · '+g.count+' 只',
   style:isMap?'left:'+g.x+'%;top:'+g.y+'%;width:'+g.width+'%;height:'+g.height+'%':null,onClick:()=>onGroup(g.name,field.day)},
   h('span',{},g.name),h('strong',{},String(g.count)),isMap?h('small',{},'归档证券'):null);
  updateReadout(map,...(presentation==='map'?marketRectangles(field.groups.slice(offset,offset+24),{width:100,height:100,weight:'count'}).map(g=>tile(g,true)):[]));
  updateReadout(pages,...[['上一页',offset-24],['下一页',offset+24]].map(([label,index])=>h('button',{type:'button',class:'fy-button quiet',disabled:!field.groups[index],onClick:()=>{if(field.groups[index])onGroup(field.groups[index].name,field.day);}},label)),h('span',{},'分组 '+(offset+1)+'–'+Math.min(offset+24,field.groups.length)+' / '+field.groups.length));
  updateReadout(list,...(presentation==='list'?field.groups.map(g=>tile(g,false)):[]));
  if(!group){updateReadout(members);updateReadout(inspector,h('p',{class:'fy-muted'},whyEmpty+'；等待原始证据。'));remember();return;}
  updateReadout(members,h('h4',{},group.name+' · '+group.count+' 只'),h('div',{class:'fy-signal-member-list'},group.rows.slice(0,shown).map(r=>
   h('button',{type:'button',class:'fy-button quiet','data-code':r.code,'aria-label':'查看归档证据 '+(r.name||'名称待核验')+' '+r.code,'aria-pressed':String(r.code===selectedCode),onClick:()=>onStock(r.code,field.day,group.name)},h('span',{},r.name||'名称待核验'),h('small',{},r.code)))),
   group.rows.length>shown?button('显示更多证券（'+shown+'/'+group.count+'）',()=>{if(alive()&&snapshot().data?.day===field.day){shown+=24;paint();}},'quiet'):null);
  if(!row){updateReadout(inspector,h('p',{class:'fy-muted'},'证券证据待核验'));remember();return;}
  const price=Number.isFinite(row.firstPrice)&&row.firstPrice>0?format(row.firstPrice)+' 元':'待核验';
  const time=t=>Number.isSafeInteger(t)&&t>0&&t<=Date.now()?dateTime(t):'待核验';
  const source=typeof row.firstSource==='string'&&row.firstSource.trim()?row.firstSource:'来源待核验';
  const rootSignal=row.rootSignalId;
  const open=button('打开该股研究面板',event=>{
   if(!alive())return;
   const latest=snapshot(),fresh=projectSignalField(latest.data,dimension);
   const current=fresh.day===field.day&&fresh.groups.find(g=>g.name===selectedGroup)?.rows.find(r=>r.code===row.code&&r.rootSignalId===rootSignal);
   if(!current||latest.historical!==historical||selectedCode!==row.code){paint();return;}
   ctx.selectStock?.(current.code,{...current,poolDay:fresh.day,radarDay:fresh.day,historicalClose:latest.historical,signalId:current.stateEvidenceId||current.rootSignalId},event.currentTarget);
  },'quiet');
  updateReadout(inspector,h('small',{class:'fy-signal-kicker'},'EVIDENCE / 原发现'),h('h4',{},row.name||'名称待核验'),h('p',{class:'fy-muted'},row.code+' · '+field.day),
   h('div',{class:'fy-signal-price'},h('small',{},'首次发现价（非现价）'),h('strong',{},price)),
   h('dl',{class:'fy-signal-facts'},[['归档状态',Object.hasOwn(stageLabel,row.kind)?stageLabel[row.kind]:'待核验'],['首次发现',time(row.firstDiscoveredAt)],['原报价',time(row.firstQuoteAt)],['原来源',source],['归档策略',Array.isArray(row.strategies)&&row.strategies.length?row.strategies.join(' / '):'待核验'],['当前行情','请进入原个股面板核验']].map(([label,value])=>h('div',{},h('dt',{},label),h('dd',{},value)))),
   h('p',{class:'fy-muted'},'仅展示原记录，不确认当前有效机会、执行许可或实际成交。'),open);
  remember();
 }
 dim.addEventListener('change',()=>{if(!alive()||!modes.some(([key])=>key===dim.value))return;dimension=dim.value;selectedGroup='';selectedCode='';shown=24;paint();});
 return {host,paint};
}

// The original disclosure owns focus and open/close state while the research
// module is fetched. A collapsed panel never starts an archive read.
export function deferredOpportunityMap(ctx,options){
 const root=h('details',{class:'fy-details fy-opportunity-visual'},h('summary',{},options.review?'机会归档回放':'市场机会热力图与板块轮动'));
 const status=h('p',{role:'status'});let loading=false;
 async function activate(){
  if(!root.open||loading||ctx.signal?.aborted)return;
  loading=true;
  try{
   const {mountOpportunityMap}=await import('./opportunity-map.mjs');
   if(!root.open||ctx.signal?.aborted)return;
   root.removeEventListener('toggle',activate);status.remove();mountOpportunityMap(ctx,{...options,root});
  }catch(e){status.textContent=e.message;root.append(status);}finally{loading=false;}
 }
 root.addEventListener('toggle',activate);return root;
}
