#!/usr/bin/env node
'use strict';
/**
 * 针对性复验：阿音实际复现的两处授权故障（不替代既有已通过测试，不触碰生产）。
 * ① 重签宽限期内的旧票据必须仍可立即撤销，并同步撤销记录，确保旧票据立即失效；
 * ② 每次签发、撤销、重签或恢复台账后，必须保持所有者可写、网关只读、普通 AI 不可写的权限，
 *    不得因原子替换文件重置权限。
 * 全程只操作 os.tmpdir() 下新建的隔离目录；证据脱敏（不含票据/管理员密钥/指纹明文）。
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const AUTH = require('./fayo-operator-authority.cjs');

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-v5-targeted-'));
const storePath = path.join(ROOT, 'operator-authority.json');
const sealPath = path.join(ROOT, 'owner-authority-seal.json');
const tombPath = storePath + '.revoked.json';
const adminKey = 'targeted-admin-' + crypto.randomBytes(12).toString('hex');
const IS_WIN = process.platform === 'win32';
process.env.FAYO_OWNER_SEAL = sealPath;
const cases = [];
function check(name, cond, detail) {
  cases.push({ name, ok: !!cond, detail: detail === undefined ? null : detail });
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? ' | ' + JSON.stringify(detail) : ''));
  return !!cond;
}
function psQuote(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }
function ps(script) {
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
    { encoding: 'utf8', windowsHide: true }).trim();
}
function daclOf(p) {
  if (!IS_WIN || !fs.existsSync(p)) return null;
  return ps('$ErrorActionPreference="Stop";$a=Get-Acl -LiteralPath ' + psQuote(p) +
    ';[Console]::Out.Write($a.GetSecurityDescriptorSddlForm("Access"))');
}
function short(s) { return s ? crypto.createHash('sha256').update(s).digest('hex').slice(0, 16) : null; }
function identityOf(p) {
  if (!fs.existsSync(p)) return null;
  const s = fs.statSync(p);
  return { mode: (s.mode & 0o7777).toString(8), uid: s.uid, gid: s.gid, dacl: short(daclOf(p)) };
}
function sameIdentity(before, after) {
  return !!before && !!after && before.mode === after.mode && before.uid === after.uid &&
    before.gid === after.gid && before.dacl === after.dacl;
}
/** 部署态权限：所有者可写、网关只读组可读、普通 AI 无允许（不可写）。 */
function applyDeploymentIdentity() {
  for (const p of [storePath, tombPath]) {
    if (!fs.existsSync(p)) continue;
    if (IS_WIN) {
      const sid = ps('[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value');
      ps('$ErrorActionPreference="Stop";$a=New-Object System.Security.AccessControl.FileSecurity;' +
        '$a.SetSecurityDescriptorSddlForm(' + psQuote('D:PAI(A;;FA;;;' + sid + ')(A;;FR;;;S-1-5-32-545)') +
        ',"Access");Set-Acl -LiteralPath ' + psQuote(p) + ' -AclObject $a');
    } else {
      fs.chmodSync(p, 0o640);
    }
  }
}
function identityContractOk(p) {
  const s = fs.statSync(p);
  if (!IS_WIN) {
    const m = s.mode & 0o7777;
    return (m & 0o200) !== 0 && (m & 0o040) !== 0 && (m & 0o020) === 0 && (m & 0o002) === 0;
  }
  const sddl = daclOf(p) || '';
  const sid = ps('[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value');
  // GetSecurityDescriptorSddlForm 会把 BUILTIN\Users (S-1-5-32-545) 规范化为 BU 别名
  const gatewayReadOnly = sddl.includes('(A;;FR;;;BU)') || sddl.includes('(A;;FR;;;S-1-5-32-545)');
  return sddl.includes('(A;;FA;;;' + sid + ')') && gatewayReadOnly &&
    !sddl.includes('(A;;FA;;;WD)') && !sddl.includes('(A;;FW;;;WD)');
}
function snapshot() { return { store: identityOf(storePath), tomb: identityOf(tombPath) }; }
function assertIdentityKept(label, before) {
  const after = snapshot();
  check(label + '：台账与撤销记录权限身份保持（不因原子替换重置）',
    sameIdentity(before.store, after.store) && sameIdentity(before.tomb, after.tomb),
    { before, after });
  check(label + '：仍为所有者可写/网关只读/普通AI不可写',
    identityContractOk(storePath) && identityContractOk(tombPath),
    { storeMode: (fs.statSync(storePath).mode & 0o7777).toString(8), dacl: short(daclOf(storePath)) });
}
function tombEntries() {
  return JSON.parse(fs.readFileSync(tombPath, 'utf8')).entries;
}
function recordOf(id) {
  return JSON.parse(fs.readFileSync(storePath, 'utf8')).records.find(r => r.id === id);
}

try {
  const seal = AUTH.createOwnerSeal({ adminKey, envKey: adminKey, sealPath });
  check('前置：所有者独立封印创建', seal.ok);
  const reg = AUTH.registerOperator({ storePath, adminKey, envKey: adminKey, operatorId: 'targeted-pc', taskPrefix: 'rel-tg' });
  check('前置：注册隔离执行者身份', reg.ok);
  const first = AUTH.issue({ storePath, adminKey, envKey: adminKey, operatorId: 'targeted-pc', deviceLabel: 'Target-PC', ttlHours: 24 });
  check('前置：首次签发', first.ok);
  AUTH.revoke({ storePath, adminKey, envKey: adminKey, id: first.id });
  check('前置：撤销记录（墓碑）已生成', fs.existsSync(tombPath));
  applyDeploymentIdentity();
  const base = snapshot();
  check('前置：部署态权限已施加且契约成立', identityContractOk(storePath) && identityContractOk(tombPath), base);

  // ===== 缺陷① + ②：签发 / 重签 / 立即撤销宽限期旧票据 / 恢复台账 =====
  let before = snapshot();
  const t1 = AUTH.issue({ storePath, adminKey, envKey: adminKey, operatorId: 'targeted-pc', deviceLabel: 'Grace-PC', ttlHours: 24 });
  check('签发：成功', t1.ok);
  assertIdentityKept('签发', before);

  before = snapshot();
  const t2 = AUTH.issue({ storePath, adminKey, envKey: adminKey, operatorId: 'targeted-pc', deviceLabel: 'Grace-PC', ttlHours: 24, graceHours: 4 });
  check('重签：成功并产生宽限期旧票据', t2.ok && recordOf(t1.id).status === 'grace' && !!recordOf(t1.id).graceUntil);
  assertIdentityKept('重签', before);
  const graceAlive = AUTH.verifyTicket({ storePath, ticket: t1.ticket, operatorId: 'targeted-pc', taskId: 'rel-tg-task001' });
  check('复现基线：宽限期内旧票据仍可验权', graceAlive.ok === true, { code: graceAlive.code || 'OK' });
  check('复现基线：重签后新票据可用', AUTH.verifyTicket({ storePath, ticket: t2.ticket, operatorId: 'targeted-pc', taskId: 'rel-tg-task001' }).ok === true);

  before = snapshot();
  const rev = AUTH.revoke({ storePath, adminKey, envKey: adminKey, id: t1.id });
  check('缺陷①：宽限期内旧票据可立即撤销（按 id）', rev.ok === true, { code: rev.code, revokedCount: rev.revokedCount });
  const r1 = recordOf(t1.id);
  check('缺陷①：台账记录同步（graceUntil 清空 / status=revoked）',
    r1.graceUntil === null && r1.status === 'revoked', { graceUntil: r1.graceUntil, status: r1.status });
  const te = tombEntries()[crypto.createHash('sha256').update(t1.ticket).digest('hex')];
  check('缺陷①：撤销记录同步（墓碑宽限期清除、留立即撤销标记）',
    !!te && te.graceUntil === null && te.immediateRevokedAt !== undefined,
    { hasTombstone: !!te, graceUntil: te ? te.graceUntil : null, immediate: !!(te && te.immediateRevokedAt) });
  const oldAfter = AUTH.verifyTicket({ storePath, ticket: t1.ticket, operatorId: 'targeted-pc', taskId: 'rel-tg-task001' });
  check('缺陷①：旧票据立即失效(AUTH_REVOKED)', oldAfter.ok === false && oldAfter.code === 'AUTH_REVOKED', { code: oldAfter.code });
  check('缺陷①：新票据不受按 id 撤销影响', AUTH.verifyTicket({ storePath, ticket: t2.ticket, operatorId: 'targeted-pc', taskId: 'rel-tg-task001' }).ok === true);
  assertIdentityKept('撤销', before);

  // 全量撤销同样必须覆盖宽限期旧票据
  before = snapshot();
  const t3 = AUTH.issue({ storePath, adminKey, envKey: adminKey, operatorId: 'targeted-pc', deviceLabel: 'Grace-PC', ttlHours: 24, graceHours: 4 });
  check('全量撤销前置：再次重签产生宽限期旧票据', t3.ok && !!recordOf(t2.id).graceUntil);
  const revAll = AUTH.revoke({ storePath, adminKey, envKey: adminKey, all: true });
  check('缺陷①：全量撤销覆盖宽限期内旧票据', revAll.ok === true && revAll.revokedCount >= 2, { revokedCount: revAll.revokedCount });
  check('缺陷①：全量撤销后宽限期旧票据立即失效',
    AUTH.verifyTicket({ storePath, ticket: t2.ticket, operatorId: 'targeted-pc', taskId: 'rel-tg-task001' }).ok === false);
  assertIdentityKept('全量撤销', before);

  // 恢复台账（ownerRecovery 内部连续写墓碑、台账、再签发）
  before = snapshot();
  const rescue = AUTH.ownerRecovery({ storePath, adminKey, envKey: adminKey, operatorId: 'rescue-pc', taskPrefix: 'rel-rs', deviceLabel: 'Rescue-PC', ttlHours: 24 });
  check('缺陷②：所有者独立恢复台账成功', rescue.ok === true, { recoveredFrom: rescue.recoveredFrom });
  check('缺陷②：恢复后旧票据仍失效', AUTH.verifyTicket({ storePath, ticket: t3.ticket, operatorId: 'targeted-pc', taskId: 'rel-tg-task001' }).ok === false);
  check('缺陷②：恢复后新票据可用', AUTH.verifyTicket({ storePath, ticket: rescue.ticket, operatorId: 'rescue-pc', taskId: 'rel-rs-task001' }).ok === true);
  assertIdentityKept('恢复台账', before);

  // 恢复后再签发 / 再撤销，权限仍须保持
  before = snapshot();
  const t4 = AUTH.issue({ storePath, adminKey, envKey: adminKey, operatorId: 'rescue-pc', deviceLabel: 'After-Recovery-PC', ttlHours: 24 });
  const rev2 = AUTH.revoke({ storePath, adminKey, envKey: adminKey, id: t4.id });
  check('缺陷②：恢复后再次签发与撤销均成功', t4.ok && rev2.ok);
  assertIdentityKept('恢复后签发+撤销', before);

  const out = {
    generatedAt: new Date().toISOString(),
    scope: '两处授权故障针对性复验：重签宽限期旧票据立即撤销+撤销记录同步；签发/撤销/重签/恢复台账后权限身份保持',
    platform: process.platform,
    isolatedOnly: true,
    productionTouched: false,
    inheritedTests: '既有已通过测试不重跑、不修改；本脚本仅覆盖本次两处修复',
    permissionModel: IS_WIN ? 'Windows DACL：当前用户 FA / BUILTIN\\Users FR / 无 Everyone 写允许' : 'POSIX 0640：owner rw / gateway group r / other none',
    cases,
    total: cases.length,
    passed: cases.filter(c => c.ok).length,
    failed: cases.filter(c => !c.ok).length,
    evidenceRedaction: '不含票据、管理员密钥、票据指纹或完整 DACL 明文；DACL 仅记录 SHA-256 前16位',
  };
  fs.writeFileSync(path.join(__dirname, '..', 'evidence', 'FAYO-两处授权故障针对性复验证据-20261225.json'),
    JSON.stringify(out, null, 2) + '\n');
  console.log('\nSUMMARY ' + JSON.stringify({ total: out.total, passed: out.passed, failed: out.failed }));
  process.exitCode = out.failed ? 1 : 0;
} finally {
  try { fs.rmSync(ROOT, { recursive: true, force: true }); } catch (_) {}
}
