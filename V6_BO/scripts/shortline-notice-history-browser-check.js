'use strict';
// Exercise the retained ledger and HTTP projection with two historical receipts.
// The retired device channel must stay inactive, even for pending work.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');

async function check(){
 const day='2026-11-30',now=Date.parse(day+'T16:00:01+08:00');
 const f=await createFixture({count:1,clockOffsetMs:now+240000-Date.now()});
 let browser;
 try{
  const {tickWebNotices}=await import('../src/research/shortline/web-notices.mjs');
  const {settingsAt}=await import('../public/nova/shortline/settings.mjs');
  const origin='http://127.0.0.1:'+f.port,root=path.join(f.tmp,'data','shortline-research');
  const config={...settingsAt({}),dailyReviewTime:'16:00'};
  const fixture={root,dir:root,book:'main',now,day,primary:true,tradingDay:true,state:{
   scope:'live',settingsHistory:[{version:1,effectiveAt:'2026-11-01T00:00:00Z',config}]
  }};
  await tickWebNotices(fixture);
  const file=path.join(root,'research-notices-v1.json');
  const ledger=JSON.parse(fs.readFileSync(file)),id=ledger.notices[0].id;
  ledger.expiredDeviceAttempts=[429,410].map((status,i)=>({
   attemptId:require('node:crypto').randomUUID(),channel:'web-push',day,noticeIds:[id],
   attemptedAt:now+180000*i,recordedAt:now+180000*i+1,disposition:'gateway-response',status,
   endpoint:'IsolatedBrowserReceipt'
  }));
  const original=JSON.stringify(ledger);
  fs.writeFileSync(file,original);
  const repeat=await tickWebNotices({...fixture,now:now+180002,sendPush:()=>assert.fail('retired sender')});
  assert.equal(repeat.generated,0);assert.equal(repeat.messages,undefined);
  assert.equal(fs.readFileSync(file,'utf8'),original);
  const endpoint=origin+'/api/research/shortline',read=(token,book='main')=>fetch(endpoint,{headers:{
   ...(token?{Authorization:'Bearer '+token}:{}),'X-V6-Research-View':'notices','X-V6-Research-Book':book
  }});
  const deniedRoles=[];
  for(const [role,token] of [['anonymous',''],['viewer',f.viewerToken]]){
   const blocked=await read(token),denial=await blocked.json();
   // The application lock may return its ordinary JSON lock envelope with HTTP 200.
   if(blocked.status===200)assert.equal(denial.locked,true);
   else assert.ok([401,403,423].includes(blocked.status));
   assert.ok(denial.ok!==true&&denial.result===undefined);
   assert.doesNotMatch(JSON.stringify(denial),/attemptId|IsolatedBrowserReceipt/);
   deniedRoles.push({role,http:blocked.status,returnedData:false,locked:denial.locked===true});
  }
  const response=await read(f.token);assert.equal(response.status,200);
  const view=(await response.json()).result;
  assert.equal(view.devices,0);assert.deepEqual(view.notices[0].deliveryAttempts.map(a=>a.gatewayStatusCode),[429,410]);
  const other=await read(f.token,'demo');assert.equal(other.status,200);assert.deepEqual((await other.json()).result.notices,[]);
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  const receipts=[];
  for(const width of [1366,390]){
   const context=await browser.newContext({viewport:{width,height:860},serviceWorkers:'block'});
   try{
    await context.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},f.token);
    const external=[];
    await context.route('**/*',r=>{
     const url=new URL(r.request().url());
     if(['http:','https:'].includes(url.protocol)&&url.origin!==origin){external.push(url.hostname);return r.abort();}
     return r.continue();
    });
    const page=await context.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(18000);
    const route='/nova/index.html'+'#/lab/shortline-settings';
    await page.goto(origin+route,{waitUntil:'domcontentloaded'});
    await page.locator('[data-read-research-notices]').click();
    assert.equal(await page.locator('[data-enable-research-notify]').count(),0);
    const dialog=page.locator('dialog[open]');
    const summary=dialog.getByText('投递尝试（2）',{exact:true});await summary.click();
    const details=summary.locator('xpath=parent::details');
    assert.deepEqual(await details.locator('ol li').allTextContents().then(rows=>rows.map(s=>Number(s.match(/HTTP (\d+)/)[1]))),[429,410]);
    await details.getByText('设备送达及已读均未确认。').waitFor();
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    if(process.env.V6_UI_QA_DIR){
     fs.mkdirSync(process.env.V6_UI_QA_DIR,{recursive:true});
     await page.screenshot({path:path.join(process.env.V6_UI_QA_DIR,'notice-attempts-'+width+'.png')});
    }
    receipts.push({width,route,gatewayResponses:[429,410],visibleAttempts:2,externalRequests:external.length,physicalDevice:false});
   }finally{await context.close();}
  }
  assert.equal(fs.readFileSync(file,'utf8'),original);
  process.stdout.write(JSON.stringify({historicalFixture:true,editorHttp:response.status,remainingDevices:view.devices,deniedRoles,unauthorizedLeak:false,browser:receipts},null,2)+'\n');
 }finally{await browser?.close();await f.close();}
}
check().catch(e=>{process.stderr.write(e.stack+'\n');process.exitCode=1;});
