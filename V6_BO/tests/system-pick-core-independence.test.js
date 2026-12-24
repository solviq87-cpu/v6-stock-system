'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..');
test('backend selection works in an isolated directory with no public UI tree',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-core-independent-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'rules.mjs');fs.copyFileSync(path.join(root,'src/core/system-pick-rules.mjs'),file);
 const rules=await import(pathToFileURL(file));
 const rows=[{code:'000001',name:'正常股票',score:80,paths:['低位启动']},{code:'000002',name:'ST风险',score:99}];
 assert.equal(rules.topSystemPicks(rows).length,1);assert.equal(rules.topSystemPicks(rows)[0].code,'000001');
 assert.deepEqual(rules.pickReasons(rows[0]),['低位启动']);assert.equal(rules.systemPickDay(rows[0],'20261210'),'2026-12-10');
});
test('current browser compatibility projection retains identical original pure rules',async()=>{
 const core=await import('../src/core/system-pick-rules.mjs'),view=await import('../public/nova/system-picks.mjs');
 for(const name of ['invalidPoolObservation','eligiblePick','pickReasons','topSystemPicks','systemPickDay'])assert.equal(core[name].toString(),view[name].toString(),name);
 const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
 assert.match(server,/const loadSystemPickRules = \(\) => import\('\.\/src\/core\/system-pick-rules\.mjs'\)/);
});

test('withdrawal or contradiction removes only that vote from server resonance and both research pools',async()=>{
 const {decisionResonance}=await import('../src/core/decision-model.mjs');
 const {selectResearchPicks,poolStateResult}=await import('../public/nova/market.js');
 const day='2026-12-21',now=Date.parse(day+'T15:01:00+08:00');
 const good={code:'600276',quoteAt:now-60000,focused:true,signals:['工程对照'],tradeDate:day};
 const definition=['focused','','','state:focused'];
 for(const change of [{revoked:true},{withdrawn:true},{retracted:true},{expired:true},{quoteConflict:true},
  {conflict:true},{quoteStatus:'conflict'},{quoteStatus:'future'},{sourceConflict:true},{quoteSourceConflict:true},
  {evidenceStatus:'conflict'},{missingReason:'invalid-reception-time'},{quoteMissingReason:'conflicting-quote-evidence'},
  {vendorQuoteAt:now-61000},{quoteTimestamp:now+1000},{symbol:'600884'},{currentSourceConfirmed:false}]){
  const bad={...good,...change},other={...good,code:'600884'};
  const state={dashboard:{rows:[bad,other]},yierAsOf:day,yierList:[good]};
  const votes=decisionResonance(state,{day,now,ranked:[bad,other]});
  assert.deepEqual(votes.get(good.code).map(x=>x.id),['relay-first'],JSON.stringify(change));
  assert.deepEqual(votes.get(other.code).map(x=>x.id),['ranked']);
  assert.deepEqual(selectResearchPicks(state,{now}).items.map(x=>x.code),[other.code]);
  assert.deepEqual(poolStateResult(definition,state).items.map(x=>x.code),[other.code]);
 }
});
