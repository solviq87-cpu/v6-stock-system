'use strict';
// Run via Node/Playwright and local Chromium in an isolated network namespace.
// Only local fixtures are used and no account payload is printed.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {input,temporary,route,at}=require('./settlement-source-fixture.cjs');
async function check(browser,width){
 const temp=temporary();let host,page;
 const result={width,reads:0,submits:0,denied:0,corruptReads:0,external:0,otherWrites:0,errors:0};
 try{
  host=await temp.open();const origin='http://127.0.0.1:'+host.port;
  const read=async accountId=>{
   const response=await host.request(route,'POST',{accountId,action:'read'});
   assert.equal(response.status,200);assert.equal(response.body?.brokerConnected,false);
   return response.body.result;
  };
  const other=await read('pool'),before=await read('pre');
  page=await browser.newPage({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390,
   serviceWorkers:'block',timezoneId:'Asia/Shanghai'});
  page.setDefaultTimeout(12000);
  await page.addInitScript(token=>{localStorage.qd_device=token;localStorage.qd_role='edit';},host.token);
  await page.clock.install({time:at});
  page.on('pageerror',()=>result.errors++);
  let damage=true;
  await page.route('**/*',async r=>{
   const req=r.request(),u=new URL(req.url());
   if(u.origin!==origin){result.external++;return r.abort();}
   if(req.method()==='GET')return r.continue();
   if(u.pathname!==route||req.method()!=='POST'){result.otherWrites++;return r.abort();}
   const body=req.postDataJSON();
   if(body.accountId!=='pre'||!['settle','read','reconcile'].includes(body.action)){
    result.otherWrites++;return r.abort();
   }
   if(body.action==='settle'){result.submits++;return r.continue();}
   result.reads++;
   if(body.action==='read'&&result.submits===1&&damage){
    const response=await r.fetch(),payload=await response.json();
    const event=payload.result.corporateEvents.find(x=>x.eventId==='payment-a');
    if(width===390)event.sourceReceipt.cashDelta++;
    else event.requestHash='e'.repeat(64);
    damage=false;result.corruptReads++;
    return r.fulfill({response,json:payload});
   }
   return r.continue();
  });
  await page.goto(origin+'/nova/index.html#/assets/authority?focus=settlement-pre',{waitUntil:'domcontentloaded'});
  const main=page.locator('main');
  const field=main.locator('input[name=settlement]');await field.waitFor();
  assert.equal(await main.locator('select[name=accountId]').inputValue(),'pre');
  const first=input({sourceReceipt:{cashDelta:10.03,quality:{confirmed:true}},note:'本地凭据'});
  async function post(settlement,reply,status){
   await field.setInputFiles({name:'local-statement.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(settlement))});
   await main.getByRole('button',{name:'预览权益结算'}).click();
   const dialog=page.getByRole('alertdialog',{name:'导入权益结算'});
   await dialog.waitFor();assert.match(await dialog.innerText(),/pre · 账户版本/);
   const waiting=page.waitForResponse(r=>new URL(r.url()).pathname===route&&r.request().method()==='POST'&&r.request().postDataJSON().action==='settle');
   await dialog.getByRole('button',{name:'确认执行'}).click();
   const response=await waiting;assert.equal(response.status(),status);
   if(status!==200||result.submits===1){
    await dialog.getByText(reply).first().waitFor();
    if(status!==200)result.denied++;
    if(result.submits===1)assert.doesNotMatch(await main.innerText(),/权益结算已入账|未重复入账/);
    await dialog.getByRole('button',{name:'取消'}).click();
   }else{
    await dialog.waitFor({state:'detached'});
    await main.getByText(reply).first().waitFor();
   }
  }
  await post(first,/结算回执未匹配/,200);
  const committed=await read('pre');
  assert.equal(committed.revision,before.revision+1);
  assert.equal(Math.round(committed.account.cash*100)-Math.round(before.account.cash*100),1003);
  await post(first,/未重复入账/,200);
  await post({...first,eventId:'renamed',actionId:'replacement'},/已记账|重复入账/,400);
  await post({...first,eventId:'invalid',sourceRecordId:'invalid',sourceReceipt:{cashDelta:12}},/已知证据/,400);
  assert.equal((await read('pre')).fingerprint,committed.fingerprint);
  await post(input({eventId:'payment-b',sourceRecordId:'receipt-b',cashDelta:1.02}),/权益结算已入账/,200);
  const final=await read('pre');
  assert.equal(final.revision,before.revision+2);
  assert.equal(Math.round(final.account.cash*100)-Math.round(before.account.cash*100),1105);
  assert.equal((await read('pool')).fingerprint,other.fingerprint);
  result.overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
  assert.equal(result.overflow,false);
  assert.equal(result.external+result.otherWrites+result.errors,0);
  assert.deepEqual([result.submits,result.denied,result.corruptReads],[5,2,1]);
  return result;
 }catch(error){
  if(page)console.error(JSON.stringify({...result,dialog:await page.getByRole('alertdialog').count()}));
  throw error;
 }finally{await page?.close();await host?.close();temp.close();}
}
async function main(){
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 try{console.log(JSON.stringify({isolated:true,brokerConnected:false,views:[await check(browser,1440),await check(browser,390)]}));}
 finally{await browser.close();}
}
if(require.main===module)main().catch(error=>{console.error(error.name,error.message.slice(0,145));process.exitCode=1;});
