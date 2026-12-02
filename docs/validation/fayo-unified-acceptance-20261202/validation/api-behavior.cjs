'use strict';
// Run using a disposable source worktree. The native fixture denies external
// traffic and creates synthetic identities and private data in a temp directory.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const crypto=require('node:crypto'),os=require('node:os'),cp=require('node:child_process');
const {chromium}=require('playwright');
const root=path.resolve(process.argv[2]||process.cwd()),app=path.join(root,'V6_BO');
const {createFixture}=require(path.join(app,'tests/helpers/v6-studio-fixture'));
const {routeFixture}=require(path.join(app,'tests/helpers/private-otp'));
const output={head:cp.execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),
  schemaVersion:1,input:'synthetic private fixture; original HTTP handlers, native browser and separately labelled OTP adapter',
  startedAt:new Date().toISOString(),cases:{},issues:[],browserOnlineHint:'simulated online inside a loopback-only Linux network namespace',externalBrowserRequests:0,realNotifications:0};
const record=async(name,run)=>{
  try{output.cases[name]={passed:true,...await run()};}
  catch(e){output.cases[name]={passed:false,error:e.name==='AssertionError'?e.message.slice(0,180):String(e.message).split('\n')[0].slice(0,180)};}
};
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const code='600000',digestFields=['indices','counts','schemaVersion','observedAt','indexObservedAt','verifiedLive'];
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-117-')),clockFile=path.join(dir,'clock');
 const at=Date.parse('2026-12-02T10:00:00+08:00');
 fs.writeFileSync(clockFile,String(at));
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 const original=fs.readFileSync(path.join(app,'server.js'),'utf8');assert.ok(original.includes(anchor));
 const seeded=original.replace(anchor,anchor+`
 S.stocksAt=Date.now();S.idxRt={at:Date.now(),items:[{code:'1.000001',name:'上证',price:3210.48,pct:0,quoteAt:Date.now(),receivedAt:Date.now(),quoteSource:'tencent-index'}]};
 for(const [key,k] of S.klines){klineSet(key,{rows:k.rows.filter(x=>x.date<'2026-12-02').slice(-120),receivedAt:Date.now()});}`);
 const f=await createFixture({clockFile,count:2,serverSource:seeded});
 let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  const origin='http://127.0.0.1:'+f.port;
  async function open(viewport,token,role){
    const context=await browser.newContext({viewport,serviceWorkers:'block'});
    await context.addInitScript(()=>Object.defineProperty(Navigator.prototype,'onLine',{configurable:true,get:()=>true}));
    await context.route('**/*',r=>{
      if(new URL(r.request().url()).origin===origin)return r.continue();
      output.externalBrowserRequests++;return r.abort();
    });
    if(token)await context.addInitScript(({token,role})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role',role);},{token,role});
    const page=await context.newPage();
    // Chromium otherwise reports offline when Linux exposes only loopback. Simulate
    // the UI online hint; service traffic still uses real HTTP inside the namespace.
    const session=await context.newCDPSession(page);
    await session.send('Network.enable');
    await session.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1,connectionType:'wifi'});
    page.setDefaultTimeout(8000);return page;
  }
  const page=await open({width:1200,height:860});
  await page.goto(origin+'/');
  await record('forgot-unconfigured-browser',async()=>{
    await page.getByText('找回访问口令',{exact:true}).click();
    const region=page.locator('[data-auth-purpose="reset-password"]');
    await region.getByRole('textbox',{name:'已登记的找回手机号'}).fill('13800000000');
    const pending=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/lock/forgot');
    await region.getByRole('button',{name:'请求验证码'}).click();const res=await pending,body=await res.json();
    assert.equal(body.ok,false);assert.equal(body.code,'OTP_CHANNEL_UNAVAILABLE');
    assert.ok(!body.ticket);const prompt=region.getByText(/私密飞书通道当前不可用/);await prompt.first().waitFor();
    return {http:res.status(),role:'public',purpose:'reset-password',ticketIssued:false,visibleRejection:true,code:body.code};
  });
  await record('otp-positive-original-adapter-private-sink',async()=>{
    const h=routeFixture(),client=h.client(),issued=client.request('forgot',{phone:h.state.phone});
    assert.ok(issued.ticket);assert.equal(h.outbox.length,1);
    const verified=client.request('verify-code',{ticket:issued.ticket,code:h.outbox[0].code});
    assert.equal(verified.ok,true);assert.ok(verified.resetToken||verified.otpToken);
    const replay=client.request('verify-code',{ticket:issued.ticket,code:h.outbox[0].code});assert.equal(replay.ok,false);
    return {transport:'existing route VM and private Map sink',issued:1,accepted:true,sameTicketReplayRejected:true};
  });
  await record('native-forgot-and-verify-private-adapter',async()=>{
    const h=routeFixture({phone:'13800000000'}),client=h.client();
    const region=page.locator('[data-auth-purpose="reset-password"]');
    const paths=[];
    // Only these two locally addressed handlers are hosted by the original VM
    // adapter for the positive path. The unconfigured case above used native HTTP.
    const intercepted=async route=>{
      const request=route.request(),op=new URL(request.url()).pathname.split('/').pop();
      const response=client.request(op,request.postDataJSON());paths.push(op);
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(response)});
    };
    for(const op of ['forgot','verify-code'])await page.route('**/api/lock/'+op,intercepted);
    try{
      await region.getByRole('button',{name:'请求验证码'}).click();
      await region.getByText(/私密飞书 · /).first().waitFor();assert.equal(h.outbox.length,1);
      const codeBox=region.getByLabel('六位验证码');await codeBox.fill(h.outbox[0].code);
      await region.getByRole('button',{name:'验证身份'}).click();
      await region.getByText('身份已核验，可继续本次操作。').waitFor();
      assert.equal(await codeBox.inputValue(),'');
      assert.deepEqual(paths,['forgot','verify-code']);
      return {routes:paths,privateSinkMessages:1,verifiedUI:true,codeCleared:true,
        transport:'browser dispatch to original isolated VM handlers; no external OTP'};
    }finally{for(const op of ['forgot','verify-code'])await page.unroute('**/api/lock/'+op,intercepted);}
  });
  await record('native-login-persisted-device',async()=>{
    const form=page.locator('form').filter({has:page.getByRole('button',{name:'进入绯曜',exact:true})});
    await form.locator('input[type=password]').first().fill(f.password);
    await form.getByRole('combobox',{name:'登录身份'}).selectOption('edit');
    const req=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/lock/unlock');
    await form.getByRole('button',{name:'进入绯曜',exact:true}).click();
    const res=await req,b=await res.json();
    assert.equal(b.ok,true);assert.equal(b.role,'edit');assert.ok(b.deviceToken);
    await page.waitForFunction(expected=>localStorage.getItem('qd_device')===expected,b.deviceToken);
    const persisted=await f.request('/api/lock/status','GET',null,b.deviceToken);
    assert.equal(persisted.body.role,'edit');
    const waiting=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/lock/status');await page.reload();await waiting;
    const editor=await f.request('/api/lock/devices','GET',null,b.deviceToken);
    assert.equal(editor.body.ok,true);assert.ok(editor.body.items?.length);
    return {original:'POST /api/lock/unlock',http:res.status(),returnedDevice:true,persistedDevice:true,role:persisted.body.role,
      canReadProtectedDeviceInventory:true,deviceCount:editor.body.items.length,physicalDevice:false};
  });
  await record('legacy-trust-and-native-login-roles',async()=>{
    const approvals=[];
    for(const endpoint of ['trust','unlock']){
      const edit=await f.request('/api/lock/'+endpoint,'POST',{password:f.password,role:'edit',name:'audit fixture',fp:'fixture-'+endpoint},'');
      assert.equal(edit.body.ok,true);assert.equal(edit.body.role,'edit');assert.ok(edit.body.deviceToken);
      assert.equal((await f.request('/api/lock/status','GET',null,edit.body.deviceToken)).body.role,'edit');
      const pending=await f.request('/api/lock/'+endpoint,'POST',{password:f.password+'-viewer',role:'view',name:'audit fixture',fp:'fixture-view-'+endpoint},'');
      assert.equal(pending.body.pending,true);assert.ok(!pending.body.deviceToken&&!pending.body.token);
      const approved=await f.request('/api/lock/pending-approve','POST',{req:pending.body.req,allow:true});
      assert.equal(approved.body.ok,true);
      const issued=await f.request('/api/lock/pending-status?req='+encodeURIComponent(pending.body.req),'GET',null,'');
      assert.equal((await f.request('/api/lock/status','GET',null,issued.body.token)).body.role,'view');
      approvals.push({endpoint,editDeviceRole:'edit',viewBeforeApproval:'pending',viewAfterApproval:'view'});
    }
    return {approvals};
  });
  // Use synthetic identities independent of login outcome for the remaining tests.
  for(const [role,token,viewport] of [['edit',f.deviceToken,{width:1200,height:860}],['view',f.viewerToken,{width:390,height:844}]]){
   await record('digest-'+role,async()=>{
    const digest=(await f.request('/api/mobile-digest','GET',null,token)).body;
    const state=(await f.request('/api/state','GET',null,token)).body;
    for(const k of digestFields)assert.deepEqual(state.dashboard[k],digest.dashboard[k],k);
    const quote=state.dashboard.indices.find(x=>x.code==='1.000001');assert.equal(quote.price,3210.48);assert.equal(quote.pct,0);
    assert.equal(quote.canTrade,false);assert.equal(state.dashboard.verifiedLive,false);
    if(role==='view')assert.equal(state.systemReadiness,undefined);
    const pg=await open(viewport,token,role);
    const paths=[];pg.on('request',r=>{const url=new URL(r.url());if(url.pathname.startsWith('/api/'))paths.push(url.pathname);});
    const stateRead=pg.waitForResponse(r=>new URL(r.url()).pathname==='/api/state');await pg.goto(origin+'/#/pulse/market-overview');
    try {await stateRead;}catch(error){output.issues.push({role,paths,ui:await pg.evaluate(()=>({title:document.title,online:navigator.onLine,visible:document.visibilityState,summary:document.body.innerText.slice(0,70)}))});throw error;}
    const card=pg.locator('[aria-label="指数快照"]');await card.waitFor();
    const text=(await card.innerText()).replaceAll(',','');assert.ok(text.includes('3210.48'));assert.match(text,/0(?:\.00)?%/);
    await pg.close();
    return {original:'/api/mobile-digest',native:'/api/state',route:'#/pulse/market-overview',role,viewport,
      sharedFields:digestFields,source:quote.quoteSource,quoteAt:quote.quoteAt,syntheticPrice:quote.price,pct:quote.pct,
      visibleZeroPercent:true,distinctLegacyEnvelope:Object.keys(digest).filter(k=>!(k in state)).sort()};
   });
  }
  const lab=await open({width:1200,height:860},f.deviceToken,'edit');
  // Unknown initial SSE recovery legitimately invalidates manual research.
  // Begin positive operations only after its authority snapshot is accepted.
  let startupStates=0,streamReady=false;
  lab.on('response',r=>{if(new URL(r.url()).pathname==='/api/stream'&&r.status()===200)streamReady=true;});
  const startup=lab.waitForResponse(r=>new URL(r.url()).pathname==='/api/state'&&r.status()===200&&++startupStates>=2&&streamReady);
  await lab.goto(origin+'/#/lab/backtest');await(await startup).finished();
  for(const [id,label,endpoint] of [['cacheScan','内存形态扫描','cache-scan'],['cacheLedger','内存账本实验','cache-ledger'],
    ['diskScan','磁盘形态扫描','disk-scan'],['diskLedger','磁盘账本实验','disk-ledger']]){
    await record(id,async()=>{
      const persistent=id.startsWith('disk');
      if(persistent){
        const saved=await f.request('/api/research/disk-save','POST',{codes:[code]});assert.equal(saved.body.ok,true);
        const input=lab.getByLabel('股票代码（逗号分隔）',{exact:true});await input.fill(code);
      }
      const route='/api/research/'+endpoint;
      const waiter=lab.waitForResponse(r=>new URL(r.url()).pathname===route);
      await lab.getByRole('button',{name:label,exact:true}).click();
      const response=await waiter,body=await response.json(),payload=response.request().postDataJSON();
      assert.deepEqual(payload,persistent?{codes:[code]}:{limit:50});
      assert.equal(body.ok,true,body.error);assert.equal(body.verifiedLive,false);assert.ok(body.result);
      assert.ok(body.accepted>0,body.error);
      const box=lab.getByRole('button',{name:label,exact:true}).locator('../..');
      await box.getByRole('status').getByText(/已读取/).first().waitFor();
      assert.ok(await box.getByRole('status').evaluate(node=>Boolean(node.nextElementSibling?.firstElementChild)));
      const denied=await f.request(route,'POST',payload,f.viewerToken);assert.equal(denied.body.ok,false);assert.ok(denied.body.readOnly||/只读|权限/.test(denied.body.error));
      const gap=await f.request(route,'POST',{codes:['600099']});assert.equal(gap.body.ok,false);
      return {route,button:label,method:response.request().method(),payload,http:response.status(),
        selected:body.selected,accepted:body.accepted,skipped:body.skipped.length,provenance:body.provenance,
        renderedReport:true,resultKeys:Object.keys(body.result).sort(),verifiedLive:body.verifiedLive,viewerRejected:true,missingStockRejected:true};
    });
  }
 }finally{if(browser)await browser.close();await f.close();fs.rmSync(dir,{recursive:true,force:true});}
 const files=['V6_BO/server.js','V6_BO/public/nova/app.js','V6_BO/public/nova/market.js','V6_BO/public/nova/ui.js','V6_BO/public/nova/research.js','V6_BO/docs/FAYO_FUNCTION_MIGRATION_20261115.json'];
 output.sha256=Object.fromEntries(files.map(x=>[x,sha(path.join(root,x))]));
 output.finishedAt=new Date().toISOString();
 console.log(JSON.stringify(output,null,2));process.exitCode=Object.values(output.cases).every(c=>c.passed)&&output.externalBrowserRequests===0?0:1;
})().catch(e=>{console.error(String(e.message).split('\n')[0]);process.exitCode=1;});
