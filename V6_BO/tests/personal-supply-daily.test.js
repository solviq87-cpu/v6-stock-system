'use strict';
// Offline-only. The transport is always injected. The source catalog and
// production lease are never edited. Use the original exchange test sheets.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {createDailySupply}=require('../src/selection/supply-daily');
const access=require('../src/selection/market-intake');
const {archiveBook}=require('../src/server/personal-daily-store');
const {scan}=require('../src/selection/scan');
const {readResearchEvidenceBundle}=require('../src/core/research-evidence-bundle');
const day='2026-12-02',at=hm=>Date.parse(day+'T'+hm+':00+08:00'),now=at('16:00');
function workspace(t){
 t.mock.timers.enable({apis:['Date'],now});
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'daily-intake-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const target=path.join(root,'data','exchange-roster');
 fs.mkdirSync(target,{recursive:true,mode:0o700});
 const file=fs.readFileSync(path.join(__dirname,'product-market-scope.test.js'),'utf8').replace(/\r\n/g,'\n');
 const prepare=file.match(/const prepare=String\.raw\x60([\s\S]*?)\n\x60;/)[1];
 assert.equal(createHash('sha256').update(prepare).digest('hex'),'b17055665c0b93ae49d22ea32008872027dc52eb0e1a2e3728cfdd32dd9dbdc8');
 const script=path.resolve(__dirname,'../scripts/exchange-roster.py');
 execFileSync(process.env.V6_MODEL_PYTHON||'python3',['-I','-B','-c',prepare,script,target,day]);
 for(const file of fs.readdirSync(path.join(target,day)))fs.chmodSync(path.join(target,day,file),0o600);
 const {securities}=JSON.parse(fs.readFileSync(path.join(target,day,'roster.json')));
 const dates=archiveBook(now).dates.filter(d=>d<=day).slice(-40);
 const calls=[];
 function response(target){
  const url=new URL(target);
  const id=url.searchParams.get('secid'),code=id.slice(2);
  calls.push(code);
  const klines=dates.map(date=>date+',10,10,10.1,9.9,10000,10000000,2,0,0,4');
  const data={code,name:securities[code][1],market:Number(id[0]),klines};
  return {status:200,raw:Buffer.from(JSON.stringify({rc:0,data}))};
 }
 return {root,calls,response};
}

test('owner and catalog vetoes precede every request. The first result reaches scan before pass completion and survives restart',async t=>{
 const {root,calls,response}=workspace(t);
 const start=()=>createDailySupply(root,{requestJson:async url=>response(url)});
 const pass=start(),check=()=>true,progress=[];
 const changed=()=>progress.push(scan(root,now).steadyUp.scope);
 const focus=['600007','920001','920001'];
 const opts={check,changed,focus};
 assert.equal(access.permitted(),false);
 assert.equal((await pass.poll(opts)).status,'standby');
 t.mock.method(access,'permitted',()=>true);
 assert.equal((await pass.poll({check:()=>false})).status,'standby');
 assert.equal((await createDailySupply(root,{clock:()=>at('15:09'),requestJson:response}).poll(opts)).status,'standby');
 assert.deepEqual(calls,[]);
 const result=await pass.poll(opts);
 assert.equal(result.status,'finished-pass',JSON.stringify(result));
 assert.equal(result.archived,5);
 assert.equal(calls[0],'920001');
 assert.equal(new Set(calls).size,5);
 assert.deepEqual(progress,[1,5]);
 assert.equal((await start().poll(opts)).existing,5);
 assert.equal(calls.length,5);
 const b=readResearchEvidenceBundle(path.join(root,'data','stock-research-evidence'),
  {symbol:calls[0],provider:'eastmoney',asOf:now});
 assert.equal(b.history.sourceTimestamp,null);
 assert.equal(b.canNotify,false);
 assert.equal(b.researchOnly,true);
 assert.equal(b.sourceRefs[0].sha256,b.history.rawHash);
 assert.equal(scan(root,now).view.coverage.completeDaily,false);
});

test('lease lost mid-response prevents publication, new owner pauses on a supplier denial',async t=>{
 const {root,calls,response}=workspace(t);
 t.mock.method(access,'permitted',()=>true);
 let active=true;
 const pass=createDailySupply(root,{requestJson:async url=>{active=false;return response(url);}});
 assert.equal((await pass.poll({check:()=>active})).status,'standby');
 assert.equal(calls.length,1);
 assert.equal(fs.existsSync(path.join(root,'data','stock-research-evidence')),false);
 const retry=createDailySupply(root,{requestJson:async url=>({...response(url),status:429})});
 const options={check:()=>true};
 assert.equal((await retry.poll(options)).status,'supplier-restricted');
 await retry.poll(options);
 assert.equal(calls.length,2);
 assert.equal(fs.existsSync(path.join(root,'data','stock-research-evidence')),false);
});

test('the existing owner market poll starts the dated pass without a page or a continuous-session fetch',async t=>{
 const {root,calls,response}=workspace(t);
 // Replace only this test's provider wire and permission reader. Keep the
 // real scheduler, storage, daily window, receipt replay and scan function.
 t.mock.method(access,'permitted',()=>true);
 const moduleUnderTest=require('../src/selection/supply-daily');
 t.mock.method(moduleUnderTest,'createDailySupply',(app,options)=>
  createDailySupply(app,{...options,requestJson:async url=>response(url)}));
 const {marketCycle}=require('../src/server/personal-market');
 let owner=false,offHoursRequests=0;
 const reject=async()=>{offHoursRequests++;throw Error('unexpected continuous session');};
 const scheduler=marketCycle(root,{clock:()=>now,owner:()=>owner,permission:()=>true,
  baseRead:reject,focusRead:reject,focus:()=>['300001']});
 const progress=[];
 const changed=()=>progress.push(scan(root,now).steadyUp.scope);
 scheduler.poll(()=>true,changed);
 await scheduler.settled();
 assert.equal(calls.length,0);
 owner=true;
 scheduler.poll(()=>true,changed);
 scheduler.poll(()=>true,changed);
 await scheduler.settled();
 assert.equal(offHoursRequests,0);
 assert.equal(calls.length,5);
 assert.equal(calls[0],'300001');
 assert.deepEqual(progress,[1,5]);
 assert.equal(scheduler.status().daily.archived,5);
});
