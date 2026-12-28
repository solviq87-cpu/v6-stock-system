'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {restore,summary}=require('../src/core/learning-sample-audit');
const sample={type:'histzt',hist:true,date:'2026-11-19',ts:2,code:'002077',prob:58};
test('reimport keeps the earlier complete observation and all original duplicates exactly once',()=>{
  const first={...sample,date:'20261119',ts:1};
  const learn={signals:[sample,first]};
  assert.equal(restore(learn),true);
  assert.deepEqual(learn.signals,[first]);
  learn.signals[0].prob=null;
  assert.deepEqual(learn.duplicateArchive,[{conflict:false,records:[sample,first]}]);
  const reboot=structuredClone(learn);
  assert.equal(restore(reboot),false);
  assert.deepEqual(reboot,learn);
  assert.deepEqual(summary(reboot,Date.now()),{duplicates:1,conflicts:0,missing:1,cohorts:[]});
});
test('conflicting inputs and clocks cannot graft an outcome onto a different decision',()=>{
  const first={...sample,hist:false,type:'trendsig',prob:null,paths:['A']};
  const other={...first,ts:3,paths:['B'],prob:75,resolved:{hit:true}};
  const learn={signals:[other,first]};
  assert.ok(restore(learn));
  assert.deepEqual(learn.signals,[{...first,void:true,duplicateConflict:true}]);
  assert.deepEqual(summary(learn,Date.now()),{duplicates:1,conflicts:1,missing:0,cohorts:[]});
  assert.deepEqual(learn.duplicateArchive[0].records,[other,first]);
});
