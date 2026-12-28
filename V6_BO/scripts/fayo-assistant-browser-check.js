'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('playwright');
const {createPrivateMailboxFixture}=require('../tests/helpers/v6-private-mailbox-fixture');
const {checkAssistantPreviewEmptyStates}=require('../tests/helpers/assistant-preview-empty-browser-check.cjs');

// Disposable original backend, original HTTP/config persistence and real Nova
// controls. The original fixture blocks external traffic; no bot/device receipt
// is simulated or counted as production acceptance.
async function run(){
  const archived=require('../tests/helpers/assistant-history-fixture').dataset();
  const original=fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8'),anchor='\nloadPushGov();';
  assert.equal(original.split(anchor).length,2);
  const seed={day:archived.index.day.replace(/-/g,''),total:0,codes:[],fastin:[],modDay:{day:archived.index.day.replace(/-/g,''),n:{}},
    messageQuota:{version:1,day:archived.index.day.replace(/-/g,''),total:0,by:{},blocked:0},
    assistantMessages:archived.index,assistantHistory:archived.history};
  const clockDirectory=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-assistant-browser-clock-')),clockFile=path.join(clockDirectory,'clock');
  fs.writeFileSync(clockFile,String(Date.parse('2026-11-30T08:50:00+08:00')));
  const server=await createPrivateMailboxFixture({count:0,clockFile,
    serverSource:original.replace(anchor,'\nfs.writeFileSync(PUSH_GOV_FILE,'+JSON.stringify(JSON.stringify(seed))+');'+anchor)});
  let browser,phase='http-preflight';
  const output=process.env.FAYO_ASSISTANT_QA_DIR||fs.mkdtempSync(path.join(os.tmpdir(),'fayo-assistant-browser-'));
  fs.mkdirSync(output,{recursive:true});
  const observations=[],screenshots=[],pages=[];
  try{
    const config=(await server.request('/api/config')).body;
    const view=(await server.request('/api/investment-assistant')).body;
    assert.equal(config?.ok,true);assert.equal(config.investmentAssistant?.schemaVersion,1);
    assert.equal(view?.ok,true);assert.equal(view.defaults?.schemaVersion,1);
    assert.equal(view.channel.receiverConfirmed,false);assert.equal(view.channel.gatewayVerified,false);
    phase='browser-launch';
    const executablePath=process.env.V6_UI_BROWSER||(fs.existsSync(chromium.executablePath())?chromium.executablePath():'/usr/bin/chromium');
    browser=await chromium.launch({headless:true,executablePath,
      args:['--no-sandbox','--disable-dev-shm-usage']});
    phase='actual-ui-flows';
    const url='http://127.0.0.1:'+server.port;
    for(const width of [1440,390]){
      const context=await browser.newContext({viewport:{width,height:1000},serviceWorkers:'block'});
      const page=await context.newPage();page.setDefaultTimeout(12000);
      const errors=[],posts=[];page.on('pageerror',error=>errors.push(error.name+': '+error.message));
      page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname==='/api/config')posts.push(request.postDataJSON());});
      await page.goto(url+'/nova/index.html'+'#/inbox/assistant');
      await page.locator('.fy-gate input[name=password]').fill(server.password);
      await page.getByRole('button',{name:'进入绯曜',exact:true}).click();
      await require('../tests/helpers/owner-login-ui.cjs')(page,server);
      const form=page.locator('[data-investment-assistant] form[data-setting-form]');
      await form.getByRole('heading',{name:'助理订阅设置',exact:true}).waitFor();
      assert.equal(await form.getByLabel('普通消息每日上限',{exact:true}).inputValue(),String(config.investmentAssistant.maxOrdinaryPerDay));
      assert.equal(await form.getByLabel('接收优先级',{exact:true}).inputValue(),config.investmentAssistant.minimumPriority);
      await page.getByText('尚无设备接收证据',{exact:true}).waitFor();
      assert.equal(await page.locator('[data-investment-assistant] input[name^="categories."]').count(),8);
      assert.equal(await page.locator('[data-investment-assistant] input[name^="schedule."][type=time]').count(),5);
      pages.push({page,form,context,width,posts,errors});
    }
    const desktop=pages[0],mobile=pages[1];
    async function save(item){
      await item.form.getByRole('button',{name:'保存',exact:true}).click();
      await item.form.getByRole('button',{name:'确认保存',exact:true}).click();
    }
    async function saved(item){
      await item.page.locator('[data-investment-assistant] form[data-dirty="false"]').waitFor();
      await item.page.getByText('投资助理设置已保存并读回。',{exact:true}).waitFor();
    }
    async function serverPrefs(){return (await server.request('/api/config')).body.investmentAssistant;}
    async function refreshOverview(item){
      const oldForm=await item.form.elementHandle();
      const refreshed=item.page.waitForResponse(r=>new URL(r.url()).pathname==='/api/investment-assistant'&&r.request().method()==='GET');
      try{
        await item.page.getByRole('button',{name:'刷新云端数据',exact:true}).click();await refreshed;
        await item.page.waitForFunction(node=>!node.isConnected,oldForm);
      }finally{await oldForm.dispose();}
    }
    // Hold an actual isolated archive response so route changes and overview
    // refreshes happen while its original request identity remains in flight.
    async function holdHistoryResponse(page){
      let held=false,release,received,failed,finished;
      const gate=new Promise(resolve=>{release=resolve;});
      const ready=new Promise((resolve,reject)=>{received=resolve;failed=reject;});
      const done=new Promise(resolve=>{finished=resolve;});
      const pattern='**/api/investment-assistant/history?*';
      const handler=async route=>{
        if(held){await route.continue();return;}held=true;
        try{
          const response=await route.fetch({timeout:12000});received();await gate;
          try{await route.fulfill({response});}catch{/* The original route/session may have cancelled the request. */}
        }catch(error){failed(error);}finally{finished();}
      };
      await page.route(pattern,handler);
      return {ready:async()=>{
        let timer;
        try{await Promise.race([ready,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('archive request was not observed within the original 12 second budget')),12000);})]);}
        finally{clearTimeout(timer);}
      },close:async()=>{release();if(held)await done;await page.unroute(pattern,handler);}};
    }
    // A configuration hint may arrive after POST while its explicit readback
    // is in flight. Hold the real response, not the policy or persistence.
    let postAccepted=false,heldReadback=false;
    desktop.page.on('response',response=>{if(new URL(response.url()).pathname==='/api/config'&&response.request().method()==='POST')postAccepted=true;});
    await desktop.page.route('**/api/config',async route=>{
      if(route.request().method()==='GET'&&postAccepted&&!heldReadback){heldReadback=true;const response=await route.fetch();await new Promise(resolve=>setTimeout(resolve,1400));try{await route.fulfill({response});}catch{}return;}
      await route.continue();
    });
    await desktop.form.getByLabel('普通消息每日上限',{exact:true}).fill('0');
    await desktop.form.getByLabel('普通消息冷却（分钟）',{exact:true}).fill('17');
    await desktop.form.getByLabel('接收优先级',{exact:true}).selectOption('P1');
    await save(desktop);await saved(desktop);assert.equal(heldReadback,true,'explicit persisted readback actually passed through the held real response');
    assert.equal((await serverPrefs()).maxOrdinaryPerDay,0);assert.equal((await serverPrefs()).cooldownMinutes,17);
    assert.equal((await serverPrefs()).minimumPriority,'P1');
    await mobile.page.reload();
    await mobile.form.getByRole('heading',{name:'助理订阅设置',exact:true}).waitFor();
    assert.equal(await mobile.form.getByLabel('普通消息每日上限',{exact:true}).inputValue(),'0');
    assert.equal(await mobile.form.getByLabel('普通消息冷却（分钟）',{exact:true}).inputValue(),'17');
    assert.equal(await mobile.form.getByLabel('接收优先级',{exact:true}).inputValue(),'P1');
    observations.push('desktop-save-and-mobile-readback');

    await desktop.form.getByLabel('普通消息每日上限',{exact:true}).fill('10');
    await desktop.form.getByLabel('普通消息冷却（分钟）',{exact:true}).fill('19');
    await mobile.form.getByLabel('普通消息每日上限',{exact:true}).fill('9');
    await save(mobile);await saved(mobile);
    const beforeConflict=desktop.posts.length;
    await save(desktop);
    await desktop.form.getByText(/另一端已修改配置（409）/).waitFor();
    assert.equal(desktop.posts.length,beforeConflict+1);
    assert.equal(await desktop.form.getByLabel('普通消息每日上限',{exact:true}).inputValue(),'10');
    assert.equal(await desktop.form.getAttribute('data-dirty'),'true');
    desktop.page.once('dialog',dialog=>dialog.accept());
    await desktop.form.getByRole('button',{name:'同步最新版本并保留草稿',exact:true}).click();
    await desktop.form.getByText('已同步最新版本，当前草稿仍未保存。',{exact:true}).waitFor();
    assert.equal((await serverPrefs()).maxOrdinaryPerDay,9,'rebase never writes the config');
    assert.equal(desktop.posts.length,beforeConflict+1);
    await save(desktop);await saved(desktop);
    assert.equal((await serverPrefs()).maxOrdinaryPerDay,10);assert.equal((await serverPrefs()).cooldownMinutes,19);
    observations.push('cross-device-409-keeps-draft-and-explicit-rebase');

    await desktop.page.getByRole('button',{name:'恢复默认设置到草稿',exact:true}).click();
    assert.equal(await desktop.form.getByLabel('普通消息每日上限',{exact:true}).inputValue(),String(view.defaults.maxOrdinaryPerDay));
    assert.equal(await desktop.form.getByLabel('接收优先级',{exact:true}).inputValue(),'P3');
    assert.equal((await serverPrefs()).minimumPriority,'P1');
    assert.equal((await serverPrefs()).maxOrdinaryPerDay,10);
    await desktop.form.getByRole('button',{name:'取消修改',exact:true}).click();
    assert.equal(await desktop.form.getByLabel('普通消息每日上限',{exact:true}).inputValue(),'10');
    assert.equal(await desktop.form.getByLabel('接收优先级',{exact:true}).inputValue(),'P1');
    observations.push('defaults-only-change-draft-and-cancel-restores-saved-value');

    await desktop.page.route('**/api/config',route=>route.request().method()==='POST'?route.abort('connectionfailed'):route.continue());
    await desktop.form.getByLabel('普通消息冷却（分钟）',{exact:true}).fill('22');
    const beforeNetwork=desktop.posts.length;
    await save(desktop);await desktop.form.getByText(/当前草稿保留，未自动重试/).waitFor();
    assert.equal(desktop.posts.length,beforeNetwork+1);
    assert.equal(await desktop.form.getByLabel('普通消息冷却（分钟）',{exact:true}).inputValue(),'22');
    assert.equal((await serverPrefs()).cooldownMinutes,19);
    await desktop.page.unroute('**/api/config');
    await desktop.form.getByRole('button',{name:'取消修改',exact:true}).click();
    observations.push('network-write-failure-keeps-draft-without-automatic-retry');

    let sawWrite=false,readbackBlocked=true,failedReads=0;
    await desktop.page.route('**/api/config',route=>{
      if(route.request().method()==='POST'){sawWrite=true;return route.continue();}
      if(sawWrite&&readbackBlocked){failedReads++;return route.abort('connectionfailed');}
      return route.continue();
    });
    await desktop.form.getByLabel('普通消息冷却（分钟）',{exact:true}).fill('21');
    const beforeReadback=desktop.posts.length;
    await save(desktop);await desktop.form.getByText(/当前草稿保留，未自动重试/).waitFor();
    assert.equal((await serverPrefs()).cooldownMinutes,21);
    assert.equal(await desktop.form.getByLabel('普通消息冷却（分钟）',{exact:true}).inputValue(),'21');
    assert.ok(failedReads>=1,'the explicit configuration-read outage was actually injected');
    readbackBlocked=false;
    await save(desktop);await saved(desktop);
    assert.equal(desktop.posts.length,beforeReadback+1,'accepted write is not repeated after readback failure');
    await desktop.page.unroute('**/api/config');
    observations.push('accepted-write-readback-retry-with-one-post');

    await desktop.form.getByLabel('启用投资助理推送',{exact:true}).check();
    await save(desktop);await saved(desktop);
    assert.equal((await serverPrefs()).enabled,true);

    for(const item of pages){
      await item.page.reload();await item.form.getByRole('heading',{name:'助理订阅设置',exact:true}).waitFor();
      assert.equal(await item.form.getByLabel('普通消息冷却（分钟）',{exact:true}).inputValue(),'21');
      assert.equal(await item.form.getByLabel('接收优先级',{exact:true}).inputValue(),'P1');
      await item.page.getByText('尚无设备接收证据',{exact:true}).waitFor();
      await item.page.locator('[data-assistant-readiness="blocked"]').waitFor();
      await item.page.getByText('设置已启用，摘要暂不能发送',{exact:true}).waitFor();
      await item.page.getByText('尚无绑定最终摘要的来源、策略及独立风险审核',{exact:true}).waitFor();
      await item.page.getByRole('button',{name:'查询已保存历史',exact:true}).click();
      await item.page.getByText('已保存区间匹配 120 条状态记录；本页 1—100 条。 更早历史完整性仍未知。',{exact:true}).waitFor();
      const historyControl=await item.page.getByRole('button',{name:'下一页',exact:true}).elementHandle();
      await refreshOverview(item);
      assert.equal(await historyControl.evaluate(node=>node.isConnected&&!node.disabled),true,'live overview refresh retains the explicitly queried archive page');
      const historyPanel=item.page.getByRole('heading',{name:'助理推送历史',exact:true}).locator('xpath=ancestor::section[1]');
      const oldRows=await historyPanel.locator('tbody').innerText();
      const conflict=route=>route.fulfill({status:409,contentType:'application/json',body:JSON.stringify({ok:false,error:'isolated-archive-revision-changed'})});
      await item.page.route('**/api/investment-assistant/history?*',conflict);
      try{
        await item.page.getByRole('button',{name:'下一页',exact:true}).click();
        await item.page.getByText('历史记录已更新，请重新查询第一页。 原列表保留，未自动重试。',{exact:true}).waitFor();
      }finally{await item.page.unroute('**/api/investment-assistant/history?*',conflict);}
      await refreshOverview(item);
      assert.equal(await historyPanel.locator('tbody').innerText(),oldRows,'archive conflict keeps the previously verified rows');
      assert.equal(await historyControl.evaluate(node=>node.isConnected&&node.disabled),true,'archive conflict survives refresh without restoring the invalid cursor');
      await item.page.getByRole('button',{name:'查询已保存历史',exact:true}).click();
      await item.page.getByText('已保存区间匹配 120 条状态记录；本页 1—100 条。 更早历史完整性仍未知。',{exact:true}).waitFor();
      const nextPage=await holdHistoryResponse(item.page);
      try{
        await item.page.getByRole('button',{name:'下一页',exact:true}).click();await nextPage.ready();
        await refreshOverview(item);
        assert.equal(await historyControl.evaluate(node=>node.isConnected&&node.disabled),true,'the same pending archive page survives an overview refresh');
      }finally{await nextPage.close();}
      await item.page.getByText('已保存区间匹配 120 条状态记录；本页 101—120 条。 更早历史完整性仍未知。',{exact:true}).waitFor();
      assert.equal(await item.page.getByRole('button',{name:'下一页',exact:true}).isDisabled(),true);
      await historyControl.dispose();
      await item.page.getByLabel('查询消息或事件编号',{exact:true}).fill(archived.all[2].messageId);
      await item.page.getByLabel('查询推送阶段',{exact:true}).selectOption('unknown');
      await item.page.getByRole('button',{name:'查询已保存历史',exact:true}).click();
      await item.page.getByText('已保存区间匹配 1 条状态记录；本页 1—1 条。 更早历史完整性仍未知。',{exact:true}).waitFor();
      const superseded=await holdHistoryResponse(item.page);
      try{
        await item.page.getByRole('button',{name:'查询已保存历史',exact:true}).click();await superseded.ready();
        await item.page.getByLabel('查询消息或事件编号',{exact:true}).fill('');
        await item.page.getByLabel('查询推送阶段',{exact:true}).selectOption('');
        await item.page.getByRole('button',{name:'查询已保存历史',exact:true}).click();
        await item.page.getByText('已保存区间匹配 120 条状态记录；本页 1—100 条。 更早历史完整性仍未知。',{exact:true}).waitFor();
      }finally{await superseded.close();}
      await item.page.getByText('已保存区间匹配 120 条状态记录；本页 1—100 条。 更早历史完整性仍未知。',{exact:true}).waitFor();
      assert.equal(await item.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'no page overflow at '+item.width);
      assert.equal(await item.page.evaluate(()=>Object.keys(localStorage).some(key=>/investmentAssistant|assistant.*preferences/i.test(key))),false);
      const file='isolated-assistant-'+item.width+'.png';await item.page.screenshot({path:path.join(output,file),fullPage:true});screenshots.push(file);
      assert.deepEqual(item.errors,[],'no browser runtime errors at '+item.width);
    }
    await desktop.page.evaluate(()=>{location.hash='/settings/preferences';});
    await desktop.page.getByRole('button',{name:'投资助理推送管理',exact:true}).click();
    await desktop.form.getByRole('heading',{name:'助理订阅设置',exact:true}).waitFor();
    for(const item of pages){
      const page=item.page;
      // A pending private read must not repaint either a different workspace
      // or a newly opened assistant instance after its route was cancelled.
      const departing=await holdHistoryResponse(page);
      try{
        await page.getByRole('button',{name:'查询已保存历史',exact:true}).click();await departing.ready();
        await page.evaluate(()=>{location.hash='/settings/preferences';});
        await page.getByRole('button',{name:'投资助理推送管理',exact:true}).waitFor();
        assert.equal(await page.locator('[data-investment-assistant]').count(),0);
        await page.getByRole('button',{name:'投资助理推送管理',exact:true}).click();
        await item.form.getByRole('heading',{name:'助理订阅设置',exact:true}).waitFor();
      }finally{await departing.close();}
      await page.getByText('当前显示近期记录；可按下面的条件查询已保存区间。',{exact:true}).waitFor();
      assert.equal(await page.getByRole('button',{name:'下一页',exact:true}).isDisabled(),true);
      assert.equal(await page.getByLabel('查询消息或事件编号',{exact:true}).inputValue(),'');
      const revoked=await holdHistoryResponse(page);
      try{
        await page.getByRole('button',{name:'查询已保存历史',exact:true}).click();await revoked.ready();
        const token=await page.evaluate(()=>localStorage.getItem('qd_device'));
        const denied=await server.request('/api/lock/revoke','POST',{id:require('node:crypto').createHash('sha256').update(token).digest('hex')});
        assert.equal(denied.body.code,'CONFIRM_REQUIRED');
        const result=await server.request('/api/lock/revoke','POST',{confirm:true,id:require('node:crypto').createHash('sha256').update(token).digest('hex')});
        assert.equal(result.body.ok,true);
        // The existing automatic snapshot may already have observed revocation
        // and removed the shell. Otherwise use its original refresh control.
        await page.evaluate(()=>document.querySelector('button[aria-label="刷新云端数据"]')?.click());
        await page.locator('.fy-gate input[name=password]').waitFor();
      }finally{await revoked.close();}
      assert.equal(await page.locator('[data-investment-assistant]').count(),0);
      assert.equal(await page.getByRole('button',{name:'下一页',exact:true}).count(),0);
      assert.deepEqual(item.errors,[],'no runtime error or late private paint after cancellation at '+item.width);
    }
    observations.push('settings-entry-and-both-viewports');
    observations.push('priority-setting-desktop-save-mobile-readback-and-default-draft');
    observations.push('saved-enabled-settings-show-real-policy-blockers-at-both-widths');
    observations.push('full-captured-archive-pagination-and-old-unknown-event-query-at-both-widths');
    observations.push('queried-and-in-flight-pages-retain-dom-and-cursor-across-live-overview-refresh');
    observations.push('archive-revision-conflict-retains-rows-and-invalid-cursor-across-overview-refresh');
    observations.push('superseded-history-responses-cannot-replace-new-filter-results');
    observations.push('route-cancellation-and-real-isolated-device-revocation-reject-late-private-history');
    const emptyPreview=await checkAssistantPreviewEmptyStates({browser,output});
    const result={status:'passed-isolated-ui',viewports:[1440,390],observations,screenshots,emptyPreview,
      productionDeployed:false,realGatewayVerified:false,realDeviceReceipt:false,externalMessagesSent:false};
    fs.writeFileSync(path.join(output,'report.json'),JSON.stringify(result,null,2)+'\n');
    process.stdout.write(JSON.stringify({...result,output})+'\n');
  }catch(error){
    const formDiagnostics=[];
    for(const item of pages){try{formDiagnostics.push({width:item.width,posts:item.posts.length,...await item.page.locator('[data-investment-assistant]').evaluate(host=>({forms:[...host.querySelectorAll('form')].map(form=>({dirty:form.dataset.dirty,busy:form.querySelector('fieldset')?.disabled,status:[...form.querySelectorAll('.fy-status')].map(node=>node.textContent),cooldown:form.querySelector('[name=cooldownMinutes]')?.value}))}))});}catch{formDiagnostics.push({width:item.width,unavailable:true});}}
    fs.writeFileSync(path.join(output,'report.json'),JSON.stringify({status:'failed-isolated-ui',phase,
      observations,screenshots,formDiagnostics,error:{name:error.name,message:error.message},
      productionDeployed:false,realGatewayVerified:false,realDeviceReceipt:false,externalMessagesSent:false},null,2)+'\n');
    throw error;
  }finally{
    if(browser)await browser.close();
    await server.close();fs.rmSync(clockDirectory,{recursive:true,force:true});
  }
}
run().catch(error=>{process.stderr.write(error.stack+'\n');process.exitCode=1;});
