// 06下一波：ScanExecutor 页面触发面 + 名册权威协调回归。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createScanCoreBridge, normalizeScanRoster }
  from '../public/nova/muse-scan-core-bridge.mjs';

const DAY = '2026-12-18';
const AT = Date.parse(`${DAY}T15:00:00+08:00`);
const sinaFetch = async () => { throw new Error('sina-not-expected'); };
const mkBridge = (tRef) => createScanCoreBridge({
  supply: { quoteBatch: async codes => ({ status: 'ok',
    rows: codes.map(code => ({ code, price: 10, date: DAY,
      time: '15:00:00', at: AT, source: 'tencent' })) }) },
  fetchImpl: sinaFetch, targetDayFn: () => DAY,
  nowFn: () => tRef.t, sleepFn: async ms => { tRef.t += ms; } });

test('名册协调:自报权威缺provenance/source降级非权威,双齐才认权威', () => {
  const plain = normalizeScanRoster(['600000', '600000', 'bad']);
  assert.equal(plain.authoritative, false);
  assert.equal(plain.size, 1);
  assert.match(plain.label, /非权威全名册/);
  const claimed = normalizeScanRoster({ codes: ['600000'],
    authoritative: true, label: '全市场名册' });
  assert.equal(claimed.authoritative, false); // 自报不算
  assert.equal(claimed.downgradedClaim, true);
  assert.match(claimed.label, /非权威全名册/);
  const auth = normalizeScanRoster({ codes: ['600000'],
    authoritative: true, provenance: 'authoritative-roster',
    source: '07-roster@v1', label: '权威名册' });
  assert.equal(auth.authoritative, true);
  assert.equal(auth.provenance, 'authoritative-roster');
  assert.doesNotMatch(auth.label, /非权威/);
  const rosterObj = normalizeScanRoster({ roster: { 600000: 'x' } });
  assert.deepEqual(rosterObj.codes, ['600000']);
  assert.equal(rosterObj.authoritative, false);
});

test('重点轮触发:与全市场同桥,真刷新/快照/wired如实,在途不重复', async () => {
  const tRef = { t: AT };
  const bridge = mkBridge(tRef);
  const r = bridge.startFocusRound(['600000', '000001'],
    { rosterLabel: '重点名单=选中股(非持仓/自选全集)' });
  assert.equal(r.started, true);
  assert.equal(r.kind, 'focus'); // 手动不冒充异动
  assert.equal(bridge.startFocusRound(['600000']).started, false);
  const round = await bridge.focusInFlight;
  assert.equal(round.rows.length, 2);
  const snap = bridge.snapshot({ code: '600000', now: AT + 1000 });
  assert.equal(snap.lastFocus.kind, 'focus');
  assert.equal(snap.lastFocus.expected, 2);
  assert.equal(snap.lastFocus.rows, 2);
  assert.equal(snap.lastFocus.roster.authoritative, false);
  assert.match(bridge.wiredLine({ code: '600000', now: AT }),
    /重点轮\[.*非持仓\/自选全集.*\] kind=focus 应扫2 实收2/);
  assert.equal(bridge.startFocusRound([]).reason, 'roster-empty');
});

test('全市场轮描述符入参:非权威标注进snapshot,权威描述符不降级', async () => {
  const tRef = { t: AT };
  const bridge = mkBridge(tRef);
  const r = bridge.startFullRound({ codes: ['600000'],
    label: '页面已取回包名册' });
  assert.equal(r.started, true);
  assert.match(r.rosterLabel, /非权威全名册/);
  await bridge.inFlight;
  const snap = bridge.snapshot({ now: AT });
  assert.equal(snap.lastRound.roster.authoritative, false);
  assert.match(snap.lastRound.rosterLabel, /非权威/);
  const t2 = { t: AT };
  const b2 = mkBridge(t2);
  const r2 = b2.startFullRound({ codes: ['600000'],
    authoritative: true, provenance: 'authoritative-roster',
    source: '07-roster@v1', label: '权威名册' });
  assert.equal(r2.roster.authoritative, true);
  await b2.inFlight;
  assert.equal(b2.snapshot({ now: AT }).lastRound.roster.authoritative,
    true);
});

test('正式入口触发面:全市场/重点按钮+状态行+非权威标注+身份清空', () => {
  const live = readFileSync(new URL('../public/nova/muse-live.html',
    import.meta.url), 'utf8');
  assert.match(live, /id="btnScanFull"/);
  assert.match(live, /id="btnScanFocus"/);
  assert.match(live, /id="outScan"/);
  assert.match(live, /触发全市场扫描轮（非权威名册）/);
  assert.match(live, /自选无真源路由，未判定不造名单/); // 06真源波:持仓/模拟已接,自选仍未判定
  assert.match(live, /\$\('btnScanFull'\)\.onclick/);
  assert.match(live, /\$\('btnScanFocus'\)\.onclick/);
  assert.match(live, /coreScanBridge\.startFocusRound\(roster\.codes/);
  assert.match(live, /手动触发不冒充异动插队/);
  assert.match(live, /startAuthoritativeRound/); // 07权威名册协调
  assert.match(live, /失败回退页面名册（非权威）/);
  assert.match(live, /扫描状态已随身份失效清空/);
  assert.match(live, /renderScanStatus/);
});
