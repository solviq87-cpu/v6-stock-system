'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {readIndicator,receipt,openingFields}=require('../scripts/capture-opening-1228.cjs');
const day='2026-12-28', code='600000', cutoff=Date.parse(day+'T09:25:00+08:00');
const now=cutoff-55000;
const primary={code,tradeDate:day,quoteSource:'eastmoney-auction',preClose:10,
  receivedAt:now-100,bars:[{quoteAt:now-5000,price:11}]};
const qt=Object.assign(['x','样本',code,'10.10','10.00'],{30:'20261228092403'});
const raw=Buffer.from(JSON.stringify({code:0,data:{sh600000:{qt:{sh600000:qt},
  data:{date:'20261228',data:['0924 10.10 100 100000']}}}}));
test('primary indication, already attempted fallback and missing tape never trigger a duplicate request',async()=>{
  const never=()=>assert.fail('duplicate');
  for(const p of [primary,null,{...primary,quoteSource:'tencent-auction',preCloseQuoteAt:now-500}]) {
    const result=await readIndicator({code,raw:[]},never,()=>now,async()=>p,never);
    assert.equal(result?.price,p?11:undefined);
  }
});
test('expired primary requests only missing symbol and rejects a fallback learned after cutoff',async()=>{
  for(const late of [false,true]){
    const event={code,raw:[]};
    let clock=now,calls=0;
    const result=await readIndicator(event,(...args)=>event.raw.push(receipt(...args)),()=>clock,
      async()=>({...primary,bars:[{quoteAt:now-125000,price:11}]}),
      async url=>{assert.ok(url.endsWith('code=sh600000'));calls++;clock=late?cutoff:now;return {raw};});
    assert.equal(calls,1);
    assert.equal(event.raw[0].body,raw.toString('base64'));
    assert.equal(result?.price,late?undefined:10.10);
    assert.equal(result?.knownAt,late?undefined:now);
  }
});
test('15 seconds inclusive, older opening evidence stays base-only and per-code missing is explicit',()=>{
  const response=[{code,price:10,open:10,preClose:9,volume:100,amount:1000,quoteAt:cutoff,
    receivedAt:cutoff+1000,quoteSource:'eastmoney',canTrade:true,canNotify:true}];
  const e={response};
  assert.equal(openingFields(e,cutoff+15000)[0].canTrade,false);
  assert.equal(e.missing['000001'],'missing-quote');
  assert.deepEqual(openingFields(e,cutoff+15001),[]);
  assert.equal(e.baseOnly[0].ageMs,15001);
  assert.equal(e.missing[code],'stale-at-publication');
  assert.deepEqual(openingFields(e,cutoff+300000),[]);
  assert.deepEqual(e.baseOnly,[]);
});

test('direct opening child requires both market sources, no implicit permission for fallback',()=>{
  const {permitted}=require('../scripts/capture-opening-1228.cjs');
  const grant=id=>({id,upstream:id,adapter:'public-quotes',access:'enabled-private-research'});
  const a=grant('tencent'),b=grant('eastmoney');
  const catalog={schemaVersion:1,scope:'private-research',sources:[a,b]};
  assert.equal(permitted(catalog),true);
  for (const sources of [[],[a],[b],[a,b,a],[a,{...b,access:'permission-pending'}],[a,{...b,upstream:'other'}]]) {
    assert.equal(permitted({...catalog,sources}),false);
  }
  assert.equal(permitted({...catalog,scope:'other'}),false);
});
