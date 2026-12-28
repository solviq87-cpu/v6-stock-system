'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {decisionIdentity}=require('../src/core/decision-identity');
const {buildDecisionCenter}=require('../src/core/decision-center');
const day='2026-11-25',now=Date.parse(day+'T10:00:00+08:00');
const A='a'.repeat(64),B='b'.repeat(64),HEX=/^[a-f0-9]{64}$/;
const card={day,code:'600000',strategyAt:1764036000000,
 quoteBasis:{source:'tencent',mode:'public-live-unverified'},
 plan:{buyLow:9.8,buyHigh:10.2,stop:9.5,target:11,positionPct:19.6}};
const opts=(ruleFingerprint)=>({ruleVersion:'fayo-center-v1',positionCapPct:20,
 ...(ruleFingerprint===undefined?{}:{ruleFingerprint})});
// Frozen hash of the pre-version canonical object. Legacy archives without a
// loaded evaluator fingerprint must keep this exact value.
const legacyCanonical={ruleVersion:'fayo-center-v1',day,code:'600000',strategyAt:1764036000000,
 source:'tencent',mode:'public-live-unverified',plan:[9.8,10.2,9.5,11,19.6],positionCapPct:20};
const LEGACY=crypto.createHash('sha256').update(JSON.stringify(legacyCanonical)).digest('hex');
const identityOpts=board=>({ruleVersion:board.ruleVersion,positionCapPct:board.weather.positionCapPct,
 ruleFingerprint:board.ruleFingerprint});

const stock=()=>({code:'600001',name:'公开报价候选',price:10,pct:2,score:85,
 quoteAt:now-1000,receivedAt:now-500,quoteSource:'tencent',quoteMode:'public-live-unverified',canTrade:true,
 poolDay:day,volume:100000,amount:1000000,paths:['横盘放量','MACD水上金叉'],pathWhy:{'横盘放量':'成交量达到现有阈值'},
 sector:'芯片',levels:{ma5:9.8,stop:9.7,t1:11,r1:11.05}});
const state=()=>({trading:true,marketClock:{day,trading:true},closeSession:null,pool:[stock()],poolDay:day,
 decisionAccountEvidence:{source:'PAPER.pool / PAPER_CFG.pool',sourceAt:now-500,kind:'server-account-snapshot'},
 decisionLevels:{'600001':{levels:stock().levels,source:'原腾讯日 K',sourceAt:now-30000,
  throughDay:day,asOf:now,quoteAt:now-1000,adjustment:'qfq'}},
 marketDistribution:{kind:'market-distribution-intraday',source:'打板客盘中涨跌分布',scope:'沪深京 A 股（含 ST）',
  day,quoteAt:now-30000,knownAt:now-20000,adv:3000,dec:1000,flat:100,observed:4100,total:4100,upLimit:70,downLimit:10},
 dabanke:{day,knownAt:now-20000,ecology:[{label:'当日封板',success:70,total:90}]},
 paper:{pool:{enabled:true,equity:100000,cash:100000,positions:[],
  executionPolicy:{maxPositions:5,allocationPct:19.6}}}});
const centered=(fingerprint)=>{const s=state();if(fingerprint!==undefined)s.decisionRuleFingerprint=fingerprint;return s;};
const entryOf=(board,card)=>board.decisionEntries.find(row=>row.code===card.code);

test('two distinct valid 64hex evaluator fingerprints produce distinct decisionIds',()=>{
 const a=decisionIdentity(card,opts(A)),b=decisionIdentity(card,opts(B));
 assert.match(a,HEX);assert.match(b,HEX);assert.notEqual(a,b);
 assert.equal(decisionIdentity(card,opts(A)),a);
 assert.equal(decisionIdentity(card,opts(B)),b);
 assert.equal(decisionIdentity(card,opts()),LEGACY,'no fingerprint keeps the frozen legacy hash');
});

test('missing or invalid fingerprints preserve the unknown legacy semantics and cannot forge a version',()=>{
 const unknown=decisionIdentity(card,opts());
 assert.equal(unknown,LEGACY);
 for(const invalid of [undefined,null,'','A'.repeat(64),'a'.repeat(63),'g'.repeat(64),
  'a'.repeat(65),' '+A,123,{},[A],true]){
  const id=decisionIdentity(card,opts(invalid));
  assert.equal(id,unknown,'invalid fingerprint must not change identity: '+String(invalid));
  assert.notEqual(id,decisionIdentity(card,opts(A)),'invalid fingerprint must not forge version A');
  assert.notEqual(id,decisionIdentity(card,opts(B)),'invalid fingerprint must not forge version B');
 }
 // approvedFactorRanking remains an independent part of the canonical object.
 const ranked={...card,factorRanking:{rankingApplied:true,modelFingerprint:A,sourceCheckId:'src',signalDay:day,targetDay:day}};
 assert.notEqual(decisionIdentity(ranked,opts()),unknown);
 assert.notEqual(decisionIdentity(ranked,opts(A)),decisionIdentity(ranked,opts(B)));
});

test('the centre passes the loaded fingerprint to both identity call sites',async()=>{
 const a=await buildDecisionCenter(centered(A),{now});
 assert.equal(a.ruleFingerprint,A);assert.equal(a.cards.length,1);
 const cardA=a.cards[0];assert.match(cardA.decisionId,HEX);
 assert.equal(cardA.decisionId,decisionIdentity(cardA,{...identityOpts(a),ruleFingerprint:A}));
 assert.equal(entryOf(a,cardA).decisionId,cardA.decisionId);
 assert.equal(entryOf(a,cardA).identityStatus,'stable');
 const b=await buildDecisionCenter(centered(B),{now});
 assert.equal(b.ruleFingerprint,B);assert.equal(b.cards.length,1);
 assert.notEqual(b.cards[0].decisionId,cardA.decisionId,'a replaced evaluator release cannot reuse the old decisionId');
 assert.equal(b.cards[0].decisionId,decisionIdentity(b.cards[0],identityOpts(b)));
 assert.equal(entryOf(b,b.cards[0]).decisionId,b.cards[0].decisionId);
});

test('centre keeps card/entry identity agreement for unknown, missing and invalid fingerprints',async()=>{
 const unknown=await buildDecisionCenter(state(),{now});
 assert.equal(unknown.ruleFingerprint,null);assert.equal(unknown.cards.length,1);
 assert.equal(unknown.cards[0].decisionId,decisionIdentity(unknown.cards[0],identityOpts(unknown)));
 assert.equal(entryOf(unknown,unknown.cards[0]).decisionId,unknown.cards[0].decisionId);
 for(const invalid of [null,'','INVALID','A'.repeat(64),'a'.repeat(63),123,{A}]){
  const s=centered(invalid),board=await buildDecisionCenter(s,{now});
  // The board fingerprint is consumed by daily-pick-review's freeze chain
  // (pick-review-protocol.registration) and must never echo an unverified
  // source release as if it were a known version.
  assert.equal(board.ruleFingerprint,null,'invalid fingerprint must not be echoed as a version: '+String(invalid));
  assert.equal(board.cards.length,1);
  assert.equal(board.cards[0].decisionId,unknown.cards[0].decisionId,
   'invalid fingerprint must not manufacture a version: '+String(invalid));
  assert.equal(entryOf(board,board.cards[0]).decisionId,board.cards[0].decisionId);
 }
 const a=await buildDecisionCenter(centered(A),{now});
 assert.notEqual(unknown.cards[0].decisionId,a.cards[0].decisionId);
 assert.equal(a.decisionLedger.status,'ready');
});
