import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { direct11Shapes, DIRECT11_IDS }
  from '../public/nova/muse-ledger26-direct11-08.mjs';

const base = new URL('../../docs/validation/', import.meta.url);
const json = JSON.parse(readFileSync(new URL(
  'fayo-ledger26-direct11-supply-threshold-c26auth-20261219.json',
  base), 'utf8'));
const md = readFileSync(new URL(
  'fayo-ledger26-direct11-supply-threshold-c26auth-20261219.md',
  base), 'utf8');

test('materials JSON items match direct11 shapes truth', () => {
  assert.deepEqual(json.items.map(i => i.id), [...DIRECT11_IDS]);
  assert.deepEqual(json.items, direct11Shapes().items);
  assert.equal(json.countsAsReal, false);
  assert.equal(json.remaining326, 326);
});

test('threshold finalization covers R15/REVIEW11/R20/REVIEW12 pending', () => {
  assert.deepEqual(json.thresholdFinalization.map(t => t.id),
    ['R15', 'REVIEW11', 'R20', 'REVIEW12']);
  for (const t of json.thresholdFinalization) {
    assert.equal(t.status, 'pending-owner-finalization');
    assert.ok(md.includes(t.id) && md.includes('定版'));
  }
});

test('C26 authorization checklist requires explicit trigger + authorized', () => {
  assert.deepEqual(json.c26Authorization.writeModes,
    ['capture', 'import']);
  const req = json.c26Authorization.required.join(' ');
  assert.match(req, /explicitTrigger=true/);
  assert.match(req, /authorized=true/);
  assert.match(md, /writeExecuted=false/);
  for (const id of DIRECT11_IDS) assert.ok(md.includes(id), id);
});
