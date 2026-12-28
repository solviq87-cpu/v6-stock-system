import test from 'node:test';
import assert from 'node:assert/strict';
import {createFixture} from '../tests/helpers/v6-studio-fixture.js';
import {radarCardCheck} from '../public/nova/radar-card-check.mjs';
import {payloadRejection} from '../public/nova/muse-wiring-state.mjs';
import {createOpportunityRadar} from '../src/server/opportunity-radar.js';
import {appendEvent} from '../src/core/research-workspace-store.js';
import {readPickReviewResearch,freezeBoard,dailyReview} from '../src/core/daily-pick-review.js';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const date='2026-11-20',code='600000',at=Date.parse(date+'T10:10:00+08:00');
const pick='/api/decision-center/pick-review',radar='/api/opportunity-radar/receiver';
const check=(id,body)=>radarCardCheck(id,{[id==='C37'?pick:radar]:body},{date,code}).join(' ');
function temp(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'radar-card-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return dir;
}
test('authenticated dated HTTP reads isolate unrelated locked research from absent freezes and receiver preferences',async t=>{
 const f=await createFixture({count:1});
 t.after(()=>f.close());
 const review=(await f.request(pick+'?day='+date)).body;
 const receiver=(await f.request(radar+'?day='+date)).body;
 assert.equal(review.result.status,'no-freeze');
 assert.match(check('C37',review),/未留存.*未知/);
 assert.match(check('C38',receiver),/接收设置版本 0.*优先级 3/);
 for(const [id,data] of [['C37',review],['C38',receiver]]){
  for(const patch of [{locked:true},{denied:true},{simulated:true},{ok:false},{meta:{ok:false}}])
   assert.match(check(id,{...data,...patch}),/暂无法核对/);
  for(const patch of [{day:'2026-11-19'},{asOf:Date.now()+100000}]){
   assert.match(check(id,{...data,result:{...data.result,...patch}}),/未采信/);
  }
 }
});
test('radar receiver revision, focus and priority come from persisted actor preferences, not scan status',t=>{
 const root=temp(t);
 const service=createOpportunityRadar({root,canWrite:()=>true,clock:()=>at});
 service.updateReceiver('edit',{action:'preferences',revision:0,focus:[code],preferences:{minimumPriority:2}},[]);
 const data=createOpportunityRadar({root}).view({day:date,now:at,actor:'edit',publicOnly:false});
 const result={...data,scanProgress:{status:'failed',error:'private'}};
 const reply={ok:true,result};
 assert.ok(payloadRejection(reply));
 assert.match(check('C38',reply),/版本 1.*优先级 2.*在关注范围内/);
 assert.doesNotMatch(check('C38',reply),/private|600000/);
 for(const patch of [{revision:-1},{focus:[code,code]},{preferences:{...data.receiver.preferences,minimumPriority:0}},{status:'unavailable'}]){
  assert.match(check('C38',{ok:true,result:{...result,receiver:{...data.receiver,...patch}}}),/无法核对/);
 }
});
test('original journal row and window denominator checked before displaying a pending selection',t=>{
 const dir=temp(t),root=path.join(dir,'picks'),workspaceRoot=path.join(dir,'research');
 const decisionId='c'.repeat(64);
 const board={authority:'fayo-decision-center',schemaVersion:1,day:date,calculatedAt:at,sessionOpen:true,ruleVersion:'native-test-rule',
  scan:{status:'finished',validQuotes:1,examined:1},weather:{status:'green',canConsider:true},reasons:[],reviewControls:[],
  cards:[{code,authority:'fayo-decision-center',day:date,decisionId,reason:'原量价',priceBasis:'unadjusted',
   plan:{decisionId,buyLow:9.8,buyHigh:10,target:12,stop:9},quoteBasis:{code,price:10,source:'tencent',quoteAt:at-500,receivedAt:at-200},
   resonanceStrategies:[{id:'volume',label:'量价'}],conclusion:{evidence:[]}}]};
 freezeBoard(root,board,{now:at,authorize:()=>true});
 const result=readPickReviewResearch({root,workspaceRoot,day:date,now:at+1000});
 assert.match(check('C37',{ok:true,result}),/冻结入选 1 只.*待收盘 1 只/);
 const now=Date.parse('2026-11-23T16:10:00+08:00');
 appendEvent(workspaceRoot,'analysis',{asOf:now-2000,symbol:code,provider:'tencent',observationHash:'d'.repeat(64),
   priceBasis:'unadjusted',bars:[{date:'2026-11-23',open:9,low:8,high:12,close:9.5,volume:9000,knownAt:now-3000,
   corporateAction:false,corporateActionKnownAt:now-4000}]},{requestId:'source_'+now,now});
 dailyReview({root,workspaceRoot,day:date,now,save:true,authorize:()=>true});
 const later=readPickReviewResearch({root,workspaceRoot,day:date,now:now+1000});
 assert.equal(later.counts.observed,1);
 assert.match(check('C37',{ok:true,result:later}),/已回验 1 只.*下跌 1 只/);
 later.rows[0].windows[0].changePct=-1;
 assert.match(check('C37',{ok:true,result:later}),/暂不采信/);
 const [row]=result.rows;
 for(const invalid of [{...row,price:0},{...row,freezeHash:'bad'},{...row,windows:[]},{...row,quoteAt:at+1}]){
  assert.match(check('C37',{ok:true,result:{...result,rows:[invalid]}}),/暂不采信/);
 }
});
