import {h,format} from './ui.js';
const count=n=>Number.isSafeInteger(n)&&n>=0;
const text=s=>typeof s==='string'&&s.trim()&&s.length<=160;
const day=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
export function readMainline(value){
 if(!value||!Array.isArray(value.items))return null;
 const raw=value.sourceDay;
 const sourceDay=typeof raw==='string'?raw.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'):raw;
 const incomplete=Array.isArray(value.incompleteGroups)&&value.incompleteGroups.length>0;
 const groups=incomplete?value.incompleteGroups:value.items;
 return {incomplete,clock:text(value.time)?value.time:null,day:day(sourceDay)?sourceDay:day(value.day)?value.day:null,source:text(value.source)?value.source:null,rows:groups.filter(r=>text(r?.sector)),total:groups.length};
}
// Keep original aggregation/order. A clock without a date cannot prove a
// current observation, and one snapshot cannot establish sector rotation.
export function mainlineReadout(value,ctx){
 const data=readMainline(value),node=h('div',{class:'fy-mainline-readout','data-mainline-readout':true});
 if(!data){node.append(h('p',{class:'fy-note'},'主线聚合尚未提供；不能由空数据判断没有主线。'));return node;}
 node.append(h('p',{class:'fy-note'},'原涨停样本聚合 · '+(data.clock?'原聚合时钟 '+data.clock:'聚合时钟未知')+' · 原来源日 '+(data.day||'未提供')+' · '+(data.source||'逐条行情来源待核验')+'；保留原记录，不据此认证当前行情。'),
  h('p',{class:'fy-muted'},'顺序、涨停家数及连板高度沿原后台。本页不重算强弱或推断龙头资格；本读出只消费单次聚合，热点轮动须有独立的同源时序依据。'));
 if(data.incomplete)node.append(h('p',{class:'fy-note'},'连续板位不全，主线排名待核验。下列为未排名的原始分组，未知板位不计作首板。'));
 const rows=h('div',{class:'fy-mainline-grid'});
 for(const row of data.rows.slice(0,20)){
  const stocks=Array.isArray(row.stocks)?row.stocks.filter(s=>/^\d{6}$/.test(s?.code||'')):[];
  rows.append(h('article',{class:'fy-mainline-sector','data-fy-card-kind':'sector'},h('h3',{},row.sector),
   h('dl',{class:'fy-card-facts'},[['原涨停家数',row.count],['原最高连板',row.maxLb],['原连板总高度',row.lbSum]].map(([label,n])=>h('div',{},h('dt',{},label),h('dd',{},count(n)?format(n,0):'未知')))),
   h('p',{class:'fy-muted'},'原排序关联个股'),h('div',{class:'fy-toolbar'},...stocks.slice(0,20).map(stock=>h('button',{type:'button',class:'fy-button quiet',onClick:e=>{if(!ctx.signal?.aborted)ctx.selectStock?.(stock.code,ctx.findStock?.(stock.code),e.currentTarget);}},(stock.name||stock.code)+' '+stock.code+(count(stock.lb)?' · 原连板 '+stock.lb:'')))),
   !stocks.length?h('p',{},'该聚合未返回可核对的个股引用。'):null,
   h('small',{class:'fy-muted'},'资金字段缺少单位及源时点时，不作为已核验资金流展示。')));
 }
 node.append(rows);
 if(!data.total)node.append(h('p',{},'原聚合返回 0 项；不证明扫描或板块覆盖完整。'));
 if(data.rows.length!==data.total)node.append(h('p',{},data.total-data.rows.length+' 项板块身份不完整，未补造名称。'));
 if(data.rows.length>20)node.append(h('p',{},'本页显示前20项原聚合，完整原记录仍在下方。'));
 return node;
}
