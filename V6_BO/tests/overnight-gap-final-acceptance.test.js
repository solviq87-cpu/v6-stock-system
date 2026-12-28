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
const {DAY,NEXT,auction,post:postInput}=require('./overnight-gap-evidence');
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
 assert.equal(g.allowOpportunityUpgrade,false);
 // The same declaration before matching is not a measured gap.
 assert.equal(R.evaluateOvernightGapRisk(base({openGapPct:-1,openGapUnit:'percent'})).level,'unknown');
 // A verified opening field now supports a low-risk classification.
 const evidenced=R.evaluateOvernightGapRisk(auction(9.9,-1));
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
 const auc=R.evaluateOvernightGapRisk(auction(9.45,-5.5,{previous:pre}));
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
 const post=R.evaluateOvernightGapRisk(postInput(auc));
 assert.equal(post.status,'evaluated');
 // An observed post-open fade is its own mutually exclusive class with its own
 // basis (openPrice); it is never folded back into the overnight gap verdict.
 assert.equal(post.category,'intraday-adverse');
 assert.equal(post.categoryBasis,'openPrice');
});

test('A3 未验证策略不得改变正式准入：研究标志、机会分原样、server veto 形态不变',()=>{
 const high=R.evaluateOvernightGapRisk(auction(9.4,-6));
 for(const [k,v] of Object.entries({researchOnly:true,canTrade:false,canNotify:false,
  certifiedLive:false,weightsChanged:false,probability:null,opportunityScoreInfluence:null}))
  assert.equal(high[k],v,k);
 assert.equal(high.allowOpportunityUpgrade,false);
 assert.equal(R.riskOverridesOpportunity(high),true);
 assert.equal(R.riskOverridesOpportunity(null),false);
 assert.equal(R.riskOverridesOpportunity({status:'evaluated',level:'high',allowOpportunityUpgrade:true}),false);
 assert.equal(R.gateOpportunity(88,R.evaluateOvernightGapRisk(auction(9.9,-1))).opportunityScore,88);
 assert.deepEqual(Object.keys(R.CATEGORIES),['overnight-gap-down','intraday-adverse','rebound']);
 // Source gate: unchanged official opportunity model and exactly three veto sites.
 const src=read('server.js');
 assert.equal((src.match(/OvernightGapRisk\.riskOverridesOpportunity\(/g)||[]).length,3);
 assert.equal((src.match(/overnightGapRiskOf\(/g)||[]).length,4);
 assert.equal((src.match(/A\.nextDayLimitProb\(\{/g)||[]).length,4);
 assert.equal(src.includes('function nextDayLimitProb('),false);
 assert.match(src,/const OvernightGapRisk = require\('\.\/src\/core\/overnight-gap-risk-evaluation'\);/);
});

test('A4 原缺证输入不得借时钟或阶段名称假装已确认',()=>{
 const source=auction(9.4,-6);
 const weekend='2026-12-26',t=at(weekend,'09:25:30');
 const raw=source.auctionEvidence;
 for(const gap of [-6,-5.5,-3.5,-1]){
  for(const args of [base({openGapPct:gap,openGapUnit:'percent'}),
   base({openPrice:10*(1+gap/100),auctionEvidence:raw}),
   {...source,openGapPct:gap,auctionEvidence:undefined},
   {...source,openGapPct:gap,auctionEvidence:{quoteAt:raw.quoteAt,receivedAt:raw.receivedAt}},
   {...source,openGapPct:gap,tradeDate:weekend,asOf:t,knownAt:t,auctionEvidence:
     {...raw,tradeDate:weekend,quoteAt:t-10000,receivedAt:t-5000}}]){
   const r=R.evaluateOvernightGapRisk(args);
   assert.equal(r.status,'insufficient-data');
   assert.equal(r.level,'unknown');
   assert.equal(r.openGapPct,null);
   assert.equal(r.evidence,null);
   assert.equal(r.allowOpportunityUpgrade,false);
  }
 }
 for(const fields of [{openGap:-.06,openGapUnit:undefined,openGapPct:undefined},
  {openGap:-.06},{openGapPct:-6,openGapUnit:'fraction'},{openGapPct:-30},{openGapPct:null}])
  assert.equal(R.evaluateOvernightGapRisk({...source,...fields}).level,'unknown');
});

test('A5 15秒原报价边界、异股、冲突、作废、未来、超界时钟和标记均按原值判断',()=>{
 const row=auction(9.5,-5);
 function inspect(change){
  return R.evaluateOvernightGapRisk({...row,auctionEvidence:{...row.auctionEvidence,...change}});
 }
 assert.equal(inspect({quoteAt:row.asOf-15000}).level,'high');
 for(const change of [{quoteAt:row.asOf-15001},{quoteAt:Number.MAX_SAFE_INTEGER},
  {knownAt:row.asOf+1},{receivedAt:row.asOf+1},{tradeDate:DAY},{code:'600002'},{symbol:'000001'},
  {preClose:10.01},{open:9.51},{price:9.49},{auctionEvidenceKind:'indicative-reference'},
  {delayed:true},{halt:true},{sourceConflict:true},{quoteSourceConflict:true},{conflict:true},
  {withdrawn:true},{invalidatedAt:row.asOf},{expired:true},{quoteMode:'replay'},{synthetic:true},
  {suspended:true},{quoteStatus:'stale'},{stale:true},{fixture:true},{priceBasis:'qfq'}]){
  assert.equal(inspect(change).status,'insufficient-data',JSON.stringify(change));
 }
 assert.equal(R.evaluateOvernightGapRisk({...row,asOf:at(NEXT,'09:26:00')}).level,'unknown');
});

test('A6 开盘后独立核对竞价与承接原件，拒绝改写历史、价基变化或裸反弹因子',()=>{
 const auc=R.evaluateOvernightGapRisk(auction(9.45,-5.5));
 const post=postInput(auc);
 const tick=post.postOpenEvidence;
 assert.equal(R.evaluateOvernightGapRisk(post).level,'high');
 const changed={...post,openPrice:9.9,openGapPct:-1,postOpenEvidence:{...tick,open:9.9}};
 const bad=[changed,{...post,openPrice:9.4,postOpenEvidence:{knownAt:post.asOf,maxFadeFromOpenPct:-2.1}},
  {...post,previous:{...auc,code:'000001'}},{...post,previous:{...auc,tradeDate:DAY}},
  {...post,previous:{...auc,phase:'post-open'}},{...post,previous:{...auc,knownAt:post.knownAt+1}},
  {...post,factors:{reversalAfterSpikePct:5}},{...post,postOpenEvidence:{...tick,volume:0}},
  {...post,postOpenEvidence:{...tick,maxFadeFromOpenPct:0}},{...post,postOpenEvidence:{...tick,knownAt:post.asOf+1}}];
 for(const args of bad)assert.equal(R.evaluateOvernightGapRisk(args).status,'insufficient-data',JSON.stringify(args));
});
