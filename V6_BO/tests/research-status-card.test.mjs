import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {PUBLISHED_RESEARCH} from '../public/nova/published-research-data.mjs';
import {readPublishedResearch} from '../public/nova/published-research-contract.mjs';
import {projectResearchStatus} from '../public/nova/research-status-card.mjs';

test('DTL/QS status projection counts only verified sealed publications and keeps gaps visible',async()=>{
 const records=await Promise.all(PUBLISHED_RESEARCH.map(readPublishedResearch));
 const s=projectResearchStatus(records,{symbol:'600000'});
 assert.equal(s.total,PUBLISHED_RESEARCH.length);
 assert.equal(s.byProducer.QS.publications,1);
 assert.equal(s.byProducer.DTL.publications,PUBLISHED_RESEARCH.length-1);
 assert.deepEqual(s.byProducer.QS.symbols,['600000']);
 assert.equal(s.byProducer.QS.currentSymbolPublications,1);
 assert.ok(s.byProducer.DTL.symbols.includes('600519'));
 for(const p of Object.values(s.byProducer)){
  assert.equal(p.totalFields,p.publications*30);
  assert.ok(p.gapFields>0,'missing/immature fields must stay visible, not filled');
  assert.ok(p.observedFields>0&&p.observedFields<p.totalFields);
  assert.ok(Number.isFinite(p.latestKnownAt));
 }
 assert.equal(s.sealedHistorical,true);assert.equal(s.canTrade,false);assert.equal(s.canNotify,false);
});

test('empty catalogue is unknown, never zero-filled success',()=>{
 const s=projectResearchStatus([],{symbol:'600000'});
 assert.equal(s.total,0);
 for(const p of Object.values(s.byProducer)){
  assert.equal(p.publications,0);assert.equal(p.latestKnownAt,null);
  assert.deepEqual(p.symbols,[]);assert.equal(p.totalFields,0);
 }
 const bad=projectResearchStatus(null);
 assert.equal(bad.total,0);
});

test('historical cutoff excludes later publications and invalid cutoff shows nothing',async()=>{
 const records=await Promise.all(PUBLISHED_RESEARCH.map(readPublishedResearch));
 const latest=Math.max(...records.map(r=>r.knownAt));
 const before=projectResearchStatus(records,{asOf:latest-1});
 assert.ok(before.total<records.length,'later sealed publications cannot leak into an earlier cutoff');
 const invalid=projectResearchStatus(records,{asOf:Date.now()+60000});
 assert.equal(invalid.validCutoff,false);assert.equal(invalid.total,0);
});

test('status card summary inherits card ink instead of dark-theme lavender',()=>{
 // Regression: bare <summary> took global summary{color:#d9bee9} onto the
 // light evolution surface (contrast 1.503 < 4.5 in fayo-browser-check,
 // workspace-lab/evolution-390 and -1366). The card root is not a
 // fy-panel/fy-details, so the product-shell inherit rule does not reach it.
 const css=fs.readFileSync(new URL('../public/nova/fayo.css',import.meta.url),'utf8');
 assert.match(css,/\.fy-research-status summary\{color:inherit\}/);
});
