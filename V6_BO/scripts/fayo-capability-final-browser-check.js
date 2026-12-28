'use strict';
// Remaining native capabilities. Every account, release queue and recovery
// credential belongs to a disposable fixture. No publisher consumes this queue.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('playwright'),{createFixture}=require('../tests/helpers/v6-studio-fixture');
const {createPrivateMailboxFixture}=require('../tests/helpers/v6-private-mailbox-fixture');
async function verifyPrivateOtp(page,server,purpose){
 const form=page.locator('[data-auth-purpose="'+purpose+'"]');
 const count=()=>server.readDeliveries().filter(r=>r.kind==='otp').length,before=count();
 await form.getByRole('button',{name:'请求验证码',exact:true}).click();
 for(let i=0;i<240&&count()===before;i++)await new Promise(resolve=>setTimeout(resolve,50));
 assert.equal(count(),before+1);
 await form.getByLabel('六位验证码').fill(server.readCode());
 await form.getByRole('button',{name:'验证身份',exact:true}).click();
 await form.getByText('身份已核验，可继续本次操作。',{exact:true}).waitFor();
}
const report={completed:false,scope:'original native/local HTTP; synthetic transport and disposable authorization/release state; no real notification, publishing or market certification',cases:[],pageErrors:[],externalRequests:[]};
async function reveal(target){for(let n=0;n<8&&!await target.isVisible();n++){const d=target.locator('xpath=ancestor::details[not(@open)]').last();if(!await d.count())break;await d.locator(':scope > summary').click();}await target.waitFor();}
(async()=>{let browser,f,recoveryFixture,dir;const saved={};for(const key of ['RELEASE_BOX','RELEASE_LIST_DIR','CHANGES_STATE_FILE'])saved[key]=process.env[key];try{
 browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
 const fixed=Date.parse('2026-12-01T10:30:00+08:00');
 const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8'),anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 const bytes={data:{total:3,diff:[2,-1,0].map((pct,i)=>({f12:String(600000+i),f13:1,f14:'合成宽度股'+i,f2:10.4,f3:pct,f5:100000,f6:1000000,f17:10,f18:10,f20:1000000000,f21:800000000,f124:fixed/1000}))}};
 const seed=`const priorTransport=global.fetch;global.fetch=async(target,...args)=>{const u=new URL(target);if(u.origin+u.pathname==='https://push2.eastmoney.com/api/qt/clist/get')return new Response(${JSON.stringify(JSON.stringify(bytes))},{status:200,headers:{'content-type':'application/json'}});return priorTransport(target,...args);};for(const [code,k]of S.klines)klineSet(code,{...k,receivedAt:Date.now(),rows:k.rows.filter(r=>r.date<='2026-12-01')});`;
 for(const width of [1366,390]){
  dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-release-capability-'));process.env.RELEASE_BOX=path.join(dir,'box');process.env.RELEASE_LIST_DIR=path.join(dir,'boards');process.env.CHANGES_STATE_FILE=path.join(dir,'changes.json');fs.mkdirSync(process.env.RELEASE_BOX);fs.writeFileSync(path.join(process.env.RELEASE_BOX,'fixture-row.md'),'- 状态：pending\n- 改动摘要：隔离功能验收\n');
  const clockOffsetMs=fixed-Date.now();f=await createPrivateMailboxFixture({count:3,clockOffsetMs,serverSource:source.replace(anchor,anchor+seed)});
  const origin='http://127.0.0.1:'+f.port;
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(report.externalRequests.push(new URL(r.request().url()).origin),r.abort()));
  await context.addInitScript(({token,clockOffsetMs})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');Object.defineProperty(Navigator.prototype,'onLine',{get:()=>true});const D=Date;globalThis.Date=class extends D{constructor(...a){super(...(a.length?a:[D.now()+clockOffsetMs]));}static now(){return D.now()+clockOffsetMs;}};},{token:f.token,clockOffsetMs});
  const page=await context.newPage();page.setDefaultTimeout(60000);page.on('pageerror',e=>report.pageErrors.push(e.name));const cdp=await context.newCDPSession(page);await cdp.send('Network.enable');await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  const main=page.locator('.fy-main'),panel=title=>main.locator('section').filter({has:page.getByRole('heading',{name:title,exact:true})}).first();
  const record=(id,data)=>{report.cases.push({id,width,...data});if(process.env.V6_UI_QA_DIR)fs.writeFileSync(path.join(process.env.V6_UI_QA_DIR,'final-path-progress.json'),JSON.stringify(report,null,2));};
  const pending=(endpoint,method='POST')=>page.waitForResponse(r=>new URL(r.url()).pathname===endpoint&&r.request().method()===method);
  const go=hash=>page.evaluate(hash=>location.hash=hash,hash);
  const reviewed=async(control,endpoint)=>{const response=pending(endpoint);await control.click();await page.getByRole('alertdialog').getByRole('button',{name:'确认执行',exact:true}).click();const result=await(await response).json();assert.equal(result.ok,true,JSON.stringify(result));await page.getByRole('alertdialog').waitFor({state:'detached'});return result;};
  const action=async(region,label,endpoint,method='POST')=>{const response=pending(endpoint,method),button=region.getByRole('button',{name:label,exact:true});await button.click();const result=await(await response).json();assert.equal(result.ok,true,JSON.stringify(result));await page.waitForFunction(el=>!el.disabled,await button.elementHandle());return result;};
  // initialSnapshot coalesces an early stream handshake with the first
   // state read. Require both real authorities, independent of arrival order.
   const startup=Promise.all(['/api/state','/api/stream'].map(endpoint=>
    page.waitForResponse(r=>new URL(r.url()).pathname===endpoint&&r.status()===200)));
   const first=pending('/api/auction-resonance','GET');await page.goto(origin+'/nova/index.html'+'#/opportunities/auction');await (await startup)[0].finished();
  for(const [id,endpoint]of [['auction','/api/auction-resonance'],['intraday','/api/intraday-strong'],['wash','/api/wash-trend'],['preseal','/api/preseal'],['shortline','/api/shortline']]){
   const response=id==='auction'?first:pending(endpoint,'GET');if(id!=='auction')await go('#/opportunities/'+id);const result=await(await response).json();const rows=id==='shortline'?result.candidates:result.items;assert.ok(Array.isArray(rows),JSON.stringify({id,result}));await main.getByRole('combobox',{name:'选择股票池',exact:true}).waitFor();assert.equal(await main.getByRole('combobox',{name:'选择股票池',exact:true}).inputValue(),id);assert.equal(rows.length,0);await main.locator('.fy-stock-card').waitFor({state:'detached'});assert.ok(!(await main.innerText()).includes('undefined undefined'));record(id,{rows:0,actualState:result.locked?'locked':result.note||result.reason||'empty-or-unavailable',nativeRoute:id,notCertifiedAsCompletedFullMarketScan:true});
  }
  const requests=pending('/api/release/requests','GET');await go('#/settings/release');const listed=await(await requests).json();assert.equal(listed.requests.length,1);
  assert.equal(listed.source,'local-readonly');
  await main.getByText('仅显示本地记录，待同步后方可核对发布权限。',{exact:true}).waitFor();
  assert.equal(await main.getByRole('checkbox',{name:'选择发布请求 隔离功能验收',exact:true}).count(),0);
  // Only the disposable origin can consume this synthetic inbox. Exercise
  // authenticated sync and reload instead of bypassing read-only presentation.
  const alternate={file:'second-isolated.md',summary:'另一独立待处理项',status:'pending'};
  const synced=await f.request('/api/release/sync-box','POST',{requests:[...listed.requests,alternate]});
  assert.equal(synced.body.ok,true,JSON.stringify(synced.body));
  const reread=pending('/api/release/requests','GET');
  await main.getByRole('button',{name:'重新读取',exact:true}).click();
  assert.equal((await(await reread).json()).source,'synced');
  await main.getByRole('checkbox',{name:'选择发布请求 隔离功能验收',exact:true}).check();record('releaseRequests',{rows:1,stage:listed.requests[0].status,nativeSelection:true});
  const stage=main.locator('select[name="stage"]');const update=pending('/api/release/update');await main.getByRole('button',{name:'更新所选处理阶段',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'确认执行',exact:true}).click();const updated=await(await update).json();assert.equal(updated.ok,true,JSON.stringify(updated));assert.equal(updated.stage,'verified');await page.getByRole('alertdialog').waitFor({state:'detached'});assert.match(fs.readFileSync(path.join(process.env.RELEASE_BOX,'fixture-row.md'),'utf8'),/状态：verified/);record('releaseUpdate',{stage:'verified',nativeReviewedContract:true,persisted:true});
  // The verified request must remain blocked even while its synced row
  // still says pending. Only a distinct pending entry may exercise the queue.
  await main.getByText('本地已复核 · 同步仍待处理',{exact:true}).waitFor();
  const stale=main.getByRole('checkbox',{name:'选择发布请求 隔离功能验收',exact:true});
  await stale.check();
  const submit=main.getByRole('button',{name:'发布所选请求',exact:true});
  await submit.click();
  await page.getByText('所选请求已处理或状态待核，请重新读取后只选择待处理项',{exact:true}).waitFor();
  assert.equal(await page.getByRole('alertdialog').count(),0);
  await stale.uncheck();
  const denied=await f.request('/api/release/publish','POST',{files:[listed.requests[0].file],force:false});
  assert.equal(denied.body.ok,false);assert.match(denied.body.error,/状态已变更/);
  assert.equal(fs.existsSync(path.join(f.tmp,'release_command.d'))?fs.readdirSync(path.join(f.tmp,'release_command.d')).length:0,0);
  await main.getByRole('checkbox',{name:'选择发布请求 另一独立待处理项',exact:true}).check();
  const published=await reviewed(main.getByRole('button',{name:'发布所选请求',exact:true}),'/api/release/publish');assert.equal(published.queued,true);const commands=fs.readdirSync(path.join(f.tmp,'release_command.d'));assert.equal(commands.length,1);assert.equal(JSON.parse(fs.readFileSync(path.join(f.tmp,'release_command.d',commands[0]))).status,'pending');assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.tmp,'release_command.d',commands[0]))).files,[alternate.file]);
  record('releasePublish',{blockedReviewed:true,queued:1,executed:0,isolatedQueueHasNoPublisher:true,notDeployed:true});
  const attempted=[];
  page.on('request',r=>{if(new URL(r.url()).pathname==='/api/test-push')attempted.push(true);});
  const channel=pending('/api/settings/feishu','GET');
  await go('#/settings/channels');
  const readout=await (await channel).json();
  assert.ok(readout.private.configured&&readout.private.ownerBound);
  assert.equal(Object.hasOwn(readout,'public'),false);
  await main.locator('[data-channel-kind=private][data-channel-health=configured]').waitFor();
  assert.equal(await main.locator('[data-channel-kind=public],[data-channel-config-kind]').count(),0);
  assert.doesNotMatch(await main.innerText(),/发送通道自检|发送测试消息|公共飞书/);
  assert.deepEqual(attempted,[]);
  record('testPush',{retiredUiDenied:true,privateBindingVerified:true,deliveryNotClaimed:true});
  await go('#/lab/backtest');const cache=panel('服务端历史库');const capabilities=await action(cache,'读取数据能力','/api/research/capabilities','GET');assert.equal(capabilities.capabilities.liveProviderVerified,false);assert.equal(capabilities.memoryKlineCount,3);const capacity=cache.locator('section').filter({has:page.getByRole('heading',{name:'研究容量',exact:true})}).last();
  await capacity.getByText('内存 K 线条目',{exact:true}).waitFor();
  assert.equal(await capacity.locator('dt').filter({hasText:'内存 K 线条目'}).locator('xpath=following-sibling::dd[1]').innerText(),'3');
  await capacity.getByText('实时供应商已验证',{exact:true}).waitFor();record('capabilities',{memory:3,liveProviderVerified:false,nativeReceipt:true});
  await cache.getByPlaceholder('600519,000001',{exact:true}).fill('600000');const before=(await f.request('/api/kline?code=600000&n=20')).body;const refreshed=await action(cache,'明确更新历史K线','/api/research/history-refresh');assert.equal(refreshed.success,0);assert.equal(refreshed.rejected.length,1);assert.equal(refreshed.verifiedLive,false);const after=(await f.request('/api/kline?code=600000&n=20')).body;assert.deepEqual(after.rows,before.rows);await cache.getByText('历史日线 · 新取 0 · 复用 0 · 未更新 1',{exact:true}).waitFor();
  assert.equal(refreshed.rejected[0].code,'600000');assert.ok(refreshed.rejected[0].reason);
  await cache.getByText('600000 · 未更新 · '+refreshed.rejected[0].reason,{exact:true}).waitFor();record('historyRefresh',{accepted:0,rejected:1,oldRowsUnchanged:true,noSourceFresheningClaim:true});
  await go('#/lab/desk');const observed=panel('观测市场环境');await observed.getByText('补充自己的历史资料（可选）',{exact:true}).click();await observed.getByText('或粘贴完整证据',{exact:true}).click();await observed.locator('textarea').fill(JSON.stringify({snapshot:{date:'2026-12-01',source:'synthetic-breadth',universeSize:3,stocks:[2,-1,0].map((pctChange,i)=>({code:String(600000+i),pctChange}))},scores:{indexTrendScore:65,marketVolumeScore:60,riskScore:20,volatilityScore:30,sentimentScore:70},scoreSource:'synthetic-index',scoreDate:'2026-12-01'}));const observedResult=await action(observed,'验证市场观测','/api/research/observed-regime');assert.equal(observedResult.analysis.usable,false);assert.equal(observedResult.analysis.regime,null);assert.equal(observedResult.analysis.breadth.up,1);assert.equal(observedResult.analysis.breadth.down,1);await observed.getByText('导出本次证据',{exact:true}).waitFor();record('observedRegime',{up:1,down:1,flat:1,regime:null,undatedEvidenceNotDecisionUsable:true});
  const pipeline=panel('从市场到候选，一次串联');const breadth=await action(pipeline,'读取市场宽度','/api/research/eastmoney-breadth');assert.equal(breadth.breadth.up,1);assert.equal(breadth.breadth.down,1);assert.equal(breadth.breadth.flat,1);await pipeline.getByText('导出本次证据',{exact:true}).waitFor();record('breadth',{up:1,down:1,flat:1,syntheticTransportOnly:true});
  const live=await action(pipeline,'只看公开市场交集','/api/research/live-market');assert.ok(live.market||live.snapshotMetadata||live.breadth);try{await pipeline.getByText('导出本次证据',{exact:true}).waitFor();}catch(error){throw Error('liveMarket native status: '+await pipeline.locator('output').textContent()+'; response keys: '+Object.keys(live).join(','));}record('liveMarket',{nativeResult:true,realMarketCertification:false});
  const decision=await action(pipeline,'运行决策链','/api/research/decision-pipeline');assert.ok(Array.isArray(decision.ranked));await pipeline.getByText('导出本次证据',{exact:true}).waitFor();record('decisionPipeline',{ranked:decision.ranked.length,nativeResult:true,noTradeExecuted:true});
  await go('#/lab/learning');await main.getByRole('button',{name:'已有学习进度',exact:true}).click();const runtime=panel('本地研究运行条件'),runtimeResult=await action(runtime,'核对本地模型摘要','/api/research/learning-runtime');assert.equal(runtimeResult.result.configuration.status,'unconfigured');assert.equal(runtimeResult.result.model.inferenceVerified,false);await runtime.getByRole('heading',{name:'运行预检',exact:true}).waitFor();
   await runtime.getByText('推理验证 · 未验证',{exact:true}).waitFor();
   await runtime.getByText('生产就绪 · 未验证',{exact:true}).waitFor();record('runtimeProbe',{configuration:'unconfigured',inferenceVerified:false,noModelInferenceRequested:true});
  await go('#/settings/security');
  const editorForm=main.locator('form').filter({has:page.getByRole('heading',{name:'更换所有者口令',exact:true})});
  await editorForm.waitFor();
  assert.doesNotMatch(await main.innerText(),/更换只读口令|访客登录|只读密码/);
  const deniedChange=(await f.request('/api/lock/change','POST',{role:'view',password:f.password,newPassword:'isolated-view-password'})).body;
  assert.equal(deniedChange.ok,false);
  const rejected=(await f.request('/api/state','GET',null,f.viewerToken)).body;
  assert.ok(rejected.locked&&!rejected.authenticated);
  record('viewPassword',{retired:true,changeDenied:true,oldViewerDenied:true});
  const deniedCode=(await f.request('/api/auth/code','POST',{role:'view',confirm:true})).body;
  assert.equal(deniedCode.ok,false);assert.equal(deniedCode.code,undefined);
  const auth=(await f.request('/api/auth/code','POST',{role:'edit',confirm:true})).body;
  assert.equal(auth.ok,true);assert.equal(auth.role,'edit');
  const peer=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  try{
   await peer.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(report.externalRequests.push(new URL(r.request().url()).origin),r.abort()));
   const peerPage=await peer.newPage();peerPage.setDefaultTimeout(60000);
   await peerPage.goto(origin+'/nova/index.html');
   await peerPage.getByText('使用设备授权码',{exact:true}).click();
   await peerPage.getByLabel('设备授权码',{exact:true}).fill(auth.code);
   const redeem=peerPage.getByRole('button',{name:'兑换并登录',exact:true});
   await redeem.click();await verifyPrivateOtp(peerPage,f,'new-device');
   const redeemed=peerPage.waitForResponse(r=>new URL(r.url()).pathname==='/api/auth/redeem');
   await redeem.click();const grant=await(await redeemed).json();
   assert.equal(grant.ok,true);assert.equal(grant.role,'edit');await peerPage.locator('.fy-main').waitFor();
   assert.equal((await f.request('/api/auth/redeem','POST',{code:auth.code,fp:'isolated-replay'},'')).body.ok,false);
   record('redeem',{role:'edit',viewerDenied:true,singleUse:true,nativeLogin:true,codeOmitted:true});
  }finally{await peer.close();}
  const replacement=require('node:crypto').randomBytes(20).toString('hex');
  for(const [label,value]of [['当前所有者口令',f.password],['新的所有者口令',replacement],['再次输入新口令',replacement]])
   await editorForm.getByLabel(label,{exact:true}).fill(value);
  await verifyPrivateOtp(page,f,'change-password');
  await editorForm.getByRole('button',{name:'保存',exact:true}).click();
  const editorChanged=pending('/api/lock/change');
  await editorForm.getByRole('alertdialog').getByRole('button',{name:'确认保存',exact:true}).click();
  assert.equal((await(await editorChanged).json()).ok,true);
  await page.getByLabel('访问口令',{exact:true}).waitFor();
  assert.equal((await f.request('/api/state')).body.locked,true);
  await page.getByLabel('访问口令',{exact:true}).fill(replacement);
  const enter=page.getByRole('button',{name:'进入绯曜',exact:true});
  await enter.click();await verifyPrivateOtp(page,f,'new-device');
  const login=pending('/api/lock/unlock');
  await enter.click();assert.equal((await(await login).json()).role,'edit');
  await main.waitFor();assert.deepEqual(attempted,[]);
  record('password',{changed:true,oldEditorRevoked:true,newNativeLogin:true});
  assert.equal(JSON.parse(fs.readFileSync(path.join(f.tmp,'release_command.d',commands[0]))).status,'pending');
  await context.close();await f.close();f=null;
  recoveryFixture=await createFixture({count:1});const recoveryOrigin='http://127.0.0.1:'+recoveryFixture.port;const owner=require('../src/server/owner-recovery').enroll(path.join(recoveryFixture.tmp,'access.json'),'reset-password');const recover=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});await recover.route('**/*',r=>new URL(r.request().url()).origin===recoveryOrigin?r.continue():(report.externalRequests.push(new URL(r.request().url()).origin),r.abort()));const recoveryPage=await recover.newPage();recoveryPage.setDefaultTimeout(60000);await recoveryPage.goto(recoveryOrigin+'/nova/index.html');await recoveryPage.getByText('找回访问口令',{exact:true}).click();await recoveryPage.getByText('应急恢复',{exact:true}).click();await recoveryPage.getByLabel('一次性找回凭证',{exact:true}).fill(owner.code);await recoveryPage.getByLabel('新口令',{exact:true}).fill('isolated-recovered-password');await recoveryPage.getByLabel('再次输入新口令',{exact:true}).fill('isolated-recovered-password');const reset=recoveryPage.waitForResponse(r=>new URL(r.url()).pathname==='/api/lock/reset-pwd');await recoveryPage.getByRole('button',{name:'重设口令',exact:true}).click();const resetResult=await(await reset).json();assert.equal(resetResult.ok,true);await recoveryPage.locator('.fy-main').waitFor();assert.equal((await recoveryFixture.request('/api/state')).body.locked,true);assert.equal((await recoveryFixture.request('/api/lock/reset-pwd','POST',{recoveryCode:owner.code,newPassword:'isolated-other-password'},'')).body.ok,false);record('resetPassword',{nativeOwnerRecovery:true,oldGrantRevoked:true,singleUse:true,codeOmitted:true});await recover.close();await recoveryFixture.close();recoveryFixture=null;fs.rmSync(dir,{recursive:true,force:true});dir=null;
 }
 assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.externalRequests,[]);report.completed=true;
}finally{await browser?.close();await f?.close();await recoveryFixture?.close();if(dir)fs.rmSync(dir,{recursive:true,force:true});for(const [key,value]of Object.entries(saved))if(value===undefined)delete process.env[key];else process.env[key]=value;if(process.env.FAYO_CAPABILITY_FINAL_OUTPUT)fs.writeFileSync(process.env.FAYO_CAPABILITY_FINAL_OUTPUT,JSON.stringify(report,null,2)+'\n');}
console.log(JSON.stringify(report,null,2));})().catch(e=>{
 const frames=e.stack?.split('\n').filter(line=>line.includes('fayo-capability-final-browser-check.js:'));
 console.error('Private capabilities failed',e.name,frames?.map(line=>line.match(/\.js:(\d+)/)?.[1]).join(','));
 process.exitCode=1;
});
