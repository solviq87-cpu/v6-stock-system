import {h,empty,format,dateTime} from './ui.js';
import {movingAverages} from './market-evidence.js';
import {createCandleInspector} from './stock-timeline.js';

// Presentation over checked original rows. No fetching, signal scoring or
// history filling. Drawer callers retain their existing viewport default.
export function historicalCandleChart(rows,events=[],onEvent,{selectedDate,onSelect,active,containerWidth,volumeUnit,readDailyReceipt,intraday=false}={}) {
 if(!rows.length)return empty('没有可绘制的真实 K 线','历史不足时不补画示意走势。');
 const viewport=Number.isFinite(containerWidth)&&containerWidth>0?Math.max(240,Math.min(960,containerWidth-20)):
  Math.max(240,Math.min(640,(document.querySelector('.fy-stock-drawer')?.clientWidth||globalThis.innerWidth||640)-64));
 const visible=viewport<400?55:90;
 const samples=rows;
 let offset=Math.max(0,samples.length-visible),geometry;
 const allAverages=[5,10,20].map(window=>intraday?
  samples.map(r=>({date:r.date,value:r['ma'+window],gap:r.gap})):movingAverages(samples,window));
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 '+viewport+' 290');svg.setAttribute('role','img');svg.setAttribute('aria-label','实际历史K线与成交量');
 function paintWindow(){
  const rows=samples.slice(offset,offset+visible);
  svg.replaceChildren();
  const averages=allAverages.map(series=>series.slice(offset,offset+visible));
  const averagesInView=averages.flatMap(series=>series.map(row=>row.value).filter(Number.isFinite));
  const high=Math.max(...rows.map(r=>r.high),...averagesInView),low=Math.min(...rows.map(r=>r.low),...averagesInView);
  const spread=high-low,width=(viewport-70)/rows.length;
  const y=value=>spread===0?132.5:230-(value-low)/spread*195,maxVolume=Math.max(1,...rows.map(r=>Number.isFinite(r.volume)?r.volume:0));
  function add(tag,attrs,text){const node=document.createElementNS(svg.namespaceURI,tag);for(const[k,v]of Object.entries(attrs))node.setAttribute(k,String(v));if(text)node.textContent=text;svg.append(node);return node;}
  for(let i=0;i<(spread===0?1:5);i++){const price=low+spread*i/4,yy=y(price);add('line',{x1:16,x2:viewport-50,y1:yy,y2:yy,stroke:'var(--sf-chart-grid,#465063)','stroke-dasharray':'3 6'});add('text',{x:viewport-44,y:yy+4,fill:'var(--sf-chart-muted,#bec4d5)','font-size':10},format(price));}
  rows.forEach((r,i)=>{const x=18+(i+.5)*width,color=r.close>r.open?'var(--sf-chart-up,#ff929c)':r.close<r.open?'var(--sf-chart-down,#78d6ad)':'var(--sf-chart-flat,#aeb1bf)';add('line',{x1:x,x2:x,y1:y(r.high),y2:y(r.low),stroke:color});add('rect',{x:x-width*.28,y:Math.min(y(r.open),y(r.close)),width:Math.max(1,width*.56),height:Math.max(1,Math.abs(y(r.close)-y(r.open))),fill:color,rx:1});if(Number.isFinite(r.volume))add('rect',{x:x-width*.28,y:275-r.volume/maxVolume*27,width:Math.max(1,width*.56),height:r.volume/maxVolume*27,fill:color,opacity:.4});});
  if(onEvent){
   const byDate=new Map();
   for(const e of events){
    if(!Number.isSafeInteger(e.at)||e.at>Date.now())continue;
    const date=new Date(e.at+28800000).toISOString().slice(0,10);
    if(!byDate.has(date))byDate.set(date,[]);byDate.get(date).push(e);
   }
   for(const [date,list] of byDate){
    const i=rows.findIndex(r=>r.date===date);if(i<0)continue;
    const x=18+(i+.5)*width,yy=Math.max(13,y(rows[i].high)-8);
    const name=date+' · '+list.length+' 条机会归档';
    const point=add('circle',{cx:x,cy:yy,r:5,fill:'var(--sf-chart-event,#d970a9)',tabindex:0,role:'button','aria-label':name});
    const title=document.createElementNS(svg.namespaceURI,'title');title.textContent=list.map(e=>dateTime(e.at)+' '+e.label).join(' / ');point.append(title);
    point.addEventListener('click',()=>onEvent(list));point.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onEvent(list);}});
   }
  }
  for(const [j,average]of averages.entries()){
   let points=[];
   function finish(){
    if(points.length>1)add('polyline',{points:points.join(' '),fill:'none',
     stroke:['var(--sf-chart-ma5,#f5b4d9)','var(--sf-chart-ma10,#b6a1ff)','var(--sf-chart-ma20,#88d0d8)'][j],'stroke-width':1.4});
    points=[];
   }
   average.forEach((item,i)=>{
    if(item.gap||!Number.isFinite(item.value))finish();
    if(Number.isFinite(item.value))points.push((18+(i+.5)*width)+','+y(item.value));
   });
   finish();
  }
  let labelEnd=-Infinity;
  for(const i of new Set([0,Math.floor(rows.length/2),rows.length-1])){
   const span=intraday?38:72,x=Math.min(viewport-span-6,18+i*width);
   if(x<labelEnd)continue;
   labelEnd=x+span;
   add('text',{x,y:289,fill:'var(--sf-chart-muted,#bec4d5)','font-size':10},intraday?rows[i].date.slice(11):rows[i].date);
  }
  const vertical=add('line',{y1:12,y2:275,stroke:'var(--sf-chart-accent,#c2b8ff)','stroke-dasharray':'3 3','pointer-events':'none'});
  const horizontal=add('line',{x1:16,x2:viewport-50,stroke:'var(--sf-chart-accent,#c2b8ff)','stroke-dasharray':'3 3','pointer-events':'none'});
  const cursor=add('circle',{r:3.5,fill:'var(--sf-chart-accent,#c2b8ff)','pointer-events':'none'});
  geometry={vertical,horizontal,cursor,width,y};
 }
 paintWindow();
 const inspector=createCandleInspector(samples,{volumeUnit,intraday,readDailyReceipt,selectedDate,onSelect,active,onIndex:(absolute,row)=>{
  if(absolute<offset||absolute>=offset+visible){
   offset=Math.max(0,Math.min(samples.length-visible,absolute-Math.floor(visible/2)));
   paintWindow();
  }
  const {vertical,horizontal,cursor,width,y}=geometry,index=absolute-offset;
  const x=18+(index+.5)*width,yy=y(row.close);
  for(const [node,attrs] of [[vertical,{x1:x,x2:x}],[horizontal,{y1:yy,y2:yy}],[cursor,{cx:x,cy:yy}]]){
   for(const [key,value] of Object.entries(attrs))node.setAttribute(key,String(value));
  }
 }});
 svg.addEventListener('pointerdown',event=>{
  // Archived event markers retain their own original click/keyboard handler.
  if(event.target.closest?.('[role="button"]'))return;
  const matrix=svg.getScreenCTM?.();if(!matrix||!svg.createSVGPoint)return;
  try{const p=svg.createSVGPoint();p.x=event.clientX;p.y=event.clientY;const x=p.matrixTransform(matrix.inverse()).x;const i=Math.floor((x-18)/geometry.width);if(i>=0&&i<visible)inspector.select(offset+i,true);}catch{/* noninvertible or detached chart */}
 });
 return h('figure',{class:'fy-candle-workbench'},h('div',{class:'fy-candle-legend'},h('span',{},intraday?'区间价格（元）':'历史价格（元）'),(!intraday||samples.some(r=>Number.isFinite(r.ma5)))&&h('span',{},'MA 5 / 10 / 20 根'),h('span',{},'阳线 / 阴线 / 平价 · 沿当前配色')),svg,inspector.host);
}
