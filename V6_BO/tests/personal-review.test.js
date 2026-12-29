'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createPersonalDaily}=require('../src/server/personal-daily');
const {learningView}=require('../src/server/personal-review');
const {closeAt}=require('../src/server/personal-daily-store');

test('a clock rollback hides later outcomes, and the next settlement makes them visible without restart',()=>{
 const kind='archive',day='2026-12-24',next='2026-12-25';
 let now=closeAt(next)+60000;
 const daily=createPersonalDaily(null,{clock:()=>now});
 const initial=daily.read({kind,day}),version=initial.version;
 const review=()=>daily.read({kind,day,version,view:'review'}).selected;
 assert.ok(review().observed>0);
 now=closeAt(next)-1;
 assert.equal(daily.read({kind}).day,day);
 assert.equal(review().observed,0);
 assert.ok(review().comparisons.every(r=>r.changePct===null&&r.nextStage===null));
 assert.throws(()=>daily.read({kind,day:next}));
 now++;
 const current=daily.read({kind});
 assert.equal(current.day,next);
 const changes=daily.read({kind,day:next,version,view:'review'}).previous;
 for(const s of changes.comparisons){
  const after=current.market.find(r=>r.code===s.code).signal;
  assert.equal(s.nextStage,after.stage);
  assert.equal(s.nextSignalId,after.signalId);
  assert.equal(s.learningEligible,false);
  assert.equal(s.signalId,initial.market.find(r=>r.code===s.code).signal.signalId);
 }
});
test('original sample integrity separates unavailable, empty, posthoc, backtest and invalid without mutating evidence',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'personal-study-'));
 t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
 const file=path.join(dir,'stats.json');
 assert.equal(learningView(file).availability,'missing');
 const put=text=>fs.writeFileSync(file,text,{mode:0o600});
 put('{"signals":[]}');
 assert.equal(learningView(file).availability,'empty');
 const raw=JSON.stringify({signals:[{type:'review'},{hist:true},{void:true},null],hits:999,samples:1});
 put(raw);
 const result=learningView(file);
 const {counts,evidenceReview}=result.status;
 assert.deepEqual([counts.matured,counts.posthoc,counts.backtest,counts.void,counts.malformed],[0,1,1,1,1]);
 assert.equal(evidenceReview.autoPromotionApproved,false);
 assert.ok(!('hitRate' in result));
 assert.equal(fs.readFileSync(file,'utf8'),raw);
 put('{');
 assert.throws(()=>learningView(file));
 assert.equal(fs.readFileSync(file,'utf8'),'{');
});
