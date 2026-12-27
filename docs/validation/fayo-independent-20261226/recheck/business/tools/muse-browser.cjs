'use strict';
// Run on the pristine tree. Two stock-page layouts, using the exact archived
// HTML/JS and the native client. All origins are intercepted, only GET is allowed.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {chromium}=require('playwright');
const origin='https://muse-audit.invalid';
const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
const files=['muse-candidate.html','muse-live.html'];
const read=p=>fs.readFileSync(path.resolve('public/nova',p),'utf8');
const js=p=>read(p).match(/<script type="module">([\s\S]*?)<\/script>/)[1];
assert.equal(js(files[0]),js(files[1]));
const result={sha:process.env.AUDIT_SHA,node:process.version,scriptSHA256:sha(js(files[0])),
 scope:'Pristine pages and native client in Chromium. Fully synthetic GETs in memory. No account, no old guest session, no notifications, no device certification. The issuer read is a separate subresource, not an identity.',
 pages:[],outbound:0,writes:0,unexpected:0};
const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(new Date());
const market={ok:true,authenticated:true,sessionRole:'edit',marketClock:{day,trading:true},dashboard:{indices:[],mood:{},rows:[]},snapshotDay:null,opportunityRadar:{items:[]}};
const price={date:day,open:10,close:10,high:11,low:9,volume:494764.86,volumeUnit:'lots',volumeShares:49476486,volumeStatus:'reported',
 amount:516867852,amountYuan:516867852,amountMethod:'reported',amountStatus:'reported',amountUnit:'CNY'};
const id='b'.repeat(24), quote={quoteRecordId:'c'.repeat(64),price:10};
const closeState={...market,marketClock:{day,trading:false},closeScan:{day,snapshotId:id},localCloseBreadth:{day}};
const prev=new Date(Date.parse(day)-24*3600000).toISOString().slice(0,10);
const ok={
 '/api/state':market,
 '/api/quant-picks':{ok:true,items:[],count:0},
 '/api/auction-resonance':{ok:true,items:[],count:0},
 '/api/intraday-strong':{ok:true,items:[],count:0},
 '/api/v6/matches':{ok:true,items:[],totalSignals:0},
 '/api/analyze?code=600000':{ok:true,code:'600000',asOf:day},
 '/api/analyze?view=issuer&code=600000':{ok:true,code:'600000',issuer:{code:'600000',phase:'disabled'}},
 '/api/kline?code=600000':{ok:true,code:'600000',rows:[price]},
 '/api/devices':{ok:true,items:[]}
};
const shape=async page=>page.evaluate(()=>{
 const root=document.documentElement,body=document.body,clip=['hidden','clip','scroll','auto'];
 const menu=document.querySelector('#shell');
 return {width:innerWidth,overflow:Math.max(0,root.scrollWidth-root.clientWidth,body.scrollWidth-body.clientWidth),
   globalCrop:[root,body].some(e=>clip.includes(getComputedStyle(e).overflowX)),
   contentWidth:Math.round(document.querySelector('main').getBoundingClientRect().width),
   shellWithinWidth:!menu||menu.getBoundingClientRect().right<=innerWidth+1,
   visibleTables:[...document.querySelectorAll('.twrap,.fy-table-wrap')].filter(e=>e.offsetWidth>0).length,
   shortTargets:[...document.querySelectorAll('main button')].filter(e=>e.offsetWidth>0&&e.getBoundingClientRect().height<43.99).length,
   refreshHeight:document.querySelector('#btnRefresh').getBoundingClientRect().height};
});
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--disable-background-networking','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND']});result.browser=b.version();
 try{
  for(const file of files)for(const width of [390,1440]){
   const ctx=await b.newContext({serviceWorkers:'block',isMobile:width===390,hasTouch:width===390,viewport:{width,height:width===390?844:900}});
   const p=await ctx.newPage();p.setDefaultTimeout(9000);
   const calls=[],out={file,sha256:sha(read(file)),width,pageErrors:0};
   result.pages.push(out);
   let phase='owner';
   p.on('pageerror',()=>out.pageErrors++);
   await ctx.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==origin){result.outbound++;return route.abort()}
    if(req.method()!=='GET'){result.writes++;return route.abort()}
    if(url.pathname.startsWith('/nova/')){
     const f=path.resolve('public','.'+url.pathname);
     if(f.startsWith(path.resolve('public/nova')+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()){
       const ext=path.extname(f);return route.fulfill({status:200,path:f,contentType:ext==='.html'?'text/html; charset=utf-8':ext==='.css'?'text/css':'text/javascript; charset=utf-8'});
     }
    }
    if(!url.pathname.startsWith('/api/'))return route.fulfill({status:404,body:''});
    const key=url.pathname+url.search;calls.push(key);
    if(phase==='401'||phase==='500')return route.fulfill({status:Number(phase),json:{error:'simulated'}});
    if(phase==='stale'&&key==='/api/kline?code=600000')return route.fulfill({status:200,json:{...ok[key],rows:[{...price,date:prev}]}});
    if(phase==='archived'||phase==='mismatch'){
     const send=json=>route.fulfill({status:200,json});
     if(key==='/api/state')return send(closeState);
     const batch='&day='+day+'&snapshot='+id;
     const payload={ok:true,code:'600000',currentQuote:quote,closeSnapshotId:id};
     if(key==='/api/analyze?code=600000'+batch)return send({...payload,asOf:day});
     if(key==='/api/kline?code=600000&prefer=reported'+batch)
      return send({...payload,rows:[price],currentQuote:phase==='mismatch'?{...quote,quoteRecordId:'e'.repeat(64)}:quote});
     if(url.pathname==='/api/analyze'&&url.searchParams.get('view')==='issuer')return send(ok['/api/analyze?view=issuer&code=600000']);
    }
    if(key in ok)return route.fulfill({status:200,json:ok[key]});
    if(/\/api\/(?:test-push|lock\/forgot|lock\/pending-status)/.test(url.pathname))result.unexpected++;
    return route.fulfill({status:503,json:{error:'unavailable'}});
   });
   try{
    await p.goto(origin+'/nova/'+file+'#code=600000',{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>document.getElementById('btnRefresh').disabled===false&&document.getElementById('inCode').value==='600000'&&
        /22 池/.test(document.getElementById('metaPools').textContent));
    const fn=(k)=>calls.filter(x=>x===k).length;
    await p.waitForFunction(()=>!!document.querySelector('[data-issuer="600000"]'));
    out.atOpen=await shape(p);
    out.primaryReads=fn('/api/analyze?code=600000');out.issuerReads=fn('/api/analyze?view=issuer&code=600000');out.klineReads=fn('/api/kline?code=600000');
    out.devices=fn('/api/devices');out.waitingCalls=fn('/api/lock/pending-status');
    out.stateBeforePrimary=calls.indexOf('/api/state')>=0&&calls.indexOf('/api/state')<calls.indexOf('/api/analyze?code=600000');
    out.devicesAfterPools=out.devices===1&&calls.indexOf('/api/v6/matches')>=0&&calls.indexOf('/api/devices')>calls.indexOf('/api/v6/matches');
    const count=out.klineReads;
    await p.locator('#inCardId').fill('C06');await p.locator('#btnCard').click();
    await p.waitForFunction(()=>document.querySelector('#outCard').textContent.includes('FD024'));
    out.selectedFields=/consumed 2:FD024,FD025/.test(await p.locator('#outCard').textContent());
    out.noKlineReplay=fn('/api/kline?code=600000')===count;
    await p.locator('#inCode').fill('000001');await p.locator('#btnCard').click();
    await p.waitForFunction(()=>document.querySelector('#outCard').textContent.includes('FD024'));
    out.otherSecurityDeclined=/consumed 0\/未判定 2:FD024,FD025/.test(await p.locator('#outCard').textContent());
    await p.locator('#inCardPayload').fill('{}');await p.locator('#btnCardAll').click();
    await p.waitForFunction(()=>document.querySelectorAll('#outCard tr').length>=40);
    out.cardRows=await p.locator('#outCard tr').evaluateAll(rows=>new Set(rows.map(r=>r.cells[0]?.firstChild?.nodeValue?.trim()).filter(id=>/^C(?:0[1-9]|[123]\d|40)$/.test(id))).size);
    out.sameDestinations=await p.evaluate(async()=>{
      const {cardWorkspace}=await import('/nova/card-workspaces.mjs');
      const links=[...document.querySelectorAll('#outCard a[data-original-card]')];
      return links.length===40&&links.every((link,i)=>{
       const id='C'+String(i+1).padStart(2,'0');
       return link.dataset.originalCard===id&&link.getAttribute('href')===cardWorkspace(id,'edit');
      });
    });
    out.withOverview=await shape(p);
    out.narrowWideTable=await p.evaluate(()=>{
      const el=document.createElement('div'),table=document.createElement('table');
      el.className='fy-table-wrap';table.style.minWidth='2000px';table.insertRow().insertCell().textContent='local';el.append(table);document.querySelector('#outCard').append(el);
      const local=getComputedStyle(el).overflowX==='auto'&&el.scrollWidth>el.clientWidth;
      const contained=document.documentElement.scrollWidth===document.documentElement.clientWidth;
      const extra=el.scrollWidth-el.clientWidth;el.remove();return {local,contained,extra};
    });
    await p.evaluate(()=>{const x=document.createElement('div');x.id='overwide';x.style.width='2000px';x.textContent='wide';document.body.append(x)});
    out.wideControl=await shape(p);
    await p.evaluate(()=>{document.body.style.overflowX='hidden'});
    out.clippedControl=await shape(p);
    await p.evaluate(()=>{document.body.style.removeProperty('overflow-x');document.getElementById('overwide').remove()});
    phase='401';calls.length=0;
    await p.locator('#btnRefresh').click();
    await p.waitForFunction(()=>document.getElementById('metaMarket').textContent.includes('401'));
    out.lostAuthority=await p.evaluate(()=>({
     emptyCode:!document.querySelector('#inCode').value,emptyHash:!location.hash.includes('code='),
     chartFocusRemoved:document.querySelector('#chartFocus').hidden&&!document.querySelector('#chartFocusDate').children.length,
     resultsCleared:['outStock','outPools','outMarket'].every(id=>!document.getElementById(id).textContent.trim()),
     expired:/身份失效/.test(document.getElementById('globalMeta').textContent)}));
    out.onlyStateUpon401=calls.length===1&&calls[0]==='/api/state';
    phase='500';calls.length=0;await p.locator('#btnRefresh').click();
    await p.waitForFunction(()=>document.getElementById('metaMarket').textContent.includes('市场查询失败'));
    out.onlyStateUpon500=calls.length===1&&calls[0]==='/api/state';
    out.unavailableCleared=await p.evaluate(()=>document.querySelector('#metaPools').textContent.includes('市场未取到')&&!document.querySelector('#outStock').textContent);
    const visit=async(next,close)=>{
      phase=next;calls.length=0;
      await p.goto(origin+'/nova/'+file+'?fixture='+next+'#code=600000'+(close?'&scan='+id:''),{waitUntil:'domcontentloaded'});
      await p.waitForFunction(()=>document.querySelector('#btnRefresh').disabled===false&&
       /(新鲜度|查询失败|未绘制|核对|未载入)/.test(document.querySelector('#metaKline').textContent));
      return p.evaluate(()=>({
         stale:/新鲜度=stale（降级，不计当日依据）/.test(document.querySelector('#metaKline').textContent),
         archived:['metaStock','metaKline'].every(x=>document.getElementById(x).textContent.includes('新鲜度=收盘复盘（降级，不计当日依据）')),
         mismatch:document.querySelector('#metaStock').textContent.includes('原始报价不一致')&&document.querySelector('#metaKline').textContent.includes('未绘制'),
         failed:document.querySelector('#metaKline').textContent.includes('查询失败')}));
    };
    out.stale=(await visit('stale',false)).stale;
    out.archived=(await visit('archived',true)).archived;
    out.mismatch=(await visit('mismatch',true)).mismatch;
    out.done=true;
   }catch(e){out.done=false;out.failedAt=String(e.stack||'').split('\n').map(l=>l.match(/muse-browser[.]cjs:(\d+)/)?.[1]).find(Boolean)??null;
    out.error=e.name;out.calls={state:calls.filter(x=>x==='/api/state').length,total:calls.length};
    out.dom=await p.evaluate(()=>({hasData:!!document.querySelector('#btnRefresh'),hasMarket:!!document.querySelector('#metaMarket')?.textContent,marketEmpty:!document.querySelector('#outMarket')?.innerHTML,hiddenCard:!document.querySelector('#btnCard')?.offsetWidth})).catch(()=>null)}
   finally{await ctx.close()}
  }
 }finally{await b.close()}
 console.log(JSON.stringify(result,null,2));
 assert.equal(result.pages.length,4);
 for(const r of result.pages){
  assert.ok(r.done&&r.atOpen.width===r.width&&r.withOverview.width===r.width&&!r.atOpen.overflow&&!r.withOverview.overflow);
  assert.ok(!r.atOpen.globalCrop&&!r.withOverview.globalCrop&&r.narrowWideTable.local&&r.narrowWideTable.contained);
  assert.ok(r.stale&&r.archived&&r.mismatch);
  assert.ok([r.atOpen,r.withOverview].every(q=>q.shellWithinWidth&&!q.shortTargets&&q.refreshHeight>=44));
  assert.ok(r.wideControl.overflow>0&&r.clippedControl.globalCrop);
  assert.ok(!r.pageErrors&&r.stateBeforePrimary&&r.primaryReads===1&&r.issuerReads===1&&r.klineReads===1);
  assert.ok(r.devicesAfterPools&&!r.waitingCalls&&r.otherSecurityDeclined&&r.noKlineReplay&&r.selectedFields&&r.sameDestinations&&r.cardRows===40);
  assert.ok(r.onlyStateUpon401&&Object.values(r.lostAuthority).every(Boolean)&&r.onlyStateUpon500&&r.unavailableCleared);
 }
 assert.ok(!result.unexpected&&!result.outbound&&!result.writes);

})().catch(()=>{process.exitCode=1});
