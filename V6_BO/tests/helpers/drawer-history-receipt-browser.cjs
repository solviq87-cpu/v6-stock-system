'use strict';
// Actual drawer and original klineObservation producer over isolated cache rows.
// No supplier requests, credentials, account writes or production data.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {klineObservation}=require('../../src/core/quote-observation-view');
module.exports=async({browser,publicRoot=path.resolve(__dirname,'../../public')})=>{
 const now=Date.now(),day='2026-12-11',receivedAt=Date.parse(day+'T16:00:00+08:00');
 const rows=[{date:'2026-12-10',open:10,high:11,low:9,close:10,volume:100},
  {date:day,open:10,high:12,low:9,close:11,volume:101}];
 const frame=(patch={})=>{const snapshot={src:'tencent',adjust:'qfq',rows,...patch};return {ok:true,code:'600000',rows,dataQuality:klineObservation(snapshot,rows,{now})};};
 const styles=fs.readFileSync(path.join(publicRoot,'nova/index.html'),'utf8').match(/<link\b[^>]*rel="stylesheet"[^>]*>/g)||[];
 const server=http.createServer((req,res)=>{const p=new URL(req.url,'http://localhost').pathname;
  if(p==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">'+styles.join('')+'<main id=mount></main>');}
  const file=path.resolve(publicRoot,'.'+p);if(!file.startsWith(publicRoot+path.sep)){res.writeHead(403);return res.end();}
  try{res.setHeader('Content-Type',p.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(file));}catch{res.writeHead(404);res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port,report=[];
 try{
  for(const width of [1440,390]){
   const page=await browser.newPage({viewport:{width,height:900}}),errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(external.push(r.request().url()),r.abort()));
   try{
    await page.goto(origin);await page.evaluate(async({day})=>{
     const {createStockDrawer}=await import('/nova/market.js');window.reply=null;window.delayed=null;
     const ctx={role:'view',canEdit:false,state:{trading:false,marketClock:{day,trading:false},closeSession:{day}},findStock(){return null;},onState(){},onStockSelection(){},notify(){},navigate(){},
      api:async url=>{if(url.startsWith('/api/kline?')&&!url.includes('period=minute')){if(new URL(url,location.origin).searchParams.get('code')==='600001')return new Promise(resolve=>window.delayed=resolve);return reply;}return {ok:false,status:'unavailable',rows:[]};}};
     window.drawer=createStockDrawer(ctx);document.getElementById('mount').append(drawer.element);
    },{day});
    const chart=page.locator('.fy-stock-drawer .fy-chart-provenance'),quote=page.locator('.fy-stock-drawer .fy-drawer-quote');
    const load=async(data,record={})=>page.evaluate(({data,record})=>{drawer.close();reply=data;drawer.open('600000',{code:'600000',name:'隔离缓存',...record});},{data,record});
    const panel=page.locator('.fy-stock-drawer');
    const open=async(data,record={})=>{await load(data,record);await panel.getByText('2 根 · 原始日线',{exact:true}).waitFor();};
    const reject=async(data,message='日线取得时间异常，已拒绝本页，请重新读取')=>{
     await load(data);await panel.getByText(message,{exact:true}).waitFor();
     assert.equal(await panel.locator('[data-stock-chart]').count(),0);
     assert.equal(await quote.evaluate(e=>e.hidden),true);
     assert.doesNotMatch(await panel.innerText(),/根 · 原始日线|最近收盘|符合数据门槛/);
    };
    const missing=frame();assert.equal(missing.dataQuality.receivedAt,null);
    await open(missing);let text=await page.locator('.fy-stock-drawer').innerText();
    assert.match(text,/历史日线记录/);assert.match(text,/原取得时点未知/);assert.doesNotMatch(text,/最近收盘/);
    assert.match(await quote.innerText(),/11.00/);assert.match(await chart.innerText(),/^历史记录 · tencent · 前复权 · /);
    await reject({...missing,dataQuality:{...missing.dataQuality,receivedAt:-1}});
    assert.match(await chart.innerText(),/原取得时点无效或位于未来/);assert.doesNotMatch(await page.locator('.fy-stock-drawer').innerText(),/最近收盘/);
    const future=frame({receivedAt:now+60000});await reject(future);
    assert.match(await chart.innerText(),/原取得时点无效或位于未来/);assert.equal(await quote.evaluate(e=>e.hidden),true);
    // The fixed cutoff variant also retains raw historical values without a
    // made-up retrieval receipt or an unsupported closing assertion.
    await open(missing,{historicalClose:true,poolDay:day});
    assert.match(await page.locator('.fy-stock-drawer .fy-quote-time').innerText(),/历史日线记录.*原取得时点未知/);
    await open(frame({receivedAt:Date.parse(day+'T10:00:00+08:00')}),{historicalClose:true,poolDay:day});
    assert.match(await page.locator('.fy-stock-drawer .fy-quote-time').innerText(),/历史日线记录.*原取得/);
    assert.doesNotMatch(await page.locator('.fy-stock-drawer .fy-quote-time').innerText(),/收盘价/);
    for(const [basis,label]of [['qfq','前复权'],['hfq','后复权'],['unadjusted','未复权'],['forward','前复权'],['backward','后复权']]){
     await open(frame({receivedAt,adjust:basis}));
     assert.match(await chart.innerText(),new RegExp('^历史记录 · tencent · '+label+' · '));assert.match(await quote.innerText(),/11.00/);
     assert.match(await page.locator('.fy-stock-drawer .fy-quote-time').innerText(),/最近收盘.*原取得/);
     if(basis==='forward'||basis==='backward'){
      assert.match(await chart.innerText(),/日线学习资格 不符合/);
      assert.equal(await page.evaluate(()=>reply.dataQuality.priceBasis),basis);
     }
    }
    const incompatible='日线的证券、日期、复权或价格不一致，请重新读取';
    await reject(frame({receivedAt,adjust:'unknown-basis'}),incompatible);
    for(const [adjust,conflict] of [['forward','hfq'],['backward','qfq']]){
     const source=frame({receivedAt,adjust});
     await reject({...source,rows:[{...rows[0],adjust:conflict},rows[1]]},incompatible);
    }
    await open(frame({receivedAt:Date.parse(day+'T10:00:00+08:00')}));
    assert.match(await quote.innerText(),/10.00/);assert.doesNotMatch(await quote.innerText(),/11.00/);
    // A late response from a previously selected security cannot overwrite the
    // currently displayed cache, source, basis or original receipt.
    await page.evaluate(()=>{drawer.open('600001',{code:'600001',name:'隔离慢响应'});});await page.waitForFunction(()=>!!window.delayed);
    await open(frame({receivedAt}));const current=await chart.innerText();
    await page.evaluate(data=>delayed({...data,code:'600001',rows:data.rows.map(r=>({...r,close:99,high:100}))}),frame({receivedAt}));
    await page.waitForTimeout(30);assert.equal(await chart.innerText(),current);assert.match(await quote.innerText(),/11.00/);
    await page.evaluate(()=>{delayed=null;drawer.open('600001',{code:'600001',name:'隔离关闭后慢响应'});});await page.waitForFunction(()=>!!window.delayed);
    await page.evaluate(()=>drawer.close());await page.evaluate(data=>delayed({...data,code:'600001'}),frame({receivedAt}));await page.waitForTimeout(30);
    assert.equal(await page.locator('.fy-stock-drawer').evaluate(e=>e.hidden),true);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    report.push({width,missingReceiptHistorical:true,invalidAndFutureNotFresh:true,fiveBasisLabels:true,knownReceiptPreserved:true,intradayLastClosePreserved:true,lateSecurityDiscarded:true});
   }finally{await page.close();}
  }
 }finally{await new Promise(resolve=>server.close(resolve));}
 console.log(JSON.stringify({drawerHistoryReceipt:report}));return report;
};
