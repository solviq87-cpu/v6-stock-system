'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {makeScenario,read,at,fingerprintDir}=require('./helpers/fayo-forward-fixture.cjs');
const {inspectLearningRuntime}=require('../src/core/learning-runtime-preflight');
const {readProgress}=require('../src/core/factor-forward-progress');
const {hash}=require('../src/core/factor-maturity-manifest');
const daily=require('../scripts/factor-daily-research').main;
const setup=t=>{const s=makeScenario({root:path.resolve(__dirname,'..')});t.after(s.cleanup);return s;};
const write=(file,data)=>fs.writeFileSync(file,JSON.stringify(data),{mode:0o600});
const preflight=(s,now)=>inspectLearningRuntime({now,env:{
 V6_FACTOR_AGENT_DIR:s.config.outputDir,V6_FACTOR_AGENT_CONFIG_FILE:s.file}});
const reseal=(file,changes)=>{
 const {integrity,...body}=read(file);
 Object.assign(body,changes);
 write(file,{...body,integrity:hash(body)});
};

test('SYS46 STR08 三份原始输入各按其截止时刻核对，矛盾声明在两个研究命令落盘前拒绝',async t=>{
 const s=setup(t),{now,history,day}=s.prepare(0);
 const picks=read(s.cycle.picksFile),factors=read(s.cycle.factorsFile);
 const file=path.join(s.dir,'daily.json');
 write(file,s.cycle);
 for(const [kind,field,value] of [
  ['historyFile','stocks.0.bars.44.firstObservedAt',null],
  ['historyFile','stocks.0.bars.44.firstObservedAt',at(day,'14:59:59')],
  ['historyFile','stocks.0.bars.44.firstObservedAt',history.observedAt+1],
  ['historyFile','stocks.0.bars.44.firstObservedAt',day+'T16:03:00.0001+08:00'],
  ['historyFile','stocks.0.bars.44.firstObservedAt',now+1],
  ['historyFile','stocks.0.bars.44.code','600002'],
  ['historyFile','stocks.0.bars.44.quality',{status:'retracted'}],
  ['historyFile','stocks.0.bars.44.eligibleForPromotion',true],
  ['picksFile','items.0.hit.0.knownAt',picks.asOf+1],
  ['picksFile','items.0.hit.0.code','600002'],
  ['picksFile','items.0.hit.0.status','revoked'],
  ['picksFile','items.0.canTrade',true],
  ['picksFile','productionWeightsChanged',true],
  ['factorsFile','rows.0.feed.stale',true],
  ['factorsFile','rows.0.feed.datasetId','different'],
  ['factorsFile','rows.0.feed.feedStatus',' WITHDRAWN '],
  ['factorsFile','rows.0.feed.autoPromotion',true],
  ['factorsFile','rows.0.industryEvidence.availableAt',factors.asOf+1],
  ['factorsFile','rows.0.factorEvidence.sectorHeatScore.canNotify',true]
 ]){
  const src=s.cycle[kind],original=fs.readFileSync(src),data=JSON.parse(original);
  const parts=field.split('.'),key=parts.pop();
  parts.reduce((x,k)=>x[k],data)[key]=value;
  write(src,data);
  const before=fingerprintDir(s.dir);
  for(const result of [await s.preview(now),await s.apply(now),await daily(['capture',file,'--apply'],{now})]){
   assert.equal(result.status,'blocked-research-provenance',field);
   assert.equal(result.canTrade,false);
  }
  assert.equal(fingerprintDir(s.dir),before);
  fs.writeFileSync(src,original);
 }
 assert.equal(s.captures().length,0);
 Object.assign(history.stocks[0].bars.at(-1),{firstObservedAt:history.observedAt,stale:false});
 history.stocks[1].bars.at(-1).firstObservedAt=day+'T15:00:00+08:00';
 picks.items[0].hit[0].knownAt=picks.asOf;
 picks.items[0].tradeEligible=true;
 factors.rows[0].industryEvidence.availableAt=factors.asOf;
 write(s.cycle.historyFile,history);write(s.cycle.picksFile,picks);write(s.cycle.factorsFile,factors);
 const event=await s.apply(now);
 assert.equal(event.forward60.status,'recorded');
 assert.equal(event.forward60.canTrade,false);
});

test('SYS46 总数相同也要核实 T+60 分项，缺少计数凭据的旧档不得重跑或追认',async t=>{
 const s=setup(t);
 await s.apply(s.prepare(0).now);
 const {now,history}=s.prepare(60);
 history.stocks[0].corporateActions=[s.days[56]];
 Object.assign(history.stocks[1].bars.at(-1),{suspended:true,volume:0});
 const bars=history.stocks[2].bars,close=bars.find(b=>b.date===s.days[0]).close;
 Object.assign(bars.at(-1),{open:close,high:close,low:close,close});
 write(s.cycle.historyFile,history);
 const event=await s.apply(now),p=event.forward60;
 assert.deepEqual([p.observed,p.missingOrSuspended,p.corporateAction,p.recorded,p.missing],[4,1,1,1,59]);
 assert.equal(s.state().report.records.filter(r=>r.windows.at(-1).priceReturnPct===0).length,1);
 const file=path.join(s.config.outputDir,'forward-60',event.eventFingerprint+'.json');
 const original=fs.readFileSync(file),proof=file+'.counts',saved=fs.readFileSync(proof);
 assert.equal(fs.statSync(proof).mode&0o777,0o600);
 async function check(status){
  const before=fingerprintDir(s.dir);
  assert.equal(readProgress(s.config,event,now).status,status);
  assert.equal((await preflight(s,now+1)).forward60.status,status);
  assert.equal(fingerprintDir(s.dir),before);
 }
 await check('recorded');
 reseal(file,{observed:6,missingOrSuspended:0,corporateAction:0});
 await check('unverified');
 fs.writeFileSync(file,original);
 fs.unlinkSync(proof);
 await check('unverified');
 assert.equal((await s.apply(now+1)).status,'unchanged');
 assert.equal(fs.existsSync(proof),false);
 fs.writeFileSync(proof,saved,{mode:0o600});
 await check('recorded');
});

test('SYS46 后续日期同值异输入的冻结回执不能继承原进度，恢复原件后可复核',async t=>{
 const s=setup(t);
 const first=s.prepare(0);
 await s.apply(first.now);
 const {now,day}=s.prepare(1);
 for(const file of [s.cycle.picksFile,s.cycle.factorsFile]){
  const values=JSON.parse(fs.readFileSync(file),(k,v)=>['timestamp','asOf'].includes(k)?v+now-first.now:v);
  write(file,values);
 }
 const event=await s.apply(now);
 assert.equal(event.forward60.frozenDays,2);
 const receipt=path.join(s.cycle.captureDir,'receipt-'+day+'.json'),saved=fs.readFileSync(receipt);
 reseal(receipt,{inputFingerprint:hash('separate synthetic input')});
 assert.equal(readProgress(s.config,event,now).status,'unverified');
 assert.equal((await preflight(s,now+1)).forward60.status,'unverified');
 fs.writeFileSync(receipt,saved);
 assert.equal(readProgress(s.config,event,now).status,'recorded');
});

test('SYS46 前向日线终值与成交时刻分开，拒绝修订晚到、接收倒序和未经收盘确认的输入',async t=>{
 const s=setup(t),{now,history,day}=s.prepare(0);
 const picks=read(s.cycle.picksFile),factors=read(s.cycle.factorsFile);
 const last=history.stocks[0].bars.at(-1),close=at(day,'15:00:00');
 const file=path.join(s.dir,'daily-clock.json');
 write(file,s.cycle);
 for(const [key,change] of [
  ['historyFile',x=>x.stocks[0].bars.at(-1).priceKnownAt=history.observedAt+1],
  ['historyFile',x=>x.stocks[0].bars.at(-1).knownAt=close-1],
  ['historyFile',x=>x.stocks[0].bars.at(-1).final=false],
  ['historyFile',x=>x.stocks[0].bars.at(-1).quoteAt=history.observedAt+1],
  ['historyFile',x=>Object.assign(x.stocks[0].bars.at(-1),{receivedAt:history.observedAt,recordedAt:history.observedAt-1})],
  ['picksFile',x=>x.items[0].hit[0].amountKnownAt=picks.asOf+1],
  ['factorsFile',x=>x.rows[0].industryEvidence.revisedAt=factors.asOf+1],
  ['factorsFile',x=>x.rows[0].feed.factorsPublishedAt=factors.asOf+1]
 ]){
  const src=s.cycle[key],before=fs.readFileSync(src),x=JSON.parse(before);
  change(x);write(src,x);
  const fingerprint=fingerprintDir(s.dir);
  for(const call of [()=>s.preview(now),()=>s.apply(now),()=>daily(['capture',file,'--apply'],{now})]){
   const r=await call();
   assert.equal(r.status,'blocked-research-provenance',String(change));
   assert.equal(r.canTrade,false);
   assert.equal(fingerprintDir(s.dir),fingerprint);
  }
  fs.writeFileSync(src,before);
 }
 assert.equal(s.captures().length,0);
 Object.assign(last,{priceKnownAt:history.observedAt,knownAt:close,receivedAt:history.observedAt,
  recordedAt:history.observedAt,quoteAt:close-120000,sourceTimestamp:null,closed:true,final:true});
 write(s.cycle.historyFile,history);
 assert.equal((await s.apply(now)).forward60.status,'recorded');
});
