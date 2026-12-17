'use strict';
// Isolated temporary account snapshots. No production sessions, orders or webhooks.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
async function verify(browser,f,width){
 const p=await browser.newPage({viewport:{width,height:860},hasTouch:width===390,serviceWorkers:'block'});
 p.setDefaultTimeout(10000);
 const origin='http://127.0.0.1:'+f.port;
 const views=[],errors=[];
 await p.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},f.token);
 await p.route('**/*',r=>{
  const req=r.request(),u=new URL(req.url());
  if(u.origin!==origin||req.method()!=='GET'){errors.push(u.pathname);return r.abort();}
  if(u.pathname==='/api/research/order-account')views.push(u.searchParams.get('accountId')+'/'+u.searchParams.get('view'));
  return r.continue();
 });
 p.on('pageerror',e=>errors.push(e.message));
 const click=async locator=>width===390?locator.tap():locator.click();
 const byText=t=>p.getByText(t,{exact:true}).first();
 const button=t=>click(byText(t));
 async function card(id){
  await click(p.locator('.search-entry'));await p.fill('#searchInput',id);
  await click(p.locator('#searchResults [data-card='+id+']'));await click(p.locator('#sheet [data-to]').first());
 }
 await p.goto(origin+'/nova/muse-live.html');
 // A textContent assertion alone also passed when .subnote was display:none
 // on phones. Require visible state and a real round-trip to its source.
 const readout=p.locator('#snapshotReadout');
 await readout.waitFor({state:'visible'});
 assert.match(await readout.innerText(),/服务端日期 \d{4}-\d{2}-\d{2}/);
 const diagnostic=p.waitForResponse(r=>r.url()===origin+'/api/diag'&&r.request().method()==='GET');
 await click(p.locator('#inspectDiag'));
 const source=await (await diagnostic).json();
 const evidence=p.locator('#diagEvidence');
 await evidence.waitFor({state:'visible'});
 assert.equal(new Date(source.ts).toISOString(),source.ts);
 const fields=await evidence.innerText();
 assert(fields.includes(source.ts));
 assert.equal(source.notificationArchive.receiverDeliveryCertified,false);
 assert(fields.includes('未认证'));
 if(source.financial===null)assert(fields.includes('暂无财报档案'));
 await click(p.locator('button[aria-label="返回上一页"]').first());
 await readout.waitFor({state:'visible'});
 assert.equal(await evidence.count(),0);
 console.log(width,'C01 clock visible, C12 raw UTC and delivery status matched, returned');
 await card('C27');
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
 await card('C28');
 await p.fill('input[name=tradeDate]','2026-12-17');await p.fill('input[name=symbol]','600000');
 await button('核对所需证据');
 await byText('previous-close').waitFor();
 await p.fill('input[name=symbol]','600519');assert.equal(await byText('previous-close').count(),0);
 assert.deepEqual(views,['pool/read','pool/reconcile','pool/audit','pool/audit','pool/audit','pre/read','pre/reconcile','pool/risk-evidence-status']);
 await card('C30');
 await byText('自适应研究任务').waitFor();
 await byText('完整实验任务').waitFor();
 await button('读取最新归档');
 await p.getByText(/自适应归档目录未配置/).first().waitFor();
 await button('查询任务状态');
 await p.waitForFunction(()=>document.querySelectorAll('output').length>=2&&
   [...document.querySelectorAll('output')].filter(n=>n.textContent.includes('当前会话没有可核对')).length===2);
 assert.equal(await p.getByText('取消本次计算',{exact:true}).count(),0);
 console.log(width,'C30 both task receipts, archive unconfigured, no cancellation in read-only preview');
 await card('C23');
 await button('展开研究进化工作台');
 const workspace=p.locator('[data-testid=evolution-workbench]');
 await workspace.waitFor();
 await workspace.getByText('研究进化工作台',{exact:true}).first().waitFor();
 await workspace.locator('input[maxlength="6"]').first().fill('600001');
 const response=p.waitForResponse(r=>r.url().includes('/api/research/evolution?')&&r.url().includes('symbol=600001'),{timeout:30000});
 const refresh=workspace.getByText('刷新证据',{exact:true}).first();
 await refresh.click({timeout:30000});
 const data=await (await response).json();
 assert.equal(data.result?.code,'600001');
 await p.waitForFunction(()=>!document.querySelector('[data-testid=evolution-workbench] button:disabled.fy-button.primary')||
   [...document.querySelectorAll('[data-testid=evolution-workbench] button')].some(b=>b.textContent==='刷新证据'&&!b.disabled),undefined,{timeout:30000});
 console.log(width,'C23 editor workbench queried symbol 600001');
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
   for(const width of [390,1440])await verify(browser,f,width);}finally{await f.close();}
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
