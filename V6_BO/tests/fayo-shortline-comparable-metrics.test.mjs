import test from 'node:test';
import assert from 'node:assert/strict';
import {comparableMetricScope,comparableMetricHistory} from '../public/nova/shortline/overview.mjs';

const current={date:'2026-12-04',source:'供应商A',scope:'不含ST专题池',value:20,knownAt:10};
const row=(date,extra={})=>({...current,date,value:15,knownAt:5,...extra});
test('scope is required and the same publisher alone is insufficient',()=>{
 assert.equal(comparableMetricScope(current,row('2026-12-03')),true);
 for(const change of [{scope:undefined},{scope:''},{scope:'全市场'},{source:'供应商B'}]){
  assert.equal(comparableMetricScope(current,row('2026-12-03',change)),false);
 }
 assert.equal(comparableMetricScope({...current,scope:undefined},{...current,scope:undefined}),false);
});
test('history keeps only prior comparable numeric records, one latest receipt per day, sorted',()=>{
 const input=[row('2026-12-03',{value:18,knownAt:8}),row('2026-12-01'),row('2026-12-03'),
  row('2026-12-02',{scope:'全市场'}),row('2026-11-30',{source:'供应商B'}),
  row('2026-12-04'),row('2026-12-05'),row('2026-11-29',{value:null}),row('2026-11-28',{scope:undefined})];
 const original=JSON.stringify(input),result=comparableMetricHistory(current,input);
 assert.deepEqual(result.map(x=>[x.date,x.value]),[['2026-12-01',15],['2026-12-03',18]]);
 assert.equal(JSON.stringify(input),original);
 assert.deepEqual(comparableMetricHistory({...current,scope:undefined},input),[]);
 assert.deepEqual(comparableMetricHistory({...current,value:'20'},input),[]);
});
