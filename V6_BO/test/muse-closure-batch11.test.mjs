import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redactText } from '../public/nova/muse-wiring-sensitive.mjs';
import { payloadRejection, isStrictDateString } from '../public/nova/muse-wiring-state.mjs';
import { validateBoundCard } from '../public/nova/muse-closure-batch4.mjs';
import { createCandidateChain } from '../public/nova/muse-closure-batch5.mjs';

test('脱敏:邮箱/手机号变体/PEM', () => {
  assert.ok(!redactText('联系 a.b+x@example.com 好').includes('@example'));
  for (const p of ['13812345678','+86 13812345678','008613812345678','138 1234 5678','138-1234-5678','+8613812345678'])
    assert.ok(!redactText('电话'+p).includes('1234'), p);
  const pem='-----BEGIN RSA PRIVATE KEY-----\nMIIsecret\n-----END RSA PRIVATE KEY-----';
  assert.ok(!redactText(pem).includes('MIIsecret'));
  assert.ok(!redactText('-----BEGIN PRIVATE KEY----- abc').includes('abc'));
});
test('拒绝语义变体', () => {
  for (const p of [{httpStatus:'500'},{statusCode:'403'},{errno:'-1'},{ret:'-2'},
    {status:500},{code:500},{code:-1},{code:'error'},{code:'DENIED'}])
    assert.equal(payloadRejection(p),'rejected',JSON.stringify(p));
  for (const p of [{httpStatus:'200'},{status:200},{code:0},{code:200},
    {code:'600000'},{errno:0},{ret:0},{status:'ok'}])
    assert.equal(payloadRejection(p),null,JSON.stringify(p));
});
test('非法时刻', () => {
  assert.equal(isStrictDateString('2026-12-18 99:99:99'),false);
  assert.equal(isStrictDateString('2026-12-18T24:00'),false);
  assert.equal(isStrictDateString('2026-12-18 23:59:60'),false);
  assert.equal(isStrictDateString('2026-12-18 15:00:00'),true);
  assert.equal(isStrictDateString('2026-12-18'),true);
});
test('fetcher超时不pending', async () => {
  const chain=createCandidateChain({role:'view',timeoutMs:30,expectedDate:'2026-12-18',
    fetchers:{market:()=>new Promise(()=>{})}});
  const r=await chain.run({poolId:'p',code:'600000'});
  assert.equal(r.status,'timeout'); assert.equal(r.at,'market');
});
test('绑定卡字段语义', () => {
  const r=validateBoundCard('C04',{code:'600000',date:'2026-12-18',signal:'无信号',outcome:'hit'});
  assert.equal(r.fields.find(f=>f.field==='signal').status,'missing');
  assert.equal(validateBoundCard('C04',{code:'abc',date:'2026-12-18 99:99',signal:'s',outcome:'o'}).status,'invalid');
  assert.equal(validateBoundCard('C19',{symbol:'600000',asOf:'2026-12-18',offset:-1,limit:0,retrievalCoverage:1}).status,'invalid');
  assert.equal(validateBoundCard('C04',{code:'600000',date:'2026-12-18',signal:'hit',outcome:'o'}).status,'partial');
});

test('红方复攻回归:PEM JSON形态/手机分隔/拒绝变体/present虚假', async () => {
  const pem='-----BEGIN PRIVATE KEY-----\nMIISECRET\n-----END PRIVATE KEY-----';
  assert.ok(!redactText(JSON.stringify({privateKey:pem})).includes('MIISECRET'));
  assert.ok(!redactText('token='+pem).includes('MIISECRET'));
  for (const ph of ['138.1234.5678','(138) 1234 5678','138_1234_5678','１３８１２３４５６７８'])
    assert.ok(!redactText(ph).includes('1234'), ph);
  for (const p of [{status:'fail'},{status:'404'},{failed:true},{isLocked:true},
    {errorCode:500},{result:'failed'},{httpStatus:'404 Not Found'},{code:'404'},
    {data:{status:'error'}}])
    assert.ok(payloadRejection(p), JSON.stringify(p));
  assert.equal(validateBoundCard('C31',{codes:['600000'],limit:10,skipped:0,verifiedLive:'false'}).status,'invalid');
  assert.equal(validateBoundCard('C04',{code:'600000',date:'2026-12-18',signal:['无信号'],outcome:'hit'}).present,3);
  assert.equal(validateBoundCard('C27',{action:false}).status,'missing');
  assert.equal(isStrictDateString('2026-12-18T12:00:00.123+08:00'),true);
});
