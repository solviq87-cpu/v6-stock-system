'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {historicalExplanations}=require('../src/core/research-explanation-projection');
function history(source='imported'){
 const bars=[];
 for(let i=0;bars.length<46;i++){
  const d=new Date(Date.UTC(2026,0,5+i));
  if(d.getUTCDay()===0||d.getUTCDay()===6)continue;
  const value=10+bars.length*.055;
  bars.push({date:d.toISOString().slice(0,10),open:value,high:value+.2,
    low:value-.2,close:value+.06,volume:1000000,amount:11000000});
 }
 return {source,provider:'unit-fixture-research',asOf:bars.at(-1).date,
  stocks:[{symbol:'600001',name:'测试股票',market:'main',bars}]};
}
test('dated imported sample has traced explanations but no official or live candidates',()=>{
 const h=history(),before=structuredClone(h);
 const out=historicalExplanations(h);
 assert.equal(out.mode,'historical-selection-evidence');
 assert.equal(out.status,'evaluated');
 assert.equal(out.dataStatus,'imported-unverified');
 assert.equal(out.canTrade,false);
 assert.equal(out.verifiedLive,false);
 assert.equal(out.officialCandidates,0);
 assert.equal(out.total,1);
 assert.equal(out.candidates.length,1);
 assert.equal(out.candidates[0].historicalOnly,true);
 assert.equal(out.candidates[0].rationale.selection.officialCandidate,false);
 assert.ok(Array.isArray(out.candidates[0].rationale.selection.rules));
 assert.ok(Array.isArray(out.candidates[0].rationale.factors));
 assert.equal(out.candidates[0].rationale.whyUp.confirmedCauses.length,0);
 assert.equal(out.candidates[0].rationale.price.status,'imported-unverified');
 assert.deepEqual(h,before,'must not mutate historical input');
});
test('simulation has no present-day rising attribution and no official watchlist',()=>{
 const out=historicalExplanations(history('fixture'));
 assert.equal(out.dataStatus,'simulated');
 assert.equal(out.candidates.length,1);
 assert.equal(out.candidates[0].rationale.selection.watchEligible,false);
 assert.equal(out.candidates[0].rationale.selection.officialCandidate,false);
 assert.equal(out.candidates[0].rationale.whyUp.observedRise,false);
 assert.equal(out.researchWatchlist.length,0);
});
test('same-day market sector linkage is imported and unverified, never a proven cause',()=>{
 const h=history();
 const observed=Date.parse(h.asOf+'T14:55:00+08:00');
 const market={linkage:{market:{source:'market-fixture',observedAt:observed,
   tradeDate:h.asOf,breadthScore:65,coverage:.91},
   sectors:{'600001':{name:'人工智能',relativeStrengthScore:82,source:'sector-fixture',
     tradeDate:h.asOf,observedAt:observed}}}};
 const out=historicalExplanations(h,{market});
 const reason=out.candidates[0].rationale;
 assert.equal(reason.market.status,'imported-unverified');
 assert.equal(reason.sector.status,'imported-unverified');
 assert.equal(reason.sector.name,'人工智能');
 assert.equal(reason.whyUp.confirmedCauses.length,0);
 assert.ok(reason.whyUp.possibleContributors.some(x=>x.includes('板块')));
});
test('stale market and mismatched sector dates remain unknown',()=>{
 const h=history();
 const observed=Date.parse(h.asOf+'T10:00:00+08:00');
 const market={linkage:{market:{source:'market-fixture',observedAt:observed,
   tradeDate:h.asOf,breadthScore:95,coverage:.95},
   sectors:{'600001':{name:'人工智能',relativeStrengthScore:99,source:'sector-fixture',
     tradeDate:'2025-01-01',observedAt:observed}}}};
 const out=historicalExplanations(h,{market});
 const reason=out.candidates[0].rationale;
 assert.equal(reason.market.status,'unknown');
 assert.equal(reason.sector.status,'unknown');
 assert.ok(reason.whyUp.possibleContributors.every(x=>!x.includes('所属板块相对强度')));
});
test('undated historical bars cannot be presented as dated market selection',()=>{
 const h=history();h.stocks[0].bars.forEach(b=>delete b.date);
 const out=historicalExplanations(h);
 assert.equal(out.status,'not-evaluated');
 assert.equal(out.candidates.length,0);
 assert.equal(out.verifiedLive,false);
});
test('complete workbench integrates additional explanation into existing route result',()=>{
 const src=fs.readFileSync(path.join(__dirname,'../src/core/complete-workbench.js'),'utf8');
 const route=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
 assert.ok(src.includes('selectionEvidence=historicalExplanations'));
 assert.ok(src.includes('const strategies={coverage:native.coverage,details:native.details,replay:native.replay}'));
 assert.ok(src.includes('strategies,selectionEvidence,eightPointFlow'));
 assert.ok(route.includes("if (p === '/api/research/complete-run')"));
 assert.ok(route.includes("if(!requireEditor(res,req.__tok,req))return;"));
});

function universeSample(){
 const h=history(),s=h.stocks[0],last=s.bars.at(-1),price=Math.round(s.bars.at(-2).close*110)/100;
 Object.assign(s,{isST:false,limitPct:10,sealQualityScore:90,auctionQualityScore:90,sectorHeatScore:90});
 for(const k of ['trendScore','relativeStrengthScore','maAlignmentScore','momentumScore','closeStrengthScore','turnoverQualityScore','breakoutScore','volumeScore','positionScore','fundFlowScore','liquidityScore','oversoldScore','reversalScore'])s[k]=90;
 s.riskScore=10;
 Object.assign(last,{open:price,high:price,low:price,close:price});
 h.universeHistory=[{symbol:s.symbol,from:s.bars[0].date,through:h.asOf,eligible:true,
  source:'isolated-membership',knownAt:'2025-12-31T00:00:00Z'}];
 return h;
}
function master(overrides={}){return {source:'isolated-security-master',dataVersion:'fixture-v1',
 knownAt:'2025-12-31T00:00:00Z',availableAt:'2025-12-31T01:00:00Z',listedOn:'2000-01-01',delistedOn:null,
 board:'main',isST:false,suspended:false,limitPct:10,priceBasis:'unadjusted',corporateActionStatus:'none',actionIds:[],
 feeVersion:'fixture-fee-v1',evidenceHash:'a'.repeat(64),...overrides};}
test('历史股票池已排除的证券保留规则证据但不进入研究观察池',()=>{
 const h=universeSample(),allowed=historicalExplanations(h);assert.equal(allowed.researchWatchlist.length,1);
 assert.equal(allowed.candidates[0].historicalModelPassed,true);assert.equal(allowed.modelPassedCount,1);
 h.universeHistory[0].eligible=false;const before=structuredClone(h),out=historicalExplanations(h),c=out.candidates[0];
 assert.ok(c.rationale.selection.rules.length>0);assert.equal(c.rationale.selection.watchEligible,false);
 assert.equal(c.rationale.pointInTimeUniverse.eligible,false);assert.equal(c.rationale.pointInTimeUniverse.reason,'NOT_IN_POINT_IN_TIME_UNIVERSE');
 assert.equal(c.historicalModelPassed,false);assert.equal(out.modelPassedCount,0);assert.equal(out.researchWatchlist.length,0);
 assert.equal(out.canTrade,false);assert.deepEqual(h,before);
});
test('股票池首次可知时点按原历史收盘截点核对，不使用之后的纳入信息',()=>{
 const h=universeSample(),row=h.universeHistory[0];row.knownAt=h.asOf+'T15:00:00+08:00';
 assert.equal(historicalExplanations(h).researchWatchlist.length,1);
 row.knownAt=h.asOf+'T15:00:00.001+08:00';const out=historicalExplanations(h);
 assert.equal(out.researchWatchlist.length,0);assert.equal(out.candidates[0].rationale.pointInTimeUniverse.reason,'NO_POINT_IN_TIME_MEMBERSHIP');
 row.knownAt='2025-12-31T00:00:00Z';row.through=h.stocks[0].bars.at(-2).date;
 assert.equal(historicalExplanations(h).researchWatchlist.length,0);
});
test('证券主数据的迟到、ST、停牌及退市状态分别限制历史观察资格',()=>{
 for(const [change,reason] of [
  [{availableAt:'2026-03-31T00:00:00Z'},'SECURITY_MASTER_NOT_AVAILABLE'],
  [{isST:true},'HISTORICAL_ST'],[{suspended:true},'HISTORICAL_SUSPENSION'],
  [{delistedOn:'2026-03-01'},'DELISTED']]){
  const h=universeSample(),row=h.universeHistory[0];row.eligible=false;row.securityMaster=master(change);
  const out=historicalExplanations(h);assert.equal(out.researchWatchlist.length,0);
  assert.equal(out.candidates[0].rationale.pointInTimeUniverse.reason,reason);
 }
 const h=universeSample();h.universeHistory[0].securityMaster=master();
 const good=historicalExplanations(h);assert.equal(good.researchWatchlist.length,1);
 assert.equal(good.candidates[0].rationale.pointInTimeUniverse.verified,false);
});
test('每只证券按自身历史股票池身份核对，缺记录不借用其他证券资格',()=>{
 const h=universeSample(),second=structuredClone(h.stocks[0]);second.symbol='600002';h.stocks.push(second);
 const out=historicalExplanations(h);assert.deepEqual(out.researchWatchlist.map(c=>c.symbol),['600001']);
 const c=out.candidates.find(c=>c.symbol==='600002');assert.equal(c.rationale.selection.watchEligible,false);
 assert.equal(c.rationale.pointInTimeUniverse.reason,'NO_POINT_IN_TIME_MEMBERSHIP');
});
test('没有历史股票池的旧研究保留未知，不伪造身份认证',()=>{
 const h=universeSample();delete h.universeHistory;const out=historicalExplanations(h),e=out.candidates[0].rationale.pointInTimeUniverse;
 assert.equal(out.researchWatchlist.length,1);assert.equal(e.declared,false);assert.equal(e.verified,false);
 assert.equal(out.verifiedLive,false);assert.equal(out.canTrade,false);
});
test('历史解释复用原股票池校验，重叠及非法身份不能绕过直接调用',()=>{
 const h=universeSample();h.universeHistory.push({...h.universeHistory[0]});
 assert.throws(()=>historicalExplanations(h),/重叠/);
 h.universeHistory.pop();h.universeHistory[0].symbol=600001;assert.throws(()=>historicalExplanations(h),/证券身份/);
});

test('L29 existing comprehensive historical research entry carries actual scanner per-strategy results and contrary conditions',()=>{
 const h=universeSample(),result=historicalExplanations(h),r=result.candidates[0].rationale;
 const pack=require('../strategies/a-share-strategy-pack.json');
 assert.equal(r.strategyEvaluations.length,pack.strategies.length);
 assert.equal(new Set(r.strategyEvaluations.map(v=>v.strategyIdentity)).size,pack.strategies.length);
 assert.ok(r.strategyEvaluations.every(v=>Array.isArray(v.hits)&&Array.isArray(v.counterEvidence)));
 assert.equal(result.canTrade,false);
 assert.equal(r.selection.officialCandidate,false);
 const {scanUniverse}=require('../src/strategy/research-v2-universe-scanner');
 const {candidateRationale}=require('../src/strategy/candidate-rationale');
 const at=Date.parse(h.asOf+'T15:00:00+08:00'),s=h.stocks[0];
 const input={...s,price:s.bars.at(-1).close,close:s.bars.at(-1).close,volume:s.bars.at(-1).volume,feed:{source:'imported',timestamp:at}};
 const scan=scanUniverse({stocks:[input],now:at,maxAgeMs:0,requireReal:false});
 assert.equal(scan.items.length,1);
 assert.equal(candidateRationale(scan.items[0],{stock:input,asOf:at}).strategyEvaluations.length,pack.strategies.length);
});

function receiptedHistory(){
 const bars=Array.from({length:122},(_,i)=>{
  const date=new Date(Date.parse('2026-11-27T00:00:00Z')-(121-i)*86400000).toISOString().slice(0,10);
  const quiet=i>=117,close=quiet?10.22+(i-117)*.002:10+(i%3)*.03;
  return {date,open:close-.01,close,high:quiet?close+.015:10.30,
   low:quiet?close-.02:9.9,volume:quiet?600:1000,complete:true,closed:true,
   corporateAction:false,knownAt:Date.parse(date+'T15:00:00+08:00')};
 });
 return {source:'imported',provider:'isolated-receipted-history',asOf:bars.at(-1).date,
  priceBasis:'unadjusted',stocks:[{symbol:'600001',name:'隔离研究股票',market:'main',
   priceBasis:'unadjusted',sampleSet:'test',limitPct:10,bars}]};
}

function calendarReceiptedHistory(){
 const h=receiptedHistory(),timestamp=Date.parse(h.asOf+'T15:00:00+08:00');
 const {readResearchCalendar}=require('../src/core/research-calendar-source');
 const days=readResearchCalendar({symbol:'600001',asOf:timestamp}).tradeDates.filter(d=>d<=h.asOf).slice(-122);
 assert.equal(days.length,122);
 h.stocks[0].bars.forEach((b,i)=>{b.date=days[i];b.knownAt=Date.parse(b.date+'T15:10:00+08:00');});
 h.asOf=days.at(-1);
 // A same-day close sequence is reachable only at/after the shared 15:10
 // receipt cutoff. Legacy callers without decisionAt still evaluate at 15:00.
 h.decisionAt=h.asOf+'T15:10:00+08:00';
 return h;
}

function publicFactorHistory(){
 const h=calendarReceiptedHistory(),s=h.stocks[0];
 s.factorHistory={symbol:s.symbol,market:s.market,metadataByDate:{[h.asOf]:{
  source:'isolated-public-factor-history',datasetVersion:'pit-factor-fixture-v1',
  priceAdjustment:'split-dividend-adjusted',volumeAdjustment:'split-adjusted',volumeUnit:'shares',
  adjustmentAsOf:h.asOf+'T15:00:00+08:00',amountUnit:'CNY',amountBasis:'actual-unadjusted-turnover'
 }},bars:s.bars.map((b,i)=>({...b,open:b.open*3,high:b.high*3,low:b.low*3,close:b.close*3,
  amount:1000000+i*1000,availableAt:Date.parse(b.date+'T15:01:00+08:00')}))};
 return h;
}

function lowBaseHistory(){
 const h=receiptedHistory(),s=h.stocks[0];
 s.bars=s.bars.slice(-60).map((b,i)=>{
  const close=i<45?20-i*.2:i<59?10.95:11;
  return {...b,open:close,high:close+.05,low:close-.05,close,volume:i>=55?500:1000};
 });
 h.asOf=s.bars.at(-1).date;
 return h;
}
function volumeStallHistory(){
 const h=receiptedHistory(),source=h.stocks[0];
 const make=(symbol,lastVolume)=>{
  const s=structuredClone(source);Object.assign(s,{symbol,name:symbol});
  s.bars=s.bars.slice(-60).map((b,i)=>{
   const close=10+i*.1;
   return {...b,open:close,high:close+.05,low:close-.05,close,volume:i===59?lastVolume:1000};
  });
  return s;
 };
 h.stocks=[make('600001',3000),make('600002',1000)];
 h.asOf=h.stocks[0].bars.at(-1).date;
 return h;
}
const originalContract=out=>({
 candidates:out.candidates.map(c=>[c.symbol,c.score,c.rationale.selection.watchEligible]),
 watch:out.researchWatchlist.map(x=>x.symbol)
});
function paperWithNormalizedDatasetIdentity(paper){
 const {auditPaperReplayProvenance}=require('../src/core/paper-replay');
 const audit=auditPaperReplayProvenance(paper);
 assert.equal(audit.ok,true,audit.errors.join(';'));
 assert.ok(audit.signals>0,'the isolation fixture must exercise signal identities');
 const projected=structuredClone(paper),original=paper.fingerprint,normalized='0'.repeat(64);
 const identityPaths=[],signalIds=new Map();
 const sha256=value=>require('node:crypto').createHash('sha256').update(JSON.stringify(value)).digest('hex');
 assert.match(original,/^[a-f0-9]{64}$/);
 function mapFields(value,path,mapper){
  if(Array.isArray(value)){value.forEach((item,i)=>mapFields(item,`${path}[${i}]`,mapper));return;}
  if(!value||typeof value!=='object')return;
  for(const [key,child] of Object.entries(value)){
   const childPath=`${path}.${key}`;
   if(mapper(value,key,child,childPath)!==true)mapFields(child,childPath,mapper);
  }
 }
 mapFields(projected,'paper',(object,key,child,path)=>{
  if(key!=='datasetFingerprint')return false;
  assert.equal(child,original,path);identityPaths.push(path);object[key]=normalized;return true;
 });
 projected.fingerprint=normalized;
 for(const signal of projected.signals){
  const previous=signal.signalId,{signalId,canTrade,...payload}=signal;
  assert.equal(canTrade,false);signalIds.set(previous,sha256(payload));
 }
 assert.equal(signalIds.size,projected.signals.length,'signal identities must be unique');
 mapFields(projected,'paper',(object,key,child,path)=>{
  if(key!=='signalId')return false;
  assert.ok(signalIds.has(child),`unknown signal reference at ${path}`);
  object[key]=signalIds.get(child);return true;
 });
 assert.ok(identityPaths.length>0,'paper must retain auditable nested dataset identities');
 return {projected,identityPaths,signalCount:signalIds.size};
}

test('early low-base evidence cannot create original watch eligibility or review-lane priority',()=>{
 const h=lowBaseHistory();
 const base=historicalExplanations(h,{market:{opportunityResearch:false}});
 const out=historicalExplanations(h),early=out.candidates[0].rationale.earlyOpportunityResearch;
 assert.ok(early.signals.some(x=>x.id==='early_low_base'));
 assert.equal(early.stage,'observe');
 assert.equal(early.canTrade,false);assert.equal(early.canNotify,false);
 assert.deepEqual(originalContract(base),{candidates:[['600001',0,false]],watch:[]});
 assert.deepEqual(originalContract(out),originalContract(base));
});

test('early volume-stall risk cannot reorder the original research watchlist',()=>{
 const h=volumeStallHistory();
 const base=historicalExplanations(h,{market:{opportunityResearch:false}});
 const out=historicalExplanations(h);
 const stalled=out.candidates.find(c=>c.symbol==='600001').rationale.earlyOpportunityResearch;
 const control=out.candidates.find(c=>c.symbol==='600002').rationale.earlyOpportunityResearch;
 assert.equal(stalled.stage,'risk-review');
 assert.deepEqual(stalled.riskSignals.map(x=>x.id),['early_volume_stall']);
 assert.deepEqual(control.riskSignals,[]);
 assert.deepEqual(originalContract(base),{
  candidates:[['600001',0,true],['600002',0,true]],watch:['600001','600002']});
 assert.deepEqual(originalContract(out),originalContract(base));
});

test('a late final bar fails closed before original scoring and cannot restore watch eligibility',()=>{
 const h=universeSample();
 h.stocks[0].bars.at(-1).knownAt=Date.parse(h.asOf+'T15:00:00.001+08:00');
 const out=historicalExplanations(h),c=out.candidates[0];
 assert.equal(c.quality.usable,false);
 assert.equal(c.score,null);
 assert.equal(c.historicalModelPassed,false);
 assert.equal(c.rationale.selection.watchEligible,false);
 assert.equal(out.modelPassedCount,0);
 assert.deepEqual(out.researchWatchlist,[]);
 assert.equal(out.canTrade,false);
});

test('close-sequence descriptive evidence reaches the original consumer without forward replay labels or selection changes',()=>{
 const h=calendarReceiptedHistory(),before=structuredClone(h),out=historicalExplanations(h),c=out.candidates[0],r=c.rationale;
 assert.equal(r.sequenceResearch.status,'descriptive-only');
 assert.equal(r.sequenceResearch.observations,121);
 // Two rises immediately precede the five-day quiet tail: close-to-close
 // continuity is seven, not five and not a bullish-candle count.
 assert.equal(r.sequenceResearch.longestPositive,7);
 assert.equal(out.evidenceAsOf,Date.parse(h.decisionAt));
 assert.ok(r.sequenceResearch.completedRecoveries>0);
 assert.ok(Number.isFinite(r.sequenceResearch.logReturnExcludingLargestGain));
 assert.equal(r.sequenceResearch.seriesProjection,'descriptive-close-path-only');
 assert.equal(r.sequenceResearch.positiveRunSemantics,'close-to-close-only-not-bullish-candles');
 assert.equal(r.sequenceResearch.forwardLabelsIncluded,false);
 assert.equal(r.sequenceResearch.canTrain,false);
 assert.equal(r.sequenceResearch.canTrade,false);
 assert.equal(r.sequenceResearch.canNotify,false);
 assert.equal(Object.hasOwn(r.sequenceResearch,'responseReplay'),false);
 assert.equal(JSON.stringify(r.sequenceResearch).includes('positiveRun3'),false);
 assert.equal(c.score,0);
 assert.equal(r.selection.watchEligible,true);
 assert.deepEqual(out.researchWatchlist.map(x=>x.symbol),['600001']);
 assert.equal(r.volatilityResearch.status,'descriptive-only');
 assert.deepEqual(h,before);
});

test('close-sequence fails closed on calendar gaps and late receipts without exposing replay labels',()=>{
 for(const mutate of [
  h=>h.stocks[0].bars.splice(60,1),
  h=>h.stocks[0].bars.at(-1).knownAt++
 ]){
  const h=calendarReceiptedHistory();mutate(h);
  const r=historicalExplanations(h).candidates[0].rationale;
  assert.equal(r.sequenceResearch.status,'not-evaluated');
  assert.equal(Object.hasOwn(r.sequenceResearch,'responseReplay'),false);
  assert.equal(r.sequenceResearch.forwardLabelsIncluded,false);
  assert.equal(r.sequenceResearch.canTrade,false);
 }
 const early=calendarReceiptedHistory();early.decisionAt=early.asOf+'T15:00:00+08:00';
 early.stocks[0].bars.forEach(b=>{b.knownAt=Date.parse(b.date+'T15:00:00+08:00');});
 const out=historicalExplanations(early),sequence=out.candidates[0].rationale.sequenceResearch;
 assert.equal(out.evidenceAsOf,Date.parse(early.decisionAt));
 assert.equal(sequence.status,'not-evaluated');
 assert.equal(sequence.reason,'日收盘或可用时点无法核验');
 assert.equal(Object.hasOwn(sequence,'responseReplay'),false);
});

test('explicit historical decisionAt is bounded to the last bar day while the legacy 15:00 default remains unchanged',t=>{
 const legal=calendarReceiptedHistory();
 assert.equal(historicalExplanations(legal).evidenceAsOf,Date.parse(legal.decisionAt));
 for(const decisionAt of [
  'not-a-time',legal.asOf+'T14:59:59.999+08:00',
  new Date(Date.parse(legal.asOf+'T00:00:00Z')+86400000).toISOString().slice(0,10)+'T15:10:00+08:00'
 ]){
  const h=calendarReceiptedHistory();h.decisionAt=decisionAt;
  assert.throws(()=>historicalExplanations(h),/历史研究决策时点/);
 }
 const end=calendarReceiptedHistory();end.decisionAt=end.asOf+'T23:59:59.999+08:00';
 const endOut=historicalExplanations(end);
 assert.equal(endOut.evidenceAsOf,Date.parse(end.decisionAt));
 assert.equal(endOut.candidates[0].rationale.sequenceResearch.status,'descriptive-only');
 const almost=calendarReceiptedHistory();almost.decisionAt=almost.asOf+'T15:09:59.999+08:00';
 almost.stocks[0].bars.forEach(b=>{b.knownAt=Date.parse(b.date+'T15:09:59.999+08:00');});
 const almostSequence=historicalExplanations(almost).candidates[0].rationale.sequenceResearch;
 assert.equal(almostSequence.status,'not-evaluated');
 assert.equal(almostSequence.reason,'日收盘或可用时点无法核验');
 const legacy=calendarReceiptedHistory();delete legacy.decisionAt;
 const out=historicalExplanations(legacy),r=out.candidates[0].rationale;
 assert.equal(out.evidenceAsOf,Date.parse(legacy.asOf+'T15:00:00+08:00'));
 assert.equal(r.sequenceResearch.status,'not-evaluated');
 assert.equal(r.volatilityResearch.status,'not-evaluated');
 assert.match(r.volatilityResearch.reason,/证据版本或时点不可用/);
 assert.match(r.sequenceResearch.reason,/上游OHLC门禁未通过.*证据版本或时点不可用/);
 assert.equal(Object.hasOwn(r.sequenceResearch,'responseReplay'),false);
 const future=calendarReceiptedHistory(),now=Date.parse(future.decisionAt);future.decisionAt=now+1;
 t.mock.method(Date,'now',()=>now);
 assert.throws(()=>historicalExplanations(future),/历史研究决策时点/);
});

test('public factor observations reach the original consumer without changing selection or using execution bars',()=>{
 const h=publicFactorHistory(),before=structuredClone(h),out=historicalExplanations(h),c=out.candidates[0],r=c.rationale;
 const baseline=historicalExplanations(calendarReceiptedHistory());
 assert.equal(r.publicFactorResearch.status,'available');
 assert.deepEqual(Object.keys(r.publicFactorResearch.values).sort(),
  ['amihud_illiq20_rmb','qlib_cord20','qlib_vsumd20','qlib_wvma20']);
 assert.ok(Object.values(r.publicFactorResearch.values).every(Number.isFinite));
 assert.equal(r.publicFactorResearch.provenance.sessions,21);
 assert.equal(r.publicFactorResearch.provenance.lastSession,h.asOf);
 assert.equal(r.publicFactorResearch.provenance.verification,'declared-unverified');
 assert.equal(r.publicFactorResearch.factorHistoryProvided,true);
 assert.equal(r.publicFactorResearch.executionPriceInput,'not-used');
 assert.equal(r.publicFactorResearch.researchOnly,true);
 assert.equal(r.publicFactorResearch.canTrain,false);
 assert.equal(r.publicFactorResearch.canTrade,false);
 assert.equal(r.publicFactorResearch.canNotify,false);
 assert.equal(r.publicFactorResearch.autoPromotion,false);
 assert.deepEqual(originalContract(out),originalContract(baseline));
 assert.deepEqual(r.selection,baseline.candidates[0].rationale.selection);
 assert.deepEqual(h,before);
});

test('future or late adjusted factor evidence cannot alter the current observation or original selection',()=>{
 const expected=historicalExplanations(publicFactorHistory());
 const future=publicFactorHistory(),s=future.stocks[0];
 const {readResearchCalendar}=require('../src/core/research-calendar-source');
 const date=readResearchCalendar({symbol:s.symbol,asOf:Date.parse(future.decisionAt)})
  .tradeDates.find(d=>d>future.asOf);
 assert.ok(date);
 s.factorHistory.bars.push({date,open:null,high:null,low:null,close:null,volume:0,complete:false,availableAt:'invalid'});
 s.factorHistory.metadataByDate[date]={revisedAt:'invalid',close:999};
 const futureOut=historicalExplanations(future);
 assert.deepEqual(futureOut.candidates[0].rationale.publicFactorResearch,
  expected.candidates[0].rationale.publicFactorResearch);
 assert.deepEqual(originalContract(futureOut),originalContract(expected));
 const late=publicFactorHistory();late.stocks[0].factorHistory.bars.at(-1).knownAt=Date.parse(late.decisionAt)+1;
 const lateOut=historicalExplanations(late),f=lateOut.candidates[0].rationale.publicFactorResearch;
 assert.equal(f.status,'unavailable');
 assert.ok(f.reasons.includes('BAR_NOT_AVAILABLE_AT_CUTOFF'));
 assert.ok(Object.values(f.values).every(v=>v===null));
 assert.deepEqual(originalContract(lateOut),originalContract(expected));
 assert.equal(f.canTrade,false);
});

test('existing opportunity, relative-strength and tail formulas reach the original selection consumer',()=>{
 const h=receiptedHistory(),before=structuredClone(h),out=historicalExplanations(h);
 const candidate=out.candidates[0],r=candidate.rationale;
 assert.equal(r.earlyOpportunityResearch.status,'observed-unverified');
 assert.equal(r.earlyOpportunityResearch.stage,'observe');
 assert.ok(r.earlyOpportunityResearch.signals.some(x=>x.id==='early_pre_breakout'));
 assert.deepEqual(r.relativeStrengthResearch.map(x=>x.horizon),[5,10,20,60,120]);
 assert.ok(r.relativeStrengthResearch.every(x=>x.cohortCount===1&&x.canTrade===false));
 assert.equal(r.volatilityResearch.status,'descriptive-only');
 assert.equal(r.volatilityResearch.sample.returnObservations,121);
 assert.ok(Math.abs(r.volatilityResearch.pathRisk.tailEquivalentObservations-6.05)<1e-12);
 assert.ok(Number.isFinite(r.volatilityResearch.pathRisk.empiricalES5LossPct));
 assert.equal(r.sectorRotationResearch.status,'unknown');
 assert.equal(candidate.historicalOnly,true);
 assert.equal(out.officialCandidates,0);
 assert.equal(out.canTrade,false);
 assert.equal(out.verifiedLive,false);
 assert.deepEqual(h,before);
});

test('late receipts, missing price basis and corporate actions cannot manufacture integrated factor evidence',()=>{
 const late=receiptedHistory();late.stocks[0].bars.at(-1).knownAt++;
 const lateOut=historicalExplanations(late),lateCandidate=lateOut.candidates[0],lateR=lateCandidate.rationale;
 assert.equal(lateCandidate.quality.usable,false);
 assert.equal(lateCandidate.score,null);
 assert.equal(lateCandidate.historicalModelPassed,false);
 assert.equal(lateR.selection.watchEligible,false);
 assert.deepEqual(lateOut.researchWatchlist,[]);
 assert.ok(lateR.relativeStrengthResearch.length>0);
 assert.ok(lateR.relativeStrengthResearch.every(x=>x.currentSession===false&&
  x.observedThrough===late.stocks[0].bars.at(-2).date));
 const revised=receiptedHistory(),revisedBar=revised.stocks[0].bars.at(-1);
 Object.assign(revisedBar,{open:999,high:999.1,low:998.9,close:999,
  revisedAt:Date.parse(revised.asOf+'T15:00:00.001+08:00')});
 const revisedOut=historicalExplanations(revised),revisedR=revisedOut.candidates[0].rationale;
 assert.equal(revisedOut.candidates[0].score,null);
 assert.ok(revisedR.relativeStrengthResearch.length>0);
 assert.ok(revisedR.relativeStrengthResearch.every(x=>x.currentSession===false&&
  x.observedThrough===revised.stocks[0].bars.at(-2).date));
 const earlierLate=receiptedHistory();earlierLate.stocks[0].bars[80].knownAt=Date.parse(earlierLate.asOf+'T15:00:00.001+08:00');
 const earlierLateOut=historicalExplanations(earlierLate),earlierLateR=earlierLateOut.candidates[0].rationale;
 assert.equal(earlierLateOut.candidates[0].score,null);
 assert.deepEqual(earlierLateR.relativeStrengthResearch,[]);
 assert.equal(earlierLateR.selection.watchEligible,false);
 const inherited=receiptedHistory();delete inherited.stocks[0].priceBasis;
 const inheritedR=historicalExplanations(inherited).candidates[0].rationale;
 assert.deepEqual(inheritedR.relativeStrengthResearch,[]);
 assert.equal(inheritedR.earlyOpportunityResearch.status,'unknown');
 assert.equal(inheritedR.volatilityResearch.status,'descriptive-only');
 assert.ok(inheritedR.volatilityResearch.estimates);
 for(const [mutate,horizons] of [
  [h=>{delete h.stocks[0].priceBasis;delete h.priceBasis;},[]],
  [h=>h.stocks[0].bars[80].corporateAction=true,[5,10,20]],
  [h=>h.stocks[0].bars.at(-1).priceBasis='qfq',[]],
  [h=>h.stocks[0].bars.at(-1).adjustmentEvent=true,[]]
 ]){
  const h=receiptedHistory();mutate(h);
  const r=historicalExplanations(h).candidates[0].rationale;
  assert.deepEqual(r.relativeStrengthResearch.map(x=>x.horizon),horizons);
  assert.ok(r.relativeStrengthResearch.every(x=>x.currentSession===true));
  assert.equal(r.earlyOpportunityResearch.status,'unknown');
  assert.equal(r.volatilityResearch.status,'not-evaluated');
  assert.equal(r.volatilityResearch.estimates,null);
  assert.equal(r.earlyOpportunityResearch.canTrade,false);
  assert.equal(r.volatilityResearch.canTrade,false);
 }
 assert.equal(lateR.earlyOpportunityResearch.status,'unknown');
 assert.equal(lateR.volatilityResearch.status,'not-evaluated');
});

test('original security risk remains dominant when the added research evidence is present',()=>{
 const h=receiptedHistory();h.stocks[0].isST=true;
 const out=historicalExplanations(h),candidate=out.candidates[0],r=candidate.rationale;
 assert.equal(r.earlyOpportunityResearch.stage,'risk-review');
 assert.equal(r.earlyOpportunityResearch.independentRisk,true);
 assert.equal(r.selection.watchEligible,false);
 assert.equal(out.researchWatchlist.length,0);
 assert.equal(out.officialCandidates,0);
 assert.equal(out.canTrade,false);
});

test('complete workbench preserves its original stock-watch contract when early evidence is enabled',()=>{
 const {runCompleteWorkbench}=require('../src/core/complete-workbench');
 const h=lowBaseHistory();
 const base=runCompleteWorkbench({history:h,market:{opportunityResearch:false}});
 const out=runCompleteWorkbench({history:h});
 assert.deepEqual(base.eightPointFlow.dimensions.stock.watch,[]);
 assert.deepEqual(out.eightPointFlow.dimensions.stock.watch,base.eightPointFlow.dimensions.stock.watch);
 assert.deepEqual(originalContract(out.selectionEvidence),originalContract(base.selectionEvidence));
 assert.deepEqual(out.backtest,base.backtest);
 assert.deepEqual(out.paper,base.paper);
 assert.deepEqual(out.reconciliation,base.reconciliation);
 assert.deepEqual(out.strategies,base.strategies);
 assert.equal(out.canTrade,false);
});

test('complete workbench exposes public factors while adjusted factorHistory cannot alter execution ledgers or strategy evidence',()=>{
 const {runCompleteWorkbench}=require('../src/core/complete-workbench');
 const withFactors=runCompleteWorkbench({history:publicFactorHistory()});
 const withoutFactors=runCompleteWorkbench({history:calendarReceiptedHistory()});
 const r=withFactors.selectionEvidence.candidates[0].rationale;
 assert.equal(r.publicFactorResearch.status,'available');
 assert.equal(r.publicFactorResearch.factorHistoryProvided,true);
 assert.equal(withoutFactors.selectionEvidence.candidates[0].rationale.publicFactorResearch.factorHistoryProvided,false);
 const actualPaper=paperWithNormalizedDatasetIdentity(withFactors.paper);
 const expectedPaper=paperWithNormalizedDatasetIdentity(withoutFactors.paper);
 assert.notEqual(withFactors.paper.fingerprint,withoutFactors.paper.fingerprint,
  'adding factorHistory must change, not erase, the auditable input fingerprint');
 assert.deepEqual(actualPaper.identityPaths,expectedPaper.identityPaths);
 assert.equal(actualPaper.signalCount,expectedPaper.signalCount);
 // The original signal hashes and order references were audited above. Compare
 // the complete normalized paper, including orders, fills, positions and cash.
 assert.deepEqual(actualPaper.projected,expectedPaper.projected,'complete paper after verified dataset identity normalization');
 for(const key of ['backtest','reconciliation'])
  assert.deepEqual(withFactors[key],withoutFactors[key],key);
 const actualStrategies=structuredClone(withFactors.strategies);
 const expectedStrategies=structuredClone(withoutFactors.strategies);
 assert.equal(actualStrategies.replay.datasetFingerprint,withFactors.paper.fingerprint);
 assert.equal(expectedStrategies.replay.datasetFingerprint,withoutFactors.paper.fingerprint);
 actualStrategies.replay.datasetFingerprint=expectedStrategies.replay.datasetFingerprint='0'.repeat(64);
 assert.deepEqual(actualStrategies,expectedStrategies,'strategy coverage, details and replay excluding only its verified dataset identity');
 assert.deepEqual(originalContract(withFactors.selectionEvidence),originalContract(withoutFactors.selectionEvidence));
 assert.deepEqual(withFactors.eightPointFlow.dimensions.stock.watch,withoutFactors.eightPointFlow.dimensions.stock.watch);
 assert.equal(withFactors.canTrade,false);
});

test('complete workbench returns the same receipted opportunity and tail evidence through its real consumer',()=>{
 const {runCompleteWorkbench}=require('../src/core/complete-workbench');
 const out=runCompleteWorkbench({history:calendarReceiptedHistory()});
 assert.equal(out.mode,'integrated-research');
 assert.equal(out.selectionEvidence.status,'evaluated');
 const r=out.selectionEvidence.candidates[0].rationale;
 assert.equal(r.earlyOpportunityResearch.status,'observed-unverified');
 assert.equal(r.volatilityResearch.status,'descriptive-only');
 assert.equal(r.sequenceResearch.status,'descriptive-only');
 assert.equal(Object.hasOwn(r.sequenceResearch,'responseReplay'),false);
 assert.deepEqual(r.relativeStrengthResearch.map(x=>x.horizon),[5,10,20,60,120]);
 assert.equal(out.canTrade,false);
 assert.equal(out.verifiedLive,false);
});
