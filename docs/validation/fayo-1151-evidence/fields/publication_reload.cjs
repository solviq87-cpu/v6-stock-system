#!/usr/bin/env node
'use strict';
// #168 SYS06 C37 SYS42. Run in V6_BO. Provide the root of a separate
// git archive 44b36927e193c1bdaa0075e8adabcb0c98bc626a V6_BO as argv[2].
// Old writers freeze isolated observations; only the current readers may
// adjudicate them. Neither version is permitted to rewrite an old receipt.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),os=require('node:os');
const {createRequire}=require('node:module'),req=createRequire(path.resolve('server.js'));
const legacy=path.resolve(process.argv[2],'V6_BO'),old=createRequire(path.join(legacy,'server.js'));
const baseline='44b36927e193c1bdaa0075e8adabcb0c98bc626a';
for(const [name,expected] of Object.entries({
 'pick-producer-freeze':'cc19ce0f398a1489eb556d0bd71d3ae3579a90b45adaa28a0fdc75884482e314',
 'recommendation-evidence-review':'36422b22ecc9b0b7b32de0b6dc763b68e714822a00dc1f8f8c286e51a47148bf',
 'quote-observation-view':'11b8d93e6e387755bf3ec881205e8d5b1558e731e4dc08df632bbdb03a0bb12e'
}))assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(legacy,'src/core',name+'.js'))).digest('hex'),expected);
const P=old('./src/core/pick-producer-freeze'),Store=old('./src/core/research-workspace-store');
const {reviewQuoteSnapshotFields}=old('./src/core/recommendation-evidence-review');
const {dailyReview,readPickReviewResearch}=req('./src/core/daily-pick-review');
const {readStrategyMatches}=req('./src/core/strategy-match-history');
const day='2026-11-20',next='2026-11-23',origin=Date.parse(day+'T10:00:00+08:00');
const receiptAt=Date.parse(next+'T16:20:00+08:00'),now=receiptAt+1000;
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-legacy-origin-'));
try{
 const cfg={root:path.join(dir,'picks'),workspaceRoot:path.join(dir,'workspace'),day,now,save:false,authorize:()=>true};
 const edits=[{}, {firstKnownAt:origin-800},{publishedAt:origin+1},{feed:{quality:{withdrawn:true}}},
  {sourceReceipt:{quality:{revoked:true}}},{sourceReceipt:{firstKnownAt:origin+1}},{quality:{symbol:'688888'}}];
 const raw=edits.map((patch,i)=>{
  const code=String(600000+i),name='隔离观察';
  const q={code,name,price:10,quoteAt:origin-1000,receivedAt:origin-500,quoteSource:'tencent',
    quoteMode:'public-live-unverified',volume:50000,canNotify:true,canTrade:true,...patch};
  return {...reviewQuoteSnapshotFields(q,origin),code,name,price:10,priceBasis:'unadjusted',tradeDate:day,
   score:90,paths:['温和连阳'],risk:'存档检查'};
 });
 const captured=P.captureProducerPublication({producer:'candidate-pool',sourceDay:day,rows:raw,strategyVersion:'rules-original-v1',
   ruleFingerprint:'a'.repeat(64),completePublishedList:true},{capturedAt:origin});
 const frozen=P.freezeProducerPublication(cfg.root,captured,{now:origin+1,authorize:cfg.authorize});
 assert.equal(frozen.data.rows.filter(v=>v.canObserve).length,7);
 assert.ok(frozen.data.rows.every(r=>r.tasks[0].target===next&&r.tasks[0].status==='registered'));
 for(const [i,r] of raw.entries()){
  const bars=[{date:next,open:10,high:11,low:9,close:9.5,volume:50000,knownAt:Date.parse(next+'T15:20:00+08:00'),
   corporateAction:false,corporateActionKnownAt:receiptAt-4000}];
  Store.appendEvent(cfg.workspaceRoot,'analysis',{asOf:receiptAt-2000,symbol:r.code,provider:'tencent',
   observationHash:String(i+1).repeat(64),priceBasis:'unadjusted',bars},{requestId:'independent_stored_'+i,now:receiptAt+i});
 }
 const fingerprint=()=>fs.readdirSync(dir,{recursive:true}).sort().flatMap(name=>{
  const file=path.join(dir,name);return fs.statSync(file).isFile()?[[name,Store.digest(fs.readFileSync(file).toString('base64'))]]:[];
 });
 const before=fingerprint();
 const options={dailyRoot:cfg.root,workspaceRoot:cfg.workspaceRoot,historyRoot:path.join(dir,'quant'),
    displayFile:path.join(dir,'display'),signalRoot:path.join(dir,'signals'),now,tradeDate:day,limit:100};
 const matches=readStrategyMatches(options);
 const review=dailyReview(cfg).producerReview;
 const research=readPickReviewResearch(cfg);
 assert.deepEqual(fingerprint(),before);
 assert.equal(Store.readEvents(path.join(cfg.root,day))[0].hash,frozen.hash);
 const observed=review.rows.filter(r=>r.tasks.some(t=>t.status==='observed'));
 const output={controlled:true,baseline,original:7,unchanged:true,
  historicalMatches:matches.totalSignals,observed:observed.length,
  selected:research.producerStrategyEvaluation.summary.selected,
  verification:research.producerReview.rows.filter(r=>r.tasks.some(t=>t.originalWindowVerified===true)).length};
 console.log(JSON.stringify(output));
 const wanted=raw.slice(0,2).map(r=>r.code);
 assert.deepEqual(observed.map(r=>r.code).sort(),wanted);
 assert.deepEqual(matches.items.map(r=>r.code),wanted);
 assert.equal(output.selected,2);assert.equal(output.verification,2);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
