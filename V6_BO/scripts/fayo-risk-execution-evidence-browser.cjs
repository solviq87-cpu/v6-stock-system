#!/usr/bin/env node
'use strict';
// Original private HTTP/worker/archive consumers. Every price and account below
// is an explicit disposable fixture; no broker, notification or production data.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('playwright'),{createFixture}=require('../tests/helpers/v6-studio-fixture');
const S=require('../src/core/research-workspace-store'),Deep=require('../src/core/deep-research-workspace');
const M=require('../src/core/manual-decision-loop'),P=require('../src/core/participation-plan');
const {freezeBoard,dailyReview}=require('../src/core/daily-pick-review');
const {bindAuthoritativePlan,decisionPlanPayload}=require('../src/core/paper-decision-plan');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
const {createConditionalOrderStore}=require('../src/core/paper-conditional-orders');
const {createPaperExecutionReportStore}=require('../src/core/paper-execution-report-store');
const {tradingFees}=require('../src/core/trading-fees');
async function readCurrent(panel,page){
 for(let attempt=0;attempt<6;attempt++){
  const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/research/deep'&&r.request().method()==='GET');
  await panel.getByRole('button',{name:'读取当前证据',exact:true}).click();const receipt=await (await response).json();
  if(receipt.ok){
   const report=receipt.result;
   assert.equal(report.mode,'fayo-deep-research');assert.equal(report.researchOnly,true);
   assert.equal(report.canTrade,false);assert.equal(report.canNotify,false);
   assert.equal(report.generatedAt,report.research.asOf);
   assert.ok(Number.isSafeInteger(report.revision)&&report.revision>=0);
   const generated=await page.evaluate(async at=>(await import('/nova/ui.js')).dateTime(at),report.generatedAt);
   await panel.getByText('服务端研究 · '+generated+' · 档案版本 '+report.revision,{exact:true}).waitFor();return;
  }
  assert.match(receipt.error||'',/任务正在运行|繁忙|稍后/);await page.waitForTimeout(250);
 }
 throw Error('original deep workspace stayed busy after six explicit read attempts');
}
async function run(){
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-risk-execution-ui-')),out=process.env.FAYO_PRODUCT_QA_DIR;
 const roots={workspace:path.join(base,'workspace'),manual:path.join(base,'manual'),picks:path.join(base,'picks'),shortline:path.join(base,'shortline')};
 const day='2026-11-02',now=Date.parse('2026-12-03T14:00:00+08:00'),clockFile=path.join(base,'clock'),calendarFile=path.join(base,'calendar.json');
 fs.writeFileSync(clockFile,String(now));if(out)fs.mkdirSync(out,{recursive:true});
 const cal=JSON.parse(fs.readFileSync(path.join(__dirname,'../config/research-calendar-2026.json'),'utf8'));
 fs.writeFileSync(calendarFile,JSON.stringify({schemaVersion:1,exchange:'SSE',source:'isolated-explicit-session-fixture',from:day,to:'2026-12-04',firstObservedAt:'2026-11-01T01:00:00Z',sessions:cal.sessions.filter(s=>s.date>=day&&s.date<='2026-12-04')}));
 let app,browser;const results=[];
 try{
  // The exact original archive format is then read by shortlineJob, not an API stub.
  const dates=cal.sessions.filter(s=>s.open&&s.date>='2026-08-01'&&s.date<='2026-11-30').slice(-45).map(s=>s.date),symbols=['600101','600102'];
  assert.equal(dates.length,45);
  const state={scope:'live',revision:1,schemaVersion:1,researchOnly:true,canTrade:false,canNotify:false};
  for(const key of ['market','marketHistory','checks','plans','trades','explanations','candidates','versions','notes','bars','corrections','checkins'])state[key]=[];
  state.bars=symbols.flatMap((code,j)=>dates.map((date,i)=>{const close=(100000+i%3)*(j+1)/100;return {code,date,period:'日K',priceBasis:'unadjusted',source:'V6/eastmoney',volumeUnit:'shares',open:close,close,high:close+.05,low:close-.05,volume:1000000,amount:(j+1)*1e9,knownAt:Date.parse(date+'T16:00:00+08:00'),corporateAction:false,corporateActionKnownAt:Date.parse(date+'T16:00:00+08:00')};}));
  fs.mkdirSync(roots.shortline,{recursive:true,mode:0o700});const archiveFile=path.join(roots.shortline,'research.json');
  fs.writeFileSync(archiveFile,JSON.stringify({state,digest:require('node:crypto').createHash('sha256').update(JSON.stringify(state)).digest('hex')}),{mode:0o600});
  const calendarAt=Date.parse('2026-11-13T09:00:00+08:00');
  S.appendEvent(roots.workspace,'analysis',{asOf:calendarAt,symbol:symbols[0],tradeDates:dates,calendarEvidence:{source:cal.source,observedAt:Date.parse(cal.firstObservedAt)}},{requestId:'covariance_browser_calendar',now:calendarAt});
  Deep.importDeepEvidence(roots.workspace,{type:'portfolio',revision:0,requestId:'covariance_browser_candidate',records:[{id:'synthetic-fixed-candidate-scope',horizonDays:1,candidates:symbols.map(symbol=>({symbol})),constraints:{maxParticipation:.01}}]},{now:now-1000,authorize:()=>true});
  // Real original manual journal and cent reconciliation: (1100-6)-(1022+5)=67.
  const input=require('../tests/helpers/participation-plan-fixture').fixture(),signalId='c'.repeat(64);let at=input.now,serial=0;
  const manual=(action,body={})=>M.execute(roots.manual,{action,requestId:'g07_ui_'+(++serial),expectedRevision:M.view(roots.manual,{asOf:at}).revision,...body},{now:at});
  const participation=P.createParticipationPlan({...input,signal:{...input.signal,signalId}}),manualId=manual('freeze-participation',{participationPlan:participation}).recordId;
  const buy={reference:'g07-browser-buy',side:'buy',quantity:100,price:'10.22',fee:'5.00',executedAt:day+'T10:01:00+08:00'},sell={reference:'g07-browser-sell',side:'sell',quantity:100,price:'11.00',fee:'6.00',executedAt:'2026-11-03T10:01:00+08:00'};
  at=Date.parse(day+'T10:02:00+08:00');manual('fill',{planId:manualId,fill:buy});at=Date.parse('2026-11-03T10:06:00+08:00');manual('fill',{planId:manualId,fill:sell});manual('reconcile',{planId:manualId,statement:{sourceLabel:'isolated exact manual statement',rows:[buy,sell]}});
  const card=(code,id)=>({authority:'fayo-decision-center',day,code,name:'合成分口径'+code,decisionId:id.repeat(64),calculatedAt:input.now,strategyAt:input.now-1000,reason:'隔离原发现记录',quoteBasis:{code,price:10.22,source:'tencent',quoteAt:input.now-100,receivedAt:input.now},plan:{decisionId:id.repeat(64),buyLow:9.8,buyHigh:10.22,stop:9,target:11,positionPct:19.6}});
  const cards=[card('600000','c'),card('000001','d'),card('600002','e'),card('000002','f')];
  freezeBoard(roots.picks,{authority:'fayo-decision-center',day,calculatedAt:input.now,schemaVersion:1,ruleVersion:'isolated-typed-execution',sessionOpen:true,cards,scan:{status:'finished'},weather:{status:'green'}},{calendarFile,now:input.now,authorize:()=>true});
  const plan=(c,id)=>bindAuthoritativePlan({id,sampleSet:'real',frozenAt:new Date(input.now+500).toISOString(),...decisionPlanPayload(c)},c);
  const paperPlan=plan(cards[1],'plan-00000000-0000-4000-8000-000000000001'),intentPlan=plan(cards[2],'plan-00000000-0000-4000-8000-000000000002');
  let paperAt=input.now+1000;
  const paper=createPaperApplicationService({file:path.join(base,'paper-authority.json'),clock:()=>paperAt,calendar:{isOpen:d=>['2026-11-02','2026-11-03'].includes(d)}});
  paper.adoptLegacy({initial:100000,cash:100000,realized:0,enabled:true,positions:{},trades:[]});
  const intents=createConditionalOrderStore({root:path.join(base,'conditional'),clock:()=>paperAt});
  const intent=intents.create({requestId:'g07-original-pending-intent',plan:intentPlan,authorization:{mode:'local',principal:null,generation:0}},{readBook:()=>paper.read()});
  paperAt=input.now+60000;const old=paper.legacy(),book=paper.read(),fee=tradingFees({side:'buy',quantity:100,price:10,tradeDate:day,policy:book.feePolicy,schedules:book.feeSchedules||null}).total;
  paper.saveLegacy({...old,cash:100000-1000-fee,positions:{'000001':{code:'000001',shares:100,buyTs:paperAt,buyPrice:10,basis:1000+fee}},trades:[{t:paperAt,side:'买入',code:'000001',price:10,shares:100,amount:1000,fee,reason:'作战台计划['+paperPlan.id+'] 原账户风控'}]},book.revision,{quotes:{'000001':{symbol:'000001',tradeDate:day,timestamp:paperAt,quoteAt:paperAt,receivedAt:paperAt,source:'simulated',provider:'isolated-ledger-test',suspended:false,tradable:true,volumeUnit:'shares',volume:10000000,price:10,lowerLimit:9,upperLimit:11}}});
  const executionRoot=path.join(roots.shortline,'execution-reports');
  const report=createPaperExecutionReportStore({root:executionRoot,clock:()=>now,canWrite:()=>true}).save({day,now,book:paper.read(),plans:[paperPlan,intentPlan],observations:[],conditionalOrders:intent.orders,sources:{archiveRevision:1,observationRevision:0,conditionalRevision:intent.revision,ledgerReadAt:now}});
  assert.equal(report.checklist.items.find(r=>r.code==='000001').entry.source,'original-paper-ledger');
  dailyReview({root:roots.picks,day,manualRoot:roots.manual,workspaceRoot:roots.workspace,executionRoot,calendarFile,now,save:true,authorize:()=>true});
  const env={V6_RESEARCH_CALENDAR_FILE:calendarFile,V6_DAILY_PICK_DIR:roots.picks,V6_MANUAL_DECISION_LOOP_DIR:roots.manual,V6_RESEARCH_WORKSPACE_DIR:roots.workspace,V6_SHORTLINE_DIR:roots.shortline},prior=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
  try{Object.assign(process.env,env);app=await createFixture({count:0,clockFile});}finally{for(const key of Object.keys(env))if(prior[key]===undefined)delete process.env[key];else process.env[key]=prior[key];}
  const deep=(await app.request('/api/research/deep')).body;assert.equal(deep.ok,true,JSON.stringify(deep));
  const covariance=deep.result.decisions.archiveEvidence.covarianceDiagnostics;assert.ok(covariance,JSON.stringify(deep.result.decisions.archiveEvidence));assert.equal(covariance.status,'descriptive-aligned-history');assert.ok(covariance.covariance[0][0]>0&&covariance.covariance[0][0]<1e-6);assert.equal(covariance.diagnostics.psd,true);assert.equal(covariance.diagnostics.positiveDefinite,false);
  const picks=(await app.request('/api/decision-center/pick-review?day='+day)).body;assert.equal(picks.ok,true);
  const byCode=new Map(picks.result.rows.map(r=>[r.code,r.execution.observationExecution]));assert.equal(byCode.get('600000').manualSettlement.netPnlCny,67);assert.equal(byCode.get('600000').paperFill,null);
  assert.equal(byCode.get('000001').paperFill.price,10);assert.equal(byCode.get('000001').paperFill.feeCny,null);assert.equal(byCode.get('000001').manualSettlement,null);assert.ok(byCode.get('600002').intent);assert.equal(byCode.get('000002').submission,null);
  const pending=await app.request('/api/lock/unlock','POST',{role:'view',password:app.password+'-viewer',fp:'typed-execution-viewer',name:'已审批观察者夹具'},'');assert.equal(pending.body.pending,true);
  assert.equal((await app.request('/api/lock/pending-approve','POST',{req:pending.body.req,allow:true})).body.state,'allowed');
  const granted=await app.request('/api/lock/pending-status?req='+encodeURIComponent(pending.body.req),'GET',null,'');assert.ok(granted.body.token);const viewToken=granted.body.token;
  for(const url of ['/api/research/deep','/api/decision-center/pick-review?day='+day])for(const token of ['',viewToken]){const denied=await app.request(url,'GET',null,token);assert.notEqual(denied.body.ok,true);assert.equal(denied.body.result,undefined);}
  const publicState=JSON.stringify((await app.request('/api/state','GET',null,viewToken)).body);assert.equal(publicState.includes('covarianceDiagnostics'),false);assert.equal(publicState.includes('observationExecution'),false);
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});const origin='http://127.0.0.1:'+app.port;
  for(const width of process.env.FAYO_EVIDENCE_BASELINE==='1'?[1440]:[1440,390]){
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),errors=[];
   await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   await context.addInitScript(({token,now})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');const D=Date;globalThis.Date=class extends D{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};},{token:app.token,now});
   const page=await context.newPage(),reads=[],started=[];
   page.on('request',r=>{const u=new URL(r.url());if(u.origin===origin&&r.method()==='GET'&&['/api/research/deep','/api/decision-center/pick-review'].includes(u.pathname))started.push(u.pathname);});
   page.on('response',r=>{const u=new URL(r.url());if(u.origin===origin&&r.request().method()==='GET'&&['/api/research/deep','/api/decision-center/pick-review'].includes(u.pathname))reads.push(r.json().then(body=>({path:u.pathname,status:r.status(),ok:body.ok===true})));});
   const readCount=async p=>(await Promise.all(reads)).filter(r=>r.path===p&&r.status===200&&r.ok).length;
   page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/nova/index.html'+'#/lab/desk');
   const panel=page.locator('[data-deep-research]');await readCurrent(panel,page);
   await panel.getByLabel('深度研究主题',{exact:true}).selectOption('portfolio');await panel.getByText('原历史证据与描述性参照',{exact:true}).click();
   if(process.env.FAYO_EVIDENCE_BASELINE==='1'){
    const raw=panel.locator('details').filter({has:page.getByText('covarianceDiagnostics',{exact:true})}).last();await raw.locator('summary').first().click();
    const matrix=raw.locator('details').filter({has:page.getByText('covariance',{exact:true})}).last();await matrix.locator('summary').first().click();await matrix.locator('details').first().locator('summary').click();
    assert.notEqual(Number(await matrix.locator('details').first().locator('p').first().innerText()),0,'nonzero original covariance must not be displayed as exact zero');
   }
   const deepReadsBefore=await readCount('/api/research/deep');assert.ok(deepReadsBefore>0,'must observe this page completed a successful original private deep GET');const deepStartsBefore=started.filter(p=>p==='/api/research/deep').length;const quality=panel.locator('[data-covariance-diagnostics]');await quality.locator('summary').first().click();assert.match(await quality.innerText(),/不是 Ledoit/);
   await quality.getByText('原样本协方差与半正定诊断',{exact:true}).click();assert.match(await quality.innerText(),/e-\d+/);
   const pd=quality.locator('.fy-fact').filter({has:page.getByText('正定（PD）',{exact:true})});assert.equal(await pd.first().locator('dd').innerText(),'否');
   await quality.getByText('固定收缩强度对照',{exact:true}).click();assert.equal(await quality.locator('details').filter({has:page.getByText('固定收缩强度对照',{exact:true})}).first().locator('table').first().locator('tbody tr').count(),4);
   await quality.getByText('零阈值下行半协方差',{exact:true}).click();
   for(const intensity of [0,.25,.5,1])await quality.getByText('强度 '+intensity+' 的原矩阵',{exact:true}).click();
   if(width===390){const wrap=quality.locator('.fy-table-wrap').first();await wrap.evaluate(el=>{el.scrollLeft=el.scrollWidth;});assert.ok(await wrap.evaluate(el=>el.scrollWidth<=el.clientWidth||el.scrollLeft>0),'narrow matrix must permit horizontal reading inside its original table');}
   assert.equal(await readCount('/api/research/deep'),deepReadsBefore,'folds must not add a completed deep GET');assert.equal(started.filter(p=>p==='/api/research/deep').length,deepStartsBefore,'folds must not start another deep GET, including a failed attempt');
   if(out)await quality.screenshot({path:path.join(out,'covariance-private-'+width+'.png')});
   await page.goto(origin+'/nova/index.html'+'#/opportunities/intraday');const review=page.getByRole('region',{name:'盘中新机会'});
   await review.locator('summary').filter({hasText:'上一交易日选股复盘'}).click();await review.getByLabel('冻结名单日期',{exact:true}).fill(day);
   await review.getByRole('heading',{name:/600000.*首次入选/}).waitFor();const reviewReadsBefore=await readCount('/api/decision-center/pick-review');assert.ok(reviewReadsBefore>0,'must observe this page completed a successful original private pick GET');const reviewStartsBefore=started.filter(p=>p==='/api/decision-center/pick-review').length;const manualCard=review.locator('article').filter({has:page.getByRole('heading',{name:/600000.*首次入选/})});await manualCard.locator('[data-observation-execution] summary').click();
   const manualDetail=manualCard.locator('[data-observation-execution]');assert.match(await manualDetail.innerText(),/人工对账净盈亏 67\.00 元/);assert.match(await manualDetail.innerText(),/原模拟账本净收益：未知/);assert.match(await manualDetail.innerText(),/交易所申报：未知/);
   const paperCard=review.locator('article').filter({has:page.getByRole('heading',{name:/000001.*首次入选/})});await paperCard.locator('[data-observation-execution] summary').click();
   assert.match(await paperCard.locator('[data-observation-execution]').innerText(),/原模拟入场 10\.00 元 × 100 股/);assert.match(await paperCard.locator('[data-observation-execution]').innerText(),/费用 未知/);assert.match(await paperCard.locator('[data-observation-execution]').innerText(),/人工净收益：未知/);
   const waiting=review.locator('article').filter({has:page.getByRole('heading',{name:/600002.*首次入选/})});await waiting.locator('[data-observation-execution] summary').click();assert.match(await waiting.locator('[data-observation-execution]').innerText(),/订单意图：原记录等待模拟条件/);assert.match(await waiting.locator('[data-observation-execution]').innerText(),/不认证当前仍可执行/);
   const unknown=review.locator('article').filter({has:page.getByRole('heading',{name:/000002.*首次入选/})});await unknown.locator('[data-observation-execution] summary').click();assert.match(await unknown.locator('[data-observation-execution]').innerText(),/交易所申报：未知/);assert.match(await unknown.locator('[data-observation-execution]').innerText(),/原模拟成交：未知/);
   assert.equal(await readCount('/api/decision-center/pick-review'),reviewReadsBefore,'folds must not add a completed pick GET');assert.equal(started.filter(p=>p==='/api/decision-center/pick-review').length,reviewStartsBefore,'folds must not start another pick GET, including a failed attempt');
   if(out)await manualDetail.screenshot({path:path.join(out,'execution-manual-private-'+width+'.png')});assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   results.push({width,commonWindows:covariance.sampleCount,scientificCovariance:true,psd:true,positiveDefinite:false,manualNetPnlCny:67,paperEntryPrice:10,paperNetReturn:'unknown',submission:'unknown',completedDeepReads:deepReadsBefore,completedPickReads:reviewReadsBefore,startedDeepReads:deepStartsBefore,startedPickReads:reviewStartsBefore,foldAddedPrivateReads:0,errors});await context.close();
  }
  // A new original declaration without a complete second stock is a real
  // missing-data response, never a fabricated zero covariance matrix.
  const negative=await app.request('/api/research/deep/evidence','POST',{type:'portfolio',revision:deep.result.revision,requestId:'covariance_browser_missing_scope',records:[{id:'missing-common-scope',horizonDays:1,candidates:[{symbol:symbols[0]},{symbol:'600103'}]}]});assert.equal(negative.body.ok,true,JSON.stringify(negative.body));
  assert.equal((await app.request('/api/research/deep')).body.result.decisions.archiveEvidence.covarianceDiagnostics,null);
  const negativeViews=[],missingViews=[];
  for(const width of [1440,390]){
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
   await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   await context.addInitScript(({token,now})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');const D=Date;globalThis.Date=class extends D{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};},{token:app.token,now});
   const page=await context.newPage();await page.goto(origin+'/nova/index.html'+'#/lab/desk');const panel=page.locator('[data-deep-research]');
   await readCurrent(panel,page);await panel.getByLabel('深度研究主题',{exact:true}).selectOption('portfolio');await panel.getByText('原历史证据与描述性参照',{exact:true}).click();
   const quality=panel.locator('[data-covariance-diagnostics]');await quality.locator('summary').first().click();assert.match(await quality.innerText(),/共同窗口协方差质量未知/);assert.equal(await quality.locator('table').count(),0);if(out)await quality.screenshot({path:path.join(out,'covariance-missing-'+width+'.png')});missingViews.push({width,originalReportRead:true,unknownRendered:true,matrixCount:0});await context.close();
   for(const authorization of [{role:'view',token:viewToken},{role:'anonymous',token:''}]){
    const denied=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
    await denied.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await denied.addInitScript(({token,now})=>{if(token){localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','view');}const D=Date;globalThis.Date=class extends D{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};},{...authorization,now});
    const restricted=await denied.newPage(),privateReads=[];
    restricted.on('request',req=>{
     const path=new URL(req.url()).pathname;
     if(['/api/research/deep','/api/decision-center/pick-review'].includes(path))privateReads.push(path);
    });
    await restricted.goto(origin+'/nova/index.html'+'#/lab/desk');
    if(authorization.role==='view'){
     // The viewer no longer mounts the editor-only subtree, even disabled.
     await restricted.locator('.fy-main').waitFor();
     assert.equal(await restricted.locator('[data-deep-research],[data-covariance-diagnostics]').count(),0);
     assert.equal(await restricted.getByRole('button',{name:'读取当前证据',exact:true}).count(),0);
    }else await restricted.getByLabel('登录身份',{exact:true}).waitFor();
    assert.doesNotMatch(await restricted.locator('body').innerText(),/人工对账净盈亏 67|original-calendar-aligned-gross/);
    await restricted.goto(origin+'/nova/index.html'+'#/opportunities/intraday');
    if(authorization.role==='view')await restricted.getByRole('region',{name:'盘中新机会'}).waitFor();else await restricted.getByLabel('登录身份',{exact:true}).waitFor();
    assert.equal(await restricted.locator('[data-observation-execution]').count(),0);assert.equal(await restricted.getByLabel('冻结名单日期',{exact:true}).count(),0);assert.doesNotMatch(await restricted.locator('body').innerText(),/人工对账净盈亏 67/);
    assert.deepEqual(privateReads,[]);
    negativeViews.push({width,role:authorization.role,mountedBoundary:authorization.role==='view'?'private-deep-unmounted-and-public-radar':'original-login-gate',privateFieldsAbsent:true});await denied.close();
   }
  }
  const sourceRevision=require('node:child_process').execFileSync('git',['rev-parse','HEAD'],{cwd:path.join(__dirname,'../..'),encoding:'utf8'}).trim(),consumerSha256=Object.fromEntries(['deep-research.js','daily-pick-review.mjs'].map(name=>[name,require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(app.tmp,'public/nova',name))).digest('hex')]));
  const result={sourceRevision,consumerSha256,scope:'native-private-HTTP-worker-original-archive-ledger-manual-and-browser',actualDevice:false,synthetic:true,viewerApproved:true,viewerAndAnonymousDenied:negativeViews.length===4,negativeViews,missingCovarianceDualWidth:missingViews.length===2,missingViews,foldAddedPrivateReads:results.reduce((sum,r)=>sum+r.foldAddedPrivateReads,0),externalMessages:0,realTrades:0,results};
  if(out)fs.writeFileSync(path.join(out,'risk-execution-browser.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 }finally{await browser?.close();await app?.close();fs.rmSync(base,{recursive:true,force:true});}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
