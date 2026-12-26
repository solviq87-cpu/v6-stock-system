#!/usr/bin/env node
'use strict';
// Real native UI, isolated synthetic API; no account writer or model service.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../public');
const output=process.env.V6_UI_QA_DIR||null;
function dailyFixture(){
 const at=Date.parse('2026-11-10T15:30:00+08:00'),symbol='600000';
 const data=require('../src/core/research-workspace-decision').screeningRecord({items:[{
  symbol,name:'隔离日常研究',signalId:'isolated-original-signal',horizon:5,expiresAt:at+3600000,
  quality:{usable:true},blockedBySafety:false,tradable:true,strategy:{version:'isolated-original-v1',pass:true,riskFilter:{pass:true}},
  rationale:{symbol,asOf:at,rationaleVersion:'isolated-rationale',selection:{watchEligible:true},
   reviewPriority:{lane:'evidence-review',order:1,missing:['等待原公告核验'],riskReasons:[],sourceStatus:'unique'},
   conditions:{satisfied:[{id:'original-check',name:'原条件已记录'}],waiting:['等待原公告核验'],invalidation:['原公告撤回或证据失效']},
   risks:['公告原文未充分核验'],evidenceReferences:[],sector:{name:'原行业观察'}}
 }]},{asOf:at,provenance:'isolated-browser-fixture'});
 const event={kind:'screen',data,recordedAt:at,sequence:1,hash:require('../src/core/research-workspace-store').digest(data)};
 return {dailyConclusion:require('../src/core/research-daily-conclusion').buildDailyConclusion([event],{asOf:at}),
  screening:{runId:event.hash,inputTotal:data.rows.length}};
}
const server=http.createServer((req,res)=>{
 const p=new URL(req.url,'http://127.0.0.1').pathname;
 if(p==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/nova/fayo.css"></head><body><main id="mount" style="padding:16px;max-width:1400px;margin:auto"></main></body></html>');}
 if(!/^\/nova\/[\w/.-]+$/.test(p)||p.includes('..')){res.writeHead(404);return res.end();}
 try{res.setHeader('Content-Type',p.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(path.join(root,p)));}catch{res.writeHead(404);res.end();}
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.V6_UI_BROWSER||'/tmp/chromium',args:['--no-sandbox']});
  const origin='http://127.0.0.1:'+server.address().port,report=[];
  if(output)fs.mkdirSync(output,{recursive:true});
  for(const width of [1366,390]){
   const page=await browser.newPage({viewport:{width,height:900}}),errors=[],external=[],screenshots={},timings={};
   page.on('dialog',async dialog=>{
    if(new URL(page.url()).origin===origin&&dialog.type()==='confirm'&&/^确认启动(自适应研究任务|完整实验任务)？仅执行研究，不触发交易或通知。$/.test(dialog.message()))await dialog.accept();
    else await dialog.dismiss();
   });
   async function capture(name,locator,{region=false}={}){
    if(!output||process.env.V6_UI_SCREENSHOTS==='0')return;
    await locator.evaluate(async node=>{node.scrollIntoView({block:'start',behavior:'instant'});await new Promise(resolve=>requestAnimationFrame(resolve));});
    const file=path.join(output,'fayo-'+name+'-'+width+'.png');
    if(region)await locator.screenshot({path:file});else await page.screenshot({path:file});screenshots[name]=file;
   }
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(external.push(r.request().url()),r.abort()));
   await page.goto(origin);
   await page.evaluate(async ({dailyConclusion,screening})=>{
    const {renderRecords}=await import('/nova/research-records.js'),{createDisciplineWorkbench,createModelTools}=await import('/nova/evidence-workbench.mjs');
    const now=Date.parse('2026-11-10T15:30:00+08:00'),hash='a'.repeat(64),version='b'.repeat(64);
    const flags={researchOnly:true,canTrade:false,canNotify:false,accountMutated:false,productionWeightsChanged:false};
    const run={id:hash,symbol:'600000',name:'隔离合成记录',tradeDate:'2026-11-10',provider:'tencent',regime:'回暖',asOf:now-10,recordedAt:now,
     systems:[{id:'fourteen',version,verdict:'pass'}],conditions:[{id:'original-condition',system:'fourteen',name:'原冻结评分',field:'score',op:'>=',threshold:70,value:80,
      version,status:'pass',evidenceIds:['original-evidence'],invalidation:'原评分低于门槛时复查'}],
     evidence:[{id:'original-evidence',symbol:'600000',field:'score',value:80,source:'隔离原档案',availableAt:now-30,receivedAt:now-20,sourceTimestamp:now-40,periodEnd:now-40,evidenceRef:'original-ref',status:'observed-unverified'}]};
    const archiveStates=['archived-result-not-recomputed','registered-no-terminal-evidence','failed-stop-and-review','conflicting-terminal-evidence'];
    const archiveRows=Array.from({length:24},(_,i)=>({
     ...flags,experimentId:'isolated_archive_'+i,recordedAt:now-1000,status:archiveStates[i%4],reason:'隔离合成界面契约样本，不是真实实验结果',
     initialCash:1000000,registrationId:(i+1).toString(16).padStart(64,'0'),resultId:'f'.repeat(64),programFingerprint:'e'.repeat(64),terminalCounts:{completed:i%4===0||i%4===3?1:0,failed:i%4>=2?1:0}}));
    const view={...flags,schemaVersion:1,mode:'research-workspace',asOf:now,selectedRun:run,runs:{total:1,rows:[run]},preferences:{revision:0,value:{},history:[]},screenRuns:[],presets:[],dailyConclusion,screening,
     nativeExperiments:{...flags,schemaVersion:1,mode:'native-experiment-history-readonly',asOf:now,historicalOnly:true,rankingAuthorized:false,autoPromotion:false,verifiedLive:false,
      total:24,offset:0,limit:20,pagingSupported:true,rows:archiveRows.slice(0,20),orphanTerminalCount:1,unsupportedRecordCount:0,unresolvedScopeCount:0,requestedSymbol:'600000',
      report:{secret:'FULL_ACCOUNT_REPORT_MUST_NOT_RENDER',returnPct:999999}}};
    window.archiveView=view;window.archiveOriginalRun=run;
    const row={code:'600000',source:'原模拟执行日报',date:'2026-11-06',accountId:'pool',knownAt:now-100,planFrozenAt:now-200,ref:'c'.repeat(64),planId:'plan-original',planVersion:version,
     ruleVersion:'original-paper-score-v1',rule:'按计划止损',status:'触发',evidence:'原日报止损窗口事实',refs:['original-fill','original-observation'],evidenceRefs:['original-fill','original-observation']};
    const nextPlanCheck={status:'observed',label:'后续计划原核验符合',scope:'read-archive-window-same-account-source-symbol',accountId:'pool',source:row.source,code:row.code,
     planId:'plan-next',planVersion:'e'.repeat(64),planFrozenAt:now-50,rule:row.rule,ruleVersion:row.ruleVersion,date:'2026-11-10',knownAt:now-20,ref:'f'.repeat(64),
     refs:['next-fill','next-observation'],evidence:'后续新计划按原冻结止损核验的原日报事实',reason:'同来源、账户与规则的原始核验',
     note:'仅在已读取原档案范围核对后续计划，不认证完整交易覆盖；保留原日事实，不证明用户看过建议或习惯改善。'};
    window.calls=[];window.mode='failed';window.disciplineMode='observed';window.controller=new AbortController();
    const ctx={role:'edit',stock:'600000',state:{},signal:window.controller.signal,onState:()=>{},notify:()=>{},api:async(p,o={})=>{
     window.calls.push({path:p,method:o.method||'GET',body:o.body});
     if(p.startsWith('/api/research/workspace?')){
      const offset=Number(new URL(p,location.origin).searchParams.get('experimentOffset')||0),archive=view.nativeExperiments;
      return {ok:true,result:{...view,nativeExperiments:archive?.pagingSupported===true&&archive.total===24?{...archive,offset,rows:archiveRows.slice(offset,offset+20)}:archive}};
     }
     const query=new URL(p,location.origin).searchParams;
     if(query.get('mode')==='model-status')return {ok:true,result:{...flags,configured:false,reason:'隔离模型未配置'}};
     const similarResult={...flags,runId:hash,symbol:'600000',asOf:now,reason:'原前向条件分组，不是个股预测',similarCases:{status:'pending-integration',reason:'原五维相似样本接口待统一集成'},groups:[{
      system:'fourteen',version,regime:'回暖',provider:'tencent',horizon:5,conditionSignature:'d'.repeat(64),matchedRuns:2,matured:2,modeled:2,
      independentDays:2,distinctSymbols:1,nonOverlappingWindows:1,status:'descriptive-only',averageNetReturnPct:1,positiveFractionPct:50,samples:[]}]};
     if(query.get('mode')==='similar')return {ok:true,result:similarResult};
     // Current client contract: one evidence-gaps read, comparable samples
     // included only on the history question (include=similar).
     if(query.get('mode')==='evidence-gaps')return {ok:true,result:{...flags,
      evidenceContext:{protocol:'sealed-research-context-v1',schemaVersion:1,runId:hash,symbol:'600000',asOf:now,decisionAt:run.asOf,sourceFingerprint:version},
      ...(query.get('include')==='similar'?{comparableSamples:similarResult}:{})}};
     if(query.get('mode')==='discipline'){
      const asOf=Number(query.get('asOf')),next={...nextPlanCheck};
      if(window.disciplineMode==='cross-account')next.accountId='pre';
      if(window.disciplineMode==='future')next.knownAt=asOf+1;
      if(window.disciplineMode==='different-rule-version'){next.status='unknown';next.ruleVersion='original-paper-score-v2';next.reason='后续计划采用不同规则版本，不能直接比较';}
      if(window.disciplineMode==='not-observed-next-plan')Object.assign(next,{status:'unknown',planId:null,planVersion:null,planFrozenAt:null,knownAt:null,date:null,ref:null,refs:[],evidence:null,
       reason:'已读取范围内没有在本条原核验记录之后冻结的后续计划；不推断范围外交易'});
      return {ok:true,result:{...flags,asOf,symbol:query.get('symbol')||null,scope:'最近20份原日报',rows:[row],rowTotal:1,
       missing:['不同计划不能证明原问题已改善'],followups:[{...row,nextCheck:'核对原止损与可成交窗口',followup:null,nextPlanCheck:next}]}};
     }
     if(o.method==='POST'&&o.body.action==='explain'){
      if(window.mode==='delayed')return new Promise(resolve=>{window.resolveModel=()=>resolve({ok:true,result:{...flags,symbol:run.symbol,runId:run.id,asOf:now,question:o.body.question,
       status:'completed',modelCalled:true,model:'isolated-local',answer:'过期模型内容不应显示',citations:[]}});});
      return {ok:true,result:{...flags,symbol:run.symbol,runId:run.id,asOf:now,question:o.body.question,status:'failed',modelCalled:true,model:'isolated-local',reason:'隔离调用失败，保留原规则解释'}};
     }
     throw Error('Unexpected synthetic route '+p);
    }};
    window.ctx=ctx;
    document.querySelector('#mount').replaceChildren(renderRecords(ctx));
    window.showDiscipline=role=>{ctx.role=role;document.querySelector('#mount').replaceChildren(createDisciplineWorkbench(ctx,{symbol:'600000'}));};
    window.showViewerModels=()=>{ctx.role='view';document.querySelector('#mount').replaceChildren(createModelTools(ctx,{run,asOf:now,question:()=> 'support'}).node);};
   },dailyFixture());
   let started=performance.now();await page.getByRole('button',{name:'读取研究档案',exact:true}).click();
   const daily=page.getByRole('heading',{name:'日常研究结论',exact:true});await daily.waitFor();
   await daily.locator('..').locator('details').evaluateAll(nodes=>nodes.forEach(n=>n.open=true));
   const dailyText=await daily.locator('..').innerText();
   assert.match(dailyText,/今天的市场状态证据不足/);assert.match(dailyText,/没有同时满足/);
   assert.match(dailyText,/等待原公告核验/);assert.match(dailyText,/isolated-original-signal/);
   assert.equal(await page.evaluate(()=>window.calls.some(c=>c.method==='POST')),false,'daily projection is read only');
   await capture('daily-research-conclusion',daily.locator('..'),{region:true});
   await page.getByRole('button',{name:'为什么入选？',exact:true}).click();
   assert.equal(await page.locator('[aria-live=polite]').filter({hasText:'原判断截点'}).count()>0,true);
   timings.archiveAndRuleExplanationMs=Math.round(performance.now()-started);
   await page.locator('.fy-record-detail details').evaluateAll(nodes=>nodes.forEach(n=>n.open=true));
   const support=await page.locator('.fy-record-detail').innerText();
   assert.match(support,/original-ref/);assert.match(support,/原观察值/);assert.match(support,/当前是否失效\s*未知/);
   assert.equal(await page.evaluate(()=>window.calls.some(c=>c.method==='POST')),false,'opening rule evidence makes no model call');
   started=performance.now();await page.getByRole('button',{name:'检查模型配置',exact:true}).click();await page.getByText('隔离模型未配置',{exact:true}).waitFor();
   timings.modelStatusMs=Math.round(performance.now()-started);
   started=performance.now();await page.getByRole('button',{name:'明确调用已授权模型',exact:true}).click();
   await page.getByText('隔离调用失败，保留原规则解释 · isolated-local',{exact:true}).waitFor();
   timings.failedModelFallbackMs=Math.round(performance.now()-started);
   assert.match(await page.locator('.fy-record-detail').innerText(),/original-ref/);
   const questions=page.getByRole('heading',{name:'研究证据五问',exact:true});
   await capture('research-questions',questions);
   await capture('research-questions-region',questions.locator('..'),{region:true});
   await page.evaluate(()=>{window.mode='delayed';});await page.getByRole('button',{name:'明确调用已授权模型',exact:true}).click();
   await page.waitForFunction(()=>typeof window.resolveModel==='function');
   assert.equal(await page.getByRole('button',{name:'检查模型配置',exact:true}).isDisabled(),true,'configuration reads cannot invalidate a pending model request');
   assert.equal(await page.getByRole('button',{name:'明确调用已授权模型',exact:true}).isDisabled(),true,'duplicate model calls are disabled while pending');
   const pendingCalls=await page.evaluate(()=>window.calls.length);
   await page.getByRole('button',{name:'检查模型配置',exact:true}).evaluate(node=>node.click());
   assert.equal(await page.evaluate(()=>window.calls.length),pendingCalls,'disabled configuration check makes no request');
   started=performance.now();await page.getByRole('button',{name:'最强的反对理由是什么？',exact:true}).click();
   assert.equal(await page.getByRole('button',{name:'检查模型配置',exact:true}).isDisabled(),false,'changing question releases the previous operation');
   assert.equal(await page.getByRole('button',{name:'明确调用已授权模型',exact:true}).isDisabled(),false,'model button cannot stay locked after invalidation');
   await page.evaluate(()=>window.resolveModel());timings.changedQuestionMs=Math.round(performance.now()-started);
   assert.equal(await page.getByText('过期模型内容不应显示',{exact:true}).count(),0,'changed question excludes stale model response');
   await page.getByRole('button',{name:'同类历史样本后来怎样？',exact:true}).click();
   await page.getByText('原五维相似样本接口待统一集成',{exact:true}).waitFor();
   await page.locator('.fy-record-detail details').evaluateAll(nodes=>nodes.forEach(n=>n.open=true));
   assert.match(await page.locator('.fy-record-detail').innerText(),/非重叠窗口\s*1/);
   const archiveCalls=await page.evaluate(()=>window.calls.length);
   const archivePosts=await page.evaluate(()=>window.calls.filter(x=>x.method==='POST').length);started=performance.now();
   await page.getByRole('tab',{name:'数据诊断',exact:true}).click();
   const archivePanel=page.locator('[data-native-experiments=observed]');await archivePanel.waitFor();
   const archiveText=await archivePanel.innerText();
   for(const text of ['已归档，未认证','仅见登记','失败，待复核','完成与失败记录冲突','当前展示第 1—20 条','600000'])assert.ok(archiveText.includes(text),text);
   assert.equal(archiveText.includes('FULL_ACCOUNT_REPORT_MUST_NOT_RENDER'),false);
   assert.equal(await page.evaluate(()=>window.calls.length),archiveCalls,'archive tab reuses the same workspace response');
   timings.nativeArchiveRenderMs=Math.round(performance.now()-started);
   const firstArchive=archivePanel.locator('details').first();await firstArchive.locator('summary').first().focus();await page.keyboard.press('Enter');
   assert.equal(await firstArchive.evaluate(n=>n.open),true,'original archive details support keyboard activation');
   await firstArchive.locator('details').evaluate(n=>n.open=true);
   const archiveTargetHeight=await archivePanel.locator('summary').evaluateAll(nodes=>Math.min(...nodes.map(n=>n.getBoundingClientRect().height)));
   assert.ok(archiveTargetHeight>=44,'archive detail targets retain the original 44px minimum');
   assert.equal(await archivePanel.evaluate(n=>n.scrollWidth<=n.clientWidth+1),true,'archive references fit the original narrow/wide panel');
   await capture('native-experiment-archive',archivePanel,{region:true});
   const archiveContrast=async()=>archivePanel.evaluate(panel=>{
    const rgb=s=>s.match(/[\d.]+/g)?.map(Number),luminance=c=>c.slice(0,3).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;}).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
    const rows=[];
    for(const el of panel.querySelectorAll('h3,p,dt,dd,summary')){
     if(!el.getClientRects().length||!el.textContent.trim())continue;
     const style=getComputedStyle(el),fg=rgb(style.color);let bg=null;
     for(let p=el;p;p=p.parentElement){const color=rgb(getComputedStyle(p).backgroundColor);if(color&&color.length>=3&&(color.length===3||color[3]===1)){bg=color;break;}}
     if(!fg||!bg)throw Error('Archive contrast color unavailable');
     const a=luminance(fg),b=luminance(bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
     rows.push({text:el.textContent.slice(0,40),ratio});
    }
    if(!rows.length)throw Error('No archive text measured');
    return {minimum:Math.min(...rows.map(x=>x.ratio)),count:rows.length};
   });
   const darkArchiveContrast=await archiveContrast();assert.ok(darkArchiveContrast.minimum>=4.5,JSON.stringify(darkArchiveContrast));
   const lightStyle=await page.addStyleTag({url:origin+'/nova/product-shell.css'});
   await page.evaluate(()=>{document.body.className='fayo-app fy-product-shell';document.body.style.padding='0';document.getElementById('mount').classList.add('fy-main');});
   const lightArchiveContrast=await archiveContrast();assert.ok(lightArchiveContrast.minimum>=4.5,JSON.stringify(lightArchiveContrast));
   assert.equal(await archivePanel.evaluate(n=>n.scrollWidth<=n.clientWidth+1),true,'archive fits the original product reading surface');
   await capture('native-experiment-archive-light',archivePanel,{region:true});
   await lightStyle.evaluate(n=>n.remove());await page.evaluate(()=>{document.body.className='';document.body.style.padding='';document.getElementById('mount').classList.remove('fy-main');});
   await page.getByRole('button',{name:'实验下一页',exact:true}).click();
   await page.getByText('当前展示第 21—24 条，可见登记共 24 条。',{exact:true}).waitFor();
   const pageQuery=await page.evaluate(()=>new URL(window.calls.at(-1).path,location.origin).searchParams.toString());
   assert.equal(new URLSearchParams(pageQuery).get('experimentOffset'),'20');assert.equal(new URLSearchParams(pageQuery).get('offset'),'0');
   assert.equal(new URLSearchParams(pageQuery).get('asOf'),String(Date.parse('2026-11-10T15:30:00+08:00')),'page reads preserve the original research cutoff');
   assert.equal(await page.getByRole('button',{name:'比较已存股票',exact:true}).isDisabled(),true,'frozen archive paging keeps the original historical write gate');
   assert.equal(await page.getByRole('button',{name:'实验下一页',exact:true}).isDisabled(),true);
   await page.getByRole('button',{name:'实验上一页',exact:true}).click();
   await page.getByText('当前展示第 1—20 条，可见登记共 24 条。',{exact:true}).waitFor();
   await page.evaluate(()=>{window.archiveView.nativeExperiments.pagingSupported=false;});
   await page.getByRole('button',{name:'读取研究档案',exact:true}).click();
   await page.getByText('更多已存记录暂不可读取。',{exact:true}).waitFor();
   assert.equal(await page.getByRole('button',{name:'实验下一页',exact:true}).count(),0,'old service without page capability receives no new page query');
   await page.evaluate(()=>{window.archiveView.selectedRun=null;window.archiveView.runs={total:0,rows:[]};window.archiveView.nativeExperiments={...window.archiveView.nativeExperiments,total:0,rows:[],orphanTerminalCount:1};});
   // A pinned run cannot be replaced with a null run. Explicitly leave that version first.
   await page.getByRole('button',{name:'返回最新版本',exact:true}).click();
   await page.getByText('实验记录尚待关联',{exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>new URL(window.calls.at(-1).path,location.origin).searchParams.has('runId')),false);
   assert.equal(await page.locator('[data-native-experiments=unresolved]').count(),1,'experiments remain visible without an analysis record');
   await page.evaluate(()=>{window.archiveView.nativeExperiments={...window.archiveView.nativeExperiments,total:0,offset:0,rows:[],orphanTerminalCount:0,unsupportedRecordCount:0,unresolvedScopeCount:0,hasMore:false,storageAvailability:'not-present'};});
   await page.getByRole('button',{name:'读取研究档案',exact:true}).click();
   await page.getByText('当前读取未发现原私有档案；不能把缺失当作已验证零记录。',{exact:true}).waitFor();
   assert.equal(await page.locator('[data-native-experiments=unavailable]').count(),1);
   assert.equal(await page.getByRole('button',{name:'实验下一页',exact:true}).count(),0);
   await page.evaluate(()=>{window.archiveView.nativeExperiments.storageAvailability='verified';});
   await page.getByRole('button',{name:'读取研究档案',exact:true}).click();
   await page.getByText('当前范围未见实验登记',{exact:true}).waitFor();
   assert.equal(await page.locator('[data-native-experiments=empty]').count(),1);
   await page.evaluate(()=>{window.archiveView.nativeExperiments=undefined;});
   await page.getByRole('button',{name:'读取研究档案',exact:true}).click();await page.getByText('实验目录待核验',{exact:true}).waitFor();
   await page.evaluate(()=>{window.archiveView.selectedRun=window.archiveOriginalRun;window.archiveView.runs={total:1,rows:[window.archiveOriginalRun]};});
   assert.equal(await page.evaluate(()=>window.calls.filter(x=>x.method==='POST').length),archivePosts,'archive states never execute or write an experiment');
   await page.evaluate(()=>window.showDiscipline('edit'));await page.locator('#mount>details').evaluate(n=>{n.open=true;});
   started=performance.now();await page.getByRole('button',{name:'读取个人纪律与后续落实',exact:true}).click();
   await page.getByText('最近20份原日报',{exact:true}).waitFor();await page.locator('#mount details').evaluateAll(nodes=>nodes.forEach(n=>n.open=true));
   timings.disciplineReadMs=Math.round(performance.now()-started);
   const discipline=await page.locator('#mount').innerText();assert.match(discipline,/original-observation/);assert.match(discipline,/计划版本/);assert.match(discipline,/规则版本/);assert.match(discipline,/待后续证据/);
   assert.match(discipline,/原结论\s*触发/,'a later plan cannot replace the original incident');
   const nextPlan=page.locator('[data-next-plan-check]');assert.equal(await nextPlan.getAttribute('data-next-plan-check'),'observed');
   assert.match(await nextPlan.innerText(),/后续计划原核验符合/);assert.match(await nextPlan.innerText(),/next-observation/);
   assert.match(await nextPlan.innerText(),/不认证完整交易覆盖/);assert.match(await nextPlan.innerText(),/不证明用户看过建议或习惯改善/);
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);assert.equal(overflow,false,'no page overflow at '+width);
   await capture('discipline-review',page.locator('#mount>details'));
   await capture('discipline-next-plan-region',nextPlan,{region:true});
   for(const [mode,expected]of [['cross-account','not-ready'],['future','not-ready'],['different-rule-version','unknown'],['not-observed-next-plan','unknown']]){
    await page.evaluate(value=>{window.disciplineMode=value;},mode);
    await page.getByRole('button',{name:'读取个人纪律与后续落实',exact:true}).click();
    await page.waitForFunction(value=>document.querySelector('[data-next-plan-check]')?.dataset.nextPlanCheck===value,expected);
    await page.locator('#mount details').evaluateAll(nodes=>nodes.forEach(n=>n.open=true));
    assert.doesNotMatch(await nextPlan.innerText(),/后续计划原核验符合|后续新计划按原冻结止损核验的原日报事实/,'unverified optional receipt cannot claim compliance: '+mode);
    assert.match(await page.locator('#mount').innerText(),/原结论\s*触发/,'optional failure retains the original incident: '+mode);
    assert.match(await page.locator('#mount').innerText(),/原日报止损窗口事实/);
    if(mode==='different-rule-version')assert.match(await nextPlan.innerText(),/不同规则版本/);
    if(mode==='not-observed-next-plan')assert.match(await nextPlan.innerText(),/已读取范围内没有在本条原核验记录之后冻结的后续计划；不推断范围外交易/);
   }
   const count=await page.evaluate(()=>window.calls.length);await page.evaluate(()=>window.showDiscipline('view'));await page.locator('#mount>details').evaluate(n=>{n.open=true;});
   assert.equal(await page.getByRole('button',{name:'读取个人纪律与后续落实',exact:true}).isDisabled(),true);
   await page.evaluate(()=>window.showViewerModels());assert.equal(await page.getByRole('button',{name:'检查模型配置',exact:true}).isDisabled(),true);
   assert.equal(await page.evaluate(()=>window.calls.length),count,'viewer controls issue no private requests');
   assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
   assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.method==='POST').every(c=>c.body.action==='explain')),true);
   // Exercise native action consumption, including a response without a
   // close-review attachment and the automatic market fallback on cold start.
   const market=await require('../src/core/live-market-research').researchLiveMarket({
    now:Date.parse('2026-11-05T10:00:00+08:00'),
    fetchSnapshot:async()=>({source:'browser-fixture',date:'2026-11-05',universeSize:3,
      retrievedAt:new Date('2026-11-05T10:00:00+08:00').toISOString(),startedAt:new Date('2026-11-05T09:59:58+08:00').toISOString(),stocks:[-2,-1,5].map((pctChange,i)=>({
       code:String(i+1).padStart(6,'0'),pctChange,amount:i+1,vendorQuoteAt:Date.parse('2026-11-05T09:59:59+08:00')
      }))})
   });
   assert.equal(market.recentStructure.status,'observed-unverified');assert.equal(market.recentStructure.observed,3);assert.equal(market.recentStructure.medianReturnPct,-1);assert.equal(market.recentStructure.canTrade,false);
   await page.evaluate(async market=>{
     const {renderResearch}=await import('/nova/research.js');
     window.openedResearch=[];
     const ctx={role:'edit',state:{},api:async (path,options)=>{
      window.openedResearch.push({path,method:options.method||'GET'});
      if(path.startsWith('/api/research/workspace?'))return {ok:true,result:{schemaVersion:1,mode:'research-workspace',researchOnly:true,canTrade:false,
       canNotify:false,productionWeightsChanged:false,asOf:Date.parse('2026-11-05T10:00:00+08:00'),selectedRun:null}};
      return path.endsWith('decision-pipeline')?{market,ranked:[]}:market;
     }};
     document.querySelector('#mount').replaceChildren(renderResearch({sub:'desk'},ctx));
   },market);
   const structure=page.getByRole('heading',{name:'近期报价股票结构',exact:true});
   await page.getByText('此范围缺少封存研究记录',{exact:true}).first().waitFor();
   assert.equal(await page.evaluate(()=>window.openedResearch.some(r=>r.method!=='GET')),false);
   await page.getByRole('button',{name:'运行决策链',exact:true}).click();
   await page.getByRole('button',{name:'验证市场观测',exact:true}).click();
   await structure.nth(1).waitFor();
   assert.equal(await structure.count(),2);
   assert.match(await page.locator('#mount').innerText(),/涨跌幅中位数\s*-1%/);
   await page.getByRole('button',{name:'只看公开市场交集',exact:true}).click();
   await structure.first().waitFor();
   assert.deepEqual(errors,[]);
   await capture('recent-market-structure',structure.first().locator('..'),{region:true});
   assert.deepEqual(external,[]);
   await page.evaluate(async()=>{
    const {renderResearch}=await import('/nova/research.js');
    const ctx={role:'edit',canEdit:true,signal:new AbortController().signal,state:{},
     navigate:()=>{},selectStock:()=>{},notify:()=>{},api:async()=>({ok:true,result:{
      mode:'integrated-research',canTrade:false,tradeDate:'2026-11-16',publicReview:{day:'2026-11-16'},selectionEvidence:{status:'evaluated'}}})};
    document.getElementById('mount').replaceChildren(renderResearch({view:'lab',sub:'backtest'},ctx));
   });
   const historical=page.locator('section').filter({has:page.getByRole('heading',{name:'历史实验',exact:true})}).first();
   await historical.locator('details:has(textarea) > summary').first().click();
   await historical.getByText('或粘贴完整证据',{exact:true}).click();
   await historical.locator('textarea').first().fill('{}');
   await historical.getByRole('button',{name:'运行完整实验',exact:true}).click();
   await historical.getByText('已读取研究结果',{exact:true}).waitFor();
   await historical.getByText('完整证据与检验链',{exact:true}).click();
   assert.equal(await historical.getByText('选股证据',{exact:true}).count(),1,'a historical result without a public review renders its evidence');
   report.push({width,passed:true,timings,screenshots,nativeArchive:{summaryMinTargetHeight:archiveTargetHeight,darkContrast:darkArchiveContrast,lightContrast:lightArchiveContrast,checks:["same-response-no-extra-call","keyboard-details","narrow-wide-hash-wrap","no-full-report","no-analysis-record","unresolved-vs-empty","missing-old-server-contract","no-experiment-write","independent-page-offset","frozen-page-cutoff","historical-write-gate","old-service-no-new-parameter"]},genericHistoricalReportRendered:true,nextPlanChecks:['original incident retained','separate later-plan original fact','same-account-source-symbol binding','future receipt rejected','different rule version stays unknown','no selected next plan retains the original coverage reason','no added mutation request']});await page.close();
  }
  await require('../tests/helpers/research-import-race-browser.cjs')({browser,origin});
  await require('../tests/helpers/forecast-horizon-browser.cjs')({browser,origin});
  await require('../tests/helpers/shortline-sync-identity-browser.cjs')({browser});
  const result={scope:'native modules, synthetic read-only APIs and optional-model fixtures; timings are local interaction measurements, not production or live-model certification',report};
  if(output)fs.writeFileSync(path.join(output,'fayo-research-discipline-report.json'),JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result));
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
