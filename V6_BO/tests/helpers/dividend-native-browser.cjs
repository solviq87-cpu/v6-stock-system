'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const bounded=p=>{let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('original controlled dividend response not reached')),15000);})]).finally(()=>clearTimeout(timer));};
async function verifyNativeDividends({fixture,browser,clockOffsetMs,output}){
 const origin='http://127.0.0.1:'+fixture.port,results=[];
 const isArchive=(request,symbol,provider)=>{const u=new URL(request.url());return request.method()==='GET'&&u.origin===origin&&u.pathname==='/api/research/stock-observations'&&u.searchParams.get('symbol')===symbol&&u.searchParams.get('provider')===provider;};
 async function openStock(page,code){
  await page.getByRole('button',{name:'搜索股票与功能',exact:true}).click();const search=page.getByRole('dialog',{name:'全局搜索',exact:true});
  await search.getByRole('searchbox',{name:'搜索股票与工作空间',exact:true}).fill(code);
  const choice=search.locator('button.fy-search-row').filter({has:page.getByText(code,{exact:true})});
  await choice.getByText('隔离测试'+Number(code.slice(-1)),{exact:true}).waitFor();
  assert.equal(await choice.locator('.fy-search-code').innerText(),code);
  await choice.click();
  const drawer=page.getByRole('dialog',{name:'股票研究面板',exact:true});await drawer.waitFor();await drawer.getByRole('button',{name:'公告',exact:true}).click();return drawer;
 }
 for(const width of [1366,390]){
  const login=await fixture.relogin('dividend-native-'+width,'隔离分红展示验收');
  assert.equal(login.body.ok,true);assert.equal(login.body.role,'edit');
  assert.equal(typeof login.body.deviceToken,'string');
  assert.notEqual(login.body.token,fixture.token);
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),requests=[],failed=[],errors=[],external=[];
  try{
   await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():(external.push(new URL(route.request().url()).origin),route.abort()));
   await context.addInitScript(({token,offset})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');const D=Date;globalThis.Date=class extends D{constructor(...args){super(...(args.length?args:[D.now()+offset]));}static now(){return D.now()+offset;}};},{token:login.body.token,offset:clockOffsetMs});
   const page=await context.newPage();page.setDefaultTimeout(15000);page.on('request',r=>requests.push(r));page.on('requestfailed',r=>failed.push(r));page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+'/nova/index.html'+'#/opportunities/quant');let drawer=await openStock(page,'600000'),fold=drawer.locator('[data-dividend-evidence="600000"]');await fold.waitFor();
   assert.equal(requests.filter(r=>new URL(r.url()).pathname==='/api/research/stock-observations').length,0,'a closed native disclosure must not fetch research');
   async function read(symbol,provider,trigger){
    const start=requests.length,pending=page.waitForResponse(r=>requests.slice(start).includes(r.request())&&isArchive(r.request(),symbol,provider));await trigger();const response=await pending,reply=await response.json();await response.finished();
    assert.equal(response.status(),200);assert.equal(reply.ok,true);assert.equal(reply.result.evidenceBundle.symbol,symbol);assert.equal(reply.result.evidenceBundle.provider,provider);
    assert.equal(requests.slice(start).filter(r=>isArchive(r,symbol,provider)).length,1);
    await drawer.getByText('合成分红计划 '+symbol+' '+provider,{exact:true}).waitFor();return reply;
   }
   const initial=await read('600000','eastmoney',()=>fold.locator(':scope > summary').click());
   assert.equal(initial.result.stockStatus.dividendEvents.records[0].pretaxBonusRmb,0);
   await fold.getByText('0',{exact:true}).waitFor();assert.match(await fold.innerText(),/2026-12-10/);assert.match(await fold.innerText(),/当前适用与实际现金到账/);assert.match(await fold.innerText(),/计量基数未认证/);
   const precision=await read('600000','tencent',()=>fold.getByLabel('分红证据档案来源',{exact:true}).selectOption('tencent'));
   assert.equal(precision.result.stockStatus.dividendEvents.records[0].pretaxBonusRmb,0.0001);await fold.getByText('0.0001',{exact:true}).waitFor();
   if(output){fs.mkdirSync(output,{recursive:true});await fold.screenshot({path:path.join(output,'native-dividend-precision-'+width+'.png')});}
   // Hold the actual original server response; no body/status/headers are invented.
   async function holdOriginal(symbol,provider,trigger,whileHeld){
    let mark,release,finish;const held=new Promise(r=>{mark=r;}),gate=new Promise(r=>{release=r;}),done=new Promise(r=>{finish=r;});
    const pattern='**/api/research/stock-observations?**';
    const handler=async route=>{if(!isArchive(route.request(),symbol,provider))return route.continue();try{
     const response=await route.fetch(),reply=await response.json();assert.equal(response.status(),200);assert.equal(reply.result.evidenceBundle.symbol,symbol);assert.equal(reply.result.evidenceBundle.provider,provider);mark({request:route.request(),reply});await gate;
     try{await route.fulfill({response});finish(null);}catch(error){if(route.request().failure())finish(null);else finish(error);}
    }catch(error){mark({error});finish(error);}};
    await page.route(pattern,handler);await trigger();const original=await bounded(held);if(original.error)throw original.error;
    await whileHeld(original);release();const error=await bounded(done);await page.unroute(pattern,handler);if(error)throw error;
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert.ok(failed.includes(original.request),'the original request must be cancelled when its selection is superseded');return original;
   }
   await holdOriginal('600000','eastmoney',()=>fold.getByLabel('分红证据档案来源',{exact:true}).selectOption('eastmoney'),async()=>{
    await read('600000','tencent',()=>fold.getByLabel('分红证据档案来源',{exact:true}).selectOption('tencent'));
   });
   assert.match(await fold.innerText(),/0\.0001/);assert.doesNotMatch(await fold.innerText(),/合成分红计划 600000 eastmoney/);
   const oldFold=await fold.elementHandle();
   await holdOriginal('600000','eastmoney',()=>fold.getByLabel('分红证据档案来源',{exact:true}).selectOption('eastmoney'),async()=>{
    await drawer.getByRole('button',{name:'关闭股票研究面板',exact:true}).click();assert.doesNotMatch(await oldFold.evaluate(n=>n.textContent),/合成分红计划/);
    drawer=await openStock(page,'600001');fold=drawer.locator('[data-dividend-evidence="600001"]');await fold.waitFor();await read('600001','eastmoney',()=>fold.locator(':scope > summary').click());
   });
   assert.match(await fold.innerText(),/合成分红计划 600001 eastmoney/);assert.doesNotMatch(await fold.innerText(),/合成分红计划 600000/);
   const geometry=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(geometry.scroll<=geometry.width+2);
   if(output){fs.mkdirSync(output,{recursive:true});await fold.screenshot({path:path.join(output,'native-dividend-'+width+'.png')});}
   const currentFold=await fold.elementHandle(),revoked=await fixture.request('/api/lock/revoke','POST',{confirm:true,id:crypto.createHash('sha256').update(login.body.deviceToken).digest('hex')});assert.equal(revoked.body.ok,true);assert.equal(revoked.body.revoked,1);
   await page.locator('.fy-gate').waitFor({state:'visible',timeout:12000});assert.doesNotMatch(await currentFold.evaluate(n=>n.textContent),/合成分红计划/);
   assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
   assert.equal(requests.filter(r=>new URL(r.url()).pathname==='/api/research/observe-stock').length,0);
   assert.ok(requests.filter(r=>new URL(r.url()).pathname==='/api/research/stock-observations').every(r=>r.method()==='GET'));
   results.push({width,originalArchivedHTTP:true,zeroPreserved:true,precision0001Preserved:true,futurePlanDateDisplayed:true,closedFoldNoRead:true,providerLateReplyCancelled:true,stockLateReplyCancelled:true,revocationClearedPrivateDOM:true,collectionRequests:0,errors});
  }finally{await context.close();}
 }
 const identity=await fixture.request('/api/lock/status','GET',null,fixture.viewerToken);assert.equal(identity.body.role,null);
 for(const token of ['',fixture.viewerToken]){const denied=await fixture.request('/api/research/stock-observations?symbol=600000&provider=eastmoney','GET',null,token);assert.notEqual(denied.body?.ok,true);assert.equal(denied.body?.result,undefined);}
 const context=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:'block'}),reads=[];
 try{
  await context.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','view');},fixture.viewerToken);const page=await context.newPage();page.on('request',r=>{if(new URL(r.url()).pathname==='/api/research/stock-observations')reads.push(r);});
  await page.goto(origin+'/nova/index.html#/opportunities/quant');await page.locator('.fy-gate input[name=password]').waitFor();
  assert.equal(await page.evaluate(()=>localStorage.getItem('qd_device')),null);
  assert.equal(await page.locator('[data-dividend-evidence]').count(),0);
  assert.equal(reads.length,0);assert.doesNotMatch(await page.locator('body').innerText(),/合成分红计划/);
 }finally{await context.close();}
 return {scope:'original native company tab + original archived HTTP and original frozen evidence; synthetic supplier bytes, not real-market or physical-device proof',retiredViewerDenied:true,anonymousDenied:true,actualDevice:false,realExternalMessages:0,realTrades:0,results};
}
module.exports={verifyNativeDividends};
