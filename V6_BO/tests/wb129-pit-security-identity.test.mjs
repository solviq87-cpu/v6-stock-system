'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const require=createRequire(import.meta.url);
const here=path.dirname(fileURLToPath(import.meta.url));
const repoRoot=path.resolve(here,'../..');
const evidence=name=>JSON.parse(fs.readFileSync(path.join(repoRoot,'docs/validation',name),'utf8'));
const officialDir=path.join(repoRoot,'docs/validation/fayo-data-capability-20261211/real-intake-20261212');
const pit=require('../src/core/wb129-pit-security-identity.cjs');
const {readOfficialObservations}=require('../src/core/official-security-observations');
const {aShareIdentity}=require('../src/strategy/kline-bar-validation');
const {exactLimitPrices,priceToTickCents}=require('../src/core/a-share-price-limit');
const {assessTradeCalendar,assessCalendarAlignment}=require('../src/core/pit-calendar-alignment');
const {assessDailyBarFinality}=require('../src/core/a-share-calendar');
const {evidenceVisibleAt}=require('../src/core/sample-quality');

const archive=evidence('fayo-wb122-real-market-input-20261225.json');
const volumeUnits=evidence('fayo-1149-volume-units.json');
const historyAmount=evidence('fayo-1149-history-amount-183.json');
const amount243=evidence('fayo-1149-amount243.json');
const actions233=evidence('fayo-1149-actions233.json');
const bseTurnover=evidence('fayo-1149-bse-turnover.json');
const capBoundaries=evidence('fayo-1149-cap-boundaries.json');
const baostockBasic=JSON.parse(fs.readFileSync(path.join(officialDir,'baostock-basic.json'),'utf8'));
const officialInput=readOfficialObservations({directory:officialDir,asOf:Date.now()});
const symbols=archive.stocks.map(s=>s.symbol);
const NOW=Date.parse('2026-12-26T04:00:00+08:00');

test('真实逐根/逐日核证：389 共同交易日 × 24 只 × 9336 根日线走既有日历对齐与身份门',()=>{
 const r=pit.verifyPitDailyBars(archive,{now:NOW,marketRoster:{listed:bseTurnover.listed}});
 const calendar=assessTradeCalendar(archive.tradeDates);
 const alignment=assessCalendarAlignment({tradeDates:archive.tradeDates,
  stocks:archive.stocks.map(s=>({code:(aShareIdentity(s.symbol).exchange==='SSE'?'sh.':'sz.')+s.symbol,
   rowDates:s.bars.map(b=>b.date)})),stockCount:archive.stocks.length});
 assert.equal(calendar.ok,true);
 assert.equal(r.calendar.length,389);
 assert.equal(r.alignment.status,alignment.status);
 assert.equal(r.alignment.alignedStockCount,24);
 assert.equal(r.alignment.totalRows,9336);
 assert.equal(r.alignment.expectedRows,389*24);
 assert.equal(r.alignment.certifiesFullMarket,false);
 assert.equal(r.consumerGate.status,'pass');
 assert.equal(r.consumerGate.totalRows,9336);
 assert.deepEqual(r.identities.exchanges,{SSE:18,SZSE:6});
 assert.deepEqual(r.identities.boards,{'sh-main':17,'sz-main':5,chinext:1,star:1});
 assert.equal(r.identities.ownerMatches,24);
 assert.equal(r.bars.completeOHLCV,9336);
 assert.equal(r.bars.unadjustedBasis,9336);
 assert.equal(r.bars.closedTrue,9336);
 assert.equal(r.bars.knownAtAtClose,9336);
 assert.equal(r.bars.observedEqualsKnown,9336);
 assert.equal(r.bars.visibleAtClose,9336);
 assert.equal(r.bars.hiddenBeforeClose,9336);
 assert.equal(r.bars.positiveVolume,9336);
 assert.equal(r.bars.barFields.length,10);
 assert.equal(r.emptySetVsTrueZero.missingRows,0);
 assert.equal(r.emptySetVsTrueZero.trueZeroVolumeBars,0);
 assert.equal(r.emptySetVsTrueZero.emptySet,false);
 assert.equal(r.biasedSample.declaredMarketRoster,5582);
 assert.equal(r.biasedSample.bseStocks,0);
 assert.equal(r.biasedSample.delistedStocks,0);
 assert.equal(r.fakeFreshness.knownAtDayMismatch,0);
 assert.equal(r.firstKnownAt,new Date(Date.parse('2025-05-09T15:00:00+08:00')).toISOString());
 assert.equal(r.lastKnownAt,new Date(Date.parse('2026-12-25T15:00:00+08:00')).toISOString());
 // 合法的 7 处 >4 天日历间隔（其中 2025-08-29→2025-09-09 与 2025-11-11→2025-11-19 无官方日历原档可判）
 assert.equal(r.calendar.gapsOverFourCalendarDays.length,7);
 assert.deepEqual(r.calendar.gapsOverFourCalendarDays[0],{from:'2025-08-29',to:'2025-09-09',calendarDays:11});
 assert.equal(r.calendar.officialCalendarCertified,false);
});

test('交易所证券身份与上市区间：官方观察原件只支持 6/24 只的回顾式候选',()=>{
 const r=pit.verifySecurityIdentities(symbols,officialInput,archive.tradeDates[0]);
 const official=JSON.parse(fs.readFileSync(path.join(officialDir,'securities.json'),'utf8'));
 assert.equal(r.count,24);
 assert.deepEqual(r.exchanges,{SSE:18,SZSE:6});
 assert.deepEqual(r.statuses,{'observed-name-lifecycle-unknown':18,'retrospective-lifecycle-candidate':6});
 assert.equal(r.listing.available,6);
 assert.equal(r.listing.unavailable,18);
 const sz=r.rows.filter(x=>x.declaredListingDate!==null);
 assert.equal(sz.length,6);
 for(const row of sz){
  const source=official.rows.filter(x=>x.symbol===row.symbol&&x.exchange===row.exchange);
  assert.equal(source.length,1);
  assert.equal(row.declaredListingDate,source[0].declaredListingDate);
  assert.equal(row.declaredDelistingDate,source[0].declaredDelistingDate);
  assert.equal(row.historicalEligible,null);
  assert.equal(row.riskAtHistoricalOpen,null);
  assert.equal(row.completeHistoricalUniverse,false);
 }
 const by=new Map(sz.map(x=>[x.symbol,x.declaredListingDate]));
 assert.equal(by.get('000001'),'1991-04-03');
 assert.equal(by.get('000002'),'1991-01-29');
 assert.equal(by.get('300750'),'2018-06-11');
 assert.equal(by.get('002594'),'2011-06-30');
 assert.equal(r.rows.find(x=>x.symbol==='688981').board,'star');
 assert.equal(r.rows.find(x=>x.symbol==='300750').limitRule.rateBp,2000);
 assert.equal(r.rows.find(x=>x.symbol==='600000').limitRule.rateBp,1000);
});

test('逐日 PIT 生命周期：389 日 × 24 只 = 9336 次既有 securityObservationAt 调用',()=>{
 const r=pit.verifyDailyLifecycle(officialInput,symbols,archive.tradeDates);
 assert.equal(r.days,389);
 assert.equal(r.symbols,24);
 assert.equal(r.evaluations,9336);
 assert.deepEqual(r.statuses,{'observed-name-lifecycle-unknown':7002,'retrospective-lifecycle-candidate':2334});
 assert.equal(r.perDay.length,389);
 for(const day of r.perDay){
  assert.equal(day.retrospective,6);
  assert.equal(day.lifecycleUnknown,18);
  assert.equal(day.notObserved,0);
 }
 assert.equal(r.fullMarketRosterDays,0);
 assert.equal(r.completePitUniverseCertified,false);
 assert.equal(r.unavailable.status,'unavailable');
 assert.ok(r.unavailable.legalSourcesTried.includes('docs/validation/fayo-data-capability-20261211/real-intake-20261212/securities.json'));
});

test('成交量/成交金额单位（元、股、手）：真实换算与逐股金额对，不推算 389 日成交额',()=>{
 const r=pit.verifyAmountUnits({volumeUnits,amountPairs:historyAmount.amt,
  singleStock:{txCNY:amount243.txCNY,thsCNY:amount243.thsCNY,txLots:amount243.txLots,thsShares:amount243.thsShares}});
 assert.equal(r.volumeUnits.lotsTotal,4961);
 assert.equal(r.volumeUnits.sharesTotal,616);
 assert.equal(r.volumeUnits.lotsConverted,4961);
 assert.equal(r.volumeUnits.sharesConverted,616);
 assert.equal(r.volumeUnits.lotsExact,1453);
 assert.equal(r.volumeUnits.lotsRounded,3508);
 assert.equal(r.volumeUnits.lotToSharesFactor,100);
 const lots=r.volumeUnits.examples.find(x=>x.code==='000001');
 assert.equal(lots.convertedShares,144276700);
 assert.equal(lots.matchesQuote,true);
 assert.equal(lots.thsLotRoundingShares,40);
 const shares=r.volumeUnits.examples.find(x=>x.code==='688001');
 assert.equal(shares.convertedShares,4677149);
 assert.equal(shares.matchesQuote,true);
 assert.equal(r.amountCny.day,'2026-12-22');
 assert.equal(r.amountCny.stepCny,100);
 assert.equal(r.amountCny.pairs,9);
 assert.equal(r.amountCny.steppedPairs,9);
 // 9 对中只有 5 个历史金额是 10 元整数步进，另 4 个带元级尾数：两源金额粒度不同，禁止混用
 assert.equal(r.amountCny.historySteppedPairs,5);
 assert.equal(r.amountCny.maxAbsDeltaYuan,50);
 assert.equal(r.amountCny.beijing,360);
 assert.equal(r.amountCny.others,5214);
 assert.equal(r.amountCny.observedQuotes,5574);
 assert.equal(r.amountCny.pairRows.length,9);
 assert.equal(r.amountCny.pairRows[0].amountYuan,612541200);
 assert.equal(r.amountCny.pairRows[0].deltaYuan,20);
 assert.equal(r.singleStock.txCny,1483240000);
 assert.equal(r.singleStock.thsCny,1483245000);
 assert.equal(r.singleStock.txSharesFromLots,219137500);
 assert.equal(r.singleStock.lotRoundingShares,-40);
 assert.equal(r.singleStock.amountDeltaCny,5000);
 assert.ok(Math.abs(r.singleStock.txImpliedCnyPerShare-r.singleStock.thsImpliedCnyPerShare)<0.001);
 assert.equal(r.unavailable.status,'unavailable');
 // 单日流通市值证据存在，但不等于 389 日逐日总/流通市值
 assert.equal(capBoundaries.history.boundary[0].floatCap,3999000000);
 assert.equal(pit.verifyPitDailyBars(archive,{now:NOW}).availability.floatCapCny.status,'unavailable');
});

test('A4 收盘覆盖门：真实归档分母链复算，部分日线缺失不认证全市场股票池',()=>{
 const r=pit.verifyCloseCoverageGate({before:amount243.before.counts,after:amount243.after.counts,
  frozen:amount243.archive.counts,coverage:amount243.after.coverage,
  boardCounts:bseTurnover.boardCounts,listed:bseTurnover.listed,
  matchedDigests:{before:amount243.before.matchedDigest,after:amount243.after.matchedDigest}});
 for(const set of [r.checks.before,r.checks.after,r.checks.frozen])for(const c of set)assert.equal(c.equal,true,c.name);
 assert.equal(r.counts.after.roster,5582);
 assert.equal(r.counts.after.observed,5574);
 assert.equal(r.counts.after.unobserved,8);
 assert.equal(r.counts.after.missingHistory,328);
 assert.equal(r.counts.after.invalidHistory,0);
 assert.equal(r.counts.after.evaluated,2659);
 assert.equal(r.counts.after.scored,502);
 assert.equal(r.counts.after.matched,330);
 assert.equal(r.coverageUnknown.find(x=>x.id===3).unknown,1002);
 assert.equal(r.coverageUnknown.find(x=>x.id===5).unknown,178);
 assert.equal(r.boardDenominator.sum,5582);
 assert.equal(r.boardDenominator.equalToListed,true);
 assert.equal(r.matchedDigestStable,true);
 assert.equal(r.fullMarketPoolCertified,false);
 assert.ok(r.reasons.some(x=>x.startsWith('missingHistory=328')));
 assert.equal(r.unavailable.status,'unavailable');
});

test('A1/A2 公司行动、复权与逐日 PIT 名册：既有 fail-closed 门的真实拒绝结果',()=>{
 const r=pit.verifyCorporateActionEvidence(actions233,archive,archive.tradeDates);
 assert.equal(r.actions.symbols,26);
 assert.equal(r.actions.bars,3120);
 assert.equal(r.actions.evidence,26);
 assert.equal(r.actions.barSum,3120);
 assert.equal(r.actions.declarations,0);
 assert.deepEqual(r.actions.states,{'corporate-action-unknown':120});
 assert.equal(r.dailyArchive.verifiedBars,9336);
 assert.equal(r.dailyArchive.actionBars,0);
 assert.equal(r.dailyArchive.priceAdjustment.mode,'unadjusted');
 assert.equal(r.pitRoster.status,'unknown');
 assert.equal(r.pitRoster.reason,'roster-not-supplied');
 assert.equal(r.pitRoster.missingDates,389);
 assert.equal(r.pitRoster.fullHistoricalUniverseVerified,false);
 assert.equal(r.pitGate.status,'rejected');
 assert.match(r.pitGate.message,/缺少完整历史时点证券主数据覆盖/);
 assert.equal(r.legacyUniverseObservation.verified,false);
 assert.equal(r.unavailable.status,'unavailable');
 // 用既有严格限价模块复算 4 个真实反例（缺页/除权，不得反推复权因子）
 const violations=r=>{
  const out=[];
  for(const s of archive.stocks)for(let i=1;i<s.bars.length;i++){
   const b=s.bars[i],p=s.bars[i-1].close;
   const lim=exactLimitPrices({code:s.symbol,preClose:p,st:false,asOf:b.date});
   if(lim.status!=='ok')continue;
   if(priceToTickCents(b.high)>lim.limitUpCents||priceToTickCents(b.low)<lim.limitDownCents)
    out.push(s.symbol+'@'+b.date);
  }
  return out;};
 assert.equal(violations().length,4);
 assert.ok(violations().includes('002594@2025-07-29'));
 assert.ok(violations().includes('600884@2025-09-09'));
});

test('假新鲜与旧数据撤权：既有 securityBasicAt / evidenceVisibleAt / assessDailyBarFinality 的真实正负例',()=>{
 const bar=archive.stocks[0].bars[0];
 const r=pit.verifyStaleRevocation({securityBasicInput:baostockBasic,subject:'SH:600000',
  decisionAt:Date.parse('2025-05-09T15:00:00+08:00'),bar,now:NOW});
 assert.equal(baostockBasic.status,'failed');
 assert.equal(baostockBasic.errorCode,'10002007');
 assert.equal(r.currentRosterBackfill.status,'not-known-at-decision');
 assert.equal(r.currentRosterBackfill.eligible,null);
 assert.equal(r.visibleBeforeClose,false);
 assert.equal(r.visibleAtClose,true);
 assert.equal(r.finalityBeforeClose.status,'intraday-unfinished');
 assert.equal(r.finalityAtDeclaredObservation.status,'intraday-unfinished');
 assert.equal(r.finalityWithoutObservation.status,'prior-market-date');
 assert.deepEqual(assessDailyBarFinality(bar.date,{observedAt:Date.parse(bar.observedAt),now:NOW}),
  r.finalityAtDeclaredObservation);
 assert.equal(evidenceVisibleAt({...bar},Date.parse('2025-05-09T15:00:00+08:00')-1),false);
 // 逐根 knownAt 不被 GET/回放时点刷新：389 日中每根在其自身收盘后才可见
 const full=pit.verifyPitDailyBars(archive,{now:NOW});
 assert.equal(full.fakeFreshness.hiddenBeforeOwnClose,9336);
 assert.equal(full.fakeFreshness.visibleAtOwnClose,9336);
 assert.equal(full.fakeFreshness.knownAtBeforeObserved,0);
 assert.equal(full.availability.closeFinality.status,'unavailable');
 assert.equal(full.availability.closeFinality.observed['intraday-unfinished'],9336);
 assert.equal(full.availability.amountCny.status,'unavailable');
 assert.equal(full.availability.totalCapCny.status,'unavailable');
 assert.equal(full.availability.floatCapCny.status,'unavailable');
 assert.equal(full.availability.adjustmentFactor.status,'unavailable');
 assert.equal(full.availability.stSuspensionDelisting.status,'unavailable');
 assert.equal(full.availability.dailyFullMarketPitRoster.status,'unavailable');
});

test('模块契约：只 require 既有真实模块，纯函数重复执行输出一致、不修改入参',()=>{
 const before=JSON.stringify(archive);
 const first=pit.verifyPitDailyBars(archive,{now:NOW});
 const second=pit.verifyPitDailyBars(archive,{now:NOW});
 assert.equal(JSON.stringify(first),JSON.stringify(second));
 assert.equal(JSON.stringify(archive),before);
 assert.equal(first.readonly,true);
 assert.ok(pit.LEGAL_MODULES.includes('V6_BO/src/core/pit-calendar-alignment.js'));
 assert.ok(pit.LEGAL_SOURCES.dailyBars.endsWith('fayo-wb122-real-market-input-20261225.json'));
});
