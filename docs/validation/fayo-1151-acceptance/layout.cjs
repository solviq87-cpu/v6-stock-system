'use strict';
const {fixture,page,start,write}=require('./app.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs');
const engine=process.argv[2]||'chromium',out='timings/layout-'+engine+'.json';
const widths=[375,390,402,430,1024,1280,1440];
async function measure(a,x,width,theme){
 const {p,errors,blocked,mobile}=a;
 const route=mobile?(theme==='dark'?'/m':'/mobile.html'):'/';
 await x.publish();
 await a.open(route);
 await p.evaluate(()=>document.fonts.ready);
 if(width===390)await p.addStyleTag({content:':root{--bottom-padding:34px}.topbar{padding-top:44px}'});
 const home=await p.evaluate(()=>{
  const list=s=>[...document.querySelectorAll(s)].filter(e=>e.getClientRects().length);
  const classes=e=>e.id||e.getAttribute('aria-label')||e.className;
  const overflow=s=>list(s).filter(e=>e.clientWidth>0&&e.scrollWidth>e.clientWidth+1).map(e=>[classes(e),e.innerText.slice(0,40),e.clientWidth,e.scrollWidth]);
  const buttons=list('.brandrow button,.bottomnav button');
  const covered=buttons.filter(e=>{const r=e.getBoundingClientRect();return !e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))}).map(classes);
  const sizes=buttons.filter(e=>Math.min(e.clientWidth+2,e.clientHeight+2)<44).map(e=>[classes(e),e.offsetWidth,e.offsetHeight]);
  return {theme:document.documentElement.dataset.theme,overflow:document.documentElement.scrollWidth-innerWidth,
   internal:overflow('.brandrow button,#capUpdated,.idx-item,.idx-item span,.card-title,#kpiRow .vl,.bottomnav button'),covered,sizes,
   stamp:document.querySelector('#pulseStamp')?.innerText,index:document.querySelector('#indexRow .vl')?.innerText,
   top:Math.round(document.querySelector('.topbar').getBoundingClientRect().height)};
 });
 assert.equal(home.theme,theme);
 const q=s=>p.locator(s).first();
 if(width===375&&theme==='dark')await p.screenshot({path:'timings/'+engine+'-375-home.png'});
 const btn=q('#refreshCapsule');
 await btn.click({delay:320});
 const opened=await q('#refreshDrawer.open').waitFor({timeout:850}).then(()=>true,()=>false);
 let drawerGap=null;
 if(opened){
  drawerGap=await p.evaluate(()=>Math.round(document.querySelector('#refreshDrawer').getBoundingClientRect().top-document.querySelector('.topbar').getBoundingClientRect().bottom));
  await q('#drawerClose').click();
 }
 await q('#searchBtn').click();
 await q('#searchInput').fill('600000');
 await q('#searchResults [data-stock]').click();
 await q('#kline [data-candle]').waitFor();
 await p.waitForTimeout(330);
 const chart=await p.evaluate(()=>{
  const t=document.querySelector('#kline text'),k=document.querySelector('#kline');
  const root=getComputedStyle(document.documentElement);
  return {axisPx:t?+(parseFloat(getComputedStyle(t).fontSize)*t.getScreenCTM().a).toFixed(2):null,
   overflow:document.documentElement.scrollWidth-innerWidth,
   kb:root.getPropertyValue('--kb-inset').trim(),focus:document.activeElement?.id,
   code:document.querySelector('#stockCode').innerText,chartWidth:k.clientWidth};
 });
 await q('#stockBack').click();
 await q('#view-home').waitFor();
 await p.goto(x.origin+'/nova/index.html#/pulse/overview');
 await q('.fy-radar-preview').waitFor();
 await q('.fy-theme-select').selectOption(theme);
 await p.waitForFunction(t=>document.documentElement.dataset.fyTheme===t,theme);
 const nova=await p.evaluate(()=>{
  const metric=s=>{const e=document.querySelector(s); if(!e)return null; const r=e.getBoundingClientRect();return {w:Math.round(r.width),h:Math.round(r.height),client:e.clientWidth,scroll:e.scrollWidth,text:e.innerText.slice(0,35),clipped:e.scrollWidth>e.clientWidth+1&&['hidden','clip'].includes(getComputedStyle(e).overflowX)}};
  return {overflow:document.documentElement.scrollWidth-innerWidth,
   title:metric('.fy-workspace-heading h1'),favorite:metric('.fy-workspace-actions>button[aria-pressed]'),status:metric('.fy-topbar-updated'),
   decision:metric('.fy-live-work-card>.fy-brief-board>header h2'),cells:metric('.fy-home-command-cells'),
   headerMinHeight:Math.min(...[...document.querySelectorAll('.fy-header button')].map(b=>b.getBoundingClientRect().height).filter(Boolean))};
 });
 if(width===375&&theme==='light')await p.screenshot({path:'timings/'+engine+'-375-nova.png'});
 return {engine,width,theme,route,home,opened,drawerGap,chart,nova,errors,blocked};
}
(async()=>{
 const rows=process.argv.includes('--resume')&&fs.existsSync(out)?JSON.parse(fs.readFileSync(out,'utf8')):[];
 const x=await fixture();let b;
 try{b=await start(engine);
 for(const width of widths)for(const theme of ['light','dark']){
  if(rows.some(r=>r.width===width&&r.theme===theme))continue;
  const a=await page(x,b,width,theme);
  try{
   const r=await measure(a,x,width,theme);
   rows.push(r);write(out,rows);
   console.log(engine,width,theme,r.home.internal.length,r.opened,r.chart.axisPx,r.chart.kb,r.nova.favorite?.h,r.errors.length);
  }finally{await a.close()}
 }
 }finally{await b?.close();await x.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
