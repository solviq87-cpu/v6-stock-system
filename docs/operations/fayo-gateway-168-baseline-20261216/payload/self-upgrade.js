'use strict';

/**
 * 绯曜 FAYO · 网关受控自升级引擎（v1.6.0）
 *
 * 职责：让 ChatGPT 通过专用 MCP 接口升级部署网关自身程序（含 deploy-gateway 内受保护程序），
 *       全程受控：路径白名单 + 硬保护 + 签名验签 + 版本单调递增 + 分片传输 +
 *       自动备份 + 原子覆盖 + 重启 + 健康检查 + 失败自动回滚 + 独立 Guardian 执行。
 *
 * 安全分层（关键）：
 *   - 业务 MCP 只负责「接收分片 / 验签 / 门禁 / 用服务端私钥签署授权任务落盘」，绝不接触明文私钥返回。
 *   - 真正「原子覆盖 + 重启 + 回滚」由独立 Guardian 进程执行；即使升级 mcp.js 导致业务重启，
 *     Guardian 仍可用公钥验证授权、完成升级或回滚，不依赖业务 MCP。
 *   - 普通业务部署通道 sessions.js 的 HARD_DENY 已禁止 deploy-gateway/，本模块是唯一合法网关自升级通道。
 *
 * 本模块独立加载，加载失败不影响既有工具。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SESSION_PREFIX = '.su-session-';
const SESSION_TTL_MS = 20 * 60 * 1000;
const MAX_CHUNK_BYTES = 768 * 1024;
const MAX_FILE_BYTES = 4 * 1024 * 1024;   // 网关单文件上限（mcp.js ~72KB，足够）
const MAX_FILES = 64;                      // 网关自升级文件数上限（远小于业务包）

// v1.9.0：版本登记与实际运行版本统一——网关现运行 1.6.0（capability_matrix.serverVersion=1.6.0），
// 自升级登记此前停留在 1.5.2 导致漂移。此处对齐到实际运行版本，未来升级目标须 > 1.6.0。
// v1.6.6：状态文件已递增至 1.6.5，但 SUPPORTED_FROM 仍停在 1.6.0，导致 1.6.5 无法发起自升级
// （begin 会因「当前网关版本不在可升级基线内」被拒）。此处补入 1.6.5/1.6.6 基线，解除阻塞。
// v1.6.8：状态文件已递增至 1.6.7，但 SUPPORTED_FROM 仍停在 1.6.6，导致 1.6.7 无法发起自升级
// （begin 会因「当前网关版本不在可升级基线内：1.6.7」被拒）。仅补入 1.6.7 基线解除起点兼容；
// 当前版本仍由 self-upgrade-state.json 真源读取（1.6.7），不伪造、不下调版本。
const CURRENT_VERSION = '1.6.5';
const SUPPORTED_FROM = ['1.6.8', '1.6.7', '1.6.6', '1.6.5', '1.6.0', '1.5.2', '1.5.1', '1.5.0'];

// 允许被自升级改写的网关程序文件白名单（明确列出，禁止通配扩张）
// v1.6.6：新增 dev-fetch.js —— 解除源码获取修复的发布阻塞（两升级入口共用本白名单）。
const ALLOW_FILES = new Set([
  'mcp.js', 'gateway.js', 'sessions.js', 'policy.js', 'gate.js', 'guardian.js',
  'guardian-proxy.js', 'ops-readonly.js', 'ops-extended.js', 'ops-exec.js',
  'release-gates.js', 'release-tx.js', 'dev-package.js', 'feishu-controlled.js',
  'audit.js', 'server-mount.js',
  'dev-fetch.js',
]);

// 硬保护：即使名字落在白名单里，出现这些特征也拒绝（防御性）
const HARD_DENY_RE = [
  /\.pem$/, /\.key$/, /\.p12$/, /\.pfx$/, /token/i, /private/i,
  /mcp-conn/i, /supervisord\.conf$/, /\.bak\./, /\.log$/, /\//,
];

function now() { return new Date().toISOString(); }
function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
function safeName(rel) { return rel.replace(/[\\/]/g, '__'); }

function normalizeFile(rel) {
  if (typeof rel !== 'string' || !rel.length) return { ok: false, reason: '路径为空' };
  const s = rel.replace(/\\/g, '/').replace(/^\.\//, '');
  if (s.startsWith('/') || /^[A-Za-z]:/.test(s) || s.includes('\0')) return { ok: false, reason: '非法路径：' + rel };
  if (s.split('/').some(p => p === '..' || p === '.')) return { ok: false, reason: '路径穿越：' + rel };
  if (!ALLOW_FILES.has(s)) return { ok: false, reason: '不在网关自升级白名单：' + rel };
  if (HARD_DENY_RE.some(r => r.test(s))) return { ok: false, reason: '命中硬保护：' + rel };
  return { ok: true, path: s };
}

function cmpVersion(a, b) {
  const pa = String(a || '').split('.').map(Number);
  const pb = String(b || '').split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

function create(gwDir, deps) {
  const audit = deps && deps.audit;
  const privateKeyPem = deps && deps.privateKeyPem || null;
  const publicKeyPem = deps && deps.publicKeyPem || null;
  const redact = deps && deps.redact || (s => String(s));
  const TX = path.join(gwDir, 'tx');
  const STATE = path.join(TX, 'self-upgrade-state.json');
  const AUTH_DIR = path.join(TX, 'su-auth');
  try { fs.mkdirSync(TX, { recursive: true }); } catch (e) {}
  try { fs.mkdirSync(AUTH_DIR, { recursive: true }); } catch (e) {}

  function alog(action, ok, detail) {
    try { if (audit && audit.append) audit.append({ actor: 'self-upgrade', action, ok, detail }); } catch (e) {}
  }
  function readState() {
    try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); }
    catch (e) { return { version: CURRENT_VERSION, applied: [], updatedAt: null }; }
  }
  function writeState(s) { fs.writeFileSync(STATE, JSON.stringify(s, null, 2), 'utf8'); }

  function sessionDir(id) { return path.join(TX, SESSION_PREFIX + id); }

  // ---------- 只读：版本与能力 ----------
  function version() {
    const st = readState();
    return {
      ok: true, asOf: now(),
      currentVersion: st.version, supportedFrom: SUPPORTED_FROM,
      allowFiles: [...ALLOW_FILES].sort(),
      sessionTtlMs: SESSION_TTL_MS, maxFileBytes: MAX_FILE_BYTES, maxChunkBytes: MAX_CHUNK_BYTES, maxFiles: MAX_FILES,
      note: '网关自升级专用通道。普通业务部署通道禁止改写 deploy-gateway/；本通道需签名+版本递增+独立Guardian执行。',
    };
  }

  // ---------- 1. begin：声明目标版本 + 文件清单 ----------
  function begin(args) {
    const target = String(args && args.targetVersion || '');
    if (!/^\d+\.\d+\.\d+$/.test(target)) return { ok: false, error: '目标版本格式非法（需 x.y.z）' };
    const st = readState();
    if (cmpVersion(target, st.version) <= 0) {
      alog('su.begin.reject.downgrade', false, { target, current: st.version });
      return { ok: false, error: '目标版本必须高于当前版本（防降级）', target, current: st.version };
    }
    if (!SUPPORTED_FROM.includes(st.version)) return { ok: false, error: '当前网关版本不在可升级基线内：' + st.version };
    const declared = args && args.files;
    if (!Array.isArray(declared) || !declared.length) return { ok: false, error: 'files 为空' };
    if (declared.length > MAX_FILES) return { ok: false, error: '文件数超过 ' + MAX_FILES + ' 上限' };
    const norm = [];
    const seen = new Set();
    for (const f of declared) {
      const a = normalizeFile(f && f.path);
      if (!a.ok) { alog('su.begin.reject.path', false, { path: f && f.path, reason: a.reason }); return { ok: false, error: a.reason }; }
      if (seen.has(a.path)) return { ok: false, error: '重复路径：' + a.path };
      seen.add(a.path);
      if (!/^[0-9a-f]{64}$/.test(String(f.sha256 || ''))) return { ok: false, error: '缺少合法 sha256：' + a.path };
      const size = Number(f.size);
      if (!Number.isSafeInteger(size) || size < 0 || size > MAX_FILE_BYTES) return { ok: false, error: 'size 非法或超上限：' + a.path };
      norm.push({ path: a.path, sha256: String(f.sha256), size, encoding: 'base64' });
    }
    const id = 'su-' + Date.now().toString(36) + '-' + crypto.randomBytes(5).toString('hex');
    const dir = sessionDir(id);
    fs.mkdirSync(path.join(dir, 'files'), { recursive: true });
    const meta = { id, createdAt: Date.now(), targetVersion: target, fromVersion: st.version, declared: norm, chunks: {} };
    fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2), 'utf8');
    alog('su.begin', true, { id, target, from: st.version, files: norm.length });
    return {
      ok: true, sessionId: id, targetVersion: target, fromVersion: st.version,
      fileCount: norm.length, declared: norm.map(f => ({ path: f.path, sha256: f.sha256, size: f.size })),
      chunkLimitBytes: MAX_CHUNK_BYTES, ttlMs: SESSION_TTL_MS,
      note: '用 gateway_upgrade_chunk 逐片上传 base64；全部收齐后 gateway_upgrade_preview 验签+门禁，通过后才可由 Guardian 执行 commit。',
    };
  }

  function loadMeta(id) {
    if (!/^su-[a-z0-9]+-[0-9a-f]+$/.test(String(id || ''))) return { err: 'sessionId 非法' };
    const dir = sessionDir(id);
    const mp = path.join(dir, 'meta.json');
    if (!fs.existsSync(mp)) return { err: '会话不存在' };
    let meta;
    try { meta = JSON.parse(fs.readFileSync(mp, 'utf8')); } catch (e) { return { err: 'meta 损坏' }; }
    if (Date.now() - meta.createdAt > SESSION_TTL_MS) return { err: '会话已过期' };
    return { dir, meta };
  }

  // ---------- 2. chunk：base64 分片 ----------
  function chunk(args) {
    const L = loadMeta(args && args.sessionId);
    if (L.err) return { ok: false, error: L.err };
    const rel = String(args.path || '');
    const decl = L.meta.declared.find(f => f.path === rel);
    if (!decl) return { ok: false, error: '文件未在会话声明中：' + rel };
    const off = Number(args.offset), b64 = String(args.base64 || '');
    if (!Number.isSafeInteger(off) || off < 0) return { ok: false, error: 'offset 非法' };
    let buf;
    try { buf = Buffer.from(b64, 'base64'); } catch (e) { return { ok: false, error: 'base64 解码失败' }; }
    if (!buf.length || buf.length > MAX_CHUNK_BYTES) return { ok: false, error: '分片大小非法' };
    if (off + buf.length > decl.size) return { ok: false, error: '分片越界' };
    const chunkSha = String(args.chunkSha256 || '');
    if (chunkSha && chunkSha !== sha256(buf)) return { ok: false, error: '分片 SHA256 不匹配' };
    const fp = path.join(L.dir, 'files', safeName(rel));
    const fd = fs.openSync(fp, 'a+');
    try {
      const cur = fs.fstatSync(fd).size;
      if (cur !== off) return { ok: false, error: '分片 offset 不连续（期望 ' + cur + '）' };
      fs.writeSync(fd, buf, 0, buf.length, off);
    } finally { fs.closeSync(fd); }
    const st = L.meta.chunks[rel] || { ranges: [], count: 0 };
    st.ranges.push([off, off + buf.length]);
    st.count++;
    L.meta.chunks[rel] = st;
    fs.writeFileSync(path.join(L.dir, 'meta.json'), JSON.stringify(L.meta, null, 2), 'utf8');
    return { ok: true, path: rel, offset: off, bytes: buf.length, chunks: st.count };
  }

  // ---------- 3. preview：完整性 + 门禁 + 签名授权落盘 ----------
  function preview(args) {
    const L = loadMeta(args && args.sessionId);
    if (L.err) return { ok: false, error: L.err };
    const files = [];
    for (const d of L.meta.declared) {
      const fp = path.join(L.dir, 'files', safeName(d.path));
      if (!fs.existsSync(fp)) return { ok: false, error: '文件未收齐：' + d.path };
      const buf = fs.readFileSync(fp);
      if (buf.length !== d.size) return { ok: false, error: '文件大小不符：' + d.path };
      if (sha256(buf) !== d.sha256) return { ok: false, error: '文件 SHA256 不符：' + d.path };
      // 二进制安全：原始字节做语法无关的完整性；JS 文件另做语法预检
      if (d.path.endsWith('.js')) {
        try { new (require('vm').Script)(buf.toString('utf8'), { filename: d.path }); }
        catch (e) { return { ok: false, error: '语法预检失败：' + d.path + ' — ' + String(e.message || e).slice(0, 120) }; }
      }
      files.push({ path: d.path, sha256: d.sha256, size: d.size });
    }
    // 版本递增二次校验（防 begin 后状态被改）
    const st = readState();
    if (cmpVersion(L.meta.targetVersion, st.version) <= 0) return { ok: false, error: '版本不再高于当前（防降级）' };
    const manifest = { version: L.meta.targetVersion, from: L.meta.fromVersion, files, count: files.length };
    const manifestDigest = sha256(Buffer.from(files.map(f => f.path + ':' + f.sha256).sort().join('\n'), 'utf8'));
    manifest.digest = manifestDigest;
    if (!privateKeyPem) return { ok: false, error: '签名私钥未就绪，拒绝生成授权' };
    // 服务端私钥签名：签名范围 = 方法+路径+digest+targetVersion
    const signed = ['gateway-self-upgrade', L.meta.targetVersion, manifestDigest].join('\n');
    const sig = crypto.sign(null, Buffer.from(signed, 'utf8'), crypto.createPrivateKey(privateKeyPem)).toString('base64');
    const auth = {
      id: L.meta.id, sessionId: L.meta.id, createdAt: Date.now(),
      targetVersion: L.meta.targetVersion, fromVersion: L.meta.fromVersion,
      manifest, sig, digest: manifestDigest,
      signed,
    };
    const authPath = path.join(AUTH_DIR, 'auth-' + L.meta.id + '.json');
    fs.writeFileSync(authPath, JSON.stringify(auth, null, 2), 'utf8');
    alog('su.preview', true, { id: L.meta.id, target: L.meta.targetVersion, files: files.length, digest: manifestDigest });
    return {
      ok: true, sessionId: L.meta.id, targetVersion: L.meta.targetVersion, fromVersion: L.meta.fromVersion,
      fileCount: files.length, digest: manifestDigest, authorized: true,
      note: '已生成服务端签名授权任务，交独立 Guardian 用公钥验签后执行。ChatGPT 不接触私钥。',
    };
  }

  // ---------- 4. 验签（Guardian 侧）----------
  function verifyAuth(authId) {
    const mp = path.join(AUTH_DIR, 'auth-' + String(authId).replace(/[^a-z0-9-]/gi, '') + '.json');
    if (!fs.existsSync(mp)) return { ok: false, error: '授权任务不存在：' + authId };
    let auth;
    try { auth = JSON.parse(fs.readFileSync(mp, 'utf8')); } catch (e) { return { ok: false, error: '授权任务损坏' }; }
    if (!publicKeyPem) return { ok: false, error: '验签公钥未就绪' };
    if (Date.now() - auth.createdAt > 30 * 60 * 1000) return { ok: false, error: '授权任务已过期（30分钟）' };
    const signed = ['gateway-self-upgrade', auth.targetVersion, auth.digest].join('\n');
    if (signed !== auth.signed) return { ok: false, error: '签名内容被篡改' };
    let okSig = false;
    try { okSig = crypto.verify(null, Buffer.from(signed, 'utf8'), crypto.createPublicKey(publicKeyPem), Buffer.from(auth.sig, 'base64')); } catch (e) {}
    if (!okSig) { alog('su.verify.reject.sig', false, { id: authId }); return { ok: false, error: '签名验签失败' }; }
    const st = readState();
    if (cmpVersion(auth.targetVersion, st.version) <= 0) return { ok: false, error: '授权版本不高于当前（防降级/防重放）' };
    return { ok: true, auth, authPath: mp };
  }

  // ---------- 5. commit：由 Guardian 调用，原子覆盖 + 备份 + 回滚 ----------
  async function commit(args) {
    if (args && args.confirm !== true) return { ok: false, error: '需 confirm=true' };
    const v = verifyAuth(args && (args.sessionId || args.authId));
    if (!v.ok) return v;
    const auth = v.auth;
    const L = loadMeta(auth.sessionId);
    if (L.err) return { ok: false, error: '暂存会话不可用：' + L.err };
    const st = readState();
    const stamp = Date.now() + '-' + crypto.randomBytes(4).toString('hex');
    const backupDir = path.join(TX, 'su-backup-' + stamp);
    fs.mkdirSync(backupDir, { recursive: true });
    const steps = [];
    const applied = [];
    try {
      // a. 备份将被覆盖的现有网关文件（原字节）
      for (const f of auth.manifest.files) {
        const src = path.join(gwDir, f.path);
        if (fs.existsSync(src)) {
          const bak = path.join(backupDir, f.path);
          fs.mkdirSync(path.dirname(bak), { recursive: true });
          fs.copyFileSync(src, bak);
        }
      }
      steps.push({ step: 'backup', ok: true, dir: path.basename(backupDir) });
      // b. 覆盖前再逐文件校验（防暂存被调包）
      for (const f of auth.manifest.files) {
        const fp = path.join(L.dir, 'files', safeName(f.path));
        const buf = fs.readFileSync(fp);
        if (sha256(buf) !== f.sha256) throw new Error('覆盖前校验失败：' + f.path);
      }
      steps.push({ step: 'integrity', ok: true });
      // c. 原子覆盖（逐文件 write-then-rename，失败即回滚）
      for (const f of auth.manifest.files) {
        const dst = path.join(gwDir, f.path);
        const tmp = dst + '.su-tmp-' + stamp;
        const buf = fs.readFileSync(path.join(L.dir, 'files', safeName(f.path)));
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.writeFileSync(tmp, buf);
        fs.renameSync(tmp, dst);
        applied.push(f.path);
      }
      steps.push({ step: 'atomic_apply', ok: true, files: applied });
      // d. 更新状态版本（单调递增）
      const newState = { version: auth.targetVersion, applied: (st.applied || []).concat([{ at: now(), version: auth.targetVersion, fromVersion: auth.fromVersion, files: applied, backup: path.basename(backupDir) }]).slice(-20), updatedAt: now() };
      writeState(newState);
      // e. 标记授权已消费（防重放）
      try { fs.renameSync(auth.authPath, auth.authPath + '.consumed-' + stamp); } catch (e) {}
      alog('su.commit', true, { id: auth.sessionId, target: auth.targetVersion, files: applied });
      return {
        ok: true, asOf: now(), sessionId: auth.sessionId,
        fromVersion: auth.fromVersion, targetVersion: auth.targetVersion,
        applied, digest: auth.digest, backup: path.basename(backupDir), steps,
        needRestart: true,
        note: '网关程序已原子覆盖并备份；需随后重启业务+健康检查。失败可用 gateway_upgrade_rollback 从专属备份回滚。',
      };
    } catch (e) {
      // 失败：从备份回滚已覆盖文件
      const err = String(e && e.message || e).slice(0, 160);
      for (const p of applied) {
        const bak = path.join(backupDir, p);
        const dst = path.join(gwDir, p);
        try {
          if (fs.existsSync(bak)) fs.copyFileSync(bak, dst);
          else fs.rmSync(dst, { force: true });
        } catch (e2) {}
      }
      steps.push({ step: 'auto_rollback', ok: true });
      alog('su.commit.fail', false, { id: auth.sessionId, error: err });
      return { ok: false, error: '网关自升级失败，已自动回滚：' + err, steps };
    }
  }

  // ---------- 6. rollback：从专属备份回滚网关程序（独立可执行）----------
  async function rollback(args) {
    if (args && args.confirm !== true) return { ok: false, error: '需 confirm=true' };
    const bk = String(args && args.backup || args && args.backupName || '');
    if (!/^su-backup-[0-9]+-[0-9a-f]+$/.test(bk)) return { ok: false, error: '备份名非法（须为本通道专属备份）' };
    const backupDir = path.join(TX, bk);
    if (!fs.existsSync(backupDir)) return { ok: false, error: '专属备份不存在：' + bk };
    const restored = [];
    try {
      (function walk(dir, rel) {
        for (const ent of fs.readdirSync(dir)) {
          const fp = path.join(dir, ent);
          const r = rel ? rel + '/' + ent : ent;
          if (fs.statSync(fp).isDirectory()) walk(fp, r);
          else {
            const a = normalizeFile(r);
            if (!a.ok) return; // 备份内非白名单文件跳过，绝不写入
            const dst = path.join(gwDir, a.path);
            const tmp = dst + '.su-rb-' + Date.now();
            fs.copyFileSync(fp, tmp);
            fs.renameSync(tmp, dst);
            restored.push(a.path);
          }
        }
      })(backupDir, '');
      const st = readState();
      // 匹配本次备份对应的 applied 记录，把版本回退到升级前版本（防"程序已回滚但版本串虚高"）
      const rec = (st.applied || []).filter(x => x.backup === bk).slice(-1)[0] || null;
      let revertedTo = null;
      if (rec && rec.fromVersion) {
        const next = {
          version: rec.fromVersion,
          applied: (st.applied || []).filter(x => x.backup !== bk),
          updatedAt: now(),
        };
        writeState(next);
        revertedTo = rec.fromVersion;
      }
      alog('su.rollback', true, { backup: bk, files: restored, revertedTo });
      return {
        ok: true, asOf: now(), backup: bk, restored, restoredCount: restored.length,
        revertedTo, versionNote: revertedTo ? '版本已回退至 ' + revertedTo : '未找到对应 applied 记录，版本串保持不变',
        needRestart: true,
        note: '已从专属备份还原网关程序文件（仅白名单），数据/配置/凭据/飞书/历史未触碰。需重启生效。',
      };
    } catch (e) {
      alog('su.rollback.fail', false, { backup: bk, error: String(e.message || e).slice(0, 120) });
      return { ok: false, error: '回滚失败：' + String(e && e.message || e).slice(0, 160) };
    }
  }

  // ---------- 7. 任务状态查询（落盘，不依赖业务进程）----------
  function status(args) {
    const id = String(args && args.id || '');
    if (id) {
      const mp = path.join(AUTH_DIR, 'auth-' + id.replace(/[^a-z0-9-]/gi, '') + '.json');
      if (!fs.existsSync(mp)) return { ok: false, error: '任务不存在：' + id };
      const a = JSON.parse(fs.readFileSync(mp, 'utf8'));
      return { ok: true, id, state: fs.existsSync(mp + '.consumed-') ? 'consumed' : 'authorized', targetVersion: a.targetVersion, digest: a.digest, createdAt: a.createdAt };
    }
    const st = readState();
    const list = fs.readdirSync(AUTH_DIR).filter(x => x.startsWith('auth-') && x.endsWith('.json')).map(f => {
      const a = JSON.parse(fs.readFileSync(path.join(AUTH_DIR, f), 'utf8'));
      return { id: a.sessionId || a.id, targetVersion: a.targetVersion, createdAt: a.createdAt };
    });
    return { ok: true, currentVersion: st.version, applied: st.applied || [], pendingAuth: list };
  }

  return { version, begin, chunk, preview, verifyAuth, commit, rollback, status, normalizeFile, cmpVersion, ALLOW_FILES: [...ALLOW_FILES].sort(), CURRENT_VERSION };
}

module.exports = { create, ALLOW_FILES: [...ALLOW_FILES].sort(), CURRENT_VERSION, SUPPORTED_FROM, normalizeFile, cmpVersion };
