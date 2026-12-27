'use strict';
// Original backend/private worker and original native model component. The
// optional local model is explicitly disabled in this disposable fixture.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createFixture}=require('./v6-studio-fixture');
const S=require('../../src/core/research-workspace-store'),D=require('../../src/core/research-workspace-decision'),J=require('../../src/core/news-evidence-journal');
const {fixture,at}=require('./research-workspace-fixtures');
(async()=>{
 const output=process.env.FAYO_AI_QA_DIR||'/workspace/fayo-resume-evidence/next/ai/browser';fs.mkdirSync(output,{recursive:true});
 let app,browser;const before=process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL;
 try{
  process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL='0';app=await createFixture({count:0});
  if(before===undefined)delete process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL;else process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL=before;
  const root=path.join(app.tmp,'data/research-workspace'),newsRoot=path.join(app.tmp,'data/news-evidence'),now=at(70),d=D.buildWorkspaceDecision(fixture());
  const raw={schemaVersion:1,source:'synthetic-browser-source',eventId:'original-news',sourceRevisionId:'v1',kind:'original',supersedes:null,url:'https://example.org/isolated',title:'合成原文',body:'隔离正文',bodyScope:'declared-body',securities:[d.symbol],publishedAt:now-4000,receivedAt:now-3000,revisedAt:null};
  const original=J.appendBatch(newsRoot,[raw],{now:now-2000}).results[0].eventHash;
  const node={symbol:d.symbol,source:raw.source,availableAt:now-1000,receivedAt:now-1000,sourceTimestamp:now-1000,periodEnd:now-1000,status:'observed-unverified',value:80,field:'score',evidenceRef:'news:'+original};node.id=S.digest(node);
  d.evidence=[node];d.conditions=[{id:'original-condition',system:'fourteen',version:'isolated-v1',status:'pass',value:80,field:'score',op:'>=',threshold:70,evidenceIds:[node.id]}];
  const event=S.appendEvent(root,'analysis',d,{now,requestId:'ai-native-browser-analysis'}),asOf=now+100;
  J.appendBatch(newsRoot,[{...raw,kind:'retracted',sourceRevisionId:'v2',supersedes:original,receivedAt:asOf,revisedAt:asOf}],{now:asOf});
  const originalArchive=JSON.stringify(S.readEvents(root));
  fs.writeFileSync(path.join(app.tmp,'public','nova','stage4-ai-check.html'),'<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/nova/fayo.css"></head><body><main id="mount" style="padding:16px;max-width:1400px;margin:auto"></main></body></html>');
  browser=await chromium.launch({headless:true,executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
  const views=[];
  for(const viewport of [{width:1366,height:950},{width:390,height:844}]){
   const context=await browser.newContext({viewport,serviceWorkers:'block',extraHTTPHeaders:{Authorization:'Bearer '+app.token}}),page=await context.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto('http://127.0.0.1:'+app.port+'/nova/stage4-ai-check.html',{waitUntil:'networkidle'});
   await page.evaluate(async ({runId,symbol,asOf})=>{
    const {createModelTools}=await import('/nova/evidence-workbench.mjs');
    const ctx={role:'edit',api:async(p,options={})=>{const response=await fetch(p,{...options,headers:{'Content-Type':'application/json'},body:options.body?JSON.stringify(options.body):undefined});return response.json();}};
    document.querySelector('#mount').replaceChildren(createModelTools(ctx,{run:{id:runId,symbol},asOf,question:()=> 'invalidation'}).node);
   },{runId:event.hash,symbol:d.symbol,asOf});
   await page.getByRole('button',{name:'检查模型配置',exact:true}).click();await page.getByText('未明确启用本地语言模型或模型名称未配置',{exact:false}).waitFor();
   await page.getByRole('button',{name:'明确调用已授权模型',exact:true}).click();
   await page.getByText('同一封存版本的程序与模型对照',{exact:true}).waitFor();
   await page.locator('summary').filter({hasText:'同一封存版本的程序与模型对照'}).click();
   await page.locator('summary').filter({hasText:'原判断与来源更正'}).click();
   const text=await page.locator('#mount').innerText();
   assert.match(text,/模型请求尝试[\s\S]*0/);assert.match(text,/未取得费用回执/);assert.match(text,/尚无独立效果认证/);
   assert.match(text,/原引用发生更正或撤销/);assert.match(text,/original-condition/);assert.match(text,/不能抹去原始历史/);
   const geometry=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(geometry.scroll<=geometry.width+2);
   assert.deepEqual(errors,[]);await page.screenshot({path:path.join(output,'ai-contract-'+viewport.width+'.png'),fullPage:true});
   views.push({viewport,realPrivateHTTP:true,originalWorker:true,modelCalls:0,sourceCorrectionVisible:true,baselineVisible:true,overflow:false});await context.close();
  }
  assert.equal(JSON.stringify(S.readEvents(root)),originalArchive);
  const result={scope:'isolated synthetic original backend/private worker/native model component, not full app or real iPhone acceptance',views,originalArchiveUnchanged:true,modelServiceInvoked:false,actualDeviceDelivered:false};
  fs.writeFileSync(path.join(output,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
 }finally{
  if(before===undefined)delete process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL;else process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL=before;
  if(browser)await browser.close();if(app)await app.close();
 }
})().catch(error=>{console.error(error.message);process.exitCode=1;});
