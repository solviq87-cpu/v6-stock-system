'use strict';
// Two native clients on an isolated backend. Only the quote/news transports,
// clock and inputs are fixtures. The monitor, journal, permissions, queue,
// stream and public clients are the real application paths.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');

const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
const trigger=`
const testFile=path.join(__dirname,'discovery-request');
const testTimer=setInterval(async()=>{
 if(!fs.existsSync(testFile))return;
 clearInterval(testTimer);
 const code='600321',base={code,name:'隔离验收股票',preClose:10,priceBasis:'unadjusted',price:10.5,pct:5,speed:1,turnover:5,volume:500000,
  amount:5e8,floatCap:5e9,mktcap:8e9,mainInflow:3e7,mainPct:6,quoteSource:'eastmoney',
  fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',
  quoteMode:'public-live-unverified',canNotify:true,canTrade:true,tradeDate:'2026-12-02'};
 const setQuotes=()=>{
  const at=(quoteAt,receivedAt)=>({...base,quoteAt,receivedAt,fundsSourceTimestamp:quoteAt,fundsRetrievedAt:receivedAt});
  const t=Date.now();S.stocks=[at(t-1000,t)];S.stocksAt=t;
  em.fetchBatchSnapshot=async (codes,{dispatches}={})=>{
   if(!codes.includes(code))return [];
   // Mirror the provider's per-row request clock, independent of nomination.
   const dispatched=Date.now();
   const quote={...at(dispatched-250,Date.now()),price:11,pct:10};
   dispatches?.set(quote,dispatched);
   return [quote];
  };
 };
 S.candidatePool=[];setQuotes();
 const requiredCoverage=reviewRecommendationNews(S.stocks[0]);
 await tick();
 const technicalSignalsWithoutCoverage=S.signals.length;
 const buffered=[...INTRADAY.buf.values()].flatMap(entry=>entry.rows);
 const queueState={bufferedCount:buffered.length,signalId:buffered[0]?.signalId||null,
  quoteAt:buffered[0]?.quoteAt||null,timerActive:!!INTRADAY.timer,dueAt:INTRADAY.timerDueAt,capturedAt:Date.now()};
 fetchNewsPage=async()=>({data:{fastNewsList:[]}});
 await refreshNews();setQuotes();await tick();
 const afterRefreshSignals=S.signals.length;
 const previousBad=S.news.badAll;
 S.news.badAll=[{id:'isolated-unbound-negative',codes:[code]}];
 const technicalRisk=reviewRecommendationNews({...S.stocks[0],newsCoverageRequired:false});
 S.news.badAll=previousBad;
 fs.writeFileSync(path.join(__dirname,'discovery-result'),JSON.stringify({queueState,technicalSignalsWithoutCoverage,afterRefreshSignals,
  requiredCoverageRejected:requiredCoverage.canRecommend===false,requiredCoverageReason:requiredCoverage.reason,
  knownRiskRejected:technicalRisk.canRecommend===false,monitored:monitorCodes.includes(code),freshNews:S.news.riskSnapshot.status}));
},100);
`;

function instrument({token,offset}){
 localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');
 Object.defineProperty(Navigator.prototype,'onLine',{get:()=>true});
 const Clock=Date;
 window.Date=class extends Clock{
  constructor(...args){super(...(args.length?args:[Clock.now()+offset]));}
  static now(){return Clock.now()+offset;}
 };
 const transport=window.fetch;
 window.discoveryStream={connected:false,signalAt:null};
 window.fetch=async(...args)=>{
  const response=await transport(...args);
  if(new URL(args[0],location.href).pathname==='/api/stream'&&response.ok){
   const reader=response.clone().body.getReader();
   (async()=>{
    const decoder=new TextDecoder();let tail='';
    for(;;){
     const {value,done}=await reader.read();if(done)return;
     tail=(tail+decoder.decode(value,{stream:true})).slice(-16384);
     if(tail.includes('\n'))window.discoveryStream.connected=true;
     const frames=tail.split('\n\n');tail=frames.pop();
     for(const frame of frames){
      if(!frame.startsWith('event: signal\n'))continue;
      const dataLine=frame.split('\n').find(line=>line.startsWith('data: '));
      const item=dataLine&&JSON.parse(dataLine.slice(6)).items?.find(row=>row.code==='600321'&&row.event);
      if(item){window.discoveryStream={connected:true,signalAt:Date.now(),event:item.event};return;}
     }
    }
   })().catch(()=>{});
  }
  return response;
 };
}
(async()=>{
 const offset=Date.parse('2026-12-02T10:30:00+08:00')-Date.now();
 const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
 assert.equal(source.split(anchor).length,2);
 const f=await createFixture({count:1,clockOffsetMs:offset,serverSource:source.replace(anchor,anchor+trigger)});
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  const origin='http://127.0.0.1:'+f.port,clients=[];
  const oldAt=Date.parse('2026-11-30T10:32:00+08:00');
  const archive=require('../src/server/opportunity-radar').createOpportunityRadar({
   root:path.join(f.tmp,'data','signal-evidence'),clock:()=>oldAt,canWrite:()=>true
  });
  const q={code:'600322',name:'历史隔离样本',price:9.8,quoteAt:oldAt-200,receivedAt:oldAt,quoteSource:'tencent',canTrade:true,canNotify:true};
  archive.observe({signals:[{...q,ts:oldAt,signalId:'c'.repeat(64),type:'趋势票',publicMarketDiscovery:true,
   evidenceArchiveStatus:'archived',qualityEvidence:{canNotify:true},logic:'隔离冻结条件'}],quotes:[q]});

  const frozenArchive=archive.view({day:'2026-11-30',quotes:[q]}).items[0];
  for(const [width,route] of [[1440,'/nova/index.html#/pulse/overview'],[390,'/nova/index.html#/opportunities/intraday']]){
   const context=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block'});
   await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   await context.addInitScript(instrument,{token:f.token,offset});
   const page=await context.newPage();await page.goto(origin+route);
   const panel=page.getByRole('region',{name:'盘中新机会',exact:true});
   await panel.getByText(/暂未取得/).waitFor();
   await page.waitForFunction(()=>window.discoveryStream.connected);
   clients.push({page,panel,width,route});
  }
  fs.writeFileSync(path.join(f.tmp,'discovery-request'),'1');
  const receipts=await Promise.all(clients.map(async({page,panel,width,route})=>{
   const stock=panel.getByRole('button',{name:'隔离验收股票 600321',exact:true});
   await stock.waitFor();const visibleAt=Date.now()+offset;
   const {items}=(await f.request('/api/state')).body.intradayDiscoveries;
   assert.equal(items.length,1);const item=items[0];
   assert.equal(item.code,'600321');assert.equal(item.price,11);assert.equal(await stock.count(),1);
   assert.match(await panel.innerText(),/原始触发记录/);
   await page.waitForFunction(id=>window.discoveryStream.event?.id===id,item.signalId);
   const {signalAt:signalFrameAt,event}=await page.evaluate(()=>window.discoveryStream);
   assert.equal(event.subject,item.code);assert.equal(event.data.quoteAt,item.quoteAt);
   assert.equal(event.data.receivedAt,item.receivedAt);assert.equal(Date.parse(event.time),item.discoveredAt);
   assert.ok(signalFrameAt>=item.discoveredAt);
   return {width,route,visibleAt,delayFromOriginalMs:visibleAt-item.quoteAt,signalFrameAt,event,
    code:item.code,signalId:item.signalId,quoteAt:item.quoteAt,receivedAt:item.receivedAt,discoveredAt:item.discoveredAt};
  }));
  // The full radar shares its archive with the home preview on both clients.
  for(const {page,width} of clients){
   await page.goto(origin+'/nova/index.html'+'#/opportunities/intraday');
   const radar=page.getByRole('region',{name:'盘中新机会',exact:true});
   await radar.getByText('机会热力图',{exact:true}).click();
   await radar.getByLabel('机会分组').selectOption('stage');
   const tile=radar.locator('.fy-discovery-map button').first();await tile.click();
   await radar.getByRole('button',{name:'600321 · 隔离验收股票'}).waitFor();
   const record=radar.locator('[data-radar-code="600321"]');
   await record.getByText('依据、条件与跟踪历史',{exact:true}).click();
   await record.locator('summary').filter({hasText:'原规则条件'}).click();
   assert.match(await record.innerText(),/累计成交额至少 3 亿元 · 成立/);
   assert.match(await record.innerText(),/成交可行性未知/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(process.env.FAYO_DISCOVERY_QA_DIR)await radar.screenshot({path:path.join(process.env.FAYO_DISCOVERY_QA_DIR,'radar-'+width+'.png')});
   await radar.getByLabel('雷达历史日期').fill('2026-12-01');
   await radar.getByRole('button',{name:'查询历史机会'}).click();
   // Empty historical day has no scan receipt: status not-yet-observed, and
   // both the map and the list now render that status wording (batch-40 #6).
   await radar.getByText('暂未取得可归档的研究机会，请结合扫描覆盖和数据状态查看。',{exact:true}).first().waitFor();
   assert.equal(await radar.locator('.fy-discovery-map button').count(),0);
   assert.equal(await record.count(),0);
   await radar.getByRole('button',{name:'返回当日机会'}).click();
   await tile.waitFor();await record.waitFor();
   // Release a genuine, authorized history response after returning to live.
   let release,received;
   const hold=new Promise(resolve=>{release=resolve;}),seen=new Promise(resolve=>{received=resolve;});
   const url='**/api/opportunity-radar/receiver?day=2026-11-30';
   await page.route(url,async route=>{
    const response=await route.fetch();received();await hold;await route.fulfill({response});
   });
   await radar.getByLabel('雷达历史日期').fill('2026-11-30');
   await radar.getByRole('button',{name:'查询历史机会'}).click();await seen;
   await radar.getByRole('button',{name:'返回当日机会'}).click();
   const delivered=page.waitForResponse(r=>r.url().endsWith('receiver?day=2026-11-30'));
   release();await (await delivered).finished();
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   assert.equal(await record.count(),1);
   await page.unroute(url);
   await radar.getByLabel('雷达历史日期').fill('2026-11-30');
   await radar.getByRole('button',{name:'查询历史机会'}).click();
   await radar.getByRole('button',{name:'历史隔离样本 600322',exact:true}).click();
   const drawer=page.getByRole('dialog',{name:'股票研究面板'});
   await drawer.getByText(/历史价格.原记录展示/).waitFor();
   await page.getByRole('button',{name:'关闭股票研究面板'}).click();
   await radar.getByRole('button',{name:'返回当日机会'}).click();
   await record.waitFor();
   const linked=new URL(origin+'/nova/index.html'+'#/opportunities/intraday');
   linked.search=new URLSearchParams({symbol:'600322',day:'2026-11-30',signal:frozenArchive.stateEvidenceId});
   await page.goto(linked.href);await radar.getByRole('button',{name:'读取通知引用的冻结依据'}).click();
   await radar.getByText(/original-candidate-observation/).last().waitFor();
   assert.ok((await radar.innerText()).includes(frozenArchive.stateEvidenceId));
   linked.searchParams.set('signal','d'.repeat(64));await page.goto(linked.href);
   await radar.getByText('当前日期与权限下未找到通知所引用的机会。',{exact:true}).waitFor();
   assert.equal(await radar.locator('[data-radar-code]').count(),0);
  }
  const result=JSON.parse(fs.readFileSync(path.join(f.tmp,'discovery-result'),'utf8'));
  const {queueState,...signalResult}=result;
  assert.deepEqual(signalResult,{technicalSignalsWithoutCoverage:1,afterRefreshSignals:1,
   requiredCoverageRejected:true,requiredCoverageReason:'NEWS_SNAPSHOT_UNAVAILABLE_OR_STALE',knownRiskRejected:true,
   monitored:true,freshNews:'available'});
  assert.equal(queueState.bufferedCount,1,'the actual original buffer captured one signal');
  assert.equal(queueState.signalId,receipts[0].signalId,'buffer and native receiver use the same original event');
  assert.equal(queueState.timerActive,true);
  assert.ok(Number.isSafeInteger(queueState.quoteAt)&&Number.isSafeInteger(queueState.dueAt));
  assert.ok(queueState.dueAt>=queueState.capturedAt);
  assert.ok(queueState.dueAt<=queueState.quoteAt+require('../src/core/quote-observation-view').QUOTE_NOTIFY_MAX_AGE_MS-2000,
    'actual scheduled dispatch respects the original quote window');
  assert.equal(receipts[0].signalId,receipts[1].signalId);
  const output={scope:'synthetic isolated session; local loopback only',...result,receipts,queued:true,gatewayAcceptedAt:null};
  const json=JSON.stringify(output,null,2)+'\n';
  if(process.env.FAYO_DISCOVERY_REPORT)fs.writeFileSync(process.env.FAYO_DISCOVERY_REPORT,json);
  process.stdout.write(json);
 }finally{await browser?.close();await f.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
