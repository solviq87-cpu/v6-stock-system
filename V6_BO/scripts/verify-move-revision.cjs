'use strict';
// Replay a retained closing quote and THS history on an isolated HTTP server.
// In the temporary server publish the GET scan into S.abMove as the timer would.
// Advance only the eviction cutoff and replay clock, never the provider clocks.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const hash=bytes=>require('node:crypto').createHash('sha256').update(bytes).digest('hex');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const [marketFile,historyFile,out]=process.argv.slice(2);
const market=fs.readFileSync(marketFile),bars=fs.readFileSync(historyFile);
const history=JSON.parse(bars),quote=JSON.parse(market).snapshot.stocks.find(s=>s.code===history.code);
assert.equal(quote.tradeDate,history.rows.at(-1).date);
assert.equal(quote.price,history.rows.at(-1).close);
assert.equal(quote.canTrade,false);
const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
const gate="if (p === '/api/abnormal-move') {";
const serverSource=fs.readFileSync(require.resolve('../server.js'),'utf8')
 .replace('async function klineRows(code) {','async function klineRows(code) { fs.appendFileSync(path.join(__dirname,"bar-reads"),code);')
 .replace(".then(d=>json(res,d),()=>json(res,{ok:false,status:'error',count:null,total:null,items:[],note:'异动扫描未完成，命中数未知'}));",
          '.then(d=>{S.abMove=d; json(res,d);});')
 .replace(anchor,anchor+`
    S.stocks=[${JSON.stringify(quote)}];
    S.stocksAt=S.stocks[0].receivedAt;
    S.stocksVersion='${hash(market)}';
    const retained=${JSON.stringify(history)};
    klineSet(retained.code,retained);
 `).replace(gate,gate+`
    const flag=path.join(__dirname,'replay-step');
    if(fs.existsSync(flag)){
      const step=fs.readFileSync(flag,'utf8');
      fs.unlinkSync(flag);
      if(step==='evict')sweepKlineMemory(Date.now()+KLINE_MEM_TTL+1);
      if(step==='restore')klineSet(retained.code,retained);
    }
 `);
(async()=>{
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'move-replay-'));
 let f,browser;
 try{
  const clockFile=path.join(dir,'clock');
  fs.writeFileSync(clockFile,String(Math.max(quote.receivedAt,history.receivedAt)));
  f=await createFixture({serverSource,count:0,clockFile});
  const reads=[],screens=[];
  browser=await require('playwright').chromium.launch({executablePath:require('node:child_process').execFileSync('which',['chromium'],{encoding:'utf8'}).trim()});
  const read=async step=>{
   if(step==='restore')fs.writeFileSync(clockFile,String(history.receivedAt+10000));
   if(step&&step!=='fresh')fs.writeFileSync(path.join(f.tmp,'replay-step'),step);
   const {body}=await f.request('/api/abnormal-move');
   if(step!=='fresh')reads.push(fs.readFileSync(path.join(f.tmp,'bar-reads'),'utf8').length/6);
   if(step){
    const state=(await f.request('/api/state')).body;
    assert.ok(state.marketFrozen&&state.isSnapshot);
    const snapshot=state.abMove;
    assert.equal(snapshot.barsVersion,step==='fresh'?1:2);
    assert.equal(snapshot.stockSnapshotVersion,body.stockSnapshotVersion);
    const width=step==='evict'?390:1440;
    const page=await browser.newPage({viewport:{width,height:960},serviceWorkers:'block',hasTouch:width===390});
    await page.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},f.deviceToken||f.token);
    await page.goto('http://127.0.0.1:'+f.port+'/nova/index.html#/opportunities/movement',{waitUntil:'domcontentloaded'});
    const panel=page.locator('[data-move-record]').first();
    await panel.waitFor({state:'attached',timeout:8000});
    if(!await panel.evaluate(e=>e.open))await panel.locator('summary').click();
    const text=await panel.innerText();
    assert.ok(text.includes(step==='fresh'?'原命中 0 只':'命中数未判定')&&text.includes('缺日线 '+snapshot.scanCoverage.missingHistory+' 只'),text);
    screens.push({step,width,text,frozen:true,displayVersion:snapshot.barsVersion});
    await page.close();
   }
   const {asOf,status,barsVersion,scanCoverage:c,stockSnapshotVersion,total}=body;
   assert.equal(stockSnapshotVersion,hash(market),JSON.stringify(body).slice(0,360));
   return {asOf,status,barsVersion,evaluated:c.evaluated,missing:c.missingHistory,byLayer:c.evaluatedByLayer,total};
  };
  const before=await read(),repeat=await read(),evicted=await read('evict'),recovered=await read('restore');
  assert.deepEqual(reads,[1,1,2,3]);
  assert.deepEqual(repeat,before);
  assert.equal(before.byLayer.memory,1);
  assert.equal(evicted.evaluated,0);
  assert.equal(evicted.total,null);
  assert.equal(evicted.missing,1);
  assert.ok(before.barsVersion<evicted.barsVersion&&evicted.barsVersion<recovered.barsVersion);
  assert.deepEqual({...recovered,asOf:before.asOf,barsVersion:before.barsVersion},before);
  await f.close();
  f=await createFixture({serverSource,count:0,clockFile});
  const fresh=await read('fresh');
  assert.deepEqual(fresh,{...recovered,barsVersion:1});
  fs.writeFileSync(out,JSON.stringify({scope:'isolated historical HTTP, controlled memory eviction, no live signal',
    reads,screens,fresh,code:quote.code,marketHash:hash(market),historyHash:hash(bars),before,repeat,evicted,recovered},null,2)+'\n',{flag:'wx'});
 }finally{await browser?.close();await f?.close();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
