'use strict';
// Controlled stock inputs only. Original scanner, cache, API, and product views.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createOpenFixture}=require('../tests/helpers/v6-studio-fixture');
const source=fs.readFileSync(require.resolve('../server'),'utf8');
const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
const serverSource=source.replace(anchor,anchor+`
 S.stocksAt=Date.now()-500;
 exchangeRoster.forDay=day=>({day,codes:new Set(S.stocks.map(s=>s.code)),sha256:'b'.repeat(64),receivedAt:S.stocksAt});
 S.stocksVersion='c'.repeat(64);
 for(const s of S.stocks)Object.assign(s,{quoteAt:Date.now()-1500,receivedAt:Date.now()-1000,
   priceBasis:'unadjusted',quoteSource:'tencent',amount:3e8,turnover:5,speed:null,canNotify:true,canTrade:true});
 Object.assign(S.stocks[0],{quoteSource:'eastmoney',speed:0,speedStatus:'reported'});
 S.stocks[0].floatCap=3500000000;
 for(const [i,cap] of [[4,3499000000],[5,null]])Object.assign(S.stocks[i],{
   quoteSource:'eastmoney',speed:0,speedStatus:'reported',floatCap:cap});
 for(const i of [1,2]){
  const row=S.stocks[i];
  S.stocks[i]=require('./src/core/quote-observation-view').supplementQuoteFields(row,
   {...row,quoteSource:'eastmoney',speed:0.345,speedStatus:'reported',receivedAt:S.stocksAt+i-1},Date.now());
 }
`);
async function verify(){
 const f=await createOpenFixture({serverSource,count:6,barEndAtLatestSession:true});
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  const base='http://127.0.0.1:'+f.port,views=[];
  for(const [role,width,token] of [['edit',1440,f.token],['view',390,f.viewerToken],['edit',390,f.token]]){
   const p=await browser.newPage({serviceWorkers:'block',viewport:{width,height:900},isMobile:width===390,hasTouch:width===390});
   const errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   p.setDefaultTimeout(12000);
   await p.clock.setFixedTime(Date.parse('2026-11-16T14:00:00+08:00'));
   await p.addInitScript(([k,r])=>{localStorage.setItem('qd_device',k);localStorage.setItem('qd_role',r);},[token,role]);
   async function capture(method,action){
    const [response]=await Promise.all([p.waitForResponse(r=>r.url().startsWith(base+'/api/intraday-strong?')&&r.request().method()===method),action()]);
    const body=await response.json(),rows=body.items;
    assert.equal(body.status,'ready',JSON.stringify(body).slice(0,150));
    assert.equal(body.count,2);
    assert.equal(body.momentumScope.qualified,2);
    assert.equal(body.momentumScope.missingSpeed,2);
    assert.deepEqual(body.momentumScope.pendingInputs.map(x=>x.code),['600002','600003','600005']);
    assert.equal(body.momentumScope.excludedBy.floatCap,1);
    assert.deepEqual(body.momentumScope.pendingInputs.at(-1).missing,['floatCap']);
    assert.equal(body.completeForScope,false);
    assert.deepEqual(rows.map(x=>x.code).sort(),['600000','600001']);
    for(const row of rows){
     const o=row.speedObservation;
     assert.equal(o.value,row.code==='600000'?0:0.345);
     assert.equal(o.supplemented,row.code==='600001');
     assert.equal(o.field,'f22');
     assert.ok(o.receivedAt<=body.stockSnapshotAt);
     assert.equal(row.canNotify,false);
     assert.equal(row.canTrade,false);
    }
    return rows.map(r=>[r.code,r.speedObservation.value,r.speedObservation.recordId]);
   }
   await p.goto(base+(width===390?'/m':'/'),{waitUntil:'domcontentloaded'});
   await p.locator('[data-go=opp]:visible').first().click();
   const frozen=await capture('GET',()=>p.locator('#poolTabs [data-pool="3"]').click());
   const check=async selector=>{
    const loc=p.locator(selector);
    for(const label of ['原生涨速 0%','原生涨速 0.345%（同刻补齐）'])
     await loc.filter({hasText:label}).first().waitFor();
    assert.equal(await loc.count(),2);
   };
   async function missingCap(){
    const summary=p.locator('details[data-pool-receipt="intraday"]:not([open]) > summary');
    if(await summary.count())await summary.first().click();
    await p.getByText('逐股缺项 · 3 只',{exact:true}).first().click();
    await p.locator('[data-momentum-missing="600005"]').filter({hasText:'缺流通市值'}).first().waitFor();
   }
   await check('#poolList .face-quote');
   await missingCap();
   const countText='接口报告数量 2 只 · 返回 2 行';
   assert.ok((await p.locator('[data-pool-receipt="intraday"]').textContent()).includes(countText));
   const detail=await capture('GET',()=>p.goto(base+'/nova/index.html#/opportunities/intraday',{waitUntil:'domcontentloaded'}));
   assert.deepEqual(detail,frozen);
   await check('[data-native-speed]');
   await missingCap();
   const run=p.getByRole('button',{name:'盘中重算本池'});
   if(role==='edit'){
    assert.deepEqual(await capture('POST',()=>run.click()),frozen);
    await p.locator('[data-pool-receipt="intraday"]').filter({hasText:'主动重算'}).waitFor();
    await check('[data-native-speed]');
   }else assert.equal(await run.count(),0);
   assert.ok((await p.locator('[data-pool-receipt="intraday"]').textContent()).includes(countText));
   assert.deepEqual(errors,[]);
   views.push({width,role,rows:frozen,countText,post:role==='edit',missingSpeed:2,belowCap:1,missingCap:1,missingCapShown:true});
   await p.close();
  }
  console.log(JSON.stringify({synthetic:true,liveCertified:false,views},null,2));
 }finally{await browser?.close();await f.close();}
}
verify().catch(e=>{console.error(e);process.exitCode=1;});
