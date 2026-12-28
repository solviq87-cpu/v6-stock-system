import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { learningDailyRows } from '../public/nova/phoenix-business-readouts.mjs';

const now = Date.parse('2026-12-25T15:20:00+08:00');
const html = fs.readFileSync(new URL('../public/nova/tianshu.html', import.meta.url), 'utf8');
const fn = html.slice(html.indexOf('function learningNewOutcomeRow('), html.indexOf('/* /E1 通用摘要'));
const delta = vm.runInNewContext('(' + fn.trim() + ')');
const rows = operation => {
  const learnStatus = {status:{operation}};
  const report = learningDailyRows({learnStatus,now});
  return [report.find(r => r[0] === '学习日报 · 学习完成时间')[1], delta(learnStatus,now)[1]];
};

test('C23 completion requires a successful operation, independent of the historical diagnostic clock', () => {
  const op = {state:'success', startedAt:now-2000, finishedAt:now-1000, newOutcomes:0};
  for (const invalid of [{state:'failed'}, {finishedAt:now+1}, {startedAt:now}, {finishedAt:null}, {finishedAt:1e30}]) {
    const [clock, newly] = rows({...op,...invalid});
    assert.match(clock,/学习完成时间未判定/);
    assert.doesNotMatch(clock,/最近一次处理完成/);
    assert.match(newly,/未判定/);
  }
  const [clock, newly] = rows(op);
  assert.match(clock,/最近一次处理完成 2026-12-25 15:19:59 北京时间/);
  assert.match(clock,/未净增成熟标签/);
  assert.match(newly,/^0 个/);
  assert.match(rows({...op,beforeMatured:1,afterMatured:3})[1],/未判定/);
  assert.match(rows({...op,beforeMatured:1,afterMatured:3,newOutcomes:2})[1],/^2 个/);
});

test('C23 no report, invalid counts, future store date and absent fusion readiness do not imply zero, completion or failure', () => {
  const r = learningDailyRows({learnStatus:{status:{counts:{matured:12,total:9},operation:{}}},
    learnall:{updatedAt:now,lastDay:'20261228'},learnFused:{report:{}},now});
  assert.match(r.find(x=>x[0].includes('有效样本'))[1],/未判定/);
  assert.match(r.find(x=>x[0].includes('候选验证'))[1],/就绪 未判定/);
  assert.match(r.find(x=>x[0].includes('学习完成时间'))[1],/入库日 未判定 · 落盘 未判定/);
});
