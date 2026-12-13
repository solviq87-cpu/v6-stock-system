#!/usr/bin/env node
'use strict';
// The final standalone HTML runs in Chromium. Only the entry document is
// supplied by this script; APIs retain the original isolated HTTP fixture.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto'),{inflateRawSync}=require('node:zlib');
const {chromium}=require('playwright');
const {buildFayoStatic}=require('./build-fayo-static');
const {MAX_BYTES}=require('./build-workbuddy-static');
const fixture=require('./fayo-browser-check');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

async function geometry(page,label){
 const value=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,
  body:document.body.scrollWidth,main:document.querySelector('.fy-main')?.getBoundingClientRect().width??null}));
 assert.ok(value.document<=value.viewport+1&&value.body<=value.viewport+1,label+' horizontal overflow: '+JSON.stringify(value));
 return {label,...value};
}
async function destination(page,width,name){
 if(width<768)await page.locator('.fy-dock').getByRole('button',{name:'全部',exact:true}).click();
 else await page.getByRole('button',{name:'搜索股票与功能',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'全局搜索',exact:true});await dialog.waitFor();
 await dialog.getByRole('button',{name,exact:true}).click();
}
async function run(){
 const out=process.env.FAYO_STATIC_QA_DIR||process.env.FAYO_QA_DIR||process.env.V6_UI_QA_DIR||fs.mkdtempSync(path.join(os.tmpdir(),'fayo-static-browser-'));
 fs.mkdirSync(out,{recursive:true});
 const outputFile=path.join(out,'fayo-static-artifact.html'),built=await buildFayoStatic({outputFile});
 assert.equal(hash(fs.readFileSync(outputFile)),built.artifactSha256,'browser entry is the exact generated artifact');
 const textPack=built.html.match(/const __fyT=Object\.freeze\(JSON\.parse\(unpack\("([A-Za-z0-9+/=]+)"\)\)\);/);
 assert.ok(textPack,'the real artifact includes its shared public text dictionary');
 const dictionary=JSON.parse(inflateRawSync(Buffer.from(textPack[1],'base64')).toString('utf8'));
 const restoredLabel='模型与方法资料库';assert.ok(dictionary.includes(restoredLabel),'a current short label actually uses the packed dictionary');
 const catalog=JSON.parse(fs.readFileSync(path.join(__dirname,'../public/assets/model-library-catalog.json'),'utf8'));
 const results=[];let browser;
 try{
  fixture.phase='normal';fixture.role='edit';
  await new Promise((resolve,reject)=>{fixture.server.once('error',reject);fixture.server.listen(0,'127.0.0.1',resolve);});
  const origin='http://127.0.0.1:'+fixture.server.address().port,entry='/fayo-static-artifact.html';
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
  for(const width of [390,1440]){
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),errors=[],external=[],assetRequests=[];
   const start=fixture.requests.length;
   // Never supply a mock API or a second copy of an asset. This document must
   // carry all frontend bytes; the unchanged HTTP fixture owns authentication.
   await context.route('**/*',route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.origin!==origin){external.push(url.href);return route.abort();}
    if(url.pathname===entry&&request.resourceType()==='document')return route.fulfill({status:200,contentType:'text/html; charset=utf-8',headers:{'Cache-Control':'no-store'},body:built.html});
    if(url.pathname.startsWith('/api/'))return route.continue();
    assetRequests.push(url.pathname);return route.abort();
   });
   const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
   try{
    const denied=await context.request.get(origin+'/api/risk-workbench');
    assert.equal((await denied.json()).ok,false,'the original private HTTP API still denies an unauthenticated request');
    await page.goto(origin+entry+'#/pulse/overview');await page.locator('.fy-gate').waitFor();
    assert.equal(await page.locator('.fy-header').count(),0,'anonymous standalone users cannot mount the product');
    const layout=[await geometry(page,'anonymous')];
    await page.screenshot({path:path.join(out,'static-gate-'+width+'.png')});
    await page.locator('.fy-gate input[name="password"]').fill('wrong-synthetic-password');
    await page.getByRole('button',{name:'进入绯曜',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('.fy-gate .fy-note')?.textContent.includes('不匹配'));
    assert.equal(await page.locator('.fy-header').count(),0);
    await page.locator('.fy-gate input[name="password"]').fill('synthetic-fayo-password');
    await page.getByRole('button',{name:'进入绯曜',exact:true}).click();
    await page.locator('.fy-header').waitFor();await page.locator('.fy-reference-home').waitFor();
    assert.equal(await page.evaluate(()=>localStorage.getItem('qd_device')),'fayo-synthetic-session');
    assert.equal(await page.locator('input[type=password]').count(),0);
    layout.push(await geometry(page,'authenticated-home'));
    await page.screenshot({path:path.join(out,'static-home-'+width+'.png')});

    await destination(page,width,'AI 研究与因子');
    await page.getByRole('heading',{name:restoredLabel,exact:true}).waitFor();
    await page.waitForFunction(count=>document.querySelectorAll('.fy-signal-model-cards input[type=checkbox]').length===count,catalog.entries.length);
    // The original catalog renderer owns its title markup; compare the actual
    // visible cards rather than a synthetic substitute or a DOM text injection.
    const cardText=await page.locator('.fy-signal-model-cards').innerText();
    for(const item of catalog.entries)assert.ok(cardText.includes(item.name),'embedded catalog entry: '+item.id);
    const boxes=page.locator('.fy-signal-model-cards input[type=checkbox]');
    const catalogEntries=await boxes.count();assert.equal(catalogEntries,built.embeddedCatalogCount);
    await boxes.first().check();
    await page.locator('.fy-signal-model-compare').getByRole('heading',{name:catalog.entries[0].name,exact:true}).waitFor();
    assert.equal(await page.getByRole('heading',{name:restoredLabel,exact:true}).innerText(),restoredLabel,'compressed short label restores exactly in Chromium');
    layout.push(await geometry(page,'embedded-model-catalog'));
    await page.screenshot({path:path.join(out,'static-models-'+width+'.png')});

    const riskRead=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/risk-workbench');
    await destination(page,width,'独立风险');const risk=await (await riskRead).json();
    assert.equal(risk.ok,true);assert.equal(risk.synthetic,true,'risk still comes from the original authenticated HTTP fixture');
    await page.waitForFunction(()=>document.querySelector('.fy-main')?.textContent.includes('合成总仓位'));
    layout.push(await geometry(page,'authenticated-risk'));
    await page.screenshot({path:path.join(out,'static-risk-'+width+'.png')});
    await page.evaluate(()=>location.hash='#/lab/shortline-overview');
    await page.locator('.sheet-body .record-head small').first().waitFor();
    const shadowStyles=await page.locator('.fy-shortline-sheet').evaluate(e=>[...e.shadowRoot.querySelectorAll('link[rel=stylesheet]')].map(n=>n.href));
    assert.equal(shadowStyles.length,3,'original sheet, overview and product theme all present');
    assert.ok(shadowStyles.every(href=>href.startsWith('data:text/css;')),'every shadow stylesheet is carried inside the artifact');
    assert.ok(built.sources.some(s=>s.file==='shortline-theme.css'),'theme bytes have a source fingerprint');
    layout.push(await geometry(page,'authenticated-native-shadow'));
    await page.screenshot({path:path.join(out,'static-shadow-'+width+'.png')});
    await page.evaluate(()=>location.hash='#/lab/evolution');
    const publications=page.locator('[data-published-research]');await publications.locator(':scope>summary').click();
    await page.waitForFunction(()=>document.querySelector('[data-published-research]')?.dataset.publicationStatus==='ready');
    await publications.getByRole('button',{name:'仅在本目录查看全部证券',exact:true}).click();
    assert.equal(await publications.locator('.fy-publication-card:visible').count(),16,'packed original publications and scoped risk/replacement/chronic studies validate');
    assert.deepEqual(await publications.locator('.fy-publication-card:visible').evaluateAll(cards=>cards.map(c=>c.dataset.publicationId)),
      ['QS-REAL-OHLC-01','DTL80-40-capacity','DTL80-daily-20261212',...['600050','600276','600519','601012'].map(symbol=>'DTL80-daily-'+symbol+'-20261213'),...['600276','600519'].map(symbol=>'DTL80-risk-'+symbol+'-20261213'),...['600276','600519','601012'].map(symbol=>'DTL80-volume-reference-'+symbol+'-20261213'),...['600050','600276','600519','601012'].map(symbol=>'DTL80-chronic-underwater-'+symbol+'-20261213')],'all original publications remain alongside the exact scoped additions');
    assert.equal(await publications.locator('[data-publication-field]').count(),480,'sixteen exact publications retain thirty fields each');
    const daily=publications.locator('[data-publication-id="DTL80-daily-20261212"]');
    assert.equal(await daily.locator('[data-publication-field]').count(),30);
    assert.match(await daily.innerText(),/12月9根为6涨2跌1平/);
    assert.match(await daily.innerText(),/41\.027397/);
    for(const symbol of ['600050','600276','600519','601012']){const added=publications.locator('[data-publication-id=\"DTL80-daily-'+symbol+'-20261213\"]');assert.equal(await added.locator('[data-publication-field]').count(),30);assert.match(await added.innerText(),new RegExp(symbol));}
    for(const symbol of ['600276','600519']){const risk=publications.locator('[data-publication-id="DTL80-risk-'+symbol+'-20261213"]');assert.equal(await risk.locator('[data-publication-field]').count(),30);assert.match(await risk.innerText(),/支撑候选后5/);}
    for(const symbol of ['600276','600519','601012']){const study=publications.locator('[data-publication-id="DTL80-volume-reference-'+symbol+'-20261213"]');assert.equal(await study.locator('[data-publication-field]').count(),30);assert.match(await study.innerText(),/数据窗口 2024-11-21 至 2026-12-11/);assert.match(await study.innerText(),/替换并不等于优化/);}
    for(const symbol of ['600050','600276','600519','601012']){
      const study=publications.locator('[data-publication-id="DTL80-chronic-underwater-'+symbol+'-20261213"]'),bars={'600050':440,'600276':305,'600519':424,'601012':265}[symbol];
      assert.equal(await study.locator('[data-publication-field]').count(),30);assert.match(await study.innerText(),new RegExp(symbol));assert.match(await study.innerText(),/数据窗口 2024-11-21 至 2026-12-11/);
      assert.match(await study.innerText(),new RegExp('连续'+bars+'个已提供观察条'));assert.match(await study.innerText(),/近期实际提供9条/);assert.match(await study.innerText(),/未复权\/公司行为未知/);assert.match(await study.innerText(),/不能称实际亏损、完整慢跌或策略退化/);
      await study.getByText('完整中文展示合同 · 30 项',{exact:true}).click();assert.match(await study.innerText(),/37,296/);assert.match(await study.innerText(),/2026-12-01/);assert.match(await study.innerText(),/2026-12-11/);assert.match(await study.innerText(),/2026-12-13T07:41:27\.006144/);assert.match(await study.innerText(),/不回填成精确逐股计算时刻/);await study.getByText('完整中文展示合同 · 30 项',{exact:true}).click();
    }
    assert.ok(built.sources.some(s=>s.file==='published-research-data.mjs'),'public research snapshot has a source fingerprint');
    layout.push(await geometry(page,'authenticated-published-research'));
    const reads=fixture.requests.slice(start);
    for(const pathname of ['/api/lock/unlock','/api/lock/status','/api/state','/api/risk-workbench'])assert.ok(reads.some(row=>row.path===pathname),pathname+' reaches the original HTTP server');
    assert.ok(reads.some(row=>row.path==='/api/risk-workbench'&&!!row.authorization));
    assert.equal(reads.filter(row=>row.path==='/assets/model-library-catalog.json').length,0);
    assert.deepEqual(assetRequests,[],'standalone pages need no separate modules, stylesheets, images or catalog');
    assert.deepEqual(external,[],'no external assets, models or data requests');assert.deepEqual(errors,[]);
    results.push({width,layout,catalogEntries,restoredLabel,
     anonymousApiDenied:true,wrongPasswordDenied:true,issuedTokenConsumed:true,authenticatedRiskHttp:true,
     apiRequests:reads.map(row=>({path:row.path,method:row.method,authenticated:!!row.authorization})),external,assetRequests,errors});
   }catch(error){
    await page.screenshot({path:path.join(out,'static-failure-'+width+'.png')}).catch(()=>{});
    fs.writeFileSync(path.join(out,'static-failure-'+width+'.json'),JSON.stringify({width,error:error.message,errors,external,assetRequests},null,2));throw error;
   }finally{await context.close();}
  }
  const report={scope:'actual-generated-single-file-in-Chromium-with-original-isolated-HTTP-fixture',browser:browser.version(),
   artifactSha256:built.artifactSha256,sizeBytes:built.sizeBytes,hardLimitBytes:MAX_BYTES,releaseReserveBytes:1024,
   sources:built.sources,sourceScansPreserved:true,widths:results.map(row=>row.width),results,
   inheritedAuthorizationRegressions:'original fayo-browser-check and native API suites retain full offline/revocation cases; no private API fallback introduced',
   actualDevice:false,productionData:false,externalMessages:0,realTrades:0};
  const reportFile=path.join(out,'fayo-static-artifact-browser.json');fs.writeFileSync(reportFile,JSON.stringify(report,null,2));
  console.log(JSON.stringify({scope:report.scope,browser:report.browser,artifactSha256:built.artifactSha256,sizeBytes:built.sizeBytes,
   sources:built.sources.length,widths:report.widths,restoredLabel,catalogEntries:catalog.entries.length,reportFile}));
 }finally{await browser?.close();fixture.server.closeAllConnections();if(fixture.server.listening)await new Promise(resolve=>fixture.server.close(resolve));}
}
if(require.main===module)run().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
module.exports={run};
