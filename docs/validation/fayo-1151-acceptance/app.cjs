'use strict';
/* Run inside a loopback-only network namespace. The disposable server's
 * input is synthetic, timed on the host's monotonic clock, never production. */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../../V6_BO');
const {createFixture}=require(root+'/tests/helpers/v6-studio-fixture');
const {chromium,webkit}=require('playwright');
const mono=()=>Number(process.hrtime.bigint()/1000000n);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const day='2026-12-29',target=Date.parse(day+'T10:17:00+08:00');
const pct=(a,p)=>a.slice().sort((a,b)=>a-b)[Math.ceil(a.length*p)-1];
function stats(a){return {n:a.length,median:pct(a,.5),p95:pct(a,.95),max:pct(a,1)}}
const write=(file,x)=>fs.writeFileSync(file,JSON.stringify(x,null,2)+'\n');
function check(){assert.deepEqual(Object.keys(os.networkInterfaces()),['lo'],'use unshare -rn with loopback only')}
async function fixture({n=6,seed=true,extraGuard="",focus=false}={}){
 check();
 const source=fs.readFileSync(root+'/server.js','utf8'),anchor='const HD = createHoldings(';
 assert(source.includes(anchor));
 const replay=fs.readFileSync(path.resolve(__dirname,'../fayo-1151-evidence/c03-boundary/replay/readback.cjs'),'utf8');
 const setup=replay.split('const setup=').at(1).split('function changes(')[0];
 // Same local input handoff and deny-collection guard as the committed replay.
 let inject=Function('return '+setup.trim())().replace(",'ok');",",String(process.hrtime.bigint()/1000000n));");
 if(focus)inject=inject.replace("Object.assign(S,changes);","const {quotes=[],...fields}=changes;Object.assign(S,fields);").replace("S.lastPx.clear();","if(!quotes.length)S.lastPx.clear();").replace("ingestPx(S.stocks);","ingestPx(S.stocks);if(quotes.length)ingestPx(quotes);");
 assert(inject.includes('bigint'));
 const offset=target-Date.now(),now=()=>Date.now()+offset;
 const x=await createFixture({count:n,extraGuard,clockOffsetMs:offset,serverSource:source.replace(anchor,()=>inject+anchor),barEndAtLatestSession:true});
 const origin='http://127.0.0.1:'+x.port;
 let seq=0;
 async function publish({base=3200,indices=true,stocks=true,extra={}}={}){
  const t=now(),file=path.join(x.tmp,'test-input');
  const rows=stocks?x.stocks.map((r,i)=>({...r,price:10.4+i*.01,preClose:10,pct:4+i*.1,tradeDate:day,quoteSource:'tencent',priceBasis:'unadjusted',quoteAt:t-600,receivedAt:t-150,volume:150,volumeUnit:'lots',amount:156000+150*i,amountUnit:'CNY',amountMethod:'reported',canTrade:false,canNotify:false})):[];
  const items=indices?[['1.000001','上证',0],['0.399001','深成',1],['0.399006','创业板',2],['1.000688','科创50',3]].map(([code,name,i])=>({code,name,price:base+i,tradeDate:day,quoteSource:'tencent-index',quoteMode:'index-observation',quoteAt:t-450,receivedAt:t-350,pct:i})):[];
  const changes={idxRt:{at:t-150,items},stocks:rows,stocksAt:t-150,stocksVersion:(++seq).toString(16).padStart(64,'0'),...extra};
  fs.writeFileSync(file+'.tmp',JSON.stringify({seq,changes}));fs.renameSync(file+'.tmp',file);
  const ack=path.join(x.tmp,'ack-'+seq);
  for(let i=0;i<1500&&(!fs.existsSync(ack)||!fs.statSync(ack).size);i++)await wait(4);
  const at=Number(fs.readFileSync(ack,'utf8'));assert(at>0);
  return {at,base,sourceAgeAtAck:now()-(t-450)};
 }
 if(seed)try{await publish()}catch(err){await x.close();throw err}
 return {...x,origin,offset,now,publish}
}
async function start(engine){
 check();
 return (engine==='webkit'?webkit:chromium).launch({executablePath:engine==='webkit'?process.env.V6_UI_WEBKIT:process.env.V6_UI_BROWSER||'/usr/bin/chromium'});
}
async function page(x,b,width,theme='light',opts={}){
 const mobile=width<1024,blocked=[],errors=[],hits=[];
 const c=await b.newContext({viewport:{width,height:mobile?844:920},isMobile:mobile,hasTouch:mobile,timezoneId:'Asia/Shanghai',colorScheme:theme,serviceWorkers:opts.sw?'allow':'block',reducedMotion:'reduce'});
 await c.addInitScript(token=>{
  localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');localStorage.setItem('fayo-ui-theme-v2','system');
  performance.setResourceTimingBufferSize(1800);window.longTasks=[];
  if(PerformanceObserver.supportedEntryTypes?.includes('longtask'))new PerformanceObserver(a=>window.longTasks.push(...a.getEntries().map(e=>Math.round(e.duration)))).observe({type:'longtask',buffered:true});
  function observe(){
   const btn=document.querySelector('#refreshCapsule');
   if(document.body&&!document.body.classList.contains('booting')&&btn?.getBoundingClientRect().height){
    const r=btn.getBoundingClientRect();
    if(!window.interactiveAt&&btn.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))window.interactiveAt=performance.now();
    const val=document.querySelector('#indexRow .vl');
    if(!window.quoteAt&&val?.getBoundingClientRect().height&&Number(val.textContent.replaceAll(',',''))>0)window.quoteAt=performance.now();
   }
   if(!window.interactiveAt||!window.quoteAt)requestAnimationFrame(observe);
  }
  requestAnimationFrame(observe);
 },x.token);
 const p=await c.newPage();p.setDefaultTimeout(12500);
 await p.addInitScript(offset=>{const D=Date;window.Date=class extends D{constructor(...a){super(...(a.length?a:[D.now()+offset]))}static now(){return D.now()+offset}}},x.offset);
 p.on('pageerror',e=>errors.push(e.message.replace(/(https?:\/\/|\/)?127\.0\.0\.1:\d+/g,'[local]')));
 if(!opts.sw)await c.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.origin!==x.origin||r.request().method()!=='GET'){blocked.push(u.pathname);return r.abort()}
  if(u.pathname.startsWith('/api/'))hits.push({path:u.pathname,t:mono()});
  if(opts.intercept&&await opts.intercept(r,u))return;
  return r.continue();
 });
 async function open(route=mobile?'/m':'/'){
  const res=await p.goto(x.origin+route,{waitUntil:'domcontentloaded'});
  assert.equal(res.status(),200);
  await p.waitForFunction(()=>window.interactiveAt>0);
  assert.equal(p.url(),x.origin+route);
  return p.evaluate(()=>{const ri=Math.round;
   const all=performance.getEntriesByType('resource');
   return {entry:location.pathname,interactive:ri(window.interactiveAt),firstIndex:window.quoteAt?ri(window.quoteAt):null,
    modules:all.filter(e=>/\.m?js(\?|$)/.test(e.name)).length,
    http:all.filter(e=>e.name.includes('/api/')).map(e=>[new URL(e.name).pathname,ri(e.startTime),ri(e.responseStart),ri(e.responseEnd)]),
    longTasks:PerformanceObserver.supportedEntryTypes?.includes('longtask')?window.longTasks:null};
  })
 }
 return {p,c,open,hits,blocked,errors,mobile,close:()=>c.close()};
}
module.exports={fixture,start,page,mono,wait,stats,write,root,check};
