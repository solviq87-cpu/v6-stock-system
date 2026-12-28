'use strict';
// Controlled frozen records only. No network, external providers or production writes.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const {chromium}=require('playwright');
async function run(){
 const {fixture,disk}=require('../tests/helpers/sector-replay-fixture');
 const inputs=fixture(24),conf=disk(inputs),last=inputs.entries.at(-1).archive;
 const file=path.join(conf.captureRoot,'members',last.tradeDate,last.observedAt+'.json');
 let f,browser;
 try{
  process.env.V6_RESEARCH_SECTOR_CAPTURE_DIR=conf.captureRoot;
  process.env.V6_RESEARCH_CALENDAR_FILE=conf.calendarFile;
  f=await createFixture({count:0});
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  const origin='http://127.0.0.1:'+f.port;
  const url=origin+'/api/research/sector-capture-relations';
  for(const token of ['',f.viewerToken]){
   const res=await f.request(new URL(url).pathname,'POST',{directoryOnly:true},token);
   assert.ok(res.status===403||res.body.locked);
   assert.ok(!res.body.result);
  }
  const evidence=[];
  for(const [width,entry] of [[1440,'/'],[390,'/m']]){
   const page=await browser.newPage({serviceWorkers:'block',viewport:{width,height:900},hasTouch:width===390});
   page.setDefaultTimeout(16000);
   await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   const calls=[];
   page.on('request',req=>{if(req.url()===url)calls.push(req.postDataJSON());});
   await page.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},f.token);
   await page.goto(origin+entry,{waitUntil:'domcontentloaded'});
   if(width===390)await page.locator('#menuBtn').click();
   const menu=page.locator(width===390?'#sideDrawer':'.desk-groups');
   const group=menu.locator('.dgroup').filter({has:page.locator('[data-go="research"]')}).first();
   await group.locator('.dgroup-head').click();
   await group.locator('[data-go="research"]').first().click();
   await page.locator('[data-card-load="C26"]').click();
   await page.locator('#cardData-C26 a[href$="/lab/sources"]').click();
   const click=name=>page.getByRole('button',{name,exact:true}).click();
   const read=async label=>{
    const [resp]=await Promise.all([page.waitForResponse(url),click(label)]);
    const data=await resp.json();
    assert.equal(resp.status(),200,JSON.stringify(data).slice(0,200));
    return data.result;
   };
   const listing=await read('读取冻结目录');
   assert.equal(listing.status,'directory',JSON.stringify(listing).slice(0,180));
   const picker=page.getByLabel('选择冻结板块');
   const ids=listing.choices.slice(0,2).map(x=>x.id);
   for(const id of ids)await picker.selectOption(id);
   assert.deepEqual(calls,[{directoryOnly:true}]);
   const result=await read('分析所选冻结板块');
   assert.deepEqual(calls[1],{sectorIds:ids});
   assert.equal(result.report.nodes.length,2);
   const edge=result.report.edges[0];
   assert.equal(edge.sameDayCorrelation.knownMatchedCount,24);
   assert.equal(edge.membershipOverlap.sharedMembers.length,0);
   const pair=page.getByRole('row').filter({hasText:ids.join(' / ')});
   await pair.waitFor();
   const displayed=await pair.innerText();
   assert.ok(displayed.includes(edge.sameDayCorrelation.coefficient.toFixed(4)),displayed);
   fs.renameSync(file,file+'.held');
   try{
    assert.equal((await read('分析所选冻结板块')).status,'unknown');
    await page.getByText('冻结档案已变化或无法核对，请重新读取冻结目录。',{exact:true}).waitFor();
    assert.equal(await pair.count(),0);
    assert.equal(await page.getByRole('button',{name:'导出板块关系证据'}).count(),0);
   }finally{fs.renameSync(file+'.held',file);}
   evidence.push({entry,width,ids,displayed,withdrawn:true});
   await page.close();
  }
  console.log(JSON.stringify({synthetic:true,liveCertified:false,anonymousAndViewerLocked:true,evidence},null,2));
 }finally{await browser?.close();await f?.close();fs.rmSync(conf.dir,{recursive:true,force:true});}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
