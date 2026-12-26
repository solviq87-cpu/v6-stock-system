'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {runPreflight,parse}=require('../scripts/v6-release-preflight');
const dates=Array.from({length:40},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10));
const history={source:'fixture',asOf:dates.at(-1),splitDay:33,stocks:[{code:'000001',bars:dates.map((date,i)=>({date,open:10+i*.1,high:11+i*.1,low:9+i*.1,close:10+i*.1,volume:10000}))}]};
test('统一上线门禁对 11 大工程逐项核验源码，但绝不自行签署生产完成',()=>{
 const r=runPreflight();assert.equal(r.workstreams.length,11);assert.equal(r.workstreamsWithCodeEvidence,11);assert.equal(r.codeChecksPassed,true);assert.equal(r.productionReady,false);assert.ok(r.workstreams.every(x=>x.productionAccepted===false&&x.externalBlocker));
});
test('离线实际运行与确定性重放可加入统一预检，但不会提升实盘资格',t=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'v6-preflight-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));
 const historyPath=path.join(d,'history.json');fs.writeFileSync(historyPath,JSON.stringify(history));
 const r=runPreflight({historyPath,outputRoot:path.join(d,'runs')});
 assert.equal(r.offlineRuntime.verified,true);assert.equal(r.offlineRuntime.archiveReplay,true);assert.equal(r.productionReady,false);
});
test('预检命令行拒绝重复参数与缺少必要文件位置',()=>{
 assert.equal(parse(['--strict'])['--strict'],true);
 assert.throws(()=>parse(['--history']),/未知或缺失/);
 assert.throws(()=>parse(['--out','/tmp/a','--out','/tmp/b']),/未知或缺失/);
});
test('预检显式呈现验收计数、外部阻断与第八节未知项，不把结构通过冒充证据齐全',()=>{
 const r=runPreflight();
 assert.equal(r.evidenceComplete,false);assert.equal(r.releaseReady,false);
 assert.equal(typeof r.acceptanceInventory.acceptedFeatureTasks,'number');
 assert.ok(r.externalBlockers.length>0);
 assert.ok(Object.values(r.section8).every(v=>v==='unknown'));
 assert.ok(r.workstreams.every(x=>x.files.every(f=>!f.exists||(f.size>0&&/^[a-f0-9]{64}$/.test(f.sha256)))));
});
test('孤儿证据参数被拒绝，缺失离线输入结构化失败而非崩溃或误绿',t=>{
 assert.throws(()=>runPreflight({snapshotsPath:'/x'}),/不能脱离/);
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'v6-preflight-missing-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));
 const r=runPreflight({historyPath:path.join(d,'nope.json'),outputRoot:path.join(d,'runs')});
 assert.equal(r.offlineRuntime.verified,false);assert.equal(r.codeChecksPassed,false);assert.equal(r.productionReady,false);
});

test('C35 rejects missing, ambiguous or stale selection without enqueuing the pending batch',async t=>{
 const {createFixture}=require('./helpers/v6-studio-fixture');
 const fixture=await createFixture({count:0});t.after(()=>fixture.close());
 const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
 const file='isolated.md',url='/api/release/publish';
 fs.writeFileSync(path.join(fixture.tmp,'release_box_sync.json'),JSON.stringify({at:Date.now(),requests:[{file,status:'pending'},{file:'old.md',status:'verified'}]}));
 for(const payload of [{},{files:[]},{files:42},{files:[file,file]},{files:['']},{files:['old.md']},{files:['absent.md']},{files:[file],force:'false'}]){
  const result=await fixture.request(url,'POST',payload);
  assert.equal(result.body.ok,false);
  assert.notEqual(result.body.queued,true);
 }
 const dir=path.join(fixture.tmp,'release_command.d');
 assert.deepEqual(fs.existsSync(dir)?fs.readdirSync(dir):[],[]);
});
