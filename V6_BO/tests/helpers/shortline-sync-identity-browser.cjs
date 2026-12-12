'use strict';
// Native host, native private shortline writer, isolated synthetic observations.
// Empty market data stays explicitly missing; no suppliers or production files.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),os=require('node:os'),assert=require('node:assert/strict');
module.exports=async({browser,publicRoot=path.resolve(__dirname,'../../public')})=>{
 const {shortlineJob}=await import('../../src/research/shortline/store.mjs');
 const roots=[],report=[];let root,gate=null,hold=false,fail=false;const posts=[];
 const server=http.createServer(async(req,res)=>{const pathname=new URL(req.url,'http://localhost').pathname;
  try{
   if(pathname==='/api/research/shortline'){
    let raw='';for await(const bytes of req)raw+=bytes;const input=raw?JSON.parse(raw):undefined;
    if(input){posts.push(input.payload.code);if(hold&&!gate)await new Promise(resolve=>gate=resolve);if(fail)throw Object.assign(Error('隔离同步失败，未更新标的'),{httpStatus:503});}
    const code=input?.payload.code,day=input?.payload.day||'2026-12-11',now=Date.now();
    const snapshot=input?{code,day,observedAtMs:now,observedAt:new Date(now).toISOString(),latestClosed:false,latestClosedDay:day,
     stock:{code,name:'隔离合成'+code},bars:[],market:[],missing:['隔离无行情数值'],evidence:[]}:undefined;
    const data=await shortlineJob({root,input,snapshot});res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
   }
   if(pathname==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><main id=mount></main>');}
   const file=path.resolve(publicRoot,'.'+pathname);if(!file.startsWith(publicRoot+path.sep)){res.writeHead(403);return res.end();}
   res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(file));
  }catch(error){res.writeHead(error.httpStatus||500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:error.message}));}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
 const mount=async page=>{await page.evaluate(async()=>{
    const {renderShortline}=await import('/nova/shortline-host.mjs');window.edit=true;window.controller=new AbortController();
    const ctx={get canEdit(){return window.edit;},signal:controller.signal,stock:'600000',state:{},onState(fn){window.refreshRead=fn;},notify(){},navigate(...values){window.lastNavigation=values;},
     api:async(url,opt={})=>{const response=await fetch(url,{method:opt.method||'GET',headers:{'Content-Type':'application/json'},body:opt.body?JSON.stringify(opt.body):undefined});
      const data=await response.json();if(!response.ok)throw Object.assign(Error(data.error),{status:response.status,body:data});return data;}};
    document.querySelector('#mount').append(await renderShortline({sub:'shortline-journal',code:'600000',date:'2026-12-11'},ctx));
   });};
 try{for(const width of [1440,390]){
  root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-sync-identity-'));roots.push(root);posts.length=0;hold=false;fail=false;
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[],external=[];
  page.on('pageerror',error=>errors.push(error.message));await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():(external.push(route.request().url()),route.abort()));
  try{
   await page.goto(origin);await mount(page);
   const status=page.locator('.fy-shortline-head .fy-note'),field=page.getByLabel('同步行情代码'),sync=page.getByRole('button',{name:'重新同步行情',exact:true}),nav=page.getByRole('navigation',{name:'同一标的联动'});
   const filter=()=>page.locator('.fy-shortline-sheet').evaluate(node=>node.shadowRoot.querySelector('[data-j=code]').value);
   await status.filter({hasText:'已读取同期研究档案'}).waitFor();await page.getByText('切换标的或账户',{exact:true}).click();
   hold=true;await field.fill('600001');await sync.click();
   await new Promise((resolve,reject)=>{let n=0;const check=()=>gate?resolve():++n>200?reject(Error('missing native POST gate')):setTimeout(check,10);check();});
   await field.fill('600002');await sync.dispatchEvent('click');await page.evaluate(()=>refreshRead(null,{manual:true}));assert.deepEqual(posts,['600000','600001']);
   hold=false;gate();gate=null;await sync.waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('.fy-shortline-head button').disabled);
   await status.filter({hasText:'600001'}).waitFor();assert.equal(await filter(),'600001','the reply selects its submitted stock, never the edited draft');
   assert.equal(await field.inputValue(),'600002','the unsent input remains a recoverable draft');assert.match(await status.innerText(),/输入尚未同步/);
   assert.equal(await nav.locator('strong').innerText(),'600001');assert.match(await nav.getByRole('link',{name:'同花顺个股行情'}).getAttribute('href'),/600001/);
   await nav.getByRole('button',{name:'历史回测'}).click();assert.match((await page.evaluate(()=>lastNavigation))[1],/600001/);
   await page.evaluate(()=>refreshRead(null,{manual:true}));assert.deepEqual(posts,['600000','600001']);assert.equal(await filter(),'600001');assert.equal(await field.inputValue(),'600002');assert.match(await status.innerText(),/输入尚未同步/);
   await sync.click();await status.filter({hasText:'600002'}).waitFor();assert.equal(await filter(),'600002');assert.equal(await nav.locator('strong').innerText(),'600002');
   await page.evaluate(()=>refreshRead(null,{manual:true}));assert.equal(await filter(),'600002');assert.equal(await field.inputValue(),'600002');
   fail=true;await field.fill('600003');await sync.click();await status.filter({hasText:'隔离同步失败'}).waitFor();assert.equal(await filter(),'600002');assert.equal(await nav.locator('strong').innerText(),'600002');fail=false;
   hold=true;await sync.click();await new Promise((resolve,reject)=>{let n=0;const check=()=>gate?resolve():++n>200?reject(Error('missing revocation gate')):setTimeout(check,10);check();});
   await page.evaluate(()=>window.edit=false);hold=false;gate();gate=null;await status.filter({hasText:'编辑授权'}).waitFor();assert.equal(await filter(),'600002');assert.equal(await sync.isDisabled(),true);
   await page.evaluate(()=>window.edit=true);await sync.dispatchEvent('click');await status.filter({hasText:'600003'}).waitFor();assert.equal(await filter(),'600003');
   // An active research form keeps the original edit protection during refresh.
   await page.locator('.fy-shortline-sheet').evaluate(node=>{const input=node.shadowRoot.querySelector('[data-j=query]');input.value='保留手动草稿';input.dispatchEvent(new Event('input',{bubbles:true}));});
   const beforeEdit=posts.length;await page.evaluate(()=>refreshRead(null,{manual:true}));assert.equal(posts.length,beforeEdit);
   assert.equal(await page.locator('.fy-shortline-sheet').evaluate(node=>node.shadowRoot.querySelector('[data-j=query]').value),'保留手动草稿');
   hold=true;await field.fill('600004');await sync.click();await new Promise((resolve,reject)=>{let n=0;const check=()=>gate?resolve():++n>200?reject(Error('missing unmount gate')):setTimeout(check,10);check();});
   await page.evaluate(()=>controller.abort());hold=false;gate();gate=null;await status.filter({hasText:'600004'}).waitFor({state:'hidden'});await page.waitForTimeout(30);assert.equal(await filter(),'600003');assert.equal(await nav.locator('strong').innerText(),'600003');
   // The old route's late automatic write loses the real CAS race; its error
   // must not replace the already accepted manual stock or its status.
   root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-sync-late-auto-'));roots.push(root);posts.length=0;
   await page.goto(origin);hold=true;await mount(page);
   await new Promise((resolve,reject)=>{let n=0;const check=()=>gate?resolve():++n>200?reject(Error('missing initial automatic gate')):setTimeout(check,10);check();});
   await page.getByText('切换标的或账户',{exact:true}).click();await field.fill('600001');await sync.click();
   await status.filter({hasText:'600001'}).waitFor();assert.equal(await filter(),'600001');
   const refreshDone=page.waitForResponse(response=>response.url().endsWith('/api/research/shortline')&&response.request().method()==='GET');
   hold=false;gate();gate=null;await refreshDone;await page.waitForTimeout(30);
   assert.equal(await filter(),'600001');assert.equal(await nav.locator('strong').innerText(),'600001');assert.match(await status.innerText(),/^600001/);
   assert.doesNotMatch(await status.innerText(),/重新核对|已保留本次档案/);
   assert.deepEqual(posts,['600000','600001']);assert.equal((await shortlineJob({root})).state.v6Observation.code,'600001','the obsolete selection cannot replay into the real archive');
   assert.deepEqual(errors,[]);assert.deepEqual(external,[]);report.push({width,realWriter:true,replyIdentity:true,draftPreserved:true,linksMatch:true,automaticRetainsAccepted:true,duplicateBlocked:true,failureRetainsAccepted:true,revokedReplyDiscarded:true,unmountedReplyDiscarded:true,activeFormPreserved:true,lateAutomaticReplyDiscarded:true});
  }finally{if(gate){hold=false;gate();gate=null;}await page.close();}
 }}finally{await new Promise(resolve=>server.close(resolve));for(const dir of roots)fs.rmSync(dir,{recursive:true,force:true});}
 console.log(JSON.stringify({shortlineSyncIdentity:report}));return report;
};
