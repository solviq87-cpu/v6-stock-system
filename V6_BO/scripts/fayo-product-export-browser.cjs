#!/usr/bin/env node
'use strict';
// Exercise the original private records export, never a synthetic download UI.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),{createFixture}=require('../tests/helpers/v6-studio-fixture');
const {appendEvent}=require('../src/core/research-workspace-store');
async function run(){
 const out=process.env.FAYO_PRODUCT_QA_DIR;if(out)fs.mkdirSync(out,{recursive:true});
 let fixture,browser;const results=[];
 try{
  fixture=await createFixture({count:12});const workspace=path.join(fixture.tmp,'data','research-workspace'),knownAt=Date.now()-1000;
  const event=appendEvent(workspace,'analysis',{symbol:'000001',name:'=1+1',asOf:knownAt,tradeDate:'2026-11-20',provider:'tencent',priceBasis:'unadjusted',
   currency:'CNY',priceUnit:'元',volumeUnit:'shares',codeVersion:{fingerprint:'e'.repeat(64)},sampleSet:'synthetic-export-only',
   bars:['17','18','19','20'].map((d,i)=>({date:'2026-11-'+d,open:10+i,high:11+i,low:9+i,close:10.5+i,volume:100,knownAt,complete:true})),
   systems:[],evidence:{},limitations:['隔离导出夹具，不是交易信号']},{requestId:'product_export_leading_zero_fixture',now:knownAt});
  const query=new URLSearchParams({symbol:'000001',runId:event.hash,export:'1'}),http=await fixture.request('/api/research/workspace?'+query);
  assert.equal(http.body?.ok,true,JSON.stringify(http.body));assert.equal(http.body.result.run.id,event.hash);
  assert.equal((await fixture.request('/api/lock/status','GET',null,fixture.viewerToken)).body.role,'view','private export negative must use a valid original view role');
  const denied=await fixture.request('/api/research/workspace?'+query,'GET',null,fixture.viewerToken);
  assert.notEqual(denied.body?.ok,true);assert.equal(denied.body?.result,undefined,'viewer cannot export private evidence');
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
  const origin='http://127.0.0.1:'+fixture.port;
  for(const width of [1440,390]){
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',acceptDownloads:true}),errors=[],writes=[];
   await context.route('**/*',r=>{if(new URL(r.request().url()).origin!==origin)return r.abort();if(r.request().method()!=='GET')writes.push(new URL(r.request().url()).pathname);return r.continue();});
   await context.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},fixture.token);
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+(width===390?'/m':'/')+'?symbol=000001#/lab/records');
   const records=page.locator('.fy-record-layout').locator('..');await records.waitFor();
   const reading=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/research/workspace'&&!new URL(r.url()).searchParams.has('export')&&r.request().method()==='GET');
   await records.getByRole('button',{name:'读取研究档案',exact:true}).click();
   const shown=(await (await reading).json()).result;
   const exportButton=records.getByRole('button',{name:'导出当前证据',exact:true});await exportButton.waitFor();
   await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='导出当前证据'&&!b.disabled));
   const exported=page.waitForEvent('download');await exportButton.click();const download=await exported;
   assert.equal(download.suggestedFilename(),'fayo-research-evidence.json');
   const raw=fs.readFileSync(await download.path(),'utf8'),data=JSON.parse(raw);
   assert.equal(data.mode,'research-reproducible-export');assert.equal(data.run.id,event.hash);
   assert.deepEqual(data.run,shown.selectedRun,'every frozen run field matches the page actual read, including raw time and units');
   assert.equal(data.run.symbol,'000001');assert.equal(data.run.name,'=1+1','JSON retains text without spreadsheet execution');
   assert.equal(data.run.provider,'tencent');assert.equal(data.run.priceUnit,'元');assert.equal(data.run.codeVersion.fingerprint,'e'.repeat(64));
   assert.equal(data.canTrade,false);assert.ok(data.omitted.includes('实际账户持仓、成本、令牌、Webhook和私有文件路径'));
   assert.equal(raw.includes(fixture.token),false);assert.equal(raw.includes(fixture.password),false);assert.equal(raw.includes(fixture.tmp),false);
   assert.equal(new URL(page.url()).searchParams.has('token'),false);
   assert.match(await records.innerText(),/000001/);assert.deepEqual(errors,[]);
   assert.equal(writes.some(p=>/order|trade|push|save/.test(p)),false);
   if(out){await records.screenshot({path:path.join(out,'original-research-export-'+width+'.png')});fs.writeFileSync(path.join(out,'research-export-'+width+'.json'),raw);}
   results.push({width,format:'application/json',code:'000001',run:event.hash,sourceVersion:'e'.repeat(64),privateDataOmitted:true,errors});await context.close();
  }
  const result={scope:'native-authorized-workspace-HTTP-to-original-records-download',actualDevice:false,viewerDenied:true,externalMessages:0,realTrades:0,results};
  if(out)fs.writeFileSync(path.join(out,'product-export-browser.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 }finally{await browser?.close();await fixture?.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
