'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {validateLedgerUpload,validateUpload}=require('../src/strategy/research-upload-validator');
const {ledgerBacktest}=require('../src/strategy/position-ledger-backtest');
const now=Date.parse('2026-12-20T00:00:00Z');
const validate=b=>validateLedgerUpload(b,{now});
function history(){
 const bars=[];
 for(let t=Date.parse('2026-11-02T00:00:00Z');bars.length<32;t+=86400000){
  if([0,6].includes(new Date(t).getUTCDay()))continue;
  const date=new Date(t).toISOString().slice(0,10);
  bars.push({date,open:10,high:11,low:9,close:10,volume:1000,isST:false,suspended:false,tradable:true,
   statusKnownAt:Date.parse(date+'T09:30:00+08:00'),knownAt:Date.parse(date+'T15:10:00+08:00')});
 }
 return {strictHistoricalStatus:true,tradingDates:bars.map(b=>b.date),priceBasis:'unadjusted',
   stocks:[{symbol:'600519',market:'main',bars,feed:{source:'imported',timestamp:bars.at(-1).knownAt}}]};
}
test('strict upload preserves input and passes the ledger engine',()=>{
 const b=history(),original=structuredClone(b);
 assert.equal(validate(b),null);
 assert.deepEqual(b,original);
 assert.equal(ledgerBacktest(b).dataProvenance.historicalEvidence.strictHistoricalStatus,true);
 delete b.priceBasis;
 for(const bar of b.stocks[0].bars)bar.priceAdjustment={mode:'unadjusted'};
 assert.equal(validate(b),null);
 delete b.stocks[0].bars[7].priceAdjustment;
 assert.match(validate(b),/未复权/);
});
test('legacy scan remains separate from the strict execution contract',()=>{
 const b=history();
 delete b.strictHistoricalStatus;
 assert.equal(validateUpload(b,{now}),null);
 assert.match(validate(b),/逐日/);
 b.strictHistoricalStatus=true;
 delete b.stocks[0].bars[3].isST;
 b.stocks[0].isST=false;
 assert.match(validate(b),/逐日ST/);
});
test('rejects conflicts and backdating including bypasses on earlier rows',()=>{
 for(const [mutate,pattern] of [
  [(_,s)=>s.feed.adjust='hfq',/未复权/],
  [bar=>bar.priceBasis='qfq',/未复权/],
  [bar=>bar.provider='eastmoney-public-history-fqt-1',/复权/],
  [bar=>bar.suspended=true,/冲突/],
  [bar=>delete bar.statusKnownAt,/开盘/],
  [bar=>bar.statusKnownAt++,/开盘/],
  [bar=>bar.limitPct=10,/涨跌停/],
  [bar=>bar.limitUpPrice=11,/涨跌停/],
  [bar=>bar.limitReferencePrice=10,/涨跌停/],
  [bar=>Object.assign(bar,{limitUpPrice:10,upperLimit:11,limitKnownAt:bar.statusKnownAt}),/冲突/],
  [bar=>Object.assign(bar,{limitReferencePrice:0,limitKnownAt:bar.statusKnownAt}),/无效/],
  [bar=>bar.corporateAction={},/公司行为/],
  [bar=>bar.factors={trendScore:90},/因子/],
  [bar=>delete bar.knownAt,/首次/],
  [bar=>bar.knownAt--,/首次/],
  [bar=>bar.priceKnownAt=bar.knownAt+86400000,/首次/],
  [bar=>bar.firstObservedAt=bar.knownAt+86400000,/首次/],
  [bar=>{bar.tradable=false;bar.suspended=true;},/冲突/],
  [bar=>bar.firstKnownAt=null,/首次/],
  [(_,s)=>s.bars.at(-1).knownAt++,/首次/],
  [(_,s)=>s.feed.timestamp=now+1,/时间/],
  [(_,s,b)=>b.tradingDates.shift(),/交易日历/]
 ]){
  const b=history(),s=b.stocks[0];mutate(s.bars[2],s,b);
  assert.match(validate(b),pattern,mutate.toString());
 }
});
