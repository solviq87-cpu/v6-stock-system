import {h,row} from './common.mjs';
export default ()=>h('div',{},h('div',{class:'health-header'},h('div',{},h('strong',{},'界面预览已就绪'),h('p',{},h('small',{},'仅代表本页可交互')))),row('行情采集','未连接'),row('后台任务','未连接'),row('生产健康','未核验'));
