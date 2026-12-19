import test from 'node:test';
import assert from 'node:assert/strict';
import {computePatterns6,patterns6Evidence}
  from '../public/nova/muse-patterns6.mjs';
import {judgeEvidence} from '../public/nova/takeover-02.mjs';

const bars=(n,code='600000')=>Array.from({length:n},(_,i)=>{
  const c=10+Math.sin(i/5)*0.5+i*0.01;
  const d=new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  return {code,date:d,open:c,high:c+0.1,low:c-0.1,close:c,volume:1000+i};
});
test('patterns6: 120根六形态指标齐全自洽',()=>{
  const b=bars(120),r=computePatterns6(b,'600000',b[119].date);
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  assert.deepEqual(r.patterns.map(p=>p.name),
    ['N字反转','倍量过左峰','均线粘合','箱体突破','老鸭头','强势趋势']);
  for(const p of r.patterns)assert.ok(p.metrics,p.name);
  const box=r.patterns[3].metrics;
  assert.ok(box.boxHigh>box.boxLow);
  assert.ok(Math.abs(box.breakoutPct-
    (b[119].close/box.boxHigh-1)*100)<1e-9);
  const trend=r.patterns[5].metrics;
  assert.equal(typeof trend.aligned,'boolean');
  assert.ok(trend.efficiency20>=0&&trend.efficiency20<=1);
});
test('patterns6: 样本不足逐形态null,异股/未来/stale/零量如实',()=>{
  const b=bars(10),r=computePatterns6(b,'600000',b[9].date);
  assert.equal(r.status,'ok');
  for(const p of r.patterns)assert.equal(p.metrics,null,p.name);
  const b30=bars(30),r30=computePatterns6(b30,'600000',b30[29].date);
  assert.ok(r30.patterns[0].metrics); // N字20根可算
  assert.equal(r30.patterns[2].metrics,null); // 均线粘合须65根
  assert.equal(computePatterns6(bars(20,'000001'),'600000').status,
    'invalid');
  assert.equal(computePatterns6(b,'600000','2020-01-01').status,
    'invalid'); // 末根晚于期望日=未来数据
  assert.equal(computePatterns6(b,'600000','2027-01-01').status,'stale');
  assert.equal(computePatterns6([],'600000').status,'missing');
  const zeroVol=bars(30).map(x=>({...x,volume:0}));
  const z=computePatterns6(zeroVol,'600000',zeroVol[29].date);
  assert.equal(z.patterns[1].metrics.volVsPeak,null); // 零量不造倍量
  assert.equal(z.patterns[1].metrics.volVsAvg20,null);
});
test('patterns6: 无spec/伪造spec判unknown,合法spec才判定',()=>{
  const b=bars(120),r=computePatterns6(b,'600000',b[119].date);
  const noSpec=patterns6Evidence(r);
  assert.equal(noSpec.length,6);
  assert.ok(judgeEvidence(noSpec).every(j=>j.status==='unknown'));
  const forged=patterns6Evidence(r,{
    '箱体突破':{metric:'aligned',op:'>',threshold:0},
    '强势趋势':{metric:'ret20Pct',op:'!=',threshold:0},
    '老鸭头':{metric:'neckPct',op:'>',threshold:'0'}});
  assert.ok(judgeEvidence(forged).every(j=>j.status==='unknown'));
  const legit=patterns6Evidence(r,{
    '箱体突破':{metric:'breakoutPct',op:'>',threshold:-100}});
  const judged=judgeEvidence(legit);
  assert.equal(judged[3].status,'hit'); // 调用方阈值判定,非自创
  assert.ok(judged.filter((_,i)=>i!==3)
    .every(j=>j.status==='unknown'));
  assert.deepEqual(patterns6Evidence({...r,status:'stale'}),[]);
});
