'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createFixture}=require('./v6-studio-fixture');
// Actual original HTTP states. No replacement report response or sender.
async function checkAssistantPreviewEmptyStates({browser,output}){
 const cases=[],errors=[],external=[],writes=[];
 const original=fs.readFileSync(path.join(__dirname,'../../server.js'),'utf8');
 const scenarios=[
  {id:'unknown-calendar',at:'2028-11-30T08:50:00+08:00',enabled:true,title:'交易日历待核验',mode:'unknown'},
  {id:'unavailable-calendar-reader',at:'2026-11-30T10:30:00+08:00',enabled:true,title:'消息预览暂不可用',unavailable:true},
  {id:'disabled-reports',at:'2026-11-30T10:30:00+08:00',enabled:false,title:'投资助理报告已关闭',mode:'disabled'},
  {id:'verified-empty',at:'2026-11-30T10:30:00+08:00',enabled:true,title:'当前没有到时报告',mode:'trading-day'}
 ];
 for(const scenario of scenarios){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-assistant-empty-')),clockFile=path.join(dir,'clock'),configFile=path.join(dir,'config.json'),now=Date.parse(scenario.at);
  fs.writeFileSync(clockFile,String(now));fs.writeFileSync(configFile,JSON.stringify({pushRole:'primary',investmentAssistant:{enabled:scenario.enabled}}),{mode:0o600});
  let server,context;
  try{
   let serverSource=original;
   if(scenario.unavailable){
    // Only the original runtime's calendar dependency throws. Its existing
    // catch must produce the real unavailable HTTP contract shown by Nova.
    const anchor='preferences:investmentAssistantPreferences,session:investmentAssistantSession,';assert.equal(original.split(anchor).length,2);
    serverSource=original.replace(anchor,"preferences:investmentAssistantPreferences,session:()=>{throw Error('isolated calendar reader unavailable');},");
   }
   server=await createFixture({count:1,privateSettingsDir:dir,clockFile,serverSource});const configBytes=fs.readFileSync(configFile),origin='http://127.0.0.1:'+server.port;
   const response=await server.request('/api/investment-assistant'),view=response.body;
   assert.equal(response.status,200);assert.equal(view.ok,true);assert.equal(view.readOnly,true);assert.equal(view.canTrade,false);assert.deepEqual(view.preview.reports,[]);assert.equal(view.runtime.queued,0);assert.equal(view.runtime.dispatched,0);
   if(scenario.unavailable){assert.equal(view.preview.status,'unavailable');assert.equal(view.preview.reason,'settings-or-calendar-unavailable');}
   else{assert.equal(view.preview.status,'ready');assert.equal(view.preview.schedule.mode,scenario.mode);}
   if(scenario.mode==='unknown'){assert.equal(view.session.calendarKnown,false);assert.equal(view.session.openDay,null);}
   if(scenario.mode==='trading-day'){assert.equal(view.session.calendarKnown,true);assert.equal(view.session.openDay,true);}
   for(const width of [1366,390]){
    context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
    await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():(external.push(new URL(route.request().url()).origin),route.abort()));
    await context.addInitScript(({token,now})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');const D=Date;globalThis.Date=class extends D{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};},{token:server.token,now});
    const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(!['GET','HEAD'].includes(request.method()))writes.push(new URL(request.url()).pathname);});
    const pending=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/investment-assistant'&&r.request().method()==='GET');await page.goto(origin+(width===390?'/m':'/')+'#/inbox/assistant');
    const actual=await(await pending).json();assert.equal(actual.preview.status,view.preview.status);assert.deepEqual(actual.preview.schedule,view.preview.schedule);
    const panel=page.getByRole('heading',{name:'实际消息预览',exact:true}).locator('xpath=ancestor::section[1]');await panel.getByText(scenario.title,{exact:true}).waitFor();
    if(scenario.id!=='verified-empty')assert.equal(await panel.getByText('当前没有到时报告',{exact:true}).count(),0);
    const text=await panel.innerText();assert.match(text,/待审不代表发送许可，发送前仍会复核/);
    if(actual.preview.reason)await panel.getByText(actual.preview.reason,{exact:true}).waitFor();
    else assert.match(text,/日历未知、资料缺失或审核未通过时保持暂停/);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    const screenshot=output?'assistant-empty-'+scenario.id+'-'+width+'.png':null;if(screenshot)await panel.screenshot({path:path.join(output,screenshot)});
    cases.push({scenario:scenario.id,width,httpStatus:response.status,previewStatus:actual.preview.status,scheduleMode:actual.preview.schedule?.mode??null,calendarKnown:actual.session.calendarKnown,title:scenario.title,originalReason:actual.preview.reason??null,reportRows:0,runtimeQueued:actual.runtime.queued,nativePanelText:text,screenshot});await context.close();context=null;
   }
   assert.deepEqual(fs.readFileSync(configFile),configBytes,'preview reads cannot rewrite saved settings');
   const final=(await server.request('/api/investment-assistant')).body;assert.equal(final.runtime.queued,0);assert.equal(final.runtime.dispatched,0);assert.equal(final.channel.receiverConfirmed,false);
   for(const token of ['',server.viewerToken]){const denied=await server.request('/api/investment-assistant','GET',null,token);assert.notEqual(denied.body?.ok,true);assert.equal(denied.body?.preview,undefined);}
  }finally{await context?.close();await server?.close();fs.rmSync(dir,{recursive:true,force:true});}
 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.deepEqual(writes,[]);
 return {completed:true,scope:'original isolated HTTP and native Nova; synthetic calendar states, no production or device receipt',viewports:[1366,390],cases,errors,externalRequests:external,mutationRequests:writes,anonymousAndViewerDenied:true};
}
module.exports={checkAssistantPreviewEmptyStates};
