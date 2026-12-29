'use strict';
// MD13 / MD36. An omission can qualify a single prior public display.
// It cannot add a quote to a monitor result or count as a fresh receipt.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const {beginPublicFocus}=require('../src/server/public-focus-preview');
const file=require.resolve('./em-request-budget.test.js'),source=fs.readFileSync(file,'utf8');
const load=createRequire(file);
const isolated=Object.assign(id=>id!=='node:vm'?load(id):{...vm,createContext:o=>vm.createContext({
 ...o,structuredClone,require:k=>k==='./src/core/six-photo-backups'?{photoQuoteFallback:()=>[]}:o.require(k)
})},{resolve:load.resolve});
const {fixture,epoch}=Function('require','__dirname',source.slice(0,source.indexOf('\ntest('))+
 '\nreturn {fixture,epoch};')(isolated,path.dirname(file));
const ids=Array.from({length:4},(_,i)=>String(i+1).padStart(6,'0'));
const [a,b,c,d]=ids;
const em=(f12,patch={})=>({f12,f13:0,f14:'SAMPLE',f2:10.1,f3:1,f5:300000,f6:3e8,f8:3,
 f15:10.4,f16:9.6,f17:10,f18:10,f20:2e10,f21:1e10,f22:1,f10:1,f11:0,f124:epoch/1000,...patch});
const packet=diff=>({body:JSON.stringify({rc:0,data:{total:diff.length,diff}})});
function tx(code){
 const f=Array(46).fill('');
 Object.assign(f,{1:'SAMPLE',2:code,3:'10.2',4:'10',5:'10',6:'300000',30:'20261113100000',32:'2',33:'10.4',34:'9.6',37:'30000',38:'3',44:'100',45:'200'});
 return 'v_sz'+code+'="'+f.join('~')+'";';
}
async function run({primary=[],backup={body:tx(b)},shared=false,monitor=true,fail=false}={}){
 const h=fixture({respond:(_,n)=>n===1?packet([em(a),...primary]):backup});
 const early=shared?h.api.fixture.fetchBatchSnapshotEM(ids,{monitor:true}):null;
 const omitted=[],rejected=new Map(),conflictTicks=[];
 const pending=h.api.fetchBatchSnapshot(ids,{monitor,dispatches:new WeakMap(),privateOnly:[d],rejected,conflictTicks,
  focusDisplay:{codes:ids,receive(){},missing(codes){
   omitted.push(...codes);codes.length=0;if(fail)throw Error('display refused');
  }}});
 await h.advance(5000);
 if(shared)await early;
 const rows=await pending;
 assert.equal(h.starts.length,2);
 return {omitted,returned:Array.from(rows,q=>q.code),rejected,conflictTicks};
}
test('only one omitted public code after two original replies, absent from formal rows even on display failure',async()=>{
 const result=await run({fail:true});
 assert.deepEqual(result.omitted,[c]);
 assert.deepEqual(result.returned,[a,b]);
 assert.equal(result.rejected.size,0);
 assert.equal(result.conflictTicks.length,0);
 for(const opt of [{shared:true},{monitor:false},{backup:{body:tx(b)+tx(c)}}])
  assert.deepEqual((await run(opt)).omitted,[]);
});
test('withdrawn, disputed, stale, malformed, wrong-market and non-dispatched originals never count as pure omissions',async()=>{
 const cases=[
  {primary:[em(c,{sourceReceipt:{quality:{withdrawn:true}}})]},
  {primary:[em(c),em(c,{f2:10.2})]}, {primary:[em(c,{f124:epoch/1000-19})]},
  {primary:[em(c,{f13:1})]}, {primary:[em(c,{f2:'-'})]},
  {backup:{body:tx(b)+'v_sz'+c+'="";'}}, {backup:{body:tx(b)+tx(c).replace('v_sz','v_sh')}},
  {backup:{body:' '}},{backup:{body:tx(b)+'<html>invalid</html>'}},
  {backup:{status:429}},{backup:{error:new Error('request timeout')}}
 ];
 for(const [i,opt] of cases.entries()){
  const result=await run(opt);
  assert.deepEqual(result.omitted,[],String(i));
  assert(!result.returned.includes(c),String(i));
 }
});
test('the bridge rechecks public scope, seals once, and failed rounds pass no omissions',()=>{
 function open(){
  const results=[];
  const preview={beginFocus(){
   const r=()=>{};r.finish=(...args)=>results.push(args);return r;
  }};
  const plan={codes:ids,marketCodes:[a,b,c],discoveryNominations:new Map([[c,{}]])};
  const roster={identity:{verifiedMembership:true},codes:new Set(ids),day:'2026-11-13',receivedAt:epoch-10};
  const ref=beginPublicFocus({preview,plan,roster,clock:()=>epoch+60,state:{lastPx:new Map()},startedAt:epoch,dispatches:new WeakMap()});
  return {ref,results};
 }
 const {ref,results}=open();
 ref.missing([a,a,b,c,d]);ref.finish([{code:b}]);ref.missing([b]);ref.finish([]);
 assert.deepEqual(results,[[[],[a]]]);
 const failed=open();failed.ref.missing([a]);failed.ref.finish();failed.ref.finish([]);
 assert.deepEqual(failed.results,[[]]);
});
test('a failed or ambiguous earlier transmission is not repaired into a fresh omission',async()=>{
 const names=Array.from({length:62},(_,i)=>String(i+1).padStart(6,'0'));
 for(const failed of ['primary','first backup','second backup']){
  const h=fixture({respond:(url,n)=>{
   if(failed==='primary'){
    if(n===1)return {error:Error('socket hang up')};
    return n===2?packet([em(a)]):{body:tx(b)};
   }
   if(n===1)return packet([em(a)]);
   if(n===(failed==='first backup'?2:3))return {error:Error('request timeout')};
   return {body:tx(b)};
  }});
  const omitted=[];
  const work=h.api.fetchBatchSnapshot(failed==='primary'?ids:names,{monitor:true,dispatches:new WeakMap(),
    rejected:new Map(),conflictTicks:[],focusDisplay:{codes:names,receive(){},missing:codes=>omitted.push(...codes)}});
  await h.advance(6500);
  const rows=await work;
  assert(h.starts.length>=3);
  assert.deepEqual(Array.from(rows,q=>q.code),[a,b]);
  assert.deepEqual(omitted,[],failed);
 }
});
