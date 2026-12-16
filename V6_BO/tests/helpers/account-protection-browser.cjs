'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {gunzipSync}=require('node:zlib');
const {createFixture}=require('./v6-studio-fixture');
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
// The original old account bytes are loaded only after normal fixture startup.
// This is a read-only UI test, not a pool migration or restart certification.
async function checkAccountProtection({browser,output}){
 const results=[];
 for(const scenario of ['conflict','valid']){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-protection-browser-')),accounts=path.join(root,'accounts'),file=path.join(accounts,'pool.json'),clockFile=path.join(root,'clock');
  const now=Date.parse('2026-11-17T10:00:00+08:00'),bytes=gunzipSync(fs.readFileSync(path.join(__dirname,'../fixtures/stage4-original-corporate-'+scenario+'.json.gz')));
  fs.writeFileSync(clockFile,String(now));let fixture;
  try{
   const prior=process.env.V6_ORDER_ACCOUNTS_DIR;
   try{process.env.V6_ORDER_ACCOUNTS_DIR=accounts;fixture=await createFixture({count:1,clockFile});}
   finally{if(prior===undefined)delete process.env.V6_ORDER_ACCOUNTS_DIR;else process.env.V6_ORDER_ACCOUNTS_DIR=prior;}
   fs.writeFileSync(file,bytes);
   const origin='http://127.0.0.1:'+fixture.port;
   const viewIdentity=await fixture.request('/api/lock/status','GET',null,fixture.viewerToken);assert.equal(viewIdentity.body.role,'view','negative control is a real approved view identity');
   for(const width of [1440,390]){
    const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),requests=[],writes=[],errors=[],external=[];
    await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(external.push(new URL(r.request().url()).origin),r.abort()));
    await context.addInitScript(({token,now})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');const D=Date;globalThis.Date=class extends D{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};},{token:fixture.token,now});
    const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
    page.on('request',request=>{requests.push(request);if(new URL(request.url()).pathname==='/api/research/order-account'&&request.method()==='POST'&&!['read','reconcile'].includes(request.postDataJSON()?.action))writes.push(request.postDataJSON()?.action);});
    await page.goto(origin+'/nova/index.html'+'#/assets/authority');
    const start=requests.length,isReconcile=request=>request.method()==='POST'&&new URL(request.url()).origin===origin&&new URL(request.url()).pathname==='/api/research/order-account'&&request.postDataJSON()?.action==='reconcile'&&request.postDataJSON()?.accountId==='pool';
    const awaited=page.waitForResponse(r=>requests.slice(start).includes(r.request())&&isReconcile(r.request()));
    await page.getByRole('button',{name:'读取账户',exact:true}).click();const response=await awaited,body=await response.json();await response.finished();
    assert.equal(response.status(),200);assert.equal(body.ok,true);assert.equal(body.result.accountRevision,4);
    assert.equal(body.result.status,scenario==='conflict'?'restricted':'consistent');assert.equal(body.result.newExposureAllowed,scenario!=='conflict');
    assert.equal(body.result.corporateAmountEvidence.status,scenario==='conflict'?'conflict':'legacy-unversioned-amounts-only');
    assert.equal(body.result.corporateAmountEvidence.legacyUnversioned,1);assert.equal(body.result.corporateAmountEvidence.strictV1,0);
    assert.equal(body.result.corporateAmountEvidence.externalVerified,false);assert.equal(body.result.corporateAmountEvidence.accountMutated,false);
    assert.equal(requests.slice(start).filter(isReconcile).length,1,'this explicit read must finish one current reconciliation');
    const summary=page.locator('[data-authority-reconciliation="'+(scenario==='conflict'?'restricted':'consistent')+'"]');await summary.waitFor();
    const authority=await summary.innerText();
    assert.match(authority,scenario==='conflict'?/已限制新增风险/:/原内部范围一致/);
    assert.match(authority,scenario==='conflict'?/已证权益结算金额矛盾 · 只读保护/:/旧权益金额未版本认证/);
    assert.doesNotMatch(authority,/\[object Object\]|undefined|\/private\/|Bearer /);
    const holdingCell=page.locator('.fy-operations table').first().locator('tbody td').first();assert.equal(await holdingCell.innerText(),'600000');assert.equal(await holdingCell.evaluate(n=>getComputedStyle(n).whiteSpace),'nowrap');
    const authorityGeometry=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(authorityGeometry.scroll<=authorityGeometry.width+2,'the complete holding table must scroll inside its original wrapper');
    if(scenario==='conflict')assert.doesNotMatch(await page.locator('.fy-operations').innerText(),/主账户已读取 · 原始账务与委托相互核对。/);
    else assert.doesNotMatch(authority,/已证权益结算金额矛盾/);
    if(output)await page.screenshot({path:path.join(output,'authority-protection-'+scenario+'-'+width+'.png'),fullPage:true});
    await page.evaluate(()=>location.hash='#/lab/desk');await page.getByRole('button',{name:'读取交叉风险证据',exact:true}).waitFor();
    const riskStart=requests.length,isRisk=request=>request.method()==='GET'&&new URL(request.url()).origin===origin&&new URL(request.url()).pathname==='/api/research/risk-center'&&new URL(request.url()).searchParams.get('advanced')==='1';
    const riskPending=page.waitForResponse(r=>requests.slice(riskStart).includes(r.request())&&isRisk(r.request()));
    await page.getByRole('button',{name:'读取交叉风险证据',exact:true}).click();const riskResponse=await riskPending,riskBody=await riskResponse.json();await riskResponse.finished();
    assert.equal(riskResponse.status(),200);assert.equal(riskBody.ok,true);
    const riskAccount=riskBody.result.advancedAccounts.accounts.find(r=>r.account==='pool');assert.equal(riskAccount.reconciliation.status,body.result.status);
    assert.equal(requests.slice(riskStart).filter(isRisk).length,1,'one original advanced risk GET must finish for this click');
    const riskPanel=page.getByRole('heading',{name:'精选模拟账户',exact:true}).locator('xpath=ancestor::section[1]');await riskPanel.waitFor();
    await riskPanel.getByText(scenario==='conflict'?'已限制新增风险':'原内部范围一致',{exact:true}).waitFor();const riskText=await riskPanel.innerText();
    assert.match(riskText,scenario==='conflict'?/已证权益结算金额矛盾/:/旧权益金额未版本认证/);
    if(scenario==='conflict')assert.match(riskText,/内部结构一致不能解除限制/);
    else assert.doesNotMatch(riskText,/已证权益结算金额矛盾/);
    assert.doesNotMatch(riskText,/\[object Object\]|undefined/);
    const localBackground=await riskPanel.evaluate(n=>getComputedStyle(n).backgroundColor);assert.equal(localBackground,'rgba(0, 0, 0, 0)','the native light-theme text must not retain the old dark section background');
    const geometry=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(geometry.scroll<=geometry.width+2);
    if(output)await page.screenshot({path:path.join(output,'risk-protection-'+scenario+'-'+width+'.png'),fullPage:true});
    assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.deepEqual(fs.readFileSync(file),bytes);
    results.push({scenario,width,originalNativeHTTP:true,completedReconcileRequests:1,completedAdvancedRiskRequests:1,restricted:scenario==='conflict',legacyAmountsNotCertified:body.result.corporateAmountEvidence.legacyUnversioned===1&&body.result.corporateAmountEvidence.strictV1===0&&body.result.corporateAmountEvidence.externalVerified===false,accountBytesUnchanged:true,accountSha256:hash(bytes),actualAccountWrites:0,errors});await context.close();
   }
   for(const token of ['',fixture.viewerToken]){
    for(const action of ['read','reconcile']){const denied=await fixture.request('/api/research/order-account','POST',{accountId:'pool',action},token);assert.notEqual(denied.body?.ok,true);assert.equal(denied.body?.result,undefined);}
    const deniedRisk=await fixture.request('/api/research/risk-center?advanced=1','GET',null,token);assert.notEqual(deniedRisk.body?.ok,true);assert.equal(deniedRisk.body?.result,undefined);
   }
   const context=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:'block'});await context.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','view');},fixture.viewerToken);
   const page=await context.newPage();await page.goto(origin+'/nova/index.html#/assets/authority');await page.getByText('这是你的私人工作区',{exact:true}).waitFor();assert.equal(await page.locator('[data-authority-reconciliation]').count(),0);assert.doesNotMatch(await page.locator('.fy-main').innerText(),/98,955|cent-rights|权益结算现金与成本金额/);await context.close();
   assert.deepEqual(fs.readFileSync(file),bytes);
  }finally{await fixture?.close();fs.rmSync(root,{recursive:true,force:true});}
 }
 return {scope:'native authorized HTTP/read-only original authority and risk views; old synthetic fixture bytes after normal isolated startup',actualDevice:false,realExternalMessages:0,realTrades:0,realApprovedViewerDenied:true,anonymousDenied:true,results};
}
module.exports={checkAccountProtection};
