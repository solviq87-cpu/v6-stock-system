#!/usr/bin/env node
// #168 C03. Run in V6_BO, Node 22 and Playwright, loopback network only.
// Synthetic receipts in a temporary service. Chromium clocks and hidden
// visibility transitions are controlled, with all external traffic blocked.
'use strict';
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
const now=Date.parse('2026-11-16T14:00:00+08:00'),day='2026-11-13',expiry=now+60000;
const lists=[['trendScan','scan','trend-scan'],['steadyUp','steady','steady-up'],['ztPre','ztpre','ztpre']];
function seed(){
 const data={},tasks={},counts={};
 for(const [ix,[key,id]] of lists.entries()){
  const task=key==='ztPre'?id:key,code=String(600061+ix),n=1,at=now-1000;
  data[key]=[{code,name:'日线观察'+(ix+1),price:10,pct:1,canTrade:false,canNotify:false,trendScannedAt:at,
    researchEvidence:{tradeDate:day,source:'tx',receivedAt:at-1000,code}}];
  data[key+'Basis']={day,expect:day,stale:false,totalN:3,freshN:3,publication:{scannedAt:at,validUntil:expiry,
    codes:[code],screened:n,scanned:n+2,excluded:2,unjudged:0,n:100,ver:2,model:'a'.repeat(64),
    skipped:{trJunk:2},reasons:[{key:'trJunk',count:2,label:'原条件排除'}]}};
  tasks[task]={ok:true,t:at+1,n,done:'yield'};counts[task]=n;
 }
 const prog={ok:true,t:now-900,scanned:3,total:1,n:100,ver:2};
 return [['S',data],['_taskState',tasks],['_outNMem',counts],['_tsProg',prog],['_zpProg',prog]].map(([name,v])=>'Object.assign('+name+','+JSON.stringify(v)+');').join('\n');
}
const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
const src=fs.readFileSync('server.js','utf8');assert.ok(src.includes(anchor));
const report={controlled:true,natural:false,views:[]};
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pool-window-')),clockFile=path.join(dir,'clock');
 fs.writeFileSync(clockFile,String(now));
 let host,browser;
 try{
 host=await createFixture({count:6,clockFile,withQuoteClock:true,serverSource:src.replace(anchor,anchor+'\n'+seed()+'\n')});
 const origin='http://127.0.0.1:'+host.port;
 const read=async()=>{const x=await host.request('/api/state');return x.body;};
 const ready=await read();
 const ids=['全市场扫描','稳态上行','形态前沿'];
 for(const [k] of lists){
  assert.equal(ready[k]?.length,1);
  assert.equal(ready[k+'Basis'].publication.validUntil,expiry);
  assert.equal(ready.outN?.[k==='ztPre'?'ztpre':k]?.shown,1);
 }
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 const variants=[];
 for(const width of [1440,390]){
  for(const [i,[key,id]] of lists.entries())variants.push([width,width<500?'/m':'/',i,width<500]);
  variants.push([width,'/nova/index.html#/opportunities/',width<500?0:2,width>=500]);
  variants.push([width,'/nova/muse-live.html',width<500?0:1,width<500]);
  variants.push([width,'/nova/muse-candidate.html',width<500?2:0,width>=500]);
 }
 for(const [width,base,index,hidden] of variants){
  const [key,id]=lists[index],route=base.endsWith('/')&&base.startsWith('/nova/')?base+id:base;
  const code=ready[key][0].code,muse=base.includes('muse-'),nova=base.includes('index.html');
  const view={width,route,id,hidden,errors:0,writes:0,offOrigin:0};report.views.push(view);
  const page=await browser.newPage({viewport:{width,height:870},isMobile:width<500,hasTouch:width<500,timezoneId:'Asia/Shanghai',serviceWorkers:'block'});
  await page.addInitScript(token=>{localStorage.qd_device=token;localStorage.qd_role='edit';},host.token);
  await page.clock.install({time:now});
  await page.route('**/*',route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin!==origin){view.offOrigin++;return route.abort();}
   if(req.method()!=='GET'){view.writes++;return route.abort();}
   return route.continue();
  });
  page.on('pageerror',()=>view.errors++);
  await page.goto(origin+route,{waitUntil:'domcontentloaded'});
  if(muse){
   const button=page.locator('#outPools button[data-pool="'+ids[index]+'"]');
   await button.waitFor({timeout:12000});await button.click({timeout:5000});
   const title=await button.innerText();
   assert.ok(title.includes(day)&&title.includes('历史日线'));
  }else if(!nova){
   await page.locator('[data-go="opp"]:visible').first().click({timeout:8000});
   const target=page.locator('#poolTabs [data-pool-key="'+id+'"]').first();
   if(!await target.isVisible())await target.locator('xpath=ancestor::details[1]/summary').click({timeout:5000});
   await target.click({timeout:6000});
  }
  const board=page.locator(muse?'#outPoolRows':nova?'body':'#poolList');
  await board.getByText(code,{exact:false}).first().waitFor({state:'attached',timeout:8000});
  const includesCode=async()=>String(await board.textContent()).includes(code);
  assert.ok(await includesCode());
  await page.clock.pauseAt(expiry-1);
  view.before=await includesCode();
  if(hidden)await page.evaluate(()=>{
    Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.fastForward(1);
  if(hidden)await page.evaluate(()=>{
    delete document.visibilityState;delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await board.getByText(/日线扫描原件已失效|本批已过期/).first().waitFor({state:'attached',timeout:2500});
  view.after=await includesCode();
  view.overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
  assert.equal(view.before,true);assert.equal(view.after,false);
  assert.equal(view.errors+view.writes+view.offOrigin,0);
  assert.equal(view.overflow,false);
  await page.close();
 }
 fs.writeFileSync(clockFile,String(expiry));
 const held=await read();
 report.held=0;
 for(const [key,,slug] of lists){
  const id=key==='ztPre'?'ztpre':key;
  assert.equal(held[key]?.length,0);assert.equal(held.dailyPoolRuns[key],'unavailable');
  assert.equal(held.taskState[id].n,null);assert.equal(held.taskState[id].lastScanN,1);
  assert.equal(held.outN[id].shown,0);assert.equal(held.outN[id].n,null);assert.equal(held.outN[id].lastScanN,1);
  const reply=(await host.request('/api/'+slug)).body;
  assert.equal(reply.ok,false);assert.equal(reply.items.length,0);
  report.held++;
 }
 }finally{await browser?.close();await host?.close();fs.rmSync(dir,{recursive:true,force:true});console.log(JSON.stringify(report));}
})().catch(error=>{console.error(error.name,String(error.message).slice(0,240));process.exitCode=1;});
