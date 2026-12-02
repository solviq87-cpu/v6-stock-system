import {h,format,dateTime} from './ui.js';

function original(row){
 return row?.learningEligible&&row.priceBasis==='unadjusted'&&row.volume>0&&row.suspended!==true&&row.tradable!==false&&
  !['fixture','mock','simulated','synthetic','retracted','conflict'].some(key=>row[key]===true)&&
  !/fixture|mock|simulat|synthetic/i.test(row.source);
}
function one(rows){
 if(!rows?.length||rows.some(r=>!original(r)))return null;
 const first=rows[0];
 return rows.every(r=>r.close===first.close&&r.source===first.source&&r.code===first.code)?first:null;
}

// Stop at a missing or incomparable observation in the selected stock history.
export function pairedCloses(data,code){
 const result=[];
 let identity=null;
 const stockRows=data.stocks.get(code)||[];
 const byDay=new Map(stockRows.map(r=>[r.date,r]));
 const dates=[...(data.stockVersions?.get(code)?.keys()||byDay.keys())].sort().slice(-60).reverse();
 for(const day of dates){
  const stock=byDay.get(day);
  if(!stock)break;
  const {sector,date}=stock;
  if(!original(stock)||!sector)break;
  const industry=one(data.sectors.get(sector+'|'+date)),index=one(data.indexBars.get(date));
  if(!industry||!index)break;
  const key=JSON.stringify([sector,stock.source,industry.code,industry.source,index.code,index.source]);
  if(identity!==null&&identity!==key)break;
  identity=key;
  result.push({date,sector,prices:[stock.close,industry.close,index.close],sources:[stock.source,industry.source,index.source],
   knownAt:Math.max(stock.at,industry.at,index.at)});
 }
 return result.reverse();
}
const ns='http://www.w3.org/2000/svg';
function svgNode(tag,attrs){
 const n=document.createElementNS(ns,tag);
 for(const [key,value] of Object.entries(attrs))n.setAttribute(key,String(value));
 return n;
}
export function relativeCharts(dataset,code){
 const host=h('details',{class:'fy-details'},h('summary',{},'个股、板块、全A对比与轮动轨迹'));
 let drawn=false;
 host.addEventListener('toggle',()=>{
  if(!host.open||drawn)return;
  drawn=true;
  const rows=pairedCloses(dataset,code);
  if(rows.length<3){host.append(h('p',{},'需要至少三个同股、同板块、同口径且有接收时点的共同收盘观测。'));return;}
  const base=rows[0],colors=['#db79ad','#a494ed','#5cbcab'];
  const paths=rows.map(r=>r.prices.map((p,j)=>100*(p/base.prices[j]-1)));
  const low=Math.min(...paths.flat()),high=Math.max(...paths.flat());
  const x=i=>12+456*i/(rows.length-1),y=v=>128-(v-low)*112/(high-low||1);
  const lines=svgNode('svg',{viewBox:'0 0 480 144',role:'img','aria-label':'三条同基准累计涨跌幅曲线'});
  for(let j=0;j<3;j++)lines.append(svgNode('polyline',{points:paths.map((v,i)=>x(i)+','+y(v[j])).join(' '),fill:'none',stroke:colors[j],'stroke-width':2}));
  const cursor=svgNode('line',{y1:8,y2:134,stroke:'currentColor','stroke-dasharray':'3 3'});
  lines.append(cursor);
  const slider=h('input',{type:'range',min:0,max:rows.length-1,value:rows.length-1,'aria-label':'同步查看交易日'}),out=h('output',{});
  function inspect(i){
   cursor.setAttribute('x1',x(i));cursor.setAttribute('x2',x(i));slider.value=i;
   out.textContent=rows[i].date+' · '+[code,base.sector,'全A'].map((name,j)=>name+' '+format(paths[i][j],2)+'%').join(' / ')+' · 最晚取得 '+dateTime(rows[i].knownAt);
  }
  slider.addEventListener('input',()=>inspect(Number(slider.value)));
  lines.addEventListener('pointerdown',event=>{
   const p=lines.createSVGPoint();p.x=event.clientX;p.y=event.clientY;
   const at=p.matrixTransform(lines.getScreenCTM().inverse()).x;
   inspect(Math.max(0,Math.min(rows.length-1,Math.round((at-12)*(rows.length-1)/456))));
  });
  inspect(rows.length-1);
  const ratios=rows.map(r=>r.prices[1]/r.prices[2]);
  const points=ratios.slice(1).map((r,i)=>[100*(r/ratios[0]-1),100*(r/ratios[i]-1)]);
  const span=j=>Math.max(.001,...points.map(p=>Math.abs(p[j])));
  const sx=span(0),sy=span(1),xy=p=>[160+110*p[0]/sx,90-65*p[1]/sy];
  const rotation=svgNode('svg',{viewBox:'0 0 320 180',role:'img','aria-label':'板块相对全A强度与相邻观测动量轨迹'});
  rotation.append(svgNode('path',{d:'M20 90H300 M160 12V168',stroke:'currentColor',opacity:.4}),
   svgNode('polyline',{points:points.map(p=>xy(p).join(',')).join(' '),fill:'none',stroke:colors[1],'stroke-width':2}));
  for(const [x,y,text] of [[18,17,'改善'],[265,17,'领先'],[18,169,'落后'],[265,169,'减弱']]){
   const label=svgNode('text',{x,y,fill:'currentColor','font-size':12});label.textContent=text;rotation.append(label);
  }
  const [cx,cy]=xy(points.at(-1));rotation.append(svgNode('circle',{cx,cy,r:4,fill:colors[0]}));
  host.append(h('p',{},base.date+' 起点为 0% · 未复权收盘 · '+base.sources.join(' / ')),lines,slider,out,
   h('h4',{},base.sector+'相对全A的轮动'),rotation,h('small',{},'横轴为板块与全A价格比相对起点的变化，纵轴为该比值相对上次共同观测的变化。圆点为 '+rows.at(-1).date+'。'));
 });
 return host;
}
