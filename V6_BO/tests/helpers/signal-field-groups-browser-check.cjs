'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {createFixture}=require('./v6-studio-fixture');

// Actual original publication, journal, authenticated HTTP and native homepage.
// The explicit synthetic input stays inside createFixture's network denial.
async function checkSignalFieldGroups({browser,output,artifactHtml}={}){
 const root=path.resolve(__dirname,'../..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'signal-field-groups-'));
 const now=Date.parse('2026-12-02T10:20:00+08:00'),clock=path.join(temp,'clock');fs.writeFileSync(clock,String(now));
 const quotes=Array.from({length:100},(_,i)=>({code:String(600000+i),name:'合成分组验证'+i,sector:'合成行业'+String(i).padStart(2,'0'),price:10.4,pct:4,speed:2,amount:3e8,turnover:4,floatCap:1e10,volume:300000,quoteAt:now-100,receivedAt:now-20,quoteSource:'eastmoney',quoteMode:'live',canNotify:true,canTrade:true}));
 const source=fs.readFileSync(path.join(root,'server.js'),'utf8'),anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 const seed='setImmediate(()=>{const quotes='+JSON.stringify(quotes)+';S.candidatePool=quotes.map(q=>({...q,conditionEvidence:[{id:"fixture-pct",value:q.pct,threshold:2,operator:">=",updatedAt:q.quoteAt,source:q.quoteSource}]}));if(!setAllStocks(quotes))throw Error("fixture publication failed");observeOpportunityRadar(Date.now(),quotes);});';
 const result={completed:false,scope:'synthetic original publication and HTTP; native 24-group map pagination, not production or physical-device evidence',artifact:!!artifactHtml,cases:[],errors:[],externalRequests:[],mutationRequests:[]};
 let f;
 try{
  assert.equal(source.split(anchor).length,2);f=await createFixture({count:100,clockFile:clock,serverSource:source.replace(anchor,anchor+seed)});
  const raw=await f.request('/api/state');assert.equal(raw.status,200);const radar=raw.body.opportunityRadar;
  assert.equal(radar.items.length,100);assert.equal(new Set(radar.items.map(r=>r.sector)).size,100);
  const expected=radar.items.map(r=>r.sector+' · 1 只').sort(),identities=radar.items.map(r=>[r.code,r.rootSignalId,r.firstPrice,r.firstQuoteAt,r.firstSource]).sort();
  const anonymous=await f.request('/api/state','GET',null,'');assert.equal(anonymous.body?.opportunityRadar,undefined);
  const viewer=(await f.request('/api/state','GET',null,f.viewerToken)).body;assert.equal(viewer.opportunityRadar.items.length,100);assert.equal(viewer.opportunityRadar.studyPreferences,undefined);
  const origin='http://127.0.0.1:'+f.port;
  for(const [width,colorScheme,role]of [[1366,'light','edit'],[390,'light','edit'],[1366,'dark','view'],[390,'dark','view']]){
   const context=await browser.newContext({viewport:{width,height:900},colorScheme,serviceWorkers:'block'});
   try{
    await context.route('**/*',r=>{
     const u=new URL(r.request().url());
     if(u.origin!==origin){result.externalRequests.push(u.origin);return r.abort();}
     if(artifactHtml&&r.request().isNavigationRequest()&&['/','/m'].includes(u.pathname))return r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:artifactHtml});
     return r.continue();
    });
    await context.addInitScript(({token,role,now})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role',role);const OriginalDate=Date;globalThis.Date=class extends OriginalDate{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};},{token:role==='edit'?f.token:f.viewerToken,role,now});
    const page=await context.newPage();page.setDefaultTimeout(12000);page.on('pageerror',e=>result.errors.push(e.message));
    page.on('request',r=>{if(!['GET','HEAD'].includes(r.method()))result.mutationRequests.push({method:r.method(),path:new URL(r.url()).pathname});});
    let states=0,stream=false;page.on('response',r=>{if(new URL(r.url()).pathname==='/api/stream'&&r.status()===200)stream=true;});
    const ready=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/state'&&r.status()===200&&++states>=2&&stream);
    await page.goto(origin+(artifactHtml?(width===390?'/m':'/'):'/nova/index.html'));await(await ready).finished();
    const parent=page.locator('.fy-radar-preview');if(!await parent.evaluate(n=>n.open))await parent.locator(':scope > summary').click();
    const disclosure=page.locator('.fy-signal-field-disclosure');await disclosure.locator(':scope > summary').click();
    const field=page.locator('[data-signal-field]');await field.getByText(/可读唯一证券 100 只 \/ 100 组/).waitFor();
    assert.equal(await field.locator('[data-field-view="list"]').getAttribute('aria-pressed'),width===390?'true':'false');
    await field.locator('[data-field-view="list"]').click();
    await field.getByRole('button',{name:'合成行业24 · 1 只',exact:true}).click();
    await field.locator('[data-field-view="map"]').click();
    const selectedAtBoundary=await field.locator('.fy-signal-tile[aria-pressed="true"]').count();
    result.boundary={width,role,requestedGroup:'合成行业24',mapTiles:await field.locator('.fy-signal-tile').count(),selectedTiles:selectedAtBoundary};
    assert.equal(selectedAtBoundary,1,'selected 25th group remains reachable when returning from the complete list to the map');
    assert.equal(await field.locator('.fy-signal-tile[aria-pressed="true"]').getAttribute('aria-label'),'合成行业24 · 1 只');
    const labels=await field.locator('.fy-signal-tile').evaluateAll(nodes=>nodes.map(n=>{
     const title=n.querySelector('span'),rect=title.getBoundingClientRect(),tile=n.getBoundingClientRect();
     return {name:title.textContent,height:rect.height,lineHeight:parseFloat(getComputedStyle(title).lineHeight),inside:rect.top>=tile.top&&rect.bottom<=tile.bottom};
    }));
    result.labelGeometry={width,role,labels};
    assert.ok(labels.every(n=>n.height>=n.lineHeight-1&&n.inside),'each map group keeps a readable title line within its tile');
    await field.locator('[data-field-view="list"]').click();
    await field.getByRole('button',{name:'合成行业00 · 1 只',exact:true}).click();
    await field.locator('[data-field-view="map"]').click();
    const pages=field.getByRole('navigation',{name:'地图分组分页',exact:true}),prev=pages.getByRole('button',{name:'上一页',exact:true}),next=pages.getByRole('button',{name:'下一页',exact:true});
    const collected=[],pageCounts=[];let index=0;
    for(;;){
     const names=await field.locator('.fy-signal-tile').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')));
     assert.ok(names.length>0&&names.length<=24,'map keeps the original 24-group render bound');
     collected.push(...names);pageCounts.push(names.length);
     assert.match(await pages.innerText(),new RegExp('分组 '+(index*24+1)+'–'+Math.min((index+1)*24,100)+' / 100'));
     assert.equal(await prev.isDisabled(),index===0);assert.equal(await next.isDisabled(),collected.length===100);
     if(await next.isDisabled())break;
     if(index===0){await next.focus();await page.keyboard.press('Enter');assert.equal(await next.evaluate(n=>n===document.activeElement),true,'original readout retains keyboard focus while changing page');}
     else await next.click();
     index++;assert.ok(index<5,'bounded navigation reaches the final page without cycling');
    }
    assert.deepEqual(pageCounts,[24,24,24,24,4]);assert.equal(new Set(collected).size,100);assert.deepEqual([...collected].sort(),expected);
    const targetSize=await prev.boundingBox();assert.ok(targetSize.width>=44&&targetSize.height>=44,'paging keeps the original accessible button size');
    await prev.click();assert.match(await pages.innerText(),/分组 73–96 \/ 100/);
    await field.locator('[data-field-view="list"]').click();assert.equal(await pages.isVisible(),false);
    const names=await field.locator('.fy-signal-group').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')));assert.deepEqual(names.sort(),expected);
    await field.getByRole('button',{name:'合成行业99 · 1 只',exact:true}).click();
    await field.locator('[data-field-view="map"]').click();assert.match(await pages.innerText(),/分组 97–100 \/ 100/);
    assert.equal(await field.locator('.fy-signal-tile[aria-pressed="true"]').getAttribute('aria-label'),'合成行业99 · 1 只');
    assert.match(await field.locator('.fy-signal-inspector').innerText(),/600099/);
    assert.match(await field.locator('.fy-signal-caption').innerText(),/本页.*不代表全量占比/);
    // An unchanged original cloud read must preserve the selected group and page.
    const refresh=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/state'&&r.status()===200);
    await page.getByRole('button',{name:'刷新云端数据',exact:true}).click();await(await refresh).finished();
    assert.match(await pages.innerText(),/分组 97–100 \/ 100/);
    assert.equal(await field.locator('.fy-signal-tile[aria-pressed="true"]').getAttribute('aria-label'),'合成行业99 · 1 只');
    await field.getByLabel('信号场分组',{exact:true}).selectOption('stage');assert.equal(await pages.isVisible(),false);
    assert.ok(await field.locator('.fy-signal-tile').count()<=5);
    await field.getByLabel('信号场分组',{exact:true}).selectOption('sector');assert.match(await pages.innerText(),/分组 1–24 \/ 100/);
    const history=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/opportunity-radar/receiver'&&new URL(r.url()).searchParams.get('day')==='2026-12-02');
    await parent.getByLabel('雷达历史日期',{exact:true}).fill('2026-12-02');await parent.getByRole('button',{name:'查询历史机会',exact:true}).click();
    const original=(await(await history).json()).result;assert.equal(original.day,'2026-12-02');assert.equal(original.items.length,100);
    await field.getByText(/原交易日 2026-12-02 · 历史归档/).waitFor();await next.click();assert.match(await pages.innerText(),/分组 25–48 \/ 100/);
    await parent.getByRole('button',{name:'返回当日机会',exact:true}).click();await field.getByText(/原交易日 2026-12-02 · 本期归档/).waitFor();
    assert.match(await pages.innerText(),/分组 25–48 \/ 100/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'original map controls do not overflow');
    if(output){fs.mkdirSync(output,{recursive:true});await field.screenshot({path:path.join(output,'signal-field-groups-'+width+'-'+role+'.png'),animations:'disabled'});}
    result.cases.push({width,colorScheme,role,nativeHTTPRows:100,uniqueGroups:100,pageCounts,completeMapEqualsList:true,selectedListGroupLocated:true,visibleGroupTitles:true,keyboardFocusRetained:true,sameSourceRefreshRetained:true,dimensionReset:true,historicalScopePreserved:true,pagingTarget:targetSize,noHorizontalOverflow:true});
   }finally{await context.close();}
  }
  const after=(await f.request('/api/state')).body.opportunityRadar;
  assert.deepEqual(after.items.map(r=>[r.code,r.rootSignalId,r.firstPrice,r.firstQuoteAt,r.firstSource]).sort(),identities,'UI reads cannot change source or archive identities');
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.externalRequests,[]);assert.deepEqual(result.mutationRequests,[]);
  result.completed=true;return result;
 }catch(error){result.failure=error.message;throw error;}
 finally{if(output){fs.mkdirSync(output,{recursive:true});fs.writeFileSync(path.join(output,'signal-field-groups-browser.json'),JSON.stringify(result,null,2)+'\n');}if(f)await f.close();fs.rmSync(temp,{recursive:true,force:true});}
}
module.exports={checkSignalFieldGroups};
