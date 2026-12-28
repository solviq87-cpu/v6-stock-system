'use strict';
// Synthetic, private fixtures only. Run in an isolated network namespace.
// Parent and workers communicate over stdin, never via argv credentials.
// Nothing past the original pre-transport boundary is contacted.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module'),{spawnSync}=require('node:child_process'),crypto=require('node:crypto');
const assert=require('node:assert/strict');
if(Object.keys(os.networkInterfaces()).some(key=>key!=='lo'))throw Error('offline namespace required');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const prefix=(file,until,provide)=>{
 const src=fs.readFileSync(file,'utf8'),at=src.indexOf(until);
 if(at<1)throw Error('missing fixture');
 return new Function('require','__dirname',src.slice(0,at)+'\nreturn '+provide+';');
};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function worker(){
 const input=JSON.parse(fs.readFileSync(0,'utf8')), {dir,source,step,offset,init,seeds}=input;
 if(!fs.realpathSync(dir).startsWith(fs.realpathSync(os.tmpdir())+'/sys23-'))throw Error('wrong root');
 const req=createRequire(path.resolve(source,'server.js')),BASE=req('./tests/helpers/account-equity-fixture').BASE;
 let now=BASE+offset;const at=()=>now;
 const issuer=req('./src/server/assistant-principal-identity'),settings=req('./src/server/feishu-settings');
 const file=name=>path.join(dir,name),save=(name,obj)=>fs.writeFileSync(file(name),JSON.stringify(obj),{mode:0o600});
 const load=name=>JSON.parse(fs.readFileSync(file(name),'utf8'));
 const config=file('prefs.json'),store=req('./src/server/user-config-store').openUserConfigStore(config,config);
 const verify=()=>true,environment={};
 const channel=index=>{environment.V6_FEISHU_PRIVATE_WEBHOOK='https://open.feishu.cn/open-apis/bot/v2/hook/'+seeds[index].id;
  environment.V6_FEISHU_PRIVATE_SECRET=seeds[index].key;};
 const initialAccess=()=>({identity:issuer.preparePrincipalIdentity({},{verifiedAction:'initial-setup',verifiedAt:BASE-80000,verify}).identity});
 const access=init?initialAccess():load('origin.json');
 const write=(enabled,index=0)=>{
  const current=store.verify(),revision=current+1;
  const binding=enabled?issuer.preparePrivateChannelOwnerBinding(access.identity,{channelId:seeds[index].id,channelRevision:revision,
    verifiedAt:init&&current===0?BASE-70000:now,verify}):null;
  const value={pushRole:'primary',feishuPrivateRevision:revision,feishuPrivateOwnerBinding:binding};
  store.persist(value,current);channel(index);
 };
 if(init){save('origin.json',access);save('access.json',access);write(true);}
 channel(input.index||0);
 if(['restore','first-after-restoration'].includes(step)){save('access.json',access);write(true);}
 if(step==='detached-owner')save('access.json',initialAccess());
 if(step==='cold-revoke')write(false);
 if(step==='unbound-receiver')channel(1);
 if(step==='cold-change')write(true,1);
 if(step==='init-without-channel')write(false);
 const service=req('./src/core/paper-application-service').createPaperApplicationService({
   file:file('paper.json'),clock:at,calendar:{isOpen:()=>true}});
 if(init)service.initialize(100000);
 const bookDigest=hash(fs.readFileSync(file('paper.json')));
 // Preserve the fixture's original observer, alert creation and risk runtime.
 // For each new worker reopen the same isolated paper authority and risk root.
 const queueFile=path.join(source,'tests/assistant-sector-producer.test.js');
 const queue=prefix(queueFile,"test('the original no-picks sector observation",'{fixture,fn}')(createRequire(queueFile),path.dirname(queueFile));
 const sender=queue.fixture(),c=sender.c;sender.now=now;
 const archive=req('./src/server/pushlog-original-archive').createPushLogArchive(file('originals.json'));
 const originals=[];Object.defineProperty(originals,'archiveOriginal',{value:records=>archive.capture(records)});
 const attempts={original:0,other:0};
 Object.assign(c,{accessSecret:access,ACCESS_FILE:file('access.json'),userConfigStore:store,PUSH_LOG:originals,
  feishuSettings:{...settings,ownerRoute:options=>settings.ownerRoute({...options,env:environment})},
  feishuProbeSend:async id=>{
   if(id===seeds[0].id)attempts.original++;else attempts.other++;
   return step==='unknown'?{ok:false,status:'unknown',msg:'送达结果未知'}:{ok:true,msg:'ok'};
  }});
 for(const name of ['readInvestmentAssistantDeliveryIdentity','privateOwnerRoute','feishuChannel','feishuSecId','feishuSecReady','privReady','feishuSecMask'])
   vm.runInContext(queue.fn(name),c);
 const fileTest=path.join(source,'tests/risk-workbench-runtime-notifications.test.js');
 const testRequire=createRequire(fileTest);
 const inject=key=>{
   const api=testRequire(key);
   if(key==='./helpers/account-equity-fixture')return {...api,fixture:()=>({root:dir,service,get now(){return now;}})};
   if(key==='../src/server/risk-workbench-runtime')return {...api,createRiskWorkbenchRuntime:opts=>api.createRiskWorkbenchRuntime({
      ...opts,readDeliveryIdentity:c.readInvestmentAssistantDeliveryIdentity,privateReady:c.privReady,isPrimary:()=>sender.primary,sendPrivate:(message,options)=>c.pushAll(message,false,options)})};
   return api;
 };
 const {harness}=prefix(fileTest,"test('committed plan alerts",'{harness}')(inject,path.dirname(fileTest));
 const h=await harness({after(){}}),storage=req('./src/core/paper-plan-observation-store').createPaperPlanObservationStore({
   root:file('observations'),clock:at,canWrite:()=>false});
 if(step==='init-without-channel'){
  assert.equal(c.privReady(),false);
  assert.equal(h.lifecycle().read(h.key).groups.length,0);
  process.stdout.write(JSON.stringify({step,privateReady:false,persistedEmpty:true,bookUnchanged:bookDigest===hash(fs.readFileSync(file('paper.json')))}));return;
 }
 if(init||step==='first-after-restoration'){const {alert}=await h.commitObservation();if(!alert)throw Error('no alert');}
 const data=await storage.read({day:req('./src/core/a-share-calendar').aShareCalendarDate(now),now});
 const event=data.alerts[0];if(!event)throw Error('no committed event');
 const preReady=c.privReady(),eligibleAtEvent=!!c.privateOwnerRoute(now,event.quoteAt);
 const app=h.runtime.sendPlanAlert(event);
 if(step.startsWith('during-')){
  if(step!=='during-swap-same-clock')now+=100;sender.now=now;
  if(step==='during-revoke-restore')req('./src/research/shortline-notice-scheduler').revokeNoticeAuthority();
  if(step==='during-swap'||step==='during-swap-same-clock')write(true,1);
  if(step==='during-rebind')write(true);
 }
 const admitted=await app;await flush();
 const pending=sender.slots.length+sender.waits.length;
 if(step==='revoke'){write(false);req('./src/research/shortline-notice-scheduler').revokeNoticeAuthority();}
 if(step==='swap')write(true,1);
 if(step==='demote')sender.primary=false;
 if(step!=='stop-after-queue'){await sender.dispatch();await flush();}
 const groups=h.lifecycle().read(h.key).groups,notices=groups.filter(x=>!!x.notification?.deliveryId);
 const records=archive.read({limit:500}).events.flatMap(e=>e.records.map(r=>r.record));
 const eventIds=[...new Set(records.map(r=>r?.extra?.deliveryReservation?.eventId).filter(Boolean))];
 const summaries=eventIds.map(id=>req('./src/server/feishu-archive-admission').readArchivedFeishuAdmission(records,id));
 const first=notices[0]?.notification;
 const out={step,offset,preReady,eligibleAtEvent,eligibleAtExit:!!c.privateOwnerRoute(now,event.observedAt),admitted,pending,readyAfter:c.privReady(),publicCalls:sender.publicSent.length,
  originalBoundary:attempts.original,otherBoundary:attempts.other,receiverConfirmed:first?.receiverConfirmed??false,
  lifecycleStatus:first?.status||null,reservations:notices.length,alerts:data.alerts.length,
  eventKey:hash(event.id).slice(0,16),deliveryKey:first?.deliveryId?hash(first.deliveryId).slice(0,16):null,
  bookUnchanged:bookDigest===hash(fs.readFileSync(file('paper.json'))),
  archive:summaries.map(s=>({ok:s.ok,status:s.status,attempts:s.attemptCount,retry:s.canRetry,receiverConfirmed:s.receiverConfirmed})),
  originalRecords:records.length,allPrivate:records.every(r=>r.extra?.deliveryReservation?.recipientClass==='private'),
  channelUsedInReplay:false};
 for(const fileName of ['prefs.json','originals.json']){
   const text=fs.existsSync(file(fileName))?fs.readFileSync(file(fileName),'utf8'):'';
   if(seeds.some(({id,key})=>text.includes(id)||text.includes(key)))throw Error('sensitive projection');
 }
 if(seeds.some(({id,key})=>JSON.stringify(out).includes(id)||JSON.stringify(out).includes(key)))throw Error('projection error');
 out.channelUsedInReplay=!init&&step!=='first-after-restoration'&&!!(attempts.original+attempts.other+sender.publicSent.length);
 process.stdout.write(JSON.stringify(out));
}
async function run(){
 const source=path.resolve(process.argv[2]||process.cwd());
 const scenarios=[['during-read-control'],['during-swap'],['during-revoke-restore'],['during-rebind'],['during-swap-same-clock']];
 if(process.argv[3]!=='--binding-only')scenarios.push(
  ['stop-after-queue','restart','detached-owner','restore','cold-change','restart','late'],
  ['revoke','restart','restore','restart'],
  ['swap','restart','restore'],
  ['unknown','restart','cold-revoke','restore','late'],
  ['isolated-positive','restart','unbound-receiver','restart','late'],
  ['init-without-channel','first-after-restoration','restart']);
 const failures=[];let workers=0;const processesSeen=new Set();
 for(const steps of scenarios){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sys23-'));
  const seeds=[0,1].map(()=>({id:crypto.randomUUID(),key:crypto.randomUUID()}));
  let which=0,baseline=null;
  try{
   for(const [i,step] of steps.entries()){
    const p=spawnSync(process.execPath,[__filename,'--worker'],{cwd:dir,encoding:'utf8',timeout:20000,
      input:JSON.stringify({source,dir,step,seeds,offset:step==='late'?30001:i*100,init:i===0,index:which}),
      env:{TZ:'Asia/Shanghai',PATH:process.env.PATH,TMPDIR:os.tmpdir(),HOME:dir}});
    if(p.status!==0)throw Error('worker failed '+step+' '+p.stderr.slice(0,280));
    const r=JSON.parse(p.stdout);
    workers++;processesSeen.add(p.pid);
    const denied=step.startsWith('during-')&&step!=='during-read-control';
    const first=i===0||step==='first-after-restoration';
    const boundary=first&&['during-read-control','unknown','isolated-positive','first-after-restoration'].includes(step);
    const prior=baseline;
    const ok=step==='init-without-channel'?r.persistedEmpty===true&&!r.privateReady&&r.bookUnchanged:
      r.alerts===1&&r.bookUnchanged&&r.publicCalls===0&&r.otherBoundary===0&&!r.receiverConfirmed&&!r.channelUsedInReplay&&
      r.originalBoundary===Number(boundary)&&r.allPrivate&&r.archive.every(a=>a.ok&&a.retry===false&&a.receiverConfirmed===false)&&
      (denied?(!r.admitted&&r.pending===0&&r.reservations===0&&r.archive.length===0):
        r.admitted===first&&r.reservations===1&&r.archive.length===1&&
        (first||!!prior&&r.deliveryKey===prior.deliveryKey&&r.eventKey===prior.eventKey&&r.originalRecords===prior.originalRecords&&
          r.archive[0].attempts===prior.archive[0].attempts))&&
      (!['revoke','swap'].includes(step)||r.lifecycleStatus==='gateway-rejected')&&
      !(step==='restart'&&r.pending!==0)&&
      (!['detached-owner','unbound-receiver','cold-revoke'].includes(step)||!r.preReady)&&
      (!['restore','cold-change'].includes(step)||r.preReady&&!r.eligibleAtEvent)&&
      (!(step==='late'&&steps[0]==='stop-after-queue')||r.lifecycleStatus==='unconfirmed')&&
      (step!=='unknown'||r.lifecycleStatus==='unconfirmed')&&
      (!['isolated-positive','first-after-restoration'].includes(step)||r.lifecycleStatus==='gateway-accepted');
    if(first&&step!=='init-without-channel')baseline=r;
    if(!ok)failures.push([steps[0],step]);
    console.log(JSON.stringify({scenario:steps[0],worker:i+1,isolatedSink:true,...r,ok}));
    if(step==='swap'||step==='cold-change')which=1;
    if(step==='restore')which=0;
   }
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
 }
 console.log(JSON.stringify({scope:'offline only, transport replaced before any request, no device proof',workers,
  distinctProcesses:processesSeen.size,scenarios:scenarios.length,failures,passed:failures.length===0}));
 assert.equal(processesSeen.size,workers);assert.deepEqual(failures,[]);
}
if(process.argv[2]==='--worker'){
 worker().catch(e=>{const missing=e.message?.match(/^Cannot find module '([.\/\w-]+)'/);
   process.stderr.write(JSON.stringify({error:e.name,code:e.code||null,missing:missing?.[1]||null,
     frame:String(e.stack).split('\n').filter(line=>line.includes('at ')).slice(0,2).map(l=>l.replaceAll(process.cwd(),'<isolated>'))}));
   process.exitCode=1;});
}else run().catch(e=>{console.error(e.message);process.exitCode=1;});
