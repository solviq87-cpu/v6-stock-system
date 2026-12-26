'use strict';
// Replay only the original archived rows retained by verify_auction199.py.
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const {chromium}=require('playwright');
const path=require('node:path'),assert=require('node:assert/strict'),fs=require('node:fs');
async function run(){
 const source=fs.readFileSync(path.resolve(__dirname,'../../docs/validation/fayo-1149-auction199.json'));
 const {rows}=JSON.parse(source);
 const f=await createFixture({count:0});
 let browser;
 try{
  if(process.argv.includes('--daily')){
   const raw=fs.readFileSync(process.argv.at(-1)),k=JSON.parse(raw);
   const [signal,next]=k.rows.slice(-2);
   assert.equal(k.code,'600036');assert.equal(signal.date,'2026-12-18');assert.equal(next.date,'2026-12-21');
   const dir=path.join(f.tmp,'.kline_cache');fs.mkdirSync(dir,{recursive:true});
   fs.writeFileSync(path.join(dir,k.code+'.json'),raw);
   const route='/api/review-detail?code='+k.code+'&date=20261218';
   const receipts=[];
   for(const role of ['edit','view']){
    const token=role==='edit'?f.token:f.viewerToken;
    const get=async url=>(await f.request(url,'GET',null,token)).body;
    const data=await get(route),result=data.nextDayK;
    assert.equal(result?.available,true,JSON.stringify(data).slice(0,300));
    assert.equal(result.date,'20261221');
    for(const key of ['open','high','low','close'])assert.equal(result[key],next[key]);
    assert.ok(Math.abs(result.pct-(next.close/signal.close-1)*100)<1e-9);
    assert.equal(data.missingReason,null);
    for(const bad of [route+'&date=20261217',route+'&code=600000',route.replace('1218','1219')])
     assert.equal((await get(bad)).ok,false);
    receipts.push({role,result});
   }
   console.log(JSON.stringify({code:k.code,sourceHash:require('node:crypto').createHash('sha256').update(raw).digest('hex'),
    signalDay:signal.date,signalClose:signal.close,receipts,auctionSignal:false},null,2));return;
  }
  fs.writeFileSync(path.join(f.tmp,'auction_log.json'),JSON.stringify(rows));
  const mature=process.argv.includes('--mature'),daily=new Map();
  if(mature){
   const dir=path.join(f.tmp,'.kline_cache');fs.mkdirSync(dir,{recursive:true});
   for(const {code,date} of rows){
    const raw=fs.readFileSync(path.join(process.argv.at(-1),code+'.json')),k=JSON.parse(raw);
    const [signal,next]=k.rows.slice(-2);
    assert.equal(k.code,code);assert.equal(k.src,'tx');assert.equal(k.adjust,'qfq');
    assert.equal(signal.date.replaceAll('-',''),date);assert.equal(next.date,'2026-12-22');
    assert.ok(k.receivedAt>=Date.parse('2026-12-22T15:10:00+08:00')&&k.receivedAt<=Date.now());
    fs.writeFileSync(path.join(dir,code+'.json'),raw);
    const bar=r=>({date:r.date.replaceAll('-',''),open:r.open,high:r.high,low:r.low,close:r.close});
    daily.set(code,{signal:bar(signal),next:bar(next),pct:100*(next.close/signal.close-1),
     receivedAt:k.receivedAt,hash:require('node:crypto').createHash('sha256').update(raw).digest('hex')});
   }
  }
  const origin='http://127.0.0.1:'+f.port,views=[],errors=[];
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  const menu=process.argv.includes('--menu');
  for(const [route,width,role,token] of menu?[['/',1440,'view',f.viewerToken],['/m',390,'edit',f.token]]:[['/',1440,'edit',f.token],['/m',390,'view',f.viewerToken]]){
   const page=await browser.newPage({serviceWorkers:'block',viewport:{width,height:900},hasTouch:width===390});
   page.setDefaultTimeout(10000);
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   await page.addInitScript(({token,role})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role',role);},{token,role});
   await page.goto(origin+route,{waitUntil:'domcontentloaded'});
   if(menu){
    await page.locator('[data-go="review"]:visible').first().click();
    const entry=page.locator('.track-card[data-anchor="card-C04"]');
    if(width===390)await entry.tap();else await entry.click();
    await page.waitForFunction(()=>{
     const rect=document.querySelector('#card-C04')?.getBoundingClientRect();
     return rect?.height>0&&rect.top<innerHeight&&rect.bottom>0;
    });
   }else await page.locator('[data-go="opp"]:visible').first().click();
   const counts={},modal=page.locator('#modalBody');
   await page.locator('#auctionRows [data-auction-code]').first().waitFor();
   assert.equal(await page.locator('#auctionRows [data-auction-code]').count(),rows.length);
   if(mature){
    const receipt=[],pct=(v,n)=>(v>=0?'+':'')+v.toFixed(n)+'%';
    const open=async tr=>{
     const [a,b]=await Promise.all(['auction-review','review-detail'].map(k=>page.waitForResponse(r=>r.url().startsWith(origin+'/api/'+k+'?'))).concat(width===390?tr.tap():tr.click()));
     await modal.locator('[data-auction-minutes]').waitFor();
     return [await a.json(),await b.json()];
    };
    for(const row of rows){
     const tr=page.locator('#auctionRows [data-auction-code="'+row.code+'"]'),k=daily.get(row.code);
     assert.equal(await tr.getAttribute('data-auction-date'),row.date);
     assert.equal(await tr.locator('td').nth(2).textContent(),row.auctionSignalEvidence.price.toFixed(2));
     assert.equal(await tr.locator('td').nth(3).textContent(),k.next.close.toFixed(2),row.code);
     assert.equal(await tr.locator('td').last().textContent(),pct(k.pct,1));
     if(!receipt.length){
      await page.route('**/api/review-detail?*',r=>r.abort(),{times:1});
      await tr.click();
      await modal.getByText(/未完成交叉核对/).waitFor();
      await page.locator('#modalOk').click();
     }
     const [a,b]=await open(tr);
     for(const d of [a,b]){assert.equal(d.code,row.code);assert.equal(d.date,row.date);}
     assert.equal(a.outcome.pending,false);assert.equal(b.nextDayK.available,true);
     assert.equal(b.missingReason,null);assert.ok(Math.abs(b.nextDayK.pct-k.pct)<1e-9);
     assert.ok(Math.abs(a.outcome.closePct*100-k.pct)<1e-9);
     const text=await modal.innerText();
     for(const [label,bar,data] of [['信号日',k.signal,a.sigDay],['次交易日',k.next,a.outcome]]){
      for(const [key,value] of Object.entries(bar)){
       assert.equal(data[key],value);
       if(bar===k.next)assert.equal(b.nextDayK[key],value);
      }
      assert.ok(text.includes(label+' '+bar.date+' · 开 '+bar.open.toFixed(2)+' 高 '+bar.high.toFixed(2)+' 低 '+bar.low.toFixed(2)+' 收 '+bar.close.toFixed(2)),text.slice(0,210));
     }
     assert.ok(text.includes(pct(k.pct,2)+'（未扣费）'));
     assert.doesNotMatch(text,/未完成交叉核对|复盘日线缺档|次日表现待核验/);
     await page.locator('#modalOk').click();
     receipt.push(row.code);
    }
    views.push({route,width,role,receipt,outageRecovered:true,menu});
    await page.close();continue;
   }
   if(process.argv.includes('--boundaries')){
    const [first,second]=rows.map(row=>row.code);
    const choose=code=>page.locator('#auctionRows [data-auction-code="'+code+'"]').click();
    const endpoint='**/api/auction-review?*';
    let release,held;
    const gate=new Promise(resolve=>release=resolve);
    const started=new Promise(resolve=>held=resolve);
    await page.route(endpoint,async route=>{
     const reply=await route.fetch();
     if(new URL(route.request().url()).searchParams.get('code')===first){held();await gate;}
     await route.fulfill({response:reply});
    });
    await choose(first);
    await started;
    await choose(second);
    await modal.locator('[data-auction-minutes]').waitFor();
    assert.ok((await page.locator('#modalTitle').innerText()).includes(second));
    await page.locator('#modalOk').click();
    const old=page.waitForResponse(r=>r.url().includes('/api/auction-review?code='+first));
    release();await (await old).finished();
    await page.unroute(endpoint);
    await page.route(endpoint,async route=>{
     const reply=await route.fetch(),body=await reply.json();
     body.signal.code=first;
     await route.fulfill({response:reply,json:body});
    });
    await choose(second);
    await page.locator('#toast').filter({hasText:'竞价复盘证券或交易日不符'}).waitFor();
    assert.equal(await page.locator('#modalBack.open').count(),0);
    views.push({route,width,role,delayed:first,selected:second,mismatchedSignalRejected:true});
    continue;
   }
   for(const row of rows){
    const tr=page.locator('#auctionRows [data-auction-code="'+row.code+'"]');
    assert.equal(await tr.getAttribute('data-auction-date'),row.date);
    assert.equal(await tr.locator('td').nth(2).textContent(),row.auctionSignalEvidence.price.toFixed(2));
    assert.equal(await tr.locator('td').last().textContent(),'未知');
    const [res]=await Promise.all([page.waitForResponse(r=>r.url().startsWith(origin+'/api/auction-review?')),tr.click()]);
    const d=await res.json();
    assert.equal(d.code,row.code);assert.equal(d.date,row.date);assert.equal(d.outcome.pending,true);
    const panel=modal.locator('[data-auction-minutes]');
    await panel.waitFor();
    assert.match(await modal.innerText(),/次日表现待核验/);
    assert.match(await modal.innerText(),/复盘日线缺档/);
    assert.ok((await page.locator('#modalTitle').innerText()).includes(row.code));
    const bars=row.ticks?.bars;
    assert.equal(await panel.locator('svg circle').count(),bars?.length??0);
    if(bars){
     await panel.locator('summary').click();
     const cells=await panel.locator('tbody tr').evaluateAll(a=>a.map(x=>Array.from(x.cells,c=>c.textContent)));
     assert.deepEqual(cells,bars.map(b=>[b.t,b.price,b.high,b.low].map(String)));
    }else assert.match(await panel.innerText(),/未留存/);
    counts[row.code]=bars?.length??null;
    await page.locator('#modalOk').click();
   }
   views.push({route,width,role,counts});
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({sourceHash:require('node:crypto').createHash('sha256').update(source).digest('hex'),pendingOnly:!mature,views,...(mature?{source:"tx",adjust:"qfq",daily:Object.fromEntries(daily)}:{})},null,2));
 }finally{await browser?.close();await f.close();}
}
run().catch(e=>{console.error(e.stack);process.exitCode=1;});
