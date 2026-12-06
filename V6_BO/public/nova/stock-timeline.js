import {h,format} from './ui.js';

// Track the observations already delivered to this authenticated page. Keep the
// latest point per minute per provider. Never interpolate missing sessions.
export function minutePoint(row, day, now=Date.now()){
 const at=row?.vendorQuoteAt??row?.quoteAt??row?.quoteTimestamp,source=row?.quoteSource||row?.source||row?.quoteProvider;
 if(!Number.isSafeInteger(at)||at<=0||at>now||typeof source!=='string'||!source.trim()||!Number.isFinite(row.price)||row.price<=0)return null;
 const stamp=new Date(at+28800000).toISOString(),hm=stamp.slice(11,16);
 if(stamp.slice(0,10)!==day||!(hm>='09:30'&&hm<='11:30'||hm>='13:00'&&hm<='15:00'))return null;
 return {at,value:row.price,source,minute:hm};
}

export function createQuoteTrail(){
 const series=new Map();
 function add(row,now=Date.now()){
  if(!/^\d{6}$/.test(row?.code))return;
  const at=row.vendorQuoteAt??row.quoteAt??row.quoteTimestamp;
  if(!Number.isSafeInteger(at)||at<=0||at>now)return;
  const day=new Date(at+28800000).toISOString().slice(0,10),point=minutePoint(row,day,now);
  if(!point)return;
  const key=day+'/'+row.code;
  if(!series.has(key)){if(series.size>=240)series.delete(series.keys().next().value);series.set(key,new Map());}
  const groups=series.get(key);
  if(!groups.has(point.source)){if(groups.size>=4)return;groups.set(point.source,new Map());}
  const minutes=groups.get(point.source),previous=minutes.get(point.minute);
  if(!previous||point.at>previous.at)minutes.set(point.minute,point);
 }
 return {add,read:(code,day)=>new Map([...(series.get(day+'/'+code)||[])].map(([src,rows])=>[src,new Map(rows)])),clear:()=>series.clear()};
}

export function archivePoints(bars,code,day,now=Date.now()){
 const groups=new Map(),conflicts=new Set();
 for(const b of Array.isArray(bars)?bars:[]){
  if(!b||typeof b!=='object'||typeof b.date!=='string')continue;
  if(b.code!==code||b.role!=='stock'||!['1m','5m'].includes(b.period)||!b.date?.startsWith(day+' ')||
     !Number.isSafeInteger(b.knownAt)||b.knownAt>now||b.knownAt<Date.parse(day+'T15:00:00+08:00')||typeof b.source!=='string'||!b.source.trim()||
     (b.priceBasis!=null&&b.priceBasis!=='unadjusted')||(b.volumeUnit!=null&&b.volumeUnit!=='shares')||
     (b.secid!=null&&b.secid!==(code.startsWith('6')?'1.':'0.')+code)||!/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(b.date))continue;
  const hm=b.date.slice(11),m=Number(hm.slice(0,2))*60+Number(hm.slice(3)),origin=m>570&&m<=690?570:m>780&&m<=900?780:null;
  if(origin===null||Number(hm.slice(3))>59||(m-origin)%(b.period==='5m'?5:1)!==0)continue;
  const at=Date.parse(b.date.replace(' ','T')+':00+08:00');
  const point=minutePoint({quoteAt:at,quoteSource:b.source,price:b.close},day,b.knownAt);
  if(!point)continue;
  const key=b.source+' / '+b.period;
  if(!groups.has(key))groups.set(key,new Map());
  const series=groups.get(key),id=JSON.stringify([key,point.minute]),prior=series.get(point.minute);
  if(prior&&prior.value!==point.value){conflicts.add(id);series.delete(point.minute);}
  if(!conflicts.has(id)&&!prior)series.set(point.minute,{...point,source:key});
 }
 return [...groups.values()].sort((a,b)=>b.size-a.size)[0]||new Map();
}

// Split only explicitly bounded minute observations; never interpolate absent prices.
export function observedMinuteRuns(points,maxGapMinutes){
 const runs=[];
 const bounded=Number.isSafeInteger(maxGapMinutes)&&maxGapMinutes>0;
 for(let i=0;i<points.length;i++){
  if(!runs.length||(bounded&&Math.floor(points[i].at/60000)-Math.floor(points[i-1].at/60000)>maxGapMinutes))runs.push([]);
  runs.at(-1).push(i);
 }
 return runs;
}

export function candleSelectionIndex(rows,date){
 const index=typeof date==='string'?rows.findIndex(row=>row.date===date):-1;
 return index>=0?index:rows.length-1;
}

// Reveal a clipped detail tab by moving only its own horizontal strip.
// Invalid geometry or an already visible target does not request movement.
export function stockDetailTabScrollDelta(left,right,itemLeft,itemRight){
 if(![left,right,itemLeft,itemRight].every(Number.isFinite)||right<=left||itemRight<itemLeft)return 0;
 if(itemLeft<left)return itemLeft-left;
 if(itemRight>right)return itemRight-right;
 return 0;
}

// Read-only inspector for the exact normalized rows already drawn on the chart.
export function createCandleInspector(rows,{selectedDate,onSelect,onIndex,active=()=>true}={}){
 const date=h('strong',{class:'fy-candle-date'});
 const metrics=[['开盘','open'],['最高','high'],['最低','low'],['收盘','close'],['成交量（原单位）','volume']];
 const values=metrics.map(([label,key])=>({key,node:h('strong',{}),label}));
 const slider=h('input',{type:'range',min:0,max:Math.max(0,rows.length-1),step:1,'aria-label':'选择已返回的K线观测',disabled:rows.length<2});
 let index=candleSelectionIndex(rows,selectedDate);
 const prev=h('button',{type:'button',class:'fy-button quiet','aria-label':'上一根K线',onClick:()=>select(index-1,true)},'上一根');
 const next=h('button',{type:'button',class:'fy-button quiet','aria-label':'下一根K线',onClick:()=>select(index+1,true)},'下一根');
 const count=h('small',{class:'fy-candle-count'});
 const host=h('section',{class:'fy-candle-inspector','aria-label':'历史K线逐根核对'},h('div',{class:'fy-candle-heading'},h('span',{},'历史观测'),date,count),
  h('dl',{class:'fy-candle-values'},values.map(({label,node})=>h('div',{},h('dt',{},label),h('dd',{},node)))),
  h('div',{class:'fy-candle-nav'},prev,slider,next));
 function select(i,user=false){
  if(!rows.length||!Number.isFinite(i)||!active())return false;
  index=Math.max(0,Math.min(rows.length-1,Math.round(i)));
  const row=rows[index];date.textContent=row.date;
  count.textContent=(index+1)+' / '+rows.length;
  for(const {key,node} of values){const value=row[key];node.textContent=Number.isFinite(value)?format(value,key==='volume'?0:2):'待核验';}
  slider.value=String(index);slider.setAttribute('aria-valuetext',row.date+' · 收盘 '+(Number.isFinite(row.close)?format(row.close):'待核验'));
  prev.disabled=index===0;next.disabled=index===rows.length-1;
  onIndex?.(index,row);if(user)onSelect?.(row.date);return true;
 }
 slider.addEventListener('input',()=>select(Number(slider.value),true));
 if(index>=0)select(index);
 return {host,select};
}

export function priceLine(points,label,{digits=2,timeLabel,events=[],maxGapMinutes=null}={}){
 const sorted=points.filter(p=>Number.isFinite(p.at)&&Number.isFinite(p.value)).slice().sort((a,b)=>a.at-b.at);
 if(!sorted.length)return h('p',{class:'fy-muted'},'尚无可绘制的记录。');
 const values=sorted.map(p=>p.value),lo=Math.min(...values),hi=Math.max(...values),first=sorted[0],last=sorted.at(-1);
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 svg.setAttribute('viewBox','0 0 320 76');svg.setAttribute('role','img');svg.setAttribute('aria-label',label);
 const coords=sorted.map(p=>[4+(p.at-first.at)*312/Math.max(1,last.at-first.at),hi===lo?38:70-(p.value-lo)*64/(hi-lo)]);
 for(const run of observedMinuteRuns(sorted,maxGapMinutes)){
  if(run.length===1){const point=document.createElementNS(ns,'circle');point.setAttribute('cx',coords[run[0]][0]);point.setAttribute('cy',coords[run[0]][1]);point.setAttribute('r','2');point.setAttribute('fill','currentColor');svg.append(point);continue;}
  const line=document.createElementNS(ns,'polyline');line.setAttribute('points',run.map(i=>coords[i].join(',')).join(' '));line.setAttribute('fill','none');line.setAttribute('stroke','currentColor');line.setAttribute('stroke-width','2');svg.append(line);
 }
 for(const event of events){
  if(event.at<first.at||event.at>last.at)continue;
  const x=4+(event.at-first.at)*312/Math.max(1,last.at-first.at),mark=document.createElementNS(ns,'line');
  for(const [key,value] of Object.entries({x1:x,x2:x,y1:3,y2:70,stroke:'currentColor','stroke-dasharray':'2 4'}))mark.setAttribute(key,String(value));
  const title=document.createElementNS(ns,'title');title.textContent=event.label+' · '+new Date(event.at+28800000).toISOString().slice(11,19);mark.append(title);svg.append(mark);
 }
 const dot=document.createElementNS(ns,'circle');dot.setAttribute('cx',coords.at(-1)[0]);dot.setAttribute('cy',coords.at(-1)[1]);dot.setAttribute('r','3');dot.setAttribute('fill','currentColor');svg.append(dot);
 return h('figure',{class:'fy-observed-line'},svg,h('figcaption',{},[timeLabel?.(first),timeLabel?.(last)].filter(Boolean).join(' 至 '),' · 最低 '+format(lo,digits)+' / 最高 '+format(hi,digits)));
}
