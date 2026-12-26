'use strict';
// Native entry points + isolated real server. No production requests/messages.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const inventory=require('../../docs/validation/fayo-ux-depth-20261202/ROUTE_INVENTORY.json');
const out=process.env.FAYO_STATION_QA_DIR||(process.env.V6_UI_QA_DIR?path.join(process.env.V6_UI_QA_DIR,'station-cards'):fs.mkdtempSync(path.join(os.tmpdir(),'fayo-station-')));
const allRoutes=[...new Set([...inventory.canonicalWorkspaces.map(r=>r[2]+'/'+r[3]),...Object.values(inventory.secondaryWorkspaces).flat().map(r=>r[1]+'/'+r[2])])];
const routes=process.env.FAYO_STATION_ROUTES?process.env.FAYO_STATION_ROUTES.split(','):allRoutes;
(async()=>{
 let fixture,browser,activePage,attempted;const errors=[],report={scope:'isolated real HTTP/native routes; not production, physical devices or whole business certification',routes:[],checks:[]};
 try{
  fs.mkdirSync(out,{recursive:true});fixture=await createFixture({count:0});const origin='http://127.0.0.1:'+fixture.port;
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  for(const width of [390,1440])for(const theme of ['light','dark']){
   const context=await browser.newContext({viewport:{width,height:900},colorScheme:theme,serviceWorkers:'block'});
   await context.addInitScript(({token,theme})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');localStorage.setItem('fayo-ui-theme-v2',theme);},{token:fixture.token,theme});
   const page=await context.newPage();activePage=page;page.on('pageerror',e=>errors.push({width,theme,error:e.message,route:page.url().split('#')[1]}));
   await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
   await page.goto(origin+'/nova/index.html');await page.locator('.fy-main').waitFor();
   const searchLabel=page.getByRole('button',{name:'搜索股票与功能',exact:true}).locator('span');
   const search=page.getByRole('button',{name:'搜索股票与功能',exact:true});
   await search.waitFor();
   if(width<=430){
    assert.ok(await searchLabel.isVisible()&&(await searchLabel.boundingBox()).height<=14,'mobile search label stays visible on one line');
    assert.ok(await search.locator('svg').first().isVisible(),'compact search icon is visible with its original accessible name');
   }else assert.ok((await searchLabel.boundingBox()).height<=13,'explicit search label stays on one line');
   for(const route of routes){
    attempted={width,theme,route};
    await page.evaluate(route=>location.hash='#/'+route,route);
    await page.waitForFunction(route=>document.querySelector('.fy-main')?.dataset.fyCurrentRoute===route,route);
    await page.locator('.fy-main [data-pending-route]').waitFor({state:'detached'});
    await page.locator('.fy-main .fy-station-card').first().waitFor();
    const reading=await page.locator('.fy-main').evaluate(root=>{
     const all=[];const walk=node=>{for(const e of node.children||[]){all.push(e);if(e.shadowRoot)walk(e.shadowRoot);walk(e);}};walk(root);
     const cards=all.filter(e=>e.hasAttribute('data-fy-card-contract'));
     const candidates=all.filter(e=>e.matches('.fy-panel,.fy-card,.fy-section,.fy-metric,.fy-empty,.panel,.metric,.plan-card'));
     return {cards:cards.length,unmigrated:candidates.filter(e=>!e.hasAttribute('data-fy-card-contract')).map(e=>e.className),ids:cards.map(e=>e.dataset.fyCardId),kinds:[...new Set(cards.map(e=>e.dataset.fyCardKind))],shadow:all.filter(e=>e.shadowRoot).length,
      buttons:all.filter(e=>e.localName==='button').length,links:all.filter(e=>e.localName==='a').length,
      dangerousLinks:all.filter(e=>e.localName==='a'&&/^javascript:/i.test(e.getAttribute('href')||'')).map(e=>e.getAttribute('href')),
      overflow:document.documentElement.scrollWidth>innerWidth+1};
    });
    assert.deepEqual(reading.unmigrated,[],route+' all original panels migrated');
    assert.equal(new Set(reading.ids).size,reading.ids.length,route+' identities are distinct across shadow scopes');
    assert.deepEqual(reading.dangerousLinks,[],route+' has no executable link');
    assert.equal(reading.overflow,false,route+' document fits '+width);
    report.routes.push({width,theme,route,...reading});
   }
   await page.evaluate(()=>location.hash='#/lab/shortline-setup');await page.locator('.sheet-body .fy-station-card').first().waitFor();
   const colors=await page.locator('.sheet-body .fy-station-card').first().evaluate(e=>({paper:getComputedStyle(e).backgroundColor,ink:getComputedStyle(e).color}));
   report.checks.push({width,theme,shadowColors:colors});
   await page.evaluate(()=>location.hash='#/lab/shortline-overview');await page.locator('.sheet-body .record-head small').first().waitFor();
   // Mounted shadow content can precede its separate CSS fetches. Measure
   // the original colors once all three actual stylesheets have loaded.
   await page.waitForFunction(()=>{
    const root=document.querySelector('.fy-shortline-sheet')?.shadowRoot;
    if(!root?.querySelector('.record-head small'))return false;
    const sheets=[...root.querySelectorAll('link[rel=stylesheet]')];
    return sheets.length===3&&sheets.every(link=>link.sheet!==null);
   });
   const contrast=await page.locator('.sheet-body .record-head small').first().evaluate(e=>{
    const rgb=s=>s.match(/[\d.]+/g).map(Number),fg=rgb(getComputedStyle(e).color);let n=e,bg;
    while(n){const c=rgb(getComputedStyle(n).backgroundColor);if(c.length===3||c[3]===1){bg=c;break;}n=n.parentElement;}
    if(!bg)throw Error('Unresolved native panel background');
    const lum=c=>c.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0),a=lum(fg),b=lum(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
   });assert.ok(contrast>=4.5,'shadow record caption contrast '+contrast);report.checks.push({width,theme,nativeRecordCaptionContrast:contrast});
   await page.screenshot({path:path.join(out,`native-overview-${width}-${theme}.png`),fullPage:true});
   if(width===390&&theme==='dark')await page.screenshot({path:path.join(out,'native-shadow-390-dark.png'),fullPage:true});
   await context.close();
  }
  // Actual DOM identity/focus/disclosure across old keyed refresh + form state.
  const page=await browser.newPage();await page.route(origin+'/__station_harness',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><body><p>合成隔离验收，非生产行情</p><main id="test"></main></body></html>'}));await page.goto(origin+'/__station_harness');
  const stability=await page.evaluate(async()=>{
   const {h,updateReadout}=await import('/nova/ui.js'),{attachStationCards}=await import('/nova/station-cards.mjs');
   const root=document.getElementById('test'),controller=new AbortController();let clicked=0;
   const input=h('input',{'aria-label':'保留原草稿'}),details=h('details',{open:true},h('summary',{},'原展开'),h('p',{},'原依据'));
   const button=h('button',{type:'button',onClick:()=>clicked++},'原业务操作');const card=h('section',{class:'fy-panel'},input,details,button);root.append(card);
   const adapt=attachStationCards(root,{route:'lab/records',signal:controller.signal});const identity=card.dataset.fyCardId;input.value='尚未提交';input.focus();button.click();
   card.className='fy-panel fy-risk-summary';await new Promise(r=>setTimeout(r,0));
   const preserved=input.value==='尚未提交'&&document.activeElement===input&&details.open&&clicked===1&&card.dataset.fyCardId===identity&&card.dataset.fyCardKind==='risk';
   const keyed=h('div'),render=text=>h('article',{class:'fy-stock-card','data-code':'600000'},h('h3',{},text));root.append(keyed);updateReadout(keyed,render('旧读出'));await new Promise(r=>setTimeout(r,0));const node=keyed.firstChild,id=node.dataset.fyCardId;updateReadout(keyed,render('新读出'));await new Promise(r=>setTimeout(r,0));
   const retained=keyed.firstChild===node&&node.dataset.fyCardId===id&&node.textContent==='新读出';controller.abort();const after=h('section',{class:'fy-panel'});root.append(after);await new Promise(r=>setTimeout(r,0));return {preserved,retained,aborted:!after.hasAttribute('data-fy-card-contract'),inspected:adapt.inspect().length};
  });assert.equal(stability.preserved,true);assert.equal(stability.retained,true);assert.equal(stability.aborted,true);report.checks.push(stability);await page.close();
  const model=await import('../public/nova/shortline/backtest.mjs');
  const bars=model.parseKCsv(fs.readFileSync(path.join(__dirname,'../public/nova/shortline/sample-kline.csv'),'utf8'));
  const data={bars,market:[...new Set(bars.map(b=>b.date))].sort().map(date=>({date,trend:'多头',indexChange:1,availableAt:date+' 15:00'})),catalog:require('../public/nova/shortline/catalog.json'),corrections:[]};
  const target=model.signals(data).find(t=>model.similarCases(data,t).neighbours.length),similar=model.similarCases(data,target),asOf=Date.now();
  const cases=await browser.newPage();await cases.route(origin+'/__similar_harness',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html lang=zh-CN><meta charset=utf-8><body><main id=test></main></body></html>'}));await cases.goto(origin+'/__similar_harness');
  await cases.evaluate(async({similar,symbol,asOf})=>{
   const {similarCaseReadout}=await import('/nova/similar-case-readout.mjs'),controller=new AbortController(),clicks=[],studies=[];
   const ctx={role:'edit',canEdit:true,signal:controller.signal,selectStock:code=>clicks.push(code)};
   const node=similarCaseReadout(similar,{symbol,asOf},ctx,{onResearch:code=>studies.push({code,asOf})});document.getElementById('test').append(node);
   const denied=similarCaseReadout(similar,{symbol,asOf},{role:'view',canEdit:false});denied.id='denied';document.getElementById('test').append(denied);
   window.similarQA={clicks,studies,abort:()=>controller.abort()};
  },{similar,symbol:target.code,asOf});
  const caseCard=cases.locator('.fy-similar-case').first();await caseCard.getByRole('button',{name:/查看当前证券/}).click();
  await caseCard.getByRole('button',{name:'在当前截点研究该股',exact:true}).click();
  assert.deepEqual(await cases.evaluate(()=>similarQA.clicks),[similar.neighbours[0].code]);
  assert.deepEqual(await cases.evaluate(()=>similarQA.studies),[{code:similar.neighbours[0].code,asOf}]);
  assert.equal(await cases.locator('#denied .fy-similar-case').count(),0);assert.match(await cases.locator('#denied').innerText(),/需要研究编辑权限/);assert.ok(!(await cases.locator('#denied').innerText()).includes(target.code));
  const stale=await caseCard.getByRole('button',{name:/查看当前证券/}).elementHandle();await cases.evaluate(()=>similarQA.abort());await stale.evaluate(e=>e.click());
  assert.equal(await cases.evaluate(()=>similarQA.clicks.length),1);assert.equal(await cases.locator('[data-similar-cases]').first().isVisible(),false);
  const mainline=await cases.evaluate(async()=>{
   const {mainlineReadout}=await import('/nova/mainline-readout.mjs');let selected=null;const signal=new AbortController();
   const node=mainlineReadout({time:'09:31:05',items:[{sector:'测试板块',count:0,maxLb:0,lbSum:0,stocks:[{code:'600000',name:'合成证券',lb:0}]}]},{signal:signal.signal,selectStock:code=>selected=code});document.body.append(node);
   const button=node.querySelector('button');button.click();const first=selected;selected=null;signal.abort();button.click();
   return {first,afterAbort:selected,zeros:[...node.querySelectorAll('dd')].map(e=>e.textContent),missingDay:node.textContent.includes('原来源日 未提供'),singleSnapshot:node.textContent.includes('只消费单次聚合')};
  });assert.deepEqual(mainline,{first:'600000',afterAbort:null,zeros:['0','0','0'],missingDay:true,singleSnapshot:true});report.checks.push({mainline});
  await cases.close();
  report.checks.push({originalFiveDimensionalEngine:true,matchingCaseDetail:true,researchCutoffRetained:true,viewerDenied:true,revocation:true});
  // Original research consumer + real private HTTP: follow security only when
  // input is safe, keep the exact cutoff, reject wrong-identity responses.
  const research=await browser.newPage();await research.route(origin+'/__evolution_harness',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html lang=zh-CN><meta charset=utf-8><body><main id=test></main></body></html>'}));await research.goto(origin+'/__evolution_harness');
  const cutoff=Date.now()-2000;
  await research.evaluate(async({token,cutoff})=>{
   const {renderEvolution}=await import('/nova/evolution-view.js');const control=new AbortController();let selection;
   const qa={mismatch:null,select:code=>selection?.({code}),abort:()=>control.abort()};
   const ctx={role:'edit',canEdit:true,stock:'600000',signal:control.signal,viewMemory:{},researchLink:{target:'lab/evolution',code:'600000',cutoff},navigate:()=>{},onStockSelection:fn=>selection=fn,setReadingStock:code=>selection?.({code}),
    api:async(url,opts)=>{const response=await fetch(url,{...opts,headers:{Authorization:'Bearer '+token}}),value=await response.json();if(qa.mismatch&&value.result){value.result={...value.result,[qa.mismatch]:qa.mismatch==='code'?'600003':cutoff+1};qa.mismatch=null;}return value;}};
   window.evolutionQA=qa;document.getElementById('test').append(renderEvolution(ctx));
  },{token:fixture.token,cutoff});
  const evolution=research.locator('.fy-evolution');
  const loaded=code=>research.waitForFunction(code=>{const t=document.querySelector('.fy-evolution output')?.textContent||'';return t.includes('证据时点')&&t.includes(code);},code);
  await loaded('600000');await research.evaluate(()=>evolutionQA.select('600001'));await loaded('600001');
  await evolution.getByText('我的布局与筛选模板',{exact:true}).click();await evolution.getByLabel('新分组名称',{exact:true}).fill('未保存草稿');
  await research.evaluate(()=>evolutionQA.select('600002'));assert.equal(await evolution.getByLabel('研究证券代码',{exact:true}).inputValue(),'600001');
  await evolution.getByRole('button',{name:'切换研究到 600002',exact:true}).click();await loaded('600002');
  assert.equal(await evolution.getByLabel('新分组名称',{exact:true}).inputValue(),'未保存草稿');
  assert.equal(Date.parse(await evolution.getByLabel('历史时点（北京时间）',{exact:true}).inputValue()+'+08:00'),cutoff);
  for(const mismatch of ['code','asOf']){
   await research.evaluate(mismatch=>evolutionQA.mismatch=mismatch,mismatch);await evolution.getByRole('button',{name:'刷新证据',exact:true}).click();
   await research.waitForFunction(()=>document.querySelector('.fy-evolution output')?.textContent.includes('不匹配'));
   assert.equal(await evolution.getByLabel('新分组名称',{exact:true}).inputValue(),'未保存草稿');
  }
  await research.evaluate(()=>evolutionQA.abort());await research.close();
  report.checks.push({originalEvolutionHTTP:true,globalSecurityFollows:true,unsavedInputProtected:true,exactCutoff:true,wrongSecurityRejected:true,wrongCutoffRejected:true});
  assert.equal(report.routes.length,routes.length*4);assert.deepEqual(errors,[]);report.errors=errors;
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({routes:report.routes.length,themes:2,widths:[390,1440],errors,out,checks:report.checks}));
 }catch(error){fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'failure.json'),JSON.stringify({message:error.message,errors,attempted,last:report.routes.at(-1),html:await activePage?.locator('.fy-main').innerHTML().catch(()=>null)},null,2));throw error;}
 finally{await browser?.close();await fixture?.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
