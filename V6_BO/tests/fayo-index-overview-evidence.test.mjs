import test from 'node:test';
import assert from 'node:assert/strict';
import {indexOverviewQuoteKind,marketOverviewExternalEvidence} from '../public/nova/market.js';

const now=Date.parse('2026-12-04T10:30:00+08:00');
const base={useQuote:true,target:null,intradayQuote:true,actual:'2026-12-04',today:'2026-12-04',lastSession:'2026-12-03',originalAt:now,now,conflict:false};
const kind=overrides=>indexOverviewQuoteKind({...base,...overrides});
test('same-day index observations distinguish the 15-second boundary without claiming execution eligibility',()=>{
 assert.match(kind({originalAt:now-15000}),/单源观测/);
 assert.match(kind({originalAt:now-15001}),/已超过15秒（非实时）/);
});
test('unproven or future source timestamps cannot be labelled fresh',()=>{
 for(const originalAt of [null,0,NaN,now+1])assert.match(kind({originalAt}),/原始报价时点待核验/);
});
test('source conflict takes priority over the freshness label',()=>{
 assert.match(kind({conflict:true}),/来源冲突，待核验/);
 assert.doesNotMatch(kind({conflict:true}),/单源观测/);
});
test('previous close and historical intraday observations keep distinct labels',()=>{
 assert.equal(kind({useQuote:false,actual:'2026-12-03',target:'2026-12-03'}),'上一交易日收盘');
 assert.equal(kind({actual:'2026-12-03',target:'2026-12-03',originalAt:now-86400000}),'历史盘中报价');
 assert.equal(kind({useQuote:false,actual:'2026-12-04',target:'2026-12-04'}),'今日收盘');
});

const day='2026-12-04';
const external={day,mode:'盘中',knownAt:now,market:{quoteAt:now-60000,amountLabel:'沪深北成交额',amount:7394,amountText:'7394亿元'},ecology:[{label:'当日封板',display:'33/50只'}]};
test('turnover preserves scope and source time; ecology never inherits the turnover timestamp',()=>{
 const read=marketOverviewExternalEvidence(external,day,now);
 assert.equal(read.amount.quoteAt,now-60000);
 assert.equal(read.amount.label,'沪深北成交额');
 assert.match(read.amount.status,/非逐笔实时/);
 assert.equal(read.sealing,'33/50只');
 assert.equal(read.quoteAt,undefined);
});
test('old turnover is explicitly stale and old trading days are rejected',()=>{
 assert.match(marketOverviewExternalEvidence(external,day,now+15*60000).amount.status,/超过15分钟/);
 assert.equal(marketOverviewExternalEvidence(external,'2026-12-07',now),null);
});
test('missing, contradictory or future turnover timestamps and ambiguous market scope do not produce an amount',()=>{
 for(const market of [{...external.market,quoteAt:null},{...external.market,quoteAt:now+1},{...external.market,quoteAt:now-86400000},{...external.market,amountLabel:'成交额'},{...external.market,amount:-1}]){
  assert.equal(marketOverviewExternalEvidence({...external,market},day,now).amount,null);
 }
 assert.equal(marketOverviewExternalEvidence({...external,knownAt:now+1},day,now),null);
 assert.equal(marketOverviewExternalEvidence({...external,mode:'收盘'},day,now).amount,null);
});
test('verified close snapshot is explicitly a close reference',()=>{
 const close=Date.parse(day+'T15:01:00+08:00');
 const read=marketOverviewExternalEvidence({...external,mode:'收盘',knownAt:close,market:{...external.market,quoteAt:close}},day,close);
 assert.equal(read.amount.status,'收盘参考');
});
