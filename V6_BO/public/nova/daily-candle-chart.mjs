import {h,format} from './ui.js';

// Input must have passed the existing business receipt reader. This component
// neither fills missing sessions nor derives a new quote or trading signal.
export function dailyCandleChart(rows,{code=''}={}){
 const width=300,height=72,pad=5,low=Math.min(...rows.map(r=>r.low)),high=Math.max(...rows.map(r=>r.high)),span=high-low||1;
 const y=v=>pad+(high-v)/span*(height-2*pad),step=(width-2*pad)/rows.length;
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox',`0 0 ${width} ${height}`);svg.setAttribute('role','img');
 svg.setAttribute('aria-label',`${code} 实际历史日 K 线，前复权，单位元；逐日数据见下方表格`);
 const element=(tag,attrs)=>{const n=document.createElementNS(svg.namespaceURI,tag);for(const [k,v]of Object.entries(attrs))n.setAttribute(k,v);return n;};
 for(const [i,r]of rows.entries()){
  const color=r.close>r.open?'var(--sf-up,#ed94bc)':r.close<r.open?'var(--sf-down,#69cbb0)':'var(--product-muted,#acb9cf)',x=pad+step*(i+.5);
  const group=element('g',{}),title=element('title',{});
  title.textContent=`${r.date} 开 ${format(r.open)} 高 ${format(r.high)} 低 ${format(r.low)} 收 ${format(r.close)} 元`;
  group.append(title,element('line',{x1:x,x2:x,y1:y(r.high),y2:y(r.low),stroke:color,'stroke-width':1}),
   element('rect',{x:x-step*.3,y:Math.min(y(r.open),y(r.close)),width:Math.max(1,step*.6),height:Math.max(1,Math.abs(y(r.open)-y(r.close))),fill:color}));
  svg.append(group);
 }
 const columns=[['date','交易日'],['open','开盘'],['high','最高'],['low','最低'],['close','收盘']];
 const disclosure=h('details',{class:'fy-candle-data'},h('summary',{},'逐日价格 · 数据表'),
  h('div',{class:'fy-candle-scroll',tabindex:'0',role:'region','aria-label':`${code} 历史价格表，可横向滚动`},
   h('table',{},h('caption',{},`${code} · 前复权 · 单位：元 · 日线日期（非连续实时行情）`),
    h('thead',{},h('tr',{},columns.map(([,label])=>h('th',{scope:'col'},label)))),
    h('tbody',{},rows.map(r=>h('tr',{},columns.map(([key],i)=>h(i?'td':'th',i?{}:{scope:'row'},i?format(r[key]):r[key]))))))));
 return h('div',{class:'fy-candle-chart'},svg,
  h('div',{class:'fy-candle-range','aria-hidden':'true'},h('span',{},rows[0].date),h('span',{},rows.at(-1).date)),disclosure);
}
