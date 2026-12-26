'use strict';
// No probe route is called. After cancellation on the stock page, only the
// response object returned to the readout code is replaced in browser memory.
// All non-GETs are blocked and counted. The fixture has no external transport.
const path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
(async()=>{
 const f=await createFixture({count:1,extraGuard:"require('node:net').Socket.prototype.connect=function(){throw Error('offline')}"});
 const base='http://127.0.0.1:'+f.port;
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||'/usr/bin/chromium',args:['--disable-background-networking']});
 const report={node:process.version,browser:b.version(),scope:'UI and readback of three synthetic envelopes per size. Cancellation on original interface. No probe POST or transport, no private settings, no actual delivery.',samples:[],probeRequests:0,externalRequests:0,serverWrites:0};
 try{
 for(const width of [390,1366])for(const role of ['edit','view']){
  const p=await b.newPage({serviceWorkers:'block',viewport:{width,height:width===390?844:900},isMobile:width===390,hasTouch:width===390});
  p.setDefaultTimeout(15000);
  await p.addInitScript(({key,role})=>{localStorage.setItem('qd_device',key);localStorage.setItem('qd_role',role);},{key:role==='edit'?f.token:f.viewerToken,role});
  const sample={role,width,events:[],reads:0,blockedWrites:[],uncaught:[]};
  report.samples.push(sample);
  let records=[],testActive=false;
  p.on('pageerror',e=>sample.uncaught.push(e.message.slice(0,120)));
  await p.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==base){report.externalRequests++;return route.abort();}
   if(url.pathname==='/api/test-push'){report.probeRequests++;return route.abort();}
   if(req.method()!=='GET'){sample.blockedWrites.push(url.pathname);return route.abort();}
   if(testActive&&url.pathname==='/api/push-log'){
    sample.reads++;
    return route.fulfill({status:200,json:{ok:true,count:records.length,shown:records.length,sentToday:0,log:records}});
   }
   return route.continue();
  });
  await p.goto(base+(width===390?'/m':'/'),{waitUntil:'domcontentloaded'});
  await p.locator('body:not(.booting)').waitFor({timeout:45000});
  let side=p.locator('.desk-side');
  if(!await side.isVisible()){
   await p.locator('#menuBtn').click();side=p.locator('#sideDrawer');await p.waitForTimeout(450);
  }
  const header=side.locator('.dgroup').filter({has:p.locator('[data-go=push]')}).first().locator('.dgroup-head');
  if(await header.getAttribute('aria-expanded')!=='true')await header.click();
  await side.locator('[data-go=push]').first().click();
  const notice=p.locator('#view-push > .notice.red').first(),button=p.locator('#testPush');
  await notice.waitFor();
  sample.banner=await notice.innerText();sample.enabled=await button.isEnabled();
  if(role==='view'){assert.equal(sample.enabled,false);await p.close();continue;}
  assert.ok(sample.enabled);
  await button.click();await p.locator('#modalCancel').waitFor();
  sample.question=await p.locator('#modalBody').innerText();
  assert.match(sample.question,/私密/);assert.match(sample.question,/实发/);
  await p.locator('#modalCancel').click();await p.locator('#modalBack').waitFor({state:'hidden'});
  assert.equal(report.probeRequests,0);
  sample.cancelledWithoutRequest=true;
  // There is no message or recipient. This local function supplies only UI inputs.
  await p.evaluate(()=>{
    window.readoutCounts=0;
    window.TianShuAPI.testPush=async()=>{window.readoutCounts++;return window.readoutObject};
  });
  testActive=true;
  for(const [state,wire,expected] of [
    ['accepted',{deliveryStatus:'gateway-accepted',gatewayAccepted:true,attemptFailed:false},'网关已受理'],
    ['rejected',{deliveryStatus:'not-sent',gatewayAccepted:false,attemptFailed:false,status:'gateway-rejected'},'网关已拒绝'],
    ['unknown',{deliveryStatus:'unconfirmed',gatewayAccepted:null,attemptFailed:false},'送达结果未知']
  ]){
   const ok=state==='accepted';
   const d={ok,channel:'飞书·私密',mask:'xx****',time:'2026/12/25 10:01:03',gatewayStatus:state,tip:ok?'':'隔离结果'};
   await p.evaluate(data=>{window.readoutObject={status:data.ok?'ok':'error',data};},d);
   const prior=sample.reads;
   records.unshift({...wire,ts:Date.parse('2026-12-25T10:01:03+08:00'),msg:'isolation-'+state,channel:'fixture'});
   await button.click();await p.locator('#modalOk').click();
   await p.waitForFunction(label=>document.querySelector('#privateProbeReceipt').textContent.includes(label),expected);
   await p.waitForFunction(label=>document.querySelector('#logRows').textContent.includes(label),'isolation-'+state);
   await p.waitForFunction(()=>!document.querySelector('#testPush').disabled);
   const count=await p.evaluate(()=>window.readoutCounts),rows=await p.locator('#logRows tr').count();
   const event={state,input:d,receipt:await p.locator('#privateProbeReceipt').innerText(),rows,reads:sample.reads-prior,inMemoryInputs:count,top:await p.locator('#logRows tr').first().innerText()};
   sample.events.push(event);
   assert.equal(rows,records.length);assert.equal(event.reads,1);assert.equal(count,records.length);
   assert.doesNotMatch(event.receipt,/已经送达|设备已收|设备已确认/);
  }
  assert.deepEqual(sample.uncaught,[]);
  await p.close();
 }
 assert.equal(report.probeRequests,0);assert.equal(report.externalRequests,0);
 report.ok=true;
 }finally{await b.close();await f.close();console.log(JSON.stringify(report,null,2));}
})().catch(err=>{console.error(err.message);process.exitCode=1;});
