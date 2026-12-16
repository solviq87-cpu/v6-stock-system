'use strict';
// Native authenticated workspace, original local HTTP server and real public
// derived publications. Never acquire data, calculate studies or send messages.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {chromium}=require('playwright'),{createFixture}=require('../tests/helpers/v6-studio-fixture');
const out=process.env.FAYO_PUBLICATIONS_QA_DIR||(process.env.V6_UI_QA_DIR?path.join(process.env.V6_UI_QA_DIR,'published-research'):fs.mkdtempSync(path.join(os.tmpdir(),'fayo-publications-')));
(async()=>{
 fs.mkdirSync(out,{recursive:true});let browser,fixture;const report={scope:'native isolated HTTP with actual public QS/DTL derived publications; not production or physical devices',views:[],errors:[]};
 try{
  fixture=await createFixture({count:0});const origin='http://127.0.0.1:'+fixture.port;
  const {PUBLISHED_RESEARCH}=await import('../public/nova/published-research-data.mjs');
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  for(const width of [390,1440])for(const theme of ['light','dark']){
   const context=await browser.newContext({viewport:{width,height:1000},serviceWorkers:'block',acceptDownloads:true,colorScheme:theme});
   await context.addInitScript(({token,theme})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');localStorage.setItem('fayo-ui-theme-v2',theme);},{token:fixture.token,theme});
   const page=await context.newPage(),requests=[];page.on('pageerror',e=>report.errors.push(e.message));page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/')){let action=null;try{action=r.postDataJSON()?.action||null;}catch{}requests.push({method:r.method(),path:new URL(r.url()).pathname,action});}});
   await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   await page.goto(origin+'/nova/index.html'+'#/lab/evolution');await page.locator('.fy-evolution').waitFor();
   await page.waitForFunction(()=>[...document.querySelectorAll('.fy-evolution button')].some(b=>b.textContent==='保存双端布局'&&!b.disabled));
   const panel=page.locator('[data-published-research]');await panel.locator(':scope>summary').click();await page.waitForFunction(()=>document.querySelector('[data-published-research]')?.dataset.publicationStatus==='ready');
   await panel.getByRole('button',{name:'仅在本目录查看全部证券',exact:true}).click();const totalPublishedCards=await panel.locator('.fy-publication-card:visible').count();assert.equal(totalPublishedCards,16);
   const totalPublishedContractFields=await panel.locator('[data-publication-field]').count();assert.equal(totalPublishedContractFields,480);assert.match(await panel.innerText(),/独立共振/);
   assert.deepEqual(await panel.locator('.fy-publication-card:visible').evaluateAll(cards=>cards.map(c=>c.dataset.publicationId)),['QS-REAL-OHLC-01','DTL80-40-capacity','DTL80-daily-20261212',...['600050','600276','600519','601012'].map(symbol=>'DTL80-daily-'+symbol+'-20261213'),...['600276','600519'].map(symbol=>'DTL80-risk-'+symbol+'-20261213'),...['600276','600519','601012'].map(symbol=>'DTL80-volume-reference-'+symbol+'-20261213'),...['600050','600276','600519','601012'].map(symbol=>'DTL80-chronic-underwater-'+symbol+'-20261213')]);
   const daily=panel.locator('[data-publication-id="DTL80-daily-20261212"]');assert.match(await daily.innerText(),/12月9根为6涨2跌1平/);assert.match(await daily.innerText(),/41\.027397/);assert.match(await daily.innerText(),/2024-11-21/);assert.equal(await daily.locator('[data-publication-field]').count(),30);
   for(const symbol of ['600050','600276','600519','601012']){const added=panel.locator('[data-publication-id=\"DTL80-daily-'+symbol+'-20261213\"]');assert.equal(await added.locator('[data-publication-field]').count(),30);assert.match(await added.innerText(),new RegExp(symbol));await added.getByText('完整中文展示合同 · 30 项',{exact:true}).click();assert.match(await added.innerText(),/不是正式T\+H成熟/);await added.getByText('完整中文展示合同 · 30 项',{exact:true}).click();}
   for(const symbol of ['600276','600519']){const risk=panel.locator('[data-publication-id="DTL80-risk-'+symbol+'-20261213"]');assert.equal(await risk.locator('[data-publication-field]').count(),30);assert.match(await risk.innerText(),/缩量支撑企稳/);assert.match(await risk.innerText(),/支撑候选后5/);await risk.getByText('完整中文展示合同 · 30 项',{exact:true}).click();assert.match(await risk.innerText(),/178/);assert.match(await risk.innerText(),/另.*隔离|继续隔离|600050/);await risk.getByText('完整中文展示合同 · 30 项',{exact:true}).click();}
   const volumeReferenceStudies=await panel.locator('[data-publication-id^="DTL80-volume-reference-"]').count();assert.equal(volumeReferenceStudies,3);
   for(const symbol of ['600276','600519','601012']){const study=panel.locator('[data-publication-id="DTL80-volume-reference-'+symbol+'-20261213"]');assert.equal(await study.locator('[data-publication-field]').count(),30);assert.match(await study.innerText(),/数据窗口 2024-11-21 至 2026-12-11/);assert.match(await study.innerText(),/替换并不等于优化/);assert.match(await study.innerText(),/移除组同期限均值/);await study.getByText('完整中文展示合同 · 30 项',{exact:true}).click();assert.match(await study.innerText(),/22,724/);assert.match(await study.innerText(),/600050/);assert.match(await study.innerText(),/不以出版时刻或首次收件补造/);await study.getByText('完整中文展示合同 · 30 项',{exact:true}).click();}
   const chronicUnderwaterStudies=await panel.locator('[data-publication-id^="DTL80-chronic-underwater-"]').count();assert.equal(chronicUnderwaterStudies,4);
   for(const symbol of ['600050','600276','600519','601012']){
    const study=panel.locator('[data-publication-id="DTL80-chronic-underwater-'+symbol+'-20261213"]'),bars={'600050':440,'600276':305,'600519':424,'601012':265}[symbol];
    assert.equal(await study.locator('[data-publication-field]').count(),30);assert.match(await study.innerText(),new RegExp(symbol));assert.match(await study.innerText(),/数据窗口 2024-11-21 至 2026-12-11/);
    assert.match(await study.innerText(),new RegExp('连续'+bars+'个已提供观察条'));assert.match(await study.innerText(),/近期实际提供9条/);assert.match(await study.innerText(),/未复权\/公司行为未知/);assert.match(await study.innerText(),/不能称实际亏损、完整慢跌或策略退化/);
    await study.getByText('完整中文展示合同 · 30 项',{exact:true}).click();assert.match(await study.innerText(),/37,296/);assert.match(await study.innerText(),/2026-12-01/);assert.match(await study.innerText(),/2026-12-11/);assert.match(await study.innerText(),/2026-12-13T07:41:27\.006144/);assert.match(await study.innerText(),/不回填成精确逐股计算时刻/);
    const pendingChronic=page.waitForEvent('download');await study.getByRole('button',{name:'下载原发布正文（保留原字节）',exact:true}).click();const downloadedChronic=await pendingChronic,chronicFile=path.join(out,'chronic-'+symbol+'-'+width+'-'+theme+'.json');await downloadedChronic.saveAs(chronicFile);
    assert.equal(createHash('sha256').update(fs.readFileSync(chronicFile)).digest('hex'),PUBLISHED_RESEARCH.find(e=>e.id==='DTL80-chronic-underwater-'+symbol+'-20261213').sha256);
    await study.getByText('完整中文展示合同 · 30 项',{exact:true}).click();
   }
   const qs=panel.locator('[data-publication-id="QS-REAL-OHLC-01"]'),dtl=panel.locator('[data-publication-id="DTL80-40-capacity"]');
   assert.equal(await qs.locator('tbody tr').count(),5);assert.equal(await dtl.locator('tbody tr').count(),9);assert.match(await dtl.locator('tbody tr').nth(1).innerText(),/119\s+15\s+104\s+72,400/);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   await panel.getByLabel('封存研究执行线').selectOption('QS');assert.equal(await dtl.isVisible(),false);assert.equal(await qs.isVisible(),true);
   await qs.getByText('完整中文展示合同 · 30 项',{exact:true}).click();await panel.getByLabel('检索原研究字段').fill('缺失样本');
   assert.equal(await qs.locator('[data-publication-field]:visible').count(),1);assert.match(await qs.locator('[data-publication-field]:visible').innerText(),/未知而非零/);await panel.getByLabel('检索原研究字段').fill('');
   const pending=page.waitForEvent('download');await qs.getByRole('button',{name:'下载原发布正文（保留原字节）',exact:true}).click();const download=await pending,file=path.join(out,'original-'+width+'-'+theme+'.json');await download.saveAs(file);
   assert.equal(createHash('sha256').update(fs.readFileSync(file)).digest('hex'),PUBLISHED_RESEARCH[0].sha256);
   await panel.getByLabel('封存研究执行线').selectOption('all');await qs.getByText('完整中文展示合同 · 30 项',{exact:true}).click();
   const sealed=page.locator('[data-sealed-research]');await sealed.locator(':scope>summary').click();
   await page.waitForFunction(()=>document.querySelector('[data-sealed-research]')?.dataset.sealedStatus==='ready');
   assert.equal(await sealed.locator('[data-sealed-id]:visible').count(),3);
   assert.match(await sealed.innerText(),/不是选股胜负/);assert.match(await sealed.innerText(),/-0\.0937/);assert.match(await sealed.innerText(),/476/);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   const sealedPending=page.waitForEvent('download');await sealed.locator('[data-sealed-id="QS-PRICE-DISTRIBUTION-01"]').getByRole('button',{name:'下载原研究正文（原字节）',exact:true}).click();
   const sealedDownload=await sealedPending,sealedFile=path.join(out,'sealed-original-'+width+'-'+theme+'.json');await sealedDownload.saveAs(sealedFile);
   const {SEALED_RESEARCH}=await import('../public/nova/sealed-research-data.mjs');assert.equal(createHash('sha256').update(fs.readFileSync(sealedFile)).digest('hex'),SEALED_RESEARCH[0].sha256);
   await page.evaluate(()=>{const label=document.createElement('p');label.dataset.publicationQa='true';label.textContent='隔离原生页面 · 封存研究为原公开成果，非当前行情';document.body.prepend(label);document.activeElement?.blur();window.scrollTo(0,0);});
   // Keep the whole actual page while bounding each Chromium capture surface.
   const capture=await page.evaluate(()=>({width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight}));assert.ok(capture.height>0&&capture.height<=32768);
   const screenshots=[];for(let y=0,part=1;y<capture.height;y+=8192,part++){const clip={x:0,y,width:capture.width,height:Math.min(8192,capture.height-y)},name=part===1?`${width}-${theme}.png`:`${width}-${theme}-part${part}.png`;await page.screenshot({path:path.join(out,name),fullPage:true,clip});screenshots.push({name,...clip});}
   await page.locator('[data-publication-qa]').evaluate(e=>e.remove());
   // A prior cutoff cannot acquire a later retrospective publication. Merely
   // changing the scope masks it immediately, before another API read finishes.
   const retainedSealedDownload=await sealed.locator('[data-sealed-id="QS-PRICE-DISTRIBUTION-01"] button').elementHandle();
   const at=page.getByLabel('历史时点（北京时间）',{exact:true});await at.fill('2026-11-30T23:00');await at.dispatchEvent('change');
   assert.equal(await panel.locator('.fy-publication-card:visible').count(),0);assert.match(await panel.locator('[role=status]').innerText(),/之后才提交或收录/);
   assert.equal(await sealed.locator('[data-sealed-id]:visible').count(),0);
   assert.equal(await retainedSealedDownload.evaluate(button=>{let created=0;const original=URL.createObjectURL;URL.createObjectURL=(...args)=>{created++;return original(...args);};try{button.click();return created;}finally{URL.createObjectURL=original;}}),0,'a retained hidden study action must recheck current security and cutoff');
   await at.fill('');await at.dispatchEvent('change');const symbol=page.getByLabel('研究证券代码',{exact:true});await symbol.fill('600001');await symbol.dispatchEvent('change');assert.equal(await panel.locator('.fy-publication-card:visible').count(),0);
   assert.equal(await sealed.locator('[data-sealed-id]:visible').count(),0);
   assert.equal(await retainedSealedDownload.evaluate(button=>{let created=0;const original=URL.createObjectURL;URL.createObjectURL=(...args)=>{created++;return original(...args);};try{button.click();return created;}finally{URL.createObjectURL=original;}}),0,'a retained hidden study action must recheck current security and cutoff');
   await panel.getByRole('button',{name:'仅在本目录查看全部证券',exact:true}).click();assert.equal(await panel.locator('.fy-publication-card:visible').count(),16);
   assert.equal(requests.filter(r=>r.method!=='GET').length,0,'passive archive reading never writes, scans or sends');
   await qs.getByRole('button',{name:'查看当前证券 600000',exact:true}).click();await page.getByRole('button',{name:'关闭股票研究面板',exact:true}).click();
   assert.ok(requests.filter(r=>r.method!=='GET').every(r=>r.path==='/api/research/shortline'&&r.action==='v6:sync'),'explicit current-security detail retains only its original observation action');
   report.views.push({width,theme,totalPublishedCards,totalPublishedContractFields,volumeReferenceStudies,chronicUnderwaterStudies,chronicContractFields:120,chronicOriginalDownloadHash:true,capture,screenshots,originalContracts:60,totalDailyContractFields:150,addedDailyContractFields:120,addedRealSecurities:4,totalDailyBars:2500,addedDailyBars:2000,newDailyObservedDecemberBars:9,originalQSRows:5,originalDTLGroups:9,bodyDownloadHash:true,sealedStudies:3,sealedOriginalDownloadHash:true,staleScopedActionsBlocked:true,sourceWindowSeparated:true,olderCutoffBlocked:true,securityScope:true,overflow:false,passiveArchiveWrites:0,explicitSecurityUsesOriginalObservation:true});await context.close();
  }
  // Independent replacement/role/abort, using the same real modules and exact
  // publications, without relying on the surrounding live report.
  const page=await browser.newPage();await page.goto(origin+'/nova/index.html');
  await page.evaluate(async()=>{
   const {createPublishedResearch}=await import('/nova/published-research-view.mjs'),controller=new AbortController();
   const ctx={role:'edit',canEdit:true,signal:controller.signal},view=createPublishedResearch(ctx);document.body.replaceChildren(view.node);view.node.open=true;window.publicationQA={ctx,view,abort:()=>controller.abort()};
  });await page.waitForFunction(()=>document.querySelector('[data-published-research]')?.dataset.publicationStatus==='ready');
  const replacement=await page.evaluate(async()=>{
   const {PUBLISHED_RESEARCH}=await import('/nova/published-research-data.mjs'),{view}=publicationQA;
   const before=document.querySelector('.fy-publication-card'),input=view.node.querySelector('input');input.value='缺失';input.focus();
   const same=await view.replace(structuredClone(PUBLISHED_RESEARCH));
   const stable=document.querySelector('.fy-publication-card')===before&&input.value==='缺失'&&document.activeElement===input;
   const bad=structuredClone(PUBLISHED_RESEARCH);bad[0].body+=' ';const rejected=await view.replace(bad)===false;
   const kept=document.querySelector('.fy-publication-card')===before&&document.querySelectorAll('.fy-publication-card').length===PUBLISHED_RESEARCH.length;
   const rejectedAgain=await view.replace(bad)===false;
   const replaced=await view.replace([PUBLISHED_RESEARCH[1]]);
   return {same,stable,rejected,kept,rejectedAgain,replaced,remaining:document.querySelectorAll('.fy-publication-card').length};
  });assert.deepEqual(replacement,{same:true,stable:true,rejected:true,kept:true,rejectedAgain:true,replaced:true,remaining:1});report.replacement=replacement;
  await page.evaluate(()=>{publicationQA.ctx.role='view';publicationQA.view.refresh();});assert.equal(await page.locator('.fy-publication-card').count(),0);assert.equal(await page.locator('[data-published-research]').isVisible(),false);await page.evaluate(()=>publicationQA.abort());await page.close();
  assert.deepEqual(report.errors,[]);report.independentComponentRevocation=true;fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({views:report.views.length,errors:report.errors,independentComponentRevocation:true,out}));
 }finally{await browser?.close();await fixture?.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
