'use strict';
// Local fixture. Change authority while a private history request is pending;
// a role-only state response deliberately has no usable quote.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
async function run(){
 const f=await createFixture({count:2});
 const origin='http://127.0.0.1:'+f.port,views=[],errors=[];
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  for(const [route,width] of [['/',1440],['/m',390]]){
   const page=await browser.newPage({serviceWorkers:'block',viewport:{width,height:900}});
   page.setDefaultTimeout(12000);
   let transition=false,writes=0,release;
   const held=new Promise(resolve=>{release=resolve});
   page.on('pageerror',e=>errors.push(e.message.slice(0,100)));
   await page.route('**/*',async r=>{
    const req=r.request(),url=new URL(req.url());
    if(url.origin!==origin)return r.abort();
    if(req.method()!=='GET'){writes++;return r.abort();}
    if(url.pathname==='/api/push-log'){
     if(url.searchParams.has('only'))await held;
     return r.fulfill({json:{ok:true,log:[{title:'隔离记录甲',msg:'隔离回执',deliveryStatus:'gateway-accepted',gatewayAccepted:true}]}}).catch(()=>{});
    }
    if(transition&&url.pathname==='/api/state')return r.fulfill({json:{sessionRole:'view'}});
    return r.continue();
   });
   await page.addInitScript(([edit,view])=>{
    localStorage.setItem('qd_device',sessionStorage.view?view:edit);
    localStorage.setItem('qd_role',sessionStorage.view?'view':'edit');
   },[f.token,f.viewerToken]);
   await page.goto(origin+route,{waitUntil:'domcontentloaded'});
   await page.locator('#logRows').getByText('隔离记录甲',{exact:true}).waitFor({state:'attached'});
   const pending=page.waitForRequest(req=>req.url().includes('/api/push-log?')&&req.url().includes('only=sent'));
   await page.locator('#logTabs [data-f="ok"]').evaluate(b=>b.click());
   await pending;
   transition=true;
   await page.evaluate(()=>window.TianShuAPI.refresh('focus'));
   release();
   await page.getByRole('button',{name:'重新读取',exact:true}).waitFor();
   assert.doesNotMatch(await page.locator('body').textContent(),/隔离记录甲/);
   assert.equal(await page.locator('#holdingRows,#logRows,#testPush,#riskCheck,#prefForm').count(),0);
   const oldWrite=await page.evaluate(async()=>
    (await TianShuAPI.holdingsAction("add",{code:"600000",cost:10,shares:100})).status);
   assert.equal(oldWrite,'error');
   transition=false;
   await page.evaluate(()=>{sessionStorage.view='1'});
   await page.getByRole('button',{name:'重新读取',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('#prefOn')?.indeterminate===true);
   assert.doesNotMatch(await page.locator('body').textContent(),/隔离记录甲/);
   assert.equal(writes,0);
   views.push({route,width,missingQuote:true,cleared:true,lateHistoryRejected:true,viewerRestored:true,writes});
   await page.close();
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({isolated:true,views}));
 }finally{await browser?.close();await f.close();}
}
run().catch(e=>{console.error(e.stack);process.exitCode=1});
