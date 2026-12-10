'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
const repo=path.resolve(__dirname,'../..'),out=process.env.FAYO_WORKBENCH_QA_DIR||(process.env.V6_UI_QA_DIR?path.join(process.env.V6_UI_QA_DIR,'design-workbench'):'/tmp/fayo-workbench-qa');
(async()=>{
 fs.mkdirSync(out,{recursive:true});const child=spawn(process.execPath,[path.join(__dirname,'serve-fayo-design-preview.cjs')],{cwd:repo,env:{...process.env,PORT:'0'},stdio:['ignore','pipe','pipe']});let logs='',browser;
 const port=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('preview startup '+logs)),10000);child.stdout.on('data',b=>{logs+=b;const match=logs.match(/listening on (\d+)/);if(match){clearTimeout(timeout);resolve(Number(match[1]));}});child.stderr.on('data',b=>logs+=b);child.once('exit',code=>reject(Error('preview exit '+code+' '+logs)));});
 const base='http://127.0.0.1:'+port,report={views:[],interactions:[],fixtureOnly:true,realDataConnected:false};
 try{
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
  for(const direction of ['a','b','c'])for(const [device,width,height] of [['desktop',1440,1000],['mobile',390,844]])for(const theme of ['light','dark']){
   const context=await browser.newContext({viewport:{width,height},isMobile:device==='mobile',hasTouch:device==='mobile',reducedMotion:'reduce'}),page=await context.newPage(),errors=[],external=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(new URL(r.url()).origin!==base)external.push(r.url())});
   await page.goto(base+`/?direction=${direction}&theme=${theme}`);await page.locator('.work-card').nth(7).waitFor();
   assert.equal(await page.locator('.work-card').count(),8);assert.equal(await page.locator('.chart-stage svg').count(),0,'no fabricated chart');
   const geometry=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(geometry.scroll<=width+1,JSON.stringify(geometry));
   assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
   const image=`${direction}-${device}-${theme}.png`;await page.screenshot({path:path.join(out,image),fullPage:true});report.views.push({direction,device,theme,width,height,geometry,image});await context.close();
  }
  const c=await browser.newContext({viewport:{width:1440,height:1000}}),p=await c.newPage();p.on('dialog',d=>d.dismiss());
  await p.goto(base+'/?direction=b&theme=light');await p.locator('.work-card').nth(7).waitFor();
  await p.getByRole('button',{name:'切换深色',exact:true}).click();assert.ok((await p.locator('.direction-tabs a').first().getAttribute('href')).includes('theme=dark'),'direction change preserves theme');await p.getByRole('button',{name:'切换浅色',exact:true}).click();
  await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  const original=await p.evaluate(()=>window.fayoPreviewState.layout);
  await p.getByRole('button',{name:'编辑布局',exact:true}).click();
  await p.locator('[data-card-id=chart] .card-body summary').click();
  await p.getByRole('button',{name:'专业行情图 · 重建卡片',exact:true}).click();assert.equal(await p.locator('[data-card-id=chart] .card-body details').evaluate(e=>e.open),false,'independent rebuild resets only that card');
  await p.getByRole('button',{name:'市场脉搏 · 下移',exact:true}).click();assert.equal((await p.evaluate(()=>window.fayoPreviewState.layout.cards))[1].id,'market');
  await p.getByLabel('市场脉搏尺寸',{exact:true}).selectOption('12:2');assert.equal(await p.locator('[data-card-id=market]').getAttribute('data-w'),'12');
  await p.getByRole('button',{name:'主动通知 · 移除',exact:true}).click();assert.equal(await p.locator('[data-card-id=delivery]').count(),0);assert.equal(await p.getByRole('button',{name:'风险哨兵 · 移除'}).count(),0);
  await p.getByRole('button',{name:'运行观察 · 替换',exact:true}).click();await p.locator('.catalog-row').filter({hasText:'主动通知'}).getByRole('button',{name:'替换为此卡片',exact:true}).click();assert.equal(await p.locator('[data-card-id=health]').count(),0);assert.equal(await p.locator('[data-card-id=delivery]').count(),1);
  await p.getByRole('button',{name:'＋ 卡片库',exact:true}).click();await p.locator('.catalog-row').filter({hasText:'运行观察'}).getByRole('button',{name:'添加卡片',exact:true}).click();assert.equal(await p.locator('[data-card-id=health]').count(),1);
  // Real pointer gestures, not injected model mutations.
  await p.getByLabel('市场脉搏尺寸',{exact:true}).selectOption('6:1');
  const handle=p.getByRole('button',{name:'市场脉搏 · 拖动排序',exact:true});await handle.scrollIntoViewIfNeeded();const hb=await handle.boundingBox(),target=await p.locator('[data-card-id=resonance] .card-foot').boundingBox();
  await p.mouse.move(hb.x+hb.width/2,hb.y+hb.height/2);await p.mouse.down();await p.mouse.move(target.x+40,target.y+15,{steps:12});await p.mouse.up();
  assert.equal((await p.evaluate(()=>window.fayoPreviewState.layout.cards))[0].id,'market','pointer reordered market before resonance');
  const resize=p.getByRole('button',{name:'市场脉搏 · 拖动调尺寸',exact:true});await resize.scrollIntoViewIfNeeded();const rb=await resize.boundingBox();await p.mouse.move(rb.x+20,rb.y+20);await p.mouse.down();await p.mouse.move(rb.x-400,rb.y-60,{steps:10});await p.mouse.up();assert.ok(Number(await p.locator('[data-card-id=market]').getAttribute('data-w'))<12,'pointer resize applies');
  await p.getByLabel('证券代码',{exact:true}).fill('600000');await p.getByLabel('起始交易日',{exact:true}).fill('2026-11-01');await p.getByLabel('结束交易日',{exact:true}).fill('2026-11-30');await p.getByRole('button',{name:'联动查看',exact:true}).click();assert.equal(await p.locator('[data-security="XSHG:600000"]').count(),8,'all cards share full security identity');
  await p.getByRole('button',{name:'查看逐股追溯',exact:true}).click();assert.equal(await p.locator('.journey .line-row').count(),4);await p.getByRole('button',{name:'关闭详情',exact:true}).click();
  const saved=await p.evaluate(()=>window.fayoPreviewState.layout);await p.getByRole('button',{name:'保存布局',exact:true}).click();await p.reload();await p.locator('.work-card').nth(7).waitFor();assert.deepEqual(await p.evaluate(()=>window.fayoPreviewState.layout),saved);assert.equal(await p.locator('[data-security="XSHG:600000"]').count(),0,'selection/quote data not persisted');
  const stored=await p.evaluate(()=>Object.entries(localStorage));assert.equal(stored.length,1);assert.ok(!stored[0][1].includes('600000'));
  await p.getByRole('button',{name:'恢复默认',exact:true}).click();await p.getByRole('button',{name:'确认恢复',exact:true}).click();assert.deepEqual(await p.evaluate(()=>window.fayoPreviewState.layout),original);await p.getByRole('button',{name:'保存布局',exact:true}).click();
  await p.getByRole('button',{name:'编辑布局',exact:true}).click();await p.getByRole('button',{name:'风险哨兵 · 拖动排序',exact:true}).focus();await p.keyboard.press('Escape');
  await p.screenshot({path:path.join(out,'editor-desktop.png'),fullPage:true});
  report.interactions=['keyboard reorder','pointer reorder','pointer resize','size menu','required risk retained','remove/add/replace','independent regenerate','security/range shared across eight cards','explicit local save/reload','restore default with confirmation','no quote or identity persisted'];
  await c.close();
  // Browser storage denial must leave the workbench usable.
  const denied=await browser.newContext({viewport:{width:390,height:844}});await denied.addInitScript(()=>{Storage.prototype.setItem=function(){throw Error('storage denied')};});const dp=await denied.newPage();await dp.goto(base+'/?direction=b&theme=dark');await dp.locator('.work-card').nth(7).waitFor();await dp.getByRole('button',{name:'编辑布局',exact:true}).click();await dp.getByRole('button',{name:'市场脉搏 · 下移',exact:true}).click();await dp.getByRole('button',{name:'保存布局',exact:true}).click();await dp.getByText('浏览器未允许保存，当前布局仍可使用。',{exact:true}).waitFor();assert.equal(await dp.locator('.work-card').count(),8);
  const touch=await denied.newCDPSession(dp),rh=dp.getByRole('button',{name:'市场脉搏 · 拖动调尺寸',exact:true});await rh.scrollIntoViewIfNeeded();const tr=await rh.boundingBox(),tx=tr.x+tr.width/2,ty=tr.y+tr.height/2;
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:tx,y:ty}]});await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:tx+30,y:ty+75}]});await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.equal((await dp.evaluate(()=>window.fayoPreviewState.layout.cards.find(c=>c.id==='market'))).h,2,'touch resize changes saved desktop dimensions');
  await dp.getByRole('button',{name:'完成布局',exact:true}).click();
  await dp.locator('.selection-controls summary').click();await dp.getByLabel('证券代码',{exact:true}).fill('000001');await dp.setViewportSize({width:390,height:500});await dp.getByLabel('证券代码',{exact:true}).focus();await dp.getByLabel('证券代码',{exact:true}).scrollIntoViewIfNeeded();const input=await dp.getByLabel('证券代码',{exact:true}).boundingBox(),dock=await dp.locator('.mobile-nav').boundingBox();assert.ok(input.y+input.height<dock.y,'reduced viewport input above dock');
  await dp.setViewportSize({width:390,height:844});await dp.evaluate(()=>document.documentElement.style.fontSize='200%');assert.ok(await dp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'text enlargement keeps page width');
  await denied.close();report.interactions.push('denied storage remains usable','touch pointer resize','reduced viewport keyboard-space simulation','text enlargement width');
  const blocked=await browser.newContext();await blocked.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw Error('disabled storage getter')}}));const bp=await blocked.newPage(),bootErrors=[];bp.on('pageerror',e=>bootErrors.push(e.message));await bp.goto(base+'/?direction=b&theme=light');await bp.locator('.work-card').nth(7).waitFor();assert.deepEqual(bootErrors,[]);await blocked.close();report.interactions.push('blocked localStorage getter boots safely');
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({pass:true,views:report.views.length,interactions:report.interactions.length,out}));
 }finally{await browser?.close();child.kill('SIGTERM');}
})().catch(e=>{console.error(e);process.exitCode=1});
