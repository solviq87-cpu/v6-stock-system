'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {privateWatchJournalFile,watchJournalOptions,commitHttpWatchJournal,
 journalCommitGate,assertCleanPayload}=require('../src/server/http-watch-journal');
const {readWatchJournal}=require('../src/core/research-watch-journal');
const pipeline=fs.readFileSync(path.join(__dirname,'../src/core/eight-point-research-pipeline.js'),'utf8');
const worker=fs.readFileSync(path.join(__dirname,'../src/server/research-worker.js'),'utf8');
const DAY='2026-12-24';
function privateDir(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'http-watch-journal-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return dir;
}
function payload(){
 return {history:{source:'imported',provider:'declared-historical-source',
  datasetId:'declared-2026-001',asOf:DAY},validatePublicRules:false};
}
function state(symbol='600001'){
 return {symbol,stage:'observe',streak:1,misses:0,lastSeen:DAY,
  dataStatus:'observed-research-only',matched:[],riskIds:[],reason:'研究观察'};
}
function flow(states=[state()]){
 return {asOf:DAY,dimensions:{testing:{marketDataReviewReady:true,accountReconciled:true},
  stock:{status:'historical-research-only',watchStates:states}}};
}
test('no server-side opt-in means no path, no options and no write',t=>{
 const dir=privateDir(t),env={};
 assert.equal(privateWatchJournalFile(env),null);
 assert.deepEqual(watchJournalOptions(payload(),env),{});
 assert.equal(commitHttpWatchJournal(payload(),flow(),env),null);
 assert.equal(fs.existsSync(path.join(dir,'research-watch-journal.json')),false);
});
test('the private volume is the original user-settings authority, not a client path',t=>{
 const dir=privateDir(t),env={V6_USER_SETTINGS_DIR:dir};
 assert.equal(privateWatchJournalFile(env),path.join(dir,'research-watch-journal.json'));
 for(const bad of [path.join(dir,'public'),'relative/path']){
  assert.throws(()=>privateWatchJournalFile({V6_USER_SETTINGS_DIR:bad}));
 }
});
test('client payload cannot inject a private path or credential field',()=>{
 for(const key of ['watchJournal','watchStateFile','privateRoot','watchStatePath',
  'V6_USER_SETTINGS_DIR','holdingWatchFile','token','apiKey','password','brokerAccount']){
  assert.throws(()=>assertCleanPayload({...payload(),[key]:'x'}),/不接受客户端私有路径或凭据/);
 }
});
test('the commit gate mirrors the original offline CLI conditions',()=>{
 const p=payload(),f=flow();
 assert.equal(journalCommitGate(f,p),true);
 for(const [label,change] of [
  ['source',x=>x.history.source='simulation'],['provider',x=>delete x.history.provider],
  ['datasetId',x=>delete x.history.datasetId],['asOf',x=>x.history.asOf='2026-12-23'],
  ['marketDataReviewReady',x=>x.dimensions.testing.marketDataReviewReady=false],
  ['accountReconciled',x=>x.dimensions.testing.accountReconciled=false],
  ['stock status',x=>x.dimensions.stock.status='unavailable']]){
  const a=payload(),b=flow();change(label.startsWith('source')||['provider','datasetId','asOf'].includes(label)?a:b);
  assert.equal(journalCommitGate(b,a),false,label);
 }
 assert.equal(journalCommitGate({},p),false);
});
test('a gated run writes the private journal and returns a read-only receipt',t=>{
 const dir=privateDir(t),env={V6_USER_SETTINGS_DIR:dir},p=payload(),f=flow();
 const receipt=commitHttpWatchJournal(p,f,env);
 assert.ok(receipt);
 assert.deepEqual(Object.keys(receipt.journal),['status','revision','date','digest','sourceVerifiedExternally','canNotify']);
 assert.equal(receipt.journal.status,'local-private-saved');
 assert.equal(receipt.journal.revision,1);
 assert.equal(receipt.journal.date,DAY);
 assert.match(receipt.journal.digest,/^[a-f0-9]{64}$/);
 assert.equal(receipt.journal.sourceVerifiedExternally,false);
 assert.equal(receipt.journal.canNotify,false);
 assert.deepEqual(receipt.states,f.dimensions.stock.watchStates);
 const saved=readWatchJournal(privateWatchJournalFile(env));
 assert.equal(saved.present,true);
 assert.equal(saved.revision,1);
 assert.equal(saved.date,DAY);
 assert.deepEqual(saved.states,f.dimensions.stock.watchStates);
 assert.equal(saved.canTrade,undefined);
 assert.deepEqual(watchJournalOptions(p,env).previousWatchStates,f.dimensions.stock.watchStates);
 // The receipt shape matches the strict gate consumed by buildEightPointEvidence.
 assert.ok(pipeline.includes("const journalKeys="),'原链仍有 journal 严格门');
 assert.ok(pipeline.includes('readWatchJournalReceipt(watchJournal,previousWatchStates,date)'));
});
test('same-day identical input is reused; changed input is refused without overwrite',t=>{
 const dir=privateDir(t),env={V6_USER_SETTINGS_DIR:dir},p=payload(),f=flow();
 const first=commitHttpWatchJournal(p,f,env);
 const second=commitHttpWatchJournal(p,f,env);
 assert.equal(second.journal.status,'same-day-reused');
 assert.equal(second.journal.revision,first.journal.revision);
 const changed={...payload(),note:'different-import'};
 assert.throws(()=>commitHttpWatchJournal(changed,flow(),env),/同日导入内容变更/);
 assert.equal(readWatchJournal(privateWatchJournalFile(env)).revision,1);
});
test('a run failing the gate never writes into the private volume',t=>{
 const dir=privateDir(t),env={V6_USER_SETTINGS_DIR:dir};
 const ungated=flow();ungated.dimensions.testing.marketDataReviewReady=false;
 assert.equal(commitHttpWatchJournal(payload(),ungated,env),null);
 assert.equal(commitHttpWatchJournal(payload(),{...flow(),asOf:'2026-12-23'},env),null);
 assert.equal(fs.existsSync(privateWatchJournalFile(env)),false);
});
test('the HTTP worker feeds the receipt back through the same production chain',()=>{
 assert.ok(worker.includes("require('./http-watch-journal')"));
 assert.ok(worker.includes('watchJournalOptions(workerData)'));
 assert.ok(worker.includes('commitHttpWatchJournal(workerData,result.eightPointFlow)'));
 assert.ok(worker.includes('runCompleteWorkbench(workerData,{...options,watchJournal:journal})'));
 assert.equal((worker.match(/runCompleteWorkbench\(/g)||[]).length,2);
 assert.ok(!/result\.eightPointFlow\s*=/.test(worker),'禁止事后覆写报告字段');
});
