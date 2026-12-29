'use strict';
// Read only against an ephemeral copy. Never accepts a URL or an account.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {execFileSync} = require('node:child_process');
const assert = require('node:assert/strict');
assert.deepEqual(Object.keys(os.networkInterfaces()),['lo'],'Requires an isolated loopback network');
const root = path.resolve(__dirname, '../../../../V6_BO');
process.chdir(root);
for (const key of Object.keys(process.env)) if (/^(?:V6_|QD_)/.test(key)) delete process.env[key];
const {chromium} = require(require.resolve('playwright', {paths: [root]}));
const {createFixture} = require(root+'/tests/helpers/v6-studio-fixture.js');
const {install,day,dates} = require(root+'/tests/helpers/pick-review-source.cjs');
const now = Date.parse('2026-12-29T10:17:00+08:00');
const patched=process.argv.includes('--patch');
const out = {patched,sha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
  type:'isolated application, no network providers or real messages',scenario:'2026-12-29 10:17 Asia/Shanghai'};
const review = '/api/decision-center/pick-review';
const news = '/api/research/news-evidence';
const receipts = ['queued','⚠️ 送达结果未知(私密)','✅ 已送达(私密)','🔒 私密未送达·不外发']
  .map((status,i)=>({status,channel:'飞书·私密',title:'隔离记录'+i,ts:now-4100-i*1000}));
const server = fs.readFileSync('server.js','utf8');
assert(server.includes('const PUSH_LOG = [];'));
const serverSource = server.replace('const PUSH_LOG = [];','const PUSH_LOG = '+JSON.stringify(receipts)+';');
async function checkApi(f) {
  out.planEmpty = (await f.request('/api/nextplan')).body;
  const setting = '/api/settings/feishu', log = '/api/push-log';
  const own = await f.request(setting);
  assert(!/open\.feishu\.cn|\/hook\//.test(own.raw));
  const logs = (await f.request(log)).body;
  if(own.body?.private?.masked)own.body.private.masked='[masked]';
  out.private = {settings:own.body,cache:own.headers['cache-control'],
    viewerSettings:(await f.request(setting,'GET',null,f.viewerToken)).status,
    viewerLogs:(await f.request(log,'GET',null,f.viewerToken)).status,
    projected:logs.log.map(({title,status,deliveryStatus,receiverConfirmed})=>({title,status,deliveryStatus,receiverConfirmed})),
    acceptedOnly:(await f.request(log+'?only=accepted')).body.log.map(row=>row.title)};
  const fx = install(f.tmp);
  const read = async d=>{
    const result = await f.request(review+'?day='+d+'&view=central&asOf='+(fx.end+200));
    const v = result.body.result;
    return {http:result.status,requested:d,day:v?.day,status:v?.status,rows:v?.rows?.length,ok:result.body.ok,
      matchesSaved:v?.reviewHash===fx.saved.reviewHash,matchesFreeze:v?.rows?.[0]?.freezeHash===fx.original.hash,
      canTrade:v?.canTrade,canNotify:v?.canNotify,error:result.body.error};
  };
  fs.cpSync(path.join(fx.config.root,day),path.join(fx.config.root,dates[0]),{recursive:true});
  out.review = {sameDay:await read(day),wrongDirectory:await read(dates[0])};
  const archive=await f.request('/api/research/workspace?view=archive&symbol=600000');
  out.review.workspace={status:archive.status,ok:archive.body?.ok,code:archive.body?.code,
    symbol:archive.body?.result?.symbol,error:archive.body?.error};
  const journal = require(root+'/src/core/news-evidence-journal.js');
  const {digest,stockArchive} = await import(root+'/public/nova/c19-digest.mjs');
  const write = (code,t,prev)=>journal.appendBatch(path.join(f.tmp,'data','news-evidence'),[{
    schemaVersion:1,source:'fixture-source',eventId:'REF',sourceRevisionId:prev?'v2':'v1',
    kind:prev?'revised':'original',supersedes:prev||null,url:'https://example.test/untrusted',
    title:'隔离公告·减持',body:'隔离摘要',bodyScope:'provider-summary',securities:[code],
    publishedAt:now-8000,receivedAt:t,revisedAt:prev?t:null}],{now:t}).results[0];
  const orig = write('600000',now-5000);
  write('600001',now-2000,orig.eventHash);
  out.news = [];
  for(const t of [now-6000,now-5000,now-2000]){
    const result=(await f.request(news+'?asOf='+t)).body.result;
    const data=digest(result,t);
    const hits=code=>stockArchive(data,{code,raw:{code,exchange:'SH'}},code,t)?.rows?.length;
    out.news.push({asOf:t,total:result.total,hits600000:hits('600000'),hits600001:hits('600001'),
      futureRejected:!digest(result,t-1),rows:data.items.map(({id,source,publishedAt,receivedAt,important,url})=>
        ({id,source,publishedAt,receivedAt,important,url}))});
  }
}
async function checkApp(f,browser){
  out.browser = {name:'Chromium',version:browser.version(),width:375};
  const origin = 'http://127.0.0.1:'+f.port;
  const c = await browser.newContext({viewport:{width:375,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce',
    timezoneId:'Asia/Shanghai',serviceWorkers:'block'});
  await c.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},f.token);
  const p = await c.newPage(), q = s=>p.locator(s);
  p.setDefaultTimeout(20000);
  await p.clock.setFixedTime(now);
  let mode='', plan, trace, start, market=true;
  out.errors=[]; out.blocked=[];
  p.on('pageerror',e=>out.errors.push(e.message));
  p.on('response',r=>{
    const u = new URL(r.url());
    if(trace && u.pathname.startsWith('/api/')) trace.push([u.pathname,r.status(),Math.round(performance.now()-start)]);
  });
  await c.route('**/*',async r=>{
    const req=r.request(),u=new URL(req.url());
    if(u.origin!==origin||req.method()!=='GET'){out.blocked.push([req.method(),u.pathname]);return r.abort();}
    if(mode==='denied'&&u.pathname===review)return r.fulfill({status:403,json:{ok:false,denied:true}});
    if(mode==='fail'&&u.pathname===review)return r.fulfill({status:503,json:{ok:false,error:'隔离复盘暂不可用'}});
    if(mode==='slow'&&u.pathname==='/api/learnall-status')await new Promise(resolve=>setTimeout(resolve,1200));
    if(u.pathname==='/api/state'){
      const response=await r.fetch(), state=await response.json();
      if(plan!==undefined)state.nextplan=plan;
      if(market)state.sectors=[{name:'隔离板块',pct:1}];
      state.learnHistory=[{date:'20261229',kind:'隔离',item:'可用学习流水'}];
      return r.fulfill({response,json:state});
    }
    return r.continue();
  });
  const home=async()=>{
    await p.goto(origin+'/m');
    await q('body:not(.booting) #view-home').waitFor({timeout:35000});
    return {path:new URL(p.url()).pathname,visible:await q('#homeNextPlan').isVisible(),
      text:await q('#homeNextPlan').innerText(),style:await q('#homeNextPlanStamp').getAttribute('class')};
  };
  out.defaultHome=await home();
  const open=async id=>{
    await q('#bottomMore').tap();
    const group=q('#sideDrawer .dgroup:has([data-go=more])');
    const toggle=group.locator('.dgroup-head');
    if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.tap();
    await group.locator('[data-go=more]').tap();
    const target=q('[data-catalog='+id+']'),view=await target.getAttribute('data-go');
    await target.tap();
    await q('#view-'+view+'.active').waitFor();
    const expand=q('#card-'+id+' .fold-toggle[aria-expanded=false]');
    if(await expand.isVisible())await expand.tap();
  };
  async function card(id,scenario=''){
    mode=scenario;
    trace=[];start=performance.now();
    await q('[data-card-load='+id+']').tap();
    await p.waitForFunction(id=>document.getElementById('cardData-'+id).innerText.trim()&&
      !document.querySelector('[data-card-load='+id+']').disabled,id);
    const body=await q('#cardData-'+id).innerText();
    const item={id,scenario,ms:Math.round(performance.now()-start),trace,
      text:body.slice(0,id==='C23'?1500:650),showsHistory:body.includes('可用学习流水')};
    trace=null;mode='';
    out.cards.push(item);
  }
  out.cards=[];
  await open('C23');
  await card('C23');
  await card('C23','fail');
  await card('C23','denied');
  await card('C23','slow');
  await open('C19');
  const reRead = q('#card-C19').getByText('重读政策与新闻证据',{exact:true});
  trace=[];start=performance.now();
  await reRead.tap();
  await p.waitForFunction(()=>document.querySelector('#newsDigest')&&document.querySelector('#card-C19').innerText.includes('读取时点'));
  await q('#card-C19 .list > details > summary').tap();
  out.cards.push({id:'C19',ms:Math.round(performance.now()-start),trace,text:(await q('#card-C19').innerText()).slice(0,1000)});
  trace=null;
  for(const id of ['C37','C20','C21','C24']){await open(id);await card(id);}
  await open('C07');
  out.private.prefs=await q('#prefForm').evaluate(el=>Array.from(el.querySelectorAll('select,input')).map(v=>({name:v.id,value:v.value,disabled:v.disabled})));
  await open('C25');
  const getSettings = p.waitForResponse(r=>new URL(r.url()).pathname==='/api/settings/feishu');
  await q('#readChannel').tap();
  await (await getSettings).finished();
  out.private.card=(await q('#channelCard').innerText()).replace(/[0-9a-f]{4}\*{4}[0-9a-f]{4}/gi,'[masked]');
  await open('C11');
  out.private.logs=await q('#logRows').innerText();
  const base={date:'2026-12-28',applyDate:'2026-12-29',cand:1};
  const valid={name:'隔离标的',code:'600000',entry:[9,10],stop:8};
  out.plans=[];
  for(const [kind,record] of Object.entries({
    ok:{...base,plan:{picked:[valid]}},
    conflict:{...base,plan:{picked:[{...valid,symbol:'600001',participationPlan:{code:'600001'}}]}},
    wrongDay:{...base,applyDate:'2026-12-27',plan:{picked:[valid]}},
    missing:{date:base.date,plan:null},zero:{...base,plan:{picked:[]}}
  })){
    plan=record;
    if(kind==='ok'){
      market=false;
      out.noMarketWithPlan=await home();
      await open('C23');await card('C23','no-market');
      market=true;
    }
    const mobile=await home();
    const nova=await p.evaluate(async nextplan=>{
      const m=await import('/nova/market.js');
      return {overview:m.homeCommandReadout({nextplan}).nextplan,detail:m.nextPlanCards({nextplan},nextplan.date,{}).textContent};
    },plan);
    out.plans.push({kind,input:plan,mobile,nova});
  }
  await c.close();
}
(async()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-read-')),clockFile=path.join(temp,'clock');
  let f,browser;
  try{
    fs.writeFileSync(clockFile,String(now));
    f=await createFixture({count:0,clockFile,privateRoute:true,serverSource});
    if(patched){
      const diff=fs.readFileSync(path.join(__dirname,'readout.patch'),'utf8');
      const files=[...diff.matchAll(/^(?:---|\+\+\+) [ab]\/(.*)$/gm)].map(m=>m[1]);
      assert.deepEqual(files,['market.js','market.js','tianshu.html','tianshu.html'].map(file=>'V6_BO/public/nova/'+file));
      execFileSync('patch',['--batch','--fuzz=0','-p2'],{cwd:f.tmp,input:diff});
    }
    await checkApi(f);
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
    await checkApp(f,browser);
    assert.deepEqual(out.blocked,[]);
    assert.deepEqual(out.errors,[]);
    assert.equal(out.private.viewerLogs,403);
    assert.equal(out.private.viewerSettings,403);
    assert.deepEqual(out.private.acceptedOnly,['隔离记录2']);
    assert(out.private.projected.every(row=>row.receiverConfirmed===false));
    assert.equal(out.review.sameDay.matchesSaved,true);
    assert.equal(out.review.sameDay.matchesFreeze,true);
    assert.equal(out.review.wrongDirectory.status,'unavailable');
    assert.deepEqual(out.news.map(e=>[e.hits600000,e.hits600001]),[[0,0],[1,0],[0,1]]);
    assert(out.news.every(e=>e.futureRejected));
    const history=scenario=>out.cards.find(c=>c.id==='C23'&&c.scenario===scenario).showsHistory;
    assert(history('')&&history('slow')&&!history('denied'));
    if(patched){
      assert(history('no-market')&&history('fail'));
      assert(out.noMarketWithPlan.text.includes('600000'));
      for(const {kind,mobile,nova} of out.plans){
        assert.equal(mobile.text.includes('600000'),kind==='ok');
        assert.equal(nova.overview.summary.includes('600000'),kind==='ok');
        if(kind!=='ok')assert(!mobile.text.includes('主推 0 只'));
      }
    }
  } finally {
    await browser?.close(); await f?.close();
    fs.rmSync(temp,{recursive:true,force:true});
    const result=JSON.stringify(out,null,2);
    assert(!/open\.feishu\.cn|\/hook\//.test(result));
    process.stdout.write(result+'\n');
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
