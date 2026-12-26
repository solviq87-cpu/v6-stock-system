'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), vm = require('node:vm');
const { declaredOpeningRisk, evaluateOvernightGapRisk } = require('../src/core/overnight-gap-risk-evaluation');
const date = '2026-12-25', code = '600000';
const at = time => Date.parse(date + 'T' + time + '+08:00');
function input(time='09:25:30', prev=10, open=9.5) {
  const now = at(time), row = { code, tradeDate:date, priceBasis:'unadjusted', quoteSource:'eastmoney',
    price:open, open, high:open, low:open, preClose:prev, pct:+((open / prev - 1)*100).toFixed(2),
    volume:100,volumeUnit:'lots',amount:open*10000,amountUnit:'CNY',quoteAt:now-2000,receivedAt:now-1000 };
  return { positions:[{code}], tradeDate:date, now, rows:[row],
    receipt:{startedAt:now-3000,stockSnapshotAt:now,received:1,canTrade:false,canNotify:false} };
}

test('沪深原始分价差分，3% 和 5% 附近含浮点边界不以展示值分层', () => {
  for (const time of ['09:25:30','09:31:30']) {
    for (const prev of [100,200,500,1000,1001,1280,3000,10000,100001]) {
      for (const threshold of [3,5]) for (const delta of [-1,0,1]) {
        const open = Math.round(prev * (100 - threshold)/100) + delta;
        const loss = (prev - open)*100;
        const expected = loss >= 5*prev ? 'high' : loss >= 3*prev ? 'elevated' : 'low';
        const data = input(time,prev/100,open/100);
        const out = declaredOpeningRisk(data);
        assert.equal(out.rows[0]?.level, expected, JSON.stringify({time,prev,open}));
      }
    }
  }
});

test('不接受同一证据内涨跌方向冲突、价格越界或同钟缓存开盘价冲突', () => {
  for (const time of ['09:25:30','09:31:30']) {
    const data = input(time), row = data.rows[0];
    for (const patch of [{pct:5},{high:9.49},{low:9.51},{pct:'-5'},{priceConflict:true}]) {
      assert.deepEqual(declaredOpeningRisk({...data,rows:[{...row,...patch}]}).rows,[],JSON.stringify(patch));
    }
    const tick = { quoteAt:row.quoteAt, p:row.price, wireQuote:{ ...row, open:9.51 } };
    assert.deepEqual(declaredOpeningRisk({...data,ticks:new Map([[code,tick]])}).rows,[]);
    assert.equal(declaredOpeningRisk({...data,ticks:new Map([[code,{ ...tick, quoteAt:row.quoteAt-1 }]])}).rows.length,1);
  }
});

test('竞价证据标签无法代替原始撮合字段、成交量或成交额', () => {
  const {auction} = require('./overnight-gap-evidence');
  const source = auction(9.5,-5);
  for (const key of ['open','volume','amount']) {
    const evidence = {...source.auctionEvidence};
    delete evidence[key];
    assert.equal(evaluateOvernightGapRisk({...source,auctionEvidence:evidence}).status,'insufficient-data');
  }
});

function functions(file, names) {
  const src=fs.readFileSync(require.resolve(file),'utf8');
  return names.map(name=>{
    const start=src.indexOf('function '+name+'(');
    assert.ok(start >= 0,name);
    const end=src.indexOf('\n}',start);
    return src.slice(start,end+2);
  }).join('\n');
}
test('东财字段进入原快照提交、价格缓存与申报股观察，过期及批次错位清屏',async t=>{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'fayo-c09-batch-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  let now=at('09:25:27');
  class Clock extends Date { static now(){return now;} }
  const S={lastPx:new Map()}, context=vm.createContext({Date:Clock,S,Map,
    require:require('node:module').createRequire(require.resolve('../server.js')),
    STOCKS_SNAP_FILE:path.join(dir,'stocks.json'),_stocksSnapshotRuntime:null,
    exchangeRoster:{forDay:()=>null},supplementMarketListings:(_roster,rows)=>rows,
    aShareCalendarDate:require('../src/core/a-share-calendar').aShareCalendarDate,
    marketDisplaySession:()=>({openDay:true,day:date,minute:565}),isContinuousTrading:()=>false, abMoveCandidate:()=>false,
    em:{fetchAllStocks:async options=>{
      now=at('09:25:29');
      const rows=Array.from({length:100},(_,i)=>context.normalizeStock({
        f12:String(600000+i),f13:1,f14:'隔离',f2:9.5,f3:-5,f5:100,f6:95000,f15:9.5,f16:9.5,
        f17:9.5,f18:10,f124:at('09:25:28')/1000 },{receivedAt:now}));
      await options.onBatch(rows,{provider:'eastmoney'});
      now=at('09:25:30');
      return rows;
    }}});
  vm.runInContext(functions('../em.js',['orderSizeFields','normalizeStock','observedFlowNumber','batchQuoteAtPublication'])+
    '\n'+functions('../server.js',['marketSweepFocus','marketSnapshotRuntime','refreshAllStocks','ingestPx','boundMarketReceipt']),context);
  await context.refreshAllStocks();
  const read=()=>declaredOpeningRisk({positions:[{code}],rows:S.stocks,ticks:S.lastPx,tradeDate:date,now,
    receipt:context.boundMarketReceipt(date,now)});
  assert.equal(S.stocks.length,100);
  assert.equal(S.lastPx.get(code).p,9.5);
  assert.equal(S.marketAcquisition.snapshotVersion,S.stocksVersion);
  assert.equal(read().rows[0]?.level,'high');
  now=at('09:25:43');
  assert.equal(read().rows.length,1);
  now++;
  assert.deepEqual(read().rows,[]);
  now=at('09:25:31');
  S.stocksVersion='different';
  assert.deepEqual(read().rows,[]);
});
