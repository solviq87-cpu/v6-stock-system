'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{gunzipSync}=require('node:zlib');
const {loadWb122,evidence,sha}=require('./candidate.cjs');
const {before,match,paired,summarize,run}=require('./matched.cjs');
const summary=require('../../../docs/validation/fayo-c/strategy/summary.json');
const daily=JSON.parse(gunzipSync(fs.readFileSync(path.join(evidence,'daily.json.gz'))));
const mk=(symbol,status,v,board='sh-main')=>({symbol,status,board,activity:v,momentum:v,netBp:[v,v,v,v]});
test('42.b membership ignores future bars and the existence of a priced outcome',()=>{
  const a=loadWb122(),i=a.splitDay,day=structuredClone(daily[0]);
  const ref=before(a,day,i);
  for(const stock of a.stocks)stock.bars.splice(i+1);
  for(const r of day.rows){delete r.netBp;r.reason='immature';}
  assert.deepEqual(before(a,day,i),ref);
  const j=day.rows.findIndex(r=>!r.excluded);
  a.stocks[j].bars[i].volume++;
  assert.throws(()=>before(a,day,i));
});
test('42.b control has to be same board and a known non-hit, never the hit itself',()=>{
  const rows=[mk('1','+',23),mk('2','-',23,'star'),mk('3','?',23),mk('4','+',23)];
  const plan=match(rows,0);
  assert.deepEqual(paired(plan,rows),[{reason:'no-peer'},{reason:'no-peer'}]);
  assert.throws(()=>match([...rows,rows[0]],0));
});
test('42.b all equal-distance controls receive equal weight, unpriced ties have no fallback',()=>{
  const rows=[mk('1','+',5),mk('2','-',4),mk('3','-',8),mk('4','-',100)];
  const plan=match(rows,0);
  assert.deepEqual(plan,match([...rows].reverse(),0));
  assert.deepEqual(plan[0].peers.map(p=>p.symbol),['2','3']);
  assert.equal(paired(plan,rows)[0].delta[0],-1);
  delete rows[1].netBp;
  assert.deepEqual(match(rows,0),plan);
  assert.deepEqual(paired(plan,rows),[{reason:'peer-unpriced'}]);
});
test('42.b date weighting and fixed offsets retain calendar gaps, results below or equal to the control remain distinct from losses',()=>{
  const p=x=>({hit:[1],control:[1-x],delta:[x]});
  const s=summarize([[p(-1),p(-1)],[],[p(3)],[],[],[p(0)]].map(results=>({results})),5);
  assert.equal(s.cost[0].deltaBp,2/3);
  assert.deepEqual(s.offsets.map(x=>x.days),[2,0,1,0,0]);
  assert.equal(s.offsets[0].deltaBp,-.5);
  assert.equal(s.positiveWithoutBeatingPeer,3);
});
test('42.b all registered computable rows reconcile to the archived daily ledger',()=>{
  const {report,raw}=run();
  assert.equal(report.archive,summary.archiveSha);
  assert.deepEqual(report,JSON.parse(fs.readFileSync(path.join(evidence,'matched.json'))));
  assert.equal(sha(gunzipSync(fs.readFileSync(path.join(evidence,'matches.json.gz')))),sha(raw));
  assert.equal(report.summary.length,13);
  for(const s of report.summary) {
    assert.equal(s.offsets.reduce((n,x)=>n+x.days,0),s.days);
    assert.ok(s.paired<=s.hits&&s.positiveHits<=s.paired&&s.positiveWithoutBeatingPeer<=s.positiveHits);
    for(const r of s.cost)assert.ok(Math.abs(r.hitBp-r.controlBp-r.deltaBp)<1e-8);
  }
  assert.ok(!report.independentHoldout&&!report.canTrade&&!report.canTrain);
});
