'use strict';
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const root = path.resolve(process.argv[2] || '.');
const { createMarketRecovery } = require(path.join(root, 'V6_BO/src/research/market-recovery'));

async function measurePass() {
  const day = '2026-12-01';
  const receivedAt = Date.parse(day + 'T16:00:00+08:00');
  const sealed = Array.from({ length: 120 }, (_, i) => ({ code: String(600000 + i), level: 1 }));
  let flowReads = 0, flagReads = 0;
  const pool = { date: day, source: 'benchmark', scope: 'synthetic', knownAt: receivedAt, complete: true, totalCount: sealed.length, sealed };
  const row = { date: day, source: 'benchmark', knownAt: receivedAt, upLimit: 120, structurePools: [pool] };
  const runner = createMarketRecovery({
    clock: () => receivedAt, getDay: () => day, collect: async () => ({ rows: [row] }), save: async () => true,
    readFlow: async () => { flowReads++; return null; },
    readFlags: async () => { flagReads++; return null; }
  });
  const start = performance.now(), cpu = process.cpuUsage();
  await runner.tick();
  await new Promise(resolve => setImmediate(resolve));
  return { wallMs: performance.now() - start, cpuUs: process.cpuUsage(cpu), flowReads, flagReads };
}
async function main() {
  const passes = [];
  for (let i = 0; i < 6; i++) passes.push(await measurePass());
  console.log(JSON.stringify({ node: process.version, sample: 120, passes, peakRssKiB: process.resourceUsage().maxRSS }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
