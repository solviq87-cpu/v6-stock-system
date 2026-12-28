'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {journal}=require('../src/server/diagnostic-journal');
const {diagnosticConsole}=require('../src/server/client-error-diagnostics');
const {auditLog}=require('./audit-client-log-credentials');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-retention-'));
try{
 const live=path.join(root,'client_errors.jsonl'),old=live+'.1';
 const page=JSON.parse(fs.readFileSync(process.argv[2]));
 const now=page.after.lastSaved,day=86400000;
 const marker=require('node:crypto').randomBytes(16).toString('hex');
 const logs=[],sink=diagnosticConsole({error:text=>logs.push(text),warn:text=>logs.push(text),log:text=>logs.push(text)});
 sink.error('[pool]','Authorization:','Bearer',marker);
 sink.warn('[quotes]',new Error('https://example.invalid/v1?token='+marker));
 sink.log('[review]',{cookie:marker,password:marker});
 sink.error('[client]','Cookie: a='+marker+'; b='+marker+'\nstack\u2028next');
 assert.equal(logs.length,4);
 assert(logs.every(line=>!line.includes(marker)&&!/[\r\n\u2028]/.test(line)&&(line.includes('[REDACTED]')||line.includes('https://example.invalid/v1 ')&&!line.includes('?'))));
 const writer=journal(root);
 const payload={msg:'受控容量验证',where:page.where,stack:'接口回执'.repeat(1000)+'\n',url:'https://example.invalid/nova/?token='+marker};
 let writes=0;
 while(writer.status().rotated<2&&writes<500)assert(writer.append(payload,now+writes++).saved);
 assert.equal(writer.status().rotated,2);
 const files=[live,old].map(file=>{
  const contents=fs.readFileSync(file,'utf8'),audit=auditLog(file);
  const rows=contents.trimEnd().split('\n').map(row=>JSON.parse(row));
  assert(audit.bytes<=1048576&&audit.status==='no-pattern-found'&&!contents.includes(marker));
  assert(rows.every(r=>r.where===page.where&&r.stack.length===4000));
  assert.equal(fs.statSync(file).mode&0o077,0);
  return {bytes:audit.bytes,rows:rows.length,audit:audit.status};
 });
 const restart=journal(root);
 assert(restart.sweep(now+31*day));assert.equal(restart.status().expired,2);
 assert(!fs.existsSync(old)&&!fs.existsSync(live));
 const target=path.join(root,'protected');
 fs.writeFileSync(target,'untouched');fs.linkSync(target,live);
 assert(!restart.append(payload,now+31*day).ok);
 assert.equal(fs.readFileSync(target,'utf8'),'untouched');
 fs.unlinkSync(live);fs.symlinkSync(target,live);
 assert(!restart.append(payload,now+31*day).ok);
 assert.equal(fs.readFileSync(target,'utf8'),'untouched');
 fs.unlinkSync(live);
 assert(restart.append(payload,now+31*day).saved);
 const result={page,scope:'controlled-capacity-and-clock',writes,files,rotated:writer.status().rotated,
  restarted:restart.status(),consoleSamples:logs.length,sharedTargetUnchanged:true};
 fs.writeFileSync(process.argv[3],JSON.stringify(result,null,2)+'\n',{flag:'wx'});
}finally{fs.rmSync(root,{recursive:true,force:true});}
