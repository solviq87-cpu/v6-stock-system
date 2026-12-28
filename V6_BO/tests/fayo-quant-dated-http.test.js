'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createOpenFixture}=require('./helpers/v6-studio-fixture');
const {tradeDay}=require('../src/core/learning-outcome-integrity');
const day='2026-11-16', prior='2026-11-13';
const now=Date.parse(day+'T14:00:00+08:00');
const completed=[];
for(let t=Date.parse(prior+'T00:00:00Z');completed.length<60&&t>=Date.parse('2026-06-01T00:00:00Z');t-=86400000){
  const d=new Date(t).toISOString().slice(0,10);
  if(tradeDay(d)) completed.unshift(d);
}

function sample(code,{daily=250000,live=daily,preClose=6,price=6.28,open=6.12,high=6.4,
  priorOnly=false,priorBreak=false,unit='lots',priorBar=preClose,receivedAt=now-1000,patch={}}={}) {
  const pct=+((price/preClose-1)*100).toFixed(2);
  const rows=completed.map((date,i)=>{
    const close=i===59?priorBar:+(priorBar-(59-i)*0.02-(priorBreak?0.26:0)).toFixed(2);
    const volume=i===59&&priorBreak?250000:100000;
    const before=close-(priorBreak&&i===59?0.28:0.02);
    return {date,open:close,high:close,low:close,close,volume,amount:volume*100*close,turnover:4,
      pct:+((close/before-1)*100).toFixed(2)};
  });
  if(!priorOnly) rows.push({date:day,open,high,low:Math.min(open,price),close:price,volume:daily,
    amount:price*daily*100,pct,turnover:1});
  const k={code,adjust:'qfq',frequency:'1d',src:'em',volumeUnit:'lots',sharesPerLot:100,amountUnit:'CNY',
    amountMethod:'reported',receivedAt:priorOnly?Date.parse(prior+'T16:00:00+08:00'):receivedAt,rows};
  const q={code,price,preClose,open,high,low:Math.min(open,price),pct,quoteAt:now,receivedAt:now,tradeDate:day,
    quoteSource:'tencent',priceBasis:'unadjusted',volume:unit==='shares'?live*100:live,volumeUnit:unit,
    amount:price*live*100,amountMethod:'reported',amountUnit:'CNY',turnover:1,canTrade:true,canNotify:true,
    floatCap:90e8,mktcap:100e8,name:'隔离行情',...patch};
  return {q,k};
}

test('原 HTTP 量化与全部命中使用同批次同日突破证据，分别核对两次累计量',async t=>{
  assert.equal(completed.length,60);
  const down={preClose:6.28,open:6.28,high:6.4,price:5.83,priorBreak:true,live:700000};
  const cases=[
    // Yesterday's completed high or today's intraday high is not the live price.
    sample('600000',down),
    sample('600001',{...down,priorOnly:true}),
    // Record lots and shares independently. Only a newer quote may add volume.
    sample('600002',{}),
    sample('600003',{daily:140000,live:180000}),
    sample('600004',{daily:120000,live:180000}),
    sample('600005',{daily:180000,live:140000}),
    sample('600006',{daily:140000,live:180000,receivedAt:now}),
    sample('600007',{daily:140000,live:180000,unit:'shares'}),
    // The prior five sessions each report 100000 lots. Strictly above 1.3x.
    sample('600008',{daily:130000,live:130000}),
    sample('600009',{daily:130001,live:130001}),
    sample('600010',{daily:250000,live:700000,patch:{price:5.83,low:5.83,pct:-2.83}}),
    // A low adjusted previous close cannot turn a raw -7.17% quote into a breakout.
    sample('600011',{...down,daily:700000,priorBar:5.80}),
  ];
  const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
  const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
  assert.ok(source.includes(anchor));
  const serverSource=source.replace(anchor,()=>anchor+`
    S.stocks=${JSON.stringify(cases.map(c=>c.q))};S.stocksAt=Date.now();S.stocksVersion='a'.repeat(64);
    for (const k of ${JSON.stringify(cases.map(c=>c.k))}) klineSet(k.code,k);
    em.fetchBatchFlowEM=async()=>[];
    em.fetchKline=async()=>{throw Error('unexpected history refill')};
  `);
  const app=await createOpenFixture({serverSource,count:0});t.after(()=>app.close());
  const quant=await app.request('/api/quant-picks?max=50');
  const matches=await app.request('/api/v6/matches');
  for (const response of [quant,matches]) assert.equal(response.status,200);
  const picks=quant.body,page=matches.body;
  const hits=body=>body.items.map(r=>[r.code,r.hitIds.map(Number),r.price,r.quoteAt,r.volumeShares]).sort();
  assert.equal(picks.totalScanned,cases.length);
  assert.equal(picks.scanCoverage.evaluated,cases.length);
  assert.equal(picks.scanCoverage.missingHistory,0);
  assert.equal(picks.scanCoverage.invalidHistory,0);
  assert.equal(picks.scanCoverage.canTrade,false);
  assert.equal(picks.scanCoverage.canNotify,false);
  assert.ok(picks.snapshotId);
  assert.equal(page.snapshotId,picks.snapshotId);
  const expected=[['600002',[6],6.28,now,25000000],['600003',[6],6.28,now,18000000],
    ['600007',[6],6.28,now,18000000],['600009',[6],6.28,now,13000100]];
  assert.deepEqual(hits(picks),hits(page));
  assert.deepEqual(hits(page),expected);
});
