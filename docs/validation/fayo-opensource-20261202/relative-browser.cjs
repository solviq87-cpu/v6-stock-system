// Run from the repository with Playwright available and V6_UI_BROWSER pointing to Chromium.
// The authorized GET comes from an isolated backend. Only its chart rows are test data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { createFixture } = require('../../../V6_BO/tests/helpers/v6-studio-fixture');
function chartBars() {
  const rows = [];
  const dates = ['2026-11-23','2026-11-24','2026-11-25','2026-11-26','2026-11-27'];
  for (const [i,date] of dates.entries()) {
    for (const [role,code,prices] of [
      ['stock','600000',[10,11,10.7,11.4,11.1]], ['sector','BK001',[110,108,112,110,109]], ['index','ALL_A',[1000,1010,1015,1006,1001]],
    ]) {
      const close = prices[i];
      rows.push({ role, code, name:'测试档案', sector:'板块甲（测试）', source:'V6/tencent', date, period:'日K',
        priceBasis:'unadjusted', volumeUnit:'shares', volume:1000, open:close, high:close+1, low:close-1, close,
        knownAt:date+'T15:11:00+08:00' });
    }
  }
  return rows;
}
(async()=>{
  const f=await createFixture({count:1});
  let browser;
  const cases=[];
  try {
    browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
    const origin='http://127.0.0.1:'+f.port;
    for(const width of [1440,390]){
      const context=await browser.newContext({viewport:{width,height:960},hasTouch:width<500,serviceWorkers:'block'});
      await context.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},f.token);
      const page=await context.newPage();
      await page.route('**/*',async route=>{
        const url=new URL(route.request().url());
        if(url.origin!==origin)return route.abort();
        if(url.pathname!=='/api/research/shortline'||route.request().method()!=='GET')return route.continue();
        const response=await route.fetch(), body=await response.json();
        if(response.status()!==200||body.state?.permissions?.role!=='edit'){
          console.error('chart archive read',response.status(),body.error||'no edit permission');
          return route.fulfill({response});
        }
        body.state.bars=chartBars();
        return route.fulfill({response,json:body});
      });
      await page.goto(origin+(width<500?'/m':'/')+'#/lab/learning');
      const summary=page.getByText('个股、板块、全A对比与轮动轨迹',{exact:true});
      await summary.click({timeout:15000});
      const panel=summary.locator('..'),slider=panel.getByRole('slider'),output=panel.locator('output');
      assert.equal(await panel.locator('svg polyline').count(),4);
      const last=await output.innerText();
      await slider.focus();await page.keyboard.press('Home');
      const first=await output.innerText();assert.match(first,/2026-11-23/);assert.match(last,/2026-11-27/);
      const chart=panel.getByRole('img',{name:'三条同基准累计涨跌幅曲线'}),box=await chart.boundingBox();
      const x=box.x+.5*box.width,y=box.y+.5*box.height;
      if(width<500)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
      const middle=await output.innerText();assert.match(middle,/2026-11-25/);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await panel.screenshot({path:path.join(__dirname,'relative-'+width+'.png')});
      cases.push({width,route:new URL(page.url()).hash,first,middle,last});
      await context.close();
    }
    fs.writeFileSync(path.join(__dirname,'relative-browser.json'),JSON.stringify({scope:'authenticated isolated GET with synthetic chart rows',cases},null,2)+'\n');
  }finally{await browser?.close();await f.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
