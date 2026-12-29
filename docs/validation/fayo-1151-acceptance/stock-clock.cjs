'use strict';
const {fixture,start,page,write,wait}=require('./app.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),cp=require('node:child_process');
(async()=>{
 const x=await fixture({n:2});let b;
 const results=[];
 try{
  b=await start('chromium');
  for(const patched of [false,true]){
   if(patched)cp.execFileSync('patch',['--batch','-p2','-i',__dirname+'/stock-clock.patch'],{cwd:x.tmp});
   const a=await page(x,b,390,'light'),{p}=a;
   await x.publish();await a.open();
   await p.locator('#pauseBtn').evaluate(e=>e.click());
   const now=x.now();
   const stocks=x.stocks.map((s,i)=>({...s,price:10.4+i*.01,preClose:10,pct:4+i*.1,tradeDate:'2026-12-29',quoteSource:'tencent',priceBasis:'unadjusted',quoteAt:now-500-i*6000,receivedAt:now-100,volume:150,volumeUnit:'lots',amount:156000+150*i,amountUnit:'CNY',amountMethod:'reported',canTrade:false,canNotify:false}));
   await x.publish({extra:{stocks}});
   await p.evaluate(()=>{
    const id=s=>document.getElementById(s);
    window.switches=[];
    new MutationObserver(()=>{
     const now=performance.now(),code=id('stockCode').textContent,old=window.switches.at(-1);
     if(!old||old.code!==code){
      const item={code,start:now,price:id('stockPrice').textContent,source:id('stockMeta').textContent,atSwitch:id('stockStamp').textContent};
      window.switches.push(item);
      requestAnimationFrame(()=>{item.frame=id('stockStamp').textContent});
     }else if(!old.after&&old.atSwitch!==id('stockStamp').textContent){
      old.delay=Math.round(now-old.start);old.after=id('stockStamp').textContent;
     }
    }).observe(document.querySelector('#view-stock'),{childList:true,subtree:true,characterData:true});
   });
   for(const code of ['600000','600001','600000','600001']){
    await p.locator('#searchBtn').tap();await p.locator('#searchInput').fill(code);
    await p.locator('#searchResults [data-stock]').filter({hasText:code}).first().tap();
    await p.waitForFunction(c=>document.querySelector('#stockCode').textContent===c,code);await wait(420);
   }
   const rows=await p.evaluate(()=>window.switches.filter(x=>/^60000[01]$/.test(x.code)&&x.source.includes('来源时点')));
   for(const item of rows){
    const row=stocks.find(s=>s.code===item.code);
    item.expected=new Date(row.quoteAt+28800000).toISOString().slice(11,19);
    item.mismatch=!item.atSwitch.includes(item.expected);item.visibleMismatch=!item.frame?.includes(item.expected);
   }
   results.push({patched,rows,errors:a.errors,blocked:a.blocked});write('timings/stock-clock.json',results);
   console.log(patched,rows.map(v=>[v.code,v.expected,v.atSwitch,v.delay,v.visibleMismatch]));
   assert.deepEqual(a.errors,[]);assert.equal(rows.length,4);
   if(patched)assert(!rows.some(v=>v.mismatch));
   await a.close();
  }
 }finally{await b?.close();await x.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
