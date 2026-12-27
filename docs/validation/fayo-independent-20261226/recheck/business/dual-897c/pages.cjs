// Extend the original strictly guarded two-context script with normal page activity.
// No server or application file is written except the helper's temporary synthetic fixture.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const prior=fs.readFileSync(path.join(__dirname,'../scope-next/dual.cjs'),'utf8');
async function inspect(p,ctx,width,s,layout,e,menu){
 const choose=async l=>width===390?l.tap():l.click();
 const wait=async()=>p.evaluate(()=>document.fonts.ready.then(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))));
 s.top={};e.phase='capsule-'+width;
 await choose(p.locator('#refreshCapsule'));
 await p.locator('#refreshCapsule[aria-expanded=true]').waitFor();
 for(const id of ['sectorSub','marketSub']){
  const text=(await p.locator('#'+id).innerText()).trim();
  s.top[id]={hasNoTime:text.includes('无成功记录'),ageUnknown:text.includes('年龄未知'),wrongAge:/上次成功\s*[—-].*年龄\s*\d+/.test(text),visible:await p.locator('#'+id).isVisible()};
 }
 await choose(p.locator('#drawerClose'));await wait();
 s.headerPages=[];
 for(const w of width===390?[320,375,390,430,390]:[1024,1440]){
   e.phase='header-'+w;
   await p.setViewportSize({width:w,height:width===390?844:900});await wait();
   const dim=await layout(p);
   const detail=await p.evaluate(()=>{
    const c=document.querySelector('#refreshCapsule'),r=c.getBoundingClientRect();
    const cap=[...c.querySelectorAll('*')].filter(n=>n.getClientRects().length&&n.textContent.trim()&&!n.children.length);
    return {box:[Math.round(r.width),Math.round(r.height)],cut:cap.filter(n=>{let b=n.getBoundingClientRect();
      return b.left<r.left-1||b.right>r.right+1||b.top<r.top-1||b.bottom>r.bottom+1||n.scrollWidth>n.clientWidth+1&&n.clientWidth>0;
    }).map(n=>n.id||n.className),hit:!!document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('#refreshCapsule')};
   });
   s.headerPages.push({width:w,overflow:dim.pageOverflow,bottom:dim.bottom,...detail});
 }
 if(width===390){
   e.phase='safe-area';const cdp=await ctx.newCDPSession(p);
   s.insets=[];
   for(const bottom of [34,0]){
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{bottom,bottomMax:bottom}});
    await wait();
    s.insets.push(await p.evaluate(n=>{
      const bar=document.querySelector('.bottomnav');
      const buttons=[...bar.querySelectorAll('button')].filter(e=>e.getClientRects().length).map(e=>{const r=e.getBoundingClientRect();return {height:Math.round(r.height),safe:r.bottom<=innerHeight-n+0.01,hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('button')===e};});
      return {bottom:n,padding:parseFloat(getComputedStyle(bar).paddingBottom),bottomGap:Math.round(innerHeight-bar.getBoundingClientRect().bottom),buttons};
    },bottom));
   }
   await cdp.detach();
 }
 e.phase='notice-'+width;
 await menu(p,'push');
 const notice=p.locator('#pushNotice');await notice.waitFor();const text=(await notice.innerText()).trim();
 s.notice={visible:await notice.isVisible(),fake:/不会真的发|不会真实发/.test(text),private:text.includes('私密'),cancel:text.includes('取消'),receipt:text.includes('受理'),delivery:text.includes('收到')||text.includes('送达')};
 s.rows=[];
 let controlled=false;
 await ctx.route('**/api/analyze?*',async r=>{
  const url=new URL(r.request().url());
  if(!controlled)return r.fallback();
  if(url.origin!==new URL(p.url()).origin||url.hostname!=='127.0.0.1'||r.request().method()!=='GET'||url.searchParams.get('code')!=='600004')
    return r.abort();
  const got=await r.fetch({maxRedirects:0});const body=await got.json();
  if(got.status()!==200||body.ok!==true||body.code!=='600004')return r.abort();
  return r.fulfill({response:got,json:{...body,reasons:['对照依据甲','对照依据乙']}});
 });
 for(const pass of (process.argv[2]==='gap'?[1,2]:[1,2,3,4]))for(const code of (pass>2?(pass===3?['600004','600006']:['600004']):['600000','600004','600006'])){
   controlled=pass===3&&code==='600004';
   const item={pass,code,controlled};s.rows.push(item);
   e.phase='search-'+width+'-'+code;
   await choose(p.locator('#searchBtn'));const input=p.locator('#searchInput');await input.waitFor();
   const next=p.waitForResponse(r=>{const u=new URL(r.url());return u.pathname==='/api/search'&&u.searchParams.get('q')===code});
   await input.fill(code);const got=await next;item.searchStatus=got.status();
   const hit=p.locator('#searchResults [data-stock]').filter({hasText:code}).first();
   await hit.waitFor();const sub=(await hit.locator('.small').innerText()).trim();item.emptySearch=!sub;item.literalSearch=/^(null|undefined)$/.test(sub);
   e.phase='analyze-'+width+'-'+code;
   const response=p.waitForResponse(r=>{const u=new URL(r.url());return u.pathname==='/api/analyze'&&u.searchParams.get('code')===code});
   await hit.evaluate(node=>node.scrollIntoView({behavior:'instant',block:'center'}));await wait();
   if(width===390)await p.waitForTimeout(330);
   await choose(hit);
   const reply=await response;item.analyzeStatus=reply.status();
   const body=await reply.json();item.received=body.ok===true&&body.code===code;
   if(!item.received){item.emptyMarket=(body.error||'').includes('暂无K线');continue}
   item.hasBrief=!!(body.brief?.brief||body.brief?.text);item.maOmitted=Object.values(body.ma||{}).some(v=>v==null);
   item.hasHistory=!!body.historyThrough;
   await p.locator('#stockCode').filter({hasText:code}).waitFor();await wait();
   const read=await p.evaluate(()=>{
     const get=id=>document.querySelector('#'+id).innerText.trim();
     const r=get('stockReason'),d=get('diagHitSub'),m=get('stockMeta'),list=[r,d,m];
     const empty=/命中理由[：:]\s*[（(]/.test(r);
     const val=s=>/\b(?:null|undefined|NaN)\b/.test(s);
     return {explicitPair:r.includes('对照依据甲')&&r.includes('对照依据乙'),explicitDiag:d.includes('对照依据甲')&&d.includes('对照依据乙'),emptyReason:empty,reasonAbsent:/未提供|缺失|暂无|未取得/.test(r),literalReason:val(r),literalDiag:val(d),literalMeta:val(m),
      diagAbsent:/未提供|缺失|暂无|未取得/.test(d),demo:list.some(x=>/演示股|演示数据|演示快照|量比与板块共振同时满足/.test(x)),
      trueLive:window.TIANSHU_CONFIG?.mode==="live",matched:get('stockCode'),
      seen:['stockReason','diagHitSub','stockMeta'].map(id=>document.getElementById(id).getClientRects().length>0)};
   });
   Object.assign(item,read);if(read.matched!==code)throw Error('code');
 }
 if (await p.locator('#backBtn').isVisible()) await choose(p.locator('#backBtn'));
}
const anchor='s.initial=await layout(p);s.before=await account(p);';
assert.equal(prior.split(anchor).length,2);
const body=prior.replace("  const base='http://127.0.0.1:'", "  applyTemporary(f.tmp,e);\n  const base='http://127.0.0.1:'").replace('bootstrap:true,count:2,',process.argv[2]==='gap'?'bootstrap:true,count:7,':'bootstrap:true,count:7,withQuoteClock:true,barEndAtLatestSession:true,')
 .replace(anchor,anchor+'await inspect(p,ctx,width,s,layout,e,menu);');
function applyTemporary(tmp,e){
 if(process.argv[3]!=='patch')return;
 assert.ok(tmp.startsWith(require('node:os').tmpdir()+'/v6-studio-'));
 const patch=path.join(__dirname,'stock-reason.patch');
 const apply=flags=>require('node:child_process').execFileSync('git',['apply','-p2',...flags,patch],{cwd:tmp});
 apply(['--check']);apply([]);
 e.temporaryHtml=require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(tmp,'public/nova/tianshu.html'))).digest('hex');
}
new Function('require','process','inspect','applyTemporary',body)(require,process,inspect,applyTemporary);
