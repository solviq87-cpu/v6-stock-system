'use strict';
// Only reuse original, already registered offline stock scenarios and the real open-session server.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const proof=path.resolve('../docs/validation/fayo-unified-20261226/proof/forward-60/quant/scan.cjs');
const old=fs.readFileSync(proof,'utf8');
const i=old.indexOf('  const read=async tok=>');
assert.ok(i>0);
const start=new Function('require',old.slice(0,i)+' return {f,now,sha}}catch(e){await f?.close();throw e}};return run;')(require('node:module').createRequire(proof));
const output=process.env.FAYO_TEST_DIR;
const extract=x=>({status:x.status,ok:x.ok,asOf:x.asOf,snapshotId:x.snapshotId,complete:x.completeForScope,matchListComplete:x.matchListComplete,
 count:x.totalStocks,items:x.items?.length,zero:x.scanCoverage?.zeroHitsVerified,received:x.scanCoverage?.receivedRows,
 evaluated:x.scanCoverage?.evaluated,historyGaps:x.scanCoverage?.missingHistory,coverage:x.scanCoverage?.completeForScope,
 rule5:x.scanCoverage?.rule5,baseUntil:x.scanCoverage?.baseResearchUntil,live:x.liveCertified,signals:x.totalSignals,coverageDay:x.snapshotDay});
async function run(b,name) {
 const {f,now,sha}=await start(name);
 try{
  const base='http://127.0.0.1:'+f.port,route='/api/v6/matches',api='/api/quant-picks?board=all&max=50';
  const before=await f.request(route);
  const initial=await f.request(api);
  const selected=await f.request(route);
  const oldViewer=await f.request(route,'GET',null,f.viewerToken);
  const card=extract(selected.body);
  const out={sha,fixture:'synthetic upstreams, original studio server and Phoenix pages with real temporary owner',name,now,role:'edit',
    oldViewer:oldViewer.status,before:extract(before.body),quant:{status:initial.body.status,count:initial.body.count,complete:initial.body.completeForScope,
    asOf:initial.body.asOf,id:initial.body.snapshotId},api:card,ui:[]};
  console.log(JSON.stringify(out));
  assert.equal(oldViewer.status,403);
  if(!process.env.FAYO_NO_UI){
   for(const width of [390,1440]){
    const mobile=width===390,c=await b.newContext({serviceWorkers:'block',viewport:{width,height:mobile?844:920},isMobile:mobile,hasTouch:mobile,timezoneId:'Asia/Shanghai'});
    const p=await c.newPage(),errors=[];
    await p.route('**/*',r=>r.request().method()==='GET'&&r.request().url().startsWith(base+'/')&&!/force=1|\/api\/(?:source|test-push)/.test(r.request().url())?r.continue():r.abort());
    p.on('pageerror',e=>errors.push(e.name));
    await p.addInitScript(v=>{localStorage.setItem('qd_device',v);localStorage.setItem('qd_role','edit')},f.token);
    await p.clock.setFixedTime(now);
    p.setDefaultTimeout(18000);
    await p.goto(base+(mobile?'/m':'/'),{waitUntil:'domcontentloaded'});
    await p.locator('#refreshCapsule').waitFor({state:'visible'});
    assert.match(await p.locator('#identityName').innerText(),/所有者/);
    await p.locator('[data-go=opp]:visible').first().click();
    const [response]=await Promise.all([p.waitForResponse(r=>new URL(r.url()).pathname===route),p.locator('#poolTabs [data-pool-key=matches]').click()]);
    assert.equal(response.status(),200);
    const read=extract(await response.json());
    assert.deepEqual(read,card);
    await p.waitForTimeout(430);
    const status=await p.locator('#poolStamp').innerText();
    const section=await p.locator('#poolList').innerText();
    const notes=await p.evaluate(()=>[...document.querySelectorAll('#view-opp [id*=pool i]')].filter(v=>v.offsetWidth&&v.childNodes.length&&/扫描|[零0]命中|命中数|未判定|覆盖|尚未发布/.test(v.innerText)&&v.innerText.length<690).map(v=>[v.id,v.innerText.trim().slice(0,298)]));
    const screen={width,status,content:section.trim().slice(0,294),notes,overflow:await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),errors};
    out.ui.push(screen);
    if(output){await p.locator('#poolStamp').scrollIntoViewIfNeeded();await p.screenshot({path:path.join(output,'fixture-'+name+'-'+width+'.png')})}
    if(card.baseUntil){
     await p.clock.setFixedTime(card.baseUntil+1);
     await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
     await p.waitForTimeout(250);screen.expired=await p.locator('#poolStamp').innerText();
    }
    console.log(name,width,status,section.slice(0,24),screen.expired??'no computed clock',errors.length);
    await c.close();
   }
  }
  if(output)fs.writeFileSync(path.join(output,name+'.json'),JSON.stringify(out,null,2)+'\n');
 }finally{await f.close()}
}
(async()=>{
 const browser=process.env.FAYO_NO_UI?null:await chromium.launch({executablePath:process.env.FAYO_CHROME||'/usr/bin/chromium'});
 try{for(const label of process.argv.slice(2))await run(browser,label)}
 finally{await browser?.close()}
})().catch(e=>{console.error(e.stack?.slice(0,490));process.exitCode=1});
