import {h,row} from './common.mjs';
export default ()=>h('div',{},row('正式信号','等待原始回执'),row('飞书受理','尚未读取'),row('设备送达','未确认'),h('p',{class:'card-subtitle'},'未连接通知数据，不发送测试消息。'));
