'use strict';
// Read only the original temporary HTTP server. No injected response, live
// account, vendor service, external page or notification is needed.
const assert=require('node:assert/strict');
const {authorizedServer,receipt,endpoint}=require('./capital-etf-fixture.cjs');

async function checkCapitalETF(browser){
 const {server,replace,policy,close}=await authorizedServer();
 const origin='http://127.0.0.1:'+server.port;
 const errors=[],writes=[],external=[],sessions=[],checks=[];
 try{
  for(const width of [1440,390])for(const role of ['edit','view']){
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',
    isMobile:width===390,hasTouch:width===390,timezoneId:'UTC'});
   const session={width,role,context};sessions.push(session);
   await context.route('**/*',r=>{
    const url=new URL(r.request().url());
    if(url.origin!==origin){external.push(url.origin);return r.abort();}
    if(!['GET','HEAD'].includes(r.request().method())){writes.push(url.pathname);return r.abort();}
    return r.continue();
   });
   await context.addInitScript(({token,role})=>{
    localStorage.setItem('qd_device',token);localStorage.setItem('qd_role',role);
   },{token:role==='edit'?server.token:server.viewerToken,role});
   const page=await context.newPage();session.page=page;
   page.setDefaultTimeout(15000);
   page.on('pageerror',err=>errors.push(err.message));
   const responses=[];
   page.on('response',res=>{if(new URL(res.url()).pathname===endpoint)responses.push(res);});
   await page.goto(origin+'/nova/index.html#/pulse/etf');
   const panel=page.locator('[data-capital-workspace="etf"]');session.panel=panel;
   if(role==='view'){
    // The historical viewer is retired. A saved browser role cannot
    // reopen the private workspace or even trigger its read request.
    const identity=await server.request('/api/lock/status','GET',null,server.viewerToken);
    assert.equal(identity.body.role,null);
    await page.locator('.fy-gate input[name=password]').waitFor();
    assert.equal(await panel.count(),0);
    assert.doesNotMatch(await page.locator('body').innerText(),/provided-feed|100\.00 元|75\.00%/);
    assert.equal(responses.length,0);
   }else{
    await panel.getByText('宽基 ETF 成交额',{exact:true}).waitFor();
    const text=await panel.innerText();
    for(const proof of [/100\.00 元/,/300\.00 元/,/75\.00%/,/provided-feed/,/10:00:03/,/10:05:03/,/最早可知.*10:05:08/,/二级成交/])assert.match(text,proof);
    const r=await responses.at(-1).json();
    assert.equal(r.result.windows[0].firstKnownAt,receipt);
    assert.equal(r.result.windows[0].industryAmountShare,.75);
    assert.equal(r.result.canTrade,false);assert.equal(r.result.canNotify,false);
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   checks.push({width,role,reads:responses.length,verified:true});
  }
  // The other card reads the same cached report. A real withdrawal in
  // the original journal must demote only its policy and stock link.
  const editors=sessions.filter(x=>x.role==='edit'),withdraw=await policy();
  const activate=(element,width)=>width===390?element.tap():element.click();
  const panelAt=async({width,page},withdrawn)=>{
   const panel=page.locator('[data-capital-workspace="events"]'),details=panel.locator('details').filter({hasText:'policy-a'});
   const read=page.waitForResponse(r=>new URL(r.url()).pathname===endpoint);
   if(!withdrawn)await page.goto(origin+'/nova/index.html#/pulse/events');
   else await activate(panel.getByRole('button',{name:'重新读取档案'}),width);
   const out=await(await read).json();
   assert.equal(out.result.windows[0].industryAmountShare,.75);
   assert.equal(out.result.reportAt,receipt+1000);
   const state=withdrawn?'历史声明 · 来源已修订或撤回':'当前来源声明';
   await details.getByText(state,{exact:true}).waitFor({state:'attached'});
   if(!await details.evaluate(d=>d.open))await activate(details.locator('summary'),width);
   await details.getByText(state,{exact:true}).waitFor({state:'visible'});
   const text=await details.innerText();
   for(const stamp of ['10:04:08','10:04:38','10:05:07','10:05:08','10:05:09'])assert.ok(text.includes(stamp),width+' / '+stamp+' / '+text);
   assert.equal(await details.getByRole('button',{name:'600001'}).count(),withdrawn?0:1);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   checks.push({width,role:'edit',policy:withdrawn?'archived':'current',fundsIntact:true});
  };
  for(const session of editors)await panelAt(session,false);
  withdraw();
  for(const session of editors){
   await panelAt(session,true);
   await session.page.goto(origin+'/nova/index.html#/pulse/etf');
   await session.panel.getByText('宽基 ETF 成交额',{exact:true}).waitFor();
  }
  assert.equal((await replace()).computed,0);
  for(const {width,role,page,panel} of sessions.filter(x=>x.role==='edit')){
   const load=page.waitForResponse(r=>new URL(r.url()).pathname===endpoint);
   const refresh=panel.getByRole('button',{name:'重新读取档案'});
   if(width===390)await refresh.tap();else await refresh.click();
   const out=await(await load).json();assert.deepEqual(out.result.windows,[]);
   await panel.getByText('尚无可比的五分钟成交窗口',{exact:true}).waitFor();
   assert.doesNotMatch(await panel.innerText(),/provided-feed|300\.00 元|75\.00%/);
   checks.push({width,role,estimatedRevisionHidden:true});
  }
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);assert.deepEqual(external,[]);
  return {checks,external:external.length,writes:writes.length,errors:errors.length};
 }finally{
  await Promise.all(sessions.map(s=>s.context.close()));
  await close();
 }
}
module.exports={checkCapitalETF};
