import {h,brief} from './common.mjs';
export default ()=>h('div',{},brief('形态证据待读取','形态、周期、命中时点与对应K线必须来自同一原始记录。'),h('div',{class:'tags'},['原形态名称','周期与复权','量价支持','反对与风险'].map(t=>h('span',{class:'tag'},t+' · 未提供'))),h('p',{class:'card-subtitle'},'形态条件不等于独立上涨概率；不以新绘图推导或改写原信号。'));
