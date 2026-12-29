import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkedPools,resultLabel} from '../public/nova/selection-pools.js';

// Unit input for the presentation boundary, never persisted or published.
const day='2026-12-25',now=Date.parse(day+'T16:00:00+08:00');
const ids=['auction','relay-first','relay-second','relay-next',...Array.from({length:18},(_,i)=>'group-'+i)];
const item=(code)=>({code,name:'规则样本',signalId:'unit'+code,day,score:55,
 scoreBasis:['原规则'],reasons:['量价核对'],risks:['低开'],invalidation:['封单撤回'],
 sourceAt:now-30000,selectedAt:now-10000,canNotify:false,canRecommend:false});
function batch(){
 const pools=ids.map(id=>({id,label:id,group:'展示组',status:'unavailable',count:null,missing:['缺数据'],items:[]}));
 Object.assign(pools[1],{status:'complete',items:[item('600000')],count:1,missing:[]});
 Object.assign(pools[2],{status:'complete',items:[],count:0,missing:[]});
 Object.assign(pools[3],{status:'partial',items:[item('600007')],count:null,missing:['缺少资金']});
 return {ok:true,day,status:'partial',completedAt:now,canNotify:false,pools,version:'unit',plans:null};
}
test('22 pools keep null distinct from zero and partial counts',()=>{
 const data=batch(),before=structuredClone(data),result=checkedPools(data,now);
 assert.deepEqual(data,before);
 assert.deepEqual(result.pools.slice(0,4).map(resultLabel),['缺少数据','1 只','0 只','已列 1 只']);
 assert.deepEqual(result.pools.map(p=>p.id),ids);
 assert.match(result.plans.issue,/未取得/);
 for(const status of ['idle','expired','error','running','unavailable']){
  const state=checkedPools({...data,status},now);
  assert.equal(state.active,false);
  assert.equal(state.pools[2].count,null);
  assert.doesNotMatch(resultLabel(state.pools[1]),/只/);
 }
});
test('wrong overall dates, identity, permissions and duplicate pool ids cannot publish',()=>{
 for(const change of [d=>d.day='2026-12-28',d=>d.completedAt++,d=>d.canNotify=true,d=>d.canRecommend=true,
   d=>d.pools.pop(),d=>d.pools[0].id=d.pools[21].id,d=>d.pools[3].id='ignored']){
  const data=batch();change(data);assert.throws(()=>checkedPools(data,now));
 }
});
test('malformed signal or stale count invalidates only the affected producer',()=>{
 for(const change of [(p,r)=>r.selectedAt=now+1, (p,r)=>r.symbol='600007',(p,r)=>r.canNotify=true,
   (p,r)=>r.day='2026-12-24',(p,r)=>r.sourceAt=now,(p,r)=>r.score=Infinity,
   (p,r)=>r.reasons=[{}],(p,r)=>r.signalId='',p=>p.count=0]){
  const data=batch();change(data.pools[1],data.pools[1].items[0]);
  const {pools}=checkedPools(data,now);
  assert.equal(pools[1].count,null);assert.equal(pools[1].items.length,0);
  assert.equal(pools[1].status,'error');
  assert.equal(pools[2].status,'complete');assert.equal(pools[3].items.length,1);
 }
});
test('main and high-risk plans share existing date and member conflict checks',()=>{
 const data=batch();
 data.plans={day,applyDate:'2026-12-28',main:[item('600000')],relay:[item('600007')]};
 const {plans}=checkedPools(data,now);
 assert.equal(plans.applyDate,'2026-12-28');
 assert.deepEqual(plans.main,data.plans.main);
 assert.deepEqual(plans.relay,data.plans.relay);
 for(const change of [p=>p.main=null,p=>p.day='2026-12-24',p=>p.applyDate=day,
  p=>p.applyDate='2026-12-26',p=>p.relay[0].code=p.main[0].code,p=>p.main[0].revoked=true]){
  const copy=structuredClone(data);change(copy.plans);
  assert.ok(checkedPools(copy,now).plans.issue);
 }
});
test('history keeps the archive date and never joins a different current batch',()=>{
 const data=batch(),prior='2026-12-24';
 Object.assign(data.pools[1],{day:prior,status:'retained',count:null});
 data.pools[1].items[0].day=prior;
 data.pools[1].items[0].selectedAt=null;
 data.pools[1].items[0].sourceAt=null;
 const out=checkedPools(data,now);
 assert.equal(out.pools[1].day,prior);
 assert.equal(resultLabel(out.pools[1]),'留存记录');
 data.pools[1].status='partial';
 assert.equal(checkedPools(data,now).pools[1].status,'error');
});
