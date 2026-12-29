'use strict';
// Same adversarial records as the independent review. Test both the native
// read model and the browser guards so digest truncation cannot hide a veto.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createFixture}=require('./helpers/v6-studio-fixture');
const {planReadout}=require('../nextplan');
const market=import('../public/nova/market.js');
const now=Date.parse('2026-12-29T10:17:00+08:00');
const valid={name:'隔离标的',code:'600000',entry:[9,10],stop:8};
const record=(row=valid)=>({date:'2026-12-28',applyDate:'2026-12-29',cand:1,
 plan:{picked:[row]},text:'未复核的自由文本 600999 价位 77.88'});
const bad=[
 record({...valid,symbol:'600001',participationPlan:{code:'600001'}}),
 record({...valid,participationPlan:{code:valid.code,signal:{symbol:'000001'}}}),
 record({...valid,sourceDay:'20261227'}),record({...valid,applyDate:'20261230'}),
 {...record(),applyDate:'2026-12-27'},{...record(),applyDate:'2026-12-28'},
 {...record(),applyDate:'2027-01-02'},{...record(),applyDate:'20261299'},
 {...record(),plan:{...record().plan,date:'2026-12-27'}},
 {...record(),plan:{...record().plan,applyDate:'2026-12-30'}},
 {...record(),picked:[valid]},{...record(),cand:0},{...record(),withdrawn:true},
 {...record(),plan:null},{...record(),plan:{}},{...record(),plan:{picked:[null]}},
 {...record(),cand:2,relay:[valid]},
 {...record(),cand:5,relay:['000001','000002','000003','000004'].map((code,i)=>({
  ...valid,code,symbol:i===3?'600001':code}))}
];
test('same identity, date and complete lists are required before projecting a name or a price',async()=>{
 const {checkPlanSummary,homeCommandReadout}=await market;
 for(const input of bad){
  const before=structuredClone(input),read=planReadout(input,now);
  assert.equal(read.status,'unavailable',JSON.stringify(input));assert.equal(read.plan,null);
  assert.equal(read.cand,null);assert.equal(read.text,null);assert.deepEqual(input,before);
  for(const nextplan of [input,read]){
   assert.ok(checkPlanSummary(nextplan).issue);
   const display=homeCommandReadout({nextplan}).nextplan;
   assert.doesNotMatch(JSON.stringify(display),/隔离标的|600000|8\.00|主推 0/);
  }
 }
});
test('empty storage, missing list and recorded empty evaluation have distinct receipts',async()=>{
 const {checkPlanSummary}=await market;
 const absent=planReadout({date:null,plan:null,cand:0},now);
 assert.equal(absent.status,'not-run');assert.equal(absent.cand,null);assert.doesNotMatch(absent.message,/55|未达到/);
 const empty=planReadout({...record(),universeN:1,plan:{picked:[],count:0}},now);
 assert.equal(empty.status,'empty-list');assert.deepEqual(empty.plan.picked,[]);
 assert.match(checkPlanSummary(empty).issue,/需核实/);
 const missing=planReadout({...record(),plan:null},now);
 assert.equal(missing.status,'unavailable');assert.equal(missing.plan,null);
 assert.equal(planReadout({...record(),date:'20261230',applyDate:'20261231'},now).status,'unavailable');
});
test('a compact historical reference never implies permission and a bad price or revoked reference is hidden',async()=>{
 const {checkPlanSummary,planReference}=await market;
 const input=record(),full=planReadout(input,now);
 for(const nextplan of [input,full,{...input,plan:undefined,picked:[valid]}]){
  if(!nextplan.plan)delete nextplan.plan;
  const read=checkPlanSummary(nextplan);
  assert.deepEqual(planReference(read.picked[0],read.apply),{entry:[9,10],stop:8,target:null});
  assert.equal(read.picked[0].canParticipate,undefined);
 }
 assert.equal(full.text,null);
 for(const change of [{stop:null},{stop:9},{stop:10},{entry:[10,9]},{entry:['9',10]},
   {entry:[null,null]},{canParticipate:false},{canParticipate:true},{name:''},{revoked:true},
   {participationPlan:{code:'600000',state:'invalid'}},
   {participationPlan:{code:'600000',state:'ready',canParticipate:true}}]){
  const x={...valid,...change},r=planReadout(record(x),now).plan.picked[0];
  assert.equal(r.referenceUnavailable,true);assert.equal(r.entry,null);assert.equal(r.stop,null);
  assert.equal(r.canParticipate,false);assert.equal(planReference(x,input.applyDate),null);
  assert.equal(planReference(r,input.applyDate),null);
 }
 for(const applyDate of ['下一交易日',null,'',undefined]){
  const view=planReadout({...input,applyDate},now);assert.equal(view.plan.picked[0].entry,null);
  assert.equal(planReference(valid,checkPlanSummary(view).apply),null);
 }
 assert.equal(planReference({...valid,referenceExpiresAt:1},input.applyDate),null);
});
async function start(t,input){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'plan-readout-clock-'));
 const clockFile=path.join(root,'clock');fs.writeFileSync(clockFile,String(now));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const server=fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8');
 const anchor='S.nextplan = S.nextplan ||';
 assert.equal(server.split(anchor).length,2);
 const f=await createFixture({count:0,clockFile,serverSource:server.replace(anchor,
   'S.nextplan = '+JSON.stringify(input)+' || S.nextplan ||')});
 t.after(()=>f.close());
 return f;
}
for(const [scenario,input,expected] of [['valid',record(),'listed'],['hidden relay conflict',bad.at(-1),'unavailable'],
 ['empty',null,'not-run']])test('same private GET, state and digest with no market: '+scenario,async t=>{
 const f=await start(t,input);
 const denied=await f.request('/api/nextplan','GET',null,f.viewerToken);
 assert.equal(denied.status,403);assert.doesNotMatch(denied.raw,/隔离标的|600000/);
 for(const url of ['/api/nextplan','/api/state','/api/mobile-digest']){
  const {body,status}=await f.request(url);
  assert.equal(status,200,url);
  const plan=url==='/api/nextplan'?body:body.nextplan;
  assert.equal(plan.status,expected,url);
  assert.doesNotMatch(JSON.stringify(plan),/未复核的自由文本|55 分门槛|77\.88/);
  if(expected==='listed'){
   const row=(plan.plan?.picked??plan.picked)[0];
   assert.equal(row.code,'600000');assert.deepEqual(row.entry,[9,10]);assert.equal(row.stop,8);
   assert.notEqual(row.canParticipate,true);
  }else{
   assert.equal(plan.plan,null);assert.equal(plan.cand,null);
   assert.doesNotMatch(JSON.stringify(plan),/隔离标的|600000/);
  }
 }
});
