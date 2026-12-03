import {layoutLicense} from './treemap-binary.mjs';
import {h,button} from './ui.js';
import {marketRectangles} from './intelligence-view.mjs';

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
    [h('p',{},groups.size?'面积表示所选日期雷达已归档的股票数。选择分组查看股票。':'所选日期尚无可见归档记录。')]));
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
