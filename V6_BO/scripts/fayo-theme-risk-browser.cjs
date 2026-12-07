#!/usr/bin/env node
'use strict';
// Original reader/store -> authenticated HTTP -> actual nova PC/mobile route.
// Source responses are isolated synthetic fixtures; no vendor or real messages.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('playwright');
const {createThemeCloseFixture}=require('../tests/helpers/theme-close-fixture');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
async function run(){
 const out=process.env.FAYO_THEME_RISK_QA_DIR||process.env.V6_UI_QA_DIR;
 if(out)fs.mkdirSync(out,{recursive:true});
 const f=await createThemeCloseFixture(),readers=[],cases=[],assets=[],errors=[],external=[];let browser;
 async function open(width){
  const origin='http://127.0.0.1:'+f.port;
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  await context.route('**/*',r=>{if(new URL(r.request().url()).origin===origin)return r.continue();external.push(r.request().url());return r.abort();});
  await context.addInitScript(({token,now})=>{
   localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');globalThis.__themeClock=now;
   const OriginalDate=Date;globalThis.Date=class extends OriginalDate{constructor(...args){super(...(args.length?args:[globalThis.__themeClock]));}static now(){return globalThis.__themeClock;}};
  },{token:f.token,now:f.now});
  const page=await context.newPage(),reads=[];page.setDefaultTimeout(12000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{const u=new URL(r.url());if(u.pathname==='/api/close-review-evidence')reads.push({path:u.pathname+u.search,status:r.status()});
   if(u.pathname==='/nova/close-review.js')assets.push(r.body().then(bytes=>({width,sha256:sha(bytes)})));});
  await page.goto(origin+(width===390?'/m':'/')+'#/pulse/review');
  const risk=page.locator('[data-review-section="risks"]'),themes=page.locator('[data-review-section="themes"]');
  await risk.getByRole('heading',{name:'题材炸板观察',exact:true}).waitFor();
  const reader={context,page,risk,themes,width,reads};readers.push(reader);return reader;
 }
 async function refresh(r){
  await r.page.evaluate(now=>{globalThis.__themeClock=now;},f.now);
  const response=r.page.waitForResponse(x=>{const u=new URL(x.url());return u.pathname==='/api/close-review-evidence'&&u.searchParams.has('date')&&!u.searchParams.has('retained');});
  await r.page.getByRole('button',{name:'刷新复盘',exact:true}).click();
  assert.equal((await response).status(),200);
 }
 async function verify(r,expected){
  await r.risk.getByText(new RegExp(expected)).first().waitFor();
  assert.match(await r.risk.innerText(),new RegExp(expected));
  assert.equal(await r.page.locator('body').evaluate(el=>el.scrollWidth>innerWidth),false,'no horizontal overflow');
  assert.match(await r.page.locator('.fy-close-status').innerText(),new RegExp(f.day));
 }
 try{
  await f.set('valid');browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
  for(const width of [1440,390]){
   const r=await open(width);await verify(r,'电子：1只封板、1只炸板');
   assert.match(await r.risk.innerText(),/1只炸板行业未取得/);assert.match(await r.risk.innerText(),/不据此判定退潮或必然下跌/);
   assert.match(await r.themes.innerText(),/电子/);assert.match(await r.themes.innerText(),/汽车/);
   await r.page.getByRole('button',{name:'风险',exact:true}).click();
   if(out)await r.risk.screenshot({path:path.join(out,'theme-risk-valid-'+width+'.png')});
  }
  for(const mode of ['revision','scope-conflict','overlap','mixed','withdrawn','previous-withdrawn']){
   await f.set('valid');await f.set(mode);
   for(const r of readers){
    await refresh(r);await verify(r,['revision','previous-withdrawn'].includes(mode)?mode==='revision'?'通信：1只封板、1只炸板':'电子：1只封板、1只炸板':'题材退潮风险待核验');
    if(mode==='revision'){assert.match(await r.themes.innerText(),/通信/);assert.doesNotMatch(await r.themes.innerText(),/电子/);}
    if(mode==='previous-withdrawn')assert.match(await r.risk.innerText(),/等待上一交易日完整池/);
   }
   cases.push({mode,widths:[1440,390],nativeRefresh:true});
  }
  await f.set('withdrawn');await f.set('missing');
  for(const r of readers)await r.context.close();readers.length=0;
  await f.restart();
  for(const width of [1440,390]){
   const r=await open(width);await verify(r,'题材退潮风险待核验');
   assert.match(await r.page.locator('[data-review-section="mood"]').innerText(),/待核验/);
   if(out)await r.risk.screenshot({path:path.join(out,'theme-risk-restarted-denial-'+width+'.png')});
  }
  await f.set('valid');for(const r of readers){await refresh(r);await verify(r,'电子：1只封板、1只炸板');}
  const loaded=await Promise.all(assets),expected=sha(fs.readFileSync(path.join(__dirname,'../public/nova/close-review.js')));
  assert.ok(loaded.length>=4);for(const a of loaded)assert.equal(a.sha256,expected,'actual native component bytes');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  const result={scope:'original close reader/store/HTTP and actual nova desktop/mobile routes with synthetic sources',physicalDevices:false,
   externalRequests:external.length,pageErrors:errors,actualAssets:loaded,cases,denialSurvivedProcessRestart:true,recoveredAfterValidSource:true,
   readers:readers.map(r=>({width:r.width,reads:r.reads})),canTrade:false,canNotify:false};
  if(out)fs.writeFileSync(path.join(out,'theme-risk-browser.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 }finally{for(const r of readers)await r.context.close();await browser?.close();await f.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
