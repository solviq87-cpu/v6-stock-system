import test from 'node:test';import assert from 'node:assert/strict';
import {radarEmptyMessage} from '../public/nova/discovery-map.mjs';

// Batch-40 #6: every server view() status must keep its own empty-state
// wording; only a filter that hid existing rows may say so.
test('valid-empty is a legitimate zero, distinct from missing data',()=>{
 assert.match(radarEmptyMessage({status:'valid-empty',items:[]}),/合法空结果/);
 assert.match(radarEmptyMessage({status:'data-unavailable',items:[]}),/不能当作零机会/);
 assert.match(radarEmptyMessage({status:'scanning',items:[]}),/尚未确认/);
 assert.match(radarEmptyMessage({status:'partial',items:[]}),/不完整/);
 assert.match(radarEmptyMessage({status:'not-yet-observed',items:[]}),/暂未取得/);
 const messages=['valid-empty','data-unavailable','scanning','partial','not-yet-observed']
  .map(status=>radarEmptyMessage({status,items:[]}));
 assert.equal(new Set(messages).size,messages.length);
});
test('filter wording only when rows exist; unexplained empty stays unknown',()=>{
 assert.equal(radarEmptyMessage({status:'observed',items:[{code:'600001'}]},{total:1}),'当前筛选没有记录。');
 assert.match(radarEmptyMessage({status:'observed',items:[]}),/待核验/);
 assert.match(radarEmptyMessage(null),/待核验/);
 assert.match(radarEmptyMessage({items:[]}),/待核验/);
 assert.match(radarEmptyMessage({status:'valid-empty',items:[]},{pinned:true}),/通知所引用/);
});
