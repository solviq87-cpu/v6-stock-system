'use strict';
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root='/workspace/scratch/0b55d9319a70/news-digest-worktree/V6_BO';
const file=path.join(root,'tests/assistant-news-digest-producer.test.js'),source=fs.readFileSync(file,'utf8');
const cut=source.indexOf("for(const kind of ['daily'");assert.ok(cut>0);
const loaded=new Module(file,module);loaded.filename=file;loaded.paths=Module._nodeModulePaths(path.dirname(file));
loaded._compile(source.slice(0,cut)+'\nmodule.exports={fixture};',file);
const cleanup=[],fixture=options=>loaded.exports.fixture({after:fn=>cleanup.push(fn)},options),results=[];
(async()=>{try{
 {
  const f=fixture({preferences:{enabled:true,mode:'custom',categories:{portfolio:false}}});
  f.load([f.raw()]);for(const file of Object.values(f.files))fs.unlinkSync(file);
  f.invoke();await f.dispatch();
  assert.equal(f.sent.length,1);assert.equal(f.accountReads,0);assert.equal(f.paperReads,0);
  assert.equal(f.publicCalls,0);assert.equal(f.quota.total,0);
  assert.doesNotMatch(f.sent[0],/模拟盘|持仓|A·跟单盘|B·预选盘/);
  assert.ok(Object.values(f.files).every(file=>!fs.existsSync(file)));
  results.push({case:'news-only-with-missing-original-books-still-uses-original-private-queue',ok:true,gatewayCalls:1,accountReads:0,legacyProjectionReads:0,booksRecreated:false,ordinaryQuota:0});
 }
 {
  const f=fixture();f.hold('000001');
  const original=f.raw(),unheld=f.raw({code:'outside-summary-unheld',title:'公司拟减持股份',stockList:['1.600000'],showTime:'2026-11-29T01:00:00Z'});
  f.load([original,unheld]);f.invoke();
  assert.equal(f.jobs.length,1);assert.match(f.jobs[0].text,/当前持仓无利空标的/);
  assert.doesNotMatch(f.jobs[0].text,/持仓踩利空/);
  const counts=[f.S.news.badAll.length,f.S.news.goodAll.length,f.S.news.neutralAll.length];
  f.load([original,f.raw({code:'outside-summary-new-held',title:'公司拟减持股份',stockList:['0.000001'],showTime:'2026-11-29T01:00:00Z'})]);
  assert.deepEqual([f.S.news.badAll.length,f.S.news.goodAll.length,f.S.news.neutralAll.length],counts);
  await f.dispatch();assert.equal(f.sent.length,0);assert.equal(f.publicCalls,0);assert.equal(f.queue.stats().retried,0);
  f.invoke();await f.dispatch();assert.equal(f.jobs.length,1,'original admitted daily reservation is retained');
  results.push({case:'new-held-risk-outside-summary-with-equal-archive-counts-blocks-queued-clear-claim',ok:true,gatewayCalls:0,queueRetries:0,originalDailyReservationRetained:true});
 }
 const files=['server.js','src/server/assistant-news-digest-producer.js','tests/assistant-news-digest-producer.test.js'];
 const report={reviewedAt:new Date().toISOString(),scope:'P17 only; original VM entry, actual private queue, original journal/account services and isolated gateway; no runtime edits or real external send',results,
  sources:files.map(relative=>({path:path.join(root,relative),sha256:createHash('sha256').update(fs.readFileSync(path.join(root,relative))).digest('hex')})),confirmedDefects:[]};
 fs.writeFileSync('/workspace/scratch/0b55d9319a70/validation/producer-review/news-digest-independent-review.json',JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({passed:results.length,failed:0,confirmedDefects:0,report:'validation/producer-review/news-digest-independent-review.json'}));
}finally{for(const fn of cleanup.reverse())fn();}})().catch(error=>{console.error(error);process.exitCode=1;});
