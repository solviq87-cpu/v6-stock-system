#!/usr/bin/env node
'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {holdingsReadCalls}=require('./helpers/holdings-browser-observation');
const root=path.resolve(__dirname,'../public');
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://127.0.0.1').pathname;
 if(pathname==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/nova/fayo.css"></head><body><main id="mount"></main></body></html>');}
 // The current market module imports this nested, checked-in demonstration
 // dataset. Keep the fixture restricted to its existing modules and this file.
 if(!/^\/nova\/[\w.-]+$/.test(pathname)&&pathname!=='/nova/shortline/quote-links.mjs'){res.writeHead(404);return res.end();}
 try{res.setHeader('Content-Type',pathname.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(path.join(root,pathname)));}catch{res.writeHead(404);res.end();}
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:1366,height:900}}),errors=[],external=[];
  page.on('pageerror',error=>errors.push(error.message));const origin='http://127.0.0.1:'+server.address().port;
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():(external.push(route.request().url()),route.abort()));
  await page.goto(origin);
  await page.evaluate(async()=>{
   const {renderOperations}=await import('/nova/operations.js'),{renderMarket,renderOpportunities}=await import('/nova/market.js');window.calls=[];window.notices=[];window.revision=0;
   const holdings={ok:true,declarationRevision:'a'.repeat(64),time:'2026-11-13 15:00',items:[{code:'600000',name:'合成资产甲',cost:10,shares:100,price:11,floatPct:10,market:1100,weight:1,profitAmt:100,dayPnl:20,tags:['观察'],acts:[]},{code:'000001',name:'合成资产乙',cost:20,shares:200,price:19,floatPct:-5,market:3800,weight:3.8,profitAmt:-200,dayPnl:-10,tags:[],acts:[]}],summary:{market:4900,cost:5000,profit:-100,floatPct:-2,dayPnl:10,positionPct:4.9,capital:100000},cfg:{stopPct:5,reducePct:3,takePct:10,maxPosPct:80},allTags:['观察']};
   const account={cash:100000,equity:100000,initial:100000,realized:0,totalPnl:0,totalPct:0,positions:[],trades:[],enabled:true};
   window.renderRoute=(view,sub,role='edit')=>{
    window.routeController?.abort();window.routeController=new AbortController();window.stateListeners=[];
    const routeEpoch=window.routeEpoch=(window.routeEpoch||0)+1;
    window.routeReadScope={routeEpoch,afterId:window.calls.length};
    const ctx={role,logout:()=>{},auth:{role,editableFiles:role==='edit'?['public/index.html','public/nova/app.js']:[],hasPassword:!window.setupMode,pushRole:'replica'},onState:fn=>window.stateListeners.push(fn),signal:window.routeController.signal,state:{snapshotDay:'20261116',snapshotFieldDays:{pool:''},pool:[{code:'600101',name:'原日期未知的保留票',price:10}],paper:{pool:account,pre:account},cfgSet:{quiet:{kind:'bool',label:'静默',value:false},refreshSecs:{kind:'num',label:'刷新间隔',value:15}},cfgRange:{scoreGate:{label:'门槛',cur:50,min:0,max:100}},goodNews:{items:[{title:'合成资讯',publishedAt:'2026-11-13T15:00:00+08:00'}]},badNews:{items:[]}},notify:(...args)=>window.notices.push(args),navigate:()=>{},selectStock:()=>{},refresh:async()=>{},api:async(p,options={})=>{
     const call={id:window.calls.length+1,routeEpoch,path:p,method:options.method||'GET',body:options.body,outcome:'pending'};
     window.calls.push(call);
     const respond=async()=>{
     if(options.signal?.aborted)throw new DOMException('aborted','AbortError');
     if(p==='/api/config'){
      if(options.method==='POST'){
       if(options.body.expectedRevision!==window.revision)throw Error('配置冲突');
       for(const [key,value] of Object.entries(options.body)){
        if(ctx.state.cfgSet[key])ctx.state.cfgSet[key].value=value;
       }
       window.revision++;
      }
      return {ok:true,revision:window.revision,writable:true,cfgSet:structuredClone(ctx.state.cfgSet),cfgRange:structuredClone(ctx.state.cfgRange),mailReady:false};
     }
     if(options.method==='POST'){
      if(p==='/api/research/order-account')return{ok:true,accountId:options.body.accountId,paperOnly:true,verifiedLive:false,brokerConnected:false,result:{revision:1,account:{cash:100000,positions:{},events:window.orderAccountEvents||[]},riskPolicy:{...window.accountPolicyFixture}}};
      return{ok:true,msg:'合成服务已确认'};
     }
     if(p==='/api/holdings?view=declared')return window.assetMode==='missing'?{...holdings,items:null}:window.assetMode==='no-risk-receipt'?{...holdings,items:holdings.items.map(({acts,...row})=>row)}:holdings;
     if(p.startsWith('/api/holdings/ops'))return{ok:true,ops:[],snapshots:[]};
     if(p==='/api/paper')return{ok:true,paper:{pool:window.assetMode==='missing'?{...account,enabled:null,positions:null,trades:null}:account,pre:account}};
     if(p==='/api/paper/ledger')return{ok:true,paper:{pool:window.assetMode==='missing'?{accounting:{cash:0,realizedPnl:0,positions:null,auditStatus:'incomplete'},positions:[],events:null,ledger:[],audit:{ok:true}}:{accounting:{cash:100000,realizedPnl:0,positions:[],auditStatus:'passed'},events:[]},pre:{accounting:{cash:500000,positions:[],auditStatus:'passed'},events:[]}}};
     if(p.startsWith('/api/source?'))return{ok:true,revision:'b'.repeat(64),file:new URL(p,location.origin).searchParams.get('file'),content:'const first = 1;'};
     if(p==='/api/release/requests')return{ok:true,count:2,source:'local',requests:[{status:'pending',file:'a.json',summary:'合成请求甲'},{status:'pending',file:'b.json',summary:'合成请求乙'}]};
     if(p==='/api/lock/status')return{ok:true,role:'edit',hasPassword:!window.setupMode,local:false};
     if(p==='/api/settings/feishu'){if(window.channelFailure)throw Error('isolated settings unavailable');return{ok:true,revision:window.channelRevision||1,private:{configured:window.channelConfigured!==false,ownerBound:window.channelConfigured!==false,status:window.channelConfigured===false?'unconfigured':'configured'}};}
     if(p.startsWith('/api/push-log')){
      const sent=new URL(p,location.origin).searchParams.get('only')==='sent';
      if(window.historyFailure||sent&&window.sentHistoryFailure||!sent&&window.fullHistoryFailure)throw Error('isolated history unavailable');
      const accepted={title:'隔离网关受理',channel:'飞书·私密',deliveryStatus:'gateway-accepted',gatewayAccepted:true,ts:1800000001000};
      const log=sent?[accepted]:[{title:'隔离历史未配置记录',channel:'飞书·私密',status:'私密通道未配置',deliveryStatus:'not-sent',ts:1800000000000},{title:'隔离内部学习记录',status:'🧠 学习完成',deliveryStatus:'unknown',ts:1800000000000},{title:'隔离历史失败',channel:'飞书·私密',deliveryStatus:'unconfirmed',attemptFailed:true,ts:1800000002000},accepted];
      return{ok:true,replica:true,count:4,shown:log.length,sentToday:1,log};
     }
     return{ok:true,items:[],list:[]};
     };
     try{const result=await respond();call.outcome='fulfilled';return result;}
     catch(error){call.outcome='rejected';throw error;}
    }};
    window.activeContext=ctx;document.getElementById('mount').replaceChildren(view==='pulse'?renderMarket({view,sub},ctx):view==='opportunities'?renderOpportunities({view,sub},ctx):renderOperations({view,sub},ctx));
   };
  });
  const cases={assets:['overview','holdings','risk','paper','ledger','authority','history'],inbox:['all','alerts','signals','push','compose'],settings:['preferences','diagnostics','channels','devices','security','source','release']};
  for(const [view,subs]of Object.entries(cases))for(const sub of subs){await page.evaluate(([view,sub])=>window.renderRoute(view,sub),[view,sub]);await page.waitForTimeout(30);assert.equal(await page.locator('.fy-operations').count(),1);assert.ok((await page.locator('#mount').innerText()).length>30,view+'/'+sub+' meaningful content');}
  for(const [view,sub]of [['inbox','push'],['settings','channels']]){
   await page.evaluate(([view,sub])=>window.renderRoute(view,sub),[view,sub]);
   if(sub==='push')await page.getByText('当前是副本，自动飞书推送已停用。',{exact:true}).waitFor();
   else{
    await page.getByText(/副本（禁止外发）/).waitFor();
    assert.equal(await page.locator('[data-channel-kind=public], [data-channel-config-kind], input[name*=webhook i], input[name*=secret i]').count(),0);
    assert.doesNotMatch(await page.locator('#mount').innerText(),/公共通道|发送通道自检|机器人地址/);
   }
   if(sub==='push')assert.match(await page.locator('#mount').innerText(),/今日外发记录[\s\S]*含回执未知/);
  }
  for(const width of [1366,390]){
   await page.setViewportSize({width,height:900});
   await page.evaluate(()=>{window.historyFailure=true;window.channelFailure=false;window.channelConfigured=true;window.renderRoute('inbox','push');});
   await page.getByText('历史流水暂不可用，不影响当前配置读取。',{exact:true}).waitFor();
   await page.getByText('私密推送 · 已配置 · 所有者绑定已核验',{exact:true}).waitFor();
   assert.equal(await page.getByText(/主推送|公共飞书/).count(),0);
   await page.evaluate(()=>{window.historyFailure=false;window.channelFailure=true;window.renderRoute('inbox','push');});
   await page.getByText('隔离历史未配置记录',{exact:true}).waitFor();
   await page.getByText('私密推送 · 配置状态待核验',{exact:true}).waitFor();
   await page.evaluate(()=>{window.channelFailure=false;window.renderRoute('inbox','push');});
   await page.getByText('隔离历史未配置记录',{exact:true}).waitFor();
   await page.getByText('私密推送 · 已配置 · 所有者绑定已核验',{exact:true}).waitFor();
   await page.evaluate(()=>{window.channelConfigured=false;window.channelRevision=2;});
   await page.getByRole('button',{name:'重新读取',exact:true}).click();
   await page.getByText('私密推送 · 未配置',{exact:true}).waitFor();
   assert.equal(await page.getByText(/主推送|公共飞书/).count(),0);
   assert.equal(await page.getByText('隔离内部学习记录',{exact:true}).count(),0,'internal records do not appear in default user messages');
   await page.locator('select[name=push-reading-group]').selectOption('internal');
   await page.getByText('隔离内部学习记录',{exact:true}).waitFor();
   assert.equal(await page.getByText('隔离历史未配置记录',{exact:true}).count(),0,'internal log has its own reading category');
   await page.locator('select[name=push-reading-group]').selectOption('');
   await page.getByText('隔离历史失败',{exact:true}).waitFor();
   const diagnostic=page.locator('[data-channel-kind=private]');
   const failureTime=diagnostic.locator('dt').filter({hasText:'最近失败流水'}).locator('xpath=following-sibling::dd[1]');
   const failedAt=await failureTime.innerText();
   assert.notEqual(failedAt,'时间未知');
   await page.locator('select[name=push-delivery]').selectOption('sent');
   await page.getByText('隔离网关受理',{exact:true}).waitFor();
   assert.equal(await page.getByText('隔离历史失败',{exact:true}).count(),0,'sent-only list uses server filter');
   assert.equal(await failureTime.innerText(),failedAt,'sent-only filter preserves unfiltered failure diagnostics');
   const dayInput=page.locator('input[name=push-day]');
   await dayInput.fill('2027-01-16');
   await page.getByText('本次筛选没有匹配记录',{exact:true}).waitFor();
   assert.equal(await failureTime.innerText(),failedAt,'empty date slice cannot erase original failure');
   await page.evaluate(()=>{window.sentHistoryFailure=true;});
   await dayInput.fill('2027-01-15');
   await page.getByText('暂时无法读取',{exact:true}).waitFor();
   await page.getByText('历史流水读取失败或字段缺失，请重新读取。',{exact:true}).waitFor();
   await page.getByText('历史受理和失败仅来自本次读取的流水范围，不代表当前通道健康。',{exact:true}).waitFor();
   assert.equal(await failureTime.innerText(),failedAt,'list failure does not erase successful diagnostic read');
   await page.evaluate(()=>{window.sentHistoryFailure=false;window.fullHistoryFailure=true;});
   await page.getByRole('button',{name:'重新读取',exact:true}).first().click();
   await page.getByText('隔离网关受理',{exact:true}).waitFor();
   await page.getByText('历史流水暂不可用，不影响当前配置读取。',{exact:true}).waitFor();
   assert.equal(await failureTime.innerText(),'时间未知','failed diagnostic does not reuse stale success');
   await dayInput.fill('2027-01-16');
   await page.getByText('本次筛选没有匹配记录',{exact:true}).waitFor();
   assert.equal(await failureTime.innerText(),'时间未知','empty dated list cannot recover unavailable diagnostics');
   await page.evaluate(()=>{window.fullHistoryFailure=false;});
  }
  for(const width of [1366,390]){
   await page.setViewportSize({width,height:900});
   await page.evaluate(()=>{window.assetMode='missing';window.renderRoute('assets','ledger');});
   await page.getByText('账本持仓待核验',{exact:true}).waitFor();
   await page.getByText('账务事件待核验',{exact:true}).waitFor();
   assert.match(await page.locator('#mount').innerText(),/对账证据不完整/);
   assert.match(await page.locator('#mount').innerText(),/500,000\.00/,'the other authoritative account remains visible');
   await page.evaluate(()=>window.renderRoute('assets','holdings'));
   await page.getByText('资产簿状态待核验',{exact:true}).waitFor();
   assert.ok(await page.evaluate(()=>window.calls.some(call=>call.method==='GET'&&call.path==='/api/holdings?view=declared')));
   assert.equal(await page.getByRole('button',{name:'清空资产簿',exact:true}).count(),0,'missing holdings do not offer a misleading zero-count destructive preview');
   await page.evaluate(()=>{window.assetMode='no-risk-receipt';window.renderRoute('assets','holdings');});
   await page.getByText('持仓处理条件待核验',{exact:true}).first().waitFor();
   await page.evaluate(()=>{window.assetMode='missing';window.renderRoute('assets','paper');});
   await page.getByText('模拟持仓待核验',{exact:true}).waitFor();
   await page.getByText('模拟成交记录待核验',{exact:true}).waitFor();
   await page.getByText('自动跟踪状态待核验',{exact:true}).waitFor();
   assert.equal(await page.getByRole('button',{name:'暂停策略跟踪',exact:true}).count(),1,'only the explicitly enabled account offers pause');
   await page.evaluate(()=>{window.assetMode=null;window.renderRoute('assets','overview');window.activeContext.state.paper={pre:{equity:76543.21,totalPct:0}};window.stateListeners.forEach(fn=>fn());});
   await page.getByText('部分账户状态待核验；缺失数值不代表零。',{exact:true}).waitFor();
   assert.match(await page.locator('#mount').innerText(),/76,543\.21/);
  }
  await page.setViewportSize({width:1366,height:900});
  await page.evaluate(()=>{window.channelConfigured=true;window.channelRevision=3;});
  assert.deepEqual(await page.evaluate(()=>window.calls.filter(c=>c.method!=='GET')),[],'navigation must never mutate or send');
  for(const [sub,key]of [['sectors','sectors'],['global','global'],['plans','nextplan'],['review','review']]){
   await page.evaluate(sub=>window.renderRoute('pulse',sub),sub);
   await page.evaluate(key=>{window.activeContext.state[key]=key==='review'?{date:'20261117',items:[],note:'更新后的共享市场证据'}:[{note:'更新后的共享市场证据'}];window.stateListeners.forEach(fn=>fn());},key);
   if(sub==='sectors')await page.getByText(/查看全部原始板块记录与依据/).click();
   assert.equal(await page.getByText('更新后的共享市场证据',{exact:true}).filter({visible:true}).isVisible(),true,'open '+sub+' follows independent cloud reads');
  }
  await page.evaluate(()=>window.renderRoute('assets','overview'));
  await page.evaluate(()=>{window.activeContext.state.paper={pool:{equity:123456.78,totalPct:2},pre:{equity:50000,totalPct:0}};window.stateListeners.forEach(fn=>fn());});
  assert.match(await page.locator('#mount').innerText(),/123,456\.78/,'open asset totals follow the current authoritative state');
  await page.evaluate(()=>window.renderRoute('settings','diagnostics'));
  await page.locator('details[data-diagnostic-field=taskState] > summary').click();
  await page.evaluate(()=>{window.activeContext.state.taskState={note:'更新后的任务状态'};window.stateListeners.forEach(fn=>fn());});
  assert.equal(await page.getByText('更新后的任务状态',{exact:true}).isVisible(),true,'diagnostics do not freeze at route-open time');
  await page.evaluate(()=>{window.activeContext.state.taskState={scan:{note:'第一份后台记录'}};window.stateListeners.forEach(fn=>fn());});
  const diagnostic=page.locator('details[data-diagnostic-path]').filter({hasText:'第一份后台记录'});
  await diagnostic.locator('summary').click();
  await page.getByText('第一份后台记录',{exact:true}).waitFor();
  const original=await diagnostic.elementHandle();
  await page.evaluate(()=>window.stateListeners.forEach(fn=>fn()));
  assert.ok(await original.evaluate(node=>node.isConnected&&node.open),'identical diagnostics preserve DOM and disclosure');
  await page.evaluate(()=>{window.activeContext.state.taskState.scan.note='新的后台记录';window.stateListeners.forEach(fn=>fn());});
  await page.getByText('新的后台记录',{exact:true}).waitFor();
  assert.equal(await page.locator('details[data-diagnostic-path]').filter({hasText:'新的后台记录'}).evaluate(node=>node.open),true,'real changes preserve the same diagnostic group disclosure');
  const requirementReceipt=require('../src/core/system-readiness').buildSystemReadiness({now:Date.now()});
  for(const width of [390,1366]){
   await page.setViewportSize({width,height:900});
   await page.evaluate(raw=>{window.activeContext.state.systemReadiness=raw;window.stateListeners.forEach(fn=>fn());},requirementReceipt);
   const mapping=page.locator('[data-readiness-detail="v3-requirements"]');
   await mapping.locator('summary').click();
   assert.equal(await mapping.locator('tbody tr').count(),32);
   assert.ok((await mapping.locator('tbody tr td:last-child').allTextContents()).every(value=>value==='待核验'));
   assert.match(await mapping.innerText(),/有效任务分母和完成率待审计/);
   const receipt=mapping.locator('[data-local-workflow-receipts="observed"]'),local=requirementReceipt.localWorkflowReceipts;
   assert.ok(local,'the current registry must provide bounded local receipt groups');
   const receiptText=await receipt.innerText();
   assert.ok(receiptText.includes('登记 '+local.recordedGroups+' 组')&&receiptText.includes('文件一致 '+local.matchingGroups+' 组')&&receiptText.includes('待复核 '+local.pendingGroups+' 组'));
   assert.match(receiptText,/不是完整任务或生产验收/);
   if(width===390){
    const originalMapping=await mapping.elementHandle();
    await mapping.locator('summary').focus();
    const left=await mapping.locator('.fy-table-wrap').evaluate(node=>{node.scrollLeft=100;return node.scrollLeft;});
    assert.ok(left>0,'narrow mapping fixture must exercise horizontal table reading');
    await page.evaluate(()=>{window.activeContext.state.taskState.scan.note='无关后台进度更新';window.stateListeners.forEach(fn=>fn());});
    assert.equal(await originalMapping.evaluate(node=>node.isConnected),true,'unrelated progress must retain the original requirement table');
    assert.equal(await mapping.locator('.fy-table-wrap').evaluate(node=>node.scrollLeft),left,'live refresh preserves horizontal reading position');
    assert.equal(await mapping.locator('summary').evaluate(node=>document.activeElement===node),true,'live refresh preserves keyboard focus');
   }

   await page.evaluate(()=>window.stateListeners.forEach(fn=>fn()));
   assert.equal(await mapping.evaluate(node=>node.open),true,'unchanged original mapping retains disclosure');
   await mapping.locator('summary').click();
  }
  await page.evaluate(raw=>{const invalid=structuredClone(raw);invalid.localWorkflowReceipts.productionCertified=true;window.activeContext.state.systemReadiness=invalid;window.stateListeners.forEach(fn=>fn());},requirementReceipt);
  const invalidReceipt=page.locator('[data-readiness-detail="v3-requirements"] [data-local-workflow-receipts="unverified"]');
  assert.match(await invalidReceipt.textContent(),/不能视为零缺口/);
  await page.evaluate(raw=>{window.activeContext.state.systemReadiness=raw;window.stateListeners.forEach(fn=>fn());},requirementReceipt);
  const groupDates=Array.from({length:44},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));
  const groupHistory={source:'fixture',asOf:groupDates.at(-1),stocks:[{code:'600001',bars:groupDates.map(date=>({date,open:10,close:10,high:10.1,low:9.9,volume:100000}))}]};
  const groupReport=require('../src/core/unified-strategy-project').runUnifiedStrategyProject(groupHistory).strategyComparison;
  await page.evaluate(async report=>{
   const {renderStrategyComparison}=await import('/nova/strategy-comparison-view.mjs');
   const host=document.createElement('section');host.id='fair-group-fixture';
   host.append(renderStrategyComparison(report));const old=structuredClone(report);delete old.fairComparisonGroup;host.append(renderStrategyComparison(old));document.querySelector('#mount').append(host);
  },groupReport);
  for(const width of [390,1366]){
   await page.setViewportSize({width,height:900});
   assert.equal(await page.locator('#fair-group-fixture [data-fair-comparison-group="identity-bound"]').count(),1);
   assert.equal(await page.locator('#fair-group-fixture [data-fair-comparison-group="unverified"]').count(),1);
   assert.match(await page.locator('#fair-group-fixture').innerText(),/跨报告比较仍需核验/);
  }
  await page.evaluate(()=>document.querySelector('#fair-group-fixture').remove());
  await page.evaluate(()=>window.renderRoute('settings','diagnostics','view'));
  assert.equal(await page.locator('[data-readiness-detail="v3-requirements"]').count(),0,'static requirement inventory remains private to the existing editor diagnostics');
  await page.evaluate(()=>window.renderRoute('opportunities','ranked'));
  const datedStatus=await page.locator('#mount .fy-note').filter({hasText:/系统精选 ·/}).innerText();
  assert.match(datedStatus,/系统精选 · 待核验/,'missing original scan receipt does not certify an empty selection');
  assert.doesNotMatch(datedStatus,/\d{4}[-/]?\d{2}[-/]?\d{2}|实时行情|0 只/,'an undated result cannot acquire the latest read date, a live label or a confirmed zero');
  assert.doesNotMatch(datedStatus,/2026[-/]11[-/]16/);
  await page.evaluate(()=>window.renderRoute('settings','preferences'));
  const configBefore=await page.evaluate(()=>window.calls.filter(c=>c.path==='/api/config'&&c.method==='POST').length);
  assert.equal(await page.getByRole('button',{name:'保存',exact:true}).isDisabled(),true);
  assert.equal(await page.getByRole('alertdialog').count(),0,'an untouched preference form does not propose a full stale overwrite');
  await page.locator('input[name=quiet]').check();
  await page.evaluate(()=>{window.activeContext.state.cfgSet.refreshSecs.value=30;window.activeContext.state.cfgRange.scoreGate.cur=60;window.stateListeners.forEach(fn=>fn());});
  await page.getByRole('button',{name:'保存',exact:true}).click();
  await page.getByRole('alertdialog').getByRole('button',{name:'确认保存',exact:true}).click();
  assert.deepEqual((await page.evaluate(()=>window.calls.findLast(c=>c.path==='/api/config'&&c.method==='POST'))).body,{quiet:true,expectedRevision:0},'saving one preference preserves untouched values changed by another device');
  assert.equal(await page.getByRole('button',{name:'保存',exact:true}).isDisabled(),true);
  assert.equal(await page.getByRole('alertdialog').count(),0,'a successful save advances its local baseline');
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.path==='/api/config'&&c.method==='POST').length),configBefore+1,'no duplicate config write without new edits');
  await page.evaluate(()=>window.renderRoute('inbox','all'));
  await page.getByRole('searchbox',{name:'筛选资讯'}).fill('合成');
  await page.evaluate(()=>{window.activeContext.state.goodNews.items.push({title:'合成周末新公告',publishedAt:'2026-11-15T12:00:00+08:00'});window.stateListeners.forEach(fn=>fn());});
  assert.equal(await page.getByText('合成周末新公告',{exact:true}).isVisible(),true,'weekend news refreshes independently of frozen market prices');
  assert.equal(await page.getByRole('searchbox',{name:'筛选资讯'}).inputValue(),'合成','state updates preserve the active news filter');
  // Exercise a fresh route, then prove the actual state listener reloads it
  // while clean. A previous route or a POST cannot satisfy this witness.
  await page.clock.install();
  const draftScope=await page.evaluate(()=>{window.renderRoute('assets','holdings');return window.routeReadScope;});
  await page.getByText('合成资产甲',{exact:true}).waitFor();
  const holdingsCalls=()=>page.evaluate(holdingsReadCalls,draftScope);
  const initialHoldingsReads=await holdingsCalls();
  assert.ok(initialHoldingsReads.length>0&&initialHoldingsReads.every(call=>call.outcome==='fulfilled'),'this holdings route completed its declared-view GET');
  const fireState=async()=>{
   const count=await page.evaluate(async()=>{const listeners=[...window.stateListeners];await Promise.all(listeners.map(fn=>fn()));return listeners.length;});
   assert.ok(count>0,'this route has a live state listener');
   await page.clock.runFor(1000);
  };
  await fireState();
  const cleanHoldingsReads=await holdingsCalls();
  assert.equal(cleanHoldingsReads.length,initialHoldingsReads.length+1,'the clean route actually reloads on the same state event');
  assert.ok(cleanHoldingsReads.every(call=>call.outcome==='fulfilled'),'the clean refresh completed before editing');
  await page.getByRole('button',{name:'记录持仓',exact:true}).click();
  await page.locator('form input[name=cost]').fill('123.45');
  const beforeDraftRefresh=await holdingsCalls();
  await fireState();
  assert.equal(await page.locator('form input[name=cost]').inputValue(),'123.45','background state updates do not erase a holdings draft');
  assert.deepEqual(await holdingsCalls(),beforeDraftRefresh,'dirty private forms are not silently reloaded within the controlled 1000ms observation window');
  await page.evaluate(()=>{window.setupMode=true;window.renderRoute('settings','security');});
  // An inconsistent settings snapshot must never expose a local password bootstrap.
  // The positive setup path is exercised through the owner bootstrap credential in the full browser fixture.
  await page.getByText('口令状态待核对，请重新登录。',{exact:true}).waitFor();
  assert.equal(await page.locator('form [name=password]').count(),0);
  assert.equal(await page.evaluate(()=>window.calls.some(c=>c.path==='/api/lock/setup')),false);
  await page.evaluate(()=>{window.setupMode=false;});
  const count=await page.evaluate(()=>window.calls.length);
  for(const sub of cases.assets){await page.evaluate(sub=>window.renderRoute('assets',sub,'view'),sub);await page.waitForTimeout(5);assert.match(await page.locator('#mount').innerText(),/私人工作区/);}
  assert.equal(await page.evaluate(()=>window.calls.length),count,'viewer cannot read private account endpoints');
  await page.evaluate(()=>window.renderRoute('assets','holdings'));
  await page.getByText('合成资产甲',{exact:true}).waitFor();
  await page.locator('[data-holding-code="600000"] input[type=checkbox]').check();
  await page.getByRole('button',{name:'移除所选',exact:true}).click();
  await page.locator('[data-holding-code="000001"] input[type=checkbox]').check();
  await page.getByRole('alertdialog').getByRole('button',{name:'确认执行'}).click();
  const removal=await page.evaluate(()=>window.calls.findLast(c=>c.path==='/api/holdings'&&c.body?.action==='removeMany'));
  assert.deepEqual(removal.body.codes,['600000'],'confirmation freezes the exact selected asset set');
  await page.evaluate(()=>window.renderRoute('settings','source'));
  assert.equal(await page.locator('select[name=source-file]').inputValue(),'public/nova/app.js','source editor opens the active native frontend by default');
  assert.equal(await page.getByRole('option',{name:'历史页面 · public/index.html',exact:true}).count(),1);
  await page.getByRole('button',{name:'读取文件',exact:true}).click();
  const source=page.getByRole('textbox',{name:'源文件内容'});await source.fill('const original = 2;');
  await page.getByRole('button',{name:'预览保存',exact:true}).click();await source.fill('const later = 3;');
  await page.getByRole('alertdialog').getByRole('button',{name:'确认执行'}).click();
  assert.equal((await page.evaluate(()=>window.calls.findLast(c=>c.path==='/api/source'))).body.content,'const original = 2;','source review freezes its own content');
  await page.evaluate(()=>window.renderRoute('settings','release'));
  await page.getByRole('checkbox',{name:'选择发布请求 合成请求甲'}).check();
  await page.getByRole('button',{name:'发布所选请求',exact:true}).click();
  await page.getByRole('checkbox',{name:'选择发布请求 合成请求乙'}).check();
  assert.equal(await page.getByRole('alertdialog').count(),0,'changed selection invalidates review');
  assert.equal(await page.evaluate(()=>window.calls.some(c=>c.path==='/api/release/publish')),false);
  await page.getByRole('checkbox',{name:'选择发布请求 合成请求乙'}).uncheck();
  await page.getByRole('button',{name:'发布所选请求',exact:true}).click();
  await page.getByRole('alertdialog').getByRole('button',{name:'确认执行'}).click();
  assert.deepEqual((await page.evaluate(()=>window.calls.findLast(c=>c.path==='/api/release/publish'))).body.files,['a.json'],'release review freezes its file selection');
  await page.evaluate(()=>window.renderRoute('settings','security'));
  await page.getByRole('button',{name:'生成一次性授权码',exact:true}).click();
  assert.equal(await page.locator('select[name=role]').count(),0);
  await page.getByRole('alertdialog').getByRole('button',{name:'取消',exact:true}).click();
  assert.equal(await page.getByRole('alertdialog').count(),0,'cancelling discards the device grant');
  assert.equal(await page.evaluate(()=>window.calls.some(c=>c.path==='/api/auth/code')),false);
  await page.getByRole('button',{name:'生成一次性授权码',exact:true}).click();
  await page.getByRole('alertdialog').getByRole('button',{name:'确认执行'}).click();
  assert.deepEqual(await page.evaluate(()=>window.calls.filter(c=>c.path==='/api/auth/code').map(c=>c.body)),
   [{role:'edit',confirm:true}],'only the confirmed owner can authorize another device');
  await page.evaluate(()=>window.renderRoute('assets','authority'));
  await page.locator('input[name=maxPositionPct]').fill('50');
  await page.getByRole('button',{name:'预览风险配置',exact:true}).click();
  await page.getByRole('alertdialog').waitFor();
  await page.locator('select[name=accountId]').selectOption('pre');
  await page.getByRole('alertdialog').getByRole('button',{name:'确认执行'}).click();
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.path==='/api/research/order-account'&&c.body.action==='configure').length),0,'account change invalidates the reviewed authority plan');
  // A partial form must preserve an undisplayed limit from the existing account.
  await page.evaluate(()=>{window.accountPolicyFixture={maxPositionPct:40,maxSectorPct:20};window.renderRoute('assets','authority');});
  await page.locator('input[name=maxPositionPct]').fill('45');
  await page.getByRole('button',{name:'预览风险配置',exact:true}).click();
  await page.getByRole('alertdialog').getByRole('button',{name:'确认执行'}).click();
  const patch=await page.evaluate(()=>window.calls.findLast(c=>c.path==='/api/research/order-account'&&c.body.action==='configure').body.configuration);
  assert.equal(patch.riskPolicy.maxSectorPct,20);
  assert.equal(patch.riskPolicy.maxPositionPct,45);
  await page.evaluate(()=>window.renderRoute('assets','authority'));
  await page.getByRole('button',{name:'读取账户',exact:true}).click();
  await page.locator('input[name=maxPositionPct]').fill('47');
  await page.evaluate(()=>{window.accountPolicyFixture.maxPositionPct=30;});
  await page.getByRole('button',{name:'预览风险配置',exact:true}).click();
  await page.getByText('该风险边界已在其他设备变更，请重新读取账户后核对。',{exact:true}).waitFor();
  assert.equal(await page.getByRole('alertdialog').count(),0);
  for(const width of [320,390]){
   await page.setViewportSize({width,height:900});
   for(const [view,subs]of Object.entries(cases))for(const sub of subs){
    await page.evaluate(([view,sub])=>window.renderRoute(view,sub),[view,sub]);await page.waitForTimeout(15);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+' '+view+'/'+sub+' page overflow');
   }
  }
  await page.evaluate(()=>{window.orderAccountEvents=[
   {symbol:'600000',side:'buy',quantity:100,price:10,fee:5,tradeDate:'2026-11-16',timestamp:Date.parse('2026-11-16T10:00:00+08:00'),quoteAt:Date.parse('2026-11-16T09:59:59+08:00')},
   {symbol:'600001',side:'buy',quantity:100,price:10,fee:5,tradeDate:'2026-11-16'},
   {symbol:'600002',side:'buy',quantity:100,price:10,fee:5}
  ];});
  for(const width of [1366,390]){
   await page.setViewportSize({width,height:900});
   await page.evaluate(()=>window.renderRoute('assets','authority'));
   await page.getByRole('button',{name:'读取账户',exact:true}).click();
   const events=page.locator('table').filter({has:page.getByRole('columnheader',{name:'成交时间',exact:true})});
   await events.locator('tbody tr').nth(2).waitFor();
   assert.deepEqual(await events.locator('tbody tr td:nth-child(2)').allTextContents(),
    ['2026/11/16 10:00:00','2026-11-16','—'],'actual executions, historical date-only rows and unknown times keep their own precision');
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('FAYO operations: 19 native views, 6 live state projections, changed-only preference writes, retired viewer denied, navigation zero-writes, 4 frozen confirmation plans, authority context invalidation, settings bootstrap denied, weekend news refresh, dirty-form retention, and 38 narrow-screen route layouts passed.');
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
