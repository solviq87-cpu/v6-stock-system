// Synthetic sign/scale controls. No provider access or trading.
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSinaFundFlow,fetchSinaFundFlow} from '../public/nova/muse-fund-flow.mjs';
import {normalizeMoneyFlowSnapshot,normalizeMoneyFlowDaily} from '../public/nova/muse-source-sina-extra.mjs';
import {fetchCloseFlow} from '../src/research/close-stock-details.js';

const code='600000', date='2026-12-18', now=Date.parse(date+'T16:00:00+08:00');
const row={opendate:date,daima:'sh'+code,trade:'10.10',netamount:'3000000',ratioamount:'0.03',
  r0_net:'-2000000',r0_ratio:'-0.02',r0x_ratio:'73.2',turnover:'150'};
const payload=over=>JSON.stringify([{...row,...over}]);
const parse=(over={},opts={})=>parseSinaFundFlow(payload(over),{code,expectedDate:date,...opts});
const fetchImpl=async()=>({ok:true,text:async()=>payload()});

test('invalid source identity and zero-total masking of bad r0 denominator are rejected',async()=>{
  assert.equal(parse({daima:'sz000001'}).status,'invalid');
  assert.equal(parse({netamount:'0',ratioamount:'0',r0_ratio:'-0.2'},{expectedAmountYuan:1e8}).status,'invalid');
  assert.equal(parse({netamount:'0',ratioamount:'0'},{expectedAmountYuan:1e8}).status,'ok');
  assert.equal(parse({r0_ratio:'0.02'}).status,'invalid');
  let calls=0;
  const request=async()=>{calls++;return fetchImpl();};
  assert.equal((await fetchSinaFundFlow('sz600000',{code,expectedDate:date,fetchImpl:request})).status,'invalid');
  assert.equal(calls,0);
});

test('four-tier balance uses all tiers and compass units never become a percentage',()=>{
  const input={netamount:'10',r0_in:'3',r0_out:'1',r1_in:'8',r1_out:'2',r2_in:'4',r2_out:'1',
    r3_in:'2',r3_out:'3',r0x_ratio:'73.2'};
  const snap=normalizeMoneyFlowSnapshot(input);
  assert.equal(snap.netCheckOk,true);
  assert.equal(snap.tierNetYuan.r3,-1);
  assert.equal(snap.mainRatioPct,null);
  assert.equal(normalizeMoneyFlowSnapshot({...input,r3_in:undefined}).netCheckOk,null);
  const [daily]=normalizeMoneyFlowDaily([row]);
  assert.equal(daily.mainRatioPct,-2);
  assert.equal(daily.compassDegrees,73.2);
  assert.equal(daily.turnoverPct,1.5);
});

test('closing fallback preserves r0, rejects inconsistent signed ratios and keeps missing-ratio compatibility',async()=>{
  const close=over=>fetchCloseFlow(code,date,{clock:()=>now,expectedClose:10.1,request:async url=>{
    if(!url.includes('sina.com')) throw Error('controlled primary unavailable');
    return {raw:Buffer.from(payload(over)),status:200};
  }});
  for (const r0_ratio of ['-0.02',undefined]) assert.equal((await close({r0_ratio}))?.mainInflow,-2000000);
  for (const r0_ratio of ['0.02','-2','invalid']) assert.equal(await close({r0_ratio}),null);
});

test('nonzero small r0 with a reported zero ratio needs a corroborating CNY turnover and must not become zero main flow',async()=>{
  const backend=(over,amount)=>fetchCloseFlow(code,date,{clock:()=>now,expectedClose:10.1,
    expectedAmountYuan:amount,request:async url=>{
      if(!url.includes('sina.com'))throw Error('controlled primary unavailable');
      return {raw:Buffer.from(payload(over)),status:200};
    }});
  for (const r0_net of ['0.4','-0.4']) {
    const over={r0_net,r0_ratio:'0.00000000'};
    assert.equal((await backend(over,1e8))?.mainInflow,Number(r0_net));
    assert.equal(await backend(over,undefined),null);
  }
  for (const [r0_net,r0_ratio] of [['0','0.02'],['0.5','0'],['-0.51','0'],['2400000','0'],['0.4','0.000000000']]){
    const over={r0_net,r0_ratio};
    assert.equal(await backend(over,1e8),null);
  }
  const plain={r0_net:'0',r0_ratio:'0'};
  assert.equal((await backend(plain,1e8))?.mainInflow,0);
});

test('the closing watch passes CNY amount to the fallback and retains a rounded ratio across a reload',async t=>{
  const {createMarketRecovery}=await import('../src/research/market-recovery.js');
  const fs=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const path=await import('node:path');
  const dir=fs.mkdtempSync(path.join(tmpdir(),'fayo-flow-measure-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'market.json');
  const base={file,clock:()=>now,getDay:()=>date};
  const seed={format:1,state:{history:[],sources:[],referenceDay:date,phase:'partial',
    lastAttemptIssue:'no-current-measurements',lastAttemptAt:now-1000,nextRetryAt:now+600000,
    closeWatch:{day:date,knownAt:now-1000,complete:true,items:[{code,price:10.1,amount:1e8}]}}};
  fs.writeFileSync(file,JSON.stringify(seed),{mode:0o600});
  let passed;
  const watch=createMarketRecovery({...base,readFlow:(symbol,day,opts)=>{
    passed=opts;
    return fetchCloseFlow(symbol,day,{...opts,clock:()=>now,request:async url=>{
      if(!url.includes('sina.com'))throw Error('controlled primary unavailable');
      return {raw:Buffer.from(payload({r0_net:'0.4',r0_ratio:'0'})),status:200};
    }});
  }});
  await watch.tick();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(passed?.expectedAmountYuan,1e8);
  assert.equal(watch.display().closeWatch.items[0].mainInflow,0.4);
  assert.equal(createMarketRecovery(base).display().closeWatch.items[0].mainInflow,0.4);
});
