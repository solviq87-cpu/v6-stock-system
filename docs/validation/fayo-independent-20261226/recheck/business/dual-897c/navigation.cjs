// Owner-only follow-up to the historical menu, card and radar checks.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const prior=fs.readFileSync(path.join(__dirname,'../scope-next/dual.cjs'),'utf8');
async function inspect(p,ctx,width,s,layout,e,menu){
 const mobile=width===390,nav=p.locator(mobile?'#sideDrawer':'.desk-side');
 const press=async p=>mobile?await p.tap():await p.click();
 const settle=()=>p.evaluate(()=>document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))));
 const phase=t=>e.phase=width+'-'+t;
 const hiddenFocus=()=>p.evaluate(()=>[...document.querySelectorAll('#sideDrawer[aria-hidden=true] button,.dgroup:not(.open) .dgroup-body button')].filter(b=>{
   if(!b.getClientRects().length)return false;
   b.focus({preventScroll:true});return document.activeElement===b
  }).length);
 const viewport=async el=>{
   await el.waitFor({state:'visible',timeout:3200});await settle();
   const r=await el.elementHandle();
   await p.waitForFunction(x=>{const b=x.getBoundingClientRect();return b.bottom>0&&b.right>0&&b.top<innerHeight&&b.left<innerWidth},r,{timeout:3000});
   return true;
 };
 const reach=async sel=>{
   if(mobile)await press(p.locator('#bottomMore'));
   const button=nav.locator(sel).first();
   const group=button.locator('xpath=ancestor::*[contains(concat(" ",normalize-space(@class)," ")," dgroup ")][1]');
   if(await group.count()&&!/\bopen\b/.test(await group.getAttribute('class')))await press(group.locator('.dgroup-head').first());
   await press(button);
 };
 await p.emulateMedia({reducedMotion:'reduce'});
 s.hiddenBefore=await hiddenFocus();
 s.renderMode=await p.locator('body').getAttribute('data-mode');
 s.pageKeys=await p.locator('section.view').evaluateAll(q=>q.map(x=>x.id.slice(5)));
 s.catalog=await p.locator('#cardIndex [data-catalog]').evaluateAll(v=>v.map(x=>[x.dataset.catalog,x.dataset.go]));
 s.direct=await nav.locator('[data-anchor^="card-C"]').evaluateAll(v=>v.map(x=>x.dataset.anchor.slice(5)).sort());
 phase('C38-open');s.radar={reads:0,widths:[]};
 const watch=r=>{if(new URL(r.url()).pathname==='/api/fast-stock-moves')s.radar.reads++};
 p.on('request',watch);
 const trigger=p.locator('[data-card-load="C38"]'),panel=p.locator('#cardData-C38');
 const response=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/fast-stock-moves');
 await press(trigger);s.radar.status=(await response).status();
 await p.waitForFunction(()=>!document.querySelector('[data-card-load=C38]').disabled&&!!document.querySelector('#cardData-C38').innerText.trim(),null,{timeout:30000});
 const handle=await panel.elementHandle(),txt=await panel.innerText(),stamp=await p.locator('#stamp-C38').innerText();
 for(const w of mobile?[390,1440,390]:[1440,390,1440]){
  phase('C38-resize-'+w);await p.setViewportSize({width:w,height:mobile?844:900});await settle();
  await p.locator((w>=1024?'#deskDash':'.quote-list')+' #cardData-C38').waitFor();
  s.radar.widths.push({w,sameNode:await panel.evaluate((n,o)=>n===o,handle),sameContent:txt===await panel.innerText(),sameStamp:stamp===await p.locator('#stamp-C38').innerText(),visible:await trigger.isVisible(),overflow:(await layout(p)).pageOverflow});
 }
 p.off('request',watch);
 s.pages=[];s.groups=[];
 for(const key of s.pageKeys){
  phase('view-'+key);
  if(key!=='home'){
   const sel='[data-go="'+key+'"]';
   const item=p.locator('.bottomnav '+sel+':visible,.topnav '+sel+':visible').first();
   if(await item.count())await press(item);else await reach(sel);
  }
  const active=p.locator('#view-'+key+'.active');await active.waitFor();await settle();
  await p.evaluate(()=>Promise.allSettled(document.querySelector('section.view.active').getAnimations().filter(a=>a.effect.getTiming().iterations===1).map(a=>a.finished)));
  const metrics=await active.evaluate(el=>{
   const box=e=>e.getBoundingClientRect(),visible=e=>box(e).width>0&&box(e).height>0,out=e=>box(e).right>innerWidth+1||box(e).left< -1;
   const outside=[...el.querySelectorAll('button,input,select,textarea,a[href]')].filter(e=>{
    if(!visible(e)||!out(e))return false;
    for(let x=e.parentElement;x&&x!==el;x=x.parentElement)if(['auto','scroll'].includes(getComputedStyle(x).overflowX)&&!out(x))return false;
    return true;
   }).map(e=>e.id||e.tagName);
   return {overflow:document.documentElement.scrollWidth-innerWidth,outside,nonempty:!!el.innerText.trim(),back:visible(document.querySelector('#backBtn')),demo:/演示快照|净值 1[.]184|半导体、机器人领跑|2026-12-11 入选|上次巡检 10:21|ready · 演示/.test(el.innerText)};
  });
  s.pages.push({key,...metrics});
  if(key==='opp'){
   for(const group of await p.locator('#poolTabs .pool-group').all()){
    phase('pool-'+s.groups.length);
    const header=group.locator('summary');
    if(await group.evaluate(g=>g.open))await press(header);
    const closed=await group.evaluate(g=>!g.open&&![...g.querySelectorAll('[data-pool-key]')].some(e=>e.getClientRects().length));
    await press(header);await settle();
    const tabs=await group.locator('[data-pool-key]').evaluateAll(es=>es.map(b=>({key:b.dataset.poolKey,visible:!!b.getClientRects().length})));
    s.groups.push({closed,tabs});
   }
  }
  if(metrics.back){
   await press(p.locator('#backBtn'));await p.locator('#view-home.active').waitFor();
   if(await p.locator('#backBtn').isVisible())throw Error('back');
  }
 }
 phase('direct-C26');await reach('[data-anchor="card-C26"]');
 s.firstC26=await viewport(p.locator('section.active #card-C26 .card-title').first());
 const targets={C01:'#refreshDrawer.open #refreshNow',C02:'#view-home.active h1:visible, #view-home.active #deskDash:visible',C05:'#searchFold[open] #searchInput',C06:'#stockMeta',C38:'[data-card-load="C38"]'};
 s.opened=[];
 for(const [code,dest] of s.catalog){
  phase('catalog-'+code);
  await reach('[data-go="more"]');
  const item=p.locator('#cardIndex [data-catalog="'+code+'"]');
  await item.scrollIntoViewIfNeeded();await settle();
  phase('open-'+code);await press(item);
  let target=targets[code]?p.locator(targets[code]).first():s.direct.includes(code)?p.locator('section.active #card-'+code+' .card-title').first():p.locator('section.active .card-head').filter({has:p.locator('.card-id').filter({hasText:code})}).first();
  let visible=false;
  try{visible=await viewport(target)}catch{}
  const landed=await p.locator('section.active').getAttribute('id');
  s.opened.push({code,visible,correct:'view-'+dest===landed,overflow:(await layout(p)).pageOverflow});
  if(code==='C01'&&await p.locator('#drawerClose').isVisible())await press(p.locator('#drawerClose'));
 }
 if(await p.locator('#backBtn').isVisible())await press(p.locator('#backBtn'));
 s.hiddenAfter=await hiddenFocus();
}
const anchor='s.initial=await layout(p);s.before=await account(p);';
assert.equal(prior.split(anchor).length,2);
const source=prior.replace(anchor,anchor+'await inspect(p,ctx,width,s,layout,e,menu);');
new Function('require','process','inspect',source)(require,process,inspect);
