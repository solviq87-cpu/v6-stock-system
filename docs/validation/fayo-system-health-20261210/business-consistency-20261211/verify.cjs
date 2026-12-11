'use strict';
// Read-only offline verification of captured real business rows through original UI.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../../../..'),publicRoot=path.join(root,'V6_BO/public');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
(async()=>{
 const input=fs.readFileSync(path.join(__dirname,'observations.json')),capture=JSON.parse(input);
 const {projectCardPrices}=await import(pathToFileURL(path.join(publicRoot,'nova/market-evidence.js')));
 const at=Date.parse(capture.capturedAt);assert.ok(Number.isSafeInteger(at));
 const projection=capture.records.map(item=>({code:item.row.code,path:item.path,source:item.source,originalRowSha256:item.originalRowSha256,
  rawPrice:item.row.price??null,rawPct:item.row.pct??null,volume:item.row.volume??null,volumeUnit:item.row.volumeUnit??null,
  ...projectCardPrices(item.row,null,at)}));
 // There is no dashboard.currentQuote in the captured input. Never manufacture one.
 assert.ok(projection.every(r=>r.current===null));
 const reasons=new Map();
 for(const item of projection){const keys=[];if(!item.record.quoteAt)keys.push('原始报价时间缺失');if(!item.record.priceBasis)keys.push('复权口径缺失');if(!item.record.source)keys.push('规范报价来源未提供（不代表原研究来源缺失）');if(item.volume!==null&&!item.volumeUnit)keys.push('成交量单位未随该记录声明');reasons.set(item.path,keys);}
 const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/__real_business'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>真实封存业务消费核对</title><link rel="stylesheet" href="/nova/fayo.css"><link rel="stylesheet" href="/nova/product-shell.css"><body><div class="fayo-app fy-product-shell"><main class="fy-main" id="result"><h1>真实封存记录的原消费核对</h1><p>只读离线回放；不是当前生产页面、物理设备或实时行情认证。</p></main></div></body></html>');return;}
  let target;try{target=path.resolve(publicRoot,'.'+decodeURIComponent(url.pathname));}catch{res.writeHead(400).end();return;}
  if(!target.startsWith(publicRoot+path.sep)){res.writeHead(403).end();return;}
  try{const body=fs.readFileSync(target);res.setHeader('Content-Type',target.endsWith('.js')||target.endsWith('.mjs')?'text/javascript; charset=utf-8':target.endsWith('.css')?'text/css; charset=utf-8':'application/octet-stream');res.end(body);}catch{res.writeHead(404).end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;const views=[],errors=[];const origin='http://127.0.0.1:'+server.address().port;
 try{
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  for(const width of [390,1440])for(const theme of ['light','dark']){
   const context=await browser.newContext({viewport:{width,height:900},colorScheme:theme,serviceWorkers:'block'});
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   await page.goto(origin+'/__real_business');
   const read=await page.evaluate(async({records,theme})=>{
    document.documentElement.dataset.fyTheme=theme;
    const {stockPriceReadout}=await import('/nova/market.js');
    const root=document.getElementById('result');
    for(const item of records.filter(x=>Object.hasOwn(x.row,'price'))){
     const section=document.createElement('section');section.className='fy-panel';
     const title=document.createElement('h2');title.textContent=item.row.code+' '+(item.row.name||'')+' · '+item.path;section.append(title);
     section.append(stockPriceReadout(item.row,{state:{dashboard:{rows:[]}}}));root.append(section);
    }
    return [...root.querySelectorAll('section')].map(e=>({code:e.querySelector('h2').textContent.slice(0,6),
     current:e.querySelector('[data-price-role=current]').textContent,
     record:e.querySelector('[data-price-role=record]').textContent,
     quoteNotes:[...e.querySelectorAll('.fy-quote-time')].map(n=>n.textContent)}));
   },{records:capture.records,theme});
   assert.equal(read.length,capture.records.filter(x=>Object.hasOwn(x.row,'price')).length);
   assert.ok(read.every(r=>r.current==='当前行情待核验'));
   if(views.length)assert.deepEqual(read,views[0].readout,'same captured rows must render the same values in independent contexts');
   views.push({width,theme,readout:read});
   await page.screenshot({path:path.join(__dirname,`original-readout-${width}-${theme}.png`),fullPage:true});
   await context.close();
  }
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
 const result={schemaVersion:1,scope:'captured-real-records-through-original-UI-offline',inputSha256:sha(input),sourceFiles:capture.sources,
  projection,views,errors,actualDevicesVerified:false,productionPagesVerified:false,liveQuoteConsistencyCertified:false,
  note:'独立浏览器上下文使用相同封存输入，证明这些原消费者输出一致及诚实缺证；不是跨真实设备云端同步或全市实时供数。'};
 fs.writeFileSync(path.join(__dirname,'result.json'),JSON.stringify(result,null,2)+'\n');
 const lines=['# 真实股票跨模块对照结果','','原文件只读采集，来源SHA与字节数见 observations.json；不同时点不强行合并。原页面消费在两个宽度、两种主题、四个独立上下文实际运行。当前源端报价缺失时均显示“待核验”，没有把封存记录当实时。','','|证券|原模块路径|记录价/元|原涨跌幅/%|报价时间|口径|原消费结果|缺项|','|---|---|---:|---:|---|---|---|---|'];
 for(const r of projection)lines.push('|'+[r.code,r.path,r.rawPrice??'未提供',r.rawPct??'未提供',r.record.quoteAt??'未提供',r.record.priceBasis??'未提供',r.record.status,reasons.get(r.path).join('；')||'该投影未发现上述缺项'].join('|')+'|');
 lines.push('','000521多个原模块记录价7元相同；原涨停池10.06289291381836与一进二10.1是原记录精度/身份差异。源端quoteAt和口径未齐，不能认证同截点数值一致或指认真实价格冲突。原消费隐藏缺证涨幅，保留记录价。',
  '', '600127竞价与涨停池9.57元一致，但竞价源端quoteAt为空；600000量化记录10.41元不能与11月30日腾讯未复权10.23元合并。成交量40445314未随该量化记录声明单位，不能从数值或来源名猜“股”。',
  '', '## 已验证边界','', '21条真实记录、5只证券；其中具有price字段的记录才适用价格读出，其余仅为证券引用。4个独立Chromium上下文的适用原价格组件逐项完全一致，页面错误0。没有生产写入/新行情采集/通知；未验证物理iPhone或真实跨设备同步。快照未包含dashboard.currentQuote，不能据此宣称当前生产/API没有逐股数据。',
  '', '原六形态、七发布者、五期限与通知路径及具体owner见README.md；不重建引擎或改正式定义。');
 fs.writeFileSync(path.join(__dirname,'RESULTS.md'),lines.join('\n')+'\n');
 console.log(JSON.stringify({records:projection.length,securities:new Set(projection.map(r=>r.code)).size,contexts:views.length,pageErrors:errors.length,liveQuoteConsistencyCertified:false}));
})().catch(e=>{console.error(e);process.exitCode=1;});
