'use strict';
// Temporary first setup + two independent browser contexts. Never issue any real message,
// use an existing operator path, generate an OTP, select an old reading identity or save a
// browser state. Only synthetic secrets exist in memory for the duration of this process.
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const {createFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
const {chromium}=require('playwright');
const SHA=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const e={sha:process.env.AUDIT_SHA,startedAt:new Date().toISOString(),node:process.version,
 scope:'Synthetic first setup, native session and one administrator on two local isolated Chromium profiles. C08 C09 SYS41, native holdings.js declared-book valuation on 2 synthetic quotes carried via read-only GET replacement. UI, temporary login, controlled clock. No account mutation. No old viewer actions, real account, OTP request, hook, public delivery, external transport, installation or release. Measurements only.',
 sources:Object.fromEntries(['server.js','holdings.js','public/nova/tianshu.html','public/nova/app.js','public/nova/client.js','public/nova/tianshu-session.mjs','tests/helpers/v6-studio-fixture.js','tests/helpers/account-equity-fixture.js','src/core/risk-workbench.js','src/core/research-risk-center.js',
  'public/nova/account-readout.mjs','public/nova/risk-position-evidence.mjs','public/nova/risk-workbench-read-scope.mjs'].map(f=>[f,SHA(f)])),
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

const {readDeclared,now}=require('./fresh.cjs');
async function summarize(p,caseId,book){
 const view=await p.evaluate(()=>{
   const get=k=>document.getElementById(k),s=k=>get(k)?.textContent||'';
   const tables=['holdingRows','dashHoldRows','homeHoldings'].map(k=>({k,
    both:s(k).includes('600276')&&s(k).includes('600036'),stop:s(k).includes('止损'),
    missing:s(k).includes('估值待核对')||s(k).includes('申报估值待核'),
    rowShowsQuote:s(k).includes('9.00')}));
   return {tables,unknown:s('riskExposure').includes('未知'),exposure19:s('riskExposure').includes('19%'),
    warnings:/警告 1 项/.test(s('deskStampC09'))?1:/警告 0 项/.test(s('deskStampC09'))?0:null,
    inactiveMarkWithdrawn:!get('holdingRows')?.rows[1]?.cells[3]?.textContent.includes('10.00'),
    viewWidth:innerWidth,overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth)};
 },caseId);
 return {caseId,serverUrgent:book.items[0].acts.some(x=>x.type==='止损'&&x.urgent),book:book.valuationStatus,...view};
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
   let key='current';const books=new Map();
   for(const second of ['current','missing','future','future-received','reversed']){
    books.set(second,await readDeclared({second,price:9,capital:10000,age:0}));
   }
   check(new Set([...books.values()].map(b=>b.declarationRevision)).size===1,'same-version');
   const s={width,firstSetup:first,pageErrors:0};e.sessions.push(s);
   const ctx=await b.newContext({serviceWorkers:'block',viewport:{width,height:width===390?844:900},isMobile:width===390,hasTouch:width===390});
   const p=await ctx.newPage();p.setDefaultTimeout(10000);
   p.on('pageerror',()=>s.pageErrors++);
   await p.clock.setFixedTime(new Date(now));s.responses={declared:0};s.stages=[];
   await ctx.route('**/*',async r=>{
     const req=r.request(),url=new URL(req.url());
     if(url.origin!==base){e.externalBlocked++;return r.abort()}
     if(url.pathname==='/api/test-push'){e.privateProbeRequests++;return r.abort()}
     if(url.pathname==='/api/lock/forgot'){e.forgotRequests++;return r.abort()}
     if(req.method()==='GET'){
       const declared=url.pathname==='/api/holdings'&&url.searchParams.get('view')==='declared';
       if(declared){s.responses.declared++;return r.fulfill({json:books.get(key)})}
       return r.continue()
     }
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

   e.phase='open-assets-'+width;
   await menu(p,'assets');
   const reload=p.locator('#riskReload');await reload.waitFor();
   for(const name of ['current','missing','future','future-received','reversed','current']){
    key=name;e.phase=name+'-'+width;
    const req=p.waitForRequest(x=>new URL(x.url()).pathname==='/api/holdings');
    await reload.click();await req;
    await p.waitForFunction(()=>!document.querySelector('#riskReload').disabled);
    s.stages.push(await summarize(p,name,books.get(key)));
   }
   e.phase='logout-'+width;
   await menu(p,'account');await p.locator('#logoutBtn2').click();
   await p.getByRole('button',{name:'确认退出',exact:true}).click();await p.locator('input[name=password]').waitFor();
   s.clearAfterExit=await p.evaluate(()=>!document.querySelector('#positionEvidence09,#holdingRows,#homeHoldings,#dashHoldRows,#riskExposure')&&!/600276|600036|600001|600519/.test(document.body.textContent));

   await ctx.close();
  }
  await open(1440,true);await open(390,false);
  check(!e.forgotRequests&&!e.privateProbeRequests&&!e.deniedWrites&&!e.externalBlocked,'no-transmission');
  check(e.setup===1&&e.unlocks===1,'owner-login');
  e.phase='complete';e.done=true;e.localDelta=process.argv[2]||'none';
 }catch(err){e.done=false;e.reason=err?.label||err?.name||'error';e.line=String(err.stack||'').match(/row-stop[.]cjs:(\d+)/)?.[1];process.exitCode=1}
 finally{if(b)await b.close();if(f)await f.close();e.finishedAt=new Date().toISOString();console.log(JSON.stringify(e,null,2))}
})().catch(()=>{process.exitCode=1});
