'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto');
const {createFastStockWatch}=require('../src/core/fast-stock-watch');
const {watchConditionAlert}=require('../src/core/watch-condition-alert');
const {createOpportunityRadar}=require('../src/server/opportunity-radar');
const at=Date.parse('2026-12-02T10:30:00+08:00'),day='2026-12-02';
const condition={direction:'above',price:10.1,approachDistance:.2,expiresAt:at+60000};
const reordered={expiresAt:condition.expiresAt,approachDistance:.2,price:10.1,direction:'above'};
const quote=(now=at,price=10)=>({code:'600001',name:'自选样本',price,quoteAt:now-500,receivedAt:now,
 quoteSource:'tencent',quoteMode:'public-live-unverified',canNotify:true,canTrade:true,pct:0,volume:100});
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'watch-identity-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 return root;
}

test('A38 the same saved condition has one identity across JSON field order and journal restart',t=>{
 const root=fixture(t),file=path.join(root,'watch.json');let now=at;
 const store=createFastStockWatch(file),options={root:path.join(root,'radar'),clock:()=>now,canWrite:()=>true};
 store.set('600001',true,'自选样本',reordered);
 const original=watchConditionAlert(store.read()[0],quote(),{now});
 assert.equal(original.watchCondition.state,'near');
 const radar=createOpportunityRadar(options);
 radar.observe({signals:[{...original,ts:now,signalId:'a'.repeat(64),evidenceArchiveStatus:'archived'}],quotes:[quote()]});
 store.set('600001',true,'自选样本',condition);
 now+=1000;
 const restored=createOpportunityRadar(options),saved=createFastStockWatch(file).read()[0];
 assert.equal(watchConditionAlert(saved,quote(now),{now,previous:restored.watchState(saved.code)}),null);
 assert.equal(restored.view({day,publicOnly:false,actor:'edit',quotes:[quote(now)]}).items[0].history.length,1);
 assert.equal(restored.view({day,quotes:[quote(now)]}).items.length,0);
 const confirmed=watchConditionAlert(saved,quote(now,10.2),{now,previous:restored.watchState(saved.code)});
 assert.equal(confirmed.watchCondition.state,'confirmed');
 assert.equal(confirmed.watchCondition.key,original.watchCondition.key);
});

test('A38 legacy condition keys remain deduplicated by their exact saved business values',()=>{
 const legacy={...condition,key:createHash('sha256').update(JSON.stringify(['600001',reordered])).digest('hex'),state:'near'};
 const item={code:'600001',condition};
 assert.equal(watchConditionAlert(item,quote(),{now:at,previous:legacy}),null);
 const withdrawn=watchConditionAlert(item,quote(at,9),{now:at,previous:legacy});
 assert.equal(withdrawn.watchCondition.state,'waiting');
 assert.equal(withdrawn.type,'自选条件撤回');
 for(const changed of [{...condition,price:10.2},{...condition,expiresAt:at+61000}]){
  const next=watchConditionAlert({code:item.code,condition:changed},quote(at,9),{now:at,previous:legacy});
  assert.equal(next,null,'a different condition cannot withdraw the saved condition');
 }
});

test('A38 stable condition identity preserves the original quote and expiry gates',()=>{
 const item={code:'600001',condition};
 const first=watchConditionAlert(item,quote(),{now:at});
 for(const q of [quote(at-16000),{...quote(),sourceConflict:true},{...quote(),code:'600002'},{...quote(),canNotify:false}])
  assert.equal(watchConditionAlert(item,q,{now:at,previous:first.watchCondition}),null);
 assert.equal(watchConditionAlert(item,quote(condition.expiresAt,11),{now:condition.expiresAt,previous:first.watchCondition}),null);
 const changed=watchConditionAlert({code:'600001',condition:{...condition,price:10.2}},quote(at,10.15),{now:at,previous:first.watchCondition});
 assert.equal(changed.watchCondition.state,'near');
 assert.notEqual(changed.watchCondition.key,first.watchCondition.key);
});

test('A27 actual tick admits only the still-saved condition and one requested quote after collection',()=>{
 const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const start=source.indexOf('    const alerts = [];let watchChanged=false;');
 const end=source.indexOf('    for (const s of snaps) {',start);
 assert.ok(start>=0&&end>start);
 const run=new Function('require','watchedItems','fastStockWatch','watchQuotes','codes','now','opportunityRadar','captureProductionSignal','S','dataCapOf','replaceQueuedWatchObservation',source.slice(start,end)+'\nreturn {alerts,watchChanged};');
 const item={code:'600001',name:'自选样本',condition};
 const check=(current,rows,codes=['600001'])=>{
  const S={signals:[]};
  const result=run(id=>{assert.equal(id,'./src/core/watch-condition-alert');return require('../src/core/watch-condition-alert');},
   [item],{read:()=>{if(current===null)throw Error('watch unavailable');return current;}},rows,codes,at,
   ()=>({watchState:()=>null}),record=>({...record,evidenceArchiveStatus:'archived'}),S,()=>100,()=>false);
  assert.equal(result.alerts.length,S.signals.length);
  assert.equal(result.watchChanged,S.signals.length>0);
  return S.signals;
 };
 assert.equal(check([item],[quote()]).length,1);
 assert.equal(check([{...item,condition:reordered}],[quote()]).length,1);
 for(const current of [[],null,[{...item,condition:{...condition,price:10.2}}]])assert.equal(check(current,[quote()]).length,0);
 assert.equal(check([item],[quote(),quote(at,10.2)]).length,0);
 assert.equal(check([item],[quote(),{...quote(),sourceConflict:true}]).length,0);
 assert.equal(check([item],[quote()],[]).length,0);
 assert.equal(check([item],[{...quote(),canNotify:false}]).length,0);
});
