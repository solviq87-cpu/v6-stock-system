'use strict';
// Temporary first setup + two independent browser contexts. Never issue any real message,
// use an existing operator path, generate an OTP, select an old reading identity or save a
// browser state. Only synthetic secrets exist in memory for the duration of this process.
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const {createFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
const {chromium}=require('playwright');
const SHA=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const e={sha:process.env.AUDIT_SHA,startedAt:new Date().toISOString(),node:process.version,
 scope:'One temporary owner, two local Chromium profiles. The first revokes only the second disposable session by the normal device UI. The unbound setup window is closed first, both owner devices log in normally before revocation. A prior successful holdings GET is delayed until the normal session refresh. No old viewer actions, real account, OTP request, hook, public delivery, external transport, installation or release. Counts and booleans only.',
 sources:Object.fromEntries(['server.js','public/nova/tianshu.html','public/nova/app.js','public/nova/client.js','public/nova/tianshu-session.mjs','tests/helpers/v6-studio-fixture.js'].map(f=>[f,SHA(f)])),
 setup:0,unlocks:0,revocations:0,deniedWrites:0,legacyListCallsBlocked:0,externalBlocked:0,privateProbeRequests:0,forgotRequests:0,accountsWritten:0,
 sessions:[],phase:'start'};
function check(cond,label){if(!cond)throw Object.assign(new Error(),{label})}
async function menu(p,k){
 const mobileAsset=p.locator('.bottomnav [data-go=assets]');
 if(k==='assets'&&await mobileAsset.isVisible()){await mobileAsset.click();await p.locator('#view-assets').waitFor();return}
 let side=p.locator('.desk-side');
 if(!await side.isVisible()){await p.locator('#menuBtn').click();side=p.locator('#sideDrawer');await side.waitFor();}
 const item=side.locator('[data-go='+k+']').first(),heading=side.locator('.dgroup').filter({has:p.locator('[data-go='+k+']')}).first().locator('.dgroup-head');
 if((await heading.count())&&await heading.getAttribute('aria-expanded')!=='true')await heading.click();
 await item.click();
 await p.locator('#view-'+k+', input[name=password]').filter({visible:true}).first().waitFor();
}
async function account(p){return p.evaluate(async()=>{
 const {createClient}=await import('/nova/client.js'),client=createClient();
 const get=async route=>{try{return await client.api(route)}catch{return null}};
 const a=await get('/api/lock/status'),b=await get('/api/lock/devices'),c=await get('/api/paper'),d=await get('/api/diag'),s=await get('/api/state');
 const role=x=>x==='edit'||x==='owner';
 return {active:role(a?.role),stateActive:role(s?.sessionRole),secretsConfigured:a?.hasPassword===true,
   legacyStatusField:!!a&&Object.hasOwn(a,'hasViewPassword'),legacyIdleField:!!a&&Object.hasOwn(a,'viewIdleHours'),
   deviceCount:b?.ok===true&&Array.isArray(b.items)?b.items.length:null,
   allOwnerDevices:Array.isArray(b?.items)&&b.items.every(x=>role(x.role)),
   paperReadable:c?.ok===true,dualPaper:!!(c?.paper?.pool&&c?.paper?.pre),
   deliveryFlagUncertified:d?.notificationArchive?.receiverDeliveryCertified===false};
})}
async function signedOut(f){
 const locks=await f.request('/api/lock/status'),book=await f.request('/api/paper'),devices=await f.request('/api/lock/devices');
 return {roleAbsent:!locks.body?.role,paperWithheld:!book.body?.paper&&book.body?.ok!==true,deviceListWithheld:!devices.body?.items&&devices.body?.ok!==true};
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
   const p=await ctx.newPage();p.setDefaultTimeout(18000);
   p.on('pageerror',err=>{s.pageErrors++;s.lastErrorKind=err.name;s.errorLine=String(err.stack||'').match(/tianshu[.]html[^:]*:(\d+)/)?.[1]||null});
   await ctx.route('**/*',async r=>{
     const req=r.request(),url=new URL(req.url());
     if(url.origin!==base){e.externalBlocked++;return r.abort()}
     if(url.pathname==='/api/test-push'){e.privateProbeRequests++;return r.abort()}
     if(url.pathname==='/api/lock/forgot'){e.forgotRequests++;return r.abort()}
     if(req.method()==='GET')return r.continue();
     if(req.method()==='POST'&&url.pathname==='/api/lock/setup'&&first&&e.setup===0){e.setup++;return r.continue()}
     if(req.method()==='POST'&&url.pathname==='/api/lock/unlock'&&!first&&e.unlocks<2){e.unlocks++;return r.continue()}
     if(!first&&width===1440&&req.method()==='POST'&&url.pathname==='/api/lock/revoke'&&e.phase==='revoke-secondary'&&e.revocations===0){e.revocations++;return r.continue()}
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
   e.phase='paper-read-'+width;s.afterLogin=await account(p);
   check(s.afterLogin.active&&s.afterLogin.stateActive,'privileged-session');
   return {p,s,ctx};
  }
  const seed=await open(1440,true);
  await seed.ctx.close();
  const myIndex=async p=>p.evaluate(async()=>{
   const {createClient}=await import('/nova/client.js'),client=createClient();
   const list=(await client.api('/api/lock/devices')).items;
   return list.map(x=>x.id);
  });
  const a=await open(1440,false);
  const [desktop]=await myIndex(a.p);
  const m=await open(390,false);
  const both=await myIndex(a.p);
  check(both.length===2&&both.includes(desktop)&&desktop,'distinct-local-profiles');
  const otherIndex=both.findIndex(x=>x!==desktop);
  check(otherIndex>=0,'secondary-record');
  e.phase='verify-local-profiles';
  check(a.s.afterLogin.deviceCount===1&&m.s.afterLogin.deviceCount===2,'one-local-profile-only');
  await menu(a.p,'account');
  const buttons=a.p.locator('#deviceList [data-dev-revoke]');
  const revoke=buttons.nth(otherIndex);await revoke.waitFor();
  const latest=await myIndex(a.p);check(latest.length===2&&latest[otherIndex]===both[otherIndex],'selection-stable');
  check(await buttons.count()===2,'two-devices');
  await revoke.click();await a.p.locator('#modalCancel').click();
  e.cancelledNoWrite=e.revocations===0;
  await menu(m.p,'assets');
  await m.p.locator('#riskReload').waitFor();
  e.beforeCanRead=await m.p.locator('#paperChoice').isVisible();
  e.phase='hold-normal-status';
  let seen,release;
  const observed=new Promise(resolve=>{seen=resolve}),hold=new Promise(resolve=>{release=resolve});
  await m.p.route('**/api/holdings?view=declared',async route=>{
   const reply=await route.fetch();e.heldHTTP=reply.status();seen();
   await hold;
   try{await route.fulfill({response:reply});e.delayedReleased=true}catch{e.delayedReleased=false}
  },{times:1});
  await m.p.locator('#riskReload').click();
  await Promise.race([observed,new Promise(resolve=>{const timer=setTimeout(resolve,4500);timer.unref()})]);
  check(e.heldHTTP===200,'held-owner-read');
  e.phase='revoke-secondary';
  const revoked=a.p.waitForResponse(x=>new URL(x.url()).pathname==='/api/lock/revoke');
  await revoke.click();await a.p.getByRole('button',{name:'确认撤销设备授权',exact:true}).click();
  const r=await revoked,body=await r.json();
  e.revoked={http:r.status(),ok:body.ok,one:body.revoked===1};
  check(e.revoked.ok&&e.revoked.one&&e.revocations===1,'native-revoke');
  await buttons.nth(1).waitFor({state:'detached'});
  await buttons.first().waitFor();
  e.adminAfter=await account(a.p);
  check(e.adminAfter.active&&e.adminAfter.deviceCount===1&&desktop===(await myIndex(a.p))[0],'bound-owner-still-active');
  e.phase='secondary-next-refresh';
  const p=m.p;
  const prior=await p.locator('input[name=password]').isVisible();
  e.expiredImmediately=prior;
  if(!prior){
   await menu(p,'account').catch(async err=>{if(!await p.locator('input[name=password]').isVisible())throw err});
   if(await p.locator('#sessionReload').isVisible())await p.locator('#sessionReload').click({timeout:1200}).catch(()=>{});
  }
  e.phase='before-release';
  await p.locator('input[name=password]').waitFor({timeout:10000}).catch(()=>{});
  e.returnedToLogin=await p.locator('input[name=password]').isVisible();
  release();await p.waitForTimeout(250);
  e.beforeReload=await p.evaluate(async()=>{
   const {getSession}=await import('/nova/client.js');return {absent:!getSession(),login:!!document.querySelector('input[name=password]'),
     privateDOM:!!document.querySelector('#paperChoice,#holdingRows,#deviceList,#sessionFacts,#riskAlerts')};
  });
  e.phase='cold-reload';
  await p.reload({waitUntil:'domcontentloaded'});
  await p.locator('input[name=password]').waitFor({timeout:15000});
  e.afterReload=await p.evaluate(async()=>({absent:!(await import('/nova/client.js')).getSession(),
   privateDOM:!!document.querySelector('#paperChoice,#holdingRows,#deviceList,#sessionFacts,#riskAlerts')}));
  e.bannerAfter=await p.locator('input[name=password]').isVisible();
  e.adminAfterReload=await account(a.p);
  await m.ctx.close();await a.ctx.close();
  check(e.setup===1&&e.unlocks===2&&e.revocations===1&&!e.deniedWrites&&!e.forgotRequests&&!e.privateProbeRequests&&!e.externalBlocked,'no-other-operations');
  e.phase='done';e.done=true;
 }catch(err){e.done=false;e.reason=err?.label||err?.name||'error';e.line=String(err.stack||'').match(/owner-bound[.]cjs:(\d+)/)?.[1];process.exitCode=1}
 finally{if(b)await b.close();if(f)await f.close();e.finishedAt=new Date().toISOString();console.log(JSON.stringify(e,null,2))}
})().catch(()=>{process.exitCode=1});
