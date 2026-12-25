#!/usr/bin/env node
'use strict';
/**
 * 绯曜 FAYO｜独立授权模块与原网关接入隔离测试
 * 只读复制现网网关源码到临时隔离目录，打补丁并真实运行 MCP/guardian 入口。
 * 不修改 /workspace/v6-fayo，不停服、不撤权、不触碰任何真实凭据。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const { spawn, execFileSync } = require('child_process');

const ROOT = '/workspace/v6-fayo';
const PATCH = require('/workspace/fayo-gateway-authority-patch.cjs');
const AUTH = require('/workspace/fayo-operator-authority.cjs');
const ISO = fs.mkdtempSync('/workspace/.fayo-authority-iso-');
const GW = path.join(ISO, 'deploy-gateway');
const TX = path.join(GW, 'tx');
const LOGS = path.join(GW, 'logs');
const PRIV = path.join(ISO, 'private');
const STORE = path.join(TX, 'operator-authority.json');
const AUDIT_LOG = path.join(LOGS, 'audit.jsonl');
const AUDIT_KEY = crypto.randomBytes(32).toString('hex');
const ADMIN_KEY = 'owner-admin-' + crypto.randomBytes(10).toString('hex');
const GUARD_TOKEN = 'gtok-' + crypto.randomBytes(12).toString('hex');
const GW_TOKEN = 'gwtok-' + crypto.randomBytes(12).toString('hex');

const cases = [];
function check(name, cond, detail) {
  cases.push({ name, ok: !!cond, detail: detail || null });
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail ? ' | ' + JSON.stringify(detail) : ''));
}

function setup() {
  fs.mkdirSync(TX, { recursive: true });
  fs.mkdirSync(LOGS, { recursive: true });
  fs.mkdirSync(PRIV, { recursive: true, mode: 0o700 });
  // 模拟现网合法 freeze.flag（未冻结）；冻结状态不可读时必须 fail-closed
  fs.writeFileSync(path.join(TX, 'freeze.flag'), JSON.stringify({ active: false, owner: '' }) + '\n');
  const srcDir = path.join(ROOT, 'deploy-gateway');
  const stablePatched = [];
  for (const f of fs.readdirSync(srcDir)) {
    if (!f.endsWith('.js')) continue;
    let s = fs.readFileSync(path.join(srcDir, f), 'utf8');
    if (s.includes(PATCH.LEGACY_ARTIFACT)) { s = PATCH.patchStablePaths(s); stablePatched.push(f); }
    fs.writeFileSync(path.join(GW, f), s);
  }
  check('六文件去artifact硬编码补丁应用', stablePatched.length === 6, { files: stablePatched });
  const patchedText = stablePatched.map(f => fs.readFileSync(path.join(GW, f), 'utf8')).join('\n');
  check('补丁后代码不含旧会话artifact绝对路径', !patchedText.includes(PATCH.LEGACY_ARTIFACT));
  check('持久根临时目录fail-closed校验存在', stablePatched.every(f => fs.readFileSync(path.join(GW, f), 'utf8').includes('FAYO_STABLE_ROOT_MUST_BE_STABLE')));
  let syntaxOk = true;
  for (const f of stablePatched) {
    try { execFileSync(process.execPath, ['--check', path.join(GW, f)], { stdio: 'pipe' }); }
    catch (e) { syntaxOk = false; check('语法校验 ' + f, false, { error: String(e && e.stderr || e.message || e).slice(0, 160) }); }
  }
  check('补丁后六文件语法均通过', syntaxOk, { files: stablePatched });
  fs.copyFileSync('/workspace/fayo-operator-authority.cjs', path.join(GW, 'operator-authority.cjs'));
  fs.writeFileSync(path.join(GW, 'mcp.js'), PATCH.patchMcpSource(fs.readFileSync(path.join(GW, 'mcp.js'), 'utf8')));
  fs.writeFileSync(path.join(GW, 'guardian.js'), PATCH.patchGuardianSource(fs.readFileSync(path.join(GW, 'guardian.js'), 'utf8')));
  fs.writeFileSync(path.join(GW, 'guardian-proxy.js'), PATCH.patchGuardianProxySource(fs.readFileSync(path.join(GW, 'guardian-proxy.js'), 'utf8')));
  fs.writeFileSync(path.join(GW, 'gateway.js'), PATCH.patchGatewaySource(fs.readFileSync(path.join(GW, 'gateway.js'), 'utf8')));
  try { execFileSync(process.execPath, ['--check', path.join(GW, 'gateway.js')], { stdio: 'pipe' }); }
  catch (e) { throw new Error('gateway.js 补丁语法失败：' + String(e && e.stderr || e.message || e).slice(0, 160)); }
  // 隔离审计链（独立密钥，与现网完全无关）
  const { createAudit } = require(path.join(GW, 'audit.js'));
  return createAudit({ logFile: AUDIT_LOG, keyHex: AUDIT_KEY });
}

function rpcCall(mcp, method, params) {
  return new Promise(resolve => {
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: params || {} });
    const req = { method: 'POST', url: '/mcp', headers: { 'content-type': 'application/json' }, gwToken: GW_TOKEN };
    const res = {
      statusCode: 200,
      writeHead(code) { this.statusCode = code; },
      end(text) {
        let parsed = null;
        try { parsed = JSON.parse(text); } catch (e) {}
        resolve({ httpStatus: this.statusCode, body: parsed });
      },
    };
    Promise.resolve(mcp.handle(req, res, body)).catch(e => resolve({ error: String(e && e.message || e) }));
  });
}

function httpPost(port, urlPath, obj, token) {
  return new Promise(resolve => {
    const body = JSON.stringify(obj);
    const req = http.request({
      host: '127.0.0.1', port, method: 'POST',
      path: urlPath + (token ? (urlPath.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(token) : ''),
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      timeout: 5000,
    }, r => {
      let data = '';
      r.on('data', c => { data += c; });
      r.on('end', () => {
        let parsed = null;
        try { parsed = JSON.parse(data); } catch (e) {}
        resolve({ httpStatus: r.statusCode, body: parsed });
      });
    });
    req.on('error', e => resolve({ httpStatus: 0, error: String(e && e.message || e) }));
    req.end(body);
  });
}

function httpGet(port, urlPath) {
  return new Promise(resolve => {
    http.get({ host: '127.0.0.1', port, path: urlPath, timeout: 3000 }, r => {
      let data = '';
      r.on('data', c => { data += c; });
      r.on('end', () => {
        let parsed = null;
        try { parsed = JSON.parse(data); } catch (e) {}
        resolve({ httpStatus: r.statusCode, body: parsed });
      });
    }).on('error', e => resolve({ httpStatus: 0, error: String(e && e.message || e) }));
  });
}

async function waitHealth(port, tries = 40) {
  for (let i = 0; i < tries; i++) {
    const r = await httpGet(port, '/health');
    if (r.httpStatus === 200 && r.body && r.body.ok) return true;
    await new Promise(r => setTimeout(r, 100));
  }
  return false;
}

async function main() {
  const audit = setup();
  // 所有者独立封印（隔离私有根，0600；不传网关子进程）
  const SEAL = path.join(PRIV, 'owner-authority-seal.json');
  delete process.env.FAYO_OWNER_SEAL;
  const denyNoSeal = AUTH.registerOperator({ storePath: STORE, adminKey: ADMIN_KEY, envKey: ADMIN_KEY, operatorId: 'owner-pc', taskPrefix: 'rel-opc' });
  check('首次管理员授权缺所有者封印时拒绝写台账', !denyNoSeal.ok && denyNoSeal.code === 'OWNER_SEAL_REQUIRED', { code: denyNoSeal.code });
  const rogueKey = 'rogue-owner-' + crypto.randomBytes(8).toString('hex');
  const rogueSeal = path.join(PRIV, 'rogue-seal.json');
  const rogueCreated = AUTH.createOwnerSeal({ adminKey: rogueKey, envKey: rogueKey, sealPath: rogueSeal });
  process.env.FAYO_OWNER_SEAL = rogueSeal;
  const denyWrongSeal = AUTH.registerOperator({ storePath: STORE, adminKey: ADMIN_KEY, envKey: ADMIN_KEY, operatorId: 'owner-pc', taskPrefix: 'rel-opc' });
  check('非所有者封印不能首次写台账', rogueCreated.ok && !denyWrongSeal.ok && denyWrongSeal.code === 'OWNER_SEAL_MISMATCH', { code: denyWrongSeal.code });
  fs.rmSync(rogueSeal, { force: true });
  const ownerSeal = AUTH.createOwnerSeal({ adminKey: ADMIN_KEY, envKey: ADMIN_KEY, sealPath: SEAL });
  process.env.FAYO_OWNER_SEAL = SEAL;
  check('所有者封印创建成功(0600)', ownerSeal.ok && (fs.statSync(SEAL).mode & 0o77) === 0, { mode: (fs.statSync(SEAL).mode & 0o777).toString(8) });
  // 管理员自主注册任意身份并签发（管理员密钥仅在此测试进程内，不传网关子进程）
  const reg1 = AUTH.registerOperator({ storePath: STORE, adminKey: ADMIN_KEY, envKey: ADMIN_KEY, operatorId: 'owner-pc', taskPrefix: 'rel-opc', description: '所有者电脑' });
  const reg2 = AUTH.registerOperator({ storePath: STORE, adminKey: ADMIN_KEY, envKey: ADMIN_KEY, operatorId: 'rescue-ai', taskPrefix: 'rel-rsi', description: '任意AI执行者' });
  check('管理员注册任意身份(非写死)', reg1.ok && reg2.ok, { a: reg1.operatorId, b: reg2.operatorId });
  const tA = AUTH.issue({ storePath: STORE, adminKey: ADMIN_KEY, envKey: ADMIN_KEY, operatorId: 'owner-pc', deviceLabel: 'Kylin-PC', ttlHours: 24 });
  const tB = AUTH.issue({ storePath: STORE, adminKey: ADMIN_KEY, envKey: ADMIN_KEY, operatorId: 'rescue-ai', deviceLabel: 'AI-Box', ttlHours: 24 });
  check('双身份票据签发', tA.ok && tB.ok);

  // 隔离 MCP 入口（真实打补丁后的 mcp.js）
  process.env.FAYO_AUTHORITY_STORE = STORE;
  const { createMcp } = require(path.join(GW, 'mcp.js'));
  const fakeGateway = { status: () => ({ ok: true, mode: 'isolated-test' }) };
  const pair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  const mcp = createMcp({ gateway: fakeGateway, targetDir: ISO, tokenOK: () => true, audit, privateKeyPem: pair.privateKey, workspaceDir: ISO });

  const okCall = await rpcCall(mcp, 'tools/call', { name: 'production_status', arguments: { operatorTicket: tA.ticket, operatorId: 'owner-pc', taskId: 'rel-opc-task001' } });
  check('MCP合法票据放行', okCall.httpStatus === 200 && !(okCall.body && okCall.body.error), { error: okCall.body && okCall.body.error });
  const okCallB = await rpcCall(mcp, 'tools/call', { name: 'production_status', arguments: { operatorTicket: tB.ticket, operatorId: 'rescue-ai', taskId: 'rel-rsi-task001' } });
  check('第二执行者合法票据放行', okCallB.httpStatus === 200 && !(okCallB.body && okCallB.body.error));
  const denyCross = await rpcCall(mcp, 'tools/call', { name: 'production_status', arguments: { operatorTicket: tA.ticket, operatorId: 'rescue-ai', taskId: 'rel-rsi-task001' } });
  check('MCP越权(跨身份)拒绝', denyCross.body && denyCross.body.error && String(denyCross.body.error.message).includes('OPERATOR_MISMATCH'), { msg: denyCross.body && denyCross.body.error && denyCross.body.error.message });
  const denyNs = await rpcCall(mcp, 'tools/call', { name: 'production_status', arguments: { operatorTicket: tA.ticket, operatorId: 'owner-pc', taskId: 'rel-rsi-task001' } });
  check('MCP越权(命名空间不符)拒绝', denyNs.body && denyNs.body.error && String(denyNs.body.error.message).includes('TASK_NAMESPACE_MISMATCH'), { msg: denyNs.body && denyNs.body.error && denyNs.body.error.message });

  // 防双写：写入他人持有的 freeze.flag
  fs.writeFileSync(path.join(TX, 'freeze.flag'), JSON.stringify({ active: true, owner: 'release:rel-rsi-other01' }));
  const denyFreeze = await rpcCall(mcp, 'tools/call', { name: 'production_status', arguments: { operatorTicket: tA.ticket, operatorId: 'owner-pc', taskId: 'rel-opc-task001' } });
  check('MCP防双写(他人持冻结锁)拒绝', denyFreeze.body && denyFreeze.body.error && String(denyFreeze.body.error.message).includes('FREEZE_OWNER_MISMATCH'), { msg: denyFreeze.body && denyFreeze.body.error && denyFreeze.body.error.message });
  // 缺陷2修复反例：freeze.flag 损坏时不得 fail-open，一律拒绝
  fs.writeFileSync(path.join(TX, 'freeze.flag'), '{corrupted');
  const denyCorrupt = await rpcCall(mcp, 'tools/call', { name: 'production_status', arguments: { operatorTicket: tA.ticket, operatorId: 'owner-pc', taskId: 'rel-opc-task001' } });
  check('冻结状态文件损坏时 fail-closed 拒绝', denyCorrupt.body && denyCorrupt.body.error && String(denyCorrupt.body.error.message).includes('FREEZE_STATE_UNREADABLE'), { msg: denyCorrupt.body && denyCorrupt.body.error && denyCorrupt.body.error.message });
  fs.writeFileSync(path.join(TX, 'freeze.flag'), JSON.stringify({ active: false, owner: '' }) + '\n');

  // 撤权生效
  const rev = AUTH.revoke({ storePath: STORE, adminKey: ADMIN_KEY, envKey: ADMIN_KEY, id: tA.id });
  const denyRevoked = await rpcCall(mcp, 'tools/call', { name: 'production_status', arguments: { operatorTicket: tA.ticket, operatorId: 'owner-pc', taskId: 'rel-opc-task001' } });
  check('撤权立即生效', rev.ok && denyRevoked.body && denyRevoked.body.error && String(denyRevoked.body.error.message).includes('AUTH_REVOKED'), { revoked: rev.revokedCount });
  // 未配置台账 fail-closed
  delete process.env.FAYO_AUTHORITY_STORE;
  const denyNoStore = await rpcCall(mcp, 'tools/call', { name: 'production_status', arguments: { operatorTicket: tB.ticket, operatorId: 'rescue-ai', taskId: 'rel-rsi-task001' } });
  check('未授权台账 fail-closed 拒绝', denyNoStore.body && denyNoStore.body.error && String(denyNoStore.body.error.message).includes('AUTHORITY_NOT_CONFIGURED'));
  process.env.FAYO_AUTHORITY_STORE = STORE;

  // 隔离 guardian 子进程（真实 HTTP，环境变量指向隔离私有目录，不传管理员密钥）
  const PORT = 14317;
  const child = spawn(process.execPath, [path.join(GW, 'guardian.js')], {
    env: Object.assign({}, process.env, {
      FAYO_GUARDIAN_PORT: String(PORT), FAYO_GUARDIAN_HOST: '127.0.0.1',
      FAYO_GUARDIAN_WATCHDOG: '0', FAYO_PRIVATE_DIR: PRIV,
      FAYO_GUARDIAN_TOKEN: GUARD_TOKEN, FAYO_AUTHORITY_STORE: STORE,
      FAYO_ADMIN_KEY: '',
    }),
    stdio: 'ignore',
  });
  try {
    const healthy = await waitHealth(PORT);
    check('隔离guardian独立启动', healthy);
    if (healthy) {
      const gOk = await httpPost(PORT, '/action', { operatorTicket: tB.ticket, operatorId: 'rescue-ai', taskId: 'rel-rsi-task001' }, GUARD_TOKEN) ;
      // /action 需要 ?action=status
      const gStatus = await httpPost(PORT, '/action?action=status', { operatorTicket: tB.ticket, operatorId: 'rescue-ai', taskId: 'rel-rsi-task001' }, GUARD_TOKEN);
      check('guardian合法票据放行', gStatus.httpStatus === 200 && gStatus.body && gStatus.body.ok !== false, { status: gStatus.httpStatus, err: gStatus.body && gStatus.body.error });
      const gDeny = await httpPost(PORT, '/action?action=status', { operatorTicket: tA.ticket, operatorId: 'owner-pc', taskId: 'rel-opc-task001' }, GUARD_TOKEN);
      check('guardian撤销后票据拒绝', gDeny.httpStatus === 401 && gDeny.body && String(gDeny.body.error).includes('AUTH_REVOKED'), { status: gDeny.httpStatus });
      const gMcp = await httpPost(PORT, '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'guardian_status', arguments: { operatorTicket: tA.ticket, operatorId: 'owner-pc', taskId: 'rel-opc-task001' } } }, GUARD_TOKEN);
      check('guardian /mcp撤销票据拒绝', gMcp.httpStatus === 401, { status: gMcp.httpStatus });
      void gOk;
    }
  } finally { child.kill('SIGTERM'); }

  // 所有写入口静态 token 旁路核查：gateway.js /deploy 二次验权
  const { createGateway } = require(path.join(GW, 'gateway.js'));
  const gw = createGateway({ targetDir: ISO, publicKeyPem: pair.publicKey, token: GW_TOKEN, audit });
  const gwRes = { code: null, body: null, writeHead(c) { this.code = c; }, end(b) { this.body = b; } };
  await gw.handle({ method: 'POST', url: '/deploy', signPath: '/api/deploy-gw/deploy', headers: {}, gwToken: GW_TOKEN },
    gwRes, JSON.stringify({ ts: Date.now(), nonce: 'iso-bypass-' + Date.now(), files: [], manifest: { count: 0, digest: 'x' } }));
  let gwParsed = {}; try { gwParsed = JSON.parse(gwRes.body || '{}'); } catch (_) {}
  check('仅旧静态token直打gateway/deploy被拒绝', gwRes.code === 401 && /AUTHORITY|TICKET/.test(String(gwParsed.error || '')), { status: gwRes.code, error: gwParsed.error });

  // 票据重放与延迟任务：过期票据拒绝
  const expired = AUTH.issue({ storePath: STORE, adminKey: ADMIN_KEY, envKey: ADMIN_KEY, operatorId: 'rescue-ai', deviceLabel: 'Delayed-Task', ttlHours: 1, at: '2020-01-01T00:00:00.000Z' });
  const delayed = AUTH.verifyTicket({ storePath: STORE, ticket: expired.ticket, operatorId: 'rescue-ai', taskId: 'rel-rsi-delay001' });
  check('延迟任务/过期票据重放拒绝', expired.ok && !delayed.ok && delayed.code === 'AUTH_EXPIRED', { code: delayed.code });

  // 并发双写：两张都有效的票据同时争抢写权限，真实 freeze 锁互斥（不使用过期票据伪造拒绝）
  const tA2 = AUTH.issue({ storePath: STORE, adminKey: ADMIN_KEY, envKey: ADMIN_KEY, operatorId: 'owner-pc', deviceLabel: 'Kylin-PC-Renewed', ttlHours: 24 });
  const tB2 = AUTH.issue({ storePath: STORE, adminKey: ADMIN_KEY, envKey: ADMIN_KEY, operatorId: 'rescue-ai', deviceLabel: 'AI-Box-Renewed', ttlHours: 24 });
  const preA = AUTH.verifyTicket({ storePath: STORE, ticket: tA2.ticket, operatorId: 'owner-pc', taskId: 'rel-opc-task001' });
  const preB = AUTH.verifyTicket({ storePath: STORE, ticket: tB2.ticket, operatorId: 'rescue-ai', taskId: 'rel-rsi-task001' });
  check('并发双写前置: 两张票据单独验权均有效', tA2.ok && tB2.ok && preA.ok && preB.ok,
    { a: preA.code || 'OK', b: preB.code || 'OK' });
  const freezePath = path.join(TX, 'freeze.flag');
  fs.writeFileSync(freezePath, JSON.stringify({ active: false, owner: '' }) + '\n');
  // 真实部署写入口：独立 guardian /action?action=freeze，停写锁 owner 由补丁绑定到执行者 taskId，
  // 用两个独立 OS 进程、两张有效票据经真实 HTTP 同时争抢（禁止串行/进程内 Promise 模拟）。
  const GPORT = 14319;
  const gchild = spawn(process.execPath, [path.join(GW, 'guardian.js')], {
    env: Object.assign({}, process.env, {
      FAYO_GUARDIAN_PORT: String(GPORT), FAYO_GUARDIAN_HOST: '127.0.0.1',
      FAYO_GUARDIAN_WATCHDOG: '0', FAYO_PRIVATE_DIR: PRIV,
      FAYO_GUARDIAN_TOKEN: GUARD_TOKEN, FAYO_AUTHORITY_STORE: STORE, FAYO_ADMIN_KEY: '', FAYO_OWNER_SEAL: '',
    }),
    stdio: 'ignore',
  });
  try {
    const gh = await waitHealth(GPORT);
    check('并发争抢 guardian 独立启动(真实HTTP写入口)', gh);
    const racer = path.join(ISO, 'write-slot-racer.cjs');
    fs.writeFileSync(racer, `'use strict';
const http = require('http');
const fs = require('fs');
const [port, token, ticket, operatorId, taskId, barrier, resultFile] = process.argv.slice(2);
function emit(obj) { fs.writeFileSync(resultFile, JSON.stringify(obj)); }
function post() {
  const body = JSON.stringify({ confirm: true, active: true, operatorTicket: ticket, operatorId: operatorId, taskId: taskId });
  const req = http.request({ host: '127.0.0.1', port: Number(port), method: 'POST',
    path: '/action?action=freeze&token=' + encodeURIComponent(token),
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, res => {
    let d = ''; res.on('data', c => d += c);
    res.on('end', () => { let p = null; try { p = JSON.parse(d); } catch (e) {} emit({ httpStatus: res.statusCode, body: p }); process.exit(0); });
  });
  req.on('error', e => { emit({ error: String(e && e.message || e) }); process.exit(3); });
  req.end(body);
}
const t0 = Date.now();
(function poll() {
  if (fs.existsSync(barrier)) return post();
  if (Date.now() - t0 > 8000) { emit({ error: 'BARRIER_TIMEOUT' }); process.exit(2); }
  setTimeout(poll, 1);
})();
`);
    const barrier = path.join(ISO, 'race-barrier.flag');
    const resA = path.join(ISO, 'race-a.json'), resB = path.join(ISO, 'race-b.json');
    const taskA = 'rel-opc-task001', taskB = 'rel-rsi-task001';
    const racerA = spawn(process.execPath, [racer, String(GPORT), GUARD_TOKEN, tA2.ticket, 'owner-pc', taskA, barrier, resA], { stdio: 'ignore' });
    const racerB = spawn(process.execPath, [racer, String(GPORT), GUARD_TOKEN, tB2.ticket, 'rescue-ai', taskB, barrier, resB], { stdio: 'ignore' });
    await new Promise(r => setTimeout(r, 250));
    fs.writeFileSync(barrier, 'go\n');
    await Promise.all([
      new Promise(r => racerA.on('exit', r)),
      new Promise(r => racerB.on('exit', r)),
    ]);
    let rA, rB;
    try { rA = JSON.parse(fs.readFileSync(resA, 'utf8')); } catch (e) { rA = { error: 'NO_RESULT' }; }
    try { rB = JSON.parse(fs.readFileSync(resB, 'utf8')); } catch (e) { rB = { error: 'NO_RESULT' }; }
    const finalFreeze = JSON.parse(fs.readFileSync(freezePath, 'utf8'));
    const isWin = (r, task) => !!(r.body && r.body.ok === true && r.body.owner === 'release:' + task);
    const isLose = (r) => {
      const err = String((r.body && r.body.error) || '');
      if (r.httpStatus === 401 && err.includes('FREEZE_OWNER_MISMATCH')) return true;
      if (r.httpStatus === 200 && r.body && r.body.ok === false && err.includes('冻结所有权已变化')) return true;
      return false;
    };
    const winA = isWin(rA, taskA), winB = isWin(rB, taskB);
    const loseA = isLose(rA), loseB = isLose(rB);
    const winnerOwner = winA ? 'release:' + taskA : (winB ? 'release:' + taskB : null);
    check('并发双写(两独立进程真实部署写入口争抢、恰一方获写锁、另一方被拒、最终owner=胜出方)',
      (winA ? 1 : 0) + (winB ? 1 : 0) === 1 && (loseA ? 1 : 0) + (loseB ? 1 : 0) === 1 &&
      finalFreeze.active === true && finalFreeze.owner === winnerOwner,
      { racerA: rA, racerB: rB, finalFreeze });
  } finally {
    gchild.kill('SIGTERM');
  }
  fs.writeFileSync(freezePath, JSON.stringify({ active: false, owner: '' }) + '\n');

  // 进程重启后持久化台账与撤销墓碑仍生效
  const PORT2 = 14318;
  const child2 = spawn(process.execPath, [path.join(GW, 'guardian.js')], {
    env: Object.assign({}, process.env, {
      FAYO_GUARDIAN_PORT: String(PORT2), FAYO_GUARDIAN_HOST: '127.0.0.1',
      FAYO_GUARDIAN_WATCHDOG: '0', FAYO_PRIVATE_DIR: PRIV,
      FAYO_GUARDIAN_TOKEN: GUARD_TOKEN, FAYO_AUTHORITY_STORE: STORE, FAYO_ADMIN_KEY: '', FAYO_OWNER_SEAL: '',
    }),
    stdio: 'ignore',
  });
  try {
    const h2 = await waitHealth(PORT2);
    check('进程重启后独立启动', h2);
    if (h2) {
      const pOk = await httpPost(PORT2, '/action?action=status', { operatorTicket: tA2.ticket, operatorId: 'owner-pc', taskId: 'rel-opc-task001' }, GUARD_TOKEN);
      const pDeny = await httpPost(PORT2, '/action?action=status', { operatorTicket: tA.ticket, operatorId: 'owner-pc', taskId: 'rel-opc-task001' }, GUARD_TOKEN);
      check('重启后有效票据放行/撤销票据仍拒绝', pOk.httpStatus === 200 && pDeny.httpStatus === 401, { ok: pOk.httpStatus, deny: pDeny.httpStatus });
    }
  } finally { child2.kill('SIGTERM'); }

  // 旧备份恢复不导致权限复活：撤销 tB 后用旧台账覆盖，独立撤销墓碑必须继续拒绝
  const oldStoreCopy = fs.readFileSync(STORE, 'utf8');
  const revB = AUTH.revoke({ storePath: STORE, adminKey: ADMIN_KEY, envKey: ADMIN_KEY, id: tB.id });
  fs.writeFileSync(STORE, oldStoreCopy, { mode: 0o600 });
  const resurrect = AUTH.verifyTicket({ storePath: STORE, ticket: tB.ticket, operatorId: 'rescue-ai', taskId: 'rel-rsi-task001' });
  check('旧备份恢复不导致已撤销权限复活', revB.ok && !resurrect.ok && resurrect.code === 'AUTH_REVOKED_BY_TOMBSTONE', { code: resurrect.code });

  // 审计链连续 + actor 区分
  const chain = audit.verifyChain();
  const actors = new Set(fs.readFileSync(AUDIT_LOG, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l).actor; } catch { return ''; } }));
  check('HMAC审计链连续', chain.ok && chain.count > 0, { count: chain.count });
  check('审计actor按执行者区分', actors.size >= 3 && [...actors].some(a => a.includes('@rescue-ai')) && [...actors].some(a => a.includes('@owner-pc')) && !actors.has('mcp'), { actors: [...actors] });

  // 所有者独立恢复：原云端全失效/台账丢失时重建并签发新设备
  const res = AUTH.ownerRecovery({ storePath: STORE, adminKey: ADMIN_KEY, envKey: ADMIN_KEY,
    operatorId: 'owner-rescue', taskPrefix: 'rel-own', deviceLabel: 'Owner-Backup-PC', ttlHours: 24 });
  const oldDeny = AUTH.verifyTicket({ storePath: STORE, ticket: tB.ticket, operatorId: 'rescue-ai', taskId: 'rel-rsi-task001' });
  const newOk = AUTH.verifyTicket({ storePath: STORE, ticket: res.ticket, operatorId: 'owner-rescue', taskId: 'rel-own-001' });
  check('所有者独立恢复(旧票据全失效+新设备可用)', res.ok && !oldDeny.ok && newOk.ok, { revokedPrevious: res.previousRevoked });
  check('恢复后审计链仍连续', audit.verifyChain().ok);

  const evidence = {
    generatedAt: new Date().toISOString(),
    scope: '持久卷隔离目录真实网关源码打补丁并运行；现网未改动；不依赖 /tmp 或会话 artifact',
    isoDir: '<isolated-and-removed>',
    summary: { total: cases.length, passed: cases.filter(c => c.ok).length, failed: cases.filter(c => !c.ok).length },
    cases,
    auditChain: chain,
    actors: [...actors],
  };
  fs.writeFileSync('/workspace/FAYO-独立授权网关接入隔离测试证据-20261225.json', JSON.stringify(evidence, null, 2) + '\n');
  // 清理隔离目录
  fs.rmSync(ISO, { recursive: true, force: true });
  const failed = cases.filter(c => !c.ok);
  console.log('\nSUMMARY ' + JSON.stringify(evidence.summary));
  if (failed.length) process.exitCode = 1;
}

main().catch(e => { console.error('隔离测试异常：', e); process.exitCode = 1; });
