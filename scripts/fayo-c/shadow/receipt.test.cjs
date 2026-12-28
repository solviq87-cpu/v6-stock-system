'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=process.cwd();
const L=require(root+'/V6_BO/src/core/wb129-learning-ledger.cjs');
const V=require(root+'/V6_BO/src/core/taskbook-real-verification-runtime.cjs');
const ctx=L.loadContext(root);
const queue=L.frozenSignalQueue(ctx);
const [first,next]=ctx.days;
function changed(delta){
  const sample={...ctx,bySym:new Map(ctx.bySym)};
  const symbol=ctx.syms[0], bars=new Map(ctx.bySym.get(symbol));
  bars.set(next,{...bars.get(next),...delta});
  sample.bySym.set(symbol,bars);
  return sample;
}
function window(sample,day,n){
  const r=L.forwardForDay(sample,queue,day).records.find(s=>s.symbol===ctx.syms[0]&&s.signalDate===first);
  return r.windows.find(w=>w.tradingDays===n);
}
test('C23 STR08 target and intermediate receipts stay inside the declared vintage',()=>{
  assert.equal(window(ctx,next,1).status,'observed');
  const late=changed({receivedAt:next+'T16:00:00.001+08:00'});
  assert.equal(window(late,next,1).priceReturnPct,null);
  assert.equal(window(late,ctx.days[5],5).priceReturnPct,null);
  assert.deepEqual(L.frozenSignalQueue(late),queue);
  assert.equal(L.icSeries(late)[0].pairs,23);
  const exact=changed({observedAt:next+'T16:00:00+08:00',receivedAt:Date.parse(next+'T08:00:00Z')});
  assert.deepEqual(window(exact,next,1),window(ctx,next,1));
  assert.equal(L.icSeries(exact)[0].pairs,23);
});
test('STR08 FN093 archive may not contradict its final observation or security status',()=>{
  const row=ctx.bySym.get(ctx.syms[0]).get(next);
  for(const key of ['firstKnownAt','receivedAt','availableAt','recordedAt','retrievedAt','sourceTimestamp']){
    for(const t of [null,0,next+'T15:00:00',next+'T14:59:59+08:00',next+'T16:00:01+08:00']){
      assert.equal(V.replayBarUsable({...row,[key]:t},next),false,key+' '+t);
    }
    for(const t of [row.knownAt,Date.parse(row.knownAt)])assert.ok(V.replayBarUsable({...row,[key]:t},next));
  }
  for(const flags of [{suspended:null},{halt:null},{tradable:null},{corporateAction:null},{quoteWithdrawnAt:1}]){
    assert.equal(V.replayBarUsable({...row,...flags},next),false);
    assert.equal(window(changed(flags),next,1).priceReturnPct,null);
  }
});
test('C23 FN099 stock/batch withdrawal and displaced dates cannot be hidden by valid child bars',t=>{
  const temp=fs.mkdtempSync(path.join(root,'.c-input-'));
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
  const dir=path.join(temp,'docs/validation');
  fs.mkdirSync(dir,{recursive:true});
  for (const file of ['fayo-c22-six-strategy-backtest-20261220.json','fayo-wb128-real-verification-20261226.json'])
    fs.copyFileSync(path.join(root,'docs/validation',file),path.join(dir,file));
  const read=mutate=>{
    const raw=structuredClone(ctx.input);
    mutate(raw);
    fs.writeFileSync(path.join(dir,'fayo-wb122-real-market-input-20261225.json'),JSON.stringify(raw));
    return L.loadContext(temp);
  };
  assert.deepEqual(L.frozenSignalQueue(read(()=>{})),queue);
  for(const change of [x=>x.withdrawn=true,x=>x.splitDay++,x=>x.tradeDates.splice(x.splitDay+2,1),
    x=>x.stocks[0].sourceConflict=true,x=>x.stocks[0].code=x.stocks[1].symbol])
    assert.throws(()=>read(change),/学习历史/);
});
test('C23 declared first observation, revision and publication stay in the source vintage',()=>{
  const b=ctx.bySym.get(ctx.syms[0]).get(next);
  for(const key of ['firstObservedAt','publishedAt','quoteAt','revisedAt']){
    assert.equal(V.replayBarUsable({...b,[key]:b.knownAt},next),true,key);
    assert.equal(V.replayBarUsable({...b,[key]:next+'T16:00:00.001+08:00'},next),false,key);
    assert.equal(window(changed({[key]:next+'T16:00:00.001+08:00'}),next,1).priceReturnPct,null,key);
  }
});
