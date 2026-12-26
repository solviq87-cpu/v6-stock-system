'use strict';
// Temporary first setup + two independent browser contexts. Never issue any real message,
// use an existing operator path, generate an OTP, select an old reading identity or save a
// browser state. Only synthetic secrets exist in memory for the duration of this process.
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const {createFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
const {chromium}=require('playwright');
const SHA=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const e={sha:process.env.AUDIT_SHA,startedAt:new Date().toISOString(),node:process.version,
 scope:'Synthetic first setup, native session and one administrator on two local isolated Chromium profiles. No old viewer actions, real account, OTP request, hook, public delivery, external transport, installation or release. Counts and booleans only.',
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
   const p=await ctx.newPage();p.setDefaultTimeout(10000);
   p.on('pageerror',()=>s.pageErrors++);
   await ctx.route('**/*',async r=>{
     const req=r.request(),url=new URL(req.url());
     if(url.origin!==base){e.externalBlocked++;return r.abort()}
     if(url.pathname==='/api/test-push'){e.privateProbeRequests++;return r.abort()}
     if(url.pathname==='/api/lock/forgot'){e.forgotRequests++;return r.abort()}
     if(req.method()==='GET')return r.continue();
     if(req.method()==='POST'&&url.pathname==='/api/lock/setup'&&first&&e.setup===0){e.setup++;return r.continue()}
     if(req.method()==='POST'&&url.pathname==='/api/lock/unlock'&&!first&&e.unlocks<2){e.unlocks++;return r.continue()}
     if(url.pathname==='/api/lock/pending-list'){e.legacyListCallsBlocked++;return r.abort()}
     e.deniedWrites++;
     return r.abort();
   });
   await p.goto(entry,{waitUntil:'domcontentloaded'});
   const input=p.locator('input[name=password]');await input.waitFor();
   s.otherRoleChoice=await p.locator('form select option[value=view]').count()>0;
   s.recoveryVisible=await p.getByText('找回访问口令',{exact:true}).isVisible();
   if(!first&&s.recoveryVisible){
    e.phase='recovery-open-'+width;
    const panel=p.getByText('找回访问口令',{exact:true});await panel.click();
    const box=p.locator('details[open]').filter({has:panel});
    s.recoveryNeedsPhone=await box.locator('input[type=tel]').isVisible();
    s.recoveryHasChallenge=await box.getByRole('button',{name:'请求验证码'}).isVisible();
    s.resetRequiresNewPair=await box.locator('input[autocomplete=new-password][required]').count()===2;
    await panel.click();s.recoveryClosed=!(await box.count());
   }
   e.phase='login-'+width;
   await input.fill(pass);
   if(first)await p.locator('form input[type=password][autocomplete=off]').fill(f.setupToken);
   await p.locator('form button[type=submit]').first().click();
   await p.waitForURL('**/nova/tianshu.html?live=1',{timeout:15000});
   await p.locator('body:not(.booting)').waitFor({timeout:26000});
   s.nativeLanding=true;
   e.phase='paper-read-'+width;s.afterLogin=await account(p);
   check(s.afterLogin.active&&s.afterLogin.stateActive,'privileged-session');
   if(first)return {p,s,ctx};
   e.phase='menu-account-'+width;await menu(p,'account');
   const refresh=p.waitForResponse(x=>new URL(x.url()).pathname==='/api/lock/status');
   await p.locator('#sessionReload').click();s.sessionReload=(await refresh).status();
   s.legacyPasswordTabShown=await p.locator('[data-secret-role=view]').isVisible();
   s.legacyInviteOption=await p.locator('#authRole').isVisible()&&await p.locator('#authRole option[value=view]').count()>0;
   s.switchIdentityShown=await p.locator('#switchIdentity2').isVisible();
   e.phase='menu-assets-'+width;await menu(p,'assets');
   const pick=p.locator('#paperChoice');
   s.accountsVisible=await pick.isVisible();
   if(s.accountsVisible){await pick.selectOption('pre');const second=await pick.inputValue();await pick.selectOption('pool');
    s.distinctChoices=second==='pre'&&await pick.inputValue()==='pool'}
   e.phase='menu-private-'+width;await menu(p,'push');
   s.probeVisible=await p.locator('#testPush').isVisible();s.probeActivated=false;
   e.phase='menu-private-return-'+width;await menu(p,'account');
   return {p,s,ctx};
  }
  const setup=await open(1440,true);
  await setup.ctx.close();
  e.beforeLogin=await signedOut(f);
  const a=await open(1440,false),x=await open(390,false);
  e.phase='cross-profile';
  e.desktopAfterSecondLogin=await account(a.p);
  e.mobileAfterSecondLogin=await account(x.p);
  e.phase='logout-cancel';
  await a.p.locator('#logoutBtn2').click();await a.p.locator('#modalCancel').click();
  e.cancelPreserves=(await account(a.p)).active;
  e.phase='logout-complete';
  // Hold a normal status reread on the old page until after it has left the session.
  let release,seen;
  const delay=new Promise(resolve=>{release=resolve}),requested=new Promise(resolve=>{seen=resolve});
  await a.p.route('**/api/lock/status*',async r=>{
   const reply=await r.fetch();e.delayedStatusHeld=true;seen();
   await delay;
   try{await r.fulfill({response:reply})}catch{}
  },{times:1});
  await a.p.locator('#sessionReload').click();
  await Promise.race([requested,new Promise(resolve=>{const id=setTimeout(resolve,3500);id.unref()})]);
  check(e.delayedStatusHeld,'status-available');
  
  await a.p.locator('#logoutBtn2').click();await a.p.getByRole('button',{name:'确认退出',exact:true}).click();
  await a.p.locator('input[name=password]').waitFor();
  release();
  await a.p.waitForLoadState('domcontentloaded');
  await a.p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  e.signedOutNoPrivateDom=!(await a.p.locator('#deviceList,#sessionFacts,#paperChoice,#holdingRows').count());
  e.signedOutNoSession=await a.p.evaluate(async()=>!(await import('/nova/client.js')).getSession());
  e.afterExit=await signedOut(f);e.otherProfileStillValid=await account(x.p);
  e.phase='reload-surviving-profile';await x.p.reload({waitUntil:'domcontentloaded'});
  await x.p.locator('body:not(.booting)').waitFor({timeout:26000});e.otherAfterReload=await account(x.p);
  await x.ctx.close();await a.ctx.close();
  check(!e.forgotRequests&&!e.privateProbeRequests&&!e.deniedWrites&&!e.externalBlocked,'no-transmission');
  check(e.setup===1&&e.unlocks===2&&e.sessions.every(s=>s.pageErrors===0&&s.afterLogin.active&&s.afterLogin.dualPaper),'native-account');
  check(e.cancelPreserves&&e.signedOutNoPrivateDom&&e.signedOutNoSession&&e.otherAfterReload?.active,'independent-sessions');
  e.singleOwnerIntegrated=!e.legacyListCallsBlocked&&e.sessions.every(s=>!s.otherRoleChoice&&!s.legacyPasswordTabShown&&!s.legacyInviteOption);
  e.phase='complete';e.done=true;
 }catch(err){e.done=false;e.reason=err?.label||String(err?.name||'error').slice(0,26);process.exitCode=1}
 finally{if(b)await b.close();if(f)await f.close();e.finishedAt=new Date().toISOString();console.log(JSON.stringify(e,null,2))}
})().catch(()=>{process.exitCode=1});
