'use strict';
const assert=require('node:assert/strict');
async function checkCommandFocus(page){
 const failures=[];
 const trigger=page.getByRole('button',{name:'搜索股票与功能',exact:true});
 await trigger.focus();await trigger.click();
 let dialog=page.getByRole('dialog',{name:'全局搜索',exact:true});
 let input=dialog.getByRole('searchbox');
 await input.fill('工作区');
 await page.keyboard.press('Control+k');
 dialog=page.getByRole('dialog',{name:'全局搜索',exact:true});input=dialog.getByRole('searchbox');
 if(await input.inputValue()!=='工作区')failures.push('repeat shortcut cleared draft');
 await page.keyboard.press('Escape');
 if(!await trigger.evaluate(node=>node===document.activeElement))failures.push('close lost original trigger');
 let release,observed;
 const gate=new Promise(resolve=>{release=resolve;}),seen=new Promise(resolve=>{observed=resolve;});
 const handler=async route=>{const response=await route.fetch();observed();await gate;await route.fulfill({response});};
 await page.route('**/api/config',handler);
 try{
  await trigger.click();await seen;
  dialog=page.getByRole('dialog',{name:'全局搜索',exact:true});input=dialog.getByRole('searchbox');
  await input.focus();await page.keyboard.press('Tab');await page.keyboard.press('Tab');
  const before=await page.evaluate(()=>{window.__focusBefore=document.activeElement;return {text:document.activeElement.textContent,inResults:!!document.activeElement.closest('.fy-command-results')};});
  assert.ok(before.inResults,'Tab must reach an actual destination');
  const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/config');release();await response;
  // Let the original promise consumer paint, without extending a business timeout.
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  if(!await page.evaluate(()=>document.activeElement===window.__focusBefore&&window.__focusBefore.isConnected))failures.push('late favorites detached focused destination');
  await input.focus();assert.equal(await input.inputValue(),'');
  await page.keyboard.press('Escape');
 }finally{release();await page.unroute('**/api/config',handler);await page.evaluate(()=>{delete window.__focusBefore;});}
 const identity=page.getByRole('button',{name:'账户与授权',exact:true});
 await identity.focus();await identity.click();
 await page.getByRole('dialog',{name:'身份与访问',exact:true}).waitFor();
 await page.keyboard.press('Control+k');
 await page.getByRole('dialog',{name:'全局搜索',exact:true}).waitFor();
 await page.keyboard.press('Escape');
 if(!await identity.evaluate(node=>node===document.activeElement))failures.push('replaced identity lost original trigger');
 assert.deepEqual(failures,[]);
}
module.exports={checkCommandFocus};
if(require.main===module)(async()=>{
 const {chromium}=require('playwright');const {createFixture}=require('../../tests/helpers/v6-studio-fixture');
 const server=await createFixture({count:10,barEndAtLatestSession:true}),browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{for(const width of [1440,390]){const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});const origin='http://127.0.0.1:'+server.port,errors=[],external=[];
 await context.route('**/*',route=>{if(new URL(route.request().url()).origin===origin)return route.continue();external.push(route.request().url());return route.abort();});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
 try{await page.goto(origin+(width===390?'/m':'/'));await page.locator('.fy-gate input[name=password]').fill(server.password);await page.getByRole('button',{name:'进入绯曜',exact:true}).click();await page.locator('.fy-product-title h1').waitFor();await checkCommandFocus(page);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log(JSON.stringify({width,checks:4,passed:true,externalRequests:0,pageErrors:0,physicalDevice:false}));}finally{await context.close();}
 }}finally{await browser.close();await server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
