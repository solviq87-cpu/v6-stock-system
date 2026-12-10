import {h,brief} from './common.mjs';
export default ()=>h('div',{},brief('等待原策略结果','未取得正式扫描回执，不能把缺失当作零入选。'),h('div',{class:'flow'},h('span',{},'条件'), '→',h('span',{},'证据'), '→',h('span',{},'原结论')),
 h('div',{class:'tags'},h('span',{class:'tag'},'命中名单待读取'),h('span',{class:'tag'},'共用报价待核对')));
