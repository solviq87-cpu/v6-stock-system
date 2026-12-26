'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {prepare} = require('../scripts/prepare-local-market');
const code = '000001', day = '2025-03-03';
const quoteAt = Date.parse(day+'T15:00:00+08:00'), receivedAt = quoteAt + 3600000;
const bar = {date:day,open:9,close:10,high:10,low:9,volume:123};
const quote = {quoteAt,receivedAt,code,quoteSource:'tencent',priceBasis:'unadjusted',tradeDate:day,
  volumeUnit:'lots',canTrade:false,canNotify:false,price:10,open:9,high:10,low:9,volume:123};
const history = {code,receivedAt,src:'tx',adjust:'qfq',frequency:'1d',volumeUnit:'lots',rows:[bar]};
function setup(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'market-review-'));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  return path.join(tmp,'out');
}
function feed(q={},k={}) {
  return {fetchBatchSnapshotTx:async()=>[{...quote,...q}],fetchKlineTx:async()=>({...history,...k})};
}
test('cache retains receipt, identity and basis, existing data cannot be overwritten',async t=>{
  const root = setup(t);
  const result = await prepare([root,day,code],feed());
  assert.deepEqual(result.stocks,[{code,bars:1,close:10}]);
  await assert.rejects(prepare([root,day,code],feed()),/禁止覆盖/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'.kline_cache',code+'.json'))),history);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'quotes.json'))),[quote]);
});
test('reject partial, duplicate, mixed identity, price, date, permission and intraday data before publishing',async t=>{
  const root = setup(t);
  for (const provider of [
    feed({price:11}),feed({volume:122}),feed({canTrade:true}),feed({canNotify:true}),
    feed({quoteAt:quoteAt-1000}),feed({tradeDate:'2025-03-04'}),
    feed({}, {code:'600000'}),feed({}, {adjust:'hfq'}),feed({}, {rows:[bar,bar]}),
    feed({}, {receivedAt:quoteAt-1000}),feed({}, {rows:[]})
  ]) await assert.rejects(prepare([root,day,code],provider));
  for (const extra of ['600000',code,'../dir']) await assert.rejects(prepare([root,day,code,extra],feed()));
  assert.equal(fs.existsSync(root),false);
});

test('ordinary service can read a private previous-close archive only outside the market session',async t=>{
  const {archivedCloseQuotes}=require('../src/core/archived-close-quotes');
  const root=setup(t);
  await prepare([root,day,code],feed());
  const file=path.join(root,'quotes.json'), now=Date.parse('2025-03-04T08:00:00+08:00');
  const session={trading:false,day:'20250304',openDay:true,minute:480};
  const read=(s=session)=>archivedCloseQuotes(file,s,()=>day,now);
  assert.deepEqual(read(),[quote]);
  for(const patch of [{trading:true},{minute:750},{day:'20250305'},{minute:960}])
    assert.deepEqual(read({...session,...patch}),[]);
  fs.chmodSync(file,0o644);
  assert.deepEqual(read(),[]);
  fs.chmodSync(file,0o600);
  for(const patch of [{canNotify:true},{canTrade:true},{receivedAt:now+1},{tradeDate:'2025-02-28'}]){
    fs.writeFileSync(file,JSON.stringify([{...quote,...patch}]));
    assert.deepEqual(read(),[]);
  }
});
