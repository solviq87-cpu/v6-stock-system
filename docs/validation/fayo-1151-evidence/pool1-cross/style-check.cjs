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
 const indices=process.env.INDEX==='yes'?'S.idxRt={items:[{name:"隔离指数",code:"000001",price:3220,pct:1,quoteSource:"tencent",quoteAt:Date.now()-1000,receivedAt:Date.now()-100,tradeDate:"2026-12-28",canTrade:true,canNotify:true,priceBasis:"unadjusted"}]};':'';
 const serverSource=src.replace(trigger,()=>trigger+'\n{const batch=path.join(__dirname,"control-tick.json");if(fs.existsSync(batch)){const q=JSON.parse(fs.readFileSync(batch));fs.unlinkSync(batch);if(q.remove)S.candidatePool=[];else ingestPx([q]);}'+indices+'}\n').replace(anchor,()=>anchor+
   '\nfor (const k of ["fetchBatchSnapshot","fetchBatchSnapshotTx","fetchAllStocks"]) if(typeof em[k]==="function") em[k]=()=>{fs.appendFileSync(path.join(__dirname,"blocked-collection"),k+"\\n");throw Error("unexpected collection from a read")};'+
   '\nS.stocks=['+JSON.stringify(base)+'];S.stocksAt='+publishedAt+';S.stocksVersion="a".repeat(64);'+
   'S.candidatePool=S.stocks.map(row=>({...row,score:91,focused:true,paths:["隔离命中"],pathWhy:["隔离依据"]})); ingestPx(['+JSON.stringify(q)+']);\n');
 const x=await createFixture({clockFile,count:0,serverSource,extraGuard:"process.on('uncaughtExceptionMonitor',e=>console.error(e.stack.slice(0,700)))"});
 try{
  if(process.env.BASELINE_UI)fs.copyFileSync(path.resolve(process.env.BASELINE_UI),path.join(x.tmp,'public/nova/tianshu.html'));
  const denied=await x.request('/api/state','GET',null,x.viewerToken);
  console.log(JSON.stringify({retired:denied.status,noDashboard:!denied.body.dashboard}));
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
       sourceTime:row?.currentQuote?.quoteAt??null,observed:j.dashboard?.observedAt,index:j.dashboard?.indices?.length,veto:row?.quoteReview?.status,signals:row?.signals?.length});}catch{}
    });
    await p.clock.setFixedTime(now);
    p.setDefaultTimeout(7000);
    await p.goto(url+(width===390?'/m':'/'));
    await p.locator('#refreshCapsule').waitFor({state:'visible'});
    await p.waitForTimeout(850);
    await p.locator('[data-go="opp"]:visible').first().click();
    const tab=p.locator('#poolTabs [data-pool-key="ranked"]').first();
    if(!await tab.isVisible())await tab.locator('xpath=ancestor::details').locator('summary').click();
    await tab.click();await p.waitForTimeout(330);
    const text=async sel=>(await p.locator(sel).innerText()).replaceAll(/\s+/gu,' ').slice(0,330);
    for (const delta of [0,10000,12000,22000,36000,36001,479000,479001]){
     const t=now+delta;
     fs.writeFileSync(clockFile,String(t));await p.clock.setFixedTime(t);
     if(delta>=36000){
       await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
       await p.waitForTimeout(710);
     }else if(delta){
       const at=now+(delta===12000?9000:delta-1000);
       const tick={...q,quoteAt:at,receivedAt:t-100,pct:delta===22000?5:-2,price:delta===22000?10.5:9.8,
        ...(delta===12000?{canTrade:false,feedStatus:'withdrawn'}:{})};
       fs.writeFileSync(path.join(x.tmp,'new.json'),JSON.stringify(tick));
       fs.renameSync(path.join(x.tmp,'new.json'),path.join(x.tmp,'control-tick.json'));
       if(!await p.locator('#refreshNow').isVisible())await p.locator('#refreshCapsule').click();
       await Promise.all([p.waitForResponse(r=>new URL(r.url()).pathname==='/api/state'),p.locator('#refreshNow').click()]);
       await p.waitForTimeout(650);
       if(await p.locator('#refreshNow').isVisible())await p.keyboard.press('Escape');
     }
     const state={width,delta,index:process.env.INDEX,requests:requests.splice(0),errors:errors.splice(0),stamp:await text('#poolStamp'),
      pool:await text('#poolList'),src:await text('#poolSrc'),home:await text(width===390?'#homeStockList':'#dashOppRows'),
      overflow:await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),attempt:fs.existsSync(path.join(x.tmp,'blocked-collection'))};
     const clip=await p.evaluate(()=>{
      const root=document.documentElement,quote=document.querySelector('#poolList .face-quote'),pool=document.querySelector('#poolList');
      return {width:innerWidth,scroll:root.scrollWidth,quote:quote?[quote.clientWidth,quote.scrollWidth,quote.getBoundingClientRect().x]:null,pool:[pool.clientWidth,pool.scrollWidth],culprits:root.scrollWidth>innerWidth+1?
       [...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().width<innerWidth+700).slice(0,10).map(e=>[e.tagName,e.id,e.className?.slice?.(0,43)??'',Math.round(e.getBoundingClientRect().right)]):[]};
     });
     console.log(JSON.stringify({...state,clip}));
    }
    for (const w of [390,1280,1420,1421,1430,1440,1480,1536,1920,1440]){
      await p.setViewportSize({width:w,height:w===390?844:920});
      await p.waitForTimeout(210);
      const info=await p.evaluate(()=>{
        const root=document.documentElement,btn=document.querySelector('#searchBtn'),r=btn.getBoundingClientRect();
        const cap=document.querySelector('#refreshCapsule'),up=document.querySelector('#capUpdated');
        const m=e=>[e.clientWidth,e.scrollWidth,e.clientHeight,e.scrollHeight];
        return {width:innerWidth,root:root.scrollWidth,button:[r.x,r.right,r.width,r.height],
          reachable:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===btn,cap:m(cap),up:m(up),state:document.querySelector('#capState').textContent};
      });
      console.log(JSON.stringify({style:info}));
    }
    await p.locator('#searchBtn').click();
    await p.waitForTimeout(300);
    const opened=await p.evaluate(()=>({focus:document.activeElement?.id,open:document.querySelector('#searchFold').open,scroll:scrollX}));
    console.log(JSON.stringify({opened}));
    await c.close();
   }
  }finally{await browser.close();}
 }finally{await x.close();fs.rmSync(clockFile,{force:true})}
})().catch(e=>{console.error(e.stack?.slice(0,500));process.exitCode=1;});
