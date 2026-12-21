'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {ledgerBacktest}=require('../src/strategy/position-ledger-backtest');
const moduleSource=readFileSync(require.resolve('../public/nova/ledger-receipt.js'),'base64');
const checker=import('data:text/javascript;base64,'+moduleSource).then(m=>m.checkLedgerReceipt);

function run(){
  const dates=[];
  for(let day=Date.UTC(2025,2,3);dates.length<33;day+=86400000){
    const d=new Date(day);
    if(d.getUTCDay()%6)dates.push(d.toISOString().slice(0,10));
  }
  const stocks=['600000','600519'].map((symbol,j)=>({
    symbol,market:'main',feed:{source:'imported',timestamp:Date.parse(dates.at(-1)+'T10:00Z')},
    bars:dates.map((date,i)=>{
      const c=10+i*.02+j;
      return {date,open:c,high:c+.1,low:c-.1,close:c,volume:1000000,priceBasis:'unadjusted',
        knownAt:Date.parse(date+'T07:15Z'),statusKnownAt:Date.parse(date+'T01:00Z'),
        isST:false,suspended:false,tradable:false};
    })
  }));
  const payload={stocks,strictHistoricalStatus:true,initialCash:30000,start:28,end:31};
  const data={ok:true,verifiedLive:false,provenance:'user-uploaded-unverified',result:ledgerBacktest(payload),
    cacheEvidence:stocks.map(s=>({symbol:s.symbol,provider:s.feed.source,observedAt:s.feed.timestamp,
      bars:s.bars.length,from:dates[0],to:dates.at(-1),priceBasis:'unadjusted'}))};
  return {data,payload};
}

test('导入历史账本核对真实引擎返回的无交易区间，保留零收益与空胜率',async()=>{
  const check=await checker,{data,payload}=run();
  assert.equal(check(data,payload),data);
  assert.equal(data.result.metrics.returnPct,0);
  assert.equal(data.result.metrics.winRatePct,null);
  payload.priceBasis='unadjusted';
  for(const stock of payload.stocks)for(const bar of stock.bars)delete bar.priceBasis;
  data.cacheEvidence.reverse();
  assert.equal(check(data,payload),data);
});

test('拒绝串股、错期、复权冲突、估值断档、交易权限及统计失真',async()=>{
  const check=await checker,fixture=run();
  for(const alter of [
    d=>d.cacheEvidence[1]=d.cacheEvidence[0],d=>d.cacheEvidence[0].observedAt++,
    d=>d.cacheEvidence[0].from=d.cacheEvidence[0].to,d=>d.cacheEvidence[0].priceBasis='qfq',
    (d,p)=>p.stocks[1].bars[12].adjust='hfq',(d,p)=>delete p.stocks[0].bars[3].tradable,
    d=>d.result.dataProvenance.historicalEvidence.strictHistoricalStatus=false,
    d=>d.verifiedLive=true,d=>d.result.canTrade=true,d=>d.result.equity[1].day++,
    d=>d.result.equity[1].cash++,d=>d.result.equity[2].unpriced.push('600000'),
    d=>d.result.equity.pop(),d=>d.result.orders.push({day:29,status:'blocked',symbol:'000001'}),
    d=>d.result.trades.push({symbol:'600000',sellDay:29,buyDay:29,netPnl:3,shares:100}),
    d=>d.result.openPositions.push({symbol:'600000',shares:100,buyDay:29}),
    d=>d.result.metrics.maxDrawdownPct=1,d=>d.result.metrics.returnPct=1,
    d=>d.result.metrics.winRatePct=0,d=>d.result.metrics.finalEquity++
  ]){
    const {data,payload}=structuredClone(fixture);
    alter(data,payload);
    assert.throws(()=>check(data,payload),/研究账本回执/,String(alter));
  }
});

test('核对期末持仓标价，缺少成交回执或价格与提交的日线冲突时拒绝展示',async()=>{
  const check=await checker,{data,payload}=run();
  // Synthetic receipt for a single final open, never used as market evidence.
  const r=data.result,stock=payload.stocks[0],day=payload.end;
  stock.bars.forEach(b=>b.tradable=true);
  const price=stock.bars[day].close;
  r.orders.push({day,status:'filled',side:'buy',shares:100,symbol:stock.symbol,price});
  r.openPositions.push({symbol:stock.symbol,buyDay:day,shares:100});
  r.cash-=100*price;
  Object.assign(r.equity.at(-1),{cash:r.cash,marketValue:100*price,openPositions:1});
  assert.equal(check(data,payload),data);
  stock.bars[day].close=price+.1;
  assert.throws(()=>check(data,payload),/期末净值/);
  stock.bars[day].close=price;
  r.orders.length=0;
  assert.throws(()=>check(data,payload),/缺少对应记录/);
});

test('memory and disk ledgers reconcile daily balances, period, holdings and summary before display',async()=>{
  const {checkCachedLedgerReceipt}=await import('data:text/javascript;base64,'+moduleSource);
  const {cacheInputs}=require('../src/server/research-disk-operations');
  const {stocks}=run().payload;
  for(const stock of stocks)stock.dataAudit={provider:'tx',observedAt:stock.feed.timestamp};
  const result=ledgerBacktest({stocks,start:27,topN:3,strictHistoricalStatus:true});
  for(const path of ['cache-ledger','disk-ledger']){
    const disk=path==='disk-ledger',codes=stocks.map(s=>s.symbol);
    const data={result,ok:true,verifiedLive:false,selected:2,accepted:2,skipped:[],
      provenance:disk?'persisted-unverified-cache':'server-memory-cache-unverified',cacheEvidence:cacheInputs(stocks)};
    const scope={codes};
    if(disk){
      scope.commonWindow=true;
      const {from,to,bars}=data.cacheEvidence[0];
      data.window={from,to,sessions:bars};
    }
    assert.equal(checkCachedLedgerReceipt(data,path,scope),data);
    for(const alter of [
      d=>d.cacheEvidence[0].priceBasis='qfq',d=>d.cacheEvidence[0].lastClose=0,
      d=>d.cacheEvidence[1].to='2025-04-01',d=>d.result.equity[0].cash+=1,
      d=>d.result.equity.pop(),d=>d.result.metrics.finalEquity++,
      d=>d.result.orders.push({symbol:'000001',status:'blocked',day:27}),
      d=>d.result.metrics.winRatePct=0,d=>d.result.equity[1].unpriced.push('600000'),
      d=>d.result.dataProvenance.verifiedExternal=true,
      d=>d.provenance='user-uploaded-unverified',d=>d.skipped.push({code:'000001'})]){
      const copy=structuredClone(data);
      alter(copy);
      assert.throws(()=>checkCachedLedgerReceipt(copy,path,scope),/账本/,String(alter));
    }
  }
});
