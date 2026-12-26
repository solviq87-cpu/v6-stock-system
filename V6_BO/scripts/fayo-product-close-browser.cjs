#!/usr/bin/env node
'use strict';
// Native server and native UI, with explicit synthetic archived messages only.
// The shared fixture denies external egress; this never dispatches a message.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
async function run(){
 const out=process.env.FAYO_PRODUCT_QA_DIR;
 if(out)fs.mkdirSync(out,{recursive:true});
 const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 assert.equal(source.split(anchor).length,2,'one disposable fixture anchor');
 const rows=[{title:'合成错误日期记录',status:'✅ 已送达',channel:'飞书·私密',time:'2026-02-30T09:30:00+08:00',
  sentAt:'2026-12-01T24:00:00Z',text:'结论：隔离历史夹具，不外发。\n风险：原时间不可验证。'},
 {title:'合成有效历史记录',status:'✅ 已送达',channel:'飞书·私密',code:'000001',time:'2026-03-02T09:30:00+08:00',
  text:'结论：隔离历史夹具，不外发。\n依据：原始代码 000001。\n风险：历史记录不是当前机会。'}];
 let fixture,browser;
 const results=[];
 try{
  fixture=await createFixture({count:12,serverSource:source.replace(anchor,anchor+'PUSH_LOG.splice(0,PUSH_LOG.length,...'+JSON.stringify(rows)+');')});
  const actual=await fixture.request('/api/push-log?n=200');
  assert.equal(actual.status,200);assert.equal(actual.body.log.length,2);
  assert.equal(actual.body.log[0].time,rows[0].time,'HTTP preserves original evidence instead of normalizing it');
  assert.equal(actual.body.log[0].receiverConfirmed,false);
  assert.equal((await fixture.request('/api/lock/status','GET',null,fixture.viewerToken)).body.role,null,'historical viewer has no current role');
  const denied=await fixture.request('/api/push-log?n=200','GET',null,fixture.viewerToken);
  assert.equal(denied.status,403);assert.equal(denied.body.locked,true);
  assert.notEqual(denied.body?.ok,true,'notification history remains private');
  assert.equal(denied.body?.log,undefined,'viewer receives no private records');
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
  const origin='http://127.0.0.1:'+fixture.port;
  for(const width of [1440,390]){
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
   await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   await context.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},fixture.token);
   const page=await context.newPage(),errors=[],reads=[],requestIds=new WeakMap();let requestCount=0;
   page.on('request',r=>{if(new URL(r.url()).pathname==='/api/push-log'&&r.method()==='GET')requestIds.set(r,++requestCount);});
   page.on('pageerror',e=>errors.push(e.message));
   page.on('response',r=>{if(new URL(r.url()).pathname==='/api/push-log'&&r.request().method()==='GET')reads.push(r.status());});
   await page.goto(origin+'/nova/index.html'+'#/inbox/push');
   const invalid=page.locator('.fy-push-record').filter({has:page.getByRole('heading',{name:'合成错误日期记录',exact:true})});
   await invalid.waitFor();
   assert.match(await invalid.innerText(),/流水时间 时间未知/);
   await invalid.getByText('完整记录及时间依据',{exact:true}).click();
   const send=invalid.locator('dt').filter({hasText:'发送时间'}).locator('xpath=following-sibling::dd[1]');
   assert.equal(await send.innerText(),'时间未知');
   assert.match(await invalid.innerText(),/未取得设备回执/);
   if(out)await page.getByRole('heading',{name:'投递追踪',exact:true}).locator('xpath=..').screenshot({path:path.join(out,'invalid-notification-time-'+width+'.png')});
   await page.locator('input[name=push-day]').fill('2026-03-02');
   await page.locator('input[name=push-day]').dispatchEvent('change');
   await page.getByRole('heading',{name:'合成有效历史记录',exact:true}).waitFor();
   assert.equal(await page.getByRole('heading',{name:'合成错误日期记录',exact:true}).count(),0,'impossible date cannot enter a normalized date filter');
   const beforeReload=requestCount,reloaded=page.waitForResponse(r=>(requestIds.get(r.request())||0)>beforeReload&&new URL(r.url()).pathname==='/api/push-log'&&r.request().method()==='GET');
   await page.getByRole('button',{name:'重新读取',exact:true}).click();const reloadReceipt=await (await reloaded).json();assert.equal(reloadReceipt.ok,true);assert.equal(reloadReceipt.log.length,2);assert.equal(reloadReceipt.log[0].time,rows[0].time);
   await page.getByRole('heading',{name:'合成有效历史记录',exact:true}).waitFor();
   assert.match(await page.locator('.fy-push-history').innerText(),/000001/);
   assert.equal(await page.locator('body').evaluate(el=>el.scrollWidth>innerWidth),false,'no document horizontal overflow');
   // The original history subtree is replaced by normal reload/SSE. Capture
   // its stable original panel; all live record and request assertions remain.
   if(out)await page.getByRole('heading',{name:'投递追踪',exact:true}).locator('xpath=..').screenshot({path:path.join(out,'filtered-notification-history-'+width+'.png')});
   assert.deepEqual(errors,[]);assert.ok(reads.length>=2&&reads.every(s=>s===200),'completed native GETs are observed');
   results.push({width,nativeHistoryReads:reads.length,impossibleTime:'unknown',validCode:'000001',dateFilter:'2026-03-02',deviceReceipt:'unconfirmed',reloadCompleted:true,reloadRequestId:requestCount,errors});
   await context.close();
  }
  const result={scope:'isolated-native-server-and-PC-mobile-browser-viewports',sourceBase:process.env.FAYO_SOURCE_SHA||null,
   actualDevice:false,externalMessages:0,http:{history:actual.status,viewerStatus:denied.status,viewerDenied:denied.body?.ok!==true},results};
  if(out)fs.writeFileSync(path.join(out,'product-browser.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify(result));
 }finally{await browser?.close();await fixture?.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
