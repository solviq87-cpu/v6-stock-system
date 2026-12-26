'use strict';
// Verify navigation in the real product, without running background research.
const assert=require('node:assert/strict');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const {chromium}=require('playwright');

async function run(){
 const f=await createFixture({count:0});
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  const origin='http://127.0.0.1:'+f.port;
  const views=[],jobs=[];
  for(const [route,width,destination] of [['/',1440,'desk'],['/m',390,'sources']]){
   const page=await browser.newPage({serviceWorkers:'block',viewport:{width,height:900},hasTouch:width===390});
   page.setDefaultTimeout(14000);
   let blocked=0;
   await page.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==origin)return r.abort();
    if(u.pathname==='/nova/research.js'&&page.url()===origin+route){blocked++;return r.abort();}
    if(['/api/research/import-workbook','/api/research/decision-pipeline','/api/research/eastmoney-breadth','/api/research/sector-capture-relations'].includes(u.pathname)){
     jobs.push(u.pathname);return r.abort();
    }
    return r.continue();
   });
   await page.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},f.token);
   await page.goto(origin+route,{waitUntil:'domcontentloaded'});
   if(width===390)await page.locator('#menuBtn').click();
   const menu=page.locator(width===390?'#sideDrawer':'.desk-groups');
   const group=menu.locator('.dgroup').filter({has:page.locator('[data-go="research"]')}).first();
   await group.locator('.dgroup-head').click();
   await group.locator('[data-go="research"]').first().click();
   await page.locator('[data-card-load="C26"]').click();
   const links=page.locator('#cardData-C26 a[href^="/nova/index.html#/lab/"]');
   await links.first().waitFor();
   assert.equal(await links.count(),3);
   assert.equal(await links.filter({hasText:'预览股票清单'}).getAttribute('href'),'/nova/index.html#/lab/sources?focus=workbook');
   assert.ok(blocked>0);
   await page.locator('#cardData-C26 a[href$="/lab/'+destination+'"]').click();
   const labels=destination==='desk'?['运行决策链','读取市场宽度']:['分析所选冻结板块'];
   for(const name of labels)await page.getByRole('button',{name,exact:true}).first().waitFor();
   assert.deepEqual(jobs,[]);
   views.push({width,route,destination,stockModuleFailureInjected:true,links:3,actions:labels});
   await page.close();
  }
  console.log(JSON.stringify({isolated:true,views,navigationTriggeredJobs:jobs.length}));
 }finally{await browser?.close();await f.close();}
}
run().catch(e=>{console.error(e.stack);process.exitCode=1;});
