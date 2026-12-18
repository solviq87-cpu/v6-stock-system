// 第十六批（423条第五轮收尾）：模块08通知8 + 模块12验收交付4 + 全423四态总清单
export const MODULE08_IDS=[{"id": "C11", "title": "推送记录与回执 · 以 log 和单条真实回执为准。受理、拒绝、超时、未知与终端确认分列"}, {"id": "FD013", "title": "C11 GET /api/push-log log[]"}, {"id": "FD014", "title": "C11 GET /api/push-log count"}, {"id": "FD015", "title": "C11 GET /api/push-log shown"}, {"id": "FD016", "title": "C11 GET /api/push-log sentToday"}, {"id": "FD017", "title": "C11 GET /api/push-log result"}, {"id": "FN050", "title": "pushLog · 推送记录 GET /api/push-log"}, {"id": "RT048", "title": "/api/push-log 路由权限及异常边界 GET E"}];
export const MODULE12_IDS=[{"id": "REPORT03", "title": "全部卡片逐项验收清单"}, {"id": "REPORT04", "title": "全部应展示指标与证据核对"}, {"id": "REPORT08", "title": "手机端及电脑端验收"}, {"id": "REPORT11", "title": "原有功能保留与迁移"}];
export const MODULE08_FIELDS=[{"id": "FD013", "cards": "C11", "method": "GET", "route": "/api/push-log", "path": "log[]", "label": "FD013 log[]"}, {"id": "FD014", "cards": "C11", "method": "GET", "route": "/api/push-log", "path": "count", "label": "FD014 count"}, {"id": "FD015", "cards": "C11", "method": "GET", "route": "/api/push-log", "path": "shown", "label": "FD015 shown"}, {"id": "FD016", "cards": "C11", "method": "GET", "route": "/api/push-log", "path": "sentToday", "label": "FD016 sentToday"}, {"id": "FD017", "cards": "C11", "method": "GET", "route": "/api/push-log", "path": "result", "label": "FD017 result"}];
export const MODULE12_FIELDS=[];
import {safeText,getPath,fieldView} from './muse-wiring-batch13.mjs';
export {safeText,getPath,fieldView};
const missing=v=>v===undefined||v===null||(typeof v==='number'&&Number.isNaN(v));
const show=v=>missing(v)?'—':safeText(v);
// sol产出经审查修正：状态归一化未知不算成功、敏感键不输出、count与log行数不一致保留原值不改写
const STATUS={accepted:'accepted',ok:'accepted',sent:'accepted',rejected:'rejected',failed:'rejected',timeout:'timeout',confirmed:'confirmed',delivered:'confirmed'};
export function pushLogView(p={},opts={}){
 if(opts.role&&opts.role!=='edit')return{allowed:false,rows:[],count:'—',reason:'查看角色不请求推送记录（GET E）'};
 const seen=new Set();const rows=[];const tally={accepted:0,rejected:0,timeout:0,unknown:0,confirmed:0};
 for(const r of Array.isArray(p.log)?p.log:[]){
  if(!r||typeof r!=='object')continue;
  const key=String(r.id??((r.ts??'')+'|'+(r.channel??'')+'|'+(r.status??r.result??'')));
  if(seen.has(key))continue;seen.add(key);
  const st=STATUS[String(r.status??r.result??'').toLowerCase()]||'unknown';tally[st]++;
  rows.push({idText:show(r.id),ts:show(r.ts??r.time),channel:show(r.channel),state:st,
   codeText:show(r.code),reason:show(r.reason??r.error)});}
 return{allowed:true,rows,tally,count:show(p.count),shown:show(p.shown),sentToday:show(p.sentToday),
  result:show(p.result),rowCount:rows.length,
  countMismatch:!missing(p.count)&&Number(p.count)!==rows.length};}
export function reportView(items=[]){
 const states=['done-view','pending-verify','pending-backend','not-developed'];
 const counts={};for(const s of states)counts[s]=0;const byModule={};
 for(const it of items){if(!it||!states.includes(it.state))continue;counts[it.state]++;
  byModule[it.module]=byModule[it.module]||{total:0};byModule[it.module].total++;
  byModule[it.module][it.state]=(byModule[it.module][it.state]||0)+1;}
 const total=states.reduce((a,s)=>a+counts[s],0);
 return{total,counts,byModule,remaining:total-counts['done-view']};}
