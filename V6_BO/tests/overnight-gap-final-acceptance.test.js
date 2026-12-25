'use strict';
/*
 * WB-120 final ruling #5 acceptance: continue the original launch-breakout /
 * overnight-gap-risk task along three explicit contracts.
 *   A1 a previous day without real risk evidence must not default to low risk
 *   A2 next-day 9:25 auction evidence stays separate from the prior-day view
 *   A3 an unverified strategy must not change official admission
 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const R=require('../src/core/overnight-gap-risk-evaluation');
const ROOT=path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
const DAY='2026-12-25',NEXT='2026-12-26';
const at=(d,s)=>Date.parse(d+'T'+s+'+08:00');
const base=extra=>({code:'600001',tradeDate:DAY,asOf:at(DAY,'15:00:00'),phase:'pre-close',
 prevClose:10,knownAt:at(DAY,'15:00:00'),...extra});

test('A1 前一天缺少真实风险证据：insufficient-data/unknown，不得默认低风险，且不改变机会分',()=>{
 const r=R.evaluateOvernightGapRisk(base());
 assert.equal(r.status,'insufficient-data');
 assert.equal(r.level,'unknown');
 assert.match(r.reason,/不得默认低风险/);
 assert.equal(r.riskTarget,'lowOpenNext');
 assert.equal(r.opportunityScoreInfluence,null);
 assert.equal(r.probability,null);
 assert.equal(r.researchOnly,true);
 assert.equal(r.weightsChanged,false);
 // Evidence insufficiency neither vetoes nor certifies: the score is returned intact.
 assert.equal(R.riskOverridesOpportunity(r),false);
 const g=R.gateOpportunity(92,r);
 assert.equal(g.allowed,true);
 assert.equal(g.opportunityScore,92);
 assert.equal(g.riskLevel,'unknown');
 assert.equal(R.gateOpportunity(92,null).opportunityScore,92);
 // A declared, real -1% gap is evidence and can still be evaluated as low.
 const evidenced=R.evaluateOvernightGapRisk(base({openGapPct:-1,openGapUnit:'percent'}));
 assert.equal(evidenced.status,'evaluated');
 assert.equal(evidenced.level,'low');
 assert.equal(evidenced.category,'overnight-gap-down');
 assert.equal(evidenced.categoryBasis,'prevClose');
 // Missing prevClose / future knownAt / undeclared openGap unit all stay unknown.
 for(const args of [base({prevClose:null}),base({knownAt:at(DAY,'15:00:01'),asOf:at(DAY,'15:00:00')}),
  base({openGap:-0.035}),base({auctionEvidence:{quoteAt:at(DAY,'09:25:30'),receivedAt:at(DAY,'09:25:31')}})])
  assert.equal(R.evaluateOvernightGapRisk(args).status,'insufficient-data');
});

test('A2 次日竞价证据与前日预测分离：三段状态机、前日仅作阶段/时钟门',()=>{
 const pre=R.evaluateOvernightGapRisk(base());
 assert.equal(pre.status,'insufficient-data');
 const auctionAt=at(NEXT,'09:25:30');
 const auc=R.evaluateOvernightGapRisk({code:'600001',tradeDate:NEXT,asOf:auctionAt,
  phase:'auction-0925',prevClose:10,knownAt:auctionAt,openGapPct:-5.5,openGapUnit:'percent',
  previous:pre,auctionEvidence:{quoteAt:at(NEXT,'09:25:20'),receivedAt:at(NEXT,'09:25:25')}});
 assert.equal(auc.status,'evaluated');
 assert.equal(auc.level,'high');
 assert.equal(auc.category,'overnight-gap-down');
 assert.equal(auc.openGapPct,-5.5);
 assert.equal(auc.evidenceClock,auctionAt);
 assert.notEqual(auc.evidenceClock,pre.evidenceClock);
 assert.equal(pre.evidenceClock,at(DAY,'15:00:00'));
 assert.equal(Object.hasOwn(auc,'previous'),false);
 assert.equal(Object.hasOwn(auc,'prediction'),false);
 assert.equal(auc.riskTarget,'lowOpenNext');
 assert.equal(R.riskOverridesOpportunity(auc),true);
 assert.equal(R.gateOpportunity(96,auc).allowed,false);
 assert.equal(R.gateOpportunity(96,auc).opportunityScore,96);
 // Prior-day evaluation may not consume auction evidence, and phases never regress.
 assert.equal(R.evaluateOvernightGapRisk(base({auctionEvidence:{quoteAt:at(NEXT,'09:25:20'),receivedAt:at(NEXT,'09:25:25')}})).status,'insufficient-data');
 const regress=R.evaluateOvernightGapRisk({...base(),previous:auc});
 assert.equal(regress.status,'insufficient-data');
 assert.match(regress.reason,/阶段不得回退/);
 assert.deepEqual(R.PHASES,['pre-close','auction-0925','post-open']);
 // Post-open evidence has its own admission gate.
 const post=R.evaluateOvernightGapRisk({code:'600001',tradeDate:NEXT,asOf:at(NEXT,'09:45:00'),
  phase:'post-open',prevClose:10,openPrice:9.4,knownAt:at(NEXT,'09:45:00'),openGapPct:-5.5,
  openGapUnit:'percent',previous:auc,
  postOpenEvidence:{knownAt:at(NEXT,'09:45:00'),maxFadeFromOpenPct:-2.1}});
 assert.equal(post.status,'evaluated');
 // An observed post-open fade is its own mutually exclusive class with its own
 // basis (openPrice); it is never folded back into the overnight gap verdict.
 assert.equal(post.category,'intraday-adverse');
 assert.equal(post.categoryBasis,'openPrice');
});

test('A3 未验证策略不得改变正式准入：研究标志、机会分原样、server veto 形态不变',()=>{
 const high=R.evaluateOvernightGapRisk(base({openGapPct:-6,openGapUnit:'percent'}));
 for(const [k,v] of Object.entries({researchOnly:true,canTrade:false,canNotify:false,
  certifiedLive:false,weightsChanged:false,probability:null,opportunityScoreInfluence:null}))
  assert.equal(high[k],v,k);
 assert.equal(high.allowOpportunityUpgrade,false);
 assert.equal(R.riskOverridesOpportunity(high),true);
 assert.equal(R.riskOverridesOpportunity(null),false);
 assert.equal(R.riskOverridesOpportunity({status:'evaluated',level:'high',allowOpportunityUpgrade:true}),false);
 assert.equal(R.gateOpportunity(88,R.evaluateOvernightGapRisk(base({openGapPct:-1,openGapUnit:'percent'}))).opportunityScore,88);
 assert.deepEqual(Object.keys(R.CATEGORIES),['overnight-gap-down','intraday-adverse','rebound']);
 // Source gate: unchanged official opportunity model and exactly three veto sites.
 const src=read('server.js');
 assert.equal((src.match(/OvernightGapRisk\.riskOverridesOpportunity\(/g)||[]).length,3);
 assert.equal((src.match(/overnightGapRiskOf\(/g)||[]).length,4);
 assert.equal((src.match(/A\.nextDayLimitProb\(\{/g)||[]).length,4);
 assert.equal(src.includes('function nextDayLimitProb('),false);
 assert.match(src,/const OvernightGapRisk = require\('\.\/src\/core\/overnight-gap-risk-evaluation'\);/);
});
