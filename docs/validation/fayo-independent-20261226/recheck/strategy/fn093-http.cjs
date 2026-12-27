'use strict';
// Run against fresh localhost owner sandbox. Uses native HTTP handlers and previously received source bytes only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),z=require('node:zlib'),http=require('node:http'),net=require('node:net'),os=require('node:os'),{spawn}=require('node:child_process');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-learning-'));
const source=process.cwd(),out=process.argv[2];
const req=require('node:module').createRequire(path.join(source,'server.js'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise((resolve,reject)=>{const s=net.createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
const D=process.env.FAYO_PRIVATE;
const {chromium}=require('playwright'),{pathToFileURL}=require('node:url');
const raw=fs.readFileSync(path.join(D,'fn093/input.json'));
const facts=JSON.parse(fs.readFileSync(path.join(__dirname,'fn093-data.json')));
assert.equal(sha(raw),facts.privateFileSha256);
const input=JSON.parse(raw),api='/api/research/public-factors';
const sourceHashes=Object.fromEntries(['public/nova/tianshu.html','src/strategy/public-factor-features.js','strategies/public-research-factors.json','src/server/public-factor-job.js','public/nova/research.js','public/nova/phoenix-business-readouts.mjs','server.js'].map(k=>[k,sha(fs.readFileSync(k))]));
const result={pin:facts.pin,sourceHashes,observedAt:input.observedAt,runAt:new Date().toISOString(),controls:{},browser:[],scope:'Ephemeral owner, localhost only. Two Chromium layouts, not physical devices.'};
let browser;
const owner=crypto.randomBytes(32).toString('hex');
let server,port,log='';
const request=(name,api='/api/learn-status',body)=>new Promise((resolve,reject)=>{
 const q=body===undefined?'':JSON.stringify(body);
 const request=http.request({hostname:'127.0.0.1',port,path:api,method:body?'POST':'GET',headers:{Authorization:'Bearer '+owner,...(body?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(q)}:{})},timeout:25000},res=>{
   let all='';res.on('data',b=>all+=b);res.on('end',()=>{try{
    assert(!all.includes(owner));
    const r={api,method:body?'POST':'GET',requestSha256:sha(q),status:res.statusCode,cache:res.headers['cache-control'],responseSha256:sha(all),response:JSON.parse(all)};
    resolve(r);
   }catch(e){reject(e);}});
 });
 request.on('error',reject);request.on('timeout',()=>request.destroy(new Error('Local HTTP timeout')));request.end(q);
});
const stop=async()=>{if(server&&server.exitCode===null&&server.signalCode===null){const done=new Promise(r=>server.once('exit',r));server.kill('SIGKILL');await done;}};
async function start(){
 port=await freePort();server=spawn(process.execPath,['--require',path.join(tmp,'offline.cjs'),'server.js'],{cwd:tmp,env:{PORT:String(port),HOST:'127.0.0.1',QD_CLOUD:'1',V6_ISOLATED_BOOT_SMOKE:'1',HOME:tmp,TZ:'Asia/Shanghai',PATH:process.env.PATH,LANG:'C.UTF-8',TMPDIR:tmp},stdio:['ignore','pipe','pipe']});
 server.stdout.on('data',b=>log+=b);server.stderr.on('data',b=>log+=b);
 for(let i=0;i<200;i++){
  if(server.exitCode!==null)throw Error('isolated sandbox exited');
  try{if((await request(null)).response.ok)return;}catch{}await pause(40);
 }
 throw Error('Owner sandbox failed to start');
}
const save=(f,obj)=>fs.writeFileSync(path.join(tmp,f),JSON.stringify(obj));
(async()=>{
 try{
  for(const p of ['src','scripts','strategies','public','config','package.json'])fs.cpSync(path.join(source,p),path.join(tmp,p),{recursive:true});
  for(const f of fs.readdirSync(source))if(f.endsWith('.js'))fs.copyFileSync(path.join(source,f),path.join(tmp,f));
  const salt=crypto.randomBytes(16).toString('hex');
  save('access.json',{salt,hash:crypto.scryptSync(crypto.randomBytes(24),salt,32).toString('hex'),devices:{[sha(owner)]:{role:'edit',ts:Date.now()}}});
  fs.writeFileSync(path.join(tmp,'offline.cjs'),`const deny=()=>{require('node:fs').appendFileSync('denied','blocked\\n');throw Error('network disabled')};
for(const n of ['node:http','node:https'])require(n).get=require(n).request=deny;
global.fetch=deny;require('node:net').Socket.prototype.connect=deny;require('node:dgram').createSocket=deny;`);
  await start();
  const h=await request(null,api,input),r=h.response.result,baseline=r.observations;
  assert.equal(h.status,200);assert.match(h.cache,/no-store/);assert.equal(r.batchSha256,h.requestSha256);
  assert.equal(r.catalog.length,4);assert.equal(baseline.length,2);
  const f=req('./src/strategy/public-factor-features.js'),w=req('./src/server/public-factor-job.js');
  assert.deepEqual(w.analyzePublicFactors(input),r);
  const job=await w.runPublicFactorJob(input);
  assert.deepEqual(job.result,r);
  const {publicFactorRows}=await import(pathToFileURL(path.resolve('public/nova/phoenix-business-readouts.mjs')).href);
  const projected=publicFactorRows({publicFactors:h.response});
  result.direct={http:h.status,cache:h.cache,batch:r.batchSha256,response:h.responseSha256,workerAndDirectEqual:true,catalog:r.catalog.map(q=>q.id),stocks:{}};
  for(let i=0;i<2;i++){
   const ob=baseline[i],symbol=ob.symbol;
   for(const x of [r,ob])for(const key of ['canTrade','autoPromotion','productionWeightsChanged'])assert.equal(x[key],false);
   assert.equal(ob.verifiedLive,false);
   const optional=f.featureObservation(input.stocks[i],{...input,includeTrend:true}),expected=facts.stocks[symbol].expected;
   assert.equal(optional.status,'available');assert.equal(ob.status,'available');assert.equal(ob.provenance.sessions,21);
   const diffs={};let displayed=0;
   for(const [name,x] of Object.entries(expected)){
    const y=optional.values[name];assert.ok(Number.isFinite(y));
    if(name!=='qlib_sumd20'){
     assert.equal(ob.values[name],y);
     assert(projected.some(row=>row[0].includes(symbol)&&row[1].includes(name+' '+y)));
     displayed++;
    }else assert(!Object.hasOwn(ob.values,name));
    diffs[name]=Math.abs(x-y);
    assert(diffs[name]<=(name==='amihud_illiq20_rmb'?1e-23:1e-12));
   }
   result.direct.stocks[symbol]={inputSha256:ob.provenance.inputSha256,values:ob.values,extendedTrend:optional.values.qlib_sumd20,absDifferenceToPython:diffs,readoutByDirectResultInjection:displayed};
  }
  const mutate=edit=>{const p=structuredClone(input),s=p.stocks[1];edit(s.bars.at(-1),s.factorMetadata,s,p);return p;};
  const cases={
   missing:b=>delete b.amount,estimate:b=>b.amountMethod='estimated',nonRMB:b=>b.amountUnit='wan',raw:(b,m)=>m.priceAdjustment='unadjusted',lots:(b,m)=>m.volumeUnit='lots',
   mixedBar:b=>b.volumeUnit='lots',lateBar:b=>b.availableAt++,lateAdjustment:(b,m)=>m.adjustmentAsOf++,lateStock:(b,m,s,p)=>s.receivedAt=p.observedAt+1,
   gap:(b,m,s)=>s.bars.splice(10,1),lateVintage:(b,m,s,p)=>p.observedAt=Date.parse('2026-12-18T15:30:00+08:00'),duplicate:(b,m,s,p)=>p.stocks.push(s),
   extraFuture:(b,m,s,p)=>s.bars.push({date:'2026-12-21',close:-1,availableAt:p.observedAt+1}),
   conflictStockVolume:(b,m,s)=>s.volumeUnit='lots',conflictStockPrice:(b,m,s)=>s.priceAdjustment='unadjusted',conflictStockAmount:(b,m,s)=>s.amountUnit='wan',
   declaredParentTime:(b,m,s,p)=>p.receivedAt=p.observedAt+1,declaredParentAmount:(b,m,s,p)=>p.amountMethod='estimated'
  };
  for(const [name,fn]of Object.entries(cases)){
   const q=await request(null,api,mutate(fn)),v=q.response.result,obs=v?.observations[1];
   result.controls[name]={http:q.status,batchChanged:v&&v.batchSha256!==r.batchSha256,second:obs?.status,secondCount:obs&&Object.values(obs.values).filter(Number.isFinite).length,reasons:obs?.reasons,secondHashSame:obs?.provenance?.inputSha256===baseline[1].provenance.inputSha256,firstHashSame:v?.observations[0].provenance?.inputSha256===baseline[0].provenance.inputSha256};
   if(name==='duplicate'){assert.equal(q.status,422);continue;}
   assert.equal(q.status,200);
   if(['missing','estimate','nonRMB'].includes(name)){assert.equal(obs.status,'partial');assert.equal(obs.values.amihud_illiq20_rmb,null);}
   else if(name==='extraFuture')assert.deepEqual(obs,baseline[1]);
   else if(!/^(declared|conflict)/.test(name))assert.equal(obs.status,'unavailable');
  }
  for(const [tag,key,scale]of [['mixedCNY','amount',1/10000],['mixedQFQ','price',1],['mixedShares','volume',.01]]){
   const p=mutate((b,m,s)=>{
    if(key==='amount'){
     s.amountUnit='wan';for(const row of s.bars)row.amount=Number((row.amount*scale).toFixed(2));
    }else if(key==='price'){
     s.priceAdjustment='unadjusted';
     for(const row of s.bars)if(row.date<'2026-12-18')for(const k of ['open','high','low','close'])row[k]=Number((row[k]+25.60).toFixed(2));
    }else{
     s.volumeUnit='lots';for(const row of s.bars)row.volume=Math.round(row.volume*scale);
    }
   });
   const z=await request(null,api,p),ob=z.response.result?.observations[1];
   result.controls[tag]={http:z.status,batch:z.response.result?.batchSha256,status:ob?.status,values:ob?.values,reasons:ob?.reasons,amountRatio:ob?.values.amihud_illiq20_rmb==null?null:ob.values.amihud_illiq20_rmb/baseline[1].values.amihud_illiq20_rmb};
  }
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--disable-background-networking','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  const origin='http://127.0.0.1:'+port;
  result.engine=browser.version();
  for(const width of [1440,390]){
   const trial={width,requests:0,iterations:[],externalBlocked:0,unsafeBlocked:0,errors:0};
   const context=await browser.newContext({viewport:{width,height:width===390?844:900},timezoneId:'Asia/Shanghai',isMobile:width===390,hasTouch:width===390,serviceWorkers:'block'});
   await context.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.origin!==origin){trial.externalBlocked++;return route.abort();}
    if(u.searchParams.get('force')==='1'||(!['GET','HEAD'].includes(route.request().method())&&u.pathname!==api)||u.pathname.startsWith('/api/')&&/notify|dispatch|feishu|push|publish/i.test(u.pathname)){console.log('Stopped',u.pathname);trial.unsafeBlocked++;return route.abort();}
    if(u.pathname===api)trial.requests++;
    return route.continue();
   });
   await context.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit')},owner);
   const page=await context.newPage();
   page.setDefaultTimeout(14000);page.on('pageerror',()=>trial.errors++);
   try{
    await page.goto(origin+(width===390?'/m':'/'),{waitUntil:'domcontentloaded'});
    await page.locator('#bootStatus').waitFor({state:'detached',timeout:35000});
    assert((await page.locator('#identityName').innerText()).includes('编辑'));
    let menu=page.locator('.desk-side');
    if(!await menu.isVisible()){await page.locator('#menuBtn').click();menu=page.locator('#sideDrawer');}
    const anchor='[data-go="research"][data-anchor="card-C21"]';
    const group=menu.locator('.dgroup').filter({has:page.locator(anchor)}).first().locator('.dgroup-head');
    if(await group.getAttribute('aria-expanded')!=='true')await group.click();
    await menu.locator(anchor).first().click();
    const [runtime]=await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname==='/api/research/learning-runtime'),page.locator('[data-card-load="C21"]').first().click()]);
    assert.equal(runtime.status(),200);
    const display=page.locator('#cardData-C21');
    await display.getByText(/未执行计算/).first().waitFor();
    const text21=await display.innerText();assert.equal(trial.requests,0);
    trial.c21={landing:width===390?'/m':'/',catalogIds:r.catalog.filter(f=>text21.includes(f.id)).length,notesExplicit:text21.includes('未执行计算'),automaticCalls:trial.requests};
    const bridge=await page.evaluate(x=>window.TianShuAPI.research.publicFactors(x),input);
    assert.equal(bridge.status,'ok');assert.deepEqual(bridge.data.result,r);assert.equal(trial.requests,1);
    trial.c21.explicitServiceOnly={status:bridge.status,batch:bridge.data.result.batchSha256,valuesEqual:true};
    const jump=page.locator('#card-C21').getByRole('link',{name:'打开因子工作台',exact:true});
    trial.c21.destination=await jump.getAttribute('href');assert.equal(trial.c21.destination,'/nova/index.html#/lab/strategies?focus=factors');
    await jump.click();
    await page.waitForURL(origin+trial.c21.destination);
    const btn=page.getByRole('button',{name:'计算公开因子',exact:true}),file=page.getByLabel('公开因子输入',{exact:true});
    await btn.waitFor();assert.equal(trial.requests,1);trial.autoOnNavigation=0;
    const scope=page.locator('.fy-signal-research-bench').filter({has:btn});
    for(const [tag,body]of [['original',input],['missing',mutate(cases.missing)],['restored',input]]){
     const n=trial.requests;
     await file.setInputFiles({name:'historical.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(body))});
     const immediately=await scope.locator('tbody tr').count();assert.equal(trial.requests,n);
     const [resp]=await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname===api),btn.click()]);
     const wire=await resp.body(),reply=JSON.parse(wire),t=reply.result;
     assert.equal(t.batchSha256,sha(JSON.stringify(body)));assert.equal(resp.status(),200);
     await scope.locator('[data-factor-scope="research"]').waitFor();
     const rows=await scope.locator('tbody tr').evaluateAll(xs=>xs.map(x=>Array.from(x.querySelectorAll('td'),q=>q.textContent)));
     const text=await scope.innerText();
     const values=t.observations.flatMap(o=>o.factors.map(y=>[o.symbol,o.asOf,y.id,String(y.value??'未知'),y.status]));
     const exact=values.filter(a=>rows.some(b=>a.every((v,j)=>v===b[j]))).length;
     const status=await scope.locator('.fy-signal-result-scope').getAttribute('data-research-state');
     assert.equal(n+1,trial.requests);
     if(tag==='missing'){assert(text.includes('600519 · amihud_illiq20_rmb'));assert(text.includes('缺少有效成交额'));}
     else{assert.deepEqual(t,r);assert(text.includes('本次计算无缺失'));}
     const run={tag,http:resp.status(),resultSha256:sha(wire),batch:t.batchSha256,cellsReadBack:exact,unknowns:values.filter(a=>a[3]==='未知').length,priorRowsAfterFileChange:immediately,status};
     trial.iterations.push(run);
     assert.equal(exact,8);assert.equal(immediately,0);
    }
    assert.equal(trial.errors,0);assert.equal(trial.requests,4);
    trial.viewport=await page.evaluate(()=>({inner:window.innerWidth,document:document.documentElement.scrollWidth}));
    console.log(trial);result.browser.push(trial);
   }catch(error){
    const body=(await page.locator('body').innerText()).replaceAll(owner,'[removed]');
    fs.writeFileSync(path.join(D,'fn093/ui-failure.txt'),body);
    console.log('Inspection saved only to private directory',trial);
    throw error;
   }finally{await context.close();}
  }
  result.serverNetworkDenied=fs.existsSync(path.join(tmp,'denied'))?fs.readFileSync(path.join(tmp,'denied'),'utf8').trim().split('\n').length:0;
  assert(!JSON.stringify(result).includes(owner));fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n');
 }finally{await browser?.close();await stop();fs.rmSync(tmp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
