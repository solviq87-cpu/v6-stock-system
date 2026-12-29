import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {dailyReview,frozenRevision,readPickReviewResearch} from '../src/core/daily-pick-review.js';
import {selectedCardRows} from '../public/nova/daily-pick-review.mjs';
import {install,day,dates,code} from './helpers/pick-review-source.cjs';
import {readEvents,appendEvent} from '../src/core/research-workspace-store.js';

// Restore the same valid bytes under the wrong trading date. A correct
// journal checksum alone cannot establish a freeze's date or quote identity.
function sample(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pick-review-binding-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const control=install(dir),other=dates[0];
 const source=path.join(control.config.root,day),copy=path.join(control.config.root,other);
 fs.cpSync(source,copy,{recursive:true});
 const snapshots=()=>[source,copy].map(p=>fs.readdirSync(p).sort().map(k=>[k,fs.readFileSync(path.join(p,k),'utf8')]));
 const [original,restored]=snapshots();
 assert.deepEqual(restored,original);
 const query={...control.config,day:other,now:control.end+250,includeAccountReview:false};
 return {...control,query,other,snapshots,originalFiles:original};
}

test('C23 C37 misplaced complete journals cannot introduce a selected symbol or denominator',t=>{
 const {read,query,original}=sample(t);
 const valid=read(),row=valid.rows[0];
 assert.equal(row.freezeHash,original.hash);
 assert.equal(row.code,code);
 assert.equal(row.price,10);
 assert.equal(selectedCardRows(valid,day)[0].windows[0].value,0);
 for(const result of [dailyReview({...query,centralOnly:true}),dailyReview(query),readPickReviewResearch(query)]){
  assert.equal(result.status,'unavailable');
  assert.equal(result.day,query.day);
  assert.equal(result.counts,null);
  assert.deepEqual(result.rows,[]);
  assert.ok(!result.lastFreezeHash&&!result.reviewHash);
 }
});

test('FD155 FD156 FD157 the same symbol and freeze hash under a different day cannot return prices or outcomes',t=>{
 const {query,original}=sample(t);
 const options={...query,code,revision:original.hash};
 const right=frozenRevision({...options,day});
 assert.equal(right.status,'observed');
 assert.equal(right.price,10);
 assert.equal(right.outcomeStatus,'available');
 assert.deepEqual(right.windows.map(w=>[w.days,w.target]),[1,3,5,10,20].map(n=>[n,dates[n-1]]));
 const wrong=frozenRevision(options);
 assert.equal(wrong.status,'unavailable');
 assert.equal(wrong.price,undefined);
 assert.equal(wrong.windows,undefined);
});

test('C37 a misplaced journal cannot receive another outcome, even with a valid write guard',t=>{
 const {query,snapshots,originalFiles}=sample(t);
 assert.throws(()=>dailyReview({...query,save:true}));
 assert.deepEqual(snapshots(),[originalFiles,originalFiles]);
});

test('C23 C37 valid event checksums cannot override conflicting original quote, market or outcome dates',t=>{
 const {query,other,config}=sample(t);
 const journal=readEvents(path.join(config.root,day));
 assert.equal(journal.length,2);
 const at=Date.parse(other+'T10:30:00+08:00');
 const changes=[x=>x[0].data.market.day=other,x=>x[0].data.at=at,
  x=>x[0].data.selected[0].quoteAt=at,x=>x[1].data.day=other];
 for(const [i,change] of changes.entries()){
  const copy=structuredClone(journal),root=path.join(config.root,'control-'+i);
  change(copy);
  for(const event of copy)appendEvent(path.join(root,day),event.kind,event.data,
   {requestId:event.requestId,now:event.recordedAt});
  const events=readEvents(path.join(root,day));
  const options={...query,day,root};
  assert.equal(events.length,2);
  assert.equal(dailyReview(options).status,'unavailable');
  assert.equal(frozenRevision({...options,code,revision:events[0].hash}).status,'unavailable');
  assert.throws(()=>dailyReview({...options,save:true}),/交易日/);
  assert.deepEqual(readEvents(path.join(root,day)),events);
 }
});

test('C23 C37 a relabelled response or inconsistent freeze and quote dates invalidate the selected table',t=>{
 const {read,other}=sample(t);
 const valid=read();
 const row=valid.rows[0];
 assert.equal(row.market.day,day);
 assert.equal(selectedCardRows(valid,day).length,1);
 assert.equal(selectedCardRows({...valid,day:other},other),null);
 const wrongAt=Date.parse(other+'T10:30:00+08:00');
 for(const patch of [{day:other},{market:{...row.market,day:other}},{at:wrongAt},{quoteAt:wrongAt}]){
  assert.equal(selectedCardRows({...valid,rows:[{...row,...patch}]},day),null,JSON.stringify(patch));
 }
});
