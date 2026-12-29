'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const {createFixture}=require('./helpers/v6-studio-fixture');
const catalog=require('../config/six-photo-sources.json');
const day='2026-12-29',code='600000',name='浦发银行',at=s=>Date.parse(day+'T'+s+'+08:00');
// Local fixtures only. No permission file changes and no physical transport.
// The isolated HTTP child below always reads the original shipping catalog.
const input=require('../src/core/bounded-evidence-json'),readJson=input.readBoundedJson;
let permit=[];
input.readBoundedJson=(file,options)=>{
 const data=readJson(file,options);
 if(/data-source-(catalog|registry-2026)\.json$/.test(file))for(const row of data.sources){
  if(permit.includes(row.id))row.access=file.endsWith('catalog.json')?'enabled-private-research':'guarded-research';
 }
 return data;
};
const {createDrawerMinutes}=require('../src/research/drawer-minutes');
input.readBoundedJson=readJson;
function temporary(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-minutes-test-'));
 const file=path.join(dir,'native.json'),clockFile=path.join(dir,'clock');
 const old={...process.env};
 delete process.env.V6_LOCAL_READONLY_MARKET;delete process.env.V6_SIX_PHOTO_FILE;delete process.env.V6_MINUTE_RECEIPT_DIR;
 t.after(()=>{
  for(const key of ['V6_LOCAL_READONLY_MARKET','V6_SIX_PHOTO_FILE','V6_MINUTE_RECEIPT_DIR']){
   if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key];
  }
  permit=[];fs.rmSync(dir,{recursive:true,force:true});
 });
 return {dir,file,clockFile,save(data){fs.writeFileSync(file,JSON.stringify(data),{mode:0o600});}};
}
function original(hhmm){
 return {date:day,time:'20261229'+hhmm+'00000',code:'sh.'+code,open:'10',high:'12',low:'9',close:'11',
  volume:'300',amount:'3300',adjustflag:'3'};
}
function report(rows=['0935','0940','0945','0950','0955','1000','1005','1010','1015'].map(original),observedAt=at('10:16:09')){
 return {schemaVersion:1,mode:'six-photo-source-backups',scope:catalog.scope,code,start:day,end:day,
  generatedAt:observedAt+234,canTrade:false,verifiedLive:false,paidServicesUsed:false,
  sources:catalog.entries.map(e=>({...e,status:'unavailable',observedAt,instrument:{kind:e.kind==='fund-nav'?'fund':'stock',code:e.kind==='fund-nav'?'161725':code},
   ...(e.id==='baostock.minute'?{sdkVersion:'0.9.4',requestAttempted:true,status:'returned',
    data:{records:rows,columns:Object.keys(original('0935')),truncated:false}}:{})}))};
}
function drawer({clock=()=>at('10:17:00'),session=d=>d===day,archiveRoot,reader,...overrides}={}){
 const roster={day,codes:new Set([code]),sha256:'a'.repeat(64),identity:{verifiedMembership:true},receivedAt:at('08:31:10'),names:new Map([[code,name]])};
 const intraday={primary:()=>true,authority:()=>0,rosterFor:()=>roster,request:async()=>{throw Error('no physical requests');},...overrides};
 const read=createDrawerMinutes({clock,archiveRoot,session,reader,intraday});
 return (authorized=()=>true,symbol=code,date=day)=>read(symbol,date,authorized);
}
test('10:17 China local HTTP consumes private native SDK receipt and never exposes its raw bank or a current quote',async t=>{
 const tmp=temporary(t);tmp.save(report([...report().sources.find(s=>s.id==='baostock.minute').data.records,original('1020')]));
 fs.writeFileSync(tmp.clockFile,String(at('10:17:00')));
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 const gzip="zlib.gzip(Buffer.from(s, 'utf8'), (err, buf) => {";
 const serverSource=fs.readFileSync(require.resolve('../server'),'utf8').replace(gzip,gzip+
  "if(_r?.headers?.['x-test-revoke']==='yes')require('./src/research/shortline-notice-scheduler').revokeNoticeAuthority();").replace(anchor,anchor+
  "exchangeRoster.forDay=day=>({day,codes:new Set(['600000','600001']),sha256:'a'.repeat(64),identity:{verifiedMembership:true},"+
  "receivedAt:Date.parse(day+'T08:31:10+08:00'),names:new Map([['600000','浦发银行'],['600001','隔离名称']])});");
 const f=await createFixture({serverSource,clockFile:tmp.clockFile,count:2,
  extraGuard:"process.env.V6_LOCAL_READONLY_MARKET='1';process.env.V6_SIX_PHOTO_FILE="+JSON.stringify(tmp.file)+";"});
 try{
  const url='/api/kline?code='+code+'&period=minute&day='+day;
  for(const token of ['',f.viewerToken]){
   const denied=await f.request(url,'GET',null,token);
   assert.equal(denied.status,token?403:200);assert.equal(denied.body.ok,false);assert.equal(denied.body.locked,true);
   assert.equal(denied.body.needPassword,true);assert.equal(denied.body.minuteBars,undefined);
  }
  const response=await f.request(url),q=response.body;
  assert.equal(response.status,200);assert.match(response.headers['cache-control'],/no-store/);
  assert.equal(q.ok,true);assert.equal(q.status,'observed');assert.equal(q.sessionMode,'intraday');
  assert.equal(q.source,'V6/baostock');assert.equal(q.period,'5m');
  assert.equal(q.rawHash,createHash('sha256').update(fs.readFileSync(tmp.file)).digest('hex'));
  assert.equal(q.through,day+' 10:15');assert.equal(q.expectedBars,9);assert.equal(q.observedBars,9);
  assert.equal(q.receivedAt,at('10:16:09'));assert.equal(q.nextCloseAt,at('10:20:00'));
  assert.equal(q.minuteBars.length,9);
  const b=q.minuteBars.at(-1);
  assert.equal(b.knownAt,q.receivedAt);assert.equal(b.sourceAt,at('10:15:00'));assert.equal(b.availableAt,day+' 10:16');
  assert.equal(b.volume,300);assert.equal(b.volumeUnit,'shares');assert.equal(b.amount,3300);assert.equal(b.amountUnit,'CNY');
  assert.equal(b.code,code);assert.equal(b.secid,'1.'+code);assert.equal(b.priceBasis,'unadjusted');
  for(const k of ['canTrade','canTrain','canNotify','verifiedLive','completeForScope'])assert.equal(q[k],false,k);
  assert.doesNotMatch(response.raw,/query_history_k_data_plus|sdkVersion|private|sources|requestAttempted/);
  const expired=await fetch('http://127.0.0.1:'+f.port+url,{headers:{Authorization:'Bearer '+f.token,
    'Accept-Encoding':'gzip','X-Test-Revoke':'yes'}});
  const locked=await expired.json();
  assert.equal(expired.status,401);assert.equal(locked.locked,true);assert.equal(locked.minuteBars,undefined);
  assert.equal((await f.request(url.replace('600000','600001'))).body.status,'minute-source-unavailable');
  assert.equal((await f.request(url+'&day='+day)).body.ok,false);
  assert.equal((await f.request(url+'&snapshot=1')).body.ok,false);
  fs.writeFileSync(tmp.clockFile,String(at('10:21:00')));
  const later=(await f.request(url)).body;
  assert.equal(later.gapBars,1);assert.equal(later.through,q.through);assert.equal(later.receivedAt,q.receivedAt);
  const file=path.join(f.tmp,'config','data-source-catalog.json'),catalog=JSON.parse(fs.readFileSync(file));
  catalog.sources.find(s=>s.id==='baostock').access='permission-pending';fs.writeFileSync(file,JSON.stringify(catalog));
  const revoked=(await f.request(url)).body;
  assert.equal(revoked.status,'minute-not-authorized');assert.deepEqual(revoked.minuteBars,[]);
  t.diagnostic(JSON.stringify({fixture:true,source:q.source,receivedAt:q.receivedAt,through:q.through,observedBars:q.observedBars,
   expectedBars:q.expectedBars,afterRevocation:revoked.status}));
 }finally{await f.close();}
});
test('pending vendors, absent bank, bad calendar, stale or unverified membership and non-owner roles do not dispatch',async t=>{
 temporary(t);let calls=0;
 const request=()=>{calls++;};
 assert.equal((await drawer({request})()).status,'minute-source-unavailable');
 assert.equal((await drawer({request})(()=>false)).status,'minute-not-authorized');
 assert.equal((await drawer({request,primary:()=>false})()).status,'minute-not-authorized');
 assert.equal((await drawer({request,session:()=>false})()).status,'no-closed-session');
 assert.equal((await drawer({request,rosterFor:()=>null})()).status,'minute-identity-unverified');
 assert.equal((await drawer({request})(()=>true,'600001')).status,'minute-identity-unverified');
 assert.equal((await drawer({request,clock:()=>at('09:34:59')})()).status,'waiting-interval');
 assert.equal(calls,0);
});
test('right edges, gaps and lunch are evaluated from source receipt, never from a later quote refresh',async t=>{
 const tmp=temporary(t);process.env.V6_SIX_PHOTO_FILE=tmp.file;
 const rows=['0935','0945','1130','1305','1310'].map(original);
 let now=at('12:50:00');const read=drawer({clock:()=>now});
 tmp.save({...report(rows,at('11:30:01')),generatedAt:at('12:15:00')});
 const lunch=await read();
 assert.equal(lunch.expectedBars,24);assert.equal(lunch.observedBars,3);assert.equal(lunch.gapBars,21);
 assert.equal(lunch.nextCloseAt,at('13:05:00'));assert.equal(lunch.through,day+' 11:30');
 assert.equal(lunch.receivedAt,at('11:30:01'));lunch.minuteBars[0].close=900;
 now=at('13:06:00');const resumed=await read();
 assert.equal(resumed.through,day+' 11:30');assert.equal(resumed.minuteBars[0].close,11);assert.equal(resumed.expectedBars,25);
 tmp.save(report(rows,at('13:05:01')));assert.equal((await read()).through,day+' 13:05');
 fs.unlinkSync(tmp.file);assert.deepEqual((await read()).minuteBars,[]);
});
test('reject conflicting, misidentified, unknown-unit, adjusted, truncated, revoked, synthetic and non-private receipts',async t=>{
 const tmp=temporary(t);process.env.V6_SIX_PHOTO_FILE=tmp.file;const read=drawer();
 for(const patch of [{date:'2026-12-28'},{time:'20261229094100000'},{time:'20261229123000000'},{amount:''},{volume:'0.3'},
   {code:'sz.000001'},{amount:'33'},{adjustflag:'2'},{close:'0'},{sourceConflict:true},{模拟:true}]){
  tmp.save(report([{...original('0935'),...patch}]));assert.deepEqual((await read()).minuteBars,[],JSON.stringify(patch));
 }
 for(const patch of [{sdkVersion:''},{requestAttempted:false},{withdrawn:true},{revokedAt:at('10:00:00')},
   {synthetic:true},{priceBasis:'qfq'},{sourceConflict:true},{volumeUnit:'lots'},{tradeDate:'2026-12-28'},{provider:'akshare'}]){
  const r=report();Object.assign(r.sources.find(s=>s.id==='baostock.minute'),patch);
  tmp.save(r);assert.deepEqual((await read()).minuteBars,[],JSON.stringify(patch));
 }
 const repeated=report([original('0935'),{...original('0935'),close:'11.5'}]);
 const truncated=report();truncated.sources.find(s=>s.id==='baostock.minute').data.truncated=true;
 for(const x of [truncated,repeated,{...report(),code:'600001'},{...report(),paidServicesUsed:true},
  {...report(),generatedAt:at('10:17:01')},{...report(),conflict:true},report([original('1020')])]){
  tmp.save(x);assert.deepEqual((await read()).minuteBars,[]);
 }
 tmp.save(report());fs.chmodSync(tmp.file,0o644);
 assert.deepEqual((await read()).minuteBars,[]);fs.chmodSync(tmp.file,0o600);
 fs.linkSync(tmp.file,tmp.file+'.alias');assert.deepEqual((await read()).minuteBars,[]);
});
const ok=data=>({status:200,ok:true,raw:Buffer.from(JSON.stringify(data))});
function em(series,fields={}){return ok({rc:0,data:{market:1,code,name,klines:series,...fields}});}
function tx(step,series){return ok({code:0,data:{sh600000:{qt:{sh600000:['1',name,code]},['m'+step]:series}}});}
const minute=h=>day+' '+h+',10,11,12,9,3.01,3311';
test('permission-gated Eastmoney 1m reuses single-flight and one-minute cache, new epoch rechecks every field',async t=>{
 temporary(t);permit=['eastmoney'];
 let now=at('10:17:10'),calls=0,version=1;
 const read=drawer({clock:()=>now,authority:()=>version,request:async target=>{
  calls++;
  const u=new URL(target);
  assert.equal(u.hostname,'push2his.eastmoney.com');assert.equal(u.searchParams.get('secid'),'1.'+code);
  assert.equal(u.searchParams.get('klt'),'1');assert.equal(u.searchParams.get('fqt'),'0');
  assert.equal(u.searchParams.get('end'),'20261229');assert.equal(u.searchParams.get('beg'),'20261229');
  return em([minute('09:31'),minute('10:17'),minute('10:18')]);
 }});
 const all=await Promise.all([read(),read(),read(),read()]);
 assert.equal(calls,1);assert.equal(all.length,4);
 for(const q of all){
  assert.equal(q.status,'observed');assert.equal(q.source,'V6/eastmoney');
  assert.equal(q.period,'1m');assert.equal(q.expectedBars,47);assert.equal(q.gapBars,45);
  assert.equal(q.through,day+' 10:17');assert.equal(q.minuteBars[1].volume,301);
  assert.equal(q.minuteBars[1].amount,3311);assert.equal(q.minuteBars[1].amountUnit,'CNY');
 }
 all[0].minuteBars[0].volume=1000;
 assert.equal((await read()).minuteBars[0].volume,301);assert.equal(calls,1);
 permit=[];assert.equal((await read()).status,'minute-source-unavailable');
 permit=['eastmoney'];version++;await read();assert.equal(calls,2);
 now=at('10:18:00');const next=await read();assert.equal(calls,3);assert.equal(next.through,day+' 10:18');
 process.env.V6_LOCAL_READONLY_MARKET='1';assert.equal((await read()).status,'minute-source-unavailable');assert.equal(calls,3);
});
test('an open bar at dispatch cannot become closed while the source is returning',async t=>{
 temporary(t);permit=['eastmoney'];let now=at('10:16:59');
 const read=drawer({clock:()=>now,request:async()=>{now=at('10:17:02');return em([minute('10:16'),minute('10:17')]);}});
 const q=await read();assert.equal(q.through,day+' 10:16');assert.equal(q.receivedAt,now);assert.equal(q.gapBars,46);
});
test('native Tencent m1/m5 failover preserves absent amount, original date and actual lot units',async t=>{
 temporary(t);permit=['eastmoney','tencent'];let calls=0;
 const read=drawer({request:async target=>{
  calls++;const u=new URL(target);
  if(u.hostname==='push2his.eastmoney.com')throw Error('isolated timeout');
  assert.equal(u.hostname,'ifzq.gtimg.cn');
  if(u.searchParams.get('param')==='sh600000,m1,,320')return tx(1,[['202612281500','10','11','12','9','100']]);
  assert.equal(u.searchParams.get('param'),'sh600000,m5,,240');
  return tx(5,[['202612290935','10','11','12','9','3.01','9999999'],['202612291015','10','11','12','9','4']]);
 }});
 const q=await read();assert.equal(calls,3);assert.equal(q.source,'V6/tencent');assert.equal(q.period,'5m');
 assert.equal(q.observedBars,2);assert.equal(q.minuteBars[0].volume,301);assert.equal(q.minuteBars[1].volume,400);
 assert.equal(q.minuteBars[0].amount,undefined);assert.equal(q.minuteBars[0].amountUnit,undefined);
 assert.equal(q.through,day+' 10:15');assert.equal(q.expectedBars,9);
});
test('wire receipts cannot cross role, source entitlement, roster, clock, exchange, units, conflict or duplicate boundaries',async t=>{
 temporary(t);permit=['eastmoney'];const first=minute('10:15');
 for(const response of [
  em([first],{code:'600001'}),em([first],{name:'另一只股票'}),em([first],{market:0}),
  em([first],{withdrawn:true}),em([first],{sourceConflict:true}),em([first],{priceBasis:'hfq'}),
  em([first],{volumeUnit:'shares'}),em([first],{amountUnit:'wan'}),em([first],{quality:{conflict:true}}),
  em([first,first]),em([minute('10:15'),minute('10:14')]),em([minute('12:00')]),em([first.replace('3311','33')]),
  em([first.replace(day,'2026-12-28')]),{...em([first]),redirected:true},{...em([first]),status:503},
  {...em([first]),raw:Buffer.from([0xff])},{...em([first]),raw:Buffer.alloc(600001)}
 ]){
  const q=await drawer({request:async()=>response})();assert.deepEqual(q.minuteBars,[]);
 }
 for(const change of ['owner','source','version','primary','membership','rollback','cross-close']){
  permit=['eastmoney'];let owner=true,primary=true,version=0,now=at('10:16:59'),member=true;
  const read=drawer({clock:()=>now,primary:()=>primary,authority:()=>version,rosterFor:()=>member?
   {day,codes:new Set([code]),sha256:'a'.repeat(64),identity:{verifiedMembership:true},receivedAt:at('08:31:10'),names:new Map([[code,name]])}:null,
   request:async()=>{
    if(change==='owner')owner=false;
    if(change==='source')permit=[];
    if(change==='version')version++;
    if(change==='primary')primary=false;
    if(change==='membership')member=false;
    if(change==='rollback')now--;
    if(change==='cross-close')now=at('15:10:00');
    return em([first]);
   }});
  assert.deepEqual((await read(()=>owner)).minuteBars,[],change);
 }
});
test('single-source CLI uses the dated code, private receipts, SDK bytes, one slot and rate guard through authenticated HTTP',async t=>{
 const tmp=temporary(t),minutes=path.join(tmp.dir,'minutes');
 const child=require('node:child_process').spawnSync(process.env.V6_NATIVE_PYTHON||'python3',
  ['-I','-B',path.resolve(__dirname,'helpers/fayo-minute-source-fixture.py'),tmp.dir],{encoding:'utf8',timeout:12000});
 assert.equal(child.status,0,child.stderr);
 const file=path.join(minutes,day,code,'1015.json'),receipt=JSON.parse(fs.readFileSync(file));
 assert.equal(receipt.sources.length,1);
 assert.equal(receipt.sources[0].id,'baostock.minute');assert.equal(receipt.sources[0].observedAt,at('10:17:00'));
 assert.throws(()=>require('../src/core/six-photo-backups').buildBank(receipt,at('10:22:00')));
 const rejected=JSON.parse(fs.readFileSync(path.join(minutes,day,code,'1020.json')));
 assert.equal(rejected.sources[0].status,'timeout');
 const hash=createHash('sha256').update(fs.readFileSync(path.join(tmp.dir,'roster',day,'roster.json'))).digest('hex');
 fs.writeFileSync(tmp.clockFile,String(at('10:22:00')));
 let localCalls=0;
 const local=createDrawerMinutes({clock:()=>at('10:22:00'),session:()=>true,intraday:{
  localArchive:minutes,authority:()=>1,primary:()=>false,request:async()=>{localCalls++;throw Error('no network');},
  rosterFor:()=>({day,codes:new Set([code]),sha256:hash,identity:{verifiedMembership:true},receivedAt:1798504270000,names:new Map([[code,name]])})
 }});
 const readOnly=(allow=true,localOnly=true)=>local(code,day,()=>allow,localOnly);
 assert.equal((await readOnly()).status,'minute-not-authorized');
 process.env.V6_LOCAL_READONLY_MARKET='1';
 process.env.V6_SIX_PHOTO_FILE=path.join(tmp.dir,'no-other-source');
 assert.equal((await readOnly()).observedBars,1);
 assert.equal((await readOnly(false)).status,'minute-not-authorized');
 assert.equal((await readOnly(true,false)).status,'minute-not-authorized');
 const wasSmoke=process.env.V6_ISOLATED_BOOT_SMOKE;
 try{process.env.V6_ISOLATED_BOOT_SMOKE='1';assert.equal((await readOnly()).status,'minute-not-authorized');}
 finally{if(wasSmoke===undefined)delete process.env.V6_ISOLATED_BOOT_SMOKE;else process.env.V6_ISOLATED_BOOT_SMOKE=wasSmoke;}
 assert.equal(localCalls,0);
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 const serverSource=fs.readFileSync(require.resolve('../server'),'utf8').replace(anchor,anchor+
  "exchangeRoster.forDay=day=>({day,codes:new Set(['600000','000001']),sha256:"+JSON.stringify(hash)+",identity:{verifiedMembership:true},"+
  "receivedAt:1798504270000,names:new Map([['600000','浦发银行'],['000001','平安银行']])});");
 const f=await createFixture({serverSource,clockFile:tmp.clockFile,count:2,
  extraGuard:"process.env.V6_LOCAL_READONLY_MARKET='1';process.env.V6_MINUTE_RECEIPT_DIR="+JSON.stringify(minutes)+";"});
 try{
  const read=async symbol=>(await f.request('/api/kline?period=minute&day='+day+'&code='+symbol)).body;
  for(const symbol of ['600000','000001','600000']){
   const q=await read(symbol);assert.equal(q.status,'observed');
   assert.equal(q.code,symbol);assert.equal(q.minuteBars.length,1);assert.equal(q.minuteBars[0].code,symbol);
   assert.equal(q.through,day+' 10:15');assert.equal(q.rawKind,'baostock-sdk-worker');
   assert.equal(q.receivedAt,at(symbol==='600000'?'10:17:00':'10:17:20'));
   assert.equal(q.minuteBars[0].knownAt,q.receivedAt);assert.equal(q.gapBars,9);
   assert.equal(q.refreshStatus,symbol==='600000'?'temporary-failure':undefined);
   if(symbol==='600000')assert.equal(q.rawHash,receipt.sources[0].workerSha256);
   assert.equal(q.sources,undefined);assert.equal(q.workerBytes,undefined);
  }
  for(const mutate of [r=>{r.code='000001';},r=>{r.rosterHash='0'.repeat(64);},r=>{r.sources[0].withdrawn=true;},
   r=>{r.sources[0].data.records[0].close='10.8';},r=>{r.sources[0].workerSha256='1'.repeat(64);},r=>{r.startedAt++;}]){
   const forged=structuredClone(receipt);mutate(forged);fs.writeFileSync(file,JSON.stringify(forged));
   assert.deepEqual((await read('600000')).minuteBars,[]);
  }
  assert.equal((await read('000001')).status,'observed');
  t.diagnostic(JSON.stringify({isolatedSdkWorker:true,operatorReceipts:3,distinctCodes:2,latestStatus:'timeout',retainedThrough:day+' 10:15'}));
 }finally{await f.close();}
});
test('a clock rollback, older receipt, disagreeing revision or withdrawn closed bar cannot overwrite previous observations',async t=>{
 const tmp=temporary(t);process.env.V6_SIX_PHOTO_FILE=tmp.file;
 let now=at('10:17:00');const read=drawer({clock:()=>now});
 tmp.save(report());assert.equal((await read()).observedBars,9);
 const before=report([original('0935')],at('09:36:00'));
 tmp.save(before);assert.equal((await read()).status,'disputed-session');
 const changed=report();changed.sources.find(s=>s.id==='baostock.minute').data.records[0].close='10.5';
 tmp.save(changed);assert.equal((await read()).status,'disputed-session');
 const rolled=report();tmp.save(rolled);
 now=at('10:15:59');assert.deepEqual((await read()).minuteBars,[]);
 now=at('10:18:01');rolled.sources.find(s=>s.id==='baostock.minute').withdrawn=true;
 tmp.save(rolled);assert.deepEqual((await read()).minuteBars,[]);
});
test('available history lists only a verified complete session and never fills current bars from that date',async t=>{
 const tmp=temporary(t),archiveRoot=tmp.dir,session=()=>true;
 const {saveMinuteBars}=require('../src/research/shortline-minute-archive');
 const date='2026-12-28',knownAt=Date.parse(date+'T15:14:00+08:00');
 const rows=Array.from({length:48},(_,i)=>{
  const n=i<24?570+(i+1)*5:780+(i-23)*5;
  return {date:date+' '+String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0'),
   role:'stock',code,secid:'1.'+code,period:'5m',name,knownAt,availableAt:date+' 15:14',rawHash:'b'.repeat(64),
   source:'V6/eastmoney',volumeUnit:'shares',priceBasis:'unadjusted',open:10,high:12,low:9,close:11,volume:300,amount:3300};
 });
 const store=b=>saveMinuteBars(archiveRoot,{code,day:date,observedAtMs:knownAt},b);
 store(rows);
 const read=drawer({session,archiveRoot}),q=await read();
 assert.equal(q.status,'minute-source-unavailable');assert.deepEqual(q.minuteBars,[]);
 assert.deepEqual(q.historyRange,{first:date,last:date,days:[date]});
 assert.equal(store([{...rows[0],close:10.5}]).conflicts,1);assert.equal((await read()).historyRange,undefined);
});
test('temporary vendor outage retains original times only while the same authority and source evidence remain valid',async t=>{
 temporary(t);permit=['eastmoney'];
 let now=at('10:17:02'),kind='ok',calls=0;
 const read=drawer({clock:()=>now,request:async()=>{
  calls++;
  if(kind==='timeout')throw Object.assign(Error('isolated timeout'),{code:'ETIMEDOUT'});
  if(kind==='denied')return {...em([]),status:403};
  return em([minute('10:17')]);
 }});
 const original=await read();assert.equal(original.observedBars,1);assert.equal(calls,1);
 now=at('10:18:03');kind='timeout';
 const retained=await read();assert.equal(calls,2);assert.equal(retained.refreshStatus,'temporary-failure');
 assert.equal(retained.gapBars,47);assert.equal(retained.receivedAt,original.receivedAt);
 assert.deepEqual(retained.minuteBars,original.minuteBars);
 retained.minuteBars[0].volume=0;
 assert.equal((await read()).minuteBars[0].volume,301);assert.equal(calls,2);
 now=at('10:19:02');kind='denied';assert.deepEqual((await read()).minuteBars,[]);
 now=at('10:20:00');kind='timeout';assert.deepEqual((await read()).minuteBars,[]);
});
test('legacy local SDK timeout may retain same-day receipt but cannot resurrect evidence after withdrawal',async t=>{
 const tmp=temporary(t);process.env.V6_SIX_PHOTO_FILE=tmp.file;const read=drawer();
 tmp.save(report());const initial=await read();
 const timeout=report([],at('10:16:40'));
 timeout.sources.find(s=>s.id==='baostock.minute').status='timeout';tmp.save(timeout);
 const retained=await read();assert.equal(retained.refreshStatus,'temporary-failure');
 assert.equal(retained.receivedAt,initial.receivedAt);assert.deepEqual(retained.minuteBars,initial.minuteBars);
 tmp.save({...timeout,revoked:true});assert.deepEqual((await read()).minuteBars,[]);
 tmp.save(timeout);assert.deepEqual((await read()).minuteBars,[]);
});

test('1m and 5m changes require matching full OHLCV and amount on their shared intervals',async t=>{
 const tmp=temporary(t);permit=['eastmoney'];process.env.V6_SIX_PHOTO_FILE=tmp.file;
 for(const mode of ['equivalent','missing','amount','different-high','wrong-volume']){
  const bars=['31','32','33','34','35'].map(m=>day+' 09:'+m+',10,11,12,9,0.6,660');
  if(mode==='missing')bars.splice(2,1);
  if(mode==='different-high')bars[2]=bars[2].replace('12,9','13,9');
  if(mode==='amount')bars[2]=bars[2].replace('660','661');
  if(mode==='wrong-volume')bars[2]=bars[2].replace('0.6','0.61');
  tmp.save(report([original('0935')]));
  const read=drawer({request:async()=>em(bars)});
  assert.equal((await read()).observedBars,1);
  delete process.env.V6_SIX_PHOTO_FILE;
  const second=await read();
  assert.equal(second.status,mode==='equivalent'?'observed':'disputed-session',mode);
  assert.equal(second.minuteBars.length,mode==='equivalent'?5:0);
  process.env.V6_SIX_PHOTO_FILE=tmp.file;
 }
});
