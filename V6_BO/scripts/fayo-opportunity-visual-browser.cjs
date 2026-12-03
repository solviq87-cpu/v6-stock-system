'use strict';
// Controlled quote publications exercise both native routes and the original
// journal. The synthetic names stay visible on every engineering screenshot.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{createFixture}=require('../tests/helpers/v6-studio-fixture');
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
  const stock=archive.rows.find(r=>r.code==='600000');assert.ok(stock.scores.length>=2);assert.ok(stock.events[0].evidence?.signalId);
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
  for(const width of [1440,390]){
   const origin='http://127.0.0.1:'+fixture.port,ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
   await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   await ctx.addInitScript(({token,now})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');const D=Date;globalThis.Date=class extends D{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};},{token:fixture.token,now});
   const page=await ctx.newPage();page.setDefaultTimeout(12000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+(width===390?'/m':'/'));await page.getByRole('button',{name:'查看全部盘中记录',exact:true}).click();
   const watches=page.locator('details').filter({has:page.getByText('全池条件提醒',{exact:true})}).last();
   await watches.locator('summary').first().click();await watches.getByText(/合成分组价位/).waitFor();
   await watches.getByText(/600000 · 移出股票池/).waitFor();await watches.locator('summary').first().click();
   const panel=page.getByText('市场机会热力图与板块轮动',{exact:true}).locator('..');
   await page.getByText('机会热力图',{exact:true}).click();
   await panel.locator('summary').first().click();
   const cell=panel.getByRole('button',{name:/合成行业甲 \d+只/});
   await cell.click();await panel.getByLabel('热力图着色').selectOption('pct');
   const heat=panel.getByRole('group',{name:'按机会股票数分区的热力图'});
   const rotation=panel.getByRole('img',{name:'板块相对涨幅和变化轨迹'});
   await panel.getByLabel('轮动板块').selectOption(names[1]);await rotation.locator('circle').first().focus();
   if(out){await capture(heat,'fixture-heat-'+width+'.png');await capture(rotation.locator('..'),'fixture-rotation-'+width+'.png');}
   await panel.getByRole('button',{name:'上个归档时点'}).click();await panel.getByRole('button',{name:/合成行业甲 \d+只/}).waitFor();
   await panel.getByRole('button',{name:'合成验证0 600000'}).click();await panel.getByText('合成验证0 · 当时可知的条件').waitFor();
   assert.equal(await page.getByRole('dialog',{name:'股票研究面板'}).count(),0);
   await panel.getByRole('button',{name:'返回最新归档'}).click();await panel.getByRole('button',{name:'合成验证0 600000'}).click();
   const drawer=page.getByRole('dialog',{name:'股票研究面板'});await drawer.getByText(/实际日线 [1-9][0-9]* 条/).waitFor().catch(async e=>{throw Error(e.message+' '+(await page.locator('body').innerText()).slice(-1800)+' '+fixture.logs().slice(-1200)+' page errors '+JSON.stringify(errors)+' kline '+JSON.stringify((await fixture.request('/api/kline?code=600000&n=4')).body).slice(0,600));});await drawer.getByRole('button',{name:'图层与归因'}).click();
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
   const scores=drawer.locator('.fy-score-delta').first().locator('..');await scores.waitFor();assert.equal(await scores.locator('.fy-score-delta').count(),4);
   await scores.getByRole('button',{name:'查看趋势评分依据'}).click();await scores.getByText(/趋势 · 上次/).waitFor();
   if(out){await capture(scores,'fixture-score-'+width+'.png');await capture(drawer.locator('.fy-archive-price-plot').first(),'fixture-markers-'+width+'.png');}
   await scores.getByText('假设条件敏感性',{exact:true}).click();await scores.getByLabel('假设维度分').fill('30');
   await scores.getByText(/假设 趋势 为 30 分/).waitFor();assert.deepEqual(errors,[]);
   results.push({width,heatGroups:archive.frames.at(-1).groups.length,frames:archive.frames.length,scoreSnapshots:stock.scores.length,drilldown:true,namedGroupTransitions:true,viewerGroupAccessDenied:true,candleClick:true,attributionClick:true,frozenEvidence:true,replayIsolation:true,errors});await ctx.close();
  }
  const json=JSON.stringify({scope:'synthetic inputs through native publication; isolated browser engineering evidence',results},null,2)+'\n';
  if(out)fs.writeFileSync(path.join(out,'fixture-browser.json'),json);process.stdout.write(json);
 }finally{await browser?.close();await fixture?.close();fs.rmSync(temp,{recursive:true,force:true});}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
