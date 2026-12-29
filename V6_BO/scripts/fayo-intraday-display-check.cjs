'use strict';
// Offline QA only. Explicit test transport, local isolated account, non-persistent
// market store and read-only pages. A session fixture is not a wire receipt.
// Usage: node scripts/fayo-intraday-display-check.cjs <new directory> chromium 390 [digest|nova]
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createPreviewFixture,sampleRow,at}=require('../tests/helpers/fayo-market-preview-fixture');
const [dest,engine='chromium',size='390',scenario='primary']=process.argv.slice(2);
const engines=require('playwright'),w=Number(size),mobile=w<1000,nova=scenario==='nova';
assert.ok(dest&&['chromium','webkit'].includes(engine)&&['digest','primary','nova'].includes(scenario));
assert.ok([375,390,402,430,1024,1280,1440].includes(w));
const out=path.resolve(dest),wall=()=>performance.timeOrigin+performance.now();
const result={engine,width:w,scenario,simulated:true,realProvider:false,personalDevice:false,errors:[],writes:[],external:[],
 method:'Recorded system elapsed time independent of the controlled Shanghai session. Source handoff -> shared cache callback -> actual quote DOM -> next animation frame.',
 reads:[],frames:[],shots:[]};
const round=n=>Math.round(n*100)/100;
const delay=t=>new Promise(resolve=>setTimeout(resolve,t));
fs.mkdirSync(out,{mode:0o700});
async function run(){
 const f=await createPreviewFixture(),origin='http://127.0.0.1:'+f.port;
 let browser,page,slow=false;
 try{
  browser=await engines[engine].launch({executablePath:engine==='chromium'?process.env.CHROMIUM_PATH||process.env.V6_UI_BROWSER:process.env.V6_UI_WEBKIT});
  result.browser=browser.version();
  page=await browser.newPage({viewport:{width:w,height:mobile?844:960},isMobile:mobile,hasTouch:mobile,
    timezoneId:'Asia/Shanghai',serviceWorkers:'block',reducedMotion:'reduce'});
  page.setDefaultTimeout(11000);
  page.on('pageerror',e=>result.errors.push(e.name+' '+e.message.slice(0,150)));
  page.on('response',r=>{
   const u=new URL(r.url());
   if(!u.pathname.startsWith('/api/'))return;
   result.reads.push({route:u.pathname,status:r.status(),elapsed:round(wall()-result.opened),
    ...(u.searchParams.has('codes')?{codes:u.searchParams.get('codes').split(',')}:{} )});
  });
  await page.route('**/*',async route=>{
   const r=route.request(),u=new URL(r.url());
   if(u.origin!==origin){result.external.push(u.origin);return route.abort();}
   if(r.method()!=='GET'){result.writes.push(r.method()+' '+u.pathname);return route.abort();}
   if(u.pathname==='/api/state'&&scenario==='digest')
    return route.fulfill({status:503,json:{ok:false,error:'local fixture failure'}});
   if(u.pathname==='/api/strategy/dashboard'&&!nova){
    result.slowCardStart=wall();
    await delay(3500);result.slowCardReleased=wall();
   }
   if(slow&&u.pathname===(scenario==='digest'?'/api/mobile-digest':'/api/state')){
    result.slowStateStart??=wall();
    await delay(1600);result.slowStateEnd??=wall();
   }
   await route.continue().catch(()=>{});
  });
  await page.addInitScript(({token,at,nova})=>{
   localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');
   const Real=Date;globalThis.sessionTime=at;
   globalThis.Date=class extends Real{
    constructor(...a){super(...(a.length?a:[globalThis.sessionTime]));}
    static now(){return globalThis.sessionTime;}
   };
   const observed=globalThis.paintSamples=[];
   const current=()=>performance.timeOrigin+performance.now();
   new MutationObserver(()=>{
    if(!document.body||document.body.classList.contains('booting'))return;
    const read=k=>document.getElementById(k)?.textContent;
    const note=document.querySelector('.fy-search-row [data-batch-code="600001"]');
    const value=nova?(note&&!note.hidden?note.textContent:''):(read('stockCode')==='600001'?read('stockPrice'):'');
    const progress=nova?'':read('marketProgress');
    if(!value&&!progress||observed.at(-1)?.value===value&&observed.at(-1)?.progress===progress)return;
    const entry={value,progress,dom:current()};observed.push(entry);
    requestAnimationFrame(()=>{entry.frame=current()});
   }).observe(document,{subtree:true,characterData:true,childList:true,attributes:true,attributeFilter:['class','hidden']});
  },{token:f.deviceToken,at,nova});
  result.opened=wall();
  await page.goto(origin+(nova?'/nova/index.html#/pulse/overview':mobile?'/m':'/'),{waitUntil:'domcontentloaded'});
  await page.waitForSelector(nova?'.fy-stock-search-entry':'body:not(.booting) #view-home');
  result.firstViewMs=round(wall()-result.opened);
  if(!nova){
   assert.ok(result.slowCardStart,'delayed card was actually requested');
   assert.equal(result.slowCardReleased,undefined,'homepage must not wait for slow optional card');
  }
  async function capture(tag){
   const state=await page.evaluate(()=>{
    const read=k=>document.getElementById(k)?.textContent;
    return {session:read('capMarketState'),progress:read('marketProgress'),code:read('stockCode'),price:read('stockPrice'),
     status:read('stockStamp'),detail:read('stockMeta'),search:document.querySelector('.fy-search-row')?.innerText||read('searchResults'),
     width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth+1};
   });
   result.shots.push({tag,...state});
   assert.equal(state.overflow,false);
   await page.screenshot({path:path.join(out,tag+'.png')});
   return state;
  }
  async function mark(tag,ack,match){
   await page.waitForFunction(({key,text})=>paintSamples.some(e=>e.frame&&e[key]?.includes(text)),match);
   const samples=await page.evaluate(()=>paintSamples);
   const frame=samples.find(e=>e.frame&&e[match.key]?.includes(match.text));
   assert.ok(frame&&frame.dom>=ack.receivedWallMs-1);
   result.frames.push({tag,callbackMs:round((ack.returnedAt-ack.invokedAt)/1000),receiptToDomMs:round(frame.dom-ack.receivedWallMs),
    callbackToFrameMs:round(frame.frame-ack.publishedWallMs),receiptToFrameMs:round(frame.frame-ack.receivedWallMs),
    changedDuringSlowState:!!(result.slowStateStart&&result.slowStateStart<=frame.frame&&(!result.slowStateEnd||result.slowStateEnd>frame.frame))});
  }
  await f.step({op:'begin'});
  const sent=wall();await delay(70);
  const first=await f.step({op:'batch',rows:[sampleRow('600000'),sampleRow('600001',at,36000,{price:13.99})]});
  result.simulatedSourceMs=round(first.receivedWallMs-sent);
  assert.equal(first.stockCount,0);assert.equal(first.focusCount,0);
  if(!nova){
   await mark('first-page',first,{key:'progress',text:'2 / 120'});
   const firstShot=await capture('partial');
   assert.match(firstShot.progress,/非入选数/);
   await page.evaluate(()=>{document.querySelector('[data-go="stock"]').click();document.getElementById('searchFold').open=true});
  }else await page.locator('.fy-stock-search-entry').first().click();
  const query=page.locator(nova?'.fy-search-input':'#searchInput');
  const search=wall();
  await query.fill('600001');
  await page.waitForFunction(nova=>[...document.querySelectorAll(nova?'.fy-search-row':'#searchResults [data-stock]')].some(r=>r.innerText.includes('13.99')),nova);
  result.searchMs=round(wall()-search);
  const listed=await capture('search');
  assert.match(listed.search,/基础价.*非即时/);
  if(!nova){
   const selection=wall();
   await page.locator('#searchResults [data-stock]').first().click();
   await page.waitForFunction(()=>document.querySelector('#stockCode').textContent==='600001'&&document.querySelector('#stockPrice').textContent==='13.99');
   result.selectionMs=round(wall()-selection);
   const s=await capture('base');
   assert.match(s.status,/基础价.*非即时/);
  }
  const advance=async t=>{f.setTime(t);await page.evaluate(t=>globalThis.sessionTime=t,t)};
  slow=true;await advance(at+5000);
  // A display-only event no longer triggers a whole state read. Exercise a
  // concurrent ordinary publication through the actual authorized stream.
  await f.step({op:'invalidate'});
  const deadline=wall()+5800;
  while(!result.slowStateStart&&wall()<deadline)await delay(10);
  assert.ok(result.slowStateStart,'an independent state read must actually be in flight');
  const update=await f.step({op:'batch',rows:[sampleRow('600001',at+5000,2000,{price:13.71})],meta:{page:2}});
  await mark('new-tick',update,{key:'value',text:'13.71'});
  assert.equal(result.frames.at(-1).changedDuringSlowState,true,'visible price must not queue behind a full read');
  const shown=await capture('fresh');
  assert.match(nova?shown.search:shown.status,/15 秒内.*仅观察/);
  if(!nova){
   assert.equal(shown.code,'600001');assert.equal(shown.price,'13.71');assert.doesNotMatch(shown.detail,/暂无同股即时报价/);
  }
  slow=false;
  await advance(at+7000);
  await f.step({op:'batch',rows:[sampleRow('600001',at+7000,12000,{price:9.22})],meta:{page:3}});
  await delay(315);
  const stale=await capture('out-of-order');
  assert.match(nova?stale.search:stale.price,/13\.71/);
  assert.doesNotMatch(nova?stale.search:stale.price,/9\.22/);
  await advance(at+19000);
  const later=await f.step({op:'batch',rows:[sampleRow('600002',at+19000,2000)],meta:{page:4}});
  assert.equal(later.stockCount,0);assert.equal(later.focusCount,0);
  await page.waitForFunction(nova=>/基础价.*非即时/.test(document.querySelector(nova?'.fy-search-row':'#stockStamp').innerText),nova);
  const expired=await capture('independent-expiry');
  assert.match(nova?expired.search:expired.price,/13\.71/);
  assert.equal(later.invocations,1);assert.equal(later.onDemand,0);
  assert.ok(result.reads.some(r=>r.codes?.includes('600001')));
  if(scenario==='digest')assert.ok(result.reads.some(r=>r.route==='/api/mobile-digest'&&r.status===200));
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.writes,[]);assert.deepEqual(result.external,[]);
  result.verified=true;
 }finally{
  if(page&&!result.verified){
   await page.screenshot({path:path.join(out,'failure.png'),timeout:3500}).catch(()=>{});
   result.lastSamples=await page.evaluate(()=>globalThis.paintSamples?.slice(-6)).catch(()=>[]);
  }
  await browser?.close();await f.close();
  fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600});
 }
 console.log(JSON.stringify({engine,w,scenario,firstView:result.firstViewMs,frames:result.frames,errors:result.errors}));
}
run().catch(error=>{console.error(error);process.exitCode=1;});
