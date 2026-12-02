'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright'),{createFixture}=require('../tests/helpers/v6-studio-fixture');
(async()=>{
 const f=await createFixture({count:0}),browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const original='组合【原组合】任一：精选评分前10且换手率>=2%且股价>=8元且排除ST';
  const added=await f.request('/api/research/evidence-workbench','POST',{action:'save-template',raw:original,expectedRevision:0,requestId:'graphic-workspace-qa'});
  assert.equal(added.body.ok,true,JSON.stringify(added.body));
  for(const width of [1440,390]){
   const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
   await ctx.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},f.token);
   const page=await ctx.newPage();page.setDefaultTimeout(10000);
   await page.goto('http://127.0.0.1:'+f.port+(width===390?'/m':'/'));
   const ui=page.locator('#fy-decision-query');await ui.waitFor({state:'attached'});await ui.locator('summary').first().click();
   const originalButton=ui.getByRole('button',{name:original,exact:true});
   for(let attempt=0;attempt<14&&!await originalButton.isVisible();attempt++){
    await ui.getByRole('button',{name:'读取共享模板'}).click();
    await originalButton.waitFor({timeout:900}).catch(()=>{});
   }
   const row=ui.getByRole('button',{name:original,exact:true}).locator('..');
   await row.getByRole('button',{name:'编辑条件'}).click().catch(async err=>{throw Error(err.message+' visible workspace '+(await ui.innerText()).slice(0,2400));});assert.equal(await ui.getByLabel('组合名称').inputValue(),'原组合');
   assert.equal(await ui.getByLabel('比较符',{exact:true}).count(),2);assert.equal(await ui.getByLabel('满足条件数').inputValue(),'任一');
   await row.getByRole('button',{name:'复制组合'}).click();assert.equal(await ui.getByLabel('组合名称').inputValue(),'原组合 副本');
   await ui.getByLabel('组合名称').fill('副本'+width);await ui.getByLabel('条件数值',{exact:true}).first().fill('4');
   await ui.getByRole('button',{name:'应用组合'}).click();const copy=ui.getByRole('button',{name:new RegExp('^组合【副本'+width+'】任一.*换手率>=4%.*排除ST')});
   for(let attempt=0;attempt<12&&!await copy.isVisible();attempt++){
    await ui.getByRole('button',{name:'保存本次条件'}).click();await copy.waitFor({timeout:900}).catch(()=>{});
   }
   assert.ok(await copy.isVisible(),await ui.innerText());
   await ctx.close();
  }
  const read=await f.request('/api/research/evidence-workbench?mode=templates');
  console.log(JSON.stringify({source:'native authenticated template endpoint and both browser routes, isolated test workspace',rows:read.body.result.templates.map(x=>x.raw),widths:[1440,390],savedIndependentCopies:true}));
 } finally{await browser.close();await f.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
