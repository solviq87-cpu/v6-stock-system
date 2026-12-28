'use strict';
// Local original HTTP and editor-only Nova, with two temporary revisions. The
// browser has no write or external request path and never starts a capture.
const assert=require('node:assert/strict'),path=require('node:path');
const {createFixture}=require('./v6-studio-fixture');
const {fixture}=require('./research-workspace-fixtures');
const Workspace=require('../../src/core/research-workspace'),Journal=require('../../src/core/research-workspace-store');
const Store=require('../../src/core/stock-observation-store');
const symbol='600000',provider='tencent',priceBasis='unadjusted';
function seed(tmp){
 const observationRoot=path.join(tmp,'data','stock-observations'),workspaceRoot=path.join(tmp,'data','research-workspace');
 const input=fixture(),stock=input.stock;
 stock.bars=stock.bars.map(({date,open,high,low,close,volume,amount})=>({date,open,high,low,close,volume,amount}));
 const first=Store.retainStockObservation(observationRoot,{stock,observedAt:input.asOf});
 const run=Workspace.saveObservation({...input,stock:first.stock,observation:first,evidenceBundle:null},{workspaceRoot},{requestId:'archive_browser_old_run'});
 const recordedAt=Journal.readEvents(workspaceRoot)[0].recordedAt;
 stock.bars.at(-1).close=10.80;
 const last=Store.retainStockObservation(observationRoot,{stock,observedAt:input.asOf+1});
 const read=()=>JSON.stringify([Journal.readEvents(workspaceRoot),Store.readObservedStock(observationRoot,symbol,{provider,priceBasis})]);
 return {first,last,run,read,recordedAt};
}
async function checkStockArchive(browser){
 const app=await createFixture({count:1}),origin='http://127.0.0.1:'+app.port;
 const checks=[],errors=[],external=[],writes=[];
 try{
  const s=seed(app.tmp),before=s.read();
  for(const width of [1440,390])for(const role of ['edit','view']){
   const touch=width===390,activate=el=>touch?el.tap():el.click();
   const ctx=await browser.newContext({viewport:{width,height:900},isMobile:touch,hasTouch:touch,timezoneId:'UTC',serviceWorkers:'block'});
   try{
    await ctx.route('**/*',route=>{
     const req=route.request(),url=new URL(req.url());
     if(url.origin!==origin){external.push(url.origin);return route.abort();}
     if(!['GET','HEAD'].includes(req.method())){writes.push(url.pathname);return route.abort();}
     return route.continue();
    });
    await ctx.addInitScript(({token,role})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role',role);},
     {token:role==='edit'?app.token:app.viewerToken,role});
    const page=await ctx.newPage();page.setDefaultTimeout(12000);
    page.on('pageerror',e=>errors.push(e.message));
    const reads=[];
    page.on('response',r=>{const url=new URL(r.url());if(url.pathname.startsWith('/api/research/'))reads.push(url.pathname);});
    const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'overflow '+width);
    const result=(path,params)=>page.waitForResponse(r=>{
     const u=new URL(r.url());return u.pathname==='/api/research/'+path&&u.searchParams.get('symbol')===symbol&&
      Object.entries(params).every(([k,v])=>u.searchParams.get(k)===String(v));
    }).then(r=>r.json()).then(r=>{assert.equal(r.ok,true);return r.result;});
    await page.goto(origin+'/nova/index.html#/lab/sources');
    if(role==='view'){
     for(const name of ['sources','records']){
      if(name!=='sources')await page.goto(origin+'/nova/index.html#/lab/'+name);
      await page.locator('.fy-gate input[name=password]').waitFor();
      assert.doesNotMatch(await page.locator('body').innerText(),/合成验证股票|10\.75|10\.8/);
      assert.equal(reads.length,0);await fit();checks.push({width,name,retiredDenied:true});
     }
     continue;
    }
    const panel=page.locator('.fy-signal-research-bench').filter({hasText:'建立逐股证据包'}).first();
    const output=panel.locator('.fy-signal-research-output');
    await panel.getByLabel('证券代码').fill(symbol);
    for(const source of [provider,'eastmoney']){
     await panel.getByLabel('采集来源').selectOption(source);
     const response=result('stock-observations',{provider:source});
     await activate(panel.getByRole('button',{name:'核对原始历史',exact:true}));
     const r=await response;
     assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);assert.equal(r.history.archiveReadOnly,true);
     if(source===provider){
      assert.equal(r.observation.observationHash,s.last.observationHash);assert.equal(r.stock.bars.at(-1).close,10.8);
      await output.getByText('只读观察档案',{exact:true}).first().waitFor();assert.match(await output.innerText(),/10\.8/);
     }else{
      assert.equal(r.status,'empty');assert.equal(r.stock,null);
      await output.getByText(/尚无已存档案/).first().waitFor();assert.doesNotMatch(await output.innerText(),/10\.8|只读观察档案/);
     }
     await fit();checks.push({width,name:'sources',source,revision:r.observation.revision});
    }
    await page.goto(origin+'/nova/index.html#/lab/records');
    await page.getByRole('button',{name:'读取研究档案',exact:true}).waitFor();
    const archive=result('workspace',{});
    await page.getByPlaceholder('六位代码，可留空').fill(symbol);
    const view=await archive;assert.equal(view.selectedRun.id,s.run.runId);
    await page.locator('[role="status"]').filter({hasText:/已读取.*封存记录/}).first().waitFor();
    const details=page.locator('details').filter({has:page.getByRole('button',{name:'核对原版日线',includeHidden:true,exact:true})}).last();
    const summary=page.locator('summary').filter({hasText:'原始来源与版本'}).last();
    if(!await details.evaluate(el=>el.open))await activate(summary);
    const reply=result('stock-observations',{provider,view:'bars',asOf:s.recordedAt,observationHash:s.first.observationHash});
    await activate(details.getByRole('button',{name:'核对原版日线',exact:true}));
    const old=await reply;assert.equal(old.observation.observationHash,s.first.observationHash);
    assert.equal(old.stock.bars.at(-1).close,10.75);
    await details.getByText('末日收盘价（元）',{exact:true}).first().waitFor();
    assert.match(await details.innerText(),/10\.75/);assert.doesNotMatch(await details.innerText(),/10\.8/);
    await fit();checks.push({width,name:'records',revision:old.observation.revision,close:10.75});
   }finally{await ctx.close();}
  }
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);assert.deepEqual(external,[]);assert.equal(s.read(),before);
  return {checks,errors,writes,external,unchanged:true};
 }finally{await app.close();}
}
module.exports={checkStockArchive};
