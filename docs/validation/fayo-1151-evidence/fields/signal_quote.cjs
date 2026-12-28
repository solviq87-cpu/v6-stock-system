#!/usr/bin/env node
'use strict';
// #168 SYS06 / EV05 / FN099. No real signals or users. Preserve the source
// row and compare its existing quote decision with the stored decision.
// Run with Node 22 from V6_BO. No transport, notification or external source.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const path=require('node:path'),os=require('node:os');
const script=path.resolve('server.js'),src=fs.readFileSync(script,'utf8');
const exact=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert(i>=0&&j>i);return src.slice(i,j);};
const load=require('node:module').createRequire(script);
const gate=load('./src/core/quote-observation-view').quoteUseEligibility;
const E=load('./src/core/signal-evidence-chain'),J=load('./src/core/production-signal-journal');
const date='2026-12-25',at=Date.parse(date+'T10:42:00+08:00');
class Clock extends Date{constructor(...args){super(...(args.length?args:[at]));}static now(){return at;}}
const raw={code:'600000',name:'isolated',price:10,pct:1,
  quoteAt:at-800,receivedAt:at-500,quoteSource:'eastmoney',quoteFreshness:'recent-unverified',
  canTrade:true,canNotify:true,invalidWhen:'local veto',risk:'local check'};
const manifest=load('./src/core/signal-rule-manifest').buildSignalRuleSourceManifest(path.dirname(script));
const source=exact('let signalRuleVersion;','// 存量迁移')+'\n'+exact('function logSignal(','// 样本库剪枝');
function scenario(edit){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-sys06-')),dir=path.join(root,'evidence');
 const S={learn:{signals:[],buckets:{}}};
 try{
  const c=vm.createContext({Date:Clock,S,path,fs,__dirname:path.dirname(script),require:load,SignalEvidence:E,
    SignalJournal:J,SIGNAL_RULE_SOURCE_MANIFEST:manifest,SIGNAL_RULE_SOURCE_HASH:manifest.fingerprint,
    process:{env:{V6_SIGNAL_EVIDENCE_DIR:dir,V6_NEWS_EVIDENCE_DIR:path.join(root,'news')}},
    console:{log(){},error(){}},Buffer,tick(){},isTradeDay:()=>true,todayStr:()=>date.replaceAll('-',''),
    pruneSignals(){},saveLearn(){fs.writeFileSync(path.join(root,'stats.json'),JSON.stringify(S.learn),{mode:0o600});return true;},
    fusedProb:()=>({prob:74,model:60,emp:100,la:null,delta:0,valueKind:'ranking-score',target:'ztToday'}),
    krowsOf:()=>[],probKindOf:()=>'score'});
  vm.runInContext(source,c);
  const original={...raw,...edit};
  const before=gate(original,at);
  const input=c.learningSignalExtra(original);
  const res=c.logSignal('pool',original.code,original.name,original.price,55,input);
  assert.equal(res.evidenceArchiveStatus,'archived');
  const sample=JSON.parse(fs.readFileSync(path.join(root,'stats.json'),'utf8')).signals[0];
  assert.equal(sample.signalId,res.signalId);
  const hit=J.readEvidence(dir,{date,code:sample.code,id:sample.signalId});
  assert.equal(hit.records.length,1);
  const saved=hit.records[0].evidence;
  assert.equal(saved.evidenceFingerprint,sample.evidenceFingerprint);
  assert.equal(saved.quote.price,original.price);
  assert.equal(saved.risk.text,original.risk);
  assert.equal(saved.canTrade,false);
  const quality=saved.inputs.qualityEvidence;
  return {before:[before.canNotify,before.canTrade],
    after:[quality.canNotify,quality.canTrade],gap:saved.missingReasons.includes('QUOTE_USE_NOT_ELIGIBLE_OR_UNKNOWN')};
 }finally{fs.rmSync(root,{recursive:true,force:true});}
}
const positives=[{}, {firstKnownAt:at}, {recordedAt:at}, {validUntil:at+1},
  {quality:{code:raw.code,quoteAt:raw.quoteAt,receivedAt:raw.receivedAt,firstKnownAt:at}},
  {feed:{symbol:raw.code,quoteSource:raw.quoteSource,tradeDate:date,canNotify:true,canTrade:true}}];
for(const extra of positives){
 const s=scenario(extra);assert.deepEqual(s.before,[true,true]);assert.deepEqual(s.after,s.before);assert.equal(s.gap,false);
}
const changes=[];
const add=(label,row)=>changes.push({label,row});
for(const k of ['firstKnownAt','recordedAt','availableAt','capturedAt','revisedAt','knownAt','retrievedAt','quoteAvailableAt']){
 add(k,{[k]:at+1});
}
for(const k of ['validUntil','expiresAt'])add(k,{[k]:at-1});
for(const k of ['withdrawnAt','revokedAt','invalidatedAt','expiredAt','quoteRetractedAt','quoteWithdrawnAt',
 'quoteRevokedAt','quoteSupersededAt','quoteInvalidatedAt','quoteExpiredAt'])add(k,{[k]:at-1});
for(const k of ['sourceConflict','revoked','simulated','suspended','stale','isStale','delayed','partial','isDelayed'])add(k,{[k]:true});
for(const k of ['status','state','feedStatus','evidenceStatus','quoteStatus','quoteMissingReason'])add(k,{[k]:'withdrawn'});
for(const k of ['quality','feed']){
 for(const [field,value] of Object.entries({canNotify:false,canTrade:false,revoked:true,conflict:true,status:'withdrawn',
    receivedAt:at+1,firstKnownAt:at+1,revisedAt:at+1,validUntil:at-1,quoteAt:at-1,
    code:'600001',symbol:'600001',quoteSource:'tencent',tradeDate:'2026-12-24'}))add(k+'.'+field,{[k]:{[field]:value}});
}
const promoted=[];
for(const {label,row} of changes){
 const s=scenario(row);
 assert.equal(s.before[0],false,'original gate must deny '+label);
 if(!s.gap||s.after.some((v,i)=>v&&!s.before[i]))promoted.push(label);
}
console.log(JSON.stringify({isolated:true,controls:positives.length,negative:changes.length,promoted:promoted.length,keys:promoted}));
if(promoted.length)process.exitCode=1;
