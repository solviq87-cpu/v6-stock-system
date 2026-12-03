#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require('playwright');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const {checkAccountProtection}=require('../tests/helpers/account-protection-browser.cjs');
async function run(){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-cost-ui-')),clockFile=path.join(temp,'clock');
 const now=Date.parse('2026-11-16T10:00:00+08:00'),day='2026-11-16',out=process.env.FAYO_PRODUCT_QA_DIR;
 fs.writeFileSync(clockFile,String(now));if(out)fs.mkdirSync(out,{recursive:true});
 let fixture,browser;const results=[];
 try{
  fixture=await createFixture({count:12,clockFile});
  async function call(action,extra={}){
   const r=await fixture.request('/api/research/order-account','POST',{accountId:'pool',action,...extra});
   assert.equal(r.body?.ok,true,action+': '+r.body?.error);return r.body.result;
  }
  const opening=await call('read');
  assert.deepEqual(opening.account.positions,{},'isolated fixture starts from its own empty migrated account');
  assert.ok(opening.account.cash>2205);
  await call('submit',{order:{orderId:'product-cost-buy',symbol:'000001',side:'buy',quantity:200,limitPrice:11,tradeDate:day}});
  for(let i=0;i<2;i++)await call('fill',{orderId:'product-cost-buy',eventId:'product-cost-fill-'+i,
   quote:{symbol:'000001',tradeDate:day,timestamp:now,source:'simulated',suspended:false,tradable:true,
    volumeUnit:'shares',volume:(i+1)*10000,price:10+i,lowerLimit:9,upperLimit:12}});
  const before=await call('read'),position=before.account.positions['000001'];
  assert.equal(position.quantity,200);assert.equal(position.lots.length,2);
  assert.deepEqual(position.lots.map(l=>l.cost),[1005,1105]);
  const revision=before.revision,events=before.account.events.length;
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
  const origin='http://127.0.0.1:'+fixture.port;
  for(const width of [1440,390]){
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),writes=[],errors=[];
   await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   await context.addInitScript(({token,now})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');const D=Date;globalThis.Date=class extends D{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};},{token:fixture.token,now});
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   page.on('request',request=>{if(new URL(request.url()).pathname==='/api/research/order-account'){const body=request.postDataJSON();if(!['read','reconcile'].includes(body.action))writes.push(body.action);}});
   await page.goto(origin+(width===390?'/m':'/')+'#/assets/authority');
   await page.getByRole('button',{name:'读取账户',exact:true}).click();
   await page.getByText('主账户已读取 · 原始账务与委托相互核对。',{exact:true}).waitFor();
   const holdings=page.locator('.fy-operations table').first(),row=holdings.locator('tbody tr').filter({has:page.getByRole('button',{name:'000001',exact:true})});
   assert.match(await row.innerText(),/2,110\.00/,'native lot cost must be visible, including each fee exactly once');
   await row.getByText('2 批',{exact:true}).click();
   assert.match(await row.innerText(),/1,005\.00/);assert.match(await row.innerText(),/1,105\.00/);
   if(process.env.FAYO_EXPECT_POSITION_READOUT==='1'){
    assert.equal(await row.locator('td').nth(4).innerText(),'0');
    assert.equal(await row.locator('td').nth(7).innerText(),'0');
    await page.getByText(/原账务核验 2026-11-16/).waitFor();
   }else await page.getByText(/可卖数量未知：/).waitFor();
   if(process.env.FAYO_EXPECT_RULE_EXPLANATION==='1'){
    const rules=page.locator('[data-rule-explanation]');await rules.locator('summary').first().click();
    assert.match(await rules.innerText(),/制度影子参考/);assert.equal(await rules.locator('details').count(),11);
    assert.match(await rules.innerText(),/来源晚于该时点 · 仅后验参考/,'a November replay cannot claim December-observed documents were then known');
    await rules.locator('details').first().locator('summary').click();
    assert.match(await rules.getByRole('link',{name:'查看交易所官方原件',exact:true}).first().getAttribute('href'),/^https:\/\/www\.sse\.com\.cn\//);
    assert.match(await rules.innerText(),/官方原件字节 SHA-256/);assert.match(await rules.innerText(),/实际通道及证券状态未认证/);
    if(out)await rules.screenshot({path:path.join(out,'authority-rule-source-'+width+'.png')});
   }
   if(out)await holdings.screenshot({path:path.join(out,'authority-lot-cost-'+width+'.png')});
   assert.deepEqual(writes,[],'read UI cannot mutate authoritative ledger');assert.deepEqual(errors,[]);
   results.push({width,quantity:200,cost:2110,lots:2,actualAccountWrites:writes.length,
    ruleExplanationTested:process.env.FAYO_EXPECT_RULE_EXPLANATION==='1',errors});await context.close();
  }
  const after=await call('read');assert.equal(after.revision,revision);assert.equal(after.account.events.length,events);
  const protection=await checkAccountProtection({browser,output:out});
  const result={scope:'native-HTTP-simulated-fills-to-original-authority-UI',actualDevice:false,realTrades:0,externalMessages:0,revisionUnchanged:true,results,protection};
  if(out)fs.writeFileSync(path.join(out,'authority-cost-browser.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 }finally{await browser?.close();await fixture?.close();fs.rmSync(temp,{recursive:true,force:true});}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
