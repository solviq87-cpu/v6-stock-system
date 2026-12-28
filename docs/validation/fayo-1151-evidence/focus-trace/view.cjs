const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||process.cwd());
const {createFixture}=require(root+'/tests/helpers/v6-studio-fixture');
const now=Date.parse('2026-12-28T10:03:00+08:00'),day='2026-12-28',code='600000';
const q={code,name:'隔离测试',tradeDate:day,price:10.2,preClose:10,pct:2,volume:150,volumeUnit:'lots',
  amount:153000,amountUnit:'CNY',amountMethod:'reported',turnover:1.3,quoteSource:'tencent',
  priceBasis:'unadjusted',quoteAt:now-1000,receivedAt:now-100,canTrade:true,canNotify:true};
const publishedAt=now-120000;
const base={...q,price:10.1,pct:1,volume:100,amount:101000,turnover:1.1,quoteAt:publishedAt-1000,receivedAt:publishedAt};
(async()=>{
 const clockFile=path.join(require('node:os').tmpdir(),'focus-clock-'+process.pid);fs.writeFileSync(clockFile,String(now));
 const src=fs.readFileSync(root+'/server.js','utf8'),anchor='S.lastPx = new Map();';
 // The disposable server fixture denies upstream requests. Count calls to the
 // original collection entry points before they could touch any transport.
 const trigger='function sharedMarketRead(kind,edit) {';
 const serverSource=src.replace(trigger,()=>trigger+'\n{const batch=path.join(__dirname,"control-tick.json");if(fs.existsSync(batch)){const q=JSON.parse(fs.readFileSync(batch));fs.unlinkSync(batch);ingestPx([q]);}}\n').replace(anchor,()=>anchor+
   '\nfor (const k of ["fetchBatchSnapshot","fetchBatchSnapshotTx","fetchAllStocks"]) if(typeof em[k]==="function") em[k]=()=>{fs.appendFileSync(path.join(__dirname,"blocked-collection"),k+"\\n");throw Error("unexpected collection from a read")};'+
   '\nS.stocks=['+JSON.stringify(base)+'];S.stocksAt='+publishedAt+';S.stocksVersion="a".repeat(64);'+
   'S.candidatePool=S.stocks.map(row=>({...row,focused:true})); ingestPx(['+JSON.stringify(q)+']);\n');
 const x=await createFixture({clockFile,count:0,serverSource,extraGuard:"process.on('uncaughtExceptionMonitor',e=>console.error(e.stack.slice(0,700)))"});
 try{
  const {chromium}=require('playwright');
  const browser=await chromium.launch({executablePath:process.env.FAYO_CHROME||'/usr/bin/chromium'});
  try{
   const url='http://127.0.0.1:'+x.port;
   for(const width of [Number(process.argv[3])]){
    fs.writeFileSync(clockFile,String(now));
    const c=await browser.newContext({viewport:{width,height:width===390?844:920},timezoneId:'Asia/Shanghai'});
    await c.addInitScript(tok=>{localStorage.setItem('qd_device',tok);localStorage.setItem('qd_role','edit')},x.deviceToken);
    const p=await c.newPage();let requests=[],errors=[];
    p.on('pageerror',e=>errors.push(e.name+': '+e.message.slice(0,70)));
    p.on('response',async r=>{
      if(new URL(r.url()).pathname!=='/api/state')return;
      try {const j=await r.json(),row=j.dashboard?.rows?.[0];requests.push({status:r.status(),role:j.sessionRole,code:row?.code,original:row?.price,focus:row?.currentQuote?.price??null,
       sourceTime:row?.currentQuote?.quoteAt??null,observed:j.dashboard?.observedAt,index:j.indices?.length});}catch{}
    });
    await p.clock.setFixedTime(now);
    p.setDefaultTimeout(7000);
    await p.goto(url+'/nova/tianshu.html');
    await p.locator('#refreshCapsule').waitFor({state:'visible'});
    await p.waitForTimeout(850);
    for (const age of [1000,15000,15001,22000,28000,34500]){
     const t=q.quoteAt+age;
     fs.writeFileSync(clockFile,String(t));await p.clock.setFixedTime(t);
     if(age>15001){
       const at=q.quoteAt+(age===34500?33000:21000);
       const tick={...q,quoteAt:at,receivedAt:t-100,pct:age===34500?5:-2,price:age===34500?10.5:9.8,
         ...(age===28000?{canTrade:false,feedStatus:'withdrawn'}:{})};
       fs.writeFileSync(path.join(x.tmp,'new.json'),JSON.stringify(tick));
       fs.renameSync(path.join(x.tmp,'new.json'),path.join(x.tmp,'control-tick.json'));
     }
     if(age!==1000){
       if(!await p.locator('#refreshNow').isVisible())await p.locator('#refreshCapsule').click();
       await Promise.all([p.waitForResponse(r=>new URL(r.url()).pathname==='/api/state'),p.locator('#refreshNow').click()]);
       await p.waitForTimeout(420);
       if(await p.locator('#refreshNow').isVisible())await p.keyboard.press('Escape');
     }
     const panel=p.locator(width===390?'#homeStockList':'#dashOppRows');
     const text=(await panel.innerText()).replaceAll(/\s+/gu,' ').slice(0,460);
     const page=await p.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth+1,mode:document.querySelector('.view.active')?.id}));
     const status=await p.locator('#deskStampC03').innerText();
     console.log(JSON.stringify({isolated:true,controlledQuotes:true,width,age,requests:requests.splice(0),errors:errors.splice(0),text,status,page}));
     if(process.env.CAPTURES&&await panel.isVisible()){await panel.scrollIntoViewIfNeeded();await p.screenshot({path:process.env.CAPTURES+'/controlled-'+width+'-'+age+'.png'});}
    }
    await c.close();
   }
  }finally{await browser.close();}
 }finally{await x.close();fs.rmSync(clockFile,{force:true})}
})().catch(e=>{console.error(e.stack?.slice(0,500));process.exitCode=1;});
