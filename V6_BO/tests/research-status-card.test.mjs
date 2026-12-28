import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {PUBLISHED_RESEARCH} from '../public/nova/published-research-data.mjs';
import {readPublishedResearch} from '../public/nova/published-research-contract.mjs';
import {projectResearchStatus} from '../public/nova/research-status-card.mjs';

test('historical status excludes publications first known after the selected cutoff',async()=>{
 const records=await Promise.all(PUBLISHED_RESEARCH.map(readPublishedResearch));
 const first=Math.min(...records.map(r=>r.knownAt));
 const before=projectResearchStatus(records,{asOf:first-1,symbol:'600000'});
 assert.equal(before.total,0);
 assert.equal(before.laterPublications,records.length);
 for(const p of Object.values(before.byProducer)){
  assert.equal(p.publications,0);assert.equal(p.totalFields,0);assert.equal(p.latestKnownAt,null);
 }
 const atFirst=projectResearchStatus(records,{asOf:first,symbol:'600000'});
 assert.equal(atFirst.total,records.filter(r=>r.knownAt<=first).length);
 for(const p of Object.values(atFirst.byProducer))assert.ok(p.latestKnownAt===null||p.latestKnownAt<=first);
});

test('invalid and future cutoffs never expose sealed status values',async()=>{
 const records=await Promise.all(PUBLISHED_RESEARCH.map(readPublishedResearch));
 for(const asOf of [null,0,-1,NaN,Infinity,Date.now()+60000]){
  const s=projectResearchStatus(records,{asOf});
  assert.equal(s.total,0);assert.equal(s.scopeStatus,'invalid-cutoff');
  for(const p of Object.values(s.byProducer))assert.equal(p.totalFields,0);
 }
});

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

test('status card summary uses card ink instead of dark-theme lavender',()=>{
 // Regression (from #1105, adapted to the dev palette rule): a bare
 // <summary> took global summary{color:#d9bee9} onto the light evolution
 // surface (contrast 1.503 < 4.5). Dev pins the card ink explicitly and
 // keeps fact labels at full opacity; neither may regress to the
 // inherited lavender / faded label.
 const css=fs.readFileSync(new URL('../public/nova/fayo.css',import.meta.url),'utf8');
 assert.match(css,/\.fy-research-status summary\{color:var\(--product-ink/);
 assert.match(css,/\.fy-research-status \.fy-card-facts dt\{opacity:1;/);
});

test('one workspace shares byte-identical publication checks and refuses changed receipts and duplicate versions',async()=>{
 const {createPublicationReader}=await import('../public/nova/published-research-contract.mjs');
 const verify=createPublicationReader(),one=PUBLISHED_RESEARCH[0];
 const [card,detail]=await Promise.all([verify([one]),verify(structuredClone([one]))]);
 assert.equal(card.length,1);
 assert.strictEqual(card,detail);
 assert.equal(await verify([{...one,receipt:one.receipt+' '}]),null);
 assert.equal(await verify([one,one]),null);
 assert.equal((await verify([one])).length,1);
 assert.deepEqual(await verify([]),[]);
 assert.equal(await verify(null),null);
});
