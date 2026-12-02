'use strict';
// Run from the candidate repository root. Only the original disposable private-mailbox
// fixture is involved. This verifier records statuses and counts, never credentials.
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const {createPrivateMailboxFixture}=require(path.resolve('V6_BO/tests/helpers/v6-private-mailbox-fixture'));
function latch(){
 let resolve;
 const promise=new Promise(done=>{resolve=done;});
 return {resolve,promise};
}
async function bounded(promise,label){
 let timer;
 try{
  return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),9000);})]);
 }finally{clearTimeout(timer);}
}
async function check(browser,width,{failFollowup=false}={}){
 const server=await createPrivateMailboxFixture(),context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
 const held=latch(),release=latch(),delivered=latch(),nextGet=latch();
 try{
  const page=await context.newPage();page.setDefaultTimeout(10000);
  const base='http://127.0.0.1:'+server.port;
  await page.goto(base+(width===390?'/m':'/')+'#/settings/channels');
  await page.locator('.fy-gate input[name=password]').fill(server.password);
  await page.getByRole('button',{name:'进入绯曜',exact:true}).click();
  const form=heading=>page.locator('form').filter({has:page.getByRole('heading',{name:heading,exact:true})});
  const initial=form('私密飞书配置'),pending=form('确认新的私密接收通道');
  await initial.getByLabel('机器人地址',{exact:true}).fill('https://open.feishu.cn/open-apis/bot/v2/hook/fixture-private-channel');
  await initial.getByLabel('当前编辑口令').fill(server.password);
  await initial.getByRole('button',{name:'保存',exact:true}).click();
  await initial.getByRole('button',{name:'确认保存',exact:true}).click();
  await pending.waitFor();const code=server.readCode();
  await page.reload();await pending.waitFor();
  let capture=true,watchNext=false,reads=0,failNext=false,failedReads=0;
  await page.route('**/api/settings/feishu',async route=>{
   if(route.request().method()==='POST'&&failFollowup){
    const response=await route.fetch();
    failNext=response.status()===422;
    return route.fulfill({response});
   }
   if(route.request().method()!=='GET')return route.continue();
   reads++;
   if(capture){
    capture=false;
    const response=await route.fetch();held.resolve();
    await release.promise;
    await route.fulfill({response});delivered.resolve();
   }else if(failNext){
    failNext=false;failedReads++;
    await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({ok:false,error:'isolated read unavailable'})});
   }else if(watchNext){
    watchNext=false;
    const response=await route.fetch();await route.fulfill({response});nextGet.resolve();
   }else await route.continue();
  });
  await context.setOffline(true);await context.setOffline(false);
  await bounded(held.promise,'reconnect did not fetch authoritative settings');
  const password=pending.getByLabel('候选机器人中的六位确认码');
  await password.fill(code==='000000'?'000001':'000000');
  await pending.getByRole('button',{name:'保存',exact:true}).click();
  const rejected=page.waitForResponse(r=>r.url().endsWith('/api/settings/feishu')&&r.request().method()==='POST');
  await pending.getByRole('button',{name:'确认保存',exact:true}).click();
  const response=await rejected;
  const {code:reason}=await response.json();
  assert.equal(reason,'FEISHU_CONFIRMATION_FAILED');
  const receipt=page.getByText('候选通道确认码错误。',{exact:true});
  await receipt.waitFor();release.resolve();await bounded(delivered.promise,'held settings read did not complete');
  await receipt.waitFor();
  if(failFollowup){
   assert.equal(failedReads,1);
   const current=(await server.request('/api/settings/feishu')).body;
   assert.equal(current.private.configured,false);
   return {width,reason,httpStatus:response.status(),settingsReads:reads,oldResponseReleased:true,injectedReadStatus:503,
    rejectedMessageVisible:true,newPrivateChannelActive:current.private.configured};
  }
  const config=(await server.request('/api/config')).body;
  const key=Object.keys(config.cfgSet).find(k=>config.cfgSet[k].kind==='bool');
  assert.ok(key);
  watchNext=true;
  const write=await server.request('/api/config','POST',{[key]:!config.cfgSet[key].value,expectedRevision:config.revision});
  assert.equal(write.body.ok,true);
  await bounded(nextGet.promise,'remote edit config SSE did not lead to a settings read');
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  await receipt.waitFor();
  const authority=(await server.request('/api/settings/feishu')).body;
  assert.equal(authority.private.configured,false);
  return {width,reason,httpStatus:response.status(),settingsReads:reads,oldResponseReleased:true,configRevisionAdvanced:write.body.revision>config.revision,
   rejectionVisibleAfterAuthoritativeRead:true,newPrivateChannelActive:authority.private.configured};
 }finally{release.resolve();await context.close();await server.close();}
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const samples=[];for(const width of [1440,390])samples.push(await check(browser,width,{failFollowup:process.argv.includes('--failed-read')}));
  console.log(JSON.stringify({scope:'disposable-private-mailbox',node:process.version,browser:browser.version(),externalMessages:0,samples}));
 }finally{await browser.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
