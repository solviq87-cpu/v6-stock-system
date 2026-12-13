'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {encodeScanStages,summarizeScanStages,validateScanStageArchive,lookupScanStage,MAX_SCAN_STAGE_CODES}=require('../src/core/candidate-scan-coverage');
const {captureProducerPublication,freezeProducerPublication,frozenScanStageArchives}=require('../src/core/pick-producer-freeze');
const {dailyReview,freezeBoard}=require('../src/core/daily-pick-review');
const day='2026-11-20',at=Date.parse(day+'T10:10:00+08:00'),authorize=()=>true;
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-scan-stage-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return {root:path.join(dir,'picks'),workspaceRoot:path.join(dir,'research'),day,authorize};}
function stages(){return new Map([['600000','published'],['000001','not-scored'],['600002','not-prescreened'],
 ['600003','price-unavailable'],['600004','listed-without-source-row']]);}
function archive(finishedAt=at){return encodeScanStages(stages(),{day,snapshotVersion:'c'.repeat(64),receivedAt:at-60000,finishedAt});}
function producerRow(code='600000'){return {code,name:'原研究',price:10,quoteSource:'tencent',tradeDate:day,
 quoteAt:at-500,receivedAt:at-250,priceBasis:'unadjusted',canTrade:false};}
function publish(root,scanStages,capturedAt=at){
 const sourceContext={day,snapshotVersion:'c'.repeat(64),receivedAt:at-60000,finishedAt:capturedAt,
  ...(scanStages===undefined?{}:{scanStages})};
 const publication=captureProducerPublication({producer:'candidate-pool',sourceDay:day,rows:[producerRow()],
  strategyVersion:'original-native-rule',ruleFingerprint:'a'.repeat(64),sourceContext},{capturedAt});
 return freezeProducerPublication(root,publication,{now:capturedAt,authorize});}
function board(scanStages){
 const decisionId='a'.repeat(64);
 return {authority:'fayo-decision-center',schemaVersion:1,day,calculatedAt:at,sessionOpen:true,ruleVersion:'native-test-rule',
  scan:{status:'finished',validQuotes:5,examined:5,receipt:{day,receivedAt:at-60000,finishedAt:at,
   ...(scanStages===undefined?{}:{scanStages:summarizeScanStages(scanStages)})}},
  weather:{status:'green',canConsider:true},reasons:[],
  reviewControls:[{code:'000001',role:'blocked',reason:'证据不足',score:0,price:8,quoteAt:at-500,
   receivedAt:at-250,source:'tencent',priceBasis:'unadjusted'}],
  cards:[{code:'600000',authority:'fayo-decision-center',day,decisionId,reason:'原量价',priceBasis:'unadjusted',
   plan:{decisionId,buyLow:9.8,buyHigh:10,target:12,stop:9},
   quoteBasis:{code:'600000',price:10,source:'tencent',quoteAt:at-500,receivedAt:at-200},
   resonanceStrategies:[{id:'volume',label:'量价'}],conclusion:{evidence:[]}}]};}

test('stage archive is grouped, hash-bound, bounded and summary carries no per-code groups',()=>{
 const a=archive();
 assert.equal(lookupScanStage(a,'600000',{day}).stage,'published');
 assert.equal(lookupScanStage(a,'000001',{day}).stage,'not-scored');
 assert.equal(lookupScanStage(a,'600009',{day}).stage,'outside-received-universe');
 assert.equal(a.rejectionCauseVerified,false);
 const summary=summarizeScanStages(a);
 assert.equal(summary.groups,undefined);assert.equal(summary.stagesHash,a.stagesHash);
 assert.equal(summary.total,5);assert.equal(summary.counts.published,1);
 // Full-market scale stays far inside the original 2MiB freeze-event budget.
 const many=new Map(Array.from({length:5500},(_,i)=>[String(600000+i),'not-prescreened']));
 const big=encodeScanStages(many,{day,receivedAt:at});
 assert.ok(Buffer.byteLength(JSON.stringify(big))<40000);
 assert.equal(lookupScanStage(big,'605499',{day}).stage,'not-prescreened');
 // Over the cap: counts+hash only, lookup unknown, never a truncated subset.
 const over=new Map(Array.from({length:MAX_SCAN_STAGE_CODES+1},(_,i)=>[String(100000+i),'scored']));
 const capped=encodeScanStages(over,{day,receivedAt:at});
 assert.equal(capped.status,'over-budget');assert.equal(capped.groups,null);
 assert.equal(lookupScanStage(capped,'100000',{day}).stage,'unknown');
 assert.equal(lookupScanStage(capped,'100000',{day}).status,'over-budget');
 assert.throws(()=>encodeScanStages(new Map([['600000','invented-stage']]),{day}));
 assert.throws(()=>encodeScanStages(new Map([['bad','scored']]),{day}));
});

test('tampered, conflicting and legacy archives fail closed to unknown',()=>{
 const a=archive();
 const tampered=structuredClone(a);tampered.groups.published='600001';
 assert.equal(validateScanStageArchive(tampered,{day}).status,'conflict');
 assert.equal(lookupScanStage(tampered,'600000',{day}).stage,'unknown');
 const duplicated=structuredClone(a);duplicated.groups.scored='600000';duplicated.counts.scored=1;duplicated.total=6;
 assert.equal(validateScanStageArchive(duplicated,{day}).status,'conflict');
 assert.equal(validateScanStageArchive(a,{day:'2026-11-19'}).status,'conflict');
 assert.equal(lookupScanStage(null,'600000',{day}).stage,'unknown');
 assert.equal(lookupScanStage(undefined,'600000',{day}).status,'unknown');
 assert.equal(lookupScanStage({schemaVersion:99},'600000',{day}).status,'conflict');
});

test('candidate-pool freeze persists stages idempotently and producer review consumes them',t=>{
 const cfg=setup(t),a=archive();
 const first=publish(cfg.root,a);
 assert.equal(first.data.sourceContext.scanStages.stagesHash,a.stagesHash);
 assert.equal(first.data.sourceContext.scanStages.groups.published,'600000');
 // Repeat scan of the same snapshot: only finishedAt/capturedAt moved.
 const repeated=publish(cfg.root,archive(at+60000),at+60000);
 assert.equal(repeated.hash,first.hash,'same stages and rows reuse the original freeze');
 const review=dailyReview({...cfg,now:at+120000});
 assert.equal(review.producerReview.scanStageEvidence.status,'recorded');
 assert.equal(review.producerReview.scanStageEvidence.validFreezeCount,1);
 assert.equal(review.producerReview.rows[0].scanStage,'published');
 assert.equal(review.producerReview.rows[0].scanStageStatus,'valid');
 // A changed stage is a new freeze version, not an overwrite.
 const changed=stages();changed.set('600000','scored');
 const next=publish(cfg.root,encodeScanStages(changed,{day,snapshotVersion:'c'.repeat(64),receivedAt:at-30000,finishedAt:at+120000}),at+120000);
 assert.notEqual(next.hash,first.hash);
});

test('legacy producer freeze without stages stays unknown in review',t=>{
 const cfg=setup(t);publish(cfg.root,undefined);
 const review=dailyReview({...cfg,now:at+1000});
 assert.equal(review.producerReview.scanStageEvidence.status,'unknown');
 assert.equal(review.producerReview.rows[0].scanStage,'unknown');
 assert.equal(review.producerReview.rows[0].scanStageStatus,'unknown');
});

test('central review rows read the frozen stage by exact stagesHash; diagnostics aggregate it',t=>{
 const cfg=setup(t),a=archive();
 publish(cfg.root,a);
 freezeBoard(cfg.root,board(a),{now:at,authorize});
 const review=dailyReview({...cfg,now:at+1000});
 const selected=review.rows.find(r=>r.role==='selected'),blocked=review.rows.find(r=>r.role==='blocked');
 assert.equal(selected.scanStage,'published');assert.equal(selected.scanStageStatus,'valid');
 assert.equal(blocked.scanStage,'not-scored');assert.equal(blocked.scanStageStatus,'valid');
 assert.ok(blocked.scanStageFreezeHash);
 assert.deepEqual(review.diagnostics.scanStages.counts,{published:1,'not-scored':1});
 assert.equal(review.diagnostics.scanStages.rejectionCauseVerified,false);
});

test('central hash without a producer archive, and legacy central freeze, stay unknown',t=>{
 const cfg=setup(t),a=archive();
 freezeBoard(cfg.root,board(a),{now:at,authorize});
 let review=dailyReview({...cfg,now:at+1000});
 assert.equal(review.rows[0].scanStage,'unknown');
 assert.equal(review.rows[0].scanStageStatus,'scan-stage-archive-missing');
 const legacy=setup(t);
 freezeBoard(legacy.root,board(undefined),{now:at,authorize});
 review=dailyReview({...legacy,now:at+1000});
 assert.equal(review.rows[0].scanStage,'unknown');
 assert.equal(review.rows[0].scanStageStatus,'legacy-freeze-without-scan-stage-hash');
 assert.deepEqual(review.diagnostics.scanStages.counts,{unknown:2});
});

test('a tampered frozen archive is disclosed as conflict and never trusted',t=>{
 const cfg=setup(t),a=archive(),tampered=structuredClone(a);
 tampered.groups['not-scored']='000002';
 publish(cfg.root,tampered);
 freezeBoard(cfg.root,board(a),{now:at,authorize});
 const review=dailyReview({...cfg,now:at+1000});
 assert.equal(review.producerReview.scanStageEvidence.status,'conflict');
 assert.equal(review.producerReview.rows[0].scanStage,'unknown');
 assert.equal(review.rows.find(r=>r.role==='blocked').scanStage,'unknown');
 assert.equal(review.rows.find(r=>r.role==='blocked').scanStageStatus,'scan-stage-archive-missing');
});

test('same stagesHash differing only in finishedAt is not a conflict; other drift still is',()=>{
 const freezeEvent=(hash,scanStages,capturedAt)=>({hash,data:{type:'daily-pick-producer-freeze',
  producer:'candidate-pool',capturedAt,sourceContext:{scanStages}}});
 const first=archive(at),repeat=archive(at+60000);
 assert.equal(repeat.stagesHash,first.stagesHash);assert.notEqual(repeat.finishedAt,first.finishedAt);
 // A->B->A style history: the identical archive frozen again later.
 const index=frozenScanStageArchives([freezeEvent('a'.repeat(64),first,at),
  freezeEvent('b'.repeat(64),repeat,at+60000)],day);
 assert.equal(index.byHash.get(first.stagesHash).status,'valid');
 assert.equal(index.evidence.status,'recorded');
 assert.equal(index.evidence.validFreezeCount,2);
 // Non-receipt drift under the same hash remains a conflict, fail closed.
 const drifted={...archive(at+120000),scope:'tampered-scope'};
 const conflict=frozenScanStageArchives([freezeEvent('a'.repeat(64),first,at),
  freezeEvent('c'.repeat(64),drifted,at+120000)],day);
 assert.equal(conflict.byHash.get(first.stagesHash).status,'conflict');
 assert.equal(conflict.byHash.get(first.stagesHash).reason,'same-stages-hash-different-archive');
});
