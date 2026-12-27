'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const offset=Date.parse('2026-12-03T10:30:00+08:00')-Date.now();
const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
const injection=`
let radarBusy=false;
setInterval(async()=>{
 const file=path.join(__dirname,'radar-command');if(radarBusy||!fs.existsSync(file))return;
 radarBusy=true;const stage=fs.readFileSync(file,'utf8');fs.unlinkSync(file);
 try{
  fetchNewsPage=async()=>({data:{fastNewsList:[]}});await refreshNews();
  const now=Date.now(),price=stage==='near'?10.7:stage==='confirmed'?10.9:10.4;
  const q={code:'600321',name:'条件验收股票',price,pct:1,volume:100000,amount:1e7,turnover:1,mainInflow:null,
   quoteAt:now-(stage==='stale'?16000:200),receivedAt:now,quoteSource:'tencent',quoteMode:'public-live-unverified',canNotify:true,canTrade:true};
  S.stocks=[];S.candidatePool=[];S.stocksAt=now;em.fetchBatchSnapshot=async codes=>codes.includes(q.code)?[q]:[];
  await tick();fs.writeFileSync(path.join(__dirname,'radar-result'),JSON.stringify({stage,error:S.loop.lastError,queued:[...INTRADAY.buf.values()].map(entry=>({code:entry.row.code,signalId:entry.row.signalId,type:entry.row.type})),signalIds:S.signals.filter(row=>row.watchCondition).map(row=>row.signalId)}));
 }finally{radarBusy=false;}
},50).unref();
`;

// The existing journey below exercises the real monitor, HTTP and journal.
// These additional deterministic responses exercise the full native workspace
// DOM, including late reads. They are synthetic presentation evidence, not a
// provider, production scheduling or receiving-device delivery certification.
async function workspaceSamples(root,now){
 const {createOpportunityRadar}=require('../src/server/opportunity-radar');
 const {createRadarPublicationCoverage}=require('../src/core/radar-publication-coverage');
 const {projectRadarStrategyCohort}=require('../src/core/radar-strategy-cohort');
 const {createOpportunityEvaluator}=require('../src/strategy/opportunity-observations');
 const {createRuleChecks,createRadarRuleBatch}=require('../src/core/radar-rule-execution');
 const today='2026-12-03',historyDay='2026-11-20',fromDay='2026-11-09',code='600321';
 const hash=n=>n.toString(16).padStart(64,'0'),radars=new Map();
 for(const day of [today,historyDay]){
  const at=day===today?now-1000:Date.parse(day+'T10:30:00+08:00');
  const radar=createOpportunityRadar({root:path.join(root,day),clock:()=>at,canWrite:()=>true});
  const q={code,name:'公开回执样本',price:10,pct:0,volume:100,amount:3e8,turnover:5,floatCap:50e8,quoteAt:at-200,receivedAt:at,
   quoteSource:'tencent',quoteMode:'public-live-unverified',priceBasis:'unadjusted',canNotify:true,canTrade:true};
  const signal={...q,ts:at,type:'趋势票',publicMarketDiscovery:true,signalId:hash(day===today?1:2),
   evidenceArchiveStatus:'archived',qualityEvidence:{canNotify:true},logic:'原条件样本',strategyVersion:'v1',
   matchedStrategies:[{id:'radar/prior-high',label:'原前高',family:'trend'}]};
  // The actual evaluator and accumulator provide both executed and reused
  // receipts. Missing daily bars stay unknown; no pattern invents a signal.
  const publicQuotes=[q,{...q,code:'600322'}],evaluate=createOpportunityEvaluator({quotes:publicQuotes,now:at});
  const checks=publicQuotes.map(()=>createRuleChecks());publicQuotes.forEach((quote,i)=>evaluate(quote,checks[i]));
  const batch=createRadarRuleBatch(2);batch.record(code,'evaluated',checks[0]);batch.record('600322','reused',checks[1]);
  radar.observe({signals:[signal],quotes:publicQuotes,publicOnly:true,ruleExecution:batch.finish()});
  assert.equal(radar.view({day,now:at}).scanProgress.lastBatch.ruleExecution.patternExecution.patterns.length,6);
  const group=[q],groups=new Map([[code,group],['600322',[{...q,code:'600322'}]]]);
  const publication=createRadarPublicationCoverage({receivedAt:at,snapshotVersion:hash(10),now:at,
   roster:{day,receivedAt:at-500,sha256:hash(11),codes:new Set([code,'600322','600323'])},groups});
  assert.ok(publication);assert.equal(publication.record(code,group,'evaluated',at),true);
  radar.setWork({pending:1,scope:'coalesced-original-public-input',publicationCoverage:publication.receipt()});
  const pushes=['飞书','飞书·私密'].map((channel,i)=>({id:'fixture-'+i,ts:at,status:'✅ 已送达',channel,
   signalRefs:[{code,signalId:signal.signalId,ts:at}]}));
  radars.set(day,role=>radar.view({day,now,quotes:[q],actor:role,publicOnly:role!=='edit',pushes}));
 }
 const dates=['2026-11-09','2026-11-10','2026-11-11','2026-11-12','2026-11-16','2026-11-17','2026-11-18','2026-11-19'];
 const observed=dates.flatMap(day=>['600000','600001','600002','600003'].map(code=>({day,code})));
 const cells=[...observed,...Array.from({length:116},(_,i)=>({day:historyDay,code:String(603000+i)}))];
 function cohort(missing=false){
  return projectRadarStrategyCohort({fromDay,day:historyDay,code:null,now,listCells:()=>cells,review:(day,code)=>{
   const i=observed.findIndex(c=>c.day===day&&c.code===code);
   if(i<0)return {scope:'editor-original-radar-next-session',day,code,asOf:now,status:'no-public-records',rootCount:0,observedCount:0,rows:[],canTrade:false};
   const id=hash(100+i),x={rootSignalId:id,targetDay:historyDay,calendarHash:hash(500),status:missing?'missing-bar':'observed-price-change',
    anchor:{rootSignalId:id,code,day,priceBasis:'unadjusted',price:10,source:'tencent'},
    rules:[{id:['600000','600001'].includes(code)?'radar/browser-a':'radar/browser-b',version:'v1'}],
    changePct:missing?null:0,close:missing?null:10,receivedAt:now-1,
    binding:missing?null:{rootSignalId:id,anchorArchiveId:hash(1000+i),targetBarArchiveHash:hash(2000+i),observationHash:hash(3000+i),calendarHash:hash(500)}};
   return {scope:'editor-original-radar-next-session',day,code,asOf:now,status:'available',rootCount:1,observedCount:missing?0:1,rows:[x],canTrade:false};
  }});
 }
 // Use the original parser, observation/journal writers and next-session
 // reader for the price-only receipt. The byte transport is a local fixture;
 // it supplies no company-action metadata and never contacts a provider.
 const target='2026-11-23',workspaceRoot=path.join(root,'price-only-workspace');
 const history=await require('../src/core/public-stock-history').fetchPublicStockHistory({symbol:code,provider:'tencent',historyDays:120},
  {now:()=>now,requestJson:async()=>({raw:Buffer.from(JSON.stringify({code:0,data:{['sh'+code]:{
   day:[[target,'10','11','12','9','90']],qt:{['sh'+code]:['1','公开回执样本',code]}}}}))})});
 assert.equal(history.status,'observed-unverified');assert.equal(history.stock.bars[0].corporateAction,undefined);
 const observation=require('../src/core/stock-observation-store').retainStockObservation(path.join(root,'price-only-observations'),
  {stock:history.stock,observedAt:history.retrievedAt});
 require('../src/core/research-workspace-store').appendEvent(workspaceRoot,'analysis',{
  asOf:now,symbol:code,provider:history.provider,priceBasis:history.priceBasis,
  observationHash:observation.observationHash,bars:observation.stock.bars},{requestId:'radar_browser_original_prices',now});
 const priceOnlyReceipt=require('../src/core/radar-next-session-review').readRadarNextSessionReview({
  root:path.join(root,historyDay),workspaceRoot,day:historyDay,code,now});
 // Use the original first-confirmation receipt for every scenario. A mock
 // with only the price and ID cannot prove this was the selected source.
 const discovery=priceOnlyReceipt.rows[0].anchor;
 assert.equal(discovery.rootSignalId,hash(2));
 assert.equal(discovery.source,'tencent');
 assert.equal(discovery.discoveredAt,Date.parse(historyDay+'T10:30:00+08:00'));
 assert.equal(discovery.quoteAt,discovery.discoveredAt-200);
 assert.equal(discovery.price,10);
 assert.equal(priceOnlyReceipt.rows[0].status,'corporate-action-unknown');assert.equal(priceOnlyReceipt.observedCount,0);
 assert.deepEqual(priceOnlyReceipt.rows[0].priceObservation.ohlc,{open:10,high:12,low:9,close:11});
 function nextSession(missing=false,priceOnly=false){
  if(priceOnly)return priceOnlyReceipt;
  const id=hash(2),result={schemaVersion:1,scope:'editor-original-radar-next-session',day:historyDay,code,asOf:now,
   status:'available',rootCount:1,observedCount:missing?0:1,basis:'first-discovery-to-next-session-close-gross-price-change',
   returnPct:null,netReturn:null,realizedProfit:null,rankingModified:false,canTrade:false,
   rows:[{rootSignalId:id,targetDay:'2026-11-23',calendarHash:hash(500),status:missing?'missing-bar':'observed-price-change',
    anchor:{...discovery},changePct:missing?null:0,close:missing?null:10,receivedAt:now-1,
    binding:missing?null:{rootSignalId:id,anchorArchiveId:hash(12),targetBarArchiveHash:hash(13),observationHash:hash(14),calendarHash:hash(500)}}]};
  if(!missing)Object.assign(result.rows[0],{ohlc:{open:10,high:12,low:9,close:10},sessionRange:{openChangePct:0,highChangePct:20,lowChangePct:-10,favorableExcursionPct:20,adverseExcursionPct:10}});
  return result;
 }
 return {today,historyDay,fromDay,code,radar:(day,role)=>radars.get(day)(role),cohort,nextSession};
}

async function checkRadarWorkspace(browser,f,out,errors){
 const origin='http://127.0.0.1:'+f.port,now=Date.now()+offset;
 const samples=await workspaceSamples(path.join(f.tmp,'workspace-presentation'),now);
 const snapshots={edit:(await f.request('/api/state')).body};
 assert.equal((await f.request('/api/state','GET',null,f.viewerToken)).status,403);
 const results=[];
 for(const width of [1440,390])for(const role of ['edit','view']){
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  const reads=[],writes=[],external=[];let missing=false,priceOnly=false,holdNext=null,held=null,captured=null;
  function hold(view){holdNext=view;let timer;
   const arrived=new Promise((resolve,reject)=>{captured=()=>{clearTimeout(timer);resolve();};timer=setTimeout(()=>reject(Error('radar research request was not observed: '+view)),8000);});
   return arrived;
  }
  await context.addInitScript(({token,role,now})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role',role);
   globalThis.__radarReviewNow=now;const Clock=Date;globalThis.Date=class extends Clock{constructor(...args){super(...(args.length?args:[globalThis.__radarReviewNow]));}static now(){return globalThis.__radarReviewNow;}};
  },{token:role==='edit'?f.token:f.viewerToken,role,now});
  await context.route('**/*',route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin!==origin){external.push(url.origin);return route.abort();}
   if(request.method()!=='GET')writes.push(url.pathname);
   if(role==='view'){
    if(url.pathname.startsWith('/api/opportunity-radar'))reads.push(url.pathname);
    return route.continue();
   }
   if(url.pathname==='/api/stream')return route.abort(); // Freeze presentation input; the original journey already tests real SSE.
   if(url.pathname==='/api/state')return route.fulfill({json:{...snapshots[role],opportunityRadar:samples.radar(samples.today,role)}});
   if(url.pathname==='/api/opportunity-radar/receiver'&&request.method()==='GET'){
    const day=url.searchParams.get('day')||samples.today;return route.fulfill({json:{ok:true,result:samples.radar(day,role)}});
   }
   if(url.pathname==='/api/opportunity-radar'&&url.searchParams.has('view')){
    const view=url.searchParams.get('view');reads.push({view,day:url.searchParams.get('day'),code:url.searchParams.get('code'),method:request.method()});
    assert.equal(role,'edit','viewer must not request editor-only radar research');assert.equal(request.method(),'GET');
    const result=view==='strategy-cohort'?samples.cohort(missing):samples.nextSession(missing,priceOnly);
    if(holdNext===view){holdNext=null;held={route,result};captured();captured=null;return;}
    return route.fulfill({json:{ok:true,result}});
   }
   return route.continue();
  });
  const page=await context.newPage();page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
  const expand=async summary=>{if(!await summary.evaluate(e=>e.parentElement.open))await summary.click();};
  try{
   await page.goto(origin+'/nova/index.html'+'#/opportunities/intraday',{waitUntil:'domcontentloaded',timeout:30000});
   const panel=page.getByRole('region',{name:'盘中新机会',exact:true}),receipt=panel.locator('[data-radar-receipt-panel]');
   if(role==='view'){
    await page.locator('.fy-gate input[name=password]').waitFor();
    assert.equal(await panel.count(),0);
    assert.equal(await page.getByRole('button',{name:'读取本股次日复盘',exact:true}).count(),0);
    assert.equal(await page.locator('[data-radar-receipt-panel]').count(),0);
    assert.deepEqual(reads,[]);assert.deepEqual(writes,[]);assert.deepEqual(external,[]);
    results.push({width,role,retiredViewerDenied:true,viewerResearchHidden:true,reads,externalRequests:0,writes:0});
    continue;
   }
   await panel.getByRole('heading',{name:'实时机会雷达',exact:true}).waitFor();
   const progress=panel.getByLabel('名册实算覆盖',{exact:true});await progress.waitFor();
   assert.deepEqual(await progress.evaluate(e=>({value:e.value,max:e.max})),{value:1,max:3});
   assert.deepEqual(await panel.getByLabel('名册原队列处理覆盖',{exact:true}).evaluate(e=>({value:e.value,max:e.max})),{value:1,max:3});
   const log=receipt.locator('[data-radar-runtime-log]');await expand(log.locator('summary'));
   await log.getByText(/原名册实算 1\/3/).waitFor();assert.equal(reads.length,0,'opening the workspace does not request research');
   const scan=receipt.locator('details').filter({has:page.locator('summary').filter({hasText:/^公开扫描 ·/})});
   await expand(scan.locator('summary'));
   for(const name of ['N字反转（实验定义）','倍量过左峰（原第13条）','均线粘合突破（原第3条子条件）',
    '箱体突破（原WEB收盘重放）','老鸭头（实验定义）','强势趋势（原形态条件）']){
    await scan.getByText(name+'：实算 命中 0 / 未命中 0 / 未检查 1；缓存 命中 0 / 未命中 0 / 未检查 1 / 回执未知 0',{exact:true}).waitFor();
    await scan.getByText(name+' · 缺项：未取得原日线（实算 1 / 缓存 1）',{exact:true}).waitFor();
   }
   assert.ok((await scan.innerText()).includes('不改变原信号、排名、推送或交易准入'));
   assert.equal(reads.length,0,'pattern readout reuses public state without research requests');
   if(out)await scan.screenshot({path:path.join(out,'six-pattern-'+role+'-'+width+'.png')});
   const cohort=receipt.locator('details').filter({has:page.locator('summary').filter({hasText:'每日战绩、跨日策略与历史表现观察'})});
   const review=receipt.locator('details').filter({has:page.locator('summary').filter({hasText:'雷达次日复盘 · 原始价格与策略版本'})});
   {
    const row=panel.locator('[data-radar-code="'+samples.code+'"]');
    await expand(row.getByText('依据、条件与跟踪历史',{exact:true}));
    await expand(row.getByText('飞书与历史通知回执',{exact:true}));
    await row.getByText(/飞书公共 · 网关受理/).waitFor();await row.getByText(/飞书私密 · 网关受理/).waitFor();
    assert.ok((await row.innerText()).includes('不代表手机收到或用户查看'));
    assert.match(await row.innerText(),/流水已关联 1\/1 项同股信号.*飞书网关受理 1 项/);
    assert.match(await row.innerText(),/触发至登记 0 毫秒/);
    await page.evaluate(n=>globalThis.__radarReviewNow=n,now+16000);
    await panel.getByLabel('机会排序',{exact:true}).selectOption('latest');
    await receipt.locator('[data-radar-publication-progress]').getByText('历史批次 · 挂牌名册范围，非全市场策略认证',{exact:true}).waitFor();
    await panel.getByLabel('雷达历史日期',{exact:true}).fill(samples.historyDay);await panel.getByRole('button',{name:'查询历史机会',exact:true}).click();
    await log.getByText('公开运行日志不可用；本进程不提供历史日志。',{exact:true}).waitFor();assert.equal(await progress.count(),0);
    await expand(row.getByText('依据、条件与跟踪历史',{exact:true}));
    await row.getByRole('button',{name:'读取本股次日复盘',exact:true}).click();
    await review.getByText(/原开\/高\/低\/收 10\.00\/12\.00\/9\.00\/10\.00/).waitFor();
    assert.ok((await review.innerText()).includes('次日最大有利/不利幅度 20.00%/10.00%'));
    assert.ok((await review.innerText()).includes('0.00%'));
    await expand(cohort.locator('summary'));
    await cohort.getByLabel('跨日战绩开始日期',{exact:true}).fill(samples.fromDay);
    await cohort.getByLabel('跨日战绩结束日期',{exact:true}).fill(samples.historyDay);
    await cohort.getByRole('button',{name:'读取跨日战绩',exact:true}).click();
    await cohort.getByText(/留存证券日单元 148\/148/).waitFor();
    await cohort.getByText('每日信号战绩（按原发现日期归集）',{exact:true}).waitFor();
    assert.equal(await cohort.locator('p').filter({hasText:/^第1名 · radar\/browser-[ab] · v1/}).count(),2);
    assert.ok((await cohort.innerText()).includes('平均价格变化 0.00%'));
    missing=true;
    await cohort.getByRole('button',{name:'读取跨日战绩',exact:true}).click();
    await cohort.getByText(/原根描述统计：已观察 0\/32/).waitFor();
    assert.ok((await cohort.innerText()).includes('未知 32'));assert.ok(!(await cohort.innerText()).includes('平均价格变化 0.00%'));
    assert.equal(await cohort.locator('p').filter({hasText:/^第[0-9]+名 · /}).count(),0);
    await row.getByRole('button',{name:'读取本股次日复盘',exact:true}).click();await review.getByText(/原日线缺失/).waitFor();
    assert.ok(!(await review.innerText()).includes('0.00%'));
    missing=false;priceOnly=true;
    await row.getByRole('button',{name:'读取本股次日复盘',exact:true}).click();
    await review.getByText(/原开\/高\/低\/收 10\.00\/12\.00\/9\.00\/11\.00/).waitFor();
    const priceText=await review.innerText();assert.ok(priceText.includes('公司行为证据未知'));
    assert.ok(priceText.includes('原供应商 tencent'));assert.ok(priceText.includes('不计入价格变化战绩'));
    assert.ok(priceText.includes('已取得价格变化 0'));assert.ok(priceText.includes('未知 1'));
    assert.ok(!priceText.includes('0.00%'));assert.ok(!priceText.includes('次日最大有利/不利幅度'));
    if(out)await review.screenshot({path:path.join(out,'price-only-edit-'+width+'.png')});
    missing=false;const cohortArrived=hold('strategy-cohort');
    await cohort.getByRole('button',{name:'读取跨日战绩',exact:true}).click();await cohortArrived;await cohort.getByText(/正在读取 .* 原档案/).waitFor();assert.ok(held);
    await cohort.getByLabel('跨日战绩股票代码',{exact:true}).fill('600999');
    const release=async()=>{assert.ok(held);const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/opportunity-radar');
     const pending=held;held=null;await pending.route.fulfill({json:{ok:true,result:pending.result}});await(await response).finished();
     await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));};
    await release();
    assert.ok((await cohort.innerText()).includes('未发起请求'));assert.ok(!(await cohort.innerText()).includes('第1名'));
    const reviewArrived=hold('next-session-review');await row.getByRole('button',{name:'读取本股次日复盘',exact:true}).click();await reviewArrived;await review.getByText(/正在读取原复盘/).waitFor();assert.ok(held);
    await panel.getByRole('button',{name:'返回当日机会',exact:true}).click();await progress.waitFor();await release();
    assert.ok((await review.innerText()).includes('未发起请求'));assert.ok(!(await review.innerText()).includes('次日最大有利'));
    assert.ok(!(await review.innerText()).includes('原开/高/低/收'),'a late price-only receipt must not survive a changed radar day');
    assert.ok((await cohort.innerText()).includes('未发起请求'));
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'full radar workspace must fit '+width+'px');
   assert.deepEqual(writes,[],'the added read-only journey must not write or send');assert.deepEqual(external,[]);
   if(out)await panel.screenshot({path:path.join(out,'workspace-'+role+'-'+width+'.png')});
   results.push({width,role,scope:'synthetic core receipts and intercepted local GET; native full-workspace DOM',reads,
    publicationProgress:true,runtimeLog:true,sixOriginalPatterns:true,patternMissingHistory:true,patternExecutedAndReusedSeparate:true,historicalDateClears:true,editorResearch:role==='edit',viewerResearchHidden:role==='view',
    priceOnlyUnknownPerformance:role==='edit',priceOnlyLateReceiptDiscarded:role==='edit',externalRequests:0,writes:0});
  }catch(error){
   if(out){await page.screenshot({path:path.join(out,'workspace-failed-'+role+'-'+width+'.png'),fullPage:true});
    fs.writeFileSync(path.join(out,'workspace-failed-'+role+'-'+width+'.json'),JSON.stringify({message:error.message,reads,writes,external,body:await page.locator('body').innerText()},null,2));}
   throw error;
  }finally{if(held)await held.route.abort();await context.close();}
 }
 return results;
}
(async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');assert.equal(source.split(anchor).length,2);
 const f=await createFixture({count:1,clockOffsetMs:offset,serverSource:source.replace(anchor,anchor+injection)});
 const out=process.env.FAYO_RADAR_QA_DIR; if(out)fs.mkdirSync(out,{recursive:true});
 let browser;const receipts=[],errors=[];
 try{
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
  const origin='http://127.0.0.1:'+f.port,clients=[];
  for(const width of [1440,390]){
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
   await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
   await context.addInitScript(({token,offset})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');const Clock=Date;window.Date=class extends Clock{constructor(...args){super(...(args.length?args:[Clock.now()+offset]));}static now(){return Clock.now()+offset;}};},{token:f.token,offset});
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/nova/index.html'+'#/pulse/overview');
   const panel=page.getByRole('region',{name:'盘中新机会',exact:true});await panel.getByRole('heading',{name:'实时机会雷达',exact:true}).waitFor();assert.equal(await page.locator('.fy-home-layout [data-card-id="opportunity"] [data-opportunity-radar]').count(),1);assert.ok((await panel.boundingBox()).y<550,'independent radar is on the native first screen');clients.push({page,panel,width});
  }
  const editor=clients[0].panel;await editor.getByText('自定义价格观察',{exact:true}).click();
  await editor.getByLabel('条件股票代码',{exact:true}).fill('600321');await editor.getByLabel('观察价格',{exact:true}).fill('10.8');
  await editor.getByLabel('接近差值',{exact:true}).fill('0.2');await editor.getByLabel('观察截止时间',{exact:true}).fill('2026-12-03T11:30');
  await editor.getByRole('button',{name:'保存观察条件',exact:true}).click();await editor.getByText(/已保存并读回/).waitFor();
  async function stage(value,label){
   fs.writeFileSync(path.join(f.tmp,'radar-command'),value);
   for(const {page,panel,width} of clients){
    await panel.locator('[data-radar-code="600321"]').getByText(label,{exact:false}).first().waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(out)await panel.screenshot({path:path.join(out,value+'-'+width+'.png')});
   }
   const response=(await f.request('/api/state')).body.opportunityRadar,record=response.items.find(r=>r.code==='600321');
   const queued=JSON.parse(fs.readFileSync(path.join(f.tmp,'radar-result'),'utf8'));
   assert.equal(queued.error,null);
   assert.ok(queued.queued.some(entry=>record.signalIds.at(-1)===entry.signalId),'original private queue must retain the archived signal ID');
   receipts.push({queue:queued.queued,stage:value,rootSignalId:record.rootSignalId,firstPrice:record.firstPrice,kind:record.kind,currentPrice:record.currentPrice,signalIds:record.signalIds,history:record.history});
   const publicResponse=await f.request('/api/state','GET',null,f.viewerToken);
   assert.ok(!publicResponse.body?.opportunityRadar?.items?.some(row=>row.code==='600321'));
  }
  await stage('near','等待原条件');await stage('confirmed','原始触发记录');
  await editor.getByRole('button',{name:'标为已读',exact:true}).click();for(const {panel}of clients)await panel.getByRole('button',{name:'已读',exact:true}).waitFor();
  await editor.getByRole('button',{name:'重点关注',exact:true}).click();for(const {panel}of clients)await panel.getByRole('button',{name:'取消重点关注',exact:true}).waitFor();
  await stage('withdrawn','已失效');
  assert.equal(new Set(receipts.map(r=>r.rootSignalId)).size,1);assert.ok(receipts.every(r=>r.firstPrice===10.7));
  const workspace=await checkRadarWorkspace(browser,f,out,errors);
  assert.deepEqual(errors,[]);
  const report={scope:'synthetic isolated session; real watch HTTP, journal, monitor and two native home pages; no actual gateway send',receipts,workspace,pageErrors:errors};
  if(out)fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{await browser?.close();await f.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
