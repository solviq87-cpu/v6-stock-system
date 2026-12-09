'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {run}=require('../scripts/audit-data-source-readiness');

test('reviewed fields preserve known schema, unknown permissions and unmapped facts',()=>{
 const catalog=run(['--need']);assert.equal(catalog.needIds.length,10);
 for(const id of catalog.needIds){
  const result=run(['--need',id]);
  assert.equal(result.schemaStatus,'fields-documented');
  assert.equal(result.registrationReview,undefined);
  assert.equal(result.actualFieldCoverage,null);assert.equal(result.dispatchAllowed,false);
  assert.equal(result.authorizationVerified,false);assert.equal(result.canTrade,false);
 }
 const ann=run(['--need','cn-announcement','title','body','sentimentScore']);
 assert.deepEqual(ann.unmappedFields,['body','sentimentScore']);
 assert.equal(ann.schemaStatus,'fields-not-documented');assert.equal(ann.routes[0].declaredAccess,'permission-review');
 const daily=run(['--need','cn-daily-bars']);assert.deepEqual(daily.routes.map(r=>r.upstreamGroup),['eastmoney','eastmoney']);
 const financial=run(['--need','cn-financial-period','operatingCashToProfit']);
 assert.equal(financial.unregisteredImplementation,undefined);assert.deepEqual(financial.routes.map(r=>r.id),['eastmoney-financials']);
 assert.equal(financial.routes[0].declaredAccess,'permission-review');assert.equal(financial.routes[0].upstreamGroup,'eastmoney');
 const funds=run(['--need','cn-stock-funds','mainNetInflow','sourceTimestamp']);
 assert.deepEqual(funds.routes.map(r=>r.id),['eastmoney-stock-flow']);assert.equal(funds.routes[0].declaredAccess,'permission-review');
 assert.equal(funds.routes[0].upstreamGroup,'eastmoney');assert.equal(funds.actualFieldCoverage,null);assert.equal(funds.dispatchAllowed,false);
 assert.throws(()=>run(['--need','__proto__']));
 assert.throws(()=>run(['--need','cn-quote',...Array(25).fill('code')]));
 assert.throws(()=>run(['--need','cn-quote','--demand']));
});
test('the installed E1 contract alone matches a private E2-style demand to a reviewed route',t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'source-fields-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'demand.json');
 fs.writeFileSync(file,JSON.stringify({schemaVersion:1,market:'US',dataClass:'us-rates',subject:'US:10Y',
  factKey:'treasury-yield',unit:'percent',scope:'published-daily:2026-12-01',maxAgeMs:86400000,minimumGroups:2}),{mode:0o600});
 const result=run(['--need','us-treasury-yield','value','unsupported','--demand',file]);
 assert.deepEqual(result.unmappedFields,['unsupported']);assert.equal(result.actualFieldCoverage,null);
 const e1=path.resolve(__dirname,'../src/core/evidence-contract.js');
 if(!fs.existsSync(e1)){
  assert.deepEqual(result.registrationReview,{status:'e1-contract-unavailable',version:null,candidateCount:null,reviewedRouteIds:[]});
  return;
 }
 assert.equal(result.registrationReview.status,'registered-class-review');
 assert.deepEqual(result.registrationReview.reviewedRouteIds,['us-treasury-yield-curve']);
 assert.deepEqual(run(['--need','cn-quote','price','--demand',file]).registrationReview.reviewedRouteIds,[]);
 fs.writeFileSync(file,'{}');assert.throws(()=>run(['--need','us-treasury-yield','--demand',file]));
});
