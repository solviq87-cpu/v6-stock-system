import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {SEALED_RESEARCH} from '../public/nova/sealed-research-data.mjs';
import {readSealedResearch} from '../public/nova/sealed-research-catalogue.mjs';
import {researchDigest,publicationScope} from '../public/nova/published-research-contract.mjs';

test('three actual sealed studies retain complete original Git bytes, numbers and independent receipts without recomputation',async()=>{
 assert.deepEqual(SEALED_RESEARCH.map(x=>x.id),['QS-PRICE-DISTRIBUTION-01','QS-PRICE-VOLUME-01','QS-PRICE-SOURCE-01']);
 for(const entry of SEALED_RESEARCH){
  assert.equal(entry.body,execFileSync('git',['show',entry.sourceCommit+':'+entry.sourcePath],{encoding:'utf8'}));
  assert.equal(entry.receipt,execFileSync('git',['show',entry.sourceCommit+':'+entry.receiptPath],{encoding:'utf8'}));
  const original=structuredClone(entry),r=await readSealedResearch(entry);assert.deepEqual(entry,original);
  assert.equal(r.result.coverage.independentMatureEffectSamples,0);assert.equal(r.result.canTrade,false);assert.equal(r.result.canNotify,false);
  assert.equal(publicationScope(r,{symbol:'600001',asOf:r.knownAt}),'different-security');
  assert.equal(publicationScope(r,{symbol:'600000',asOf:r.knownAt-1}),'later-publication');
  assert.equal(publicationScope(r,{symbol:'600000',asOf:r.knownAt}),'visible');
 }
 const d=(await readSealedResearch(SEALED_RESEARCH[0])).result;assert.equal(d.statistics.positive,61);assert.equal(d.statistics.negative,56);assert.equal(d.statistics.unchanged,2);
 assert.equal((await readSealedResearch(SEALED_RESEARCH[1])).result.metric.value,-0.0937);
 assert.equal((await readSealedResearch(SEALED_RESEARCH[2])).result.coverage.fieldComparisons,476);
});
test('changed source clocks, missing/swapped receipts and mutually rehashed forged certifications cannot become sealed results',async()=>{
 const entry=SEALED_RESEARCH[0];
 await assert.rejects(readSealedResearch({...entry,body:entry.body+' '}));
 await assert.rejects(readSealedResearch({...entry,receipt:''}));
 await assert.rejects(readSealedResearch({...entry,receipt:SEALED_RESEARCH[1].receipt}));
 await assert.rejects(readSealedResearch({...entry,observedAt:'2026-01-01T00:00:00Z'}));
 await assert.rejects(readSealedResearch({...entry,sourcePath:'../private/data.json'}));
 const fake=structuredClone(entry),r=JSON.parse(fake.body),receipt=JSON.parse(fake.receipt);r.canTrade=true;
 fake.body=JSON.stringify(r);fake.bytes=new TextEncoder().encode(fake.body).length;fake.sha256=await researchDigest(fake.body);
 receipt.resultSha256=fake.sha256;receipt.resultBytes=fake.bytes;fake.receipt=JSON.stringify(receipt);fake.receiptSha256=await researchDigest(fake.receipt);
 await assert.rejects(readSealedResearch(fake));
});
