'use strict';
// Original editor pages and worker responses. Only temporary local records are
// used. The retained legacy viewer is a denial check, never a valid second role.
const assert=require('node:assert/strict'),path=require('node:path');
const {createFixture}=require('./v6-studio-fixture');
const {fixture,dates,at}=require('./research-workspace-fixtures');
const {linkedInput}=require('./fayo-replay-boundaries-fixture');
const Workspace=require('../../src/core/research-workspace'),Decision=require('../../src/core/research-workspace-decision');
const Store=require('../../src/core/research-workspace-store'),News=require('../../src/core/news-evidence-journal');
const symbol='600000',date=dates[70],decisionAt=at(70),firstAt=decisionAt+1,lastAt=decisionAt+2;
const local=v=>new Date(v+28800000).toISOString().slice(0,23);

function seed(tmp){
 const root=path.join(tmp,'data','research-workspace'),news=path.join(tmp,'data','news-evidence');
 const result=fixture();
 for(const bar of result.stock.bars)Object.assign(bar,{provider:'tencent',source:'tencent',priceBasis:'unadjusted'});
 const d=Decision.buildWorkspaceDecision(result,{marketLinkageEvidence:linkedInput(70)});
 d.codeVersion=Workspace.codeVersion();
 const first=Store.appendEvent(root,'analysis',d,{now:firstAt,requestId:'research_ui_first_price'});
 const conflict=structuredClone(d);conflict.bars.at(-1).receivedAt=lastAt;
 const last=Store.appendEvent(root,'analysis',conflict,{now:lastAt,requestId:'research_ui_late_price'});
 const article={schemaVersion:1,source:'local-receipt',kind:'original',supersedes:null,eventId:'notice-a',sourceRevisionId:'revision-b',
  url:'https://example.test/notice',title:'隔离原件版本核对',bodyScope:'declared-body',body:'仅为本地测试材料。',
  securities:[symbol],publishedAt:at(69,'14:00'),revisedAt:null,firstObservedEditionRevisedAt:at(70,'15:20'),receivedAt:at(70,'15:22')};
 const proof=News.appendBatch(news,[article],{now:at(70,'15:25')}).results[0];
 return {first,last,newsHash:proof.eventHash,read:()=>JSON.stringify([Store.readEvents(root),News.readJournal(news)])};
}
async function checkResearchCutoff(browser){
 const app=await createFixture({count:1}),origin='http://127.0.0.1:'+app.port;
 const errors=[],external=[],writes=[],checks=[];
 try{
  const source=seed(app.tmp),before=source.read();
  for(const width of [1440,390])for(const role of ['edit','view']){
   const touch=width===390,activate=el=>touch?el.tap():el.click();
   const ctx=await browser.newContext({viewport:{width,height:900},isMobile:touch,hasTouch:touch,timezoneId:'UTC',serviceWorkers:'block'});
   try{
    await ctx.route('**/*',r=>{
     const req=r.request(),url=new URL(req.url());
     if(url.origin!==origin){external.push(url.origin);return r.abort();}
     if(!['GET','HEAD'].includes(req.method())){writes.push(url.pathname);return r.abort();}
     return r.continue();
    });
    await ctx.addInitScript(({token,role})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role',role);},
     {token:role==='edit'?app.token:app.viewerToken,role});
    const page=await ctx.newPage();page.setDefaultTimeout(14000);
    page.on('pageerror',e=>errors.push(e.message));
    const reads=[];
    page.on('response',r=>{const u=new URL(r.url());if(u.pathname.startsWith('/api/research/'))reads.push([u.pathname,u.searchParams.get('mode'),r.status()]);});
    const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'overflow '+width);
    const result=(path,when,mode)=>page.waitForResponse(r=>{
     const url=new URL(r.url());return url.pathname==='/api/research/'+path&&url.searchParams.get('symbol')===symbol&&
      Number(url.searchParams.get('asOf'))===when&&(!mode||url.searchParams.get('mode')===mode);
    }).then(r=>r.json()).then(r=>{assert.equal(r.ok,true);return r.result;});
    await page.goto(origin+'/nova/index.html#/lab/records');
    if(role==='view'){
     for(const name of ['records','evidence']){
      if(name!=='records')await page.goto(origin+'/nova/index.html#/lab/'+name);
      await page.locator('.fy-gate input[name=password]').waitFor();
      assert.doesNotMatch(await page.locator('body').innerText(),/隔离原件版本核对|10\.75|合成验证股票/);
      assert.equal(reads.length,0);await fit();checks.push({width,name,retiredDenied:true});
     }
     continue;
    }
    const read=page.getByRole('button',{name:'读取研究档案',exact:true});
    await read.waitFor();
    const archive=result('workspace',firstAt);
    await page.getByPlaceholder('六位代码，可留空').fill(symbol);
    await page.getByLabel('历史时点 · 北京时间').fill(local(firstAt));
    const view=await archive;
    assert.equal(view.mode,'research-workspace');assert.equal(view.selectedRun.id,source.first.hash);
    await page.locator('[role="status"]').filter({hasText:/已读取.*封存记录/}).first().waitFor();
    await activate(page.locator('[data-record-tab="replay"]'));
    const panel=page.locator('[data-evidence-replay="true"]');
    const replay=async when=>{
     const response=result('evidence-workbench',when,'replay');
     await activate(panel.getByRole('button',{name:'读取联动回放',exact:true}));
     const r=await response;
     assert.equal(r.scope,'historical-readonly');assert.equal(r.symbol,symbol);assert.equal(r.asOf,when);
     assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);
     await panel.getByText(/历史只读 · 截点/).waitFor();await fit();
     return r;
    };
    const original=await replay(firstAt);
    assert.equal(original.runId,source.first.hash);
    assert.equal(original.rows.at(-1).close.value,10.75);
    assert.equal(original.rows.at(-1).sector.value,2);
    await activate(panel.locator('summary').filter({hasText:'逐日数值'}));
    await activate(panel.locator('summary').filter({hasText:date+' · 同窗口'}));
    assert.match(await panel.innerText(),/10\.75 元/);await fit();
    checks.push({width,name:'records',edition:'original',close:10.75});
    await panel.getByLabel('回放截点 北京时间').fill(local(lastAt));
    const changed=await replay(lastAt);
    assert.equal(changed.runId,source.last.hash);assert.equal(changed.rows.at(-1).close,null);
    assert.equal(changed.rows.at(-1).sector.value,2);assert.equal(changed.rows.at(-1).index.value,1);
    assert.match(await panel.innerText(),/日线.*首次可知/);
    assert.doesNotMatch(await panel.textContent(),/10\.75 元/);
    checks.push({width,name:'records',edition:'late',close:null,independentReturns:true});

    await page.goto(origin+'/nova/index.html#/lab/evidence');
    const readNews=page.getByRole('button',{name:'读取新闻与公告证据',exact:true});
    await readNews.waitFor();
    await page.getByLabel('证券代码（留空查看全部）').fill(symbol);
    await page.getByLabel('历史截点（北京时间，留空查看当前）').fill(local(firstAt));
    const news=result('news-evidence',firstAt);
    await activate(readNews);
    assert.equal((await news).mode,'news-evidence-readonly');
    const originalCard=page.locator('section').filter({has:page.getByRole('heading',{name:'隔离原件版本核对',exact:true})}).last();
    const text=(await originalCard.innerText()).replace(/\s+/g,' ');
    for(const expected of [/首次收录即为修订版/,/发布 .*14:00/,/修订\/撤稿 .*15:20/,/接收 .*15:22/,/归档可知时间 .*15:25/])
     assert.match(text,expected);
    const response=await replay(firstAt);
    const marker=response.markers.find(m=>m.ref===source.newsHash);
    assert.equal(marker.at,at(70,'15:20'));assert.equal(marker.knownAt,at(70,'15:25'));
    assert.equal(marker.detail.originalPublishedAt,at(69,'14:00'));
    await activate(panel.getByRole('button',{name:date+' 证据',exact:true}));
    const body=await panel.innerText();
    for(const expected of [/隔离原件版本核对/,/首次收录即为修订版/,/原发布时间.*14:00/,/本版变更.*15:20/,/本版接收.*15:22/,/首次可知.*15:25/])assert.match(body,expected);
    await fit();checks.push({width,name:'evidence',correctedClock:true});
   }finally{await ctx.close();}
  }
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);assert.deepEqual(external,[]);assert.equal(source.read(),before);
  return {checks,errors,writes,external,unchanged:true};
 }finally{await app.close();}
}
module.exports={checkResearchCutoff};
