'use strict';
// Exercise the application's freeze, read and worker paths in a private
// temporary journal. Synthetic contract data are never market evidence.
const path=require('node:path');
const api=require('../../src/core/daily-pick-review');
const store=require('../../src/core/research-workspace-store');
const {readResearchCalendar}=require('../../src/core/research-calendar-source');
const day='2026-11-20',code='600000',at=Date.parse(day+'T10:30:00+08:00'),authorize=()=>true;
const dates=readResearchCalendar({asOf:at}).tradeDates.filter(d=>d>day).slice(0,20);
const close=d=>Date.parse(d+'T16:10:00+08:00');
function install(dir,{count=20,blocked=0}={}){
 const root=path.join(dir,'data','daily-pick-research'),workspaceRoot=path.join(dir,'data','research-workspace');
 const config={root,workspaceRoot,day,authorize,
  manualRoot:path.join(dir,'data','manual-decision-loop'),executionRoot:path.join(dir,'data','shortline-research','execution-reports'),
  auctionRoot:path.join(dir,'data','auction-observations')},decisionId='d'.repeat(64),authority='fayo-decision-center';
 const b={authority,schemaVersion:1,day,calculatedAt:at,sessionOpen:true,ruleVersion:'isolated-price-contract',
  scan:{status:'finished',validQuotes:1,examined:1},weather:{status:'green',canConsider:true},reasons:[],reviewControls:[],
  cards:[{code,authority,day,decisionId,reason:'量价条件',priceBasis:'unadjusted',
   plan:{decisionId,buyLow:9.8,buyHigh:10,target:12,stop:9},quoteBasis:{code,price:10,source:'tencent',quoteAt:at-500,receivedAt:at-200},
   resonanceStrategies:[{id:'volume',label:'量价'}],conclusion:{evidence:[]}}]};
 const original=api.freezeBoard(root,b,{now:at,authorize});
 const end=close(dates[count-1]),bars=dates.slice(0,count).map((date,i)=>({date,
  open:10,high:11,low:9,close:i===0?10:10.5,knownAt:close(date)-3000,volume:i+1===blocked?0:10000,
  corporateAction:false,corporateActionKnownAt:close(date)-4000}));
 const append=(recordedAt,patch={})=>{
  const inputs={symbol:code,provider:'tencent',priceBasis:'unadjusted',asOf:recordedAt-1000,bars,...patch};
  return store.appendEvent(workspaceRoot,'analysis',{...inputs,observationHash:store.digest(inputs)},
   {requestId:'source_contract_'+recordedAt,now:recordedAt});
 };
 append(end);
 const saved=api.dailyReview({...config,now:end+100,save:true});
 const read=(now=end+200)=>({...api.dailyReview({...config,now,save:false,includeAccountReview:false,centralOnly:true}),
  asOf:now,scope:'central-freeze-only',canTrade:false,canNotify:false});
 return {config,saved,original,end,bars,append,read};
}
module.exports={code,day,dates,at,install};
async function checkPickSource(browser){
 const assert=require('node:assert/strict');
 const {createFixture}=require('./v6-studio-fixture');
 const {reviewCardFacts}=await import('../../public/nova/review-card-facts.mjs');
 const {radarCardCheck}=await import('../../public/nova/radar-card-check.mjs');
 const apiPath='/api/decision-center/pick-review',checks=[],external=[],errors=[],writes=[];
 for(const width of [1440,390]){
  const server=await createFixture({count:0}),origin='http://127.0.0.1:'+server.port;
  try{
   const {config,saved,original,end,bars,append}=install(server.tmp);
   const read=async asOf=>{
    const response=await server.request(apiPath+'?day='+day+'&view=central&asOf='+asOf);
    assert.equal(response.body.ok,true);const r=response.body.result;
    assert.equal(r.asOf,asOf);assert.equal(r.reviewHash,saved.reviewHash);
    assert.equal(r.rows[0].freezeHash,original.hash);assert.equal(r.canNotify,false);assert.equal(r.canTrade,false);
    const raw={[apiPath]:response.body},options={code,date:day};
    const texts=radarCardCheck('C37',raw,options);
    assert.deepEqual(reviewCardFacts('C23',raw,raw,options),texts);return texts.join(' ');
   };
   const touch=width===390,activate=el=>touch?el.tap():el.click();
   const context=await browser.newContext({viewport:{width,height:900},isMobile:touch,hasTouch:touch,
    timezoneId:'UTC',serviceWorkers:'block'});
   try{
    await context.route('**/*',route=>{
     const req=route.request(),u=new URL(req.url());
     if(u.origin!==origin){external.push(u.origin);return route.abort();}
     if(!['GET','HEAD'].includes(req.method())){writes.push(u.pathname);return route.abort();}
     return route.continue();
    });
    await context.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},server.token);
    const page=await context.newPage();page.setDefaultTimeout(24000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin+'/nova/index.html#/assets/daily-review');
    const panel=page.locator('section.fy-pick-review'),row=panel.locator('.fy-pick-review-row').filter({hasText:code});
    const response=()=>page.waitForResponse(r=>new URL(r.url()).pathname===apiPath);
    const initial=response();await activate(panel.getByText('逐股依据和后续走势',{exact:true}));
    const start=await(await initial).json();
    if(start.result.day!==day){
     const next=response();
     await panel.getByLabel('冻结名单日期',{exact:true}).fill(day);
     assert.equal((await(await next).json()).result.day,day);
    }
    const visible=row.locator('p[data-review-status]');
    await visible.first().waitFor();
    const states=()=>visible.evaluateAll(rows=>rows.map(n=>n.dataset.reviewStatus));
    assert.deepEqual(await states(),Array(5).fill('observed'));
    assert.match(await visible.first().innerText(),/T\+1 .*原价变动 0\.00%/);
    assert.match(await visible.last().innerText(),/T\+20 .*原价变动 5\.00%/);
    const originalCard=await read(end+200);
    assert.match(originalCard,/持平 1 只.*T\+20 .*5\.00%/);
    checks.push({width,stage:'original',observed:5});
    const invalid=structuredClone(bars);
    invalid[1].sourceReceipt={quality:{revoked:true}};
    const before=store.readEvents(path.join(config.root,day));
    append(end+300,{bars:invalid});
    const later=await read(end+400);
    assert.match(later,/持平 1 只/);assert.doesNotMatch(later,/5\.00%/);
    const refreshed=response();
    await activate(panel.getByRole('button',{name:'重新读取原复盘',exact:true}));
    const result=(await(await refreshed).json()).result;
    assert.equal(result.reviewHash,saved.reviewHash);assert.equal(result.reviewHistory.rows[0].reviewHash,saved.reviewHash);
    assert.equal(result.rows[0].freezeHash,original.hash);
    await row.locator('p[data-review-status="invalid-bar"]').first().waitFor();
    assert.deepEqual(await states(),['observed',...Array(4).fill('invalid-bar')]);
    assert.match(await visible.first().innerText(),/原价变动 0\.00%/);
    assert.ok((await visible.allInnerTexts()).slice(1).every(s=>s.includes('原始日线证据无效')&&!s.includes('%')));
    assert.equal(await panel.evaluate(el=>el.scrollWidth>el.clientWidth+1),false);
    checks.push({width,stage:'withdrawn',observed:1});
    assert.equal(await read(end+200),originalCard);
    assert.deepEqual(store.readEvents(path.join(config.root,day)),before);
    checks.push({width,stage:'historical',observed:5});
   }finally{await context.close();}
  }finally{await server.close();}
 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.deepEqual(writes,[]);
 return {checks,errors,external,writes,unchanged:true};
}
module.exports.checkPickSource=checkPickSource;
