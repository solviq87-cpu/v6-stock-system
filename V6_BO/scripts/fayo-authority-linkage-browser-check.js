'use strict';
// Real nova entry points and SSE; isolated synthetic transport only.
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {chromium}=require('playwright');
const fixture=require('./fayo-browser-check'),{server}=fixture;
const fallback=server.listeners('request')[0],streams=new Set();let stream=null,learning=17,learningReads=0,stateReads=0,pushVersion=1,historyReads=0,quantFailed=false,quantIncomplete=false;
server.removeAllListeners('request');
server.on('request',(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/api/stream'){
  stream=res;streams.add(res);res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'});res.write(': connected\n\n');
  res.on('close',()=>{streams.delete(res);if(stream===res)stream=null;});return;
 }
 if(path==='/api/learn-status'&&req.method==='GET'){
  learningReads++;res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:true,counts:{total:learning,pending:0,matured:learning,invalid:0}}));return;
 }
 if(path==='/api/state'){
  stateReads++;const value=fixture.state();value.snapshotSchemaVersion=1;value.sessionRole='edit';value.marketClock={day:fixture.phase==='empty'?'2026-11-15':'2026-11-13',trading:false};value.pushLogRevision={boot:1,revision:pushVersion};
  res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(value));return;
 }
 if(path==='/api/quant-picks'&&quantIncomplete){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:true,items:[],snapshotDay:'2026-11-13',snapshotRetained:true,isSnapshot:true,...(typeof quantIncomplete==='object'?quantIncomplete:{})}));return;}
 if(path==='/api/quant-picks'&&quantFailed){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:false,error:'合成策略读取暂不可用'}));return;}
 if(path==='/api/push-log'){
  historyReads++;const log=[{title:'合成流水'+pushVersion,ts:Date.now(),center:'market',kind:'risk',text:'仅用于本地联动验证',status:pushVersion===1?'已排队':'网关已受理',deliveryStatus:pushVersion===1?'queued':'gateway-accepted',gatewayAccepted:pushVersion!==1}];
  res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:true,log,count:1,shown:1,sentToday:0,replica:false}));return;
 }
 fallback(req,res);
});
const emit=type=>{assert.ok(stream);stream.write(`event: ${type}\nid: fayo1-${crypto.randomUUID()}\ndata: {}\n\n`);};
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;const cases=[];
 try{
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  const origin='http://127.0.0.1:'+server.address().port;
  for(const width of [390,1366]){
   fixture.phase='normal';learning=17;pushVersion=1;quantFailed=false;quantIncomplete=false;
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
   await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
   await context.addInitScript(()=>{localStorage.setItem('qd_device','fayo-synthetic-session');localStorage.setItem('qd_role','edit');});
   const page=await context.newPage();await page.goto(origin+(width===390?'/m':'/')+'#/opportunities/quant');
   await page.waitForFunction(()=>document.querySelectorAll('.fy-pool-board .fy-stock-card').length===8);
   fixture.phase='empty';emit('signal');
   await page.waitForFunction(()=>document.querySelectorAll('.fy-pool-board .fy-stock-card').length===0);
   assert.match(await page.locator('.fy-snapshot').innerText(),/2026[-/]11[-/]15/);
   fixture.phase='normal';emit('signal');await page.waitForFunction(()=>document.querySelectorAll('.fy-pool-board .fy-stock-card').length===8);
   cases.push({width,kind:'authoritative empty and restoration',oldRows:8,emptyRows:0,recoveredRows:8});
   quantFailed=true;emit('strategy');await page.waitForFunction(()=>document.querySelectorAll('.fy-pool-board .fy-stock-card').length===0);assert.match(await page.locator('.fy-main').innerText(),/暂不可用|未完成/);
   quantFailed=false;emit('strategy');await page.waitForFunction(()=>document.querySelectorAll('.fy-pool-board .fy-stock-card').length===8);
   cases.push({width,kind:'optional pool failure and recovery',failedCurrentRows:0,recoveredRows:8});
   const unproven=[{}, {count:0,completeForScope:false},{count:0,completeForScope:true,freezeUnavailable:true},{count:2,completeForScope:true},{count:null,completeForScope:true}];
   for(const metadata of unproven){
    quantIncomplete=metadata;const received=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/quant-picks');emit('strategy');const response=await received;await response.finished();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await page.locator('.fy-pool-board .fy-stock-card').count(),0);
    assert.doesNotMatch(await page.locator('.fy-main').innerText(),/当前范围已完成筛选，0只/,'missing, refused, unavailable, contradictory and null receipts cannot claim a completed zero');
    await page.waitForFunction(()=>/完整扫描回执|尚无该日策略归档/.test(document.querySelector('.fy-main')?.textContent||''));
   }
   quantIncomplete=false;emit('strategy');await page.waitForFunction(()=>document.querySelectorAll('.fy-pool-board .fy-stock-card').length===8);
   cases.push({width,kind:'retained empty metadata without scan receipt stays unknown',unprovenZeroRejected:true,negativeVariants:unproven,recoveredRows:8});
   await page.evaluate(()=>location.hash='#/lab/learning');await page.getByRole('button',{name:'已有学习进度',exact:true}).click();
   const matured=page.getByText('已成熟记录',{exact:true}).locator('..');await matured.getByText('17',{exact:true}).waitFor();
   const before=learningReads,completionStarted=performance.now();learning=18;emit('learning');await matured.getByText('18',{exact:true}).waitFor();const completionDelayMs=performance.now()-completionStarted;
   assert.equal(learningReads,before+1,'completion bypasses the closed-session cooldown once');
   await page.getByRole('button',{name:'历史K线样本',exact:true}).click();
   const hiddenBefore=learningReads;learning=19;const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/state');emit('learning');await response;
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   assert.equal(learningReads,hiddenBefore,'detached learning pane must not read its endpoint');
   await page.getByRole('button',{name:'已有学习进度',exact:true}).click();
   await page.getByRole('button',{name:'刷新云端数据',exact:true}).click();await matured.getByText('19',{exact:true}).waitFor();
   cases.push({width,kind:'background completion, inactive pane and authority recovery',completionReads:1,hiddenReads:0,completionDelayMs:+completionDelayMs.toFixed(2),completionAndRecoveryMs:+(performance.now()-completionStarted).toFixed(2)});
   await page.evaluate(()=>location.hash='#/inbox/push');await page.getByRole('heading',{name:'合成流水1',exact:true}).waitFor();
   const historyBefore=historyReads;pushVersion=2;emit('pushed');await page.getByRole('heading',{name:'合成流水2',exact:true}).waitFor();
   assert.equal(historyReads,historyBefore+1);assert.match(await page.locator('.fy-push-record').innerText(),/设备未确认/);
   pushVersion=3;emit('holding');await page.getByRole('heading',{name:'合成流水3',exact:true}).waitFor();
   const unchanged=historyReads,read=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/state');emit('holding');await read;
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));assert.equal(historyReads,unchanged,'unrelated holding events do not re-read unchanged push history');
   cases.push({width,kind:'push result, missed-event recovery and unrelated-event isolation',pushUpdateReads:1,unrelatedHistoryReads:0,deviceConfirmed:false});
   await context.close();
  }
  console.log(JSON.stringify({scope:'actual nova app, synthetic HTTP/SSE, not physical-device or production verification',browser:browser.version(),cases,stateReads,learningReads,historyReads},null,2));
 }finally{await browser?.close();for(const res of streams)res.destroy();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
