// Offline regression controls. No supplier access, orders or notifications.
import test from 'node:test';
import assert from 'node:assert/strict';
import {runCoreChain,coreChainSummary} from '../public/nova/muse-core-chain.mjs';
import {runRoutedCoreChain,gateMainForceResults,planParallelDispatch} from '../public/nova/muse-source-core-bridge.mjs';
import {createMarketSupply} from '../public/nova/muse-source-supply.mjs';
import {FIELD_SOURCE_REGISTRY} from '../public/nova/muse-source-field-router.mjs';
import {normalizeMainFlow,fromSinaFundFlow,aggregateMainFlow} from '../public/nova/muse-source-mainflow.mjs';
import {parseSinaFundFlow} from '../public/nova/muse-fund-flow.mjs';
import {MaterializedCache} from '../public/nova/muse-storage-snapshot.mjs';
const code='600000',market='sh',date='2026-12-18',now=Date.parse(date+'T10:00:00+08:00');
const input={code,market,targetDay:date,now};
const row={opendate:date,daima:'sh'+code,trade:'10.10',netamount:'3000000',ratioamount:'0.03',
  r0_net:'-2000000',r0_ratio:'-0.02',r0x_ratio:'73.2',turnover:'150'};
const payload=over=>JSON.stringify([{...row,...over}]);
const side=over=>async()=>({ok:true,text:async()=>payload(over)});
const parse=(over={},opts={})=>parseSinaFundFlow(payload(over),{code,expectedDate:date,...opts});
const args=(time='09:59:55',over={})=>({
  role:'edit',isTradingDay:true,minutes:600,decisionClock:()=>now,
  fetchImpl:async()=>({ok:true,status:200,arrayBuffer:async()=>new TextEncoder().encode(
    'var hq_str_sh600000="PF,10.00,9.90,10.10,10.20,9.80,10.09,10.10,123456,1234567.89,'+
    '0,'.repeat(20)+(over.opendate??date)+','+time+',00";').buffer}),fundFetchImpl:side(over)
});
const cap=FIELD_SOURCE_REGISTRY.find(s=>s.id==='sina').capabilities.mainForce;
const gate=(record,scenario='daily-postclose')=>gateMainForceResults(
  [{...cap,status:'ok',sourceId:'sina',record}],{code,date,now,scenario});

test('the original focus route shows the signed r0, total and date, never a made-up large tier or live timestamp',async()=>{
  const result=await runRoutedCoreChain({...input,scenario:'focus-5-10s',symbolCount:1,coreArgs:args()});
  const r=result.core,f=r.stages.market.detail.fundNative;
  assert.match(r.summary,/fundFlow:主力净-2000000元.*全部四档净3000000元/);
  assert.doesNotMatch(r.summary,/主力净3000000元|大单净\(派生\)|=超大\+大/);
  assert.equal(r.wired.filter(x=>x.startsWith('fundFlow:')).length,1);
  assert.ok(r.wired.some(x=>x.startsWith('fundFlow:主力净-2000000元')));
  for(const data of [r.fundFlow,f]){
    assert.equal(data.netAmountYuan,3000000);assert.equal(data.r0NetYuan,-2000000);
    assert.equal(data.r1NetYuan,null);assert.equal(data.remainingTiersNetYuan,5000000);
    assert.equal(data.raw.netamount,'3000000');assert.equal(data.mainField,'r0_net');
    assert.equal(data.closeConfirmed,false);assert.equal(data.sourceTime,null);
  }
  assert.equal(result.usableForDecision,false);
  assert.equal(r.verdict.status,'blocked');
  const direct=await runCoreChain({...input,...args()});
  assert.match(direct.summary,/主力净-2000000元/);
  assert.doesNotMatch(coreChainSummary({...direct,fundFlow:null}),/主力净3000000元/);
  assert.doesNotMatch(coreChainSummary({...direct,fundFlow:{...direct.fundFlow,code:'000001'}}),/主力净-?\d/);
  assert.doesNotMatch(coreChainSummary({...direct,fundFlow:{...direct.fundFlow,r0NetYuan:3000000}}),/主力净-?\d/);
});

test('old quote clock never upgrades a daily flow to a fresh signal',async()=>{
  const {core}=await runRoutedCoreChain({...input,scenario:'focus-5-10s',coreArgs:args('15:00:00',{opendate:'2026-12-17'})});
  assert.equal(core.status,'stale');
  assert.match(core.summary,/主力净-2000000元.*stale不进信号/);
  assert.doesNotMatch(core.summary,/主力净3000000元/);
  assert.equal(core.verdict.status,'blocked');
});

test('materialized cache and routed history use only r0, old aggregate under the historical key is isolated',async()=>{
  const cache=new MaterializedCache({maxEntries:16});
  cache.put('sina-mainflow-daily',date,{code,market},{mainNet:3000000},now,{trusted:true});
  let calls=0;
  const supply=createMarketSupply({now:()=>now+86400000,materializedCache:cache,
    fetchImpl:async()=>{calls++;return side()();}});
  const handler=supply.fetchersByField(input).mainForce.sina;
  const first=await handler(),second=await handler(),archive=await supply.mainForceSinaDaily(input);
  assert.equal(calls,1);assert.equal(second.cached,true);
  for(const live of [first,second]){
    assert.equal(live.mainField,'r0_net');
    assert.equal(live.mainNet,-2000000);assert.equal(live.netAmountYuan,3000000);
    assert.equal(live.mainRatio,-0.02);assert.equal(live.closeConfirmed,false);
    assert.equal(live.supply.asOf,null);
    const current=normalizeMainFlow(live);
    assert.equal(current.main.netYuan,-2000000);
    assert.equal(current.tiers.large.netYuan,null);
    assert.equal(current.checks.ratioDenominatorOk,null);
    assert.equal(current.denominator.source,'implied-single-unverified');
    for(const bad of [{mainNet:3000000},{mainNet:-1999999},{mainRatio:-0.019},{tiers:{}}]){
      assert.equal(normalizeMainFlow({...live,...bad}).usable,false);
      assert.notEqual(gate({...live,...bad}).verdict,'usable');
    }
    assert.notEqual(gate(live,'decision-15s').verdict,'usable');
    assert.notEqual(gate(live).verdict,'usable');
    assert.ok(gate(live).retainedNotForScenario.length);
  }
  assert.equal(archive.legacyOnly,true);
  assert.equal(archive.signalEligible,false);
  assert.equal(archive.netAmountYuan,3000000);
  assert.notEqual(gate(archive).verdict,'usable');
  assert.notEqual(gate(archive,'crosscheck').verdict,'usable');
});

test('historical adapters are ineligible for routing and aggregate statistics, even without a schema marker',()=>{
  const archived=fromSinaFundFlow(parse());
  const old={source:'sina',code,granularity:'daily',date,time:null,unit:'yuan',mainNet:3000000,
    mainRatio:0.03,tiers:{xlarge:{net:-2000000,ratio:-0.02}}};
  for(const raw of [archived,old]){
    assert.equal(normalizeMainFlow(raw).signalEligible,false);
    assert.notEqual(gate(raw).verdict,'usable');
    assert.notEqual(gate(raw,'crosscheck').verdict,'usable');
    assert.equal(aggregateMainFlow([raw],{date,granularity:'daily'}).groups.length,0);
  }
  for(const scenario of ['full-market-10m','focus-5-10s','decision-15s']){
    const plan=planParallelDispatch({scenario,symbolCount:1});
    assert.ok(!plan.dispatch.mainForce.some(r=>r.sourceId==='sina'));
  }
  assert.match(cap.definition,/r0/);assert.doesNotMatch(cap.definition,/\+大单/);
});

test('daily turnover is in basis points and a tiny nonzero r0 needs measured turnover for rounding',()=>{
  assert.equal(parse({turnover:'1485.52'}).turnoverPct,1485.52/100);
  assert.equal(parse({turnover:'100001'}).status,'invalid');
  for(const r0_net of ['0.4','-0.4']){
    const over={r0_net,r0_ratio:'0.00000000'};
    const x=parse(over,{expectedAmountYuan:1e8});
    assert.equal(x.status,'ok');assert.equal(x.r0NetYuan,Number(r0_net));
    assert.equal(x.r0Ratio,null);assert.equal(x.checks.r0RatioRounded,true);
    assert.equal(parse(over).status,'invalid');
  }
  assert.equal(parse({r0_net:'0.5',r0_ratio:'0'},{expectedAmountYuan:1e8}).status,'invalid');
  assert.equal(parse({r0_net:'0.4',r0_ratio:'0.000000000'},{expectedAmountYuan:1e8}).status,'invalid');
  assert.equal(parse({r0_net:'0',r0_ratio:'0'},{expectedAmountYuan:1e8}).r0Ratio,0);
});

test('a changed cache hit is revalidated before a historical reader or caller can reuse the entry',async()=>{
  let calls=0;
  const cache=new MaterializedCache({maxEntries:15}),stamp=now+86400000;
  const supply=createMarketSupply({now:()=>stamp,materializedCache:cache,
    fetchImpl:async()=>{calls++;return side()();}});
  const handler=supply.fetchersByField(input).mainForce.sina;
  const original=await handler();
  assert.equal(calls,1);
  const badRecord={...original,mainNet:3000000,mainRatio:0.03};
  cache.put('sina-mainflow-daily',date,{code,market,mainField:'r0_net'},badRecord,stamp,{trusted:true});
  const fixed=await handler();
  assert.equal(fixed.mainNet,-2000000);
  assert.equal(fixed.netAmountYuan,3000000);
  assert.equal(calls,2);
  assert.equal((await handler()).cached,true);assert.equal(calls,2);
  assert.notEqual(gate({...original,signalEligible:true,closeConfirmed:true}).verdict,'usable');
  assert.notEqual(gate({...original,signalEligible:true,closeConfirmed:true},'crosscheck').verdict,'usable');
});

test('Sina source and current display both reject an adverse, cross-stock or repriced original',async()=>{
  const r=await runCoreChain({...input,...args()});
  const f=r.fundFlow;
  for(const patch of [{code:'000001'},{symbol:'sz000001'},{daima:'sz000001'},{trade:'13.25'},
      {withdrawn:true},{retracted:true},{withdrawnAt:now},{evidenceStatus:'superseded'},
      {feedStatus:'withdrawn'},{status:'withdrawn'},{simulated:true},{sourceConflict:true}]){
    assert.equal(parse(patch,{expectedClose:10.1}).status,'invalid',JSON.stringify(patch));
    assert.doesNotMatch(coreChainSummary({...r,fundFlow:{...f,raw:{...f.raw,...patch}}}),/主力净-?\d/);
  }
  for(const patch of [{quote:{...r.quote,price:13.25}},{quote:{...r.quote,withdrawn:true}},
    {fundFlow:{...f,close:13.25}},{fundFlow:{...f,revoked:true}},
    {fundFlow:{...f,raw:{...f.raw,trade:'13.25'},close:13.25}}])
    assert.doesNotMatch(coreChainSummary({...r,...patch}),/主力净-?\d/);
  assert.equal(parse({code,symbol:'600000.SH',withdrawn:false},{expectedClose:10.1}).status,'ok');
});

test('withdrawal in a historical cache blocks reuse, including an unchanged supplier retry',async()=>{
  for(const layer of ['outer','supply','receipt','raw']){
    let calls=0;
    const cache=new MaterializedCache({maxEntries:16}),stamp=now+86400000;
    const supply=createMarketSupply({now:()=>stamp,materializedCache:cache,
      fetchImpl:async()=>{calls++;return side()();}});
    const read=supply.fetchersByField(input).mainForce.sina,entry=await read();
    const part={outer:entry,supply:entry.supply,receipt:entry.receipt,raw:entry.receipt.raw}[layer];
    part.withdrawn=true;
    assert.equal(cache.put('sina-mainflow-daily',date,{code,market,mainField:'r0_net'},entry,stamp).status,'ok');
    assert.equal(await read(),null,layer);
    assert.equal(await supply.mainForceSinaDaily(input),null,layer);
    assert.equal(calls,1);
  }
});

test('cache rejects changed original stock or closing price when a verified replacement is unavailable',async()=>{
  for(const alter of [x=>x.receipt.raw.daima='sz000001',x=>x.receipt.raw.trade='13.25',
    x=>x.receipt.close=13.25,x=>x.price=13.25]){
    let calls=0;
    const cache=new MaterializedCache({maxEntries:16}),stamp=now+86400000;
    const supply=createMarketSupply({now:()=>stamp,materializedCache:cache,
      fetchImpl:async()=>++calls===1?side()():{ok:false,status:503}});
    const read=supply.fetchersByField(input).mainForce.sina,entry=await read();
    alter(entry);
    assert.equal(cache.put('sina-mainflow-daily',date,{code,market,mainField:'r0_net'},entry,stamp).status,'ok');
    assert.equal(await read(),null);
    assert.equal(calls,2);
  }
});
