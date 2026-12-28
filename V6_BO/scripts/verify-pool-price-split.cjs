'use strict';
// Controlled scanner rows and clock only. Never use this as live market evidence.
const {createPublishedMarketFixture}=require('../tests/helpers/published-market-fixture');
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const pools=[['quant','quant-picks',8.25],['auction','auction-resonance',8.50],['intraday','intraday-strong',8.75]];
async function verify(){
 const f=await createPublishedMarketFixture({researchCards:true});
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  const base='http://127.0.0.1:'+f.port,views=[];
  for(const [role,width,key] of [['edit',1440,f.token],['edit',390,f.token],['view',390,f.viewerToken]]){
   const p=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block',isMobile:width===390,hasTouch:width===390});
   const faults=[],posts=[];
   p.on('pageerror',e=>faults.push(e.message));
   p.on('request',r=>{if(r.method()==='POST'&&pools.some(([,path])=>r.url().startsWith(base+'/api/'+path)))posts.push(new URL(r.url()).pathname);});
   p.setDefaultTimeout(12000);
   await p.clock.setFixedTime(f.now);
   await p.addInitScript(([k,r])=>{localStorage.setItem('qd_device',k);localStorage.setItem('qd_role',r);},[key,role]);
   await p.goto(base+(width===390?'/m':'/'),{waitUntil:'domcontentloaded'});
   await p.locator('[data-go=opp]:visible').first().click();
   for(const [i,[name,path,price]] of pools.entries()){
    async function read(method,action){
     const [res]=await Promise.all([p.waitForResponse(r=>r.url().startsWith(base+'/api/'+path+'?')&&r.request().method()===method),action()]);
     const data=await res.json(),row=data.items?.[0],q=row?.currentCardObservation?.quote;
     assert.equal(row?.price,price,JSON.stringify(data).slice(0,140));
     assert.equal(q?.price,14.56);
     assert.equal(q.code,row.code);
     assert.equal(q.canTrade,false);
     return q;
    }
    const q=await read('GET',()=>p.locator('#poolTabs [data-pool="'+(i+1)+'"]').click());
    const card=p.locator('#poolList .face-quote').first();
    await card.waitFor();
    assert.equal(await card.locator('.pr').innerText(),price.toFixed(2));
    const current=card.locator('[data-pool-observation]');
    await current.filter({hasText:/14\.56/}).waitFor();
    await p.clock.setFixedTime(q.quoteAt+15000);
    await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    assert.match(await current.innerText(),/14\.56/);
    await p.clock.setFixedTime(q.quoteAt+15001);
    await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    assert.match(await current.innerText(),/超过15秒/);
    assert.equal(await card.locator('.pr').innerText(),price.toFixed(2));
    await p.clock.setFixedTime(f.now);
    views.push({role,width,name,price,independent:q.price,visibleAtMs:15000,hiddenAtMs:15001});
   }
   assert.equal(posts.length,0);
   for(const [name,path,price] of pools){
    await p.goto(base+'/nova/index.html#/opportunities/'+name,{waitUntil:'domcontentloaded'});
    const card=p.locator('.fy-stock-card[data-code="600001"]').first();
    await card.waitFor();
    const run=p.getByRole('button',{name:'盘中重算本池'});
    if(role==='view')assert.equal(await run.count(),0);
    else{
     const [response]=await Promise.all([p.waitForResponse(r=>r.url().startsWith(base+'/api/'+path+'?')&&r.request().method()==='POST'),run.click()]);
     const row=(await response.json()).items[0];
     assert.equal(row.price,price);
     assert.equal(row.currentCardObservation.quote.price,14.56);
     await p.locator('[data-pool-receipt="'+name+'"]').filter({hasText:'主动重算'}).waitFor();
    }
    assert.match(await card.locator('[data-price-role=current]').innerText(),/14\.56/);
    assert.equal(Number(await card.locator('[data-price-role=record] strong').innerText()),price);
    views.find(x=>x.name===name&&x.width===width&&x.role===role).post=role==='edit';
   }
   assert.deepEqual(posts,role==='edit'?pools.map(([,path])=>'/api/'+path):[]);
   assert.deepEqual(faults,[]);
   await p.close();
  }
  console.log(JSON.stringify({synthetic:true,liveCertified:false,views},null,2));
 }finally{await browser?.close();await f.close();}
}
verify().catch(e=>{console.error(e);process.exitCode=1;});
