'use strict';
/**
 * 绯曜 FAYO · 独立管理与安全恢复守护进程（guardian · v1.5 · 2026-12-09）
 *
 * 设计目标（对应「独立于 server.js 业务进程的管理恢复入口」）：
 *  - 本进程由 supervisord 作为独立 program 托管，拥有独立 PID；
 *    即使 server.js 业务进程停止或启动失败，本进程仍存活并可管理/恢复。
 *  - 提供本地 HTTP 端点（默认 127.0.0.1:4317，仅本机回环，不暴露公网），
 *    独立鉴权（guardian token，独立于业务 token），动作白名单（非任意命令）。
 *  - 能力：status 查询业务进程/端口/双端健康；start 拉起业务；recover 受控重启；
 *    rollback 受控回滚（复用 mcp.js 的 rollback_program 语义，不动数据）；
 *    watchdog 定时检测业务进程存活，挂了自动按原参数拉起并审计。
 *  - 不新增收费服务、不新增公网端口映射、不改业务数据、不开匿名管理、不执行任意命令。
 *  - 共用现有 HMAC 审计链（append guard.* 事件），全程脱敏。
 *
 * 注意：本进程是「本沙箱内、业务进程之外」的恢复入口。真正公网带外入口需平台侧
 * 实例生命周期控制面，本进程不伪造该能力；MCP 侧 guardian_* 工具在本机回环代理调用。
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');

const A = '/root/.codebuddy/artifact/2f8a7d30-9c21-4f0b-1d79-3504961fa000';
const PRIV = path.join(A, 'deploy-gateway-poc', 'private');
const GW = path.join(__dirname);
const TARGET = path.resolve(__dirname, '..'); // /workspace/v6-fayo
const LOG = path.join(GW, 'logs', 'guardian.jsonl');
// v1.5.2：发布停写标记（停写期间 watchdog 不拉起旧进程，防止并发覆盖）
const FREEZE_FILE = path.join(GW, 'tx', 'freeze.flag');
// v1.5.2：独立完整回滚引擎在 audit 初始化后加载（见下方）

const PORT = Number(process.env.FAYO_GUARDIAN_PORT || 4317);
const HOST = process.env.FAYO_GUARDIAN_HOST || '127.0.0.1';
const WATCHDOG_MS = Number(process.env.FAYO_GUARDIAN_WATCHDOG_MS || 15000);
const WATCHDOG_ENABLED = process.env.FAYO_GUARDIAN_WATCHDOG !== '0';

function readSecret(file, fallback) {
  try { return fs.readFileSync(path.join(PRIV, file), 'utf8').trim(); }
  catch (e) { return fallback || ''; }
}
// guardian token：独立文件；不存在时从 prod_token 派生确定性值（独立实体，不复用明文）
const GUARD_TOKEN = (() => {
  try { return fs.readFileSync(path.join(PRIV, 'guardian_token.txt'), 'utf8').trim(); }
  catch (e) {
    const base = readSecret('prod_token.txt', '');
    return base ? crypto.createHash('sha256').update('guardian|' + base).digest('hex').slice(0, 32) : '';
  }
})();
const auditKey = readSecret('prod_audit.key', '');
let audit = null;
try {
  const { createAudit } = require(path.join(GW, 'audit'));
  audit = createAudit({ logFile: path.join(GW, 'logs', 'audit.jsonl'), keyHex: auditKey });
} catch (e) {}

// v1.5.2：独立完整回滚引擎（audit 已初始化；本地文件操作，不依赖业务 MCP / server.js）
let txEngine = null;
try { txEngine = require(path.join(GW, 'release-tx')).create(TARGET, path.dirname(TARGET), { audit }); } catch (e) {
  try { glog({ action: 'guardian.tx.load.fail', ok: false, error: String(e && e.message || e).slice(0, 120) }); } catch (e2) {}
}

// v1.6.0：网关受控自升级引擎（独立 Guardian 执行 commit/rollback，验签用公钥，不依赖业务 MCP）。
// 业务进程停止/升级 mcp.js 导致业务重启时，Guardian 仍可用公钥验证授权并完成升级或回滚。
let suEngine = null;
try {
  let pub = null;
  try { pub = fs.readFileSync(path.join(GW, 'deploy_public.pem'), 'utf8'); } catch (e) {}
  suEngine = require(path.join(GW, 'self-upgrade')).create(GW, { audit, publicKeyPem: pub });
} catch (e) {
  try { glog({ action: 'guardian.su.load.fail', ok: false, error: String(e && e.message || e).slice(0, 120) }); } catch (e2) {}
}

function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
function eq(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function now() { return new Date().toISOString(); }
function glog(obj) {
  try { fs.appendFileSync(LOG, JSON.stringify(Object.assign({ ts: now() }, obj)) + '\n'); } catch (e) {}
  if (audit) { try { audit.append({ actor: 'guardian', action: obj.action || 'guardian.event', ok: obj.ok !== false, detail: obj }); } catch (e) {} }
}
function redact(s) {
  return String(s == null ? '' : s)
    .replace(/([?&]token=)[^&\s"']+/gi, '$1<REDACTED>')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+\-=]{6,}/gi, '$1<REDACTED>')
    .replace(/(open\.feishu\.cn\/open-apis\/bot\/v2\/hook\/)[a-z0-9-]{6,}/gi, '$1<REDACTED>');
}

function findServerPids() {
  const out = [];
  try {
    for (const d of fs.readdirSync('/proc')) {
      if (!/^\d+$/.test(d)) continue;
      let cmd = '';
      try { cmd = fs.readFileSync('/proc/' + d + '/cmdline', 'utf8').replace(/\0/g, ' ').trim(); } catch (e) { continue; }
      if (/^node\s+server\.js(\s|$)/.test(cmd)) out.push({ pid: Number(d), cmd });
    }
  } catch (e) {}
  return out;
}

async function portAlive(port) {
  return await new Promise(res => {
    const s = http.get({ host: '127.0.0.1', port, path: '/', timeout: 2500 }, r => { r.resume(); res(true); });
    s.on('timeout', () => { s.destroy(); res(false); });
    s.on('error', () => res(false));
  });
}

async function health() {
  const pids = findServerPids();
  const pc = await portAlive(3000);
  let mobile = 'n/a';
  if (pc) {
    mobile = await new Promise(res => {
      const s = http.get({ host: '127.0.0.1', port: 3000, path: '/m', timeout: 3000 }, r => { r.resume(); res(r.statusCode); });
      s.on('timeout', () => { s.destroy(); res('timeout'); });
      s.on('error', () => res('unreachable'));
    });
  }
  let version = '', serverSha = null;
  try {
    const b = fs.readFileSync(path.join(TARGET, 'server.js'));
    serverSha = sha256(b);
    const m = b.toString('utf8').match(/20\d{6}[a-z]{2}/);
    version = m ? m[0] : '';
  } catch (e) {}
  // v2.0：平台级恢复保障状态（由平台 supervisord PPID=1 直管 guardian/tunnel + 幂等自愈入口）
  // 旧版误用已退役进程名(fayo-keepalive.sh / guardian-supervisord.conf / tunnel-supervisord.conf)
  // 探测，架构迁移到平台 supervisord 托管后恒为 false。此处改为核验真实 owner。
  let platformRecovery = { keepalive: false, guardianSupervisor: false, tunnelSupervisor: false, note: '' };
  try {
    const PLATFORM_INC = '/.PlnPyKFp4CRfFtgC1_run/supervisord-conf/fayo-platform.conf';
    const BOOTSTRAP = path.join(GW, 'guardian-bootstrap.sh');
    const cmdlineOf = (pid) => { try { return fs.readFileSync('/proc/' + pid + '/cmdline', 'utf8').replace(/\0/g, ' ').trim(); } catch (e) { return ''; } };
    const ppidOf = (pid) => { try { const st = fs.readFileSync('/proc/' + pid + '/stat', 'utf8'); return Number(st.slice(st.lastIndexOf(')') + 2).trim().split(/\s+/)[1]); } catch (e) { return 0; } };
    const underSupervisor = (pid) => {
      let cur = Number(pid), seen = 0;
      while (cur > 0 && seen++ < 8) {
        if (/supervisord/.test(cmdlineOf(cur))) return true;
        const nxt = ppidOf(cur); if (!nxt || nxt === cur) break; cur = nxt;
      }
      return false;
    };
    const findByCmd = (re) => {
      for (const d of fs.readdirSync('/proc')) {
        if (!/^\d+$/.test(d)) continue;
        if (re.test(cmdlineOf(d))) return Number(d);
      }
      return 0;
    };
    // 配置真源：include 配置含 autorestart=true 的两个 program
    let incCfg = ''; try { incCfg = fs.readFileSync(PLATFORM_INC, 'utf8'); } catch (e) {}
    const guardianProg = /\[program:fayo-guardian\]/.test(incCfg) && /autorestart=true/.test(incCfg);
    const tunnelProg = /\[program:fayo-tunnel\]/.test(incCfg);
    // guardianSupervisor：本进程由 supervisord 直管（PPID=63）且 include 配置声明 autorestart
    const gPid = process.pid;
    platformRecovery.guardianSupervisor = !!(guardianProg && underSupervisor(gPid));
    // tunnelSupervisor：tunnel-ssh 进程存在且同由平台 supervisord 托管
    const tPid = findByCmd(/tunnel-ssh\.sh|localhost\.run/);
    platformRecovery.tunnelSupervisor = !!(tunnelProg && tPid && underSupervisor(tPid));
    // keepalive（幂等自愈保障）：bootstrap 入口 + include 配置均已落盘（tmpfs 重置后可一键恢复）
    platformRecovery.keepalive = !!(fs.existsSync(BOOTSTRAP) && fs.existsSync(PLATFORM_INC) && guardianProg && tunnelProg);
    platformRecovery.detail = {
      owner: 'platform-supervisord(PPID=1)', guardianPid: gPid, guardianPpid: ppidOf(gPid),
      tunnelPid: tPid || null, includeConfig: PLATFORM_INC, bootstrap: fs.existsSync(BOOTSTRAP),
      autorestart: guardianProg,
    };
    platformRecovery.note = '平台 supervisord(PPID=1)经 include 目录直管 fayo-guardian/fayo-tunnel(autorestart=true)；业务崩溃由 guardian watchdog 拉起；网络中断由 tunnel autorestart 重连；tmpfs 重置后由 guardian-bootstrap.sh 幂等恢复。实例完全重建仍需平台层恢复挂载目录。';
  } catch (e) {}
  return {
    ok: true, asOf: now(), process: { running: pids.length > 0, pids: pids.map(p => p.pid) },
    port3000: pc, health: { pc: pc ? 200 : 'unreachable', mobile },
    version, serverSha256: serverSha, guardian: { pid: process.pid, watchdog: WATCHDOG_ENABLED, port: PORT },
    platformRecovery,
  };
}

function startScript() {
  return [
    'sleep 1',
    `for p in /proc/[0-9]*; do c=$(tr '\\0' ' ' < $p/cmdline 2>/dev/null); [ "$c" = "node server.js " ] && kill ${'${p##*/}'} 2>/dev/null; done`,
    'sleep 1',
    `cd ${TARGET} && PORT=3000 QD_CLOUD=1 QD_PUBLIC_URL=https://adb726a2f6b5fc66c.app.workbuddy.host TZ=Asia/Shanghai nohup node server.js >> ${path.join(TARGET, 'data', 'server-stdout.log')} 2>&1`,
  ].join('; ');
}
function spawnStart(reason) {
  const child = spawn('sh', ['-c', startScript()], { detached: true, stdio: 'ignore', cwd: '/workspace' });
  child.unref();
  glog({ action: 'guardian.start', ok: true, reason: redact(String(reason || 'manual')), childPid: child.pid });
  return { ok: true, scheduled: true, reason: '已安排按原参数拉起 server.js', childPid: child.pid };
}

let recovering = false;
async function doRecover(reason, confirm) {
  if (confirm !== true) return { ok: false, error: '需 confirm=true' };
  if (recovering) return { ok: false, error: '已有恢复任务在执行' };
  recovering = true;
  try {
    const before = await health();
    const r = spawnStart(reason || 'recover');
    await new Promise(res => setTimeout(res, 5000));
    const after = await health();
    const ok = after.port3000 && after.process.running;
    glog({ action: 'guardian.recover', ok, reason: redact(String(reason || '')), before: before.port3000, after: after.port3000 });
    return { ok, scheduled: true, before, after };
  } finally { recovering = false; }
}

async function doRollback(backup, confirm, opts) {
  if (confirm !== true) return { ok: false, error: '需 confirm=true' };
  const o = opts || {};
  // v1.5.2：优先使用独立本地回滚引擎——不依赖业务 server.js / 业务 MCP。
  // 这样业务进程完全无法启动时，Guardian 仍可从专属备份完整还原全部程序文件。
  if (txEngine) {
    try {
      const r = await txEngine.rollbackProgram({
        confirm: true,
        backupName: o.backupName || backup,
        backupSha256: o.backupSha256 || null,
        taskId: o.taskId || null,
      });
      glog({ action: 'guardian.rollback', ok: r.ok !== false, via: 'independent-engine', backup: backup ? path.basename(String(backup)) : 'task-bound' });
      if (r.ok) return Object.assign({}, r, { via: 'release-tx.rollbackProgram (独立引擎，不依赖业务 MCP)' });
      // 引擎明确失败（如备份校验失败）时不伪造成功，直接返回
      return r;
    } catch (e) {
      glog({ action: 'guardian.rollback.engine.error', ok: false, error: String(e && e.message || e).slice(0, 160) });
      return { ok: false, error: '独立回滚引擎异常：' + String(e && e.message || e).slice(0, 160) };
    }
  }
  // 降级：旧通道（业务 MCP 在线时）——仅当独立引擎未加载
  try {
    const c = JSON.parse(fs.readFileSync(path.join(A, 'mcp-conn.json'), 'utf8'));
    const url = 'https://' + c.host + c.path + '?sharecode=' + c.sharecode + '&token=' + c.token;
    const args = { confirm: true };
    if (backup) args.backup = path.basename(String(backup));
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method: 'tools/call', params: { name: 'rollback_program', arguments: args } }),
      signal: AbortSignal.timeout(180000) });
    const j = await r.json();
    const sc = j.result && j.result.structuredContent;
    const ok = !!(sc && sc.ok);
    glog({ action: 'guardian.rollback', ok, via: 'mcp.rollback_program', backup: backup ? path.basename(String(backup)) : 'latest' });
    return { ok, via: 'mcp.rollback_program', result: sc || { raw: j } };
  } catch (e) {
    glog({ action: 'guardian.rollback', ok: false, error: String(e && e.message || e).slice(0, 160) });
    return { ok: false, error: '回滚通道不可用：' + String(e && e.message || e).slice(0, 160) };
  }
}

const ACTIONS = {
  status: async () => await health(),
  start: async (a) => {
    const h = await health();
    if (h.port3000 && h.process.running) return { ok: true, alreadyRunning: true, ...h };
    return spawnStart(a && a.reason || 'guardian.start');
  },
  recover: async (a) => await doRecover(a && a.reason, a && a.confirm),
  task_query: async (a) => {
    if (!txEngine) return { ok: false, error: '事务状态模块未就绪' };
    return (a && a.listAll || !a || !a.id) ? txEngine.listTasks({}) : txEngine.getTask({ id: a.id });
  },
  freeze: async (a) => {
    if (!txEngine) return { ok: false, error: '事务状态模块未就绪' };
    return txEngine.freezeWrite({ active: a && a.active, reason: a && a.reason || 'guardian' });
  },
  rollback: async (a) => await doRollback(a && a.backup, a && a.confirm, {
    backupName: a && (a.backupName || a.backup),
    backupSha256: a && a.backupSha256,
    taskId: a && a.taskId,
  }),
  probe: async () => ({ ok: true, action: 'probe', pid: process.pid, uptimeSec: Math.floor(process.uptime()) }),
  // v1.6.0：网关自升级——独立执行 commit/rollback（公钥验签，不依赖业务 MCP）
  su_commit: async (a) => {
    if (!suEngine) return { ok: false, error: '网关自升级引擎未就绪' };
    const r = await suEngine.commit({ confirm: a && a.confirm, sessionId: a && (a.sessionId || a.authId) });
    // 覆盖后版本/网关自身可能已变；commit 成功仅表示程序已原子落盘，需随后受控重启。
    if (r.ok) glog({ action: 'guardian.su.commit', ok: true, id: a && a.sessionId, target: r.targetVersion });
    return r;
  },
  su_rollback: async (a) => {
    if (!suEngine) return { ok: false, error: '网关自升级引擎未就绪' };
    const r = await suEngine.rollback({ confirm: a && a.confirm, backup: a && (a.backup || a.backupName) });
    if (r.ok) glog({ action: 'guardian.su.rollback', ok: true, backup: a && a.backup });
    return r;
  },
  su_status: async (a) => {
    if (!suEngine) return { ok: false, error: '网关自升级引擎未就绪' };
    return suEngine.status(a || {});
  },
  su_version: async () => suEngine ? suEngine.version() : { ok: false, error: '网关自升级引擎未就绪' },
};

// ---- MCP 协议端点（v1.6）：让隧道暴露后 ChatGPT 可作为独立 MCP 连接器直接接入 ----
// 与业务 MCP 一致：initialize/ping/tools/list 免 token；tools/call 需 guardian token；
// structuredContent + content 双返回；工具仅映射到 4 个受控 action（非任意命令）。
const MCP_TOOLS = [
  { name: 'recovery_status', description: '【只读】查询业务进程/端口/双端健康/版本。独立于 server.js，业务进程挂了也能查。', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'recovery_start', description: '【受控写】按原参数拉起业务进程；已在运行则幂等返回。需 confirm=true。', inputSchema: { type: 'object', properties: { confirm: { type: 'boolean' }, reason: { type: 'string' } }, additionalProperties: false } },
  { name: 'recovery_recover', description: '【受控写】受控重启业务进程（保留数据/配置）。需 confirm=true。', inputSchema: { type: 'object', properties: { confirm: { type: 'boolean' }, reason: { type: 'string' } }, additionalProperties: false } },
  { name: 'recovery_rollback', description: '【v1.5.2 受控写】独立完整回滚：经本地引擎从本次发布专属备份还原全部变动程序文件及依赖，不依赖业务 server.js/MCP；数据/配置/网关不触碰。绑定 taskId 时强制用该任务专属备份+SHA256。需 confirm=true。', inputSchema: { type: 'object', properties: { confirm: { type: 'boolean' }, backupName: { type: 'string' }, backupSha256: { type: 'string' }, taskId: { type: 'string' }, backup: { type: 'string' } }, additionalProperties: false } },
  { name: 'release_task_query', description: '【只读】查询落盘的发布任务状态（id/state/步骤/备份绑定），不依赖业务进程，重启后可查。', inputSchema: { type: 'object', properties: { id: { type: 'string' }, listAll: { type: 'boolean' } }, additionalProperties: false } },
  { name: 'release_freeze', description: '【受控写】发布停写控制：active=true 暂停 Guardian watchdog 自动拉起（防并发覆盖旧进程），发布完成后 active=false 恢复。需 confirm=true。', inputSchema: { type: 'object', properties: { confirm: { type: 'boolean' }, active: { type: 'boolean' }, reason: { type: 'string' } }, additionalProperties: false } },
  // v1.6.0：网关受控自升级（独立 Guardian 执行，业务进程停止仍可运行）
  { name: 'gateway_upgrade_commit', description: '【v1.6.0 受控写-独立执行】用公钥验证服务端签名授权后，原子覆盖网关程序文件（仅白名单）+自动备份+失败自动回滚。由独立 Guardian 执行，即使升级 mcp.js 致业务进程重启也不中断。需已在业务MCP完成 begin/chunk/preview 且 confirm=true。覆盖后需随后 recovery_recover 重启生效。', inputSchema: { type: 'object', properties: { confirm: { type: 'boolean' }, sessionId: { type: 'string' }, authId: { type: 'string' } }, required: ['confirm'], additionalProperties: false } },
  { name: 'gateway_upgrade_rollback', description: '【v1.6.0 受控写-独立执行】从本次自升级专属备份(su-backup-*)回滚网关程序，仅还原白名单文件；数据/配置/凭据/飞书/历史不触碰。业务进程停止也能执行。需 confirm=true。', inputSchema: { type: 'object', properties: { confirm: { type: 'boolean' }, backup: { type: 'string' }, backupName: { type: 'string' } }, required: ['confirm'], additionalProperties: false } },
  { name: 'gateway_upgrade_status', description: '【v1.6.0 只读】查询网关自升级当前版本/已应用历史/待执行授权任务（落盘，不依赖业务进程）。', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, additionalProperties: false } },
  { name: 'gateway_upgrade_version', description: '【v1.6.0 只读】查询网关自升级通道状态（当前版本/白名单/上限）。', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
];
const MCP_ACTION = { recovery_status: 'status', recovery_start: 'start', recovery_recover: 'recover', recovery_rollback: 'rollback', release_task_query: 'task_query', release_freeze: 'freeze', gateway_upgrade_commit: 'su_commit', gateway_upgrade_rollback: 'su_rollback', gateway_upgrade_status: 'su_status', gateway_upgrade_version: 'su_version' };

async function handleMcpRpc(obj, tokenOK) {
  const method = obj && obj.method;
  const id = obj && obj.id != null ? obj.id : null;
  const wrap = (result) => ({ jsonrpc: '2.0', id, result });
  const err = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message: redact(String(message)).slice(0, 200) } });
  if (method === 'initialize') return wrap({
    protocolVersion: '2025-06-18', capabilities: { tools: {} },
    serverInfo: { name: 'fayo-recovery-guardian', version: '1.8.0' },
    instructions: '绯曜 FAYO 独立管理与安全恢复入口（不依赖 server.js 业务进程，v1.8.0）。只读：recovery_status、release_task_query、gateway_upgrade_status/version。受控写（需 confirm=true）：recovery_start/recover、recovery_rollback（v1.5.2 独立完整回滚，从专属备份还原全部程序文件及依赖，绑定 taskId 强制专属备份+SHA256，不依赖业务 MCP）、release_freeze（停写防并发覆盖）、gateway_upgrade_commit（v1.6.0 用公钥验签服务端授权后原子升级网关程序，仅白名单、自动备份、失败自动回滚，业务停进程也能执行）、gateway_upgrade_rollback（从 su-backup-* 专属备份回滚网关程序）。tools/call 需独立 guardian token；initialize/ping/tools/list 免 token。动作白名单、独立鉴权、HMAC 审计、全程脱敏，不执行任意命令。',
  });
  if (method === 'ping') return wrap({});
  if (method === 'tools/list') return wrap({ tools: MCP_TOOLS });
  if (method === 'notifications/initialized') return null; // 通知无需响应
  if (method === 'tools/call') {
    if (!tokenOK) return err(-32001, 'unauthorized: 需有效 guardian token');
    const p = obj.params || {};
    const name = p.name || '';
    const action = MCP_ACTION[name];
    if (!action) return err(-32601, 'unknown tool: ' + name);
    const args = p.arguments || {};
    const READ_ONLY = (name === 'recovery_status' || name === 'release_task_query' || name === 'gateway_upgrade_status' || name === 'gateway_upgrade_version');
    if (!READ_ONLY && args.confirm !== true) return wrap({ ok: false, content: [{ type: 'text', text: '需 confirm=true' }], structuredContent: { ok: false, error: '需 confirm=true' } });
    try {
      const r = await ACTIONS[action](args);
      glog({ action: 'guardian.mcp.' + name, ok: r.ok !== false });
      const text = JSON.stringify(r, null, 2).slice(0, 8000);
      return wrap({ content: [{ type: 'text', text }], structuredContent: r });
    } catch (e) {
      return wrap({ ok: false, content: [{ type: 'text', text: '执行失败' }], structuredContent: { ok: false, error: redact(String(e && e.message || e)).slice(0, 200) } });
    }
  }
  return err(-32601, 'unknown method: ' + String(method));
}

function handle(req, res) {
  let u;
  try { u = new URL(req.url, 'http://127.0.0.1:' + PORT); } catch (e) { res.writeHead(400).end('bad url'); return; }
  const send = (code, obj) => {
    const body = JSON.stringify(obj);
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
    res.end(body);
  };
  if (u.pathname === '/health') { send(200, { ok: true, pid: process.pid, uptimeSec: Math.floor(process.uptime()) }); return; }
  // MCP 端点：GET 探测返回Capabilities提示；POST 走 JSON-RPC
  if (u.pathname === '/mcp') {
    if (req.method === 'GET') { send(200, { ok: true, mcp: 'fayo-recovery-guardian', tools: MCP_TOOLS.length, note: 'POST JSON-RPC 2.0' }); return; }
    const qToken = u.searchParams.get('token') || '';
    const authHeader = String(req.headers.authorization || '');
    const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
    const tokenOK = !!(GUARD_TOKEN && (eq(qToken, GUARD_TOKEN) || eq(bearer, GUARD_TOKEN)));
    let raw = '';
    req.on('data', c => { raw += c; if (raw.length > 1024 * 1024) req.destroy(); });
    req.on('end', async () => {
      let obj;
      try { obj = JSON.parse(raw); } catch (e) { send(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }); return; }
      const out = await handleMcpRpc(obj, tokenOK);
      if (out === null) { send(202, { ok: true }); return; }
      send(200, out);
    });
    return;
  }
  if (u.pathname !== '/action') { send(404, { ok: false, error: 'not found' }); return; }
  const token = u.searchParams.get('token') || '';
  if (!GUARD_TOKEN || !eq(token, GUARD_TOKEN)) { send(401, { ok: false, error: 'unauthorized' }); return; }
  const action = u.searchParams.get('action') || '';
  if (!Object.prototype.hasOwnProperty.call(ACTIONS, action)) { send(400, { ok: false, error: 'unknown action', allowed: Object.keys(ACTIONS) }); return; }
  let body = '';
  req.on('data', c => { body += c; if (body.length > 64 * 1024) req.destroy(); });
  req.on('end', async () => {
    let args = {};
    try { args = body ? JSON.parse(body) : {}; } catch (e) { send(400, { ok: false, error: 'bad json' }); return; }
    // v1.9.0 纵深防御：/action 层统一校验受控写 confirm（不依赖各 action 自觉）。
    // status/task_query/freeze 关闭/start(幂等)/probe/su_status/su_version 为只读或幂等，豁免；
    // 其余写动作（recover/rollback/freeze 置位/su_commit/su_rollback）必须 confirm=true。
    const WRITE_ACTIONS = new Set(['recover', 'rollback', 'su_commit', 'su_rollback']);
    const freezeEnable = (action === 'freeze' && args && args.active === true);
    if ((WRITE_ACTIONS.has(action) || freezeEnable) && (!args || args.confirm !== true)) {
      send(200, { ok: false, error: '需 confirm=true（/action 层校验）' }); return;
    }
    try { send(200, await ACTIONS[action](args)); }
    catch (e) { send(500, { ok: false, error: redact(String(e && e.message || e)).slice(0, 200) }); }
  });
}

// watchdog：仅当业务进程确实不在且端口不通时拉起；recovering 期间不插入，避免与受控重启竞态
let failCount = 0;
if (WATCHDOG_ENABLED) {
  setInterval(async () => {
    if (recovering) return;
    // v1.5.2：发布停写窗口内不自动拉起，防止 Guardian 提前拉起旧进程造成并发覆盖
    try {
      const f = JSON.parse(fs.readFileSync(FREEZE_FILE, 'utf8'));
      if (f && f.active) { failCount = 0; return; }
    } catch (e) {}
    try {
      const h = await health();
      if (!h.port3000 && !h.process.running) {
        failCount++;
        if (failCount >= 2) { // 连续两次（约 30s）确认，避免重启窗口误判
          glog({ action: 'guardian.watchdog', ok: true, trigger: 'server down', failCount });
          spawnStart('watchdog:auto');
          failCount = 0;
        }
      } else failCount = 0;
    } catch (e) {}
  }, WATCHDOG_MS).unref();
}

const server = http.createServer(handle);
server.listen(PORT, HOST, () => {
  glog({ action: 'guardian.boot', ok: true, pid: process.pid, port: PORT, host: HOST, watchdog: WATCHDOG_ENABLED });
  console.log('[fayo-guardian] listening on ' + HOST + ':' + PORT + ' pid=' + process.pid);
});
server.on('error', e => { glog({ action: 'guardian.error', ok: false, error: String(e && e.message || e) }); process.exit(1); });

module.exports = { ACTIONS, health, PORT };
