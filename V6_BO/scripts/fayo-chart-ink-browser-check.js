'use strict';
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {server} = require('./fayo-browser-check');

// Compare the same raster with only the glyph ink removed. Adjacent snapshots
// must be byte-identical in both states. This checks the actual paints under
// the glyphs, including SVG paths and radial backgrounds, at this viewport.
async function measure(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const details = await locator.evaluate(node => {
    const s = getComputedStyle(node);
    const svg = node.namespaceURI === 'http://www.w3.org/2000/svg';
    const weight = parseInt(s.fontWeight, 10), size = parseFloat(s.fontSize);
    const color = svg ? s.fill : s.webkitTextFillColor || s.color;
    const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color)?.slice(1).map(Number);
    const unsafeInk = !rgb || (svg && (s.fillOpacity !== '1' || s.stroke !== 'none')) ||
      s.textShadow !== 'none' || s.webkitTextStrokeWidth !== '0px';
    const effects = [];
    for (let el = node; el; el = el.parentElement) {
      const style = getComputedStyle(el);
      if (style.opacity !== '1' || style.filter !== 'none' || style.mixBlendMode !== 'normal') effects.push(el.localName);
    }
    return {rgb, svg, threshold: size >= 24 || size >= 18.6667 && weight >= 700 ? 3 : 4.5, unsafeInk, effects};
  });
  if (details.unsafeInk || details.effects.length) return {status: 'unresolved', reason: 'non-opaque-or-composited-ink', details};
  const property = details.svg ? 'fill-opacity' : '-webkit-text-fill-color';
  const snapshot = () => locator.screenshot({timeout:5000, scale:'css', caret:'hide'});
  const first = await snapshot();
  if (!first.equals(await snapshot())) return {status: 'unresolved', reason: 'unstable-original-raster'};
  const saved = await locator.evaluate((node, prop) => {
    const original = [node.style.getPropertyValue(prop), node.style.getPropertyPriority(prop)];
    node.style.setProperty(prop, prop === 'fill-opacity' ? '0' : 'transparent', 'important');
    return original;
  }, property);
  let hidden;
  try {
    hidden = await snapshot();
    if (!hidden.equals(await snapshot())) return {status: 'unresolved', reason: 'unstable-background-raster'};
  } finally {
    await locator.evaluate((node, [prop, value, priority]) => {
      if (value) node.style.setProperty(prop, value, priority);
      else node.style.removeProperty(prop);
    }, [property, ...saved]);
  }
  if (!first.equals(await snapshot())) return {status: 'unresolved', reason: 'restored-raster-changed'};
  return page.evaluate(async ({ink, first, hidden, threshold}) => {
    async function pixels(encoded) {
      const raw = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
      const image = await createImageBitmap(new Blob([raw], {type:'image/png'}));
      const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d');
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, image.width, image.height).data;
    }
    const before = await pixels(first), bg = await pixels(hidden);
    if (before.length !== bg.length) return {status:'unresolved', reason:'raster-size-changed'};
    const lum = rgb => rgb.map(c => c / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
      .reduce((sum, c, i) => sum + c * [.2126,.7152,.0722][i], 0);
    let count = 0, low = Infinity, high = 0;
    let worstBackground;
    for (let i = 0; i < bg.length; i += 4) {
      if (before[i] === bg[i] && before[i+1] === bg[i+1] && before[i+2] === bg[i+2]) continue;
      if (bg[i+3] !== 255) return {status:'unresolved', reason:'non-opaque-backdrop'};
      const color = [bg[i],bg[i+1],bg[i+2]], l = lum(color), f = lum(ink);
      const ratio = (Math.max(f,l) + .05) / (Math.min(f,l) + .05);
      if (ratio < low) {low = ratio; worstBackground = color;}
      high = Math.max(high,ratio);
      count++;
    }
    if (!count) return {status:'unresolved', reason:'no-isolated-glyph-pixels'};
    return {status: low >= threshold ? 'pass' : 'fail', threshold, ink, worstBackground,
      minRatio: +low.toFixed(3), maxRatio: +high.toFixed(3), glyphPixels: count};
  }, {ink:details.rgb, threshold:details.threshold, first:first.toString('base64'), hidden:hidden.toString('base64')});
}

async function main() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({executablePath:process.env.V6_UI_BROWSER || '/usr/bin/chromium', args:['--no-sandbox','--disable-dev-shm-usage']});
    const origin = 'http://127.0.0.1:' + server.address().port;
    const samples = [], closingStockAliases = [];
    for (const width of [390,1366]) {
      const context = await browser.newContext({viewport:{width,height:900}, serviceWorkers:'block'});
      await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      await context.addInitScript(() => {localStorage.setItem('qd_device','fayo-synthetic-session');localStorage.setItem('qd_role','edit');});
      const page = await context.newPage();
      await page.goto(origin + (width === 390 ? '/m' : '/'));
      await page.locator('.fy-main h2').first().waitFor();
      const research = page.locator('.fy-home-research').first();
      if (!await research.evaluate(el => el.open)) await research.locator(':scope>summary').click();
      if (width === 390) {
        const stockList = page.locator('details.fy-reference-home-details').filter({has:page.locator('.fy-terminal-mobile-stock')}).first();
        if (!await stockList.evaluate(el => el.open)) await stockList.locator(':scope>summary').click();
      }
      await page.evaluate(() => document.fonts.ready);
      const probes = {
        score: '.fy-reference-signal-ring>strong', scoreLabel: '.fy-reference-signal-ring>small',
        stockBasis: '.fy-terminal-mobile-stock .fy-reference-review-basis>small', chartTicks: '.fy-index-chart-body svg text'
      };
      for (const [key, selector] of Object.entries(probes)) {
        if(key==='chartTicks'){
          await page.getByRole('button',{name:'指数行情 · 分时/日K →'}).click();
          await page.locator('[data-index-mode=daily]').click();
          await page.locator(selector).first().waitFor();
          assert.equal(await page.locator(selector+':visible').count(),2);
        }
        const nodes = page.locator(selector+':visible');
        const n = await nodes.count();
        if (!n) {samples.push({width,key,status:'absent-in-layout'});continue;}
        for (let i=0; i<n; i++) {
          const retries=[];
          let measurement=await measure(page,nodes.nth(i));
          while (retries.length<2 && /unstable|raster-changed/.test(measurement.reason||'')) {
            retries.push(measurement.reason);
            measurement=await measure(page,nodes.nth(i));
          }
          samples.push({width,key,i,retries,...measurement});
        }
      }
      await page.goto(origin + (width === 390 ? '/m' : '/') + '#/pulse/review');
      const price = page.locator('.fy-close-stocks .fy-button.quiet b.fy-positive').first();
      await price.waitFor({state:'visible'});
      const aliasColors = await price.evaluate(el => {
        const saved = el.className, rows = [];
        const swatch=document.createElement('span');el.closest('button').append(swatch);
        const resolved=name=>{swatch.style.color='var('+name+')';return getComputedStyle(swatch).color;};
        const semanticUp=resolved('--sf-up'),semanticDown=resolved('--sf-down');swatch.remove();
        const scopedRules = [...document.styleSheets].flatMap(sheet=>[...sheet.cssRules])
          .filter(rule=>rule.selectorText?.includes('.fy-close-stocks .fy-button.quiet') && rule.style.color);
        try {
          for (const alias of ['fy-positive','fy-up','fy-negative','fy-down']) {
            el.className = alias;
            const ink = getComputedStyle(el).color;
            const paper = getComputedStyle(el.closest('button')).backgroundColor;
            const scopedMatch=scopedRules.some(rule=>el.matches(rule.selectorText));
            el.classList.add('fy-role-badge');
            rows.push({alias,ink,paper,semanticUp,semanticDown,scopedMatch,excludedBadge:!scopedRules.some(rule=>el.matches(rule.selectorText))});
          }
        } finally {el.className = saved;}
        return rows;
      });
      for (const [index,row] of aliasColors.entries()) {
        assert.equal(row.ink,index<2?row.semanticUp:row.semanticDown);
        const rgb=value=>value.match(/\d+/g).slice(0,3).map(Number),lum=value=>rgb(value).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
        const ink=lum(row.ink),paper=lum(row.paper);assert.ok((Math.max(ink,paper)+.05)/(Math.min(ink,paper)+.05)>=4.5,'semantic aliases stay readable on their actual surface');
        assert.ok(row.scopedMatch && row.excludedBadge);
      }
      closingStockAliases.push({width,scope:'same rendered quiet control, equivalent class variants',aliasColors});
      await context.close();
    }
    console.log(JSON.stringify({browser: browser.version(),scope:'isolated synthetic browser rendered glyphs',samples,closingStockAliases},null,2));
    assert.ok(samples.some(r => r.key === 'chartTicks' && r.glyphPixels), 'SVG text must be painted and measured');
    assert.ok(samples.some(r => r.key === 'stockBasis' && r.glyphPixels), 'stock text must be painted and measured');
    assert.ok(samples.some(r => r.key === 'score' && r.glyphPixels), 'ring must be painted and measured');
    assert.equal(samples.filter(r=>r.status==='fail').length,0,'Measured text contrast failures');
    assert.equal(samples.filter(r=>r.status==='unresolved').length,0,'Every rendered text probe must have a stable contrast measurement');
  } finally {await browser?.close();await new Promise(resolve=>server.close(resolve));}
}
main().catch(error => {console.error(error);process.exitCode=1;});
