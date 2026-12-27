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
  // Replace the raw provider only. Real private binding, shared platform
  // scheduling, security queue, HTTP identity and persistence remain active.
  const server = await createPrivateMailboxFixture();
  const readCode = server.readCode;
  const otpCount=()=>server.readDeliveries().filter(d=>d.kind==='otp').length;
  async function verifyChallenge(root) {
    const before=otpCount();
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
    assert.equal(otpCount(),before+1,'one isolated private OTP');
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
    // Preserve both CI orderings. Recovery rotates the fixture password and runs last.
    const recoveryWidth=process.argv.includes('--candidate-desktop')?1440:390;
    for (const width of recoveryWidth===1440?[390,1440]:[1440,390]) {
      const context = await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
      await context.route('**/*',route=>new URL(route.request().url()).origin===url?route.continue():route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(60000);
      const forbidden=[];
      context.on('request',request=>{
        const path=new URL(request.url()).pathname;
        if(path==='/api/test-push'||path.startsWith('/api/lock/pending-')||
           path==='/api/settings/feishu'&&request.method()!=='GET')forbidden.push(path);
      });
      const errors = [];
      page.on('pageerror', error => errors.push(error.name));
      await page.goto(url + '/nova/index.html' + '#/settings/security');
      const gate=page.locator('.fy-gate');
      await gate.locator('input[name=password]').waitFor();
      assert.doesNotMatch(await gate.innerText(),/访客登录|切换身份|只读口令|只读密码|共享链接/);
      const visitor=await server.request('/api/lock/unlock','POST',
        {role:'view',fp:'retired-visitor-'+width,password:server.password},'');
      assert.equal(visitor.body.ok,false);
      assert.equal(visitor.body.token,undefined);
      await gate.locator('input[name=password]').fill(server.password);
      // Exercise both login paths. Five OTPs span the two devices, two
      // changes and recovery, respecting the server's original request cap.
      const enter=gate.getByRole('button',{name:width===recoveryWidth?'进入绯曜':'信任本设备并登录',exact:true});
      await enter.click();
      await verifyChallenge(page.locator('[data-auth-purpose="new-device"]'));
      await enter.click();
      const phone = page.locator('form').filter({has:page.getByRole('heading',{name:'找回手机号',exact:true})});
      const number = width===390?'15500000032':'15500000021';
      await phone.getByLabel('新的手机号').fill(number);
      if(width===1440){
        // Reject both a real sidebar link and direct hash navigation. Neither
        // path may discard a partially edited setting on a desktop or mobile.
        page.once('dialog',dialog=>dialog.dismiss());
        await page.locator('.fy-product-sidebar a[data-product="home"]:visible').first().click();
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
      await phone.getByLabel('当前所有者口令').fill(server.password);
      await verifyChallenge(phone.locator('[data-auth-purpose="bind-phone"]'));
      await phone.getByRole('button',{name:'保存',exact:true}).click();
      await phone.getByRole('button',{name:'确认保存',exact:true}).click();
      await phone.getByText('已读回脱敏找回标识。',{exact:true}).waitFor();
      assert.equal(await phone.getByLabel('当前所有者口令').inputValue(),'');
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
        await opposite.goto(url+'/nova/index.html'+'#/settings/preferences');
        const otherForm=opposite.locator('form').filter({has:opposite.getByRole('heading',{name:'自动化偏好',exact:true})});
        const otherToggle=otherForm.locator('input[type=checkbox]').first();
        await otherToggle.waitFor();
        assert.equal(await otherToggle.getAttribute('name'),key);
        assert.equal(await otherToggle.isChecked(),!baseline,'opposite entry reads the persisted value');
        const reread=(await server.request('/api/config')).body;
        assert.equal(reread.revision,authority.revision,'opening opposite entry makes no configuration write');
      }finally{await opposite.close();}


      await page.evaluate(()=>{location.hash='/settings/channels';});
      // Public configuration, private credential editing and in-app probes
      // were retired. Assert their absence, write rejection and unchanged state.
      const channel=page.locator('[data-channel-kind=private][data-channel-health=configured]');
      await channel.waitFor();
      assert.match(await channel.textContent(),/所有者绑定已核验/);
      assert.equal(await page.locator('[data-channel-kind=public],[data-channel-config-kind],input[name*=webhook i],input[name*=secret i]').count(),0);
      assert.doesNotMatch(await page.locator('body').innerText(),
        /机器人地址|签名密钥|公共飞书|公共通道|发送测试消息|候选机器人|私密飞书配置|自检发送/);
      const before=await server.request('/api/settings/feishu');
      assert.equal(before.status,200);
      assert.ok(before.body.private.ownerBound&&before.body.private.configured);
      assert.equal(Object.hasOwn(before.body,'public'),false);
      assert.equal(Object.hasOwn(before.body.diagnostics,'public'),false);
      assert.doesNotMatch(JSON.stringify(before.body),/feishu(?:Sec)?Webhook|feishu(?:Sec)?Secret|\/bot\/v2\/hook\//i);
      const attempts=server.readDeliveries().length;
      for(const kind of ['public','private']){
        for(const action of ['save','confirm','probe']){
          const denied=await server.request('/api/settings/feishu','POST',
            {channel:kind,action,expectedRevision:before.body.revision});
          assert.equal(denied.status,405);
          assert.equal(denied.body.ok,false);
        }
      }
      const refresh=page.waitForResponse(r=>r.url().endsWith('/api/settings/feishu')&&r.request().method()==='GET');
      await page.getByRole('button',{name:'重新读取通道状态',exact:true}).click();
      const result=await refresh;
      assert.equal(result.status(),200);
      const snapshot=await result.json();
      assert.equal(snapshot.revision,before.body.revision);
      assert.deepEqual(snapshot.private,before.body.private);
      assert.equal(Object.hasOwn(snapshot,'public'),false);
      assert.equal(server.readDeliveries().length,attempts);
      await channel.waitFor();
      await page.screenshot({path:path.join(qa,'channels-' + width + '.png')});
      assert.equal(await page.evaluate(({number,password})=>
        Object.values(localStorage).some(v=>v.includes(number)||v.includes(password)||
          /feishu(?:Sec)?Webhook|feishu(?:Sec)?Secret|\/bot\/v2\/hook\//i.test(v)),{number,password:server.password}),false);
      if(width===recoveryWidth){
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
      assert.deepEqual(forbidden,[]);
      assert.deepEqual(errors,[]);
      await context.close();
    }
    assert.equal(otpCount(),5);
    console.log('Nova settings browser passed at 1440 and 390: bind, cancel, real persisted preference, retired guest and channel writes denied, private binding read-only, new-device and recovery OTP via isolated mailbox. Captures:',qa);
  } finally {
    await browser?.close();
    await server.close();
  }
}
run().catch(error=>{
  // A failed browser action must not echo a password, OTP, device credential or API body.
  const frames=error.stack?.split('\n').filter(line=>line.includes('fayo-settings-browser-check.js:'));
  console.error('Settings browser failed',error.name,frames?.map(line=>line.match(/\.js:(\d+)/)?.[1]).join(','));
  process.exitCode=1;
});
