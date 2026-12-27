'use strict';

const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createRequire}=require('node:module');
const test=require('node:test');
const sourceFile=path.resolve(__dirname,'../server.js');
const load=createRequire(sourceFile);
const day='2026-11-30';
const open=Date.parse(day+'T08:50:00+08:00');

function openWriter(directory,clock){
  const source=fs.readFileSync(sourceFile,'utf8');
  function section(first,last){
    const start=source.indexOf(first),end=source.indexOf(last,start);
    assert.ok(start>=0&&end>start);
    return source.slice(start,end);
  }
  class LocalClock extends Date {static now(){return clock();}}
  const make=new Function('require','fs','path','__dirname','todayStr','Date','isReplica','S','console',[
    'const PUSH_GOV={day:"",total:0,codes:new Map()},_modDay={day:"",n:{}};',
    section('function atomicWrite(file, text, onFailure) {','// ⛔ 落盘失败统一留痕'),
    section('const PUSH_GOV_FILE = ','function govResetIfNewDay('),
    'loadPushGov(); return {read:readAssistantDispatchLog,append:appendAssistantDispatchRecord};'
  ].join('\n'));
  return make(load,fs,path,directory,()=>day.replaceAll('-',''),LocalClock,()=>false,{fastinRepeat:new Map()},
    {log(){},warn(){},error(){}});
}

// Each phase has its own module cache, queue, runtime and process. Only the original
// private pushgov file survives. The test sender never creates an external transport.
async function phase(directory,action){
  const resolved=fs.realpathSync(directory);
  assert.equal(path.dirname(resolved),fs.realpathSync(os.tmpdir()));
  assert.ok(path.basename(resolved).startsWith('fayo-recovery-integration-'));
  assert.equal(fs.readFileSync(path.join(resolved,'.local-recovery-test'),'utf8'),'isolated-fixture');
  let time=open+(action==='restart'?2000:0),authorised=true,builds=0,sends=0,transport=0;
  const queue=[];
  const writer=openWriter(directory,()=>time);
  const {createInvestmentAssistantRuntime}=load('./src/server/investment-assistant-runtime');
  const {validateAssistantPreferences}=load('./src/core/investment-assistant-preferences');
  const {reviewRecommendationEvidence}=load('./src/core/recommendation-evidence-review');
  const {createMarketSourceCadence}=load('./src/core/market-source-cadence');
  const {buildSystemReadiness}=load('./src/core/system-readiness');
  const cadence=createMarketSourceCadence(()=>time);
  await cadence('limit-up-clock','20261130:session',5000,()=>({observed:true}));
  const health=buildSystemReadiness({now:time,sourceHealth:{'limit-up-clock':cadence.health('limit-up-clock')}}).sourceCadenceHealth;
  const callback=health.rows.find(row=>row.key==='limit-up-clock');
  const currentFact=()=>reviewRecommendationEvidence({code:'600000',factEvidence:{code:'600000',kind:'issuer-announcement',
    source:'issuer-original',tradeDate:day,observedAt:open-1000,withdrawn:!authorised}},{purpose:'fact-broadcast',now:time});
  let finishSlowPreview;
  const runtime=createInvestmentAssistantRuntime({
    now:()=>time,preferences:()=>validateAssistantPreferences({enabled:true}),
    session:()=>({day,minute:530,calendarKnown:true,openDay:true}),
    authority:()=>({primary:true,privateReady:true,revision:1,epoch:1}),
    buildReport:async()=>{builds++;
      const slow=action==='overlap'&&builds===1;
      if(slow)await new Promise(done=>{finishSlowPreview=done;});
      return {ready:true,text:action==='restart'||slow?'本地合成新正文':'本地合成原正文',
      event:{center:'market',kind:'summary',authorization:{authorized:true},sourceRefs:['local-source']}};},
    review:(event,{report})=>({decision:currentFact().canBroadcast?'allow':'deny',ruleVersion:'local-test-only',
      category:'B',priority:'P3',eventId:event.eventId,reasonCodes:['LOCAL_TEST'],privacy:'private',expiresAt:report.expiresAt}),
    readLog:writer.read,appendLog:writer.append,
    send:(_text,options)=>{sends++;queue.push(options);return true;}
  });
  const pendingPreview=runtime.preview();
  const preview=action==='overlap'?null:(await pendingPreview).reports[0];
  const tick=await runtime.tick();
  if(action!=='restart'){
    assert.equal(queue.length,1,JSON.stringify(tick));
    if(action==='withdraw'){
      authorised=false;
      assert.equal(currentFact().canBroadcast,false);
      const verdict=queue[0].beforeSend();
      assert.equal(verdict.ok,false);
      queue[0].onReceipt({ok:false,localReview:verdict});
    }else if(action==='accept'||action==='overlap'){
      assert.equal(queue[0].beforeSend().ok,true);
      transport++;
      queue[0].onReceipt({ok:true,status:'accepted'});
    }
  }
  if(finishSlowPreview)finishSlowPreview();
  const observedPreview=preview||(await pendingPreview).reports[0];
  const repeat=await runtime.tick();
  const disk=JSON.parse(fs.readFileSync(path.join(directory,'pushgov.json')));
  const latest=Object.values(disk.assistantMessages.entries)[0];
  return {preview:observedPreview,tick,repeat,builds,sends,localTransport:transport,callback,latest,marker:disk.retainedMarker,
    archive:disk.assistantHistory.records.map(row=>[row.status,row.sequence]),quota:disk.messageQuota.total};
}

if(process.argv[2]==='--local-phase'){
  phase(process.argv[3],process.argv[4]).then(result=>process.stdout.write(JSON.stringify(result))).catch(err=>{
    console.error(err);process.exitCode=1;
  });
}else{
  function run(t,action,beforeRestart){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-recovery-integration-'));
    t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
    // A valid legacy index and unrelated local quota predate the history archive.
    fs.writeFileSync(path.join(dir,'.local-recovery-test'),'isolated-fixture',{mode:0o600});
    const file=path.join(dir,'pushgov.json');
    fs.writeFileSync(file,JSON.stringify({day:'20261130',codes:[],total:0,fastin:[],modDay:{day:'20261130',n:{}},
      messageQuota:{version:1,day:'20261130',total:2,by:{summary:2},blocked:0},
      assistantMessages:{version:1,day,entries:{}},retainedMarker:'preserve-legacy'}),{mode:0o600});
    const call=name=>{
      const worker=spawnSync(process.execPath,[__filename,'--local-phase',dir,name],{encoding:'utf8',timeout:10000});
      assert.equal(worker.status,0,worker.stderr);
      return JSON.parse(worker.stdout);
    };
    const initial=call(action);
    if(action!=='overlap'){
      assert.equal(initial.preview.status,'approved');
      assert.equal(initial.preview.text,'本地合成原正文');
    }
    assert.equal(initial.sends,1);
    assert.equal(initial.repeat.dispatched,0);
    beforeRestart?.(dir);
    const recovered=call('restart');
    assert.equal(recovered.sends,0);
    assert.equal(recovered.repeat.dispatched,0);
    assert.equal(recovered.latest.receiverConfirmed,false);
    assert.equal(recovered.latest.messageId,initial.latest.messageId);
    assert.equal(recovered.latest.eventId,initial.latest.eventId);
    assert.equal(recovered.marker,'preserve-legacy');
    assert.equal(recovered.quota,2);
    assert.equal(recovered.callback.status,'callback-fulfilled');
    assert.equal(recovered.callback.evidenceVerified,false);
    return {dir,initial,recovered,call};
  }
  test('restore encrypted access, historical records and three dispatch outcomes into empty directories before restarting',t=>{
    const {backup,verify,restore}=require('../scripts/disaster-recovery');
    const {encrypt,decrypt}=require('../scripts/secure-backup');
    const crypto=require('node:crypto');
    for(const action of ['accept','inflight','withdraw']){
      // Preserve the actual pre-restart log, then compare a clean restore
      // with the ordinary in-place recovery without replaying side effects.
      let preRestart;
      const {dir,initial,recovered}=run(t,action,root=>{
        preRestart=fs.readFileSync(path.join(root,'pushgov.json'));
      });
      fs.writeFileSync(path.join(dir,'pushgov.json'),preRestart);
      const files=['access.json','learn_history.json','pushgov.json'];
      fs.writeFileSync(path.join(dir,files[0]),JSON.stringify({devices:{test:{role:'view'}},view:{devices:{}}}),{mode:0o600});
      fs.writeFileSync(path.join(dir,files[1]),JSON.stringify([{day,source:'isolated-test',outcome:null}]),{mode:0o600});
      const at=name=>path.join(dir,name),key=crypto.randomBytes(32).toString('hex');
      const inputs=files.map(at);
      const original=inputs.map(file=>fs.readFileSync(file));
      backup(inputs,at('offline'));encrypt(at('offline'),at('encrypted'),key);
      fs.rmSync(at('offline'),{recursive:true});for(const file of inputs)fs.unlinkSync(file);
      assert.throws(()=>decrypt(at('encrypted'),at('rejected'),key+'!'));
      assert.equal(fs.existsSync(at('rejected')),false);
      decrypt(at('encrypted'),at('verified'),key);
      verify(at('verified'));
      const target=at('fayo-recovery-integration-restored');
      fs.mkdirSync(target,{mode:0o700});
      assert.equal(restore(at('verified'),target,{apply:true}).restored,true);
      const read=name=>fs.readFileSync(path.join(target,name));
      files.forEach((name,i)=>assert.deepEqual(read(name),original[i]));
      fs.writeFileSync(path.join(target,'.local-recovery-test'),'isolated-fixture',{mode:0o600});
      const child=spawnSync(process.execPath,[__filename,'--local-phase',target,'restart'],{
        encoding:'utf8',timeout:10000,env:{...process.env,TMPDIR:dir,TMP:dir,TEMP:dir}});
      assert.equal(child.status,0,child.stderr);
      const after=JSON.parse(child.stdout);
      const status={accept:'gateway-accepted',inflight:'unknown',withdraw:'revoked'}[action];
      assert.equal(after.latest.status,status);
      assert.equal(after.latest.gatewayAccepted,{accept:true,inflight:null,withdraw:false}[action]);
      assert.equal(after.preview.dispatchEligible,false);
      assert.equal(after.latest.messageId,initial.latest.messageId);
      assert.equal(after.latest.receiverConfirmed,false);
      assert.equal(after.sends,0);assert.equal(after.repeat.dispatched,0);
      assert.equal(after.quota,initial.quota);
      assert.deepEqual(after.archive,[['queued',1],['sending',2],[status,3]]);
      assert.deepEqual(after.archive,recovered.archive);
      for(let i=0;i<2;i++)assert.deepEqual(read(files[i]),original[i]);
    }
  });
  test('preview observes the actual send committed while the original report build was suspended',t=>{
    const {initial}=run(t,'overlap');
    assert.equal(initial.latest.status,'gateway-accepted');
    assert.equal(initial.preview.status,'gateway-accepted');
    assert.equal(initial.preview.dispatchEligible,false);
    assert.equal(initial.preview.text,undefined);
    assert.equal(initial.preview.messageId,initial.latest.messageId);
  });
  for(const [action,status,gatewayAccepted] of [['withdraw','revoked',false],['accept','gateway-accepted',true],['inflight','unknown',null]]){
    test('original persisted '+status+' preview cannot acquire a new report after process restart',t=>{
      const {initial,recovered,call}=run(t,action);
      assert.equal(initial.localTransport,action==='accept'?1:0);
      assert.equal(recovered.latest.status,status);
      assert.equal(recovered.preview.status,status);
      assert.equal(recovered.latest.gatewayAccepted,gatewayAccepted);
      assert.deepEqual(recovered.archive,[['queued',1],['sending',2],[status,3]]);
      assert.equal(recovered.preview.text,undefined,'regenerated text attached to an earlier receipt');
      assert.equal(recovered.preview.policyApproved,false);
      assert.equal(recovered.preview.dispatchEligible,false);
      assert.equal(recovered.preview.messageId,recovered.latest.messageId);
      assert.equal(recovered.builds,0);
      const next=call('restart');
      assert.equal(next.sends,0);
      assert.deepEqual(next.archive,recovered.archive);
    });
  }
}
