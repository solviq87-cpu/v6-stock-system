'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {makeScenario,steps,read,fingerprintDir}=require('./helpers/fayo-forward-fixture.cjs');
const {inspectLearningRuntime}=require('../src/core/learning-runtime-preflight');
const {readProgress,recordProgress}=require('../src/core/factor-forward-progress');
const {hash}=require('../src/core/factor-maturity-manifest');
const setup=t=>{const s=makeScenario({root:path.resolve(__dirname,'..')});t.after(s.cleanup);return s;};
const configOf=s=>({V6_FACTOR_AGENT_DIR:s.config.outputDir,V6_FACTOR_AGENT_CONFIG_FILE:s.file});
const progressPath=(s,v)=>path.join(s.config.outputDir,'forward-60',v.eventFingerprint+'.json');

test('SYS46 原命令跨年冻结、观察、日历到期、去重和两张卡的权限声明',async t=>{
 const s=setup(t);
 const {learningCardFacts}=await import('../public/nova/learning-readout.mjs');
 let event;
 for(const [i,k] of steps.entries()){
  const {now}=s.prepare(k);
  const tree=fingerprintDir(s.dir);
  await s.preview(now);
  assert.deepEqual(fingerprintDir(s.dir),tree);
  event=await s.apply(now);
  assert.equal(event.status,'research-cycle-completed-not-certified');
  const p=event.forward60;
  assert.equal(p.status,'recorded');
  assert.equal(p.frozenDays,1);assert.equal(p.signals,6);
  assert.deepEqual([p.elapsed,p.recorded,p.missing],[k,i,k-i]);
  assert.equal(p.targetDay,k===60?'2027-02-17':null);
  assert.equal(p.immature,k===60?0:6);
  assert.equal(p.observed,k===60?6:0);
  for(const key of ['verifiedLive','prospectiveCertified','canTrade','canNotify','autoPromotion','eligibleForPromotion','productionWeightsChanged'])
   assert.equal(p[key],false);
  assert.equal(fs.statSync(progressPath(s,event)).mode&0o777,0o600);
  const before=fingerprintDir(s.dir);
  assert.equal((await s.apply(now+1)).status,'unchanged');
  const r=await inspectLearningRuntime({now:now+1,env:configOf(s)});
  assert.deepEqual(r.forward60,p);
  assert.deepEqual(fingerprintDir(s.dir),before);
  const realNow=Date.now;t.mock.method(Date,'now',()=>now+100);
  try{
   const show=(id,value)=>learningCardFacts(id,{'/api/research/learning-runtime':{ok:true,result:{...r,forward60:value}}}).join(' ');
   for(const id of ['C21','C32']){
    const lines=show(id,p);
    assert.ok(lines.includes('逐日归档 '+i+' 天，缺 '+(k-i)+' 天'),lines);
    assert.match(lines,/成熟的独立信号日不足/);
    assert.match(lines,k===60?/可核价格 6 条/:/尚未到期/);
    for(const bad of [{autoPromotion:true},{observed:99},{recorded:100},{asOf:'2099-01-01'},{prospectiveCertified:true}]){
     const suspect=show(id,{...p,...bad});
     assert.doesNotMatch(suspect,/可核价格|逐日归档/);
     assert.match(suspect,/尚无可核对/);
    }
   }
  }finally{Date.now=realNow;t.mock.restoreAll();}
 }
 assert.equal(s.captures().length,1);assert.equal(s.archives().length,5);
 assert.equal(event.forward60.recorded,4);
});
test('SYS46 持久回执必须对应原学习记录，损坏或未来数据不能冒充已核验',async t=>{
 const s=setup(t),{now}=s.prepare(0),v=await s.apply(now),file=progressPath(s,v);
 assert.equal(readProgress(s.config,v,now-1).status,'unavailable');
 const saved=read(file),{integrity,...body}=saved;
 for(const change of [{asOf:'2026-11-17'},{eventFingerprint:'c'.repeat(64)},{eligibleForPromotion:true},
    {observed:6,immature:0},{signals:null},{autoPromotion:true}]){
  const bad={...body,...change};fs.writeFileSync(file,JSON.stringify({...bad,integrity:hash(bad)}));
  assert.equal(readProgress(s.config,v,now).status,'unverified');
 }
 fs.writeFileSync(file,'{}');
 assert.equal(readProgress(s.config,v,now).status,'unverified');
 const retry=recordProgress(s.config,v,now);
 assert.equal(retry.forward60.status,'unverified');
 assert.equal(fs.readFileSync(file,'utf8'),'{}');
 assert.equal(s.status(now).eventFingerprint,v.eventFingerprint);
});
test('SYS46 缺交易日日线不能靠顺延成熟，研究原件留存',async t=>{
 const s=setup(t);
 await s.apply(s.prepare(0).now);
 const {now}=s.prepare(5,{omit:[s.days[2]]});
 const event=await s.apply(now);
 assert.notEqual(event.forward60?.status,'recorded');
 assert.equal(s.captures().length,1);
 assert.notEqual(event.forward60?.eligibleForPromotion,true);
});
test('SYS46 六股共同多出元旦或少一个开市日时，两个原命令均在归档前停止',async t=>{
 const daily=require('../scripts/factor-daily-research').main;
 for(const mode of ['holiday','missing']){
  const s=setup(t);
  for(const k of [0,1,5])assert.equal((await s.apply(s.prepare(k).now)).forward60.status,'recorded');
  const {now,history}=s.prepare(59,{omit:mode==='missing'?['2027-01-04']:[]});
  if(mode==='holiday'){
   for(const stock of history.stocks){
    const n=stock.bars.findIndex(x=>x.date==='2026-12-31');
    assert.ok(n>=0);
    stock.bars.splice(n+1,0,{...stock.bars[n],date:'2027-01-01'});
   }
   fs.writeFileSync(s.cycle.historyFile,JSON.stringify(history));
  }
  const cycleFile=path.join(s.dir,'daily.json');
  fs.writeFileSync(cycleFile,JSON.stringify(s.cycle),{mode:0o600});
  const files=fingerprintDir(s.dir);
  assert.equal((await s.preview(now)).status,'blocked-session-calendar');
  assert.equal((await s.apply(now)).status,'blocked-session-calendar');
  assert.equal((await daily(['observe',cycleFile,'--apply'],{now})).status,'blocked-session-calendar');
  const runtime=await inspectLearningRuntime({env:configOf(s),now});
  assert.equal(runtime.overall,'blocked');
  assert.equal(runtime.nextAction,'check-session-calendar');
  assert.deepEqual(fingerprintDir(s.dir),files);
  assert.equal(s.state().report.asOf,s.days[5]);
  const corrected=await s.apply(s.prepare(59).now);
  assert.equal(corrected.forward60.immature,6);
  assert.equal((await s.apply(s.prepare(60).now)).forward60.observed,6);
 }
});
test('SYS46 切换研究源、归档丢失或自洽错误计数都不能冒用旧进度',async t=>{
 const s=setup(t),other=setup(t);
 await s.apply(s.prepare(0).now);
 const {now}=s.prepare(1),v=await s.apply(now),file=progressPath(s,v);
 const show=async()=> (await inspectLearningRuntime({env:configOf(s),now:now+1})).forward60?.status;
 assert.equal(await show(),'recorded');
 other.prepare(1);
 fs.writeFileSync(s.file,JSON.stringify({...s.config,cycle:other.cycle}));
 assert.notEqual(await show(),'recorded');
 fs.writeFileSync(s.file,JSON.stringify(s.config));
 const original=read(file),{integrity,...p}=original;
 Object.assign(p,{elapsed:60,recorded:60,missing:0,observed:6,immature:0,targetDay:s.days[1]});
 fs.writeFileSync(file,JSON.stringify({...p,integrity:hash(p)}));
 assert.equal(await show(),'unverified');
 fs.writeFileSync(file,JSON.stringify(original));
 assert.equal(await show(),'recorded');
 fs.unlinkSync(path.join(s.archivesDir,s.archives()[1]));
 assert.notEqual(await show(),'recorded');
});
test('SYS46 私有配置权限与预检一致，不能在拒绝后执行采样',async t=>{
 const s=setup(t),{now}=s.prepare(0);
 fs.chmodSync(s.file,0o644);
 const before=fingerprintDir(s.dir);
 assert.throws(()=>s.apply(now),/0600/);
 assert.deepEqual(fingerprintDir(s.dir),before);
});
test('SYS46 停牌和公司行动分别计数，不用零收益代填',async t=>{
 const s=setup(t);
 await s.apply(s.prepare(0).now);
 const {now,history}=s.prepare(60);
 history.stocks[0].corporateActions=[s.days[50]];
 Object.assign(history.stocks[1].bars.at(-1),{suspended:true,volume:0});
 fs.writeFileSync(s.cycle.historyFile,JSON.stringify(history));
 const p=(await s.apply(now)).forward60;
 assert.deepEqual([p.observed,p.missingOrSuspended,p.corporateAction,p.recorded],[4,1,1,1]);
 assert.equal(p.eligibleForPromotion,false);
});
test('SYS46 模拟和撤回标志不能因投影丢失，历史行、选股、因子和来源均须核对',async t=>{
 const s=setup(t);
 const {now}=s.prepare(0);
 for(const [kind,field,value] of [
  ['factorsFile','simulated',true],['factorsFile','feed.simulated',true],
  ['factorsFile','rows.0.feed.synthetic',true],['factorsFile','rows.0.feed.mode','simulation'],
  ['picksFile','items.0.simulated',true],['picksFile','items.0.hit.0.withdrawn',true],
  ['historyFile','stocks.0.bars.44.isMock',true],['historyFile','stocks.0.bars.44.sourceConflict',true]]){
  const file=s.cycle[kind],original=fs.readFileSync(file),x=JSON.parse(original);
  const names=field.split('.'),last=names.pop();
  names.reduce((obj,key)=>obj[key],x)[last]=value;
  fs.writeFileSync(file,JSON.stringify(x));
  const gate=await s.apply(now);
  assert.equal(gate.status,'blocked-research-provenance',field);
  assert.equal(s.captures().length,0);assert.equal(s.archives().length,0);
  const r=await inspectLearningRuntime({env:configOf(s),now});
  assert.equal(r.nextAction,'check-research-provenance');
  fs.writeFileSync(file,original);
 }
 const data=read(s.cycle.factorsFile);
 data.rows[0].feed.synthetic=false;
 fs.writeFileSync(s.cycle.factorsFile,JSON.stringify(data));
 assert.equal((await s.apply(now)).forward60.status,'recorded');
});
test('SYS46 重命名首个观察日为冻结日后，回执不得继续计数',async t=>{
 const s=setup(t);
 for(const k of [0,1,5])await s.apply(s.prepare(k).now);
 const file=path.join(s.archivesDir,s.archives()[1]);
 fs.renameSync(file,file.replace('2026-11-17','2026-11-16'));
 const v=await s.apply(s.prepare(60).now);
 assert.notEqual(v.forward60?.status,'recorded');
});
