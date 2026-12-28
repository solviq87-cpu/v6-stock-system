'use strict';
// Controlled close fixtures, no provider requests.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createMarketRecovery}=require('../src/research/market-recovery');
const {fetchCloseFlow}=require('../src/research/close-stock-details');
test('a revised CNY turnover invalidates only the small r0 that relied on it, even at the same closing price',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-ratio-revision-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const day='2026-12-18',now=Date.parse(day+'T16:00:00+08:00');
  const file=path.join(dir,'market.json');
  const rows=['600000','600001'].map(code=>({code,price:10,amount:1e8,breakHigh:true}));
  const initial={format:1,state:{history:[],sources:[],referenceDay:day,phase:'partial',
    lastAttemptIssue:'no-current-measurements',lastAttemptAt:now-1000,nextRetryAt:now+600000,
    closeWatch:{day,knownAt:now-1000,complete:true,items:rows}}};
  fs.writeFileSync(file,JSON.stringify(initial),{mode:0o600});
  const base={file,clock:()=>now,getDay:()=>day};
  const watch=createMarketRecovery({...base,readFlow:(code,date,opts)=>fetchCloseFlow(code,date,{
    ...opts,clock:()=>now,request:async url=>{
      if(!url.includes('sina.com'))throw Error('controlled primary unavailable');
      const data=[{daima:'sh'+code,opendate:day,trade:'10',r0_net:code==='600000'?'0.4':'0',r0_ratio:'0'}];
      return {raw:Buffer.from(JSON.stringify(data)),status:200};
    }
  })});
  await watch.tick();await new Promise(resolve=>setImmediate(resolve));
  const saved=JSON.parse(fs.readFileSync(file,'utf8')),items=saved.state.closeWatch.items;
  assert.deepEqual(items.map(r=>r.mainInflow),[0.4,0]);
  for(const row of items) row.amount=1e6;
  fs.writeFileSync(file,JSON.stringify(saved));
  const reloaded=createMarketRecovery(base).display().closeWatch.items;
  assert.equal(reloaded[0].mainInflow,undefined);
  assert.equal(reloaded[0].flowSource,undefined);
  assert.equal(reloaded[0].flowKnownAt,undefined);
  assert.equal(reloaded[0].flowBasisYuan,undefined);
  assert.equal(reloaded[0].breakHigh,true);
  assert.equal(reloaded[1].mainInflow,0);
});
