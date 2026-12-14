import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {COCKPIT_CENTER_ROUTES, projectCockpitCenters} from '../public/nova/cockpit-centers.mjs';

const fixture = {
  state: {
    trading: false,
    dashboard: {source: 'fixture-source', counts: {risk: 2}},
    review: {date: '20261117'},
    systemReadiness: {
      protocol: 'fayo-system-readiness-v1',
      components: [{status: 'normal'}, {status: 'missing-data'}]
    }
  },
  summary: {rows: Array.from({length: 33})},
  coverage: {analyzed: 33, source: {reportedCount: 37}},
  digest: {total: 4, counts: {buy: 1, watch: 2, sell: 1}, marketDay: '2026-11-17'},
  picks: {items: [{code: '600000'}, {code: '600001'}]},
  role: 'edit', marketDay: '2026-11-17', referenceDay: '2026-11-17'
};

test('eight centres map to existing routes and project only supplied evidence', () => {
  const centers = projectCockpitCenters(fixture);
  assert.equal(centers.length, 8);
  assert.deepEqual(centers.map(({id, view, sub}) => [id, view, sub]),
    COCKPIT_CENTER_ROUTES.map(([id, , view, sub]) => [id, view, sub]));
  assert.equal(centers[0].status, 'partial');
  assert.match(centers[0].detail, /非实时信号/);
  assert.equal(centers[3].status, 'partial');
  assert.equal(centers[3].ratio, 33 / 37);
  assert.match(centers[3].detail, /源端 37 只 · 明细 33 只/);
  assert.equal(centers[4].status, 'unknown');
  assert.match(centers[4].detail, /首页未收到实验摘要/);
  assert.equal(centers[7].value, '1/2 项有正常回执');
});

test('missing evidence and read-only role never become zero, ready or private data', () => {
  const centers = projectCockpitCenters({role: 'view'});
  assert.equal(centers[0].value, '交易日未知');
  assert.equal(centers[1].value, '候选未知');
  assert.equal(centers[2].value, '证据未知');
  assert.equal(centers[3].ratio, null);
  assert.equal(centers[6].status, 'restricted');
  assert.equal(centers[7].status, 'restricted');
  assert.doesNotMatch(JSON.stringify(centers), /0 只|0 条|生产健康已确认/);
});

test('cockpit is wired into the authenticated terminal home, not a standalone island', () => {
  const terminal = fs.readFileSync(new URL('../public/nova/terminal-workbench.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../public/nova/product-shell.css', import.meta.url), 'utf8');
  assert.match(terminal, /renderCockpitCenters\(ctx,\{/);
  assert.match(terminal, /workbench\.node,cockpitHost,more/);
  assert.match(css, /\.fy-cockpit-grid\{display:grid;grid-template-columns:repeat\(4/);
  assert.match(css, /@media\(max-width:640px\)[\s\S]*\.fy-cockpit-grid\{grid-template-columns:minmax\(0,1fr\)\}/);
});
