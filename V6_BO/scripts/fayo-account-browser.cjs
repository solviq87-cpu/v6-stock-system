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
 assert.deepEqual(errors,[]);
 console.log(width,views,'cleared after symbol change');
 await p.close();
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.V6_CHROMIUM_PATH||process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
 try{
  const f=await createFixture({count:0});
  try{
   const journal=require('../src/core/rejection-audit').createRejectionAudit(require('node:path').join(f.tmp,'data/order-accounts/pool.json.audit.json'));
   for(let i=1;i<=101;i++)journal.append({action:'submit',input:{symbol:'600000',orderId:'offline-order-'+i},reasonCodes:['SINGLE_POSITION_LIMIT'],policyVersion:'offline-policy',revision:1,at:Date.now()});
   for(const width of [390,1440])await verify(browser,f,width);}finally{await f.close();}
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
