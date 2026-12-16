'use strict';
// Real private HTTP/worker, isolated synthetic local UI edits. No source feeds,
// external models, production settings, accounts or deployment operations.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createFixture}=require('./v6-studio-fixture');
module.exports=async({browser,fixture:provided,publicRoot,widths=[320,360,375,390,414,768,1024,1366,1440],themes=['dark','light']})=>{
 const fixture=provided||await createFixture({count:1}),origin='http://127.0.0.1:'+fixture.port,report=[];
 // Before-source replay replaces only the disposable fixture's native reader.
 if(publicRoot)fs.copyFileSync(path.join(publicRoot,'nova/evolution-view.js'),path.join(fixture.tmp,'public/nova/evolution-view.js'));
 try{for(const width of widths)for(const theme of themes){
  const context=await browser.newContext({viewport:{width,height:1000},colorScheme:theme,serviceWorkers:'block'});let release,hold=false,releaseRead,holdRead=false;
  const posts=[],errors=[],external=[];
  await context.addInitScript(({token,theme})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');localStorage.setItem('fayo-ui-theme-v2',theme);},{token:fixture.token,theme});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{const request=route.request();if(new URL(request.url()).origin!==origin){external.push(request.url());return route.abort();}

   if(request.method()==='GET'&&new URL(request.url()).pathname==='/api/research/evolution'&&holdRead){
    holdRead=false;const response=await route.fetch();await new Promise(resolve=>releaseRead=resolve);return route.fulfill({response});
   }
   if(request.method()==='POST'&&request.url().endsWith('/api/research/evolution')&&request.postDataJSON()?.action==='preferences'){
    posts.push(request.postDataJSON());if(hold)await new Promise(resolve=>release=resolve);
   }return route.continue();
  });
  try{
   await page.goto(origin+'/nova/index.html#/lab/evolution');const root=page.locator('.fy-evolution'),save=root.getByRole('button',{name:'保存双端布局',exact:true}),status=root.locator('output');
   await page.waitForFunction(()=>[...document.querySelectorAll('.fy-evolution button')].find(b=>b.textContent==='保存双端布局')?.disabled===false);
   await root.locator('details[data-section=lifecycle]').evaluate(el=>el.open=true);await root.getByText('我的布局与筛选模板',{exact:true}).click();
   const search=root.getByRole('searchbox',{name:'候选搜索'}),groupName=root.getByLabel('新分组名称',{exact:true}),codes=root.getByLabel('分组证券代码',{exact:true}),template=root.getByLabel('筛选模板名称',{exact:true}),density=root.getByLabel('显示密度',{exact:true});
   const old='提交快照_'+width+'_'+theme,next='在途新筛选_'+width+'_'+theme;
   await search.fill(old);await density.selectOption('comfortable');await groupName.fill('保存前未应用组名');await template.fill('保存前未应用模板');hold=true;
   await save.click();await page.waitForFunction(()=>[...document.querySelectorAll('.fy-evolution button')].find(b=>b.textContent==='保存双端布局')?.disabled===true);
   for(let n=0;!release;n++){if(n>200)throw Error('layout POST was not held');await new Promise(resolve=>setTimeout(resolve,10));}
   if(width===390&&theme==='dark'){await root.getByRole('button',{name:'刷新证据',exact:true}).click();await status.filter({hasText:'证据时点'}).waitFor();assert.equal(await save.isDisabled(),true,'a read receipt cannot visually unlock an active save');}
   await search.fill(next);await density.selectOption('compact');await groupName.fill('在途分组_'+width);await codes.fill('600001,600002');await template.fill('在途模板_'+width);await template.evaluate(el=>el.setSelectionRange(2,2));
   const column=root.getByText('我的布局与筛选模板',{exact:true}).locator('..').locator('input[type=checkbox]').first();
   const focusKind=theme==='light'?'text':width>=1024?'checkbox':'select';
   if(focusKind==='select')await density.focus();
   if(focusKind==='checkbox'){await column.uncheck();await column.focus();}
   await save.dispatchEvent('click');assert.equal(posts.length,1,'the native busy guard rejects duplicate handlers');
   hold=false;release();release=null;await status.filter({hasText:'在途新修改仍未保存'}).waitFor();
   assert.equal(await search.inputValue(),next);assert.equal(await density.inputValue(),'compact');assert.equal(await groupName.inputValue(),'在途分组_'+width);assert.equal(await codes.inputValue(),'600001,600002');assert.equal(await template.inputValue(),'在途模板_'+width);
   if(focusKind==='text')assert.equal(await template.evaluate(el=>document.activeElement===el&&el.selectionStart===2&&el.selectionEnd===2),true,'the new field and caret survive receipt rendering');
   else assert.equal(await (focusKind==='select'?density:column).evaluate(el=>document.activeElement===el),true,'the native select or checkbox keeps keyboard focus');
   const first=(await fixture.request('/api/research/evolution')).body.result.workflow.preferences;assert.equal(first.value.search,old);assert.equal(first.value.density,'comfortable');
   // A second explicit save carries the new draft with the confirmed revision.
   await save.focus();await page.keyboard.press('Enter');await status.filter({hasText:'双端布局已保存'}).waitFor();
   assert.equal(posts.length,2);assert.equal(posts[1].expectedRevision,first.revision);assert.equal(posts[1].value.search,next);assert.equal(posts[1].value.density,'compact');
   const second=(await fixture.request('/api/research/evolution')).body.result.workflow.preferences;assert.equal(second.value.search,next);assert.equal(second.value.density,'compact');assert.ok(second.revision>first.revision);
   assert.equal(await groupName.inputValue(),'在途分组_'+width);assert.equal(await template.inputValue(),'在途模板_'+width);assert.match(await status.innerText(),/输入仍保留/);
   // A different device's valid revision rejects this stale draft, retaining it.
   const other=await fixture.request('/api/research/evolution','POST',{action:'preferences',requestId:'other_'+width+'_'+theme,expectedRevision:second.revision,value:{...second.value,search:'其他设备'}});assert.equal(other.status,200,other.raw);
   await search.fill('冲突保留_'+width);await save.click();await status.filter({hasText:'版本冲突'}).waitFor();assert.equal(await search.inputValue(),'冲突保留_'+width);assert.equal(await template.inputValue(),'在途模板_'+width);
   const size=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(size.scroll<=size.width+1,JSON.stringify(size));assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
   if([390,1440].includes(width)&&theme==='dark'){
    const restore=root.getByRole('button',{name:'恢复已保存布局',exact:true});
    await restore.click();await status.filter({hasText:'布局版本'}).waitFor();assert.equal(await search.inputValue(),'其他设备','an explicit unmodified restore still accepts saved settings');
    holdRead=true;await restore.click();
    for(let n=0;!releaseRead;n++){if(n>200)throw Error('restore GET was not held');await new Promise(resolve=>setTimeout(resolve,10));}
    await search.fill('恢复等待新草稿_'+width);await density.focus();releaseRead();releaseRead=null;
    await status.filter({hasText:'恢复等待期间的新修改仍未保存'}).waitFor();assert.equal(await search.inputValue(),'恢复等待新草稿_'+width);assert.equal(await density.evaluate(el=>document.activeElement===el),true);
    // Freeze an older real GET, then let the original POST confirm a newer revision.
    holdRead=true;await restore.click();
    for(let n=0;!releaseRead;n++){if(n>200)throw Error('old restore receipt was not held');await new Promise(resolve=>setTimeout(resolve,10));}
    await search.fill('比旧GET更新的保存_'+width);await save.click();await status.filter({hasText:'双端布局已保存'}).waitFor();
    const confirmed=(await fixture.request('/api/research/evolution')).body.result.workflow.preferences;
    releaseRead();releaseRead=null;await status.filter({hasText:'较早恢复回执未覆盖当前布局'}).waitFor();assert.equal(await search.inputValue(),'比旧GET更新的保存_'+width);
    await search.fill('新回执后继续保存_'+width);await save.click();await status.filter({hasText:'双端布局已保存'}).waitFor();assert.equal(posts.at(-1).expectedRevision,confirmed.revision);
    assert.equal((await fixture.request('/api/research/evolution')).body.result.workflow.preferences.value.search,'新回执后继续保存_'+width);
   }
   if(width===1440&&theme==='dark'){
    // Exercise native late-reply guards with a real committed preference receipt.
    // A lost client does not roll back the already accepted private history.
    await page.route(origin+'/native-layout-guard',route=>route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><meta charset=utf-8><body></body>'}));
    for(const mode of ['revoked','unmounted']){
     await page.goto(origin+'/native-layout-guard');await page.evaluate(async({token})=>{
      const {renderEvolution}=await import('/nova/evolution-view.js');window.layoutAllowed=true;window.layoutAbort=new AbortController();window.layoutMemory={};
      const ctx={get canEdit(){return window.layoutAllowed;},signal:layoutAbort.signal,viewMemory:layoutMemory,stock:'',state:{},notify(){},navigate(){},
       api:async(url,options={})=>{const response=await fetch(url,{method:options.method||'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...options.headers},body:options.body?JSON.stringify(options.body):undefined});const data=await response.json();if(!response.ok)throw Object.assign(Error(data.error||'read failed'),{status:response.status});return data;}};
      document.body.replaceChildren(renderEvolution(ctx));
     },{token:fixture.token});
     await page.waitForFunction(()=>[...document.querySelectorAll('.fy-evolution button')].find(button=>button.textContent==='保存双端布局')?.disabled===false);
     await root.locator('details[data-section=lifecycle]').evaluate(el=>el.open=true);await search.fill('提交_'+mode);hold=true;await save.click();
     for(let n=0;!release;n++){if(n>200)throw Error('late receipt was not held');await new Promise(resolve=>setTimeout(resolve,10));}
     await search.fill('后改_'+mode);await page.evaluate(mode=>{if(mode==='revoked')window.layoutAllowed=false;else layoutAbort.abort();},mode);
     const replyDone=page.waitForResponse(response=>response.url().endsWith('/api/research/evolution')&&response.request().method()==='POST');
     hold=false;release();release=null;await replyDone;await page.waitForTimeout(30);
     const stored=(await fixture.request('/api/research/evolution')).body.result.workflow.preferences;assert.equal(stored.value.search,'提交_'+mode,'the real accepted snapshot remains archived');
     if(mode==='revoked'){assert.equal(await search.inputValue(),'后改_'+mode);assert.equal(await save.isDisabled(),true);assert.doesNotMatch(await status.innerText(),/双端布局已保存|提交的布局快照已保存/);}
     else{assert.equal(await page.evaluate(()=>layoutMemory.evolution.draft.search),'后改_'+mode);assert.equal(await root.locator('.fy-evolution-panel').count(),0);}
    }
   }
   report.push({width,theme,originalWorker:true,submittedSnapshotConfirmed:true,newEditsRetained:true,fieldDraftsAndCaretRetained:true,focusKind,nextSaveUsesConfirmedRevision:true,duplicateBlocked:true,staleCasRetainsDraft:true,...([390,1440].includes(width)&&theme==='dark'?{restoreWaitKeepsNewDraft:true,oldRestoreCannotDowngradeConfirmedRevision:true}:{}),...(width===1440&&theme==='dark'?{revokedReplyDiscarded:true,unmountedReplyDiscarded:true,acceptedArchiveRetained:true}:{}),keyboard:true,overflow:false});
  }finally{release?.();releaseRead?.();await context.close();}
 }}finally{if(!provided)await fixture.close();}
 console.log(JSON.stringify({evolutionLayoutDraft:report}));return report;
};
