'use strict';
// #168 POOL01 / POOL10 / C03. Synthetic inputs over the original isolated
// server, real routes, no provider access. Never a new acceptance or live tick.
// Append --digest to interrupt only /api/state and verify all decisions on
// the real digest path, including an independently refused revoked device.
// Use --index-clock for populated paused and disconnected phase transitions.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(process.argv[2]||'V6_BO');
const {createFixture}=require(path.join(root,'tests/helpers/v6-studio-fixture'));
const {scanCoverage,reconcileScanCoverage,buildScanEvidence,validateScanEvidence}=require(path.join(root,'src/core/candidate-scan-coverage'));
const source=fs.readFileSync(path.join(root,'server.js'),'utf8'),anchor='const HD = createHoldings(';
assert(source.includes(anchor));
const indexClock=process.argv.includes('--index-clock'),day='2026-12-28';
const now=Date.parse(day+(indexClock?'T11:29:58':'T10:03:00')+'+08:00');
const wait=n=>new Promise(resolve=>setTimeout(resolve,n));
const original=fs.readFileSync(path.join(__dirname,'../c03-boundary/replay/readback.cjs'),'utf8');
const start=original.indexOf('const setup='),end=original.indexOf('\n(async()=>',start);
assert(start>0&&end>start);
// Reuse the existing local input channel and actual scan-evidence producer.
const readSource=Function('scanCoverage','reconcileScanCoverage','buildScanEvidence','validateScanEvidence','assert','day',
 original.slice(start,end)+'\nreturn {setup,changes};');
const forDay=tradeDay=>readSource(scanCoverage,reconcileScanCoverage,buildScanEvidence,validateScanEvidence,assert,tradeDay);
const {setup:baseSetup}=forDay(day);
const setup=baseSetup.replace('Object.assign(S,changes);','const {quotes=[],...fields}=changes;Object.assign(S,fields);')
 .replace('S.lastPx.clear();','if(!quotes.length)S.lastPx.clear();')
 .replace('ingestPx(S.stocks);','ingestPx(S.stocks);if(quotes.length)ingestPx(quotes);');
assert(setup.includes('if(!quotes.length)')&&setup.includes('ingestPx(quotes)')&&setup.includes('...fields'));
function batch(n,t,code='600000'){
 const b=forDay(new Date(t+28800000).toISOString().slice(0,10)).changes(n,t,code);
 for(const row of b.candidatePool)Object.assign(row,{score:89,paths:['交易量确认'],pathWhy:['原始成交额充足']});
 return b;
}
// Optional C02/C03 session-boundary checks with real state/digest responses
// and isolated input. Keep the default no-index scenario unchanged.
function indexBatch(n,t){
 const b=batch(n,t);
 b.idxRt={at:t-150,items:[['1.000001','上证',1],['0.399001','深成',0],
   ['0.399006','创业板',-1],['1.000688','科创50',2]].map(([code,name,pct])=>({
     code,name,price:3000+n,quoteSource:'tencent-index',quoteMode:'index-observation',
     ...(n===1&&code==='0.399001'?{quality:{expiresAt:t+700}}:{}),
     quoteAt:t-450,receivedAt:t-350,pct,tradeDate:day}))};
 return b;
}
async function checkIndexSessions({views,both,supply,clock,supplyPath,viaDigest}){
 const at=t=>Date.parse(day+'T'+t+'+08:00');
 const read=async(label,time,expected,refresh=false)=>{
  clock(time);
  await both(async({p,c,width,failed,responses,errors})=>{
   await c.setOffline(!refresh&&label!=='morning');
   await p.clock.setFixedTime(time);
   if(refresh){
    const next=p.waitForResponse(r=>new URL(r.url()).pathname===supplyPath);
    await p.locator('#refreshNow').evaluate(el=>el.click());
    assert.equal((await next).status(),200);
   }
   await p.waitForTimeout(500);
   const text=await p.evaluate(()=>{
    const keys=['capMarketState','capState','pulseStamp','deskPulseStamp','deskStampC02',
      'deskStampC03','semSource','keySub','homeFocusNote','dashStatusRows'];
    return Object.fromEntries(keys.map(k=>[k,document.getElementById(k)?.textContent.trim()]));
   });
   const r=responses.at(-1);
   assert.equal(r.status,200);assert(r.edit&&r.auth&&r.day===day);
   assert.equal(r.index,4);
   if(viaDigest)assert(failed.length>0&&failed.every(method=>method==='GET'));
   assert.equal(text.capMarketState,expected);
   assert.match(text.capState,/已暂停/);
   assert.equal(text.pulseStamp,text.deskPulseStamp);
   assert.doesNotMatch(text.dashStatusRows,/重点行情拉取中/);
   if(label==='expiredIndex'){
    assert.match(text.pulseStamp,/指数报价已过期/);
    assert.match(text.capState,/指数已过期/);
    assert.match(text.deskStampC02,/已过期|未判定/);
    assert.equal(r.indexLimit,now+700);
   }else assert(text.pulseStamp.includes(expected));
   assert(text.semSource.includes(day));
   if(expected==='时段待核'){
    assert.doesNotMatch(text.pulseStamp+text.capState+text.deskStampC03,/盘中|休市快照|15 秒内逐股报价/);
    if(label==='open'){
     assert.match(text.deskStampC03,/时段待核 · 仅供回看/);
     assert.doesNotMatch(text.keySub,/下一开市/);
    }else{
     assert.match(text.deskStampC02,/仅供回看|未判定/);
     assert.match(text.deskStampC03,/暂无重点股/);
    }
   }else if(expected==='盘中'){
    assert.equal(r.trading,true);
    assert.match(text.deskStampC03,/15 秒内逐股报价 1\/1/);
   }else{
    assert.equal(r.trading,false);
    assert(text.deskStampC03.includes(expected+'快照'));
    assert.match(text.homeFocusNote,/快照重点 1 只/);
    assert.match(text.keySub,/下一开市/);
   }
   assert.deepEqual(errors,[]);
   console.log(JSON.stringify({label,width,source:supplyPath,index:r.index,
    session:expected,disconnected:!refresh&&label!=='morning',synthetic:true,pass:true}));
  });
 };
 assert.deepEqual(views.map(v=>v.width),[390,1440]);
 await read('morning',now,'盘中');
 await read('expiredIndex',at('11:29:59'),'盘中');
 await read('break',at('11:30:00'),'时段待核');
 await read('pastBreak',at('11:30:20'),'时段待核');
 await read('readBreak',at('11:30:21'),'午休',true);
 await read('open',at('13:00:00'),'时段待核');
 const pm=at('13:00:01'),near=at('14:56:58'),end=at('14:59:58');
 await supply(pm,indexBatch(2,pm));
 await read('readAfternoon',pm,'盘中',true);
 await supply(near,indexBatch(3,near));
 await read('beforeAuction',near,'盘中',true);
 await read('auction',at('14:57:00'),'盘中');
 await supply(end,indexBatch(4,end));
 await read('preClose',end,'盘中',true);
 await read('close',at('15:00:00'),'时段待核');
 await read('pastClose',at('15:00:20'),'时段待核');
 await read('readClose',at('15:00:21'),'休市',true);
 // Inject a downgrade on this browser only. A successful HTTP status
 // cannot keep the old owner's DOM or let another read resume it.
 await both(async({p,width,errors})=>{
  const local=new URL(supplyPath,p.url()).href;
  let seen=false;
  await p.route(local,r=>{
   seen=true;
   const value=width===390?{sessionRole:'view',authenticated:false}:
     {sessionRole:'edit',authenticated:true,readOnly:true};
   return r.fulfill({status:200,json:value});
  });
  const denied=p.waitForResponse(r=>r.url()===local&&r.status()===200);
  await p.locator('#refreshNow').evaluate(el=>el.click());
  await denied;
  await p.getByText('进入绯曜',{exact:true}).first().waitFor();
  assert(seen);
  assert(await p.evaluate(()=>!localStorage.getItem('qd_device')&&!localStorage.getItem('qd_role')&&
    !document.querySelector('#poolList,#homeFocusNote,#identityName')&&!/600000/.test(document.body.textContent)));
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({label:'retired200',width,source:supplyPath,status:200,synthetic:true,pass:true}));
 });
}
function checkNetwork(){
 const network=os.networkInterfaces();
 assert.deepEqual(Object.keys(network),['lo'],'requires unshare -rn and only an isolated loopback');
 assert(network.lo.every(n=>n.internal));
}
async function main(){
 checkNetwork();
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'c03-pair-'));
 const clockFile=path.join(dir,'clock');
 const clock=t=>{fs.writeFileSync(clockFile+'.new',String(t));fs.renameSync(clockFile+'.new',clockFile);};
 clock(now);
 const x=await createFixture({count:0,enrolled:['pair'],clockFile,serverSource:source.replace(anchor,()=>setup+anchor)});
 let seq=0;
 async function supply(t,input){
  clock(t);
  const file=path.join(x.tmp,'test-input');
  fs.writeFileSync(file+'.tmp',JSON.stringify({seq:++seq,changes:input}));fs.renameSync(file+'.tmp',file);
  const ack=path.join(x.tmp,'ack-'+seq);
  for(let i=0;i<150&&!fs.existsSync(ack);i++)await wait(20);
  assert(fs.existsSync(ack));
 }
 const bad=[];
 const url='http://127.0.0.1:'+x.port;
 const viaDigest=process.argv.includes('--digest');
 const supplyPath=viaDigest?'/api/mobile-digest':'/api/state';
 try{
  const login=await x.relogin('pair');assert(login.body?.ok);
  const initial=indexClock?indexBatch(1,now):batch(1,now);
  await supply(now,initial);
  const browser=await chromium.launch({executablePath:process.env.FAYO_CHROME||'/usr/bin/chromium'});
  try{
   const views=await Promise.all([390,1440].map(async width=>{
    const mobile=width===390;
    const c=await browser.newContext({viewport:{width,height:mobile?844:920},hasTouch:mobile,isMobile:mobile,timezoneId:'Asia/Shanghai',serviceWorkers:'block'});
    await c.route('**/*',r=>new URL(r.request().url()).origin===url?r.continue():r.abort());
    const p=await c.newPage(),responses=[],errors=[],failed=[];
    if(viaDigest)await p.route(url+'/api/state',r=>{
     failed.push(r.request().method());
     return r.fulfill({status:503,json:{error:'isolated primary failure',ok:false}});
    });
    await p.addInitScript(tok=>{if(sessionStorage.pair)return;sessionStorage.pair='yes';localStorage.setItem('qd_device',tok);localStorage.setItem('qd_role','edit')},login.body.deviceToken);
    p.on('pageerror',e=>errors.push(e.name+': '+e.message.slice(0,70)));
    p.on('response',async r=>{
     if(new URL(r.url()).pathname!==supplyPath)return;
     try{const j=await r.json(),d=j.dashboard;
      responses.push({status:r.status(),edit:j.sessionRole==='edit',auth:j.authenticated,day:j.marketClock?.day,trading:j.marketClock?.trading,close:j.closeSession?.day,
        retained:j.snapshotRetained,frozen:j.marketFrozen,at:d?.observedAt,finished:d?.candidateDisplay?.finishedAt,pending:d?.candidateDisplay?.pending,
        count:d?.counts?.focused,index:d?.indices?.length,
        indexLimit:d?.indices?.find(x=>x.code==='0.399001')?.validUntil,
        version:d?.snapshotVersion?.slice(0,5),snapshotDay:d?.snapshotDay,
        bound:d?.candidateDisplay?.snapshotVersion===d?.snapshotVersion&&d?.candidateDisplay?.receivedAt===d?.observedAt,
        rows:d?.rows?.map(row=>({code:row.code,focused:row.focused,confirmed:row.currentSourceConfirmed,
         price:row.price,current:row.currentQuote?.price,review:row.quoteReview?.status,until:row.currentQuote?.validUntil,
         base:row.baseQuote?.price,quoteAt:row.currentQuote?.quoteAt}))});
     }catch{responses.push({status:r.status(),invalid:true});}
    });
    await p.clock.setFixedTime(now);p.setDefaultTimeout(8000);
    await p.goto(url+(mobile?'/m':'/'));
    await p.locator('#refreshCapsule').waitFor({state:'visible'});
    await p.waitForTimeout(450);
    const activate=async el=>mobile?el.tap():el.click();
    if(indexClock){
     await p.locator('#pauseBtn').evaluate(el=>el.click());
     return {width,p,c,failed,responses,errors};
    }
    await activate(p.locator('#homeFocusNote'));
    await p.locator('#view-opp').waitFor({state:'visible'});
    await p.waitForTimeout(450);
    async function tab(id){
     const el=p.locator('#poolTabs [data-pool-key="'+id+'"]').first();
     if(!await el.isVisible())await activate(el.locator('xpath=ancestor::details').locator('summary'));
     await activate(el);await p.waitForTimeout(270);
     assert(await p.locator('#poolList').isVisible());
    }
    async function read(label){
     const shown=await p.evaluate(mobile=>{
      const text=selector=>(document.querySelector(selector)?.textContent||'').replace(/\s+/gu,' ').trim();
      const face=document.querySelector('#poolList .face-quote');
      return {desk:text('#deskStampC03'),kpi:text('#kpiRow').slice(0,112),stamp:text('#poolStamp'),detail:text('#poolList').slice(0,360),
       poolDay:text('#poolSrc').match(/新鲜度 (\d{4}-\d{2}-\d{2})/)?.[1],
       home:text(mobile?'#homeStockList':'#dashOppRows').slice(0,180),count:text('#homeFocusNote'),
       error:document.querySelector('#degradeNote.show')?text('#degradeNote'):'',
       quote:text('#poolList [data-pool-observation]'),record:text('#poolList .sf-price .pr'),
       overflow:face?face.scrollWidth-face.clientWidth:0,
       active:document.querySelector('#poolTabs [data-pool-key].active')?.dataset.poolKey};
     },mobile);
     if(viaDigest)assert.ok(failed.length>0&&failed.every(m=>m==='GET'));
     const live=responses.at(-1),row=live?.rows?.[0]||{};
     const failures=[];
     const check=(ok,name)=>{if(!ok){failures.push(name);bad.push(width+' '+label+' '+name)}};
     check(!errors.length,'page error');
     check(live?.status===200&&live.auth&&live.edit,'session');
     check(shown.overflow<=1,'card overflow');
     return {label,width,live,row,shown,check,failures};
    }
    async function advance(t,auto=false){
     const r=p.waitForResponse(r=>new URL(r.url()).pathname===supplyPath,{timeout:14000});
     await p.clock.setFixedTime(t);
     if(!auto)await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
     await r;await p.waitForTimeout(420);
    }
    return {width,p,c,read,tab,activate,advance,responses,errors};
   }));
   const both=(fn)=>Promise.all(views.map(fn));

   if(indexClock){
    await checkIndexSessions({views,both,supply,clock,supplyPath,viaDigest});
    assert(!fs.existsSync(path.join(x.tmp,'deny-collection')));
    return;
   }
   async function verify(label,inspect){
    await both(async v=>{
     const result=await v.read(label);
     inspect(result);
     const {width,live,shown,failures}=result;
     console.log(JSON.stringify({label,width,live,shown,failures}));
    });
   }
   async function update(t,input,auto=false){
    await supply(t,input);
    await both(v=>v.advance(t,auto));
   }

   function sameDay({shown,live,check}){
    check(live.bound&&live.snapshotDay===live.day.replaceAll('-','')&&shown.poolDay===live.day,'selection day');
    check(shown.desk.includes('池日 '+live.day),'desktop day');
   }
   await verify('home-entry',r=>{
    const {shown,check}=r;
    sameDay(r);
    check(shown.active==='focused'&&shown.detail.includes('重点跟踪池'),'home destination');
   });
   await both(async v=>{
    await v.activate(v.p.locator('[data-go="home"]:visible').first());
    await v.activate(v.p.locator('[data-go="opp"]:visible').first());
   });
   // One published selection, changing display-only prices. Preserve the
   // actual cache order on retries and never overwrite the original record.
   function tick(t,price,pct,withdraw=false){
    const q={...initial.stocks[0],price,pct,quoteAt:t-1000,receivedAt:t-100,volume:200,amount:Math.round(price*20000)};
    return {...initial,quotes:withdraw?[q,{...q,withdrawn:true}]:[q]};
   }
   await both(v=>v.tab('focused'));
   const plus=tick(now+7000,10.5,5),minus=tick(now+14000,9.8,-2),revoke=tick(now+14000,9.8,-2,true),restore=tick(now+28000,10.9,9);
   for(const [label,offset,input,price] of [
    ['base',0,initial,10.2],['higher',7000,plus,10.5],['lower',14000,minus,9.8],
    ['conflict',21000,revoke,null],['conflict-retry',23000,minus,null],
    ['restored',28000,restore,10.9],['age-15000',42000,restore,10.9],
    ['age-15001',42001,restore,'base'],['age-600000',599000,restore,'base']
   ]){
    if(offset)await update(now+offset,input,offset===7000);
    await verify(label,({shown,live,row,check})=>{
     check(live.day===day&&live.at===initial.stocksAt&&live.count===1&&row.focused&&row.price===10.2,'same selection');
     check(shown.active==='focused'&&shown.record==='10.20'&&shown.detail.includes('原记录价 · 非即时确认'),'record');
     check(shown.count.includes('重点 1 只'),'retained membership');
     if(price===null){
      check(row.review==='conflict'&&row.current==null&&row.base==null,'withdrawal');
      check(!/10\.20|10\.50|9\.80/.test(shown.quote+shown.home),'withheld');
     }else if(price==='base'){
      check(row.current==null&&row.base===10.2,'source expiry');
      check(shown.quote.includes('10 分钟基础价 10.20')&&!shown.quote.includes('10.90')&&shown.home.includes('非即时'),'base only');
     }else{
      check(row.current===price&&now+offset-row.quoteAt<=15000,'original clock');
      check(shown.quote.includes('独立观察 '+price.toFixed(2))&&shown.quote.includes('未完成多源核验'),'independent price');
      check(shown.home.includes(price.toFixed(2))&&shown.home.includes('15 秒内 · 仅观察'),'home price');
     }
    });
   }
   function held({shown,live,check}){
    check(live.retained&&live.frozen,'retained batch');
    check(!/60000[01]/.test(shown.home+shown.detail)&&!shown.quote,'prior selection withheld');
    check(shown.stamp==='未判定'&&shown.count.includes('重点只数未判定'),'unknown');
   }
   await update(now+599001,restore);
   await verify('age-600001',held);
   {
     // No network reply is required to retire the price. Separate this
     // publication from the automatic first refresh above.
     const start=now+610000,fresh=batch(5,start);
     await update(start,fresh);
     const short={...fresh,quotes:[{...fresh.stocks[0],price:10.3,pct:3,quoteAt:start+1500,
       receivedAt:start+2400,volume:200,amount:206000}]};
     short.quotes[0].sourceReceipt={quality:{validUntil:start+3500}};
     await update(start+2500,short);
     await verify('short-receipt',({row,shown,check})=>{
      check(row.current===10.3&&row.until===start+3500,'short clock preserved');
      check(shown.quote.includes('独立观察 10.30')&&shown.home.includes('15 秒内 · 仅观察'),'new tick');
     });
     await update(start+3500,short);
     await verify('inclusive-supplier-bound',({shown,check})=>{
      check(shown.quote.includes('独立观察 10.30')&&shown.home.includes('15 秒内 · 仅观察'),'inclusive');
     });
     await both(async v=>{
      await v.c.setOffline(true);
      await v.p.clock.setFixedTime(start+3501);
      await v.p.waitForTimeout(1200);
     });
     await verify('expired-before-15s',({shown,check})=>{
      check(!shown.quote.includes('独立观察 10.30')&&shown.home.includes('非即时'),'supplier expiry');
      check(shown.record==='10.20'&&shown.count.includes('重点 1 只'),'membership unmodified');
     });
     await both(v=>v.c.setOffline(false));
     await update(start+4000,short);
     await verify('supplier-replay',({row,shown,check})=>{
      check(row.current==null&&!shown.quote.includes('独立观察 10.30')&&row.review==='conflict'&&shown.home.includes('报价待核')&&!shown.home.includes('15 秒内'),'no renewal from cache');
     });
    }


   // Test the index-independent branch and a valid index with no change
   // to the batch, code or quote timestamp. The ranked pool survives an
   // unfocus alone and loses the stock only when its source is withdrawn.
   const start=now+625000;
   for(const [n,t,tag,code] of [[2,start,'unindexed','600000'],[6,start+21000,'indexed','600001']]){
    const input=batch(n,t,code);
    await update(t,input);
    await both(v=>v.tab('focused'));
    const expect=(label,tab,focusCount,member)=>verify(tag+'-'+label,({shown,live,row,check})=>{
     check(live.day===day&&live.at===input.stocksAt&&live.version===input.stocksVersion.slice(0,5)&&
      live.index===(n===6?1:0)&&live.rows?.length===1&&row.code===code,'publication');
     check(live.count===focusCount&&row.focused===(focusCount===1)&&(row.confirmed!==false)===member,'supply');
     check(shown.active===tab&&shown.detail.includes(code)===(member&&(tab==='ranked'||focusCount===1)),'pool');
     check(shown.home.includes(code)===member,'home');
     check(shown.count.includes(focusCount==null?'重点只数未判定':'重点 '+focusCount+' 只'),'count');
     if(tab==='focused'&&focusCount===0){
      check(shown.stamp==='零命中','completed empty');
      check(shown.desk.includes('重点 0 只')&&!shown.desk.includes('重点 1 只'),'desktop count');
     }
     if(!member)check(shown.stamp==='未判定'&&!shown.quote,'unverified');
    });
    await expect('initial','focused',1,true);
    const changed=structuredClone(input);changed.candidatePool[0].focused=false;
    if(n===2)changed.candidateScanReceipt.finishedAt=t+600;
    await update(t+7000,changed,true);
    await expect('unfocus','focused',0,true);
    await both(v=>v.tab('ranked'));
    await expect('ranked','ranked',0,true);
    // Keep a different pool selected before using each shortcut. Opening
    // the directory alone must never substitute ranked for an empty watch.
    await both(async v=>{
     if(n===2){
      await v.activate(v.p.locator('[data-go="home"]:visible').first());
      await v.p.locator('#homeFocusNote').waitFor({state:'visible'});
      if(!(await v.p.locator('#homeFocusNote').innerText()).includes('重点 0 只'))bad.push(v.width+' visible home count');
      if(v.width===1440&&!(await v.p.locator('#deskStampC03').innerText()).includes('重点 0 只'))bad.push('1440 visible desk count');
      assert(await v.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await v.activate(v.p.locator('#homeFocusNote'));
     }else{
      await v.activate(v.p.locator('#searchBtn'));
      await v.p.locator('#searchInput').fill('重点跟踪');
      await v.activate(v.p.locator('#searchResults').getByText('功能：重点跟踪',{exact:true}));
     }
     await v.p.locator('#view-opp').waitFor({state:'visible'});
     await v.p.waitForTimeout(450);
    });
    await expect(n===2?'home-after-ranked':'search-after-ranked','focused',0,true);
    await both(v=>v.tab('ranked'));
    const withdrawn=structuredClone(changed);withdrawn.candidatePool[0].withdrawn=true;
    if(n===2)withdrawn.candidateScanReceipt.finishedAt=t+7100;
    await update(t+14000,withdrawn);
    await expect('revoke','ranked',null,false);
    await both(v=>v.tab('focused'));
    await expect('reopened','focused',null,false);
   }

   // Transport loss, automatic reconnect, then carry an old selection across
   // the next Shanghai open. A denied service response must retire both DOMs.
   const disconnect=start+45000;
   await update(disconnect,batch(9,disconnect));
   await verify('connected',({live,shown,row,check})=>{
    check(live.day===day&&row.code==='600000'&&shown.detail.includes(row.code)&&shown.home.includes(row.code),'visible');
   });
   async function offline(t){
    await both(async v=>{
     await v.c.setOffline(true);
     const fail=v.p.waitForEvent('requestfailed',{predicate:r=>new URL(r.url()).pathname===supplyPath});
     await v.p.clock.setFixedTime(t);
     await v.p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
     await fail;await v.p.waitForTimeout(480);
    });
   }
   await offline(disconnect+17000);
   await verify('offline',({shown,check})=>{
    check(shown.error.includes('无法连接服务')&&!shown.quote.includes('独立观察')&&shown.home.includes('非即时'),'not live');
   });
   const reconnect=disconnect+62000,fresh=batch(7,reconnect,'600001');
   await both(v=>v.c.setOffline(false));
   await update(reconnect,fresh,true);
   await verify('reconnected',({live,row,shown,check})=>{
    check(live.at===fresh.stocksAt&&row.code==='600001'&&shown.detail.includes(row.code)&&
      shown.home.includes(row.code)&&!/600000/.test(shown.home+shown.detail),'new publication');
   });

   // The retained morning quote is not a closing archive. A new afternoon
   // batch can publish to the still-open card, even before the index.
   const beforeLunch=Date.parse(day+'T11:29:58+08:00'),morning=batch(6,beforeLunch);
   await update(beforeLunch,morning);
   await verify('morning',r=>{
    const {live,shown,check}=r;
    sameDay(r);
    check(live.trading&&!live.frozen&&shown.detail.includes('600000'),'morning selection');
   });
   await both(async v=>{
    await v.c.setOffline(true);
    await v.p.clock.setFixedTime(beforeLunch+2000);
    await v.p.waitForTimeout(1200);
   });
   await verify('lunch-disconnected',({shown,check})=>{
    check(!shown.quote.includes('独立观察')&&!shown.home.includes('15 秒内 · 仅观察'),'lunch withdrawal');
   });
   await both(v=>v.c.setOffline(false));
   await update(beforeLunch+2000,morning);
   await verify('lunch-exact',r=>{
    held(r);
    r.check(!r.shown.quote.includes('独立观察')&&!r.shown.home.includes('15 秒内 · 仅观察'),'lunch withdrawal');
   });
   await update(beforeLunch+60000,morning);
   await verify('lunch',r=>{
    held(r);
    r.check(r.live.day===day&&!r.live.close&&!r.shown.desk.includes('休市快照'),'no close receipt');
   });
   const pm=Date.parse(day+'T13:00:30+08:00'),afternoon=batch(9,pm,'600001');
   const published=({live,shown,check})=>check(live.day===day&&live.trading&&live.at===afternoon.stocksAt&&
     shown.detail.includes('600001')&&shown.home.includes('600001')&&shown.count.includes('重点 1 只'),'afternoon selection');
   await update(pm,afternoon);
   await verify('afternoon',published);
   const unavailable=({shown,check})=>{
    check(shown.error.includes('无法连接服务'),'offline');
    check(!/60000[01]/.test(shown.detail+shown.home)&&!shown.quote,'no current selection');
    check(shown.count.includes('重点只数未判定')&&shown.stamp==='未判定'&&
     ![shown.desk,shown.kpi].some(v=>v.includes('重点 1 只')),'unknown counts');
   };
   await offline(pm-7000);
   await verify('clock-before-receipt',unavailable);
   await both(v=>v.c.setOffline(false));
   await update(pm+6000,afternoon);
   await verify('clock-restored',published);
   await offline(pm+45000);
   await verify('offline-same-day',r=>{
    published(r);
    r.check(!r.shown.quote.includes('独立观察')&&r.shown.home.includes('非即时'),'retained not live');
   });
   const next=now+86400000;
   await offline(next);
   await verify('offline-next-open',unavailable);
   await both(v=>v.tab('ranked'));
   await verify('offline-ranked',unavailable);
   await both(v=>v.tab('focused'));
   await verify('offline-reopened',unavailable);
   await both(v=>v.c.setOffline(false));
   await update(next,afternoon);

   await verify('next-open',r=>{
    held(r);
    r.check(r.live.day==='2026-12-29'&&r.live.at===afternoon.stocksAt,'prior day preserved');
   });
   await both(v=>v.tab('ranked'));
   await verify('ranked-prior',held);
   const today=batch(8,next+12000);
   await update(next+12000,today);
   await verify('next-live',r=>{
    const {row,shown,live,check}=r;
    sameDay(r);
    check(live.day==='2026-12-29'&&live.at===today.stocksAt&&row.code==='600000'&&
     shown.detail.includes(row.code)&&shown.home.includes(row.code)&&!/600001/.test(shown.home+shown.detail),'new day');
   });
   const owner=await x.relogin();assert(owner.body?.ok);
   const id=require('node:crypto').createHash('sha256').update(login.body.deviceToken).digest('hex');
   const denied=await x.request('/api/lock/revoke','POST',{confirm:true,id},owner.body.token);
   assert.equal(denied.body?.revoked,1);
   await both(async v=>{
    const denied=v.p.waitForResponse(r=>new URL(r.url()).pathname===supplyPath&&r.status()===403);
    await v.p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await denied;
    await v.p.getByText('进入绯曜',{exact:true}).first().waitFor();
    const locked=await v.p.evaluate(()=>!localStorage.getItem('qd_device')&&!document.querySelector('#poolList')&&
     !/60000[01]/.test(document.body.textContent));
    assert(locked);assert.deepEqual(v.errors,[]);
    console.log(JSON.stringify({label:'retired',width:v.width,status:403,locked}));
   });
  }finally{await browser.close();}
  assert(!fs.existsSync(path.join(x.tmp,'deny-collection')));
 }finally{await x.close();fs.rmSync(dir,{recursive:true,force:true});}
 assert.deepEqual(bad,[]);
}
main().catch(e=>{console.error(e.stack?.slice(0,800));process.exitCode=1;});
