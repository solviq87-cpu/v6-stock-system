'use strict';
const {fixture,start,page,stats,write,wait}=require('./app.cjs');
const assert=require('node:assert/strict');
const engine=process.argv[2]||'chromium', width=+process.argv[3]||390;
const out='timings/journey-'+engine+'-'+width+'.json';
async function journey(a,x){
 const {p,mobile,hits,errors,blocked}=a;
 const q=s=>p.locator(s).first();
 const tap=async target=>mobile?await target.tap():await target.click();
 const nav=name=>tap(q((mobile?'.bottomnav':'.desk-nav')+' [data-go='+name+']'));
 const r={engine,width,hubs:[],cards:[],pools:[],stocks:[],charts:[],errors,blocked};
 const save=()=>write(out,r);
 await x.publish();
 r.boot=await a.open();
 await p.evaluate(()=>{
  for(const type of ['input','click'])addEventListener(type,e=>{if(e.isTrusted)window.touchStart=performance.now()},true)
 });
 async function end(){
  return p.evaluate(()=>new Promise(res=>requestAnimationFrame(()=>res(Math.round(performance.now()-window.touchStart)))));
 }
 async function directory(){
  if(mobile)await tap(q('#bottomMore'));
  const g=q((mobile?'#sideDrawer':'.desk-side')+' .dgroup:has([data-go=more])'),t=g.locator('.dgroup-head');
  if(await t.getAttribute('aria-expanded')!=='true')await tap(t);
  await tap(g.locator('[data-go=more]'));
  await q('#cardIndex').waitFor();
 }
 if(process.argv.includes('--resume')){
  const saved=require('./'+out);assert.equal(saved.cards.length,40);r.cards=saved.cards;r.hubs=saved.hubs;r.directoryErrors=saved.errors;r.directoryBlocked=saved.blocked;await nav('opp');
 }else{
 await directory();
 const hubs=await p.locator('#hubGrid .hub-card').evaluateAll(ns=>ns.map(e=>e.dataset.go));
 for(const hub of hubs){
  await tap(q('#hubGrid [data-go='+hub+']'));await q('#view-'+hub).waitFor();
  r.hubs.push({hub,elapsed:await end()});await directory();
 }
 const cards=await p.locator('#cardIndex [data-catalog]').evaluateAll(ns=>ns.map(e=>({id:e.dataset.catalog,view:e.dataset.go,name:e.closest('tr').children[1].textContent,anchor:e.dataset.anchor})));
 assert.equal(cards.length,40);
 for(const item of cards){
  const {id,view,anchor}=item,ix=hits.length;
  await tap(q('[data-catalog='+id+']'));
  const target=id==='C01'?'#refreshDrawer':id==='C05'?'#searchInput':anchor?'#'+anchor:'#view-'+view;
  await q(target).waitFor();
  item.elapsed=await end();
  if(['C17','C19','C23','C37','C38'].includes(id)){
   const read=q('[data-card-load='+id+']');
   if(await read.isVisible()&&await read.isEnabled()){
    await tap(read);
    await p.waitForFunction(id=>document.getElementById('cardData-'+id)?.innerText.trim()&&!document.querySelector('[data-card-load='+id+']').disabled,id);
    item.load=await end();
    item.text=(await q('#cardData-'+id).innerText()).replace(/\s+/g,' ').slice(0,175);
   }
  }
  item.dom=await q(target).evaluate(el=>{
   const box=el.closest('article,.card')||el;
   const clean=s=>s?.replace(/\s+/g,' ').slice(0,86);
   const stamp=clean(box.querySelector('.stamp')?.innerText);
   const buttons=[...box.querySelectorAll('button')].filter(b=>b.getClientRects().length).slice(0,5).map(b=>[clean(b.textContent),!b.disabled]);
   return {visible:!!el.getClientRects().length,stamp,buttons};
  });
  item.requests=hits.slice(ix).map(t=>t.path);
  if(id==='C01')await tap(q('#drawerClose'));
  r.cards.push(item);save();await directory();
 }
 console.log('catalog',engine,width,r.cards.length);
 await tap(q('#hubGrid [data-go=opp]'));
 }
 const all=await p.locator('#poolTabs [data-pool-key]').evaluateAll(ns=>ns.map(e=>e.dataset.poolKey));
 assert.equal(new Set(all).size,22);
 for(let cycle=0;cycle<3;cycle++){
  for(const key of all){
   const el=q('[data-pool-key='+key+']');
   if(!await el.isVisible())await tap(q('.pool-group:has([data-pool-key='+key+']) summary'));
   const pos=hits.length;
   await tap(el);
   await p.waitForFunction(k=>document.querySelector('[data-pool-key='+k+'].active')&&document.getElementById('poolStamp').textContent!=='读取中',key);
   const elapsed=await end();
   const info=await p.evaluate(()=>{
    const txt=s=>document.querySelector(s)?.innerText.replace(/\s+/g,' ').trim();
    return {ariaSelected:document.querySelector('[data-pool-key].active')?.getAttribute('aria-selected'),status:txt('#poolStamp'),text:txt('#poolList').slice(0,128),rows:document.querySelectorAll('#poolList [data-stock]').length};
   });
   r.pools.push({cycle,key,elapsed,...info,requests:hits.slice(pos).map(t=>t.path)});
   save();
  }
  console.log('pools',engine,width,cycle,r.pools.length);
 }
 await x.publish();
 for(let i=0;i<6;i++){
  const code='60000'+(i%3);
  await tap(q('#searchBtn'));
  const input=q('#searchInput');
  const start=hits.length;
  await input.fill(code);
  const found=p.locator('#searchResults [data-stock]').filter({hasText:code}).first();
  await found.waitFor();const search=await end();
  await tap(found);
  await p.waitForFunction(c=>document.querySelector('#stockCode').textContent===c&&document.querySelector('#view-stock.active'),code);
  const detail=await end();
  await p.waitForFunction(()=>!document.querySelector('#chartReadout').textContent.startsWith('正在读取')&&document.querySelector('#kMeta').textContent);
  const chart=await end();
  const facts=await p.evaluate(()=>Object.fromEntries(['stockCode','stockPrice','stockMeta','stockStamp','stockVolume','stockRiskLine'].map(k=>[k,document.getElementById(k).innerText.slice(0,160)])));
  r.stocks.push({code,search,detail,chart,facts,requests:hits.slice(start).map(t=>t.path)});save();
  if(i%2)continue;
  for(const key of ['week','month','5m','15m','30m','60m','day']){
   const prior=hits.length;
   await tap(q('#kTabs [data-k="'+key+'"]'));
   await p.waitForFunction(k=>document.querySelector('#kTabs .active')?.dataset.k===k&&!document.querySelector('#chartReadout').textContent.startsWith('正在读取')&&document.querySelector('#kMeta').textContent,key);
   const elapsed=await end();
   const shown=await p.evaluate(()=>{
    const text=document.querySelector('#kline text');
    return {candles:document.querySelectorAll('#kline [data-candle]').length,px:text?+(parseFloat(getComputedStyle(text).fontSize)*text.getScreenCTM().a).toFixed(2):null,
     kb:getComputedStyle(document.documentElement).getPropertyValue('--kb-inset').trim(),readout:document.querySelector('#chartReadout').innerText.slice(0,156)};
   });
   r.charts.push({code,key,elapsed,...shown,requests:hits.slice(prior).map(t=>t.path)});save();
  }
 }
 await tap(q('#stockBack'));r.returned=await p.locator('.view.active').first().getAttribute('id');
 r.longTasks=await p.evaluate(()=>window.longTasks);
 r.summary=Object.fromEntries(['pools','charts','cards','search','detail'].map(k=>[k,stats(r[k]?r[k].map(e=>e.elapsed):r.stocks.map(e=>e[k]))]));
 save();console.log('finished',engine,width,r.summary,errors,blocked);
 assert.deepEqual(blocked,[]);
}
(async()=>{const x=await fixture();let b;try{b=await start(engine);const a=await page(x,b,width,width<1024?'dark':'light');try{await journey(a,x)}finally{await a.close()}}finally{await b?.close();await x.close()}})().catch(e=>{console.error(e);process.exitCode=1});
