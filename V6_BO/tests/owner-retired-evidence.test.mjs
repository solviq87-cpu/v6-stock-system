import test from 'node:test';
import assert from 'node:assert/strict';
import {RETIRED_OWNER_ITEMS, permissionFor, retiredOwnerRoute} from '../public/nova/muse-wiring-permissions.mjs';
import {dispatchIntegrated,dispatchP3aWriteIsolated,dispatchP3a69LocalBackend} from '../public/nova/muse-integration-hub.mjs';
import {dispatchBinding} from '../public/nova/muse-wiring-runtime.mjs';
import {semanticsEntryGate} from '../public/nova/muse-wiring-envelope.mjs';
import {adjudicateP1a116Closure} from '../public/nova/muse-p1a-public-supply.mjs';
import {adjudicate64Claim,summarizeAdjudication64} from '../public/nova/muse-64-adjudication.mjs';

const retired = ['FN055','FN056','FN060','FN072','FD050','FD059','FD060','FD061','FD062',
  'FD063','FD064','FD065','FD083','FD084','RT032','RT033'];
const legacy = {role:'edit',authenticated:true,ok:true,approved:true,confirmed:true,realPost:true,
  responseVerified:true,countsAsReal:true,signoffDelta:1,level:'complete',status:'success',executed:true};

test('原 16 项保留编号，空载荷、带签收标志的旧回执和自报身份均不能兑现为授权或签收',async()=>{
  assert.deepEqual([...RETIRED_OWNER_ITEMS].sort(),retired.slice().sort());
  assert.ok(Object.isFrozen(RETIRED_OWNER_ITEMS));
  let calls=0;
  const trip=()=>{calls++;throw Error('retired condition reached a callback');};
  const opts={role:'edit',dispatchWrite:trip,dispatch58:trip,backend:trip,api:trip};
  for (const id of retired){
    for (const payload of [undefined,null,{},legacy,{get role(){return trip();}}]) {
      for (const spelling of [id,' '+id.toLowerCase()+' ']){
        const r=dispatchIntegrated(spelling,payload,opts);
        assert.equal(r.id,id);assert.equal(r.state,'retired',id);
        for (const key of ['ok','executed','countsAsReal','realPost','wired'])assert.equal(r[key],false,id+' '+key);
        for (const key of ['calls','applyCount','signoffDelta'])assert.equal(r[key],0,id+' '+key);
        assert.equal(r.acceptance,'not-formally-accepted');
        assert.equal(dispatchBinding(spelling,payload).state,'retired');
        assert.equal(semanticsEntryGate(spelling,payload).ok,false);
      }
    }
    for(const r of [await dispatchP3aWriteIsolated(id,'ok',opts),dispatchP3a69LocalBackend(id,opts)]){
      assert.equal(r.state,'retired',id);assert.equal(r.calls,0);assert.equal(r.ok,false);
    }
  }
  assert.equal(calls,0);
  for(const path of ['/api/lock/pending-approve','/api/lock/pending-list','/api/lock/pending-status','/api/feishu/probe']){
    assert.equal(retiredOwnerRoute(path),true);
    for(const method of ['GET','POST'])assert.equal(permissionFor('edit',method,path).allow,false);
  }
});

test('原 64 条保留 53 条有限证据，8 条审批与 3 个字段撤销，旧权威回执也不得改变分布',async()=>{
  const details=await summarizeAdjudication64();
  assert.equal(details.total,64);assert.equal(details.retired,11);
  assert.equal(details.entryReachable,53);assert.equal(details.isolatedEvidenceOk,11);
  assert.equal(details.convertsToComplete,0);assert.equal(details.signoffDelta,0);
  for(const id of details.retiredIds) {
    const r=adjudicate64Claim(id,legacy);
    assert.equal(r.claimAccepted,false);assert.equal(r.evidenceOk,false);assert.equal(r.verdict,'retired');
  }
  const closure=adjudicateP1a116Closure({items:[{...legacy,id:'FN072',state:'ready',realPayloadVerified:true}]});
  assert.deepEqual(closure.completeIds,[]);assert.deepEqual(closure.retiredIds,['FN072']);
  assert.equal(closure.signoffDelta,0);
});

test('field lookup keeps all historical card numbers without reviving shared access',async()=>{
 const {fieldDependencies}=await import('../public/nova/field-dependencies.mjs');
 const {registry}=await import('../public/nova/muse-wiring-registry.mjs');
 const rows=fieldDependencies();
 assert.equal(rows.length,268);
 const retired=rows.filter(row=>row.retired);
 assert.deepEqual(retired.map(row=>row.id),[50,59,60,61,62,63,64,65,83,84].map(n=>'FD0'+n));
 for(const row of retired){
  assert.deepEqual(row.cards,row.id==='FD050'?['C13','C33']:['C15']);
  for(const id of row.cards)assert.ok(!registry.fieldsForCard(id,row.method).some(f=>f.path===row.route&&f.field===row.field));
 }
});
