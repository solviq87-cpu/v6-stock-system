'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const fixture=require.resolve('./governance-signal-evidence.test.js'),text=fs.readFileSync(fixture,'utf8');
const {context,live,source,fn}=new Function('require','__dirname',
 text.slice(0,text.indexOf("test('actual gate"))+'return {context,live,source,fn};')(createRequire(fixture),path.dirname(fixture));
const group=(levels,amounts)=>levels.map((limitUpCount,i)=>({code:'00000'+(i+1),sector:'同组',limitUpCount,amount:amounts[i]}));
function roles(t){
 const {c,calls}=context(t);
 c.S.ztDay='20261113';
 vm.runInContext([fn(source,'boardHeight'),fn(source,'classifySectorRoles'),fn(source,'buildZTRoleMap'),
  source.slice(source.indexOf('let _ztRoleCache ='),source.indexOf('function ztFollowOf(')),fn(source,'ztFollowOf')].join('\n'),c);
 return {c,calls};
}
test('same-day ties, missing, duplicate and switched sector members cannot silently reserve a notification',t=>{
 const {c,calls}=roles(t);
 const read=()=>c.ztFollowOf('000001');
 c.S.ztBySector={current:group([3,2,1,1],[1,2,3,1])};assert.equal(read(),'leader');
 c.S.ztBySector={current:group([1,2,1,3],[1,1,2,1])};assert.equal(read(),'follow');
 const gov=()=>c.govTake('000001','similar',false,80,live());
 assert.equal(gov().governanceEvidence.decision.reason,'FOLLOW_ROLE_REJECTED');
 for(const amounts of [[null,null,null,null],[2,2,2,2],[1,2,3,null],[3,3,1,1]]){
  const arr=group([1,1,1,1],amounts);c.S.ztBySector.current=arr;
  for(const g of [arr,[...arr].reverse()]){
   assert.equal(c.classifySectorRoles(g).map.size,0);
   assert.equal(read(),'unresolved');
   const r=gov();assert.equal(r.ok,false);assert.equal(r.governanceEvidence.decision.reason,'FOLLOW_ROLE_UNRESOLVED');
  }
 }
 const fresh=group([1,1,1,1],[4,3,2,1]);c.S.ztBySector={current:fresh};
 assert.equal(read(),'leader');fresh[3].amount=4;assert.equal(read(),'unresolved');
 fresh[3].amount=1;c.S.ztPool=fresh;c.S.ztPoolSourceStatus={status:'ready'};assert.equal(read(),'unresolved');
 c.S.ztGroupingSource=c.S.ztPoolSourceStatus;assert.equal(read(),'leader');
 c.S.ztBySector={a:fresh,b:[fresh[0]]};assert.equal(read(),'unresolved');
 c.S.ztDay='20261112';assert.equal(read(),null);
 assert.equal(c.PUSH_GOV.total,0);assert.equal(calls.saves,0);
});
test('unique roles remain usable when other ranks are unresolved, without changing the scoring inputs',t=>{
 const {c}=roles(t);
 const a=group([3,2,1,1],[null,null,1,1]),b=group([3,2,1,1],[null,null,1,2]);
 for(const rows of [a,[...a].reverse()]){
  const r=c.classifySectorRoles(rows);assert.equal(r.map.size,2);assert.equal(r.leader.code,'000001');assert.equal(r.deputy.code,'000002');
  assert.equal(r.mid,null);
 }
 const r=c.classifySectorRoles(b);assert.equal(r.mid.code,'000004');assert.equal(r.map.get('000003'),'follow');
});
test('desktop invalidates sector roles on a change of group or close watch on the same trade date',async()=>{
 const {sectorRoles}=await import('../public/nova/stock-roles.js');
 const day='2026-11-13',g=group([2,1],[1,2]);
 const state={ztDay:'20261113',ztBySector:[{sector:'同组',count:2,stocks:g}]};
 assert.equal(sectorRoles(state,day).get('000001').key,'leader');
 state.ztBySector=[{sector:'同组',count:2,stocks:group([1,2],[1,2])}];
 assert.equal(sectorRoles(state,day).get('000002').key,'leader');
 state.ztBySector[0].stocks=g.map(x=>({...x,role:null}));
 assert.equal(sectorRoles(state,day).size,0);
 state.ztBySector=[];state.marketRecovery={closeWatch:{day,complete:true,items:g}};
 assert.equal(sectorRoles(state,day).get('000001').key,'leader');
 state.marketRecovery.closeWatch.items=group([1,2],[1,2]);
 assert.equal(sectorRoles(state,day).get('000002').key,'leader');
});
