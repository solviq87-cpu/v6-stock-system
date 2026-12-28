import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import {heldWorkspace,heldEvents} from './helpers/held-public-research.cjs';
import {readCardArchive,projectCardArchive} from '../public/nova/research-card-archive.mjs';
import {replayTime} from '../public/nova/evidence-workbench.mjs';
import {projectNewsPage,evidenceClock} from '../public/nova/event-research.mjs';
import {verifiedRuleObservation} from '../src/core/research-workspace-decision.js';
test('C19 receipt and cutoff retain distinct milliseconds on the following Beijing day',()=>{
 for(const [when,shown] of [[1795805083386,'2026-11-28 02:44:43.386'],[1795805083468,'2026-11-28 02:44:43.468']]){
  assert.equal(evidenceClock(when),shown);
  assert.equal(replayTime(shown.replace(' ','T'),when),when);
 }
 for(const missing of [null,0,'2026-11-28',-1,NaN,Number.MAX_SAFE_INTEGER])assert.equal(evidenceClock(missing),'原始时间未知');
});
function root(t){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'held-public-research-'));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));return tmp;
}
test('C29 the original 120-day public archive retains its 100 conditions without inventing a 36-rule hit count',async t=>{
 const {run,view,read,receipt}=heldWorkspace(root(t)),before=read();
 const load=asOf=>readCardArchive({role:'edit',canEdit:true,api:async()=>({ok:true,result:view(asOf)})},receipt.symbol);
 const old=await load(run.recordedAt-1);
 assert.equal(old.selectedRun,null);assert.equal(projectCardArchive(old,'rules36').archiveMissing,true);
 const known=await load(run.recordedAt);
 assert.equal(known.selectedRun.id,receipt.runId);assert.equal(verifiedRuleObservation(known.selectedRun),null);
 assert.equal(known.selectedRun.conditions.filter(c=>c.system==='research36').length,100);
 const report=projectCardArchive(known,'rules36');
 assert.equal(report.archiveMissing,true);assert.equal(report.result.matched,undefined);assert.match(report.result.status,/仅保留 100 条条件记录/);
 const history=projectCardArchive(known,'history').result.stock;
 assert.equal(history.provider,'tencent');assert.equal(history.bars.length,120);
 assert.equal(history.bars.at(-1).close,10.23);assert.equal(history.bars.at(-1).amount,undefined);
 assert.equal(read(),before);
});
for(const kind of ['notices','policy'])test('C19/EV15 held '+kind+' retain the original hash and publication uncertainty through the Nova cutoff',t=>{
 const {docs,groups,read,query}=heldEvents(root(t),kind),before=read();
 const times=new Set(docs.flatMap(d=>[d.input.receivedAt,d.archivedAt-1,d.archivedAt]));
 for(const asOf of times){
  const expected=docs.filter(d=>d.archivedAt<=asOf).reverse(),r=query(asOf),page=projectNewsPage(r,{asOf});
  assert.equal(r.total,expected.length);assert.equal(r.headHash,expected[0]?.eventHash??null);
  assert.deepEqual(page.rows.map(e=>e.row.eventHash),expected.map(d=>d.eventHash));
  assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);assert.equal(r.canTrain,false);
  for(const [i,event] of page.rows.entries()){
   const doc=expected[i],row=event.row;
   assert.equal(event.knownAt,doc.archivedAt);
   assert.equal(row.evidence.publishedAt,doc.input.publishedAt);assert.equal(row.evidence.receivedAt,doc.input.receivedAt);
   assert.equal(row.eligibleForResearchSupport,false);assert.equal(event.formalDisclosure,'未独立核实');
  }
 }
 assert.deepEqual(groups.map(g=>g.length),kind==='policy'?[2,1]:[2]);
 if(kind==='notices'){
  const symbol='003025',asOf=docs.at(-1).archivedAt;
  const issuer=projectNewsPage(query(asOf,symbol),{asOf,symbol}).rows;
  assert.equal(issuer.length,1);assert.equal(issuer[0].row.evidence.source,'cninfo.com.cn');
  assert.equal(issuer[0].row.evidence.publishedAt,null);
 }
 assert.equal(read(),before);
});
