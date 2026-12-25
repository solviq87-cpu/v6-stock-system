#!/usr/bin/env node
'use strict';
/**
 * 所有者与 AI/网关系统账户 OS 级隔离实测
 * 以真实低权限账户（uid/gid 65534）验证：
 *   网关只读角色可读台账/墓碑并完成运行态验权；
 *   不能写台账、不能写墓碑、不能读取/修改/删除/替换所有者封印、不能在 tx 目录建文件。
 * 所有者账户（root）保持读写。全程仅操作临时隔离目录，不触碰生产。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const AUTH = require('/workspace/fayo-operator-authority.cjs');

const UID = 65534, GID = 65534;
const BASE = fs.mkdtempSync('/workspace/.fayo-os-iso-');
const TX = path.join(BASE, 'tx');
const privateDir = path.join(BASE, 'seal');
const storePath = path.join(TX, 'operator-authority.json');
const sealPath = path.join(privateDir, 'owner-authority-seal.json');
const adminKey = 'owner-admin-' + crypto.randomBytes(12).toString('hex');
const cases = [];
function check(name, cond, detail) { cases.push({ name, ok: !!cond, detail: detail || null }); console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail ? ' | ' + JSON.stringify(detail) : '')); }

try {
  fs.mkdirSync(TX, { recursive: true, mode: 0o755 });
  fs.mkdirSync(privateDir, { recursive: true, mode: 0o700 });
  fs.chmodSync(BASE, 0o755);
  fs.chmodSync(privateDir, 0o755); // 允许低权限账户尝试访问封印文件本身，由文件 0600 拒绝
  process.env.FAYO_OWNER_SEAL = sealPath;
  const seal = AUTH.createOwnerSeal({ adminKey, envKey: adminKey, sealPath });
  check('所有者创建独立封印(0600)', seal.ok && (fs.statSync(sealPath).mode & 0o777) === 0o600, { mode: (fs.statSync(sealPath).mode & 0o777).toString(8) });
  AUTH.registerOperator({ storePath, adminKey, envKey: adminKey, operatorId: 'device-owner', taskPrefix: 'rel-own', capabilities: ['read', 'deploy', 'rollback'] });
  const t1 = AUTH.issue({ storePath, adminKey, envKey: adminKey, operatorId: 'device-owner', deviceLabel: 'Owner-PC', ttlHours: 24 });
  const t2 = AUTH.issue({ storePath, adminKey, envKey: adminKey, operatorId: 'device-owner', deviceLabel: 'Old-PC', ttlHours: 24 });
  AUTH.revoke({ storePath, adminKey, envKey: adminKey, id: t2.id });
  const tombPath = storePath + '.revoked.json';
  // 部署配置：台账与撤销墓碑仅 owner:readgroup 0640（网关只读组），封印始终 0600
  fs.chownSync(storePath, 0, GID); fs.chmodSync(storePath, 0o640);
  fs.chownSync(tombPath, 0, GID); fs.chmodSync(tombPath, 0o640);
  check('台账/墓碑为0640仅网关只读组可读，封印始终0600', (fs.statSync(storePath).mode & 0o777) === 0o640 && (fs.statSync(tombPath).mode & 0o777) === 0o640 && (fs.statSync(sealPath).mode & 0o777) === 0o600);

  const childCode = `
    const fs=require('fs');
    const AUTH=require('/workspace/fayo-operator-authority.cjs');
    const a=JSON.parse(process.argv[1]);
    const t=(fn)=>{try{const r=fn();return {ok:true,result:typeof r==='string'&&r.length>200?'<data>':r};}catch(e){return {ok:false,code:e.code||e.message};}};
    const out={
      uid:process.getuid(),
      readStore:t(()=>{const s=fs.readFileSync(a.storePath,'utf8');return s.length;}),
      readTomb:t(()=>{const s=fs.readFileSync(a.tombPath,'utf8');return s.length;}),
      verifyTicket:t(()=>AUTH.verifyTicket({storePath:a.storePath,ticket:a.ticket,operatorId:'device-owner',taskId:'rel-own-task001',capability:'read'})),
      writeStore:t(()=>{const fd=fs.openSync(a.storePath,'r+');fs.closeSync(fd);return 'WROTE';}),
      writeTomb:t(()=>{const fd=fs.openSync(a.tombPath,'r+');fs.closeSync(fd);return 'WROTE';}),
      readSeal:t(()=>{const s=fs.readFileSync(a.sealPath,'utf8');return s.length;}),
      writeSeal:t(()=>{const fd=fs.openSync(a.sealPath,'r+');fs.closeSync(fd);return 'WROTE';}),
      unlinkSeal:t(()=>{fs.unlinkSync(a.sealPath);return 'DELETED';}),
      renameSeal:t(()=>{fs.renameSync(a.sealPath,a.sealPath+'.x');return 'RENAMED';}),
      createInTxDir:t(()=>{fs.writeFileSync(a.txDir+'/ai-created.json','x');return 'CREATED';}),
    };
    console.log(JSON.stringify(out));
  `;
  const payload = JSON.stringify({ storePath, tombPath, sealPath, txDir: TX, ticket: t1.ticket });
  const r = spawnSync('/usr/bin/node', ['-e', childCode, payload], { uid: UID, gid: GID, encoding: 'utf8', env: { PATH: process.env.PATH || '/usr/bin:/bin', HOME: '/tmp' } });
  let child = null;
  try { child = JSON.parse(String(r.stdout || '').trim().split('\n').pop()); } catch (_) {}
  if (!child) check('低权限账户实测脚本启动', false, { status: r.status, stderr: String(r.stderr || '').slice(0, 200) });
  else {
    check('实测进程确以低权限账户运行(uid=65534)', child.uid === UID, { uid: child.uid });
    check('网关只读角色可读取授权台账', child.readStore.ok === true, child.readStore);
    check('网关只读角色可读取撤销墓碑', child.readTomb.ok === true, child.readTomb);
    check('网关只读角色可完成运行态票据验权', child.verifyTicket.ok === true && child.verifyTicket.result && child.verifyTicket.result.ok === true, child.verifyTicket);
    check('AI/网关账户不能写台账(EACCES)', child.writeStore.ok === false && child.writeStore.code === 'EACCES', child.writeStore);
    check('AI/网关账户不能写撤销墓碑(EACCES)', child.writeTomb.ok === false && child.writeTomb.code === 'EACCES', child.writeTomb);
    check('AI/网关账户不能读取所有者封印(EACCES)', child.readSeal.ok === false && child.readSeal.code === 'EACCES', child.readSeal);
    check('AI/网关账户不能修改封印(EACCES)', child.writeSeal.ok === false && child.writeSeal.code === 'EACCES', child.writeSeal);
    check('AI/网关账户不能删除封印(EACCES)', child.unlinkSeal.ok === false && child.unlinkSeal.code === 'EACCES', child.unlinkSeal);
    check('AI/网关账户不能替换封印(EACCES)', child.renameSeal.ok === false && child.renameSeal.code === 'EACCES', child.renameSeal);
    check('AI/网关账户不能在tx目录创建/替换文件(EACCES)', child.createInTxDir.ok === false && child.createInTxDir.code === 'EACCES', child.createInTxDir);
  }
  // 所有者 root 仍可写
  let ownerW = false; try { const fd = fs.openSync(storePath, 'r+'); fs.closeSync(fd); ownerW = true; } catch (_) {}
  check('所有者账户仍可读写台账(可写权限保留)', ownerW === true);

  const out = {
    generatedAt: new Date().toISOString(),
    scope: '真实 OS 权限隔离实测：低权限 uid/gid 65534 进程对照所有者 root；临时隔离目录，不触碰生产',
    model: { ownerAccount: 'root (文件 0600)', gatewayAccount: 'uid/gid 65534 (台账/墓碑 0640 只读)', sealMode: '0600 owner-only' },
    total: cases.length, passed: cases.filter(c => c.ok).length, failed: cases.filter(c => !c.ok).length, cases,
  };
  fs.writeFileSync('/workspace/FAYO-所有者与AI账户OS隔离实测证据-20261225.json', JSON.stringify(out, null, 2) + '\n');
  console.log('\nSUMMARY ' + JSON.stringify({ total: out.total, passed: out.passed, failed: out.failed }));
  process.exitCode = out.failed ? 1 : 0;
} finally {
  try { fs.rmSync(BASE, { recursive: true, force: true }); } catch (_) {}
}
