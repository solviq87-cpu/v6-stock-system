import test from 'node:test';
import assert from 'node:assert/strict';
import {indexOverviewQuoteKind} from '../public/nova/market.js';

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
