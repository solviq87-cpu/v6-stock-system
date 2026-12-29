'use strict';
// Fake clocks and local temporary files only. Nothing touches an installed
// workbench, a supplier, notification transport or live observation window.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const timers=require('node:timers/promises');
const {main}=require('../scripts/personal-opening.cjs');
const {digest}=require('../src/selection/checkpoint');
const day='2026-12-25',at=t=>Date.parse(day+'T'+t+'+08:00');
function sandbox(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-opening-cli-'));
 t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
 for(const name of ['config','data'])fs.mkdirSync(path.join(root,name),{mode:0o700});
 fs.copyFileSync(path.resolve(__dirname,'../config/research-calendar-2026.json'),path.join(root,'config/research-calendar-2026.json'));
 const dir=path.join(root,'data','personal-opening',day);
 let now=at('09:10:00');
 t.mock.method(Date,'now',()=>now);
 t.mock.method(timers,'setTimeout',async ms=>{now+=ms;});
 const call=async op=>{
  const out=[];
  await main(['--root='+root,'--'+op],x=>out.push(x));
  return out;
 };
 return {call,root,dir,time:t=>{now=at(t);}};
}
test('preflight and summary are read-only, no account, no hard-coded catalog, no user clock',async t=>{
 const {root,call}=sandbox(t);
 const [before]=await call('preflight');
 assert.equal(before.calendar,'open');assert.equal(before.source,'unknown');
 assert.equal(before.ownerInstance,null);assert.equal(before.rosterCount,null);
 const catalog={schemaVersion:1,scope:'private-research',sources:[]};
 fs.writeFileSync(path.join(root,'config/data-source-catalog.json'),JSON.stringify(catalog),{mode:0o600});
 assert.equal((await call('preflight'))[0].source,'not-permitted');
 const [after]=await call('summary');
 assert.equal(after.metrics.continuous,null);assert.match(after.status,/未实测/);
 assert.deepEqual(fs.readdirSync(path.join(root,'data')),[]);
 for(const args of [['--summary','--now=1'],['--root=relative','--summary'],['--observe','--preflight']])
  await assert.rejects(main(args));
});
test('private mirror checks five real-clock milestones and refuses post-window requests and malformed originals',async t=>{
 const {dir,call,time}=sandbox(t);
 time('09:09:59');
 assert.match((await call('observe'))[0].status,/未实测/);assert.ok(!fs.existsSync(dir));
 time('09:10:00');
 const seen=await call('observe');
 assert.deepEqual(seen.map(x=>x.checkpoint),['start','09:15:00','09:25:20','09:30:00','09:40:00','09:45:00']);
 assert.ok(seen.every(x=>x.metrics.records===0&&x.metrics.auction===null));
 const file=path.join(dir,'window.json');
 assert.equal(fs.statSync(file).mode&0o777,0o600);
 assert.deepEqual(JSON.parse(fs.readFileSync(file)),{from:at('09:10:00'),to:at('09:45:00')});
 assert.deepEqual(fs.readdirSync(dir),['window.json']);
 assert.match((await call('observe'))[0].status,/未实测/);
 const sample={type:'index',sample:{receivedAt:at('09:32:00')}};
 const raw=path.join(dir,sample.sample.receivedAt+'-'+digest(sample)+'.json');
 fs.writeFileSync(raw,JSON.stringify(sample),{mode:0o600});
 const [summary]=await call('summary');
 assert.equal(summary.indexRecords,1);assert.equal(summary.metrics.records,0);
 fs.writeFileSync(raw,'{}');
 await assert.rejects(call('summary'));
});
