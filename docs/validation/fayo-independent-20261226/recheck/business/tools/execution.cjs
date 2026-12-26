'use strict';
// STR06. Preserve original prices, dates, completed results and quantities.
// Complete daily volume is just an upper bound on capacity at the open.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const {exactLimitPrices}=req('./src/core/a-share-price-limit'),business=req('./src/core/total-taskbook-closure-runtime.cjs').businessLoop('..');
const read=p=>fs.readFileSync(p),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),digest=obj=>sha(JSON.stringify(obj));
const original=read('../docs/validation/fayo-wb122-real-market-input-20261225.json'),file=JSON.parse(original);
const quotes=JSON.parse(read(process.argv[2])),actions=read(process.argv[3]),action=JSON.parse(actions),notices=read(process.argv[4]),docs=JSON.parse(notices);
const days=file.tradeDates.slice(file.splitDay),byCode=new Map();
const out={sha:process.env.AUDIT_SHA,node:process.version,source:'docs/validation/fayo-wb122-real-market-input-20261225.json',sourceSHA256:sha(original),
 moduleSHA256:sha(read('src/core/total-taskbook-closure-runtime.cjs')),actionSource:'strategy/action-source.json',actionSourceSHA256:sha(actions),
 disclosures:'strategy/disclosures.json',disclosuresSHA256:sha(notices),workbooks:quotes.sources,
 scope:'Historical gross paper fills with late official Shenzhen closes, reference prices and whole-day published volume. Shanghai has a Sohu-derived reference proxy only. Board formulas assume ordinary 10% and STAR/ChiNext 20% regimes. No full eligibility, queue, execution, live or point-in-time claims.',
 checks:{symbols:file.stocks.length,dates:days.length,ohlcWithSohu:0,ohlcWithSzse:0,referenceMatchedSzse:0,positiveSzseVolume:0,riskName:0,referenceBreaks:0,referenceBreaksSzse:0},
 counterexamples:[],arms:{}};
const cents=z=>{const n=Number(z)*100;assert.ok(Math.abs(n-Math.round(n))<1e-7);return Math.round(n)};
for(const s of file.stocks){
 const code=s.symbol,reference=new Map(),sz=quotes.rows[code],raw=read(path.join(process.argv[5],'sohu'+code+'.json'));
 const report=action.receipts.find(r=>r.symbol===code&&r.part==='sohu');assert.equal(sha(raw),report.sha256);
 const [b]=JSON.parse(new TextDecoder('gb18030').decode(raw));assert.equal(b.code,'cn_'+code);const price=new Map(b.hq.map(bar=>[bar[0],bar]));
 const ex=new Set(action.events.filter(e=>e.symbol===code&&!e.beforeReporting&&e.independentNonzeroReferenceChange).map(e=>e.day));
 for(const [i,day] of days.entries()){
  const t=price.get(day),bar=s.bars[file.splitDay+i],prior=s.bars[file.splitDay+i-1],pre=cents(t[2])-cents(t[3]);
  const ohlc=['open','high','low','close'].map(k=>cents(bar[k]));
  assert.equal(bar.date,day);assert.deepEqual(ohlc,[1,6,5,2].map(k=>cents(t[k])));out.checks.ohlcWithSohu++;
  const priorFen=cents(prior.close),different=priorFen!==pre;
  assert.equal(different,ex.has(day));if(different)out.checks.referenceBreaks++;
  if(sz){
   const z=sz[day];assert.deepEqual(ohlc,['open','high','low','close'].map(k=>z[k]));out.checks.ohlcWithSzse++;
   assert.equal(z.pre,pre);out.checks.referenceMatchedSzse++;
   if(z.displayedShares>0)out.checks.positiveSzseVolume++;if(z.riskName)out.checks.riskName++;
   if(different)out.checks.referenceBreaksSzse++;
  }
  const cap=code.startsWith('688')||code.startsWith('30')?20:10;
  function prices(base){
   const official=exactLimitPrices({code,preClose:base/100,st:false,asOf:day});
   const p={lower:Math.floor((base*(100-cap)+50)/100),upper:Math.floor((base*(100+cap)+50)/100)};
   assert.equal(official.status,'ok');assert.equal(official.limitUpCents,p.upper);assert.equal(official.limitDownCents,p.lower);return p;
  }
  reference.set(day,{priorFen,pre,different,provisional:prices(priorFen),asReported:prices(pre),open:ohlc[0],volume:bar.volume,official:!!sz,displayedShares:sz?.[day].displayedShares});
 }
 byCode.set(code,reference);
}
for(const arm of ['candidate','baseline']){
 const observed=business[arm],fills=observed.fillsDetail,done=observed.closedTradeDetails,ids=new Set();
 const summary={buys:0,sells:0,fills:fills.length,roundTrips:done.length,shorterThanThreeSessions:0,TPlusOne:0,openPriceMatched:0,
  alignsLotAndBoardMinimum:0,wholeDayVolumePositive:0,wholeDayVolumeExceedsQuantity:0,szseCompared:0,szseWideVolumeExceedsQuantity:0,shanghaiReferenceProxy:0,
  maxQuantityAsPctDayVolume:0,exDateReferenceChanged:0,limitGateChanged:0,boardPricesCrossed:0,
  amountAbovePerNameGrossBudget:0,amountWithFeeAbovePerNameBudget:0,exDateWithinHolding:0};
 const checks=[];
 for(const r of done){
   assert.ok(r.sellDay>r.buyDay);summary.TPlusOne++;
   const n=days.indexOf(r.sellDay)-days.indexOf(r.buyDay);assert.equal(n,r.holdDays);if(n<observed.holdDays)summary.shorterThanThreeSessions++;
   if(action.events.some(e=>e.symbol===r.code&&e.day>r.buyDay&&e.day<=r.sellDay))summary.exDateWithinHolding++;
 }
 for(const f of fills){
  assert.ok(f.simulated&&f.executionMode==='paper-simulated'&&!ids.has(f.tradeId));ids.add(f.tradeId);
  const row=byCode.get(f.code).get(f.tradingDay),px=cents(f.price);
  assert.equal(px,row.open);summary.openPriceMatched++;
  if(f.quantity%100===0&&(!f.code.startsWith('688')||f.quantity>=200))summary.alignsLotAndBoardMinimum++;
  if(row.volume>0)summary.wholeDayVolumePositive++;
  if(row.volume>=f.quantity)summary.wholeDayVolumeExceedsQuantity++;
  summary.maxQuantityAsPctDayVolume=Math.max(summary.maxQuantityAsPctDayVolume,f.quantity/row.volume*100);
  if(row.official){summary.szseCompared++;if(row.displayedShares>=f.quantity)summary.szseWideVolumeExceedsQuantity++}
  else summary.shanghaiReferenceProxy++;
  if(f.side==='BUY'){
    summary.buys++;if(cents(f.amount)>10000000)summary.amountAbovePerNameGrossBudget++;
    if(cents(f.amount)+cents(f.fee)>10000000)summary.amountWithFeeAbovePerNameBudget++;
  }else{assert.equal(f.side,'SELL');summary.sells++}
  const reject=p=>px<=p.lower||f.side==='BUY'&&px>=p.upper;
  assert.ok(!reject(row.provisional));
  if(reject(row.provisional)!==reject(row.asReported))summary.limitGateChanged++;
  if(px<=row.asReported.lower||px>=row.asReported.upper)summary.boardPricesCrossed++;
  if(row.different){
   summary.exDateReferenceChanged++;assert.equal(row.official,true);
   const ref=docs.szse.find(x=>x.symbol===f.code&&x.exDate===f.tradingDay);assert.ok(ref);
   out.counterexamples.push({arm,code:f.code,day:f.tradingDay,side:f.side,executionId:f.tradeId,reportedPriceFen:px,
    yesterdayCloseFen:row.priorFen,exchangeReferenceFen:row.pre,previousBoundsFen:row.provisional,exchangeBoundsFen:row.asReported,
    actionNoticeId:ref.announcementId,attachmentHash:ref.attachment.sha256,bothInside:!reject(row.provisional)&&!reject(row.asReported)});
  }
  checks.push([f.tradeId,f.tradingDay,f.side,f.quantity,px,row.pre,row.provisional,row.asReported,row.official]);
 }
 summary.maxQuantityAsPctDayVolume=+summary.maxQuantityAsPctDayVolume.toFixed(6);summary.digest=digest(checks);out.arms[arm]=summary;
 assert.equal(summary.sells,summary.roundTrips);
}
assert.equal(out.checks.ohlcWithSzse,654);assert.equal(out.checks.ohlcWithSohu,2616);assert.equal(out.counterexamples.length,2);
assert.equal(out.arms.candidate.fills,267);console.log(JSON.stringify(out,null,2));
