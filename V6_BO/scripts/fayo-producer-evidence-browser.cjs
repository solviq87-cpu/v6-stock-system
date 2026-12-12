'use strict';
// Real original journals -> original workspace worker -> existing GET contract
// -> actual frontend modules. All inputs remain in a disposable isolation root.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {captureProducerPublication,freezeProducerPublication}=require('../src/core/pick-producer-freeze');
const {dailyReview}=require('../src/core/daily-pick-review');
const {runWorkspaceJob}=require('../src/server/research-workspace-job');
const {buildIntelligenceVisuals}=require('../src/core/intelligence-visuals');
const store=require('../src/core/research-workspace-store');
const publicRoot=path.resolve(__dirname,'../public'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-producer-ui-'));
const out=process.env.FAYO_PRODUCER_UI_QA_DIR||(process.env.V6_UI_QA_DIR?path.join(process.env.V6_UI_QA_DIR,'producer-evidence'):path.join(tmp,'screens'));
const day='2026-11-20',at=Date.parse(day+'T18:45:00+08:00'),target='2026-11-23',now=Date.parse(target+'T16:30:00+08:00');
const options={root:path.join(tmp,'picks'),workspaceRoot:path.join(tmp,'workspace'),day,now,includeAccountReview:false,calendarFile:path.join(tmp,'calendar.json')};
const producers=['candidate-pool','trend-pool','ztPre','trendScan','steadyUp','yier','lianban'];
fs.writeFileSync(options.calendarFile,JSON.stringify({schemaVersion:1,exchange:'SSE',source:'synthetic-test-calendar-not-official',from:'2026-01-01',to:'2026-12-31',sessions:require('../config/research-calendar-2026.json').sessions,observedAt:'2026-01-01T00:00:00Z'}));
for(const producer of producers){
 const raw={code:producer==='trend-pool'?'600002':'600000',name:'隔离原发布',price:10,quoteSource:'tencent',tradeDate:day,quoteAt:at-1000,receivedAt:at-999,priceBasis:'unadjusted',canTrade:false,calibrationCertified:false};
 const publication=captureProducerPublication({producer,sourceDay:day,rows:producer==='yier'?[raw,{...raw,code:'600001'}]:[raw],strategyVersion:'isolated-original-v1',ruleFingerprint:'a'.repeat(64),completePublishedList:true},{capturedAt:at});
 freezeProducerPublication(options.root,publication,{now:at,authorize:()=>true,calendarFile:options.calendarFile});
}
for(const [code,close] of [['600000',9.5],['600002',10]])store.appendEvent(options.workspaceRoot,'analysis',{symbol:code,asOf:now-2000,provider:'tencent',priceBasis:'unadjusted',observationHash:(code==='600000'?'b':'c').repeat(64),
 bars:[{date:target,open:10,high:11,low:9,close,volume:2000,corporateAction:false,corporateActionKnownAt:now-3000,knownAt:now-2500}]},{requestId:'isolated_original_'+code,now:now-1000});
const summary=dailyReview({...options,summaryOnly:true}),reads=[],writes=[],errors=[];
let full,phase='full';
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(req.method!=='GET'){writes.push(req.url);res.writeHead(405);return res.end();}
 if(url.pathname==='/test'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/nova/fayo.css"><link rel="stylesheet" href="/nova/product-shell.css"><body><p style="padding:12px">合成隔离验收样本，不代表生产行情</p><div id="root"></div></body></html>');}
 if(url.pathname==='/api/decision-center/pick-review'){
  reads.push(req.url);const result=structuredClone(full);if(phase==='unsupported')delete result.producerStrategyEvaluation;
  res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({ok:true,result}));
 }
 const file=path.resolve(publicRoot,'.'+url.pathname);if(!file.startsWith(publicRoot+path.sep)){res.writeHead(403);return res.end();}
 try{res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(file));}catch{res.writeHead(404);res.end();}
});
function heatmap(next=false){
 const d=next?'2026-11-24':target,t=Date.parse(d+'T10:00:00+08:00');
 const stocks=[{code:'600000',name:next?'更新原证券':'隔离热图甲',price:10,pct:2,mktcap:3e9},{code:'600002',name:'隔离热图乙',price:10,pct:-1,mktcap:1e9},{code:'600003',name:'隔离热图丙',price:10,pct:0,mktcap:1e9}]
  .map(s=>({...s,poolDay:d,quoteAt:t-1000,receivedAt:t-500,quoteSource:'tencent',quoteMode:'public-live-unverified'}));
 return buildIntelligenceVisuals({stocks},{cards:[]},{day:d,now:t}).heatmap;
}
(async()=>{
 let browser;const report={scope:'isolated original worker/GET contract/real modules; not production or physical devices',views:[],checks:[]};
 try{
  const worker=await runWorkspaceJob({...options,action:'daily-pick-read'},{authorize:()=>true});assert.equal(worker.ok,true);full=worker.result;
  assert.equal(full.status,'no-freeze');assert.equal(full.producerStrategyEvaluation.summary.selected,8);assert.equal(full.strategyEvaluation.summary.selected,0);
  assert.equal(full.producerStrategyEvaluation.groups.length,35);fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(out,'original-worker-evaluation.json'),JSON.stringify(full.producerStrategyEvaluation,null,2));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
  for(const width of [320,390,768,1440])for(const theme of ['light','dark']){
   const page=await browser.newPage({viewport:{width,height:900},colorScheme:theme});page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());await page.goto(origin+'/test');
   await page.evaluate(async({summary,theme,heat})=>{
    document.documentElement.dataset.fyTheme=theme;
    const {h,updateReadout}=await import('/nova/ui.js');const {marketHeatmap}=await import('/nova/intelligence-view.mjs');const {createDailyPickReview}=await import('/nova/daily-pick-review.mjs');
    const ctl=new AbortController(),clicks=[];let role='edit';
    const ctx={get role(){return role;},signal:ctl.signal,api:async(url,opts)=>{const r=await fetch(url,{signal:opts?.signal});return r.json();},selectStock:(code,row)=>clicks.push({code,row})};
    const main=h('main',{class:'fy-main'}),shell=h('div',{class:'fayo-app fy-product-shell','data-design':'research'},main);document.getElementById('root').append(shell);
    const map=h('section',{'aria-label':'市场联动'}),review=createDailyPickReview(ctx);map.append(marketHeatmap(heat,ctx));main.append(map,review.node);review.snapshot(summary);
    window.qa={clicks,update:heat=>updateReadout(map,marketHeatmap(heat,ctx)),revoke:()=>{role='view';ctl.abort();}};
   },{summary,theme,heat:heatmap()});
   const before=reads.length;await page.getByText('逐股依据和后续走势',{exact:true}).click();const evaluation=page.locator('[data-producer-strategy-evaluation]');
   await evaluation.getByText(/独立发布样本 8/).waitFor();assert.equal(reads.length,before+1,'reuse the original full GET only');
   const series=evaluation.locator('[data-day-series="1"]');
   assert.equal(await series.count(),7);
   for(const group of await series.all()){
    await group.locator('summary').click();
    await group.locator('button').first().waitFor();
   }
   const dayBars=evaluation.locator('.fy-day-bars button');
   assert.equal(await dayBars.count(),7);
   assert.equal(await evaluation.locator('[data-day-state="down"]').count(),5);
   assert.equal(await evaluation.locator('[data-day-state="flat"]').count(),1);
   assert.equal(await evaluation.locator('[data-day-state="missing"]').count(),1);
   const unresolved=evaluation.locator('[data-day-state="missing"]');
   await unresolved.focus();await page.keyboard.press('Enter');
   assert.equal(await unresolved.getAttribute('aria-pressed'),'true');
   assert.match(await evaluation.innerText(),/已回验 1\/2.*待核 1.*未计入均值/);
   assert.ok(await dayBars.evaluateAll(rows=>rows.every(r=>r.offsetHeight>=44&&r.scrollWidth<=r.clientWidth+1)));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   const ledger=page.locator('[data-frozen-opportunities]');
   await ledger.locator(':scope > summary').click();
   assert.match(await ledger.innerText(),/首次正式入选 未知.*同日研究版本 8 条/);
   assert.match(await ledger.innerText(),/研究版本数相符 7 \/ 7 类/);
   await ledger.locator('[data-frozen-code]').first().waitFor();
   assert.equal(await ledger.locator('[data-frozen-code]').count(),3);
   await ledger.getByLabel('查找同股来源').fill('600000');
   const joined=ledger.locator('[data-frozen-code="600000"]');
   assert.equal(await joined.locator(':scope > p').count(),6);
   await joined.locator('summary').click();
   await joined.locator('details p').first().waitFor();
   assert.equal(await joined.locator('details p').count(),6);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   await joined.getByRole('button',{name:'查看同股回验'}).focus();await page.keyboard.press('Enter');
   assert.equal(await page.getByLabel('按股票或策略筛选').inputValue(),'600000');
   assert.equal(await page.getByLabel('独立发布股票筛选').inputValue(),'600000');
   await page.getByRole('button',{name:'清除筛选',exact:true}).first().click();
   assert.equal(await page.getByLabel('独立发布股票筛选').inputValue(),'');
   assert.equal(reads.length,before+1,'the join uses only the existing read');
   assert.equal(await evaluation.locator('[data-producer-evaluation-group]').count(),7);await evaluation.getByLabel('复盘评价期限').selectOption('all');
   assert.equal(await evaluation.locator('[data-producer-evaluation-group]').count(),15);await evaluation.getByRole('button',{name:'显示更多原分组',exact:true}).click();
   assert.equal(await evaluation.locator('[data-producer-evaluation-group]').count(),30);await evaluation.getByLabel('复盘评价期限').selectOption('1');
   assert.equal(await evaluation.locator('[data-producer-evaluation-group]').count(),7);
   assert.match(await evaluation.innerText(),/不作策略排名/);assert.match(await evaluation.innerText(),/-5.00%/);assert.match(await evaluation.innerText(),/0.00%/);
   for(const horizon of [3,5,10,20]){
    await evaluation.getByLabel('复盘评价期限').selectOption(String(horizon));
    assert.equal(await evaluation.locator('[data-producer-evaluation-group]').count(),7);
    const pending=evaluation.locator('[data-day-series]').first();
    await pending.locator('summary').click();
    await pending.getByRole('button',{name:/待收盘/}).first().waitFor();
    assert.equal(await pending.locator('.fy-day-axis > span').count(),0);
    assert.ok((await evaluation.locator('[data-evaluation-gross]').allTextContents()).every(text=>text.includes('未知')),'not-yet-mature windows never acquire a return');
   }
   await evaluation.getByLabel('复盘评价期限').selectOption('1');
   await evaluation.getByLabel('复盘评价策略').selectOption('yier');assert.match(await evaluation.innerText(),/样本 2.*已回验 1.*未知 1/);assert.match(await evaluation.innerText(),/完整日平均原价变动 未知/);
   const reread=page.waitForResponse(r=>r.url().includes('/api/decision-center/pick-review'));
   const beforeReload=reads.length;await page.getByRole('button',{name:'重新读取原复盘',exact:true}).click();await reread;
   await page.getByRole('button',{name:'重新读取原复盘',exact:true}).waitFor();
   assert.equal(reads.length,beforeReload+1);assert.equal(await evaluation.getByLabel('复盘评价策略').inputValue(),'yier','explicit reread retains the original strategy filter');
   await evaluation.getByText('规则、来源与成员凭据',{exact:true}).click();await evaluation.getByRole('button',{name:'600001 · 查看当前证券',exact:true}).waitFor();
   assert.match(await evaluation.innerText(),/等待同源原始行情/,'the original missing-evidence reason is preserved');
   await evaluation.getByRole('button',{name:'600001 · 查看当前证券',exact:true}).click();assert.equal(await page.evaluate(()=>qa.clicks.at(-1).code),'600001');
   const stale=await evaluation.getByRole('button',{name:'600001 · 查看当前证券',exact:true}).elementHandle();
   await evaluation.getByLabel('复盘评价策略').selectOption('all');
   const cells=page.locator('.fy-market-map g[role=button]');assert.equal(await cells.count(),3);assert.equal(await page.locator('.fy-market-map [tabindex="0"]').count(),1);
   await cells.first().focus();await page.keyboard.press('ArrowRight');assert.equal(await cells.nth(1).evaluate(e=>document.activeElement===e),true);
   await page.keyboard.press(' ');assert.equal(await page.evaluate(()=>qa.clicks.at(-1).code),'600002');
   await page.keyboard.press('Home');const retained=await cells.first().elementHandle();await page.evaluate(heat=>qa.update(heat),heatmap(true));
   assert.equal(await retained.evaluate(e=>e===document.querySelector('.fy-market-map g')),true,'keyed SVG focus is retained');
   await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>qa.clicks.at(-1).row.poolDay),'2026-11-24');
   assert.equal(await page.evaluate(()=>qa.clicks.at(-1).row.canTrade),false);assert.match(await cells.first().getAttribute('aria-label'),/更新原证券.*上涨 \+2.00%/);
   assert.match(await cells.first().getAttribute('aria-label'),/原报价.*接收/);
   const fill=async()=>cells.first().locator(':scope > rect').evaluate(e=>getComputedStyle(e).fill);
   const oldFill=await fill();await page.locator('.fy-market-map').evaluate(e=>{e.style.setProperty('--sf-up','#00ff00');e.style.setProperty('--sf-down','#ff0000');});
   assert.notEqual(await fill(),oldFill,'map follows semantic colour overrides');
   await page.locator('.fy-market-map').evaluate(e=>e.removeAttribute('style'));
   const contrasts=await cells.evaluateAll(nodes=>{
    const rgb=text=>{if(text.startsWith('color(srgb'))return text.match(/[\d.]+/g).map(Number).slice(0,3);return text.match(/[\d.]+/g).map(Number).slice(0,3).map(n=>n/255);};
    const lum=c=>c.map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
    return nodes.map(n=>({code:n.dataset.code,ratio:1.05/(lum(rgb(getComputedStyle(n.querySelector('rect')).fill))+.05)}));
   });
   assert.ok(contrasts.every(c=>c.ratio>=4.5),'map white labels meet 4.5:1 against actual cell fill');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   if([390,1440].includes(width)){
    await page.screenshot({path:path.join(out,'producer-evidence-'+width+'-'+theme+'.png'),fullPage:true});
    await evaluation.screenshot({path:path.join(out,'mature-evidence-'+width+'-'+theme+'.png')});
   }
   const previous=await page.evaluate(()=>qa.clicks.length);await page.evaluate(()=>qa.revoke());await retained.evaluate(e=>e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})));await retained.evaluate(e=>e.dispatchEvent(new MouseEvent('click',{bubbles:true})));
   assert.equal(await ledger.isVisible(),false);assert.equal(await ledger.locator('[data-frozen-code]').count(),0);
   if(stale)await stale.evaluate(e=>e.click());assert.equal(await page.evaluate(()=>qa.clicks.length),previous);assert.equal(await evaluation.isVisible(),false);
   report.views.push({width,theme,originalWorker:true,noCentralFreeze:true,negativeAndZero:true,unknownInDenominator:true,allFiveHorizons:true,semanticPalette:true,contrasts,keyboard:true,keyedRefresh:true,revocation:true});await page.close();
  }
  phase='unsupported';const page=await browser.newPage();await page.goto(origin+'/test');
  await page.evaluate(async()=>{const {createDailyPickReview}=await import('/nova/daily-pick-review.mjs');const ctx={role:'edit',api:async url=>(await fetch(url)).json()};document.getElementById('root').append(createDailyPickReview(ctx).node);});
  await page.getByText('逐股依据和后续走势',{exact:true}).click();await page.getByText('该版本尚未提供可核对的独立策略评价，原价变动及效果未知。',{exact:true}).waitFor();await page.close();
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);report.checks.push('original worker output is displayed even with no central freeze','loss, zero and incomplete original cohorts remain distinct; no ranking or net return','one original GET per expansion, missing contract is unknown','roving keyboard, semantic colours, current keyed observation and revoked handlers');
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,out}));
 }finally{await browser?.close();if(server.listening)await new Promise(resolve=>server.close(resolve));fs.rmSync(tmp,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
