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

const {eligibleSources,route}=require('../scripts/capture-opening-1228.cjs');
test('approval is per provider, duplicate or wrong upstream disqualifies only that family',()=>{
  const grant=id=>({id,upstream:id,adapter:'public-quotes',access:'enabled-private-research'});
  const a=grant('tencent'),b=grant('eastmoney');
  const catalog={schemaVersion:1,scope:'private-research',sources:[a,b]};
  assert.deepEqual(eligibleSources(catalog),['eastmoney','tencent']);
  for(const [sources,result] of [[[],[]],[[a],['tencent']],[[b],['eastmoney']],[[a,b,a],['eastmoney']],
      [[a,{...b,access:'permission-pending'}],['tencent']],[[a,{...b,upstream:'other'}],['tencent']]]) {
    assert.deepEqual(eligibleSources({...catalog,sources}),result);
  }
  assert.deepEqual(eligibleSources({...catalog,scope:'other'}),[]);
});
const rejectCall=()=>assert.fail('unapproved call');
const restrict={adapter:{fetchAuctionTicks:rejectCall,fetchBatchSnapshot:rejectCall,fetchBatchSnapshotTx:rejectCall},matched:rejectCall};
const emPacket={rc:0,data:{code,market:1,preClose:10,trends:['2026-12-28 09:24,9,10.2,11,10,50']}};
test('single approved tape never falls through, even on missing, stale or failed data',async()=>{
  for(const id of ['eastmoney','tencent']){
    for(const mode of ['valid','missing','failure','expired']){
      const urls=[],event={stage:'indicative',code,raw:[]};
      const wire=async url=>{
        urls.push(new URL(url).hostname);
        if(mode==='failure')throw Error('market HTTP 503');
        return {raw:mode==='missing'?Buffer.from('{}'):id==='eastmoney'?Buffer.from(JSON.stringify(emPacket)):raw};
      };
      const observation=route(event,()=>{},[id],{...restrict,wire,clock:()=>mode==='expired'?cutoff:now});
      if(mode==='failure')await assert.rejects(observation,/503/);
      else assert.equal((await observation)?.price,mode==='valid'?(id==='eastmoney'?10.2:10.1):undefined);
      assert.deepEqual(urls,[id==='eastmoney'?'push2his.eastmoney.com':'web.ifzq.gtimg.cn']);
    }
  }
  await assert.rejects(route({stage:'indicative',code},rejectCall,[],{...restrict,wire:rejectCall}),/permission-pending/);
});
test('opening fields and matched prints use only the single authorized provider',async()=>{
  const row={f12:code,f13:1,f124:cutoff/1000,f2:10,f3:1,f17:10,f18:9.9,f5:100,f6:100000};
  const event={stage:'opening-field',raw:[]};
  const result=await route(event,()=>{},['eastmoney'],{...restrict,clock:()=>cutoff+1000,
    wire:async url=>{
      assert.equal(new URL(url).hostname,'push2.eastmoney.com');
      return {raw:Buffer.from(JSON.stringify({rc:0,data:{diff:[row]}}))};
    }});
  assert.equal(result.length,1);
  assert.equal(result[0].quoteSource,'eastmoney');
  assert.equal(result[0].canTrade,false);
  let calls=0;
  const tx=await route(event,()=>{},['tencent'],{...restrict,clock:()=>cutoff+1000,wire:rejectCall,
    adapter:{...restrict.adapter,fetchBatchSnapshotTx:async requested=>{calls++;assert.deepEqual(requested,['600000','000001']);return [];}}});
  assert.equal(calls,1);
  assert.deepEqual(tx,[]);
  const match={stage:'matched-print',code};
  assert.equal(await route(match,rejectCall,['eastmoney'],restrict),null);
  assert.match(match.reason,/permission-pending/);
  assert.equal(await route(match,rejectCall,['tencent'],{...restrict,matched:c=>c}),code);
});
test('both approved uses original priority adapter, only stale primary invokes one missing-symbol backup',async()=>{
  for(const expired of [false,true]){
    const calls=[];
    const result=await route({stage:'indicative',code,raw:[]},()=>{},['tencent','eastmoney'],{
      clock:()=>now,adapter:{fetchAuctionTicks:async symbol=>{calls.push(symbol);return expired?
        {...primary,bars:[{quoteAt:now-180000,price:11}]}:primary;}},
      wire:async url=>{calls.push(new URL(url).searchParams.get('code'));return {raw};}});
    assert.deepEqual(calls,expired?[code,'sh600000']:[code]);
    assert.equal(result.price,expired?10.1:11);
  }
});

test('indicative evidence rejects mismatched security and adverse declarations before projection',async()=>{
  for(const update of [{code:'000001'},{synthetic:true},{revokedAt:now-50},{priceBasis:'adjusted'},{bars:[{...primary.bars[0],withdrawn:true}]}]){
    const e={code,raw:[]};
    const actual=await readIndicator(e,()=>{},()=>now,async()=>({...primary,...update}),async()=>({raw:Buffer.from('{}')}));
    assert.equal(actual,null,JSON.stringify(update));
  }
});
test('single and paired Tencent minutes reject adverse envelopes without losing original receipts',async()=>{
  for(const paired of [false,true])for(const layer of [p=>p,p=>p.data,p=>p.data.sh600000,p=>p.data.sh600000.data,p=>p.data.sh600000.qt]){
    const packet=JSON.parse(raw);
    layer(packet).withdrawn=true;
    const bytes=Buffer.from(JSON.stringify(packet));
    const event={stage:'indicative',code,raw:[]};
    const save=(...v)=>event.raw.push(receipt(...v));
    const row=await route(event,save,paired?['eastmoney','tencent']:['tencent'],{
      clock:()=>now,wire:async()=>({raw:bytes}),
      adapter:{fetchAuctionTicks:async(_,__,record)=>{
        record('tencent',bytes,now);
        return require('../em').parseTxAuctionMinute(packet,code,day,now);
      }}});
    assert.deepEqual(event.raw,[receipt('tencent',bytes,now)]);
    assert.equal(row,null);
  }
});

test('an isolated field with no raw receipt cannot be certified by a previously parsed in-flight row',async()=>{
 const event={stage:'opening-field',raw:[]};
 const row={code,price:10,open:10,preClose:9,volume:100,amount:1000,quoteAt:cutoff,receivedAt:cutoff+1000,
   quoteSource:'tencent',canTrade:true,canNotify:true};
 const result=await route(event,rejectCall,['tencent'],{clock:()=>cutoff+1500,
   adapter:{fetchBatchSnapshotTx:async()=>[row]}});
 assert.deepEqual(result,[]);
 assert.equal(event.missing[code],'missing-wire-receipt');
});

test('matched print retains both original receipts but never certifies a withdrawn or synthetic minute tape',async()=>{
  const knownAt=cutoff+303000;
  const detail=Buffer.from('v_detail_data_sh600000=[0,"0/09:25:00/11.00/0.00/150/165000/B"];');
  for(const rejected of [null,p=>{p.withdrawn=true;},p=>{p.data.sh600000.data.synthetic=true;},p=>{p.data.sh600000.qt.withdrawn=true;}]){
    const packet=JSON.parse(raw),series=packet.data.sh600000;
    Object.assign(series.qt.sh600000,{5:'11',30:'20261228093000'});
    series.data.data=['0930 11.00 150 165000'];
    rejected?.(packet);
    const minute=Buffer.from(JSON.stringify(packet));
    const records=[];
    const result=await route({stage:'matched-print',code},(...args)=>records.push(receipt(...args)),['tencent'],{
      wire:async url=>({raw:url.includes('appn=detail')?detail:minute}),clock:()=>knownAt});
    assert.deepEqual(records,[receipt('tencent-detail',detail,knownAt),receipt('tencent-minute',minute,knownAt)]);
    if(rejected) assert.equal(result,null);
    else assert.deepEqual([result.code,result.quoteAt,result.knownAt,result.lots,result.amountYuan],[code,cutoff,knownAt,150,165000]);
  }
});

test('minute tape checks the Tencent qt parent and declared provider family before projecting prices',async()=>{
  const rejected=[];
  for (const [label,mutate,expected] of [
    ['native',()=>{},10.1],
    ['same family',s=>{s.quoteSource='tencent-auction';s.qt.quoteProvider='tencent';},10.1],
    ['withdrawn qt',s=>{s.qt.withdrawn=true;},null],
    ['synthetic qt',s=>{s.qt.synthetic=true;},null],
    ['wrong series',s=>{s.quoteSource='eastmoney';},null],
    ['wrong qt',s=>{s.qt.source='eastmoney-minute';},null],
    ['conflicting provider',s=>{s.data.quoteSource=s.data.quoteProvider='sina';},null]
  ]) {
    const packet=JSON.parse(raw);
    mutate(packet.data.sh600000);
    const bytes=Buffer.from(JSON.stringify(packet)),receipts=[];
    const result=await route({stage:'indicative',code},(...a)=>receipts.push(receipt(...a)),['tencent'],
      {clock:()=>now,wire:async()=>({raw:bytes})});
    assert.deepEqual(receipts,[receipt('tencent',bytes,now)]);
    if ((result?.price??null)!==expected) rejected.push([label,result?.price??null,expected]);
  }
  assert.deepEqual(rejected,[]);
});
test('Eastmoney tape cannot inherit a contradictory Tencent declaration',async()=>{
  const payload=Buffer.from(JSON.stringify({...emPacket,quoteSource:'tencent'}));
  assert.equal(await route({stage:'indicative',code},()=>{},['eastmoney'],
    {clock:()=>now,wire:async()=>({raw:payload})}),null);
});

test('single Eastmoney opening field binds every envelope and quote to the requested family', async()=>{
  const mismatches=[];
  for(const level of ['packet','data','item']) for (const label of ['quoteSource','quoteProvider','source','provider']){
    for(const value of ['tencent','eastmoney-spot']){
      const item={f12:code,f13:1,f124:cutoff/1000,f2:10,f3:1,f17:10,f18:9.9,f5:100,f6:100000};
      const data={diff:[item]},packet={rc:0,data};
      ({packet,data,item})[level][label]=value;
      const bytes=Buffer.from(JSON.stringify(packet)),records=[];
      const rows=await route({stage:'opening-field'},(...args)=>records.push(receipt(...args)),['eastmoney'],
        {...restrict,clock:()=>cutoff+1000,wire:async()=>({raw:bytes})});
      assert.deepEqual(records,[receipt('eastmoney',bytes,cutoff+1000)]);
      if((value==='tencent' && rows.length) || (value==='eastmoney-spot' && rows[0]?.price!==10)){
        mismatches.push([level,label,value,rows[0]?.price]);
      }
    }
  }
  assert.deepEqual(mismatches,[]);
});
