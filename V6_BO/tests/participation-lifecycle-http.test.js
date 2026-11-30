'use strict';

// These are real HTTP requests to a disposable copy of the real server. The
// existing fixture denies all external transport and uses no private account.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const {spawn}=require('node:child_process');
const {createFixture,request}=require('./helpers/v6-studio-fixture');
const P=require('../src/core/participation-plan');
const {createParticipationLifecycleRuntime}=require('../src/server/participation-lifecycle-runtime');
const {fixture:planFixture}=require('./helpers/participation-plan-fixture');
const endpoint='/api/participation-lifecycle',manualEndpoint='/api/research/manual-loop';
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function rawRequest(f,method,body,headers={}) {
  return new Promise((resolve,reject)=>{
    const raw=typeof body==='string'?body:JSON.stringify(body);
    const req=http.request({hostname:'127.0.0.1',port:f.port,path:endpoint,method,
      headers:{Authorization:'Bearer '+f.token,'Content-Type':'application/json','Content-Length':Buffer.byteLength(raw),...headers}},res=>{
      const chunks=[];res.on('data',v=>chunks.push(v));res.on('end',()=>{
        const text=Buffer.concat(chunks).toString('utf8');let data;try{data=JSON.parse(text);}catch{}
        resolve({status:res.statusCode,body:data});
      });
    });req.once('error',reject);req.end(raw);
  });
}

async function setup(t) {
  const input=planFixture(),clockRoot=fs.mkdtempSync(path.join(os.tmpdir(),'participation-http-clock-')),
    clockFile=path.join(clockRoot,'clock');let now=input.now,restarted=null;
  fs.writeFileSync(clockFile,String(now));
  const original=fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8'),anchor="  if (p === '/api/state') {";
  assert.equal(original.split(anchor).length,2);
  // Test-only orchestration: tick the genuine runtime, and record this isolated
  // server PID so a second real Node process can reopen the same persisted data.
  const source=original.replace(anchor,`
  if(p==='/__fixture/participation-tick'&&req.method==='POST'){
    if(!requireEditor(res,req.__tok,req))return;
    return participationLifecycleRuntime().tick().then(result=>json(res,{ok:true,result},req));
  }
`+anchor)+"\nfs.writeFileSync(path.join(__dirname,'participation-http-fixture.pid'),String(process.pid));\n";
  let f;
  async function stopRestarted(){
    if(!restarted)return;
    if(restarted.exitCode===null&&restarted.signalCode===null){
      const exited=new Promise(resolve=>restarted.once('exit',resolve));restarted.kill('SIGTERM');
      await Promise.race([exited,pause(1000)]);
      if(restarted.exitCode===null&&restarted.signalCode===null){restarted.kill('SIGKILL');await exited;}
    }
  }
  t.after(async()=>{await stopRestarted();if(f)await f.close();fs.rmSync(clockRoot,{recursive:true,force:true});});
  f=await createFixture({count:1,clockFile,serverSource:source});
  const plan=P.createParticipationPlan(input),runtime=createParticipationLifecycleRuntime({
    root:path.join(f.tmp,'data','participation-lifecycle'),clock:()=>now,isPrimary:()=>true,
    readManual:async()=>require('../src/core/manual-decision-loop').view(path.join(f.tmp,'data','manual-decision-loop'),{asOf:now})});
  const read=async()=>{const r=await f.request(endpoint);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body?.ok,true,JSON.stringify(r.body));return r.body.result;};
  const register=()=>runtime.registerCandidates([plan]);
  const advance=ms=>{now+=ms;fs.writeFileSync(clockFile,String(now));};
  async function restart(){
    const pid=Number(fs.readFileSync(path.join(f.tmp,'participation-http-fixture.pid'),'utf8'));
    assert.ok(Number.isSafeInteger(pid)&&pid>1&&pid!==process.pid);process.kill(pid,'SIGTERM');
    for(let i=0;i<100;i++){
      let alive=true;try{process.kill(pid,0);}catch(e){if(e.code==='ESRCH')alive=false;else throw e;}
      if(!alive)break;if(i===99)throw Error('original isolated server did not stop');await pause(20);
    }
    let logs='';
    restarted=spawn(process.execPath,['--require',path.join(f.tmp,'deny-external.cjs'),'server.js'],{cwd:f.tmp,
      env:{...process.env,V6_USER_SETTINGS_DIR:f.tmp,QD_BOUND_PHONE:'',V6_FEISHU_PRIVATE_WEBHOOK:'',V6_FEISHU_PRIVATE_SECRET:'',
        PORT:String(f.port),HOST:'127.0.0.1',QD_CLOUD:'1',V6_ISOLATED_BOOT_SMOKE:'1',V6_OPTIONAL_RESEARCH_FILE:'',V6_SIX_PHOTO_FILE:''},
      stdio:['ignore','pipe','pipe']});
    restarted.stdout.on('data',v=>logs+=v);restarted.stderr.on('data',v=>logs+=v);
    for(let i=0;i<100;i++){
      if(restarted.exitCode!==null)throw Error('restarted fixture exited: '+logs.slice(-1200));
      try{const r=await request(f.port,'/api/lock/status');if(r.status===200)return;}catch{}
      await pause(50);
    }
    throw Error('restarted fixture did not listen: '+logs.slice(-1200));
  }
  return {f,input,plan,read,register,advance,restart,now:()=>now};
}

test('real participation HTTP keeps private scope, enforces origin/field limits and freezes only a server-owned candidate',{timeout:60000},async t=>{
  const x=await setup(t),{f}=x,initial=await x.read();assert.equal(initial.manual.revision,0);
  const first=await f.request(endpoint);assert.match(first.headers['cache-control'],/no-store/);
  assert.equal(initial.monitor.privateChannel,'unavailable');assert.equal(initial.monitor.canTrade,false);
  for(const token of ['',f.viewerToken]){
    const denied=await f.request(endpoint,'GET',null,token);assert.notEqual(denied.body?.ok,true);assert.equal(denied.body?.result,undefined);
  }
  for(const query of ['?token='+f.token,'?root=/etc','?limit=1'])assert.equal((await f.request(endpoint+query)).status,400);
  assert.equal((await f.request(endpoint,'DELETE')).status,405);
  assert.equal((await rawRequest(f,'POST','[')).status,400);
  const settings={action:'settings',settings:{minNetRewardRisk:2},requestId:'http_privacy_001',expectedRevision:0};
  assert.equal((await f.request(endpoint,'POST',settings,f.viewerToken)).status,403);
  assert.equal((await rawRequest(f,'POST',settings,{Origin:'https://evil.invalid'})).status,403);
  assert.equal((await f.request(endpoint,'POST',{...settings,root:'/etc/passwd'})).status,422);
  assert.equal((await rawRequest(f,'POST',JSON.stringify({...settings,reason:'x'.repeat(66000)}))).status,413);
  assert.equal((await x.read()).monitor.revision,0);

  x.register();const current=await x.read(),candidate=current.candidates.find(p=>p.planId===x.plan.planId);assert.ok(candidate);
  const freeze={action:'freeze',candidateKey:candidate.candidateKey,requestId:'http_candidate_freeze_001',expectedRevision:0};
  assert.equal((await f.request(endpoint,'POST',{...freeze,candidateKey:'f'.repeat(64)})).status,409);
  assert.equal((await f.request(endpoint,'POST',{...freeze,participationPlan:{...x.plan,entry:{low:1,high:100}}})).status,422);
  assert.equal((await f.request(endpoint,'POST',{...freeze,limitPrice:'100'})).status,422);
  const direct=await f.request(manualEndpoint,'POST',{action:'freeze-participation',requestId:'http_bypass_freeze_001',expectedRevision:0,participationPlan:x.plan});
  assert.notEqual(direct.status,200,'the old manual HTTP route cannot freeze browser-supplied price terms');
  assert.equal((await x.read()).manual.revision,0);
  const saved=await f.request(endpoint,'POST',freeze);assert.equal(saved.status,200,JSON.stringify(saved.body));
  const id=saved.body.result.recordId;assert.match(id,/^[a-f0-9]{64}$/);assert.notEqual(id,x.plan.planId);
  assert.equal((await f.request(endpoint,'POST',freeze)).body.result.reused,true);
  x.advance(1000);
  assert.equal((await f.request('/__fixture/participation-tick','POST',{})).status,200);
  const changedCandidate=(await x.read()).candidates.find(p=>p.candidateKey===candidate.candidateKey);
  assert.notEqual(changedCandidate.state,candidate.state,'an actual monitor refresh changed the candidate state');
  const replayAfterObservation=await f.request(endpoint,'POST',freeze);
  assert.equal(replayAfterObservation.status,200,JSON.stringify(replayAfterObservation.body));
  assert.equal(replayAfterObservation.body.result.reused,true);assert.equal(replayAfterObservation.body.result.recordId,id);
  assert.equal((await f.request(endpoint,'POST',{...freeze,requestId:'http_candidate_stale_001'})).status,409);
  const after=await x.read();assert.equal(after.manual.positions.length,0);assert.equal(after.manual.plans[0].shares,null);
  assert.deepEqual(after.manual.plans[0].participationPlan.entry,x.plan.entry);assert.equal(after.manual.plans[0].participationPlan.termsHash,x.plan.termsHash);
  const reviseDirect=await f.request(manualEndpoint,'POST',{action:'revise-plan',planId:id,requestId:'http_bypass_revise_001',expectedRevision:1,
    participationPlan:x.plan,reason:'浏览器自造计划不能进入冻结入口'});
  assert.notEqual(reviseDirect.status,200);assert.equal((await x.read()).manual.revision,1);
  const revise={action:'revise',candidateKey:candidate.candidateKey,planId:id,
    reason:'保留原参与依据，明确保存新计划版本',requestId:'http_candidate_revise_001',expectedRevision:1};
  const revision=await f.request(endpoint,'POST',revise);
  assert.equal(revision.status,200,JSON.stringify(revision.body));
  x.advance(2000);
  const repeatedRevision=await f.request(endpoint,'POST',revise);
  assert.equal(repeatedRevision.status,200,JSON.stringify(repeatedRevision.body));
  assert.equal(repeatedRevision.body.result.reused,true);assert.equal(repeatedRevision.body.result.recordId,revision.body.result.recordId);
  const versioned=await x.read();assert.equal(versioned.manual.plans[0].participationPlan.planVersion,2);
  assert.equal(versioned.manual.plans[0].planVersions.length,2);assert.deepEqual(versioned.manual.plans[0].planVersions[0].plan.entry,x.plan.entry);
  for(const secret of [f.token,f.viewerToken,f.tmp,'private-test-value'])assert.ok(!JSON.stringify(versioned).includes(secret));
  assert.equal(versioned.manual.plans[0].calendar.sessions,undefined);
});

test('real HTTP saves exact fills, corrections and parameters with CAS and survives process restart and relogin',{timeout:75000},async t=>{
  const x=await setup(t),{f}=x;x.register();let state=await x.read();
  const saveSettings={action:'settings',requestId:'http_settings_roundtrip_001',expectedRevision:state.monitor.revision,
    settings:{minNetRewardRisk:2.5},reason:'用户保存后续研究的净风险收益门槛'};
  const savedSettings=await f.request(endpoint,'POST',saveSettings);assert.equal(savedSettings.status,200,JSON.stringify(savedSettings.body));
  const settingsRevision=savedSettings.body.result.revision;
  assert.equal((await f.request(endpoint,'POST',saveSettings)).body.result.revision,settingsRevision);
  assert.equal((await f.request(endpoint,'POST',{...saveSettings,settings:{minNetRewardRisk:3}})).status,409);
  assert.equal((await f.request(endpoint,'POST',{...saveSettings,requestId:'http_settings_stale_001'})).status,409);
  assert.equal((await f.request(endpoint,'POST',{...saveSettings,requestId:'http_settings_unknown_001',expectedRevision:settingsRevision,
    settings:{apiKey:'not-a-real-key'}})).status,422);
  state=await x.read();assert.equal(state.monitor.settings.minNetRewardRisk,2.5);assert.equal(state.monitor.settingsHistory.length,1);
  const frozen=await f.request(endpoint,'POST',{action:'freeze',candidateKey:state.candidates[0].candidateKey,
    requestId:'http_fill_plan_freeze_001',expectedRevision:0});assert.equal(frozen.status,200,JSON.stringify(frozen.body));
  const planId=frozen.body.result.recordId;assert.equal((await x.read()).manual.activePositions.length,0);
  x.advance(61000);
  const buy={reference:'HTTP-real-declared-1',side:'buy',quantity:100,price:'10.22',fee:'5.00',executedAt:new Date(x.now()-1000).toISOString()};
  const firstFill={action:'fill',planId,fill:buy,requestId:'http_actual_buy_001',expectedRevision:1};
  const first=await f.request(manualEndpoint,'POST',firstFill);assert.equal(first.status,200,JSON.stringify(first.body));
  const fillId=first.body.result.recordId;
  assert.equal((await f.request(manualEndpoint,'POST',firstFill)).body.result.reused,true);
  x.advance(60000);
  const second=await f.request(manualEndpoint,'POST',{action:'fill',planId,requestId:'http_actual_buy_002',expectedRevision:2,
    fill:{reference:'HTTP-real-declared-2',side:'buy',quantity:50,price:'10.40',fee:'2.00',executedAt:new Date(x.now()-1000).toISOString()}});
  assert.equal(second.status,200,JSON.stringify(second.body));
  state=await x.read();const positionId=state.manual.activePositions[0].positionId;
  assert.equal(state.manual.activePositions[0].quantity,150);assert.equal(state.manual.activePositions[0].costCents,154900);
  assert.equal(state.manual.activePositions[0].availableToSell,0);assert.equal(state.manual.activePositions[0].brokerVerified,false);
  x.advance(60000);
  const correction={action:'correct-fill',planId,fillId,fill:{...buy,price:'10.20',fee:'4.50'},reason:'核对真实成交单后更正成交价和费用',
    requestId:'http_actual_correct_001',expectedRevision:3};
  assert.equal((await f.request(manualEndpoint,'POST',correction)).status,200);
  assert.equal((await f.request(manualEndpoint,'POST',correction)).body.result.reused,true);
  assert.equal((await f.request(manualEndpoint,'POST',{...correction,requestId:'http_actual_correct_stale'})).status,409);
  state=await x.read();assert.equal(state.manual.activePositions[0].positionId,positionId);
  assert.equal(state.manual.activePositions[0].costCents,154650);assert.equal(state.manual.activePositions[0].fillRefs[0].id,fillId);
  assert.equal(state.manual.activePositions[0].lots.length,2);assert.equal(state.manual.plans[0].participationPlan.termsHash,x.plan.termsHash);
  assert.equal(state.manual.plans[0].participationPlan.parameterSnapshot.minNetRewardRisk,undefined,'settings do not rewrite frozen plans');
  const ticked=await f.request('/__fixture/participation-tick','POST',{});assert.equal(ticked.status,200,JSON.stringify(ticked.body));
  state=await x.read();assert.ok(state.monitor.positions.some(p=>p.positionId===positionId));
  const preference={action:'preferences',positionId,muted:true,locked:true,requestId:'http_actual_preference_001',expectedRevision:state.monitor.revision};
  assert.equal((await f.request(endpoint,'POST',preference)).status,200);
  const prefSaved=await x.read();
  const otherUpdate={action:'settings',settings:{rangeFraction:.2},requestId:'http_other_monitor_update',expectedRevision:prefSaved.monitor.revision};
  assert.equal((await f.request(endpoint,'POST',otherUpdate)).status,200);
  const freshRevision=await x.read();assert.ok(freshRevision.monitor.revision>prefSaved.monitor.revision);
  assert.equal((await f.request(endpoint,'POST',{...preference,requestId:'http_preference_after_get',expectedRevision:freshRevision.monitor.revision})).status,200,
    'latest GET revision can save preferences without an intervening tick');
  const before=await x.read();assert.equal(before.monitor.positions.find(p=>p.positionId===positionId).muted,true);
  assert.equal(before.monitor.positions.find(p=>p.positionId===positionId).locked,true);
  assert.equal((await f.request(endpoint,'POST',preference)).status,200);
  assert.equal((await f.request(endpoint,'POST',{...preference,locked:false})).status,409);
  await x.restart();
  const login=await f.request('/api/lock/unlock','POST',{role:'edit',password:f.password,fp:'participation-after-restart',name:'relogged-editor'},'');
  assert.equal(login.body?.ok,true,JSON.stringify(login.body));assert.ok(login.body.token);
  const response=await f.request(endpoint,'GET',null,login.body.token);assert.equal(response.status,200,JSON.stringify(response.body));
  const restored=response.body.result;
  assert.equal(restored.manual.revision,4);assert.deepEqual(restored.manual.positions,before.manual.positions);
  assert.deepEqual(restored.monitor.settings,before.monitor.settings);assert.equal(restored.monitor.settingsHistory.length,2);
  assert.equal(restored.monitor.preferences[positionId].muted,true);assert.equal(restored.monitor.preferences[positionId].locked,true);
  assert.equal(restored.monitor.positions.find(p=>p.positionId===positionId).unrealizedPnlCents,null,'restart cannot fabricate a fresh valuation');
  const replay=await f.request(manualEndpoint,'POST',correction,login.body.token);assert.equal(replay.body.result.reused,true);
  assert.equal((await f.request(endpoint,'POST',saveSettings,login.body.token)).body.result.revision,restored.monitor.revision);
  assert.equal((await f.request(endpoint,'GET',null,f.viewerToken)).status,403);
});

test('real HTTP withdrawal has monitor CAS and exact retries, and its source conclusion is readable after restart',{timeout:75000},async t=>{
  const x=await setup(t),{f}=x;x.register();let state=await x.read();
  const command={action:'withdraw-plan',candidateKey:state.candidates[0].candidateKey,reason:'原始参与依据经核对已撤回',
    requestId:'http_withdraw_001',expectedRevision:state.monitor.revision};
  const refused=await f.request(endpoint,'POST',{...command,expectedRevision:command.expectedRevision+1});
  assert.equal(refused.status,409);assert.equal((await x.read()).monitor.revision,state.monitor.revision);
  const saved=await f.request(endpoint,'POST',command);assert.equal(saved.status,200,JSON.stringify(saved.body));
  const revision=saved.body.result.revision;x.advance(1000);
  const repeated=await f.request(endpoint,'POST',command);assert.equal(repeated.status,200,JSON.stringify(repeated.body));
  assert.equal(repeated.body.result.revision,revision);
  assert.equal((await f.request(endpoint,'POST',{...command,reason:'同请求编号改写撤回原因'})).status,409);
  assert.equal((await f.request(endpoint,'POST',{...command,requestId:'http_withdraw_stale_002'})).status,409);
  state=await x.read();assert.equal(state.monitor.signalUpdates[x.plan.signalId].status,'withdrawn');
  assert.equal(state.monitor.signalUpdates[x.plan.signalId].reason,command.reason);assert.equal(state.monitor.signalUpdateHistory.length,1);
  const tick=await f.request('/__fixture/participation-tick','POST',{});assert.equal(tick.status,200,JSON.stringify(tick.body));
  assert.equal((await x.read()).candidates.find(p=>p.planId===x.plan.planId).state,'invalid');
  await x.restart();
  const login=await f.request('/api/lock/unlock','POST',{role:'edit',password:f.password,fp:'withdraw-after-restart',name:'relogged-editor'},'');
  assert.equal(login.body?.ok,true,JSON.stringify(login.body));assert.ok(login.body.token);
  const restoredResponse=await f.request(endpoint,'GET',null,login.body.token);
  assert.equal(restoredResponse.body?.ok,true,JSON.stringify(restoredResponse.body));const restored=restoredResponse.body.result;
  assert.equal(restored.monitor.signalUpdates[x.plan.signalId].status,'withdrawn');assert.equal(restored.monitor.signalUpdateHistory.length,1);
  assert.equal(restored.candidates.find(p=>p.planId===x.plan.planId).state,'invalid');
  assert.equal((await f.request(endpoint,'POST',command,login.body.token)).status,200);
  assert.equal(restored.manual.positions.length,0,'withdrawal is not a user execution');
});
