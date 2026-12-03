'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createFixture}=require('./helpers/v6-studio-fixture');
const M=require('../src/core/manual-decision-loop'),P=require('../src/core/participation-plan');
const {freezeBoard,dailyReview}=require('../src/core/daily-pick-review');
test('G07 real private HTTP reads original frozen discovery and exact reconciled manual costs while viewers and public state cannot receive them',{timeout:45000},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-g07-private-')),manualRoot=path.join(root,'manual'),pickRoot=path.join(root,'picks'),workspaceRoot=path.join(root,'research'),calendarFile=path.join(root,'calendar.json'),clockFile=path.join(root,'clock');
 const input=require('./helpers/participation-plan-fixture').fixture(),day='2026-11-02',signalId='c'.repeat(64),asOf=Date.parse('2026-11-03T10:06:00+08:00');
 fs.writeFileSync(clockFile,String(asOf));fs.writeFileSync(calendarFile,JSON.stringify({schemaVersion:1,exchange:'SSE',source:'isolated-explicit-calendar',firstObservedAt:'2026-11-01T01:00:00Z',from:day,to:'2026-11-04',sessions:[day,'2026-11-03','2026-11-04'].map(date=>({date,open:true}))}));
 let now=input.now,sequence=0;
 const run=(action,body={})=>M.execute(manualRoot,{action,requestId:'g07_http_'+(++sequence),expectedRevision:M.view(manualRoot,{asOf:now}).revision,...body},{now});
 const plan=P.createParticipationPlan({...input,signal:{...input.signal,signalId}}),id=run('freeze-participation',{participationPlan:plan}).recordId;
 const buy={reference:'g07-original-buy',side:'buy',quantity:100,price:'10.22',fee:'5.00',executedAt:day+'T10:01:00+08:00'},sell={reference:'g07-original-sell',side:'sell',quantity:100,price:'11.00',fee:'6.00',executedAt:'2026-11-03T10:01:00+08:00'};
 now=Date.parse(day+'T10:02:00+08:00');run('fill',{planId:id,fill:buy});now=asOf;run('fill',{planId:id,fill:sell});run('reconcile',{planId:id,statement:{sourceLabel:'isolated exact statement',rows:[buy,sell]}});
 const card={authority:'fayo-decision-center',day,code:plan.code,decisionId:signalId,reason:'isolated original discovery',quoteBasis:{code:plan.code,price:10.22,source:'tencent',quoteAt:input.now-100,receivedAt:input.now},plan:{decisionId:signalId,buyLow:10,buyHigh:10.22,stop:9,target:11}};
 freezeBoard(pickRoot,{authority:card.authority,day,calculatedAt:input.now,schemaVersion:1,ruleVersion:'isolated-g07',sessionOpen:true,cards:[card],scan:{status:'finished'},weather:{status:'green'}},{calendarFile,now:input.now,authorize:()=>true});
 const cfg={root:pickRoot,day,manualRoot,workspaceRoot,calendarFile,now:asOf,save:true,authorize:()=>true};dailyReview(cfg);
 const options={V6_RESEARCH_CALENDAR_FILE:calendarFile,V6_DAILY_PICK_DIR:pickRoot,V6_MANUAL_DECISION_LOOP_DIR:manualRoot,V6_RESEARCH_WORKSPACE_DIR:workspaceRoot},prior=Object.fromEntries(Object.keys(options).map(k=>[k,process.env[k]]));let f;
 try{Object.assign(process.env,options);f=await createFixture({count:0,clockFile});}
 finally{for(const key of Object.keys(options))if(prior[key]===undefined)delete process.env[key];else process.env[key]=prior[key];}
 t.after(async()=>{await f?.close();fs.rmSync(root,{recursive:true,force:true});});
 const before=M.view(manualRoot,{asOf}),url='/api/decision-center/pick-review?day='+day;
 const response=await f.request(url);assert.equal(response.status,200,JSON.stringify(response.body));assert.equal(response.body.ok,true);assert.match(response.headers['cache-control'],/private.*no-store/);
 const row=response.body.result.rows[0].execution.observationExecution;
 assert.equal(row.discovery.price,10.22);assert.equal(row.researchTarget.target,11);assert.equal(row.manualSettlement.netPnlCny,67);assert.equal(row.manualSettlement.feesCny,11);
 assert.equal(row.manualFills.length,2);assert.equal(row.submission,null);assert.equal(row.paperFill,null);assert.equal(row.paperLedgerNetReturnPct,null);assert.equal(row.manualSettlement.brokerVerified,false);
 const viewer=await f.request('/api/lock/unlock','POST',{role:'view',password:f.password+'-viewer',fp:'g07-http-viewer',name:'isolated viewer'},'');
 assert.equal(viewer.body?.ok,true,JSON.stringify(viewer.body));assert.equal(viewer.body.pending,true);assert.ok(viewer.body.req);
 const approved=await f.request('/api/lock/pending-approve','POST',{req:viewer.body.req,allow:true});assert.equal(approved.body.state,'allowed');
 const granted=await f.request('/api/lock/pending-status?req='+encodeURIComponent(viewer.body.req),'GET',null,'');assert.ok(granted.body.token);
 for(const token of ['',granted.body.token]){const denied=await f.request(url,'GET',null,token);assert.notEqual(denied.body?.ok,true);assert.equal(denied.body?.result,undefined);}
 const publicState=await f.request('/api/state','GET',null,granted.body.token);assert.equal(publicState.body.sessionRole,'view');
 assert.equal(JSON.stringify(publicState.body).includes('observationExecution'),false);assert.equal(JSON.stringify(publicState.body).includes('manualSettlement'),false);
 assert.deepEqual(M.view(manualRoot,{asOf}),before,'HTTP research reads cannot mutate the original manual journal');
});
