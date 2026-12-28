// Run inside a network namespace with loopback only. Controlled input, no market or real device claim.
'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
const out=process.argv[2];
const report={scope:'Original authenticated local pages, controlled batch and index states, offline; no actual supplier or device',views:[]};
(async()=>{
 const f=await createFixture({count:3});let b;
 try{
  b=await chromium.launch({executablePath:'/usr/bin/chromium'});
  for(const width of [390,1440]){
   const p=await b.newPage({viewport:{width,height:860},isMobile:width<500,hasTouch:width<500,timezoneId:'Asia/Shanghai',serviceWorkers:'block'});
   const v={width,errors:[],writes:[],cases:[]};report.views.push(v);
   p.on('pageerror',e=>v.errors.push(e.name));
   p.on('request',r=>{if(r.method()!=='GET'&&r.url().includes('/api/'))v.writes.push(new URL(r.url()).pathname)});
   await p.addInitScript(key=>{localStorage.qd_device=key;localStorage.qd_role='edit'},f.token);
   let mode='missing',seen=0;
   const day='2026-12-22',now=Date.parse(day+'T10:30:00+08:00'),clock=now-74000;
   await p.clock.setFixedTime(now);
   await p.route('**/api/state',async r=>{
    seen++;
    if(mode==='failure')return r.fulfill({status:503,json:{ok:false,error:'unavailable'}});
    const response=await r.fetch(),d=await response.json();
    assert.equal(response.status(),200); assert.equal(d.authenticated,true);assert.equal(d.sessionRole,'edit');
    const snapshotVersion=(mode==='missing'?'a':'b').repeat(64),observedAt=mode==='missing'?clock:clock+1000;
    Object.assign(d,{now,trading:true,stocksAt:observedAt,marketClock:{trading:true,day,openDay:true},snapshotDay:'20261222',indices:[],sectors:[],
     closeSession:null,localCloseBreadth:null,marketRecovery:null,marketDistribution:null,marketFrozen:false,snapshotRetained:false,
     dashboard:{observedAt,snapshotVersion,rows:[],sectors:[],indices:mode==='missing'?[]:[{name:'指数',code:'1.000001',price:10,pct:0,quoteAt:clock,tradeDate:day,
      quoteSource:'tencent-index',receivedAt:clock+5,mode:'index-observation',quoteStatus:'unknown',missingReason:'observation-only-source'}]},
     marketAcquisition:{snapshotVersion,startedAt:observedAt-5000,stockSnapshotAt:observedAt,publishedAt:observedAt+200,canTrade:false,canNotify:false,fullMarketCertified:false,
       stale:mode==='withdrawn',batchTimings:[{provider:'tencent',returned:3}],rosterSha256:'c'.repeat(64),captureSession:{status:'continuous',startWindow:'morning',endWindow:'morning'},
       listings:{day,expected:3,covered:3,missing:0,receivedAt:clock-90000},base10m:{expected:3,eligible:3,expired:0,unverified:0,checkedAt:observedAt+200,maxAgeMs:600000},
       rosterQuality:{absent:0,duplicate:0,conflict:0,outside:0}}});
    return r.fulfill({response,json:d});
   });
   await p.goto('http://127.0.0.1:'+f.port+(width<500?'/m':'/'));
   await p.locator('#refreshCapsule').click();
   for(const which of ['missing','stale-index','withdrawn','failure']){
    mode=which;
    if(which!=='missing'){
     const prior=seen;
     await p.locator('#refreshNow').click();
     await p.waitForFunction(()=>!document.getElementById('refreshNow').disabled);
     assert.ok(seen>prior);
    }
    const actual=await p.evaluate(()=>{
     const el=document.querySelector('#refreshDrawer [data-batch-timing]');
     return {version:el?.dataset.batchTiming?.slice(0,1)??null,coverage:el?.innerText.includes('10分钟初筛有效 3')||el?.textContent.includes('10分钟初筛有效 3')||false,
       desk:document.querySelector('#deskPeriods')?.textContent,
       source:document.querySelector('#refreshCapsule')?.title,capsule:document.querySelector('#capState')?.textContent,
       drawer:document.querySelector('#chanMarket .chan-name')?.textContent,
       hint:document.querySelector('#refreshDrawer .sem-list + p')?.innerText,stamp:document.getElementById('pulseStamp').textContent,
       overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth};
    });
    v.cases.push({which,...actual});
    if(which==='stale-index'){const el=p.locator('#refreshDrawer [data-batch-timing] summary');if(await el.count())await el.click();await p.screenshot({path:out+'-'+width+'.png'});}
   }
   await p.close();
  }
 }finally{await b?.close();await f.close();fs.writeFileSync(out+'.json',JSON.stringify(report,null,2)+'\n');}
 for(const v of report.views){
  assert.equal(v.errors.length,0);assert.deepEqual(v.writes,[]);
  assert.deepEqual(v.cases.map(x=>x.version),['a','b',null,null]);
  assert.deepEqual(v.cases.map(x=>x.coverage),[true,true,false,false]);
  assert.ok(v.cases.every(x=>!x.overflow));
  for(const item of v.cases){
   assert.match(item.desk,/全市场.{0,3}10 分钟/);
   assert.match(item.desk,/重点股.{0,9}10 秒/);
   assert.match(item.drawer,/页面读取全市场快照/);
   assert.match(item.hint,/重点股和信号需即时确认时，逐股核对 15 秒/);
   assert.doesNotMatch(item.capsule,/行情已过期/);
  }
 }
})().catch(e=>{console.error(e.name,e.code||'',String(e.message).slice(0,260));process.exitCode=1});
