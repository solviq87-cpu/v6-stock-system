'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const R=require('../src/core/overnight-gap-risk-evaluation');
const PC=require('../src/core/probability-contract');
const LI=require('../src/core/learning-outcome-integrity');
const ROOT=path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
const {DAY,NEXT:NEXT_DAY,auction,opening,continuous,post:postInput}=require('./overnight-gap-evidence');
const at=s=>Date.parse(DAY+'T'+s+'+08:00');
const base=extra=>({code:'600001',tradeDate:DAY,asOf:at('15:00:00'),phase:'pre-close',
 prevClose:10,knownAt:at('15:00:00'),...extra});

test('G1 独立风险对象：与次日触板机会分平级、不可折算、不覆盖机会分',()=>{
 const r=R.evaluateOvernightGapRisk(auction(9.4,-6));
 assert.equal(r.status,'evaluated');
 assert.equal(r.level,'high');
 assert.equal(r.riskTarget,'lowOpenNext');
 assert.equal(PC.riskTargetLabel('lowOpenNext'),'次日低开风险');
 assert.equal(r.opportunityScoreInfluence,null);
 assert.equal(r.probability,null);
 assert.equal(r.researchOnly,true);
 assert.equal(r.canTrade,false);
 assert.equal(r.canNotify,false);
 assert.equal(r.weightsChanged,false);
 assert.equal(Object.hasOwn(r,'opportunityScore'),false);
 assert.equal(Object.hasOwn(r,'score'),false);
 assert.equal(r.allowOpportunityUpgrade,false);
 assert.equal(r.category,'overnight-gap-down');
 assert.equal(r.categoryBasis,'prevClose');
 // The original opportunity contract is unchanged.
 assert.equal(PC.targetFor('yier',undefined),'ztNext');
 assert.equal(PC.shapeTarget('ztNext'),'zt');
 assert.equal(PC.targetFor('yier','lowOpenNext'),null);
 assert.equal(PC.targetFor('unknown-type','nope'),null);
});

test('G2 高风险覆盖高机会分：只允许禁止上调/出榜，机会分原样返回',()=>{
 const high=R.evaluateOvernightGapRisk(auction(9.4,-6));
 assert.equal(R.riskOverridesOpportunity(high),true);
 const g=R.gateOpportunity(92,high);
 assert.equal(g.allowed,false);
 assert.equal(g.opportunityScore,92);
 assert.equal(g.riskLevel,'high');
 assert.match(g.reason,/独立次日低开风险否决/);
 const low=R.evaluateOvernightGapRisk(auction(9.9,-1));
 assert.equal(low.level,'low');
 assert.equal(R.riskOverridesOpportunity(low),false);
 assert.equal(R.gateOpportunity(88,low).allowed,true);
 assert.equal(R.gateOpportunity(88,null).allowed,true,'证据不足不否决，避免误伤');
 const unknown=R.evaluateOvernightGapRisk(base({prevClose:null}));
 assert.equal(R.riskOverridesOpportunity(unknown),false);
});

test('G3 openGap 口径统一：显式 percent/fraction 归一化，未声明单位或超范围拒绝',()=>{
 assert.equal(R.OPEN_GAP_UNIT,'percent');
 assert.equal(LI.OPEN_GAP_UNIT,'percent');
 assert.equal(LI.MAX_ABS_OPEN_GAP_PCT,21);
 assert.equal(R.unifyOpenGap(-3.5,'percent'),-3.5);
 assert.equal(R.unifyOpenGap(-0.035,'fraction'),-3.5);
 assert.equal(R.unifyOpenGap(-3.5,undefined),null);
 assert.equal(R.unifyOpenGap(-3.5,'ratio'),null);
 assert.equal(R.unifyOpenGap(-25,'percent'),null);
 assert.equal(R.unifyOpenGap(-0.25,'fraction'),null);
 const fraction=R.evaluateOvernightGapRisk(base({openGap:-0.06,openGapUnit:'fraction',phase:'auction-0925',
  asOf:at('09:25:30'),knownAt:at('09:25:30'),auctionEvidence:opening(9.4,DAY)}));
 assert.equal(fraction.openGapPct,-6);
 assert.equal(fraction.openGapUnit,'percent');
 assert.equal(fraction.level,'high');
 assert.equal(R.evaluateOvernightGapRisk(base({openGap:-0.06})).status,'insufficient-data');
 assert.equal(R.evaluateOvernightGapRisk(base({openGapPct:-3.5,openGapUnit:'fraction'})).status,'insufficient-data');
 assert.equal(R.evaluateOvernightGapRisk(base({openGapPct:-30,openGapUnit:'percent'})).status,'insufficient-data');
 // Integrity gate rejects an out-of-range percent but keeps -2.5 legal.
 assert.equal(LI.outcomeWindow({date:'2026-12-24',type:'yier',ts:at('15:00:00')-86400000,
  nd:{date:DAY,closeGain:1,maxGain:1,nextPct:1,openGap:-2.5,
   integrity:{version:'calendar-final-ohlcv-v1',targetDate:DAY}}},false,at('15:20:00')),'matured');
});

test('G4 三段状态机：阶段不得回退、时钟不得倒退、未来时点一律拒绝',()=>{
 const pre=R.evaluateOvernightGapRisk(base());
 assert.equal(pre.phase,'pre-close');
 assert.equal(pre.evidenceClock,at('15:00:00'));
 const auc=R.evaluateOvernightGapRisk(auction(9.45,-5.5,{previous:pre}));
 assert.equal(auc.status,'evaluated');
 assert.equal(auc.level,'high');
 assert.equal(auc.category,'overnight-gap-down');
 const post=R.evaluateOvernightGapRisk(postInput(auc));
 assert.equal(post.status,'evaluated');
 // Backward / repeated phase, reversed clock, future knownAt are all fail-closed.
 const bad=R.evaluateOvernightGapRisk({...base(),phase:'pre-close',previous:auc});
 assert.equal(bad.status,'insufficient-data');
 assert.match(bad.reason,/阶段不得回退/);
 assert.match(R.evaluateOvernightGapRisk({...base({knownAt:at('15:00:00')-1000}),previous:{phase:'pre-close',knownAt:at('15:00:00')}}).reason,/阶段不得回退/);
 const future=R.evaluateOvernightGapRisk(base({knownAt:at('15:00:01'),asOf:at('15:00:00')}));
 assert.equal(future.status,'insufficient-data');
 assert.match(future.reason,/已知时点超出/);
 assert.equal(R.evaluateOvernightGapRisk(base({asOf:Date.parse('2026-12-26T15:00:00+08:00')})).status,'insufficient-data');
 assert.deepEqual(R.PHASES,['pre-close','auction-0925','post-open']);
});

test('G5 隔夜低开 / 开盘后不利波动 / 反弹三类互斥，各自基准不混用',()=>{
 const gap=R.evaluateOvernightGapRisk(auction(9.65,-3.5));
 assert.equal(gap.category,'overnight-gap-down');
 assert.equal(gap.categoryBasis,'prevClose');
 assert.equal(gap.level,'elevated');
 // A 20% board allows this drawdown without crossing the lower price limit.
 const minute=(mm,price,volume)=>({symbol:'300001',date:DAY,phase:mm===30?'open':'minute',minute:540+mm,
  price,volume,knownAt:at('09:'+mm+':00'),prevClose:200,quoteSource:'tencent'});
 const movement=(rows,extra={})=>R.evaluateOvernightGapRisk({...base({code:'300001',prevClose:200,openGapPct:-1,openGapUnit:'percent'}),
  phase:'post-open',asOf:at('09:45:00'),knownAt:at('09:45:00'),openPrice:198,
  postOpenEvidence:continuous(DAY,'300001',200,198,rows.at(-1).price,
   {quoteAt:at("09:45:00"),receivedAt:at("09:45:00"),maxFadeFromOpenPct:-9.5,windowRows:rows,...extra})});
 const first=[minute(30,198,500),minute(31,179.19,500)];
 const adverse=movement([...first,...Array.from({length:14},(_,i)=>minute(32+i,179.19,500))]);
 assert.equal(adverse.category,'intraday-adverse');
 assert.equal(adverse.categoryBasis,'openPrice');
 assert.equal(adverse.level,'elevated');
 const rebound=movement([...first,minute(32,180,2000),...Array.from({length:13},(_,i)=>minute(33+i,182.16,1000))],
  {volumeSpikeMultiple:2,reversalAfterSpikePct:1.2});
 assert.equal(rebound.level,'elevated','反弹不能抹去已发生的早盘不利波动');
 assert.equal(rebound.category,'rebound');
 assert.equal(rebound.categoryBasis,'spike.price');
 assert.deepEqual(Object.keys(R.CATEGORIES),['overnight-gap-down','intraday-adverse','rebound']);
});

test('G6 证据复用与时点绑定：首末封/炸板/换手/板块/公告只作已知风险事实',()=>{
 const r=R.evaluateOvernightGapRisk(auction(9.4,-6,{
  factors:{firstSealTime:'09:35',lastSealTime:'14:52',breakCount:3,turnoverPct:18.5,
   sectorLinkage:2,marketMood:-4,announcementType:'风险提示'},
  announcements:[{id:'a1',source:'cninfo',publishedAt:at('14:00:00'),knownAt:at('14:10:00')}]}));
 assert.equal(r.status,'evaluated');
 assert.equal(r.evidence.firstSealTime,'09:35');
 assert.equal(r.evidence.lastSealTime,'14:52');
 assert.equal(r.evidence.breakCount,3);
 assert.equal(r.evidence.turnoverPct,18.5);
 assert.equal(r.evidence.announcementType,'风险提示');
 assert.equal(r.evidence.announcements.length,1);
 assert.equal(r.opportunityScoreInfluence,null);
 assert.equal(r.factors.breakCount,3);
 const late=R.evaluateOvernightGapRisk(auction(9.4,-6,{announcements:[{id:'a1',source:'cninfo',
  publishedAt:at('14:00:00'),knownAt:at('16:00:00')+3*86400000}]}));
 assert.equal(late.status,'insufficient-data');
 assert.match(late.reason,/公告时点或来源不可信/);
 assert.equal(R.evaluateOvernightGapRisk(auction(9.4,-6,{factors:{breakCount:'三'}})).status,'insufficient-data');
 // Auction original quote/received timestamps must be within the 9:25 minute.
 const aucOk=R.evaluateOvernightGapRisk({code:'600001',tradeDate:DAY,asOf:at('09:25:30'),
  phase:'auction-0925',prevClose:10,knownAt:at('09:25:30'),openGapPct:-6,openGapUnit:'percent',
  auctionEvidence:{...opening(9.4,DAY),quoteAt:at('09:25:15'),receivedAt:at('09:25:20')}});
 assert.equal(aucOk.status,'evaluated');
 const aucBad=R.evaluateOvernightGapRisk({code:'600001',tradeDate:DAY,asOf:at('09:25:30'),
  phase:'auction-0925',prevClose:10,knownAt:at('09:25:30'),openGapPct:-6,openGapUnit:'percent',
  auctionEvidence:{...opening(9.4,DAY),quoteAt:at('09:24:10'),receivedAt:at('09:24:20')}});
 assert.equal(aucBad.status,'insufficient-data');
 assert.match(aucBad.reason,/竞价原始时点/);
});

test('源码门：server.js 四处独立 veto 门与既有 nextDayLimitProb 调用形态不变',()=>{
 const src=read('server.js');
 assert.match(src,/const OvernightGapRisk = require\('\.\/src\/core\/overnight-gap-risk-evaluation'\);/);
 assert.match(src,/function overnightGapRiskOf\(/);
 assert.equal((src.match(/OvernightGapRisk\.riskOverridesOpportunity\(/g)||[]).length,3);
 assert.equal((src.match(/overnightGapRiskOf\(/g)||[]).length,4); // definition + 3 call sites
 assert.match(src,/独立次日低开风险否决/);
 assert.match(src,/a real 9:25 auction gap must not be/);
 // The original opportunity model and its local adjustments are untouched.
 assert.equal((src.match(/A\.nextDayLimitProb\(\{/g)||[]).length,4);
 assert.equal(src.includes('function nextDayLimitProb('),false,'机会模型不得在 server.js 复制第二套');
});

test('overnight assessment rejects foreign or late announcements and inconsistent auction clocks',()=>{
 const input=auction(9.4,-6),q=input.auctionEvidence;
 const announcement={id:'fixture',source:'fixture',code:input.code,publishedAt:q.quoteAt,knownAt:q.receivedAt};
 const read=fields=>R.evaluateOvernightGapRisk({...input,announcements:[{...announcement,...fields}]});
 assert.equal(read({receivedAt:q.receivedAt,recordedAt:input.knownAt}).status,'evaluated');
 for(const patch of [{code:'600002'},{symbol:'600002'},{securities:['600002']},{withdrawn:true},
  {revokedAt:input.knownAt},{status:'superseded'},{availableAt:input.knownAt+1},{id:' '}])
  assert.equal(read(patch).status,'insufficient-data',JSON.stringify(patch));
 const {auctionSourceRows}=require('../src/core/auction-source-rows');
 for(const patch of [{day:DAY},{sourceAt:q.quoteAt-1},{sourceAt:q.receivedAt+1},{eastmoneyMarketId:0}]){
  const auctionEvidence={...q,...patch};
  assert.equal(R.evaluateOvernightGapRisk({...input,auctionEvidence}).status,'insufficient-data',JSON.stringify(patch));
  assert.deepEqual(auctionSourceRows([auctionEvidence],3,input.knownAt),[]);
 }
});
