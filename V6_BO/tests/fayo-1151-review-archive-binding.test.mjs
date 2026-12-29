import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {install,day,code} from './helpers/pick-review-source.cjs';
import {readEvents,appendEvent,digest} from '../src/core/research-workspace-store.js';
import {dailyReview,readPickReviewResearch} from '../src/core/daily-pick-review.js';
import {selectedCardRows,frozenReviewCounts} from '../public/nova/daily-pick-review.mjs';
import {radarCardCheck} from '../public/nova/radar-card-check.mjs';
import {reviewCardFacts} from '../public/nova/review-card-facts.mjs';

test('EV06 FD157 a different same-day analysis archive cannot authenticate the saved outcome',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'review-archive-binding-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const f=install(dir),original=f.read(),archive=readEvents(f.config.workspaceRoot)[0];
 const journal=path.join(f.config.root,day),before=readEvents(journal);
 const other=path.join(dir,'other-workspace'),data=structuredClone(archive.data);
 assert.equal(data.bars[0].close,10);
 data.bars[0].close=10.25;
 delete data.observationHash;
 data.observationHash=digest(data);
 const alt=appendEvent(other,'analysis',data,{requestId:'different_workspace',now:f.end});
 assert.notEqual(alt.hash,archive.hash);
 const opts={...f.config,workspaceRoot:other,now:f.end+200,includeAccountReview:false};
 const central={...dailyReview({...opts,centralOnly:true}),asOf:opts.now,scope:'central-freeze-only',canTrade:false,canNotify:false};
 const results=[central,readPickReviewResearch(opts)];
 for(const r of results){
  assert.equal(r.rows[0].freezeHash,f.original.hash);
  assert.equal(r.rows[0].price,10);
  assert.equal(selectedCardRows(r,day)[0].windows[0].value,null);
  const counts=frozenReviewCounts(r);
  assert.equal(counts.selected,1);
  assert.equal(counts.observed,0);
  assert.equal(counts.unknown,1);
 }
 const table={'/api/decision-center/pick-review':{ok:true,result:central}};
 const c37=radarCardCheck('C37',table,{date:day,code});
 assert.deepEqual(reviewCardFacts('C23',table,table,{date:day,code}),c37);
 assert.doesNotMatch(c37.join(' '),/持平 1 只|已回验 1 只|相对冻结价 [02]\./);
 assert.deepEqual(readEvents(journal),before);
 // An equal subsequent receipt must not erase an intact original.
 f.append(f.end+500);
 const valid=f.read(f.end+600);
 assert.equal(valid.reviewHash,original.reviewHash);
 assert.equal(selectedCardRows(valid,day)[0].windows[0].value,0);
 assert.equal(frozenReviewCounts(valid).flat,1);
 assert.deepEqual(readEvents(journal),before);
});
