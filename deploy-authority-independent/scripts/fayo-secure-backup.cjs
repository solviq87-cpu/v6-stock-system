#!/usr/bin/env node
'use strict';
/**
 * 绯曜 FAYO｜管理员掌控的 AES-256-GCM 加密全量备份与隔离恢复验证工具
 *
 * 口令仅从交互终端不回显读取（或管理员本人显式设置 FAYO_BACKUP_PASS），
 * 不写入源码/聊天/GitHub/台账/日志；密文格式：
 *   MAGIC('FAYOENC1') | salt(16) | iv(12) | authTag(16) | ciphertext(AES-256-GCM)
 *   key = PBKDF2-SHA256(pass, salt, 210000, 32)
 * GCM 认证标签同时拒绝错误口令、密文篡改与截断；SHA256SUMS 拒绝文件缺失/替换。
 * 仅本地生成密文包与 SHA256SUMS，不含任何上传/推送逻辑。
 *
 * 用法（由管理员在部署节点交互终端执行）：
 *   node fayo-secure-backup.cjs --dry-run
 *   node fayo-secure-backup.cjs --backup --out /workspace/private/fayo-full-20261225.enc
 *   node fayo-secure-backup.cjs --verify --in /workspace/private/fayo-full-20261225.enc
 *   node fayo-secure-backup.cjs --restore-drill --in /workspace/private/fayo-full-20261225.enc
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');

const ROOT = process.env.FAYO_BACKUP_ROOT || '/workspace/v6-fayo';
const BASE_NAME = path.basename(ROOT);
const PARENT = path.dirname(ROOT);
// 所有者私有目录（封印等必要恢复资料）随全量备份加密保管；可用 FAYO_OWNER_PRIVATE_DIR 指定或置空禁用
const OWNER_PRIVATE_DIR = process.env.FAYO_OWNER_PRIVATE_DIR === undefined
  ? '/workspace/.fayo-private' : String(process.env.FAYO_OWNER_PRIVATE_DIR || '');
const ITER = '210000';
const MAGIC = 'FAYOENC1';
const HEADER_LEN = 8 + 16 + 12 + 16; // magic + salt + iv + gcm authTag
const EXCLUDES = [
  `--exclude=${BASE_NAME}/.git`,
  `--exclude=${BASE_NAME}/core.*`,
  `--exclude=${BASE_NAME}/deploy-gateway/*.pem`,
  `--exclude=${BASE_NAME}/deploy-gateway/audit.key`,
  `--exclude=${BASE_NAME}/deploy-gateway/*token*`,
  `--exclude=${BASE_NAME}/.fayo-owner-recovery`,
  `--exclude=${BASE_NAME}/deploy-gateway/logs/*.sock`,
];
const BASELINE_FILES = ['server.js', 'package.json', 'access.json',
  'deploy-gateway/mcp.js', 'deploy-gateway/guardian.js', 'deploy-gateway/release-tx.js',
  'deploy-gateway/logs/audit.jsonl', 'deploy-gateway/tx/freeze.flag'];

function sha256File(p) {
  return execFileSync('sha256sum', [p], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, timeout: 300000 }).split(/\s+/)[0];
}
function readPassFromTty() {
  if (!process.stdin.isTTY || !process.stderr.isTTY) return '';
  process.stderr.write('备份加密口令（不回显，请由管理员本人保管）：');
  const buf = Buffer.alloc(256);
  let input = '';
  const hadRaw = !!process.stdin.isRaw;
  try { process.stdin.setRawMode(true); } catch (_) {}
  try {
    while (input.length < 200) {
      const n = fs.readSync(0, buf, 0, 1, null);
      if (n <= 0) break;
      const ch = buf[0];
      if (ch === 13 || ch === 10) break;
      if (ch === 3) { input = ''; break; }
      if (ch === 127 || ch === 8) { input = input.slice(0, -1); continue; }
      if (ch >= 32) input += buf.slice(0, n).toString('utf8');
    }
  } finally { try { process.stdin.setRawMode(hadRaw); } catch (_) {} }
  process.stderr.write('\n');
  return input;
}
function runCmd(cmd, args, stdinText) {
  return new Promise((resolve, reject) => {
    const c = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    c.stdout.on('data', d => { out += d; });
    c.stderr.on('data', d => { err += d; });
    c.on('error', reject);
    c.on('close', code => code === 0 ? resolve({ out, err }) : reject(new Error(cmd + ' 退出 ' + code + '：' + err.slice(0, 300))));
    if (stdinText !== undefined) c.stdin.end(stdinText); else c.stdin.end();
  });
}
function assertStablePath(p, label) {
  const abs = path.resolve(p);
  if (!path.isAbsolute(p) || /^\/(tmp|dev\/shm)\//.test(abs) || abs.includes('codebuddy/artifact/')) {
    throw new Error('GATE_TEMP_PATH_FORBIDDEN:' + label + ': 加密备份不得依赖临时目录或旧会话目录');
  }
  return abs;
}
function baseline() {
  const rows = {};
  for (const rel of BASELINE_FILES) {
    const p = path.join(ROOT, rel);
    if (fs.existsSync(p)) rows[rel] = { bytes: fs.statSync(p).size, sha256: sha256File(p).slice(0, 24) };
  }
  return rows;
}

/** 明文中间文件私有化：临时目录 0700、临时明文文件 0600，并在 finally 中清理。 */
function privateTmp(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  try { fs.chmodSync(dir, 0o700); } catch (_) {}
  return dir;
}
function precreatePrivateFile(p) {
  const fd = fs.openSync(p, 'wx', 0o600);
  fs.closeSync(fd);
  try { fs.chmodSync(p, 0o600); } catch (_) {}
}
function resolveOwnerPrivate() {
  if (!OWNER_PRIVATE_DIR) return null;
  try {
    const abs = path.resolve(OWNER_PRIVATE_DIR);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) return null;
    if (abs === path.resolve(ROOT)) return null;
    const name = path.basename(abs);
    if (!name || name === '.' || name === '..' || name === path.sep) return null;
    return { parent: path.dirname(abs), name, abs };
  } catch (_) { return null; }
}
/** 备份清单必须在且与密文/明文 SHA 一致，否则一律失败。 */
function readManifest(inPath, actualEncSha) {
  const mfPath = inPath + '.manifest.json';
  if (!fs.existsSync(mfPath)) throw new Error('MANIFEST_MISSING: 备份清单缺失');
  let mf;
  try { mf = JSON.parse(fs.readFileSync(mfPath, 'utf8')); }
  catch { throw new Error('MANIFEST_UNREADABLE: 备份清单不可解析'); }
  if (!mf || mf.cipher !== 'aes-256-gcm' || typeof mf.encryptedSha256 !== 'string' ||
      typeof mf.plainSha256 !== 'string' || mf.encryptedSha256 !== actualEncSha) {
    throw new Error('MANIFEST_MISMATCH: 备份清单与密文不一致');
  }
  return mf;
}

function gcmEncrypt(inTar, outPath, pass) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
    const key = crypto.pbkdf2Sync(String(pass), salt, Number(ITER), 32, 'sha256');
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const fd = fs.openSync(outPath, 'wx', 0o600);
    try { fs.fchmodSync(fd, 0o600); } catch (_) {}
    const head = Buffer.concat([Buffer.from(MAGIC, 'ascii'), salt, iv, Buffer.alloc(16)]);
    fs.writeSync(fd, head, 0, head.length);
    const out = fs.createWriteStream(null, { fd, autoClose: false });
    const inp = fs.createReadStream(inTar);
    let settled = false;
    const fail = e => {
      if (settled) return; settled = true;
      try { fs.closeSync(fd); } catch (_) {}
      try { fs.rmSync(outPath, { force: true }); } catch (_) {}
      reject(e);
    };
    inp.on('error', fail);
    cipher.on('error', fail);
    out.on('error', fail);
    out.on('finish', () => {
      if (settled) return; settled = true;
      try {
        fs.writeSync(fd, cipher.getAuthTag(), 0, 16, 8 + 16 + 12);
        fs.fsyncSync(fd);
        fs.closeSync(fd);
        resolve({ ok: true });
      } catch (e) { fail(e); }
    });
    inp.pipe(cipher).pipe(out);
  });
}

async function gcmDecrypt(inPath, pass, destPath) {
  const input = fs.openSync(inPath, 'r');
  let output;
  try {
    const head = Buffer.alloc(HEADER_LEN);
    if (fs.readSync(input,head,0,HEADER_LEN,0) !== HEADER_LEN ||
        head.subarray(0,8).toString('ascii') !== MAGIC) throw Error('GCM_BAD_HEADER');
    const key = crypto.pbkdf2Sync(String(pass),head.subarray(8,24),Number(ITER),32,'sha256');
    const decoder = crypto.createDecipheriv('aes-256-gcm',key,head.subarray(24,36));
    decoder.setAuthTag(head.subarray(36,52));
    output = fs.openSync(destPath,'wx',0o600);
    try {
      await require('node:stream/promises').pipeline(
        fs.createReadStream(null,{fd:input,autoClose:false,start:HEADER_LEN}),
        decoder, fs.createWriteStream(null,{fd:output,autoClose:false}));
      fs.fsyncSync(output);
      return {ok:true};
    } catch (err) {
      fs.rmSync(destPath,{force:true});
      throw Error('GCM_AUTH_FAILED: '+err.message);
    }
  } finally {
    for (const fd of [input,output]) if (fd !== undefined) {
      try { fs.closeSync(fd); } catch (e) { if (e.code !== 'EBADF') throw e; }
    }
  }
}

function dryRun() {
  const tmpDir = privateTmp('fayo-dryrun-');
  const tmp = path.join(tmpDir, 'scan.tar.gz');
  precreatePrivateFile(tmp);
  let warning = null;
  try {
    try {
      execFileSync('tar', ['--warning=no-file-changed', ...EXCLUDES, '-czf', tmp, '-C', PARENT, BASE_NAME], { stdio: ['ignore', 'ignore', 'pipe'], timeout: 600000 });
    } catch (e) {
      const msg = String(e.stderr || e.message || '');
      if (!/file changed as we read it/i.test(msg) && e.status !== 1) throw e;
      warning = '运行态文件在读取期间变化（tar 退出 1），正式全量冷备必须在路线 A 停写确认后执行以保证一致性';
    }
    const tarBytes = fs.statSync(tmp).size;
    const fileCount = execFileSync('tar', ['-tzf', tmp], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, timeout: 300000 }).split('\n').filter(Boolean).length;
    return { ok: true, mode: 'dry-run', root: ROOT, baseline: baseline(), tarBytes, fileCount, warning,
      note: '仅只读扫描，未生成密文文件、未修改现网；临时明文目录 0700/文件 0600 并在结束时清理' };
  } finally { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {} }
}
// The manifest is the final commit marker. Never truncate a known-good package.
function syncFile(file) {
  const fd=fs.openSync(file,'r');
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}
async function backup(outPath) {
  const safeOut = assertStablePath(outPath, 'out');
  const pass = process.env.FAYO_BACKUP_PASS || readPassFromTty();
  if (!pass || pass.length < 16) throw new Error('加密口令缺失或过短（需 >=16 字符，仅经交互终端输入）');
  fs.mkdirSync(path.dirname(safeOut), { recursive: true, mode: 0o700 });
  const suffixes = ['', '.SHA256SUMS', '.manifest.json'];
  if (suffixes.some(s => fs.existsSync(safeOut+s))) throw Error('BACKUP_EXISTS');
  const parent = path.dirname(safeOut);
  const inRoot = path.relative(fs.realpathSync(ROOT), fs.realpathSync(parent));
  if (inRoot !== '..' && !inRoot.startsWith('..'+path.sep)) throw Error('OUTPUT_INSIDE_BACKUP_ROOT');
  const tmpDir = privateTmp('fayo-backup-');
  const tmpTar = path.join(tmpDir, 'plain.tar.gz');
  try {
    precreatePrivateFile(tmpTar);
    const ownerInclude = resolveOwnerPrivate();
    if (OWNER_PRIVATE_DIR && process.env.FAYO_OWNER_PRIVATE_DIR && !ownerInclude) throw Error('OWNER_DIRECTORY_MISSING');
    if (ownerInclude && (ownerInclude.name === BASE_NAME ||
        fs.realpathSync(parent) === fs.realpathSync(ownerInclude.abs) ||
        fs.realpathSync(parent).startsWith(fs.realpathSync(ownerInclude.abs)+path.sep))) throw Error('OWNER_PATH_CONFLICT');
    const tarArgs = ['--warning=no-file-changed', ...EXCLUDES, '-czf', tmpTar, '-C', PARENT, BASE_NAME];
    if (ownerInclude) tarArgs.push('-C', ownerInclude.parent, ownerInclude.name);
    await runCmd('tar', tarArgs);
    try { fs.chmodSync(tmpTar, 0o600); } catch (_) {}
    const plainSha = sha256File(tmpTar);
    const plainBytes = fs.statSync(tmpTar).size;
    const stage = fs.mkdtempSync(path.join(parent,'.fayo-encrypted-'));
    try {
      const staged = path.join(stage,'payload');
      await gcmEncrypt(tmpTar, staged, pass);
      const encSha = sha256File(staged);
      const encBytes = fs.statSync(staged).size;
      fs.writeFileSync(staged + '.SHA256SUMS', (encSha + '  ' + path.basename(safeOut) + '\n'), { mode: 0o600 });
      const manifest = {
        format: 'fayo-encrypted-full-backup/v2-gcm', createdAt: new Date().toISOString(),
        sourceRoot: ROOT, cipher: 'aes-256-gcm', kdf: 'pbkdf2-sha256', iterations: Number(ITER),
        header: 'MAGIC(8)|salt(16)|iv(12)|authTag(16)|ciphertext',
        plainBytes, plainSha256: plainSha, encryptedBytes: encBytes, encryptedSha256: encSha,
        excludes: EXCLUDES,
        ownerPrivate: ownerInclude ? { included: true, basename: ownerInclude.name } : { included: false },
        tempPrivate: '0700-dir/0600-file-cleaned',
        baseline: baseline(),
        note: '管理员离线/加密保管；禁止上传公开仓库；口令不保存在任何文件中',
      };
      fs.writeFileSync(staged + '.manifest.json', JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 });
      for (const suffix of suffixes) {
        syncFile(staged+suffix);
        fs.linkSync(staged+suffix,safeOut+suffix);
        syncFile(parent);
      }
      return { ok: true, outPath: safeOut, cipher: 'aes-256-gcm', encryptedBytes: encBytes, encryptedSha256: encSha, plainBytes, plainSha256: plainSha,
        ownerPrivateIncluded: !!ownerInclude, baseline: manifest.baseline };
    } finally { fs.rmSync(stage,{recursive:true,force:true}); }
  } finally { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {} }
}
async function verify(inPath) {
  inPath = assertStablePath(inPath, 'in');
  if (!fs.existsSync(inPath)) throw new Error('BACKUP_FILE_MISSING: 密文文件缺失');
  const sumFile = inPath + '.SHA256SUMS';
  if (!fs.existsSync(sumFile)) throw new Error('SHA256SUMS_MISSING: 校验文件缺失');
  const expected = fs.readFileSync(sumFile, 'utf8').split(/\s+/)[0];
  const actual = sha256File(inPath);
  if (!expected || expected !== actual) throw new Error('SHA256_MISMATCH: 密文校验失败');
  const mf = readManifest(inPath, actual);
  const pass = process.env.FAYO_BACKUP_PASS || readPassFromTty();
  if (!pass) throw new Error('需管理员口令');
  const tmpDir = privateTmp('fayo-verify-');
  const tmpPlain = path.join(tmpDir, 'plain.tar.gz');
  try {
    await gcmDecrypt(inPath, pass, tmpPlain);
    try { fs.chmodSync(tmpPlain, 0o600); } catch (_) {}
    const listing = await runCmd('tar', ['-tzf', tmpPlain]);
    const plainSha = sha256File(tmpPlain);
    if (mf.plainSha256 !== plainSha) throw new Error('MANIFEST_MISMATCH: 解密明文 SHA 与清单不一致');
    return { ok: true, cipher: 'aes-256-gcm', sha256: actual, shaMatches: true,
      plainSha256: plainSha, manifestVerified: true,
      ownerPrivateIncluded: !!(mf.ownerPrivate && mf.ownerPrivate.included),
      fileCount: listing.out.split('\n').filter(Boolean).length, bytes: fs.statSync(inPath).size,
      note: 'GCM 标签、SHA256SUMS 与 manifest 密文/明文 SHA 全部校验通过；临时明文私有化并已清理' };
  } finally { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {} }
}
async function restoreDrill(inPath) {
  inPath = assertStablePath(inPath, 'in');
  if (!fs.existsSync(inPath)) throw new Error('BACKUP_FILE_MISSING: 密文文件缺失');
  const auditEnc = sha256File(inPath);
  const mf = readManifest(inPath, auditEnc);
  const pass = process.env.FAYO_BACKUP_PASS || readPassFromTty();
  if (!pass) throw new Error('需管理员口令');
  const before = baseline();
  const drill = privateTmp('fayo-enc-drill-');
  const tmpTar = path.join(drill, 'plain.tar.gz');
  try {
    await gcmDecrypt(inPath, pass, tmpTar);
    try { fs.chmodSync(tmpTar, 0o600); } catch (_) {}
    if (sha256File(tmpTar) !== mf.plainSha256) throw new Error('MANIFEST_MISMATCH: 隔离恢复明文 SHA 与清单不一致');
    await runCmd('tar', ['-xzf', tmpTar, '-C', drill]);
    const compared = [], diffs = [], missing = [];
    for (const rel of BASELINE_FILES) {
      const backupCopy = path.join(drill, BASE_NAME, rel);
      const live = path.join(ROOT, rel);
      if (!fs.existsSync(backupCopy)) { missing.push({ file: rel, side: 'backup' }); continue; }
      if (!fs.existsSync(live)) { missing.push({ file: rel, side: 'live' }); continue; }
      const a = sha256File(backupCopy), b = sha256File(live);
      compared.push(rel);
      if (a !== b) diffs.push({ file: rel, backup: a.slice(0, 16), live: b.slice(0, 16) });
    }
    // 真实采集演练前后生产基线 SHA：缺失关键基线文件一律判失败，杜绝「跳过即通过」误判；
    // 备份副本与现网逐文件 SHA 必须完全一致（diffs.length === 0），任一差异即判失败
    const after = baseline();
    const productionUntouched = JSON.stringify(before) === JSON.stringify(after);
    const ok = missing.length === 0 && compared.length === BASELINE_FILES.length &&
      diffs.length === 0 && productionUntouched;
    return { ok, mode: 'isolated-restore-drill', cipher: 'aes-256-gcm',
      compared, required: BASELINE_FILES.length, missing, diffCount: diffs.length, diffs,
      productionUntouched, baselineBefore: before, baselineAfter: after,
      note: ok
        ? 'GCM 认证通过；基线关键文件齐全且备份与现网逐文件 SHA 零差异，解压仅在 /tmp 隔离目录，实测生产前后零变化'
        : '隔离恢复演练未通过：存在基线缺失、备份与现网 SHA 差异或生产基线变化，禁止据此宣布可恢复' };
  } finally { try { fs.rmSync(drill, { recursive: true, force: true }); } catch (_) {} }
}

async function main() {
  const a = process.argv.slice(2);
  let out;
  if (a.includes('--dry-run')) out = dryRun();
  else if (a.includes('--backup')) {
    const i = a.indexOf('--out');
    if (i < 0) throw new Error('需 --out <密文包路径>');
    out = await backup(a[i + 1]);
  } else if (a.includes('--verify')) {
    const i = a.indexOf('--in');
    if (i < 0) throw new Error('需 --in <密文包路径>');
    out = await verify(a[i + 1]);
  } else if (a.includes('--restore-drill')) {
    const i = a.indexOf('--in');
    if (i < 0) throw new Error('需 --in <密文包路径>');
    out = await restoreDrill(a[i + 1]);
  } else {
    out = { ok: false, usage: '--dry-run | --backup --out <path> | --verify --in <path> | --restore-drill --in <path>' };
  }
  console.log(JSON.stringify(out, null, 2));
}
module.exports = { gcmEncrypt, gcmDecrypt, assertStablePath, baseline, MAGIC, HEADER_LEN };

if (require.main === module) {
  main().catch(e => { console.error(JSON.stringify({ ok: false, error: String(e && e.message || e) })); process.exitCode = 1; });
}
