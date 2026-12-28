#!/usr/bin/env node
'use strict';
// #168 FN011 C20. Run under isolated loopback with Chromium and no default
// route. Only the server's stock state is seeded, as in the native home
// readout test. No counter, lookup, network response or UI is substituted.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createRequire}=require('node:module'),req=createRequire(path.resolve('server.js'));
const file=path.resolve('tests/reference-strategy-stats.test.js'),src=fs.readFileSync(file,'utf8'),end=src.indexOf("\ntest('");
assert.ok(end>0);
const {scanEvidenceFor,buildReferenceStrategyStats:stats}=Function('require',src.slice(0,end)+
 '\nreturn {scanEvidenceFor,buildReferenceStrategyStats}')(createRequire(file));
const day='2026-12-24',time=Date.parse(day+'T10:05:00+08:00');
function setup(){
 const rows=['rule14','bazi','gpt','python'].map((strategy,i)=>({code:String(600001+i),strategy}));
 const scan={published:rows.length,day,receivedAt:time-2000,finishedAt:time-1000,
  snapshotVersion:'c'.repeat(64),scanEvidence:scanEvidenceFor(day,rows.length),strategyAttribution:stats(rows,time-1000)};
 return {rows,scan};
}

const {createFixture}=req('./tests/helpers/v6-studio-fixture');
const {chromium}=req('playwright');
const endpoint='/api/reference-strategy-stats';
const stages=['row','frozen','item','scan','funnel'];
function seeded(scenario){
 const {rows,scan}=setup();
 if(scenario==='price'){rows[0].price=11;rows[1].score=90;}
 if(scenario==='absent')rows[0].strategy=null;
 const [stage,layer,key]=scenario.split('/');
 if(key){
  let subject={row:rows[0],frozen:scan.strategyAttribution,item:scan.strategyAttribution.items.rule14,
    scan,funnel:scan.scanEvidence}[stage];
  if(layer!=='root')for(const part of layer.split('.'))subject=subject[part]??={};
  subject[key]=key.endsWith('At')?time+86400000:true;
 }
 return {rows,scan};
}
const source=fs.readFileSync('server.js','utf8'),hook='function handle(req, res, u, body) {';
assert.equal(source.split(hook).length,2);
const seed=hook+'\n'+
 " if(u.pathname==='/api/reference-strategy-stats'){\n"+
 " const file=path.join(__dirname,'attribution-test.json');\n"+
 " if(fs.existsSync(file)){const state=JSON.parse(fs.readFileSync(file,'utf8'));S.candidatePool=state.rows;S.candidateScanReceipt=state.scan;}\n }\n";
const report={isolated:true,synthetic:true,external:0,writes:0,errors:0,controls:0,adverse:0,denied:0,hits:[],surfaces:[]};
let at='init';
async function main(){
 const host=await createFixture({count:0,serverSource:source.replace(hook,seed),clockOffsetMs:time-Date.now()});
 const plant=name=>fs.writeFileSync(path.join(host.tmp,'attribution-test.json'),JSON.stringify(seeded(name)),{mode:0o600});
 const origin='http://127.0.0.1:'+host.port;
 let browser;
 try{
  plant('original');
  const denied=await host.request(endpoint,'GET',null,host.viewerToken);
  assert.equal(denied.status,403);report.denied++;
  async function read(scenario,control=false){
   at=scenario;plant(scenario);
   const r=await host.request(endpoint);
   assert.equal(r.status,200);assert.equal(r.body.ok,true);
   assert.equal(r.body.candidatePoolSize,4);
   assert.ok(!r.raw.includes(host.token)&&!r.raw.includes(host.tmp));
   if(control){
    report.controls++;
    assert.equal(r.body.attributionBinding,'matched');
    assert.deepEqual(Object.values(r.body.items).map(i=>i.count),[1,1,1,1]);
    assert.equal(r.body.explicitUnique,4);
   }else{
    report.adverse++;
    if(r.body.attributionBinding==='matched')report.hits.push(scenario);
   }
  }
  await read('original',true);await read('price',true);
  await read('absent');
  for(const stage of stages){
   for(const layer of ['root','feed.quality','sourceReceipt.quality']){
    for(const key of ['revoked','withdrawn','firstKnownAt'])await read([stage,layer,key].join('/'));
   }
   await read('restored',true);
  }
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  for(const width of [1440,390]){
   const ctx=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block'});
   const page=await ctx.newPage();
   const group={width,controls:0,adverse:0,hits:[]};report.surfaces.push(group);
   page.setDefaultTimeout(18000);
   page.on('pageerror',()=>report.errors++);
   await page.addInitScript(token=>{localStorage.qd_device=token;localStorage.qd_role='edit';},host.token);
   await page.route('**/*',r=>{
    const request=r.request();
    if(new URL(request.url()).origin!==origin){report.external++;return r.abort();}
    if(request.method()!=='GET'){report.writes++;return r.abort();}
    return r.continue();
   });

   const btn=page.getByRole('button',{name:'读取独立归属',exact:true}).first();
   const badge=page.locator('dt').filter({hasText:/^归属批次$/}).first().locator('xpath=following-sibling::dd');
   let first=true;
   for(const scenario of ['original','row/root/withdrawn','frozen/root/revoked','item/root/revoked','funnel/root/withdrawn','restored']){
    at=scenario+'-'+width;plant(scenario);
    const response=page.waitForResponse(r=>new URL(r.url()).pathname===endpoint);
    if(first){first=false;await page.goto(origin+'/nova/index.html#/lab/strategies',{waitUntil:'domcontentloaded'});}
    else await btn.click();
    const r=await response;assert.equal(r.status(),200);const p=await r.json();
    await badge.waitFor({state:'attached'});
    const matched=(await badge.innerText()).includes('已核对原始证券与策略标注');
    assert.equal(matched,p.attributionBinding==='matched');
    if(!scenario.includes('/')){group.controls++;assert.equal(matched,true);}
    else{group.adverse++;if(matched)group.hits.push(scenario);}
   }
   await ctx.close();
  }
  assert.equal(report.errors+report.external+report.writes,0);
  assert.equal(report.hits.length,0);
  assert.ok(report.surfaces.every(s=>s.hits.length===0));
 }finally{await browser?.close();await host.close();}
}
main().catch(e=>{report.at=at;report.reason=e.name;report.line=e.stack?.match(/attribution_revoke\.cjs:\d+/)?.[0];process.exitCode=1;})
.finally(()=>console.log(JSON.stringify(report)));
