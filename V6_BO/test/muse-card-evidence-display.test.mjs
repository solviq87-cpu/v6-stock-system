// 40卡缺字段证据展示接线回归：逐项列名、不回显值、拒绝不计证据。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evidenceDisplay, formatEvidenceDisplay, evidenceDisplayAll }
  from '../public/nova/muse-card-evidence-display.mjs';

test('evidence-display: 40卡空载荷离线归档,缺字段逐项可数', () => {
  const a = evidenceDisplayAll({}, { role: 'view' });
  assert.equal(a.cards, 40);
  assert.equal(a.contractCards, 22);
  assert.equal(a.noteCards, 12);
  assert.deepEqual(a.noEvidenceCards,
    ['C20', 'C21', 'C26', 'C34', 'C35', 'C36']);
  assert.equal(a.byVerdict.missing, 22);
  assert.equal(a.byVerdict['blocked-no-contract'], 17);
  assert.equal(a.byVerdict['local-only'], 1);
  // 逐卡缺字段实例与撤销字段之和 = 逐卡契约合计297（共享路由重复计，与唯一268分开）
  assert.equal(a.missingFieldInstances, 293);
  assert.equal(a.retiredInstances, 4);
  assert.equal(a.retiredUniqueFields, 10);
  assert.equal(a.perCardContractFieldSum, 297);
  assert.equal(a.uniqueContractBindings, 268);
  assert.equal(a.noteFieldsAbsentTotal, 31);
  assert.equal(a.noteFieldsPresentTotal, 0);
  assert.equal(a.responseVerifiedCards, 0);
  assert.ok(a.perCard.every(c => c.responseVerified === false
    && c.level === 'partial'));
});

test('evidence-display: 缺字段/note未见/无契约路由逐项列名', () => {
  const c05 = evidenceDisplay('C05', {}, { role: 'view' });
  assert.deepEqual(c05.missingFields.map(f => f.field),
    ['items[]', 'items[].code', 'items[].name', 'items[].price',
      'items[].pct']);
  assert.ok(formatEvidenceDisplay(c05).includes('/api/search items[].pct'));
  const c04 = evidenceDisplay('C04', {}, { role: 'view' });
  assert.deepEqual(c04.noteFieldsAbsent,
    ['code', 'date', 'signal', 'outcome']);
  assert.equal(c04.routesWithoutFields.length, 3);
  assert.ok(formatEvidenceDisplay(c04).includes('note证据字段未见4项'));
  const c20 = evidenceDisplay('C20', {}, { role: 'view' });
  assert.equal(c20.evidenceLevel, 'none');
  assert.ok(formatEvidenceDisplay(c20).includes('无字段证据'));
  assert.ok(formatEvidenceDisplay(c20)
    .includes('/api/strategy/dashboard'));
  const c36 = evidenceDisplay('C36', { '/api/state': { ok: true } });
  assert.equal(c36.verdict, 'local-only');
  assert.deepEqual(c36.missingFields, []);
  assert.equal(evidenceDisplay('C99', {}).verdict, 'unknown-card');
  // 超限截断报总数，不静默丢弃
  const c01 = formatEvidenceDisplay(
    evidenceDisplay('C01', {}, { role: 'view' }));
  assert.ok(c01.includes('缺契约字段27项') && c01.includes('等27项'));
});

test('evidence-display: 全见/拒绝/敏感值口径', () => {
  const full = evidenceDisplay('C05',
    { '/api/search': { ok: true,
      items: [{ code: '600000', name: 'x', price: 1, pct: 0 }] } },
    { role: 'edit' });
  assert.equal(full.verdict, 'wiring-complete-offline');
  assert.deepEqual(full.missingFields, []);
  assert.ok(formatEvidenceDisplay(full).includes('仍非真实回包验收'));
  // 拒绝载荷字段单列不计证据，不冒充已见/缺失
  const rej = evidenceDisplay('C05',
    { '/api/search': { ok: false, items: [{ code: '600000' }] } },
    { role: 'edit' });
  assert.equal(rej.verdict, 'rejected');
  assert.equal(rej.rejectedFields.length, 5);
  assert.deepEqual(rej.missingFields, []);
  // C14 敏感 note 字段只记名，值不得出现在展示模型/文本
  const c14 = evidenceDisplay('C14',
    { '/api/lock/verify-code': { ticket: 'SECRET-TICKET-VALUE',
      otpToken: 'SECRET-OTP-VALUE' } }, { role: 'edit' });
  assert.deepEqual(c14.noteFieldsPresent.sort(), ['otpToken', 'ticket']);
  assert.ok(!JSON.stringify(c14).includes('SECRET'));
  assert.ok(!formatEvidenceDisplay(c14).includes('SECRET'));
  // skipped 路由载荷不计完成且展示可见
  const c18 = evidenceDisplay('C18',
    { '/api/research/deep/capital-policy':
      { result: { mode: 'm', researchOnly: true,
        canNotify: false, canTrade: false } } }, { role: 'view' });
  assert.equal(c18.verdict, 'partial-wiring');
  assert.deepEqual(c18.skippedRoutes.map(s => s.outcome),
    ['skipped-role']);
  assert.ok(formatEvidenceDisplay(c18).includes('skipped路由1条不计完成'));
});

test('evidence-display: 候选页逐卡校验已接证据缺口展示', () => {
  const html = readFileSync(new URL(
    '../public/nova/muse-candidate.html', import.meta.url), 'utf8');
  assert.ok(html.includes(
    "from './muse-card-evidence-display.mjs'"));
  assert.ok(html.includes('formatEvidenceDisplay('));
  // 普通分支与无证据卡早返回分支都追加 evidenceText
  assert.equal(html.split('+ evidenceText').length - 1, 2);
});

test('跳过的只读字段和分母待核的池行不展示为离线全见', () => {
  const r = evidenceDisplay('C18', { '/api/research/deep/capital-policy': {
    result: { mode: 'm', researchOnly: true, canNotify: false, canTrade: false }
  } }, { role: 'view' });
  assert.ok(!formatEvidenceDisplay(r).includes('离线全见'));
  const p = { '/api/v6/matches': { items: [
    { code: '600000', name: '浦发银行', price: 10, pct: 0 } ] } };
  const c = evidenceDisplay('C03', p, { role: 'edit' });
  assert.ok(formatEvidenceDisplay(c).includes('未判定'));
  assert.ok(formatEvidenceDisplay(c).includes('/api/v6/matches items[]'));
  assert.ok(!formatEvidenceDisplay(c).includes('浦发银行'));
  assert.equal(evidenceDisplayAll({ C03: p }, {role:'edit'}).undeterminedFieldInstances, 1);
});
