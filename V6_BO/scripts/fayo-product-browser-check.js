'use strict';

// Exercise the normal Nova shell against a temporary full server with external egress blocked.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { createPrivateMailboxFixture } = require('../tests/helpers/v6-private-mailbox-fixture');

async function check() {
  const { productRows } = await import('../public/nova/product-workspaces.mjs');
  assert.equal(productRows.length, 17);
  const server = await createPrivateMailboxFixture({ count: 0 });
  let browser;
  try {
    const origin = 'http://127.0.0.1:' + server.port;
    const output = process.env.FAYO_PRODUCT_QA_DIR;
    if (output) fs.mkdirSync(output, { recursive: true });
    browser = await chromium.launch({
      executablePath: process.env.V6_UI_BROWSER || '/usr/bin/chromium',
      args: ['--no-sandbox', '--disable-dev-shm-usage']
    });
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: {width, height:width===390?844:1000} });
      const page = await context.newPage();
      const errors = [], external = [];
      page.setDefaultTimeout(12000);
      page.on('pageerror', error => errors.push(error.name));
      await page.route('**/*', route => {
        const host = new URL(route.request().url()).origin;
        if (host === origin) return route.continue();
        external.push(host);
        return route.abort();
      });
      await page.goto(origin + '/nova/index.html');
      await page.locator('.fy-gate input[name=password]').fill(server.password);
      await page.getByRole('button',{name:'进入绯曜',exact:true}).click();
      await require('../tests/helpers/owner-login-ui.cjs')(page,server);
      const heading = page.locator('.fy-product-title h1');
      await heading.waitFor();
      for (const [id,label,view,sub] of productRows) {
        const mobile=await page.locator('.fy-dock').isVisible();
        if(mobile)await page.locator('.fy-dock').getByText('更多',{exact:true}).click();
        const nav=page.locator(mobile?'dialog.fy-center-sheet[open]':'.fy-product-sidebar');
        const link=nav.locator('a[data-product="'+id+'"]');
        const section=link.locator('xpath=ancestor::details[1]');
        if(!await section.evaluate(el=>el.open))await section.locator(':scope>summary').click();
        await link.click();
        await heading.filter({hasText:label}).waitFor();
        await page.waitForFunction(([v,s])=>location.hash==='#/'+v+'/'+s && !!document.querySelector('.fy-main>:not(.fy-loading)'),[view,sub]);
        const body=await page.locator('.fy-main').innerText();
        assert.ok(body.trim(), label+' content present');
        assert.ok(!body.includes('该工作空间暂时未能打开'),label+' renderer available');
        const geometry=await page.evaluate(()=>({width:innerWidth,content:document.documentElement.scrollWidth}));
        assert.ok(geometry.content<=geometry.width+1, label+' horizontal overflow at '+width+'px: '+geometry.content);
        if (output) await page.screenshot({path:path.join(output,width+'-'+id+'.png')});
      }
      assert.deepEqual(errors,[], 'browser page errors');
      assert.deepEqual(external,[], 'external browser requests');
      await context.close();
      console.log(width+'px: '+productRows.length+' workspaces opened from navigation');
    }
  } finally {
    if(browser)await browser.close();
    await server.close();
  }
}
check().catch(error=>{console.error(error.message);process.exitCode=1;});
