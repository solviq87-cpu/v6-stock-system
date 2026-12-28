import test from 'node:test';
import assert from 'node:assert/strict';
import {paperCardCheck} from '../public/nova/paper-card-check.mjs';
import {createFixture} from '../tests/helpers/v6-studio-fixture.js';

test('C10/C27 editor HTTP balances and revisions agree, conflict hides only disputed balance',async t=>{
  const f=await createFixture({count:1});
  t.after(()=>f.close());
  const table=new Map();
  for(const route of ['/api/paper','/api/paper/ledger']) table.set(route,(await f.request(route)).body);
  const lines=paperCardCheck(table);
  for(const [i,key] of ['pool','pre'].entries()){
    const a=table.get('/api/paper').paper[key];
    assert.match(lines[i],/双账一致/);
    assert.ok(lines[i].includes(a.cash.toFixed(2)));
    assert.ok(lines[i].includes('版本 '+a.accounting.cashEvidence.revision));
    assert.ok(!lines[i].includes(a.accounting.cashEvidence.fingerprint));
  }
  assert.match(lines[2],/执行评分.*未取得/);
  assert.match(lines[3],/执行日报.*未取得/);
  const b=table.get('/api/paper/ledger').paper.pool;
  b.accounting.cashEvidence.revision++;
  assert.match(paperCardCheck(table)[0],/冲突/);
  assert.match(paperCardCheck(table)[1],/双账一致/);
  b.accounting.cashEvidence.revision--;
  b.accounting.cashEvidence.accountId='SECRET';
  assert.match(paperCardCheck(table)[0],/金额未展示/);
  assert.ok(!paperCardCheck(table).join('').includes('SECRET'));
});
test('评分和归档独立核验，零分与缺失分开，错误信息不回显',()=>{
  const day='2026-01-05', item={closed:true,day,status:'已核验',assessed:2,passed:0,unknown:0,score:0};
  const table={'/api/paper/execution-score':{ok:true,day,paper:{pool:item,pre:{day,score:null,status:'无冻结计划'}}},
    '/api/paper/execution-report':{ok:true,day,dailyReport:{day,status:'missing',report:null}}};
  const text=()=>paperCardCheck(table).join('\n');
  assert.match(text(),/0 分/);
  assert.match(text(),/无冻结计划/);
  assert.match(text(),/尚无归档/);
  item.score=90;
  assert.match(text(),/未核平/);
  table['/api/paper/execution-score']={ok:false,error:'SECRET'};
  const at=Date.parse(day+'T16:00:00+08:00');
  table['/api/paper/execution-report'].dailyReport={day,status:'observed',reportVersion:3,recordedAt:at,
    reportHash:'a'.repeat(64),inputFingerprint:'b'.repeat(64),report:{day,calculatedAt:at,
      inputFingerprint:'b'.repeat(64),protocol:'paper-execution-daily-report-v1',schemaVersion:1,
      account:'pool',score:{day,closed:true}}};
  assert.match(text(),/已归档，版本 3/);
  assert.doesNotMatch(text(),/SECRET|undefined|\[object Object\]/);
});
