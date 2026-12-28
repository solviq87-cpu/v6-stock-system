import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLianbanThemes, REVIEW06_THEME_SOURCES,
  LIANBAN_ATTRIBUTION }
  from '../public/nova/muse-p1a-public-supply.mjs';

test('连板网题材行归一：署名强制、强度降序', () => {
  const r = normalizeLianbanThemes([
    { theme: '数字经济', limitUpCount: 7, leader: '二六三' },
    { name: '机器人概念', strength: 12 },
  ], { day: '2026-12-17' });
  assert.equal(r.usable, true);
  assert.equal(r.supply.caliber, 'theme');
  assert.equal(r.supply.claimedTheme, true);
  assert.equal(r.supply.attribution, LIANBAN_ATTRIBUTION);
  assert.deepEqual(r.supply.themes.map(t => t.name),
    ['机器人概念', '数字经济']);
});

test('畸形/串日/空行整批未判定不供', () => {
  for (const [rows, day] of [
    [[], '2026-12-17'],
    [[{ name: '机器人', strength: -1 }], '2026-12-17'],
    [[{ name: '机器人', strength: 3, day: '2026-12-16' }],
      '2026-12-17'],
    [[{ name: '机器人', strength: 3 },
      { name: '机器人', strength: 2 }], '2026-12-17'],
    [[{ name: '机器人', strength: 3 }], 'bad'],
  ]) {
    const r = normalizeLianbanThemes(rows, { day });
    assert.equal(r.usable, false);
    assert.equal(r.supply, null);
  }
});

test('登记状态如实：字段已验、直连未通、授权待确认', () => {
  const e = REVIEW06_THEME_SOURCES
    .find(s => s.id === 'lianban-ccby');
  assert.equal(e.status, 'fields-verified-fetch-blocked');
  assert.match(e.note, /CC BY 4\.0声明原文/);
  assert.match(e.note, /不计独立源/);
});
