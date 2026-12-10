import {h,subtitle} from './common.mjs';
export default ()=>h('div',{},h('div',{class:'index-grid'},['上证指数','深证成指','创业板指'].map(name=>h('div',{class:'index-cell'},h('div',{class:'label'},name),h('div',{class:'number'},'—'),h('div',{class:'pending'},'原始报价待读取')))),
 h('div',{class:'market-context'},h('span',{},'上涨 / 下跌 ',h('b',{},'待核验')),h('span',{},'成交额 ',h('b',{},'待核验')),h('span',{},'交易日 ',h('b',{},'未提供'))),subtitle('全市场事实与策略结论分层呈现。'));
