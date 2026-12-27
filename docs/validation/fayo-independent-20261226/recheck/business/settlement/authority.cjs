'use strict';
// One ordinary account, synthetic owner, reads through the original page and the read-only projection.
// Source is a published distribution applied to an original WB122 paper holding as a scenario only.
const {get,hash,cent}=require('./book.cjs');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{createFixture}=get('tests/helpers/v6-studio-fixture');
const base=path.resolve(process.argv[2]),bytes=fs.readFileSync(path.join(base,'docs/validation/fayo-wb122-real-market-input-20261225.json')),issuer=fs.readFileSync(process.argv[3]);
const raw=JSON.parse(bytes),acts=JSON.parse(issuer),symbol='601857',accountId='pool',quantity=9000;
assert.equal(hash(bytes),acts.wbSha256);
const notice=acts.notices.find(n=>n.symbol===symbol);
const bars=raw.stocks.find(p=>p.symbol===symbol).bars,open=d=>bars.find(b=>b.date===d).open;
const amount=cent(quantity*Number(notice.cashEntitledPerShare))/100;
assert.equal(amount,2340);assert.equal(open(notice.record),11.08);assert.equal(open('2026-09-18'),10.53);
const e={sha:process.env.AUDIT_SHA,input:hash(bytes),issuer:hash(issuer),node:process.version,
 scope:'Temporary simulated pool only. Exercise the normal imported-file UI using a synthetic gross cash settlement on an original WB122 baseline lot. No actual settlement, dividend tax, broker, user holdings, live time, external call or delivery.',
 sourceFiles:Object.fromEntries(['server.js','public/nova/operations.js','public/nova/account-readout.mjs','src/core/corporate-settlements.js','src/core/paper-application-service.js','tests/helpers/v6-studio-fixture.js'].map(n=>[n,hash(fs.readFileSync(n))])),
 symbol,quantity,record:notice.record,ex:notice.ex,notice:notice.filing,cashScenario:amount,starts:0,gets:0,phase:'setup',external:0,otherPosts:0,errors:0,views:[]};
assert.equal(e.sha,'19739e0ab5c7fef6c40ec41002877c2fe1c30e89');
assert.ok(!Object.keys(process.env).some(k=>/TOKEN|PASSWORD|WEBHOOK|SECRET|FEISHU|QD_|V6_/.test(k)));
const root=fs.mkdtempSync(path.join(os.tmpdir(),'trial-account-')),clockFile=path.join(root,'clock'),accounts=path.join(root,'accounts'),file=path.join(accounts,accountId+'.json');
const api='/api/research/order-account',digest=()=>hash(fs.readFileSync(file));
let now,day,f,owner,browser;
function at(d){day=d;now=Date.parse(d+'T10:00:00+08:00');fs.writeFileSync(clockFile,String(now))}
async function boot(){
 if(f){await f.close();f=null}
 process.env.V6_ORDER_ACCOUNTS_DIR=accounts;
 f=await createFixture({count:1,clockFile,extraGuard:"require('node:net').Socket.prototype.connect=function(){throw Error('offline')}"});
 const r=await f.request('/api/lock/unlock','POST',{role:'edit',password:f.password,fp:'fixture-local',name:'temporary'},'');
 assert.equal(r.body.ok,true);owner=r.body.deviceToken;assert.ok(owner);e.starts++;
}
async function call(action,extra={}){
 const read=['read','reconcile'].includes(action);
 if(read)e.gets++;
 const r=await f.request(read?api+'?accountId='+accountId+'&view='+action:api,read?'GET':'POST',read?null:{accountId,action,...extra},owner);
 assert.equal(r.status,200,action);assert.equal(r.body.ok,true);
 assert.ok(r.body.paperOnly&&!r.body.verifiedLive&&!r.body.brokerConnected);
 return r.body.result;
}
async function trade(side,lowerLimit,upperLimit){
 const orderId=side,price=open(day);
 await call('submit',{order:{orderId,symbol,side,quantity,tradeDate:day,timeInForce:'DAY',limitPrice:price}});
 const quote={symbol,price,upperLimit,lowerLimit,tradeDate:day,timestamp:now,volume:10000000,volumeUnit:'shares',suspended:false,tradable:true,source:'simulated'};
 const r=await call('fill',{orderId,eventId:side+'-once',quote});const ev=r.account.events.at(-1);assert.equal(ev.quantity,quantity);
 e[side]={date:day,fee:ev.fee,cash:r.account.cash,realizedPnl:ev.realizedPnl??null,revision:r.revision};
}
async function pageCase(width,event,mode){
 const origin='http://127.0.0.1:'+f.port,ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
 const row={width,mode,actions:[]};e.views.push(row);
 const prior=await call('read'),before=digest();
 try{
  await ctx.route('**/*',r=>{
   const req=r.request(),url=new URL(req.url());
   if(url.origin!==origin){e.external++;return r.abort()}
   if(req.method()==='POST'){
    if(url.pathname!==api){e.otherPosts++;return r.abort()}
    const a=req.postDataJSON();
    if(a.accountId!==accountId||!['read','settle','reconcile','risk-evidence-status','audit'].includes(a.action)){e.otherPosts++;return r.abort()}
    row.actions.push(a.action);
   }
   return r.continue();
  });
  await ctx.addInitScript(({t,now})=>{localStorage.setItem('qd_device',t);localStorage.setItem('qd_role','edit');const D=Date;globalThis.Date=class extends D{constructor(...a){super(...(a.length?a:[now]))}static now(){return now}}},{t:owner,now});
  const p=await ctx.newPage();p.setDefaultTimeout(11000);p.on('pageerror',()=>e.errors++);
  e.phase='page-'+mode;await p.goto(origin+'/nova/index.html#/assets/authority?focus=settlement-pool');
  const input=p.locator('input[name=settlement]');
  const preview=p.getByRole('button',{name:'预览权益结算',exact:true}),dialog=p.getByRole('alertdialog',{name:'导入权益结算'});
  const pick=async x=>input.setInputFiles({name:'scenario.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(x))});
  const show=async()=>{await preview.click();await dialog.waitFor();assert.ok((await dialog.innerText()).includes(symbol))};
  await pick(event);e.phase='preview-'+mode;await show();
  row.previewVersion=(await dialog.innerText()).includes('账户版本 '+prior.revision);
  row.detectedPrior=(await dialog.innerText()).includes('已有同编号事件');
  assert.ok(row.previewVersion);assert.equal(row.detectedPrior,mode!=='initial');
  await dialog.getByRole('button',{name:'取消',exact:true}).click();assert.equal(digest(),before);
  row.cancelledWithoutSettle=!row.actions.includes('settle');assert.ok(row.cancelledWithoutSettle);
  if(mode==='initial'){
   await show();await pick({...event,cashDelta:amount+1});
   await dialog.getByRole('button',{name:'确认执行',exact:true}).click();await dialog.getByText(/文件已更换|文件已变更/).waitFor();
   row.fileChangedNoWrite=digest()===before&&!row.actions.includes('settle');assert.ok(row.fileChangedNoWrite);
   await dialog.getByRole('button',{name:'取消',exact:true}).click();await pick(event);
  }
  await show();e.phase='confirm-'+mode;
  const settle=p.waitForResponse(r=>new URL(r.url()).pathname===api&&r.request().method()==='POST'&&r.request().postDataJSON()?.action==='settle');
  await dialog.getByRole('button',{name:'确认执行',exact:true}).click();const r=await settle;row.status=r.status();
  const result=await r.json();assert.equal(result.ok,mode!=='conflict');
  if(mode==='conflict'){await dialog.locator('.fy-status').waitFor();row.conflictReported=true}
  else{
   await dialog.waitFor({state:'hidden'});
   const msg=mode==='initial'?'权益结算已入账':'已核对原结算记录，未重复入账';
   await p.getByText(new RegExp(msg+'.*'+symbol)).first().waitFor();row.successReadback=true;
  }
  const after=await call('read');row.revision=after.revision;row.cash=after.account.cash;row.count=after.corporateEvents.length;
  row.sameBytes=digest()===before;
  assert.equal(row.sameBytes,mode!=='initial');assert.equal(row.revision,prior.revision+Number(mode==='initial'));
  assert.equal(row.count,1);assert.equal(row.actions.filter(a=>a==='settle').length,1);
  assert.equal(row.cash,2540.22);
 }finally{await ctx.close()}
}
(async()=>{
 try{
  at(notice.record);await boot();
  const first=await call('read');assert.equal(first.account.cash,100000);
  const tariff={version:'hypothesis8',effectiveFrom:'2026-01-01',feeBps:8,minFee:0,sellTaxBps:5};
  await call('configure',{configuration:{expectedRevision:first.revision,feeSchedules:[tariff]}});
  await trade('buy',9.94,12.14);assert.equal(e.buy.cash,200.22);
  at(notice.ex);const before=await call('read'),p=before.account.positions[symbol];
  const x={eventId:'evt-'+notice.filing,actionId:'event-'+notice.filing,sourceRecordId:'scenario-'+notice.filing,symbol,kind:'cash-dividend',source:'imported',provider:'simulation-only',effectiveDate:day,publishedAt:day+'T09:15:00+08:00',expectedQuantity:p.quantity,expectedCostBasis:p.lots.reduce((s,l)=>s+cent(l.cost),0)/100,cashDelta:amount,shareDelta:0,basisDelta:0};
  assert.equal(x.expectedCostBasis,99799.78);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||'/usr/bin/chromium',args:['--disable-background-networking','--disable-sync']});e.browser=browser.version();
  await pageCase(1440,x,'initial');await pageCase(390,x,'repeat');await pageCase(390,{...x,cashDelta:amount+1},'conflict');
  await boot();await pageCase(1440,x,'cold');
  at('2026-09-18');await trade('sell',9.56,11.68);
  const read=await call('read'),recon=await call('reconcile');
  e.final={cash:read.account.cash,unchangedCount:read.corporateEvents.length===1,externallyVerified:read.corporateEvents[0].verifiedExternal,balanced:recon.internallyConsistent&&recon.quantityFlowVerified&&recon.cashReconciled,external:recon.completeExternalReconciliation};
  assert.equal(cent(read.account.cash),9718702);assert.ok(e.final.balanced&&!e.final.external);
  assert.equal(e.external+e.errors+e.otherPosts,0);e.phase='done';
 }catch(x){e.failure={kind:x.name,line:x.stack?.match(/authority\.cjs:(\d+)/)?.[1]};process.exitCode=1}
 finally{if(browser)await browser.close();if(f)await f.close();fs.rmSync(root,{recursive:true,force:true});console.log(JSON.stringify(e,null,2))}
})();
