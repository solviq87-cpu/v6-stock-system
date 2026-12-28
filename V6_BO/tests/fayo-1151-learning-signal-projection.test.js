'use strict';
// #168 SYS06 / FN099 / EV05. No real issuer, persisted history or transport.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const server=require.resolve('../server.js'),load=require('node:module').createRequire(server);
const src=fs.readFileSync(server,'utf8');
function part(start,end){
 const i=src.indexOf(start),j=src.indexOf(end,i);assert.ok(i>=0&&j>i,start);return src.slice(i,j);
}
const program=part('let signalRuleVersion;','// 存量迁移')+'\n'+part('function logSignal(','// 样本库剪枝');
const manifest=load('./src/core/signal-rule-manifest').buildSignalRuleSourceManifest(path.dirname(server));
const {quoteUseEligibility,baseQuoteEligibility}=load('./src/core/quote-observation-view');
const date='2026-11-12',at=Date.parse(date+'T10:00:00+08:00');
class Clock extends Date{constructor(...args){super(...(args.length?args:[at]));}static now(){return at;}}
const layers=['','quality','feed','feed.quality','sourceReceipt','sourceReceipt.quality'];
function layer(row,key){return key?key.split('.').reduce((v,k)=>v[k]??={},row):row;}
const background={quoteAt:at-16500,quoteFreshness:'stale',quoteMissingReason:'stale',
 baseAnalysisAllowed:true,canTrade:false,canNotify:false};
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'learning-projection-'));
 t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
 const S={learn:{signals:[],buckets:{}}};
 const c=vm.createContext({S,Date:Clock,path,fs,__dirname:path.dirname(server),require:load,Buffer,
  SignalEvidence:load('./src/core/signal-evidence-chain'),SignalJournal:load('./src/core/production-signal-journal'),
  SIGNAL_RULE_SOURCE_MANIFEST:manifest,SIGNAL_RULE_SOURCE_HASH:manifest.fingerprint,
  process:{env:{V6_SIGNAL_EVIDENCE_DIR:dir,V6_NEWS_EVIDENCE_DIR:path.join(dir,'news')}},console:{log(){},error(){}},
  tick(){},isTradeDay:()=>true,todayStr:()=>date.replaceAll('-',''),pruneSignals(){},saveLearn(){return true;},
  fusedProb:()=>({prob:74,model:60,emp:100,la:null,delta:0,valueKind:'ranking-score',target:'ztToday'}),
  krowsOf:()=>[],probKindOf:()=>'score'});
 vm.runInContext(program,c);
 let n=0;
 return (key,patch,phase='stable',base={})=>{
  const code=String(++n).padStart(6,'0');
  const row={code,price:10,pct:1,quoteAt:at-800,receivedAt:at-500,quoteSource:'eastmoney',
    quoteFreshness:'recent-unverified',canNotify:true,canTrade:true,...base};
  const envelope=layer(row,key);
  if(phase!=='later')Object.assign(envelope,patch);
  const first=base.baseAnalysisAllowed?baseQuoteEligibility(row,at).screeningEligible:quoteUseEligibility(row,at).canTrade;
  const extra=c.learningSignalExtra(row);
  if(phase==='later')Object.assign(envelope,patch);
  if(phase==='earlier')for(const k of Object.keys(patch))delete envelope[k];
  if(phase==='array')envelope.negativeEvidence.splice(0,1,'status:quoteStatus');
  const final=base.baseAnalysisAllowed?baseQuoteEligibility(row,at).screeningEligible:quoteUseEligibility(row,at).canTrade;
  const result=c.logSignal('pool',code,'测试',row.price,55,extra),sample=S.learn.signals.at(-1);
  assert.equal(result.evidenceArchiveStatus,'archived');
  assert.equal(sample.signalId,result.signalId);
  const hits=c.SignalJournal.readEvidence(dir,{date,code,id:sample.signalId}).records;
  assert.equal(hits.length,1);
  const saved=hits[0].evidence;
  assert.equal(saved.evidenceFingerprint,sample.evidenceFingerprint);
  assert.equal(saved.canTrade,false);
  return {first,final,sample,quality:saved.inputs.qualityEvidence,quote:saved.quote,
   gap:saved.missingReasons.includes('QUOTE_USE_NOT_ELIGIBLE_OR_UNKNOWN')};
 };
}
test('the earlier and the final receipt each retain an independent veto through journal readback',t=>{
 const run=fixture(t),leaks=[];let probes=0;
 for(const key of layers)for(const [field,value] of Object.entries({
    publishedAt:at+1,firstKnownAt:at+1,validUntil:at-1,withdrawn:true,sourceConflict:true,partial:true,
    ...(key?{complete:false,valid:false,symbol:'600001',quoteAt:at-1,receivedAt:at+1}:{})
 })){
  for(const phase of ['earlier','later']){
   const {first,final,sample,quality,gap}=run(key,{[field]:value},phase);
   assert.equal(first,phase==='later',key+' '+field);
   assert.equal(final,phase==='earlier',key+' '+field);
   ++probes;
   if(!sample.void||sample.voidReason!=='ORIGINAL_QUOTE_NOT_ELIGIBLE'||quality.canTrade||quality.canNotify||!gap)
    leaks.push([phase,key,field]);
  }
 }
 t.diagnostic(JSON.stringify({probes,promoted:leaks.length}));
 assert.deepEqual(leaks,[]);
});
test('local stale instant projections keep base research only, never bypassing supplier screening restrictions',t=>{
 const run=fixture(t),leaks=[];let probes=0;
 const good=run('',{},'stable',background);
 assert.equal(good.sample.void,false);assert.equal(good.quality.canTrade,false);assert.equal(good.quality.canNotify,false);
 for(const key of layers.slice(1))for(const [field,value] of Object.entries({
   baseAnalysisAllowed:false,currentSourceConfirmed:false,quoteScreeningVeto:true,canNotify:false,revoked:true
 })){
  const {first,final,sample,quality}=run(key,{[field]:value},'earlier',background);
  assert.equal(first,false);assert.equal(final,true);
  ++probes;
  if(!sample.void||quality.canTrade||quality.canNotify)leaks.push([key,field]);
 }
 t.diagnostic(JSON.stringify({probes,promoted:leaks.length}));
 assert.deepEqual(leaks,[]);
});
test('same-time receipts remain eligible and a notification preference alone cannot void the sample',t=>{
 const run=fixture(t);
 for(const key of layers){
  const patch={publishedAt:at,validUntil:at,complete:true,valid:true};
  const good=run(key,patch);
  assert.equal(good.sample.void,false);assert.equal(good.quality.canTrade,true);assert.equal(good.quality.canNotify,true);
  const restricted=run(key,{...patch,canNotify:false},'earlier');
  assert.equal(restricted.sample.void,false);assert.equal(restricted.quality.canTrade,true);
  assert.equal(restricted.quality.canNotify,false,key);
 }
 const array=run('',{negativeEvidence:['flag:revoked']},'array');
 assert.deepEqual(array.quote.negativeEvidence,['flag:revoked']);
});
