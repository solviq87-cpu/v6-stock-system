'use strict';
const {fixture,start,page,wait,stats,write,mono,root}=require('./app.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs');
const day='2026-12-29';
const f=fs.readFileSync(__dirname+'/../fayo-1151-evidence/c03-boundary/replay/readback.cjs','utf8');
const {scanCoverage,reconcileScanCoverage,buildScanEvidence,validateScanEvidence}=require(root+'/src/core/candidate-scan-coverage');
const changes=Function('scanCoverage','reconcileScanCoverage','buildScanEvidence','validateScanEvidence','assert','day',f.slice(f.indexOf('function changes('),f.indexOf('\n(async()=>'))+'\nreturn changes;')(scanCoverage,reconcileScanCoverage,buildScanEvidence,validateScanEvidence,assert,day);
const engine=process.argv[2]||'chromium';
(async()=>{
 const x=await fixture({focus:true,seed:false,n:0});let b;
 try{
  b=await start(engine);
  const a=await page(x,b,390,'light'),{p}=a;
  const initial=changes(1,x.now(),'600000');delete initial.idxRt;
  Object.assign(initial.candidatePool[0],{score:89,paths:['交易量确认'],pathWhy:['原始成交额充足']});
  await x.publish({extra:initial});
  await a.open();
  const panel=p.locator('#homeStockList');
  const original=(await panel.innerText()).replace(/\s+/g,' ').slice(0,220);
  console.log(original);
  assert.match(original,/600000/);
  await p.evaluate(()=>{
   const panel=document.querySelector('#homeStockList');
   window.quotes=[];
   new MutationObserver(()=>{
    const text=panel.innerText.replace(/\s+/g,' ').slice(0,240);
    if(text!==window.quotes.at(-1)?.text)requestAnimationFrame(()=>window.quotes.push({text,ms:performance.now()}));
   }).observe(panel,{childList:true,characterData:true,subtree:true});
  });
  const rows=[],report={engine,original,rows,errors:a.errors,blocked:a.blocked};
  const save=()=>write('timings/focus-'+engine+'.json',report);
  for(const [i,delay] of [500,4100,900,2400,3300,150,4300,800,2700,3700].entries()){
   await wait(delay);
   const t=x.now(),price=(1051+i)/100,expect=price.toFixed(2),pos=a.hits.length;
   const tick={...initial.stocks[0],price,pct:(51+i)/10,quoteAt:t-1000,receivedAt:t-100,volume:200,amount:Math.round(price*20000)};
   const ack=await x.publish({extra:{...initial,quotes:[tick]}});
   let error=null;
   try{await p.waitForFunction(v=>window.quotes.some(q=>q.text.includes(v)),expect,{timeout:11500})}catch(e){error=e.name}
   const ms=mono()-ack.at,age=x.now()-tick.quoteAt;
   const req=a.hits.slice(pos).find(e=>e.path==='/api/state');
   const detail=await p.evaluate(v=>{
    const q=window.quotes.find(q=>q.text.includes(v));
    const http=performance.getEntriesByType('resource').filter(e=>e.name.endsWith('/api/state')&&e.responseEnd<=q?.ms).at(-1);
    return {text:q?.text||document.querySelector('#homeStockList').innerText.slice(0,220),httpMs:http?Math.round(http.duration):null,renderMs:http?Math.round(q.ms-http.responseEnd):null};
   },expect);
   rows.push({expect,error,ms,age,delay,requestMs:req?req.t-ack.at:null,...detail});
   console.log(expect,error,ms,age,detail.text.slice(0,95));save();
   if(error)break;
  }
  report.elapsed=stats(rows.filter(r=>!r.error).map(r=>r.ms));
  save();await a.close();
  assert.equal(report.elapsed.n,10);assert.deepEqual(a.errors,[]);assert.deepEqual(a.blocked,[]);
 }finally{await b?.close();await x.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
