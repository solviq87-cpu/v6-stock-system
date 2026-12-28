import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import {build} from 'esbuild';
import {membershipBuild} from '../scripts/membership-build.mjs';

test('browser and server validate the same stock membership and reject a changed list', async () => {
  const file = createRequire(import.meta.url).resolve('../src/vendor/research-context-evidence.js');
  const backend = createRequire(import.meta.url)('../../V6_BO/src/strategy/research-context-evidence.js');
  const {outputFiles} = await build({entryPoints: [file], plugins: [membershipBuild],
    bundle: true, write: false, platform: 'browser', format: 'iife', globalName: 'evidence'});
  const browser = runInNewContext(outputFiles[0].text + '\nevidence', {TextEncoder, Uint8Array});
  const members = ['600036', '000001'];
  const observedAt = '2026-12-22T15:01:00+08:00';
  const query = {symbol: '600036', asOf: observedAt};
  const memberSetHash = createHash('sha256').update(JSON.stringify([...members].sort())).digest('hex');
  for (const list of [members, [...members].reverse(), ['600036','000002']]) {
    const input = {members: list, observedAt, memberSetHash};
    const actual = browser.sectorMembershipEvidence(input, query);
    assert.deepEqual(JSON.parse(JSON.stringify(actual)), backend.sectorMembershipEvidence(input, query));
    assert.equal(actual.valid, list.includes('000001'));
    if (!actual.valid) assert.equal(actual.reason, 'membership-hash-conflict');
  }
});
