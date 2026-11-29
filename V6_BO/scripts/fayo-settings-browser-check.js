'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { createFixture } = require('../tests/helpers/v6-studio-fixture');

// Use the formal Nova entry points and private disposable settings only.
// The fixture denies external requests. No message is delivered to a real bot.
async function run() {
  const source = fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8');
  const start = source.indexOf('function feishuProbe(');
  const end = source.indexOf('\n}',start);
  assert.ok(start>=0 && end>start);
  // Replace only the outbound provider in the disposable server: a local test
  // mailbox stands in for a private device. The HTTP routes and storage are real.
  const transport = `function feishuProbe(id, secret, text) {
    const code = /(?:确认码 |本次验证码：)([0-9]{6})/.exec(text)?.[1];
    if (code) fs.writeFileSync(path.join(__dirname,'qa-mailbox'),code,{mode:0o600});
    return Promise.resolve({ok:true,status:'accepted'});
  }`;
  const server = await createFixture({count:0,serverSource:source.slice(0,start)+transport+source.slice(end+2)});
  const mailbox = path.join(server.tmp,'qa-mailbox');
  const readCode = () => {const result=fs.readFileSync(mailbox,'utf8');fs.unlinkSync(mailbox);return result;};
  async function verifyChallenge(root) {
    await root.getByRole('button',{name:'请求验证码'}).click();
    await root.getByRole('button',{name:'查询发送状态'}).click();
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
    for (const width of [1440,390]) {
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
      assert.equal((await server.request('/api/config')).body.cfgSet[key].value,!baseline);

      await page.evaluate(()=>{location.hash='/settings/channels';});
      const channel = page.locator('form').filter({has:page.getByRole('heading',{name:'私密飞书配置',exact:true})});
      await channel.getByLabel('机器人地址').fill('invalid-address');
      await channel.getByRole('button',{name:'发送测试消息'}).click();
      await channel.getByText(/完整的飞书机器人 HTTPS 地址/).waitFor();
      assert.equal((await server.request('/api/settings/feishu')).body.private.configured,false);
      await channel.getByRole('button',{name:'取消修改'}).click();
      await page.screenshot({path:path.join(qa,'channels-' + width + '.png')});
      assert.equal(await page.evaluate(({number,password})=>
        Object.values(localStorage).some(v=>v.includes(number)||v.includes(password)),{number,password:server.password}),false);
      if(width===390){
        await channel.getByLabel('机器人地址').fill('https://open.feishu.cn/open-apis/bot/v2/hook/fixture-private-channel');
        await channel.getByLabel('当前编辑口令').fill(server.password);
        await channel.getByRole('button',{name:'保存',exact:true}).click();
        await channel.getByRole('button',{name:'确认保存',exact:true}).click();
        const pending=page.locator('form').filter({has:page.getByRole('heading',{name:'确认新的私密接收通道',exact:true})});
        await pending.waitFor();
        assert.equal((await server.request('/api/settings/feishu')).body.private.configured,false);
        await page.reload();
        const candidateCode=readCode();
        await pending.getByLabel('候选机器人中的六位确认码').fill(candidateCode==='000000'?'000001':'000000');
        await pending.getByRole('button',{name:'保存',exact:true}).click();
        await pending.getByRole('button',{name:'确认保存',exact:true}).click();
        await page.getByText('候选通道确认码错误。',{exact:true}).waitFor();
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
