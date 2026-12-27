'use strict';
// Exercise the production route shell and its own API client on a private full-server fixture.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { createPrivateMailboxFixture } = require('../tests/helpers/v6-private-mailbox-fixture');
const { checkCommandFocus } = require('./helpers/command-focus-browser.cjs');
const output = process.env.FAYO_USER_PATH_OUTPUT;
const report = {fixture:'isolated-server',physicalDevices:false,paths:[],externalRequests:[],pageErrors:[]};
function snapshot(page, file) {
  return output ? page.screenshot({path:path.join(output,file+'.png')}) : Promise.resolve();
}
async function exercise(browser, server, width, expectedPreference) {
  let savedPreference;
  const origin = 'http://127.0.0.1:' + server.port;
  const context = await browser.newContext({viewport:{width,height:width===390?844:1000},serviceWorkers:'block'});
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin===origin) return route.continue();
    report.externalRequests.push(url.origin);
    return route.abort();
  });
  const page = await context.newPage();
  const responses=[];
  page.on('response', response=>{
    const url=new URL(response.url());
    if(url.origin===origin&&url.pathname.startsWith('/api/')) {
      responses.push([response.request().method(),url.pathname,response.status()]);
    }
  });
  page.setDefaultTimeout(60000);
  page.on('pageerror', error => report.pageErrors.push(error.name));
  const main = page.locator('.fy-main');
  const button = label => main.getByRole('button',{name:label,exact:true}).first();
  const entry = '/nova/index.html';
  async function route(route, title) {
    const link=page.locator('a[href="#'+route+'"]:visible').first();
    const [view,sub]=route.slice(1).split('/');
    const business=page.locator('button[data-business-view="'+view+'"][data-business-sub="'+sub+'"]:visible').first();
    if(await business.count())await business.click();
    else if(await link.count())await link.click();
    else await page.evaluate(value=>{location.hash=value;},route);
    await main.getByText(title,{exact:true}).first().waitFor();
    assert.equal(await page.evaluate(()=>location.hash),'#'+route);
  }
  async function step(name, perform) {
    const start=Date.now(),offset=responses.length;
    await perform();
    const dimensions=await page.evaluate(()=>[innerWidth,document.documentElement.scrollWidth]);
    assert.ok(dimensions[1]<=dimensions[0]+1,name+' overflow '+dimensions);
    report.paths.push({width,name,elapsedMs:Date.now()-start,route:await page.evaluate(()=>location.hash),
      responses:[...new Set(responses.slice(offset).map(row=>row.join(' ')))].sort()});
    console.log(width,name);
  }
  async function reply(control,pathname) {
    const [response] = await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname===pathname), control.click()]);
    assert.ok(response.ok(),pathname+' returned '+response.status());
  }
  try {
    await step('登录',async()=>{
      await page.goto(origin+entry+'?symbol=600000');
      await page.locator('.fy-gate input[name=password]').fill(server.password);
      const enter=page.getByRole('button',{name:'信任本设备并登录',exact:true});
      await enter.click();
      const otp=page.locator('[data-auth-purpose="new-device"]');
      const count=()=>server.readDeliveries().filter(d=>d.kind==='otp').length,before=count();
      await otp.getByRole('button',{name:'请求验证码'}).click();
      for(let i=0;i<240&&count()===before;i++)await new Promise(resolve=>setTimeout(resolve,50));
      assert.equal(count(),before+1);
      await otp.getByLabel('六位验证码').fill(server.readCode());
      await otp.getByRole('button',{name:'验证身份'}).click();
      await otp.getByText('身份已核验，可继续本次操作。',{exact:true}).waitFor();
      await enter.click();
      await page.locator('.fy-product-title h1').waitFor();
    });
    await step('全局搜索键盘与迟到收藏',()=>checkCommandFocus(page));
    await step('市场行情',async()=>{
      await route('/pulse/market-overview','实时行情');
      await main.getByText('行情来源与补采状态',{exact:true}).click();
      assert.match(await main.innerText(),/行情|补采/);
    });
    await step('账户风险',async()=>{
      await route('/assets/risk','统一风险工作台');
      await button('数据').click();
      await main.getByText('来源、检查与解除条件',{exact:true}).first().click();
      await snapshot(page,width+'-risk');
    });
    await step('板块主线',async()=>{
      await route('/pulse/sectors','板块地图');
      await main.getByText('板块强度',{exact:true}).first().waitFor();
    });
    await step('选股',async()=>{
      await route('/opportunities/ranked','系统精选');
      await main.getByPlaceholder('搜索名称、代码或板块').fill('600000');
      assert.equal(await main.getByPlaceholder('搜索名称、代码或板块').inputValue(),'600000');
    });
    await step('个股K线',async()=>{
      await route('/pulse/chart','证券研究 · 历史日 K');assert.equal(await main.getByLabel('图表证券代码',{exact:true}).inputValue(),'600000');
      const historyRead=page.waitForResponse(r=>{const u=new URL(r.url());return u.pathname==='/api/kline'&&u.searchParams.get('code')==='600000'&&u.searchParams.get('period')!=='minute';});
      await button('打开个股详情').click();
      const dialog=page.getByRole('dialog').filter({hasText:'600000'}).first();
      await dialog.waitFor();
      const response=await historyRead,data=await response.json();
      assert.ok(response.ok()&&data.ok&&data.code==='600000'&&Array.isArray(data.rows)&&data.rows.length>0,'original Kline HTTP must contain this stock history: '+JSON.stringify({status:response.status(),ok:data.ok,error:data.error}));
      await dialog.locator('svg[aria-label="实际历史K线与成交量"]').waitFor();
      const months=dialog.getByRole('button',{name:/月/}).first();
      await months.click();
      assert.equal(await months.getAttribute('aria-pressed'),'true');
      await snapshot(page,width+'-chart');
      await dialog.getByRole('button',{name:/关闭/}).first().click();
    });
    await step('策略依据',async()=>{
      await route('/lab/strategies','规则交叉检验');
      await reply(button('载入规则目录'),'/api/research/strategy36');
    });
    await step('原文证据',async()=>{
      await route('/lab/evidence','原文证据室');
      await main.getByPlaceholder('六位证券代码').fill('600000');
      await reply(button('读取新闻与公告证据'),'/api/research/news-evidence');
    });
    await step('模拟账户',async()=>{
      await route('/assets/paper','A·跟单盘');
      await button('刷新账户').click();
      await main.getByText('当前仓位',{exact:true}).first().waitFor();
    });
    await step('持仓风险',async()=>{
      await route('/assets/holdings','资产簿');
      await button('重新读取参与记录').click();
      await main.getByPlaceholder('搜索股票、代码或标签').fill('600000');
    });
    await step('推送回执',async()=>{
      await route('/inbox/push','投递追踪');
      await reply(button('重新读取'),'/api/push-log');
      await main.getByText('今日外发记录',{exact:true}).waitFor();
    });
    await step('收盘复盘',async()=>{
      await route('/pulse/review','A 股收盘复盘');
      await button('风险').click();
      await main.getByText('市场矛盾与风险',{exact:true}).first().waitFor();
    });
    await step('自主学习',async()=>{
      await route('/lab/learning','战法验证与智能学习中心');
      await button('已有学习进度').click();
      assert.match(await main.innerText(),/进度/);
    });
    await step('后台健康',async()=>{
      await route('/settings/diagnostics','任务与扫描记录');
      const detail=main.locator('details[data-diagnostic-field=taskState]');
      assert.match(await detail.locator(':scope > summary').innerText(),/^后台任务 · (有记录|尚无记录)/);
      await detail.locator(':scope > summary').click();
      assert.equal(await detail.evaluate(e=>e.open),true);
    });
    await step('授权设置',async()=>{
      await route('/settings/preferences','自动化偏好');
      const form=main.locator('form').filter({has:page.getByRole('heading',{name:'自动化偏好'})});
      const field=form.locator('input[type=checkbox]').first();
      const before=await field.isChecked();
      if(expectedPreference!==undefined)assert.equal(before,expectedPreference,'second device must read first device setting');
      await field.setChecked(!before);
      await form.getByRole('button',{name:'保存',exact:true}).click();
      await reply(form.getByRole('button',{name:'确认保存',exact:true}),'/api/config');
      await page.getByText('自动化偏好已保存并读回。',{exact:true}).waitFor();
      await page.reload();
      await field.waitFor();
      assert.equal(await field.isChecked(),!before);
      savedPreference=!before;
    });
    await step('同一会话切端与退出',async()=>{
      const other=await context.newPage();
      await other.setViewportSize({width:width===390?1440:390,height:900});
      await other.goto(origin+'/nova/index.html'+'#/assets/risk');
      await other.getByRole('heading',{name:'统一风险工作台'}).waitFor();
      await page.getByRole('button',{name:'账户与授权'}).click();
      await page.getByRole('button',{name:'退出当前会话'}).click();
      await page.locator('.fy-gate input[name=password]').waitFor();
      await other.locator('.fy-gate input[name=password]').waitFor({timeout:1800});
      assert.equal(await other.getByRole('heading',{name:'统一风险工作台'}).count(),0);
      await snapshot(other,width+'-signed-out-peer');
    });
    return savedPreference;
  } finally {await context.close();}
}
(async()=>{
  if(output)fs.mkdirSync(output,{recursive:true});
  const server=await createPrivateMailboxFixture({count:10,barEndAtLatestSession:true});
  let browser;
  try{
    browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
    const persisted=await exercise(browser,server,1440);
    await exercise(browser,server,390,persisted);
    assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.externalRequests,[]);
    assert.equal(report.paths.length,34);
  }finally{
    await browser?.close();await server.close();
    if(output)fs.writeFileSync(path.join(output,'native-paths.json'),JSON.stringify(report,null,2)+'\n');
  }
})().catch(error=>{
  const lines=error.stack?.split('\n').filter(line=>line.includes('fayo-session-paths-browser-check.js:'));
  console.error('Native paths failed',error.name,lines?.map(line=>line.match(/\.js:(\d+)/)?.[1]).join(','));
  process.exitCode=1;
});
