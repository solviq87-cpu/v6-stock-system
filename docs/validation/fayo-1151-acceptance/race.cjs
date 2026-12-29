'use strict';
const {fixture,start,page,wait,write}=require('./app.cjs');
const assert=require('node:assert/strict');
const engine=process.argv[2]||'chromium',out='timings/race-'+engine+'.json';
(async()=>{
 const x=await fixture();let b,release;
 const report={engine,tests:[]};
 const save=(name,detail)=>{report.tests.push({name,...detail});write(out,report);console.log(name,JSON.stringify(detail).slice(0,190))};
 try{
  b=await start(engine);
  let gate=null,fail=null;
  const hold=match=>{
   let begin,finish;
   const hit=new Promise(r=>begin=r),blocked=new Promise(r=>release=r),released=new Promise(r=>finish=r);
   gate={match,begin,blocked,finish};
   return {hit:()=>Promise.race([hit,wait(6500).then(()=>{throw Error('missing gated request')})]),end:async()=>{release();await released;await wait(400)}};
  };
  const a=await page(x,b,390,'light',{intercept:async(r,u)=>{
   if(gate?.match(u)){
    const old=gate;gate=null;
    const reply=await r.fetch();old.begin();await old.blocked;
    await r.fulfill({response:reply}).catch(()=>{});old.finish();return true;
   }
   if(fail&&['/api/state','/api/mobile-digest'].includes(u.pathname)){
    if(fail==='offline')await r.abort('internetdisconnected');
    else await r.fulfill({status:fail,json:{error:'隔离读取失败'}});
    return true;
   }
   return false;
  }});
  const {p}=a,q=s=>p.locator(s).first(),tap=s=>q(s).tap();
  await x.publish();
  await a.open();
  const search=async code=>{
   if(!await q('#searchInput').isVisible())await tap('#searchBtn');
   await q('#searchInput').fill(code);
   await p.locator('#searchResults [data-stock]').filter({hasText:code}).first().tap()
  };
  const selected=code=>p.waitForFunction(c=>document.querySelector('#stockCode').textContent===c&&document.querySelector('#kline [data-candle]'),code);
  const shown=()=>p.evaluate(()=>{
   const text=id=>document.getElementById(id).textContent.trim().slice(0,99);
   return {view:document.querySelector('.view.active').id,code:text('stockCode'),price:text('stockPrice'),stamp:text('stockStamp'),chart:text('chartReadout'),period:document.querySelector('#kTabs .active').dataset.k};
  });
  const pending=hold(u=>u.pathname==='/api/analyze'&&u.searchParams.get('code')==='600000');
  await search('600000');await pending.hit();
  await search('600001');await selected('600001');
  const first=await shown();await pending.end();
  save('slow-A-after-B',{first,after:await shown()});
  const k=hold(u=>u.pathname==='/api/kline'&&u.searchParams.get('period')==='minute');
  await tap('[data-k="5m"]');await k.hit();
  await tap('[data-k="month"]');
  await p.waitForFunction(()=>document.querySelector('#chartReadout').textContent.includes('月K'));
  await k.end();save('slow-minute-after-month',await shown());
  const stock=hold(u=>u.pathname==='/api/analyze');
  await search('600002');await stock.hit();
  await tap('.bottomnav [data-go=home]');await q('#view-home').waitFor();
  await stock.end();save('left-stock-before-response',await shown());
  // Use original button handlers without waiting for the drawer animation.
  await q('#pauseBtn').evaluate(e=>e.click());
  const read=async()=>{
   await p.waitForFunction(()=>!document.querySelector('#refreshNow').disabled);
   const next=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/state',{timeout:3500}).catch(()=>null);
   await q('#refreshNow').evaluate(e=>{e.click();e.click();e.click()});
   const response=await next;await wait(450);return response?.status()??null
  };
  const home=()=>p.evaluate(()=>({price:document.querySelector('#indexRow .vl')?.innerText,stamp:document.querySelector('#pulseStamp').innerText,
   status:document.querySelector('#keySub').textContent.slice(0,148),banner:document.querySelector('#degradeNote.show')?.innerText.slice(0,95)}));
  for(const [i,scenario] of [null,429,503,'offline',null].entries()){
   fail=scenario;const pos=a.hits.length;
   if(!fail)await x.publish({base:3400+i});
   const status=await read();save(['ready','rate-limit','unavailable','disconnected','recovery'][i],{status,requests:a.hits.slice(pos).map(h=>h.path),shown:await home()})
  }
  const arrival=hold(u=>u.pathname==='/api/state');
  await x.publish({base:3450});const slow=read();await arrival.hit();
  await x.publish({base:3451});
  await arrival.end();await slow;const late=await home();
  await read();save('next-read-after-inflight',{late,next:await home()});
  report.blocked=a.blocked;report.errors=a.errors;write(out,report);
  assert.deepEqual(a.blocked,[]);assert.deepEqual(a.errors,[]);
  await a.close();
 }finally{release?.();await b?.close();await x.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
