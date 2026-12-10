import {h} from './common.mjs';
export default ()=>h('div',{},h('div',{class:'risk-box'},h('div',{class:'risk-label'},'证据不足 / UNKNOWN'),h('h3',{},'风险状态尚未核验'),h('p',{},'缺少风险证据不等于没有风险；原执行门禁保持。')),
 h('ul',{class:'risk-list'},[['数据时效','未读取'],['信号有效性','未读取'],['重大风险','待原门禁核验']].map(([a,b])=>h('li',{},h('span',{},a),h('b',{},b)))));
