'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {priceCage,checkDeclaredPrice,listingStageStatus}=require('../src/core/research-price-cage');
test('B03 笼子取百分比与最小变动档位较严侧；盘口不足输出未知',()=>{
 // 卖一 10.00 元：×1.02=10.20；+0.10元=10.10 → 买入上限 10.10（取严）
 const c=priceCage({side:'buy',reference:{bestAsk:1000,bestBid:999}});
 assert.equal(c.status,'ok');assert.equal(c.maxBidCents,1010);
 assert.equal(c.detail.pctBoundCents,1020);
 assert.equal(c.regime,'baseline-cage-pending-2026-audit');
 // 低价股：卖一 0.05 元(5分)：×1.02=5.1→5分；+0.10元=105分 → 取严为5分
 const low=priceCage({side:'buy',reference:{bestAsk:5,bestBid:5}});
 assert.equal(low.maxBidCents,5,'low-price extreme: pct bound tighter');
 // 盘口不足
 const noBook=priceCage({side:'buy',reference:{bestAsk:null,bestBid:999}});
 assert.equal(noBook.status,'unknown');assert.equal(noBook.reason,'insufficient-orderbook');
 // 卖出方向
 const sell=priceCage({side:'sell',reference:{bestAsk:1001,bestBid:1000}});
 assert.equal(sell.minAskCents,990,'sell floor: max(×0.98=980, −0.10元=990)');
 // 申报校验
 assert.equal(checkDeclaredPrice({side:'buy',priceCents:1010,cage:c}).withinCage,true,'边界恰好相等允许');
 assert.equal(checkDeclaredPrice({side:'buy',priceCents:1011,cage:c}).withinCage,false);
 assert.equal(checkDeclaredPrice({side:'buy',priceCents:1000,cage:noBook}).reason,'cage-unavailable');
});
test('B06 上市阶段按日期核验；退市整理与风险警示独立；交易日口径如实标注',()=>{
 const early=listingStageStatus({listDate:'2026-11-30',asOf:'2026-12-03'});
 assert.equal(early.status,'ok');
 assert.equal(early.stage,'early-listing-possibly-no-limit');
 assert.ok(early.noLimitApproximation.includes('交易日历'),'natural-day approximation disclosed');
 const normal=listingStageStatus({listDate:'2025-01-02',asOf:'2026-12-03'});
 assert.equal(normal.stage,'normal');
 const st=listingStageStatus({listDate:'2025-01-02',asOf:'2026-12-03',riskWarning:true});
 assert.equal(st.stage,'risk-warning');
 const del=listingStageStatus({listDate:'2025-01-02',asOf:'2026-12-03',riskWarning:true,delistingArrangement:true});
 assert.equal(del.stage,'delisting-arrangement');
 assert.ok(del.note.includes('不得放宽'));
 assert.equal(listingStageStatus({listDate:'2026-12-03',asOf:'2026-12-01'}).reason,'invalid-dates','asOf 早于上市日拒绝');
});
