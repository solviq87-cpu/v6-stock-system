'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const {createRequire}=require('node:module'),{execFileSync}=require('node:child_process');
const scheduler=require('../src/research/shortline-notice-scheduler');
const {tickWebNotices,noticeView,noticeDeviceAction,syncNoticeSchedule}=require('../src/research/shortline/web-notices.mjs');
const {settingsAt}=require('../public/nova/shortline/settings.mjs');
const {validateAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const {openUserConfigStore,configError}=require('../src/server/user-config-store');
const {shortlineHttp}=require('../src/server/shortline-http');
const serverFile=require.resolve('../server.js'),source=fs.readFileSync(serverFile,'utf8'),realRequire=createRequire(serverFile);
const day='2024-04-18',now=Date.parse(day+'T16:00:01+08:00');
const endpoint=i=>'https://fcm.googleapis.com/fcm/send/IsolatedReviewNotice'+i;
const prefs=patch=>validateAssistantPreferences({enabled:true,mode:'custom',...patch});
const session=at=>{const d=new Date(at+8*3600000);return {day:d.toISOString().slice(0,10),minute:d.getUTCHours()*60+d.getUTCMinutes(),openDay:true};};
const arrays=['market','marketHistory','checks','plans','trades','explanations','candidates','versions','notes','bars','corrections','checkins'];
const state=()=>({scope:'live',revision:1,schemaVersion:1,researchOnly:true,canTrade:false,canNotify:false,
 ...Object.fromEntries(arrays.map(k=>[k,[]])),settingsHistory:[{version:1,effectiveAt:'2024-01-01T00:00:00Z',config:{...settingsAt({}),dailyReviewTime:'16:00'}}]});
function original(name){const a=source.indexOf('function '+name+'('),b=source.indexOf('\n}\n',a);assert.ok(a>=0&&b>a,name);return source.slice(a,b+2);}
function writeResearch(root,s){fs.mkdirSync(root,{recursive:true,mode:0o700});fs.writeFileSync(path.join(root,'research.json'),JSON.stringify({digest:crypto.createHash('sha256').update(JSON.stringify(s)).digest('hex'),state:s}),{mode:0o600});}
function fixture(t,preferences){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'assistant-web-notices-')),root=path.join(temp,'research');fs.mkdirSync(root,{mode:0o700});
 t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
 const configFile=path.join(temp,'config.json');fs.writeFileSync(configFile,JSON.stringify({pushRole:'primary',...(preferences===undefined?{}:{investmentAssistant:preferences})}),{mode:0o600});
 const store=openUserConfigStore(configFile,configFile),S={config:store.initial};
 const context=vm.createContext({S,userConfigStore:store,configError,require:realRequire});
 vm.runInContext(original('commitUserConfig')+'\nthis.commit=commitUserConfig;',context);
 const f={root,dir:root,temp,configFile,store,S,state:state(),book:'main',day,now,primary:true,tradingDay:true,calls:[],jobs:[]};
 f.read=()=>({revision:store.verify(),configured:S.config.investmentAssistant!==undefined,preferences:S.config.investmentAssistant});
 f.save=patch=>context.commit(patch,{expectedRevision:store.verify()});f.commit=context.commit;
 f.add=(i=1)=>noticeDeviceAction({...f,action:'notice:subscribe',payload:{endpoint:endpoint(i)}});
 f.ledger=()=>JSON.parse(fs.readFileSync(path.join(root,'research-notices-v1.json'),'utf8'));
 f.writeLedger=data=>fs.writeFileSync(path.join(root,'research-notices-v1.json'),JSON.stringify(data),{mode:0o600});
 f.run=async p=>{
  const isPrimary=()=>Atomics.load(new Int32Array(p.primaryFlag),0)===1;
  const isReviewAllowed=()=>p.reviewFlag===undefined||Atomics.load(new Int32Array(p.reviewFlag),0)===1;
  f.jobs.push(p);if(f.beforeJob)await f.beforeJob(p);
  const result=await tickWebNotices({...f,now:p.now,isPrimary,isReviewAllowed,reviewConfigured:p.reviewConfigured,reviewRevision:p.reviewRevision,
   sendPush:async(...args)=>{f.calls.push(args);return f.send?f.send(...args):{status:201};}});
  return {ok:true,result};
 };
 f.tick=scheduler.createShortlineNoticeScheduler({root,getMarketSession:session,isPrimary:()=>f.primary,clock:()=>f.now,readConfiguration:()=>f.read(),runJob:p=>f.run(p)});
 syncNoticeSchedule(f);return f;
}
function addRisk(f){for(const [month,pnls] of Object.entries({'01':[4,4,4,4,-1],'02':[3,3,3,-2,-2],'03':[2,2,-4,-4,-4]}))pnls.forEach((pnl,i)=>{const date='2024-'+month+'-10';f.state.trades.push({id:date+'/'+i,date,exitDate:date,name:'样本',code:'600000',entryTime:date+'T09:35',exitTime:date+'T14:00',createdAt:date+'T07:00:00Z',pnl,factors:['题材承接'],trend:'震荡',strategy:'龙头',snapshotVerified:true});});}
async function readView(f,{duringJob,reader=()=>f.read(),authenticated=()=> 'edit'}={}){
 const output={},req={method:'GET',headers:{host:'localhost',authorization:'Bearer isolated-editor','x-v6-research-view':'notices'}};
 const res={writeHead:(status,headers)=>Object.assign(output,{status,headers}),end:raw=>{output.body=JSON.parse(raw);}};
 await shortlineHttp(req,res,{body:'',url:new URL('http://localhost/api/research/shortline'),root:f.root,authenticate:authenticated,isReplica:()=>false,
  readConfiguration:reader,job:async()=>{const result=noticeView(f);if(duringJob)await duringJob();return {ok:true,result};}});
 return output;
}
for(const [label,preferences] of [['legacy',undefined],['custom',prefs({})],['ai-research',prefs({mode:'ai-research'})]])test('original scheduler sends selected '+label+' review once and retains its private inbox',async t=>{
 const f=fixture(t,preferences);f.add();await f.tick();assert.equal(f.calls.length,1);assert.equal(noticeView(f).notices.length,1);
 f.now+=30000;await f.tick();assert.equal(f.calls.length,1);assert.equal((await readView(f)).body.result.notices[0].muted,false);
});
for(const [label,patch] of [['master off',{enabled:false}],['research off',{categories:{research:false}}],
 ...['holdings-only','watchlist-only','industries-only','important-opportunities','risk-only','market-summary'].map(mode=>[mode,{mode}])])test('original scheduler keeps inbox but cancels ordinary review for '+label,async t=>{
 const f=fixture(t,prefs(patch));f.add();await f.tick();assert.equal(f.calls.length,0);assert.equal(noticeView(f).notices.length,1);
 assert.equal(f.ledger().devices[0].pending,undefined);assert.equal((await readView(f)).body.result.notices[0].muted,true);
});
test('disabled review preserves independent original factor risk and its retry types',async t=>{
 const f=fixture(t,prefs({enabled:false}));addRisk(f);f.add();let types;
 f.send=()=>{types=f.ledger().devices[0].pending.types;return 502;};await f.tick();
 assert.equal(f.calls.length,1);assert.deepEqual(types,['risk']);assert.equal(noticeView(f).notices.length,2);
 assert.deepEqual(f.ledger().devices[0].pending.types,['risk']);assert.equal(f.ledger().devices[0].pending.attempts,1);
 const view=(await readView(f)).body.result.notices;assert.equal(view.find(n=>n.type==='review').muted,true);assert.equal(view.find(n=>n.type==='risk').muted,false);
});
test('successful actual config save revokes only review immediately across off/on before second device',async t=>{
 const f=fixture(t,prefs({}));f.add(1);f.add(2);const epoch=scheduler.noticeAuthorityVersion();let primary;
 f.send=()=>{f.save({investmentAssistant:prefs({enabled:false})});f.save({investmentAssistant:prefs({})});primary=Atomics.load(new Int32Array(f.jobs[0].primaryFlag),0);return 201;};
 await f.tick();assert.equal(f.calls.length,1);assert.equal(primary,1);assert.equal(scheduler.noticeAuthorityVersion(),epoch);
 assert.equal(f.ledger().devices[1].pending,undefined);assert.equal(noticeView(f).notices.length,1);
});
test('a failed original config CAS cannot revoke an otherwise eligible ordinary notice',async t=>{
 const f=fixture(t,prefs({}));f.add();f.beforeJob=()=>assert.throws(()=>f.commit({investmentAssistant:prefs({enabled:false})},{expectedRevision:-1}),{code:'CONFIG_CONFLICT'});
 await f.tick();assert.equal(f.calls.length,1);assert.equal(f.store.verify(),0);
});
test('configured persisted review retry cannot revive across off/on between completed ticks',async t=>{
 const f=fixture(t,prefs({}));f.add();f.send=()=>502;await f.tick();assert.equal(f.calls.length,1);assert.equal(f.ledger().devices[0].pending.attempts,1);
 f.save({investmentAssistant:prefs({enabled:false})});f.save({investmentAssistant:prefs({})});f.now+=60000;
 await f.tick();assert.equal(f.calls.length,1);assert.equal(f.ledger().devices[0].pending,undefined);
 assert.equal((await readView(f)).body.result.notices[0].muted,true);
});
test('same global configuration revision conservatively cancels configured old retries after other saves',async t=>{
 const f=fixture(t,prefs({}));f.add();f.send=()=>502;await f.tick();f.save({favoriteWorkspaces:['research']});f.now+=60000;
 await f.tick();assert.equal(f.calls.length,1);assert.equal(f.ledger().devices[0].pending,undefined);
});
test('never-configured legacy retry survives unrelated original configuration saves',async t=>{
 const f=fixture(t);f.add();f.send=()=>502;await f.tick();f.save({favoriteWorkspaces:['research']});f.now+=60000;
 await f.tick();assert.equal(f.calls.length,2);assert.equal(f.ledger().devices[0].pending.attempts,2);
});
for(const configured of [false,true])test('old pending without revision preserves only '+(configured?'risk after assistant configuration':'never-configured legacy behavior'),async t=>{
 const f=fixture(t,configured?prefs({}):undefined);f.add();const data=f.ledger();data.checkedDay=day;data.devices[0].pending={day,types:['review','risk'],attempts:2,at:now,lease:0};f.writeLedger(data);
 let types;f.send=()=>{types=f.ledger().devices[0].pending.types;return 502;};await f.tick();
 assert.equal(f.calls.length,1);assert.deepEqual(types,configured?['risk']:['review','risk']);assert.equal(f.ledger().devices[0].pending.attempts,3);
});
test('review canceled during unknown gateway response is not retained as an ordinary retry; risk remains',async t=>{
 const f=fixture(t,prefs({}));addRisk(f);f.add();f.send=()=>{f.save({investmentAssistant:prefs({enabled:false})});return {status:0};};await f.tick();
 assert.equal(f.calls.length,1);const d=f.ledger().devices[0];assert.deepEqual(d.pending.types,['risk']);assert.equal(d.pending.attempts,1);
 assert.equal(d.lastGatewayReceipt.status,null);assert.equal(noticeView(f).deliveryEvidence[0].gatewayStatus,'unknown');
});
for(const change of ['throw','promise','removed','mode'])test('original watcher permanently revokes review after '+change+' while primary remains',async t=>{
 const f=fixture(t,prefs({}));f.add();let flag,primary;
 f.beforeJob=async p=>{
  if(change==='throw')f.read=()=>{throw Error('configuration unavailable');};
  if(change==='promise')f.read=()=>Promise.reject(Error('async configuration is not authority'));
  if(change==='removed')delete f.S.config.investmentAssistant;
  if(change==='mode')f.S.config.investmentAssistant=prefs({mode:'risk-only'});
  await new Promise(r=>setTimeout(r,320));flag=p.reviewFlag?Atomics.load(new Int32Array(p.reviewFlag),0):1;primary=Atomics.load(new Int32Array(p.primaryFlag),0);
 };
 await f.tick();assert.equal(f.calls.length,0);assert.equal(flag,0);assert.equal(primary,1);
});
test('shutdown followed by restart cannot replay an inbox review generated while disabled',async t=>{
 const f=fixture(t,prefs({enabled:false}));await f.tick();f.save({investmentAssistant:prefs({})});
 const view=await readView(f);assert.equal(view.status,200);assert.equal(view.body.result.notices.length,1);assert.equal(view.body.result.notices[0].muted,true);
 f.add();f.now+=60000;await f.tick();assert.equal(f.calls.length,0);
});
test('final authorized HTTP projection reads current configuration after worker completion',async t=>{
 const f=fixture(t,prefs({}));addRisk(f);await f.tick();
 const result=await readView(f,{duringJob:()=>f.save({investmentAssistant:prefs({enabled:false})})});
 assert.equal(result.status,200);assert.equal(result.body.result.notices.find(n=>n.type==='review').muted,true);
 assert.equal(result.body.result.notices.find(n=>n.type==='risk').muted,false);assert.equal(result.body.result.notices.length,2);
});
test('HTTP worker read cannot revive old review across configuration ABA and cannot hide its inbox',async t=>{
 const f=fixture(t,prefs({}));await f.tick();const result=await readView(f,{duringJob:()=>{f.save({investmentAssistant:prefs({enabled:false})});f.save({investmentAssistant:prefs({})});}});
 assert.equal(result.body.result.notices.length,1);assert.equal(result.body.result.notices[0].muted,true);
});
test('configuration read failure mutes only ordinary review in the authenticated inbox',async t=>{
 const f=fixture(t,prefs({}));addRisk(f);await f.tick();fs.writeFileSync(f.configFile,'broken');
 const result=await readView(f);assert.equal(result.status,200);assert.equal(result.body.result.notices.find(n=>n.type==='review').muted,true);assert.equal(result.body.result.notices.find(n=>n.type==='risk').muted,false);
});
test('notices read does not return a private inbox after editor authority is withdrawn during worker read',async t=>{
 const f=fixture(t);await f.tick();let role='edit';const result=await readView(f,{authenticated:()=>role,duringJob:()=>{role=null;}});
 assert.equal(result.status,403);assert.equal(result.body.result,undefined);
});
for(const allowed of [false,true])test('actual workspace worker consumes shared review flag '+allowed+' with isolated original empty transport',t=>{
 const f=fixture(t,prefs({enabled:allowed}));f.add();writeResearch(f.root,f.state);const trace=path.join(f.temp,'trace.jsonl');
 const script="const p=JSON.parse(process.argv[2]);const {runWorkspaceJob}=require(process.argv[1]);const {createShortlineNoticeScheduler}=require(process.argv[3]);const d=new Date(p.now+28800000);const tick=createShortlineNoticeScheduler({root:p.root,clock:()=>p.now,isPrimary:()=>true,getMarketSession:()=>({day:p.day,minute:d.getUTCHours()*60+d.getUTCMinutes(),openDay:true}),readConfiguration:()=>({configured:true,revision:0,preferences:p.preferences}),runJob:async input=>{const result=await runWorkspaceJob(input);if(!result.ok)throw Error(JSON.stringify(result));process.stdout.write(JSON.stringify(result));return result;}});tick().catch(e=>{console.error(e);process.exitCode=1;});";
 const output=execFileSync(process.execPath,['--require',require.resolve('./helpers/review-web-push-isolation.cjs'),'-e',script,
  require.resolve('../src/server/research-workspace-job'),JSON.stringify({root:f.root,day,now,preferences:prefs({enabled:allowed})}),require.resolve('../src/research/shortline-notice-scheduler')],
  {encoding:'utf8',timeout:20000,env:{...process.env,FAYO_REVIEW_NOTICE_TRACE:trace}});
 const result=JSON.parse(output),rows=fs.existsSync(trace)?fs.readFileSync(trace,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];
 assert.equal(result.ok,true);assert.equal(result.result.generated,1);assert.equal(result.result.sent,allowed?1:0);assert.equal(rows.length,allowed?1:0);
 if(allowed)assert.deepEqual(rows[0],{worker:true,method:'POST',contentLength:'0',bodyBytes:0});assert.equal(noticeView(f).notices.length,1);
});
function browserHarness(f){
 const listeners=new Map(),notifications=[],banners=[],timers=new Set();let choose;
 class LocalDate extends Date{constructor(...args){super(...(args.length?args:[f.now]));}static now(){return f.now;}}
 class Notification{constructor(title,options){banners.push({title,options});}static permission='granted';static requestPermission(){return Promise.resolve('granted');}}
 const ctx={canEdit:true,api:async()=>{const result=await readView(f);return result.body;},notify:message=>notifications.push(message)};
 const context=vm.createContext({Date:LocalDate,Map,Set,Uint8Array,Notification,isSecureContext:true,
  navigator:{serviceWorker:{getRegistration:async()=>null}},document:{hidden:false,addEventListener:(type,fn)=>listeners.set(type,fn),removeEventListener:type=>listeners.delete(type)},
  setTimeout:fn=>{timers.add(fn);return fn;},clearTimeout:fn=>timers.delete(fn),activeBook:()=> 'main',bookHeaders:()=>({'X-V6-Research-Book':'main'})});
 const frontend=fs.readFileSync(require.resolve('../public/nova/shortline/web-notices.mjs'),'utf8').replace(/^import[^\n]+\n/gm,'').replace(/^export /gm,'');
 vm.runInContext(frontend+'\nthis.front={enableDevice,startNoticePolling};',context);
 const ui={state:{permissions:{canWrite:true}},readView:async()=>(await readView(f)).body.result,modal(_title,_body,save){choose=save;},toast(){},save(){assert.fail('foreground fallback must not create a background subscription');}};
 return {ctx,notifications,banners,async enable(){await context.front.enableDevice(ui,ctx);await choose(new Map([['device','on']]));},start:()=>context.front.startNoticePolling(ctx),
  async poll(){listeners.get('visibilitychange')?.();await new Promise(r=>setImmediate(r));}};
}
for(const risk of [false,true])test('original foreground polling keeps '+(risk?'risk while preventing':'both page and system reminders from')+' disabled/re-enabled old review',async t=>{
 const f=fixture(t,prefs({enabled:false}));if(risk)addRisk(f);await f.tick();const browser=browserHarness(f);await browser.enable();const stop=browser.start();t.after(stop);
 await new Promise(r=>setImmediate(r));assert.equal(browser.notifications.length,risk?1:0);assert.equal(browser.banners.length,risk?1:0);
 if(risk)assert.match(browser.notifications[0],/1 条/);
 f.save({investmentAssistant:prefs({})});await browser.poll();
 assert.equal(browser.notifications.length,risk?1:0);assert.equal(browser.banners.length,risk?1:0);assert.equal(noticeView(f).notices.length,risk?2:1);
});
test('real authenticated HTTP and actual workspace worker expose preserved inbox with current ordinary preference',async t=>{
 const {createFixture}=require('./helpers/v6-studio-fixture'),http=require('node:http');
 const f=fixture(t,prefs({enabled:false}));addRisk(f);const app=await createFixture({count:1,privateSettingsDir:f.temp});t.after(()=>app.close());
 const root=path.join(app.tmp,'data','shortline-research');writeResearch(root,f.state);
 const cfg=(await app.request('/api/config')).body;
 await tickWebNotices({...f,root,dir:root,isReviewAllowed:()=>false,reviewConfigured:true,reviewRevision:cfg.revision,sendPush:()=>assert.fail('HTTP projection has no transport authority')});
 const request=token=>new Promise((resolve,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port:app.port,path:'/api/research/shortline',method:'GET',headers:{Authorization:'Bearer '+token,'X-V6-Research-View':'notices','X-V6-Research-Book':'main'}},res=>{
   let raw='';res.on('data',part=>raw+=part);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(raw)}));
  });req.on('error',reject);req.end();
 });
 const first=await request(app.token);assert.equal(first.status,200,JSON.stringify(first.body));
 assert.equal(first.body.result.notices.length,2);assert.equal(first.body.result.notices.find(n=>n.type==='review').muted,true);assert.equal(first.body.result.notices.find(n=>n.type==='risk').muted,false);
 const change=await app.request('/api/config','POST',{expectedRevision:cfg.revision,investmentAssistant:{enabled:true,mode:'custom'}});assert.equal(change.status,200,JSON.stringify(change.body));
 const second=await request(app.token);assert.equal(second.status,200);assert.equal(second.body.result.notices.find(n=>n.type==='review').muted,true);assert.equal(second.body.result.notices.find(n=>n.type==='risk').muted,false);
 const denied=await request(app.viewerToken);assert.equal(denied.status,403);assert.equal(denied.body.result,undefined);
 assert.equal(fs.readFileSync(path.join(root,'research-notices-v1.json'),'utf8').includes(app.token),false);
});
