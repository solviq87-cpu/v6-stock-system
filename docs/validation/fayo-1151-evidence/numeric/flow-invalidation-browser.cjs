// Run from V6_BO in a network namespace with loopback only. Temporary original owner fixture.
// Market packets are controlled signed counterexamples. Never use this as a provider or price receipt.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createFixture}=require(path.resolve('tests/helpers/v6-studio-fixture.js'));
const out=process.argv[2],date='2026-12-18',stamp=Date.parse(date+'T10:00:00+08:00');
const report={fixtureOnly:true,actualProviderCalls:0,sentNotifications:0,complete:false,widths:[]};
(async()=>{
 let app,browser;
 try {
  app=await createFixture();
  browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  const origin='http://127.0.0.1:'+app.port;
  for(const width of [1366,390]){
   const context=await browser.newContext({viewport:{width,height:width===390?844:960},isMobile:width===390,hasTouch:width===390,serviceWorkers:'block'});
   const v={width,errors:[],localState:[],deniedWrites:0,externalAborted:0,syntheticSina:0,syntheticMoneyFlow:0,cspRefusals:0};
   report.widths.push(v);
   let reversed=false,adverse=null;
   await context.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit')},app.token);
   const cors={'access-control-allow-origin':origin,'cache-control':'no-store'};
   await context.route('**/*',async route=>{
     const req=route.request(),u=new URL(req.url());
     if(u.origin===origin){
       if(req.method()!=='GET'){v.deniedWrites++;return route.abort();}
       return route.continue();
     }
     if(req.method()!=='GET'||req.headers().authorization||req.headers()['x-qd-token']){
       v.errors.push('Unexpected outbound method or authentication header');return route.abort();
     }
     if(u.hostname==='hq.sinajs.cn'&&u.pathname==='/list=sh600000'){
       v.syntheticSina++;
       const body='var hq_str_sh600000="PF,10.00,9.90,10.10,10.20,9.80,10.09,10.10,123456,1234567.89,'+'0,'.repeat(20)+date+',09:59:55,00";';
       return route.fulfill({status:200,headers:cors,body,contentType:'text/plain'});
     }
     if(u.hostname==='money.finance.sina.com.cn'&&u.pathname.endsWith('MoneyFlow.ssl_qsfx_zjlrqs')&&u.searchParams.get('daima')==='sh600000'){
       v.syntheticMoneyFlow++;
       const data=[{opendate:date,daima:'sh600000',trade:'10.10',netamount:'3000000',ratioamount:'0.03',
         r0_net:reversed?'2000000':'-2000000',r0_ratio:reversed?'0.02':'-0.02',turnover:'150',...adverse}];
       return route.fulfill({status:200,headers:cors,json:data});
     }
     v.externalAborted++;return route.abort();
   });
   const page=await context.newPage();page.setDefaultTimeout(22000);
   page.on('pageerror',e=>v.errors.push(e.name));
   page.on('console',entry=>{if(/content security policy/i.test(entry.text()))v.cspRefusals++;});
   page.on('response',r=>{if(new URL(r.url()).pathname==='/api/state')v.localState.push(r.status());});
   await page.clock.setFixedTime(new Date(stamp));
   await page.goto(origin+'/nova/muse-live.html',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>document.querySelector('#pillRole')?.textContent.includes('所有者'));
   v.ownerConfirmed=true;
   await page.locator('#inCode').fill('600000');
   v.cases=[];
   for(const flip of [false,true]){
    reversed=flip;
    const prior=v.syntheticMoneyFlow;
    await page.locator('#btnCoreChain').click();
    await page.waitForFunction(()=>/核心链 代码=600000/.test(document.querySelector('#outCoreChain').textContent));
    const rr=await page.locator('#outCoreChain').innerText();
    const record={positive:flip,fundText:rr.match(/fundFlow:[^;\n]*?(?= 阶段:|;|\n|$)/u)?.[0]??null,decisionGate:rr.match(/usableForDecision=\w+/)?.[0]??null,
       singleFetch:v.syntheticMoneyFlow-prior===1,wrongTier:/大单净\(派生\)|主力净3000000元/.test(rr)};
    v.cases.push(record);
    if(!flip&&record.fundText){
      const rect=await page.locator('#outCoreChain').evaluate((panel,needle)=>{
        const node=panel.firstChild, pos=node?.textContent.indexOf(needle);
        if(!node||pos<0)throw Error('no visible original flow details');
        const range=document.createRange();range.setStart(node,pos);range.setEnd(node,pos+needle.length);
        const r=range.getBoundingClientRect(),root=document.documentElement;
        return {x:0,y:Math.floor(r.top+scrollY)-44,width:root.clientWidth,height:Math.ceil(r.height)+88,
          panelOverflow:panel.scrollWidth-panel.clientWidth,rootOverflow:root.scrollWidth-root.clientWidth};
      },record.fundText);
      v.flowBounds=rect;
      const {x,y,width:visibleWidth,height}=rect;
      await page.screenshot({path:out+'-'+width+'.png',fullPage:true,clip:{x,y,width:visibleWidth,height}});
    }
    assert.equal(record.singleFetch,true);
    assert.ok(record.fundText?.startsWith('fundFlow:主力净'+(flip?'':'-')+'2000000元'));
    assert.ok(record.fundText?.includes('全部四档净3000000元')&&record.fundText?.includes('不进信号'));
    assert.equal(record.wrongTier,false);assert.equal(record.decisionGate,'usableForDecision=false');
   }
   v.badCases=[];
   for(const invalid of [{withdrawn:true},{symbol:'sz000001'},{trade:'13.25'}]){
     adverse=invalid;
     const prior=v.syntheticMoneyFlow;
     await page.locator('#btnCoreChain').click();
     await page.waitForFunction(()=>/核心链 代码=600000/.test(document.querySelector('#outCoreChain').textContent));
     const text=await page.locator('#outCoreChain').innerText();
     const rec={case:Object.keys(invalid)[0],singleFetch:v.syntheticMoneyFlow-prior===1,
       showsMain:/主力净-?\d+元/u.test(text),hasMissing:/缺失项:[^\n]*fundFlow/u.test(text),decisionBlocked:text.includes('usableForDecision=false')};
     v.badCases.push(rec);
     assert.equal(rec.singleFetch,true);assert.equal(rec.showsMain,false);assert.equal(rec.decisionBlocked,true);assert.equal(rec.hasMissing,true);
   }
   assert.deepEqual(v.errors,[]);assert.equal(v.deniedWrites,0);assert.ok(v.localState.includes(200));
   await context.close();
  }
  report.complete=true;
 } catch(e) { report.failure={name:e.name,where:(e.stack||'').split('\n').find(x=>x.includes('flow-page.cjs:'))?.trim()||'fixture startup or original page'};
  process.exitCode=1;
 } finally {await browser?.close();await app?.close();fs.writeFileSync(out+'.json',JSON.stringify(report,null,2)+'\n');}
})();
