'use strict';
const {fixture,page,start,write,wait}=require('./app.cjs');
const assert=require('node:assert/strict');
(async()=>{
 const x=await fixture();let b;
 try{
  const patched=process.argv.includes('--patch');
  if(patched)require('node:child_process').execFileSync('patch',['--batch','--fuzz=0','-p2','-i',__dirname+'/auction-date.patch'],{cwd:x.tmp});
  b=await start('chromium');
  const a=await page(x,b,390,'dark'),{p}=a;
  const q=s=>p.locator(s).first();
  const out={reads:[],errors:a.errors,blocked:a.blocked};
  await x.publish();await a.open();
  if(!patched){await q('#searchBtn').tap();await q('#searchInput').fill('600000');
  await q('#searchResults [data-stock]').tap();await q('#kline [data-candle]').waitFor();}
  for(const id of ['C04','C18','C24','C33','C39','C40']){
   const pos=a.hits.length;
   await q('#bottomMore').tap();
   const g=q('#sideDrawer .dgroup:has([data-go=more])'),t=g.locator('.dgroup-head');
   if(await t.getAttribute('aria-expanded')!=='true')await t.tap();
   await g.locator('[data-go=more]').tap();await q('#cardIndex').waitFor();
   await q('[data-catalog='+id+']').tap();
   const card=q('#catalog-'+id);
   await card.waitFor();
   const read=q(id==='C04'?'#auctionReload':'[data-card-load='+id+']');
   let clicked=false;
   if(await read.isVisible()&&await read.isEnabled()){
    await read.tap();clicked=true;
    await p.waitForFunction(id=>!document.querySelector(id==='C04'?'#auctionReload':'[data-card-load='+id+']').disabled,id);
   }
   await wait(350);
   const text=await card.evaluate(el=>(el.closest('article,.card')||el).innerText.replace(/\s+/g,' ').slice(0,430));
   out.reads.push({id,clicked,text,requests:a.hits.slice(pos).map(h=>h.path)});
   write(patched?'timings/auction-date.json':'timings/readers.json',out);
   if(patched){
    assert(!/2026-12-11|2026-次日/.test(text));assert.match(text,/信号日收盘价/);break;
   }
   console.log(id,clicked,text.slice(0,88));
  }
  await a.close();assert.deepEqual(a.errors,[]);assert.deepEqual(a.blocked,[]);
 }finally{await b?.close();await x.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
