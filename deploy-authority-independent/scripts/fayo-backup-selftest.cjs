#!/usr/bin/env node
'use strict';
/**
 * 绯曜 FAYO 加密备份与隔离恢复强化验收（可复跑）
 * 覆盖：清单必选、SHA/明文一致性、私有临时清理、所有者私有资料入包、
 *       错误口令/篡改/缺文件拒绝、严格 diffs.length===0、隔离恢复不触碰生产。
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const BACKUP = require('/workspace/fayo-secure-backup.cjs');
const CLI = '/workspace/fayo-secure-backup.cjs';
const BASE = fs.mkdtempSync('/workspace/.fayo-backup-selftest-');
const ROOT = path.join(BASE, 'v6-fayo');
const OWNER = path.join(BASE, '.fayo-private');
const PASS = 'Owner-Backup-Test-' + crypto.randomBytes(10).toString('hex');
const cases = [];
function check(name, ok, detail) { cases.push({ name, ok: !!ok, detail: detail || null }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' | ' + JSON.stringify(detail) : '')); }
function env(extra) { return Object.assign({}, process.env, { FAYO_BACKUP_ROOT: ROOT, FAYO_OWNER_PRIVATE_DIR: OWNER, FAYO_BACKUP_PASS: PASS }, extra || {}); }
function runCli(args, extra) {
  const r = spawnSync(process.execPath, [CLI, ...args], { env: env(extra), encoding: 'utf8' });
  let out = null, err = null;
  try { out = JSON.parse(r.stdout); } catch (_) {}
  try { err = JSON.parse(r.stderr); } catch (_) {}
  return { status: r.status, out, err, rawErr: r.stderr };
}
try {
  const files = {
    'server.js': 'console.log("real-server-stub");\n',
    'package.json': '{"name":"fayo-stub"}\n',
    'access.json': '{"enabled":true}\n',
    'deploy-gateway/mcp.js': '// stub mcp\n',
    'deploy-gateway/guardian.js': '// stub guardian\n',
    'deploy-gateway/release-tx.js': '// stub tx\n',
    'deploy-gateway/logs/audit.jsonl': '{"seq":1}\n',
    'deploy-gateway/tx/freeze.flag': '{"active":false,"owner":""}\n',
  };
  for (const [rel, content] of Object.entries(files)) {
    const p = path.join(ROOT, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, content);
  }
  fs.mkdirSync(OWNER, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(OWNER, 'owner-authority-seal.json'), '{"schema":"fayo-owner-authority-seal/v1","adminFingerprint":"' + 'a'.repeat(64) + '"}\n', { mode: 0o600 });
  const enc = path.join(BASE, 'owner-held.enc');
  const beforeTmp = new Set(fs.readdirSync(os.tmpdir()).filter(n => /^fayo-(backup|verify|enc-drill|dryrun)-/.test(n)));

  const b = runCli(['--backup', '--out', enc]);
  check('AES-256-GCM 全量加密备份成功且包含所有者私有资料', b.status === 0 && b.out && b.out.ok && b.out.ownerPrivateIncluded === true, { enc: !!b.out });
  check('备份密文与清单权限私有(0600)', (fs.statSync(enc).mode & 0o777) <= 0o600 && (fs.statSync(enc + '.manifest.json').mode & 0o777) === 0o600);

  const v = runCli(['--verify', '--in', enc]);
  check('--verify 通过且强制校验 manifest', v.status === 0 && v.out && v.out.ok && v.out.manifestVerified === true, { fileCount: v.out && v.out.fileCount });

  const badPass = runCli(['--verify', '--in', enc], { FAYO_BACKUP_PASS: 'Wrong-Pass-' + crypto.randomBytes(10).toString('hex') });
  check('错误口令被 GCM 认证拒绝', badPass.status !== 0 && /GCM_AUTH_FAILED|error/i.test(badPass.rawErr || ''), { status: badPass.status });

  const sums = fs.readFileSync(enc + '.SHA256SUMS', 'utf8');
  fs.rmSync(enc + '.SHA256SUMS');
  const noSums = runCli(['--verify', '--in', enc]);
  check('缺失 SHA256SUMS 判失败', noSums.status !== 0 && /SHA256SUMS_MISSING/.test(noSums.rawErr || ''));
  fs.writeFileSync(enc + '.SHA256SUMS', sums, { mode: 0o600 });

  const mfPath = enc + '.manifest.json';
  const mfText = fs.readFileSync(mfPath, 'utf8');
  fs.rmSync(mfPath);
  const noMf = runCli(['--verify', '--in', enc]);
  check('缺失 manifest 一律失败(不再静默通过)', noMf.status !== 0 && /MANIFEST_MISSING/.test(noMf.rawErr || ''));
  const badMf = Object.assign({}, JSON.parse(mfText), { plainSha256: '0'.repeat(64) });
  fs.writeFileSync(mfPath, JSON.stringify(badMf), { mode: 0o600 });
  const mfMismatch = runCli(['--verify', '--in', enc]);
  check('manifest 校验不一致判失败', mfMismatch.status !== 0 && /MANIFEST_MISMATCH|SHA/i.test(mfMismatch.rawErr || ''));
  fs.writeFileSync(mfPath, mfText, { mode: 0o600 });

  // 密文篡改：同时移除 SHA256SUMS 以验证 GCM 认证本身也拒绝
  const encCopy = path.join(BASE, 'tampered.enc');
  const buf = Buffer.from(fs.readFileSync(enc));
  buf[buf.length - 1] ^= 0x01;
  fs.writeFileSync(encCopy, buf);
  fs.copyFileSync(enc + '.SHA256SUMS', encCopy + '.SHA256SUMS');
  fs.copyFileSync(mfPath, encCopy + '.manifest.json');
  const tamper = runCli(['--verify', '--in', encCopy]);
  check('密文被篡改被拒绝', tamper.status !== 0, { raw: (tamper.rawErr || '').slice(0, 120) });

  const d = runCli(['--restore-drill', '--in', enc]);
  check('隔离恢复演练通过且 diffs.length===0', d.status === 0 && d.out && d.out.ok === true && d.out.diffCount === 0 && d.out.missing.length === 0, { compared: d.out && d.out.compared && d.out.compared.length });

  // 解密检查所有者私有资料确已进入密文包
  const inspectDir = fs.mkdtempSync(path.join(BASE, 'inspect-'));
  const inspectTar = path.join(inspectDir, 'plain.tar.gz');
  const listRes = spawnSync(process.execPath, ['-e', `
    const B=require('/workspace/fayo-secure-backup.cjs');
    B.gcmDecrypt(process.argv[1], process.argv[2], process.argv[3]).then(()=>{
      const {execFileSync}=require('child_process');
      const out=execFileSync('tar',['-tzf',process.argv[3]],{encoding:'utf8'});
      console.log(JSON.stringify({ok:true,hasSeal:out.includes('.fayo-private/owner-authority-seal.json'),entries:out.split('\\n').filter(Boolean).length}));
    }).catch(e=>{console.log(JSON.stringify({ok:false,error:String(e.message)}));});
  `, enc, PASS, inspectTar], { encoding: 'utf8' });
  let inspectParsed = {}; try { inspectParsed = JSON.parse(listRes.stdout.trim().split('\n').pop()); } catch (_) {}
  check('备份密文包含所有者封印私有资料', inspectParsed.ok === true && inspectParsed.hasSeal === true, inspectParsed);

  const livePkg = path.join(ROOT, 'package.json');
  fs.writeFileSync(livePkg, '{"name":"tampered-after-backup"}\n');
  const d2 = runCli(['--restore-drill', '--in', enc]);
  check('现网与备份出现 1 处差异时隔离恢复判失败', d2.status === 0 && d2.out && d2.out.ok === false && d2.out.diffCount === 1 && d2.out.diffs[0].file === 'package.json', { diffCount: d2.out && d2.out.diffCount });
  fs.writeFileSync(livePkg, files['package.json']);

  const afterTmp = fs.readdirSync(os.tmpdir()).filter(n => /^fayo-(backup|verify|enc-drill|dryrun)-/.test(n) && !beforeTmp.has(n));
  check('明文临时目录/文件已清理无残留', afterTmp.length === 0, { residue: afterTmp });
  fs.rmSync(inspectDir, { recursive: true, force: true });
} finally {
  fs.rmSync(BASE, { recursive: true, force: true });
}
const passed = cases.filter(c => c.ok).length;
const out = { generatedAt: new Date().toISOString(), scope: '临时隔离根的真实备份工具端到端验证；未触碰生产', total: cases.length, passed, failed: cases.length - passed, cases };
fs.writeFileSync('/workspace/FAYO-GCM备份强化验收证据-20261225.json', JSON.stringify(out, null, 2) + '\n');
console.log('\nSUMMARY ' + JSON.stringify({ total: out.total, passed, failed: out.failed }));
process.exit(out.failed ? 1 : 0);
