import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeishuNotifyChain, feishuChannelStatus,
  emptyFeishuReceipt, toFeishuPushLogRow, FEISHU_RECEIPT_FIELDS }
  from '../public/nova/muse-distill14-feishu-notify.mjs';
import { feishuCardInputs1218 }
  from '../public/nova/muse-distill14-feishu-reconcile.mjs';
import { projectPushLogReadout } from '../public/nova/push-log-readout.mjs';

const NOW = () => '2026-12-19T22:40:00+08:00';
const inputs = feishuCardInputs1218();

test('通知链入队: built卡排队恒not_sent/undetermined卡held/回执形状预埋', () => {
  const chain = createFeishuNotifyChain({ nowFn: NOW });
  const q = chain.enqueue({ card: inputs.daily_review, code: '600000' });
  assert.equal(q.state, 'queued');
  assert.equal(q.delivery.state, 'not_sent');
  assert.deepEqual(Object.keys(q.receipt).sort(),
    [...FEISHU_RECEIPT_FIELDS].sort());
  assert.equal(q.receipt.state, 'not_sent');
  assert.equal(q.receipt.channel, 'feishu');
  assert.equal(q.receipt.code, '600000');
  assert.equal(q.receipt.queuedAt, '2026-12-19T22:40:00+08:00');
  for (const k of ['at', 'sentAt', 'receiptAt', 'messageId', 'gatewayCode',
    'source']) assert.equal(q.receipt[k], null, k);
  assert.equal(q.receipt.gatewayAccepted, false);
  assert.equal(q.receipt.deviceConfirmed, false);
  assert.equal(q.receipt.attempts, 0);
  assert.equal(q.receipt.networkAttempts, 0);
  assert.equal(q.receipt.retry.nextAttemptAt, null);
  assert.equal(q.countsAsReal, false);
  assert.equal(q.persisted, false);

  const held = chain.enqueue({ card: inputs.position_risk });
  assert.equal(held.state, 'held');
  assert.equal(held.receipt.reason, 'card-undetermined');
  assert.deepEqual(held.missing.sort(),
    ['affectedCount', 'riskLevel', 'summary']);
  assert.equal(held.receipt.state, 'not_sent');

  // push-log 投影真读: 本次未发送, 非送达
  const view = projectPushLogReadout(toFeishuPushLogRow(q));
  assert.equal(view.category, 'not-sent');
  assert.equal(view.label, '本次未发送');
  assert.equal(view.sentAt, null);
  assert.equal(view.receiptAt, null);
  assert.equal(view.deviceConfirmed, false);

  const st = chain.status();
  assert.deepEqual([st.queued, st.held, st.sent], [1, 1, 0]);
  assert.equal(st.channel.state, 'pending-owner-configuration');
});

test('派发尝试恒not_sent: sender永不调用/自报已配置不采信/去重', () => {
  const chain = createFeishuNotifyChain({ nowFn: NOW });
  const q = chain.enqueue({ card: inputs.daily_review,
    channel: { configured: true } });
  assert.equal(q.selfReportedChannelIgnored, true);
  assert.equal(q.receipt.state, 'not_sent');
  const dup = chain.enqueue({ card: inputs.daily_review });
  assert.equal(dup.duplicate, true);
  assert.equal(dup.id, q.id);
  assert.equal(chain.status().queued, 1);

  let called = 0;
  const d = chain.attemptDispatch({ sender: () => { called += 1; },
    channel: { configured: true } });
  assert.equal(called, 0); // 真实通道待本人配置, 不实发
  assert.equal(d.state, 'not_sent');
  assert.equal(d.senderIgnored, true);
  assert.equal(d.networkAttempts, 0);
  assert.equal(d.sent, 0);
  assert.equal(chain.list()[0].receipt.attempts, 0);
});

test('伪造回执/敏感键/getter整单拒绝不回显; 偏好例外suppressed', () => {
  const chain = createFeishuNotifyChain({ nowFn: NOW,
    preferences: { mutedCardTypes: ['daily_review'] } });
  const fake = chain.enqueue({ card: inputs.daily_review,
    receipt: { state: 'confirmed' } });
  assert.equal(fake.state, 'rejected');
  assert.equal(fake.reason, 'fake-delivery-claim');
  const sens = chain.enqueue({ card: inputs.daily_review,
    channel: { webhook: 'https://example.invalid/hook/SECRETVALUE' } });
  assert.equal(sens.state, 'rejected');
  assert.equal(sens.reason, 'sensitive-field');
  assert.ok(!JSON.stringify(sens).includes('SECRETVALUE'));
  let touched = 0;
  const evil = { card: inputs.daily_review };
  Object.defineProperty(evil, 'code', { enumerable: true,
    get() { touched += 1; return '600000'; } });
  const acc = chain.enqueue(evil);
  assert.equal(acc.reason, 'accessor-input');
  assert.equal(touched, 0);

  const muted = chain.enqueue({ card: inputs.daily_review });
  assert.equal(muted.state, 'suppressed');
  assert.equal(muted.receipt.reason, 'muted-by-preference');
  assert.equal(muted.receipt.state, 'not_sent');
  assert.equal(chain.status().sent, 0);
});

test('通道状态恒待本人配置; 空回执形状稳定', () => {
  const s = feishuChannelStatus({ configured: true });
  assert.equal(s.configured, false);
  assert.equal(s.selfReportedIgnored, true);
  assert.ok(s.requiredFromOwner.length >= 1);
  const r = emptyFeishuReceipt();
  assert.equal(r.state, 'not_sent');
  assert.equal(r.reason, 'channel-not-configured');
  assert.equal(r.countsAsReal, false);
});
