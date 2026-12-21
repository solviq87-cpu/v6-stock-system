'use strict';
// Controlled stock inputs only. Original scanner, cache, API, and product views.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createOpenFixture}=require('../tests/helpers/v6-studio-fixture');
const source=fs.readFileSync(require.resolve('../server'),'utf8');
const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
const serverSource=source.replace(anchor,anchor+`
 S.stocksAt=Date.now()-500;
 S.stocksVersion='c'.repeat(64);
 for(const s of S.stocks)Object.assign(s,{quoteAt:Date.now()-1500,receivedAt:Date.now()-1000,
   priceBasis:'unadjusted',quoteSource:'tencent',amount:3e8,turnover:5});
 Object.assign(S,{sectorsDay:'20261116',sectors:[{leaderCode:S.stocks[0].code,name:'电子'}],ztPool:[],ztBySector:{}});
 for(const s of S.stocks)Object.assign(s,{pct:-1,floatCap:100e8});
 S.stocks[3].floatCap=4000000000;
 S.stocks[4].floatCap=3999000000;
 S.stocks[5].floatCap=null;
`).replace("if (p === '/api/wash-trend' ||",`
 if (p==='/api/wash-trend' && u.searchParams.get('force')==='1' && req.method==='GET')S.sectors=[];
 if (p === '/api/wash-trend' ||`);
async function verify(){
 const f=await createOpenFixture({serverSource,count:6,barEndAtLatestSession:true});
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  const base='http://127.0.0.1:'+f.port,views=[];
  for(const [role,width,token] of [['edit',1440,f.token],['edit',390,f.token]]){
   const p=await browser.newPage({serviceWorkers:'block',viewport:{width,height:900},isMobile:width===390,hasTouch:width===390});
   const errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   p.setDefaultTimeout(12000);
   await p.clock.setFixedTime(Date.parse('2026-11-16T14:00:00+08:00'));
   await p.addInitScript(([k,r])=>{localStorage.setItem('qd_device',k);localStorage.setItem('qd_role',r);},[token,role]);
   const label='缺归属 3、缺热度 1';
   async function capture(method,action){
    const [response]=await Promise.all([p.waitForResponse(r=>r.url().startsWith(base+'/api/wash-trend')&&r.request().method()===method),action()]);
    const body=await response.json();
    assert.equal(body.status,'partial',JSON.stringify(body).slice(0,550));
    assert.equal(body.count,null);
    assert.deepEqual(body.washCoverage.sectorGaps,{membership:3,heat:1,market:0});
    assert.equal(body.washCoverage.unjudged,5);
    assert.equal(body.washCoverage.reasons.quote,1);
    assert.equal(body.washCoverage.belowCap,1);
    assert.ok(body.note.includes('板块 4'));
    await p.locator('[data-pool-receipt="wash"]').filter({hasText:label}).filter({hasText:'流通市值低于40亿 1 只'}).first().waitFor();
    return body.asOf;
   }
   await p.goto(base+'/nova/index.html#/opportunities/wash',{waitUntil:'domcontentloaded'});
   const at=await capture('POST',()=>p.getByRole('button',{name:'盘中重算本池'}).click());
   await p.goto(base+(width===390?'/m':'/'),{waitUntil:'domcontentloaded'});
   await p.locator('[data-go=opp]:visible').first().click();
   assert.equal(await capture('GET',()=>p.locator('#poolTabs [data-pool="19"]').click()),at);
   assert.deepEqual(errors,[]);
   views.push({width,role,postAndPublishedGet:true,label,count:null,belowCap:1,missingCap:1,atFloorAccepted:true});
   await p.close();
  }
  const invalidated=(await f.request('/api/wash-trend?force=1')).body;
  assert.equal(invalidated.status,'not-ready');
  console.log(JSON.stringify({synthetic:true,liveCertified:false,views,changedMembership:invalidated.status},null,2));
 }finally{await browser?.close();await f.close();}
}
verify().catch(e=>{console.error(e);process.exitCode=1;});
