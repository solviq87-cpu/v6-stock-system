#!/usr/bin/env node
'use strict';
// Phase 1: offline inventory only. Never loads or executes a candidate skill.
const fs = require('node:fs');
const path = require('node:path');
const MODES = new Set(['status', 'plan', 'verify', 'all']);
const {assessExternalProposal}=require('../src/core/skill-zero-cost-gate');
const POLICIES = new Set(['reference', 'reuse-candidate', 'local-workflow', 'source-pending']);
const normalize = value => value.toLowerCase().replace(/[^a-z0-9]/g, '');
const validId = value => typeof value === 'string' && /^[a-z][a-z0-9-]*$/.test(value);
// These are fixed documentation observations, never an approved dependency or data entitlement.
const gitSha = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const repoUrl = value => typeof value === 'string' && /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value) && value.split('/').slice(-2).every(x => x !== '.' && x !== '..');
const rootEvidence = (value, pattern) => value && typeof value.path === 'string' && pattern.test(value.path) && gitSha(value.blobSha);
function pinnedObservation(candidate) {
  const o = candidate.publicUpstreamObservation;
  if (o === undefined) return false;
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw Error('Invalid upstream observation');
  if (o.observedCommit === undefined) return false;
  if (!repoUrl(candidate.upstreamHint) || !gitSha(o.observedCommit) || typeof o.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.date) || !Number.isFinite(Date.parse(o.date)) || new Date(o.date).toISOString().slice(0,10) !== o.date || !rootEvidence(o.readmeEvidence, /^README(?:\.[A-Za-z0-9]+)?$/i) || typeof o.scope !== 'string' || !o.scope.trim()) throw Error('Invalid pinned upstream observation');
  if (o.licenseEvidence === null) {
    if (o.license !== null) throw Error('License label lacks observed file');
  } else if (!rootEvidence(o.licenseEvidence, /^(?:LICENSE|LICENCE|COPYING)(?:\.[A-Za-z0-9]+)?$/i) || typeof o.license !== 'string' || !o.license.trim()) throw Error('Invalid pinned license observation');
  return true;
}
function validateReferenceIndex(candidates) {
  const byId = new Map(candidates.map(c => [c.id,c]));
  for (const c of candidates) {
    if (c.resourceIndex === undefined) continue;
    if (c.id !== 'awesome-quant' || !pinnedObservation(c) || !Array.isArray(c.resourceIndex) || c.resourceIndex.length > 30) throw Error('Invalid resource index');
    const ids = new Set(), repos = new Set();
    for (const item of c.resourceIndex) {
      const target = byId.get(item?.candidateId);
      if (!target || target === c || !pinnedObservation(target) || target.publicUpstreamObservation.licenseEvidence === null || !repoUrl(item.url) || item.url.toLowerCase() !== target.upstreamHint.toLowerCase() || typeof item.purpose !== 'string' || !item.purpose.trim() || item.purpose.length > 300 || item.referenceOnly !== true || ids.has(target.id) || repos.has(item.url.toLowerCase())) throw Error('Invalid or duplicate resource reference');
      ids.add(target.id); repos.add(item.url.toLowerCase());
    }
  }
}
function validateInventory(config, routes) {
  if (config?.schemaVersion !== 1 || config.profile !== 'zero-cost' || config.maxNewExternalFeeCny !== 0 || config.autoEnable !== false || config.candidates?.length !== 51 || !Array.isArray(config.candidates) || !Array.isArray(routes)) throw Error('Invalid zero-cost inventory');
  const groups = config.groups;
  if (!groups || typeof groups !== 'object' || Array.isArray(groups)) throw Error('Invalid reuse groups');
  const routeIds = new Set(routes.map(r => r.id));
  const aliases = new Map();
  const ids = new Set();
  for (const [i, c] of config.candidates.entries()) {
    if (!c || c.number !== i + 1 || !validId(c.id) || ids.has(c.id) || typeof c.name !== 'string' || !c.name.trim() || !POLICIES.has(c.policy) || !Object.hasOwn(groups, c.group) || !Array.isArray(c.aliases) || !Array.isArray(c.routeIds) || c.routeIds.some(r => !routeIds.has(r))) throw Error('Invalid candidate or route at ' + (i + 1));
    pinnedObservation(c);
    ids.add(c.id);
    for (const name of [c.id, c.name, ...c.aliases]) {
      if (typeof name !== 'string' || !normalize(name)) throw Error('Invalid candidate alias');
      const key = normalize(name);
      if (aliases.has(key) && aliases.get(key) !== c.id) throw Error('Duplicate candidate identity: ' + key);
      aliases.set(key, c.id);
    }
  }
  for (const [id, group] of Object.entries(groups)) {
    if (!validId(id) || !Array.isArray(group.scripts) || !Array.isArray(group.files) || group.scripts.some(x => typeof x !== 'string' || !/^[a-z0-9:-]+$/.test(x)) || group.files.some(x => typeof x !== 'string' || !/^(src|scripts|config|public|docs)\/[a-zA-Z0-9_./-]+$/.test(x) || x.split('/').some(p => p === '..' || p === '.' || p === ''))) throw Error('Invalid local evidence group');
  }
  validateReferenceIndex(config.candidates);
  return aliases;
}
function inventoryReport(config, routes, scripts, hasFile, mode = 'plan') {
  if (!MODES.has(mode)) throw Error('Only read-only status, plan, verify and all preview are implemented');
  const aliases = validateInventory(config, routes);
  const byRoute = new Map(routes.map(r => [r.id, r]));
  const groups = Object.fromEntries(Object.entries(config.groups).map(([id, g]) => [id, {
    scriptDeclarations: g.scripts.map(name => ({ name, present: Object.hasOwn(scripts, name) && typeof scripts[name] === 'string' })),
    sourceFiles: g.files.map(name => ({ name, present: hasFile(name) === true })),
    runtimeVerified: false,
  }]));
  const candidates = config.candidates.map(c => ({
    ...c,
    status: c.policy === 'reference' ? 'REFERENCE_ONLY' : c.policy === 'source-pending' ? 'LICENSE_OR_ACCESS_PENDING' : 'REUSE_OR_LOCAL_REVIEW_PENDING',
    sourceRoutes: c.routeIds.map(id => { const r = byRoute.get(id); return { id, upstreamGroup: r.upstreamGroup, access: r.access }; }),
    externalProposalDecision: assessExternalProposal(c),
    paidComponentsExcluded: true,
    externalInstallAllowed: false,
    externalCallAllowed: false,
    productionEnableAllowed: false,
    externalCostVerified: false,
    upstreamReferenceObserved: pinnedObservation(c),
    upstreamLicenseFileObserved: pinnedObservation(c) && c.publicUpstreamObservation.licenseEvidence !== null,
    upstreamVersionVerified: false,
    runtimeVerified: false,
  }));
  return { ok: true, mode, profile: 'zero-cost', scope: 'offline-inventory-not-runtime-or-license-verification', candidateCount: candidates.length, aliasCount: aliases.size, reuseGroupCount: Object.keys(groups).length, pinnedReferenceCount: candidates.filter(c => c.upstreamReferenceObserved).length, observedLicenseFileCount: candidates.filter(c => c.upstreamLicenseFileObserved).length, resourceReferenceCount: candidates.reduce((n,c) => n + (c.resourceIndex?.length ?? 0),0), maxNewExternalFeeCny: 0, plannedInstalls: [], plannedExternalCalls: [], plannedEnables: [], next: 'Review existing code and exact-route entitlement with data:sources:readiness; a separate approved security/cost gate is required before any installation or enablement.', groups, candidates };
}
function run(argv = process.argv.slice(2)) {
  if (argv.length > 1 || !MODES.has(argv[0] ?? 'status')) throw Error('Usage: skills-manager.js [status|plan|verify|all] (read-only; all is preview only)');
  const root = path.resolve(__dirname, '..');
  const config = require('../config/intelligence-skills.json');
  const { registeredSourceRows } = require('../src/core/data-source-lineage');
  const scripts = require('../package.json').scripts;
  const hasFile = name => {
    try { return fs.lstatSync(path.join(root, name)).isFile(); } catch { return false; }
  };
  return inventoryReport(config, registeredSourceRows(), scripts, hasFile, argv[0] ?? 'status');
}
if (require.main === module) {
  try { process.stdout.write(JSON.stringify(run(), null, 2) + '\n'); }
  catch { console.error('Skill inventory check rejected; no external action performed.'); process.exitCode = 2; }
}
module.exports = { validateInventory, inventoryReport, run };
