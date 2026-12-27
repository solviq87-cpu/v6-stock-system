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
const raw=fs.readFileSync(path.join(D,'four/input.json'));
const facts=JSON.parse(fs.readFileSync(path.join(__dirname,'four-source.json')));
assert.equal(sha(raw),facts.privateFileSha256);
const input=JSON.parse(raw),api='/api/research/rule-comparison',daily='/api/reference-strategy-research';
const sourceHashes=Object.fromEntries(['public/nova/research-extensions.js','src/core/native-strategy-daily-runner.js','strategies/a-share-strategy-pack.json','src/core/historical-validation.js','src/strategy/rule-comparison.js','myrules.js','bazi.js','public/nova/research.js','server.js'].map(k=>[k,sha(fs.readFileSync(k))]));
const result={pin:facts.pin,sourceHashes,evidenceSha256:sha(raw),runAt:new Date().toISOString(),controls:{},browser:[],scope:'Ephemeral owner, localhost only. Two Chromium layouts, not physical devices.'};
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
  const R=req('./src/strategy/rule-comparison'),N=req('./src/core/native-strategy-daily-runner');
  const pack=(stock,e)=>{const rows=e?[...stock.bars,e]:stock.bars;const {symbol,code,date,name,close,amount}=rows.at(-1);const price=close;return {symbol,date,myrulesInput:{symbol,date,stock:{code,name,price,amount},rows},baziInput:{code,date,name,price,rows}}};
  const {history,extra}=input,splitDay=75;history.asOf=facts.end;
  const wire=x=>JSON.parse(JSON.stringify(x)),digest=x=>sha(JSON.stringify(x));
  const headers=({api,status,cache,requestSha256,responseSha256})=>({api,status,cache,requestSha256,responseSha256});
  const clone=(body,f)=>{const b=wire(body);f(b);return b;};
  const days={history,splitDay},scenarios=[],records=[];
  result.single=[];
  for(const [i,s]of history.stocks.entries())for(const e of [null,extra[i]]){
   const body=pack(s,e),h=await request(null,api,body),r=h.response.analysis;
   assert.equal(h.status,200);assert.equal(h.response.verifiedLive,false);
   assert.deepEqual(wire(R.compareRuleSystems(body)),r);assert.equal(r.identity.date,body.date);assert.equal(r.identity.symbol,body.symbol);
   assert.deepEqual(r.identity.unbound,['gpt','python']);assert.equal(r.rankingModified,false);
   const {fourteen,bazi,gpt,python}=r.systems;
   assert(!python.available);assert.equal(gpt.length,5);
   for(const g of gpt)assert.equal(g.coverage.known,0);
   const slim={...headers(h),identity:r.identity,verdict:fourteen.verdict,coverage:fourteen.coverage,passed:fourteen.rules.filter(q=>q.status==='pass').map(q=>q.id),
     failed:fourteen.rules.filter(q=>q.status==='fail').map(q=>q.id),bazi:bazi.dimensions.map(({id,status,score,missing})=>({id,status,score,missing})),
     gptUnknown:gpt.map(q=>q.coverage.unknown),python:python.reason,rankingModified:r.rankingModified,verifiedLive:h.response.verifiedLive};
   scenarios.push(body);records.push(r);result.single.push(slim);
  }
  const nativeAwait=await request(null,daily,days);assert.equal(nativeAwait.status,200);
  const native=nativeAwait.response.research;
  const stable=({coverage,barTiming,signals,details,subStrategyDetails})=>({coverage,barTiming,signals,details,subStrategyDetails});
  assert.deepEqual(wire(stable(N.runNativeDaily(history,{splitDay,generatedAt:new Date().toISOString()}))),stable(native));
  assert.equal(native.verifiedLive,false);assert.equal(native.canTrade,false);
  assert.equal(native.signals.length,760);assert.equal(native.barTiming.unavailable,190);assert.equal(native.barTiming.missingReceipt,0);
  const reasons={};for(const x of native.signals){assert.equal(x.verdict,'unknown');}
  for(const q of native.details)for(const [k,v]of Object.entries(q.results)){(reasons[k]??={})[v.reason]=(reasons[k][v.reason]||0)+1;}
  result.native={...headers(nativeAwait),splitDay,asOf:history.asOf,fingerprint:native.dataFingerprint,stableSha256:digest(stable(native)),records:native.signals.length,
   barTiming:native.barTiming,coverage:native.coverage,reasons,canTrade:native.canTrade,verifiedLive:native.verifiedLive};
  const checks={
   fourteenWrongSymbol:x=>x.myrulesInput.rows[0].code='002045',
   baziLater:x=>x.baziInput.rows.push(extra[0]),
   gptFuture:x=>x.scores={symbol:'000586',date:'2026-12-18'},
   duplicate:x=>x.myrulesInput.rows[1].date=x.myrulesInput.rows[0].date,
   requestDate:x=>x.date='2026-12-16',
  };
  const nativeChecks={
   qfq:x=>x.history.stocks[1].bars.at(-1).priceBasis='qfq',
   qfqScope:x=>x.history.priceBasis='qfq',
   qfqStock:x=>x.history.stocks[1].priceBasis='qfq',
   qfqOnlyScope:x=>{x.history.priceBasis='qfq';for(const s of x.history.stocks)for(const b of s.bars)delete b.priceBasis;},
   qfqOnlyStock:x=>{x.history.stocks[1].priceBasis='qfq';delete x.history.priceBasis;for(const b of x.history.stocks[1].bars)delete b.priceBasis;},
   unknownSnapshot:x=>x.snapshots={'000586/2026-12-18':{}},
   futurePython:x=>x.pythonEvidence={'000586/2026-12-18':{}},
   crossed:x=>x.snapshots={'000586/2026-12-17':{symbol:'002045',observedThrough:'2026-12-17'}},
   asymmetric:x=>x.history.stocks[0].bars.push(extra[0]),
   futureBar:x=>x.history.asOf='2026-12-16',
   duplicatedStock:x=>x.history.stocks[0].symbol='002045',
  };
  for(const [target,body,tests]of [[api,scenarios[0],checks],[daily,days,nativeChecks]])for(const [k,f]of Object.entries(tests)){
   const h=await request(null,target,clone(body,f));
   result.controls[k]={...headers(h),ok:h.response.ok,error:h.response.error,records:h.response.research?.signals.length};
   assert.equal(h.response.ok,false,k);
  }
  console.log(result.native,Object.entries(result.controls).map(([k,v])=>k+"="+v.error));
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--disable-background-networking','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  const origin='http://127.0.0.1:'+port;
  result.engine=browser.version();
  for(const width of [1440,390]){
   const trial={width,requests:0,iterations:[],externalBlocked:0,unsafeBlocked:0,errors:0};
   const context=await browser.newContext({viewport:{width,height:width===390?844:900},timezoneId:'Asia/Shanghai',isMobile:width===390,hasTouch:width===390,serviceWorkers:'block'});
   await context.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.origin!==origin){trial.externalBlocked++;return route.abort();}
    if(u.searchParams.get('force')==='1'||(!['GET','HEAD'].includes(route.request().method())&&![api,daily].includes(u.pathname))||u.pathname.startsWith('/api/')&&/notify|dispatch|feishu|push|publish/i.test(u.pathname)){console.log('Stopped',u.pathname);trial.unsafeBlocked++;return route.abort();}
    if([api,daily].includes(u.pathname))trial.requests++;
    return route.continue();
   });
   await context.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit')},owner);
   const page=await context.newPage();
   page.setDefaultTimeout(14000);page.on('pageerror',()=>trial.errors++);
   try{
    await page.goto(origin+'/nova/index.html#/lab/strategies',{waitUntil:'domcontentloaded'});
    const file=page.getByLabel('四套策略的独立输入',{exact:true}),btn=page.getByRole('button',{name:'对照四套规则',exact:true});
    const scope=page.locator('.fy-signal-research-bench').filter({has:btn});
    await btn.waitFor();assert.equal(trial.requests,0);
    const select=async(target,object)=>target.setInputFiles({name:'audit.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(object))});
    const click=async(target,end)=>{const n=trial.requests;
     const [resp]=await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname===end),target.click()]);
     const bytes=await resp.body(),payload=JSON.parse(bytes);
     assert.equal(n+1,trial.requests);return {status:resp.status(),payload,sha256:sha(bytes)};
    };
    const nativeTable=scope.locator("table").filter({has:page.getByText("原条件",{exact:true})});
    const cells=x=>x.locator('tbody tr').evaluateAll(xs=>xs.map(x=>Array.from(x.querySelectorAll('td'),q=>q.textContent)));
    for(const i of [0,-1,2,1,3]){
     const body=i>=0?scenarios[i]:clone(scenarios[0],checks.baziLater);
     await select(file,body);const prior=(await cells(nativeTable)).length;
     const {status,payload,sha256}=await click(btn,api);
     if(i<0){
      assert.equal(payload.ok,false);await scope.getByText(/历史记录晚于四体系交易日/).first().waitFor();assert.equal((await cells(nativeTable)).length,0);
      trial.iterations.push({tag:'cross-date',status,sha256,cleared:true,prior});continue;
     }
     const r=payload.analysis;assert.deepEqual(r,records[i]);
     await scope.getByText('四套规则独立核对',{exact:true}).first().waitFor();
     const rows=await cells(nativeTable);assert.equal(rows.length,14);
     const text=await scope.innerText();assert(text.includes(body.symbol)&&text.includes(body.date));
     for(const [j,q]of r.systems.fourteen.rules.entries()){
      assert.equal(rows[j][0],q.label);assert.equal(rows[j][1],{pass:'满足',fail:'未满足',unknown:'未知'}[q.status]);
     }
     trial.iterations.push({tag:body.symbol+'/'+body.date,status,sha256,alignedRows:14,prior});
    }
    await page.goto(origin+'/nova/index.html#/lab/backtest',{waitUntil:'domcontentloaded'});
    const dfile=page.getByLabel('原生逐日历史证据',{exact:true}),dbtn=page.getByRole('button',{name:'逐日运行四套原生策略',exact:true}),host=page.locator('[data-native-pages]');
    await dbtn.waitFor();assert.equal(trial.requests,5);
    for(const tag of ['native','qfq','restore']){
     const payload=tag==='qfq'?clone(days,nativeChecks.qfq):days;
     await select(dfile,payload);assert.equal(await host.count(),0);
     const r=await click(dbtn,daily);
     if(tag==='qfq'){
      assert.equal(r.status,400);assert.equal(r.payload.ok,false);
      await page.getByText(/成交账本要求未复权价格/).first().waitFor();assert.equal(await host.count(),0);
      trial.iterations.push({tag,status:r.status,sha256:r.sha256,cleared:true});continue;
     }
     await host.waitFor();assert.equal(r.status,200);assert.deepEqual(stable(r.payload.research),stable(native));
     let read=0,pg=0;const detail=new Map(native.details.map(q=>[q.symbol+'/'+q.date,q.results]));
     while(true){
      const rows=await cells(host);
      for(const row of rows){
       const x=native.signals[read++],d=detail.get(x.symbol+'/'+x.date)[x.system];
       assert.deepEqual(row,[x.symbol,x.date,{fourteen:'十四条件',bazi:'八字战法',gpt:'GPT 策略',python:'Python 三轮'}[x.system],'未判定',d.reason,x.provenance]);
      }
      pg++;const nxt=host.getByRole('button',{name:'下一页',exact:true});
      if(!await nxt.isEnabled())break;assert(pg<=8);await nxt.click();
     }
     assert.equal(read,760);
     trial.iterations.push({tag,status:r.status,sha256:r.sha256,exactRows:read,pages:pg});
    }
    assert.equal(trial.errors,0);assert.equal(trial.requests,8);
    trial.viewport=await page.evaluate(()=>({inner:window.innerWidth,document:document.documentElement.scrollWidth}));
    console.log(trial);result.browser.push(trial);
   }catch(error){
    const body=(await page.locator('body').innerText()).replaceAll(owner,'[removed]');
    fs.writeFileSync(path.join(D,'four/ui-failure.txt'),body);
    console.log('Inspection saved only to private directory',trial);
    throw error;
   }finally{await context.close();}
  }
  result.serverNetworkDenied=fs.existsSync(path.join(tmp,'denied'))?fs.readFileSync(path.join(tmp,'denied'),'utf8').trim().split('\n').length:0;
  assert(!JSON.stringify(result).includes(owner));fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n');
 }finally{await browser?.close();await stop();fs.rmSync(tmp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
