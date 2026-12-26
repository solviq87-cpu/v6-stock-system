'use strict';
// Offline challenge contract exercises. No gateway receipt or device acceptance.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
async function run(browser,width,viewer){
 const f=await createFixture({count:0,defaultPhone:'15500000003'});
 const p=await browser.newPage({viewport:{width,height:860},hasTouch:width<500,serviceWorkers:'block'});
 const origin='http://127.0.0.1:'+f.port;
 let binds=0,sends=0,checks=0,pass=false;
 try{
  p.setDefaultTimeout(6500);
  await p.addInitScript(({token,role})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role',role);},
   {token:viewer?f.viewerToken:f.token,role:viewer?'view':'edit'});
  await p.route('**/*',async r=>{
   const req=r.request(),u=new URL(req.url());
   if(u.origin!==origin)return r.abort();
   if(req.method()==='GET')return r.continue();
   const path=u.pathname;
   if(path==='/api/lock/pending-list')return r.continue();
   if(!['forgot','verify-code','otp-delivery','bind-phone'].some(k=>path==='/api/lock/'+k))return r.abort();
   const body=req.postDataJSON();
   const reply=json=>r.fulfill({json});
   if(path.endsWith('/bind-phone')){
    binds++;
    if(!body.otpToken)return reply({ok:false,code:'OTP_REQUIRED',error:'需要私密飞书验证码'});
    assert.equal(body.otpToken,'a'.repeat(48));assert.ok(pass);
    return r.continue();
   }
   assert.equal(body.purpose,'bind-phone');
   if(path.endsWith('/forgot'))return reply({ok:true,ticket:(++sends).toString(16).padStart(48,'0'),expiresIn:300,deliveryStatus:'pending'});
   assert.equal(body.ticket,sends.toString(16).padStart(48,'0'));
   if(path.endsWith('/otp-delivery'))return reply({ok:true,deliveryStatus:'gateway_accepted'});
   checks++;
   if(checks<=2)return reply({ok:false,error:checks===1?'验证码错误':'验证码过期'});
   pass=true;return reply({ok:true,otpToken:'a'.repeat(48),expiresIn:240});
  });
  await p.goto(origin+(width<500?'/m':'/'),{waitUntil:'domcontentloaded'});
  await p.locator('body:not(.booting)').waitFor({timeout:40000});
  if(await p.locator('#deskIdentity').isVisible())await p.locator('#deskIdentity').click();
  else{
   await p.locator('#menuBtn:visible,#topMore:visible').first().click();
   const menu=p.locator('#sideDrawer');
   await menu.locator('.dgroup-head').filter({hasText:'账户与安全'}).click();
   await menu.locator('[data-anchor=phoneCard]').click();
  }
  const click=s=>p.locator(s).click(),ok=()=>click('#modalOk'),modal=p.locator('#modalBody');
  async function start(){
   await click('#phoneCard [data-sim]');
   await p.fill('#bindPhoneNum','15500000009');await p.fill('#bindPhonePwd',f.password);await ok();
  }
  if(viewer){
   await p.locator('#phoneCard .stamp').filter({hasText:'仅编辑可见'}).waitFor();
   assert.ok(await p.locator('#phoneCard [data-sim]').isDisabled());
   assert.equal(await p.locator('#bindPhonePwd').count(),0);
   assert.equal(binds+sends+checks,0);
  }else{
   await start();
   const request=()=>modal.getByText('请求验证码',{exact:true}).click();
   await request();await click('#modalCancel');assert.equal(await p.locator('#bindPhonePwd').count(),0);
   await start();await request();
   await modal.getByText('查询发送状态').click();await modal.getByText(/终端收件待确认/).waitFor();
   for(const message of ['验证码错误','验证码过期','身份已核验']){
    await modal.locator('[autocomplete=one-time-code]').fill('123456');
    await modal.getByText('验证身份',{exact:true}).click();
    await modal.getByText(new RegExp(message)).waitFor();
    if(message==='验证码过期')await request();
   }
   assert.equal(binds,2);await ok();await p.locator('#toast').filter({hasText:'已核对脱敏回读'}).waitFor();
   assert.equal(binds,3);assert.equal(checks,3);
  }
  assert.equal((await f.request('/api/lock/phone')).body.masked,viewer?'155******03':'155******09');
  console.log({width,viewer,binds,sends,checks,offline:true});
 }finally{await p.close();await f.close();}
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||process.env.V6_CHROMIUM_PATH||process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 try{for(const width of [1440,390])for(const viewer of [false,true])await run(browser,width,viewer);}
 finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
