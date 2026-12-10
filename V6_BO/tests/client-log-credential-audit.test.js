'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const {auditLog}=require('../scripts/audit-client-log-credentials');
test('offline audit detects synthetic credentials without returning evidence values or changing bytes',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-log-audit-')),file=path.join(dir,'client_errors.jsonl');
 try{const text='GET https://open.feishu.cn/open-apis/bot/v2/hook/fixture-sensitive-hook\nAuthorization: Basic '+Buffer.from('fixture-user:fixture-password').toString('base64')+'\npassword=fixture-sensitive-password\nhttps://open.feishu.cn/open-apis/bot/v2/%2568ook%252ffixture-sensitive-encoded';fs.writeFileSync(file,text,{mode:0o600});
 const r=auditLog(file);assert.equal(r.status,'potential-credentials');assert.equal(r.counts.webhookPath,2);assert.equal(r.counts.authorization,1);assert.equal(r.counts.serializedCredential,1);
 assert.equal(r.fileSha256,crypto.createHash('sha256').update(text).digest('hex'));assert.equal(fs.readFileSync(file,'utf8'),text);assert.ok(!JSON.stringify(r).includes('fixture-'));assert.ok(!JSON.stringify(r).includes(file));
 const cli=spawnSync(process.execPath,[require.resolve('../scripts/audit-client-log-credentials'),file],{encoding:'utf8'});assert.equal(cli.status,0);assert.ok(!cli.stdout.includes('fixture-'));assert.equal(cli.stderr,'');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('no-pattern result is not a clean historical disclosure certificate; symlinks and oversized files fail closed',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-log-audit-')),file=path.join(dir,'empty.log');
 try{fs.writeFileSync(file,'');let r=auditLog(file);assert.equal(r.status,'no-pattern-found');assert.equal(r.completeDisclosureAudit,false);
 fs.symlinkSync(file,path.join(dir,'link'));assert.throws(()=>auditLog(path.join(dir,'link')));fs.truncateSync(file,16*1024*1024+1);assert.throws(()=>auditLog(file));
 const cli=spawnSync(process.execPath,[require.resolve('../scripts/audit-client-log-credentials'),path.join(dir,'absent-private-name')],{encoding:'utf8'});assert.notEqual(cli.status,0);assert.ok(!cli.stderr.includes('absent-private-name'));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('dense bounded logs can be audited under a 48 MiB heap without retaining every match',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-log-dense-')),file=path.join(dir,'dense.log');
 try{
  const occurrences=400000,raw=Buffer.from('Bearer synthetic-resource-token\n'.repeat(occurrences));
  assert.ok(raw.length<16*1024*1024);fs.writeFileSync(file,raw,{mode:0o600});
  const child=spawnSync(process.execPath,['--max-old-space-size=48',require.resolve('../scripts/audit-client-log-credentials'),file],{encoding:'utf8',timeout:15000,maxBuffer:65536,cwd:dir});
  assert.equal(child.error,undefined,'bounded audit must finish within the existing test budget');
  assert.equal(child.status,0,'bounded log must not exhaust the audit process heap');
  const report=JSON.parse(child.stdout).results[0];assert.equal(report.counts.authorization,occurrences);
  assert.equal(report.fileSha256,crypto.createHash('sha256').update(raw).digest('hex'));
  assert.equal(child.stderr,'');assert.ok(!child.stdout.includes('synthetic-resource-token'));assert.ok(!child.stdout.includes(file));
  assert.ok(fs.readFileSync(file).equals(raw));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
