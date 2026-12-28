#!/usr/bin/env node
'use strict';
// Disposable localhost account only. The server fixture blocks external traffic
// and replaces only the final private transport with an isolated test mailbox.
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const {chromium}=require('playwright');
const {createPrivateMailboxFixture}=require('../tests/helpers/v6-private-mailbox-fixture');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const {enroll}=require('../src/server/owner-recovery');
const widths=[320,375,390,393,402,430,1366,1536,1920];
const size=width=>({width,height:width===402?874:width<500?900:1080});
const button=(page,name)=>page.getByRole('button',{name,exact:true});
const security='/nova/index.html#/settings/security',channels='/nova/index.html#/settings/channels';
const gate=page=>page.locator('.fy-gate input[name=password]');
const grant=page=>button(page,'生成一次性授权码');
const checkpoint=label=>{console.log('PASS',label);};
let step='start';
const failures=[];
async function device(browser,server,width,{worker=false}={}){
 const origin='http://127.0.0.1:'+server.port;
 const context=await browser.newContext({viewport:size(width),isMobile:width<500,hasTouch:width<500,serviceWorkers:worker?'allow':'block'});
 await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 const page=await context.newPage(),calls=[];
 page.setDefaultTimeout(60000);
 page.on('pageerror',error=>failures.push(error.name));
 page.on('request',req=>{
  const u=new URL(req.url());
  if(u.origin!==origin||!u.pathname.startsWith('/api/'))return;
  calls.push(req.method()+' '+u.pathname);
  if(u.searchParams.has('token')||u.searchParams.has('deviceToken'))failures.push('credential query');
 });
 const go=route=>page.goto(origin+route,{waitUntil:'domcontentloaded',timeout:60000});
 return {context,page,calls,go,origin};
}
async function layouts(page,control,widths){
 for(const width of widths){
  await page.setViewportSize(size(width));
  await control.waitFor();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  assert.ok(overflow<=1,'page overflow at '+width+': '+overflow);
  const box=await control.boundingBox();
  assert.ok(box&&box.width>0&&box.height>=32&&box.x>=-1&&box.x+box.width<=width+1,'control inaccessible at '+width);
 }
}
async function verifyOtp(page,server,purpose){
 const form=page.locator('[data-auth-purpose="'+purpose+'"]');
 await form.waitFor();
 const count=()=>server.readDeliveries().filter(x=>x.kind==='otp').length;
 const before=count();
 await button(form,'请求验证码').click();
 for(let i=0;count()===before&&i<240;i++)await delay(50);
 assert.equal(count(),before+1,'one isolated delivery');
 await form.getByLabel('六位验证码',{exact:true}).fill(server.readCode());
 await button(form,'验证身份').click();
 await form.getByText('身份已核验，可继续本次操作。',{exact:true}).waitFor();
 assert.equal(count(),before+1);
}
async function verifyChannel(d){
 await d.go(channels);
 const card=d.page.locator('[data-channel-kind=private][data-channel-health=configured]');
 await card.waitFor();
 assert.match(await card.textContent(),/所有者绑定已核验/);
 assert.equal(await d.page.locator('[data-channel-kind=public], input[name*=webhook i], input[name*=secret i]').count(),0);
 assert.doesNotMatch(await d.page.locator('body').innerText(),/公共通道|公开机器人|只读身份|只读口令|发送自检|测试发送/);
 await button(d.page,'重新读取通道状态').click();
 await card.waitFor();
}
async function writeFixtureData(page){
 return page.evaluate(async()=>{
  const {createClient}=await import('/nova/client.js');
  const {api}=createClient();
  const config=await api('/api/config');
  const saved=await api('/api/config',{method:'POST',body:{expectedRevision:config.revision,
   investmentAssistant:{enabled:false,cooldownMinutes:45}}});
  const added=await api('/api/holdings',{method:'POST',body:{action:'add',
   item:{code:'600000',name:'隔离测试',cost:10,shares:100}}});
  return {ok:saved.ok===true&&added.ok===true&&saved.revision===config.revision+1,revision:saved.revision};
 });
}
async function evidence(page){
 return page.evaluate(async()=>{
  const {createClient}=await import('/nova/client.js');
  const {api}=createClient();
  const [state,config,settings,devices,holdings]=await Promise.all(['/api/state','/api/config','/api/settings/feishu','/api/lock/devices','/api/holdings?view=declared'].map(p=>api(p)));
  return {owner:state.authenticated===true&&state.sessionRole==='edit',revision:config.revision,
   privateRevision:settings.revision,bound:settings.private?.ownerBound,public:Object.hasOwn(settings,'public'),
   devices:devices.items.map(d=>d.name).sort(),holdings:holdings.ok,cooldown:config.investmentAssistant.cooldownMinutes,
   items:holdings.items.map(({code,cost,shares})=>[code,cost,shares]),
   leaked:/feishu(?:Sec)?Webhook|feishu(?:Sec)?Secret|\/bot\/v2\/hook\//i.test(JSON.stringify([state,config,settings]))};
 });
}
async function upgrade(d,server,worker){
 const p=d.page;
 await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await p.waitForFunction(async()=>!!await caches.match('/api/state'));
 // Navigating away normally closes the old SSE stream, preserving the device
 // credential as it would survive a browser restart or an app re-entry.
 await d.go('/manifest.json');
 const file=path.join(server.tmp,'public/sw.js');
 fs.writeFileSync(file,worker);
 await p.evaluate(async()=>{
  const changed=new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));
  const registration=await navigator.serviceWorker.getRegistration('/');
  await registration.update();
  await Promise.race([changed,new Promise((_,reject)=>setTimeout(()=>reject(new Error('cache change timeout')),60000))]);
 });
 await d.go(security);
 await grant(p).waitFor();
 const cache=await p.evaluate(async()=>{
  const names=(await caches.keys()).filter(n=>n.startsWith('quant-dashboard-m-')),shell=await caches.match('/nova/app.js',{ignoreSearch:true});
  const privateData=(await Promise.all(names.map(async key=>(await (await caches.open(key)).keys())
    .some(request=>new URL(request.url).pathname.startsWith('/api/'))))).some(Boolean);
  return {names,app:!!shell,private:privateData};
 });
 assert.equal(cache.names.length,1);assert.ok(cache.names[0].endsWith(worker.match(/'-h-([a-f0-9]+)'/)[1]));
 assert.ok(cache.app&&!cache.private);
}
async function recover(d,server){
 const p=d.page;
 const key=enroll(path.join(server.tmp,'access.json'),'reset-password').code;
 const replacement=crypto.randomBytes(18).toString('hex');
 await p.getByText('找回访问口令',{exact:true}).click();
 await p.getByText('应急恢复',{exact:true}).click();
 await p.getByLabel('一次性找回凭证',{exact:true}).fill(key);
 await p.getByLabel('新口令',{exact:true}).fill(replacement);
 await p.getByLabel('再次输入新口令',{exact:true}).fill(replacement);
 await button(p,'重设口令').click();
 await grant(p).waitFor();
 const replay=await server.request('/api/lock/reset-pwd','POST',{recoveryCode:key,newPassword:replacement,fp:'isolated-replay'},'');
 assert.equal(replay.body.ok,false);
}
async function crossDevice(browser){
 const server=await createPrivateMailboxFixture({defaultPhone:'13800000000'});
 try{
  const file=path.join(server.tmp,'public/sw.js'),worker=fs.readFileSync(file,'utf8');
  fs.copyFileSync(path.join(__dirname,'../tests/fixtures/service-worker-before-20261115.js'),file);
  const pc=await device(browser,server,1366,{worker:true}),phone=await device(browser,server,390);
  step='historical credentials and legacy links';
  for(const route of ['/legacy/index.html','/legacy/mobile.html','/assets/app.js','/assets/%61pp.js','/nova/muse-wiring-preview.html']){
   const result=await server.request(route);
   assert.ok([400,403,404].includes(result.status),'legacy entry must be unavailable');
  }
  await phone.go('/manifest.json');
  await phone.page.evaluate(token=>{
   localStorage.setItem('qd_role','view');localStorage.setItem('qd_device',token);
   localStorage.setItem('qd_token',token);localStorage.setItem('qd_pending_req','retired');
  },server.viewerToken);
  await phone.go('/m');await gate(phone.page).waitFor();
  assert.equal(await phone.page.evaluate(()=>['qd_role','qd_device','qd_token','qd_pending_req']
    .some(key=>localStorage.getItem(key)!==null)),false);
  assert.ok(!phone.calls.some(call=>call==='GET /api/state'||call.startsWith('POST ')));
  assert.doesNotMatch(await phone.page.locator('body').innerText(),/切换身份|只读身份|只读密码|访客登录|共享链接/);
  checkpoint('retired viewer credentials cleared at cold start, legacy controllers denied');
  step='desktop login';await pc.go(security);await gate(pc.page).waitFor();
  await layouts(pc.page,button(pc.page,'信任本设备并登录'),widths);
  await pc.page.setViewportSize(size(1366));
  await pc.page.locator('[name=device-name]').fill('fixture-desktop');
  await gate(pc.page).fill(server.password);
  await button(pc.page,'信任本设备并登录').click();
  await verifyOtp(pc.page,server,'new-device');
  await button(pc.page,'信任本设备并登录').click();await grant(pc.page).waitFor();
  checkpoint('desktop owner password + isolated private OTP, 9 login widths');
  step='existing worker upgrade';await upgrade(pc,server,worker);
  checkpoint('authenticated historical worker upgraded and account cache purged');
  step='confirm device grant';
  await grant(pc.page).click();
  const dialog=pc.page.locator('[data-operation-review]');
  await button(dialog,'取消').click();
  assert.ok(!pc.calls.includes('POST /api/auth/code'));
  await grant(pc.page).click();await button(dialog,'确认执行').click();
  const codeBox=pc.page.locator('[data-device-grant=visible]');await codeBox.waitFor();
  const code=(await codeBox.textContent()).match(/[1-9]\d{5}/)?.[0];
  assert.ok(code);assert.equal(pc.calls.filter(x=>x==='POST /api/auth/code').length,1);
  await button(pc.page,'隐藏授权码').click();
  step='phone owner OTP';await phone.go(security);await gate(phone.page).waitFor();
  await phone.page.locator('[name=device-name]').fill('fixture-phone');
  await phone.page.getByText('使用设备授权码',{exact:true}).click();
  await phone.page.getByLabel('设备授权码',{exact:true}).fill(code);
  await button(phone.page,'兑换并登录').click();
  await verifyOtp(phone.page,server,'new-device');
  await button(phone.page,'兑换并登录').click();await grant(phone.page).waitFor();
  checkpoint('cancel + confirm grant, phone authorization code + isolated OTP');
  step='shared data';await Promise.all([verifyChannel(pc),verifyChannel(phone)]);
  const saved=await writeFixtureData(pc.page);assert.ok(saved.ok);
  const [a,b]=await Promise.all([evidence(pc.page),evidence(phone.page)]);
  assert.equal(b.revision,saved.revision);assert.equal(b.cooldown,45);
  assert.ok(b.items.some(([code,cost,shares])=>code==='600000'&&cost===10&&shares===100));
  assert.deepEqual(a,b);assert.ok(a.owner&&a.bound&&a.holdings&&!a.public&&!a.leaked);
  assert.ok(Number.isSafeInteger(a.privateRevision)&&a.devices.includes('fixture-phone')&&a.devices.includes('fixture-desktop'));
  await layouts(phone.page,button(phone.page,'重新读取通道状态'),widths.slice(0,6));
  await layouts(pc.page,button(pc.page,'重新读取通道状态'),widths.slice(6));
  checkpoint('desktop settings and holdings visible on phone, same bound owner and devices, 9 channel widths');
  step='evidence entry owner verification';
  await phone.go('/nova/muse-live.html');
  await phone.page.waitForFunction(()=>document.querySelector('#pillRole')?.textContent.includes('所有者'));
  checkpoint('owner-only evidence entry');
  step='formal entry aliases';
  for(const [d,url] of [[phone,'/m'],[pc,'/']]){
   const bootOffset=d.calls.length;
   await d.go(url);await d.page.waitForFunction(()=>document.querySelector('#sessionFacts')?.textContent.includes('所有者'));
   assert.ok(d.calls.slice(bootOffset).includes("GET /api/quant-picks"));
   assert.doesNotMatch(await d.page.locator("body").innerText(),/该池需要编辑权限/);
   assert.doesNotMatch(await d.page.locator('body').innerText(),/公共通道|只读身份|只读密码|切换身份|公共飞书/);
  }
  checkpoint('desktop and mobile formal entry owner sessions');
  step='C07 live preferences';
  for(const d of [pc,phone]){
   const p=d.page;
   if(d===phone){
    await p.locator('#menuBtn').click();
    const menu=p.locator('#sideDrawer .dgroup').filter({has:p.locator('[data-go=push]')});
    await menu.locator('.dgroup-head').click();await menu.locator('[data-go=push]').first().click();
   }else await p.locator('#deskDash button[data-go=push]').first().click();
   await p.waitForFunction(()=>{
    const control=document.querySelector('#prefOn');
    return control&&!control.disabled&&!control.indeterminate;
   });
   assert.equal(await p.locator('#prefOn').isChecked(),false);
   assert.ok((await p.locator('[data-policy] summary').first().textContent()).includes('版本 '+saved.revision));
   assert.doesNotMatch(await p.locator('#view-push').innerText(),/观看空闲|只读密码|公共通道/);
  }
  checkpoint('C07 desktop and mobile read the saved private preference and version');
  step='historical field definitions';
  await pc.go('/nova/index.html#/settings/diagnostics');
  await pc.page.getByText('指标依赖与异常影响',{exact:true}).click();
  const search=pc.page.getByLabel('查找指标依赖',{exact:true}),lookup=button(pc.page,'查看所选数据项状态');
  const options=pc.page.getByLabel('数据项说明',{exact:true}).locator('option');
  assert.equal(await options.count(),258);
  const offset=pc.calls.length;
  for(const id of ['FD050','FD059','FD060','FD061','FD062','FD063','FD064','FD065','FD083','FD084']){
   await search.fill(id);
   assert.equal(await options.count(),1);
   assert.ok(await lookup.isDisabled());
   assert.match(await search.locator('..').innerText(),/不执行，不计通过/);
   await lookup.dispatchEvent('click');
  }
  assert.ok(!pc.calls.slice(offset).some(x=>x.includes('/api/lock/pending-')||x.startsWith('POST ')));
  await search.fill('FD268');assert.ok(await lookup.isDisabled());
  await search.fill('FD043');assert.ok(await lookup.isEnabled());
  assert.match(await search.locator('..').innerText(),/FD021/);
  checkpoint('MD27 field dependencies, 258 active, 10 retired, historical rows inert');
  step='revoke phone';await pc.go('/nova/index.html#/settings/devices');
  const row=pc.page.locator('tr').filter({hasText:'fixture-phone'}).filter({has:button(pc.page,'撤销')});
  await button(row,'撤销').click();await button(dialog,'取消').click();
  assert.ok(!pc.calls.includes('POST /api/lock/revoke'));
  await button(row,'撤销').click();await button(dialog,'确认执行').click();
  await row.waitFor({state:'detached'});
  assert.equal(pc.calls.filter(x=>x==='POST /api/lock/revoke').length,1);
  await phone.go(security);await gate(phone.page).waitFor();
  assert.equal(await phone.page.evaluate(()=>!!(localStorage.qd_device||localStorage.qd_token)),false);
  checkpoint('revocation confirmation + phone access denied');
  step='standalone owner recovery';await recover(phone,server);
  checkpoint('one-use independent owner recovery and rejected replay');
  for(const d of [pc,phone]){
   assert.ok(!d.calls.some(call=>/\/api\/(?:test-push|lock\/pending-|web-push|bark)|POST \/api\/settings\/feishu/.test(call)));
   await d.context.close();
  }
  assert.equal(server.readDeliveries().filter(x=>x.kind==='otp').length,2);
 }finally{await server.close();}
}
async function setup(browser){
 const server=await createFixture({count:0,bootstrap:true});
 try{
  step='setup';const d=await device(browser,server,390);
  await d.go('/m');await gate(d.page).waitFor();
  await gate(d.page).fill(server.password);
  const init=d.page.locator('[name=setupToken]');await init.waitFor();
  await button(d.page,'创建口令并进入绯曜').click();assert.ok(!d.calls.includes('POST /api/lock/setup'));
  await init.fill(server.setupToken);await button(d.page,'创建口令并进入绯曜').click();
  await d.page.waitForFunction(()=>document.querySelector('#sessionFacts')?.textContent.includes('所有者'));
  assert.equal(d.calls.filter(x=>x==='POST /api/lock/setup').length,1);
  await d.context.close();checkpoint('private bootstrap credential and first trusted mobile device');
 }finally{await server.close();}
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||undefined,args:['--no-sandbox','--disable-background-networking']});
 try{await crossDevice(browser);await setup(browser);assert.deepEqual(failures,[]);}
 finally{await browser.close();}
})().catch(error=>{
 // Never echo Playwright form input, credentials, API bodies or URLs on failure.
 console.error('FAIL',step,error.name,error.stack?.split('\n').filter(x=>x.includes('fayo-owner-private-browser-check.js:')).map(x=>x.match(/\.js:(\d+)/)?.[1]).join(','));
 process.exitCode=1;
});
