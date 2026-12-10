import {h,scope} from './common.mjs';
export default selection=>{
 const stage=h('div',{class:'chart-stage',role:'img','aria-label':'无可核实行情，未绘制价格或成交量'},h('div',{},h('h3',{},selection?scope(selection):'先选择证券'),h('p',{},'原行情数据尚未连接，保留图表与数据表入口。')));
 const buttons=['日K','周K','月K'].map((label,i)=>h('button',{type:'button','aria-pressed':String(i===0),onClick:e=>{for(const b of buttons)b.setAttribute('aria-pressed',String(b===e.currentTarget));}},label));
 return h('div',{},h('div',{class:'chart-tools',role:'group','aria-label':'图表周期'},...buttons,h('span',{class:'unit'},'前复权 · 价格：元 / 成交量：手')),
 stage,h('div',{class:'axis'},h('span',{},selection?.from||'起始日待选择'),h('span',{},'日线日期 · 非持续实时报价'),h('span',{},selection?.to||'结束日待选择')),
 h('p',{class:'chart-caption'},'数据缺口如实显示；不补造走势，不以插值制造价格。'),
 h('details',{},h('summary',{},'逐日价格与成交量'),h('p',{class:'help-text'},'尚未取得同证券、同时间区间的原始行情记录。')));
};
