'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {recovery,runs,run}=require('./continuity.cjs');
const dates=['16','17','18','19','20','23','24','25','26'].map(day=>'2026-11-'+day);
const check=(series,n)=>recovery([...series],dates,dates[4],dates[n],'test','fixture','a'.repeat(64));
test('30.g first crossing stays unconfirmed until the next session, retaining the original start',()=>{
  assert.equal(check('+----++--',5).status,'crossing-unconfirmed');
  assert.equal(check('+----++--',6).first,dates[5]);
  assert.equal(check('+----++--',6).confirmed,dates[6]);
  assert.deepEqual(check('+----++--',6),check('+----++??',6));
  assert.equal(check('+----++??',8).status,'gap');
});
test('30.g no inferred recovery without prior hit, complete window, absence and two consecutive returns',()=>{
  assert.equal(check('-----++--',8).status,'no-prior');
  assert.equal(check('+---+++--',8).status,'still-present');
  assert.equal(check('+--?-++--',8).status,'gap');
  assert.equal(check('+----+-+-',8).status,'not-recovered-in-window');
  assert.throws(()=>recovery([...'+----++--'],[...dates].reverse(),dates[4],dates[6]));
});
test('14.b left-censor, gaps, miss and unobserved end are not repeat confirmations',()=>{
  assert.deepEqual(runs([...'++++++?++++++'],5),[]);
  assert.deepEqual(runs([...'-++?++-+--+'],5),[{i:1,status:'gap'},{i:7,status:'ended'},{i:10,status:'pending'}]);
  assert.deepEqual(runs([...'-++++++'],5),[{i:1,status:'repeat'}]);
});
test('14.b / 30.g reconcile every formula, board and window to the receipt without publication or training',()=>{
  const result=run();
  assert.deepEqual(result,require('../../../docs/validation/fayo-c/strategy/continuity.json'));
  assert.equal(result.terms.length,13);
  for(const t of result.terms) {
    assert.ok(t.starts>=t.repeat&&t.repeat>=t.paired);
    assert.equal(t.paired===0,t.meanRepeatMinusFirstBp===null);
    for(const w of t.windows) {
      assert.equal(w.rows.length,24);
      assert.equal(new Set(w.rows.map(x=>x.symbol)).size,24);
      assert.equal(Object.values(w.counts).reduce((a,b)=>a+b),24);
      for(const r of w.rows.filter(x=>x.confirmed))assert.ok(r.first>w.anchor&&r.first<r.confirmed&&r.confirmed<=w.end);
    }
  }
  assert.equal(result.actualScan,null);assert.equal(result.actualRecommendation,null);
  assert.ok(!result.canTrade&&!result.canTrain);
});
