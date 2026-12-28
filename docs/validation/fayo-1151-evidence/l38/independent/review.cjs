'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createPublishedMarketFixture}=require(process.cwd()+'/tests/helpers/published-market-fixture');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const out=process.env.V6_UI_QA_DIR;
const pinned=fs.readFileSync(path.join(out,'../market.js'));
const report={scope:'isolated original published-market fixture, browser on actual nova assets with pinned market.js and synthetic old-reason canaries added to authority response; no production or external traffic',marketSha256:sha(pinned),reads:[],errors:[],tests:{}};
const why='归档原因标记Q729',risk='失效风险标记R830',reasons='原命中标记S941';
const test=(key,item)=>{report.tests[key]=item;console.log(key,JSON.stringify(item))};
async function run(){
 const f=await createPublishedMarketFixture(),origin='http://127.0.0.1:'+f.port;
 let browser,ctx;const width=path.basename(path.dirname(out)).startsWith('phone')?390:1440;report.width=width;
 try{
 browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
 ctx=await browser.newContext({viewport:{width,height:width===390?844:900},isMobile:width===390,hasTouch:width===390,serviceWorkers:'block'});
 let mode='pending',projection;
 await ctx.route('**/*',async r=>{
  const url=new URL(r.request().url());
  if(url.origin!==origin)return r.abort();
  if(url.pathname==='/nova/market.js')return r.fulfill({body:pinned,contentType:'text/javascript; charset=utf-8'});
  if(!['/api/state','/api/mobile-digest'].includes(url.pathname))return r.continue();
  const phase=mode;
  if(phase==='denied')return r.fulfill({status:401,json:{ok:false,code:'UNAUTHORIZED'}});
  const response=await r.fetch(),body=await response.json();
  const row=body.dashboard?.rows?.find(r=>r.code==='600000');
  report.reads.push({phase,endpoint:url.pathname,status:response.status(),record:row?.price,current:row?.currentQuote?.price,focused:row?.focused,pending:body.dashboard?.candidateDisplay?.pending,snapshot:body.dashboard?.isSnapshot});
  if(row)Object.assign(row,{selectionWhy:why,selectionRisk:risk,reasons:[reasons]});
  if(row&&!projection)projection={trading:body.trading,marketClock:body.marketClock,dashboard:{...body.dashboard,rows:[row]}};
  if(phase==='empty')body.dashboard.rows=[];
  return r.fulfill({response,json:body});
 });
 await ctx.addInitScript(({token,now})=>{
  localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');
  const D=Date;globalThis._l38clock=now;globalThis.Date=class extends D{constructor(...args){super(...(args.length?args:[globalThis._l38clock]));}static now(){return globalThis._l38clock;}};
 },{token:f.token,now:f.now});
 const p=await ctx.newPage();p.setDefaultTimeout(5500);
 p.on('pageerror',e=>report.errors.push(e.message.slice(0,100)));
 await p.goto(origin+'/nova/index.html#/opportunities/focused');
 const cards=p.locator('.fy-pool-board .fy-stock-card[data-code="600000"]'),card=cards.first(),drawer=p.locator('.fy-stock-drawer');
 await card.waitFor();
 const marks=text=>({oldWhy:text.includes(why),oldRisk:text.includes(risk),oldHit:text.includes(reasons),recordPrice:text.includes('8.25'),currentPrice:text.includes('14.56')});
 const snap=async()=>{const text=await drawer.innerText();return {...marks(text),prices:await drawer.evaluate(el=>Object.fromEntries([...el.querySelectorAll('[data-price-role]')].map(n=>[n.dataset.priceRole,n.querySelector('strong')?.innerText]))),head:text.slice(0,150),lines:text.split('\n').filter(x=>x.includes(why)||x.includes(risk)||x.includes(reasons)).map(x=>x.slice(0,100)).slice(0,4)}};
 const search=p.locator('input[aria-label="筛选股票池"]'),board=p.locator('select[aria-label="市场范围"]');
 test('card',{...marks(await card.innerText()),count:await cards.count(),status:(await p.locator('[data-pool-outcome]').allInnerTexts()).slice(0,1)});
 test('isolatedView',await p.evaluate(async state=>{
 const {renderOpportunities,poolStateResult,POOLS}=await import('/nova/market.js');
 const checks={};
 const pool=POOLS.find(p=>p[0]==='focused');
 const inspect=(patch,flags={})=>{
  const current=structuredClone(state),row=current.dashboard.rows[0];
  Object.assign(current.dashboard.candidateDisplay,flags);
  Object.assign(row,patch);
  const receipt=poolStateResult(pool,current);
  return {items:receipt.items.length,records:receipt.priceRecords?.length||0};
 };
 checks.membership={pending:inspect({}),pendingNoPrice:inspect({price:null}),pendingWithdrawn:inspect({withdrawn:true}),
  pendingFuture:inspect({quoteAt:Date.now()+1}),foreign:inspect({symbol:'000001'}),confirmed:inspect({},{pending:false})};
 {
  const ctrl=new AbortController(),current=structuredClone(state),updates=[],selection=[];
  const ctx={state:current,role:'edit',canEdit:false,signal:ctrl.signal,notify(){},
    selectStock(code,row){selection.push({code,price:row?.price??null,oldReasons:!!(row?.selectionWhy||row?.selectionRisk||row?.reasons),bound:row?.code===code})},
    onState(f){updates.push(f)}};
  const v=renderOpportunities({view:'opportunities',sub:'focused'},ctx);
  const host=document.createElement('div');host.hidden=true;document.body.append(host);host.append(v);
  for(const pending of [true,false,true]){
   current.dashboard.candidateDisplay.pending=pending;
   for(const f of updates)await f(current,{manual:false});
   v.querySelector('.fy-pool-board .fy-stock-card')?.click();
  }
  checks.transition=selection;ctrl.abort();host.remove();
 }
 for(const mode of ['role','abort','empty','clear-focus']){
  const ctrl=new AbortController(),current=structuredClone(state);let chosen=0;const updates=[];
  const ctx={state:current,role:'edit',canEdit:false,signal:ctrl.signal,notify(){},selectStock(){chosen++},onState(f){updates.push(f)}};
  const v=renderOpportunities({view:'opportunities',sub:'focused'},ctx);
  const host=document.createElement('div');host.hidden=true;document.body.append(host);host.append(v);
  const selector='.fy-pool-board .fy-stock-card',card=v.querySelector(selector);
  const edit=v.querySelector('input[aria-label="筛选股票池"]');
  if(!card||!edit)throw Error('missing evidence host');
  if(mode==='role')ctx.role=null;
  if(mode==='abort')ctrl.abort();
  if(mode==='empty')current.dashboard.rows=[];
  if(mode==='clear-focus')current.dashboard.rows[0].focused=false;
  for(const f of updates)await f(current,{manual:false});
  const before=v.querySelectorAll(selector).length;
  edit.value='600000';edit.dispatchEvent(new Event('input'));
  const after=v.querySelectorAll(selector).length;
  card.click();checks[mode]={before,after,detachedClicks:chosen};
  ctrl.abort();host.remove();
 }
 return checks;
 },projection));
 await search.fill('600100');test('searchHidden',await cards.count());await search.fill('600000');test('searchShown',await cards.count());
 await board.selectOption('gem');test('switchHidden',await cards.count());await board.selectOption('main');test('switchShown',await cards.count());
 await card.click();await drawer.waitFor();
 await p.evaluate(()=>document.fonts.ready);
 await p.screenshot({path:path.join(out,'drawer-'+width+'.png')});
 test('layout',await drawer.evaluate(el=>{
   function size(node){const r=node.getBoundingClientRect();return {left:Math.round(r.left),right:Math.round(r.right),clientWidth:node.clientWidth,scrollWidth:node.scrollWidth};}
   return {viewport:window.innerWidth,document:size(document.documentElement),drawer:size(el),prices:[...el.querySelectorAll('.fy-stock-prices,[data-price-role],.fy-quote-time')].map(size)};
 }));
 test('drawer',await snap());
 await drawer.locator('[data-detail-tab="evidence"]').click();
 test('evidence',await snap());
 const inDrawerRefresh=async({price,withdrawn,expire})=>{
   if(expire)f.advance(16000);else await f.publish(withdrawn?{mode:'withdrawn'}:{price});
   const wait=p.waitForResponse(r=>['/api/state','/api/mobile-digest'].includes(new URL(r.url()).pathname));
   await p.evaluate(now=>{globalThis._l38clock=now;document.querySelector('[aria-label="刷新云端数据"]').click()},f.now);
   await wait;
   if(price)await card.locator('[data-price-role="current"] strong').filter({hasText:String(price)}).waitFor();
   else await card.locator('[data-price-role="current"] strong').filter({hasText:'待核验'}).waitFor();
   return snap();
 };
 test('newerQuote',await inDrawerRefresh({price:15.67}));
 test('expiredQuote',await inDrawerRefresh({expire:true}));
 test('recovery',await inDrawerRefresh({price:16.78}));
 test('withdrawn',await inDrawerRefresh({withdrawn:true}));
 await p.keyboard.press('Escape');await drawer.waitFor({state:'hidden'});
 const refresh=async()=>{const wait=p.waitForResponse(r=>['/api/state','/api/mobile-digest'].includes(new URL(r.url()).pathname));await p.getByRole('button',{name:'刷新云端数据',exact:true}).click();await wait};
 mode='empty';await refresh();await cards.first().waitFor({state:'detached'});
 await search.fill('6');await board.selectOption('all');
 test('clearedAfterEmpty',await cards.count());
 mode='pending';await refresh();await card.waitFor();test('restoredAfterEmpty',await cards.count());
 mode='denied';await refresh();await card.waitFor({state:'detached'});test('clearedAfter401',{cards:await cards.count(),oldMarkerPresent:(await p.locator('body').innerText()).includes(why)});
 }finally{await ctx?.close();await browser?.close();await f.close();}
}
run().catch(e=>{console.error(e.message.slice(0,320));process.exitCode=1}).finally(()=>fs.writeFileSync(path.join(out,'review.json'),JSON.stringify(report,null,2)));
