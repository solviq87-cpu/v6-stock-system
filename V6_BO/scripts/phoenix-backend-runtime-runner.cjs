#!/usr/bin/env node
'use strict';
// WB-125 · 凤凰后端真实数据回包运行时 CLI（可复现、只读、零请求）。
// 用法：
//   node scripts/phoenix-backend-runtime-runner.cjs --summary
//   node scripts/phoenix-backend-runtime-runner.cjs --contract BC-P2A-01
//   node scripts/phoenix-backend-runtime-runner.cjs --id C03
//   node scripts/phoenix-backend-runtime-runner.cjs --awaiting FN085
const path = require('node:path');
const rt = require('../src/core/phoenix-backend-runtime.cjs');
const root = path.resolve(__dirname, '../..');
const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };

const contracts = rt.buildContractPayloads(root).contracts;
const missing = rt.resolveMissingRoutes(root).items;
const awaiting = rt.resolveAwaitingRealPayload(root).items;

if (args.includes('--summary') || args.length === 0) {
  console.log(JSON.stringify(rt.summary(root), null, 2));
} else if (opt('--contract')) {
  const x = contracts.find(c => c.contractId === opt('--contract'));
  console.log(JSON.stringify(x ? { contractId: x.contractId, gapIds: x.gapIds, envelope: x.envelope, linkage: x.linkage } : { error: 'CONTRACT_NOT_FOUND' }, null, 2));
} else if (opt('--id')) {
  const id = opt('--id');
  console.log(JSON.stringify({
    id,
    contracts: contracts.filter(c => c.gapIds.includes(id)).map(c => c.contractId),
    missingRoute: missing.find(m => m.id === id) || null,
    awaiting: awaiting.find(a => a.id === id) || null,
    interfaceFace: require('../src/core/phoenix-backend-interface.cjs').interfaceById(id, root),
  }, null, 2));
} else if (opt('--awaiting')) {
  const x = awaiting.find(a => a.id === opt('--awaiting'));
  console.log(JSON.stringify(x || { error: 'AWAITING_ID_NOT_FOUND' }, null, 2));
} else {
  console.error('unknown option'); process.exitCode = 2;
}
