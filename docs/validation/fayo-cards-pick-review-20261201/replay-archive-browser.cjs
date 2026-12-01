const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const {chromium} = require('playwright');
const repo = process.cwd(), out = process.argv[2];
const {createFixture} = require(path.join(repo,'V6_BO/tests/helpers/v6-studio-fixture.js'));
const archive = path.join(repo,'docs/validation/fayo-intelligence-quality-20261130/live-intake');
const read = name => JSON.parse(fs.readFileSync(path.join(archive,name)));
const receipt = read('consumer-receipt.json');
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex');
async function replay() {
 fs.mkdirSync(out,{recursive:true});
 const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'fayo-real-reader-'));
 let server,browser;
 try {
  const clockFile = path.join(tmp,'clock');
  fs.writeFileSync(clockFile,String(receipt.asOf));
  server = await createFixture({count:0,clockFile});
  const root = path.join(server.tmp,'data/research-workspace');
  fs.mkdirSync(root,{recursive:true,mode:0o700});
  const indexed = read('ARCHIVE_INDEX.json').items.filter(f=>f.path.startsWith('archive/'));
  for(const item of indexed) {
   const data = zlib.gunzipSync(fs.readFileSync(path.join(archive,item.path)));
   assert.equal(sha(data),item.sha256);
   fs.writeFileSync(path.join(root,path.basename(item.path,'.gz')),data,{mode:0o600});
  }
  const endpoint = '/api/research/workspace?symbol=600000&runId='+receipt.runId+'&asOf='+receipt.asOf;
  const api = (await server.request(endpoint)).body;
  assert.equal(api.result.selectedRun.id,receipt.runId);
  assert.equal(api.result.selectedRun.bars.length,120);
  assert.equal(api.result.canTrade,false);
  assert.equal(api.result.canNotify,false);
  const restricted = await server.request(endpoint,'GET',null,server.viewerToken);
  assert.ok([401,403].includes(restricted.status));
  const views=[],passiveCards=[];
  const origin='http://127.0.0.1:'+server.port;
  browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  for(const [width,route] of [[1440,'/#/lab/records'],[390,'/m#/lab/records']]) {
   const context=await browser.newContext({viewport:{width,height:width===390?844:900},serviceWorkers:'block'});
   const page=await context.newPage();
   const evidence=[],external=[],writes=[];
   await page.route('**/*',route=>{
    const req=route.request();
    if(new URL(req.url()).origin!==origin){external.push(new URL(req.url()).hostname);return route.abort();}
    if(!['GET','HEAD'].includes(req.method()))writes.push(new URL(req.url()).pathname);
    return route.continue();
   });
   page.on('response',async res=>{
    if(!new URL(res.url()).pathname.endsWith('/api/research/workspace'))return;
    const body=await res.json().catch(()=>null);
    if(body?.result?.selectedRun)evidence.push({status:res.status(),run:body.result.selectedRun.id,bars:body.result.selectedRun.bars.length,asOf:body.result.asOf});
   });
   await context.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},server.token);
   await page.goto(origin+route);
   const selected = page.getByRole('button').filter({hasText:receipt.runId.slice(0,10)});
   await selected.waitFor({timeout:18000});
   assert.ok((await selected.innerText()).includes(receipt.tradeDate));
   const section = page.locator('article').filter({has:page.getByRole('heading',{name:'日常研究结论',exact:true})}).first();
   const fields = await section.locator('.fy-facts').first().evaluate(el=>Object.fromEntries([...el.querySelectorAll('dt')].map(dt=>[dt.textContent,dt.nextElementSibling.textContent])));
   const color = await section.locator('dd').first().evaluate(el=>{
    const rgb=css=>css.match(/[\d.]+/g).slice(0,3).map(Number);
    const lum=color=>rgb(color).reduce((n,c,i)=>{const v=c/255;return n+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4);},0);
    const paper=getComputedStyle(el.closest('article')).backgroundColor;
    const ink=getComputedStyle(el).color, label=getComputedStyle(el.previousElementSibling).color;
    const contrast=c=>(Math.max(lum(c),lum(paper))+.05)/(Math.min(lum(c),lum(paper))+.05);
    return {paper,ink,label,valueContrast:contrast(ink),labelContrast:contrast(label)};
   });
   if(!process.argv.includes('--baseline')){
    assert.equal(fields['原扫描范围'],'缺少当时的筛选回执');
    assert.equal(fields['优先 / 观察'],'未知');
    assert.ok(color.valueContrast>=4.5 && color.labelContrast>=4.5,JSON.stringify(color));
   }
   await selected.scrollIntoViewIfNeeded();
   await page.screenshot({path:path.join(out,'公开档案-'+width+'.png')});
   assert.ok(evidence.some(e=>e.run===receipt.runId&&e.bars===120));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   assert.deepEqual(external,[]);assert.deepEqual(writes,[]);
   views.push({width,route,evidence,fields,color,display:await selected.innerText(),external,writes});
   if (!process.argv.includes('--baseline')) {
    const requests=[];
    page.on('request',request=>{
     const path=new URL(request.url()).pathname;
     if(path.startsWith('/api/research/'))requests.push({method:request.method(),path});
    });
    const prefix=origin+(width===390?'/m':'/')+'#/lab/';
    for(const tab of ['strategies','memory','desk','backtest','sources']){
     const offset=requests.length,started=Date.now();
     await page.goto(prefix+tab);
     const card=page.locator('.fy-main').getByText('封存记录 · 浦发银行 600000',{exact:true}).first();
     await card.waitFor({timeout:12000});
     const calls=requests.slice(offset);
     assert.equal(calls.filter(r=>r.path==='/api/research/workspace').length,1);
     assert.ok(calls.every(r=>r.method==='GET'&&r.path!=='/api/research/automatic-evidence'),JSON.stringify(calls));
     passiveCards.push({width,tab,elapsedMs:Date.now()-started,calls,run:receipt.runId});
     if(tab==='strategies'){
      assert.equal(await card.evaluate(e=>getComputedStyle(e).color),color.ink);
      assert.equal(await card.evaluate(e=>getComputedStyle(e.previousElementSibling).color),color.label);
      await card.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(out,'封存策略-'+width+'.png')});}
    }
    const firstLearningCall=requests.length;
    await page.goto(prefix+'learning');
    const stockArchive=page.getByText('V6 已同步日线',{exact:true}).first().locator('..');
    await stockArchive.getByRole('combobox',{name:'选择已同步标的'}).or(stockArchive.getByText(/尚无可用的 V6 未复权日线/)).first().waitFor();
    const learningCalls=requests.slice(firstLearningCall);
    assert.ok(learningCalls.every(r=>r.method==='GET'&&r.path!=='/api/research/automatic-evidence'),JSON.stringify(learningCalls));
    passiveCards.push({width,tab:'learning',calls:learningCalls});
    await page.goto(prefix+'desk');
    await page.locator('.fy-main').getByText('封存记录 · 浦发银行 600000',{exact:true}).first().waitFor();
    const clicked=page.waitForRequest(r=>r.method()==='POST'&&new URL(r.url()).pathname==='/api/research/decision-pipeline');
    await page.getByRole('button',{name:'运行决策链',exact:true}).click();await clicked;
    passiveCards.push({width,explicitAction:'运行决策链',method:'POST',path:'/api/research/decision-pipeline'});
   }
   await context.close();
  }
  for(const item of indexed)assert.equal(sha(fs.readFileSync(path.join(root,path.basename(item.path,'.gz')))),item.sha256);
  const report={kind:'isolated-native-HTTP-and-browser-read-of-original-public-archive',run:receipt.runId,asOf:receipt.asOf,barCount:api.result.selectedRun.bars.length,sourceStatus:receipt.sourceStatus,attempts:api.result.scorecard.attemptTotal,restrictedStatus:restricted.status,immutableOriginals:indexed.length,views,passiveCards};
  fs.writeFileSync(path.join(out,'公开档案回读.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
 } finally {await browser?.close();await server?.close();fs.rmSync(tmp,{recursive:true,force:true});}
}
replay().catch(e=>{console.error(e);process.exitCode=1});
