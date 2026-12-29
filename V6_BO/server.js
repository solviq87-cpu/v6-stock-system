// A-share schedules and legacy local date constructors use exchange time on every host.
process.env.TZ = 'Asia/Shanghai';
// 绯曜 · 个人策略选股工作台。原账户、安全和本机恢复链继续共用。
// Unhandled faults leave process state untrusted. Do not flush possibly corrupt
// in-memory state or allow subsequent decisions, writes or outbound messages.
// Expected task errors remain handled at the original local catch boundaries.
function exitAfterFatalRuntimeFault(kind) {
  try { require('node:fs').writeSync(2, '[fatal-runtime] ' + kind + '; exiting for independent recovery\n'); } catch {}
  process.exit(1);
}
process.on('uncaughtException', () => exitAfterFatalRuntimeFault('uncaughtException'));
process.on('unhandledRejection', () => exitAfterFatalRuntimeFault('unhandledRejection'));
const console=require('./src/server/client-error-diagnostics').diagnosticConsole(globalThis.console);
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const {classifyFeishuReceipt} = require('./src/core/feishu-receipt');
const feishuSettings = require('./src/server/feishu-settings');
const {preparePrincipalIdentity}=require('./src/server/assistant-principal-identity');
const LearningSampleAudit = require('./src/core/learning-sample-audit');
const LearningIntegrity = require('./src/core/learning-outcome-integrity');
const PORT = process.env.PORT || 8787;
const HOST = process.env.HOST || '0.0.0.0';
// 请求体体积上限（字节）：超出直接回 413，不再往下走任何业务逻辑。
// 取 8 MB —— server.js 现 745 KB、JSON 转义后约 1 MB，在线改源码留了近 8 倍余量。
const BODY_LIMIT = 8 * 1024 * 1024;
// 容量登记表需在启动期学习治理之前初始化；启动治理会经 recomputeBuckets 读取它。
const DATA_CAP = {pushLog:1500};
function dataCapOf(k) { return Number(DATA_CAP[k]) || 0; }
// 口令长度上限：真实口令不可能到这个长度，超了一律判错（见 pwdOk 里的说明）。
const PWD_MAXLEN = 200;
// 外部可控整数参数的统一钳制：NaN / 负数 / 天文数字一律落回合法区间内的默认值。
// 路由里那些 `Number(b.n) || 30` 看着有兜底，其实只挡了 NaN 与 0 ——
// 负数照样穿过去（slice(0, -5) 与"取前 5 名"是两回事），1e9 也照样穿过去。
function _clampInt(v, lo, hi, dflt) {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.max(lo, Math.min(hi, Math.round(n)));
}
const APP_VER = '20261229-personal.2';
const RUNNING_RELEASE = require('./src/core/release-provenance').captureRunningRelease({appRoot:__dirname,appVersion:APP_VER});
const { userSettingsFile } = require('./src/server/settings-paths');
const { openUserConfigStore } = require('./src/server/user-config-store');
const CFG_FILE = userSettingsFile(__dirname, 'config.json');
// ---------------- 全局状态 ----------------
const S={config:{}};
const fayoEntries=new Set(['/','/m','/index.html','/mobile.html','/nova/']);
const personalShell=require('./src/server/personal-shell');
// ── 原子落盘 + 损坏留档（2026-10-06 补）───────────────────────────────────
// 托管实例闲置就被回收（kill），而 fs.writeFileSync 是"先清空文件、再逐块写入"：
// 进程恰好死在写入窗口 → 磁盘上只剩半截 JSON → 下次启动 JSON.parse 抛错 →
// 被 catch 吞掉 → 整库静默重置为空库（自学模型几十万条样本、推送流水、复盘、
// 模拟盘账目全部归零，且没有任何一条推送告诉你数据没了）。本项目注释里反复痛批的
// "静默失败"，这是最严重的一处。
//   ① 写 .tmp 再 rename：同一分区内 rename 是原子操作，读者只会看到完整的旧版或完整的新版。
//   ② 解析失败时把坏文件改名留档 + 明确告警，绝不静默当成"还没有数据"。
// 可选第三参只回传失败原因，既有两参调用仍使用原布尔返回合同。
function atomicWrite(file, text, onFailure) {
  try {
    // Share the private snapshot writer's exclusive staging, fsync, rollback
    // and byte-for-byte verification. Never truncate a stale or foreign .tmp.
    require('./src/server/settings-paths').writePrivateSettings(file,text,{io:fs,temporary:file+'.tmp'});
    return true;
  } catch (e) {
    if(typeof onFailure==='function')try{onFailure(e);}catch{}
    console.error('[atomicWrite] 落盘失败:', file, (e && e.message) || e);
    return false;
  }
}
const _diskFailN = {};
function _diskFail(tag, publicationPreserved = false) {
  _diskFailN[tag] = (_diskFailN[tag] || 0) + 1;
  console.error('[落盘失败] ' + tag + '（第 ' + _diskFailN[tag] + ' 次）：' + (publicationPreserved
    ? '保存未确认，未推进全A数据发布；请核验私有存储与备份'
    : '内存已改、磁盘未变 —— 重启后这部分改动会丢失'));
  return false;
}
const CORRUPT_KEEP = 3;
const CORRUPT_MAX_AGE = 7 * 24 * 3600 * 1000;
function sweepCorrupt(dir, base) {
  try {
    const pre = base + '.corrupt-';
    const all = fs.readdirSync(dir).filter(f => f.indexOf(pre) === 0);
    if (!all.length) return 0;
    const now = Date.now();
    const aged = [], fresh = [];
    for (const f of all) {
      let mt = 0;
      try { mt = fs.statSync(path.join(dir, f)).mtimeMs || 0; } catch (e) { mt = 0; }
      (now - mt > CORRUPT_MAX_AGE ? aged : fresh).push(f);
    }
    // 先清过期的，剩下的按时间从新到旧只留最近 CORRUPT_KEEP 份
    const drop = aged.concat(fresh.sort().reverse().slice(CORRUPT_KEEP));
    let n = 0;
    for (const f of drop) { try { fs.unlinkSync(path.join(dir, f)); n++; } catch (e) {} }
    return n;
  } catch (e) { return 0; }
}
// 读 JSON：文件不存在返回 null（正常首次启动）；解析失败则留档坏文件并告警后返回 null
function readJsonSafe(file, tag) {
  let txt;
  try { txt = fs.readFileSync(file, 'utf8'); } catch { return null; }
  try { return JSON.parse(txt); }
  catch (e) {
    try {
      const bad = file + '.corrupt-' + Date.now();
      fs.renameSync(file, bad);
      const _sw = sweepCorrupt(path.dirname(file), path.basename(file));
      console.error(`[readJsonSafe] ⚠️ ${tag || file} 解析失败，坏文件已留档 ${bad} —— 数据还在，别当没有`
        + (_sw ? `（已自动清理 ${_sw} 份更旧的留档）` : ''));
    } catch (e2) {}
    return null;
  }
}
// ---------------- 机器学习校准：信号回验 → 命中率统计 → 概率/阈值自动修正 ----------------
const STAT_FILE = path.join(__dirname, 'stats.json');
S.learn = readJsonSafe(STAT_FILE, 'stats.json（信号样本/分桶校准/A-B 实验）') || { signals: [], buckets: {}, scoreThreshold: 75, samples: 0, hits: 0 };
let learningOperation = {state:'idle',kind:null,startedAt:null,finishedAt:null,beforeMatured:null,afterMatured:null,fetched:0,attempted:0,newOutcomes:0,error:null};
function learningStatus(){
  const now=Date.now();
  return {...LearningIntegrity.status(S.learn.signals,learningOperation,now),quality:LearningSampleAudit.summary(S.learn,now)};
}
const userConfigStore = openUserConfigStore(CFG_FILE, path.join(__dirname, 'config.json'));
Object.assign(S.config, userConfigStore.initial);
delete S.config.wecomWebhook;
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
};
const CFG_RANGE = {
  probThreshold:      { def: 0.82, min: 0, max: 1,           hint: '0~1 的比例（0.82 = 82%，不是 82）' },
  pushMinProb:        { def: 52,   min: 0, max: 100,         hint: '百分数 0~100（0 = 不限）' },
  pushMinProbPre:     { def: 40,   min: 0, max: 100,         hint: '百分数 0~100（0 = 不限）' },
  simGate:            { def: 55,   min: 0, max: 100,         hint: '相似度 0~100' },
  bigMoneyPct:        { def: 6,    min: 0, max: 100,         hint: '百分数 0~100' },
  activePctThreshold: { def: 6,    min: 0, max: 100,         hint: '百分数 0~100' },
  pushMaxPerDay:      { def: 350,  min: 0, max: 2000,        hint: '条/天（0 = 不限）' },
  pushDailyMsgs:      { def: 15,   min: 0, max: 200,         hint: '条/天（0 = 不限）' },
  pushMaxPerCode:     { def: 3,    min: 0, max: 100,         hint: '次/天（0 = 不限）' },
  pushCooldownMin:    { def: 30,   min: 0, max: 7 * 24 * 60, hint: '分钟（0 = 不冷却）' }
};
const _govCfg = k => {
  const d = CFG_RANGE[k];
  const v = S.config ? S.config[k] : undefined;
  // ⛔ 「没配过」不等于 0：`Number(null)` 和 `Number('')` 都是 0，而 0 在这些键上是有实义的
  //    （pushMinProb=0 → 完全不限 / pushCooldownMin=0 → 不冷却 / probThreshold=0 → 不限）。
  //    手改 config.json 写成 null 或空串，本意是"没配"，照 Number 转会被当成"我要不限"——
  //    这正是 bn 轮在**写入端**已经堵过的那个坑，读取端当时漏了同一条。
  if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) return d ? d.def : 0;
  const n = Number(v);
  if (!d) return Number.isFinite(n) && n >= 0 ? n : 0;      // 未登记的键：沿用旧行为，不改动语义
  return Number.isFinite(n) && n >= d.min && n <= d.max ? n : d.def;
};
// 「概率推送线」唯一读取口（量纲是 0~1 的比例，与上面那些 0~100 的百分数键不是一回事）：
//   以前四处**裸读** S.config.probThreshold —— 键被删了或值坏了就是 undefined，
//   `* 100` 之后变 NaN，判定式 `probC > NaN` 恒 false → 整个模块永久静默，日志一行不报；
//   另一处 `(S.config && S.config.probThreshold) || null` 又把**合法的 0**（= 不限，CFG_RANGE
//   明写下界就是 0）静默吞成 null —— 同一个键的"空值 / 零值"在两个入口下结论正好相反。
const probThreshold = () => _govCfg('probThreshold');
const { createFastStockWatch, isWatchCode, MAX_WATCH } = require('./src/core/fast-stock-watch');
const fastStockWatch = createFastStockWatch(path.join(__dirname, 'data', 'fast-stock-watch.json'));
// config.json 里 pushRole='replica' 的实例只更新面板、不外发（本机默认这么配）；
// 线上实例不带该字段（或 'primary'）→ 由它独挑推送。这样电脑开着也不会重复打扰。
// ⚠️ 不能看 force：定时任务普遍用 pushAll(text, true) 来跳过夜间静默，
//    若副本只拦 !force，这些定时推送照样会外发 → 重复推送照旧。
//    副本不能通过启动环境覆盖外发权限，隔离验证使用本地信箱。
const isReplica = () => S.config?.pushRole === 'replica';

const {pushGovStat}=require('./src/server/personal-quota').openQuota({root:__dirname,todayStr,isReplica,atomicWrite,_govCfg});
const {pushLog,redactSecrets,stripHtmlTags,pushIsOutStatus,dayKeyOf,records}=require('./src/server/personal-log')
 .openLog({root:__dirname,atomicWrite,readJsonSafe,dataCapOf,readConfig:()=>S.config});
const {reviewRecommendationNews,newsRiskSnapshotView}=require('./src/server/personal-news')
 .openNews({root:__dirname,readJsonSafe});
// Every business, recovery and security notification shares the same
// persisted principal. An unavailable or inconsistent volume denies dispatch.
function privateOwnerRoute(now=Date.now(),eventAt) {
  try {
    if(isReplica() || S.config.pushRole==='replica')return null;
    return feishuSettings.ownerRoute({store:userConfigStore,access:accessSecret,accessFile:ACCESS_FILE,now,eventAt});
  } catch {return null;}
}
function feishuChannel(channel) {
  return channel==='private' && privateOwnerRoute()?.channel || {id:'',secret:'',revision:0};
}
function feishuSecId() {
  return feishuChannel('private').id;
}
function feishuSecReady() {
  return !!feishuSecId();
}
function feishuProbeSend(id, secret, text, _https, beforeRequest) {
  const current=feishuChannel('private');
  if(!id || id!==current.id || secret!==current.secret || !text)
    return Promise.resolve({ok:false,status:'rejected',notSent:true,msg:'私密收件人未核验，未发送'});
  return new Promise(resolve => {
    let settled = false, req, response, deadline;
    const done = r => { if (!settled) { settled = true; clearTimeout(deadline); resolve(r); } };
    const stop = msg => {
      if(settled)return;
      done({ok:false,status:'unknown',msg:'送达结果未知：'+msg});
      try{response?.destroy();}catch{}
      try{req?.destroy();}catch{}
    };
    let mod;
    try { mod = _https || require('https'); }
    catch (e) { return done({ ok: false, notSent:true, msg: '无法发起网络请求' }); }
    const payload = { msg_type: 'text', content: { text: stripHtmlTags(text) } };
    if (secret) {
      try {
        const ts = Math.floor(Date.now() / 1000);
        payload.timestamp = String(ts);
        // Feishu signs an empty message with timestamp + newline + secret as the HMAC key.
        payload.sign = crypto.createHmac('sha256', ts + '\n' + secret).update('').digest('base64');
      } catch (e) { return done({ ok: false, notSent:true, msg: '签名密钥异常' }); }
    }
    const buf = Buffer.from(JSON.stringify(payload), 'utf8');
    try {
      // Same original 8s budget, now including DNS/connect and a dribbling response.
      deadline=setTimeout(()=>stop('飞书请求超过8秒完整期限'),8000);
      // No network activity before the final synchronous eligibility check.
      // The channel read and payload preparation can outlive a frozen quote.
      if(beforeRequest!==undefined){
        let allowed=false;
        try{allowed=beforeRequest(current.revision)===true;}catch{}
        if(!allowed)return done({ok:false,status:'rejected',notSent:true,msg:'私密通道或原始推荐证据失效，未发送'});
      }
      req = mod.request({
        hostname: 'open.feishu.cn', path: '/open-apis/bot/v2/hook/' + id, method: 'POST', timeout: 8000,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': buf.length }
      }, res => {
        if(settled){try{res.destroy();}catch{}return;}
        response=res;
        const chunks=[];let bytes=0;
        res.on('data', d => {
          if(settled)return;
          const size=Buffer.isBuffer(d)?d.length:Buffer.byteLength(d);
          if(size>65536-bytes){stop('飞书响应超过64KiB上限');return;}
          bytes+=size;if(size)chunks.push(Buffer.isBuffer(d)?d:Buffer.from(d));
        });
        res.on('end', () => {
          if(settled)return;
          let j = null; try { j = JSON.parse(Buffer.concat(chunks,bytes).toString('utf8')); } catch (e) {}
          done(classifyFeishuReceipt(res.statusCode, j));
        });
        res.on('aborted', () => stop('响应中断'));
        res.on('error', () => stop('响应流错误'));
      });
    } catch (e) { return done({ ok: false, msg: '请求构造失败' }); }
    req.on('timeout', () => stop('请求超时（8 秒无响应）'));
    req.on('error', e => stop('网络异常'));
    try { req.end(buf); } catch { stop('飞书请求异常'); }
  });
}
function feishuProbeAuthority() {
  try {
    const revision=userConfigStore.verify(),epoch=require('./src/core/notice-authority').noticeAuthorityVersion();
    if(isReplica()||S.config?.pushRole==='replica'||!Number.isSafeInteger(revision)||revision<0||
      !Number.isSafeInteger(epoch)||epoch<0)return null;
    return {revision,epoch};
  }catch{return null;}
}
function feishuProbe(id, secret, text, _https, beforeSend) {
  const captured=feishuProbeAuthority();
  const blocked=()=>({ok:false,status:'rejected',notSent:true,msg:'飞书通道或发送权限已变化，未发送'});
  if(!captured)return Promise.resolve(blocked());
  return new Promise(resolve=>{
    feishuTransportScheduler.schedule({key:id,priority:'P1',
      run(){
        const current=feishuProbeAuthority();
        if(!current||current.revision!==captured.revision||current.epoch!==captured.epoch){resolve(blocked());return;}
        if(beforeSend!==undefined){
          let checked;
          try{checked=typeof beforeSend==='function'?beforeSend():false;}catch{checked=false;}
          if(checked&&typeof checked.then==='function'){Promise.resolve(checked).catch(()=>{});checked=false;}
          if(checked!==true){resolve(blocked());return;}
        }
        const finalAuthority=feishuProbeAuthority();
        if(!finalAuthority||finalAuthority.revision!==captured.revision||finalAuthority.epoch!==captured.epoch){resolve(blocked());return;}
        // No await between the shared platform slot, final authority check
        // and the raw request; queue users already obtain their own slot.
        return feishuProbeSend(id,secret,text,_https).then(resolve,
          ()=>resolve({ok:false,status:'unknown',msg:'送达结果未知：飞书体检请求异常'}));
      },reject(message,outcome){resolve({ok:false,status:outcome==='unknown'?'unknown':'rejected',msg:message});}
    });
  });
}
const feishuTransportScheduler=require('./src/server/feishu-transport-scheduler').createFeishuTransportScheduler({minGap:1200});
// ---------------- 实时推送通道（SSE）：大单流入/涨停候选一旦命中立刻推到面板，不等5秒轮询 ----------------
const SSE = new Set();
const SSE_CLIENTS = new Map();
function _devUa(ua) {
  const s = String(ua || '');
  if (/iPhone|iPad|iPod/i.test(s)) return '📱 iPhone/iPad';
  if (/Android/i.test(s)) return '📱 Android';
  if (/Macintosh/i.test(s)) return '💻 Mac';
  if (/Windows/i.test(s)) return '🖥 Windows';
  if (/Linux/i.test(s)) return '🖥 Linux';
  return '🌐 其他';
}
function deviceList() {
  const now = Date.now(), out = [];
  // 同一个浏览器开多个标签页会占多条 SSE：按设备短 ID 去重，只留最近活跃的那条，
  // 否则「在线设备」里同一个电脑会重复出现好几次（用户反馈的"IP 栏太多"另一半原因）
  const best = new Map();
  for (const m of SSE_CLIENTS.values()) {
    if (now - m.at > 180000) continue;    // 3 分钟无心跳视作已离开
    const k = (m.id || '') + '|' + (m.ip || '');
    const prev = best.get(k);
    if (!prev || m.at > prev.at) best.set(k, m);
  }
  for (const m of best.values()) {
    out.push({ id: m.id, role: m.role, name: m.name || '', dev: _devUa(m.ua), ip: m.ip, at: m.at, ts: m.at, local: !!m.local });
  }
  out.sort((a,b)=>b.at-a.at);
  return out;
}
function _write(set, evt, data) {
  if (!set.size) return;
  // Opaque per-broadcast transport identity, not a business revision or replay cursor.
  // No sequence gaps reveal private events; retain existing event name and data.
  // A comment is ignored by older SSE clients. A matching reader can fetch
  // only the visible quote batch. Final publications always cause full reads.
  const lane=evt==='market'&&data?.incremental===true&&data.changed===true?': fayo-display-only\n':'';
  const payload = `event: ${evt}\ndata: ${JSON.stringify(data || {})}\nid: fayo1-${require('node:crypto').randomUUID()}\n${lane}\n`;
  for (const res of [...set]) {
    // 每次广播前重新验证云端设备会话，避免撤权后直到下一次心跳前仍接收推送。
    // 对没有通过本路由登记的旧连接保守拒绝，避免越权。
    const meta = SSE_CLIENTS.get(res);
    if (meta?.role !== 'edit' || roleOf(meta.authToken, meta.authIp) !== 'edit') {
      SSE.delete(res); SSE_CLIENTS.delete(res);
      try { res.end(); } catch {}
      continue;
    }
    try { res.write(payload); }
    catch { SSE.delete(res); SSE_CLIENTS.delete(res); try { res.end(); } catch {} }
  }
}
// 设备撤权和短会话失效后同步清理已有 SSE，不等待下一次心跳或广播。
function closeRevokedSseConnections() {
  let closed = 0;
  for (const [res, meta] of [...SSE_CLIENTS]) {
    if (meta?.role === 'edit' && roleOf(meta.authToken, meta.authIp) === 'edit') continue;
    SSE.delete(res); SSE_CLIENTS.delete(res);
    try { res.end(); } catch {}
    closed++;
  }
  return closed;
}
function sseSendEdit(evt, data) { _write(SSE, evt, data); }
// A single publication feeds the UI and the private admission checks.
// No live stock transport, no primary override and no fallback to security OTP.
const dailyDelivery=require('./src/server/personal-delivery').createPersonalDelivery({
 file:path.join(__dirname,'data','personal-delivery.json'),scheduler:feishuTransportScheduler
});
const personalDaily=require('./src/server/personal-daily-route').createDailyRoute(path.join(__dirname,'data','personal-daily.json'),{
 binding:device=>{
  if(!hasDev()||!isReplica()||HOST!=='127.0.0.1'||process.env.V6_LOCAL_READONLY_MARKET!=='1'||
     process.env.V6_WINDOWS_OWNER_RECOVERY!=='1'||process.env.QD_TRUSTED_PROXY_IPS||
     require('./src/server/settings-paths').hasSettingsVolume(process.env)||
     typeof device!=='string'||!Object.hasOwn(accessSecret.devices||{},device))return null;
  const saved=require('./src/server/access-settings').loadAccessSettings(ACCESS_FILE,__dirname);
  if(saved?.hash!==accessSecret.hash||saved.gen!==accessSecret.gen||saved.revoked?.[device]||
    saved.devices?.[device]?.role!=='edit'||SYSTEM_FP.has(saved.devices[device].fp))return null;
  userConfigStore.verify();
  return _hmac(['daily-inbox',device,saved.hash,saved.gen].join('/'));
 },
 engine:APP_VER,consume:dailyDelivery.consume,onChange:()=>sseSendEdit('close-snapshot',{changed:true})
});
// ---------------- 6 位授权码登录：给"粘贴不了密码"的设备一条不用粘贴的路 ----------------
// ⚠️ 必须放在模块顶层！旧版把 AUTH_CODES 写在 createServer 的回调里，等于每个 HTTP 请求
//    都重建一次 Map：生成请求一返回码就没了，另一台设备来兑换时必然查不到 → 一直提示
//    「授权码无效」。在原进程内保留请求，最长五分钟；重启不恢复在途授权。
const AUTH_CODES = new Map();
function _genCode() {
  for (let i = 0; i < 50; i++) {
    const c = String(crypto.randomInt(100000, 1000000));
    if (!AUTH_CODES.has(c)) return c;
  }
  // Collisions must never replace secure randomness with a predictable clock.
  return '';
}
function _sweepCodes() {
  let now;try { now = Date.now(); } catch { AUTH_CODES.clear();return; }
  if (!Number.isSafeInteger(now) || now < 0 || now > 8e15) { AUTH_CODES.clear();return; }
  for (const [c, v] of AUTH_CODES) if (!v || v.exp <= now) AUTH_CODES.delete(c);
}
function authCodeAccountBinding() {
  userConfigStore.verify();
  const channel = feishuChannel('private');
  return privateOtp.hash('authorization-code', accessSecret?.hash, accessSecret?.gen,
    phoneStore()?.hash,
    channel.id, channel.secret, channel.revision);
}
function currentAuthCode(code) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  const grant = AUTH_CODES.get(code);
  if (!grant) return null;
  let now;try { now = Date.now(); } catch { AUTH_CODES.delete(code);return null; }
  if (!Number.isSafeInteger(now) || !Number.isSafeInteger(grant.issuedAt) || now < grant.issuedAt ||
      !Number.isSafeInteger(grant.exp) || now >= grant.exp || grant.exp - grant.issuedAt !== 300000 ||
      grant.purpose !== 'new-device' || typeof grant.isCurrent !== 'function') {
    // An observed expiry or clock failure must not revive after wall recovery.
    AUTH_CODES.delete(code);return null;
  }
  try {
    const active = grant.isCurrent();
    let completedAt;try { completedAt = Date.now(); } catch { AUTH_CODES.delete(code);return null; }
    if (!Number.isSafeInteger(completedAt) || completedAt < now || completedAt >= grant.exp) {
      AUTH_CODES.delete(code);return null;
    }
    return active === true && AUTH_CODES.get(code) === grant ? grant : null;
  } catch { return null; }
}
// 设备台账按 IP 归类：同一个 IP = 同一台电脑/同一个网络出口，统一折叠成一组，
// 组内按最近活跃排序，前台只渲染组标题（默认收起），解决「IP 栏显示太多」。
function groupByIp(items) {
  const m = new Map();
  for (const it of items || []) {
    const k = String((it && it.ip) || '').trim() || '未知 IP';
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(it);
  }
  return [...m.entries()].map(([ip, list]) => {
    list.sort((a, b) => (b.ts || 0) - (a.ts || 0));
    return {
      ip, n: list.length,
      edit: list.filter(x => x.role === 'edit').length,
      last: Math.max(0, ...list.map(x => x.ts || 0)),
      names: [...new Set(list.map(x => x.name || '未命名设备'))].slice(0, 3),
      items: list
    };
  }).sort((a, b) => b.last - a.last);
}
// ── u 版 H1：跨站请求拦截（CSRF 根治）────────────────────────────────────
// 旧版两个问题叠加：① 所有响应都带 ACAO:*；② 本机请求恒为管理员。
// 于是用户浏览器里任何一个恶意网页都能用 text/plain 简单请求打本机 API
// （包括在线改源码的接口），服务端看到 127.0.0.1 就放行 → 远程执行。
// 规则：浏览器 Origin/Referer 的协议、主机、端口必须匹配直接访问源或显式配置的
//       QD_PUBLIC_URL/RENDER_EXTERNAL_URL；不采信客户端转发头，不一致的 /api/ 请求直接 403。非浏览器客户端（curl/urllib，
//       不带 Origin）不受影响；CORS 头也只对同源 Origin 反射，不再 *。
const { sameOriginOk, initialSetupAuthorized } = require('./src/server/request-security');
// ── v 版：区分「手动触发」与「定时任务」的推送上下文 ──────────────────────
// 场景：用户在本地面板点「立即巡检 / 手动推送」，副本实例却把它拦了 → 手机上毫无动静，
//       看起来就像推送坏了。但定时任务若也照发，线上和本地会同时推，手机一次来两份。
// 做法：用 AsyncLocalStorage 标记「这次调用链源自一个 HTTP 请求」——
//       手动操作都在请求处理里（含其异步延续），定时任务跑在 setInterval 里没有这个上下文。
const { createDashboardServer } = require('./src/server/bootstrap');
const _httpBootstrap = createDashboardServer({
  handle,
  sameOriginOk,
  bodyLimit: BODY_LIMIT,
  port: PORT,
  host: HOST,
  onListen: () => {
    const boundPort=_httpBootstrap.server.address().port;
    console.log(`绯曜 · 个人选股工作台 http://127.0.0.1:${boundPort}`);
    // Test workers must learn their own bound port before sending credentials.
    if(PORT==='0'&&HOST==='127.0.0.1'&&process.env.V6_ISOLATED_BOOT_SMOKE==='1'&&process.send)
      process.send({type:'dashboard-listening',port:boundPort});
    if(process.env.V6_ISOLATED_BOOT_SMOKE!=='1')void personalDaily.start();
  }
});
_httpBootstrap.server.on('close',personalDaily.close);
_httpBootstrap.server.on('error', e => {
  if (e.code === 'EADDRINUSE') { console.log(`[init] ${e.port} 端口已有实例运行，本实例退出`); process.exit(0); }
  throw e;
});
// ---------------- 所有者锁：改源码/改配置/清盘前必须验证密码 ----------------
// 密码只用 scrypt 派生 + 加盐哈希保存在 access.json，绝不存明文；校验用 timingSafeEqual 防时序探测
const ACCESS_FILE = userSettingsFile(__dirname, 'access.json');
const crypto = require('crypto');
let {initial:accessSecret, writePrivateSettings:writeAccessSettings} = require('./src/server/access-settings').openAccessStore(ACCESS_FILE, __dirname);
// After a failed replacement AND failed rollback, neither in-memory
// generation is safe to serve. Only a cold read of the authority can resume.
let accessWriteUncertain = false;
function denyUncertainAccess(res) {
  if (!accessWriteUncertain) return false;
  if (res.destroyed || res.writableEnded) return true;
  if (res.headersSent) { res.destroy(); return true; }
  res.writeHead(503, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store'});
  res.end(JSON.stringify({ok:false,locked:true,code:'ACCESS_RECOVERY_REQUIRED',
    error:'认证记录写入后未能确认恢复，已暂停访问。请核验本机私有卷和备份后重启，再确认设备授权状态。'}));
  return true;
}
function saveAccess() {
  if (accessWriteUncertain) return false;
  try { writeAccessSettings(ACCESS_FILE, JSON.stringify(accessSecret)); return true; }
  catch (error) {
    if (error?.code === 'SETTINGS_RESTORE_UNCERTAIN') {
      accessWriteUncertain = true;
      _tokens.clear(); _editSessionDevices.clear(); _passwordOnlyEditSessions.clear();
      closeRevokedSseConnections();
      invalidateSensitiveOtp();
      require('./src/core/notice-authority').revokeNoticeAuthority();
      console.error('[lock] 认证配置无法确认恢复，已暂停访问，请核验私有卷及备份后重启');
    } else console.error('[lock] 认证配置保存失败，请核对私有卷');
    return false;
  }
}
// 设备台账修改先在内存实施，写盘失败必须恢复到原快照，不能出现
// “接口报未撤销、内存却已经删了设备”的状态分叉。只供同步设备台账操作使用。
function saveAccessOrRestore(previousAccess) {
  if (saveAccess()) return true;
  accessSecret = previousAccess;
  return false;
}
// ── 所有者会话 ──
// The established wire role "edit" belongs only to the owner. Bootstrap and
// password changes can provide a generation-bound one-hour recovery session.
const _tokens = new Map();
const _editSessionDevices = new Map();
const _passwordOnlyEditSessions = new Map();
function hashPwd(pwd, salt) {
  return crypto.scryptSync(String(pwd), salt, 32).toString('hex');
}
// 设备令牌摘要：只存 sha256，不落明文，泄露文件也无法反推凭证
const devDigest = dt => crypto.createHash('sha256').update(String(dt)).digest('hex');
// Owner device credentials require both an authentic signature and an
// authorized device record. A signature alone cannot recreate revoked access.
// 新方案：密钥优先取环境变量 QD_MACHINE_KEY，其次取 access.json.machineKey
//       （首次用到时随机生成并随 access.json 落盘；该文件不进发布包、不入库）。
// ⚠️ 与旧硬编码密钥彻底切割：旧密钥签发的设备令牌全部失效，各设备需重新登录一次。
let _runtimeMK = '';
function machineKey() {
  if (process.env.QD_MACHINE_KEY) return process.env.QD_MACHINE_KEY;
  if (accessSecret && accessSecret.machineKey) return accessSecret.machineKey;
  if (!_runtimeMK) _runtimeMK = crypto.randomBytes(24).toString('hex');
  if (accessSecret && accessSecret.machineKey !== _runtimeMK) {
    accessSecret.machineKey = _runtimeMK;
    if (!saveAccess()) { delete accessSecret.machineKey; throw new Error('设备签名设置保存失败'); }
  }
  return _runtimeMK;
}
const _hmac = s => crypto.createHmac('sha256', machineKey()).update(String(s)).digest('hex');
// 口令世代、签名、撤销状态和所有者设备登记共同生效。
function _devGen() {
  return Number(accessSecret?.gen ?? 0);
}
function _devGenBump() {
  const next = _devGen()+1;
  if (!Number.isSafeInteger(next) || next < 1) throw Error('设备授权世代无效');
  return next;
}
function mkDeviceToken(role) {
  if (role !== 'edit') throw Error('仅支持所有者设备');
  const gen = _devGen();
  if (!Number.isSafeInteger(gen) || gen < 0) throw Error('设备授权世代无效');
  const body = 'e' + gen + '_' + crypto.randomBytes(32).toString('hex');
  return body + '.' + _hmac(body).slice(0, 24);
}
function verifyDeviceToken(t) {
  try {
    if (typeof t !== 'string' || !hasDev()) return null;
    const parts = /^(e(?:(0|[1-9]\d*)_)?[a-f0-9]{64})\.([a-f0-9]{24})$/.exec(t);
    if (!parts || Number(parts[2] || 0) !== _devGen()) return null;
    const expected = Buffer.from(_hmac(parts[1]).slice(0, 24), 'hex');
    return crypto.timingSafeEqual(expected, Buffer.from(parts[3], 'hex')) ? 'edit' : null;
  } catch { return null; }
}
const _revokedBag = () => (accessSecret.revoked = accessSecret.revoked || {});
const DEVICE_GRACE_MS = 24 * 3600000;
const isRevoked = t => {
  const bag = accessSecret?.revoked;
  const digest = devDigest(t);
  return !!bag && Object.hasOwn(bag, digest) && !inDeviceGrace(digest);
};
function inDeviceGrace(digest) {
  const entry = accessSecret?.revoked?.[digest];
  if (!entry || typeof entry !== 'object' ||
      (Object.hasOwn(entry,'role') && entry.role !== 'edit')) return false;
  const now = Date.now(), until = entry.graceUntil;
  return Number.isSafeInteger(now) && Number.isSafeInteger(until) &&
    until > now && until <= now + DEVICE_GRACE_MS;
}
// Touch only an existing owner record. Missing devices must be authorized again.
const _devTouch = new Map();
function touchDevice(t, role, ip) {
  if (role !== 'edit') return;
  try {
    const d = devDigest(t), record = accessSecret?.devices?.[d];
    if (record?.role !== 'edit' || Date.now() - (_devTouch.get(d) || 0) < 300000) return;
    const previousAccess = structuredClone(accessSecret);
    record.ts = Date.now();
    record.at = new Date().toLocaleString('zh-CN');
    if (ip) record.ip = ip;
    if (saveAccessOrRestore(previousAccess)) _devTouch.set(d, Date.now());
  } catch { console.error('[lock] 设备台账更新失败'); }
}
const hasDev = () => !accessWriteUncertain && !!(accessSecret && accessSecret.salt && accessSecret.hash);
const SYSTEM_FP = new Set(require('./src/core/maintenance-fingerprints'));
function revokeEditSessionsForDevices(digests) {
  const removed = new Set(digests);
  for (const token of _tokens.keys()) {
    const bound = _editSessionDevices.get(token);
    if (!bound || removed.has(bound)) {
      _tokens.delete(token); _editSessionDevices.delete(token); _passwordOnlyEditSessions.delete(token);
    }
  }
}
function issueToken(role, deviceToken, { passwordOnly = false } = {}) {
  if (role !== 'edit') throw Error('仅支持所有者会话');
  if (!deviceToken && !passwordOnly) throw Error('所有者会话必须绑定授权设备');
  const t = crypto.randomBytes(24).toString('hex');
  _tokens.set(t, Date.now() + 60 * 60 * 1000);
  if (deviceToken) _editSessionDevices.set(t, devDigest(deviceToken));
  else _passwordOnlyEditSessions.set(t, _devGen());
  return t;
}
// 长期设备令牌：每台设备独立登记，均属于同一所有者。
// fp = 浏览器侧的本机指纹：同一次安装只认一个 fp，重复登录只更新那一条，
//      不再像旧版那样每解锁一次就堆一条新记录（用户看到的「已授权设备太多了」就是这么来的）。
function issueDevice(meta, role) {
  const dt = mkDeviceToken(role);
  const previousAccess = structuredClone(accessSecret);
  const bag = accessSecret;
  if (!bag.devices) bag.devices = {};
  const fp = (meta && meta.fp) ? String(meta.fp).slice(0, 40) : '';
  if (fp) {
    const _rev = _revokedBag();
    for (const k of Object.keys(bag.devices)) {
      const v = bag.devices[k];
      if (v && v.fp === fp) {
        delete bag.devices[k];   // 同一台物理设备：旧记录作废，只留最新一条
        // ⛔⛔ go 轮 F3（2026-10-13）根治「设备台账无限堆积」的第一处根因：
        //    自证令牌（verifyDeviceToken）验签根本不查设备台账 —— 只验签名 + revoked 名单。
        //    所以这里光删台账，旧令牌照样能自证通过 → 每次口令登录签一枚新令牌，
        //    旧令牌全都还活着 → 下次旧令牌一用，touchDevice 见 !bag[d] 就补一条
        //    「已授权设备（自动恢复）」占位（不带 fp、无法归并）→ 台账只涨不消。
        //    修法：作废旧记录时，把旧令牌摘要（台账键本身就是 devDigest，与 revoked 名单同口径）
        //    同步写进 revoked 名单，旧令牌当场死亡，占位链从源头断掉。
        //    ⚠️ FPUBLISH01（_post_publish.py 的本地同步身份）也是这条路签的：
        //       每次发布作废上一本、签新的一本，新令牌当场写回 config.json 并重启副本，
        //       旧令牌此后无人引用 —— 行为正确且台账恒为 1 条。
        //    ⛔ #291（dz+ 轮）：同 fp 重签**不再当场踢死** —— 给 24 小时宽限。
        //       用户反复抱怨「频繁踢设备下线」：同一台电脑开两个浏览器/两个标签，
        //       新登录会把旧令牌立刻作废，另一个页面下一次请求就弹回登录门。
        //       宽限只给「同 fp 重签」这一条路（同一台物理设备），
        //       人工撤销 / 一键清理仍然当场生效（见 /api/lock/revoke 与 prune）。
        //       ⛔ 词条写成对象并带 graceUntil，isRevoked 才判得出「到期」；
        //          老格式一律按永久撤销，不把历史撤销记录放回活人。
        if (!_rev[k]) _rev[k] = { at: new Date().toLocaleString('zh-CN'), reason: '同一设备(fp)重新签发，旧令牌 24 小时宽限后作废', fp, role: 'edit', graceUntil: Date.now() + DEVICE_GRACE_MS };
      }
    }
    // ⛔ hz 轮补漏：同一设备之前用旧令牌走过 touchDevice → 创建了不带 fp 的 restored 占位，
    //    现在用新令牌（有 fp）再走 issueDevice → 有 fp 记录与无 fp 占位共存 → 面板显示两条。
    //    根治：新设备有 fp 时，把同 role 下所有无 fp 的 restored 占位一并清掉。
    for (const k of Object.keys(bag.devices)) {
      const v = bag.devices[k];
      if (v && v.restored && !v.fp) {
        delete bag.devices[k];
        if (!_rev[k]) _rev[k] = { at: new Date().toLocaleString('zh-CN'), reason: '有fp设备登录后清除旧占位', fp: '(none)' };
      }
    }
  }
  bag.devices[devDigest(dt)] = {
    name: (meta && meta.name) || '未命名设备', ip: (meta && meta.ip) || '',
    at: new Date().toLocaleString('zh-CN'), ts: Date.now(),
    fp: fp || undefined,
    ...(process.env.V6_ISOLATED_BOOT_SMOKE === '1' && /^FAYO_QA_[A-Z0-9_-]{1,25}$/.test(fp) ? {acceptance:{schemaVersion:1,kind:'isolated-fixture',fp}} : {}),
    role: 'edit'
  };
  if (!saveAccessOrRestore(previousAccess)) throw new Error('授权设备登记保存失败，请检查私有卷后重试');
  return dt;
}
// Private device ledger compatibility is intentionally narrow. An invalid
// signed token, a stale generation or a removed credential cannot be retried
// as an unsigned token. A grace record requires the live replacement device.
function authorizedDevice(t) {
  if (!hasDev() || typeof t !== 'string' || !t || t.length > 256 || isRevoked(t)) return null;
  const signed = verifyDeviceToken(t) === 'edit';
  if (!signed && !/^[a-f0-9]{64}$/.test(t)) return null;
  const digest = devDigest(t), device = accessSecret.devices?.[digest];
  if (device) return device.role === 'edit' && !Object.hasOwn(accessSecret.revoked || {}, digest) ? device : null;
  if (!signed || !inDeviceGrace(digest)) return null;
  const grace = accessSecret.revoked?.[digest], fp = grace?.fp;
  // Legacy grace entries had no role. Only a signed e-token with the same
  // live owner device can use one. No maintenance or retired-role grace.
  if (!fp || SYSTEM_FP.has(fp)) return null;
  for (const [key, current] of Object.entries(accessSecret.devices || {})) {
    if (current?.role === 'edit' && current.fp === fp && !accessSecret.revoked[key]) return current;
  }
  return null;
}
function roleOf(t, ip) {
  if (!hasDev() || !t || typeof t !== 'string') return null;
  const syncToken = S.config?.syncUpstream?.token;
  if (t === syncToken) return null;
  if (_tokens.has(t)) {
    const exp = _tokens.get(t), now = Date.now();
    const digest = _editSessionDevices.get(t);
    const passwordOnly = _passwordOnlyEditSessions.has(t) && _passwordOnlyEditSessions.get(t) === _devGen();
    const record = digest && accessSecret.devices?.[digest];
    if (!Number.isSafeInteger(now) || !Number.isSafeInteger(exp) || now >= exp || now < exp - 3600000 ||
        (!digest && !passwordOnly) || (digest && (record?.role !== 'edit' ||
        SYSTEM_FP.has(record.fp) || accessSecret.revoked?.[digest] ||
        (typeof syncToken === 'string' && syncToken && devDigest(syncToken) === digest)))) {
      _tokens.delete(t); _editSessionDevices.delete(t); _passwordOnlyEditSessions.delete(t);
      return null;
    }
    return 'edit';
  }
  const device = authorizedDevice(t);
  if (!device || SYSTEM_FP.has(device.fp)) return null;
  touchDevice(t, 'edit', ip || '');
  return hasDev() ? 'edit' : null;
}
function checkToken(t) { return roleOf(t) === 'edit'; }
function tokenRejectReason(t) {
  if (!t || typeof t !== 'string') return '';          // 压根没带令牌 = 正常未登录
  const exp = _tokens.get(t);
  if (exp) return Date.now() >= exp ? 'expired' : '';
  const selfRole = verifyDeviceToken(t);
  if (selfRole) return isRevoked(t) ? 'revoked' : '';
  // 自证令牌验真失败、但长得像设备令牌（e|v + 世代 + .sig）→ 世代号不符（口令已重设）
  // 或 machineKey 变了。签名本身不对的情况也归到这里：对外不能说"你这枚令牌是伪造的"，
  // 统一给"旧登录已失效"这个安全且真实的说法。
  if (t.indexOf('.') > 10 && (t[0] === 'e' || t[0] === 'v')) return 'superseded';
  return '';
}
function tokenRejectMsg(why) {
  if (why === 'expired') return '登录已超时，请重新验证所有者口令';
  if (why === 'revoked') return '这台设备的授权已被撤销（可能是在别的设备上操作，或被人收回了权限）；确认是你本人的话，重新输入口令即可重新授权这台设备';
  if (why === 'superseded') return '口令已更改，这台设备上保存的旧登录已失效，请用新口令重新登录';
  return '该设备需验证口令后才能查看数据';
}
function pwdOk(pwd, role) {
  if (role !== 'edit' || typeof pwd !== 'string' || !pwd) return false;
  const st = accessSecret;
  if (!st || !st.salt || !st.hash) return false;
  // ⛔ 2026-10-06 补（本轮角度：外部可控参数的边界）：校验走的是 **scryptSync** ——
  //    同步执行、吃满一个核，而口令长度完全由请求方决定。任何能访问到这个端口的人
  //    发一个几十 MB 的"密码"，HMAC 就要在这段数据上反复迭代，整个进程**同步卡死**：
  //    面板打不开、定时推送全停 —— 从外面看既不是报错也不是崩溃，就是"服务假死"，最难排查。
  //    真实口令不可能超过 PWD_MAXLEN 位，超了直接判错，根本不去碰那次昂贵的派生。
  //    （只影响"校验"，不影响"设置"：设置侧另有长度上限校验，见 /api/lock/setup 等三处。）
  if (String(pwd == null ? '' : pwd).length > PWD_MAXLEN) return false;
  try {
    const h = hashPwd(pwd, st.salt);
    return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(st.hash, 'hex'));
  } catch { return false; }
}
const boundPhoneOf = () => String(process.env.QD_BOUND_PHONE
  || (typeof S !== 'undefined' && S && S.config && S.config.boundPhone) || '');
const normPhone = p => String(p || '').replace(/[^\d]/g, '').replace(/^0*86/, '');
const phoneStore = () => (accessSecret && accessSecret.phone) || null;
const hasPhone = () => !!(phoneStore() && phoneStore().salt && phoneStore().hash);
function phoneMasked(p) {
  const s = String(p || '');
  if (s.length <= 4) return s.replace(/\d/g, '*');
  return s.slice(0, 3) + '*'.repeat(Math.max(2, s.length - 5)) + s.slice(-2);
}
function phoneOk(p) {
  const st = phoneStore();
  if (!st || !st.salt || !st.hash) return false;
  try {
    const h = crypto.scryptSync(normPhone(p), st.salt, 32).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(st.hash, 'hex'));
  } catch { return false; }
}
// 验证码池 + 限流：必须在 bindPhone 之前声明，否则首次自动绑定时会踩 TDZ
// 验证码和授权凭据仅存带密钥摘要，重启后在途凭证失效。
const _otp = new Map();
const _otpHit = new Map();
const { createPrivateOtp, PURPOSES: privateOtpPurposes } = require('./src/server/private-otp');
const privateOtp = createPrivateOtp({ records: _otp, hits: _otpHit });
function otpPurpose(input) {
  const purpose = input === undefined ? 'reset-password' : input;
  return typeof purpose === 'string' && Object.hasOwn(privateOtpPurposes, purpose) ? purpose : '';
}
function sensitiveOtpScope(req, purpose, binding = '', res = null) {
  if (!otpPurpose(purpose) || !feishuSecReady() || S.config?.pushRole === 'replica' || isReplica()) return null;
  let authorityEpoch;
  try {
    userConfigStore.verify();
    authorityEpoch = require('./src/core/notice-authority').noticeAuthorityVersion();
    if (!Number.isSafeInteger(authorityEpoch) || authorityEpoch < 0) return null;
  } catch { return null; }
  if (purpose === 'new-device' && (typeof binding !== 'string' || !binding || binding.length > 40)) return null;
  const ip = clientIp(req);
  const token = req.__tok || '';
  const anonymous = purpose === 'reset-password' || purpose === 'new-device';
  if (!anonymous && roleOf(token, ip) !== 'edit') return null;

  // Separate simultaneous unauthenticated browsers behind the same NAT. This
  // nonce identifies the challenge requester; it never grants a login/session.
  const cookie = String(req.headers?.cookie || '').match(/(?:^|;\s*)fayo_otp_origin=([0-9a-f]{48})(?:;|$)/);
  let client = anonymous ? cookie?.[1] : token;
  if (!client && anonymous && res) {
    client = crypto.randomBytes(24).toString('hex');
    const secure = req.socket?.encrypted || process.env.QD_CLOUD === '1';
    res.setHeader('Set-Cookie', 'fayo_otp_origin=' + client + '; HttpOnly; SameSite=Strict; Path=/api; Max-Age=900' + (secure ? '; Secure' : ''));
  }
  if (!client) return null;
  const channel = feishuChannel('private');
  const account = privateOtp.hash(accessSecret?.hash, accessSecret?.gen,
    phoneStore()?.hash, channel.id, channel.secret, channel.revision, authorityEpoch);
  return { account, purpose, ip, client: privateOtp.hash(client), binding: purpose === 'new-device' ? binding : '' };
}
function checkSensitiveOtp(req, body, purpose, binding = '') {
  return privateOtp.grant(sensitiveOtpScope(req, purpose, binding), body?.otpToken, false);
}
function consumeSensitiveOtp(req, body, purpose, binding = '') {
  return privateOtp.grant(sensitiveOtpScope(req, purpose, binding), body?.otpToken, true);
}
function reserveOwnerRecovery(code, purpose, req) {
  // The standalone desktop uses replica mode to block outbound delivery.
  // Only its local account can redeem the OS owner's one-use reset key.
  if (S.config?.pushRole === 'replica' || isReplica() || process.env.V6_WINDOWS_OWNER_RECOVERY) {
    if (!windowsOwnerRecoveryRequest(req)) return false;
  }
  return require('./src/server/owner-recovery').reserve(ACCESS_FILE, accessSecret, purpose, code);
}
// Only offer local recovery where the existing one-use key may be redeemed.
function windowsOwnerRecoveryRequest(req) {
    const upstream = S.config?.syncUpstream;
    const authority = '127.0.0.1:' + PORT;
    const headers = req?.headers || {};
    if (process.env.V6_WINDOWS_OWNER_RECOVERY !== '1' || process.env.V6_ISOLATED_BOOT_SMOKE === '1' ||
        S.config?.pushRole !== 'replica' || upstream?.enabled !== false || upstream.url || upstream.token ||
        require('./src/server/settings-paths').hasSettingsVolume(process.env) || process.env.QD_TRUSTED_PROXY_IPS ||
        HOST !== '127.0.0.1' || process.env.QD_PUBLIC_URL !== 'http://' + authority ||
        req?.socket?.localAddress !== HOST || req.socket.remoteAddress !== HOST || req.socket.localPort !== Number(PORT) ||
        headers.host !== authority || Object.keys(headers).some(name => /^(?:forwarded$|x-forwarded-|x-real-ip$)/.test(name)) ||
        !sameOriginOk(req, {})) return false;
    return true;
}
function invalidateSensitiveOtp() {
  privateOtp.clear();
}
// 绑定或改绑找回标识需验证已授权所有者设备、原口令和私密验证码。
function bindPhone(num, boundBy = 'user') {
  const n = normPhone(num);
  if (!/^[+()\d\s-]+$/.test(String(num)) || !/^\d{7,15}$/.test(n)) return { ok: false, error: '手机号格式不正确' };
  const salt = crypto.randomBytes(16).toString('hex');
  const previousAccessSecret = structuredClone(accessSecret);
  accessSecret = accessSecret || { devices: {} };
  // boundBy：'user' = 用户在面板里自己绑的，任何默认逻辑都不许再覆盖它
  delete accessSecret.phoneUnboundByUser;
  accessSecret.phone = { salt, hash: crypto.scryptSync(n, salt, 32).toString('hex'), masked: phoneMasked(n), boundAt: new Date().toISOString(), boundBy };
  if (!saveAccessOrRestore(previousAccessSecret)) return { ok: false, error: '找回手机号保存失败，本次改绑已回滚；原绑定与在途验证保持有效，请检查磁盘后重试。' };
  // 换号立即作废在途验证码/重置凭证，避免旧验证码在新号体系下继续可用
  invalidateSensitiveOtp();
  return { ok: true, masked: accessSecret.phone.masked };
}
// 首次启动默认绑定用户指定的号码，保证「忘记密码」开箱可用（之后可在面板改绑）。
// 只在「从未绑定过」时兜底；用户一旦自己改绑，boundBy 变成 user，默认值永不再覆盖 ——
// 旧版正是因为这里每次都把 10 位的错号写回去，才出现「改了又变回尾号 34」。
if (!hasPhone() && !accessSecret?.phoneUnboundByUser) {
  const _p0 = boundPhoneOf();
  if (!_p0) {
    console.warn('[phone] ⚠️ 未配置找回手机号（环境变量 QD_BOUND_PHONE 或 config.boundPhone）——' +
      '「忘记密码」通道不可用。号码不写死在源码里是刻意的：源码包一旦外发就等于交出找回通道。');
  } else {
    try {
      bindPhone(_p0, 'default');
    } catch (e) { console.error('[phone] 默认绑定失败', e && e.message); }
  }
}
// 自愈：早期版本把默认号写成 10 位（少一位），掩码尾号就永远是 34 —— 用户改都改不回来。
// 这里拿盐重新算一遍哈希，确认存的还是那个错号就静默纠正为 11 位，不需要用户手动改。
// 注：早期版本曾把默认号写成 10 位（少一位），导致掩码尾号永远是 34 —— 那段自愈代码
//     曾在这里拿硬编码的 10 位错号比对哈希。它已完成使命（线上早就是正确的 11 位），
//     且把号码片段留在源码里本身就是泄露，故移除。真再出现位数问题，走上面的告警排查。
// ── u 版：内存凭证类 Map 定期清扫 + 硬上限（长跑不再无界增长）─────────────────
// _tokens（会话令牌）、_otp（验证码/重置凭证）、AUTH_CODES（授权码）、
// _otpHit/_authFail（限流计数）都只增不扫的话，跑几个月内存里全是尸体。
setInterval(() => {
  const now = Date.now();
  try { for (const [t, exp] of _tokens) if (exp < now) { _tokens.delete(t); _editSessionDevices.delete(t); _passwordOnlyEditSessions.delete(t); } } catch {}
  try { for (const [k, v] of _otp) if (!v || (v.exp || 0) < now) _otp.delete(k); } catch {}
  try { _sweepCodes(); } catch {}
  try { for (const [k, v] of _otpHit) if (now - ((v && v.t) || 0) > 10 * 60 * 1000) _otpHit.delete(k); } catch {}
  try { for (const [k, v] of _authFail) if (now - ((v && v.t) || 0) > AUTH_WIN) _authFail.delete(k); } catch {}
  // ⛔ 2026-10-07 补（本轮角度：造出来就该消失的东西）：_devTouch 是**每枚令牌一条**的
  //    「写盘节流表」（touchDevice 用它做 5 分钟去重），键是令牌摘要 —— 而用口令登录每次都会
  //    签一枚新令牌，令牌 1 小时后过期、这条记录却**永远留着**，全项目 0 处 delete。
  //    它当初漏在这份清扫清单外，正是"同一件事（凭证类 Map 定期清扫）在不同地方不是一个口径"。
  //    6 小时足够（节流窗口只有 5 分钟），过期的一律清掉。
  try { for (const [k, t] of _devTouch) if (now - (t || 0) > 6 * 3600 * 1000) _devTouch.delete(k); } catch (e) {}
  for (const m of [_tokens, _otp, AUTH_CODES, _otpHit, _authFail, _devTouch]) {   // 兜底硬上限
    try { if (m.size > 5000) { const ks = [...m.keys()].slice(0, m.size - 2500); for (const k of ks) m.delete(k); } } catch {}
  }
  for (const t of _editSessionDevices.keys()) if (!_tokens.has(t)) _editSessionDevices.delete(t);
  for (const t of _passwordOnlyEditSessions.keys()) if (!_tokens.has(t)) _passwordOnlyEditSessions.delete(t);
}, 10 * 60 * 1000).unref();
let _feishuSecurityQueue=null;
function feishuSecurityQueue() {
  return _feishuSecurityQueue??=require('./src/server/feishu-security-queue').createFeishuSecurityQueue({
    channel:()=>feishuChannel('private'),
    authority:()=>{
      const current=feishuProbeAuthority();
      return current?{primary:true,epoch:current.epoch,revision:current.revision}:{primary:false};
    },
    transportScheduler:feishuTransportScheduler,
    send:(id,secret,text)=>feishuProbeSend(id,secret,text)
  });
}
function pushVerifyCode(code, minutes, onDelivery, purposeLabel = '找回密码', dispatchGuard) {
  // OTP must never be routed to the public bot, even on delivery failure.
  if (S.config?.pushRole === 'replica' || isReplica()) {
    pushLog('副本拦截(验证码不外发)', '[验证码已隐藏]', { note: '副本禁止真实推送' });
    if (typeof onDelivery === 'function') onDelivery('blocked');
    return false;
  }
  if (!feishuSecReady()) {
    pushLog('🔒 验证码未发送', '[验证码已隐藏]', { note: '私密机器人未配置，绝不退回公共群' });
    if (typeof onDelivery === 'function') onDelivery('unavailable');
    return false;
  }
  const tail = (phoneStore() && phoneStore().masked) || '';
  const secText = `🔐 绯曜身份验证 · ${purposeLabel}\n账户找回标识：${tail || '未绑定'}\n本次验证码：${code}\n有效期 ${minutes} 分钟，仅可使用一次。`;
  return feishuSecurityQueue().send({text:secText,expiresAt:dispatchGuard?.expiresAt,isCurrent:dispatchGuard?.isCurrent},state => {
    const status=['accepted','failed','blocked','unknown'].includes(state)?state:'unknown';
    if (typeof onDelivery === 'function') onDelivery(status);
    const note = status === 'accepted' ? '网关已受理，设备送达待确认' :
      status === 'failed' ? '私密发送失败' : status === 'blocked' ? '请求、时效或私密通道已失效，未发送' : '网关状态未知';
    pushLog('验证码(私密飞书)', '[验证码已隐藏]', { channel:'飞书·私密',
      detail:status==='failed'?'rejected':status,receiverConfirmed:false,note });
  });
}
// 所有者口令的变更通知只报结果，不报明文；沿用专用私密机器人。
async function sendPwdCard(recoveryMethod) {
  const record=detail=>{
    pushLog('口令变更通知(私密飞书)','所有者密码已重置',{channel:'飞书·私密',detail,receiverConfirmed:false,
      note:{accepted:'网关已受理，设备送达待确认',unknown:'结果未知，未重复发送',blocked:'当前通道不可用，未发送',rejected:'私密发送失败，未重发'}[detail]});
    return detail==='blocked'?'not_sent':detail;
  };
  if (S.config?.pushRole === 'replica' || isReplica() || !feishuSecReady()) return record('blocked');
  const message = '绯曜所有者口令已重置。身份核验方式：' + recoveryMethod + '。如非本人操作，请检查设备授权。';
  const channel = feishuChannel('private');
  try {
    const receipt = await feishuProbe(channel.id, channel.secret, redactSecrets(message));
    if (receipt?.ok===true && receipt.status==='accepted') return record('accepted');
    if (receipt?.ok===false && receipt.status==='rejected') return record('rejected');
  } catch {}
  return record('unknown');
}
// 接口响应统一出口。手机端「刷新慢」的一大主因是 /api/state 这类响应动辄几百 KB，
// 4G 下拉取+解析都很吃力。这里对超过 1KB 的响应做 gzip（通常能压到 1/5 ~ 1/10），
// 只在客户端声明支持时才压，压缩失败自动回退明文，不影响任何调用方。
let _gzipOn = true;
let _curReq = null;
function json(res, obj, req) {
  // Market and detail responses can outlive their session during a read or asynchronous compression.
  if (res.authorityDenied?.() || res.stockReadDenied?.()) return;
  let s;
  try { s = JSON.stringify(res.marketCardTransform?res.marketCardTransform(obj):obj); } catch { s = '{"ok":false,"error":"序列化失败"}'; }
  // 调用方多数只传 (res, obj)，这里兜底读当前请求：不改几百处调用也能拿到 accept-encoding
  const _r = req || (res.stockReadDenied && res.req) || _curReq;
  const ae = (_r && _r.headers && _r.headers['accept-encoding']) || '';
  if (_gzipOn && s.length > 1024 && /\bgzip\b/.test(ae)) {
    try {
      zlib.gzip(Buffer.from(s, 'utf8'), (err, buf) => {
        if (res.authorityDenied?.() || res.stockReadDenied?.()) return;
        try {
          if (err || !buf) throw new Error('gzip failed');
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Encoding': 'gzip', 'Vary': 'Accept-Encoding',
            'Cache-Control': /(?:^|,)\s*private\s*(?:,|$)/i.test(res.getHeader?.('Cache-Control') || '')
              ? 'private, no-store' : 'no-store'
          });
          res.end(buf);
        } catch {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(s);
        }
      });
      return;
    } catch { /* 落到下面的明文分支 */ }
  }
  if (res.authorityDenied?.() || res.stockReadDenied?.()) return;
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(s);
}
// A route may confirm a credential already admitted at the request gate.
// Loopback, forwarded addresses and the development environment confer no identity.
function isEditorReq(req, tok) {
  if (tok && req?.__tok && tok !== req.__tok) return false;
  const token = req?.__tok || tok || '';
  return roleOf(token, clientIp(req)) === 'edit';
}
function confirmAccountSetting(req, res, body, purpose) {
  if (!requireEditor(res, body.token, req)) return false;
  if (!isTrustedFeishuEditor(req)) {
    json(res, { ok: false, error: '请先在已授权的所有者设备上登录' });
    return false;
  }
  if (authThrottle(req, purpose) || !pwdOk(body.currentPassword || body.password, 'edit')) {
    authFail(req, purpose);
    json(res, { ok: false, error: '请验证当前所有者密码' });
    return false;
  }
  authOk(req, purpose);
  if (!feishuSecReady()) {
    json(res, { ok: false, code: 'OTP_CHANNEL_UNAVAILABLE', purpose, error: '私密飞书绑定不可核验，未更改账户设置' });
    return false;
  }
  if (!checkSensitiveOtp(req, body, purpose)) {
    json(res, { ok: false, code: 'OTP_REQUIRED', purpose, error: '需要私密飞书验证码' });
    return false;
  }
  return true;
}
function ownerAuthInput(p, raw) {
  if (!p.startsWith('/api/lock/') && !p.startsWith('/api/auth/')) return null;
  let input;
  try { input = JSON.parse(raw || '{}'); } catch { return null; }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  // Authentication payloads are flat. JSON.parse alone would silently
  // replace a conflicting identity, device or refusal with the last value.
  let keyCount=0;
  for (const field of String(raw||'').matchAll(/"(?:[^"\\]|\\.)*"\s*(:?)/g))
    if (field[1]) keyCount++;
  if (keyCount!==Object.keys(input).length || Object.values(input).some(value=>value!==null && typeof value==='object')) return null;
  const legacyAuto = ['/api/lock/unlock','/api/lock/trust'].includes(p) && input.role === 'auto';
  if (Object.hasOwn(input,'role') && input.role !== 'edit' && !legacyAuto) return null;
  return input;
}
function validOwnerFingerprint(fp) {
  return typeof fp === 'string' && fp.length > 0 && fp.length <= 40 &&
    fp.trim() === fp && !/[\x00-\x1f\x7f]/.test(fp) && !SYSTEM_FP.has(fp);
}
function confirmDevice(req, res, raw, role, fp) {
  const token = req.__tok || '';
  const digest = _editSessionDevices.get(token) || devDigest(token);
  const known = accessSecret?.devices?.[digest];
  if (role === 'edit' && fp && known?.fp === fp && isTrustedFeishuEditor(req)) return true;
  const purpose = 'new-device';
  const body = JSON.parse(raw || '{}');
  if (!feishuSecReady()) {
    json(res, { ok: false, code: 'OTP_CHANNEL_UNAVAILABLE', purpose,
      ...(windowsOwnerRecoveryRequest(req) ? { recovery: 'windows-local' } : {}),
      error: '私密飞书绑定不可核验，请使用已授权设备或独立恢复凭据' });
    return false;
  }
  if (consumeSensitiveOtp(req, body, purpose, fp)) return true;
  json(res, { ok: false, code: 'OTP_REQUIRED', purpose, error: '请验证本次设备授权的私密飞书验证码' });
  return false;
}
function requireEditor(res, tok, req, reply) {
  if (!isEditorReq(req, tok)) {
    if(typeof reply==='function'){
      reply(403,{ok:false,locked:true,readOnly:true,error:'需要当前编辑会话'});
      return false;
    }
    json(res, { ok: false, error: '需要已授权的所有者会话', locked: true, readOnly: true });
    return false;
  }
  return true;
}
// 认证限流和设备审计仅采信直连地址，或显式可信代理提交的完整转发链。
// 未配置 QD_TRUSTED_PROXY_IPS 时，无论客户端发什么 XFF/X-Real-IP 都不能轮换限流 IP。
const { clientIp } = require('./src/server/trusted-proxy-ip');
const { sessionHeaderToken } = require('./src/server/session-header-token');
// ── u 版 H3：认证接口限流（原来零限流，口令/6位授权码可被在线爆破）──────────────
// 同一 IP 对同一认证接口 10 分钟内失败 10 次 → 锁定 10 分钟；成功即清零。
const _authFail = new Map();
const AUTH_WIN = 10 * 60 * 1000, AUTH_MAX = 10;
function authThrottle(req, path) {
  const r = _authFail.get(clientIp(req) + '|' + path);
  if (r && Date.now() - r.t < AUTH_WIN && r.n >= AUTH_MAX) return Math.max(1, Math.ceil((r.t + AUTH_WIN - Date.now()) / 1000));
  return 0;
}
function authFail(req, path) {
  const k = clientIp(req) + '|' + path, now = Date.now(), r = _authFail.get(k);
  if (r && now - r.t < AUTH_WIN) { r.n++; return; }
  _authFail.set(k, { n: 1, t: now });
}
function authOk(req, path) { _authFail.delete(clientIp(req) + '|' + path); }
// Sensitive settings always require a registered editor device, including on loopback.
function isTrustedFeishuEditor(req) {
  const token = req.__tok;
  if (!token) return false;
  const digest = _editSessionDevices.get(token) || devDigest(token);
  const device = accessSecret?.devices?.[digest];
  return !!device && device.role === 'edit' && !device.restored &&
    roleOf(token, clientIp(req)) === 'edit';
}
function handleFeishuSettings(req,res) {
  const reply=(status,data)=>{
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(JSON.stringify(data));
  };
  if(isReplica() || S.config.pushRole==='replica' || !isTrustedFeishuEditor(req))
    return reply(403,{ok:false,code:'FEISHU_EDITOR_REQUIRED',error:'请使用本人已授权设备登录主实例。'});
  if(req.method!=='GET')return reply(405,{ok:false,error:'通道凭据仅限安全部署环境管理。'});
  try {
    const {value,revision}=userConfigStore.readPrivateRoute();
    const route=privateOwnerRoute();
    return reply(200,feishuSettings.view(value,process.env,revision,route?.configRevision===revision));
  } catch {return reply(503,{ok:false,code:'FEISHU_SETTINGS_UNAVAILABLE',error:'私密通道无法核验。'});}
}
// Reject unsupported verbs before an archive lookup, supplier read or worker dispatch.
const readOnlyMarketRoutes=new Set(['/api/state','/api/learn-status',
  '/api/push-log','/api/stock-news-risk','/api/stream']);
function handle(req, res, u, body) {
  _curReq = req;               // json() 兜底用它读 Accept-Encoding（决定是否 gzip）
  let p = u.pathname;
  if (p.startsWith('/api/') || p.startsWith('/srcpkg/')) {
    res.authorityDenied = () => denyUncertainAccess(res);
    if (res.authorityDenied()) return;
  }
  const headerToken = sessionHeaderToken(req);
  const bodyToken = (() => {
    if (req.method !== 'POST' || !body) return '';
    try { const t=JSON.parse(body)?.token; return typeof t === 'string' ? t : ''; }
    catch { return ''; }
  })();
  req.__tok = headerToken || bodyToken;
  if (headerToken && bodyToken && headerToken !== bodyToken) {
    res.writeHead(400,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    return res.end(JSON.stringify({ok:false,locked:true,error:'会话凭据不一致，请重新登录'}));
  }
  // URL credentials must never authorize a request or turn a copied link
  // into a login. Existing clients may repeat a matching, independently
  // authenticated value for a route's own consistency check.
  if (u.searchParams.has('token') && (!req.__tok || u.searchParams.get('token') !== req.__tok ||
      u.searchParams.getAll('token').length !== 1)) {
    res.writeHead(req.__tok ? 400 : 403,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    return res.end(JSON.stringify({ok:false,locked:true,needPassword:true,error:'链接不能用于登录，请使用原会话'}));
  }
  if (fayoEntries.has(p)) p = '/nova/tianshu.html';
  const isAsset=personalShell.has(p);
  const isAuth = p === '/api/lock/status' || p === '/api/lock/setup' || p === '/api/lock/unlock' ||
    p === '/api/lock/trust' || p === '/api/lock/forgot' || p === '/api/lock/otp-delivery' ||
    p === '/api/lock/verify-code' || p === '/api/lock/reset-pwd' || p === '/api/auth/redeem';
  if (!isAsset && !isAuth) {
    const tok = req.__tok;
    const why = tokenRejectReason(tok);
    if (!checkToken(tok)) {
      if (res.authorityDenied?.()) return;
      if (tok || p==='/api/selection/daily' && req.method==='POST') {
        res.writeHead(403, {'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store'});
        return res.end(JSON.stringify({ok:false,locked:true,needPassword:true,reason:why || 'invalid',error:tokenRejectMsg(why)}));
      }
      return json(res, {ok:false, locked:true, needPassword:true, reason:'none', msg:tokenRejectMsg(why)});
    }
  }
  if (readOnlyMarketRoutes.has(p)) {
    res.setHeader('Cache-Control','private, no-store');
    if (req.method !== 'GET') {
      res.writeHead(405, {'Allow':'GET','Content-Type':'application/json; charset=utf-8'});
      return res.end(JSON.stringify({ok:false,error:'仅允许 GET'}));
    }
    for(const key of ['symbol','code','date','day','scope','provider','scanCode','scanDay','cursor','view','period']){
      if(u.searchParams.getAll(key).length>1){
        res.writeHead(400,{'Content-Type':'application/json; charset=utf-8'});
        return res.end(JSON.stringify({ok:false,error:'查询标识重复'}));
      }
    }
  }
  function bindReadRole(credential,current){
    const admitted = isEditorReq(req, credential);
    res.stockReadDenied=()=>{
      if (res.destroyed || res.writableEnded) return true;
      if (admitted && isEditorReq(req, credential) && (!current || current())) return false;
      res.writeHead(401,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify({ok:false,locked:true,needPassword:true,error:'会话已变更，请重新读取'}));
      return true;
    };
  }
  const owner=()=>!accessWriteUncertain&&roleOf(req.__tok,clientIp(req))==='edit';
  const personalLocal=()=>owner()&&process.env.V6_LOCAL_READONLY_MARKET==='1'&&windowsOwnerRecoveryRequest(req);
  if(p==='/api/selection/daily'){
    if(!requireEditor(res,req.__tok,req))return;
    return personalDaily.serve({req,res,u,body,owner,device:_editSessionDevices.get(req.__tok)||devDigest(req.__tok),canImport:personalLocal});
  }
  if(p==='/api/state'){
    bindReadRole(req.__tok,owner);
    const authenticated=owner();
    return json(res,{ok:authenticated,authenticated,sessionRole:authenticated?'edit':null,
      personal:true,intradayOpen:false,appVersion:APP_VER,dailyScan:authenticated?personalDaily.status():null,canImport:personalLocal()&&personalDaily.writable(),replica:isReplica(),
      canEditWatch:authenticated&&(!isReplica()||personalLocal()),
      marketStatus:'unavailable',completeForScope:false,count:null},req);
  }
  if (p === '/api/settings/feishu') return handleFeishuSettings(req,res);
  if(['/api/devices','/api/lock/phone'].includes(p)){
    res.setHeader('Cache-Control','private, no-store');
    if(req.method!=='GET'){
      res.writeHead(405,{'Allow':'GET','Content-Type':'application/json; charset=utf-8'});
      return res.end(JSON.stringify({ok:false,error:'请使用 GET 读取设置状态'}));
    }
    const params=u.searchParams;
    if([...params.keys()].some(k=>!['token','_'].includes(k)||params.getAll(k).length!==1)||
       params.has('token')&&params.get('token')!==req.__tok||
       params.has('_')&&!/^[0-9]{13}$/.test(params.get('_')))
      return json(res,{ok:false,error:'设置读取参数重复或会话不一致'});
    if(p!=='/api/lock/phone'&&!requireEditor(res,req.__tok,req))return;
    if(p!=='/api/lock/phone'||isEditorReq(req,req.__tok))bindReadRole(req.__tok);
  }
  if(p==='/api/learn-status'){
    if(!requireEditor(res,req.__tok,req))return;
    const reply=require('./src/server/research-read-reply').createResearchReadReply(res,owner);
    if(u.searchParams.size)return reply(400,{ok:false,error:'学习记录不接受链接参数'});
    const response=extra=>{const status=learningStatus(),c=status.counts;return {ok:true,status,total:c.total,voided:c.void,resolved:c.matured,pending:c.pending,samples:S.learn.samples||0,hits:S.learn.hits||0,hitRate:S.learn.samples?Math.round(S.learn.hits/S.learn.samples*100):null,buckets:S.learn.buckets||{},groups:S.learn.groups||null,scoreThreshold:S.learn.scoreThreshold||null,probThreshold:probThreshold(),byType:status.byType,...extra};};
    return reply(200,response());
  }
  // 推送流水查询：验证「定时推送到底发没发出去」（竞价/复盘/新闻/盘中快报都记在这里）
  if (p === '/api/push-log' && req.method === 'GET') {
    bindReadRole(req.__tok,owner);
    res.setHeader('Cache-Control','private, no-store');
    let lTok = (u.searchParams && u.searchParams.get('token')) || '';
    if (!requireEditor(res, lTok, req)) return;
    const params=u.searchParams;
    if([...params.keys()].some(k=>!['token','n','only'].includes(k)||params.getAll(k).length!==1)||
       params.has('token')&&lTok!==req.__tok||
       params.has('only')&&!['sent','accepted'].includes(params.get('only').toLowerCase())||
       params.has('n')&&!/^\d{1,9}$/.test(params.get('n'))){
      res.writeHead(400,{'Content-Type':'application/json; charset=utf-8'});
      return res.end(JSON.stringify({ok:false,error:'请核对投递列表范围或单条计划凭据'}));
    }
    const _pn = parseInt((u.searchParams && u.searchParams.get('n')) || '', 10);
    const _n = Math.max(1, Math.min(500, (typeof _pn === 'number' && isFinite(_pn)) ? _pn : 200));
    const _only = String((u.searchParams && u.searchParams.get('only')) || '').toLowerCase();
    const {projectPushLogDelivery}=require('./src/core/notification-delivery-view');
    const log=[],PUSH_LOG=records();
    for (const row of PUSH_LOG) {
      if (_only==='sent' && !pushIsOutStatus(row?.status)) continue;
      const view=projectPushLogDelivery(row,typeof redactSecrets==='function'?redactSecrets:undefined);
      if (_only==='accepted' && view.deliveryStatus!=='gateway-accepted') continue;
      log.push(view);
      if (log.length===_n) break;
    }
    let _sentToday = 0;
    try {
      const _ds = todayStr();
      for (const r of PUSH_LOG) {
        const ts = Number(r && r.ts) || 0;
        if (ts > 0 && dayKeyOf(ts) === _ds && pushIsOutStatus(r.status)) _sentToday++;
      }
    } catch {}
    return json(res, { ok: true, replica: isReplica(), count: PUSH_LOG.length, sentToday: _sentToday,
      shown: log.length, log, gov: pushGovStat() });
  }
  if(p==='/api/stock-news-risk'){
    res.setHeader('Cache-Control','private, no-store');
    const selectors=['code'];
    const rejectRead=(status,error)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify({ok:false,error}));};
    if(req.method!=='GET'){
      res.setHeader('Allow','GET');
      return rejectRead(405,'只允许 GET 读取');
    }
    if(body||Number(req.headers['content-length'])>0||req.headers['transfer-encoding'])
      return rejectRead(400,'读取请求不接受正文');
    if([...u.searchParams.keys()].some(k=>u.searchParams.getAll(k).length!==1||
       (k==='token'?u.searchParams.get(k)!==req.__tok:!selectors.includes(k))))
      return rejectRead(400,'查询参数不明确或与当前会话不一致');
    bindReadRole(req.__tok);
  }
  if (p === '/api/stock-news-risk' && req.method === 'GET') {
    res.setHeader('Cache-Control','no-store');
    const code=u.searchParams.get('code');
    if(!/^\d{6}$/.test(code||''))return json(res,{ok:false,error:'需要六位股票代码'});
    const row={code};
    const checkedAt=Date.now();
    const review=reviewRecommendationNews(row,checkedAt);
    return json(res,{ok:true,...review,coverage:newsRiskSnapshotView(checkedAt)},req);
  }
  if (p === '/api/stream') {
    const _streamToken = req.__tok;
    const _role = roleOf(_streamToken, clientIp(req));
    if (_role !== 'edit') {
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: false, error: 'SSE 连接需要有效的设备会话令牌', readOnly: true }));
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'private, no-store', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' });
    try { res.write(': connected\n\n'); } catch {}
    SSE.add(res);
    const _q = (u.searchParams || {});
    const _ip = clientIp(req);
    const _meta = {
      id: String(_q && _q.get ? (_q.get('dev') || '') : '').slice(0, 24) || ('anon-' + Math.random().toString(36).slice(2, 8)),
      role: _role,
      name: String(_q && _q.get ? (_q.get('dname') || '') : '').slice(0, 20),
      ua: req.headers['user-agent'] || '',
      ip: String(_ip).replace(/^::ffff:/, ''),
      at: Date.now(),
      local: false,
      authToken: _streamToken,
      authIp: clientIp(req)
    };
    SSE_CLIENTS.set(res, _meta);
    const iv = setInterval(() => {
      try {
        // 不能仅在建立连接时鉴权：设备被撤权或会话过期后，旧连接必须停止接收推送。
        if (roleOf(_streamToken, clientIp(req)) !== _role) {
          clearInterval(iv);
          SSE.delete(res); SSE_CLIENTS.delete(res);
          res.end();
          return;
        }
        res.write(': ping\n\n');
        const m = SSE_CLIENTS.get(res); if (m) m.at = Date.now();
      }
      catch { clearInterval(iv); SSE.delete(res); SSE_CLIENTS.delete(res); }
    }, 25000);
    req.on('close', () => { clearInterval(iv); SSE.delete(res); SSE_CLIENTS.delete(res); });
    return;
  }
  // 所有者当前在线设备
  if (p === '/api/devices') {
    const list = deviceList();
    return json(res, {
      ok: true,
      time: new Date().toLocaleTimeString('zh-CN'),
      edit: list.filter(x => x.role === 'edit').length,
      items: list, groups: groupByIp(list), ips: new Set(list.map(x => x.ip || '未知')).size
    });
  }
  // ---- 唯一所有者：首设、解锁、改密、恢复与设备管理 ----
  const authInput = ownerAuthInput(p, body);
  if (req.method === 'POST' && (p.startsWith('/api/lock/') || p.startsWith('/api/auth/')) && !authInput)
    return json(res, {ok:false,error:'所有者验证请求无效'});
  if (p === '/api/lock/status') {
    res.setHeader('Cache-Control','private, no-store');
    if(req.method!=='GET'){
      res.writeHead(405,{'Allow':'GET','Content-Type':'application/json; charset=utf-8'});
      return res.end(JSON.stringify({ok:false,error:'仅支持 GET 查询'}));
    }
    const tok0 = req.__tok;
    const role0 = roleOf(tok0, clientIp(req));
    const _diagGen = role0 === 'edit' ? { gen: _devGen() } : null;
    if(role0==='edit')bindReadRole(tok0);
    const _devOnly = (role0 === 'edit') ? {
      installedSource:RUNNING_RELEASE.status==='captured-installed-source'&&RUNNING_RELEASE.processId===process.pid
        &&/^[a-f0-9]{40}$/.test(RUNNING_RELEASE.sourceSha||'')?RUNNING_RELEASE.sourceSha:null
    } : null;
    return json(res, Object.assign({ hasPassword: hasDev(), local: false, role: role0 || null, hasBoundPhone: hasPhone(), boundPhone: role0 === 'edit' ? (phoneStore()?.masked || null) : null, appVer: APP_VER, recoveryAppVer: '20261115dc', pushRole: isReplica() ? 'replica' : 'primary', feishuSecReady: feishuSecReady() }, _diagGen || {}, _devOnly || {}));
  }
  if (p === '/api/lock/setup' && req.method === 'POST') {
    const pwd = typeof authInput.password === 'string' ? authInput.password.trim() : '';
    if (!hasDev() && !initialSetupAuthorized(req, authInput)) {
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: false, error: '首次设置需要私有初始化凭证', code: 'SETUP_AUTHORIZATION_REQUIRED' }));
    }
    if (pwd.length < 4 || pwd.length > PWD_MAXLEN) return json(res,{ok:false,error:'密码至少 4 位，且不超过 200 位'});
    if (authInput.fp !== undefined && !validOwnerFingerprint(authInput.fp))
      return json(res,{ok:false,error:'请核对设备标识'});
    if (hasDev()) return json(res, { ok: false, error: '密码已设置，请走解锁流程' });
    const salt = crypto.randomBytes(16).toString('hex');
    const previousAccessSecret = accessSecret;
    let identity;
    try {
      identity=preparePrincipalIdentity(accessSecret,{verifiedAction:'initial-setup',verifiedAt:Date.now(),
        verify:()=>accessSecret===previousAccessSecret&&!hasDev()&&initialSetupAuthorized(req,JSON.parse(body||'{}'))}).identity;
    } catch { return json(res,{ok:false,code:'ASSISTANT_IDENTITY_UNAVAILABLE',error:'账户身份记录未能核验，本次设置未保存。'}); }
    accessSecret = {
      ...previousAccessSecret, identity, salt, hash: hashPwd(pwd,salt),
      setAt: new Date().toISOString(), devices: {},
      machineKey: previousAccessSecret?.machineKey || _runtimeMK ||
        (process.env.QD_MACHINE_KEY ? undefined : crypto.randomBytes(24).toString('hex')),
      gen: _devGen()
    };
    // A bootstrap capability can enroll only the first device. Persist the
    // account and that registration together, before returning either token.
    if (authInput.fp) {
      let deviceToken;
      try {
        deviceToken = issueDevice({name:String(authInput.name || '所有者设备').slice(0,40),ip:clientIp(req),fp:authInput.fp},'edit');
      } catch {
        accessSecret = previousAccessSecret;
        return json(res,{ok:false,error:'首次设置和设备登记未能保存'});
      }
      return json(res,{ok:true,role:'edit',deviceToken,token:issueToken('edit',deviceToken)});
    }
    if (!saveAccessOrRestore(previousAccessSecret)) return json(res,{ok:false,error:'首次设置未能保存'});
    return json(res, {
      ok:true,role:'edit',token:issueToken('edit',null,{passwordOnly:true}),
      note:'密码已设置，本次登录 1 小时内有效，尚未登记设备。'
    });
  }
  if ((p === '/api/lock/unlock' || p === '/api/lock/trust') && req.method === 'POST') {
    const pwd = typeof authInput.password === 'string' ? authInput.password.trim() : '';
    const fp = authInput.fp, name = String(authInput.name || '所有者设备').slice(0,40);
    if (!hasDev()) return json(res,{ok:false,error:'请先完成所有者初始化',needSetup:true});
    const throttleKey = '/api/lock/unlock', wait = authThrottle(req,throttleKey);
    if (wait) return json(res,{ok:false,error:`尝试次数过多，请 ${wait} 秒后再试`});
    if (!pwdOk(pwd, 'edit')) {
      authFail(req,throttleKey);
      return json(res,{ok:false,error:'所有者密码错误'});
    }
    if (!validOwnerFingerprint(fp)) return json(res,{ok:false,error:'请核对设备标识'});
    if (!confirmDevice(req,res,body,'edit',fp)) return;
    authOk(req,throttleKey);
    try {
      const deviceToken = issueDevice({name,ip:clientIp(req),fp},'edit');
      return json(res,{ok:true,role:'edit',deviceToken,token:issueToken('edit',deviceToken)});
    } catch {
      return json(res,{ok:false,error:'设备登记未能保存，请核对私有存储'});
    }
  }
  if (p === '/api/lock/change' && req.method === 'POST') {
    const npwd = typeof authInput.newPassword === 'string' ? authInput.newPassword.trim() : '';
    if (npwd.length < 4 || npwd.length > PWD_MAXLEN) return json(res,{ok:false,error:'新密码至少 4 位，且不超过 200 位'});
    if (!confirmAccountSetting(req, res, authInput, 'change-password')) return;
    const salt = crypto.randomBytes(16).toString('hex');
    const previousAccessSecret = structuredClone(accessSecret);
    const verifiedAccess=accessSecret;
    let identity;
    try {
      // confirmAccountSetting has already checked this request's original
      // password, editor and private OTP. No await or second OTP consumption.
      identity=preparePrincipalIdentity(accessSecret,{verifiedAction:'change-password',verifiedAt:Date.now(),
        verify:()=>accessSecret===verifiedAccess}).identity;
    } catch { return json(res,{ok:false,code:'ASSISTANT_IDENTITY_UNAVAILABLE',error:'账户身份记录未能核验，本次修改未保存。'}); }
    // Retain owner identity and recovery. Invalidate all previous devices.
    accessSecret = { ...previousAccessSecret, identity, salt, hash: hashPwd(npwd,salt),
      setAt: new Date().toISOString(), devices: {}, gen: _devGenBump() };
    //    这一步没落盘的话，重启后旧密码与旧令牌一并复活 —— 用户以为已经改掉，实际没有。
    if (!saveAccessOrRestore(previousAccessSecret)) return json(res, { ok: false, error: '所有者密码保存失败，本次修改已回滚；原密码与设备授权保持有效，请检查磁盘后重试。' });
    invalidateSensitiveOtp();
    _tokens.clear(); _editSessionDevices.clear(); _passwordOnlyEditSessions.clear();
    closeRevokedSseConnections();
    // ⛔ 2026-10-07 补（本轮角度：对外承诺的时限要说清）：改口令会 bump 世代 + 清空已授权设备，
    //    这里同样拿不到指纹，所以只发 1 小时短令牌（理由同 setup 那条）。必须讲明白两件事：
    //    ① 其它设备已全部掉线，这是**预期行为**不是故障；② 本机这个登录也只有 1 小时。
    //    否则用户在手机上改完密码，回头发现电脑端掉了，会以为改密码把系统改坏了。
    return json(res, {
      ok: true, role: 'edit', purpose:'change-password', unchanged:false, token: issueToken('edit', null, { passwordOnly: true }),
      note: '密码已更新：其它设备上的登录已全部失效（这是预期行为），本机本次登录 1 小时内有效。想长期免密，请在登录框里正常登录一次（会绑定指纹）'
    });
  }
  // ---------------- 忘记密码：手机号验证通道 ----------------
  // 流程 ①号 /api/lock/forgot  提交绑定手机号 → 验证码经飞书直推本人手机
  //      ②号 /api/lock/verify-code 校验验证码 → 换取一次性重置凭证
  //      ③号 /api/lock/reset-pwd  用重置凭证设定新所有者密码（不需要旧密码）
  // 全程：号码加盐哈希比对（仅绑定号可用）+ 5分钟有效 + 1次即焚 + 错3次作废 + IP 限流
  if (p === '/api/lock/forgot' && req.method === 'POST') {
    let b;
    try { b = JSON.parse(body || '{}'); } catch {}
    res.setHeader('Cache-Control', 'no-store');
    if (!b || typeof b !== 'object') return json(res, { ok: false, error: '验证请求无效' });
    const purpose = otpPurpose(b.purpose);
    if (!purpose) return json(res, { ok: false, error: '验证用途无效' });
    if (!feishuSecReady() || S.config?.pushRole === 'replica' || isReplica()) return json(res, { ok: false, code: 'OTP_CHANNEL_UNAVAILABLE',
      error: '私密飞书通道当前不可用，请使用已授权设备或联系部署管理员恢复身份。' });
    if (!privateOtp.takeBudget('origin-request', clientIp(req), 5))
      return json(res, { ok: false, error: '请求过于频繁，请 10 分钟后再试' });
    const ph = typeof b.phone === 'string' && b.phone.length <= 32 ? b.phone.trim() : '';
    if (purpose === 'reset-password' && (!ph || !phoneOk(ph))) {
      return json(res, { ok: false, error: '请核对已绑定的找回标识' });
    }
    if (purpose === 'new-device') {
      if (!validOwnerFingerprint(b.fp)) return json(res,{ok:false,error:'请核对本人设备标识'});
      const issuedCode = currentAuthCode(b.authCode);
      const passwordMatches = typeof b.password === 'string' && b.password && pwdOk(b.password, 'edit');
      if (!issuedCode && !passwordMatches && !(ph && phoneOk(ph))) {
        return json(res, { ok: false, error: '请先确认原密码、有效设备授权码或已绑定的找回标识' });
      }
    }
    const scope = sensitiveOtpScope(req, purpose, b.fp, res);
    if (!scope) return json(res, { ok: false, error: '请求来源、设备或授权状态无效' });
    if (purpose !== 'new-device' && purpose !== 'reset-password' && ph && !phoneOk(ph)) {
      return json(res, { ok: false, error: '请核对已绑定的找回标识' });
    }
    return json(res, privateOtp.issue(scope, pushVerifyCode));
  }
  if (p === '/api/lock/otp-delivery' && req.method === 'POST') {
    let b = {};
    try { b = JSON.parse(body || '{}') || {}; } catch {}
    res.setHeader('Cache-Control', 'no-store');
    return json(res, privateOtp.status(sensitiveOtpScope(req, otpPurpose(b.purpose), b.fp), b.ticket));
  }
  if (p === '/api/lock/verify-code' && req.method === 'POST') {
    let b = {};
    try { b = JSON.parse(body || '{}') || {}; } catch {}
    res.setHeader('Cache-Control', 'no-store');
    return json(res, privateOtp.verify(sensitiveOtpScope(req, otpPurpose(b.purpose), b.fp), b.ticket, b.code));
  }
  if (p === '/api/lock/reset-pwd' && req.method === 'POST') {
    let rt = '', recoveryCode = '', npwd = '', kick = false, _rfp = '', _rnm = '';
    try {
      const b = JSON.parse(body || '{}');
      rt = (b.resetToken || '').trim(); recoveryCode = b.recoveryCode || ''; npwd = (b.newPassword || '').trim();
      kick = (b.kick === true || b.kick === 'true');   // 显式要求「全网下线」
      _rfp = String(b.fp || '').slice(0, 40); _rnm = String(b.name || '').slice(0, 40);
    } catch {}
    res.setHeader('Cache-Control', 'no-store');
    if (npwd && (npwd.length < 4 || npwd.length > PWD_MAXLEN)) return json(res, { ok: false, error: '新密码至少 4 位，且不超过 200 位' });
    let recoveryReservation;
    if (recoveryCode) {
      if (rt || !npwd || kick || !(recoveryReservation = reserveOwnerRecovery(recoveryCode, 'reset-password', req))) {
        return json(res, { ok: false, error: '请核对本次用途的一次性应急密钥、有效时间和新密码。' });
      }
    } else {
      const resetScope = sensitiveOtpScope(req, 'reset-password');
      if (!privateOtp.grant(resetScope, rt, false)) return json(res, { ok: false, error: '重置凭证无效或已过期，请重新验证。' });
    }
    // 重置票据只有在新口令成功持久化后才核销；磁盘失败允许同一会话安全重试。
    // 不填新密码 → 自动生成高强度易读密码：去掉 0/O/1/I/l 等易混字符，手机上不容易打错
    if (!npwd) {
      const AB = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let s = '';
      for (let i = 0; i < 8; i++) s += AB[crypto.randomInt(0, AB.length)];
      npwd = 'QD' + s;
    }
    // Owner recovery preserves device registrations unless explicitly signed out.
    const salt = crypto.randomBytes(16).toString('hex');
    const keepDevices = (accessSecret && accessSecret.devices) || {};
    const keepGen = Number((accessSecret && accessSecret.gen) || 0);
    const oldPhone = (accessSecret && accessSecret.phone) || null;
    const keptN = Object.keys(keepDevices).length;
    // ⚠️ revoked（已手动撤销过的令牌名单）必须接着传下去：自证令牌不查台账只验签名，
    //    名单一丢，被撤销过的旧令牌下次访问就会把自己"复活"回设备台账。
    const keepRevoked = (accessSecret && accessSecret.revoked) || null;
    const previousAccessSecret = structuredClone(accessSecret);
    const verifiedAccess=accessSecret;
    let identity;
    try {
      // The original reset grant/recovery reservation was verified above.
      // Keep its no-await, save-before-consume contract and the same writer.
      identity=preparePrincipalIdentity(accessSecret,{verifiedAction:'reset-password',verifiedAt:Date.now(),
        verify:()=>accessSecret===verifiedAccess}).identity;
    } catch {
      try { recoveryReservation?.release(); } catch {}
      return json(res,{ok:false,code:'ASSISTANT_IDENTITY_UNAVAILABLE',error:'账户身份记录未能核验，本次重置未保存。'});
    }
    accessSecret = {
      ...previousAccessSecret, identity, salt, hash: hashPwd(npwd, salt), setAt: new Date().toISOString(),
      devices: kick ? {} : keepDevices,
      phone: oldPhone, revoked: keepRevoked || undefined,
      machineKey: (accessSecret && accessSecret.machineKey) || _runtimeMK || undefined,
      gen: kick ? _devGenBump() : keepGen
    };
    if (!accessSecret.phone) delete accessSecret.phone;
    if (!accessSecret.revoked) delete accessSecret.revoked;

    // ⛔ 2026-10-06 补（同"改密码"那条）：找回密码同样是"内存里旧哈希当场作废 / 世代 bump / 可全网下线"，
    //    这一步没落盘的话，重启后旧密码复活、刚刚被下线的设备也跟着回来 ——
    //    用户明明走完了找回流程、也看到了新密码，重启后却全都不算数。
    if (!saveAccess()) {
      accessSecret = previousAccessSecret;
      // Never reissue a grant when the new password may already be live.
      if (res.authorityDenied?.()) return;
      try { recoveryReservation?.release(); } catch {}
      return json(res, { ok: false, error: '新密码保存失败，原密码及设备授权保持有效；请检查磁盘后使用同一恢复凭证重试。' });
    }
    // No await between grant validation and durable save. All earlier
    // challenges become invalid when the account password changes.
    invalidateSensitiveOtp();
    _tokens.clear(); _editSessionDevices.clear(); _passwordOnlyEditSessions.clear(); // 本人的旧短会话作废
    closeRevokedSseConnections();
    // 找回的这台设备当场签发长期令牌：省掉前端「再用新密码调一次 trust」的往返 ——
    // 那一步一旦撞上 IP 限流窗口就会失败，表现为「明明找回成功，还是被留在登录页」。
    let devTok = '';
    try {
      if (!kick && validOwnerFingerprint(_rfp)) devTok = issueDevice({ name: (_rnm || '找回后自动信任').slice(0, 40), ip: clientIp(req), fp: _rfp }, 'edit');
    } catch (e) { console.error('[reset] 签发设备令牌失败', e && e.message); }
    const t = issueToken('edit', devTok || null, { passwordOnly: !devTok });
    void sendPwdCard(recoveryCode ? '部署账户所有者应急凭据' : '私密飞书验证码')
      .catch(() => console.error('[reset] 私密通知状态未知'));
    return json(res, {
      ok: true, role: 'edit', token: t, deviceToken: devTok, kicked: !!kick, keptDevices: kick ? 0 : keptN,
      note: kick ? '所有者密码已重置，已授权设备已下线。' : `所有者密码已重置，已保留 ${keptN} 台设备授权。`
    });
  }
  if (p === '/api/lock/bind-phone' && req.method === 'POST') {
    let b;
    try { b = JSON.parse(body || '{}'); } catch {}
    if (!b || !['bind', 'unbind', undefined].includes(b.action)) return json(res, { ok: false, error: '找回标识操作无效' });
    if (!confirmAccountSetting(req, res, b, 'bind-phone')) return;
    if (b.action === 'unbind') {
      const previousAccess = structuredClone(accessSecret);
      delete accessSecret.phone;
      accessSecret.phoneUnboundByUser = true;
      if (!saveAccessOrRestore(previousAccess)) return json(res, { ok: false, error: '解除绑定保存失败，原找回标识仍然有效' });
      invalidateSensitiveOtp();
      return json(res, { ok: true, bound: false, masked: null, ownershipVerified: false });
    }
    const r = bindPhone(b.phone);
    if (!r.ok) return json(res, r);
    return json(res, { ok: true, bound: true, masked: r.masked, ownershipVerified: false, note: '找回标识已更新' });
  }
  if (p === '/api/lock/phone' && req.method === 'GET') {
    return json(res, { ok: true, bound: hasPhone(), masked: isEditorReq(req, req.__tok) ? (phoneStore()?.masked || null) : null, ownershipVerified: false });
  }
  if (p === '/api/lock/devices' && req.method === 'GET') {
    if (!requireEditor(res,req.__tok,req)) return;
    res.setHeader('Cache-Control','private, no-store');
    bindReadRole(req.__tok);
    const devices = Object.entries(accessSecret?.devices || {}).filter(([,v])=>v?.role === 'edit');
    const prefixes = new Map();
    for (const [key] of devices) {
      const prefix = key.slice(0,8);
      prefixes.set(prefix,(prefixes.get(prefix)||0)+1);
    }
    const items = devices.map(([d,v])=>({
      id:d.slice(0,prefixes.get(d.slice(0,8))===1?8:16),
      role:'edit',name:v.name||'',fp:v.fp,ts:v.ts,at:v.at,ip:v.ip||'',
      maintenance:SYSTEM_FP.has(v.fp)
    })).sort((a,b)=>(b.ts||0)-(a.ts||0));
    return json(res,{ok:true,items,groups:groupByIp(items),ips:new Set(items.map(x=>x.ip||'未知')).size,idleAsOf:Date.now()});
  }
  if (p === '/api/lock/revoke' && req.method === 'POST') {
    if (authInput.confirm !== true) return json(res,{ok:false,code:'CONFIRM_REQUIRED',error:'请确认本次设备操作'});
    let id = '', tok = '';
    try { const b = JSON.parse(body || '{}'); id = (b.id || '').trim(); tok = b.token; } catch {}
    if (!isEditorReq(req, tok)) return json(res, { ok: false, error: '需要所有者权限才能撤销设备授权', readOnly: true });
    // ⛔⛔ 2026-10-06 补（本轮角度：外部可控参数的边界）：id 原来是**唯一没有任何校验**的入参，
    //    而下面判的是 `d.startsWith(id)` —— 空串是所有字符串的前缀，`startsWith('')` 恒真。
    //    于是 `{token, id: ''}`（甚至干脆不带 id 字段，JSON.parse 出来就是空串）
    //    会把台账里的每一台设备全部删光，并逐条写进 revoked 名单。
    //    撤销是写名单的，重启也不会回来；发起操作的这台自己也在这份名单里，当场被踢下线。
    //    一次空 id 的请求 = 全站设备清零 + 自己锁死在门外，且没有任何二次确认。
    if (!id) return json(res, { ok: false, error: '未指定要撤销的设备（id 不能为空；空 id 会被当成"匹配所有设备"，已按非法请求拒绝）' });
    if(!/^[a-f0-9]{8,64}$/.test(id))return json(res,{ok:false,error:'设备标识无效，请重新读取设备列表'});
    const targets=Object.keys(accessSecret?.devices||{}).filter(key=>key.startsWith(id));
    if(targets.length!==1)return json(res,{ok:false,revoked:0,error:targets.length?'设备标识不唯一，请刷新列表':'授权不存在或已撤销，请刷新列表'});
    const beforeRevoke = structuredClone(accessSecret);
    const rev = _revokedBag();
    const [digest] = targets;
    const fp = accessSecret.devices[digest]?.fp;
    delete accessSecret.devices[digest];
    rev[digest] = Date.now();
    // Explicit revocation ends all historical grace periods of this device.
    if (fp) for (const [key,item] of Object.entries(rev)) {
      if (item?.fp === fp && item.graceUntil) rev[key] = Date.now();
    }
    // 自证令牌不依赖 access.json 验真，撤销必须同时写进 revoked 名单，否则撤了还能进
    // ⛔ 2026-10-06 补：撤销没落盘 = 只是从内存里删掉，重启后这台设备原样回来，
    //    而用户这边看到的是"已撤销 N 台" —— 收回访问权这种事必须确认真的写进去了。
    if (!saveAccessOrRestore(beforeRevoke)) return json(res, { ok: false, error: '撤销未能持久化，已回滚本次修改；请检查磁盘状态后重试。' });
    revokeEditSessionsForDevices([digest]);
    closeRevokedSseConnections();
    return json(res, { ok: true, revoked: 1 });
  }
  // 一键清理重复/过期设备：同一台电脑反复登录会留下多条记录，按指纹合并成一条
  if (p === '/api/lock/devices' && req.method === 'POST') {
    if (authInput.confirm !== true) return json(res,{ok:false,code:'CONFIRM_REQUIRED',error:'请确认本次设备操作'});
    let tok = '', act = '', days = 30;
    // ⛔ 2026-10-06 补：days 原样进了 `cut = Date.now() - days * 86400000` ——
    //    传负数就把"过期线"推到未来，于是**每一台设备都被判成过期**并清掉（还写进 revoked 名单），
    //    等价于一次不留痕的全网下线；传个天文数字则相反，永远什么都清不掉。钳到 1~3650 天。
    try { const b = JSON.parse(body || '{}'); tok = b.token || ''; act = (b.action || '').trim(); days = _clampInt(b.days, 1, 3650, 30); } catch {}
    if (!isEditorReq(req, tok)) return json(res, { ok: false, error: '需要所有者权限才能整理授权设备', readOnly: true });
    if (act !== 'prune') return json(res, { ok: false, error: '未知操作' });
    const beforePrune = structuredClone(accessSecret);
    const prunedEditDigests = [];
    let removed = 0;
    const cut = Date.now() - days * 86400000;
    // u 版：被清理的记录必须同步进 revoked 名单——自证令牌验真不查设备台账，
    // 只删台账不写名单的话，旧令牌下次访问会自动把自己"复活"回台账，清理等于白做。
    const rev = _revokedBag();
    {
      const bag = accessSecret.devices || {};
      const keys = Object.keys(bag);
      const seenFp = new Map();   // fp -> 保留的那条（时间最新）
      const stale = [];
      for (const k of keys) {
        const v = bag[k] || {};
        if (SYSTEM_FP.has(v.fp)) continue; // 维护凭据仅允许所有者逐项明确撤销
        if (v.ts && v.ts < cut) { stale.push(k); continue; }   // 太久没露面
        if (v.fp) {
          const keep = seenFp.get(v.fp);
          if (!keep) { seenFp.set(v.fp, k); continue; }
          const kk = bag[keep];
          if ((v.ts || 0) > (kk && kk.ts || 0)) { seenFp.set(v.fp, k); stale.push(keep); }
          else stale.push(k);
        }
      }
      // ⛔ 2026-10-07 补：上面那段只按 v.fp 归并，而「已授权设备（自动恢复）」这类占位
      //    **恰恰没有指纹** —— 于是它们永远不会被合并，面板点「整理授权设备」也清不掉，
      //    线上实测台账 19 条里 9 条是它（用户 2026-10-03 就问过"那些 N 台都是我的吗"）。
      //    现在按 IP + 角色归并，与 touchDevice 新建时那道判据同一套口径（新建归并 + 存量归并，
      //    缺一边都不够：只改新建，旧的那堆照样在那儿；只改存量，下次登录又堆起来）。
      const seenPh = new Map();   // ip|role -> 保留的那条（时间最新）
      for (const k of keys) {
        if (stale.indexOf(k) >= 0) continue;
        const v = bag[k] || {};
        if (!v.restored || v.fp) continue;          // 只动占位，绝不动真设备
        const key = (v.ip || '-') + '|' + (v.role || '');
        const keep = seenPh.get(key);
        if (!keep) { seenPh.set(key, k); continue; }
        const kk = bag[keep] || {};
        if ((v.ts || 0) > (kk.ts || 0)) { seenPh.set(key, k); stale.push(keep); }
        else stale.push(k);
      }
      const prunedFingerprints = new Set();
      for (const k of new Set(stale)) {
        if (bag[k]?.fp) prunedFingerprints.add(bag[k].fp);
        delete bag[k]; rev[k] = Date.now(); removed++; prunedEditDigests.push(k);
      }
      // A later enrollment with the same fingerprint must not revive an
      // older credential after a deliberate owner cleanup.
      for (const [key,item] of Object.entries(rev))
        if (item?.graceUntil && prunedFingerprints.has(item.fp)) rev[key] = Date.now();
    }
    // ⛔ 同"撤销设备"那条：清掉的只是内存里的记录，没落盘就等于没清理 ——
    //    用户看到"已清理 N 条"，重启后那 N 条原样回来。
    if (!saveAccessOrRestore(beforePrune)) return json(res, { ok: false, error: '清理未能持久化，已回滚本次修改；请检查磁盘状态后重试。' });
    if (prunedEditDigests.length) revokeEditSessionsForDevices(prunedEditDigests);
    if (removed) closeRevokedSseConnections();
    return json(res, { ok: true, removed, note: removed ? `已合并/清理 ${removed} 条重复或 ${days} 天未露面的记录` : '没有需要清理的记录' });
  }
    // ---------------- 6 位授权码登录：给"粘贴不了密码"的设备一条不用粘贴的路 ----------------
  // 已登录的手机/电脑生成一个 6 位数字码，另一台设备手打这 6 位数就能授权登录（5 分钟内有效）
  // 生成授权码（需所有者权限）
  if (p === '/api/auth/code' && req.method === 'POST') {
    if (authInput.confirm !== true) return json(res,{ok:false,code:'CONFIRM_REQUIRED',error:'请确认本次设备操作'});
    let tok = '', role;
    try { const b = JSON.parse(body || '{}'); tok = b.token || ''; role = b.role; } catch {}
    if (!requireEditor(res, tok, req)) return;
    res.setHeader('Cache-Control', 'no-store');
    if (role !== 'edit' || !isTrustedFeishuEditor(req)) return json(res,{ok:false,error:'请使用已授权的所有者设备'});
    if (!feishuSecReady()) return json(res,{ok:false,code:'OTP_CHANNEL_UNAVAILABLE',error:'私密通道不可核验，未生成新设备授权码'});
    if (S.config?.pushRole === 'replica' || isReplica())
      return json(res, { ok: false, error: '请在正式主实例生成设备授权码' });
    _sweepCodes();
    let code, account, authorityEpoch;
    try {
      code = _genCode(); account = authCodeAccountBinding();
      authorityEpoch = require('./src/core/notice-authority').noticeAuthorityVersion();
    } catch {}
    if (!code || !account || !Number.isSafeInteger(authorityEpoch))
      return json(res, { ok: false, error: '当前无法安全生成授权码，请稍后重试' });
    let issuedAt, issuedMonotonic;
    try { issuedAt = Date.now();issuedMonotonic = require('node:perf_hooks').performance.now(); } catch {}
    if (!Number.isSafeInteger(issuedAt) || issuedAt < 0 || issuedAt > 8e15 - 300000 ||
        !Number.isFinite(issuedMonotonic) || issuedMonotonic < 0 || issuedMonotonic > 8e15 - 300000)
      return json(res, { ok: false, error: '当前无法安全生成授权码，请稍后重试' });
    const expiresAt = issuedAt + 5 * 60 * 1000, expiresMonotonic = issuedMonotonic + 300000;
    let clockLive = true, lastWall = issuedAt, lastMonotonic = issuedMonotonic;
    const clockCurrent = () => {
      let wall, monotonic;
      try { wall = Date.now();monotonic = require('node:perf_hooks').performance.now(); } catch {}
      if (!clockLive || !Number.isSafeInteger(wall) || wall < lastWall || wall >= expiresAt ||
          !Number.isFinite(monotonic) || monotonic < lastMonotonic || monotonic >= expiresMonotonic)
        return clockLive = false;
      lastWall = wall;lastMonotonic = monotonic;return true;
    };
    const grant = { role, issuedAt, exp: expiresAt, purpose:'new-device', by: clientIp(req), name: '授权码登录' };
    grant.isCurrent = () => clockCurrent() && AUTH_CODES.get(code) === grant && grant.issuedAt === issuedAt &&
      grant.exp === expiresAt && grant.role === role && grant.purpose === 'new-device' &&
      S.config?.pushRole !== 'replica' && !isReplica() &&
      require('./src/core/notice-authority').noticeAuthorityVersion() === authorityEpoch &&
      authCodeAccountBinding() === account && isEditorReq(req, tok) && clockCurrent();
    AUTH_CODES.set(code, grant);
    // 同时推到手机：人在电脑前操作时，手机上也能直接看到这 6 位数
    try {
      // Use the original private security lane, not ordinary message quotas or
      // their outstanding network response. Delivery and redemption share this
      // exact request's original five-minute deadline and account/issuer binding.
      pushVerifyCode(code, 5, undefined, '授权码登录', {
        expiresAt,
        isCurrent: () => currentAuthCode(code) === grant
      });
    } catch {}
    return json(res, { ok: true, code, role, expMin: 5 });
  }
  // 本人新设备须通过绑定私密通道验证，单独持有授权码不能登录
  if (p === '/api/auth/redeem' && req.method === 'POST') {
    let code = '', name = '', fp = '';
    try {
      const b = JSON.parse(body || '{}');
      code = typeof b.code === 'string' && /^\d{6}$/.test(b.code) ? b.code : '';
      name = (b.name || '').trim(); fp = String(b.fp || '').slice(0, 40);
    } catch {}
    res.setHeader('Cache-Control', 'no-store');
    _sweepCodes();
    const _w3 = authThrottle(req, p);
    if (_w3) return json(res, { ok: false, error: `尝试次数过多，本 IP 已临时锁定，请 ${_w3} 秒后再试` });
    const hit = currentAuthCode(code);
    // ⛔ 2026-10-06 修：原话只给了一条路「在已登录的设备上重新生成一个」——
    //    可如果这台正是唯一设备、而用户恰恰是登不上才用授权码，这条路就不存在，
    //    提示到此为止等于把人晾死。补上不依赖"已有登录设备"的自救通道（绑定手机号收验证码）。
    if (!hit) { authFail(req, p); return json(res, { ok: false, error: '授权码不存在、已失效或已过期（5 分钟）；请在任意一台已登录的设备上重新生成一个，或用绑定的找回标识经私密飞书验证身份' }); }
    authOk(req, p);
    // ⛔ 2026-10-06 补（本轮角度：错误分支里的资源与状态回滚）：
    //    原来是「先烧码、后签发令牌」。签发这一步要写设备台账、要签名，
    //    一旦抛异常，码已经被删掉而令牌一个也没签出来 —— 用户手里那 6 位数当场作废，
    //    设备上什么都没拿到，接口连个回包都没有（异常直接冒到外层，表现为点了兑换页面卡住）。
    //    而生成一次授权码要往手机推一条私密消息、有效期只有 5 分钟，白烧一次就得再来一轮。
    //    现在改成「先签发、确认真拿到了再烧码」：签发失败就把码原样还回去，可以立刻重试。
    if (hit.role !== 'edit' || !validOwnerFingerprint(authInput.fp)) return json(res,{ok:false,error:'请核对本人设备标识'});
    if (!confirmDevice(req, res, body, hit.role, fp)) return;
    if (currentAuthCode(code) !== hit)
      return json(res, { ok: false, error: '本次设备确认期间授权码或签发身份已失效，请重新生成' });
    let _dt = '', _tk = '';
    try {
      _dt = issueDevice({ name: (name || '授权码登录').slice(0, 40), ip: clientIp(req), fp }, hit.role);
      _tk = issueToken(hit.role, _dt);
    } catch (e) {
      console.error('[auth/redeem] 签发设备令牌失败:', (e && e.message) || e);
      return json(res, { ok: false, error: '兑换失败：' + ((e && e.message) || '签发设备令牌出错') + '。这个授权码没有被消耗，可以再试一次' });
    }
    if (!_dt || !_tk) return json(res, { ok: false, error: '兑换失败：没能签出登录令牌。这个授权码没有被消耗，可以再试一次' });
    AUTH_CODES.delete(code);   // 用后即焚：确认真的签出来了才烧
    return json(res, { ok: true, role: hit.role, deviceToken: _dt, token: _tk });
  }
  if (p === '/api/fast-stock-moves/watch') {
    res.setHeader('Cache-Control', 'no-store');
    const reply=(status,data)=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(data));
    };
    if (!requireEditor(res,req.__tok,req,reply)) return;
    bindReadRole(req.__tok,owner);
    if (!['GET','POST'].includes(req.method)) {
      res.setHeader('Allow','GET, POST');
      return reply(405,{ok:false,error:'请求方法无效'});
    }
    try {
      if (req.method === 'GET') return json(res, { ok:true, items:fastStockWatch.read(), limit:MAX_WATCH });
      if (isReplica()&&!personalLocal()) return reply(403,{ok:false,error:'仅本人本机可修改自选'});
      const input = JSON.parse(body || '{}');
      if (!isWatchCode(input?.code) || typeof input.enabled !== 'boolean')
        return json(res, { ok:false, error:'请选择有效的 A 股代码与关注状态' });
      const code = input.code;
      const name=require('./src/server/personal-daily-store').security(code)?.name;
      if(input.enabled&&!name)return reply(422,{ok:false,error:'未核实的证券代码'});
      const items=fastStockWatch.set(code,input.enabled,name,input.condition);
      sseSendEdit('watch',{changed:true});
      return json(res,{ok:true,items,limit:MAX_WATCH});
    } catch (error) {
      return json(res, { ok:false, error:error.message==='watch capacity' ? '自选监控最多 '+MAX_WATCH+' 只' : '自选监控暂不可用' });
    }
  }
  if(p.startsWith('/api/')||p.startsWith('/srcpkg/')){
    res.writeHead(404,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    return res.end(JSON.stringify({ok:false,error:'此功能未开放'}));
  }
  return personalShell.serve(p,res);
}
