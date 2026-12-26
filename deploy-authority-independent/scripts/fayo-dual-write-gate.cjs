#!/usr/bin/env node
'use strict';
/**
 * 绯曜 FAYO 双执行者防双写前置门禁（动态授权台账版，只读、fail-closed）
 *
 * 不再写死 mobile-main / desktop-peer：设备身份、命名空间、权限范围与票据
 * 全部来源于所有者维护的独立授权台账（operator-authority.json）。
 *
 * 用法：
 *   node fayo-dual-write-gate.cjs --root /workspace/v6-fayo \
 *     --store <operator-authority.json> --operator <任意已注册身份> \
 *     --task-id <rel-xxxxxx-xxxxxxxx> --ticket <一次性票据> --check
 *   node fayo-dual-write-gate.cjs --selftest
 *
 * 退出码：0 = 允许进入路线 A；非 0 = 拒绝。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
let AUTH = null;
try { AUTH = require(path.join(__dirname, 'fayo-operator-authority.cjs')); } catch (_) {
  try { AUTH = require(path.join(__dirname, 'operator-authority.cjs')); } catch (_) {}
}

const TASK_ID_RE = /^[A-Za-z0-9_-]{6,64}$/;

function isStable(p) {
  const abs = path.resolve(String(p || ''));
  return path.isAbsolute(String(p || '')) && !/^\/(tmp|dev\/shm)\//.test(abs) && !abs.includes('codebuddy/artifact/');
}

/** 统一冻结状态解析：active 必须布尔；active=true 时 owner 必须非空字符串。 */
function readFreeze(root) {
  const f = path.join(root, 'deploy-gateway', 'tx', 'freeze.flag');
  if (!fs.existsSync(f)) return { valid: true, active: false, owner: '' };
  try {
    const v = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!v || typeof v !== 'object' || typeof v.active !== 'boolean') return { valid: false, active: null, owner: null };
    if (v.active === true && (typeof v.owner !== 'string' || !v.owner)) return { valid: false, active: null, owner: null };
    if (v.owner !== undefined && v.owner !== null && typeof v.owner !== 'string') return { valid: false, active: null, owner: null };
    return { valid: true, active: v.active, owner: typeof v.owner === 'string' ? v.owner : '' };
  } catch {
    return { valid: false, active: null, owner: null };
  }
}

function loadLedger(storePath) {
  if (!storePath || !isStable(storePath)) return { ok: false, code: 'AUTHORITY_STORE_UNSTABLE' };
  if (!fs.existsSync(storePath)) return { ok: false, code: 'AUTHORITY_STORE_MISSING' };
  try {
    const d = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    if (!d || d.schema !== 'fayo-operator-authority/v2' || !Array.isArray(d.operators)) {
      return { ok: false, code: 'AUTHORITY_STORE_UNREADABLE' };
    }
    return { ok: true, data: d };
  } catch { return { ok: false, code: 'AUTHORITY_STORE_UNREADABLE' }; }
}

function auditSummary(root) {
  const f = path.join(root, 'deploy-gateway', 'logs', 'audit.jsonl');
  if (!fs.existsSync(f)) return { readable: false };
  let count = 0;
  const actors = Object.create(null);
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    if (!line) continue;
    try { const o = JSON.parse(line); actors[o.actor || 'unknown'] = (actors[o.actor || 'unknown'] || 0) + 1; count++; } catch {}
  }
  return { readable: true, count, actors };
}

function check(args) {
  const root = args.root || '/workspace/v6-fayo';
  const storePath = args.store || process.env.FAYO_AUTHORITY_STORE || path.join(root, 'deploy-gateway', 'tx', 'operator-authority.json');
  const operatorId = String(args.operator || '');
  const taskId = String(args.taskId || '');
  const ticket = String(args.ticket || '');
  if (!taskId || !TASK_ID_RE.test(taskId)) return { ok: false, code: 'TASK_ID_INVALID', reason: 'taskId 格式不合法' };
  const led = loadLedger(storePath);
  if (!led.ok) return { ok: false, code: led.code, reason: '授权台账不可用，fail-closed' };
  const op = led.data.operators.find(o => o.operatorId === operatorId);
  if (!op || !op.enabled) return { ok: false, code: 'OPERATOR_UNKNOWN_OR_DISABLED', reason: '身份未注册或已停用' };
  if (!taskId.startsWith(op.taskPrefix + '-')) {
    return { ok: false, code: 'TASK_NAMESPACE_MISMATCH', reason: 'taskId 必须使用该身份专属前缀 ' + op.taskPrefix + '-' };
  }
  const caps = Array.isArray(op.capabilities) ? op.capabilities : [];
  if (!caps.includes('deploy')) return { ok: false, code: 'SCOPE_DENIED', reason: '该身份无 deploy 权限', capabilities: caps };
  if (!ticket) return { ok: false, code: 'TICKET_MISSING', reason: '必须携带本设备有效票据' };
  if (!AUTH) return { ok: false, code: 'AUTH_MODULE_MISSING' };
  const fz = readFreeze(root);
  if (!fz.valid) return { ok: false, code: 'FREEZE_UNREADABLE', reason: '冻结状态不可读，fail-closed' };
  const auth = AUTH.verifyTicket({ storePath, ticket, operatorId, taskId, capability: 'deploy', freeze: { active: fz.active, owner: fz.owner } });
  if (!auth.ok) return { ok: false, code: auth.code, reason: '票据验权未通过' };
  const expectedOwner = 'release:' + taskId;
  if (fz.active === false) {
    return {
      ok: true, code: 'FREEZE_INACTIVE', operator: operatorId, taskId, expectedOwner,
      audit: auditSummary(root),
      note: '当前无他人持锁；进入路线 A 后由本任务独占冻结窗口，owner=' + expectedOwner,
    };
  }
  if (fz.owner !== expectedOwner) {
    return {
      ok: false, code: 'FREEZE_OWNER_MISMATCH', operator: operatorId, taskId,
      expectedOwner, currentOwner: fz.owner,
      reason: '冻结窗口已被另一执行者/任务占用；禁止并发写生产，须等待对方释放或按 RECOVERY_REQUIRED 对账',
    };
  }
  return { ok: true, code: 'FREEZE_OWNED_BY_SELF', operator: operatorId, taskId, expectedOwner, audit: auditSummary(root) };
}

// Keep the kernel lock separate from the durable release owner. A dead
// process drops its fd but must never silently clear another task's freeze.
async function withDeploymentLock(args, operation) {
  if (process.platform !== 'linux' || !isStable(args.root)) throw Error('UNSUPPORTED_LOCK_ROOT');
  const tx = path.join(args.root,'deploy-gateway','tx');
  if (fs.realpathSync(tx) !== tx) throw Error('LOCK_PATH_INVALID');
  const fd = fs.openSync(tx, fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW);
  try {
    const lock = require('node:child_process').spawnSync('/usr/bin/flock',['-n','-E','75','3'],
      {stdio:['ignore','ignore','ignore',fd],env:{}});
    if (lock.status !== 0) throw Error(lock.status === 75 ? 'WRITER_BUSY' : 'LOCK_UNAVAILABLE');
    const validate = () => {
      if (!fs.existsSync(path.join(tx,'freeze.flag'))) throw Error('FREEZE_MISSING');
      const state = check(args);
      if (!state.ok) throw Error(state.code);
      return state.expectedOwner;
    };
    const owner = validate();
    return await operation({owner,validate});
  } finally { fs.closeSync(fd); }
}

function parseArgv(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const raw = argv[i].slice(2);
    const key = raw.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    const next = argv[i + 1];
    a[key] = (next === undefined || next.startsWith('--')) ? true : next;
  }
  return a;
}

function selftest() {
  if (!AUTH) { console.log(JSON.stringify({ selftest: 'FAIL', error: 'AUTH_MODULE_REQUIRED' })); return 1; }
  const tmp = fs.mkdtempSync('/workspace/.fayo-dwg-');
  try {
    const tx = path.join(tmp, 'deploy-gateway', 'tx');
    fs.mkdirSync(tx, { recursive: true });
    const storePath = path.join(tx, 'operator-authority.json');
    const sealPath = path.join(tmp, 'owner-seal.json');
    const adminKey = 'admin-dwg-' + crypto.randomBytes(10).toString('hex');
    process.env.FAYO_OWNER_SEAL = sealPath;
    AUTH.createOwnerSeal({ adminKey, envKey: adminKey, sealPath });
    AUTH.registerOperator({ storePath, adminKey, envKey: adminKey, operatorId: 'device-alpha', taskPrefix: 'rel-alp', description: '任意新设备A' });
    AUTH.registerOperator({ storePath, adminKey, envKey: adminKey, operatorId: 'device-beta', taskPrefix: 'rel-bet', description: '任意新设备B' });
    AUTH.registerOperator({ storePath, adminKey, envKey: adminKey, operatorId: 'ai-gamma', taskPrefix: 'rel-gam', capabilities: ['read'], description: '只读AI' });
    const tA = AUTH.issue({ storePath, adminKey, envKey: adminKey, operatorId: 'device-alpha', deviceLabel: 'Alpha-PC', ttlHours: 24 });
    const tB = AUTH.issue({ storePath, adminKey, envKey: adminKey, operatorId: 'device-beta', deviceLabel: 'Beta-PC', ttlHours: 24 });
    const tC = AUTH.issue({ storePath, adminKey, envKey: adminKey, operatorId: 'ai-gamma', deviceLabel: 'Gamma-AI', ttlHours: 24 });
    const f = path.join(tx, 'freeze.flag');
    const cases = [];
    const run = (name, args, expect) => {
      const r = check(Object.assign({ root: tmp, store: storePath }, args));
      cases.push({ name, ok: r.ok === expect, code: r.code });
    };
    run('未注册身份拒绝(非写死名单)', { operator: 'stranger', taskId: 'rel-str-aaaaaa', ticket: tA.ticket }, false);
    run('命名空间不符拒绝', { operator: 'device-alpha', taskId: 'rel-bet-aaaaaa', ticket: tA.ticket }, false);
    run('只读身份无部署权限拒绝', { operator: 'ai-gamma', taskId: 'rel-gam-aaaaaa', ticket: tC.ticket }, false);
    run('缺票据拒绝', { operator: 'device-alpha', taskId: 'rel-alp-aaaaaa' }, false);
    run('任意新设备A空闲窗口放行', { operator: 'device-alpha', taskId: 'rel-alp-aaaaaa', ticket: tA.ticket }, true);
    fs.writeFileSync(f, JSON.stringify({ active: true, owner: 'release:rel-bet-bbbbbb' }));
    run('他人持锁拒绝', { operator: 'device-alpha', taskId: 'rel-alp-aaaaaa', ticket: tA.ticket }, false);
    run('持锁者本人放行', { operator: 'device-beta', taskId: 'rel-bet-bbbbbb', ticket: tB.ticket }, true);
    fs.writeFileSync(f, '{bad json');
    run('冻结不可读 fail-closed', { operator: 'device-alpha', taskId: 'rel-alp-aaaaaa', ticket: tA.ticket }, false);
    fs.writeFileSync(f, JSON.stringify({ active: true, owner: '' }));
    run('冻结激活但owner为空 fail-closed', { operator: 'device-alpha', taskId: 'rel-alp-aaaaaa', ticket: tA.ticket }, false);
    const pass = cases.every(c => c.ok);
    console.log(JSON.stringify({ selftest: pass ? 'PASS' : 'FAIL', total: cases.length, passed: cases.filter(c => c.ok).length, cases }, null, 2));
    return pass ? 0 : 1;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (require.main === module) {
  const a = parseArgv(process.argv.slice(2));
  if ('selftest' in a) process.exit(selftest());
  const r = check(a);
  console.log(JSON.stringify(Object.assign({ asOf: new Date().toISOString() }, r), null, 2));
  process.exit(r.ok ? 0 : 2);
}

module.exports = { withDeploymentLock, check, readFreeze, auditSummary, loadLedger };
