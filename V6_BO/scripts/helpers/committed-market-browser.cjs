'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {createPublishedMarketFixture}=require('../../tests/helpers/published-market-fixture');
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
module.exports=async function committedMarketBrowser(browser){
 const f=await createPublishedMarketFixture({enrolled:['l38-browser-second']}),readers=[],cases=[],requests={};
 const origin='http://127.0.0.1:'+f.port,assets=new Map(),assetReads=[];
 const out=process.env.V6_UI_QA_DIR;
 async function openReader(width,token){
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await context.addInitScript(({token,now})=>{
   localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');globalThis.__publishedMarketClock=now;
   const D=Date;globalThis.Date=class extends D{constructor(...args){super(...(args.length?args:[globalThis.__publishedMarketClock]));}static now(){return globalThis.__publishedMarketClock;}};
  },{token,now:f.now});
  const page=await context.newPage(),errors=[];page.setDefaultTimeout(12000);
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{const p=new URL(request.url()).pathname;if(p.startsWith('/api/'))requests[p]=(requests[p]||0)+1;});
  page.on('response',response=>{
   const p=new URL(response.url()).pathname;
   if(['/nova/app.js','/nova/market.js','/nova/market-evidence.js','/nova/client.js'].includes(p))
    assetReads.push(response.body().then(body=>assets.set(width+':'+p,hash(body))));
  });
  await page.goto(origin+'/nova/index.html'+'#/opportunities/focused');
  const card=page.locator('.fy-pool-board .fy-stock-card').first();
  await card.waitFor();
  const reader={context,page,card,width,errors};readers.push(reader);return reader;
 }
 async function refresh(reader){
  await reader.page.evaluate(now=>{globalThis.__publishedMarketClock=now;},f.now);
  await reader.page.getByRole('button',{name:'刷新云端数据',exact:true}).click();
 }
 async function verify(reader,current,retained=null){
  await reader.card.locator('[data-price-role="current"] strong').filter({hasText:current}).waitFor();
  assert.equal(await reader.card.locator('[data-price-role="current"] strong').innerText(),current);
  assert.equal(await reader.card.locator('[data-price-role="record"] strong').innerText(),'8.25');
  assert.match(await reader.card.innerText(),/前复权口径/);
  const state=await reader.page.evaluate(async endpoint=>{
   const response=await fetch(endpoint,{headers:{Authorization:'Bearer '+localStorage.getItem('qd_device')},cache:'no-store'});
   if(!response.ok)throw Error('actual authority read failed');return response.json();
  },reader.width===390?'/api/mobile-digest':'/api/state');
  const commit=f.commit();
  // A fully unusable market batch advances durable acquisition, but only
  // the last good display generation may be served, explicitly frozen.
  if(retained){
   assert.equal(f.receipt().saved,true);
   assert.equal(f.receipt().status.consumerVersion,commit.snapshotVersion);
   assert.notEqual(commit.snapshotVersion,retained.snapshotVersion);
   assert.ok(commit.at>retained.at);
   assert.equal(state.isSnapshot,true);
   assert.equal(state.dashboard.snapshotRetained,true);
   assert.equal(state.dashboard.marketFrozen,true);
  }
  const expected=retained||commit;
  assert.equal(state.dashboard.snapshotVersion,expected.snapshotVersion);
  assert.equal(state.stocksAt,expected.at);
  assert.deepEqual(reader.errors,[]);
  return {version:state.dashboard.snapshotVersion,stocksAt:state.stocksAt,row:state.dashboard.rows.find(r=>r.code==='600000')};
 }
 try{
  const unconfirmed=await f.request('/api/lock/unlock','POST',{role:'edit',password:f.password,fp:'l38-browser-second',name:'isolated-second'},'');
  assert.equal(unconfirmed.body.ok,false);
  assert.equal(unconfirmed.body.code,'OTP_CHANNEL_UNAVAILABLE');
  assert.equal(unconfirmed.body.token,undefined);
  const second=await f.relogin('l38-browser-second','isolated-second');
  assert.equal(second.body?.ok,true);assert.notEqual(second.body.token,f.token);
  const mobile=await openReader(390,f.token),desktop=await openReader(1440,second.body.token);
  const first=await Promise.all(readers.map(r=>verify(r,'14.56')));assert.deepEqual(first[0],first[1]);
  const initial=f.commit().snapshotVersion;
  if(out){fs.mkdirSync(out,{recursive:true});for(const r of readers)await r.card.screenshot({path:path.join(out,'l38-original-publisher-'+r.width+'.png')});}
  await f.publish({price:99,failWrite:true});assert.equal(f.receipt().saved,false);
  for(const r of readers){await refresh(r);await verify(r,'14.56');}
  assert.equal(f.commit().snapshotVersion,initial);
  await f.publish({price:15.67});
  for(const r of readers){await refresh(r);await verify(r,'15.67');}
  assert.notEqual(f.commit().snapshotVersion,initial);
  cases.push({kind:'original durable publisher to two authenticated HTTP readers and real DOM',widths:[390,1440],sameCommittedFields:true,failedWriteRetainedPrevious:true,updatedPrice:15.67,recordPrice:8.25});
  const lastValid=f.commit();
  for(const mode of ['withdrawn','future','missing']){
   await f.publish({mode});
   for(const r of readers){await refresh(r);const value=await verify(r,'待核验',lastValid);assert.equal(value.row.currentQuote,null);}
  }
  await mobile.context.close();readers.splice(readers.indexOf(mobile),1);
  await f.publish({price:16.78});await refresh(desktop);await verify(desktop,'16.78');
  f.advance(16000);await refresh(desktop);await verify(desktop,'待核验');
  const resumed=await openReader(390,f.token);await verify(resumed,'待核验');
  const last=await Promise.all(readers.map(r=>verify(r,'待核验')));assert.deepEqual(last[0],last[1]);
  cases.push({kind:'source invalidity and independent refresh/reopen',withdrawn:'unknown',future:'unknown',missing:'unknown',expired:'unknown',otherClientOffline:true,historyPreserved:true});
  await Promise.all(assetReads);
  for(const width of [390,1440])for(const file of ['app.js','market.js','market-evidence.js','client.js']){
   const key=width+':/nova/'+file;
   assert.equal(assets.get(key),hash(fs.readFileSync(path.join(__dirname,'../../public/nova',file))),key);
  }
  return {scope:'original durable writer, original authenticated HTTP and actual nova assets; isolated synthetic source only',cases,
   sourceAssets:Object.fromEntries(assets),requestCounts:requests,pageErrors:readers.flatMap(r=>r.errors)};
 }finally{for(const r of readers)await r.context.close();await f.close();}
};
