'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createFixture}=require('./helpers/v6-studio-fixture');
const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8'),anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
const at=time=>Date.parse('2026-12-01T'+time+':00+08:00');
async function fixture(t,{time='10:30',receivedAt=at('10:30'),disk=false,closeEnabled=false}={}){
 const bars=Array.from({length:60},(_,i)=>({date:new Date(Date.parse('2026-12-01T00:00:00Z')-(59-i)*86400000).toISOString().slice(0,10),open:10,high:i===59?11:10.2,low:9.8,close:i===59?10.8:10,volume:100000,amount:1000000,pct:i===59?8:0,turnover:4}));
 const snapshot={code:'600000',rows:bars,...(receivedAt!==null?{receivedAt}:{})};
 const seed=disk?`S.klines.clear();`:`S.klines.clear();klineSet('600000',${JSON.stringify(snapshot)});`;
 const configured=closeEnabled?source.replace('const closeScanRuntime=process.env.V6_CLOSE_HISTORY_DIR',
  "process.env.V6_CLOSE_HISTORY_DIR=process.env.V6_LOCAL_BREADTH_DIR=path.join(__dirname,'no-close-batch');const closeScanRuntime=process.env.V6_CLOSE_HISTORY_DIR"):source;
 const f=await createFixture({count:1,clockOffsetMs:at(time)-Date.now(),serverSource:configured.replace(anchor,anchor+seed)});t.after(()=>f.close());
 if(disk){const dir=path.join(f.tmp,'.kline_cache');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'600000.json'),JSON.stringify(snapshot));}
 return f;
}
async function run(f){
 assert.equal((await f.request('/api/backtest','POST',{})).body.pending,true);
 for(let n=0;n<40;n++){const result=(await f.request('/api/backtest/result')).body;if(result.pending===false)return result;await new Promise(r=>setTimeout(r,25));}
 throw Error('isolated one-stock backtest did not finish');
}
const hits=result=>Object.values(result.分数段命中率).reduce((n,b)=>n+b.事件数,0);
test('117/backtest original HTTP excludes unfinished current daily outcomes from memory',async t=>{
 const f=await fixture(t),result=await run(f);assert.equal(hits(result),0,'an intraday +8% observation is not a mature close outcome');
 assert.equal(result.executionSimulated,false);assert.equal(result.calibrationCertified,false);
});
test('117/backtest closing later does not finalize the original intraday cache receipt',async t=>{
 const f=await fixture(t,{time:'16:00'});assert.equal(hits(await run(f)),0);
});
test('117/backtest original disk fallback applies the same finality rule without using file mtime',async t=>{
 const f=await fixture(t,{time:'16:00',disk:true});assert.equal(hits(await run(f)),0);
});
test('117/backtest a completed after-close observation remains included in original research',async t=>{
 const f=await fixture(t,{time:'16:00',receivedAt:at('15:30')});assert.equal(hits(await run(f)),1);
});

test('C22 starts by editor POST only, shares active identity and keeps previous result distinct',async t=>{
 const target='const result = await A.backtestAsync(universe, 40);';
 assert.ok(source.includes(target));
 const f=await createFixture({count:0,serverSource:source.replace(target,
   "while(!fs.existsSync(path.join(__dirname,'permit-score-test')))await new Promise(done=>setTimeout(done,10));"+target)});
 t.after(()=>f.close());
 const read=async()=> (await f.request('/api/backtest/result')).body;
 const start=async()=> (await f.request('/api/backtest','POST',{})).body;
 assert.equal((await f.request('/api/backtest')).status,405);
 assert.notEqual((await f.request('/api/backtest','POST',{},f.viewerToken)).body.pending,true);
 const finish=async id=>{
   fs.writeFileSync(path.join(f.tmp,'permit-score-test'),'1');
   for(let i=0;i<100;i++){
     const result=await read();
     if(!result.pending){
       assert.equal(result.runId,id);assert.equal(result.pendingRunId,null);
       fs.unlinkSync(path.join(f.tmp,'permit-score-test'));return result;
     }
     await new Promise(done=>setTimeout(done,20));
   }
   assert.fail('score did not finish');
 };
 assert.equal((await f.request('/api/backtest','POST',{token:f.token},f.viewerToken)).body.locked,true);
 assert.equal((await f.request('/api/backtest','POST',{token:f.viewerToken})).status,400);
 for(const [path,params] of [['/api/backtest',{action:'stop'}],['/api/backtest?action=stop',{}],['/api/backtest',{action:'cancel'}]]){
   assert.equal((await f.request(path,'POST',params)).status,400);
   assert.equal((await read()).pending,false);
 }
 assert.equal((await f.request('/api/backtest','POST',[])).status,400);
 assert.equal((await read()).pending,false);
 const first=await start();assert.equal(first.reused,false);assert.match(first.runId,/^[0-9a-f-]{36}$/);
 assert.deepEqual(await start(),{...first,reused:true});
 const pending=await read();assert.equal(pending.pendingRunId,first.runId);assert.equal(pending.runId,null);
 const saved=await finish(first.runId);
 for(const method of ['POST','PUT','DELETE']){
   assert.equal((await f.request('/api/backtest/result',method,null,f.viewerToken)).status,403);
   const refused=await f.request('/api/backtest/result',method,null,f.token);
   assert.equal(refused.status,405);assert.equal(refused.body.runId,undefined);
 }
 assert.deepEqual(await read(),saved);
 const second=await start();assert.notEqual(second.runId,first.runId);
 const mixed=await read();assert.equal(mixed.runId,first.runId);assert.equal(mixed.pendingRunId,second.runId);
 assert.equal((await finish(second.runId)).总样本,saved.总样本);
});

test('C22 disk cache with conflicting stock identity cannot contribute an outcome',async t=>{
 const f=await fixture(t,{time:'16:00',receivedAt:at('16:00'),disk:true});
 const file=path.join(f.tmp,'.kline_cache','600000.json');
 const snapshot=JSON.parse(fs.readFileSync(file));snapshot.rows[25].symbol='600001';
 fs.writeFileSync(file,JSON.stringify(snapshot));
 const r=await run(f);assert.equal(r.inputQuality.eligibleStocks,0);assert.equal(r.inputQuality.excludedBars,60);
});

test('C22 fresh process restores only committed results, fails closed on damage or failed replacement',async t=>{
 const f=await fixture(t,{time:'16:00',receivedAt:at('15:30')});
 const saved=await run(f),root=path.join(f.tmp,'data','score-backtest'),file=path.join(root,'latest.json');
 assert.match(saved.inputQuality.scoreVersion,/^[0-9a-f]{64}$/);
 assert.equal(fs.statSync(file).mode&0o777,0o600);
 const bytes=fs.readFileSync(file);
 const reboot=async()=>{
   const serverSource=source.replace("path.join(__dirname,'data','score-backtest')",JSON.stringify(root));
   const instance=await createFixture({count:0,serverSource,clockOffsetMs:at('16:10')-Date.now()});
   t.after(()=>instance.close());
   assert.equal((await instance.request('/api/backtest/result','GET',null,instance.viewerToken)).status,403);
   return (await instance.request('/api/backtest/result')).body;
 };
 assert.deepEqual(await reboot(),saved);
 fs.chmodSync(root,0o755);
 const failed=await run(f);
 assert.equal(failed.empty,true);assert.equal(failed.runId,null);
 assert.ok(failed.failedRunId&&failed.failedRunId!==saved.runId);
 assert.ok(failed.error&&!failed.error.includes(root));
 assert.deepEqual(fs.readFileSync(file),bytes);
 fs.chmodSync(root,0o700);
 const receipt=JSON.parse(bytes);receipt.result.高分事件频率='100.0%';
 fs.writeFileSync(file,JSON.stringify(receipt));
 const rejected=await reboot();
 assert.equal(rejected.empty,true);assert.equal(rejected.runId,null);assert.match(rejected.error,/校验/);
});

test('C22 receipt rejects future, inflated or public research and rechecks authority at publication',async t=>{
 const store=require('../src/server/score-backtest-receipt');
 const f=await fixture(t,{time:'16:00',receivedAt:at('15:30')});
 const r=await run(f),root=path.join(f.tmp,'data','score-backtest');
 t.mock.method(Date,'now',()=>at('16:02'));
 const original=store.restore(root,at('16:02'));
 assert.equal(original.runId,r.runId);
 assert.throws(()=>store.restore(root,at('15:59')));
 const archive={day:'2026-12-01',snapshotId:'f'.repeat(24),roster:3,observed:2,verifiedHistories:2,insufficient:1};
 for(const patch of [{day:'2026-11-29'},{snapshotId:'wrong'},{roster:1},{observed:1},{insufficient:0}]){
   const mismatch=structuredClone(original);
   mismatch.result.inputQuality.archive={...archive,...patch};
   assert.throws(()=>store.save(root,mismatch),/回测分母/);
 }
 for(const mutate of [
   r=>r.分数段命中率['80-100'].frequencyPct=101,
   r=>r.分数段命中率['0-39'].历史事件频率='101%',
   r=>r.高分事件频率='100.1%',
   r=>r.明细样本[1]=r.明细样本[0],
   r=>r.明细样本[0].nextDate=r.明细样本[0].date,
   r=>r.明细样本[0].hit=null,
   r=>r.明细样本[0].score=101,
   r=>Object.assign(r.明细样本[0],{nextPct:8,hit:false}),
   r=>r.明细样本[0].code='invalid'
 ]){
   const changed=structuredClone(original);mutate(changed.result);
   assert.throws(()=>store.save(root,changed),/频率|明细|评分段/);
 }
 assert.deepEqual(store.restore(root,at('16:02')),original);
 const bad=structuredClone(original);bad.result.总样本++;
 assert.throws(()=>store.save(root,bad));
 assert.throws(()=>store.save(path.join(f.tmp,'public','scores'),original));
 assert.throws(()=>store.save(root,{...original,runId:require('node:crypto').randomUUID()},()=>{throw Error('revoked');}),/revoked/);
 assert.deepEqual(store.restore(root,at('16:02')),original);
});

test('C22 midday recess uses settled history without borrowing the unfinished close; a required close still blocks',async t=>{
 const midday=await fixture(t,{time:'12:05',closeEnabled:true});
 const result=await run(midday);
 assert.equal(result.inputQuality.eligibleStocks,1);
 assert.equal(result.inputQuality.archive,undefined);
 assert.equal(hits(result),0);
 const evening=await fixture(t,{time:'16:00',closeEnabled:true});
 const failure=await run(evening);
 assert.equal(failure.empty,true);
 assert.equal(failure.runId,null);
 assert.match(failure.failedRunId,/^[a-f0-9-]{36}$/);
 assert.match(failure.error,/收盘档案/);
});
