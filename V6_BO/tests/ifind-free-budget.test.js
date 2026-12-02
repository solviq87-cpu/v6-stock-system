'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {reserveIfindCells}=require('../src/core/ifind-free-budget');
const now=Date.parse('2026-12-03T09:35:00+08:00');
const available=spawnSync('flock',['--version'],{stdio:'ignore'}).status===0;
function fixture(t,cells=8){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-ifind-budget-'));fs.chmodSync(dir,0o700);
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'quota.json');
 fs.writeFileSync(file,JSON.stringify({schemaVersion:1,month:'2026-12',remainingCells:cells}),{mode:0o600});
 return {dir,file};
}
test('persistent grant debits before each attempt and never silently refills',{skip:!available},t=>{
 const {file}=fixture(t);assert.equal(reserveIfindCells(file,now),true);assert.equal(reserveIfindCells(file,now),true);assert.equal(reserveIfindCells(file,now),false);
 assert.equal(JSON.parse(fs.readFileSync(file)).remainingCells,0);
 assert.equal(reserveIfindCells(file,now+32*86400000),false);
});
test('missing, malformed, out-of-month and insecure grants fail closed',t=>{
 const {dir,file}=fixture(t);
 assert.equal(reserveIfindCells(path.join(dir,'missing.json'),now),false);
 assert.equal(reserveIfindCells(file,now+32*86400000),false);
 fs.chmodSync(file,0o644);assert.equal(reserveIfindCells(file,now),false);fs.chmodSync(file,0o600);
 fs.writeFileSync(file,'broken');assert.equal(reserveIfindCells(file,now),false);
 const link=path.join(dir,'symlink.json');fs.symlinkSync(file,link);assert.equal(reserveIfindCells(link,now),false);
});
test('two processes sharing one grant cannot both spend its last four cells',{skip:!available},async t=>{
 const {file}=fixture(t,4),{spawn}=require('node:child_process');
 const script="const r=require(process.argv[1]);process.exit(r.reserveIfindCells(process.argv[2],Number(process.argv[3]))?0:1)";
 const child=()=>new Promise((resolve,reject)=>{const p=spawn(process.execPath,['-e',script,require.resolve('../src/core/ifind-free-budget'),file,String(now)],{stdio:'ignore'});p.once('error',reject);p.once('exit',resolve);});
 assert.deepEqual((await Promise.all([child(),child()])).sort(),[0,1]);assert.equal(JSON.parse(fs.readFileSync(file)).remainingCells,0);
});
