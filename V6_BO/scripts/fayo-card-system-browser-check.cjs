'use strict';
// Synthetic component fixtures only; no product route or external data request.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../public'),out=process.env.FAYO_CARD_QA_DIR||(process.env.V6_UI_QA_DIR?path.join(process.env.V6_UI_QA_DIR,'card-system'):'/tmp/fayo-card-qa');
(async()=>{
 fs.mkdirSync(out,{recursive:true});
 const server=http.createServer((req,res)=>{
  if(req.url==='/test'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><link rel="stylesheet" href="/nova/fayo.css"><link rel="stylesheet" href="/nova/product-shell.css"><body></body></html>');}
  const p=path.resolve(root,'.'+req.url.split('?')[0]);if(!p.startsWith(root+path.sep)){res.writeHead(403);return res.end();}try{res.setHeader('Content-Type',p.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(p));}catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;const report=[];
 try{
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
  for(const width of [320,390,768,1366,1920])for(const theme of ['light','dark']){
   const page=await browser.newPage({viewport:{width,height:900},colorScheme:theme,reducedMotion:'reduce'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(`http://127.0.0.1:${server.address().port}/test`);
   await page.evaluate(async(theme)=>{
    const {h,updateReadout}=await import('/nova/ui.js');
    const {cardSurface,evidenceFacts,cardState,CARD_KINDS}=await import('/nova/card-system.mjs');
    const {dailyCandleChart}=await import('/nova/daily-candle-chart.mjs');
    const main=h('main',{class:'fy-main'}),shell=h('div',{class:'fayo-app fy-reference-shell fy-product-shell','data-fy-theme':theme},main);document.body.append(shell);document.documentElement.dataset.fyTheme=theme;
    const rows=[{date:'2026-11-16',open:10,high:12,low:9,close:11},{date:'2026-11-17',open:11,high:11,low:11,close:11}];
    const content=()=>[h('h2',{},'隔离组件测试'),evidenceFacts([['有效零值',0],['未取得',null],['不可信文本','<img src=x onerror=alert(1)>'],['真',true],['假',false],['非有限',NaN],['正无限',Infinity],['负无限',-Infinity]]),h('figure',{class:'fy-decision-mini'},dailyCandleChart(rows,{code:'000001'}))];
    const card=cardSurface('resonance',{class:'fy-decision-card',style:'max-width:420px'},...content());
    main.append(h('div',{class:'fy-decision-cards'},card),...Object.keys(CARD_KINDS).map(k=>cardSurface(k,{},cardState({state:'error',reason:'测试失败原因',source:'测试夹具',scope:'组件测试',at:'原时点未提供'}))));
    window.repaintFixture=()=>updateReadout(card,...content());
   },theme);
   assert.equal(await page.locator('.fy-card-facts dd').first().textContent(),'0');assert.equal(await page.locator('img').count(),0);assert.deepEqual(await page.locator('.fy-decision-card .fy-card-facts dd').allTextContents(),['0','未知','<img src=x onerror=alert(1)>','是','否','未知','未知','未知']);assert.equal(await page.locator('[data-fy-card-kind]').count(),1+await page.evaluate(async()=>Object.keys((await import('/nova/card-system.mjs')).CARD_KINDS).length));
   const summary=page.locator('.fy-candle-data summary');await summary.focus();await page.keyboard.press('Enter');assert.ok(await page.locator('.fy-candle-data').evaluate(e=>e.open));
   assert.equal(await page.locator('.fy-candle-scroll tbody tr').count(),2);assert.equal(await page.locator('.fy-candle-scroll tbody tr').first().innerText(),'2026-11-16\t10.00\t12.00\t9.00\t11.00');
   await page.evaluate(()=>window.repaintFixture());assert.ok(await page.locator('.fy-candle-data').evaluate(e=>e.open),'refresh retains disclosure');
   const contrast=await summary.evaluate(e=>{
    const rgb=s=>s.match(/[\d.]+/g).map(Number),fg=rgb(getComputedStyle(e).color);let node=e,bg;
    while(node){const c=rgb(getComputedStyle(node).backgroundColor);if(c.length===3||c[3]===1){bg=c;break;}node=node.parentElement;}
    if(!bg)throw Error('Unresolved background');
    const lum=c=>c.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
    const a=lum(fg),b=lum(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
   });assert.ok(contrast>=4.5,'summary contrast '+contrast);
   const box=await summary.boundingBox();assert.ok(box.height>=44);const geometry=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth}));assert.ok(geometry.scroll<=width+1,JSON.stringify(geometry));assert.deepEqual(errors,[]);
   await page.screenshot({path:path.join(out,`${width}-${theme}.png`),fullPage:true});report.push({width,theme,geometry,summaryHeight:box.height,summaryContrast:contrast,pass:true});await page.close();
  }
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({fixtureOnly:true,views:report},null,2));console.log(JSON.stringify({pass:report.length,output:out}));
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
