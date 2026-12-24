'use strict';
// SYS08 / SYS12. Private server, real archived inputs, controlled contention.
// Historical expiry and isolated HTTP risk admission only. No live verdict.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {createFixtureService,delay}=require('../tests/helpers/worker-admission-fixture');
async function verify(){
 const bytes=fs.readFileSync(process.argv[2]);
 const service=await createFixtureService({singleCpu:true});
 try{
  const token=await service.login();
  fs.writeFileSync(path.join(service.root,'replay.json'),bytes,{mode:0o600});
  assert.ok((await service.command('hold',{handle:'first',kind:'public-factor'})).accepted);
  const {dashboard,acquisition,timings,...sample}=await service.command('pressure-replay');
  assert.equal(dashboard.snapshotVersion,acquisition.snapshotVersion);assert.equal(dashboard.observedAt,acquisition.stockSnapshotAt);
  assert.deepEqual(sample.completed,[true,true]);
  assert.equal(sample.admitted,1);
  assert.equal(sample.canTrade,false);assert.equal(sample.writesAccount,false);
  assert.equal(sample.waitingAfter,0);assert.equal(sample.errors,0);
  assert.equal(sample.rows,5574);assert.equal(sample.stale,sample.rows);assert.equal(sample.assessed,0);
  assert.equal(timings.length,56);
  assert.equal(timings.reduce((n,t)=>n+t.returned,0),sample.rows);
  assert.ok(timings.every(t=>t.wait>=0&&t.processing>=0&&t.screening==='quote-blocked'&&t.read===null));
  const busy=timings.filter(t=>t.pressure?.waitingReads>0&&t.pressure.activeResearch===2&&t.pressure.riskActive===1);
  assert.ok(busy.length);
  assert.ok((await service.command('hold',{handle:'second',kind:'research'})).accepted);
  assert.equal((await service.command('try',{kind:'research'})).accepted,false);
  const start=performance.now();
  const response=await service.request('/api/research/risk-center?advanced=1',{token});
  const elapsedMs=Math.round(performance.now()-start);
  assert.equal(response.status,200);
  const risk=response.value.result.advancedAccounts;
  assert.equal(risk.canTrade,false);assert.equal(risk.writesAccount,false);
  assert.ok(['observed','incomplete'].includes(risk.status));
  for(const handle of ['first','second'])await service.command('release',{handle});
  let stats;
  for(let i=0;i<50;i++){
   stats=(await service.command('stats')).budget;
   if(!stats.background.active&&!stats.risk.active)break;
   await delay(20);
  }
  assert.equal(stats.risk.active+stats.background.active,0);
  const admissions=stats.jobs.find(j=>j.type==='advanced-account-risk').admitted;
  assert.ok(admissions>=2);
  const browser=await require('playwright').chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
  const views=[];
  try{
   for(const [role,width,key] of [['edit',1440,token],['view',390,await service.login('view',token)]]){
    const page=await browser.newPage({viewport:{width,height:900},hasTouch:width===390,isMobile:width===390,serviceWorkers:'block'});
    page.setDefaultTimeout(6500);
    await page.addInitScript(([k,r])=>{if(k)localStorage.setItem('qd_device',k);localStorage.setItem('qd_role',r);},[key,role]);
    await page.route('**/*',async route=>{
     const u=new URL(route.request().url());
     if(u.origin!==service.base)return route.abort();
     if(u.pathname!=='/api/state')return route.continue();
     const response=await route.fetch(),state=await response.json();
     assert.equal(state.sessionRole,role);
     // Replay the observed generation and its matching dashboard identity.
     state.dashboard=dashboard;
     await route.fulfill({response,json:{...state,marketAcquisition:acquisition}});
    });
    await page.goto(service.base+'/nova/muse-live.html',{waitUntil:'domcontentloaded'});
    const panel=page.locator('#outMarket [data-batch-timing]');
    await panel.locator('summary').click();
    assert.equal(await panel.getAttribute('data-batch-timing'),acquisition.snapshotVersion);
    const text=await panel.innerText();
    for(const label of ['入队时研究档案待读','风控占用 / 专用名额','运行中研究任务','计算排队耗时'])
     assert.ok(text.includes(label),label);
    assert.equal(text.split('计算排队耗时').length-1,timings.length);
    assert.ok(text.includes('风控占用 / 专用名额 1 / 1'));
    assert.ok(text.includes('入队时研究档案待读 1'));
    views.push({width,role,batches:timings.length,receiptReplay:true,version:acquisition.snapshotVersion,
     snapshotAt:acquisition.stockSnapshotAt,publishedAt:acquisition.publishedAt});
    await page.close();
   }
  }finally{await browser.close();}
  console.log(JSON.stringify({views,inputHash:createHash('sha256').update(bytes).digest('hex'),
   live:false,controlledPressure:true,scope:'historical expiry only, isolated empty account risk check',
   ...sample,batches:timings.length,overlapping:busy.length,maxQueueMs:Math.max(...timings.map(t=>t.wait)),
   maxProcessingMs:Math.max(...timings.map(t=>t.processing)),http:{elapsedMs,status:risk.status,
   canTrade:risk.canTrade,writesAccount:risk.writesAccount},admissions,extraResearchRejected:true,activeAfter:0},null,2));
 }finally{await service.close();}
}
verify().catch(e=>{console.error(e);process.exitCode=1;});
