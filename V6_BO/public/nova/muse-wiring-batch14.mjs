// 第十四批：模块06雷达板块48 + 模块09复盘学习45（交接原文编号）
export const MODULE06_IDS=[{"id": "FN082", "title": "sectorCapture · 采集板块 POST /api/research/public-sectors"}, {"id": "FN083", "title": "sectorRelations · 板块关联采集 POST /api/research/sector-capture-relations"}, {"id": "FN010", "title": "indices · 指数雷达 GET /api/reference-indexes"}, {"id": "C02", "title": "市场脉冲 · 同一批次核对两端指数、涨跌家数、样本范围和更新时间，缺数保留未判定"}, {"id": "C04", "title": "竞价复盘 · 同代码与竞价日核对冻结信号、日线字段和下个交易日，缺档显示原因"}, {"id": "C17", "title": "板块主线与指数 · 板块日期只传一次，与成分生效范围、个股、指数交易日匹配"}, {"id": "C18", "title": "ETF 及大资金 · 资金金额和比例带单位、来源、时钟，不能把估计值当作成交记录"}, {"id": "C19", "title": "政策事件与新闻公告 · 区分发布时间与可知时间，撤回、失效、缺源时不得生成确定判断"}, {"id": "C38", "title": "机会雷达与异动盯盘 · 雷达接收与异动订阅区分。目标身份、启用状态和支持的触发条件必须可回读"}, {"id": "FD096", "title": "C18 GET /api/research/deep/capital-policy result"}, {"id": "FD097", "title": "C18 GET /api/research/deep/capital-policy result.mode"}, {"id": "FD098", "title": "C18 GET /api/research/deep/capital-policy result.researchOnly"}, {"id": "FD099", "title": "C18 GET /api/research/deep/capital-policy result.canNotify"}, {"id": "FD100", "title": "C18 GET /api/research/deep/capital-policy result.canTrade"}, {"id": "FD124", "title": "C38 GET /api/opportunity-radar/receiver result.receiver.status"}, {"id": "FD125", "title": "C38 GET /api/opportunity-radar/receiver result.receiver.revision"}, {"id": "FD126", "title": "C38 GET /api/opportunity-radar/receiver result.receiver.focus"}, {"id": "FD127", "title": "C38 GET /api/opportunity-radar/receiver result.receiver.preferences.minimumPriority"}, {"id": "FD128", "title": "C38 POST /api/opportunity-radar/receiver result.receiver.status"}, {"id": "FD129", "title": "C38 POST /api/opportunity-radar/receiver result.receiver.revision"}, {"id": "FD130", "title": "C38 POST /api/opportunity-radar/receiver result.receiver.focus"}, {"id": "FD131", "title": "C38 POST /api/opportunity-radar/receiver result.receiver.preferences.minimumPriority"}, {"id": "FN016", "title": "auctionLog · 竞价复盘列表 GET /api/auction-log"}, {"id": "FN017", "title": "auctionReview · 竞价原分时与次日表现 GET /api/auction-review"}, {"id": "FN081", "title": "sectorSaved · 读取板块档案 GET /api/research/public-sectors"}, {"id": "R04", "title": "R04 公开扫描批次统计 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R05", "title": "R05 过期状态识别 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R14", "title": "R14 实时运行日志 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R15", "title": "R15 动态策略扫描界面 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R17", "title": "R17 策略因子评分可视化 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R18", "title": "R18 每日信号战绩统计 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R20", "title": "R20 策略历史表现排行 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "R22", "title": "R22 手机与电脑双端 · Radar→原24项对应（高级/详情按需展开）"}, {"id": "REVIEW02", "title": "02 涨停池 · 复盘绩效→13项目录→涨停池"}, {"id": "REVIEW03", "title": "03 炸板池 · 复盘绩效→13项目录→炸板池"}, {"id": "REVIEW04", "title": "04 跌停分析 · 复盘绩效→13项目录→跌停分析"}, {"id": "REVIEW05", "title": "05 连板梯队 · 复盘绩效→13项目录→连板梯队"}, {"id": "REVIEW06", "title": "06 题材主线 · 复盘绩效→13项目录→题材主线"}, {"id": "REVIEW07", "title": "07 龙头榜 · 复盘绩效→13项目录→龙头榜"}, {"id": "REVIEW08", "title": "08 集合竞价复盘 · 复盘绩效→13项目录→集合竞价复盘"}, {"id": "RT002", "title": "/api/auction-log 路由权限及异常边界 GET V"}, {"id": "RT004", "title": "/api/auction-review 路由权限及异常边界 GET V"}, {"id": "RT008", "title": "/api/close-review-evidence 路由权限及异常边界 GET E"}, {"id": "RT010", "title": "/api/decision-center 路由权限及异常边界 GET M"}, {"id": "RT013", "title": "/api/decision-sector-context 路由权限及异常边界 GET V"}, {"id": "RT050", "title": "/api/reference-indexes 路由权限及异常边界 GET V"}, {"id": "RT067", "title": "/api/research/deep/capital-policy 路由权限及异常边界 GET E"}, {"id": "RT090", "title": "/api/review-detail 路由权限及异常边界 GET V"}];
export const MODULE09_IDS=[{"id": "FN019", "title": "backtestStart · 启动原历史回测 POST /api/backtest"}, {"id": "FN077", "title": "workspaceWrite · 研究复核/偏好/模板/预测封存 POST /api/research/workspace"}, {"id": "FN093", "title": "publicFactors · 因子计算 POST /api/research/public-factors"}, {"id": "FN108", "title": "diskScan · 磁盘扫描 POST /api/research/disk-scan"}, {"id": "FD152", "title": "C23、C37 GET /api/decision-center/pick-review result.day"}, {"id": "C21", "title": "AI 研究与因子 · 当前模型、样本外验证、缺失因子与未启用功能分别列示"}, {"id": "C22", "title": "历史回测 · 核对任务身份和结果归属，查询取消不能显示已停止后台作业"}, {"id": "C23", "title": "复盘进化与学习 · 按原交易日和 days 键核对五期限，未到期、无法估值与已观察零变化分列"}, {"id": "C24", "title": "研究档案 · 指定工作台 mode 后再读，标明原件、来源与不可用原因"}, {"id": "C30", "title": "自适应与完整实验 · 验证任务、进度、失败和完成时点，关闭页面不等于终止后台任务"}, {"id": "C31", "title": "缓存磁盘实验 · 区分扫描、缓存及持久化，写入须确认并回读，失败保留原状态"}, {"id": "C32", "title": "模型运行与容量检测 · 资源不足时展示拒绝原因和上次成功，实验可用性与生产就绪分列"}, {"id": "C37", "title": "决策中心与每日选股复盘 · 按决策、批次和版本追踪入选、拒绝、待回验及实际到账结果，保留分母"}, {"id": "C39", "title": "投资助手 · 只读预览与配置保存分开。历史不可用或分页变化时不显示空历史与送达"}, {"id": "EV06", "title": "复盘结论和图表逐值回查当时原始记录"}, {"id": "FD153", "title": "C23、C37 GET /api/decision-center/pick-review result.status"}, {"id": "FD154", "title": "C23、C37 GET /api/decision-center/pick-review result.asOf"}, {"id": "FD155", "title": "C23、C37 GET /api/decision-center/pick-review result.rows[].code"}, {"id": "FD156", "title": "C23、C37 GET /api/decision-center/pick-review result.rows[].freezeHash"}, {"id": "FD157", "title": "C23、C37 GET /api/decision-center/pick-review result.rows[].price"}, {"id": "FD158", "title": "C23、C37 GET /api/decision-center/pick-review result.rows[].windows[]"}, {"id": "FN076", "title": "workspaceRead · 研究档案分页/回放/导出 GET /api/research/workspace"}, {"id": "FN092", "title": "agentStatus · 研究代理状态 GET /api/research/agent-status"}, {"id": "FN094", "title": "adaptiveLatest · 最近自适应研究 GET /api/research/adaptive-latest"}, {"id": "FN098", "title": "learnRead · 学习状态 GET /api/learn-status"}, {"id": "FN100", "title": "runtimeRead · 研究运行条件 GET /api/research/learning-runtime"}, {"id": "FN101", "title": "runtimeProbe · 本地模型检查 POST /api/research/learning-runtime"}, {"id": "FN102", "title": "capabilities · 研究容量 GET /api/research/capabilities"}, {"id": "FN105", "title": "cacheScan · 内存扫描 POST /api/research/cache-scan"}, {"id": "REVIEW01", "title": "01 每日市场复盘 · 复盘绩效→13项目录→每日市场复盘"}, {"id": "REVIEW09", "title": "09 每日选股复盘 · 复盘绩效→13项目录→每日选股复盘"}, {"id": "REVIEW10", "title": "10 持续性复盘 · 复盘绩效→13项目录→持续性复盘"}, {"id": "REVIEW11", "title": "11 策略复盘 · 复盘绩效→13项目录→策略复盘"}, {"id": "REVIEW12", "title": "12 明日观察计划 · 复盘绩效→13项目录→明日观察计划"}, {"id": "REVIEW13", "title": "13 历史复盘 · 复盘绩效→13项目录→历史复盘"}, {"id": "RT012", "title": "/api/decision-center/pick-review 路由权限及异常边界 GET E"}, {"id": "RT020", "title": "/api/investment-assistant 路由权限及异常边界 GET E"}, {"id": "RT021", "title": "/api/investment-assistant/history 路由权限及异常边界 GET E"}, {"id": "RT024", "title": "/api/learn-fused 路由权限及异常边界 GET E"}, {"id": "RT026", "title": "/api/learnall-status 路由权限及异常边界 GET E"}, {"id": "RT057", "title": "/api/research/adaptive-latest 路由权限及异常边界 GET E"}, {"id": "RT059", "title": "/api/research/agent-status 路由权限及异常边界 GET E"}, {"id": "RT060", "title": "/api/research/automatic-evidence 路由权限及异常边界 GET E"}, {"id": "RT063", "title": "/api/research/capabilities 路由权限及异常边界 GET E"}, {"id": "RT066", "title": "/api/research/deep 路由权限及异常边界 GET E"}];
export const MODULE06_FIELDS=[{"id": "FD096", "cards": "C18", "method": "GET", "route": "/api/research/deep/capital-policy", "path": "result", "label": "FD096 result"}, {"id": "FD097", "cards": "C18", "method": "GET", "route": "/api/research/deep/capital-policy", "path": "result.mode", "label": "FD097 result.mode"}, {"id": "FD098", "cards": "C18", "method": "GET", "route": "/api/research/deep/capital-policy", "path": "result.researchOnly", "label": "FD098 result.researchOnly"}, {"id": "FD099", "cards": "C18", "method": "GET", "route": "/api/research/deep/capital-policy", "path": "result.canNotify", "label": "FD099 result.canNotify"}, {"id": "FD100", "cards": "C18", "method": "GET", "route": "/api/research/deep/capital-policy", "path": "result.canTrade", "label": "FD100 result.canTrade"}, {"id": "FD124", "cards": "C38", "method": "GET", "route": "/api/opportunity-radar/receiver", "path": "result.receiver.status", "label": "FD124 result.receiver.status"}, {"id": "FD125", "cards": "C38", "method": "GET", "route": "/api/opportunity-radar/receiver", "path": "result.receiver.revision", "label": "FD125 result.receiver.revision"}, {"id": "FD126", "cards": "C38", "method": "GET", "route": "/api/opportunity-radar/receiver", "path": "result.receiver.focus", "label": "FD126 result.receiver.focus"}, {"id": "FD127", "cards": "C38", "method": "GET", "route": "/api/opportunity-radar/receiver", "path": "result.receiver.preferences.minimumPriority", "label": "FD127 result.receiver.preferences.minimumPriority"}, {"id": "FD128", "cards": "C38", "method": "POST", "route": "/api/opportunity-radar/receiver", "path": "result.receiver.status", "label": "FD128 result.receiver.status"}, {"id": "FD129", "cards": "C38", "method": "POST", "route": "/api/opportunity-radar/receiver", "path": "result.receiver.revision", "label": "FD129 result.receiver.revision"}, {"id": "FD130", "cards": "C38", "method": "POST", "route": "/api/opportunity-radar/receiver", "path": "result.receiver.focus", "label": "FD130 result.receiver.focus"}, {"id": "FD131", "cards": "C38", "method": "POST", "route": "/api/opportunity-radar/receiver", "path": "result.receiver.preferences.minimumPriority", "label": "FD131 result.receiver.preferences.minimumPriority"}];
export const MODULE09_FIELDS=[{"id": "FD152", "cards": "C23、C37", "method": "GET", "route": "/api/decision-center/pick-review", "path": "result.day", "label": "FD152 result.day"}, {"id": "FD153", "cards": "C23、C37", "method": "GET", "route": "/api/decision-center/pick-review", "path": "result.status", "label": "FD153 result.status"}, {"id": "FD154", "cards": "C23、C37", "method": "GET", "route": "/api/decision-center/pick-review", "path": "result.asOf", "label": "FD154 result.asOf"}, {"id": "FD155", "cards": "C23、C37", "method": "GET", "route": "/api/decision-center/pick-review", "path": "result.rows[].code", "label": "FD155 result.rows[].code"}, {"id": "FD156", "cards": "C23、C37", "method": "GET", "route": "/api/decision-center/pick-review", "path": "result.rows[].freezeHash", "label": "FD156 result.rows[].freezeHash"}, {"id": "FD157", "cards": "C23、C37", "method": "GET", "route": "/api/decision-center/pick-review", "path": "result.rows[].price", "label": "FD157 result.rows[].price"}, {"id": "FD158", "cards": "C23、C37", "method": "GET", "route": "/api/decision-center/pick-review", "path": "result.rows[].windows[]", "label": "FD158 result.rows[].windows[]"}];

import {safeText,getPath,fieldView} from './muse-wiring-batch13.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';
import {stripSensitive} from './muse-wiring-sensitive.mjs';
const badPayload=p=>!p||typeof p!=='object'||Array.isArray(p)||!!payloadRejection(p);
const isObj=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const code6=v=>typeof v==='string'&&/^\d{6}$/.test(v);
const simFlag=r=>isObj(r)&&(r.simulated===true||r.isSimulated===true||r.demo===true||(typeof r.source==='string'&&/mock|simulat|demo|fixture/i.test(r.source)));
const pctOk=v=>v===undefined||v===null||(typeof v==='number'&&Number.isFinite(v)&&v>=-35&&v<=35);
const validDay=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const shDay=ms=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));
const badGenAt=(v,now)=>v!==undefined&&v!==null&&(!Number.isFinite(Date.parse(v))||Date.parse(v)>now+300000);
export {safeText,getPath,fieldView};
const missing=v=>v===undefined||v===null||(typeof v==='number'&&Number.isNaN(v));
const show=v=>missing(v)?'—':safeText(v);
export function actionGuard(role,method){const m=String(method||'').toUpperCase();const known=['GET','POST'].includes(m);const allowed=known&&((role==='edit')||(role==='view'&&m==='GET'));return{allowed,auto:false,reason:allowed?null:'默认拒绝：未知方法/角色或查看角色写操作'};}
export function radarView(p={},opts={}){
 if(badPayload(p))return{state:'error',batches:[],rows:[],count:null,rejected:0};
 opts=isObj(opts)?opts:{};
 const now=opts.now?Date.parse(opts.now):Date.now();
 if(!Number.isFinite(now)||badGenAt(p.generatedAt??p.updatedAt,now))return{state:'error',batches:[],rows:[],count:null,rejected:0};
 const batches=(Array.isArray(p.batches)?p.batches:[]).filter(isObj).map(b=>{
  const at=Date.parse(b.at??b.asOf??b.createdAt);const exp=Date.parse(b.expiresAt??b.staleAt);
  const freshness=!Number.isFinite(at)?'unknown':at>now?'future':!Number.isFinite(exp)?'unknown':exp<now?'stale':'fresh';
  return{...stripSensitive(b),freshness,live:freshness==='fresh'};});
 const seen=new Map();const rows=[];let rejected=0;
 for(const r of Array.isArray(p.rows)?p.rows:[]){
  if(!isObj(r)||!code6(r.code)||simFlag(r)||!pctOk(r.pct)||!pctOk(r.changePct)||
     (r.value!==undefined&&r.value!==null&&(typeof r.value!=='number'||!Number.isFinite(r.value)))){rejected++;continue;}
  const k=r.code+' '+(r.condition??'');
  if(seen.has(k)){if(seen.get(k)!==r.value)rejected++;continue;}
  seen.set(k,r.value);
  rows.push({...stripSensitive(r),codeText:show(r.code),conditionText:show(r.condition),valueText:show(r.value)});}
 const staleOnly=batches.length>0&&!batches.some(b=>b.live);
 const state=!Array.isArray(p.rows)?'missing':rejected&&!rows.length?'error':rejected||staleOnly?'partial':rows.length?'ready':'empty';
 return{state,batches,rows,count:Array.isArray(p.rows)?rows.length:null,rejected};}
export function receiverView(getP={},postP=null){
 if(badPayload(getP))return{state:'error',status:'—',revision:'—',focus:'—',minimumPriority:'—',conflict:false,conflicts:[],invalid:[]};
 const g=getPath(getP,'result.receiver')||{};const p=postP&&isObj(postP)?getPath(postP,'result.receiver')||{}:null;
 const fields=[['status','status'],['revision','revision'],['focus','focus'],['minimumPriority','preferences.minimumPriority']];
 const conflicts=[];const invalid=[];const view={};
 const domain={revision:v=>Number.isSafeInteger(v)&&v>=0,minimumPriority:v=>Number.isSafeInteger(v)&&v>=0&&v<=100};
 for(const[name,path]of fields){const gv=getPath(g,path);const pv=p?getPath(p,path):undefined;
  if(p&&!missing(gv)&&!missing(pv)&&gv!==pv)conflicts.push(name);
  if(!missing(gv)&&domain[name]&&!domain[name](gv)){invalid.push(name);view[name]='—';}
  else view[name]=show(gv);}
 const present=!!getPath(getP,'result.receiver');
 return{state:!present?'missing':invalid.length?'partial':'ready',...view,conflict:conflicts.length>0,conflicts,invalid};}
export function capitalPolicyView(p={}){
 if(badPayload(p))return{state:'error',mode:'—',researchOnly:'—',canNotify:'—',canTrade:'—',estimateNote:'估计值不冒充成交记录'};
 const r=getPath(p,'result')||{};const researchOnly=r.researchOnly===true;
 const simMode=typeof r.mode==='string'&&/mock|simulat|demo|fixture/i.test(r.mode);
 const blocked=researchOnly?'否（研究限定）':simMode?'否（模拟/演示）':null;
 return{state:getPath(p,'result')?'ready':'missing',mode:show(r.mode),researchOnly:show(r.researchOnly),
  canNotify:blocked??show(r.canNotify),
  canTrade:blocked??show(r.canTrade),
  estimateNote:'估计值不冒充成交记录'};}
export function reviewView(p={},opts={}){
 if(badPayload(p))return{state:'error',day:'—',status:'—',asOf:'—',dayMismatch:false,rows:[],count:null,rejected:0};
 opts=isObj(opts)?opts:{};
 const now=opts.now?Date.parse(opts.now):Date.now();
 const r=getPath(p,'result')||p;
 if(!isObj(r)||badGenAt(r.asOf,now)||badGenAt(p.generatedAt??p.updatedAt,now))
  return{state:'error',day:show(r?.day),status:show(r?.status),asOf:show(r?.asOf),dayMismatch:false,rows:[],count:0,rejected:0};
 const dayBad=r.day!==undefined&&r.day!==null&&(!validDay(r.day)||r.day>shDay(now));
 const dayMismatch=!!opts.day&&!!r.day&&r.day!==opts.day;
 const seen=new Map();const rows=[];let rejected=0;
 if(!dayMismatch&&!dayBad)for(const row of Array.isArray(r.rows)?r.rows:[]){
  if(!isObj(row)||!code6(row.code)||simFlag(row)||
     (row.price!==undefined&&row.price!==null&&(typeof row.price!=='number'||!Number.isFinite(row.price)||row.price<=0))){rejected++;continue;}
  if(seen.has(row.code)){if(seen.get(row.code)!==row.price)rejected++;continue;}
  seen.set(row.code,row.price);
  const w={notDue:[],unvaluable:[],zeroChange:[],observed:[]};
  for(const win of Array.isArray(row.windows)?row.windows:[]){
   if(!isObj(win))w.unvaluable.push(win);
   else if(win.status==='notDue'||Object.is(win.due, false))w.notDue.push(win);
   else if(win.status==='unvaluable'||Object.is(win.valuable, false)||missing(win.change)||
     typeof win.change!=='number'||!Number.isFinite(win.change)||win.change<=-100||win.change>10000)w.unvaluable.push(win);
   else if(win.change===0)w.zeroChange.push(win);else w.observed.push(win);}
  rows.push({code:row.code,freezeHash:show(row.freezeHash),price:show(row.price),windows:w});}
 const state=dayMismatch?'dayMismatch':dayBad?'error':!r.day?'missing':Array.isArray(r.rows)?(rejected&&!rows.length?'error':'ready'):'missing';
 return{state,day:show(r.day),status:show(r.status),asOf:show(r.asOf),dayMismatch,rows,count:dayMismatch||dayBad?0:rows.length,rejected};}
export function learningView(p={}){
 if(badPayload(p))return{state:'error',status:'—',disabled:[],missingFactor:[],outOfSample:[],success:false};
 const rows=(Array.isArray(p.rows)?p.rows:[]).filter(isObj);
 const disabled=rows.filter(r=>Object.is(r.enabled, false));
 const missingFactor=rows.filter(r=>Array.isArray(r.missingFactors)&&r.missingFactors.length>0);
 const outOfSample=rows.filter(r=>r.outOfSample===true);
 const present=!missing(p.status)||rows.length>0;
 const sim=simFlag(p)||badGenAt(p.generatedAt??p.updatedAt,Date.now());
 return{state:sim?'error':present?'ready':'missing',status:show(p.status),disabled,missingFactor,outOfSample,
  success:!sim&&present&&p.success===true&&missingFactor.length===0};}
