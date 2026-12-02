'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { createPrivateMailboxFixture } = require('../tests/helpers/v6-private-mailbox-fixture');

// Use the formal Nova entry points and private disposable settings only.
// The fixture denies external requests. No message is delivered to a real bot.
async function run() {
  // Replace the raw provider only. Real probe authority, shared platform
  // scheduling, security queue, HTTP identity and persistence remain active.
  const server = await createPrivateMailboxFixture();
  const readCode = server.readCode;
  async function verifyChallenge(root) {
    await root.getByRole('button',{name:'请求验证码'}).click();
    const until=Date.now()+10000;
    // A shared platform slot can legitimately leave the first status pending.
    // Query the actual UI again without issuing a second OTP or extending the
    // original ten-second check window.
    for(;;){
      await root.getByRole('button',{name:'查询发送状态'}).click({timeout:Math.max(1,until-Date.now())});
      try{
        await root.getByText(/网关已受理/).waitFor({timeout:Math.max(1,Math.min(250,until-Date.now()))});
        break;
      }catch(error){
        if(error.name!=='TimeoutError'||Date.now()>=until)throw error;
        const terminal=/私密飞书 · (未发送|发送失败|网关拒绝|受理状态未知)/.exec(await root.innerText());
        if(terminal)throw Error('Isolated OTP delivery: '+terminal[1]);
      }
    }
    await root.getByText(/网关已受理/).waitFor();
    await root.getByLabel('六位验证码').fill(readCode());
    await root.getByRole('button',{name:'验证身份'}).click();
    await root.getByText('身份已核验，可继续本次操作。',{exact:true}).waitFor();
  }
  let browser;
  try {
    browser = await chromium.launch({headless:true,executablePath:process.env.V6_UI_BROWSER || '/usr/bin/chromium',
      args:['--no-sandbox','--disable-dev-shm-usage']});
    const url = 'http://127.0.0.1:' + server.port;
    const qa = process.env.FAYO_SETTINGS_QA_DIR || fs.mkdtempSync(path.join(os.tmpdir(),'fayo-settings-browser-'));
    fs.mkdirSync(qa,{recursive:true});
    // Run the candidate switch last, as it changes the fixture's private recipient and password.
    const candidateWidth=process.argv.includes('--candidate-desktop')?1440:390;
    for (const width of candidateWidth===1440?[390,1440]:[1440,390]) {
      const context = await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.name));
      await page.goto(url + (width===390?'/m':'/') + '#/settings/security');
      await page.locator('.fy-gate input[name=password]').fill(server.password);
      await page.getByRole('button',{name:'进入绯曜',exact:true}).click();
      const phone = page.locator('form').filter({has:page.getByRole('heading',{name:'找回手机号',exact:true})});
      const number = width===390?'15500000032':'15500000021';
      await phone.getByLabel('新的手机号').fill(number);
      if(width===1440){
        // Reject both a real sidebar link and direct hash navigation. Neither
        // path may discard a partially edited setting on a desktop or mobile.
        page.once('dialog',dialog=>dialog.dismiss());
        await page.locator('.fy-product-sidebar a[href="#/pulse/overview"]').first().click();
        assert.ok(page.url().endsWith('#/settings/security'));
        page.once('dialog',dialog=>dialog.dismiss());
        await page.evaluate(()=>{location.hash='/settings/channels';});
        await page.waitForFunction(()=>location.hash==='#/settings/security');
        assert.equal(await phone.getByLabel('新的手机号').inputValue(),number);
        assert.equal(await page.evaluate(()=>{
          const event=new Event('beforeunload',{cancelable:true});
          window.dispatchEvent(event);
          return event.defaultPrevented;
        }),true);
      }
      await phone.getByRole('button',{name:'取消修改'}).click();
      assert.equal(await phone.getByLabel('新的手机号').inputValue(),'');
      await phone.getByLabel('新的手机号').fill(number);
      await phone.getByLabel('当前编辑口令').fill(server.password);
      await phone.getByRole('button',{name:'保存',exact:true}).click();
      await phone.getByRole('button',{name:'确认保存',exact:true}).click();
      await phone.getByText('已读回脱敏找回标识。',{exact:true}).waitFor();
      assert.equal(await phone.getByLabel('当前编辑口令').inputValue(),'');
      assert.equal(await phone.getByLabel('新的手机号').inputValue(),'');
      await page.reload();
      const phoneInfo = (await server.request('/api/lock/phone')).body;
      assert.equal(phoneInfo.masked,'155******' + number.slice(-2));
      assert.equal(phoneInfo.ownershipVerified,false);
      await page.getByText(phoneInfo.masked,{exact:true}).waitFor();
      await page.screenshot({path:path.join(qa,'security-' + width + '.png')});

      await page.evaluate(()=>{location.hash='/settings/preferences';});
      const pref = page.locator('form').filter({has:page.getByRole('heading',{name:'自动化偏好',exact:true})});
      const toggle = pref.locator('input[type=checkbox]').first();
      const baseline = await toggle.isChecked(), key=await toggle.getAttribute('name');
      await toggle.setChecked(!baseline);
      await pref.getByRole('button',{name:'保存',exact:true}).click();
      await pref.getByRole('button',{name:'确认保存',exact:true}).click();
      await page.getByText('自动化偏好已保存并读回。',{exact:true}).waitFor();
      await page.reload();
      await toggle.waitFor();
      assert.equal(await toggle.isChecked(),!baseline);
      const authority=(await server.request('/api/config')).body;
      assert.equal(authority.cfgSet[key].value,!baseline);
      // The opposite entry uses the same context and persisted backend.
      const opposite=await context.newPage();
      try{
        await opposite.goto(url+(width===390?'/':'/m')+'#/settings/preferences');
        const otherForm=opposite.locator('form').filter({has:opposite.getByRole('heading',{name:'自动化偏好',exact:true})});
        const otherToggle=otherForm.locator('input[type=checkbox]').first();
        await otherToggle.waitFor();
        assert.equal(await otherToggle.getAttribute('name'),key);
        assert.equal(await otherToggle.isChecked(),!baseline,'opposite entry reads the persisted value');
        const reread=(await server.request('/api/config')).body;
        assert.equal(reread.revision,authority.revision,'opening opposite entry makes no configuration write');
      }finally{await opposite.close();}


      await page.evaluate(()=>{location.hash='/settings/channels';});
      const channel = page.locator('form').filter({has:page.getByRole('heading',{name:'私密飞书配置',exact:true})});
      const address=channel.getByLabel('机器人地址',{exact:true});
      const fixtureAddress='https://open.feishu.cn/open-apis/bot/v2/hook/fixture-visibility-only';
      assert.equal(await address.getAttribute('type'),'password');
      await context.grantPermissions(['clipboard-read','clipboard-write'],{origin:url});
      const posts=[];const observe=r=>{if(r.method()==='POST'&&r.url().endsWith('/api/settings/feishu'))posts.push(true);};
      page.on('request',observe);
      try{
        for(const suffix of ['\r\n','\n']){
          await address.fill('');
          await page.evaluate(value=>navigator.clipboard.writeText(value),fixtureAddress+suffix);
          await address.press('Control+v');
          await page.waitForFunction(()=>document.querySelector('#fy-webhook-private')?.validity.customError===true);
          assert.equal(await address.inputValue(),'');
          await channel.getByRole('button',{name:'发送测试消息'}).click();
          await channel.getByText(/不得包含空格或换行/).waitFor();
        }
        await address.fill('');
        await page.evaluate(value=>navigator.clipboard.writeText(value),fixtureAddress+' ');
        await address.press('Control+v');assert.equal(await address.inputValue(),fixtureAddress+' ');
        await channel.getByRole('button',{name:'发送测试消息'}).click();
        await channel.getByText(/不得包含空格或换行/).waitFor();
        await address.fill('');
        await page.evaluate(value=>navigator.clipboard.writeText(value),fixtureAddress+'/');
        await address.press('Control+v');assert.equal(await address.inputValue(),fixtureAddress+'/');
        fs.writeFileSync(path.join(qa,'paste-'+width+'.json'),JSON.stringify({width,route:width===390?'/m':'/',
          realChromiumPaste:true,crlfRejected:true,lfRejected:true,trailingSpaceUnchanged:true,
          optionalSlashUnchanged:true,invalidDraftPosts:posts.length}));
        assert.equal(posts.length,0);
      }finally{page.off('request',observe);await page.evaluate(()=>navigator.clipboard.writeText(''));}
      await address.fill(fixtureAddress);
      await channel.getByRole('button',{name:'显示地址',exact:true}).click();
      assert.equal(await address.getAttribute('type'),'text');assert.equal(await address.inputValue(),fixtureAddress);
      await channel.getByRole('button',{name:'隐藏地址',exact:true}).click();
      assert.equal(await address.getAttribute('type'),'password');
      await address.fill(fixtureAddress+' ');
      await channel.getByRole('button',{name:'发送测试消息'}).click();
      await channel.getByText(/不得包含空格或换行/).waitFor();
      const contrast=await address.evaluate(el=>{const rgb=s=>s.match(/\d+(?:\.\d+)?/g).slice(0,3).map(Number);const lum=c=>rgb(c).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;}).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);const a=lum(getComputedStyle(el,'::placeholder').color),b=lum(getComputedStyle(el).backgroundColor);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);});
      assert.ok(contrast>=4.5,'robot address placeholder meets normal text contrast on product input');
      await address.fill('invalid-address');
      await channel.getByRole('button',{name:'发送测试消息'}).click();
      await channel.getByText(/完整的飞书机器人 HTTPS 地址/).waitFor();
      assert.equal((await server.request('/api/settings/feishu')).body.private.configured,false);
      await channel.getByRole('button',{name:'取消修改'}).click();
      assert.equal(await address.inputValue(),'');assert.equal(await address.getAttribute('type'),'password');
      await page.screenshot({path:path.join(qa,'channels-' + width + '.png')});
      assert.equal(await page.evaluate(({number,password})=>
        Object.values(localStorage).some(v=>v.includes(number)||v.includes(password)),{number,password:server.password}),false);
      if(width===candidateWidth){
        // Public and private share one CAS revision. A successful public save
        // must update the sibling form without a page reload or retained secret.
        const pub=page.locator('form').filter({has:page.getByRole('heading',{name:'公共飞书配置',exact:true})});
        await address.fill(fixtureAddress);
        await channel.getByRole('button',{name:'显示地址',exact:true}).click();
        await pub.getByLabel('机器人地址',{exact:true}).fill('https://open.feishu.cn/open-apis/bot/v2/hook/fixture-public-channel');
        await pub.getByLabel('当前编辑口令').fill(server.password);
        await pub.getByRole('button',{name:'保存',exact:true}).click();
        await pub.getByRole('button',{name:'确认保存',exact:true}).click();
        await page.getByText('已保存并读回当前路由。',{exact:true}).waitFor();
        const both=(await server.request('/api/settings/feishu')).body;
        assert.equal(both.public.configured,true);assert.equal(both.private.configured,false);
        await page.waitForFunction(rev=>['public','private'].every(kind=>document.querySelector('[data-channel-config-kind="'+kind+'"]')?.dataset.settingRevision===String(rev)),both.revision);
        assert.equal(await address.inputValue(),'');assert.equal(await address.getAttribute('type'),'password');
        assert.ok(await page.getByText(/另一通道未保存的安全输入已清除/).isVisible());
        // The separate fixture editor commits an ordinary preference via the actual API.
        // Await both the fresh channel GET and replacement of both visible card revisions.
        async function advanceOtherEditor(){
          const current=(await server.request('/api/config')).body;
          assert.equal(current.ok,true);
          const expected=current.revision+1;
          const matches=async r=>{
            if(!r.url().endsWith('/api/settings/feishu')||r.request().method()!=='GET'||r.status()!==200)return false;
            return (await r.json()).revision===expected;
          };
          const [read,write]=await Promise.all([page.waitForResponse(matches),
            server.request('/api/config','POST',{[key]:!current.cfgSet[key].value,expectedRevision:current.revision})]);
          assert.equal(write.body.ok,true);
          assert.equal(write.body.revision,expected);
          await page.waitForFunction(rev=>['public','private'].every(kind=>
            document.querySelector('[data-channel-config-kind="'+kind+'"]')?.dataset.settingRevision===String(rev)),expected);
          const own=await read.json();
          return {revision:expected,httpStatus:read.status(),candidatePending:!!own.pending};
        }
        const afterPublic=await advanceOtherEditor();
        assert.ok(await page.getByText(/另一通道未保存的安全输入已清除/).isVisible());
        assert.ok(await page.getByText('已保存并读回当前路由。',{exact:true}).isVisible());
        assert.equal(await address.inputValue(),'');

        // A prevented paste has no native input event. The existing public route
        // must not become a fallback probe if another editor writes during this rejection.
        const publicAddress=pub.getByLabel('机器人地址',{exact:true});
        await publicAddress.focus();
        await page.evaluate(value=>navigator.clipboard.writeText(value),fixtureAddress+'\r\n');
        try{
          await publicAddress.press('Control+v');
          await page.waitForFunction(()=>document.querySelector('#fy-webhook-public')?.validity.customError===true);
          await publicAddress.blur();
          const previous=(await server.request('/api/config')).body,expected=previous.revision+1;
          const [configRead,write]=await Promise.all([
            page.waitForResponse(async r=>r.url().endsWith('/api/config')&&r.request().method()==='GET'&&
              r.status()===200&&(await r.json()).revision===expected),
            server.request('/api/config','POST',{[key]:!previous.cfgSet[key].value,expectedRevision:previous.revision})
          ]);
          assert.equal(configRead.status(),200);assert.equal(write.body.ok,true);
          await page.waitForFunction(rev=>{
            const card=document.querySelector('[data-channel-config-kind=public]');
            const note=card?.closest('.fy-stack')?.parentElement?.parentElement?.querySelector('[data-config-sync-status]');
            return card?.dataset.settingRevision===String(rev)||!!note?.textContent?.includes('草稿');
          },expected);
          const attempted=[];
          const capture=r=>{if(r.method()==='POST'&&r.url().endsWith('/api/settings/feishu'))attempted.push(true);};
          page.on('request',capture);
          try{
            await pub.getByRole('button',{name:'发送测试消息'}).click();
            await pub.getByText(/不得包含空格或换行|测试消息已获网关受理/).waitFor();
            assert.equal(attempted.length,0,'a rejected paste must never test the inherited original public route');
            assert.equal(await publicAddress.evaluate(e=>e.validity.customError),true);
            fs.writeFileSync(path.join(qa,'saved-route-paste-'+width+'.json'),JSON.stringify({
              width,entry:width===390?'/m':'/',authorityRevision:expected,postCount:attempted.length,
              rejectedDraftPreserved:true,publicRouteConfigured:true,configReadStatus:configRead.status()
            },null,2)+'\n');
          }finally{page.off('request',capture);}
          await pub.getByRole('button',{name:'取消修改'}).click();
          await page.waitForFunction(rev=>['public','private'].every(kind=>
            document.querySelector('[data-channel-config-kind="'+kind+'"]')?.dataset.settingRevision===String(rev)),expected);
        }finally{await page.evaluate(()=>navigator.clipboard.writeText(''));}
        // No reload: the private mutation must use the new authoritative revision.
        await channel.getByLabel('机器人地址').fill('https://open.feishu.cn/open-apis/bot/v2/hook/fixture-private-channel');
        await channel.getByLabel('当前编辑口令').fill(server.password);
        await channel.getByRole('button',{name:'保存',exact:true}).click();
        await channel.getByRole('button',{name:'确认保存',exact:true}).click();
        const pending=page.locator('form').filter({has:page.getByRole('heading',{name:'确认新的私密接收通道',exact:true})});
        await pending.waitFor();
        const staged=(await server.request('/api/settings/feishu')).body;
        assert.equal(staged.private.configured,false);assert.equal(staged.public.configured,true);
        await page.waitForFunction(rev=>['public','private'].every(kind=>document.querySelector('[data-channel-config-kind="'+kind+'"]')?.dataset.settingRevision===String(rev)),staged.revision);
        await page.reload();
        const candidateCode=readCode();
        await pending.getByLabel('候选机器人中的六位确认码').fill(candidateCode==='000000'?'000001':'000000');
        await pending.getByRole('button',{name:'保存',exact:true}).click();
        await pending.getByRole('button',{name:'确认保存',exact:true}).click();
        await page.getByText('候选通道确认码错误。',{exact:true}).waitFor();
        const deliveredBefore=server.readDeliveries().length,afterWrong=await advanceOtherEditor();
        const rejected=page.locator('[data-channel-config-kind=private]').getByText('候选通道确认码错误。',{exact:true});
        assert.ok(await rejected.isVisible(),'readback preserves the original local rejection on the private card');
        assert.equal(await page.locator('[data-channel-config-kind=public]').getByText('候选通道确认码错误。',{exact:true}).count(),0);
        const retained=(await server.request('/api/settings/feishu')).body;
        assert.equal(retained.private.configured,false);assert.equal(retained.public.configured,true);
        assert.equal(afterWrong.candidatePending,true,'only the originating editor can see its pending challenge');
        assert.equal(retained.pending,null,'a different editor cannot read the candidate ticket');
        assert.equal(server.readDeliveries().length,deliveredBefore,'external preference synchronization never sends a message');
        await page.locator('[data-channel-config-kind=private]').screenshot({path:path.join(qa,'candidate-rejection-'+width+'.png')});
        fs.writeFileSync(path.join(qa,'channel-readbacks-'+width+'.json'),JSON.stringify({
          entry:width===390?'/m':'/',width,afterPublic,afterWrong,privateConfigured:retained.private.configured,
          publicConfigured:retained.public.configured,candidatePending:true,privateRejectionVisible:true,
          siblingDraftClearanceVisible:true,mailboxDeltaOnRead:0
        },null,2)+'\n');

        await pending.getByLabel('候选机器人中的六位确认码').fill(candidateCode);
        await pending.getByRole('button',{name:'保存',exact:true}).click();
        await pending.getByRole('button',{name:'确认保存',exact:true}).click();
        await page.getByText('已确认并读回新的私密通道。',{exact:true}).waitFor();
        assert.equal((await server.request('/api/settings/feishu')).body.private.configured,true);

        await page.getByRole('button',{name:'账户与授权'}).click();
        await page.getByRole('button',{name:'退出当前会话'}).click();
        await page.locator('.fy-gate input[name=password]').fill(server.password);
        await page.getByRole('button',{name:'进入绯曜',exact:true}).click();
        await verifyChallenge(page.locator('[data-auth-purpose="new-device"]'));
        await page.getByRole('button',{name:'进入绯曜',exact:true}).click();
        await page.locator('.fy-header').waitFor();
        await page.getByRole('button',{name:'账户与授权'}).click();
        await page.getByRole('button',{name:'退出当前会话'}).click();
        await page.getByText('找回访问口令',{exact:true}).click();
        const reset=page.locator('[data-auth-purpose="reset-password"]');
        await reset.getByLabel('已登记的找回手机号').fill(number);
        await verifyChallenge(reset);
        const replacement=require('node:crypto').randomBytes(20).toString('hex');
        await page.getByLabel('新口令',{exact:true}).fill(replacement);
        await page.getByLabel('再次输入新口令',{exact:true}).fill(replacement);
        await page.getByRole('button',{name:'重设口令'}).click();
        await page.locator('.fy-header').waitFor();
        const identity=(await server.request('/api/lock/status','GET',null,await page.evaluate(()=>localStorage.getItem('qd_device')))).body;
        assert.equal(identity.role,'edit');
      }
      assert.deepEqual(errors,[]);
      await context.close();
    }
    console.log('Nova settings browser passed at 1440 and 390: bind, cancel, real persisted preference, invalid-channel rejection, candidate receipt, new-device and recovery OTP via isolated mailbox. Captures:',qa);
  } finally {
    await browser?.close();
    await server.close();
  }
}
run().catch(error=>{console.error(error.message);process.exitCode=1;});
