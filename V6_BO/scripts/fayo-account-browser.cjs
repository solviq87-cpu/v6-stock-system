'use strict';
// Isolated temporary account snapshots. No production sessions, orders or webhooks.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
async function verify(browser,f,width,role='edit'){
 const p=await browser.newPage({viewport:{width,height:860},hasTouch:width===390,serviceWorkers:'block'});
 p.setDefaultTimeout(10000);
 const origin='http://127.0.0.1:'+f.port;
 const views=[],errors=[],taskRequests=[];
 // Native authority uses POST for reads as well as writes. Allow only the exact
 // read-only requests expected here, in order, never the mutation variants.
 const accountReads=[
  {accountId:'pool',action:'read'},{accountId:'pool',action:'reconcile'},
  ...[0,100,0].map(afterSequence=>({accountId:'pool',action:'audit',pagination:{limit:100,afterSequence}})),
  {accountId:'pre',action:'read'},{accountId:'pre',action:'reconcile'},
  {accountId:'pool',action:'risk-evidence-status',query:{tradeDate:'2026-12-17',symbol:'600000'}}
 ];
 await p.addInitScript(({token,role})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role',role);},
  {token:role==='edit'?f.token:f.viewerToken,role});
 await p.route('**/*',r=>{
  const req=r.request(),u=new URL(req.url());
  if(u.origin!==origin){errors.push(u.pathname);return r.abort();}
  if(req.method()!=='GET'){
   if(role==='edit'&&req.method()==='POST'&&u.pathname==='/api/research/order-account'&&!u.search){
    const data=req.postDataJSON();
    if(require('node:util').isDeepStrictEqual(data,accountReads[views.length])){
     views.push(data.accountId+'/'+data.action);
     return r.continue();
    }
   }
   errors.push(u.pathname);return r.abort();
  }
  if(['/api/research/complete-run','/api/research/adaptive-market','/api/research/adaptive-latest'].includes(u.pathname))taskRequests.push(u.pathname);
  if(u.pathname==='/api/research/order-account')views.push(u.searchParams.get('accountId')+'/'+u.searchParams.get('view'));
  return r.continue();
 });
 p.on('pageerror',e=>errors.push(e.message));
 const click=async locator=>width===390?locator.tap():locator.click();
 const byText=t=>p.getByText(t,{exact:true}).first();
 const button=t=>click(byText(t));
 const entry=origin+(width===390?'/m':'/');
 async function home(){
  await p.goto(entry);
  await p.locator('body:not(.booting)').waitFor({timeout:40000});
 }
 async function card(id){
  if(p.url()!==entry)await home();
  if(width===390)await click(p.locator('#menuBtn'));
  const menu=p.locator(width===390?'#sideDrawer':'.desk-groups');
  const item=menu.locator(id==='C12'?'.ditem[data-go=detect]:not([data-anchor])':'.ditem[data-anchor="card-'+id+'"]');
  const head=item.locator('../..').locator('.dgroup-head');
  if(await head.getAttribute('aria-expanded')!=='true')await click(head);
  await click(item);
  const section=p.locator(id==='C12'?'#view-detect':'#card-'+id);
  await section.waitFor();
  return section;
 }
 async function native(id,path){
  const section=await card(id);
  const href='/nova/index.html#/'+path;
  await click(section.locator('a[href="'+href+'"]'));
  await p.waitForURL(origin+href);
 }
 if(role==='view'){
  const state=p.waitForResponse(r=>r.url()===origin+'/api/state',{timeout:40000});
  await home();
  assert.equal((await (await state).json()).sessionRole,'view');
  const section=await card('C30');
  await click(section.locator('[data-card-load=C30]'));
  await section.getByText('研究记录需要编辑权限，当前只读会话仍有效',{exact:true}).waitFor();
  assert.equal(await section.getByText('取消本次计算',{exact:true}).count(),0);
  assert.equal(await section.getByText('查询任务状态',{exact:true}).count(),0);
  assert.deepEqual(taskRequests,[]);assert.deepEqual(errors,[]);
  console.log(width,'C30 viewer has no task reads or cancellation controls');
  await p.close();return;
 }
 const diagnostic=p.waitForResponse(r=>r.url()===origin+'/api/diag'&&r.request().method()==='GET',{timeout:40000});
 const state=p.waitForResponse(r=>r.url()===origin+'/api/state'&&r.request().method()==='GET',{timeout:40000});
 await home();
 const source=await (await diagnostic).json(),snapshot=await (await state).json();
 assert.equal(snapshot.sessionRole,'edit');
 assert.match(snapshot.marketClock.day,/^\d{4}-\d{2}-\d{2}$/);
 async function clock(){
  await click(p.locator('#refreshCapsule'));
  const receipt=p.locator('[data-state-card=C01]');
  if(!await receipt.evaluate(node=>node.open))await click(receipt.locator('summary'));
  const readout=receipt.locator('[data-state-field="marketClock.day"]');
  await readout.waitFor({state:'visible'});
  assert.equal(await readout.innerText(),'服务端日期（北京） · '+snapshot.marketClock.day);
  await click(p.locator('#drawerClose'));
 }
 await clock();
 await card('C12');
 const evidence=p.locator('[data-diag-card=C12]');
 await click(evidence.locator(':scope > summary'));
 const value=async key=>{
  const field=evidence.locator('[data-diag-field="'+key+'"] [data-diag-value]');
  await field.waitFor({state:'visible'});return field.innerText();
 };
 assert.equal(new Date(source.ts).toISOString(),source.ts);
 assert.equal(await value('ts'),source.ts);
 assert.equal(source.notificationArchive.receiverDeliveryCertified,false);
 assert.equal(await value('notificationArchive.receiverDeliveryCertified'),'false');
 assert.match(await evidence.innerText(),/归档不证明设备实收/);
 if(source.financial===null)assert.equal(await value('financial'),'未提供');
 await click(p.locator('button[data-go=home]:visible').first());
 await evidence.waitFor({state:'hidden'});
 await clock();
 console.log(width,'C01 clock visible, C12 raw UTC and delivery status matched, returned');
 await native('C27','assets/authority');
 await button('读取账户');
 await p.locator('[data-authority-reconciliation]').waitFor();
 await button('读取拒单审计');
 await byText('已读取拒单审计').waitFor();
 await byText('offline-order-1').waitFor();
 await byText('SINGLE_POSITION_LIMIT').waitFor();
 await button('下一页审计');
 await byText('offline-order-101').waitFor();
 assert.equal(await byText('offline-order-1').count(),0);
 await button('上一页审计');
 await byText('offline-order-1').waitFor();
 await p.locator('select[name=accountId]').first().selectOption('pre');
 await button('读取账户');await p.locator('[data-authority-reconciliation]').waitFor();
 await native('C28','assets/authority?focus=evidence-pool');
 await p.fill('input[name=tradeDate]','2026-12-17');await p.fill('input[name=symbol]','600000');
 await button('核对所需证据');
 await byText('previous-close').waitFor();
 await p.fill('input[name=symbol]','600519');assert.equal(await byText('previous-close').count(),0);
 assert.deepEqual(views,['pool/read','pool/reconcile','pool/audit','pool/audit','pool/audit','pre/read','pre/reconcile','pool/risk-evidence-status']);
 const experiment=await card('C30');
 await click(experiment.locator('[data-card-load=C30]'));
 const tasks=experiment.locator('#experimentTasks');
 for(const title of ['自适应研究任务','完整实验任务'])await tasks.getByText(title,{exact:true}).waitFor();
 const checks=tasks.getByText('查询任务状态',{exact:true});
 assert.equal(await checks.count(),2);
 for(const index of [0,1]){
  const response=p.waitForResponse(r=>r.url()===origin+'/api/research/'+(index?'complete-run':'adaptive-market')+'?job=status');
  await click(checks.nth(index));
  assert.equal((await (await response).json()).result.run,null);
 }
 await p.waitForFunction(()=>[...document.querySelectorAll('#experimentTasks output')].filter(n=>n.textContent.includes('当前会话没有可核对')).length===2);
 assert.equal(await tasks.locator('button:disabled').filter({hasText:'取消本次计算'}).count(),2);
 assert.equal(await tasks.locator('button:enabled').filter({hasText:'取消本次计算'}).count(),0);
 await native('C30','lab/strategies');
 await button('读取最新归档');
 await p.getByText(/自适应归档目录未配置/).first().waitFor();
 console.log(width,'C30 both task receipts, archive unconfigured, cancellation disabled');
 await native('C23','lab/learning?focus=progress');
 await click(p.locator('[data-workspace-route="lab/strategies"]'));
 await click(p.locator('[data-workspace-route="lab/evolution"]'));
 const workspace=p.locator('[data-testid=evolution-workbench]');
 await workspace.waitFor();
 await workspace.getByText('研究进化工作台',{exact:true}).first().waitFor();
 // First let the native default-symbol lookup release its workspace slot.
 const refresh=workspace.getByText('刷新证据',{exact:true}).first();
 await p.waitForFunction(()=>[...document.querySelectorAll('[data-testid=evolution-workbench] button')].some(b=>b.textContent==='刷新证据'&&!b.disabled),undefined,{timeout:30000});
 const input=workspace.locator('input[maxlength="6"]').first();
 await input.fill('600001');
 assert.equal(await input.inputValue(),'600001');
 await workspace.locator('output').filter({hasText:'查询条件已改变'}).first().waitFor();
 // Follow only the native client's finite WORKSPACE_BUSY retries. Never issue a second read here.
 const response=p.waitForResponse(async r=>{
  const url=new URL(r.url());
  if(url.pathname!=='/api/research/evolution'||url.searchParams.get('symbol')!=='600001')return false;
  return r.status()!==503||(await r.json()).code!=='WORKSPACE_BUSY';
 },{timeout:30000});
 await click(refresh);
 const receipt=await response;
 assert.equal(receipt.status(),200);
 const data=await receipt.json();
 assert.equal(data.result?.code,'600001');
 await p.waitForFunction(()=>!document.querySelector('[data-testid=evolution-workbench] button:disabled.fy-button.primary')||
   [...document.querySelectorAll('[data-testid=evolution-workbench] button')].some(b=>b.textContent==='刷新证据'&&!b.disabled),undefined,{timeout:30000});
 console.log(width,'C23 editor workbench queried symbol 600001');
 if(width===1440){
  // Separate fault injection after the unmodified read. Only the first GET is
  // intercepted. The native reader must obtain the new symbol from the worker.
  const match=url=>url.pathname==='/api/research/evolution'&&url.searchParams.get('symbol')==='600002';
  await p.route(match,r=>{
   assert.equal(r.request().method(),'GET');
   return r.fulfill({status:503,json:{ok:false,code:'WORKSPACE_BUSY',error:'隔离繁忙'}});
  },{times:1});
  await input.fill('600002');
  const recovered=p.waitForResponse(r=>match(new URL(r.url()))&&r.status()===200,{timeout:30000});
  await click(refresh);
  assert.equal((await (await recovered).json()).result?.code,'600002');
  await workspace.locator('output').filter({hasText:'研究证券 600002'}).first().waitFor();
  console.log(width,'C23 isolated busy response followed by native 600002 read and display');
 }
 assert.deepEqual(errors,[]);
 console.log(width,views,'cleared after symbol change');
 await p.close();
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||process.env.V6_CHROMIUM_PATH||process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 try{
  const f=await createFixture({count:0});
  try{
   const journal=require('../src/core/rejection-audit').createRejectionAudit(require('node:path').join(f.tmp,'data/order-accounts/pool.json.audit.json'));
   for(let i=1;i<=101;i++)journal.append({action:'submit',input:{symbol:'600000',orderId:'offline-order-'+i},reasonCodes:['SINGLE_POSITION_LIMIT'],policyVersion:'offline-policy',revision:1,at:Date.now()});
   const files=require('node:fs'),dir=require('node:path').join(f.tmp,'data/order-accounts');
   const snapshot=()=>files.readdirSync(dir).filter(name=>/^(pool|pre)\.json(\.audit\.json)?$/.test(name)).sort()
     .map(name=>[name,files.readFileSync(require('node:path').join(dir,name))]);
   const before=snapshot();
   for(const role of ['view','edit'])for(const width of [390,1440])await verify(browser,f,width,role);
   assert.deepEqual(snapshot(),before,'no account or rejection journal mutation');}finally{await f.close();}
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
