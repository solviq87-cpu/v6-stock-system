'use strict';
// Temporary first setup + two independent browser contexts. Never issue any real message,
// use an existing operator path, generate an OTP, select an old reading identity or save a
// browser state. Only synthetic secrets exist in memory for the duration of this process.
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const {createFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
const {chromium}=require('playwright');
const SHA=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const e={sha:process.env.AUDIT_SHA,startedAt:new Date().toISOString(),node:process.version,
 scope:'Synthetic first setup, native session and one administrator on two local isolated Chromium profiles. SITE01 REPORT08 SYS47 network recovery on local HTTP and visible geometry only. No old viewer actions, real account, OTP request, hook, public delivery, external transport, installation or release. Synthetic paper digests and measurements only.',
 sources:Object.fromEntries(['server.js','public/nova/tianshu.html','public/nova/app.js','public/nova/client.js','public/nova/tianshu-session.mjs','tests/helpers/v6-studio-fixture.js'].map(f=>[f,SHA(f)])),
 setup:0,unlocks:0,deniedWrites:0,legacyListCallsBlocked:0,externalBlocked:0,privateProbeRequests:0,forgotRequests:0,accountsWritten:0,
 sessions:[],phase:'start'};
function check(cond,label){if(!cond)throw Object.assign(new Error(),{label})}
async function menu(p,k){
 const mobileAsset=p.locator('.bottomnav [data-go=assets]');
 if(k==='assets'&&await mobileAsset.isVisible()){await mobileAsset.click();await p.locator('#view-assets').waitFor();return}
 let side=p.locator('.desk-side');
 if(!await side.isVisible()){await p.locator('#menuBtn').click();side=p.locator('#sideDrawer');await side.waitFor();}
 const item=side.locator('[data-go='+k+']').first(),heading=side.locator('.dgroup').filter({has:p.locator('[data-go='+k+']')}).first().locator('.dgroup-head');
 if((await heading.count())&&await heading.getAttribute('aria-expanded')!=='true')await heading.click();
 await item.click();await p.locator('#view-'+k).waitFor();
}

let initialBooks;
const observedDiffs=new Set();
function compare(a,b,prefix){
 if(a===b)return;
 if(a&&b&&typeof a==='object'&&typeof b==='object'){
  for(const k of new Set([...Object.keys(a),...Object.keys(b)]))compare(a[k],b[k],prefix+'.'+k)
 }else observedDiffs.add(prefix);
}
async function account(p){
 const books=await p.evaluate(async()=>{
 const {createClient}=await import('/nova/client.js'),client=createClient();
 const a=await client.api('/api/lock/status'),c=await client.api('/api/paper');
 return {owner:['owner','edit'].includes(a?.role),paper:c?.paper};
 });
 const c={ok:true,paper:books.paper},keys=['pre','pool'];
 const batch=keys.map(k=>c.paper?.[k]);
 if(!initialBooks)initialBooks=batch;
 compare(initialBooks,batch,'books');
 const accountFields=['accountId','initial','cash','tradesTotal','equity','marketValue'];
 const valid=batch.every((r,i)=>r?.accountId===keys[i]&&accountFields.slice(1).every(k=>Number.isFinite(r[k])));
 const fixed=batch.map(r=>accountFields.map(k=>r?.[k]));
 return {owner:books.owner,twoBooks:batch.every(Boolean),accountFieldsValid:valid,
         digest:crypto.createHash('sha256').update(JSON.stringify(fixed)).digest('hex')};
}
async function layout(p){
 await p.evaluate(()=>document.fonts.ready.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))));
 return p.evaluate(()=>{
  const d=document,c=d.getElementById('refreshCapsule'),b=d.querySelector('.bottomnav'),r=c.getBoundingClientRect(),z=b.getBoundingClientRect();
  const bb=[...b.querySelectorAll('button')].map(x=>x.getBoundingClientRect()).filter(x=>x.width);
  const parts=['capMarketState','capState'].map(id=>{const e=d.getElementById(id),a=e.getBoundingClientRect();return {id,width:a.width,
   hiddenLeft:Math.round(Math.max(0,r.left-a.left)),hiddenRight:Math.round(Math.max(0,a.right-r.right))}});
  return {online:navigator.onLine,viewport:[innerWidth,innerHeight],pageOverflow:d.documentElement.scrollWidth-innerWidth,
   capsule:{width:r.width,client:c.clientWidth,scroll:c.scrollWidth,overflow:getComputedStyle(c).overflowX,parts},
   bottom:{visible:z.width>0,buttons:bb.length,padding:getComputedStyle(b).paddingBottom,allWithinViewport:bb.length?bb.every(x=>x.left>=0&&x.right<=innerWidth&&x.top>=0&&x.bottom<=innerHeight):null,
   uncovered:bb.length?bb.every(x=>d.elementFromPoint((x.left+x.right)/2,(x.top+x.bottom)/2)?.closest('.bottomnav button')):null}};
 });
}
(async()=>{
 let f,b;
 try{
  check(/^[0-9a-f]{40}$/.test(e.sha),'source-required');
  check(!Object.keys(process.env).some(k=>/TOKEN|PASSWORD|WEBHOOK|SECRET|FEISHU|QD_|V6_/.test(k)),'empty-environment-required');
  e.phase='ephemeral-fixture';
  f=await createFixture({bootstrap:true,count:2,extraGuard:"require('node:net').Socket.prototype.connect=function(){throw Error('offline')}"});
  const base='http://127.0.0.1:'+f.port,entry=base+'/nova/index.html?fayoReturn=tianshu';
  b=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||'/usr/bin/chromium',args:['--disable-background-networking','--disable-sync']});
  e.browser=b.version();
  const pass=crypto.randomBytes(23).toString('base64url');
  async function open(width,first){
   e.phase='gate-'+width;
   const s={width,firstSetup:first,pageErrors:0};e.sessions.push(s);
   const ctx=await b.newContext({serviceWorkers:'block',viewport:{width,height:width===390?844:900},isMobile:width===390,hasTouch:width===390});
   const p=await ctx.newPage();p.setDefaultTimeout(10000);
   p.on('pageerror',()=>s.pageErrors++);
   await ctx.route('**/*',async r=>{
     const req=r.request(),url=new URL(req.url());
     if(url.origin!==base){e.externalBlocked++;return r.abort()}
     if(url.pathname==='/api/test-push'){e.privateProbeRequests++;return r.abort()}
     if(url.pathname==='/api/lock/forgot'){e.forgotRequests++;return r.abort()}
     if(req.method()==='GET')return r.continue();
     if(req.method()==='POST'&&url.pathname==='/api/lock/setup'&&first&&e.setup===0){e.setup++;return r.continue()}
     if(req.method()==='POST'&&url.pathname==='/api/lock/unlock'&&!first&&e.unlocks<1){e.unlocks++;return r.continue()}
     if(url.pathname==='/api/lock/pending-list'){e.legacyListCallsBlocked++;return r.abort()}
     e.deniedWrites++;
     return r.abort();
   });
   await p.goto(entry,{waitUntil:'domcontentloaded'});
   const input=p.locator('input[name=password]');await input.waitFor();
   e.phase='login-'+width;
   await input.fill(pass);
   if(first)await p.locator('form input[type=password][autocomplete=off]').fill(f.setupToken);
   await p.locator('form button[type=submit]').first().click();
   await p.waitForURL('**/nova/tianshu.html?live=1',{timeout:15000});
   await p.locator('body:not(.booting)').waitFor({timeout:26000});
   s.nativeLanding=true;

   e.phase='geometry-'+width;
   await p.locator('#identityName').filter({hasText:'当前会话'}).waitFor();
   s.initial=await layout(p);s.before=await account(p);
   await menu(p,'account');
   const renew=async()=>{const response=p.waitForResponse(x=>new URL(x.url()).pathname==='/api/lock/status');
    await p.locator('#sessionReload').click();return (await response).status()};
   s.refresh=await renew();
   e.phase='offline-'+width;
   await ctx.setOffline(true);await p.waitForFunction(()=>!navigator.onLine);
   const unavailable=p.waitForEvent('requestfailed',{predicate:x=>new URL(x.url()).pathname==='/api/lock/status'});
   await p.locator('#sessionReload').click();s.failedOffline=!!(await unavailable);
   s.offline=await layout(p);
   e.phase='reconnect-'+width;
   await ctx.setOffline(false);await p.waitForFunction(()=>navigator.onLine);
   s.reconnectedRefresh=await renew();s.after=await account(p);
   await p.reload({waitUntil:'domcontentloaded'});await p.locator('body:not(.booting)').waitFor({timeout:26000});
   await p.locator('#identityName').filter({hasText:'当前会话'}).waitFor();
   s.reloaded=await account(p);s.postReload=await layout(p);
   return {s,ctx,p};
  }
  const a=await open(1440,true),x=await open(390,false);
  e.otherStillValid=await account(a.p);e.phase='verify';
  check(!e.privateProbeRequests&&!e.forgotRequests&&!e.externalBlocked&&!e.deniedWrites,'no-transmission');
  check(e.setup===1&&e.unlocks===1,'single-setup');
  const all=e.sessions.flatMap(s=>[s.before,s.after,s.reloaded]).concat(e.otherStillValid);
  e.allPaperFieldsValid=all.every(k=>k.accountFieldsValid);e.differentKeys=[...observedDiffs].sort();e.sameBothBooks=new Set(all.map(k=>k.digest)).size===1;
  check(all.every(k=>k.twoBooks&&k.owner),'all-owner');
  check(e.sessions.every(s=>s.refresh===200&&s.failedOffline&&s.reconnectedRefresh===200&&s.pageErrors===0),'reconnect');
  await x.ctx.close();await a.ctx.close();
  e.phase='complete';e.done=true;
 }catch(err){e.done=false;e.reason=err?.label||String(err?.name||'error').slice(0,26);process.exitCode=1}
 finally{if(b)await b.close();if(f)await f.close();e.finishedAt=new Date().toISOString();console.log(JSON.stringify(e,null,2))}
})().catch(()=>{process.exitCode=1});
