'use strict';
// No generated market observations. Use the packaged calendar and an empty
// private capture directory. Corrupt only the temporary directory structure.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const {chromium}=require('playwright');
async function run(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-c26-'));
 const dir=path.join(root,'sector-archive');
 fs.mkdirSync(dir);
 const old=process.env.V6_RESEARCH_SECTOR_CAPTURE_DIR;
 let f,browser;
 try{
  process.env.V6_RESEARCH_SECTOR_CAPTURE_DIR=root;
  f=await createFixture({count:0});
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  const origin='http://127.0.0.1:'+f.port;
  const url=origin+'/api/research/sector-capture-relations';
  const evidence=[];
  for(const [width,entry] of [[1440,'/'],[390,'/m']]){
   const page=await browser.newPage({serviceWorkers:'block',viewport:{width,height:900},hasTouch:width===390});
   page.setDefaultTimeout(16000);
   await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   const calls=[];
   page.on('request',req=>{if(req.url()===url)calls.push(req.postDataJSON().sectorIds);});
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
   const add=async code=>{
    await page.getByLabel('冻结板块代码',{exact:true}).fill(code);
    await click('加入关系实验');
   };
   await add('BK0475');
   await add('BK0475');
   await add('BK0478');
   assert.deepEqual(calls,[]);
   const message='当日无可核对的成员与行情快照，未计算板块关系。';
   const gap=page.getByText(message,{exact:true});
   async function read(status){
    const [response]=await Promise.all([page.waitForResponse(url),click('分析所选冻结板块')]);
    const d=(await response.json()).result;
    assert.equal(d.status,status);
    assert.equal(d.canTrade,false);assert.equal(d.canNotify,false);assert.equal(d.verifiedLive,false);
    if(status==='unknown'){
     await gap.waitFor();
     const c=d.provenance.selectionCoverage;
     assert.deepEqual(c.missing,[...calls.at(-1)].sort());
     assert.equal(c.observed,0);assert.equal(d.report.nodes.length,0);
     assert.equal(d.report.reason,'latest-session-evidence-missing');
     for(const name of [c.tradeDate,'0 / '+c.requested,c.missing.join('、')])
      await page.locator('dd').getByText(name,{exact:true}).first().waitFor();
    }else{
     await page.getByText(d.reason,{exact:true}).first().waitFor();
     assert.equal(await gap.count(),0);
    }
    assert.equal(await page.getByRole('button',{name:'导出板块关系证据'}).count(),0);
    return d.provenance?.selectionCoverage;
   }
   const initial=await read('unknown');
   await click('移除 industry|BK0475');
   assert.equal(await gap.count(),0);
   const invalid=path.join(dir,initial.tradeDate);
   fs.writeFileSync(invalid,'invalid-directory');
   await read('unavailable');
   fs.unlinkSync(invalid);
   const retry=await read('unknown');
   assert.equal(initial.tradeDate,retry.tradeDate);
   assert.deepEqual(calls,[['industry|BK0475','industry|BK0478'],['industry|BK0478'],['industry|BK0478']]);
   evidence.push({width,entry,initial,invalidDirectory:'unavailable',retry,exportOffered:false,calls});
   await page.close();
  }
  assert.deepEqual(fs.readdirSync(dir),[]);
  console.log(JSON.stringify({scope:'empty-private-directory',marketObservations:0,evidence}));
 }finally{
  if(old===undefined)delete process.env.V6_RESEARCH_SECTOR_CAPTURE_DIR;else process.env.V6_RESEARCH_SECTOR_CAPTURE_DIR=old;
  await browser?.close();await f?.close();fs.rmSync(root,{recursive:true,force:true});
 }
}
run().catch(e=>{console.error(e.stack);process.exitCode=1;});
