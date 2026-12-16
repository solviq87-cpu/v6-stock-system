// Isolated causal receipts exercise both native entry points; no network providers or production accounts.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const {freezeBoard,dailyReview}=require('../src/core/daily-pick-review');
const {appendEvent}=require('../src/core/research-workspace-store');
const {seedManualDay}=require('../tests/helpers/daily-trade-review-fixture');
const out=process.argv[2]||(process.env.V6_UI_QA_DIR?path.join(process.env.V6_UI_QA_DIR,'pick-review'):null),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-review-check-'));
const day='2026-11-20',at=Date.parse(day+'T10:00:00+08:00'),target='2026-11-23',now=Date.parse(target+'T16:30:00+08:00');
async function run(){
 if(!out)throw Error('需要核验输出目录');fs.mkdirSync(out,{recursive:true});
 const file=path.join(tmp,'clock');fs.writeFileSync(file,String(now));
 const server=await createFixture({count:0,clockFile:file});
 const origin='http://127.0.0.1:'+server.port,root=path.join(server.tmp,'data','daily-pick-research'),workspaceRoot=path.join(server.tmp,'data','research-workspace');
 const id='7'.repeat(64),authorize=()=>true;
 let browser;
 try{
  // Original A36 counterexample: a declared holding was never selected. Its
  // own dated account section must still be readable in the existing review.
  seedManualDay(path.join(server.tmp,'data','manual-decision-loop'),{
   buyDay:'2026-11-18',sellDay:'2026-11-19',code:'600099',suffix:'a36-browser'});
  const freeze=freezeBoard(root,{authority:'fayo-decision-center',schemaVersion:1,day,calculatedAt:at,ruleVersion:'isolated-fixture',
   sessionOpen:true,weather:{status:'green',canConsider:true},scan:{status:'finished',validQuotes:1,examined:1},reasons:[],
   cards:[{code:'600000',name:'隔离样本',authority:'fayo-decision-center',day,decisionId:id,priceBasis:'unadjusted',reason:'原始量价观察',
    quoteBasis:{code:'600000',price:10,source:'tencent',quoteAt:at-1000,receivedAt:at-500},
    plan:{decisionId:id,buyLow:9.8,buyHigh:10,target:11,stop:9},resonanceStrategies:[{id:'ranked',label:'精选'}]}]},{now:at,authorize});
  appendEvent(workspaceRoot,'analysis',{symbol:'600000',asOf:now-2000,provider:'tencent',priceBasis:'unadjusted',
   observationHash:'8'.repeat(64),bars:[{date:target,open:10,high:11.5,low:8.9,close:9.6,volume:2000,corporateAction:false,corporateActionKnownAt:now-3000,knownAt:now-2500}]},{requestId:'isolated_daily_bar',now:now-1000});
  // Save against the same original private source roots that this server's
  // dailyPickOptions supplies on HTTP reads. A readable empty journal is not
  // an unavailable source, even though neither can certify a manual fill.
  const result=dailyReview({root,workspaceRoot,day,now,authorize,save:true,
   manualRoot:path.join(server.tmp,'data','manual-decision-loop'),
   executionRoot:path.join(server.tmp,'data','shortline-research','execution-reports')});
  const endpoint=await server.request('/api/decision-center/pick-review?day='+day);assert.equal(endpoint.body.result.reviewHash,result.reviewHash);
  assert.equal(result.rows[0].execution.settledReturn.status,'unknown');
  assert.equal(result.rows[0].execution.settledReturn.reason,'no-matching-plan');
  assert.equal(endpoint.body.result.rows[0].execution.settledReturn.reason,result.rows[0].execution.settledReturn.reason);
  // A different later cohort must never replace the original Friday list.
  const laterAt=Date.parse(target+'T10:00:00+08:00'),laterId='9'.repeat(64);
  freezeBoard(root,{authority:'fayo-decision-center',schemaVersion:1,day:target,calculatedAt:laterAt,ruleVersion:'isolated-later-fixture',
   sessionOpen:true,weather:{status:'green',canConsider:true},scan:{status:'finished',validQuotes:1,examined:1},reasons:[],
   cards:[{code:'000001',name:'隔离后续样本',authority:'fayo-decision-center',day:target,decisionId:laterId,priceBasis:'unadjusted',reason:'另一个交易日冻结名单',
    quoteBasis:{code:'000001',price:10,source:'tencent',quoteAt:laterAt-1000,receivedAt:laterAt-500},
    plan:{decisionId:laterId,buyLow:9.8,buyHigh:10,target:11,stop:9},resonanceStrategies:[{id:'ranked',label:'精选'}]}]},
   {now:laterAt,authorize});
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  const views=[];
  for(const [width,route] of [[1440,'/nova/index.html'],[390,'/nova/index.html']]){
   const context=await browser.newContext({viewport:{width,height:width===390?844:900},serviceWorkers:'block'}),page=await context.newPage();
   const external=[],writes=[];
   await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin){external.push(u.hostname);return r.abort();}if(r.request().method()!=='GET')writes.push(u.pathname);return r.continue();});
   await context.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},server.token);
   await page.goto(origin+route);const section=page.locator('.fy-pick-review');
   try{await section.getByText(/已冻结入选 1.*下跌 1/).waitFor({timeout:12000});}catch(error){
    console.error({width,card:await section.innerText(),receipt:(await server.request('/api/decision-center/account-summary')).body.summary?.pickReview});throw error;
   }
   await section.getByText('逐股依据和后续走势',{exact:true}).click();
   await section.getByRole('heading',{name:/600000.*首次入选/}).waitFor();
   assert.match(await section.innerText(),/原始量价观察/);assert.match(await section.innerText(),/先后未知/);
   await section.getByRole('searchbox',{name:'按股票或策略筛选',exact:true}).fill('无此策略');await section.getByText('当前筛选没有匹配记录').waitFor();
   await section.getByRole('searchbox',{name:'按股票或策略筛选',exact:true}).fill('精选');await section.getByRole('heading',{name:/600000.*首次入选/}).waitFor();
   await section.evaluate(el=>el.scrollIntoView({block:'start'}));await section.screenshot({path:path.join(out,'逐股复盘-'+width+'.png')});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   let release;
   const pending=new Promise(resolve=>{release=resolve;});
   let intercepted;
   const seen=new Promise(resolve=>{intercepted=resolve;});
   await page.route('**/api/decision-center/pick-review?day=2026-11-19',async r=>{
    const response=await r.fetch();intercepted();await pending;
    try{await r.fulfill({response});}catch{}
   });
   const dateInput=section.getByLabel('冻结名单日期');
   await dateInput.fill('2026-11-19');await seen;
   await dateInput.fill(day);await section.getByRole('heading',{name:/600000.*首次入选/}).waitFor();release();
   await page.waitForFunction(()=>document.querySelector('.fy-pick-review h2').textContent.includes('2026-11-20'));
   await page.route('**/api/decision-center/account-summary',r=>r.abort('failed'));await page.reload();
   await page.getByRole('button',{name:/确认成交持仓.*原档案无法读取/}).waitFor();
   await page.getByRole('button',{name:/行情来源/}).waitFor();
   const privateKeys=await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes('pick-review')||k.includes('account-summary')));
   assert.deepEqual(privateKeys,[]);
   views.push({route,width,summaryClicks:0,detailClicks:1,outOfOrder:'selected day retained',failedPrivateRead:'isolated card failure',external,writes});assert.deepEqual(external,[]);
   await page.goto(origin+route+'#/opportunities/intraday');
   const radar=page.getByRole('region',{name:'盘中新机会',exact:true});
   await radar.locator('summary').filter({hasText:'上一交易日选股复盘'}).click();
   await radar.getByRole('heading',{name:/600000.*首次入选/}).waitFor();
   assert.match(await radar.innerText(),/T\+1.*已回验.*收 9.60/);
   await radar.getByLabel('按股票或策略筛选').fill('000001');
   await radar.getByText(/已核对 1 条冻结记录/).waitFor();
   await radar.getByLabel('按股票或策略筛选').fill('');
   await radar.getByLabel('冻结名单日期').fill(target);
   await radar.getByRole('heading',{name:/000001.*首次入选/}).waitFor();
   assert.equal(await radar.getByRole('heading',{name:/600000.*首次入选/}).count(),0,'a date change cannot retain another cohort');
   await radar.getByLabel('冻结名单日期').fill(day);
   await radar.getByRole('heading',{name:/600000.*首次入选/}).waitFor();
   assert.equal(await radar.getByRole('heading',{name:/000001.*首次入选/}).count(),0,'later selections cannot replace the original list');
   await radar.getByLabel('冻结名单日期').fill('2026-11-19');
   const account=radar.locator('[data-daily-account-review]');
   await account.getByRole('heading',{name:/600099.*持仓期 1/}).waitFor();
   assert.match(await account.innerText(),/期初 100 股 → 期末 60 股/);
   assert.match(await account.innerText(),/当日已实现盈亏 35.00 元/);
   assert.match(await account.innerText(),/未获券商核验/);
   assert.match(await account.innerText(),/缺少可证明所选日期与知晓时点的原模拟账务读回/);
   assert.equal(await account.locator('[data-daily-manual-operation]').count(),1);
   assert.match(await radar.innerText(),/当日没有冻结名单，入选数未知/);
   assert.equal(await radar.locator('[data-review-count="selected"]').count(),0);
   assert.equal(await radar.getByRole('heading',{name:/首次入选/}).count(),0);
   await account.screenshot({path:path.join(out,'manual-no-freeze-'+width+'.png')});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   views.at(-1).manualNoFreeze={day:'2026-11-19',code:'600099',openingQuantity:100,closingQuantity:60,
    realizedPnlCents:3500,visibleOperations:1,selectedCount:null,paperStatus:'time-unverifiable'};
   await radar.getByLabel('冻结名单日期').fill(day);
   await radar.getByRole('heading',{name:/600000.*首次入选/}).waitFor();
   const preserved=(await server.request('/api/decision-center/pick-review?day='+day)).body.result;
   assert.equal(preserved.rows[0].freezeHash,freeze.hash);assert.equal(preserved.reviewHash,result.reviewHash);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.deepEqual(external,[]);
   assert.equal(writes.some(p=>/paper|push|save|order|trade/.test(p)),false);await context.close();
  }
  fs.writeFileSync(path.join(out,'隔离逐股复盘.json'),JSON.stringify({source:'isolated-native-journal-and-browser-fixture',freezeHash:freeze.hash,
   reviewHash:result.reviewHash,counts:result.counts,row:result.rows[0],views},null,2));console.log(JSON.stringify({views,hash:result.reviewHash}));
 }finally{await browser?.close();await server.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true}));
