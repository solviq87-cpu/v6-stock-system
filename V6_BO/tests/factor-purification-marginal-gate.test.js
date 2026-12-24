'use strict';
/**
 * Chapter 5 "internal autonomous learning and purification": the residual /
 * counterfactual IC gate produced by the native shadow report is a real
 * purification state. It must reach the EXISTING automatic candidate
 * consumers (scripts/factor-shadow-worker.js#registerCandidateLocked and
 * src/core/local-model-learning-proposer.js#proposeLocalModel), both of which
 * call proposeFromSealedResearch before sealing a prospective candidate.
 */
const test=require('node:test'),assert=require('node:assert/strict');
const crypto=require('node:crypto'),http=require('node:http');
const {proposeFromSealedResearch}=require('../src/core/factor-shadow-candidate-proposer');
const {assessFactorMarginalContribution}=require('../src/core/factor-marginal-contribution');
const {proposeLocalModel}=require('../src/core/local-model-learning-proposer');
const {preregisterCandidate,verifyPreregisteredCandidate}=require('../src/core/factor-candidate-prereg');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const pack='a'.repeat(64),defs=[{id:'a',baseWeight:1},{id:'b',baseWeight:1}];
const acceptedWeights={a:1,b:1};
const day=i=>new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10);
const phases=()=>({
 training:Array.from({length:15},(_,i)=>({day:day(i),regime:'systemic-selloff'})),
 validation:Array.from({length:5},(_,i)=>({day:day(15+i),regime:'not-systemic-selloff'})),
 holdout:Array.from({length:5},(_,i)=>({day:day(20+i),regime:'not-systemic-selloff'}))
});
// Native, unchanged scorecard producer. Only the research-only IC callback
// changes, so the sealed evidence is the ORIGINAL module's real output.
function marginal(proposedWeights,score){
 return assessFactorMarginalContribution({...phases(),ids:['a','b'],
  acceptedWeights,proposedWeights,score});
}
const harmfulScore=(_days,_ids,w)=>({days:1,meanIC:.3-2*(w.b-1)});
const blockedScore=(_days,_ids,w)=>w.b===1.08?{days:0,meanIC:null}:{days:1,meanIC:.3};
const positiveScore=(_days,_ids,w)=>({days:1,meanIC:.2+.5*(w.a-1)+.5*(w.b-1)});
function sealed(overrides={}){
 const payload={mode:'v6-factor-shadow-evolution-v1',status:'shadow-retained',
  canTrade:false,productionWeightsChanged:false,packFingerprint:pack,
  lastObservationDay:'2026-06-01',factorIds:['a','b'],
  factorLearning:{a:{suggestedWeightMultiplier:.08},b:{suggestedWeightMultiplier:.08}},
  factorRedundancy:{suppressedFactorIds:[]},...overrides};
 return {...payload,fingerprint:hash(payload)};
}
const args=(source=sealed())=>({source,definitions:defs,acceptedWeights,
 packFingerprint:pack,latestFrozenDay:'2026-06-05'});
const reseal=value=>{const {fingerprint,...body}=value;return {...body,fingerprint:hash(body)};};
// The worker's local-model branch is an existing real consumer; block the
// gate before ANY ollama/network call is issued.
async function consumerRejects(source){
 const original=http.request;let calls=0;
 http.request=()=>{calls++;throw Error('本地模型网络请求不应发生');};
 try{
  await assert.rejects(()=>proposeLocalModel(args(source),
   {model:'research-only',endpoint:'http://127.0.0.1:11434',digest:'a'.repeat(64)}),
   /残差IC独立门禁|残差IC.*证据/);
  assert.equal(calls,0,'门禁失败时不得发起本地模型请求');
 }finally{http.request=original;}
}

test('反例1：原生有害调整（negative-ic-evidence）不得被自动预注册重新加仓',async()=>{
 const m=marginal({a:1,b:1.08},harmfulScore);
 assert.equal(m.status,'harmful-factor-change-detected');
 assert.equal(m.blocksPromotion,true);
 assert.deepEqual(m.harmfulFactorIds,['b']);
 const source=sealed({factorMarginalContribution:m});
 assert.throws(()=>proposeFromSealedResearch(args(source)),/残差IC独立门禁/);
 await consumerRejects(source);
});

test('反例2：无残差IC的不可比证据不得当作有效覆盖或填零放行',async()=>{
 const m=marginal({a:1,b:1.08},blockedScore);
 assert.equal(m.status,'incomparable-evidence');
 assert.deepEqual(m.incomparableFactorIds,['b']);
 assert.equal(m.blocksPromotion,true);
 const source=sealed({factorMarginalContribution:m});
 assert.throws(()=>proposeFromSealedResearch(args(source)),/残差IC独立门禁/);
 await consumerRejects(source);
});

test('反例3：伪造 blocksPromotion 或嵌套 factors 不能绕过独立门禁',()=>{
 const m=marginal({a:1,b:1.08},harmfulScore);
 const forgedBlocks=sealed({factorMarginalContribution:{...m,blocksPromotion:false}});
 assert.throws(()=>proposeFromSealedResearch(args(forgedBlocks)),/残差IC.*证据/);
 const forgedFactors=sealed({factorMarginalContribution:{...m,
  harmfulFactorIds:[],blocksPromotion:false}});
 assert.throws(()=>proposeFromSealedResearch(args(forgedFactors)),/残差IC.*证据/);
 const forgedAuthority=sealed({factorMarginalContribution:{...m,canTrade:true}});
 assert.throws(()=>proposeFromSealedResearch(args(forgedAuthority)),/残差IC.*证据/);
 assert.throws(()=>proposeFromSealedResearch(args(sealed({factorMarginalContribution:'clean'}))),/残差IC.*证据/);
});

test('正例：原生通过的反事实IC门禁保持原有有界候选、预注册与只读边界',()=>{
 const m=marginal({a:1.08,b:1.08},positiveScore);
 assert.equal(m.status,'paired-evaluated');
 assert.equal(m.blocksPromotion,false);
 assert.deepEqual(m.supportedFactorIds,['a','b']);
 const source=sealed({factorMarginalContribution:m}),input=args(source);
 const before=JSON.stringify(input);
 const proposal=proposeFromSealedResearch(input);
 assert.equal(proposal.status,'proposed-from-sealed-prior-training');
 assert.equal(proposal.candidateWeights.a,1.08);
 assert.equal(proposal.candidateWeights.b,1.08);
 assert.equal(proposal.evidenceReview.marginalContributionGate.status,'native-gate-passed');
 assert.equal(proposal.evidenceReview.marginalContributionGate.independentEconomicValueVerified,false);
 assert.equal(proposal.evidenceReview.independenceCertified,false);
 assert.equal(proposal.autoPromotion,undefined);
 assert.equal(proposal.canTrade,false);
 assert.equal(proposal.productionWeightsChanged,false);
 assert.equal(JSON.stringify(input),before);
 // The real registration consumer still accepts this bounded candidate.
 const frozen=Array.from({length:37},(_,i)=>{
  const d=new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10);
  const body={signalDay:d,capturedAt:Date.parse(d+'T03:00:00Z'),factors:defs,packFingerprint:pack};
  return {...body,fingerprint:hash(body)};});
 const prefix=frozen.slice(0,36),future=frozen.at(-1);
 const entry=preregisterCandidate({features:prefix,candidateWeights:proposal.candidateWeights,
  acceptedWeights,registeredAt:prefix.at(-1).capturedAt+60000,packFingerprint:pack,
  parentAcceptedFingerprint:source.fingerprint,autoSourceFingerprint:source.fingerprint});
 const context={sorted:frozen.map(f=>({day:f.signalDay,featureFingerprint:f.fingerprint,
   featureCapturedAt:f.capturedAt})),ids:['a','b'],packFingerprint:pack,oldWeights:acceptedWeights,
  previousFingerprint:source.fingerprint,previousTrialFingerprint:null,
  freshTest:[{day:future.signalDay,featureCapturedAt:future.capturedAt}]};
 assert.equal(verifyPreregisteredCandidate(entry,context).status,'candidate-committed-before-new-signal');
 assert.throws(()=>verifyPreregisteredCandidate(reseal({...entry,
  candidateWeights:{a:1.08,b:1.02}}),context),/不一致/);
});
