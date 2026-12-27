'use strict';
// Synthetic archive in the product's own disposable fixture. Only real local
// request handlers and the archived native login and review UI are used.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('playwright');
const {createFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
const {seedPickLinkage}=require(path.resolve('tests/helpers/pick-linkage-fixture'));
const {readPickReviewResearch}=require(path.resolve('src/core/daily-pick-review'));
const {readEvents,digest}=require(path.resolve('src/core/research-workspace-store'));
const files=['server.js','public/nova/index.html','public/nova/app.js','public/nova/tianshu.html','public/nova/daily-pick-review.mjs',
'src/core/daily-pick-review.js','src/server/research-workspace-job.js','tests/helpers/v6-studio-fixture.js','tests/helpers/pick-linkage-fixture.js'];
const hex=b=>crypto.createHash('sha256').update(b).digest('hex');
const receipt={sha:process.env.AUDIT_SHA,node:process.version,startedAt:new Date().toISOString(),phase:'start',
 scope:'Only a temporary local owner and the product test archive, three synthetic publication days, no private user records. Real native UI and HTTP read paths. No credential, browser state, raw payloads, individual receipts or identifiers retained. No confirmation of device delivery or market performance.',
 sources:Object.fromEntries(files.map(f=>[f,hex(fs.readFileSync(f))])),
 setup:0,logins:0,blockedLegacyRequests:0,externalBlocked:0,blockedWrites:0,dispatchAttempts:0,pageErrors:0,layouts:[]};
const requireCheck=(ok,reason)=>{if(!ok)throw Object.assign(new Error(),{reason})};
const api='/api/decision-center/pick-review';
const five=[1,3,5,10,20];
const shape=r=>r.rows.map(x=>[x.code,x.role,x.decisionId,x.freezeHash,x.price,x.versions,x.windows.map(w=>[w.days,w.target,w.status,w.changePct])]);
const matches=(a,b)=>JSON.stringify(shape(a))===JSON.stringify(shape(b));
(async()=>{
 let browser,f;
 try{
  requireCheck(receipt.sha==='3e29ad446a3b3f053d8090ed46a85015617723fe','source');
  requireCheck(!Object.keys(process.env).some(k=>/SECRET|TOKEN|PASSWORD|FEISHU|QD_|V6_|WEBHOOK/.test(k)),'clean-env');
  receipt.phase='boot';
  f=await createFixture({bootstrap:true,count:2,extraGuard:"require('node:net').Socket.prototype.connect=function(){throw Error('offline only')}"});
  const work=fs.mkdtempSync(path.join(f.tmp,'review-seed-'));
  const seed=seedPickLinkage(work,{extraControls:2});
  const cfg={root:path.join(f.tmp,'data','daily-pick-research'),workspaceRoot:path.join(f.tmp,'data','research-workspace')};
  for(const k of Object.keys(cfg))fs.cpSync(seed.cfg[k],cfg[k],{recursive:true,errorOnExist:true,force:false});
  const days=[...seed.selectionDays,'2026-11-05'];
  const original=()=>digest([readEvents(cfg.workspaceRoot),...seed.selectionDays.map(d=>readEvents(path.join(cfg.root,d)))]);
  const before=original();
  const reference=Object.fromEntries(days.map(day=>[day,readPickReviewResearch({...cfg,day,now:Date.now()})]));
  receipt.seeds=days.map(day=>{
   const r=reference[day],row=r.rows.find(x=>x.role==='selected');
   return {day,status:r.status,selected:r.counts?.selected??null,controls:r.rows.filter(x=>x.role!=='selected').length,
    versionBound:row?row.versions?.[0]===row.freezeHash:null,
    horizons:row?.windows.map(w=>({days:w.days,status:w.status,pct:w.status==='observed'?Math.round(w.changePct*1e6)/1e6:null}))||[]};
  });
  requireCheck(receipt.seeds[1].controls===2&&receipt.seeds[3].selected===null,'fixture-denominator');
  const beforeSignIn=await f.request(api+'?day='+days[0]);
  receipt.beforeSignIn={status:beforeSignIn.status,archiveWithheld:!beforeSignIn.body?.result};
  requireCheck(receipt.beforeSignIn.archiveWithheld,'operation-before-login');
  const base='http://127.0.0.1:'+f.port;
  browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--disable-background-networking','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  receipt.browser=browser.version();
  const pass=crypto.randomBytes(24).toString('base64url');
  async function login(width,first){
   receipt.phase='login-'+width;
   const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},isMobile:width===390,hasTouch:width===390,serviceWorkers:'block'});
   const page=await ctx.newPage();page.setDefaultTimeout(22000);
   page.on('pageerror',()=>receipt.pageErrors++);
   await ctx.route('**/*',async r=>{
    const q=r.request(),u=new URL(q.url());
    if(u.origin!==base){receipt.externalBlocked++;return r.abort()}
    if(['/api/test-push','/api/lock/forgot','/api/lock/verify-code'].includes(u.pathname)){
      receipt.dispatchAttempts++;return r.abort()}
    if(q.method()==='GET'&&u.pathname===api&&u.searchParams.get('day')===days[0]&&!receipt.uncompressed){
      // Same authenticated read and source, requesting identity encoding. No substitution.
      const replay=await r.fetch({headers:{...q.headers(),'accept-encoding':'identity'},maxRedirects:0});
      const h=replay.headers(),x=await replay.json();
      receipt.uncompressed={http:replay.status(),identity:!h['content-encoding'],noStore:/no-store/i.test(h['cache-control']||''),
        private:/private/i.test(h['cache-control']||''),agreesOriginal:x.ok===true&&x.result?.day===days[0]&&matches(x.result,reference[days[0]])};
      await replay.dispose();
      requireCheck(receipt.uncompressed.noStore&&receipt.uncompressed.private&&receipt.uncompressed.identity&&receipt.uncompressed.agreesOriginal,'paired-read');
    }
    if(q.method()==='GET')return r.continue();
    if(q.method()==='POST'&&first&&u.pathname==='/api/lock/setup'&&!receipt.setup){receipt.setup++;return r.continue()}
    if(q.method()==='POST'&&!first&&u.pathname==='/api/lock/unlock'&&receipt.logins<2){receipt.logins++;return r.continue()}
    if(u.pathname==='/api/lock/pending-list'){receipt.blockedLegacyRequests++;return r.abort()}
    receipt.blockedWrites++;return r.abort();
   });
   await page.goto(base+'/nova/index.html?fayoReturn=tianshu',{waitUntil:'domcontentloaded'});
   await page.locator('input[name=password]').fill(pass);
   if(first)await page.locator('form input[type=password][autocomplete=off]').fill(f.setupToken);
   await page.locator('form button[type=submit]').first().click();
   await page.waitForURL('**/nova/tianshu.html?live=1');
   await page.locator('body:not(.booting)').waitFor({timeout:40000});
   if(first){await ctx.close();return}
   const layout={width,owner:false,review:[]};receipt.layouts.push(layout);
   layout.owner=await page.evaluate(async()=>{
    const {createClient}=await import('/nova/client.js');
    const s=await createClient().api('/api/lock/status');
    return ['edit','owner'].includes(s?.role);
   });
   requireCheck(layout.owner,'privileged-session');
   const button=page.locator('#card-C37 [data-card-load="C37"]');
   const openReview=page.locator('#card-C37 [data-go="review"]');
   const goHome=async()=>{await page.locator('nav [data-go="home"]:visible').first().click();await button.waitFor()};
   await button.waitFor();
   layout.ownerOnlyGateOpen=await button.isEnabled()&&!(await page.locator('#c37GateNote').isVisible());
   const waitReview=day=>page.waitForResponse(response=>{
    const u=new URL(response.url());return u.pathname===api&&u.searchParams.get('day')===day&&response.request().method()==='GET';
   },{timeout:35000});
   const receive=async(pending,day,obs,phase)=>{
    const response=await pending;
    const x=await response.json();
    const r=x.result,cache=await response.headerValue('cache-control')||'';
    obs[phase]={http:response.status(),noStore:/no-store/i.test(cache),private:/private/i.test(cache),gzip:(await response.headerValue('content-encoding'))==='gzip',
      onDay:r?.day===day,status:r?.status||null,agreesOriginal:x.ok===true&&r?.day===day&&matches(r,reference[day])};
    requireCheck(obs[phase].http===200&&obs[phase].noStore&&obs[phase].agreesOriginal,'same-source');
   };
   receipt.phase='day-picker-'+width;
   await openReview.click();await page.locator('#reviewDay').waitFor();
   let old=null;
   for(const [index,day]of days.entries()){
    const record={day};layout.review.push(record);
    const ref=reference[day],sel=ref.rows.find(x=>x.role==='selected');
    receipt.phase='pick-'+width+'-'+index;
    await page.locator('#reviewDay').fill(day);
    if(old)record.resetBeforeRead=await page.evaluate(hash=>!['reviewDetail','reviewRows','cardData-C37'].some(id=>document.getElementById(id)?.textContent.includes(hash)),old);
    const dayResponse=waitReview(day);
    await page.locator('#readReview').click();
    await receive(dayResponse,day,record,'daily');
    await page.waitForFunction(d=>document.getElementById('reviewStamp')?.textContent.includes(d),day);
    if(sel){
      const row=page.locator('#reviewRows [data-review-row]');record.singleSelection=await row.count()===1;
      await row.first().click();
      record.details=await page.locator('#reviewDetail').evaluate((element,expect)=>{
        const desc=element.textContent;
        return {frozenHash:desc.includes(expect.hash),date:desc.includes(expect.day),code:desc.includes(expect.code),
          price:desc.includes('冻结价 '+expect.price+' 元'),five:expect.five.every(n=>desc.includes('T+'+n+' ')),
          grossOnly:desc.includes('未扣费'),notificationUnconfirmed:desc.includes('以后端记录为准')};
      },{hash:sel.freezeHash,day,code:sel.code,price:sel.price,five});
      record.rowReturn=await page.locator('#reviewRows tr td:nth-child(3)').first().evaluate(e=>({
        up:/10[.]0%/.test(e.textContent)&&e.classList.contains('up'),
        down:/10[.]0%/.test(e.textContent)&&e.classList.contains('down'),
        unknown:e.classList.contains('muted')&&!e.textContent.includes('%')}));
      old=sel.freezeHash;
    }else{
      record.noSelectionInvented=await page.locator('#reviewRows [data-review-row]').count()===0&&/未知/.test(await page.locator('#reviewStamp').textContent());
    }
    receipt.phase='card-'+width+'-'+index;
    await goHome();
    const cardResponse=waitReview(day);
    await button.click();
    await receive(cardResponse,day,record,'card');
    await page.waitForFunction(d=>document.getElementById('cardData-C37')?.dataset.reviewDay===d,day);
    const card=page.locator('#cardData-C37');
    if(sel)await card.locator('details[data-review-cohort] summary').click();
    record.render=await card.evaluate((target,expect)=>{
      const text=target.textContent,lines=target.querySelectorAll('details[data-review-cohort] p');
      return {cohort:target.querySelector('details[data-review-cohort]')?.dataset.reviewCohort===expect.day,
       one:lines.length===1,frozen:!!expect.hash&&lines[0]?.textContent.includes(expect.hash),
       allWindows:expect.five.every(n=>lines[0]?.textContent.includes('T+'+n+' ')),
       noCohort:!lines.length&&text.includes('入选数量未知'),
       brokerUnknown:text.includes('券商实际到账未知'),scopeSeparated:text.includes('当前状态，不计入冻结日表现'),
       noFalseDelivery:!text.includes('本人已收到')&&!text.includes('已确认送达'),
       overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};
    },{day,hash:sel?.freezeHash,five});
    requireCheck(record.render.brokerUnknown&&record.render.noFalseDelivery&&record.render.scopeSeparated&&record.render.overflow===0,'presentation');
    if(index)requireCheck(record.resetBeforeRead,'clear-on-change');
    if(sel){
     requireCheck(record.singleSelection&&Object.values(record.details).every(Boolean)&&record.rowReturn[['up','down','unknown'][index]],'day-fields');
     requireCheck(record.render.one&&record.render.cohort&&record.render.frozen&&record.render.allWindows,'card-fields');
    }else requireCheck(record.render.noCohort&&record.noSelectionInvented,'no-freeze');
    if(index===1){
     receipt.phase='paired-card-'+width;
     const line=await card.locator('details[data-review-cohort] p').first().textContent();
     let side=page.locator('.desk-side');
     if(!(await side.isVisible())){await page.locator('#menuBtn').click();side=page.locator('#sideDrawer');await side.waitFor()}
     const dest=side.locator('[data-go=research]').first(),heading=side.locator('.dgroup').filter({has:page.locator('[data-go=research]')}).first().locator('.dgroup-head');
     if(await heading.count()&&await heading.getAttribute('aria-expanded')!=='true')await heading.click();
     await dest.click();
     const related=page.locator('#card-C23 [data-card-load="C23"]');await related.waitFor();
     const c23=waitReview(day);await related.click();await receive(c23,day,record,'paired');
     await page.waitForFunction(d=>document.getElementById('cardData-C23')?.dataset.reviewDay===d,day);
     const cohort=page.locator('#cardData-C23 details[data-review-cohort]');
     await cohort.locator('summary').click();
     const txt=await page.locator('#cardData-C23').textContent();
     record.pairedSameSelection=(await cohort.locator('p').count())===1&&line===await cohort.locator('p').first().textContent();
     record.learningSeparate=txt.includes('学习进度')&&txt.includes('不代表实际收益')&&txt.includes('不计入冻结日表现');
     requireCheck(record.pairedSameSelection,'paired-mismatch');
     await goHome();
    }
    console.error('Replayed '+width+' #'+(index+1));
    if(day!==days.at(-1)){
      receipt.phase='back-to-day-'+width+'-'+index;
      const reread=waitReview(day);
      await openReview.click();await receive(reread,day,record,'reread');
      await page.waitForFunction(d=>document.getElementById('reviewStamp')?.textContent.includes(d),day);
      record.backToDay=await page.locator('#reviewDay').inputValue()===day;
     requireCheck(record.backToDay,'round-trip');
    }
   }
   await ctx.close();
  }
  await login(1440,true);
  for(const width of [1440,390])await login(width,false);
  receipt.journalUnchanged=original()===before;
  requireCheck(receipt.journalUnchanged&&!receipt.pageErrors&&!receipt.externalBlocked&&!receipt.blockedWrites&&!receipt.dispatchAttempts,'clean');
  const checks=receipt.layouts.flatMap(layout=>layout.review.flatMap(record=>['daily','card','reread','paired'].map(k=>record[k]).filter(Boolean)));
  receipt.summary={nativeReads:checks.length,exactArchiveMatches:checks.filter(x=>x.agreesOriginal).length,
   noStore:checks.filter(x=>x.noStore).length,gzip:checks.filter(x=>x.gzip).length,private:checks.filter(x=>x.private).length,
   privateOnIdentity:receipt.uncompressed.private,priorArchiveWithheld:receipt.beforeSignIn.archiveWithheld};
  requireCheck(checks.length===24&&receipt.summary.noStore===24&&receipt.summary.exactArchiveMatches===24,'rerun-count');
  receipt.phase='done';receipt.done=true;
 }catch(err){
   receipt.done=false;receipt.reason=err?.reason||err.name||'error';
   receipt.line=String(err.stack||'').split('\n').map(s=>s.match(/c37-owner[.]cjs:(\d+)/)?.[1]).find(x=>x&&+x>18);
   process.exitCode=1;
 }finally{
  if(browser)await browser.close();
  if(f)await f.close();
  receipt.finishedAt=new Date().toISOString();
  console.log(JSON.stringify(receipt,null,2));
 }
})().catch(()=>{process.exitCode=1});
