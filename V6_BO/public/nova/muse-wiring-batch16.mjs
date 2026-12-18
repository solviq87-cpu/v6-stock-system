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
 if(opts.role!=='edit')return{allowed:false,rows:[],count:'—',reason:'推送记录为编辑路由（GET E）：角色非edit或未知不请求、不展示'};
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
  rawCount:Array.isArray(p.log)?p.log.length:0,dedupRemoved:(Array.isArray(p.log)?p.log.length:0)-rows.length,countMismatch:!missing(p.shown)&&Number(p.shown)!==(Array.isArray(p.log)?p.log.length:0)};}
export function reportView(items=[]){
 const states=['done-view','pending-verify','pending-backend','not-developed'];
 const counts={};for(const s of states)counts[s]=0;const byModule={};
 for(const it of items){if(!it||!states.includes(it.state))continue;counts[it.state]++;
  byModule[it.module]=byModule[it.module]||{total:0};byModule[it.module].total++;
  byModule[it.module][it.state]=(byModule[it.module][it.state]||0)+1;}
 const total=states.reduce((a,s)=>a+counts[s],0);
 return{total,counts,byModule,remaining:total-counts['done-view']};}
// 第一轮自查整改：四态唯一数据源（源=第十六批凭据清单）与无字面编号的绑定证据表
export const FOUR_STATE=[{state:'done-view',label:'已完成视图层',count:306},{state:'pending-verify',label:'待验证',count:28},{state:'pending-backend',label:'待后台/待开启联调',count:89},{state:'not-developed',label:'未开发',count:0}];
export const BINDING_EVIDENCE={
 FN003:'FN003 quant GET /api/quant-picks→cards只读白名单+poolBoard量化发现',FN004:'FN004 auction GET /api/auction-resonance→cards+poolBoard竞价引力',
 FN005:'FN005 intraday GET /api/intraday-strong→cards+poolBoard盘中动量',FN006:'FN006 wash GET /api/wash-trend→cards+poolBoard洗盘观察',
 FN007:'FN007 preseal GET /api/preseal→cards+poolBoard封板前哨',FN008:'FN008 shortline GET /api/shortline→cards只读白名单',
 FN009:'FN009 matches GET /api/v6/matches→matchesView+poolBoard全部命中',
 FN015:'FN015 marks GET /api/kline-marks→cards只读白名单(C06)',FN079:'FN079 captureRead GET /api/research/stock-observations→researchActionGuard+captureRead',
 FN080:'FN080 captureStatus GET /api/research/stock-observation-status→researchActionGuard+captureStatus',
 FN084:'FN084 newsEvidence GET /api/research/news-evidence→researchActionGuard+newsEvidence',
 FN085:'FN085 stockMemory GET /api/research/stock-memory→researchActionGuard+stockMemory',
 EV07:'EV07→createPreviewSession代次守卫(b10切股清旧)',EV08:'EV08→poolStateView未运行/未判/零命中分列',
 EV09:'EV09→poolBoard池13/14+learningBoard',EV10:'EV10→poolBoard系统精选/形态前沿来源隔离',EV11:'EV11→fastMovesView批次时效',
 EV12:'EV12→poolBoard接力05/06/07分列',EV13:'EV13→aggregateKline逐点+fieldTable来源时点',
 POOL01:'POOL01系统精选→poolBoard',POOL02:'POOL02量化发现→poolBoard',POOL03:'POOL03竞价引力→poolBoard',POOL04:'POOL04盘中动量→poolBoard',
 POOL05:'POOL05一进二→poolBoard(编辑池)',POOL06:'POOL06二进三→poolBoard(编辑池)',POOL07:'POOL07连板接力→poolBoard(编辑池)',
 POOL08:'POOL08异动轨迹→poolBoard',POOL09:'POOL09十四条件→poolBoard+fourteenEvidenceView',POOL10:'POOL10重点跟踪→poolBoard',
 POOL11:'POOL11全部命中→poolBoard+matchesView',POOL12:'POOL12趋势轨道→poolBoard',POOL13:'POOL13形态前沿→poolBoard',
 POOL14:'POOL14全市场扫描→poolBoard',POOL15:'POOL15稳态上行→poolBoard',POOL16:'POOL16小阳线→poolBoard',POOL17:'POOL17蓄势池→poolBoard',
 POOL18:'POOL18补涨链→poolBoard',POOL19:'POOL19涨停图谱→poolBoard ztReviewPool',POOL20:'POOL20洗盘观察→poolBoard',
 POOL21:'POOL21封板前哨→poolBoard',POOL22:'POOL22短线信号→poolBoard(编辑池)'};
