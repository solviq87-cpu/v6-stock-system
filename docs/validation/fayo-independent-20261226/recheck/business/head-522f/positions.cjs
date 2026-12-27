'use strict';
// Temporary first setup + two independent browser contexts. Never issue any real message,
// use an existing operator path, generate an OTP, select an old reading identity or save a
// browser state. Only synthetic secrets exist in memory for the duration of this process.
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const {createFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
const {chromium}=require('playwright');
const SHA=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const e={sha:process.env.AUDIT_SHA,startedAt:new Date().toISOString(),node:process.version,
 scope:'Synthetic first setup, native session and one administrator on two local isolated Chromium profiles. C08 C09 SYS41, two simulated positions and synthetic declaration quotes via local read-only route replacements. Native report, real UI, controlled clock. No old viewer actions, real account, OTP request, hook, public delivery, external transport, installation or release. Measurements only.',
 sources:Object.fromEntries(['server.js','public/nova/tianshu.html','public/nova/app.js','public/nova/client.js','public/nova/tianshu-session.mjs','tests/helpers/v6-studio-fixture.js','tests/helpers/account-equity-fixture.js','src/core/risk-workbench.js','src/core/research-risk-center.js',
  'public/nova/account-readout.mjs','public/nova/risk-position-evidence.mjs','public/nova/risk-workbench-read-scope.mjs'].map(f=>[f,SHA(f)])),
 setup:0,unlocks:0,deniedWrites:0,legacyListCallsBlocked:0,externalBlocked:0,privateProbeRequests:0,forgotRequests:0,accountsWritten:0,
 sessions:[],phase:'start'};
function check(cond,label){if(!cond)throw Object.assign(new Error(),{label})}
async function menu(p,k){
 const mobileAsset=p.locator('.bottomnav [data-go=assets]');
 if(k==='assets'&&await mobileAsset.isVisible()){await mobileAsset.click();await p.locator('#view-assets').waitFor();return}
 let side=p.locator('.desk-side');
 if(!await side.isVisible()){await p.locator('#menuBtn').click();side=p.locator('#sideDrawer');await side.waitFor();}
 const item=side.locator('[data-go='+k+']').first(),heading=side.locator('.dgroup').filter({has:p.locator('[data-go='+k+']')}).first().locator('.dgroup-head');
 if((await heading.count())&&await heading.getAttribute('aria-expanded')!=='true')await heading.click();
 await item.click();await p.locator('#view-'+k).waitFor();
}

const req=f=>require(path.resolve(f));
const {fixture}=req('tests/helpers/account-equity-fixture.js');
const {appendBatch}=req('src/core/news-evidence-journal.js');
const {readResearchRiskCenter}=req('src/core/research-risk-center.js');
const {buildRiskWorkbench}=req('src/core/risk-workbench.js');
const {buildAccountEquityEvidence}=req('src/core/account-equity-evidence.js');
const clean=[];
const BASE=Date.parse('2026-11-23T10:00:30+08:00');
function original(){
 const f=fixture({after:fn=>clean.push(fn)});
 f.buy('600000',100);f.buy('600001',200);f.setNow(BASE);
 const book=f.service.read(),root=path.join(f.root,'news');
 const event={schemaVersion:1,source:'isolated',eventId:'notice',sourceRevisionId:'one',kind:'original',
  supersedes:null,url:null,title:'隔离样本',body:'',securities:['600000'],publishedAt:BASE-9000,receivedAt:BASE-8000,revisedAt:null};
 for(const q of [event,{...event,eventId:'no-clock',publishedAt:null}])appendBatch(root,[q],{now:BASE-7000});
 const before=JSON.stringify(book);
 function report(now){
  f.setNow(now);
  const quotes={'600000':f.quote('600000',10.4,{quoteAt:now-2500}),'600001':f.quote('600001',10.4,{quoteAt:now-100})};
  const equity=buildAccountEquityEvidence({book,accountId:'pool',quotes,now});
  const alerts={schemaVersion:1,accountId:'pool',accountEpoch:equity.accountEpoch,revision:0,groups:[],preferences:{},canTrade:false,ledgerOwned:false};
  const research=readResearchRiskCenter({now,newsRoot:root,holdingSymbols:Object.keys(quotes)});
  const wb=buildRiskWorkbench({now,equity,alerts,includeOriginalReadFacts:true,research});
  check(wb.equity.cash===96990&&wb.equity.marketValue===3120&&wb.equity.equity===100110&&!wb.canTrade&&!wb.writesAccount,'equity');
  return wb;
 }
 return {report,unchanged:()=>before===JSON.stringify(f.service.read())};
}
function declarations(ts,phase){
 const original={recordKind:'legacy-declared-estimate',brokerVerified:false,canTrade:false,userConfirmed:false,holdingPeriodKnown:false};
 const revision=(phase.startsWith('version')?'2':'1').repeat(64);
 const newer=phase==='same-price-conflict',older=phase==='older';
 const at=phase==='expired'?ts-15001:older?BASE-3000:newer?BASE:ts;
 const p=newer||older?11:9;
 const q={quoteSource:'tencent',quoteAt:at,receivedAt:ts,quoteStatus:'recent-unverified',missingReason:null,canNotify:true};
 const first={...original,code:'600276',name:'隔离甲',shares:100,price:p,cost:10,market:p*100,pct:p===9?-10:10,
   locked:true,muted:false,acts:p===9?[{type:'止损',urgent:true,color:'danger'}]:[],level:p===9?'danger':'normal',
   valuationOnly:false,quoteQuality:q,profitAmt:(p-10)*100,floatPct:p===9?-10:10};
 const second={...first,code:'600036',name:'隔离乙',price:10,pct:0,market:1000,level:'normal',locked:false,acts:[],profitAmt:0,floatPct:0};
 if(phase.startsWith('version')){
   second.code='600519';second.name='隔离丙';
 }
 const capital=phase==='no-capital'?0:20000;
 const summary={...original,count:2,capital,market:p*100+1000,profit:(p-10)*100,positionPct:capital?(p+10)/2:null};
 if(phase==='unpriced'){
  Object.assign(second,{price:null,market:null,quoteQuality:null,valuationOnly:true,floatPct:null,pct:null,profitAmt:null});
  Object.assign(summary,{market:null,profit:null,floatPct:null,positionPct:null,dayPnl:null});
 }
 return {...original,ok:true,declarationRevision:revision,valuationStatus:phase==='unpriced'?'incomplete':'valued',items:[first,second],summary};
}
async function inspectPage(p,stage){
 return p.evaluate(stage=>{
  const by=k=>document.getElementById(k),read=k=>by(k)?.textContent||'';
  const tables=['holdingRows','dashHoldRows','homeHoldings'].map(id=>{
   const s=read(id);return {id,stop:s.includes('止损'),historical:/历史估值|仅估值/.test(s),incomplete:/估值待核|估值不完整/.test(s),
    conflict:s.includes('同刻冲突'),first:s.includes('600276'),second:s.includes('600036'),replacement:s.includes('600519'),priced:s.includes('9.00')};
  });
  const node=by('positionEvidence09'),txt=read('positionEvidence09'),stamp=read('deskStampC09');
  const terms=[...document.querySelectorAll('[data-declared-marks]')].map(x=>({id:x.dataset.declaredMarks,hidden:x.hidden,exposure:x.textContent.includes('9.5%'),stale:x.textContent.includes('过期')}));
  return {stage,tables,terms,exposure:read('riskExposure').slice(0,35),warning:/警告 1 项/.test(stamp)?1:/警告 0 项/.test(stamp)?0:null,
   shown:!!node?.getClientRects().length,concentrated:txt.includes('最大单股 600001 占模拟权益 2.08%'),
   otherLinked:txt.includes('本次持仓关联消息 1 条')&&txt.includes('600000'),
   noHedgeApproval:txt.includes('未取得已批准的避险权重'),
   staleRisk:txt.includes('时点失效'),newsTotal:txt.includes('当前版本 2 条'),
   overflow:node?Math.max(0,node.scrollWidth-node.clientWidth):null,
   pageOverflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),
   unverified:txt.includes('未经独立核实'),offlineNotice:/重读失败|未判定/.test(read('riskReadAt')),
   priorPositionStale:read('riskReadAt').includes('旧读数'),
   versionHint:[...document.querySelectorAll('[data-declaration-terms]')].some(x=>/刷新|版本/.test(x.textContent)),
   mutedCleared:!read('holdingMute08')&&!read('holdingMute09')};
 },stage);
}
(async()=>{
 let f,b;
 try{
  check(/^[0-9a-f]{40}$/.test(e.sha),'source-required');
  check(!Object.keys(process.env).some(k=>/TOKEN|PASSWORD|WEBHOOK|SECRET|FEISHU|QD_|V6_/.test(k)),'empty-environment-required');
  e.phase='ephemeral-fixture';
  f=await createFixture({bootstrap:true,count:2,extraGuard:"require('node:net').Socket.prototype.connect=function(){throw Error('offline')}"});
  const base='http://127.0.0.1:'+f.port,entry=base+'/nova/index.html?fayoReturn=tianshu';
  b=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||'/usr/bin/chromium',args:['--disable-background-networking','--disable-sync']});
  e.browser=b.version();
  const pass=crypto.randomBytes(23).toString('base64url');
  async function open(width,first){
   e.phase='gate-'+width;
   const originalReport=original();
   let stage='boot',now=BASE;
   const initial=originalReport.report(now);
   const paperValues={cash:initial.equity.cash,mv:initial.equity.marketValue,equity:initial.equity.equity,largest:2080,
    largestPct:Math.round(2080/initial.equity.equity*10000)/100};
   const control=(await import('file://'+path.resolve('public/nova/risk-position-evidence.mjs'))).riskPositionEvidence(initial,now);
   check(control&&control.rows[0].includes('2.08%'),'paper-projection');
   e.position={...paperValues,timeToExpiry:control.expiresAt-now};
   const s={width,firstSetup:first,pageErrors:0};e.sessions.push(s);
   const ctx=await b.newContext({serviceWorkers:'block',viewport:{width,height:width===390?844:900},isMobile:width===390,hasTouch:width===390});
   const p=await ctx.newPage();p.setDefaultTimeout(10000);
   p.on('pageerror',()=>s.pageErrors++);
   await p.clock.setFixedTime(new Date(now));s.responses={declared:0,pool:0,blocked:0};s.stages=[];
   await ctx.route('**/*',async r=>{
     const req=r.request(),url=new URL(req.url());
     if(url.origin!==base){e.externalBlocked++;return r.abort()}
     if(url.pathname==='/api/test-push'){e.privateProbeRequests++;return r.abort()}
     if(url.pathname==='/api/lock/forgot'){e.forgotRequests++;return r.abort()}
     if(req.method()==='GET'){
       const declared=url.pathname==='/api/holdings'&&url.searchParams.get('view')==='declared';
       const risk=url.pathname==='/api/risk-workbench'&&url.searchParams.get('account')==='pool';
       if(stage==='unavailable'&&(declared||risk||url.pathname==='/api/paper')){
        s.responses.blocked++;return r.abort('failed')
       }
       if(declared){s.responses.declared++;return r.fulfill({json:declarations(now,stage)})}
       if(risk){s.responses.pool++;return r.fulfill({json:{ok:true,result:originalReport.report(stage==='expired'?now-15001:now)}})}
       return r.continue()
     }
     if(req.method()==='POST'&&url.pathname==='/api/lock/setup'&&first&&e.setup===0){e.setup++;return r.continue()}
     if(req.method()==='POST'&&url.pathname==='/api/lock/unlock'&&!first&&e.unlocks<1){e.unlocks++;return r.continue()}
     if(url.pathname==='/api/lock/pending-list'){e.legacyListCallsBlocked++;return r.abort()}
     e.deniedWrites++;
     return r.abort();
   });
   await p.goto(entry,{waitUntil:'domcontentloaded'});
   const input=p.locator('input[name=password]');await input.waitFor();
   e.phase='login-'+width;
   await input.fill(pass);
   if(first)await p.locator('form input[type=password][autocomplete=off]').fill(f.setupToken);
   await p.locator('form button[type=submit]').first().click();
   await p.waitForURL('**/nova/tianshu.html?live=1',{timeout:15000});
   await p.locator('body:not(.booting)').waitFor({timeout:26000});
   s.nativeLanding=true;

   e.phase='open-assets-'+width;
   await menu(p,'assets');
   const reload=p.locator('#riskReload');await reload.waitFor();
   const sample=async stage=>{s.stages.push(await inspectPage(p,stage))};
   await sample('boot');
   const cycle=async(name,delta=100)=>{
    stage=name;e.phase=name+'-'+width;now+=delta;
    await p.clock.setFixedTime(new Date(now));
    const req=p.waitForRequest(x=>new URL(x.url()).pathname==='/api/risk-workbench');
    await reload.click();await req;
    await p.waitForFunction(()=>!document.querySelector('#riskReload').disabled);
    await sample(stage);
   };
   await cycle('fresh',0);
   await cycle('same-price-conflict');
   await cycle('older');
   await cycle('restored');
   await cycle('no-capital');
   await cycle('unpriced');
   await cycle('restored-again');
   await cycle('expired',16000);
   await cycle('unavailable');
   await cycle('recovered');
   await cycle('version');
   await cycle('version-reread');
   e.phase='version-reload-'+width;
   await p.reload({waitUntil:'domcontentloaded'});
   await p.locator('body:not(.booting)').waitFor({timeout:26000});
   if(!await reload.isVisible())await menu(p,'assets');
   await reload.waitFor();await sample('version-reload');
   await cycle('version-fresh');
   e.phase='logout-'+width;
   await menu(p,'account');await p.locator('#logoutBtn2').click();
   await p.getByRole('button',{name:'确认退出',exact:true}).click();await p.locator('input[name=password]').waitFor();
   s.clearAfterExit=await p.evaluate(()=>!document.querySelector('#positionEvidence09,#holdingRows,#homeHoldings,#dashHoldRows,#riskExposure')&&!/600276|600036|600001|600519/.test(document.body.textContent));
   s.originalUnchanged=originalReport.unchanged();
   await ctx.close();
  }
  await open(1440,true);await open(390,false);
  check(!e.forgotRequests&&!e.privateProbeRequests&&!e.deniedWrites&&!e.externalBlocked,'no-transmission');
  check(e.setup===1&&e.unlocks===1,'owner-login');
  e.phase='complete';e.done=true;
 }catch(err){e.done=false;e.reason=err?.label||err?.name||'error';e.line=String(err.stack||'').match(/positions[.]cjs:(\d+)/)?.[1];process.exitCode=1}
 finally{for(const fn of clean)fn();if(b)await b.close();if(f)await f.close();e.finishedAt=new Date().toISOString();console.log(JSON.stringify(e,null,2))}
})().catch(()=>{process.exitCode=1});
