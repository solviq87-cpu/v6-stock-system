// 14再下一波永久回归:飞书通知链 hub 注册+正式入口注入
// localStorage 挂载(恒 not_sent)。hub 唯一消费口品牌化、
// 真实发送类声明拒绝;mount 注入 storage 跨重启去重、入队/
// list edit 门、伪造宿主链不采信;页面注入探活。零真实通知。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DISTILL_MODULES, createFeishuNotifyHubChain,
  isFeishuNotifyHubChain, FEISHU_NOTIFY_WIRING }
  from '../public/nova/muse-integration-hub.mjs';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';
import { createFeishuMemoryStorage }
  from '../public/nova/muse-distill14-feishu-notify.mjs';
import { feishuCardInputs1218 }
  from '../public/nova/muse-distill14-feishu-reconcile.mjs';

const inputs = feishuCardInputs1218();
const NOW = () => '2026-12-19T22:48:00+08:00';

test('hub 注册:notify/reconcile 命名空间+命名消费面恒 not_sent', () => {
  assert.equal(typeof DISTILL_MODULES.feishuNotify14
    .createFeishuNotifyChain, 'function');
  assert.equal(typeof DISTILL_MODULES.feishuReconcile14
    .reconcileFeishuCards1218, 'function');
  assert.equal(FEISHU_NOTIFY_WIRING.hubRegistered, true);
  assert.equal(FEISHU_NOTIFY_WIRING.formalEntryWired, true);
  assert.equal(FEISHU_NOTIFY_WIRING.pageUiWired, true); // 14闭环 secFeishu 已接
  assert.equal(FEISHU_NOTIFY_WIRING.deliveryState, 'not_sent');
  assert.equal(FEISHU_NOTIFY_WIRING.realPost, false);
  assert.equal(FEISHU_NOTIFY_WIRING.signoffDelta, 0);

  const chain = createFeishuNotifyHubChain({ nowFn: NOW });
  assert.equal(isFeishuNotifyHubChain(chain), true);
  const q = chain.enqueue({ card: inputs.daily_review, code: '600000' });
  assert.equal(q.state, 'queued');
  assert.equal(q.delivery.state, 'not_sent');
  assert.equal(q.receipt.state, 'not_sent');
  assert.equal(q.receipt.sentAt, null);
  assert.equal(q.receipt.messageId, null);
  assert.equal(q.hubRegistered, true);
  assert.equal(q.realPost, false);
  assert.equal(q.countsAsReal, false);
  assert.equal(q.persisted, false); // 未注入 storage 明示内存
  let called = 0;
  const d = chain.attemptDispatch({ sender: () => { called += 1; } });
  assert.equal(called, 0); // sender 永不调用,不发真实通知
  assert.equal(d.state, 'not_sent');
  assert.equal(d.sent, 0);
  assert.equal(chain.status().sent, 0);
  assert.equal(chain.channelStatus({ configured: true }).configured,
    false); // 自报已配置不采信
  assert.equal(chain.list()[0].delivery.state, 'not_sent');
});

test('hub 消费口:真实发送类声明/偏好白名单外/accessor 拒绝不回显', () => {
  for (const opts of [{ sender: () => {} },
    { webhook: 'https://example.invalid/x' },
    { channel: { configured: true } },
    { countsAsReal: true },
    { preferences: { webhookUrl: 'x' } },
    { preferences: 'x' }])
    assert.throws(() => createFeishuNotifyHubChain(opts),
      /feishu-notify-/);
  const evil = {};
  Object.defineProperty(evil, 'storage',
    { get() { throw new Error('getter-fired'); } });
  assert.throws(() => createFeishuNotifyHubChain(evil),
    /feishu-notify-opts-accessor:storage/);
  // 伪造链无品牌不验真
  assert.equal(isFeishuNotifyHubChain({
    enqueue: () => ({ state: 'sent' }), attemptDispatch: () => {},
    list: () => [], status: () => {}, channelStatus: () => {},
  }), false);
});

test('正式入口挂载:注入 storage 跨重启去重+edit 门+恒 not_sent', () => {
  const storage = createFeishuMemoryStorage();
  let role = 'edit';
  const mount = createLiveEntryMount({
    getSessionRole: () => role,
    feishuNotifyStorage: storage,
    feishuNotifyConfig: { nowFn: NOW },
  });
  const sum = mount.feishuNotifySummary();
  assert.equal(sum.supplied, true);
  assert.equal(sum.status.persistence, 'injected-storage');
  assert.equal(sum.status.sent, 0);
  assert.equal(sum.deliveryState, 'not_sent');

  const supply = mount.feishuNotifySupply();
  const q = supply.enqueue({ card: inputs.daily_review,
    code: '600000' });
  assert.equal(q.state, 'queued');
  assert.equal(q.persisted, true); // 落盘成功才报
  assert.equal(q.delivery.state, 'not_sent');
  assert.equal(supply.list().length, 1);

  // view 会话:入队/list 拒绝且不落盘,状态只读计数
  role = 'view';
  const denied = supply.enqueue({ card: inputs.daily_review,
    dedupeKey: 'other' });
  assert.equal(denied.state, 'rejected');
  assert.match(denied.reason, /requires-edit-session/);
  assert.equal(supply.list().state, 'rejected');
  assert.equal(supply.status().queued, 1);
  assert.equal(supply.attemptDispatch({}).state, 'not_sent');

  // 重启(同 storage 新 mount):队列恢复+同卡去重不重复入队
  role = 'edit';
  const mount2 = createLiveEntryMount({
    getSessionRole: () => role,
    feishuNotifyStorage: storage,
    feishuNotifyConfig: { nowFn: NOW },
  });
  const supply2 = mount2.feishuNotifySupply();
  assert.equal(supply2.list().length, 1);
  assert.equal(supply2.list()[0].receipt.state, 'not_sent');
  const dup = supply2.enqueue({ card: inputs.daily_review,
    code: '600000' });
  assert.equal(dup.duplicate, true);
  assert.equal(mount2.feishuNotifySummary().status.queued, 1);
  // 身份清除不清队列日志,如实标注 retained
  assert.equal(mount2.clearRealPayloads('identity')
    .feishuNotifyRetained, true);
});

test('正式入口挂载:未供给/伪造宿主链/损坏日志如实未判定', () => {
  const bare = createLiveEntryMount({ getSessionRole: () => 'edit' });
  assert.equal(bare.feishuNotifySupply(), null);
  assert.equal(bare.feishuNotifySummary().supplied, false);

  const fake = createLiveEntryMount({
    getSessionRole: () => 'edit',
    feishuNotify: { enqueue: () => ({ state: 'sent' }),
      attemptDispatch: () => {}, list: () => [],
      status: () => ({ sent: 99 }), channelStatus: () => {} },
  });
  assert.equal(fake.feishuNotifySupply(), null); // 无品牌不采信
  assert.match(fake.feishuNotifySummary().supplyMissing[0],
    /unbranded/);

  const storage = createFeishuMemoryStorage();
  storage.setItem('fayo-feishu-notify-queue-v1', '{"version":1,'
    + '"entries":[{"seq":1,"prevHash":"genesis","hash":"bad",'
    + '"entry":{}}]}');
  const corrupt = createLiveEntryMount({
    getSessionRole: () => 'edit', feishuNotifyStorage: storage });
  const st = corrupt.feishuNotifySummary().status;
  assert.match(st.corrupt, /journal-chain-invalid/);
  assert.equal(st.sent, 0);
  const r = corrupt.feishuNotifySupply()
    .enqueue({ card: inputs.daily_review });
  assert.equal(r.state, 'rejected'); // fail-closed 不静默清空
  assert.equal(r.delivery.state, 'not_sent');
});

test('页面注入:localStorage 探活挂载+状态只读面在位', () => {
  const html = readFileSync(new URL(
    '../public/nova/muse-live.html', import.meta.url), 'utf8');
  assert.match(html, /feishuNotifyStorage: \(\(\) => \{/);
  assert.match(html, /__fayo_feishu_notify_probe__/);
  assert.match(html, /__FAYO_FEISHU_NOTIFY_STATUS__/);
  assert.match(html, /本页仅核对站内记录，不外发。私密飞书状态请在设置中核验。/);
});
