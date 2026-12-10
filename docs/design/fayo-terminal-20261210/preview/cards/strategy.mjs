import {h,row,subtitle} from './common.mjs';
export default ()=>h('div',{},row('策略版本','未读取'),row('适用市场环境','等待原策略声明'),row('必要 / 可选依赖','等待原规则依据'),h('table',{class:'data-table'},h('thead',{},h('tr',{},['应扫描','有效数据','排除','正式入选'].map(s=>h('th',{scope:'col'},s)))),h('tbody',{},h('tr',{},h('td',{colspan:4},'未取得逐策略漏斗，不能认定合法零结果')))),subtitle('不在前端改变参数、评分或入选条件。'));
