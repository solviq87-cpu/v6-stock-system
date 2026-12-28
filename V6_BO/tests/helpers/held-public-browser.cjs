'use strict';
// Existing official and public-source material only. No acquisition, model,
// browser writes, external network, or replacement HTTP response.
const assert=require('node:assert/strict'),path=require('node:path');
const {createFixture}=require('./v6-studio-fixture');
const {heldEvents,heldWorkspace}=require('./held-public-research.cjs');
const local=at=>new Date(at+28800000).toISOString().slice(0,23);
async function checkHeldPublic(browser){
 const checks=[],writes=[],external=[],errors=[];
 for(const kind of ['policy','notices']){
  const app=await createFixture({count:1}),origin='http://127.0.0.1:'+app.port;
  try{
   const directory=path.join(app.tmp,'data'),events=heldEvents(directory,kind),before=events.read();
   const history=kind==='policy'?heldWorkspace(directory):null,old=history?.read();
   for(const width of [1440,390]){
    const touch=width===390,activate=el=>touch?el.tap():el.click();
    const ctx=await browser.newContext({viewport:{width,height:900},isMobile:touch,hasTouch:touch,timezoneId:'UTC',serviceWorkers:'block'});
    try{
     await ctx.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin!==origin){external.push(url.origin);return route.abort();}
      if(!['GET','HEAD'].includes(req.method())){writes.push(url.pathname);return route.abort();}
      return route.continue();
     });
     await ctx.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},app.token);
     const page=await ctx.newPage();page.setDefaultTimeout(14000);
     page.on('pageerror',e=>errors.push(e.message));
     const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'overflow '+width);
     if(history){
      await page.goto(origin+'/nova/index.html#/lab/strategies');
      const study=page.locator('.fy-signal-research-bench').filter({has:page.getByRole('button',{name:'读取封存规则',exact:true})}).first();
      await study.getByLabel('研究股票').fill(history.receipt.symbol);
      const response=page.waitForResponse(r=>{const u=new URL(r.url());return u.pathname==='/api/research/workspace'&&u.searchParams.get('symbol')===history.receipt.symbol;});
      await activate(study.getByRole('button',{name:'读取封存规则',exact:true}));
      const run=(await (await response).json()).result.selectedRun;
      assert.equal(run.id,history.receipt.runId);assert.equal(run.bars.length,120);assert.equal(run.bars.at(-1).close,10.23);
      const rules=run.conditions.filter(c=>c.system==='research36');assert.equal(rules.length,100);
      await study.getByText(/仅保留 100 条条件记录/).first().waitFor();
      assert.doesNotMatch(await study.innerText(),/满足研究条件\s*0/);await fit();
      checks.push({width,kind:'held-legacy',bars:run.bars.length,conditions:rules.length,noHitClaim:true});
     }
     await page.goto(origin+'/nova/index.html#/lab/evidence');
     const button=page.getByRole('button',{name:'读取新闻与公告证据',exact:true});
     const room=page.locator('.fy-signal-research-bench').filter({has:button}).first();
     await button.waitFor();
     const ask=async(when,symbol=null)=>{
      await room.getByLabel('证券代码（留空查看全部）').fill(symbol||'');
      await room.getByLabel('历史截点（北京时间，留空查看当前）').fill(local(when).replace(/0+$/,"").replace(/\.$/,""));
      const response=page.waitForResponse(r=>{
       const u=new URL(r.url());return u.pathname==='/api/research/news-evidence'&&Number(u.searchParams.get('asOf'))===when&&u.searchParams.get('symbol')===symbol;
      });
      await activate(button);
      const result=(await (await response).json()).result;
      assert.equal(result.asOf,when);assert.equal(result.canTrade,false);assert.equal(result.canTrain,false);assert.equal(result.canNotify,false);
      await room.getByText(/历史研究截点/).first().waitFor();
      const expected=events.docs.filter(d=>d.archivedAt<=when&&(!symbol||d.input.securities.includes(symbol)));
      assert.deepEqual(result.rows.map(r=>r.eventHash),expected.map(d=>d.eventHash).reverse());
      const visible=(await room.innerText()).replace(/\s+/g,' ');
      for(const doc of events.docs){
       assert.equal(visible.includes(doc.input.title),expected.includes(doc),doc.input.title);
       if(!expected.includes(doc))continue;
       const card=room.locator('section').filter({has:room.page().getByRole('heading',{name:doc.input.title,exact:true})}).last();
       const text=(await card.innerText()).replace(/\s+/g,' ');
       assert.ok(text.includes(doc.eventHash.slice(0,12)));
       assert.match(text,/未独立核实/);
       if(doc.input.publishedAt===null)assert.match(text,/发布 原始时间未知/);
       else assert.match(text,/发布 .*09:09:15/);
       assert.ok(text.includes(local(doc.archivedAt).slice(11)),'missing archive milliseconds '+local(doc.archivedAt));
       assert.ok(text.includes(local(doc.input.receivedAt).slice(11)),'missing receipt milliseconds');
      }
      await fit();checks.push({width,kind,when,symbol,total:result.total});
     };
     for(const group of events.groups)await ask(group[0].archivedAt);
     if(kind==='notices')await ask(events.docs[0].archivedAt,'003025');
     // Move backwards. The later edition and all titles must disappear.
     await ask(events.docs[0].archivedAt-1);
    }finally{await ctx.close();}
   }
   assert.equal(events.read(),before);if(history)assert.equal(history.read(),old);
  }finally{await app.close();}
 }
 assert.deepEqual(writes,[]);assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 return {checks,errors,writes,external,unchanged:true};
}
module.exports={checkHeldPublic};
