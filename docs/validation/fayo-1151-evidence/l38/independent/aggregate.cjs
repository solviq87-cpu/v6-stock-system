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
 let browser,ctx;
 try{
 browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
 ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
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
 const snap=async()=>{const text=await drawer.innerText();return {...marks(text),head:text.slice(0,150),lines:text.split('\n').filter(x=>x.includes(why)||x.includes(risk)||x.includes(reasons)).map(x=>x.slice(0,100)).slice(0,4)}};
 const search=p.locator('input[aria-label="筛选股票池"]'),board=p.locator('select[aria-label="市场范围"]');
 test('card',{...marks(await card.innerText()),count:await cards.count(),status:(await p.locator('[data-pool-outcome]').allInnerTexts()).slice(0,1)});
 test('aggregation',await p.evaluate(async state=>{
  const {renderOpportunities}=await import('/nova/market.js');
  const cases=[];
  for(const pending of [true,false]){
   const current=structuredClone(state);current.dashboard.candidateDisplay.pending=pending;
   const ctrl=new AbortController();let click;
   const ctx={state:current,role:'edit',canEdit:false,signal:ctrl.signal,notify(){},
     api:async()=>{throw Error('No other pools in this test')},readPool:async()=>{throw Error('Other pools excluded')},
     selectStock(code,row){click={code,source:row?.poolLabels,selectionWhy:row?.selectionWhy,selectionRisk:row?.selectionRisk}},
     onState(){},onDecisionCenter(){}};
   const v=renderOpportunities({view:'opportunities',sub:'all'},ctx);
   const item=v.querySelector('.fy-stock-card[data-code="600000"]');
   item?.click();
   cases.push({pending,card:!!item,status:(v.textContent.match(/已汇总 [0-9]+ 只候选|候选数量待核验/)||[])[0],why:item?.textContent?.includes('归档原因标记Q729'),click});
   ctrl.abort();
  }
  return cases;
 },projection));
 }finally{await ctx?.close();await browser?.close();await f.close();}
}
run().catch(e=>{console.error(e.message.slice(0,320));process.exitCode=1}).finally(()=>fs.writeFileSync(path.join(out,'review.json'),JSON.stringify(report,null,2)));
