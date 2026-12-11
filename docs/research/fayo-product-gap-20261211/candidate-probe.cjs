'use strict';
// Offline review only. No server startup, upstream fetch, persistent write or sender.
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const os=require('node:os');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'../../..');
const core=path.join(root,'V6_BO/src/core');
const {classifyMarket}=require(path.join(core,'market-regime'));
const {sourceSummary,resolveEvidenceUpstream}=require(path.join(core,'data-source-lineage'));
const {similarSamples,modelStatus}=require(path.join(core,'research-interaction-workbench'));
const {workspaceView,exportResearch}=require(path.join(core,'research-workspace'));
(async()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-gap-'));
 try {
  const observation=classifyMarket({});
  assert.equal(observation.observedRegime,null);
  assert.equal(observation.observationStatus,'unknown');
  assert.equal(observation.coverage.observed,0);
  const summary=sourceSummary();
  assert.equal(summary.authorizedLiveFeedsVerified,0);
  assert.equal(summary.autoEnableNewProviders,false);
  const missing=resolveEvidenceUpstream('unregistered-gap-probe');
  assert.equal(missing.ok,false);assert.equal(missing.verifiedIndependent,false);
  const now=Date.now();
  const similar=await similarSamples(path.join(temp,'absent'),{symbol:'600000',asOf:now});
  assert.equal(similar.status,'unknown');assert.deepEqual(similar.groups,[]);
  const view=workspaceView(path.join(temp,'absent'),{}, {now});
  assert.equal(view.screening.inputTotal,null);
  assert.equal(view.screening.lookupStatus,'no-screen-run');
  const exported=exportResearch(view);
  assert.equal(exported.scope,'selected-private-research-evidence-only');
  assert.equal(exported.mode,'research-reproducible-export');
  assert.equal(exported.canTrade,false);
  assert.equal(exported.canNotify,false);
  assert.equal(Object.hasOwn(exported,'accounts'),false);
  const source=fs.readFileSync(path.join(core,'research-interaction-workbench.js'),'utf8');
  // A future C-owned connection is progress, not a probe failure. Record
  // this baseline observation separately from executable safety checks.
  const integrationStatus=/similarCases:\{status:'pending-integration'/.test(source)?'pending-integration':'requires-consumer-validation';
  const engine=await import(pathToFileURL(path.join(root,'V6_BO/public/nova/shortline/backtest.mjs')).href);
  assert.equal(typeof engine.similarCases,'function');
  const model=modelStatus();
  // Configuration existence is recorded, never treated as successful inference.
  console.log(JSON.stringify({mode:'offline-candidate-boundary-check',checks:['missing-market-is-unknown','registry-is-not-feed-authorization','unknown-upstream-rejected','similar-without-archive-is-unknown','missing-screen-is-not-zero-scanned','export-preserves-read-only-scope','existing-similarity-engine-importable'],passed:7,integrationStatus,localModelConfigured:model.configured,inferenceTested:false,productionCertified:false},null,2));
 } finally {fs.rmSync(temp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
