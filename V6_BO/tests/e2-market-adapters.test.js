'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {projectSinaSectors,projectSinaStocks,projectMarginDisclosure,projectBlockTradeDisclosure}=require('../src/core/e2-public-market-adapters');
const at=Date.parse('2026-12-01T10:00:00+08:00'),date='2026-11-30';
test('Sina sector missing vs actual zero and nonnumeric data are distinguished',()=>{
 const r=projectSinaSectors({a:'a,行业,0,0,0,',b:'b,板块,0,0,0,0',c:'c,测试,0,0,0,NaN'},at);
 assert.equal(r.rows.length,2);assert.equal(r.rows[0].pct,null);assert.equal(r.rows[1].pct,0);assert.equal(r.rejected,1);
 assert.equal(r.rows[0].quoteAt,null);assert.equal(r.rows[0].canTrade,false);
});
test('Sina constituent identity, missing fields and conflicting duplicates',()=>{
 const s={code:'600001',name:'样本',trade:'10',changepercent:'',turnoverratio:null};
 const r=projectSinaStocks([s,{...s,code:'000001',trade:'',changepercent:'0'},{...s,code:'600002'},{...s,code:'600002',trade:'11'},{...s,code:600003}],at);
 assert.equal(r.rows.length,2);assert.equal(r.rows[0].pct,null);assert.equal(r.rows[1].price,null);assert.equal(r.rows[1].pct,0);
 assert.deepEqual(r.conflictingKeys,['600002']);assert.equal(r.rejected,1);
});
const margin={'信用交易日期':'20261130','标的证券代码':'600001','标的证券简称':'样本','融资余额':'100','融资买入额':0,'融资偿还额':null,'融券余量':'10'};
const input={requestedDate:date,receivedAt:at,asOf:at,exchange:'SH',interface:'stock_margin_detail_sse'};
test('SSE original date and stock-only monetary and quantity fields',()=>{
 const r=projectMarginDisclosure({...input,rows:[margin,{...margin,'标的证券代码':'000001'},{...margin,'标的证券代码':'600002','信用交易日期':'20261129'}]});
 assert.equal(r.rows.length,1);assert.equal(r.rejected,2);assert.equal(r.rows[0].tradeDate,date);assert.equal(r.rows[0].financingBuy,0);assert.equal(r.rows[0].financingRepayment,null);
 assert.equal(r.rows[0].amountUnit,'CNY');assert.equal(r.rows[0].quantityUnit,'shares');assert.equal(r.rawReceiptVerified,false);
});
test('SZSE stripped date and unit never inferred, invalid duplicate quarantined',()=>{
 const r=projectMarginDisclosure({...input,exchange:'SZ',interface:'stock_margin_detail_szse',rows:[{'证券代码':'000001','证券简称':'样本','融资余额':'0'}]});
 assert.equal(r.rows[0].tradeDate,null);assert.equal(r.rows[0].financingBalance,0);assert.equal(r.rows[0].amountUnit,null);
 const c=projectMarginDisclosure({...input,rows:[margin,{...margin,'融资余额':101}]});assert.equal(c.rows.length,0);assert.deepEqual(c.conflictingKeys,['600001']);
});
test('no same-day/future disclosures or late receipts, no malformed money',()=>{
 for(const patch of [{requestedDate:'2026-12-01'},{receivedAt:at+1},{requestedDate:'2026-02-30'}])assert.throws(()=>projectMarginDisclosure({...input,...patch,rows:[margin]}));
 for(const v of [-1,'0x10',Infinity,true])assert.equal(projectMarginDisclosure({...input,rows:[{...margin,'融资余额':v}]}).rows.length,0);
});
test('block trade preserves missing units, duplicate visible rows and no future outcomes',()=>{
 const s={'交易日期':date,'证券代码':'600001','证券简称':'样本','成交价':10,'成交量':20,'成交额':200,'买方营业部':'机构专用','卖方营业部':'营业部','CHANGE_RATE_5DAYS':100};
 const r=projectBlockTradeDisclosure({...input,interface:'stock_dzjy_mrmx',assetType:'A股',rows:[s,s,{...s,'交易日期':'2026-12-01'}]});
 assert.equal(r.rows.length,2);assert.equal(r.duplicateVisibleRows,1);assert.equal(r.aggregateAmount,null);assert.equal(r.rows[0].volumeUnit,null);assert.equal(r.rows[0].actualBeneficialOwner,null);assert.equal(r.rows[0].CHANGE_RATE_5DAYS,undefined);assert.equal(r.rejected,1);
});
