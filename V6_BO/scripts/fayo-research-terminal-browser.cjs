'use strict';
// Isolated transport and real source modules. Producer records below are
// created by the original journal/reviewer; no data is shipped to product UI.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {captureProducerPublication,freezeProducerPublication}=require('../src/core/pick-producer-freeze');
const {dailyReview}=require('../src/core/daily-pick-review');
const store=require('../src/core/research-workspace-store');
const root=path.resolve(__dirname,'../public'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-live-ui-'));
const out=process.env.FAYO_RESEARCH_UI_QA_DIR||(process.env.V6_UI_QA_DIR?path.join(process.env.V6_UI_QA_DIR,'research-terminal'):path.join(tmp,'screens'));
const day='2026-11-20',at=Date.parse(day+'T18:45:00+08:00'),target='2026-11-23',now=Date.parse(target+'T16:30:00+08:00');
const options={root:path.join(tmp,'picks'),workspaceRoot:path.join(tmp,'workspace'),day,now,includeAccountReview:false};
const raw={code:'600000',name:'隔离原发布',price:10,quoteSource:'tencent',tradeDate:day,quoteAt:at-1000,receivedAt:at-999,priceBasis:'unadjusted',canTrade:false,calibrationCertified:false};
for(const producer of ['candidate-pool','yier']){
 const publication=captureProducerPublication({producer,sourceDay:day,rows:[raw],strategyVersion:'isolated-original-version',ruleFingerprint:'a'.repeat(64),completePublishedList:true},{capturedAt:at});
 freezeProducerPublication(options.root,publication,{now:at,authorize:()=>true});
}
store.appendEvent(options.workspaceRoot,'analysis',{symbol:raw.code,asOf:now-2000,provider:'tencent',priceBasis:'unadjusted',observationHash:'b'.repeat(64),
 bars:[{date:target,open:10,high:11,low:9,close:10,volume:2000,corporateAction:false,corporateActionKnownAt:now-3000,knownAt:now-2500}]},{requestId:'isolated-original-zero',now:now-1000});
const full=dailyReview(options),summary=dailyReview({...options,summaryOnly:true});
assert.equal(full.status,'no-freeze');assert.equal(full.producerReview.rows.length,2);assert.equal(full.producerReview.rows[0].tasks[0].status,'observed');assert.equal(full.producerReview.rows[0].tasks[0].changePct,0);
let config={ok:true,revision:0,writable:true,workbenchLayout:null};const reads=[],writes=[],errors=[];
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');const json=(value,status=200)=>{if(!res.destroyed){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));}};
 if(url.pathname==='/test')return res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/nova/fayo.css"><link rel="stylesheet" href="/nova/product-shell.css"><body><p style="padding:8px">隔离验收样本 · 非生产行情</p><div id="root"></div></body></html>');
 if(url.pathname==='/api/config'){
  if(req.method==='POST'){let body='';req.on('data',b=>body+=b);req.on('end',()=>{
   const input=JSON.parse(body);writes.push(input);if(input.expectedRevision!==config.revision)return json({ok:false,code:'CONFIG_CONFLICT',error:'版本冲突'},409);
   config={...config,revision:config.revision+1,workbenchLayout:input.workbenchLayout};json(config);
  });return;}return json(config);
 }
 if(url.pathname==='/api/decision-center/pick-review'){reads.push(req.url);return json({ok:true,result:full});}
 if(url.pathname==='/api/push-log')return json({ok:true,replica:false,sentToday:1,count:1,shown:1,log:[{
  title:'隔离历史消息',text:'结论：隔离原记录\n依据：未修改正文\n风险：未取得设备回执',ts:now,code:'600000',codes:Array.from({length:10},(_,i)=>String(600000+i)),
  status:'原受理记录',deliveryStatus:'gateway-accepted',gatewayAccepted:true
 }]});
 if(url.pathname==='/api/settings/feishu')return json({ok:true,revision:0,writable:false,main:{configured:false},private:{configured:false}});
 if(url.pathname==='/api/kline'){
  reads.push(req.url);const code=url.searchParams.get('code'),rows=Array.from({length:40},(_,i)=>({date:new Date(Date.parse(target+'T00:00:00Z')-(39-i)*86400000).toISOString().slice(0,10),open:10,high:11,low:9,close:10+i*.01,volume:i}));
  return setTimeout(()=>json({ok:true,code:code==='600003'?'600099':code,dataQuality:{source:'tencent',receivedAt:now,priceBasis:'qfq'},rows}),code==='600001'?350:15);
 }
 if(req.method!=='GET'){res.writeHead(405);return res.end();}
 const file=path.resolve(root,'.'+url.pathname);if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
 try{res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(file));}catch{res.writeHead(404);res.end();}
});
(async()=>{
 fs.mkdirSync(out,{recursive:true});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
 let browser;const report={scope:'isolated original journal/API contracts and real UI; not production, physical devices or delivery',views:[],checks:[]};
 try{
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
  async function mount(page,kind,extra={}){
   page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());await page.goto(origin+'/test');
   await page.evaluate(async({kind,summary,extra})=>{
    const {h}=await import('/nova/ui.js');const ctl=new AbortController(),listeners=new Set(),stateListeners=new Set();
    let selected='',role=extra.role||'edit';
    const api=async(path,opts={})=>{
     const delayed=path.includes('code=600001');const response=await fetch(path,{method:opts.method||'GET',signal:delayed?undefined:opts.signal,headers:{'Content-Type':'application/json'},...(opts.body?{body:JSON.stringify(opts.body)}:{})});
     const result=await response.json();if(!response.ok)throw Object.assign(Error(result.error||'读取失败'),{body:result});return result;
    };
    const ctx={get role(){return role;},get stock(){return selected;},signal:ctl.signal,api,notify:()=>{},navigate:()=>{},findStock:()=>null,
     state:{marketClock:{day:'2026-11-23',trading:false},trading:false,isSnapshot:true},
     selectStock:code=>{window.selectedFromProducer=code;},onState:fn=>stateListeners.add(fn),
     onStockSelection:fn=>listeners.add(fn),setReadingStock(code){selected=code;for(const fn of listeners)fn({code});}};
    const main=h('main',{class:'fy-main'}),shell=h('div',{class:'fayo-app fy-product-shell','data-design':'research'},main);document.getElementById('root').append(shell);
    if(kind==='review'){const {createDailyPickReview}=await import('/nova/daily-pick-review.mjs');const review=createDailyPickReview(ctx);main.append(review.node);review.snapshot(summary);}
    if(kind==='chart'){const {createLinkedStockChart}=await import('/nova/linked-stock-chart.mjs');main.append(createLinkedStockChart(ctx));}
    if(kind==='notice'){const {renderOperations}=await import('/nova/operations.js');main.append(await renderOperations({view:'inbox',sub:'push'},ctx));}
    if(kind==='layout'){
     const {createResearchWorkbench}=await import('/nova/research-workbench.mjs');const {CARD_DEFINITIONS}=await import('/nova/workbench-layout.mjs');
     const slots=Object.fromEntries(CARD_DEFINITIONS.map(d=>[d.id,[h('h2',{},d.label),h('details',{},h('summary',{},'原读出'),h('p',{},'不含行情的隔离布局验收。'))]]));
     window.workbench=createResearchWorkbench(ctx,slots);main.append(window.workbench.node);
    }
    window.testContext={select:ctx.setReadingStock,refresh:()=>{for(const fn of stateListeners)fn(ctx.state,{manual:true});},abort:()=>ctl.abort(),revoke:()=>{role='view';ctl.abort();}};
   },{kind,summary,extra});
  }
  const p=await browser.newPage({viewport:{width:1440,height:1000}});await mount(p,'review');
  assert.match(await p.locator('.fy-pick-review-summary').innerText(),/正式决策.*没有冻结/);
  assert.equal(reads.filter(v=>v.includes('pick-review')).length,0,'summary must not load full records before expansion');
  await p.getByText('逐股依据和后续走势',{exact:true}).click();await p.locator('[data-producer-code]').nth(1).waitFor();
  assert.equal(reads.filter(v=>v.includes('pick-review')).length,1,'central empty [] still triggers one full source read');
  assert.equal(await p.locator('[data-producer-summary]').count(),7);assert.equal(await p.locator('[data-producer-code="600000"]').count(),2);
  const first=p.locator('[data-producer-code]').first();await first.locator('summary').click();await first.locator('[data-producer-window]').nth(4).waitFor();assert.equal(await first.locator('[data-producer-window]').count(),5);
  assert.match(await first.locator('[data-producer-window="1"]').innerText(),/相对原记录价 0.00%/);assert.match(await p.locator('[data-producer-review]').innerText(),/不是交易收益/);
  await first.getByRole('button',{name:/查看当前证券/}).click();assert.equal(await p.evaluate(()=>window.selectedFromProducer),'600000');
  await p.getByLabel('独立发布策略筛选').selectOption('yier');assert.equal(await p.locator('[data-producer-code]').count(),1);
  report.checks.push('actual independent no-central-freeze source reaches all seven producer summaries and five windows','zero original price change retained without a net return','explicit full read from summary, filtering and security detail');await p.close();
  for(const width of [390,1440])for(const theme of ['light','dark']){
   const page=await browser.newPage({viewport:{width,height:900},colorScheme:theme});await mount(page,'chart');await page.evaluate(theme=>document.documentElement.dataset.fyTheme=theme,theme);
   const code=page.getByLabel('图表证券代码');await code.fill('600000');await page.getByRole('button',{name:'读取历史图',exact:true}).click();await page.getByRole('img',{name:'实际历史K线与成交量',exact:true}).waitFor();
   const slider=page.getByRole('slider');await slider.focus();const before=await slider.inputValue();await slider.press('ArrowLeft');assert.notEqual(await slider.inputValue(),before);
   assert.equal(await page.locator('.fy-candle-data tbody tr').count(),40);assert.match(await page.locator('[data-linked-chart-source]').innerText(),/tencent.*前复权/);
   const count=reads.filter(v=>v.includes('/api/kline')).length;await page.evaluate(()=>{window.testContext.select('600001');window.testContext.select('600002');});
   await page.waitForFunction(()=>document.querySelector('[data-linked-chart-status]').textContent.startsWith('600002'));
   await page.waitForTimeout(400);assert.match(await page.locator('[data-linked-chart-status]').innerText(),/^600002/);assert.equal(reads.filter(v=>v.includes('/api/kline')).length,count+2);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   await page.screenshot({path:path.join(out,'linked-chart-'+width+'-'+theme+'.png'),fullPage:true});
   await page.evaluate(()=>window.testContext.select('600003'));await page.getByText(/历史图暂不可用.*股票、日期/).waitFor();assert.equal(await page.locator('svg[aria-label="实际历史K线与成交量"]').count(),0);
   report.views.push({width,theme,lateResponse:'ignored',invalidIdentity:'cleared',keyboardInspector:true});await page.close();
  }
  const left=await browser.newPage(),right=await browser.newPage({viewport:{width:390,height:900}});await mount(left,'layout');await mount(right,'layout');
  for(const page of [left,right]){await page.getByText('调整工作台布局',{exact:true}).click();await page.getByText(/云端尚未配置工作台布局/).waitFor();}
  await left.getByRole('button',{name:'编辑布局',exact:true}).click();await left.getByRole('button',{name:'市场脉搏 · 下移',exact:true}).click();const saved=await left.evaluate(()=>window.workbench.editor.layout);
  await left.locator('[data-card-id=market] details').evaluate(el=>{el.open=true;const input=document.createElement('input');input.setAttribute('aria-label','隔离原读出草稿');input.value='重建前未保存';el.append(input);window.originalReadout=el;});
  await left.getByRole('button',{name:'市场脉搏 · 重建卡片',exact:true}).click();
  assert.equal(await left.locator('[data-card-id=market] details').evaluate(el=>el===window.originalReadout&&el.open),true);
  assert.equal(await left.getByLabel('隔离原读出草稿',{exact:true}).inputValue(),'重建前未保存');
  assert.deepEqual(await left.evaluate(()=>window.workbench.editor.layout),saved,'successful wrapper rebuild does not change layout or original reader');
  report.checks.push('successful native card rebuild retains the original reader, disclosure, draft and layout');
  await left.getByRole('button',{name:'同步布局到其他设备',exact:true}).click();await left.getByText(/云端布局已读回核对/).waitFor();
  await right.getByRole('button',{name:'读取云端布局',exact:true}).click();await right.getByText(/云端布局已读回核对/).waitFor();assert.deepEqual(await right.evaluate(()=>window.workbench.editor.layout),saved);assert.equal(writes.length,1);
  assert.equal(await left.getByRole('button',{name:'风险哨兵 · 移除',exact:true}).count(),0);
  assert.ok(Object.keys(writes[0]).every(k=>['expectedRevision','workbenchLayout'].includes(k)));
  report.checks.push('two browser contexts share the isolated CAS contract and explicit readback','risk remains visible and only presentation metadata is written');
  const researchOrder=await right.evaluate(()=>({layout:window.workbench.editor.layout,first:document.querySelector('[data-live-workbench]').firstElementChild.dataset.cardId}));
  await right.locator('[data-card-id="resonance"] h2').evaluate(el=>el.dataset.hasPlans='true');
  await right.waitForFunction(()=>document.querySelector('[data-live-workbench]').firstElementChild.dataset.cardId==='resonance');
  assert.deepEqual(await right.evaluate(()=>window.workbench.editor.layout),researchOrder.layout,'formal priority never rewrites the saved research layout');
  await right.locator('[data-card-id="resonance"] h2').evaluate(el=>el.dataset.hasPlans='false');
  await right.waitForFunction(id=>document.querySelector('[data-live-workbench]').firstElementChild.dataset.cardId===id,researchOrder.first);
  assert.deepEqual(await right.evaluate(()=>window.workbench.editor.layout),researchOrder.layout);assert.equal(writes.length,1);
  report.checks.push('temporary formal-plan DOM priority restores the research order without changing metadata or writing configuration');
  await left.close();await right.close();
  const notice=await browser.newPage();await mount(notice,'notice');const record=notice.locator('.fy-push-record');await record.waitFor();
  assert.match(await record.innerText(),/服务商已接收.*设备未确认/);assert.equal(await record.locator('[data-push-security]').count(),8);
  await record.getByRole('button',{name:'下一组关联证券',exact:true}).click();assert.equal(await record.locator('[data-push-security]').count(),2);
  await record.getByRole('button',{name:'查看 600009',exact:true}).click();assert.equal(await notice.evaluate(()=>window.selectedFromProducer),'600009');
  const staleButton=await record.getByRole('button',{name:'查看 600008',exact:true}).elementHandle();
  await notice.evaluate(()=>window.testContext.revoke());await staleButton.evaluate(el=>el.click());assert.equal(await notice.evaluate(()=>window.selectedFromProducer),'600009');
  assert.equal(await notice.locator('.fy-push-record').count(),0,'revocation clears private message cards');
  assert.equal(writes.length,1,'security reading never sends a message or changes configuration');await notice.close();
  report.checks.push('notification securities page in bounded groups, open a matching stock and stop after revocation; receipt semantics unchanged');
  assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,out}));
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));fs.rmSync(tmp,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;server.close();fs.rmSync(tmp,{recursive:true,force:true});});
