import test from 'node:test';
import assert from 'node:assert/strict';
import {MODULE08_IDS,MODULE12_IDS,MODULE08_FIELDS,pushLogView,reportView} from '../public/nova/muse-wiring-batch16.mjs';
test('module08/12 ids',()=>{assert.equal(MODULE08_IDS.length,8);assert.equal(MODULE12_IDS.length,4);assert.equal(MODULE08_FIELDS.length,5);});
test('pushLog tally unknown not success dedupe',()=>{
 const v=pushLogView({log:[{id:1,status:'accepted'},{id:1,status:'accepted'},{id:2,status:'weird'},{id:3,status:'timeout'},{id:4,status:'delivered',token:'x'}],count:99,shown:5,sentToday:0},{role:'edit'});
 assert.equal(v.rowCount,4);assert.equal(v.tally.unknown,1);assert.equal(v.tally.confirmed,1);
 assert.equal(v.sentToday,'0');assert.equal(v.countMismatch,false);assert.equal(v.rawCount,5);assert.equal(v.dedupRemoved,1);
 assert.ok(!JSON.stringify(v).includes('"x"'));});
test('pushLog viewer blocked missing dash',()=>{
 assert.equal(pushLogView({log:[]},{role:'view'}).allowed,false);
 assert.equal(pushLogView({log:[]}).allowed,false);const v=pushLogView({},{role:'edit'});assert.equal(v.count,'—');assert.equal(v.rowCount,0);});
test('reportView counts remaining',()=>{
 const v=reportView([{module:'08',id:'C11',state:'done-view'},{module:'12',id:'REPORT03',state:'pending-verify'},{module:'11',id:'X',state:'pending-backend'},{module:'11',id:'Y',state:'bad'}]);
 assert.equal(v.total,4);assert.equal(v.remaining,3);assert.equal(v.counts.unknown,1);assert.equal(v.byModule['08'].total,1);});
