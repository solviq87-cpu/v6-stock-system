'use strict';
// Local declared book, blocked valuation and browser-intercepted pool alerts.
// No external data, actual notification or live account.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
async function run(){
 const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 assert.ok(source.includes(anchor));
 const f=await createFixture({count:2,serverSource:source.replace(anchor,anchor+`
   em.fetchThsActiveBatch=async()=>new Map();
   em.fetchKline=async()=>null;
   em.fetchBatchSnapshot=async()=>{
     while(!fs.existsSync(path.join(__dirname,'release-valuation')))await new Promise(r=>setTimeout(r,20));
     return [];
   };`)});
 let browser;
 try{
  const item={code:'600000',name:'隔离申报甲',cost:10,shares:100};
  assert.equal((await f.request('/api/holdings','POST',{action:'add',item})).body.ok,true);
  const origin='http://127.0.0.1:'+f.port,views=[],errors=[];
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  for(const [route,width] of [['/',1440],['/m',390]]){
   const page=await browser.newPage({serviceWorkers:'block',viewport:{width,height:900},hasTouch:width===390});
   page.setDefaultTimeout(12000);
   page.on('pageerror',e=>errors.push(e.message.slice(0,100)));
   let epoch='a'.repeat(64),revision=3,until=null,reads=0;
   const posts=[],rootCauseId='isolated/root';
   const alerts=()=>({schemaVersion:1,accountId:'pool',accountEpoch:epoch,revision,canTrade:false,ledgerOwned:false,
     preferences:{},groups:[{rootCauseId,title:'隔离提醒',muted:until!==null,rootMutedUntil:until}]});
   await page.route('**/*',r=>{
    const req=r.request(),url=new URL(req.url());
    if(url.origin!==origin)return r.abort();
    if(url.pathname==='/api/risk-workbench'&&url.search==='?account=pool'){
     reads++;
     const state=alerts();
     if(width===390&&until)state.groups[0].muted=false;
     return r.fulfill({json:{ok:true,result:{protocol:'fayo-risk-workbench-v1',account:{id:'pool'},accountEpoch:epoch,
      generatedAt:Date.now(),summary:{},risks:[],alerts:state}}});
    }
    if(url.pathname==='/api/risk-workbench/alerts'){
     const body=req.postDataJSON();posts.push(body);revision++;until=body.mutedUntil;
     return r.fulfill({json:{ok:true,result:alerts()}});
    }
    if(url.pathname==='/api/holdings'&&req.method()!=='GET'){errors.push('unexpected holdings write');return r.abort();}
    return r.continue();
   });
   await page.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},f.token);
   await page.goto(origin+route,{waitUntil:'domcontentloaded'});
   await page.locator('[data-go="assets"]:visible').first().click();
   await page.locator('#holdingRows tr td:nth-child(2)').waitFor();
   const cells=await page.locator('#holdingRows td').allTextContents();
   assert.deepEqual(cells.slice(1),['10.00','未知','未知','未知','估值待核对']);
   assert.equal(await page.locator('#homeHoldings .pr').first().textContent(),'未知');
   assert.match(await page.locator('#riskSingleCap').textContent(),/^未知/);
   assert.equal(await page.locator('#riskTotalCap').textContent(),'90%');
   assert.equal(await page.evaluate(async()=> (await TianShuAPI.risk()).data.risk.warnings),null);
   const mute=page.locator('[data-risk-mute]');
   assert.equal(await mute.count(),1);
   const click=async()=>{
    await mute.click();
    await page.getByRole('button',{name:'确认静音',exact:true}).click();
   };
   epoch='b'.repeat(64);
   await click();
   await page.getByText('提醒不可用或已变化，请刷新后重新核对',{exact:true}).first().waitFor();
   assert.equal(posts.length,0);
   epoch='a'.repeat(64);
   const before=reads,start=Date.now();
   await click();
   await page.getByText(width===390?'静音未核实，请刷新回读，勿重复提交':'已执行，正在回读最新状态',{exact:true}).first().waitFor();
   assert.ok(reads>=before+2);
   assert.ok(until>=start+86400000&&until<=Date.now()+86400000);
   assert.deepEqual(posts,[{action:'mute',accountId:'pool',accountEpoch:epoch,expectedRevision:3,rootCauseId,mutedUntil:until}]);
   views.push({route,width,valuation:'pending',warnings:null,unknownSelection:true,unknownMark:true,unknownSingleCap:true,totalCap:90,wrongEpochWrites:0,interceptedMutes:1,readBack:true,confirmed:width!==390});
   await page.close();
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({synthetic:true,externalNotifications:0,views}));
 }finally{fs.writeFileSync(path.join(f.tmp,'release-valuation'),'1');await browser?.close();await f.close();}
}
run().catch(e=>{console.error(e.stack);process.exitCode=1});
