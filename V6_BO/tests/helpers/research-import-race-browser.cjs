'use strict';
// Native record UI with the real synthetic journal and preference writer.
// Browser File.text and reply gates exercise ordering without external services.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const W=require('../../src/core/research-workspace'),D=require('../../src/core/research-workspace-decision'),S=require('../../src/core/research-workspace-store');
const {fixture}=require('./research-workspace-fixtures');
module.exports=async({browser,origin})=>{
 const report=[];
 for(const width of [1440,390]){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-native-import-')),base=D.buildWorkspaceDecision(fixture()),now=base.asOf+2000;
  S.appendEvent(dir,'analysis',base,{requestId:'native_import_origin',now:base.asOf});
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[],external=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(external.push(r.request().url()),r.abort()));
  await page.exposeFunction('nativeImportRead',()=>W.workspaceView(dir,{}, {now}));
  await page.exposeFunction('nativeImportWrite',body=>{assert.equal(body.action,'preferences');const original=Date.now;Date.now=()=>now;try{return W.saveSettings(dir,body);}finally{Date.now=original;}});
  try{
   await page.goto(origin);
   await page.evaluate(async()=>{
    const fileText=File.prototype.text;window.fileGates={};File.prototype.text=function(){const file=this;if(!file.name.startsWith('slow-'))return fileText.call(file);return new Promise((resolve,reject)=>fileText.call(file).then(body=>{fileGates[file.name]={resolve:()=>resolve(body),reject:()=>reject(Error('older isolated file failed'))};}));};
    const {renderRecords}=await import('/nova/research-records.js');window.posts=[];window.filePosts=[];window.holdPost=false;window.controller=new AbortController();
    const ctx={role:'edit',stock:'600000',state:{},signal:controller.signal,onState(){},notify(){},api:async(url,o={})=>{
     if(o.method==='POST'){if(o.body.action!=='preferences'){filePosts.push(o.body);return {ok:false,error:'isolated captured model input'};}posts.push(o.body);window.releasePost=null;const saved=await nativeImportWrite(o.body);if(holdPost)return new Promise(resolve=>window.releasePost=()=>resolve({ok:true,revision:saved.revision}));return {ok:true,revision:saved.revision};}
     if(url.startsWith('/api/research/workspace?')){window.currentView=await nativeImportRead();return {ok:true,result:currentView};}
     return {ok:false,error:'isolated optional evidence unavailable'};
    }};
    document.getElementById('mount').replaceChildren(renderRecords(ctx));
   });
   const button=name=>page.getByRole('button',{name,exact:true});
   const field=kind=>page.getByLabel(kind==='native'?'证据 JSON · 最多60KB':'实际模型输出 · 最多60KB');
   const note=kind=>field(kind).locator('xpath=ancestor::details[1]').locator('p').first();
   const upload=async(kind,name,value,raw=false)=>field(kind).setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(raw?value:JSON.stringify(value))});
   const settled=()=>page.waitForFunction(()=>document.querySelector('#mount [role=status]')?.textContent.startsWith('已读取'));
   const release=async(name,reject=false)=>{await page.evaluate(({name,reject})=>fileGates[name][reject?'reject':'resolve'](),{name,reject});await page.waitForTimeout(20);};
   const waitFile=name=>page.waitForFunction(name=>!!fileGates[name],name);
   const read=async()=>{await button('读取研究档案').click();await settled();};
   await settled();await page.locator('details').evaluateAll(nodes=>nodes.forEach(n=>n.open=true));
   // The real writer commits once while the UI still awaits its reply.
   await page.evaluate(()=>holdPost=true);await button('保存偏好').click();await page.waitForFunction(()=>!!window.releasePost);
   for(const kind of ['native','forecast']){
    await upload(kind,'during-'+kind+'.json',{});
    assert.equal(await button('保存偏好').isDisabled(),true,'a file event must not unlock a pending backend operation');
    await button('保存偏好').dispatchEvent('click');assert.equal(await page.evaluate(()=>posts.length),1,'handler must reject a duplicate despite a dispatched click');
   }
   await page.evaluate(()=>{holdPost=false;releasePost();});await settled();
   assert.equal(await page.evaluate(()=>currentView.preferences.revision),1,'original response must finish its readback');
   const fingerprint=await page.evaluate(()=>currentView.forecastEvaluation.input.inputFingerprint);
   const native={gptEvidence:{symbol:'600000',marker:'current-native'}};
   const prediction={inputFingerprint:fingerprint,model:{id:'current-model',revision:'test'},forecasts:[]};
   for(const kind of ['native','forecast']){
    const value=kind==='native'?native:prediction,clear=kind==='native'?'清除补充证据':'清除未封存预测';
    const old=kind==='native'?{gptEvidence:{symbol:'600000',marker:'OLD_NATIVE'}}:{...prediction,model:{id:'OLD_MODEL',revision:'old'}};
    for(const outcome of ['resolve','reject','json']){
     const name='slow-'+kind+'-'+outcome+'.json';await upload(kind,name,outcome==='json'?'{':old,outcome==='json');await waitFile(name);
     await upload(kind,'current-'+kind+'.json',value);await page.waitForFunction(({kind})=>document.querySelectorAll('#mount input[type=file]')[kind==='native'?0:1].value.includes('current-'),{kind});
     await page.waitForFunction(label=>[...document.querySelectorAll('#mount button')].some(b=>b.textContent===label&&!b.disabled),kind==='native'?'比较已存股票':'封存这份预测');
     const prior=await note(kind).innerText();await release(name,outcome==='reject');assert.equal(await note(kind).innerText(),prior,'older file completion cannot replace the current one');
     const before=await page.evaluate(()=>filePosts.length);await button(kind==='native'?'比较已存股票':'封存这份预测').click();await page.waitForFunction(n=>filePosts.length===n+1,before);
     const submitted=await page.evaluate(()=>filePosts.at(-1));assert.deepEqual(kind==='native'?submitted.nativeEvidence:submitted.prediction,value,'submitted object must be the latest parsed file');
     await page.waitForFunction(()=>!document.querySelector('#mount input[type=file]').disabled);
    }
    const name='slow-'+kind+'-clear.json';await upload(kind,name,old);await waitFile(name);if(kind==='native'){await button('比较已存股票').dispatchEvent('click');assert.equal(await page.evaluate(()=>posts.length),1);assert.equal(await page.evaluate(()=>filePosts.length),3,'a pending native file cannot submit an empty comparison');}await button(clear).click();const cleared=await note(kind).innerText();await release(name);assert.equal(await note(kind).innerText(),cleared,'cleared file cannot revive');assert.equal(await field(kind).inputValue(),'');
    const readName='slow-'+kind+'-read.json';await upload(kind,readName,old);await waitFile(readName);await read();const after=await note(kind).innerText();await release(readName);assert.equal(await note(kind).innerText(),after);assert.equal(await field(kind).inputValue(),'');
    await page.locator('details').evaluateAll(nodes=>nodes.forEach(n=>n.open=true));
   }
   // Completed imports are drafts. A preference save and its same-input
   // readback preserve them, unlike unfinished file parses above.
   await upload('native','retained-native.json',native);await upload('forecast','retained-forecast.json',prediction);
   await page.waitForFunction(()=>[...document.querySelectorAll('#mount button')].some(b=>b.textContent==='封存这份预测'&&!b.disabled));
   await page.evaluate(()=>holdPost=true);await button('保存偏好').click();await page.waitForFunction(()=>posts.length===2&&!!window.releasePost);
   await page.evaluate(()=>{holdPost=false;releasePost();});await settled();
   assert.match(await field('native').inputValue(),/retained-native/);assert.match(await field('forecast').inputValue(),/retained-forecast/);
   for(const kind of ['native','forecast']){
    const count=await page.evaluate(()=>filePosts.length);await button(kind==='native'?'比较已存股票':'封存这份预测').click();await page.waitForFunction(n=>filePosts.length===n+1,count);
    const body=await page.evaluate(()=>filePosts.at(-1));assert.deepEqual(kind==='native'?body.nativeEvidence:body.prediction,kind==='native'?native:prediction);
    await page.waitForFunction(()=>!document.querySelector('#mount input[type=file]').disabled);
   }
   // A private upload and a committed write both finish after unmount.
   await upload('native','slow-native-stop.json',native);await waitFile('slow-native-stop.json');
   await page.evaluate(()=>holdPost=true);await button('保存偏好').click();await page.waitForFunction(()=>posts.length===3);
   await page.waitForFunction(()=>!!window.releasePost);await page.evaluate(()=>controller.abort());
   const stopped=await page.locator('#mount [role=status]').innerText();await release('slow-native-stop.json');await page.evaluate(()=>releasePost());await page.waitForTimeout(40);
   assert.equal(await page.locator('#mount [role=status]').innerText(),stopped);
   assert.equal(await field('native').inputValue(),'');assert.equal(await field('forecast').inputValue(),'');assert.equal(await page.locator('#mount .fy-record-detail').innerText(),'');
   await button('保存偏好').dispatchEvent('click');assert.equal(await page.evaluate(()=>posts.length),3);
   assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
   report.push({width,scope:'synthetic journal/native record UI',originalPreferenceReceiptPreserved:true,duplicatePostsBlocked:true,newerFileWins:true,clearAndReadCancelFiles:true,lateUnmountCompletionsIgnored:true});
  }finally{await page.close();fs.rmSync(dir,{recursive:true,force:true});}
 }
 console.log(JSON.stringify({nativeRecordImportRace:report}));return report;
};
