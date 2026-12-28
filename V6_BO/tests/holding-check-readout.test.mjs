import test from 'node:test';
import assert from 'node:assert/strict';
import {holdingCheckLine} from '../public/nova/account-write.mjs';

test('manual inspection preserves the server clock and counts actions, not risk warnings or deliveries',()=>{
  for(const fired of [0,2]){
    const text=holdingCheckLine({ok:true,fired,time:'09:01:02',warnings:4});
    assert.match(text,new RegExp('服务端时间 09:01:02 · 触发 '+fired+' 项'));
    assert.match(text,/零触发不能证明行情完整或没有风险/);
    assert.doesNotMatch(text,/已送达|已发送|4 项/);
  }
});

test('missing, malformed, locked or incomplete inspection receipts cannot confirm an action',()=>{
  for(const patch of [{ok:false},{fired:undefined},{fired:'0'},{fired:null},{fired:-1},{fired:1.5},
    {time:undefined},{time:'24:00:00'},{time:'13:60:00'},{time:'13:00:60'},{locked:true},
    {partial:true},{hidden:true},{readOnly:true},{needPassword:true}]){
    assert.throws(()=>holdingCheckLine({ok:true,time:'0:00:00',fired:0,...patch}),/巡检/,JSON.stringify(patch));
  }
});
