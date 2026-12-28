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
test('opening evidence accepts an explicitly supplied next-session calendar date',async()=>{
  const {spawnSync}=require('node:child_process');
  const result=spawnSync(process.execPath,['-e',
    "const m=require('./scripts/capture-opening-1228.cjs');const row=m.indicator({code:'600000',tradeDate:'2026-12-29',quoteSource:'eastmoney-auction',preClose:10,receivedAt:Date.parse('2026-12-29T09:24:30+08:00'),bars:[{quoteAt:Date.parse('2026-12-29T09:24:00+08:00'),price:10.1}]},Date.parse('2026-12-29T09:24:31+08:00'));if(!row||row.day!=='2026-12-29')process.exit(1);",
    '--','--day','2026-12-29'],{cwd:require('node:path').resolve(__dirname,'..'),encoding:'utf8'});
  assert.equal(result.status,0,result.stderr||result.stdout);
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

test('source denials and mismatched original identities or clocks cannot survive the opening projection', async()=>{
  const field={f12:code,f13:1,f124:cutoff/1000,f2:10,f3:1,f17:10,f18:9.9,f5:100,f6:100000};
  const other={...field,f12:'000001',f13:0};
  const invalid=[{suspended:true},{halt:true},{tradable:false},{suspended:'false'},{baseAnalysisAllowed:false},
    {symbol:'000001'},{exchange:'SZ'},{tradeDate:'2026-12-25'},{day:'2026-12-25'},
    {quoteAt:cutoff+1},{knownAt:cutoff+2000},{sourceAt:cutoff+2000},{receivedAt:cutoff-1}];
  const unexpected=[];
  for (const extra of [{},{suspended:false,halt:false,tradable:true,baseAnalysisAllowed:true,symbol:'sh600000',
    tradeDate:day,quoteAt:cutoff,sourceAt:cutoff,receivedAt:cutoff+1000,knownAt:cutoff+1000},...invalid]){
    const item={...field,...extra},packet={rc:0,data:{diff:[item,other]}};
    const body=Buffer.from(JSON.stringify(packet)),records=[],event={stage:'opening-field'};
    const rows=await route(event,(...args)=>records.push(receipt(...args)),['eastmoney'],{
      ...restrict,clock:()=>cutoff+1000,wire:async()=>({raw:body})});
    assert.deepEqual(records,[receipt('eastmoney',body,cutoff+1000)]);
    assert.equal(rows.filter(r=>r.code===other.f12).length,1);
    if(rows.some(r=>r.code===code)===invalid.includes(extra))unexpected.push(extra);
  }
  assert.deepEqual(unexpected,[]);
});

test('halt and suspension declarations on auction envelopes veto projected prices, no extra request',async()=>{
  for(const id of ['tencent','eastmoney'])for(const field of ['halt','suspended','tradable']){
    const body=id==='tencent'?JSON.parse(raw):structuredClone(emPacket);
    body.data[field]=field!=='tradable';
    const records=[];
    const result=await route({stage:'indicative',code},(...a)=>records.push(receipt(...a)),[id],{
      ...restrict,clock:()=>now,wire:async()=>({raw:Buffer.from(JSON.stringify(body))})});
    assert.equal(records.length,1);
    assert.equal(result,null);
  }
});

test('instant expiry uses original source time and the auction boundary, independent of later receipt',async()=>{
  const field={code,price:10,open:10,preClose:9,volume:100,amount:1000,quoteAt:cutoff,
    receivedAt:cutoff+1000,quoteSource:'eastmoney',canTrade:true,canNotify:true};
  const event={response:[field]};
  assert.equal(openingFields(event,cutoff+15000)[0].instantValidThrough,cutoff+15000);
  assert.deepEqual(openingFields(event,cutoff+15001),[]);
  assert.equal(event.baseOnly[0].instantValidThrough,cutoff+15000);
  const last=cutoff+299000;
  const late={response:[{...field,quoteAt:last,receivedAt:last+5}]};
  assert.equal(openingFields(late,last+25)[0].instantValidThrough,cutoff+299999);
  const r=await readIndicator({code,raw:[]},rejectCall,()=>now,async()=>primary,rejectCall);
  assert.equal(r.instantValidThrough,primary.bars[0].quoteAt+15000);
});

test('matched print timestamps are checked against the wire receipt even if the parser runs later',async()=>{
  const detail=Buffer.from('v_detail_data_sh600000=[0,"0/09:25:00/11.00/0.00/150/165000/B"];');
  const started=cutoff+300100,at=started+50,published=started+2000;
  for(const stamp of ['20261228093000','20261228093001']){
    const packet=JSON.parse(raw),series=packet.data.sh600000;
    Object.assign(series.qt.sh600000,{5:'11',30:stamp});
    series.data.data=['0930 11.00 150 165000'];
    const times=[started,at,published],records=[];
    const result=await route({stage:'matched-print',code},(...a)=>records.push(receipt(...a)),['tencent'],{
      wire:async url=>({raw:url.includes('appn=detail')?detail:Buffer.from(JSON.stringify(packet))}),
      clock:()=>times.shift()});
    assert.deepEqual(records.map(r=>r.receivedAt),[started,at]);
    if(stamp.endsWith('01'))assert.equal(result,null);
    else {
      assert.equal(result.receivedAt,at);
      assert.equal(result.knownAt,published);
      assert.equal(result.quoteAt,cutoff);
      assert.equal(result.within15s,false);
    }
  }
});

test('opening quote cannot relabel explicit shares, currency scales, or another Eastmoney market as native fields',async()=>{
  const field={f12:code,f13:1,f124:cutoff/1000,f2:10,f3:1,f17:10,f18:9.9,f5:100,f6:100000};
  const other={...field,f12:'000001',f13:0,eastmoneyMarketId:0};
  const native={volumeUnit:'lots',amountUnit:'CNY',eastmoneyMarketId:1};
  const rejected=[];
  for(const extra of [{},native,{...native,eastmoneyMarketId:'1'},{eastmoneyMarketId:0},{eastmoneyMarketId:'0'},
      {volumeUnit:'shares'},{amountUnit:'CNY10000'},{volumeUnit:'shares',amountUnit:'CNY10000'}]){
    const bytes=Buffer.from(JSON.stringify({rc:0,data:{diff:[{...field,...extra},other]}})),records=[];
    const rows=await route({stage:'opening-field'},(...args)=>records.push(receipt(...args)),['eastmoney'],
      {...restrict,clock:()=>cutoff+1000,wire:async()=>({raw:bytes})});
    assert.deepEqual(records,[receipt('eastmoney',bytes,cutoff+1000)]);
    assert.equal(rows.filter(r=>r.code===other.f12).length,1);
    const expected=!Object.keys(extra).length||extra.eastmoneyMarketId===1||extra.eastmoneyMarketId==='1';
    if(rows.some(r=>r.code===code)!==expected)rejected.push(extra);
  }
  assert.deepEqual(rejected,[]);
});

test('Eastmoney auction identity and date bind to requested issue before the minute is projected',async()=>{
  const invalid=[{symbol:'sh600001'},{exchange:'SZSE'},{eastmoneyMarketId:0},{tradeDate:'2026-12-25'},{day:'2026-12-25'}];
  const leaked=[];
  for(const level of ['packet','data'])for(const extra of [{},{exchange:'SH',symbol:code,tradeDate:day,day,eastmoneyMarketId:1},...invalid]){
    const packet=structuredClone(emPacket);
    Object.assign(level==='packet'?packet:packet.data,extra);
    const bytes=Buffer.from(JSON.stringify(packet)),records=[];
    const result=await route({stage:'indicative',code},(...a)=>records.push(receipt(...a)),['eastmoney'],
      {...restrict,clock:()=>now,wire:async()=>({raw:bytes})});
    assert.deepEqual(records,[receipt('eastmoney',bytes,now)]);
    if((result?.price??null)!==(invalid.includes(extra)?null:10.2))leaked.push({level,extra});
  }
  // The original quote contract also rejects two unequal explicit code/symbol values.
  const alias=structuredClone(emPacket);
  alias.data.symbol='600000.SSE';
  assert.equal(await route({stage:'indicative',code},()=>{},['eastmoney'],
    {...restrict,clock:()=>now,wire:async()=>({raw:Buffer.from(JSON.stringify(alias))})}),null);
  assert.deepEqual(leaked,[]);
});

test('a malformed first wire clock cannot be replaced by the minute receipt or later parsing time',async()=>{
  const detail=Buffer.from('v_detail_data_sh600000=[0,"0/09:25:00/11.00/0.00/150/165000/B"];');
  const started=cutoff+300100,at=started+50,published=started+2000;
  const packet=JSON.parse(raw),series=packet.data.sh600000;
  Object.assign(series.qt.sh600000,{5:'11',30:'20261228093000'});
  series.data.data=['0930 11.00 150 165000'];
  const unexpected=[];
  for(const stamp of [NaN,undefined,String(started),started+.5,at+1,cutoff,started,at]){
    const times=[stamp,at,published],records=[];
    const result=await route({stage:'matched-print',code},(...a)=>records.push(receipt(...a)),['tencent'],{
      wire:async url=>({raw:url.includes('appn=detail')?detail:Buffer.from(JSON.stringify(packet))}),
      clock:()=>times.shift()});
    assert.deepEqual(records.map(r=>r.receivedAt),[stamp,at]);
    if((result?.price??null)!==([started,at].includes(stamp)?11:null))unexpected.push(String(stamp));
  }
  assert.deepEqual(unexpected,[]);
});

test('Tencent auction rejects conflicting ownership, day and clock before projection on every path',async()=>{
  const {parseTxAuctionMinute}=require('../em');
  for(const field of [{symbol:'000001'},{exchange:'SZSE'},{tradeDate:'2026-12-25'},
      {day:'2026-12-25'},{knownAt:now+1},{sourceAt:now+1},{withdrawn:true},{quoteProvider:'eastmoney'}]){
    for(const pick of [p=>p,p=>p.data,p=>p.data.sh600000,p=>p.data.sh600000.qt,p=>p.data.sh600000.data]){
      const packet=JSON.parse(raw);
      Object.assign(pick(packet),field);
      const bytes=Buffer.from(JSON.stringify(packet)),records=[];
      const row=await route({stage:'indicative',code},(...a)=>records.push(receipt(...a)),['tencent'],
        {...restrict,clock:()=>now,wire:async()=>({raw:bytes})});
      assert.deepEqual(records,[receipt('tencent',bytes,now)]);
      assert.equal(row,null,JSON.stringify(field));
      assert.equal(parseTxAuctionMinute(packet,code,day,now),null);
    }
  }
  const good=JSON.parse(raw);
  Object.assign(good.data.sh600000,{code,exchange:'SH',tradeDate:day,knownAt:now});
  assert.equal(parseTxAuctionMinute(good,code,day,now).bars[0].price,10.1);
});

test('an outer read cannot repair evidence received before the actual minute or reference tick',async()=>{
  for(const provider of ['tencent','eastmoney']){
    const tick=now-5000;
    const firstReceipt=provider==='tencent'?tick+3000:tick;
    for(const patch of [{quoteAt:tick-86400000},{sourceAt:tick-1},{receivedAt:firstReceipt-1},
          {knownAt:firstReceipt-1},{quoteAt:tick,receivedAt:firstReceipt,knownAt:now}]){
      const packet=provider==='tencent'?JSON.parse(raw):structuredClone(emPacket);
      Object.assign(provider==='tencent'?packet.data.sh600000:packet.data,patch);
      const bytes=Buffer.from(JSON.stringify(packet)),records=[];
      const row=await route({stage:'indicative',code},(...r)=>records.push(receipt(...r)),[provider],
        {...restrict,clock:()=>now,wire:async()=>({raw:bytes})});
      assert.deepEqual(records,[receipt(provider,bytes,now)]);
      assert.equal(row?.quoteAt??null,patch.knownAt===now?tick:null);
    }
  }
});

test('an earlier envelope receipt cannot validate a source timestamp on a nested series',()=>{
  const {parseTxAuctionMinute}=require('../em');
  for(const sourceAt of [now-1500,now-1000,now-500]){
    const packet=JSON.parse(raw);
    packet.receivedAt=now-1000;
    packet.data.sh600000.data.sourceAt=sourceAt;
    const result=parseTxAuctionMinute(packet,code,day,now);
    assert.equal(result?.bars[0].quoteAt??null,sourceAt>packet.receivedAt?null:now-5000);
  }
});

test('a raw receipt must contain the actual security, source time and opening amounts before the projection',async()=>{
  const item={f12:'600000',f13:1,f2:10,f17:10,f18:9.9,f5:100,f6:100000,f124:cutoff/1000,f3:1};
  const parsed={code:item.f12,price:10,open:10,preClose:9.9,amount:100000,volume:100,
    priceBasis:'unadjusted',volumeUnit:'lots',amountUnit:'CNY',quoteSource:'eastmoney',eastmoneyMarketId:1,
    quoteAt:cutoff,receivedAt:cutoff+1000,canTrade:true,canNotify:true};
  const bytes=diff=>Buffer.from(JSON.stringify({rc:0,data:{diff}}));
  for(const [diff,receivedAt,pass] of [
    [[item],cutoff+950,true],
    [[item],cutoff-1,false],[[item],cutoff+1001,false],
    [[{...item,f12:'000001',f13:0}],cutoff+950,false],
    [[{...item,f124:item.f124-1}],cutoff+950,false],
    [[{...item,f6:100001}],cutoff+950,false],
    [[{...item,withdrawn:true}],cutoff+950,false],
    [[item,item],cutoff+950,false],
  ]){
    const event={stage:'opening-field',raw:[]};
    const out=await route(event,(...a)=>event.raw.push(receipt(...a)),['eastmoney','tencent'],{
      clock:()=>cutoff+2000,adapter:{fetchBatchSnapshot:async(_,options)=>{
       options.recordBytes('eastmoney',bytes(diff),receivedAt);
       return [parsed];
      }}});
    assert.deepEqual(event.raw,[receipt('eastmoney',bytes(diff),receivedAt)]);
    assert.equal(out.length,Number(pass));
    if(pass){
      assert.equal(out[0].receivedAt,receivedAt);
      assert.equal(out[0].wireSha256,event.raw[0].sha256);
      assert.equal(out[0].knownAt,cutoff+2000);
    }
  }
});
test('Tencent receipt must use this market and amount, even for a previously parsed valid row',async()=>{
  const row={code:'000001',price:10,open:10,preClose:9.9,amount:101000,volume:100,
    priceBasis:'unadjusted',volumeUnit:'lots',amountUnit:'CNY',quoteSource:'tencent',
    quoteAt:cutoff,receivedAt:cutoff+1000,canTrade:true,canNotify:true};
  const fields=Array(50).fill('0');
  Object.assign(fields,{2:row.code,3:'10',4:'9.9',5:'10',6:'100',30:'20261228092500',37:'10.1'});
  for(const [symbol,amount,at,pass] of [
    ['sz000001','10.1',row.receivedAt,true],
    ['sh000001','10.1',row.receivedAt,false],
    ['sz000001','10',row.receivedAt,false],
    ['sz000001','10.1',row.receivedAt-1,false]
  ]){
    fields[37]=amount;
    const raw=Buffer.from('v_'+symbol+'="'+fields.join('~')+'";');
    const event={stage:'opening-field',raw:[]};
    const out=await route(event,(...a)=>event.raw.push(receipt(...a)),['tencent'],{
      clock:()=>cutoff+2000,adapter:{fetchBatchSnapshotTx:async(_,options)=>{
       options.recordBytes('tencent',raw,at);return [row];
      }}});
    assert.equal(out.length,Number(pass));
    if(pass)assert.equal(out[0].wireSha256,event.raw[0].sha256);
  }
});
test('a valid-looking opening quote from another session cannot enter the selected archive',()=>{
  const stamp=cutoff-3*86400000;
  assert.deepEqual(openingFields({response:[{code,quoteSource:'eastmoney',price:10,open:10,preClose:9,
    volume:100,amount:1000,quoteAt:stamp,receivedAt:stamp+1000,canTrade:true,canNotify:true}]},stamp+1500),[]);
});
