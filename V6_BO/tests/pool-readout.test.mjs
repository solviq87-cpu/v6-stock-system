import test from 'node:test';
import assert from 'node:assert/strict';
import {poolReceiptLines,closedPoolArchiveState} from '../public/nova/pool-receipt.mjs';

const read=data=>poolReceiptLines(data,'quant',closedPoolArchiveState(data,'20261221'));
test('absent flags and counts are not explicit false or a completed empty scope',()=>{
 const lines=read({snapshotDay:'20261221',items:[],count:0});
 assert.deepEqual(lines,['未核实 · 2026-12-21','接口报告数量 待核验 · 返回 0 行 · 范围回退 未知',
  '收盘冻结 未知 · 归档缺失 未知 · 保留快照 未知','未附策略说明']);
});
test('scope and retained archive flags do not repair inconsistent rows',()=>{
 const source={snapshotDay:'20261221',boardFallback:true,snapshotRetained:true,board:'all',
  items:[{code:'600884'}],count:2,note:'仅供观察'};
 const lines=read(source);
 assert.equal(lines[1],'接口报告数量 2 只 · 返回 1 行 · 范围回退 是');
 assert.match(lines[2],/保留快照 是/);
 assert.equal(lines[3],source.note);
 for(const change of [{items:[]},{items:[...source.items,...source.items]},{snapshotDay:'20261222'},{count:'2'},{freezeUnavailable:true}])
  assert.match(read({...source,...change})[1],/待核验/);
});
