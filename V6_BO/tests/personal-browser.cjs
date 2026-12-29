'use strict';
// Usage: node tests/personal-browser.cjs /path/to/fresh/app /new/screenshot/directory
// Never starts a service in an existing app directory or reads operator settings.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {spawn}=require('node:child_process'),{randomBytes}=require('node:crypto');
const {chromium}=require('playwright'),{createServer}=require('node:net');
const {setTimeout:sleep}=require('node:timers/promises');
const {childEnvironment}=require('../deploy/windows-host/host-runtime');
const source=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);
assert(fs.statSync(path.join(source,'server.js')).isFile());
process.umask(0o077);fs.mkdirSync(out);
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'personal-browser-'));
const app=path.join(tmp,'app'),guard=path.join(tmp,'guard.cjs'),deny=path.join(tmp,'network');
const secret=()=>randomBytes(24).toString('hex'),setupToken=secret();
const report={engine:process.version,display:'Chromium CSS viewport',views:[],screens:[],extraGeometry:[]};
let browser,server;
async function simulate(){
 fs.mkdirSync(app);
 for(const name of fs.readdirSync(source)){
  if(!/^[\w-]+\.(?:js|cjs|mjs)$/.test(name)&&!['package.json','src','strategies','config','public'].includes(name))continue;
  fs.cpSync(path.join(source,name),path.join(app,name),{recursive:true});
 }
 fs.writeFileSync(path.join(app,'config.json'),JSON.stringify({pushRole:'replica',syncUpstream:{enabled:false}}),{flag:'wx'});
 fs.writeFileSync(guard,`const fs=require('fs');
 function forbidden(){fs.appendFileSync(process.env.HOME+'/network','denied\\n');throw Error('isolated test')}
 require('net').Socket.prototype.connect=forbidden;
 require('tls').connect=global.fetch=forbidden;
 `);
 const probe=createServer();
 await new Promise(r=>probe.listen(0,'127.0.0.1',r));
 const port=probe.address().port,host='http://127.0.0.1:'+port;
 await new Promise(r=>probe.close(r));
 server=spawn(process.execPath,['-r',guard,'server.js'],{cwd:app,env:{
  ...childEnvironment({PATH:process.env.PATH},port,false),HOME:tmp,QD_SETUP_TOKEN:setupToken,V6_LOCAL_READONLY_MARKET:'1'
 },stdio:'ignore'});
 let ready=false;
 for(let i=0;i<160;i++){
  try{if((await fetch(host+'/api/lock/status')).ok){ready=true;break;}}catch{}
  if(server.exitCode!=null)break;
  await sleep(60);
 }
 assert(ready,'local service failed to start');
 browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',
  args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
 const ctx=await browser.newContext({viewport:{width:390,height:844},locale:'zh-CN',colorScheme:'dark',permissions:['clipboard-read','clipboard-write'],hasTouch:true});
 const faults=[];
 await ctx.route('**/*',route=>{
  if(new URL(route.request().url()).origin===host)return route.continue();
  faults.push('external request');return route.abort();
 });
 const p=await ctx.newPage();
 p.on('pageerror',e=>{faults.push(e.message);console.error(e.message);});
 p.setDefaultTimeout(12000);
 const capture=async name=>{
  await p.locator('#toast.show').waitFor({state:'detached'});
  await p.screenshot({path:path.join(out,name+'.png'),animations:'disabled'});report.screens.push(name);
 };
 const go=async key=>p.locator('[data-go="'+key+'"]:visible').first().click();
 const fit=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow');
 // Stale public cache upgrade. Do not seed credentials, API payloads or private data.
 await p.goto(host+'/manifest.json');
 await p.evaluate(async()=>{const stale=await caches.open('quant-dashboard-m-old-shell');await stale.put('/',new Response('old shell'));});
 await p.goto(host+'/');
 await p.locator('[name=setupToken]').waitFor();
 await capture('login-390');
 await p.locator('[name=password]').fill(secret());await p.locator('[name=setupToken]').fill(setupToken);
 await p.locator('form button[type=submit]').click();
 const stock=p.locator('#poolList [data-code="600007"]');
 await stock.waitFor();
 assert.match(await stock.innerText(),/中国国贸/);
 assert.match(await stock.innerText(),/人民币成交额/);
 assert.match(await stock.innerText(),/报价未知/);
 assert.match(await stock.innerText(),/历史 2026-12-25 收盘 21.24 元/);
 assert.match(await stock.innerText(),/历史观察 · 无正式入选/);
 await p.locator('#selectionShortcuts button').first().waitFor();
 await p.locator('#allPools').click();
 await p.locator('#selectionGroups [data-selection-pool="relay-next"]').waitFor();
 assert.equal(await p.locator('#selectionGroups [data-selection-pool]').count(),22);
 await p.locator('#selectionGroups [data-selection-pool="relay-second"]').click();
 for(const [id,label] of [['relay-second','二进三'],['relay-next','连板接力'],['relay-first','一进二'],['auction','竞价引力']]){
  if(id!=='relay-second')await p.locator('#selectionShortcuts [data-selection-pool="'+id+'"]').click();
  await p.locator('#selectionDetail h2').filter({hasText:label}).waitFor();
  await fit();
 }
 await capture('auction-390');
 await p.locator('#selectionPlan').click();
 await p.locator('#selectionDetail h2').filter({hasText:'次日计划'}).waitFor();
 await p.locator('#selectionDetail button').first().click();
 report.pools=22;
 assert.equal(await p.locator('#sessionDay').inputValue(),'2026-12-25');
 for(const [width,height] of [[320,568],[393,852],[1536,864],[1920,1080]]){
  await p.setViewportSize({width,height});
  await p.waitForSelector(width<760?'.mobi':'.desk');
  for(const key of ['home','strategies','push','review','account']){
   await go(key);await fit();
  }
  report.extraGeometry.push(width);
 }
 for(const [width,height] of [[375,812],[390,844],[402,874],[430,932],[1366,900]]){
  await p.setViewportSize({width,height});
  await p.waitForSelector(width<760?'.mobi':'.desk');
  await go('home');await fit();await capture('daily-'+width);
  await p.locator('#searchBtn').tap();await p.locator('#searchInput').fill('中国国贸');
  const found=p.locator('#searchResults .stock-link');
  assert.equal(await found.count(),1);
  assert.match(await p.locator('#searchResults .stock-prices').innerText(),/报价未知/);
  assert.equal(await p.locator('#searchResults .copy').count(),1);
  await found.tap();
  await stock.locator('.copy').tap();assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),'600007');
  await stock.locator('summary').click();assert.match(await stock.innerText(),/策略版本/);
  await go('strategies');await fit();
  if(width===390)await capture('strategies-390');
  await p.locator('#ruleList button').first().click();
  await p.locator('#ruleFilter button').click();
  await go('review');await fit();
  assert.match(await p.locator('#reviewList [data-code="600007"]').innerText(),/21\.00 → 21\.24/);
  if(width===390||width===1366)await capture('review-'+width);
  await go('account');await fit();
  await go('push');await fit();report.views.push(width);
 }
 await go('home');
 await stock.locator('.star').click();
 await go('push');await p.locator('#watchList [data-code="600007"]').waitFor();
 assert.match(await p.locator('#watchList .stock-prices').first().innerText(),/历史观察/);
 await capture('tracking-1366');
 await p.locator('#deliveryPanel>summary').click();
 await p.locator('#deliveryRows p').first().waitFor();
 await go('strategies');await p.locator('#researchPanel>summary').click();
 await p.locator('#researchRules details').first().waitFor();
 assert.equal(await p.locator('#researchRules details').count(),36);
 await go('account');await p.locator('#privatePanel>summary').click();
 const pause=p.locator('#preferences input').first();
 await pause.check();await p.locator('#preferences button').click();
 await p.locator('#preferences').getByText(/偏好已保存/).waitFor();
 report.privacy='paused in isolated replica';
 report.rules=36;
 // Browser-only presentation checks. No fixture is posted to an API or
 // written to a producer, checkpoint or learning journal.
 assert.match(await p.locator('#marketRisk').textContent(),/暂无法判断/);
 async function priceFixture(){
  await p.evaluate(()=>{
   const original=window.fetch;
   window.restoreTestFetch=()=>{window.fetch=original;};
   window.fetch=async(url,...args)=>{
   const reply=await original(url,...args);
   if(new URL(url,location.href).pathname!=='/api/selection/pools'||!reply.ok)return reply;
   const body=await reply.json();
   const at=Date.now()-1500,day=new Date(at+28800000).toISOString().slice(0,10);
   const demo=[['600007',window.sameIdentity?'中国国贸':'隔离上涨',10.4],['688981','隔离下跌',9.8],['600000','隔离平盘',10]];
   body.status='partial';body.day=day;body.completedAt=at+500;
   body.marketRisk={day,checkedAt:at+500,sourceAt:at,expiresAt:at+15000,level:'high',blocked:true,
    impact:'隔离界面样例，拦截机会提醒',coverage:'非真实行情',reasons:['仅验证风险显示'],missing:[]};
   body.prices=demo.map(([code,name,price])=>({code,name,price,preClose:10,day,quoteAt:at,change:+(price-10).toFixed(2),
    changePct:Math.round((price-10)*10),status:'base',expiresAt:at+600000}));
   for(const pool of body.pools){
    pool.status='partial';pool.count=null;pool.day=day;pool.missing=['隔离样例 · 仅验证显示，非市场行情'];
    pool.items=demo.map(([code,name],i)=>({code,name,signalId:(i+1).toString().repeat(64),day,selectedAt:at-10000,
     entry:{price:10.1,changePct:1},sourceAt:at-11500,receivedAt:at-11000,score:70,scoreBasis:['隔离显示'],
     canNotify:false,canTrade:false,canRecommend:false,reasons:['验证价格分时点显示'],risks:['非真实信号'],invalidation:['仅用于界面测试']}));
    const first=pool.items[0];
    first.riskReview={day,signalId:first.signalId,name:first.name,code:first.code,
     level:'high',blocked:true,reasons:['隔离风险提示'],invalidation:['样例条件失效'],missing:[],
     levels:[{label:'样例下限',price:9.96,at}],events:[{at}],checkedAt:at+500,quoteAt:at,
     canTrade:false,canNotify:false,canRecommend:false};
   }
   return Response.json(body);
   };
  });
  await go('home');await p.locator('#reload').click();
  await p.locator('#allPools').click();
  await p.locator('[data-selection-pool="ranked"]').click();
  const panel=p.locator('#selectionDetail');
  try{await panel.getByText('隔离上涨').first().waitFor();}
  catch(e){console.error(await p.locator('#selectionPools').innerText(),faults);throw e;}
  for(const width of [375,390,402,430,1366]){
   await p.setViewportSize({width,height:900});await fit();
   assert.match(await p.locator('#marketRisk').innerText(),/高风险.*已拦截/);
   assert.match(await panel.innerText(),/已拦截 · 高风险/);
   assert.match(await panel.innerText(),/样例下限 9.96 元/);
   assert.match(await panel.innerText(),/涨 \+4\.00% · \+0\.40 元/);
   assert.match(await panel.innerText(),/跌 -2\.00% · -0\.20 元/);
   assert.match(await panel.innerText(),/平 0\.00% · 0\.00 元/);
   assert.match(await panel.innerText(),/入选价 10\.10 元/);
   assert.match(await panel.innerText(),/入选后 \+2\.97%/);
   const colors=await panel.locator('.price-line').evaluateAll(rows=>rows.map(e=>getComputedStyle(e).color));
   assert.equal(new Set(colors).size,3);
   if(width===390||width===1366){await p.evaluate(()=>window.scrollTo(0,0));await capture('isolated-prices-'+width);}
  }
  // A synthetic mismatched name cannot attach its price to the real
  // watch identity. Repeat with the matching name for the positive check.
  await go('push');assert.doesNotMatch(await p.locator('#watchList').innerText(),/隔离上涨|涨 \+4\.00%/);
  await p.evaluate(()=>{window.sameIdentity=true;});
  await go('home');await p.locator('#reload').click();
  await panel.getByText('中国国贸').first().waitFor();
  await go('push');assert.match(await p.locator('#watchList').innerText(),/涨 \+4\.00%/);
  await p.locator('#searchBtn').click();await p.locator('#searchInput').fill('隔离下跌');
  assert.match(await p.locator('#searchResults').innerText(),/跌 -2\.00%/);
  await p.locator('#searchFold [data-dismiss]').click();await p.locator('#searchFold').waitFor({state:'hidden'});
  await p.evaluate(()=>window.restoreTestFetch());await go('home');await p.locator('#reload').click();
  await panel.locator('.price-line').first().waitFor({state:'detached'});
  report.priceDisplay='isolated response in browser only';
  report.riskDisplay='isolated market and individual veto, no gateway';
 }
 await priceFixture();

 await go('home');await p.locator('#poolTabs button').nth(1).click();
 await p.locator('#poolList .warn').first().waitFor();await capture('risk-1366');
 await p.locator('#prevDay').click();
 await stock.waitFor();assert.match(await stock.innerText(),/2026-12-24/);
 assert.match(await stock.innerText(),/21\.24/);
 // One actual bar from the pinned archive cannot produce a full scan.
 const rows=require(path.join(app,'src/server/personal-daily-store')).archiveBook(Date.now()).stocks.get('600007');
 const csv=list=>'code,date,open,high,low,close,volumeShares\n'+list.map(r=>['600007',r.date,r.open,r.high,r.low,r.close,r.volume].join(',')).join('\n');
 async function ingest(list){
  await p.locator('#importBtn').click();
  await p.locator('#dailyFiles').setInputFiles({name:'archive.csv',mimeType:'text/csv',buffer:Buffer.from(csv(list))});
  await p.locator('#authorizedImport').check();await p.locator('#saveFiles').click();
  await p.locator('#sourceDialog').waitFor({state:'hidden'});
 }
 await p.locator('#importBtn').click();
 await p.locator('#importPanel details summary').click();
 const automatic=p.locator('#inboxToggle');
 await automatic.click();await p.locator('#importStatus').filter({hasText:'勾选'}).waitFor();
 await p.locator('#authorizedImport').check();await automatic.click();
 await automatic.filter({hasText:'停用自动读取'}).waitFor();
 await fit();await capture('inbox-1366');
 await automatic.click();await automatic.filter({hasText:'启用自动读取'}).waitFor();
 report.inbox='consent required, enabled, disabled';
 await p.keyboard.press('Escape');
 await ingest(rows.slice(-1));await p.locator('#dataNotice').filter({hasText:'资料不足'}).waitFor();
 await capture('missing-1366');
 await ingest(rows.slice(0,-1));await stock.waitFor();
 assert.match(await p.locator('#scanNote').innerText(),/本人导入/);
 // Find a true 0 in a complete one-stock scope using the same published evaluator.
 const local=require(path.join(app,'src/server/personal-daily')).createPersonalDaily(path.join(app,'data/personal-daily.json'));
 const day=rows.slice(-25).map(r=>r.date).find(d=>local.read({day:d}).count===0);
 assert(day);await p.selectOption('#sessionDay',day);
 await p.locator('#poolList').filter({hasText:'形态观察 0 只'}).waitFor();
 report.zeroDay=day;await capture('zero-1366');
 await go('account');await p.locator('#devicePanel summary').click();
 await p.locator('#deviceRows').filter({hasText:'我的设备'}).waitFor();
 const revoked=await p.evaluate(async()=>{
  const token=localStorage.getItem('qd_device'),headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
  const {items}=await (await fetch('/api/lock/devices',{headers})).json();
  if(items?.length!==1)return false;
  const result=await (await fetch('/api/lock/revoke',{method:'POST',headers,body:JSON.stringify({id:items[0].id,confirm:true,token})})).json();
  return result.ok&&result.revoked===1;
 });
 assert.equal(revoked,true);
 await p.evaluate(()=>document.querySelector('#reload')?.click()).catch(()=>{});
 await p.locator('[name=password]').waitFor();
 assert.equal(await p.locator('#poolList').count(),0);
 const {code}=require(path.join(app,'src/server/owner-recovery')).enroll(path.join(app,'access.json'),'reset-password');
 await p.getByText('找回访问口令',{exact:true}).click();await p.getByText('应急恢复',{exact:true}).click();
 await p.locator('details details input[type=password]').fill(code);
 const replacement=secret();
 for(const f of await p.locator('[autocomplete=new-password]').all())await f.fill(replacement);
 await p.getByRole('button',{name:'重设口令'}).click();
 await stock.waitFor();await go('push');await p.locator('#watchList [data-code="600007"]').waitFor();
 await go('account');p.once('dialog',d=>d.accept());await p.locator('#logout').click();await p.locator('[name=password]').waitFor();
 report.recovery='revoked, recovered, logged out';
 report.cache=await p.evaluate(()=>caches.keys());
 assert(!report.cache.includes('quant-dashboard-m-old-shell'));
 assert.equal(await p.evaluate(async()=>{
  for(const key of await caches.keys()){
   const cache=await caches.open(key);
   if((await cache.keys()).some(req=>new URL(req.url).pathname.startsWith('/api/')))return true;
  }
  return false;
 }),false,'private API cached');
 const worker=fs.readFileSync(path.join(app,'public/sw.js'),'utf8');
 const suffix=/APP_VER \+ '(-h-[a-f0-9]{12})'/.exec(worker);
 assert(suffix);
 assert.deepEqual(report.cache,['quant-dashboard-m-20261229-personal.6'+suffix[1]]);
 assert.deepEqual(faults,[]);
 assert(!fs.existsSync(deny),'server attempted external access');
 fs.writeFileSync(path.join(out,'browser.json'),JSON.stringify(report,null,2));
 console.log(report);
}
simulate().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{
 await browser?.close();
 if(server&&server.exitCode==null){server.kill('SIGTERM');await new Promise(r=>server.once('exit',r));}
 fs.rmSync(tmp,{force:true,recursive:true});
});
