const path=require('path'),crypto=require('crypto'),fs=require('fs'),{chromium}=require('playwright');
const root=path.resolve(process.argv[2]),fixture=require(path.join(root,'V6_BO/scripts/fayo-browser-check')),server=fixture.server;
const fallback=server.listeners('request')[0],streams=new Set();let current=null,reads=0;
server.removeAllListeners('request');server.on('request',(req,res)=>{
 const p=new URL(req.url,'http://localhost').pathname;
 if(p==='/api/stream'){current=res;streams.add(res);res.writeHead(200,{'Content-Type':'text/event-stream'});res.write(': active\n\n');res.on('close',()=>streams.delete(res));return;}
 if(p==='/api/state')reads++;
 fallback(req,res);
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  const context=await browser.newContext({viewport:{width:1366,height:900},serviceWorkers:'block'}),origin='http://127.0.0.1:'+server.address().port;
  await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await context.addInitScript(()=>{localStorage.setItem('qd_device','fayo-synthetic-session');localStorage.setItem('qd_role','edit');const create=document.createElement;window.linkageCreates=0;document.createElement=function(...args){window.linkageCreates++;return Reflect.apply(create,this,args);};});
  const page=await context.newPage();await page.goto(origin+'/#/assets/overview');await page.getByLabel('模拟账户参考资产').waitFor();
  while(reads<2)await new Promise(r=>setTimeout(r,10));await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const cdp=await context.newCDPSession(page);await cdp.send('Performance.enable');const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
  const before=await metrics(),results=[];
  for(let i=0;i<3;i++){
   const count=await page.evaluate(()=>window.linkageCreates),read=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/state'),start=performance.now();
   current.write(`event: pushed\nid: fayo1-${crypto.randomUUID()}\ndata: {}\n\n`);await read;await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   results.push({createdNodes:(await page.evaluate(()=>window.linkageCreates))-count,wallMs:+(performance.now()-start).toFixed(3)});
  }
  const after=await metrics();console.log(JSON.stringify({scope:'actual nova assets page, unchanged synthetic account, three unrelated push events; DOM counter calls the original method unchanged; not production performance',root,source:crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'V6_BO/public/nova/app.js'))).digest('hex'),browser:browser.version(),events:3,results,delta:{scriptSeconds:after.ScriptDuration-before.ScriptDuration,taskSeconds:after.TaskDuration-before.TaskDuration,heapBytes:after.JSHeapUsedSize-before.JSHeapUsedSize},stateReads:reads},null,2));
 }finally{await browser?.close();for(const r of streams)r.destroy();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
