'use strict';
/**
 * 路线A正式门禁修复 · 内置真实停写探针专项回归
 * 全部在隔离目录运行：不碰生产两文件、不占生产3000、不发通知、不交易。
 * 需要：修复后 release-tx.js(BASE/fixed/) + 网关依赖 policy/sessions/mcp(GATEWAY_DEPS_DIR)。
 * 聚焦本次新增能力（内置实测探针），不重复此前20项路线A回归。
 * 关键：不注入外部 writerQuiescence（模拟现网），用真实子进程+真实端口监听构造正反夹具。
 */
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { execFileSync, spawn } = require('node:child_process');
const BASE = process.env.GATE_FIX_DIR || path.resolve(__dirname, '.ci-work');
const GW = path.join(BASE, 'gw');
const SPACE = path.join(BASE, 'space');
const TARGET = path.join(SPACE, 'v6-fayo');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const sha1 = b => crypto.createHash('sha1').update(b).digest('hex');
const ensure = p => fs.mkdirSync(p, { recursive: true });
const write = (p, v) => { ensure(path.dirname(p)); fs.writeFileSync(p, typeof v === 'string' ? v : JSON.stringify(v)); };
const read = p => fs.readFileSync(p);
const results = [];
function check(name, cond, detail) {
  results.push({ name, pass: !!cond, detail: detail || null });
  console.log((cond ? 'PASS' : 'FAIL') + ' | ' + name + (detail ? ' | ' + JSON.stringify(detail) : ''));
}
function reset(d) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) {} ensure(d); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

// 高位隔离端口，绝不用生产3000
const PROBE_PORT = 39000 + Math.floor(Math.random() * 800);

(async () => {
try {
  // ---------- 0) 隔离网关：修复后引擎 + 真实依赖 ----------
  reset(GW);
  fs.copyFileSync(path.join(BASE, 'fixed', 'release-tx.js'), path.join(GW, 'release-tx.js'));
  for (const f of ['policy.js', 'sessions.js', 'mcp.js'])
    fs.copyFileSync(path.join(process.env.GATEWAY_DEPS_DIR || path.join(BASE, 'deps'), f), path.join(GW, f));
  check('隔离引擎=修复产物 SHA fbdc28a9',
    sha(read(path.join(GW, 'release-tx.js'))) === 'fbdc28a94dee100303edf1464736fe5405d0f33f34b92ff3a14ec423eaa4cf3c');

  // ---------- 1) 隔离业务根 ----------
  reset(SPACE); ensure(TARGET);
  const serverSrc = "'use strict';\n// api/deploy-gw 网关挂载标记\nconst http=require('http');\nhttp.createServer((q,s)=>s.end('ok')).listen(Number(process.env.WB_PROBE_PORT),'127.0.0.1');\nsetInterval(()=>{},1000);\n";
  write(path.join(TARGET, 'server.js'), serverSrc);
  const BASELINE_STATIC = ['config.json', 'access.json', 'paper.json', 'review.json', 'learn_history.json', 'sentinel_log.json'];
  const BASELINE_ROLLING = ['learnall.json', 'pushlog.json', 'durable/pushlog.json'];
  for (const f of BASELINE_STATIC) write(path.join(TARGET, f), { id: 1, v: 'static-' + f });
  for (const f of BASELINE_ROLLING) write(path.join(TARGET, f), [{ id: 1 }]);
  write(path.join(TARGET, 'package.json'), { name: 'gate-fix-iso' });

  // ---------- 2) 真实备份 tar ----------
  const BK = 'v6-fayo-backup-gatefix-test.tar.gz';
  const stage = path.join(BASE, 'bkstage'); reset(stage); ensure(path.join(stage, 'v6-fayo'));
  fs.copyFileSync(path.join(TARGET, 'server.js'), path.join(stage, 'v6-fayo', 'server.js'));
  execFileSync('tar', ['-czf', path.join(SPACE, BK), '-C', stage, 'v6-fayo'], { stdio: 'pipe' });
  const backupSha = sha(read(path.join(SPACE, BK)));

  // ---------- 3) 真实会话 ----------
  const sessions = require(path.join(GW, 'sessions.js'));
  const targetSha = sha1(Buffer.from(serverSrc));
  const decls = [{ path: 'server.js', size: Buffer.byteLength(serverSrc), sha256: sha(Buffer.from(serverSrc)) }];
  const { sessionId } = sessions.begin(SPACE, { files: decls, version: 'gatefix', targetSha }, TARGET);
  sessions.chunk(SPACE, { sessionId, path: 'server.js', offset: 0, b64: Buffer.from(serverSrc).toString('base64') });

  // ---------- 4) 加载修复引擎：不注入外部探针（模拟现网从无注入）----------
  const deps = { audit: { append: () => {} }, redact: s => String(s) };
  const tx = require(path.join(GW, 'release-tx.js')).create(TARGET, SPACE, deps);
  check('内置探针已导出', typeof tx.probeWriterQuiescence === 'function');

  // 建立任务+冻结窗口（owner 精确匹配内置探针要求）
  const { task } = tx.newTask({ targetSha, sessionId });
  const tid = task.id;
  const frz = tx.freezeWrite({ active: true, reason: 'release:' + tid, owner: 'release:' + tid });
  check('冻结窗口置位（owner=release:taskId）', frz.ok === true, frz);
  const baseline = tx.baselineFingerprint();
  tx.transition(tid, { baseline });
  const bound = tx.bindBackup({ id: tid, backupName: BK, expectedSha256: backupSha });
  check('专属备份绑定', bound.ok === true, { ok: bound.ok, error: bound.error });
  const plan = await tx.prepareRollbackPlan({ id: tid, sessionId });
  check('回滚计划绑定', plan.ok === true, { ok: plan.ok, error: plan.error });

  // ---------- 5) 场景A：写者进程存活 + 端口监听 → 内置探针 fail-closed ----------
  const child = spawn(process.execPath, ['server.js'], {
    cwd: TARGET, env: Object.assign({}, process.env, { WB_PROBE_PORT: String(PROBE_PORT) }),
    stdio: 'ignore'
  });
  // 等进程起来并监听
  let listening = false;
  for (let i = 0; i < 20; i++) { await sleep(200);
    try { const t = fs.readFileSync('/proc/net/tcp', 'utf8'); if (t.includes(':' + PROBE_PORT.toString(16).toUpperCase().padStart(4,'0')) && new RegExp(':' + PROBE_PORT.toString(16).toUpperCase().padStart(4,'0') + ' [0-9A-F:]+ 0A ').test(t)) { listening = true; break; } } catch (e) {}
  }
  check('夹具：真实子进程已监听隔离端口', listening === true, { port: PROBE_PORT, pid: child.pid });

  const probeA = await tx.probeWriterQuiescence({ taskId: tid, port: PROBE_PORT });
  check('场景A 写者存活时内置探针 fail-closed',
    probeA.ok === false && probeA.allWritersStopped === false,
    { ok: probeA.ok, reason: probeA.reason, writers: probeA.writers, listeners: probeA.listeners });
  check('场景A 探针确实识别到本目录业务写者进程',
    Array.isArray(probeA.writers) && probeA.writers.some(w => w.pid === child.pid),
    { detected: probeA.writers, childPid: child.pid });
  check('场景A 探针确实识别到端口 LISTEN',
    Array.isArray(probeA.listeners) && probeA.listeners.length > 0, { listeners: probeA.listeners });

  // 写前就绪必须因内置拒绝（无外部探针注入，与现网一致）
  const readyA = await tx.prewriteRecoveryReadiness({ taskId: tid, planDigest: plan.planDigest, baseline, acceptancePort: PROBE_PORT });
  check('场景A 写前就绪拒绝（不依赖外部探针也 fail-closed）',
    readyA.ok === false && readyA.error === 'RECOVERY_WRITERS_NOT_STOPPED',
    { ok: readyA.ok, error: readyA.error });

  // ---------- 6) 关键防伪造：外部假探针返回 true 也不能覆盖内置拒绝 ----------
  const depsFake = { audit: { append: () => {} }, redact: s => String(s),
    writerQuiescence: async () => ({ ok: true, allWritersStopped: true, source: 'FAKE' }) };
  const txFake = require(path.join(GW, 'release-tx.js')).create(TARGET, SPACE, depsFake);
  const readyFake = await txFake.prewriteRecoveryReadiness({ taskId: tid, planDigest: plan.planDigest, baseline, acceptancePort: PROBE_PORT });
  check('防伪造：外部假探针报true也无法覆盖内置写者存活拒绝',
    readyFake.ok === false && readyFake.error === 'RECOVERY_WRITERS_NOT_STOPPED',
    { ok: readyFake.ok, error: readyFake.error });

  // ---------- 7) 场景B：真实停写（杀进程+端口释放）→ 内置探针放行 ----------
  child.kill('SIGTERM');
  try { await Promise.race([new Promise(r => child.once('exit', r)), sleep(3000)]); } catch (e) {}
  // 等端口释放
  let released = false;
  for (let i = 0; i < 15; i++) { await sleep(200);
    try { const t = fs.readFileSync('/proc/net/tcp', 'utf8');
      const hex = PROBE_PORT.toString(16).toUpperCase().padStart(4,'0');
      if (!new RegExp(':' + hex + ' [0-9A-F:]+ 0A ').test(t)) { released = true; break; }
    } catch (e) {}
  }
  check('夹具：真实停写后端口释放', released === true, { port: PROBE_PORT });

  const probeB = await tx.probeWriterQuiescence({ taskId: tid, port: PROBE_PORT });
  check('场景B 真实停写后内置探针放行',
    probeB.ok === true && probeB.allWritersStopped === true && probeB.writers.length === 0 && probeB.listeners.length === 0,
    { ok: probeB.ok, probe: probeB.probe, writers: probeB.writers, listeners: probeB.listeners });

  const readyB = await tx.prewriteRecoveryReadiness({ taskId: tid, planDigest: plan.planDigest, baseline, acceptancePort: PROBE_PORT });
  check('场景B 真实停写后写前就绪放行（四项认证齐备）',
    readyB.ok === true && readyB.authoritativeWriterQuiescenceCertified === true &&
    readyB.restorableBackupCertified === true && readyB.baselineCapturedCertified === true &&
    readyB.rollbackPlanBoundCertified === true,
    { ok: readyB.ok, error: readyB.error, flags: [readyB.authoritativeWriterQuiescenceCertified, readyB.restorableBackupCertified, readyB.baselineCapturedCertified, readyB.rollbackPlanBoundCertified] });

  // ---------- 8) 场景C：freeze owner 不匹配 → 拒绝（防绕过）----------
  tx.freezeWrite({ active: false, owner: 'release:' + tid });
  tx.freezeWrite({ active: true, reason: 'release:otherowner', owner: 'release:otherowner' });
  const probeC = await tx.probeWriterQuiescence({ taskId: tid, port: PROBE_PORT });
  check('场景C freeze owner 不匹配时拒绝（防他人窗口冒充）',
    probeC.ok === false && probeC.reason === 'FREEZE_OWNER_MISMATCH', { ok: probeC.ok, reason: probeC.reason });
  tx.freezeWrite({ active: false, owner: 'release:otherowner' });

  // ---------- 汇总 ----------
  const pass = results.filter(r => r.pass).length, fail = results.length - pass;
  const out = { suite: 'gate-fix-builtin-quiescence', ranAt: new Date().toISOString(),
    engineSha: 'fbdc28a94dee100303edf1464736fe5405d0f33f34b92ff3a14ec423eaa4cf3c',
    externalProbeInjected: false, probePort: PROBE_PORT,
    pass, fail, total: results.length, results,
    production3000Touched: false, productionFilesTouched: false };
  write(path.join(BASE, 'regression-gate-result.json'), out);
  console.log('\n=== SUMMARY pass=' + pass + ' fail=' + fail + ' ===');
  process.exit(fail === 0 ? 0 : 1);
} catch (e) {
  console.error('FATAL', e && e.stack || e);
  process.exit(2);
}
})();
