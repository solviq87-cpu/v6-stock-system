import {h,button} from './ui.js';
import {marketRectangles} from './intelligence-view.mjs';

// The server has already selected one archived public trigger per security.
export function discoveryMap(ctx){
 const panel=h('details',{class:'fy-details'},h('summary',{},'机会热力图'));
 const mode=h('select',{'aria-label':'机会分组'},h('option',{value:'sector'},'按板块'),h('option',{value:'type'},'按机会类别'));
 const tiles=h('div',{class:'fy-discovery-map'}),list=h('div',{'aria-live':'polite'});
 panel.append(mode,tiles,list);
 let selected=null,lastDay=null;
 function paint(){
  if(!panel.open||ctx.signal?.aborted)return;
  const data=ctx.state?.intradayDiscoveries,groups=new Map();
  if(lastDay!==data?.day){selected=null;lastDay=data?.day;}
  for(const row of data?.items||[]){
   const name=row[mode.value]||'未归类';
   if(!groups.has(name))groups.set(name,[]);
   groups.get(name).push(row);
  }
  const weights=Array.from(groups,([name,rows])=>({name,count:rows.length})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name));
  const show=()=>{
   const rows=groups.get(selected)||[];
   list.replaceChildren(...(rows.length?[h('strong',{},selected+' · '+rows.length+' 只'),...rows.map(row=>
    button(row.code+' · '+row.name,e=>ctx.selectStock(row.code,row,e.currentTarget),'quiet'))]:
    [h('p',{},groups.size?'面积表示本日已归档触发的股票数。选择分组查看股票。':'当日尚无公开归档触发记录。')]));
  };
  const buttons=marketRectangles(weights,{width:100,height:100,weight:'count'}).map(cell=>{
   const tile=button(cell.name+' · '+cell.count,()=>{selected=cell.name;show();},'quiet');
   Object.assign(tile.style,{left:cell.x+'%',top:cell.y+'%',width:cell.width+'%',height:cell.height+'%'});
   tile.title=cell.name+' · '+cell.count+' 只';return tile;
  });
  tiles.replaceChildren(...buttons);tiles.hidden=!buttons.length;show();
 }
 mode.addEventListener('change',()=>{selected=null;paint();});
 panel.addEventListener('toggle',paint);
 return {panel,paint};
}
