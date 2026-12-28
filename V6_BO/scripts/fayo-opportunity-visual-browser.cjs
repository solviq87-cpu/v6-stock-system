'use strict';
// Controlled quote publications exercise both native routes and the original
// journal. The synthetic names stay visible on every engineering screenshot.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{createFixture}=require('../tests/helpers/v6-studio-fixture');
const {checkSignalFieldGroups}=require('../tests/helpers/signal-field-groups-browser-check.cjs');
// Compare the real rendered foreground with the most frequent backdrop pixel
// inside its visible label. This covers opaque, translucent and gradient cards.
async function textProbe(locator,name) {
 const encoded=(await locator.screenshot({animations:'disabled',timeout:8000})).toString('base64');
 const metric=await locator.evaluate(async (node,encoded)=>{
  const pic=new Image();pic.src='data:image/png;base64,'+encoded;await pic.decode();
  const canvas=document.createElement('canvas');canvas.width=pic.width;canvas.height=pic.height;
  const ctx=canvas.getContext('2d');ctx.drawImage(pic,0,0);
  const pixels=ctx.getImageData(0,0,pic.width,pic.height).data,counts=new Map();
  for(let i=0;i<pixels.length;i+=4){
   const color=(pixels[i]<<16)|(pixels[i+1]<<8)|pixels[i+2];
   counts.set(color,(counts.get(color)||0)+1);
  }
  let backdrop=0,count=0;
  for(const [color,n] of counts)if(n>count){backdrop=color;count=n;}
  const style=getComputedStyle(node);
  const foreground=(node instanceof SVGTextElement?style.fill:style.color).match(/[0-9.]+/g).slice(0,3).map(Number);
  const background=[backdrop>>16,(backdrop>>8)&255,backdrop&255];
  function luminance(rgb) {
   const channels=rgb.map(channel=>{const c=channel/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
   return .2126*channels[0]+.7152*channels[1]+.0722*channels[2];
  }
  const a=luminance(background),b=luminance(foreground);
  return {background,foreground,fontSize:parseFloat(style.fontSize),contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
 },encoded);
 assert.ok(metric.fontSize>=11,name+' font '+metric.fontSize);
 assert.ok(metric.contrast>=4.5,name+' text contrast '+JSON.stringify(metric));
 return {name,...metric,contrast:Number(metric.contrast.toFixed(2))};
}
async function run(){
 const out=process.env.V6_UI_QA_DIR,temp=fs.mkdtempSync(path.join(os.tmpdir(),'visual-native-'));
 const clock=path.join(temp,'clock'),input=path.join(temp,'quotes');
 let now=Date.parse('2026-12-02T10:20:00+08:00');
 const names=['合成行业甲','合成行业乙','合成行业丙','合成行业丁'];
 function batch(n){
  fs.writeFileSync(clock,String(now));
  const rows=Array.from({length:100},(_,i)=>{
   const rising=i<9,pct=rising?3+(i%3)*.3+n*.2:((i%4)-1.5)*(1+n*.2);
   return {code:String(600000+i),name:'合成验证'+i,sector:names[i%4],price:10*(1+pct/100),pct,speed:rising?2:0,amount:3e8,turnover:4,floatCap:1e10,volume:300000,quoteAt:now-100,receivedAt:now-20,quoteSource:'eastmoney',quoteMode:'live',canNotify:true,canTrade:true};
  });
  fs.writeFileSync(input,JSON.stringify(rows));
 }
 batch(0);
 const src=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8'),anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 const load='()=>{const quotes=JSON.parse(fs.readFileSync('+JSON.stringify(input)+'));const n=Math.round((quotes[0].pct-3)*5);S.candidatePool=quotes.slice(0,9).map(q=>({...q,conditionEvidence:[{id:"fixture-pct",value:q.pct,threshold:2,operator:">=",updatedAt:q.quoteAt,source:q.quoteSource}],bazi:{version:"browser-fixture",total:65+n,scoreCap:100,scoreWeights:{trend:.4,fund:.2,position:.2,support:.2}},baziDims:{trend:50+n*5,fund:70-n*4,position:60+n,support:70-n}}));return quotes;}';
 let fixture,browser;
 const results=[];
 async function capture(element,file){
  for(let attempt=0;;attempt++){try{await element.page().locator('.fy-toast:visible').waitFor({state:'hidden',timeout:10000});await element.scrollIntoViewIfNeeded();await element.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await element.screenshot({path:path.join(out,file),animations:'disabled',timeout:3000});return;}catch(error){if(attempt===2||!/not attached|not stable|Timeout/i.test(error.message))throw error;}}
 }
 try{
  const trigger=path.join(temp,'publish'),receipt=path.join(temp,'receipt');
  const candleRows=Array.from({length:65},(_,i)=>({date:new Date(Date.UTC(2026,11,2)-(64-i)*86400000).toISOString().slice(0,10),open:10+i/100,high:10.22+i/100,low:9.8+i/100,close:10.1+i/100,volume:125000+i*560})).filter(b=>![0,6].includes(new Date(b.date).getUTCDay()));
  const replay='const fixtureCandles='+JSON.stringify(candleRows)+';const readVisualFixture='+load+';const publishVisualFixture=()=>{klineSet("600000",{receivedAt:Date.now(),source:"tencent",rows:fixtureCandles});const rows=readVisualFixture();if(!setAllStocks(rows))throw Error("fixture publication failed");observeOpportunityRadar(Date.now(),rows);};setImmediate(publishVisualFixture);fs.watchFile('+JSON.stringify(trigger)+',{interval:30},()=>{if(!fs.existsSync('+JSON.stringify(trigger)+'))return;publishVisualFixture();fs.writeFileSync('+JSON.stringify(receipt)+',String(Date.now()));});';
  fixture=await createFixture({count:100,clockFile:clock,serverSource:src.replace(anchor,anchor+replay)});
  const workflow=require('../src/core/evolution-workflow'),groupRoot=path.join(fixture.tmp,'data','research-workspace');
  const setGroup=(symbols,revision)=>workflow.saveEvolutionPreferences(groupRoot,{requestId:'visual-group-'+revision,expectedRevision:revision,
   value:{...workflow.defaultEvolutionPreferences(),groups:[{id:'qa-focus',name:'合成自选分组',symbols}]}},{now});
  setGroup(['600000'],0);
  const groupView=await fixture.request('/api/opportunity-radar?view=watch-groups');assert.deepEqual(groupView.body.groups,[{id:'qa-focus',name:'合成自选分组'}]);
  const privateView=await fixture.request('/api/opportunity-radar?view=watch-groups','GET',null,fixture.viewerToken);assert.equal(privateView.body.groups,undefined);
  const saved=await fixture.request('/api/opportunity-radar','POST',{action:'watch-save',revision:0,watch:{name:'合成分组价位',scope:'group',target:'qa-focus',
   metric:'price',op:'>=',value:1,unit:'元',band:0,seconds:0,end:now+3600000,rearm:true}});assert.equal(saved.body.ok,true);
  for(let n=1;n<=3;n++){
   if(n===2)setGroup(['600001'],1);
   now+=91000;batch(n);fs.writeFileSync(trigger,String(n));
   for(let i=0;i<120&&(!fs.existsSync(receipt)||fs.readFileSync(receipt,'utf8')!==String(now));i++)await new Promise(resolve=>setTimeout(resolve,50));
   assert.equal(fs.readFileSync(receipt,'utf8'),String(now));
  }
  const currentWatch=(await fixture.request('/api/opportunity-radar')).body.result.watches[0];
  assert.deepEqual(currentWatch.log.map(e=>[e.code,e.kind]),[['600000','entered'],['600000','removed'],['600001','entered']]);
  const archive=(await fixture.request('/api/opportunity-radar?view=research')).body.result;
  assert.ok(archive.rows.length>=4);assert.ok(archive.frames.length>=3);
  const news=require('../src/core/news-evidence-journal');
  const newsAt=archive.frames.at(-1).at;
  news.appendBatch(path.join(fixture.tmp,'data','news-evidence'),[{schemaVersion:1,source:'eastmoney-fast-news',eventId:'visual-hotspot-fixture',sourceRevisionId:'v1',kind:'original',supersedes:null,url:'https://example.com/fixture',title:names[1]+'·隔离消息',body:'合成公告，仅供隔离浏览器验证。',bodyScope:'provider-summary',securities:[],publishedAt:newsAt-3000,receivedAt:newsAt-2000,revisedAt:null}],{now:newsAt-1000});
  const stock=archive.rows.find(r=>r.code==='600000');assert.ok(stock.scores.length>=2);assert.ok(stock.events[0].evidence?.signalId);
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
  const measureThemes=process.env.FAYO_QA_THEMES==='1';
  for(const colorScheme of measureThemes?['light','dark']:['light'])for(const width of [1440,390]){
   const probes=[];let focus=null;const fileTag=(colorScheme==='dark'?'dark-':'')+width;
   const origin='http://127.0.0.1:'+fixture.port,ctx=await browser.newContext({viewport:{width,height:900},colorScheme,serviceWorkers:'block'});
   await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   await ctx.addInitScript(({token,now})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');const D=Date;globalThis.Date=class extends D{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};},{token:fixture.token,now});
   const page=await ctx.newPage();page.setDefaultTimeout(12000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+'/nova/index.html');
   const shell=page.locator('.fy-product-shell');
   if(measureThemes){
    assert.equal(await shell.evaluate(el=>getComputedStyle(el).colorScheme),colorScheme);
    probes.push(await textProbe(page.locator('.fy-opportunity-radar h2').first(),'home radar heading'));
    probes.push(await textProbe(page.locator('.fy-opportunity-radar>.fy-muted').first(),'radar source counts'));
    if(width===390)probes.push(await textProbe(page.locator('.fy-dock button[aria-current=page]').first(),'current mobile destination'));
    else probes.push(await textProbe(page.locator('.fy-product-nav a[aria-current=page]').first(),'current desktop destination'));
    if(out)await page.locator('.fy-opportunity-radar').first().screenshot({path:path.join(out,'radar-theme-'+fileTag+'.png')});
   }
   // R22: exercise the actual editor cohort page against the original
   // local HTTP worker. Synthetic fixture only; no supplier or delivery.
   const cohortRequests=[];
   const isCohort=url=>{const u=new URL(url);return u.pathname==='/api/opportunity-radar'&&u.searchParams.get('view')==='strategy-cohort';};
   page.on('request',req=>{if(isCohort(req.url()))cohortRequests.push({method:req.method(),url:req.url()});});
   await page.getByRole('button',{name:'查看全部盘中记录',exact:true}).click();
   const cohort=page.locator('[data-radar-receipt-panel] details').filter({has:page.getByText('每日战绩、跨日策略与历史表现观察',{exact:true})}).last();
   await cohort.locator('summary').click();
   const cohortSubmit=cohort.locator('button[type="submit"]:enabled');
   await cohortSubmit.waitFor();
   const cohortDay='2026-12-02',cohortCode='600000',cohortHeader=/600000 · 2026-12-02 至 2026-12-02 · 截至/;
   const cohortFrom=cohort.getByLabel('跨日战绩开始日期',{exact:true}),cohortTo=cohort.getByLabel('跨日战绩结束日期',{exact:true}),cohortSymbol=cohort.getByLabel('跨日战绩股票代码',{exact:true});
   await cohortFrom.fill(cohortDay);await cohortTo.fill(cohortDay);await cohortSymbol.fill(cohortCode);
   assert.equal(cohortRequests.length,0,'opening and editing the original panel must not read private archives automatically');
   const cohortReply=page.waitForResponse(r=>isCohort(r.url())&&r.request().method()==='GET');
   await cohortSubmit.click();
   const cohortResponse=await cohortReply,cohortBody=await cohortResponse.json();
   assert.equal(cohortResponse.status(),200);
   assert.equal(cohortBody.ok,true,JSON.stringify(cohortBody));
   assert.equal(cohortBody.result.scope,'editor-public-radar-strategy-cohort-v1');
   assert.equal(cohortBody.result.fromDay,cohortDay);assert.equal(cohortBody.result.day,cohortDay);assert.equal(cohortBody.result.code,cohortCode);
   assert.equal(cohortBody.result.canTrade,false);assert.equal(cohortBody.result.performanceCertified,false);
   assert.equal(cohortBody.result.status,'available');
   const cohortCounts=cohortBody.result.counts;
   assert.ok(cohortCounts.samples>0,'the original publication must produce a nonempty archived cohort');
   assert.equal(cohortBody.result.daily.length,1,'the requested discovery day must have a receipt');
   const cohortDaily=cohortBody.result.daily[0];
   assert.equal(cohortDaily.day,cohortDay);assert.equal(cohortDaily.samples,cohortCounts.samples);
   // This existing quote fixture deliberately has no unadjusted price basis.
   // Reading its real archive must keep unknown outcomes, never invent zero returns.
   for(const stats of [cohortCounts,cohortDaily]){
    assert.equal(stats.observed,0);assert.equal(stats.unknown,stats.samples);
    assert.equal(stats.averagePriceChangePct,null);assert.equal(stats.positiveRatePct,null);
   }
   assert.equal(cohortBody.result.strategies.length,0,'unknown original anchors must not produce a ranking');
   await cohort.getByText(cohortHeader).waitFor();
   const cohortSummary=await cohort.getByText(/^原根描述统计：/).textContent();
   assert.match(cohortSummary,new RegExp('未知 '+cohortCounts.samples+' ·'));
   assert.deepEqual(cohortCounts.unknownByReason,{'original-anchor-unknown':cohortCounts.samples});
   assert.ok(cohortSummary.endsWith('平均价格变化 — · 正向比例 未知 · 未判定原因 首次确认原价缺证 '+cohortCounts.samples));
   await cohort.getByText('每日信号战绩（按原发现日期归集）',{exact:true}).waitFor();
   await cohort.getByText('历史表现观察排序（同一原供应商、策略版本分列）',{exact:true}).waitFor();
   assert.equal(cohortRequests.length,1);
   const readURL=new URL(cohortRequests[0].url);
   assert.equal(cohortRequests[0].method,'GET');assert.equal(readURL.searchParams.get('fromDay'),cohortDay);assert.equal(readURL.searchParams.get('day'),cohortDay);assert.equal(readURL.searchParams.get('code'),cohortCode);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'cohort panel causes horizontal overflow');
   if(out)await capture(cohort,'fixture-radar-cohort-'+fileTag+'.png');
   await cohortSymbol.fill('600001');
   await cohort.getByText('按日期与可选股票代码查询原跨日战绩；未发起请求。',{exact:true}).waitFor();
   assert.equal(await cohort.getByText(cohortHeader).count(),0,'changed scope must clear the previous receipt');
   await cohortTo.fill('2026-12-01');await cohortSubmit.click();
   await cohort.getByText('请选择不超过31个自然日的有效范围；股票代码须为6位或留空。',{exact:true}).waitFor();
   assert.equal(cohortRequests.length,1,'invalid reversed date range must not send an HTTP request');
   await cohort.locator('summary').click();
   const viewURL='/api/opportunity-radar?view=strategy-cohort&fromDay='+cohortDay+'&day='+cohortDay+'&code='+cohortCode;
   const viewDenied=await fixture.request(viewURL,'GET',null,fixture.viewerToken);
   assert.equal(viewDenied.body.ok,false);assert.equal(viewDenied.body.result,undefined);
   const viewerContext=await browser.newContext({viewport:{width,height:900},colorScheme,serviceWorkers:'block'});
   try{
    await viewerContext.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await viewerContext.addInitScript(({token,now})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','view');const D=Date;globalThis.Date=class extends D{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};},{token:fixture.viewerToken,now});
    const viewerPage=await viewerContext.newPage(),viewerRequests=[];
    viewerPage.on('request',req=>{if(isCohort(req.url()))viewerRequests.push(req.url());});
    await viewerPage.goto(origin+'/nova/index.html'+'#/opportunities/intraday');
    const viewerRadar=viewerPage.locator('.fy-opportunity-radar [data-radar-receipt-panel]').last();
    await viewerPage.locator('.fy-gate input[name=password]').waitFor();
    assert.equal(await viewerRadar.count(),0);
    assert.equal(await viewerRadar.getByText('每日战绩、跨日策略与历史表现观察',{exact:true}).isVisible(),false,'viewer must not see editor cohort panel');
    assert.equal(viewerRequests.length,0,'viewer must not query the private research worker');
   }finally{await viewerContext.close();}
   const watches=page.locator('details').filter({has:page.getByText('全池条件提醒',{exact:true})}).last();
   await watches.locator('summary').first().click();await watches.getByText(/合成分组价位/).waitFor();
   await watches.getByText(/600000 · 移出股票池/).waitFor();await watches.locator('summary').first().click();
   const panel=page.getByText('市场机会热力图与板块轮动',{exact:true}).locator('..');
   await page.getByText('机会热力图',{exact:true}).click();
   await page.getByLabel('机会分组',{exact:true}).selectOption('risk');
   await panel.locator('summary').first().click();
   const cell=panel.getByRole('button',{name:/合成行业甲 \d+只/});
   await cell.click();await panel.getByLabel('热力图着色').selectOption('pct');
   const heat=panel.getByRole('group',{name:'按机会股票数分区的热力图'});
   const rotation=panel.getByRole('img',{name:'板块相对涨幅和变化轨迹'});
   await panel.getByLabel('轮动板块').selectOption(names[1]);await rotation.locator('circle').first().focus();
   const catalystReply=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/research/news-evidence');
   await panel.getByRole('button',{name:'核对板块消息线索',exact:true}).click();
   const catalystResponse=await catalystReply;assert.equal(catalystResponse.status(),200);
   assert.equal(new URL(catalystResponse.url()).searchParams.get('asOf'),String(newsAt));
   await panel.getByText(names[1]+'·隔离消息',{exact:true}).waitFor();
   await panel.getByText(/消息与行情因果未知/).waitFor();
   await panel.getByLabel('轮动板块').selectOption(names[0]);
   assert.equal(await panel.getByText(names[1]+'·隔离消息',{exact:true}).count(),0);
   await panel.getByLabel('轮动板块').selectOption(names[1]);
   if(measureThemes){
    probes.push(await textProbe(panel.getByLabel('热力图着色'),'heat map control'));
    probes.push(await textProbe(rotation.locator('text').first(),'rotation quadrant label'));
    probes.push(await textProbe(panel.getByRole('button',{name:'合成验证0 600000'}),'sector stock member'));
    const axis=rotation.locator('circle').first();
    await page.keyboard.press('Tab');await axis.focus();
    focus=await axis.evaluate(el=>({visible:el.matches(':focus-visible'),width:parseFloat(getComputedStyle(el).outlineWidth),color:getComputedStyle(el).outlineColor}));
    assert.ok(focus.visible&&focus.width>=2,'keyboard focus ring '+JSON.stringify(focus));
    const backdrop=probes.find(p=>p.name==='rotation quadrant label').background;
    const ring=focus.color.match(/[0-9.]+/g).slice(0,3).map(Number);
    const levels=[backdrop,ring].map(rgb=>rgb.reduce((sum,c,i)=>{
     const v=c/255;return sum+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    },0)).sort((a,b)=>a-b);
    focus.contrast=Number(((levels[1]+.05)/(levels[0]+.05)).toFixed(2));
    assert.ok(focus.contrast>=3,'keyboard outline contrast '+JSON.stringify(focus));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'radar page overflows');
   }
   if(out){await capture(heat,'fixture-heat-'+fileTag+'.png');await capture(rotation.locator('..'),'fixture-rotation-'+fileTag+'.png');}
   await panel.getByRole('button',{name:'上个归档时点'}).click();await panel.getByRole('button',{name:/合成行业甲 \d+只/}).waitFor();
   await panel.getByRole('button',{name:'合成验证0 600000'}).click();await panel.getByText('合成验证0 · 当时可知的条件').waitFor();
   assert.equal(await page.getByRole('dialog',{name:'股票研究面板'}).count(),0);
   await panel.getByRole('button',{name:'返回最新归档'}).click();await panel.getByRole('button',{name:'合成验证0 600000'}).click();
   const drawer=page.getByRole('dialog',{name:'股票研究面板'});await drawer.getByText(/^[1-9][0-9]* 根 · 原始日线$/).waitFor().catch(async e=>{throw Error(e.message+' '+(await page.locator('body').innerText()).slice(-1800)+' '+fixture.logs().slice(-1200)+' page errors '+JSON.stringify(errors)+' kline '+JSON.stringify((await fixture.request('/api/kline?code=600000&n=4')).body).slice(0,600));});await drawer.getByRole('button',{name:'图层与归因'}).click();
   await drawer.getByLabel(/[1-9][0-9]* 根原始日K，[1-9][0-9]* 个归档标记/).waitFor();
   const plot=drawer.locator('.fy-archive-price-plot').first();
   await plot.evaluate(n=>n.scrollIntoView({block:'center'}));
   const box=await plot.boundingBox(), proof=drawer.getByRole('button',{name:'读取原始证据'});
   // Click actual candles across the trailing plot. The provider chooses the
   // exact bar spacing for each viewport, so no chart internals are mocked.
   for(let x=box.width-55;x>box.width*.36&&!await proof.isVisible();x-=2)await page.mouse.click(box.x+x,box.y+box.height*.45);
   assert.ok(await proof.isVisible(),'clicking the marked day opens its archived evidence');
   await drawer.getByRole('button',{name:/首次发现/}).first().click();
   await drawer.getByRole('button',{name:'读取原始证据'}).click();await drawer.getByText(/"recordKind": "observation"/).waitFor();
   const observedWindow=drawer.getByRole('region',{name:'按原候选身份的观测窗口'});
   await observedWindow.getByText(/仅离散报价点，点间路径未留存/).waitFor();
   const originalWindow=observedWindow.locator('details').first();await originalWindow.locator('summary').click();
   await originalWindow.getByText(/实际知悉/).waitFor();assert.match(await originalWindow.innerText(),/连续路径未知/);
   if(out)await capture(observedWindow,'fixture-observation-window-'+fileTag+'.png');
   const scores=drawer.locator('.fy-score-delta').first().locator('..');await scores.waitFor();assert.equal(await scores.locator('.fy-score-delta').count(),4);
   await scores.getByRole('button',{name:'查看趋势评分依据'}).click();await scores.getByText(/趋势 · 上次/).waitFor();
   if(measureThemes){
    probes.push(await textProbe(drawer.locator('h2').first(),'stock dialog title'));
    probes.push(await textProbe(scores.getByRole('button',{name:'查看趋势评分依据'}).locator('span').first(),'score attribution label'));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'stock dialog overflows');
   }
   if(out){await capture(scores,'fixture-score-'+fileTag+'.png');await capture(drawer.locator('.fy-archive-price-plot').first(),'fixture-markers-'+fileTag+'.png');}
   await scores.getByText('假设条件敏感性',{exact:true}).click();await scores.getByLabel('假设维度分').fill('30');
   await scores.getByText(/假设 趋势 为 30 分/).waitFor();assert.deepEqual(errors,[]);
   await drawer.getByRole('button',{name:'关闭股票研究面板',exact:true}).click();
   const radar=page.locator('.fy-opportunity-radar').last();
   await radar.getByRole('searchbox',{name:'搜索机会雷达'}).fill('600000');
   await radar.getByLabel('机会排序',{exact:true}).selectOption('latest');
   await radar.getByLabel('雷达历史日期',{exact:true}).fill('2026-12-02');
   const historyRead=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/opportunity-radar/receiver'&&new URL(r.url()).searchParams.get('day')==='2026-12-02'&&r.request().method()==='GET');
   await radar.getByRole('button',{name:'查询历史机会',exact:true}).click();assert.equal((await historyRead).status(),200);
   await panel.getByLabel('热力图分组',{exact:true}).selectOption('market');
   await panel.getByLabel('热力图着色',{exact:true}).selectOption('score');
   await panel.getByLabel('轮动板块',{exact:true}).selectOption(names[1]);
   await radar.getByRole('button',{name:'形态、强度与样本外研究',exact:true}).click();
   await page.waitForURL(/#\/lab\/backtest$/);await page.goBack();await radar.getByRole('searchbox',{name:'搜索机会雷达'}).waitFor();
   assert.equal(await radar.getByRole('searchbox',{name:'搜索机会雷达'}).inputValue(),'600000','native back navigation restores radar search');
   assert.equal(await radar.getByLabel('机会排序',{exact:true}).inputValue(),'latest');
   assert.equal(await radar.getByLabel('雷达历史日期',{exact:true}).inputValue(),'2026-12-02');
   assert.equal(await page.getByLabel('机会分组',{exact:true}).inputValue(),'risk','native return restores the primary opportunity-map grouping');
   await panel.getByLabel('热力图分组',{exact:true}).waitFor();
   assert.equal(await panel.getByLabel('热力图分组',{exact:true}).inputValue(),'market','native return restores heatmap grouping');
   assert.equal(await panel.getByLabel('热力图着色',{exact:true}).inputValue(),'score');
   await panel.getByLabel('轮动板块',{exact:true}).locator('option[value="'+names[1]+'"]').waitFor({state:'attached'});
   assert.equal(await panel.getByLabel('轮动板块',{exact:true}).inputValue(),names[1]);
   if(out)await capture(radar,'fixture-radar-return-'+fileTag+'.png');
   const receiverPath='/api/opportunity-radar/receiver?day=2026-12-02',beforeFocus=(await fixture.request(receiverPath)).body.result;
   const linkedRow=beforeFocus.items.find(r=>r.code==='600000');assert.ok(linkedRow?.rootSignalId);
   const firstFocus=radar.getByRole('button',{name:linkedRow.focused?'取消重点关注':'重点关注',exact:true});
   await firstFocus.click();await radar.getByText('已保存并读取权威接收状态。',{exact:true}).waitFor();
   const afterFocus=(await fixture.request(receiverPath)).body.result;
   assert.equal(afterFocus.items.find(r=>r.code==='600000').focused,!linkedRow.focused);
   assert.deepEqual(afterFocus.items.map(r=>r.rootSignalId).sort(),beforeFocus.items.map(r=>r.rootSignalId).sort(),'personal focus cannot replace original candidate identities');
   await radar.getByRole('button',{name:linkedRow.focused?'重点关注':'取消重点关注',exact:true}).click();
   // This fixture originates from candidate rows without an original source
   // signal. Its stateEvidenceId is the actual immutable journal receipt;
   // rootSignalId is only the stable candidate identity in this case.
   const signal=linkedRow.stateEvidenceId;assert.match(signal,/^[a-f0-9]{64}$/);
   const link=new URLSearchParams({symbol:'600000',signal,day:'2026-12-02'});
   await page.goto(origin+'/nova/index.html'+'?'+link+'#/opportunities/intraday');
   await radar.getByText('通知引用的归档 · 2026-12-02 · '+signal,{exact:true}).waitFor();
   const originalRead=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/signals/evidence'&&new URL(r.url()).searchParams.get('id')===signal);
   await radar.getByRole('button',{name:'读取通知引用的冻结依据',exact:true}).click();
   const originalEvidence=await (await originalRead).json();assert.ok(Array.isArray(originalEvidence.records),JSON.stringify(originalEvidence));assert.ok(originalEvidence.records.some(r=>r.evidence?.signalId===signal&&r.evidence?.code==='600000'),'deep link reads the original signal identity');
   if(out)await capture(radar,'fixture-notification-identity-'+fileTag+'.png');
   link.set('signal','f'.repeat(64));
   await page.goto(origin+'/nova/index.html'+'?'+link+'#/opportunities/intraday');
   await radar.getByText('当前日期与权限下未找到通知所引用的机会。',{exact:true}).waitFor();
   assert.equal(await radar.getByRole('button',{name:'读取通知引用的冻结依据',exact:true}).count(),0,'missing historical identity cannot fall back to the latest opportunity');
   results.push({width,colorScheme,...(measureThemes?{probes,focus}:{}),heatGroups:archive.frames.at(-1).groups.length,frames:archive.frames.length,scoreSnapshots:stock.scores.length,drilldown:true,namedGroupTransitions:true,viewerGroupAccessDenied:true,candleClick:true,attributionClick:true,frozenEvidence:true,replayIsolation:true,radarViewRestored:true,focusIdentityIsolated:true,notificationIdentityExact:true,missingNotificationNeverFallsBack:true,cohortEditorNativeRead:true,cohortSamples:cohortCounts.samples,cohortObserved:cohortCounts.observed,cohortUnknown:cohortCounts.unknown,cohortDailyConserved:true,cohortUnknownNotZero:true,cohortScopeCleared:true,cohortInvalidRangeNoRequest:true,cohortViewerDenied:true,cohortNoHorizontalOverflow:true,errors});await ctx.close();
  }
  const signalFieldGroups=await checkSignalFieldGroups({browser,output:out});
  const json=JSON.stringify({scope:'synthetic inputs through native publication; isolated browser engineering evidence',results,signalFieldGroups},null,2)+'\n';
  if(out)fs.writeFileSync(path.join(out,'fixture-browser.json'),json);process.stdout.write(json);
 }finally{await browser?.close();await fixture?.close();fs.rmSync(temp,{recursive:true,force:true});}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
