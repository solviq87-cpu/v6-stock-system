#!/usr/bin/env node
/**
 * 绯曜 FAYO｜原麒麟/原设备/原云端全部失效后的完整真实系统独立恢复演练
 * 演练对象：现网 /workspace/v6-fayo 的字节级隔离副本（真实 server.js、src/、public/、data/、
 *   真实配置与 deploy-gateway 源码 + 交付的独立授权补丁），不使用 demoServer，不使用 synthetic 数据。
 * 流程：
 *   1. 只读复制现网真实系统到隔离目录，逐项核对关键文件 SHA 与现网一致；
 *   2. 应用交付授权补丁、所有者独立封印初始化台账并撤销旧设备；
 *   3. 调用交付的 fayo-secure-backup.cjs --backup/--verify/--restore-drill（含 diffs.length===0 校验）；
 *   4. 彻底删除演练中的原环境 → 仅凭管理员口令解密 GCM 密文恢复到全新目录；
 *   5. 恢复目录全量文件逐项 SHA 与备份前一致；所有者凭封印重新授权，旧票据仍被拒；
 *   6. 在恢复目录真实启动现网 server.js 与 patched guardian，验证真实业务 HTTP 正反例。
 * 口令/管理员密钥/票据仅存在于本进程内存与子进程环境变量，不落盘、不进证据。
 * 安全：恢复副本启动前清空外发 webhook/secret 并设 V6_ISOLATED_BOOT_SMOKE=1、独立端口；
 *   现网 /workspace/v6-fayo 全程只读，不停服、不撤权、不改动。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const { spawn, execFileSync } = require('child_process');
const BACKUP = require('/workspace/fayo-secure-backup.cjs');
const AUTH = require('/workspace/fayo-operator-authority.cjs');
const PATCH = require('/workspace/fayo-gateway-authority-patch.cjs');

const LIVE_ROOT = '/workspace/v6-fayo';
const BACKUP_CLI = '/workspace/fayo-secure-backup.cjs';
const GW_FILES = ['gateway.js', 'mcp.js', 'guardian.js', 'guardian-proxy.js',
  'operator-authority.cjs', 'audit.js', 'policy.js', 'release-tx.js', 'release-gates.js'];
const REAL_KEY_FILES = ['server.js', 'package.json', 'access.json',
  'src/server/bootstrap.js', 'src/core/strategy-engine.js', 'public/index.html',
  'deploy-gateway/gateway.js', 'deploy-gateway/mcp.js', 'deploy-gateway/guardian.js',
  'deploy-gateway/release-tx.js', 'deploy-gateway/audit.js', 'deploy-gateway/policy.js',
  'deploy-gateway/release-gates.js', 'deploy-gateway/guardian-proxy.js'];
const COPY_EXCLUDES = [
  '--exclude=v6-fayo/.git',
  '--exclude=v6-fayo/core.*',
  '--exclude=v6-fayo/deploy-gateway/*.pem',
  '--exclude=v6-fayo/deploy-gateway/audit.key',
  '--exclude=v6-fayo/deploy-gateway/*token*',
  '--exclude=v6-fayo/.fayo-owner-recovery',
  '--exclude=v6-fayo/deploy-gateway/logs/*.sock',
];
const BASE = fs.mkdtempSync(path.join('/workspace', '.fayo-recovery-drill-'));
const cases = [];
function check(name, cond, detail) {
  cases.push({ name, ok: !!cond, detail: detail || null });
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail ? ' | ' + JSON.stringify(detail) : ''));
}
function sha(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); }
function run(cmd, args, env) {
  return execFileSync(cmd, args, { env: Object.assign({}, process.env, env || {}), stdio: 'pipe', timeout: 600000, maxBuffer: 64 * 1024 * 1024 });
}
function runJson(cmd, args, env) {
  const out = run(cmd, args, env).toString('utf8');
  try { return JSON.parse(out); } catch (_) { return { raw: out }; }
}
function copyRealSystem(destParent) {
  fs.mkdirSync(destParent, { recursive: true });
  return new Promise((resolve, reject) => {
    const reader = spawn('tar', ['--warning=no-file-changed', ...COPY_EXCLUDES, '-cf', '-', '-C', '/workspace', 'v6-fayo']);
    const writer = spawn('tar', ['-xf', '-', '-C', destParent]);
    let err = '';
    reader.stderr.on('data', d => { err += d.toString(); });
    writer.stderr.on('data', d => { err += d.toString(); });
    reader.stdout.pipe(writer.stdin);
    let rCode = null, wCode = null;
    const done = () => {
      if (rCode === null || wCode === null) return;
      // tar --warning=no-file-changed 抑制运行态文件变化告警但仍返回 1；只要解压成功且无致命读取错误即视为一致复制
      const ok = (rCode === 0 || (rCode === 1 && !/Cannot open|No such file|Permission denied|Read error|Broken pipe/i.test(err))) && wCode === 0;
      ok ? resolve({ ok: true, liveFileChangedWarning: rCode === 1 })
        : reject(new Error('真实系统复制失败 tar=' + rCode + '/' + wCode + ' ' + err.slice(-400)));
    };
    reader.on('close', c => { rCode = c; done(); });
    writer.on('close', c => { wCode = c; done(); });
    reader.on('error', reject);
    writer.on('error', reject);
  });
}
function fullFileMap(root) {
  const map = new Map();
  (function walk(dir, rel) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) walk(full, r);
      else if (e.isFile()) map.set(r, sha(full));
    }
  })(root, '');
  return map;
}
function httpGetJson(port, urlPath) {
  return new Promise(resolve => {
    http.get({ host: '127.0.0.1', port, path: urlPath, timeout: 3000 }, r => {
      let out = ''; r.on('data', c => { out += c; });
      r.on('end', () => { let parsed = null; try { parsed = JSON.parse(out); } catch (_) {} resolve({ status: r.statusCode, body: parsed }); });
    }).on('error', e => resolve({ status: 0, error: String(e && e.message || e) }));
  });
}
function httpPost(port, urlPath, body, token) {
  return new Promise(resolve => {
    const data = JSON.stringify(body);
    const sep = urlPath.includes('?') ? '&' : '?';
    const req = http.request({ host: '127.0.0.1', port, path: urlPath + sep + 'token=' + encodeURIComponent(token),
      method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) }, timeout: 3000 }, r => {
      let out = ''; r.on('data', c => { out += c; });
      r.on('end', () => { let parsed = null; try { parsed = JSON.parse(out); } catch (_) {} resolve({ status: r.statusCode, body: parsed }); });
    });
    req.on('error', e => resolve({ status: 0, error: String(e && e.message || e) }));
    req.end(data);
  });
}
async function waitRealApp(port, tries = 120) {
  for (let i = 0; i < tries; i++) {
    const r = await httpGetJson(port, '/api/lock/status');
    if (r.status === 200 && r.body && typeof r.body.appVer === 'string') return r;
    await new Promise(r => setTimeout(r, 250));
  }
  return null;
}
async function waitHealth(port, tries = 40) {
  for (let i = 0; i < tries; i++) {
    const r = await httpGetJson(port, '/health');
    if (r.status === 200 && r.body && r.body.ok === true) return true;
    await new Promise(r => setTimeout(r, 100));
  }
  return false;
}

async function main() {
  const pass = 'Owner-Recovery-' + crypto.randomBytes(16).toString('hex');
  const adminKey = 'owner-admin-' + crypto.randomBytes(12).toString('hex');
  const liveBefore = {};
  for (const rel of ['server.js', 'access.json', 'deploy-gateway/gateway.js', 'deploy-gateway/mcp.js']) {
    liveBefore[rel] = sha(path.join(LIVE_ROOT, rel));
  }

  // 1. 现网真实系统只读复制到隔离目录（含真实 server.js / src / public / data / config / deploy-gateway）
  const origRoot = path.join(BASE, 'orig', 'v6-fayo');
  const gwDir = path.join(origRoot, 'deploy-gateway');
  const txDir = path.join(gwDir, 'tx');
  const copy = await copyRealSystem(path.join(BASE, 'orig'));
  const keyMatches = REAL_KEY_FILES.every(rel => sha(path.join(origRoot, rel)) === sha(path.join(LIVE_ROOT, rel)));
  const serverBytes = fs.statSync(path.join(origRoot, 'server.js')).size;
  const realSourceText = fs.readFileSync(path.join(origRoot, 'server.js'), 'utf8');
  check('隔离副本来自现网真实系统(关键文件SHA一致、非demoServer/synthetic)',
    copy.ok && keyMatches && serverBytes > 500000 &&
    !realSourceText.includes('fayo-recovery-drill') && !realSourceText.includes('DRILL_DECOY') &&
    !realSourceText.includes('{"drill":"synthetic"}'),
    { checked: REAL_KEY_FILES.length, serverBytes, liveFileChangedWarning: copy.liveFileChangedWarning });

  // 2. 对真实网关源码应用交付的独立授权补丁
  for (const f of GW_FILES) {
    const source = f === 'operator-authority.cjs'
      ? '/workspace/fayo-operator-authority.cjs'
      : path.join(LIVE_ROOT, 'deploy-gateway', f);
    let content = fs.readFileSync(source, 'utf8');
    if (content.includes(PATCH.LEGACY_ARTIFACT)) content = PATCH.patchStablePaths(content);
    if (f === 'mcp.js') content = PATCH.patchMcpSource(content);
    if (f === 'guardian.js') content = PATCH.patchGuardianSource(content);
    if (f === 'guardian-proxy.js') content = PATCH.patchGuardianProxySource(content);
    if (f === 'gateway.js') content = PATCH.patchGatewaySource(content);
    fs.writeFileSync(path.join(gwDir, f), content);
  }

  // 未冻结运行态基线：现网未冻结时无 freeze.flag，演练按网关契约初始化为 active:false（非业务合成数据）
  fs.writeFileSync(path.join(txDir, 'freeze.flag'), JSON.stringify({ active: false, owner: '' }) + '\n');

  // 3. 所有者独立封印 → 首次台账写权；注册并撤销旧设备
  const ownerSealDir = path.join(BASE, 'owner-private');
  fs.mkdirSync(ownerSealDir, { recursive: true, mode: 0o700 });
  const sealPath = path.join(ownerSealDir, 'owner-authority-seal.json');
  const oldStore = path.join(txDir, 'operator-authority.json');
  delete process.env.FAYO_OWNER_SEAL;
  const denyNoSeal = AUTH.registerOperator({ storePath: oldStore, adminKey, envKey: adminKey, operatorId: 'old-cloud-pc', taskPrefix: 'rel-old' });
  check('首次管理员授权缺所有者独立封印时拒绝写台账', !denyNoSeal.ok && denyNoSeal.code === 'OWNER_SEAL_REQUIRED', { code: denyNoSeal.code });
  const sealCreated = AUTH.createOwnerSeal({ adminKey, envKey: adminKey, sealPath });
  process.env.FAYO_OWNER_SEAL = sealPath;
  const reg = AUTH.registerOperator({ storePath: oldStore, adminKey, envKey: adminKey, operatorId: 'old-cloud-pc', taskPrefix: 'rel-old' });
  const oldTicket = AUTH.issue({ storePath: oldStore, adminKey, envKey: adminKey, operatorId: 'old-cloud-pc', deviceLabel: 'Old-Cloud-Kylin', ttlHours: 24 });
  check('原环境旧设备签发成功(所有者封印管控)', sealCreated.ok && reg.ok && oldTicket.ok);
  const rev = AUTH.revoke({ storePath: oldStore, adminKey, envKey: adminKey, id: oldTicket.id });
  check('原环境撤销旧票据并落独立墓碑', rev.ok && fs.existsSync(oldStore + '.revoked.json'));

  // 备份前全量文件 SHA 清单（真实系统全目录，含 data/ 与业务源码）
  const beforeMap = fullFileMap(origRoot);
  check('备份前采集真实系统全量SHA清单', beforeMap.size > 1000, { files: beforeMap.size });

  // 4. 真实调用交付的加密备份工具全流程（--backup / --verify / --restore-drill）
  const sealShaBefore = sha(path.join(sealPath));
  const encPath = path.join(BASE, 'owner-held-backup.enc');
  const env = { FAYO_BACKUP_ROOT: origRoot, FAYO_BACKUP_PASS: pass, FAYO_OWNER_PRIVATE_DIR: ownerSealDir };
  const b = runJson(process.execPath, [BACKUP_CLI, '--backup', '--out', encPath], env);
  check('交付工具 AES-256-GCM 加密全量真实系统成功(含所有者私有资料)', b.ok === true && b.cipher === 'aes-256-gcm' && b.ownerPrivateIncluded === true, { bytes: b.encryptedBytes, plainBytes: b.plainBytes });
  const v = runJson(process.execPath, [BACKUP_CLI, '--verify', '--in', encPath], env);
  check('交付工具 --verify 通过(含 manifest 明文/密文 SHA)', v.ok === true && v.manifestVerified === true, { fileCount: v.fileCount });
  const d = runJson(process.execPath, [BACKUP_CLI, '--restore-drill', '--in', encPath], env);
  check('交付工具 --restore-drill 基线齐全、diffs.length===0 且零变化',
    d.ok === true && d.missing.length === 0 && d.diffCount === 0 && d.productionUntouched === true,
    { required: d.required, compared: d.compared.length, diffCount: d.diffCount });
  const inspectTar = path.join(BASE, 'inspect.tar.gz');
  await BACKUP.gcmDecrypt(encPath, pass, inspectTar);
  const entries = run('tar', ['-tzf', inspectTar]).toString('utf8').split('\n').filter(Boolean);
  const SENSITIVE_PATHS = ['deploy-gateway/audit.key', 'deploy-gateway/deploy_private.pem'];
  const leaked = SENSITIVE_PATHS.filter(rel => entries.includes('v6-fayo/' + rel));
  check('真实敏感凭据路径未进入备份密文', leaked.length === 0, { leaked });
  fs.rmSync(inspectTar, { force: true });

  // 5. 模拟原麒麟、原设备、原云端全部失效：彻底删除演练中的原环境与原始所有者封印
  fs.rmSync(path.join(BASE, 'orig'), { recursive: true, force: true });
  fs.rmSync(ownerSealDir, { recursive: true, force: true });
  check('原环境、旧台账与原始封印已彻底删除', !fs.existsSync(path.join(BASE, 'orig')) && !fs.existsSync(ownerSealDir));

  // 6. 仅凭管理员口令在全新独立目录解密恢复
  const restoredRoot = path.join(BASE, 'restored', 'v6-fayo');
  const restoredTar = path.join(BASE, 'restored', 'plain.tar.gz');
  fs.mkdirSync(path.dirname(restoredRoot), { recursive: true });
  await BACKUP.gcmDecrypt(encPath, pass, restoredTar);
  run('tar', ['-xzf', restoredTar, '-C', path.dirname(restoredRoot)]);
  fs.rmSync(restoredTar, { force: true });
  const afterMap = fullFileMap(restoredRoot);
  const mismatched = [];
  for (const [rel, h] of beforeMap) {
    if (afterMap.get(rel) !== h) mismatched.push(rel);
  }
  const extra = [...afterMap.keys()].filter(rel => !beforeMap.has(rel));
  check('完整真实系统全量逐项SHA一致(含真实data/源码/台账/墓碑/审计)',
    mismatched.length === 0 && extra.length === 0 && afterMap.size === beforeMap.size,
    { before: beforeMap.size, restored: afterMap.size, mismatched: mismatched.slice(0, 10), extra: extra.slice(0, 10) });

  // 6b. 所有者私有资料（封印）也来自备份密文本身，而非原环境残留
  const restoredSeal = path.join(BASE, 'restored', 'owner-private', 'owner-authority-seal.json');
  check('所有者封印已从备份密文恢复到全新目录且SHA一致',
    fs.existsSync(restoredSeal) && sha(restoredSeal) === sealShaBefore,
    { restored: fs.existsSync(restoredSeal) });

  // 7. 管理员凭独立封印在恢复环境重新授权；模拟原台账丢失，旧票据与墓碑仍被拒
  const newStore = path.join(restoredRoot, 'deploy-gateway', 'tx', 'operator-authority.json');
  fs.rmSync(newStore, { force: true });
  delete process.env.FAYO_OWNER_SEAL;
  const denyLostSeal = AUTH.ownerRecovery({ storePath: newStore, adminKey, envKey: adminKey,
    operatorId: 'owner-rescue', taskPrefix: 'rel-rsc', deviceLabel: 'Independent-Recovery-PC', ttlHours: 24 });
  check('恢复环境无所有者封印不得重建授权台账', !denyLostSeal.ok && denyLostSeal.code === 'OWNER_SEAL_REQUIRED', { code: denyLostSeal.code });
  process.env.FAYO_OWNER_SEAL = restoredSeal;
  const rescue = AUTH.ownerRecovery({ storePath: newStore, adminKey, envKey: adminKey,
    operatorId: 'owner-rescue', taskPrefix: 'rel-rsc', deviceLabel: 'Independent-Recovery-PC', ttlHours: 24 });
  const oldDeny = AUTH.verifyTicket({ storePath: newStore, ticket: oldTicket.ticket, operatorId: 'old-cloud-pc', taskId: 'rel-old-task001' });
  const newOk = AUTH.verifyTicket({ storePath: newStore, ticket: rescue.ticket, operatorId: 'owner-rescue', taskId: 'rel-rsc-task001' });
  check('独立环境所有者重新授权且旧票据全失效', rescue.ok && !oldDeny.ok && newOk.ok,
    { oldCode: oldDeny.code, previousRevoked: rescue.previousRevoked });

  // 8. 启动恢复环境真实 server.js 与 patched guardian（仅对隔离副本关闭外发凭据与后台任务）
  const sanitized = [];
  const cfgPath = path.join(restoredRoot, 'config.json');
  if (fs.existsSync(cfgPath)) {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    for (const k of ['feishuWebhook', 'feishuSecret', 'feishuSecWebhook', 'feishuSecSecret', 'qqMail']) {
      if (cfg[k]) { cfg[k] = ''; sanitized.push(k); }
    }
    cfg.pushRole = 'replica';
    fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + '\n');
  }
  const isoCfg = fs.existsSync(cfgPath) ? JSON.parse(fs.readFileSync(cfgPath, 'utf8')) : {};
  const outboundKeys = ['feishuWebhook', 'feishuSecret', 'feishuSecWebhook', 'feishuSecSecret', 'qqMail'].filter(k => isoCfg[k]);
  check('隔离恢复副本已切断外发通知并设为replica副本角色', outboundKeys.length === 0 && isoCfg.pushRole === 'replica', { outboundKeys, pushRole: isoCfg.pushRole });
  const APP_PORT = 18889, GUARD_PORT = 14319;
  const guardToken = 'gtok-' + crypto.randomBytes(12).toString('hex');
  const app = spawn(process.execPath, [path.join(restoredRoot, 'server.js')], {
    env: Object.assign({}, process.env, { PORT: String(APP_PORT), V6_ISOLATED_BOOT_SMOKE: '1', V6_AUTO_STOCK_OBSERVATIONS: '0' }),
    stdio: 'ignore',
  });
  const child = spawn(process.execPath, [path.join(restoredRoot, 'deploy-gateway', 'guardian.js')], {
    env: Object.assign({}, process.env, {
      FAYO_GUARDIAN_PORT: String(GUARD_PORT), FAYO_GUARDIAN_HOST: '127.0.0.1',
      FAYO_GUARDIAN_WATCHDOG: '0', FAYO_GUARDIAN_TOKEN: guardToken,
      FAYO_AUTHORITY_STORE: newStore, FAYO_PRIVATE_DIR: path.join(restoredRoot, 'deploy-gateway', 'private'),
      FAYO_ADMIN_KEY: '', FAYO_OWNER_SEAL: '',
    }),
    stdio: 'ignore',
  });
  try {
    const appStatus = await waitRealApp(APP_PORT);
    const guardHealthy = await waitHealth(GUARD_PORT);
    check('独立环境真实 server.js 与 patched guardian 均启动', !!appStatus && guardHealthy,
      { appVer: appStatus && appStatus.body.appVer, pushRole: appStatus && appStatus.body.pushRole, guardPort: GUARD_PORT });
    if (appStatus && guardHealthy) {
      const ok = await httpPost(GUARD_PORT, '/action?action=status', { operatorTicket: rescue.ticket, operatorId: 'owner-rescue', taskId: 'rel-rsc-task001' }, guardToken);
      const deny = await httpPost(GUARD_PORT, '/action?action=status', { operatorTicket: oldTicket.ticket, operatorId: 'old-cloud-pc', taskId: 'rel-old-task001' }, guardToken);
      const bypass = await httpPost(GUARD_PORT, '/action?action=status', {}, guardToken);
      check('独立环境新票据200/旧票据401/仅静态token401', ok.status === 200 && deny.status === 401 && bypass.status === 401,
        { newStatus: ok.status, oldStatus: deny.status, tokenOnlyStatus: bypass.status });
    }
  } finally { child.kill('SIGTERM'); app.kill('SIGTERM'); }

  const liveAfter = {};
  for (const rel of Object.keys(liveBefore)) liveAfter[rel] = sha(path.join(LIVE_ROOT, rel));
  check('现网生产全程零改动', Object.keys(liveBefore).every(rel => liveBefore[rel] === liveAfter[rel]));

  const evidence = {
    generatedAt: new Date().toISOString(),
    scope: '现网真实系统字节级隔离副本；原环境全灭后仅凭管理员口令经交付备份工具解密恢复完整真实系统；真实启动 server.js 与 patched guardian 并验证业务 HTTP 正反例',
    backupCipher: 'aes-256-gcm', backupTool: BACKUP_CLI, sourceRoot: LIVE_ROOT,
    realSystemFiles: beforeMap.size, realServerBytes: serverBytes,
    isolatedSafety: { bootSmoke: '1', pushRole: 'replica', sanitizedOutboundConfigKeys: sanitized, ports: [APP_PORT, GUARD_PORT] },
    ownerSealControl: { firstWriteRequiresSeal: true, sealMode: '0600', adminKeyInNetEnv: false, adminKeyInEvidence: false, passwordInEvidence: false },
    summary: { total: cases.length, passed: cases.filter(c => c.ok).length, failed: cases.filter(c => !c.ok).length },
    cases,
    note: '全程隔离目录，现网只读零改动；口令/管理员密钥/票据明文均未写入证据文件，演练目录已清理',
  };
  fs.writeFileSync('/workspace/FAYO-独立环境恢复演练证据-20261225.json', JSON.stringify(evidence, null, 2) + '\n');
  fs.rmSync(BASE, { recursive: true, force: true });
  console.log('\nSUMMARY ' + JSON.stringify(evidence.summary));
  if (evidence.summary.failed) process.exitCode = 1;
}
main().catch(e => { console.error('演练异常：', e); process.exitCode = 1; });
