'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {gunzipSync}=require('node:zlib');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
const {reconcileAccountSnapshot}=require('../src/core/account-safety-state');
const readout=import('../public/nova/account-readout.mjs');
function originalReport(t,name){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-protected-view-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'account.json'),bytes=gunzipSync(fs.readFileSync(path.join(__dirname,'fixtures',name+'.json.gz')));fs.writeFileSync(file,bytes);
 const report=createPaperApplicationService({file,readOnly:true,clock:()=>Date.parse('2026-11-17T10:00:00+08:00')}).reconcile();
 assert.deepEqual(fs.readFileSync(file),bytes,'presentation source is the unchanged original authority snapshot');return report;
}
test('proven original corporate amount conflict is visible despite narrower internal consistency',async t=>{
 const report=originalReport(t,'stage4-original-corporate-conflict'),before=JSON.stringify(report),{authorityReconciliationReadout}=await readout;
 assert.equal(report.internallyConsistent,true);assert.equal(report.status,'restricted');
 const value=authorityReconciliationReadout(report);assert.equal(value.state,'restricted');assert.match(value.label,/已限制新增风险/);
 assert.match(value.corporate,/已证权益结算金额矛盾/);assert.match(value.reasons.join('；'),/只读保护/);assert.doesNotMatch(value.label,/一致/);
 assert.equal(JSON.stringify(report),before);
});
test('a valid old unversioned settlement stays readable without being certified as V1 or a conflict',async t=>{
 const report=originalReport(t,'stage4-original-corporate-valid'),{authorityReconciliationReadout}=await readout,value=authorityReconciliationReadout(report);
 assert.equal(value.state,'consistent');assert.equal(value.corporate,'旧权益金额未版本认证');
 assert.doesNotMatch(value.corporate,/矛盾|V1|外部已核验/);assert.match(value.exposure,/逐笔核验/);
});
test('the original quantity mismatch stays visible while the backend denies new exposure',async()=>{
 const file=path.join(__dirname,'fixtures/stage4-original-corporate-valid.json.gz');
 const book=JSON.parse(gunzipSync(fs.readFileSync(file)));
 const options={tradeDate:'2026-11-17'};
 assert.equal(reconcileAccountSnapshot(book,options).status,'consistent');
 book.account.positions['600000'].quantity+=1;
 const report=reconcileAccountSnapshot(book,options);
 assert.equal(report.status,'mismatch');
 assert.equal(report.internallyConsistent,false);
 assert.equal(report.newExposureAllowed,false);
 assert.ok(report.reasonCodes.includes('LOT_QUANTITY_MISMATCH'));
 const {authorityReconciliationReadout}=await readout;
 const view=authorityReconciliationReadout(report);
 assert.equal(view.state,'mismatch');
 assert.match(view.label,/核验异常/);
 assert.match(view.exposure,/不允许新增风险/);
 assert.ok(view.reasonCodes.includes('LOT_QUANTITY_MISMATCH'));
});
test('a backend denial cannot turn green because an older status or internal consistency field says consistent',async()=>{
 const {authorityReconciliationReadout}=await readout;
 for(const extra of [{newExposureAllowed:false},{status:'restricted'},{corporateAmountEvidence:{status:'unknown',requiresProtection:true}}]){
  const value=authorityReconciliationReadout({mode:'original-account-reconciliation',status:'consistent',internallyConsistent:true,newExposureAllowed:true,...extra});
  assert.equal(value.state,'restricted');assert.match(value.exposure,/不允许新增风险/);assert.doesNotMatch(value.corporate,/已证.*矛盾/);
 }
});
test('missing and malformed reports remain unknown instead of a fabricated clean account',async()=>{
 const {authorityReconciliationReadout}=await readout;
 for(const value of [null,{},[],{mode:'wrong',status:'consistent'},{mode:'original-account-reconciliation',status:'consistent',internallyConsistent:true}]){
  const view=authorityReconciliationReadout(value);assert.equal(view.state,'unknown');assert.match(view.exposure,/待核验/);
 }
});
test('only bounded textual reason codes reach the summary, never a private object or path',async()=>{
 const {authorityReconciliationReadout}=await readout;
 const value=authorityReconciliationReadout({mode:'original-account-reconciliation',status:'restricted',newExposureAllowed:false,
  reasonCodes:[{privateMarker:'must-not-render'},'/private/config.json','OTHER_ORIGINAL_RESTRICTION','OTHER_ORIGINAL_RESTRICTION',null]});
 assert.deepEqual(value.reasonCodes,['OTHER_ORIGINAL_RESTRICTION']);assert.match(value.reasons[0],/OTHER_ORIGINAL_RESTRICTION/);
 assert.doesNotMatch(JSON.stringify(value),/must-not-render|private\/|object Object/);
});
test('the original opening-precision restriction has a concrete reason instead of a missing-data label',async()=>{
 const {authorityReconciliationReadout}=await readout;
 const value=authorityReconciliationReadout({mode:'original-account-reconciliation',status:'restricted',internallyConsistent:true,newExposureAllowed:false,reasonCodes:['OPENING_CASH_PRECISION_CONFLICT']});
 assert.equal(value.state,'restricted');assert.match(value.reasons[0],/初始本金金额精度.*已证矛盾/);assert.doesNotMatch(value.reasons[0],/证据尚未齐备/);
});
