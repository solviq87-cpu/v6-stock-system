'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createProductionSignalEvidence,validateProductionSignalEvidence}=require('../src/core/signal-evidence-chain');
const now=Date.parse('2026-11-12T10:00:00+08:00');
// Synthetic unit-test inputs only: never treated as financial/forward evidence.
const base=()=>({code:'000001',type:'大单快速流入',triggerAt:now,strategyVersion:'rules-v1',recordKind:'trigger',
 strategyDependencies:{status:'complete',files:[{path:'fixture.js',status:'known',sha256:'a'.repeat(64)}],fingerprint:'b'.repeat(64)},
 quote:{price:10,quoteAt:now-1000,receivedAt:now,quoteSource:'eastmoney',canTrade:true},
 conditions:[{id:'flow',label:'资金增量',value:5e7,threshold:3e6,operator:'>',source:'rule-v1',updatedAt:now}],
 conditionCoverage:{status:'complete',scope:'unit-test-only',producers:['fixture'],covered:['flow'],missing:[]},
 inputs:{bars:[{date:'2026-11-11',close:10}],news:{originalEvidence:[{id:'fixture-announcement'}]},qualityEvidence:{canNotify:true}},
 model:{value:60,kind:'model-estimate',target:'ztToday'},risk:{invalidWhen:'原条件失效'}});
function partial(input,reason){const e=createProductionSignalEvidence(input);assert.equal(e.status,'partial');assert.ok(e.missingReasons.includes(reason),e.missingReasons.join(','));assert.equal(e.canTrade,false);assert.equal(e.model.calibrationCertified,false);assert.equal(validateProductionSignalEvidence(e).ok,true);return e;}
test('valid original envelope and exact 15-second boundary stay recorded, never authorizing trading',()=>{
 for(const age of [0,1000,15000]){const a=base();a.quote.quoteAt=now-age;const e=createProductionSignalEvidence(a);assert.equal(e.status,'recorded');assert.equal(e.canTrade,false);assert.equal(e.model.calibrationCertified,false);assert.ok(validateProductionSignalEvidence(e).ok);}
});
test('stale, missing and future original quote stay partial without replacing source timestamp',()=>{
 for(const [patch,reason] of [[{quoteAt:now-15001},'STALE_QUOTE'],[{quoteAt:null},'UNKNOWN_OR_INVALID_ORIGINAL_QUOTE'],[{quoteAt:now+1},'UNKNOWN_OR_INVALID_ORIGINAL_QUOTE']]){const a=base();Object.assign(a.quote,patch);const e=partial(a,reason);assert.equal(e.quote.quoteAt,patch.quoteAt);}
});
for(const price of [0,-1,null,Infinity])test('nonpositive or unavailable price '+price+' never completes original evidence',()=>{const a=base();a.quote.price=price;const e=partial(a,'UNKNOWN_OR_INVALID_ORIGINAL_QUOTE');assert.equal(e.quote.price,Number.isFinite(price)?price:null);});
for(const [key,value] of [['quoteAt',now-0.5],['quoteAt',0],['receivedAt',now-0.5],['receivedAt',-1],['quoteSource','   ']])test('invalid '+key+' '+value+' never completes original evidence',()=>{const a=base();a.quote[key]=value;partial(a,'UNKNOWN_OR_INVALID_ORIGINAL_QUOTE');});
for(const [key,value] of [['id',''],['source',' '],['updatedAt',0],['updatedAt',-1]])test('invalid trigger condition '+key+' '+value+' remains partial',()=>{const a=base();a.conditions[0][key]=value;if(key==='id')a.conditionCoverage.covered=[''];partial(a,'INCOMPLETE_TRIGGER_CONDITIONS');});
test('null condition produces explicit gap rather than dropping the archived observation',()=>{const a=base();a.conditions=[null];partial(a,'INCOMPLETE_TRIGGER_CONDITIONS');});
test('blank strategy version and invalidation cannot masquerade as known evidence',()=>{const a=base();a.strategyVersion=' ';a.risk.invalidWhen=' ';const e=partial(a,'UNKNOWN_STRATEGY_VERSION');assert.ok(e.missingReasons.includes('NO_EXPLICIT_INVALIDATION_RULE'));});
test('unknown input quality cannot promote a complete envelope',()=>{const a=base();a.inputs.qualityEvidence={canNotify:false};partial(a,'QUOTE_USE_NOT_ELIGIBLE_OR_UNKNOWN');});
const {reviewProductionSignalEvidence}=require('../src/core/signal-evidence-chain');
const hash=require('node:crypto');
function rehash(e,patch){const {signalId,evidenceFingerprint,...body}=e;Object.assign(body,patch);const id=hash.createHash('sha256').update(JSON.stringify(body)).digest('hex');return {...body,signalId:id,evidenceFingerprint:id};}
test('rehashed false completeness cannot pass semantic review',()=>{const a=base();a.inputs={};const e=createProductionSignalEvidence(a),forged=rehash(e,{status:'recorded',missingReasons:[]});assert.equal(validateProductionSignalEvidence(forged).ok,true);const review=reviewProductionSignalEvidence(forged);assert.equal(review.status,'contradiction');assert.ok(review.missingReasons.includes('NO_FROZEN_KLINE'));assert.equal(review.canNotify,false);});
test('current review does not mutate original historical record or claim provider authenticity',()=>{const e=createProductionSignalEvidence(base()),before=JSON.stringify(e);const r=reviewProductionSignalEvidence(e);assert.equal(r.status,'recorded');assert.equal(r.integrity,true);assert.equal(r.providerVerified,false);assert.equal(r.calibrationCertified,false);assert.equal(JSON.stringify(e),before);});
test('rehashing a calibration claim cannot certify a model',()=>{const e=createProductionSignalEvidence(base()),forged=rehash(e,{model:{...e.model,calibrationCertified:true}});const r=reviewProductionSignalEvidence(forged);assert.equal(r.status,'contradiction');assert.ok(r.missingReasons.includes('UNSUPPORTED_CALIBRATION_CLAIM'));assert.equal(r.calibrationCertified,false);});
test('historical partial stays partial even if missing reason list was incomplete',()=>{const a=base();a.inputs={};const e=createProductionSignalEvidence(a),partial=rehash(e,{missingReasons:[]});assert.equal(reviewProductionSignalEvidence(partial).status,'partial');assert.equal(reviewProductionSignalEvidence(partial).canTrade,false);});
test('bad digest remains invalid even if contents resemble valid evidence',()=>{const e=createProductionSignalEvidence(base());assert.equal(reviewProductionSignalEvidence({...e,signalId:'a'.repeat(64)}).status,'invalid');});
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Journal=require('../src/core/production-signal-journal');
function journalRoot(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-evidence-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;}
test('actual journal rejects false complete claims before committing an archive',t=>{const root=journalRoot(t),a=base();a.inputs={};const e=rehash(createProductionSignalEvidence(a),{status:'recorded',missingReasons:[]});assert.throws(()=>Journal.appendEvidence(root,e,{clock:()=>now}),/声明与原始内容/);assert.equal(Journal.readEvidence(root,{date:'2026-11-12',code:e.code}).total,0);});
test('actual journal retains partial observations and idempotently reuses the original bytes',t=>{const root=journalRoot(t),a=base();a.inputs={};const e=createProductionSignalEvidence(a);assert.equal(Journal.appendEvidence(root,e,{clock:()=>now}).reused,false);const file=path.join(root,'2026-11-12',e.code,e.signalId+'.json'),before=fs.readFileSync(file);assert.equal(Journal.appendEvidence(root,e,{clock:()=>now+1}).reused,true);assert.deepEqual(fs.readFileSync(file),before);assert.equal(Journal.readEvidence(root,{date:'2026-11-12',code:e.code,id:e.signalId}).records[0].evidence.status,'partial');});
test('actual journal preserves pre-existing historical bytes even if present-day review flags a contradiction',t=>{const root=journalRoot(t),a=base();a.inputs={};const e=rehash(createProductionSignalEvidence(a),{status:'recorded',missingReasons:[]});const dir=path.join(root,'2026-11-12',e.code);fs.mkdirSync(dir,{recursive:true,mode:0o700});const payload={schemaVersion:1,recordedAt:now,evidence:e};const event={...payload,archiveHash:hash.createHash('sha256').update(JSON.stringify(payload)).digest('hex')};const file=path.join(dir,e.signalId+'.json');fs.writeFileSync(file,JSON.stringify(event),{mode:0o600});const before=fs.readFileSync(file);const old=Journal.readEvidence(root,{date:'2026-11-12',code:e.code,id:e.signalId}).records[0];assert.equal(reviewProductionSignalEvidence(old.evidence).status,'contradiction');assert.equal(Journal.appendEvidence(root,e,{clock:()=>now+1}).reused,true);assert.deepEqual(fs.readFileSync(file),before);});
// Isolated invocation of the actual formal-source module. Only its unrelated
// label-reader dependencies are substituted here; the actual journal and review
// execute against disk. Full dependency integration remains a CI obligation.
const vm=require('node:vm');
function formalReader(){const source=fs.readFileSync(require.resolve('../src/core/probability-reliability-sources'),'utf8'),module={exports:{}};vm.runInNewContext(source,{module,require:id=>{if(id==='./production-signal-journal')return Journal;if(id==='./signal-evidence-chain')return {reviewProductionSignalEvidence};if(id==='../../public/nova/shortline/numeric-factors.js')return {realEvidence:()=>true};if(['./stock-observation-store','./research-workspace-store'].includes(id))return {};throw Error('unexpected dependency '+id);}});return module.exports.archivedPrediction;}
test('formal prediction reader quarantines a historically forged completeness assertion',t=>{const root=journalRoot(t),a=base();a.inputs={};const e=rehash(createProductionSignalEvidence(a),{status:'recorded',missingReasons:[]});const dir=path.join(root,'2026-11-12',e.code);fs.mkdirSync(dir,{recursive:true,mode:0o700});const payload={schemaVersion:1,recordedAt:now,evidence:e};fs.writeFileSync(path.join(dir,e.signalId+'.json'),JSON.stringify({...payload,archiveHash:hash.createHash('sha256').update(JSON.stringify(payload)).digest('hex')}),{mode:0o600});const plan={sourcePolicy:{predictionChannel:'model'},modelVersion:e.strategyVersion,modelFingerprint:e.strategyDependencies.fingerprint,target:'ztToday'};assert.throws(()=>formalReader()(plan,{date:'2026-11-12',code:e.code,signalId:e.signalId},{signalRoot:root,now}),/原信号内容复核未通过/);});
test('formal prediction reader retains a correctly bound original model value',t=>{const root=journalRoot(t),e=createProductionSignalEvidence(base());Journal.appendEvidence(root,e,{clock:()=>now});const plan={sourcePolicy:{predictionChannel:'model'},modelVersion:e.strategyVersion,modelFingerprint:e.strategyDependencies.fingerprint,target:'ztToday'};const result=formalReader()(plan,{date:'2026-11-12',code:e.code,signalId:e.signalId},{signalRoot:root,now});assert.equal(result.value,.6);assert.equal(result.predictedAt,now);assert.equal(result.id,e.signalId);});

test('explicit original quote vetoes survive projection even with a positive downstream declaration',()=>{
 for(const patch of [{quoteFreshness:'stale'},{quoteFreshness:'unknown'},{quoteStatus:'conflicting'},{sourceConflict:true},{quoteSourceConflict:'1'},{simulated:true},{mode:'historical-import'},{quoteMode:'readonlyBackup'},{retractedAt:now},{canNotify:false}]){
  const a=base();Object.assign(a.quote,patch);
  const e=partial(a,'CONTRADICTORY_OR_FORBIDDEN_ORIGINAL_QUOTE');
  assert.ok(e.quote.negativeEvidence.length);
  assert.deepEqual(createProductionSignalEvidence(e),e);
  assert.equal(reviewProductionSignalEvidence(e).status,'partial');
  const forged=rehash(e,{status:'recorded',missingReasons:[]});
  assert.equal(reviewProductionSignalEvidence(forged).status,'contradiction');
 }
});
test('legacy retained quote freshness can expose contradiction without altering archived bytes',()=>{
 const e=createProductionSignalEvidence(base());
 const old=rehash(e,{quote:{...e.quote,quoteFreshness:'future'}});
 const before=JSON.stringify(old);
 assert.equal(validateProductionSignalEvidence(old).ok,true);
 assert.equal(reviewProductionSignalEvidence(old).status,'contradiction');
 assert.equal(JSON.stringify(old),before);
});
test('malformed archived negative declarations cannot be normalized into complete evidence',()=>{
 for(const invalid of [null,[],['unrecognized-marker'],Array(1)]){
  const a=base();a.quote.negativeEvidence=invalid;
  const e=partial(a,'CONTRADICTORY_OR_FORBIDDEN_ORIGINAL_QUOTE');
  assert.deepEqual(e.quote.negativeEvidence,['invalid-archived-declaration']);
  assert.equal(createProductionSignalEvidence(e).signalId,e.signalId);
 }
});
test('clean legacy quote schema and benign unverified live status preserve compatibility',()=>{
 const a=base();a.quote.quoteFreshness='recent-unverified';a.quote.mode='public-live-unverified';a.quote.canTrade=false;
 const e=createProductionSignalEvidence(a);
 assert.equal(e.status,'recorded');assert.equal(e.canTrade,false);
 assert.equal(Object.hasOwn(e.quote,'negativeEvidence'),false);
 assert.deepEqual(createProductionSignalEvidence(e),e);
});
