'use strict';
// Isolated file-format tests. No store, scheduler, push queue or network.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {files,retained}=require('../src/selection/retained');
const {evaluateRelay}=require('../src/selection/relay');
const {buildLimitReviewPool}=require('../src/core/limit-review-pool');
const {fixture,day,compact,now,receivedAt,stamp}=require('./fixtures/personal-relay.cjs');
function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-retained-')),names=files.map(f=>path.join(root,f));
 fs.mkdirSync(path.join(root,'data'),{mode:0o700});
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const save=(i,data)=>fs.writeFileSync(names[i],JSON.stringify(data),{mode:0o600});
 return {root,names,read:()=>retained(root,now),save};
}
const at=stamp('14:58'),tick=stamp('14:56');
function archive(){
 const row={name:'样本',code:'600000',quoteAt:tick,receivedAt:tick+1,tradeDate:day};
 const card=value=>({value:structuredClone(value),capturedAt:at,day:compact});
 const scan={asOf:at-1,items:[row]};
 return {schemaVersion:1,entries:{
  'state:all':card({stocksAt:tick+1,dashboard:{observedAt:tick+1,rows:[row]},trendPool:[row]}),
  'intraday:all':card(scan),'wash:all':card(scan),
  'auction:all':card(scan),
  'shortline:all':card({candidates:[row],generatedAt:at-2}),
  'preseal:all':card({snapshotDay:day,asOf:at-1,generatedAt:at,presealScope:{day,eventStocks:1,priorStocks:1},
   items:[{code:row.code,name:row.name,inPool:true,priorAt:tick-1,firstSealAt:tick}]})
 }};
}
function strategies(){
 const out=evaluateRelay(fixture(),now);
 return {at:now,yierAsOf:compact,lianbanAsOf:compact,yierList:out['relay-first'].items,
  lianbanList:out['relay-next'].items};
}
test('closing reader restores only original rows, dates and clocks without writing',t=>{
 const {save,read,names}=setup(t),data=archive();
 save(0,data);
 const before=fs.readFileSync(names[0]),result=read();
 assert.deepEqual(Object.keys(result).sort(),['auction','intraday','preseal','ranked','shortline','trend','wash']);
 for(const pool of Object.values(result)){
  assert.equal(pool.day,day);
  assert.equal(pool.status,'retained');assert.equal(pool.items.length,1);
  assert.ok(pool.missing.length);
  assert.equal(pool.items[0].selectedAt,undefined);
 }
 assert.equal(result.preseal.items[0].quoteAt,undefined);
 assert.deepEqual(fs.readFileSync(names[0]),before);
});
test('inconsistent clocks, withdrawals and a forged standalone dashboard cannot repopulate a card',t=>{
 const {read,save}=setup(t),data=archive(),e=data.entries;
 e['state:all'].value.dashboard.observedAt+=5;
 e['dashboard:all']=e['state:all'];
 e['shortline:all'].capturedAt=now;
 e['preseal:all'].value.items[0].priorAt=tick;
 e['wash:all'].value.items=[{...e['wash:all'].value.items[0],quoteAt:now}];
 e['auction:all'].value={...e['auction:all'].value,withdrawn:true};
 save(0,data);
 assert.deepEqual(Object.keys(read()).sort(),['intraday','trend']);
});
test('saved relay cards retain their original ranking, share the second-board projection and reject wrong days',t=>{
 const {save,read}=setup(t),data=strategies();
 save(1,data);
 const out=read();
 assert.deepEqual(out['relay-first'].items,JSON.parse(JSON.stringify(data.yierList)));
 assert.equal(out['relay-second'].items.length,3);
 assert.ok(out['relay-second'].items.every(r=>out['relay-next'].items.includes(r)&&r.level===2));
 data.yierAsOf='20261224';save(1,data);
 assert.deepEqual(Object.keys(read()).sort(),['relay-next','relay-second']);
 data.lianbanList[0].researchEvidence.receivedAt=now+1;save(1,data);
 assert.deepEqual(read(),{});
});
test('review-only limit pool requires its own complete supplier record',t=>{
 const {read,save}=setup(t),s=fixture();
 const {rows,meta}=buildLimitReviewPool(s.ztPool,{tradeDate:day,providerMeta:{totalCount:s.ztPool.length,receivedAt}});
 const z={day:compact,at:now,pool:s.ztPool,reviewPool:rows,reviewMeta:meta};
 save(2,z);const out=read();
 assert.deepEqual(Object.keys(out),['limits']);assert.equal(out.limits.items.length,8);
 z.reviewPool.pop();save(2,z);assert.deepEqual(read(),{});
});
test('unsupported owners, broad permissions and linked files do not authorize history',t=>{
 const {save,read,names}=setup(t),dir=path.dirname(names[0]);
 save(0,archive());assert.ok(read().ranked);
 fs.chmodSync(names[0],0o644);assert.deepEqual(read(),{});
 fs.chmodSync(names[0],0o600);
 fs.chmodSync(dir,0o755);assert.deepEqual(read(),{});
 fs.chmodSync(dir,0o700);
 const target=path.join(dir,'copy');
 fs.linkSync(names[0],target);assert.deepEqual(read(),{});
 fs.unlinkSync(names[0]);fs.symlinkSync(target,names[0]);assert.deepEqual(read(),{});
});
