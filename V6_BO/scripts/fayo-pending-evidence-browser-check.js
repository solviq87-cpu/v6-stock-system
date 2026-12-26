'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {chromium}=require('playwright');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const root=path.resolve(__dirname,'..');

function input(){
 const directory=process.env.FAYO_MARKET_EVIDENCE_REAL_DIR;
 if(directory){
  const em=JSON.parse(fs.readFileSync(path.join(directory,'limit-pool-live-probe.json'))),cls=JSON.parse(fs.readFileSync(path.join(directory,'cls-live-probe.json')));
  assert.equal(em.summary.poolMeta.providerComplete,true);assert.equal(cls.complete,true);
  assert.equal(em.summary.poolMeta.tradeDate,cls.tradeDate);
  return {kind:'recorded-provider-responses',day:cls.tradeDate,rows:em.rows,meta:em.summary.poolMeta,cls};
 }
 const day='2026-11-13',receivedAt=Date.now()-1000;
 const rows=['092501','092500','093000','103000'].map((firstSeal,index)=>({code:String(600101+index),name:'隔离样本'+index,
  src:'em',sector:'合成行业',tradeDate:day,sourceTradeDate:day,receivedAt,firstSeal,
  poolEvidence:{source:'em',scope:'eastmoney-limit-up-pool',tradeDate:day,receivedAt}}));
 const meta=require('../src/core/limit-review-pool').auditLimitPoolRows(rows,{totalCount:rows.length,tradeDate:day,receivedAt});
 return {kind:'isolated-fixture',day,rows,meta,cls:{source:'cls',status:'available',complete:true,tradeDate:day,receivedAt,
  totalCount:rows.length,fetchedCount:rows.length,uniqueCount:rows.length,items:rows.map(row=>({...row,source:'cls',src:'cls'}))}};
}

async function server(data,mode){
 const original=fs.readFileSync(path.join(root,'server.js'),'utf8'),anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 const styles=fs.readFileSync(path.join(root,'public/nova/index.html'),'utf8').match(/<link\b[^>]*rel="stylesheet"[^>]*>/g)||[];
 assert.ok(styles.length>0);assert.ok(styles.every(style=>style.includes('href="/nova/')));
 // 仅隔离副本回放已取得的供应商回执；生产源码不含数据注入或免鉴权入口。
 const injection=`
 {const replay=${JSON.stringify(data)};
 const rows=replay.rows;rows.poolMeta=replay.meta;
 em.fetchZTPool=async()=>rows;em.fetchKline=async()=>({rows:[]});dataTradeDay=async()=>replay.day;
 require('./src/core/cls-limit-up-pool').fetchClsLimitPool=async()=>replay.cls;
 const merged=require('./src/core/limit-review-pool').mergeLimitReviewPools({eastmoneyRows:rows,eastmoneyMeta:replay.meta,cls:replay.cls,tradeDate:replay.day});
 S.ztDay=replay.day.replaceAll('-','');S.ztReviewPool=merged.rows.map(row=>({...row,heldRecord:true,currentSourceConfirmed:false,sourceStatuses:Object.fromEntries((row.sources||[]).map(name=>[name,'retained']))}));
 S.ztReviewPoolMeta={...merged.meta,status:'retained',sources:merged.meta.sources.map(source=>({...source,status:'retained'}))};}
 `;
 const missingClock=data.rows.find(row=>row.firstSeal==='092501')?.code||data.rows[0].code;
 const currentSourceFailure=mode==='ENOSPC-current'?`S.ztReviewPool=S.ztReviewPool.map(row=>({...row,heldRecord:false,currentSourceConfirmed:true,
 sourceStatuses:Object.fromEntries((row.sources||[]).map(name=>[name,'available'])),firstSeal:row.code===${JSON.stringify(missingClock)}?null:row.firstSeal}));
 S.ztReviewPoolMeta={...S.ztReviewPoolMeta,status:'ready'};S.ztReviewPoolMeta.sources=S.ztReviewPoolMeta.sources.map(source=>({...source,status:'available'}));`:'';
 // The private writer rejects a symlink before staging. Exercise ENOSPC at
 // the actual write on the exclusively opened snapshot descriptor instead.
 const extraGuard=mode.startsWith('ENOSPC')?`
 {
  const io=require('node:fs'),target=require('node:path').join(process.cwd(),'ztPool_snapshot.json.tmp');
  const open=io.openSync,write=io.writeFileSync,close=io.closeSync;
  let stage=null;
  io.openSync=(file,flags,...rest)=>{
   const fd=open(file,flags,...rest);
   if(file===target&&flags==='wx')stage=fd;
   return fd;
  };
  io.closeSync=fd=>{if(fd===stage)stage=null;return close(fd);};
  io.writeFileSync=(file,...args)=>{
   if(stage!==null&&file===stage){
    if(process.platform==='linux'&&io.existsSync('/dev/full'))return write('/dev/full',...args);
    throw Object.assign(Error('no space left on device'),{code:'ENOSPC'});
   }
   return write(file,...args);
  };
 }`:'';
 const fixture=await createFixture({count:0,extraGuard,serverSource:original.replace(anchor,()=>anchor+'\n'+injection+currentSourceFailure)});
 let target=data.rows.find(row=>row.firstSeal==='092501')||data.rows[0];
 if(mode==='historical'){
  const previousDay=new Date(Date.parse(data.day+'T00:00:00Z')-86400000).toISOString().slice(0,10);
  target={...target,tradeDate:previousDay,sourceTradeDate:previousDay,poolDay:previousDay};
 }
 const harness=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FAYO 隔离资料核验</title>
 ${styles.join('\n')}<div id="notices" role="status"></div>
 <script type="module">
 import {createStockDrawer} from '/nova/market.js';
 const token=window.fixtureSession,target=${JSON.stringify(target)};
 const ctx={role:'edit',canEdit:true,signal:new AbortController().signal,navigate(){},notify(text){document.getElementById('notices').textContent=text;},
 findStock(code){return ctx.state.ztReviewPool.find(row=>row.code===code);},selectStock(){},
 async api(url,{method='GET',body,signal}={}){const response=await fetch(url,{method,signal,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});const result=await response.json();if(!response.ok||result.ok===false)throw Error(result.error||result.message||'请求失败');return result;},
 async refresh(){ctx.state=await ctx.api('/api/state');drawer.update({manual:true});}};
 ctx.state=await ctx.api('/api/state');const drawer=createStockDrawer(ctx);document.body.append(drawer.element);
 await drawer.open(target.code,{...target,poolDay:target.tradeDate});window.pendingEvidenceQa={ctx,drawer};
 </script>`;

 const ledger=path.join(fixture.tmp,'data','do-not-change-ledger.json');fs.mkdirSync(path.dirname(ledger),{recursive:true});fs.writeFileSync(ledger,'{"scope":"isolated-sentinel","cash":10000}');
 return {...fixture,harness,requestedDate:target.tradeDate,styleCount:styles.length,ledger,ledgerHash:crypto.createHash('sha256').update(fs.readFileSync(ledger)).digest('hex')};
}

async function run(){
 const data=input(),output=process.env.FAYO_PENDING_EVIDENCE_QA_DIR||fs.mkdtempSync(path.join(os.tmpdir(),'fayo-pending-evidence-'));
 fs.mkdirSync(output,{recursive:true});const report={dataKind:data.kind,tradeDate:data.day,realDevice:false,productionDeployed:false,results:[]};
 const browser=await chromium.launch({headless:true,executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const cases=[{width:1536,height:1000,mode:'success'},{width:390,height:844,mode:'success'},
   ...(process.platform==='linux'&&fs.existsSync('/dev/full')?[{width:390,height:844,mode:'ENOSPC'}]:[]),
   ...(data.kind==='isolated-fixture'?[{width:390,height:844,mode:'ENOSPC-current'},{width:390,height:844,mode:'historical'}]:[])];
  for(const example of cases){
   const fixture=await server(data,example.mode),context=await browser.newContext({viewport:{width:example.width,height:example.height},serviceWorkers:'block'}),page=await context.newPage();
   const errors=[],posts=[];page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname==='/api/refresh')posts.push(request.postDataJSON());});
   try{
    const snapshot=path.join(fixture.tmp,'ztPool_snapshot.json');fs.writeFileSync(snapshot,'original-snapshot');
    const entry='http://127.0.0.1:'+fixture.port+'/nova/pending-review-qa.html';
    await page.addInitScript(token=>{window.fixtureSession=token;},fixture.token);
    await page.route(entry,r=>r.fulfill({body:fixture.harness,contentType:'text/html'}));
    await page.goto(entry);
    assert.ok(await page.evaluate(expected=>document.styleSheets.length===expected,fixture.styleCount),'必须加载正式入口全部本地样式后再认证界面');
    await page.getByRole('button',{name:'带动性',exact:true}).click();
    await page.locator('[data-sector-leadership="pending"]').waitFor();
    const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/refresh');
    await page.locator('[data-verify-review]').evaluate(button=>{button.click();button.click();});
    const received=await response,result=await received.json();assert.equal(received.status(),200);
    if(example.mode==='success'){
     assert.equal(result.reviewVerification.status,'available');
     await page.waitForFunction(()=>document.querySelector('[data-sector-leadership]')?.dataset.sectorLeadership!=='pending');
     assert.equal(JSON.parse(fs.readFileSync(snapshot)).reviewMeta.verification.status,'available');
     assert.equal(await page.locator('[data-verify-review]').count(),0);
     assert.ok((await page.locator('[data-leadership-panel]').innerText()).includes('09:25:01'));
    }else if(example.mode.startsWith('ENOSPC')){
     assert.equal(fs.existsSync(snapshot+'.tmp'),false,'failed private stage removed');
     assert.equal(result.reviewVerification.status,'failed');assert.match(result.reviewVerification.reason,/磁盘空间不足/);
     await page.getByText(/磁盘空间不足/).first().waitFor();assert.equal(fs.readFileSync(snapshot,'utf8'),'original-snapshot');
     assert.equal(await page.locator('[data-sector-leadership]').getAttribute('data-sector-leadership'),'pending');
     if(example.mode==='ENOSPC-current')await page.locator('[data-review-verification-error]').waitFor();
    }else{
     assert.equal(result.reviewVerification.status,'not-current-date');assert.equal(result.reviewVerification.requestedDate,fixture.requestedDate);
     await page.getByText('该日不在当前批次',{exact:true}).waitFor();
     assert.equal(fs.readFileSync(snapshot,'utf8'),'original-snapshot');assert.equal(await page.locator('[data-verify-review]').count(),0);
    }
    assert.equal(posts.length,1,'重复点击只产生一次核验请求');assert.equal(posts[0].module,'review-evidence');assert.equal(posts[0].tradeDate,fixture.requestedDate);
    const invalid=await fixture.request('/api/refresh','POST',{module:'review-evidence',tradeDate:'invalid-date'},fixture.token);
    assert.equal(invalid.status,400);assert.equal(invalid.body.ok,false);
    const retired=await fixture.request('/api/refresh','POST',{module:'review-evidence',tradeDate:fixture.requestedDate},fixture.viewerToken);
    assert.equal(retired.status,403);assert.equal(retired.body.locked,true);
    const state=await fixture.request('/api/state','GET',null,fixture.token);assert.deepEqual(state.body.ztPool,[],'只读补采不能填充策略池');
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(fixture.ledger)).digest('hex'),fixture.ledgerHash);
    assert.deepEqual(errors,[]);assert.equal(await page.locator('[data-leadership-panel]').evaluate(node=>node.scrollWidth>node.clientWidth+1),false);
    await page.screenshot({path:path.join(output,example.mode+'-'+example.width+'.png'),fullPage:true});
    report.results.push({...example,http:received.status(),verification:result.reviewVerification.status,posts:posts.length,ledgerUnchanged:true,strategyPoolUnchanged:true});
   }catch(error){
    await page.screenshot({path:path.join(output,'failed-'+example.mode+'-'+example.width+'.png')}).catch(()=>{});
    error.message+='; scenario='+example.mode+'; pageErrors='+errors.join(' | ');throw error;
   }finally{await context.close();await fixture.close();}
  }
  await require('../tests/helpers/drawer-history-receipt-browser.cjs')({browser});
 }finally{await browser.close();}
 fs.writeFileSync(path.join(output,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({...report,output}));
}
run().catch(error=>{console.error(error);process.exitCode=1;});
