'use strict';
const {fixture,start,page,root,check}=require('../app.cjs');
const {execFileSync}=require('node:child_process'),path=require('node:path'),fs=require('node:fs');
const assert=require('node:assert/strict');
const sha='b2704df11009c71d2f2a99e7f50339cf87352e5b';
const patched=process.argv.includes('--patch');
const holdings={capital:100000,maxPosPct:70,stopPct:-8,reducePct:-4,takePct:15,items:[
 {code:'600001',name:'隔离乙',shares:1000,cost:10,locked:true,mute:true},
 {code:'600009',name:'缺价样本',shares:300,cost:9.8,locked:false,mute:false}]};
const watch={schemaVersion:1,items:[{code:'600001',name:'隔离乙'},{code:'600002',name:'隔离自选',condition:{direction:'above',price:11.2,approachDistance:.05,expiresAt:Date.parse('2026-12-29T14:58:00+08:00')}}]};
const extraGuard=`
{
 const fs=require('fs'),path=require('path');
 if(!path.basename(__dirname).startsWith('v6-studio-')||process.env.V6_USER_SETTINGS_DIR!==__dirname)throw Error('disposable fixture only');
 fs.writeFileSync(path.join(__dirname,'holdings.json'),JSON.stringify(${JSON.stringify(holdings)}),{mode:0o600,flag:'wx'});
 fs.mkdirSync(path.join(__dirname,'data'),{recursive:true,mode:0o700});
 fs.writeFileSync(path.join(__dirname,'data/fast-stock-watch.json'),JSON.stringify(${JSON.stringify(watch)}),{mode:0o600,flag:'wx'});
}`;
async function focus(x){
 const source=fs.readFileSync(path.resolve(__dirname,'../../fayo-1151-evidence/c03-boundary/replay/readback.cjs'),'utf8');
 const fns=require(root+'/src/core/candidate-scan-coverage');
 const rows=Function('assert','scanCoverage','reconcileScanCoverage','buildScanEvidence','validateScanEvidence','day',
  source.slice(source.indexOf('function changes('),source.indexOf('\n(async()=>'))+'\nreturn changes;')(
  assert,fns.scanCoverage,fns.reconcileScanCoverage,fns.buildScanEvidence,fns.validateScanEvidence,'2026-12-29');
 const extra=rows(2,x.now(),'600001');delete extra.idxRt;
 await x.publish({extra});
}
const pick=(o,keys)=>Object.fromEntries(keys.map(k=>[k,o?.[k]??null]));
async function main(){
 check();assert.equal(execFileSync('git',['diff','--name-only',sha,'--','V6_BO'],{cwd:root,encoding:'utf8'}),'');
 const x=await fixture({extraGuard}),out={sha,patched,fixtureOnly:true,inputs:{holdings,watch},steps:[]};
 let b,a;
 try{
  if(patched)execFileSync('git',['apply','-p2',path.join(__dirname,'detail.patch')],{cwd:x.tmp});
  b=await start('chromium');await focus(x);
  a=await page(x,b,390);
  const {p}=a;
  const tap=async s=>p.locator(s).first().tap();
  const text=async s=>(await p.locator(s).first().innerText()).replace(/\s+/g,' ').trim();
  const active=()=>p.locator('.view.active').getAttribute('id');
  await a.open('/m');
  const w=(await x.request('/api/fast-stock-moves/watch')).body,h=(await x.request('/api/holdings?view=declared')).body;
  assert.deepEqual(w.items,watch.items);
  assert.equal(h.summary.capital,100000);
  assert.equal(h.summary.positionPct,null);
  const known=h.items.find(r=>r.code==='600001'),unknown=h.items.find(r=>r.code==='600009');
  assert.equal(known.cost,10);assert.equal(known.shares,1000);
  assert.equal(known.muted,true);assert.equal(known.locked,true);
  assert.equal(unknown.price,null);assert.equal(unknown.profitAmt,null);
  if(known.price!=null){
   assert.equal(known.price,10.2);assert.equal(known.profitAmt,200);assert.equal(known.floatPct,2);
  }
  out.unauthenticated=[];
  for(const url of ['/api/holdings?view=declared','/api/fast-stock-moves/watch','/api/risk-workbench?account=pool']){
   const resp=await x.request(url,'GET',null,'');
   const privateData=/600001|600002|600009|隔离自选|缺价样本/.test(resp.raw);
   assert.equal(privateData,false);
   out.unauthenticated.push({url,status:resp.status,ok:resp.body?.ok,privateData});
  }
  out.receipts={watch:pick(w,['ok','items','limit']),declared:{...pick(h,['ok','valuationStatus','level','error']),
   summary:pick(h.summary,['capital','market','profit','floatPct','positionPct','dayPnl']),config:pick(h.cfg,['maxPosPct']),
   items:h.items?.map(r=>pick(r,['code','shares','cost','price','profitAmt','floatPct','weight','muted','locked','canTrade','brokerVerified','valuationOnly']))}};
  out.steps.push({screen:await active(),focus:await text('#homeFocusNote'),home:(await text('#homeHoldings')).slice(0,145)});
  await tap('#homeExtras [data-anchor="poolTabs"]');
  await p.locator('[data-pool-key=focused].active').waitFor();
  await p.waitForFunction(()=>document.querySelector('#poolStamp').textContent!=='读取中');
  out.steps.push({screen:await active(),pool:await text('#poolStamp'),body:(await text('#poolList')).slice(0,295)});
  await p.locator('#poolList .face-quote').first().waitFor();
  {
   await tap('#poolList .face-quote');await p.locator('#view-stock.active').waitFor();
   assert.equal(await text('#stockCode'),'600001');out.steps.push({screen:await active(),code:await text('#stockCode')});
   await tap('#stockBack');await p.locator('#view-opp.active').waitFor();out.steps.push({back:await active()});
  }
  await tap('.bottomnav [data-go=assets]');
  await p.locator('#view-assets.active').waitFor();
  const risk=async()=>({screen:await active(),rows:await text('#holdingRows'),terms:(await text('[data-declaration-terms="08"]')).slice(0,250),mute:await text('#holdingMute08'),
   capital:await text('#riskCapital'),cap:await text('#riskTotalCap'),exposure:await text('#riskExposure'),read:await text('#riskReadAt'),center:(await text('#riskCenterBox')).slice(0,180)});
  out.steps.push(await risk());
  async function detail(selector,expected,origin){
   await tap(selector);
   if(patched){
    await p.waitForFunction(c=>document.querySelector('#view-stock.active')&&document.querySelector('#stockCode').textContent===c,expected);
    out.steps.push({from:origin,detail:await active(),code:await text('#stockCode')});
    await tap('#stockBack');await p.locator('#'+origin+'.active').waitFor();
    out.steps.push({back:await active()});
   }else{
    const view=await active();assert.equal(view,origin);
    out.steps.push({from:origin,afterNameTap:view,detailLinks:await p.locator((origin==='view-push'?'#selfSubList':'#holdingRows')+' [data-stock]').count()});
   }
  }
  await detail('#holdingRows tr:first-child '+(patched?'[data-stock]':'b'),'600001','view-assets');
  const r=p.waitForResponse(r=>r.url().includes('/api/holdings?view=declared'));
  await tap('#riskReload');await r;
  await p.waitForFunction(()=>!document.querySelector('#riskReload').disabled);
  out.steps.push(await risk());
  await tap('.bottomnav [data-go=home]');
  const home=p.locator('#homeHoldings .face-quote').filter({hasText:'600001'});
  await home.waitFor();
  {
   await home.tap();await p.locator('#view-stock.active').waitFor();
   out.steps.push({homeDetail:await active(),code:await text('#stockCode')});
   await tap('#stockBack');await p.locator('#view-home.active').waitFor();out.steps.push({back:await active()});
  }
  await tap('#searchBtn');await p.locator('#searchInput').fill('自选监控');
  await tap('#searchResults [data-anchor=selfSubCard]');await p.locator('#selfSubCard').waitFor();
  const watchRead=p.waitForResponse(r=>r.url().includes('/api/fast-stock-moves/watch'));
  await p.getByRole('button',{name:'重新读取自选'}).tap();await watchRead;
  out.steps.push({screen:await active(),watch:await text('#selfSubList')});
  assert.match(await text('#selfSubList'),/11.2 元.*0.05 元.*14:58:00/);
  await detail('#selfSubList '+(patched?'[data-stock]':'b'),'600001','view-push');
  assert.equal(a.blocked.length,0);assert.equal(a.errors.length,0);
  out.blocked=a.blocked;out.errors=a.errors;out.paths=[...new Set(a.hits.map(r=>r.path).filter(s=>/holdings|risk|watch|analyze/.test(s)))];
 }finally{
  await a?.close();await b?.close();await x.close();process.stdout.write(JSON.stringify(out,null,2)+'\n');
 }
}
main().catch(e=>{console.error(e);process.exitCode=1});
