'use strict';
// Actual original PC/mobile entry, HTTP, worker and immutable journal. Declared
// synthetic observations; local model disabled; never physical-device evidence.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{createFixture}=require('./v6-studio-fixture');
const S=require('../../src/core/research-workspace-store'),D=require('../../src/core/research-workspace-decision');
const {fixture}=require('./research-workspace-fixtures');
(async()=>{
 const output=process.env.FAYO_LAYERS_QA_DIR||'/workspace/fayo-resume-evidence/next/layers/browser';fs.mkdirSync(output,{recursive:true});
 const before=process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL;let app,browser;
 try{
  process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL='0';app=await createFixture({count:0});
  if(process.env.FAYO_LAYERS_ORIGINAL_RECORDS==='1')fs.writeFileSync(path.join(app.tmp,'public/nova/research-records.js'),require('node:child_process').execFileSync('git',['show','569db5c47695ee909c9bb743a95aa79773c83a59:V6_BO/public/nova/research-records.js'],{cwd:path.resolve(__dirname,'../../..')}));
  if(before===undefined)delete process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL;else process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL=before;
  const root=path.join(app.tmp,'data/research-workspace'),d=D.buildWorkspaceDecision(fixture());d.evidence=[];d.conditions=[];
  for(const [id,system,field,value,op,threshold] of [['strength','research36','strength',80,'>=',70],['gpt:3:risk','gpt','riskScore',0,'<=',45],['fourteen:11','fourteen','11',2,'<',4]]){
   const n={symbol:d.symbol,source:d.provider,availableAt:d.asOf-1,receivedAt:d.asOf-1,sourceTimestamp:d.asOf-2,periodEnd:d.asOf-2,status:'observed-unverified',value,unit:'score-points',field,evidenceRef:d.observationHash};n.id=S.digest(n);d.evidence.push(n);
   d.conditions.push({id,system,version:'original-v1',field,value,op,threshold,status:'pass',evidenceIds:[n.id]});
  }
  const event=S.appendEvent(root,'analysis',d,{now:d.asOf,requestId:'layers-native-browser'}),archived=JSON.stringify(S.readEvents(root)),views=[];
  browser=await chromium.launch({headless:true,executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
  const origin='http://127.0.0.1:'+app.port;
  for(const width of [1366,390]){
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),external=[],errors=[];
   await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(external.push(new URL(r.request().url()).origin),r.abort()));
   await context.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},{token:app.token}.token);
   const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+(width===390?'/m':'/')+'#/lab/records',{waitUntil:'domcontentloaded'});
   const initialRead=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/research/workspace'&&r.request().method()==='GET');
   await page.getByRole('button',{name:'读取研究档案',exact:true}).click();await initialRead;
   await page.waitForFunction(()=>![...document.querySelectorAll('button')].find(b=>b.textContent==='读取研究档案')?.disabled);
   await page.getByRole('button',{name:'读取研究档案',exact:true}).focus();
   await page.getByRole('heading',{name:'研究证据五问',exact:true}).waitFor();
   await page.getByRole('button',{name:'为什么入选？',exact:true}).click();
   const resultPromise=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/research/evidence-workbench'&&r.request().method()==='POST').catch(async error=>{fs.writeFileSync(path.join(output,'request-failure-'+width+'.json'),JSON.stringify({body:await page.locator('body').innerText(),errors},null,2));throw error;});
   await page.getByRole('button',{name:'明确调用已授权模型',exact:true}).click();
   if(process.env.FAYO_LAYERS_REFRESH_PROBE==='1')await page.getByRole('button',{name:'读取研究档案',exact:true}).focus();
   const result=(await(await resultPromise).json()).result;assert.equal(result.modelCalled,false);assert.equal(result.comparison.modelCalls,0);assert.equal(result.researchLayers.runId,event.hash);assert.equal(result.counterEvidence.expectedDirections,4);
   try{await page.getByText('事实、计算与研究推断',{exact:true}).waitFor({timeout:5000});}
   catch(error){fs.writeFileSync(path.join(output,'failure-'+width+'.json'),JSON.stringify({body:await page.locator('body').innerText(),result,errors},null,2));throw error;}
   await page.getByText('事实、计算与研究推断',{exact:true}).click();await page.getByText('四方向反证核验',{exact:true}).click();
   const details=page.locator('details').filter({has:page.getByText('事实、计算与研究推断',{exact:true})}).last();
   await details.locator('details').evaluateAll(nodes=>nodes.forEach(n=>n.open=true));
   const counter=page.locator('details').filter({has:page.getByText('四方向反证核验',{exact:true})}).last();await counter.locator('details').evaluateAll(nodes=>nodes.forEach(n=>n.open=true));
   if(process.env.FAYO_LAYERS_REFRESH_PROBE==='1'){
    const reread=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/research/workspace'&&r.request().method()==='GET');
    await page.evaluate(()=>{document.activeElement?.blur();dispatchEvent(new Event('online'));});await reread;
    await page.waitForFunction(()=>![...document.querySelectorAll('button')].find(b=>b.textContent==='读取研究档案')?.disabled);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await page.getByText('事实、计算与研究推断',{exact:true}).count(),1,'unchanged original evidence must preserve the completed research detail through automatic reconnect reads');
   }
   const body=await page.locator('.fy-main').innerText();assert.match(body,/80 >= 70/);assert.match(body,/原证据节点/);assert.match(body,/来源字段与计算可核对/);assert.match(body,/未取得已接受的模型推断/);assert.match(body,/已核对 \/ 范围分母/);assert.match(body,/同条件失败样本/);assert.match(body,/没有同主体、有效成员/);assert.match(body,/无可核对成熟成本后样本/);
   assert.doesNotMatch(body,/undefined|\[object Object\]/);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
   const geometry=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(geometry.scroll<=geometry.width+2,'native research details must not overflow');
   await page.screenshot({path:path.join(output,'research-layers-'+width+'.png'),fullPage:true});
   views.push({width,path:width===390?'/m#/lab/records':'/#/lab/records',actualOriginalHTTP:true,actualOriginalWorker:true,modelCalls:0,sourceKnownAndMethodVisible:true,fourDirectionsVisible:true,unknownNotRiskFree:true,overflow:false});await context.close();
  }
  assert.equal(JSON.stringify(S.readEvents(root)),archived);
  const result={scope:'actual native PC/mobile routes in disposable original app; declared synthetic evidence, not physical iPhone or market effect',views,originalArchiveUnchanged:true,realNotificationsSent:0,productionDeployed:false};fs.writeFileSync(path.join(output,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
 }finally{if(before===undefined)delete process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL;else process.env.V6_RESEARCH_EXPLAIN_ENABLE_LOCAL=before;if(browser)await browser.close();if(app)await app.close();}
})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
