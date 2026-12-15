'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {inventory}=require('./writer-inventory.cjs');
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-writers-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const root=path.join(dir,'production'),proc=path.join(dir,'proc'),other=path.join(dir,'other');
 for(const d of [root,proc,other])fs.mkdirSync(d);
 const exe=path.join(dir,'node');fs.writeFileSync(exe,'fixture only');
 function add(pid,{cwd=root,args=['node','server.js'],ppid=1,start='1234',fds=[],threads=1}={}){
  const base=path.join(proc,String(pid));fs.mkdirSync(base);
  const fields=Array(20).fill('0');fields[0]='S';fields[1]=String(ppid);fields[19]=start;
  fs.writeFileSync(path.join(base,'stat'),`${pid} (fixture with ) spaces) ${fields.join(' ')}\n`);
  fs.writeFileSync(path.join(base,'cmdline'),args.join('\0')+'\0');
  fs.symlinkSync(cwd,path.join(base,'cwd'));fs.symlinkSync(exe,path.join(base,'exe'));
  for(const d of ['fd','fdinfo','task'])fs.mkdirSync(path.join(base,d));
  for(let i=0;i<threads;i++)fs.mkdirSync(path.join(base,'task',String(pid+i)));
  for(const {fd,target,flags} of fds){fs.symlinkSync(target,path.join(base,'fd',String(fd)));fs.writeFileSync(path.join(base,'fdinfo',String(fd)),`flags:\t${flags}\n`);}
  return base;
 }
 return {dir,proc,root,other,add,run:opts=>inventory({proc,root,excludePid:-1,...opts})};
}
test('finds live writable production descriptors from processes with unrelated cwd and excludes read-only/outside',t=>{
 const f=fixture(t);f.add(100,{cwd:f.other,args:['utility','--token=PRIVATE_SENTINEL'],fds:[
  {fd:3,target:path.join(f.root,'data','private-record.json'),flags:'0100002'},
  {fd:4,target:path.join(f.root,'read-only.json'),flags:'0100000'},
  {fd:5,target:path.join(f.other,'outside'),flags:'0100001'},
 ]});
 const r=f.run();assert.equal(r.privateRecord.processes[0].writable.length,1);
 assert.equal(r.privateRecord.processes[0].writable[0].path,'data/private-record.json');
 assert.equal(r.publicRecord.observedScopedProcesses[0].writable[0].access,'read-write');
 const pub=JSON.stringify(r.publicRecord);assert.ok(!pub.includes('PRIVATE_SENTINEL'));assert.ok(!pub.includes('private-record.json'));
 assert.ok(!pub.includes(f.root));assert.equal(r.publicRecord.scanComplete,true);
 assert.equal(r.publicRecord.quiescenceCertified,false);assert.equal(r.publicRecord.futureWritersCertified,false);
});
test('records worker thread count, descendants without current file handles and every Guardian global literal match',t=>{
 const f=fixture(t);f.add(100,{threads:4});f.add(101,{cwd:f.other,ppid:100,args:['worker']});
 f.add(102,{cwd:f.other,args:['node','server.js']});
 const r=f.run().publicRecord;
 assert.equal(r.observedScopedProcesses.find(p=>p.pid===100).threadCount,4);
 assert.ok(r.observedScopedProcesses.find(p=>p.pid===101).roles.includes('descendant-of-scoped-process'));
 assert.deepEqual(r.guardianLiteralServerMatches.map(p=>[p.pid,p.cwdMatchesProduction]),[[100,true],[102,false]]);
});
test('identifies relative Guardian command and supervisor logging writers without including unrelated supervisor descendants',t=>{
 const f=fixture(t);f.add(10,{cwd:f.other,args:['/usr/bin/supervisord'],fds:[{fd:3,target:path.join(f.root,'deploy-gateway','guardian.out.log'),flags:'02001'}]});
 f.add(20,{cwd:f.other,ppid:10,args:['unrelated-platform-app']});f.add(100,{args:['node','deploy-gateway/guardian.js'],ppid:10});
 const r=f.run().publicRecord;assert.ok(r.observedScopedProcesses.find(p=>p.pid===10).roles.includes('platform-service-manager-review-only'));
 assert.ok(r.observedScopedProcesses.find(p=>p.pid===100).roles.includes('guardian'));
 assert.ok(!r.observedScopedProcesses.some(p=>p.pid===20));
});
test('deleted writable files remain visible and never become a valid archive exclusion',t=>{
 const f=fixture(t);f.add(100,{fds:[{fd:7,target:path.join(f.root,'data','gone.log')+' (deleted)',flags:'02001'}]});
 const p=f.run().privateRecord.processes[0];assert.equal(p.writable[0].deleted,true);assert.equal(p.writable[0].path,'data/gone.log');
});
test('unavailable descriptor flags fail scan completeness without stopping services',t=>{
 const f=fixture(t),base=f.add(100,{fds:[{fd:3,target:path.join(f.root,'log'),flags:'invalid'}]});
 const r=f.run().publicRecord;assert.equal(r.scanComplete,false);assert.ok(r.observationErrors.some(e=>e.stage==='fd'));
 assert.equal(r.signalsSent,0);assert.equal(r.servicesChanged,0);
 assert.ok(fs.existsSync(path.join(base,'stat')));
});
test('PID reuse during observation fails closed',t=>{
 const f=fixture(t);const base=f.add(100);const original=fs.readFileSync;let reads=0;
 fs.readFileSync=function(file,...args){const result=original.call(this,file,...args);if(file===path.join(base,'stat')&&++reads===2)return String(result).replace(/1234\n$/,'9999\n');return result;};
 try{const r=f.run().publicRecord;assert.equal(r.scanComplete,false);assert.equal(r.observedScopedProcesses.length,0);assert.ok(r.observationErrors.some(e=>e.code==='PROCESS_IDENTITY_CHANGED'));}
 finally{fs.readFileSync=original;}
});
test('new processes during scan are reported and prevent complete status',t=>{
 const f=fixture(t);f.add(100);const original=fs.readdirSync;let reads=0;
 fs.readdirSync=function(file,...args){if(file===f.proc&&++reads===2)f.add(101,{cwd:f.other,args:['new-writer']});return original.call(this,file,...args);};
 try{const r=f.run().publicRecord;assert.equal(r.scanComplete,false);assert.equal(r.processSetStable,false);assert.deepEqual(r.processSetChanges.started,[101]);}
 finally{fs.readdirSync=original;}
});
test('read-only observer has bounded process-count and observation budgets',t=>{
 const f=fixture(t);f.add(100);assert.throws(()=>f.run({maxProcesses:0}),/PROCESS_LIMIT/);
 assert.throws(()=>f.run({deadlineMs:-1}),/OBSERVATION_DEADLINE/);
});
