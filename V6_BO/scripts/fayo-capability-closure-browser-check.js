'use strict';
// Native product, real local HTTP and original workers. Synthetic history only;
// execute inside api-reproduce's loopback-only network namespace.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('playwright');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const {workbook}=require('../tests/helpers/stock-workbook-fixture');
if(process.env.FAYO_REQUIRE_LOOPBACK_ONLY==='1')assert.deepEqual(Object.keys(os.networkInterfaces()),['lo']);
const report={scope:'native product + original HTTP/worker; synthetic inputs; no production or physical device',mode:process.env.FAYO_CAPABILITY_SECTION||'full',completed:false,cases:[],externalRequests:[],pageErrors:[]};
(async()=>{
 report.serviceClock='wall clock; synthetic historical inputs retain their own dates';
 let f,browser;
 try{
  // The private child PATH contains no host interpreters. Resolve only
  // the stock workbook reader's isolated standard-library Python interpreter.
  const python=require('node:child_process').execFileSync('python3',['-I','-c','import sys;print(sys.executable)'],{encoding:'utf8'}).trim();
  assert.ok(path.isAbsolute(python));
  f=await createFixture({count:3,extraGuard:'process.env.V6_MODEL_PYTHON='+JSON.stringify(python)+';'});
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  const origin='http://127.0.0.1:'+f.port;
  for(const width of [1366,390]){
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
   await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(report.externalRequests.push(new URL(r.request().url()).origin),r.abort()));
   await context.addInitScript(({token})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');Object.defineProperty(Navigator.prototype,'onLine',{get:()=>true});},{token:f.token});
   const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>report.pageErrors.push(e.message));
   let paperPrompt=null;
   page.on('dialog',async dialog=>{
    if(new URL(page.url()).origin===origin&&dialog.type()==='confirm'&&(/^确认启动(自适应研究任务|完整实验任务)？仅执行研究，不触发交易或通知。$/.test(dialog.message())||
        dialog.message()===paperPrompt))await dialog.accept();
    else await dialog.dismiss();
   });
   const session=await context.newCDPSession(page);await session.send('Network.enable');await session.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
   // initialSnapshot coalesces an early stream handshake with the first
   // state read. Require both real authorities, independent of arrival order.
   const startup=Promise.all(['/api/state','/api/stream'].map(endpoint=>
    page.waitForResponse(r=>new URL(r.url()).pathname===endpoint&&r.status()===200)));
   await page.goto(origin+'/nova/index.html'+'#/lab/strategies');await (await startup)[0].finished();
   const main=page.locator('.fy-main');
   const panel=title=>main.locator('section').filter({has:page.getByRole('heading',{name:title,exact:true})}).first();
   const submit=async(region,label,endpoint,expectedInput)=>{
    const control=region.getByRole('button',{name:label,exact:true});
    // The first mobile action needs layout and scrolling before dispatch.
    // Keep the 15 s response budget separate from button actionability and
    // require the response of the submitted POST, not another request.
    await control.click({trial:true});
    const [sent]=await Promise.all([
     page.waitForRequest(r=>r.url()===origin+endpoint&&r.method()==='POST'),
     control.click()
    ]);
    if(expectedInput)assert.deepEqual(sent.postDataJSON(),expectedInput);
    let timer,response;
    try{
     response=await Promise.race([sent.response(),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error(label+' POST 未在 15 秒内返回')),15000);
     })]);
    }finally{clearTimeout(timer);}
    assert.ok(response,label+' POST '+(sent.failure()?.errorText||'无回包'));
    assert.equal(response.status(),200,label+' HTTP');
    const body=await response.json();assert.equal(body.ok,true,JSON.stringify(body));
    await page.waitForFunction(el=>!el.disabled,await control.elementHandle());
    const result=body.result??body,rows=Array.isArray(result)?result:result?.items??result?.ranked??result?.rows;
    const expected=Array.isArray(rows)&&rows.length===0?'已读取，本期没有符合条件的记录。':'已读取研究结果';
    try{await region.locator('output[role=status]').getByText(expected,{exact:true}).waitFor();}
    catch(error){if(process.env.V6_UI_QA_DIR)await page.screenshot({path:path.join(process.env.V6_UI_QA_DIR,'capability-failed-'+width+'.png')});throw Error(label+' | actual status: '+await region.locator('output[role=status]').textContent()+' | visible: '+await region.locator('output[role=status]').isVisible()+' | expected: '+expected);}
    return body;
   };
   if(process.env.FAYO_CAPABILITY_SECTION!=='source'){
   const four=panel('规则交叉检验');await four.getByRole('heading',{name:'规则交叉检验',exact:true}).waitFor();
   await four.getByText('补充自己的历史资料（可选）',{exact:true}).click();
   await four.getByText('或粘贴完整证据',{exact:true}).click();
   const text=four.locator('textarea'),comparisonInput={scores:{trendScore:60,relativeStrengthScore:59}};
   await text.fill(JSON.stringify(comparisonInput));
   const comparison=await submit(four,'对照四套规则','/api/research/rule-comparison',comparisonInput);
   assert.deepEqual(comparison.analysis.systems.gpt[0].rules.map(x=>x.status),['pass','fail','unknown']);
   await four.getByText('导出本次证据',{exact:true}).waitFor();
   // Resume reads fresh authenticated state. The comparison uses only the
   // pasted request, so a refresh cannot replace it with an archive result.
   const resumed=page.waitForResponse(r=>r.url()===origin+'/api/state'&&r.status()===200);
   await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
   await (await resumed).finished();
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
   assert.ok(await four.getByText('导出本次证据',{exact:true}).isVisible(),'independent comparison lost on foreground refresh');
   report.cases.push({width,id:'ruleComparison',backendStatuses:['pass','fail','unknown'],nativeResultVisible:true});
   // A new input invalidates the displayed conclusion, not just pending reads.
   await text.fill('{');
   assert.equal(await four.getByText('导出本次证据',{exact:true}).count(),0,'changed input must remove the old result and its export');
   await four.getByRole('button',{name:'对照四套规则',exact:true}).click();
   await four.locator('output').filter({hasText:/JSON|Unexpected|Expected/}).waitFor();
   assert.equal(await four.getByText('导出本次证据',{exact:true}).count(),0);
   report.cases.push({width,id:'ruleComparison-input-change',oldResultRemoved:true,invalidJsonRejected:true});
   const study=panel('战法实验台'),catalogResponse=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/research/strategy36');
   await study.getByRole('button',{name:'载入规则目录',exact:true}).click();const catalog=await(await catalogResponse).json();
   assert.equal(new Set(catalog.catalog.strategies.map(x=>x.id)).size,36);await study.getByText('规则目录已载入。修改仅用于这次实验。',{exact:true}).waitFor();
   report.cases.push({width,id:'strategy36Catalog',uniqueRules:36,nativeResultVisible:true});
   await page.evaluate(()=>location.hash='#/lab/backtest');
   const history=panel('历史实验');await history.getByText('补充自己的历史资料（可选）',{exact:true}).click();await history.getByText('或粘贴完整证据',{exact:true}).click();
   const bars=require('../config/research-calendar-2026.json').sessions
    .filter(x=>x.open&&x.date<='2026-11-30').slice(-65).map(({date})=>({
     date,open:10,high:11,low:9,close:10,volume:100000,amount:1000000,
     isST:false,suspended:false,tradable:true,statusKnownAt:Date.parse(date+'T09:15:00+08:00'),
     priceKnownAt:Date.parse(date+'T16:00:00+08:00')
    }));
   await history.locator('textarea').fill(JSON.stringify({source:'fixture',priceBasis:'unadjusted',strictHistoricalStatus:true,asOf:bars.at(-1).date,stocks:[{symbol:'600000',market:'main',volumeUnit:'shares',feed:{source:'imported',timestamp:Date.now()},bars}]}));
   for(const [id,label,endpoint]of [['scan','仅扫描形态与条件','/api/research/scan'],['ledger','仅重建研究账本','/api/research/ledger'],['nativeDaily','原策略历史对照','/api/reference-strategy-research'],['complete','运行完整实验','/api/research/complete-run']]){
    const body=await submit(history,label,endpoint);assert.ok(body.result||body.research);await history.getByRole('button',{name:'导出本次证据',exact:true}).waitFor();
    if(id==='complete'){assert.equal(body.result.reconciliation.paper.balanced,true);assert.equal(body.result.reconciliation.backtest.balanced,true);}
    report.cases.push({width,id,originalWorker:true,nativeResultVisible:true});
   }
   const paper=panel('研究模拟账本');await paper.getByLabel('研究账户ID',{exact:true}).fill('closure-browser-'+width);
   paperPrompt='确认向历史研究账户 closure-browser-'+width+' 追加 1 只证券的历史？首只 '+bars.length+' 根，'+bars[0].date+' 至 '+bars.at(-1).date+'。仅作离线回放。';
   const append=await submit(paper,'追加历史至模拟账本','/api/research/paper-account');assert.equal(append.reconciliation.balanced,true);
   const persisted=(await f.request('/api/research/paper-account?accountId=closure-browser-'+width)).body;
   assert.equal(persisted.account.reportHash,append.account.reportHash);assert.equal(persisted.account.revision,append.account.revision);
   const repeated=await submit(paper,'追加历史至模拟账本','/api/research/paper-account');assert.equal(repeated.updated,false);assert.equal(repeated.account.reportHash,persisted.account.reportHash);
   paperPrompt=null;
   report.cases.push({width,id:'historicalPaper',originalWorker:true,nativeResultVisible:true,persistedRevision:persisted.account.revision,replayUpdated:false});
   await page.evaluate(()=>location.hash='#/lab/sources');const list=panel('股票清单入口');
   await list.getByText('使用自己的股票清单（可选）',{exact:true}).click();
   await list.locator('input[type=file]').setInputFiles({name:'synthetic.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:workbook({sheets:[{name:'验证',rows:[['代码','名称'],['000001','测试甲'],['600001','测试乙'],['000001','测试甲']]}]})});
   const pending=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/research/import-workbook');await list.getByRole('button',{name:'预览清单',exact:true}).click();const parsed=await(await pending).json();assert.equal(parsed.ok,true,parsed.error);assert.equal(parsed.result.preview.items.length,2);
   await list.getByText('2 只待核验 · 1 条重复 · 0 条未识别',{exact:true}).waitFor();assert.equal(await list.getByRole('button',{name:'选择研究',exact:true}).count(),2);
   report.cases.push({width,id:'workbook',serverImported:2,duplicates:1,nativeSelectable:2,persisted:parsed.result.persisted});
   await page.evaluate(()=>location.hash='#/lab/learning');await main.getByRole('button',{name:'已有学习进度',exact:true}).click();
   const progress=panel('学习进度与复访');const learningResponse=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/learn-status');
   await progress.getByRole('button',{name:'读取学习进度',exact:true}).click();const learning=await(await learningResponse).json();
   const learningState=learning.result??learning.status??learning;assert.equal(learningState.counts.total,0);await progress.getByText('无效证据不是预测错误。成熟记录数不等于独立成熟样本数。样本外效果须核对原验证报告。',{exact:true}).waitFor();
   report.cases.push({width,id:'learnRead',total:0,matured:0,nativeResultVisible:true,realMaturedSamples:false});
   const runtime=panel('本地研究运行条件'),runtimeResponse=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/research/learning-runtime');
   await runtime.getByRole('button',{name:'检查当前运行条件',exact:true}).click();const condition=await(await runtimeResponse).json();assert.equal(condition.ok,true);
   await runtime.getByRole('heading',{name:'运行预检',exact:true}).waitFor();
   await runtime.getByText('推理验证 · 未验证',{exact:true}).waitFor();
   await runtime.getByText('生产就绪 · 未验证',{exact:true}).waitFor();report.cases.push({width,id:'runtimeRead',nativeResultVisible:true,inferenceCertified:false});
   if(process.env.FAYO_CAPABILITY_SECTION==='research'){await context.close();continue;}
   await page.evaluate(()=>location.hash='#/settings/devices');
   await main.getByRole('button',{name:'清理30天未活跃授权',exact:true}).click();
   const reviewed=page.getByRole('alertdialog',{name:'清理历史授权',exact:true}),pruneResponse=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/lock/devices'&&r.request().method()==='POST');
   await reviewed.getByRole('button',{name:'确认执行',exact:true}).click();const pruned=await(await pruneResponse).json();assert.equal(pruned.ok,true);assert.equal(pruned.removed,0);await reviewed.waitFor({state:'detached'});
   report.cases.push({width,id:'devicePrune',explicitReview:true,nativeServerResponse:true,removed:0,positiveRemoval:'separate fayo-capability-access-http test'});
   await page.evaluate(()=>location.hash='#/assets/holdings');
   const holdingsFile=path.join(f.tmp,'holdings.json'),stored=()=>JSON.parse(fs.readFileSync(holdingsFile,'utf8'));
   const card=()=>main.locator('[data-holding-code="600000"]');
   const holdAction=async(control,action)=>{
    const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/holdings'&&r.request().method()==='POST'&&r.request().postDataJSON().action===action);
    await control.click();const data=await(await response).json();assert.equal(data.ok,true,JSON.stringify(data));return data;
   };
   await main.getByRole('button',{name:'记录持仓',exact:true}).click();
   let holdingForm=main.locator('form').filter({has:page.getByRole('heading',{name:'记录一笔持仓',exact:true})});
   for(const [label,value]of [['股票代码','600000'],['股票名称','隔离闭环资产'],['成本价','10'],['股数','100']])await holdingForm.getByLabel(label,{exact:true}).fill(value);
   await holdAction(holdingForm.getByRole('button',{name:'加入资产簿',exact:true}),'add');await card().getByText('隔离闭环资产',{exact:true}).waitFor();assert.equal(stored().items[0].shares,100);
   report.cases.push({width,id:'holdings.add',nativeForm:true,persistedShares:100,nativeReload:true});
   const peer=await context.newPage();peer.setDefaultTimeout(15000);await peer.goto(origin+'/nova/index.html'+'#/assets/holdings');
   const peerCard=peer.locator('[data-holding-code="600000"]');await peerCard.getByText('100',{exact:true}).waitFor();
   await card().getByRole('button',{name:'编辑',exact:true}).click();holdingForm=main.locator('form').filter({has:page.getByRole('heading',{name:'调整持仓',exact:true})});await holdingForm.getByLabel('股数',{exact:true}).fill('200');
   await holdAction(holdingForm.getByRole('button',{name:'保存调整',exact:true}),'update');await card().getByText('200',{exact:true}).waitFor();assert.equal(stored().items[0].shares,200);
   await peerCard.getByText('200',{exact:true}).waitFor();
   report.cases.push({width,id:'holdings.update',persistedShares:200,nativeReload:true,secondClientAutomaticallyUpdated:true,sharedSyntheticSession:true});
   await holdAction(card().getByRole('button',{name:'暂停提醒',exact:true}),'mute');await card().getByRole('button',{name:'恢复提醒',exact:true}).waitFor();assert.equal(stored().items[0].mute,true);
   report.cases.push({width,id:'holdings.mute',persistedMute:true,nativeReload:true});
   await holdAction(card().getByRole('button',{name:'锁定仓位',exact:true}),'setlocked');await card().getByRole('button',{name:'解除锁定',exact:true}).waitFor();assert.equal(stored().items[0].locked,true);
   report.cases.push({width,id:'holdings.setlocked',persistedLocked:true,nativeReload:true});
   await main.getByRole('button',{name:'锁定一笔仓位',exact:true}).click();const quick=main.locator('form').filter({has:page.getByRole('heading',{name:'快速锁仓',exact:true})});await quick.getByLabel('股票代码',{exact:true}).fill('600000');await quick.getByLabel('股数',{exact:true}).fill('300');
   await holdAction(quick.getByRole('button',{name:'确认锁仓',exact:true}),'lock');await card().getByText('300',{exact:true}).waitFor();assert.equal(stored().items[0].shares,300);
   report.cases.push({width,id:'holdings.lock',persistedShares:300,nativeReload:true});
   await card().getByRole('checkbox').check();await main.getByRole('button',{name:'移除所选',exact:true}).click();
   await holdAction(page.getByRole('alertdialog').getByRole('button',{name:'确认执行',exact:true}),'removeMany');await card().waitFor({state:'detached'});assert.deepEqual(stored().items,[]);
   report.cases.push({width,id:'holdings.removeMany',persistedItems:0,nativeReload:true});
   await peerCard.waitFor({state:'detached'});await peer.close();
   }
   await page.evaluate(()=>location.hash='#/settings/source');
   const sourceChoice=main.locator('select[name="source-file"]'),sourceText=main.getByRole('textbox',{name:'源文件内容',exact:true});
   await sourceChoice.waitFor();await sourceChoice.selectOption('public/nova/market.js');
   let releaseLate,receivedLate;const received=new Promise(r=>receivedLate=r);
   const delay=async route=>{const response=await route.fetch();receivedLate();await new Promise(r=>releaseLate=r);await route.fulfill({response});};
   await page.route('**/api/source?file=public%2Fnova%2Fmarket.js',delay);
   await main.getByRole('button',{name:'读取文件',exact:true}).click();await received;
   await sourceChoice.selectOption('public/nova/research.js');
   const newer=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/source');await main.getByRole('button',{name:'读取文件',exact:true}).click();await newer;
   const expected=fs.readFileSync(path.join(f.tmp,'public/nova/research.js'),'utf8');await page.waitForFunction(expected=>document.querySelector('textarea[aria-label="源文件内容"]').value===expected,expected);
   const late=page.waitForResponse(r=>new URL(r.url()).searchParams.get('file')==='public/nova/market.js');releaseLate();await late;await page.unroute('**/api/source?file=public%2Fnova%2Fmarket.js',delay);
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert.equal(await sourceText.inputValue(),expected,'late file response cannot overwrite the current file');
   await main.getByRole('button',{name:'预览保存',exact:true}).click();await page.getByRole('alertdialog').waitFor();
   // Keep the full source in the editor. Exercise the native input event
   // without synthesizing a replacement of the entire large source file.
   await sourceText.press('Control+End');await page.keyboard.insertText('\n// changed after preview\n');
   assert.equal(await sourceText.inputValue(),expected+'\n// changed after preview\n');assert.equal(await page.getByRole('alertdialog').count(),1,'the explicit review keeps its original snapshot');
   const originalSave=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/source'&&r.request().method()==='POST');await page.getByRole('alertdialog').getByRole('button',{name:'确认执行',exact:true}).click();assert.equal((await(await originalSave).json()).ok,true);
   assert.equal(fs.readFileSync(path.join(f.tmp,'public/nova/research.js'),'utf8'),expected);
   report.cases.push({width,id:'source',originalHTTP:true,lateResponseIgnored:true,currentFileUnchanged:true});
   const draft=await sourceText.inputValue();await main.getByRole('button',{name:'预览保存',exact:true}).click();
   const saveResponse=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/source'&&r.request().method()==='POST');
   await page.getByRole('alertdialog').getByRole('button',{name:'确认执行',exact:true}).click();const saved=await(await saveResponse).json();assert.equal(saved.ok,true);
   assert.equal(fs.readFileSync(path.join(f.tmp,'public/nova/research.js'),'utf8'),draft);assert.equal(fs.readFileSync(path.join(f.tmp,'public/nova/research.js.bak'),'utf8'),expected);
   report.cases.push({width,id:'sourceSave',originalHTTP:true,reviewedContentPersisted:true,previousBytesBackedUp:true});
   const aggregate=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/source-all'),download=page.waitForEvent('download');
   await main.getByRole('button',{name:'下载源代码汇总',exact:true}).click();const archive=await(await aggregate).json();await download;assert.ok(archive.source.includes(draft));
   report.cases.push({width,id:'sourceAll',originalHTTP:true,downloadReceived:true,currentBytesIncluded:true});
   await context.close();
  }
  for(const width of process.env.FAYO_CAPABILITY_SECTION?[]:[1366,390]){
   const bootstrap=await createFixture({count:1,bootstrap:true});let context;
   try{
    const base='http://127.0.0.1:'+bootstrap.port;context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
    await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    await context.addInitScript(()=>Object.defineProperty(Navigator.prototype,'onLine',{get:()=>true}));
    const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>report.pageErrors.push(e.message));const cdp=await context.newCDPSession(page);await cdp.send('Network.enable');await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    await page.goto(base+'/nova/index.html');
    const gate=page.locator('.fy-gate');await gate.getByLabel('访问口令',{exact:true}).fill(bootstrap.password);
    await gate.getByLabel('初始化凭证（按部署要求填写）',{exact:true}).fill(bootstrap.setupToken);
    const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/lock/setup');await gate.getByRole('button',{name:'创建口令并进入绯曜',exact:true}).click();assert.equal((await(await response).json()).ok,true);
    await page.locator('.fy-product-title h1').waitFor();assert.equal((await bootstrap.request('/api/lock/status')).body.hasPassword,true);
    assert.ok(JSON.parse(fs.readFileSync(path.join(bootstrap.tmp,'access.json'),'utf8')).hash);
    report.cases.push({width,id:'setup',nativeForm:true,privateCapabilityRequired:true,originalPersistenceVerified:true,authorizedProductVisible:true});
   }finally{await context?.close();await bootstrap.close();}
  }
  assert.deepEqual(report.externalRequests,[]);assert.deepEqual(report.pageErrors,[]);report.completed=true;
 }finally{await browser?.close();await f?.close();if(process.env.FAYO_CAPABILITY_OUTPUT)fs.writeFileSync(process.env.FAYO_CAPABILITY_OUTPUT,JSON.stringify(report,null,2)+'\n');}
 console.log(JSON.stringify(report,null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
