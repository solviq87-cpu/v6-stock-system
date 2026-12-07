#!/usr/bin/env node
'use strict';
// Real native page/worker/immutable store with an isolated HTTP transport.
// The main server's authentication and route are covered by workspace-http.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{runWorkspaceJob}=require('../src/server/research-workspace-job');
const S=require('../src/core/research-workspace-store'),D=require('../src/core/research-workspace-decision'),W=require('../src/core/research-workspace'),F=require('../src/core/model-forward-evaluation');
const {fixture,at}=require('../tests/helpers/research-workspace-fixtures');
const base=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-knowledge-browser-')),publicRoot=path.resolve(__dirname,'../public');
const output=process.env.FAYO_KNOWLEDGE_QA_DIR||(process.env.V6_UI_QA_DIR?path.join(process.env.V6_UI_QA_DIR,'knowledge'):fs.mkdtempSync(path.join(os.tmpdir(),'fayo-knowledge-report-')));
fs.mkdirSync(output,{recursive:true});let current;
const clock=(now,fn)=>{const old=Date.now;Date.now=()=>now;try{return fn();}finally{Date.now=old;}};
function setup(width){
 const root=path.join(base,String(width)),forecasts=[];
 for(const index of [70,71,72,73]){
  const data=D.buildWorkspaceDecision(fixture({index})),e=S.appendEvent(root,'analysis',data,{requestId:'browser_knowledge_source_'+index,now:at(index)});
  if(index%2===0){const now=e.recordedAt+2000,input=F.prepareInput(e);
   forecasts.push(clock(now,()=>W.saveModelForecast(root,{action:'freeze-forecast',runId:e.hash,requestId:'browser_knowledge_forecast_'+index,prediction:{schemaVersion:1,inputFingerprint:input.inputFingerprint,symbol:input.symbol,provider:input.provider,originDate:input.originDate,generatedAt:e.recordedAt+1000,model:{id:'M05',revision:'browser-knowledge-baseline'},forecasts:[{horizon:1,targetDate:input.targets[0].targetDate,point:100,pointKind:'point',quantiles:[]}]}},{beforeCommit:()=>true})).forecastId);
  }
 }
 const now=Date.now()-1000,evaluated=F.evaluationView(root,S.readEvents(root),{asOf:now}),evidence=evaluated.rows.filter(r=>forecasts.includes(r.id)).map(r=>({forecastId:r.id,horizon:r.horizon,outcomeRunId:r.outcomeRunId}));
 const problem=clock(now,()=>W.saveResearchProblem(root,{action:'register-research-problem',requestId:'browser_knowledge_problem',expectedRevision:0,evidence,hypothesis:'合成隔离输入的成熟预测误差反例',validUntil:now+86400000},{beforeCommit:()=>true}));
 return {root,problemId:problem.problemId,authorized:true,calls:[],reads:[],writes:[],before:S.readEvents(root)};
}
function harness(viewer){return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/nova/fayo.css"><style>body{margin:0;padding:16px;background:#140f1c;color:#f5eafa}main{max-width:1400px;margin:auto;min-width:0}</style></head><body><main><h1>研究知识隔离验收</h1><p>合成来源 · 真实页面、工作器和私有档案；不代表真实行情、模型能力或生产验收。</p><div id="app"></div></main><script type="module">
 import {renderRecords} from '/nova/research-records.js';const controller=new AbortController();let role='${viewer?'view':'edit'}';
 const ctx={signal:controller.signal,get role(){return role;},async api(url,options={}){const response=await fetch(url,{method:options.method||'GET',signal:options.signal,headers:{'Content-Type':'application/json','X-Fixture-Role':role},...(options.body?{body:JSON.stringify(options.body)}:{})});const result=await response.json();if(!response.ok)throw Object.assign(Error(result.error||'读取未完成'),{status:response.status});return result;}};
 document.querySelector('#app').append(renderRecords(ctx));window.knowledgeHarness={revoke(){role='view';controller.abort();}};
 </script></body></html>`;}
function reply(res,status,value,type='application/json'){res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store'});res.end(type==='application/json'?JSON.stringify(value):value);}
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1'),session=current;
 if(url.pathname==='/favicon.ico')return reply(res,204,'','text/plain');
 if(url.pathname==='/')return reply(res,200,harness(url.searchParams.get('role')==='view'),'text/html; charset=utf-8');
 if(url.pathname==='/api/research/workspace'){
  session.calls.push({method:req.method,path:url.pathname});
  if(!session.authorized||req.headers['x-fixture-role']!=='edit')return reply(res,403,{ok:false,error:'原私有档案需要编辑权限'});
  try{
   let payload;
   if(req.method==='GET'){
    const query=Object.fromEntries([...url.searchParams].filter(([k])=>['symbol','runId','compareId','screenId','status'].includes(k)));
    for(const key of ['asOf','offset','limit','minScore','experimentOffset'])if(url.searchParams.has(key))query[key]=Number(url.searchParams.get(key));
    payload={action:'view',root:session.root,query,accounts:{},quotes:[],now:Date.now(),export:url.searchParams.get('export')==='1'};
   }else if(req.method==='POST'){
    let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>65536)throw Error('budget');}
    const input=JSON.parse(raw);if(!['record-knowledge','withdraw-knowledge'].includes(input.action))throw Error('unexpected operation');
    payload={action:'settings',guardWorkspaceWrite:true,root:session.root,input};session.writes.push(input);
   }else return reply(res,405,{ok:false});
   const result=await runWorkspaceJob(payload,{authorize:()=>session.authorized&&req.headers['x-fixture-role']==='edit'});
   if(!session.authorized)return reply(res,403,{ok:false});
   if(req.method==='GET'&&result.ok)session.reads.push(result.result);
   reply(res,result.httpStatus||(result.ok?200:422),result);
  }catch{return reply(res,422,{ok:false,error:'隔离请求无效'});}return;
 }
 if(req.method!=='GET'||!/^\/nova\/[\w/.-]+$/.test(url.pathname)||url.pathname.includes('..'))return reply(res,404,{ok:false});
 try{return reply(res,200,fs.readFileSync(path.join(publicRoot,url.pathname)),url.pathname.endsWith('.css')?'text/css':'text/javascript');}catch{return reply(res,404,{ok:false});}
});
// Chromium canonicalizes datetime-local values with an exact :00 second to
// minute precision. Playwright's fill requires that canonical representation;
// retain nonzero seconds so the historical cutoff remains second-exact.
const localTime=ms=>{
 const wall=new Date(ms+28800000).toISOString().slice(0,19);
 return wall.endsWith(':00')?wall.slice(0,16):wall;
};
assert.equal(localTime(Date.parse('2026-12-07T18:27:00Z')),'2026-12-08T02:27');
assert.equal(localTime(Date.parse('2026-12-07T18:27:05Z')),'2026-12-08T02:27:05');
(async()=>{
 const started=Date.now();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.V6_UI_BROWSER||'/tmp/chromium',args:['--no-sandbox']});
  const origin='http://127.0.0.1:'+server.address().port,views=[];
  for(const width of [1440,390]){
   current=setup(width);const session=current,context=await browser.newContext({viewport:{width,height:1000},serviceWorkers:'block'}),page=await context.newPage(),errors=[],external=[];
   page.on('pageerror',error=>errors.push(error.message));await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(external.push(r.request().url()),r.abort()));
   try{
    await page.goto(origin,{waitUntil:'networkidle'});await page.getByRole('tab',{name:'知识与失效案例',exact:true}).click();
    await page.getByRole('button',{name:'读取研究档案',exact:true}).click();await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='读取研究档案'&&!b.disabled));
    const panel=page.locator('[data-knowledge-index="true"]');await panel.getByText('登记原档案为研究知识',{exact:true}).click();
    await page.getByLabel('知识有效截止 · 北京时间',{exact:true}).fill(localTime(Date.now()+3600000));
    await page.getByRole('button',{name:'登记所选知识来源',exact:true}).click();
    await panel.locator('[data-knowledge-status="current-research"]').waitFor();
    const first=session.reads.at(-1).knowledgeIndex.rows[0],firstId=first.recordId;
    assert.equal(first.sourceId,session.before.filter(e=>e.kind==='analysis').at(-1).hash);
    await panel.getByText('登记原档案为研究知识',{exact:true}).click();
    await page.getByLabel('知识来源',{exact:true}).selectOption(session.problemId);
    await page.getByLabel('知识有效截止 · 北京时间',{exact:true}).fill(localTime(Date.now()+3600000));
    await page.getByRole('button',{name:'登记所选知识来源',exact:true}).click();
    await page.waitForFunction(()=>document.querySelectorAll('[data-knowledge-record]').length===2);
    await page.getByLabel('知识状态',{exact:true}).selectOption('counterexample');
    assert.equal(await panel.locator('[data-knowledge-record]').count(),1);assert.match(await panel.innerText(),/成熟预测误差反例/);
    await page.getByLabel('知识状态',{exact:true}).selectOption('all');
    await page.getByLabel('检索知识与来源',{exact:true}).fill(first.sourceId);assert.equal(await panel.locator('[data-knowledge-record]').count(),2,'the original outcome source is shared by the conclusion and the failure case');
    await page.getByLabel('检索知识与来源',{exact:true}).fill(firstId);assert.equal(await panel.locator('[data-knowledge-record]').count(),1);
    await page.getByLabel('检索知识与来源',{exact:true}).fill('');
    const original=panel.locator(`[data-knowledge-record="${firstId}"]`);await original.locator(':scope > summary').click();
    const beforeWithdrawal=S.readEvents(session.root),cutoff=Date.now();
    await original.getByRole('button',{name:'撤回此知识版本',exact:true}).click();
    await panel.locator(`[data-knowledge-record="${firstId}"][data-knowledge-status="withdrawn"]`).waitFor();
    assert.equal(session.reads.at(-1).knowledgeIndex.current.some(r=>r.recordId===firstId),false);
    const download=page.waitForEvent('download');await page.getByRole('button',{name:'导出当前证据',exact:true}).click();
    const exported=JSON.parse(fs.readFileSync(await (await download).path(),'utf8'));
    assert.equal(exported.knowledgeIndex.rows.find(r=>r.recordId===firstId).status,'withdrawn');assert.equal(exported.knowledgeIndex.current.some(r=>r.recordId===firstId),false);
    await page.reload({waitUntil:'networkidle'});await page.getByRole('tab',{name:'知识与失效案例',exact:true}).click();await page.getByRole('button',{name:'读取研究档案',exact:true}).click();await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='读取研究档案'&&!b.disabled));
    await panel.locator(`[data-knowledge-record="${firstId}"][data-knowledge-status="withdrawn"]`).waitFor();
    // Browser replay time control is second-granular. Use the first commit's
    // enclosing second only after ensuring both knowledge commits precede it.
    const replay=await page.evaluate(async asOf=>{const r=await fetch('/api/research/workspace?asOf='+asOf,{headers:{'X-Fixture-Role':'edit'}});return r.json();},cutoff);
    assert.equal(replay.result.knowledgeIndex.rows.find(r=>r.recordId===firstId).status,'current-research');
    await page.getByLabel('历史时点 · 北京时间',{exact:true}).fill(localTime(first.recordedAt-1000));
    await page.waitForFunction(()=>document.querySelector('[data-knowledge-index]')?.textContent.includes('共 0 个版本'));
    await panel.getByText('登记原档案为研究知识',{exact:true}).click();assert.equal(await page.getByRole('button',{name:'登记所选知识来源',exact:true}).isDisabled(),true);
    assert.deepEqual(S.readEvents(session.root).slice(0,beforeWithdrawal.length),beforeWithdrawal);
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert.ok(overflow<=1);
    await page.screenshot({path:path.join(output,'knowledge-'+width+'.png'),fullPage:true});
    session.authorized=false;await page.evaluate(()=>knowledgeHarness.revoke());assert.equal(await page.locator('[data-knowledge-record]').count(),0);
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    views.push({width,overflow,knowledgeWrites:session.writes.length,knowledgeRecords:2,counterexampleRecords:1,withdrawalExportVerified:true,historicalCutoffVerified:true,historicalWritesDisabled:true,sourceSearchVerified:true,privateStateCleared:true,errors,external});
   }catch(error){fs.writeFileSync(path.join(output,'failure-'+width+'.txt'),String(error.stack)+'\n'+await page.locator('body').innerText());await page.screenshot({path:path.join(output,'failure-'+width+'.png'),fullPage:true});throw error;}
   finally{await context.close();}
  }
  current=setup('viewer');const viewer=await browser.newPage();await viewer.goto(origin+'/?role=view',{waitUntil:'networkidle'});assert.equal(current.calls.length,0);await viewer.close();
  const report={passed:true,mode:'isolated-original-page-worker-store',productionDeployed:false,realMarketCertified:false,elapsedMs:Date.now()-started,views,viewerPrivateReads:0};
  fs.writeFileSync(path.join(output,'knowledge-browser-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));fs.rmSync(base,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
