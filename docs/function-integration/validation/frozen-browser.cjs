'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const repo=path.resolve(__dirname,'../../..'),bo=path.join(repo,'V6_BO');
const {createFixture}=require(path.join(bo,'tests/helpers/v6-studio-fixture'));
const {createParticipationPlan}=require(path.join(bo,'src/core/participation-plan'));
const {freezeBoard,dailyReview}=require(path.join(bo,'src/core/daily-pick-review'));
const {appendEvent}=require(path.join(bo,'src/core/research-workspace-store'));
const manual=require(path.join(bo,'src/core/manual-decision-loop'));
const day='2026-11-02',next='2026-11-03',empty='2026-11-04',receiptAt=Date.parse(next+'T16:00:00+08:00');
const time=(d,hhmm)=>Date.parse(d+'T'+hhmm+':00+08:00');
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-pick-return-browser-'));
const out=process.argv[2];assert.ok(out);fs.mkdirSync(out,{recursive:true});
async function main(){
 const clockFile=path.join(scratch,'clock');fs.writeFileSync(clockFile,String(time('2026-11-23','16:10')));
 const service=await createFixture({count:0,clockFile});
 const origin='http://127.0.0.1:'+service.port;
 const root=path.join(service.tmp,'data','daily-pick-research'),workspaceRoot=path.join(service.tmp,'data','research-workspace');
 const manualRoot=path.join(service.tmp,'data','manual-decision-loop'),calendarFile=path.join(scratch,'calendar.json');
 const dates=[day,next,empty,'2026-11-05','2026-11-06','2026-11-07','2026-11-08','2026-11-09'];
 fs.writeFileSync(calendarFile,JSON.stringify({schemaVersion:1,exchange:'SSE',source:'isolated-browser-test',firstObservedAt:'2026-11-01T01:00:00Z',
  from:day,to:dates.at(-1),sessions:dates.map(d=>({date:d,open:!['2026-11-07','2026-11-08'].includes(d)}))}),{mode:0o600});
 let browser;
 try{
  const id='f'.repeat(64),payload=require(path.join(bo,'tests/helpers/participation-plan-fixture')).fixture();
  const plan=createParticipationPlan({...payload,signal:{...payload.signal,signalId:id}});
  const freezeAt=payload.now;
  function board(date,kind){
   const at=time(date,'10:00');
   return {authority:'fayo-decision-center',schemaVersion:1,calculatedAt:at,day:date,sessionOpen:true,ruleVersion:'synthetic-only',
    weather:{status:'green',canConsider:true,missing:[]},scan:{status:kind==='missing'?'partial':'finished',outcome:kind==='selected'?'selected':'screened-empty',
     enabled:true,selected:kind==='selected'?1:0,unassessed:kind==='missing'?1:0,examined:1,validQuotes:1,
     receipt:{day:date,receivedAt:at-900,finishedAt:at-500,observed:1,prescreened:1,scored:1,currentHistory:1,evidenceMissing:0,
      coverage:{uniqueReceived:1,positivePrices:1,invalidIdentifiers:0,duplicates:0}}},
    cards:kind==='selected'?[{authority:'fayo-decision-center',day:date,code:plan.code,name:'隔离样本',decisionId:id,priceBasis:'unadjusted',reason:'隔离检验',
     quoteBasis:{code:plan.code,price:10.22,source:'tencent',quoteAt:at-200,receivedAt:at-100},plan:{decisionId:id,buyLow:10,buyHigh:10.22,stop:9,target:11}}]:[]};
  }
  for(const [date,kind] of [[day,'selected'],[next,'missing'],[empty,'zero']]){
   const b=board(date,kind);freezeBoard(root,b,{calendarFile,now:b.calculatedAt,authorize:()=>true});
  }
  let n=0;
  function run(operation,input,now){return manual.execute(manualRoot,{action:operation,requestId:'browser_frozen_'+(++n),
   expectedRevision:manual.view(manualRoot,{asOf:now}).revision,...input},{now});}
  const planId=run('freeze-participation',{participationPlan:plan},freezeAt).recordId;
  const buy={reference:'synthetic-buy',side:'buy',quantity:100,price:'10.22',fee:'5.00',executedAt:day+'T10:01:00+08:00'};
  const sell={reference:'synthetic-sell',side:'sell',quantity:100,price:'11.00',fee:'6.00',executedAt:next+'T10:01:00+08:00'};
  run('fill',{planId,fill:buy},time(day,'10:02'));run('fill',{planId,fill:sell},time(next,'10:02'));
  run('reconcile',{planId,statement:{sourceLabel:'隔离人工对账样例',rows:[buy,sell]}},time(next,'10:03'));
  appendEvent(workspaceRoot,'analysis',{symbol:plan.code,provider:'tencent',observationHash:'8'.repeat(64),priceBasis:'unadjusted',asOf:receiptAt,
   bars:[{date:next,open:10.5,high:11.1,low:10.4,close:10.9,volume:1000,corporateAction:false,corporateActionKnownAt:receiptAt,knownAt:receiptAt}]},
   {requestId:'browser_synthetic_day',now:receiptAt});
  const result=dailyReview({root,workspaceRoot,manualRoot,calendarFile,day,now:receiptAt,save:true,authorize:()=>true});
  assert.equal(result.rows[0].execution.settledReturn.netPnlCny,67);
  const api=await service.request('/api/decision-center/pick-review?day='+day);
  assert.equal(api.body.result.reviewHash,result.reviewHash);assert.equal(api.body.result.rows[0].execution.settledReturn.feesCny,11);
  browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  const views=[];
  for(const [route,width,height] of [['/',1440,900],['/m',390,844]]){
   const c=await browser.newContext({viewport:{width,height},serviceWorkers:'block'}),page=await c.newPage(),external=[],writes=[];
   await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin){external.push(u.hostname);return r.abort();}
    if(r.request().method()!=='GET')writes.push(u.pathname);return r.continue();});
   await c.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},service.token);
   const busy=[];
   await page.goto(origin+route);
   const card=page.locator('.fy-pick-review'),picker=card.getByLabel('冻结名单日期');
   await card.getByText(/当日没有冻结名单，入选数未知/).waitFor({timeout:18000});
   await card.getByText('逐股依据和后续走势',{exact:true}).click();
   async function selectDate(value){
    for(let attempt=0;attempt<6;attempt++){
     const nextResponse=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/decision-center/pick-review'&&new URL(r.url()).searchParams.get('day')===value);
     if(await picker.inputValue()===value)await picker.dispatchEvent('change');else await picker.fill(value);
     const response=await (await nextResponse).json();
     if(response.ok===true)return;
     assert.equal(response.code,'WORKSPACE_BUSY');busy.push(value);
     await new Promise(resolve=>setTimeout(resolve,350*(1+attempt)));
    }
    throw Error('原工作区仍繁忙');
   }
   await selectDate(day);
   const receipt=card.getByText(/人工记录已对账.*净盈亏 67.00/);await receipt.waitFor({timeout:8000});
   const msg=await receipt.innerText();assert.match(msg,/净收益率 6\.52%/);assert.match(msg,/买卖费用 11\.00 元/);assert.match(msg,/券商核验未知/);
   assert.match(await card.innerText(),/原价变动.*未扣费/);assert.match(await card.innerText(),/模拟净收益未知/);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   await card.screenshot({path:path.join(out,'frozen-settlement-'+width+'.png')});
   await selectDate(next);const missing=card.locator('p[aria-live=polite]');await card.getByText(/扫描覆盖不完整，入选总数未知/).waitFor();
   const missingText=await missing.innerText();assert.doesNotMatch(missingText,/已冻结入选 0/);
   await card.screenshot({path:path.join(out,'frozen-incomplete-'+width+'.png')});
   await selectDate(empty);await card.getByText(/已冻结入选 0/).waitFor();
   const emptyText=await missing.innerText();assert.doesNotMatch(emptyText,/入选总数未知/);
   assert.deepEqual(external,[]);assert.equal(writes.some(s=>/paper|order|push|save|trade/.test(s)),false);
   views.push({width,height,route,settlement:msg,incomplete:missingText,zero:emptyText,externalRequests:external.length,readRetriesOnBusy:busy,writePaths:writes});
   await c.close();
  }
  console.log(JSON.stringify({scope:'isolated-original-journal-server-and-dual-viewport-browser',observedAt:new Date().toISOString(),production:false,
   originalSourceReviewHash:result.reviewHash,roles:['edit'],views},null,2));
 }finally{await browser?.close();await service.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>fs.rmSync(scratch,{recursive:true,force:true}));
