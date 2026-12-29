'use strict';
const fs=require('node:fs'),path=require('node:path');
const console=require('./client-error-diagnostics').diagnosticConsole(globalThis.console);
function openLog({root,atomicWrite,readJsonSafe,dataCapOf,readConfig}){
const {mergePushLogs}=require('../../_pushlog_durable.js');
function dayKeyOf(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}
const PUSH_LOG = [];
const PUSH_LOG_FILE = path.join(root, 'pushlog.json');
// ④ 本地耐久化（用户「先连本地看看效果再决定」）：pushlog 每次 flush 同时镜像到本地 durable/ 目录，
//    启动时把 durable 副本合并回内存（按 ts+标题+状态 去重），恢复被 500 容量上限裁掉的早期证据。
//    本地副本在用户机器磁盘上随进程重启/回收存活——先本地验证，再决定是否上云。
const DURABLE_DIR = path.join(root, 'durable');
const _pushLogOriginalArchive=require('./pushlog-original-archive').createPushLogArchive(path.join(DURABLE_DIR,'pushlog-original-audit.json'));
const _pushLogArchiveHealth={ready:null,lastSuccessAt:null,lastFailureAt:null,reason:null,rejectedCalls:0,retryAfter:0};
function preservePushLogOriginals(records) {
  const now=Date.now();
  if(!Number.isSafeInteger(now)||now<=0||now>8640000000000000){Object.assign(_pushLogArchiveHealth,{ready:false,reason:'ARCHIVE_CLOCK_INVALID'});return false;}
  if(now<_pushLogArchiveHealth.retryAfter){_pushLogArchiveHealth.rejectedCalls=Math.min(Number.MAX_SAFE_INTEGER,_pushLogArchiveHealth.rejectedCalls+1);return false;}
  try{
    if(_pushLogOriginalArchive.capture(records)!==true)throw Error('archive not confirmed');
    Object.assign(_pushLogArchiveHealth,{ready:true,lastSuccessAt:now,reason:null,retryAfter:0});return true;
  }catch(error){
    Object.assign(_pushLogArchiveHealth,{ready:false,lastFailureAt:now,retryAfter:now+1000,
      reason:/^[A-Z0-9_]{1,64}$/.test(error?.code||'')?error.code:'ARCHIVE_UNAVAILABLE',
      rejectedCalls:Math.min(Number.MAX_SAFE_INTEGER,_pushLogArchiveHealth.rejectedCalls+1)});
    // Never report this failure through pushLog/the same broken notification path.
    try{console.error('[pushlog] 原件档案不可用，已拒绝投影改写及新派发；核对站内自检');}catch{}
    try{require('../core/runtime-trace').begin('notification.dispatch').end('blocked','SOURCE_UNAVAILABLE');}catch{}
    return false;
  }
}
Object.defineProperty(PUSH_LOG,'archiveOriginal',{value:preservePushLogOriginals});
const {safeNotificationRecord}=require('../core/notification-delivery-view');
Object.defineProperty(PUSH_LOG,'safeRecord',{value:row=>safeNotificationRecord(row,redactSecrets)});
Object.defineProperty(PUSH_LOG,'archivedToday',{value:(titleRe,day)=>{
  try{return require('./feishu-archive-admission').archivedDailyReportHold(_pushLogOriginalArchive,{
    day,dayOf:dayKeyOf,matches:title=>{titleRe.lastIndex=0;return titleRe.test(title);},isOutRecord:row=>pushIsOutStatus(row?.status)});
  }catch{
    Object.assign(_pushLogArchiveHealth,{ready:false,reason:'ARCHIVE_DAILY_RECOVERY_UNVERIFIED',lastFailureAt:Date.now()});
    // An unverifiable old dispatch is a hold, never permission to replay it.
    return true;
  }
}});
function mirrorDurable() {
  try {
    if (!fs.existsSync(DURABLE_DIR)) fs.mkdirSync(DURABLE_DIR, { recursive: true });
    if(typeof PUSH_LOG.archiveOriginal!=='function'||PUSH_LOG.archiveOriginal(PUSH_LOG)===true)
      atomicWrite(path.join(DURABLE_DIR, 'pushlog.json'), JSON.stringify(PUSH_LOG));
  } catch (e) { console.error('[durable] 镜像失败（本地耐久降级，不影响主流程）:', e && e.message); }
}
// ⚠️ 以前 PUSH_LOG 是纯内存数组 —— 一发布/重启就清零，等于没有历史：
//    用户问「昨天涨停那么多你怎么没推送」，我拿不出任何证据证明推过/没推过（2026-09-30 踩到）。
//    现在落盘保留 500 条，跨重启可追溯；写盘做 3 秒节流，避免高频推送把磁盘写爆。
let _pushLogTimer = null;
function pushLogFlush() {
  if(typeof PUSH_LOG.archiveOriginal==='function'&&PUSH_LOG.archiveOriginal(PUSH_LOG)!==true){mirrorDurable();return false;}
  const saved=atomicWrite(PUSH_LOG_FILE, JSON.stringify(PUSH_LOG.slice(0, dataCapOf('pushLog'))));
  if(saved===true)try{Object.defineProperty(PUSH_LOG,'readRevision',{value:(PUSH_LOG.readRevision||0)+1,writable:true,configurable:true});}catch{/* A read hint cannot interrupt original persistence. */}
  mirrorDurable(); // ④ 每次落盘同步镜像到本地 durable/（失败静默降级）

}
try {
  const _loaded = readJsonSafe(PUSH_LOG_FILE, 'pushlog.json（推送流水）');
  // ⛔⛔ hi 轮修 TDZ 静默故障（gb 轮 10-09 引入、潜伏 5 天）：
  //    本块在**模块初始化期**执行，而 dataCapOf() 函数体读的 DATA_CAP 是 L8506 的 const ——
  //    在这里调用它 = ReferenceError(Cannot access 'DATA_CAP' before initialization)，
  //    被空 catch {} 吞掉 → 每次启动 PUSH_LOG 都是空数组：
  //      · 磁盘流水没载入内存（「500 条跨重启可追溯」名存实亡）；
  //      · 面板 /api/push-log 只剩本次进程新写的几条，历史证据看不见；
  //      · tier-2 pushedToday（落盘流水判据，sentToday 的②）重启后恒 false → 防重复只剩
  //        内存闭锁+③ 起步时刻启发式，正是「重复推送」投诉的根因土壤；
  //      · 下一次 flush 用「仅本次进程的新记录」整体覆盖磁盘 → 旧记录被静默销毁。
  //    容量不在这里裁：pushLogFlush（L6881）与入队处（L6917）都在**运行时**按 dataCapOf 裁，
  //    载入阶段全量进内存、由运行时统一收敛，避免同一容量两个口径。
  if (Array.isArray(_loaded)) {
    PUSH_LOG.archiveOriginal(_loaded);
    for (const _r of _loaded) PUSH_LOG.push(_r);
  }
  console.log('[pushlog] 已载入历史推送流水 ' + PUSH_LOG.length + ' 条');
} catch (e) { console.error('[pushlog] ⚠️ 载入推送流水失败（面板流水与 tier-2 判据将降级）:', e && e.message); }
try {
  const _dp = path.join(DURABLE_DIR, 'pushlog.json');
  const _dur = readJsonSafe(_dp, 'durable/pushlog.json（本地耐久副本）');
  if (Array.isArray(_dur) && _dur.length) {
    if(typeof PUSH_LOG.archiveOriginal==='function'&&
      (PUSH_LOG.archiveOriginal(PUSH_LOG)!==true||PUSH_LOG.archiveOriginal(_dur)!==true))throw Error('原件档案不可用，未执行启动合并');
    const _before = PUSH_LOG.length;
    // helper 缺省 cap=500；两个已读数组的总长覆盖完整去重并集，不在启动期裁历史。
    // 不读取后置 DATA_CAP；运行期 pushLog/flush 的原容量和压实规则保持不变。
    const _merged = mergePushLogs(PUSH_LOG, _dur, PUSH_LOG.length + _dur.length);
    PUSH_LOG.length = 0;
    for (const _r of _merged) PUSH_LOG.push(_r);
    if (PUSH_LOG.length > _before) console.log('[durable] 启动从本地副本恢复 ' + (PUSH_LOG.length - _before) + ' 条推送流水');
  }
} catch (e) { console.error('[durable] ⚠️ 启动合并本地副本失败（降级）:', e && e.message); }
function pushTitle(text) {
  const s = String(text || '').replace(/<[^>]+>/g, '');
  const line = (s.split('\n').find(x => x.trim()) || '').trim();
  return line.slice(0, 40) || '(空消息)';
}
const SECRET_LINE_RE = /((?:开发者|观看|新|旧|临时|一级|二级)?(?:密码|口令|密钥|秘钥|token|Token|pwd|PWD)\s*[:：]\s{0,2})(\S{3,})/g;
function redactSecrets(s) {
  let raw = String(s == null ? '' : s).replace(/https?:\/\/open\.feishu\.cn\/open-apis\/bot\/v2\/hook\/[^\s"']+/ig,'[私密地址已隐藏]');
  for(const value of [process.env.V6_FEISHU_PRIVATE_SECRET,process.env.V6_FEISHU_PUBLIC_SECRET,readConfig().feishuSecSecret,readConfig().feishuSecret]){
    if(typeof value==='string' && value)raw=raw.replaceAll(value,'[签名已隐藏]');
  }
  if (!raw) return raw;
  const out = raw.replace(SECRET_LINE_RE, (m, head, val) => {
    // 「****」「（已设置，未变更）」「-」这类本来就不是明文，不重复打码
    if (/^[*·•]+$/.test(val) || /^[（(]/.test(val) || val === '-') return m;
    return head + '****（已打码）';
  });
  if (out !== raw) console.warn('[安全] 出网消息触发凭据打码，原文已被替换（请检查是否有人在推送文案里写了明文密码）');
  return out;
}
function stripHtmlTags(s) {
  return String(s == null ? '' : s).replace(/<\/?(?:b|i|u|em|strong|br|hr|p|div|span|font|a|code|pre)\b[^>]*>/gi, '');
}
function pushIsOutStatus(st) {
  const s = String(st == null ? '' : st);
  if (!s) return false;
  if (s.indexOf('未发送') >= 0) return false;
  return s.indexOf('\u2705') === 0 || s.indexOf('送达结果未知') >= 0;
}
function pushLog(status, text, extra) {
  try {
    const title = pushTitle(typeof PUSH_LOG.safeRecord==='function'?PUSH_LOG.safeRecord(text):text);
    const input = { time: new Date().toLocaleString('zh-CN'), ts: Date.now(), status, title, ...extra };
    const rec = typeof PUSH_LOG.safeRecord==='function'?PUSH_LOG.safeRecord(input):input;
    if(typeof PUSH_LOG.archiveOriginal==='function'&&PUSH_LOG.archiveOriginal([...PUSH_LOG,rec])!==true)return false;
    PUSH_LOG.unshift(rec);
    // ⛔ du 轮：上限走登记（这份流水是「今天已发」唯一的落盘证据，容量变了必须一处生效）
    // ⛔ hw 轮：写入路径**保持原样不动**（十几个守门套件把它的函数体抠出来用 new Function
    //    真跑，往里加任何新符号都会让沙箱 ReferenceError、被 catch {} 吞成"一条没记"）。
    //    降噪与证据保护改由 compactPushLog（启动 + 每 5 分钟）承担，效果一样、零侵入。
    if (PUSH_LOG.length > dataCapOf('pushLog')) PUSH_LOG.length = dataCapOf('pushLog');
    // ⛔⛔ 2026-10-08 彻底修（重复推送链条的最后一环）：
    //    这些 ✅ 记录是「今天已经发过没」的**唯一落盘证据**，而写盘原本一律 3 秒节流 ——
    //    复盘 15:30 刚送达，紧接着就发布/重启（一天发好几个版本是常态），那条 ✅ 还没落盘
    //    就随内存一起没了 → 重启后 pushedToday 查不到 → 判「今天还没发」→ **再推一遍**。
    //    ⚠️ 注意 sentLockFromPushLog 与 sentToday 共用同一个 pushedToday，这条证据一丢，
    //    两道闸一起失效 —— 所以「内存闭锁收口」还差这一步才算真的堵死。
    //    真实送达频率很低（每天几条），多写一次盘的代价远小于给用户重推一遍。
    //    （用 indexOf 不用正则字面量：守门套件取函数体时会被抹掉）
    //    ⛔ hw 轮：判据仍写在这里（不换成 pushIsOutStatus）—— 见上方"写入路径保持原样"那条注释：
    //       十几个守门套件把本函数体抠出来用 new Function 真跑，加新符号会让沙箱静默失效。
    //       「✅ 开头 且 不含未发送」与 pushIsOutStatus 同义，由 _test_push_evidence 钉住不漂移。
    // ⛔ hw 轮补：判据补上「送达结果未知」这一类 ——
    //   pushedToday 早就认它算「已外发过」（fz 轮：超时那条多半真送到了，不能重推），
    //   而这里只认 ✅，于是同一条记录在两个口径下被当成两种东西：
    //   「算已发」却只走 3 秒节流 → 这 3 秒里进程一死，证据没了、去重却当它发过 →
    //   既可能漏推（判据查不到）又可能重复（内存闭锁在、证据不在）。现在两侧同义。
    const _st0 = String(status || '');
    // 拒绝回执也要在应答前保存，重启后可查。它不属于已受理或未知的外发证据。
    const rejectedPrivate = rec.channel==='飞书·私密' && rec.detail==='rejected';
    const securityReceipt = rec.channel==='飞书·私密' && (rec.status==='验证码(私密飞书)' || rec.status==='口令变更通知(私密飞书)');
    if (rejectedPrivate || securityReceipt || (_st0.indexOf('\u2705') === 0 && _st0.indexOf('未发送') < 0) || _st0.indexOf('送达结果未知') >= 0) {
      if (_pushLogTimer) { clearTimeout(_pushLogTimer); _pushLogTimer = null; }
      pushLogFlush();
      return;
    }
    if (!_pushLogTimer) _pushLogTimer = setTimeout(() => { _pushLogTimer = null; pushLogFlush(); }, 3000);
    // Local archive confirmation only. It never certifies a transport result.
    return typeof PUSH_LOG.archiveOriginal==='function';
  } catch {}
}

return {pushLog,redactSecrets,stripHtmlTags,pushIsOutStatus,dayKeyOf,records:()=>PUSH_LOG.slice()};
}
module.exports={openLog};
