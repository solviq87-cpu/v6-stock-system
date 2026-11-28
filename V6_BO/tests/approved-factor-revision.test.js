'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createApprovedFactorCache,approvedFactorInputRevision,SCHEMA}=require('../src/server/approved-factor-cache');
const day='2026-11-23',prior='2026-11-20',at=(d,t)=>Date.parse(d+'T'+t+'+08:00'),now=at(day,'10:00:00');
function report(){
 const approvedAt=at(prior,'10:00:00'),modelFingerprint='a'.repeat(64),modelVersion=2;
 return {authority:'fayo-intelligence-research',day:prior,factors:{approvedScoring:{status:'ready',factorSchema:SCHEMA,day:prior,asOf:now,
  approvedAt,trainCutoff:at('2026-11-19','23:00:00'),trainingLabelKnownAtMax:at('2026-11-19','21:00:00'),modelFingerprint,modelVersion,canTrade:false,changesOriginalGates:false,
  rows:[{code:'600000',day:prior,signalDay:prior,targetDay:day,observationAt:at(prior,'15:10:00'),calendarKnownAt:at('2026-01-01','00:00:00'),calendarSource:'原交易日历',targetOpenAt:at(day,'09:30:00'),scoredAt:now,modelVersion,modelFingerprint,score:1,threshold:0,missing:[],factorCount:8,sourceCheckId:'fixture',eligibleForNextSession:true,canTrade:false}]}}};
}
function fixture(t,read){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-factor-revision-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const archiveRoot=path.join(root,'private');fs.mkdirSync(archiveRoot,{mode:0o700});
 const archive=path.join(archiveRoot,'research.json'),configFile=path.join(root,'center.json');
 const replace=(file,body)=>{const tmp=file+'.tmp';fs.writeFileSync(tmp,body,{mode:0o600});fs.renameSync(tmp,file);};
 replace(archive,'{"revision":1}');replace(configFile,'{"enabled":true}');
 const revision=()=>approvedFactorInputRevision({archiveRoot,configFile});let calls=0;
 const cache=createApprovedFactorCache({clock:()=>now,isPrimary:()=>true,enabled:()=>JSON.parse(fs.readFileSync(configFile,'utf8')).enabled===true,
  session:()=>({day:'20261123',minute:600}),calendar:{isOpen:d=>[day,prior].includes(d)},inputRevision:revision,
  readResearch:async()=>{calls++;return read?read(calls):{ok:true,result:report()};}});
 return {root,archive,configFile,replace,revision,cache,calls:()=>calls};
}
test('atomic main archive revision invalidates cached approved scores without waiting for TTL',async t=>{
 const f=fixture(t);await f.cache.tick();assert.equal(f.cache.read().rows.length,1);const first=f.revision();
 f.replace(f.archive,'{"revision":2}');assert.notEqual(f.revision(),first);assert.equal(f.cache.read().rows.length,0);assert.equal(f.cache.status().status,'waiting-background-evidence');
 await f.cache.tick();assert.equal(f.calls(),2);assert.equal(f.cache.read().rows.length,1);
});
test('archive replacement during an unobserved in-flight read fences the old result',async t=>{
 let release;const wait=new Promise(r=>release=r);const f=fixture(t,async n=>{if(n===1)await wait;return {ok:true,result:report()};});
 const pending=f.cache.tick();f.replace(f.archive,'{"revision":2}');release();await pending;assert.equal(f.cache.read().rows.length,0);
 await f.cache.tick();assert.equal(f.calls(),2);assert.equal(f.cache.read().rows.length,1);
});
test('config revision and disable-enable replacement cannot resurrect old cache',async t=>{
 const f=fixture(t);await f.cache.tick();assert.equal(f.cache.read().rows.length,1);
 f.replace(f.configFile,'{"enabled":false}');f.replace(f.configFile,'{"enabled":true}');
 assert.equal(f.cache.read().rows.length,0);await f.cache.tick();assert.equal(f.cache.read().rows.length,1);assert.equal(f.calls(),2);
 f.replace(f.configFile,'{"enabled":false}');assert.equal(f.cache.status().status,'waiting-background-evidence');
});
test('missing, public-permission or symlink archive identity denies cache reuse',async t=>{
 const f=fixture(t);await f.cache.tick();assert.equal(f.cache.read().rows.length,1);fs.chmodSync(f.archive,0o644);
 assert.equal(f.revision(),null);assert.equal(f.cache.read().rows.length,0);await f.cache.tick();assert.equal(f.calls(),1);
 fs.chmodSync(f.archive,0o600);await f.cache.tick();assert.equal(f.cache.read().rows.length,1);
 fs.unlinkSync(f.archive);assert.equal(f.revision(),null);assert.equal(f.cache.read().rows.length,0);
 fs.symlinkSync(f.configFile,f.archive);assert.equal(f.revision(),null);await f.cache.tick();assert.equal(f.calls(),2);
});
test('production cache factory passes the main private archive and existing center configuration identity',()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8');const start=source.indexOf('function approvedFactorCache(){'),end=source.indexOf('\nfunction centerEvidenceRuntime(){',start);assert.ok(start>=0&&end>start);
 const original=source.slice(start,end);let captured,identityInput;
 const sandbox={_approvedFactorCache:null,require(id){
  if(id==='./src/research/shortline-notice-scheduler')return {noticeAuthorityVersion:()=>47};
  assert.equal(id,'./src/server/approved-factor-cache');return {createApprovedFactorCache:opts=>{captured=opts;return {};},approvedFactorInputRevision:opts=>{identityInput=opts;return 'revision-token';}};},
  isReplica:()=>false,researchPrimary:()=>true,centerEvidenceEnabled:()=>true,marketDisplaySession:()=>{},paperAuthorityCalendar:{},shortlineResearchDir:()=>'/private/main',path,__dirname:'/application'};
 vm.runInNewContext(original+'\napprovedFactorCache();',sandbox);assert.equal(typeof captured.inputRevision,'function');assert.equal(captured.inputRevision(),'revision-token');assert.equal(identityInput.archiveRoot,'/private/main');assert.equal(identityInput.configFile,path.join('/application','config','intelligence-center.json'));
 assert.equal(captured.getAuthorityVersion(),47,'reuse the original role revocation version');
});
test('an injected revision change invalidates the cached result and permits a fresh background read',async()=>{
 let revision='first',calls=0;const cache=createApprovedFactorCache({clock:()=>now,isPrimary:()=>true,enabled:()=>true,session:()=>({day:'20261123',minute:600}),calendar:{isOpen:d=>[day,prior].includes(d)},inputRevision:()=>revision,
  readResearch:async()=>{calls++;return {ok:true,result:report()};}});
 await cache.tick();assert.equal(cache.read().rows.length,1);revision='second';assert.equal(cache.read().rows.length,0);
 await cache.tick();assert.equal(calls,2);assert.equal(cache.read().rows.length,1);
});
