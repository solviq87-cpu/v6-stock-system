'use strict';
const {test,after} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {gunzipSync} = require('node:zlib');
const {join} = require('node:path');
const {stage,loadWb122,sha,evidence} = require('./candidate.cjs');
const {engines,run,formation,price,checkArchive} = require('./replay.cjs');
const original = require('../../../V6_BO/src/strategy/research36');
const {compileObservation} = require('../../../V6_BO/src/strategy/research36-observation');
const {diagnosticImplementationManifest} = require('../../../V6_BO/src/core/evolution-diagnostic-version');
const copy = stage();
after(copy.cleanup);
const candidate = copy.load('strategy/research36');
const engine = engines(copy.load);
const archive = loadWb122();

test('31.b isolated patch changes exactly two source digests and no diagnostic dependency paths',() => {
  const before = diagnosticImplementationManifest();
  const after = copy.load('core/evolution-diagnostic-version').diagnosticImplementationManifest();
  assert.deepEqual(before.files.map(x=>x.path),after.files.map(x=>x.path));
  const changed = before.files.filter((x,i)=>x.sha256!==after.files[i].sha256).map(x=>x.path);
  assert.deepEqual(changed,['src/strategy/research36-observation.js','src/strategy/research36.js']);
  console.log({before:before.fingerprint,after:after.fingerprint,count:before.files.length,changed});
  assert.deepEqual(candidate.settings(),original.settings());
});

// The following fixtures deliberately supply synthetic receipt times to
// exercise the API contract. The historical replay supplies no such clocks.
function fixture(code,day) {
  const i = archive.tradeDates.indexOf(day);
  const bars = archive.stocks.find(s=>s.symbol===code).bars.slice(i-60,i+1).map(b => {
    const end = Date.parse(b.observedAt), receipt = end+900000;
    return {...b,source:'sina',observedAt:end,knownAt:receipt,availableAt:receipt,recordedAt:receipt,final:true};
  });
  return {stock:{code,bars},asOf:bars.at(-1).recordedAt};
}
for (const [id,field,code,day] of [
  ['bollinger','bandWidthRatio','600006','2026-07-28'],
  ['restart','priorBreakoutRetestHeld','000586','2026-09-09']
]) test('31.b '+id+' daily path reuses observation formula without loosening the receipt gate',() => {
  const input = fixture(code,day);
  const select = (module,arg) => module.evaluateResearch36(arg).evaluations.find(r=>r.id===id);
  const before = select(original,input);
  assert.equal(before.status,'insufficient_data');
  assert.deepEqual(before.missing.map(r=>r.field),[field]);
  const actual = select(candidate,input);
  assert.equal(actual.status,'research_candidate');
  assert.equal(actual.canTrade,false);
  const {bars} = input.stock;
  const obs = {stock:{symbol:code,bars,observedAt:input.asOf,source:'sina',provider:'sina',priceBasis:'unadjusted'},
    asOf:input.asOf, observation:{observationHash:'f'.repeat(64)}};
  const prior = compileObservation(obs,{tradingDates:bars.map(b=>b.date),publicHistory:true});
  assert.equal(prior.input.stock.features[field].value,candidate.technicalFeatures(input.stock,input.asOf)[field].value);
  assert.deepEqual(prior.result.evaluations.find(r=>r.id===id).checks.map(c=>c.pass),actual.checks.map(c=>c.pass));
  for (const change of [{recordedAt:input.asOf+1},{retracted:true},{symbol:'888888'},{final:false}]) {
    const late = structuredClone(input);
    Object.assign(late.stock.bars.at(-1),change);
    assert.equal(select(candidate,late).status,'insufficient_data');
  }
  const override = structuredClone(input);
  override.stock.features = {[field]:null};
  assert.equal(select(candidate,override).status,'insufficient_data');
  const older = fixture(code,day);
  older.stock.bars.pop();
  older.asOf = older.stock.bars.at(-1).recordedAt;
  assert.deepEqual(candidate.technicalFeatures(older.stock,older.asOf),
    candidate.technicalFeatures(input.stock,older.asOf));
});
test('31.b zero prior width and short retest history are unknown, a valid false remains false',() => {
  const values = n => candidate.dailyPatterns(Array.from({length:n},()=>({high:11,low:9,close:10})));
  assert.deepEqual(values(35),{});
  assert.deepEqual(values(36),{priorBreakoutRetestHeld:false});
});
test('31.a/31.b no archive clocks inferred, candidate signal prefixes cannot see future prices or scores',() => {
  const s = archive.stocks[0], i=archive.splitDay+62;
  assert.deepEqual(candidate.technicalFeatures({code:s.symbol,bars:s.bars.slice(i-60,i+1)},Date.parse(s.bars[i].knownAt)),{});
  const changed = structuredClone(archive);
  for (const stock of changed.stocks) {
    stock.roeQualityScore = 90;
    for (const row of stock.bars.slice(i+1)) row.close=999;
  }
  assert.deepEqual(formation(changed,i,engine),formation(archive,i,engine));
});
test('51.a/b archive refuses duplicate securities, date shifts and mixed basis',() => {
  for (const edit of [a=>a.stocks.push(a.stocks[0]),a=>a.stocks[0].bars.pop(),
    a=>a.stocks[0].bars.at(-1).priceBasis='qfq',a=>a.tradeDates.splice(-7,1)]) {
    const changed = structuredClone(archive);
    edit(changed);
    assert.throws(()=>checkArchive(changed));
  }
});
test('51.d raw path checks T+1 open, T+5 close, actual fee math, locked prices and missing exits',() => {
  const i = archive.tradeDates.indexOf('2026-07-28');
  const stock = archive.stocks.find(s=>s.symbol==='600006'), b=stock.bars;
  const row = price(stock,i);
  assert.equal(row.entry,b[i+1].date);
  assert.equal(row.exit,b[i+5].date);
  assert.equal(row.buy,Math.round(row.quantity*b[i+1].open*100)/100);
  assert.equal(row.sell,Math.round(row.quantity*b[i+5].close*100)/100);
  assert.ok(Math.abs(row.netBp[0] - (row.sell-row.buy-row.buyCost-row.sellCost)/10) < 1e-8);
  assert.ok(Math.abs(row.netBp[3] - row.netBp[0] + 50*(row.sell+row.buy)/100000)<1e-8);
  const locked = structuredClone(stock);
  locked.bars[i+1].open = b[i].close*2;
  assert.equal(price(locked,i).reason,'entry-upper-limit');
  locked.bars[i+1].open = b[i+1].open;
  locked.bars[i+5].close = 0.01;
  assert.equal(price(locked,i).reason,'exit-lower-limit');
  locked.bars[i+5].suspended=true;
  assert.equal(price(locked,i).reason,'unavailable');
  assert.equal(price(stock,b.length-5).reason,'immature');
});
test('27.a/21.b/51.a-d/STR05 regenerate every archived decision, label and comparison',() => {
  const {days,summary} = run(archive,engine);
  const stored = JSON.parse(readFileSync(join(evidence,'summary.json')));
  const bytes = gunzipSync(readFileSync(join(evidence,'daily.json.gz')));
  const rounded = data => JSON.parse(JSON.stringify(data,(k,v)=>typeof v==='number'?Number(v.toFixed(8)):v));
  assert.equal(sha(bytes),stored.dailySha);
  assert.deepEqual(rounded(days),JSON.parse(bytes));
  assert.deepEqual({...rounded(summary),dailySha:sha(bytes)},stored);
  assert.equal(summary.declared,54);
  assert.equal(summary.matrix.filter(r=>r.scope==='declared' && r.status==='formula-only').length,13);
  assert.equal(summary.allRulesHitDays,0);
  assert.equal(summary.ranking,null);
  assert.equal(summary.pitVerified,false);
  const flat = days.flatMap(d=>d.rows);
  assert.equal(flat.length,2616);
  assert.equal(flat.filter(r=>r.netBp).length,1216);
  assert.equal(flat.filter(r=>r.excluded).length+summary.eligible,flat.length);
  assert.equal(new Set(days.flatMap(d=>d.rows.map(r=>r.symbol+'/'+d.date))).size,flat.length);
  for (const r of flat) {
    assert.ok(r.status.startsWith('????????'));
    if (!r.netBp) continue;
    assert.equal(r.families.length,new Set(r.families).size);
    assert.ok(r.netBp.slice(1).every((v,j)=>v<r.netBp[j]));
  }
  for (const r of summary.matrix.filter(x=>x.status==='formula-only')) {
    assert.equal(r.pass+r.fail+r.unknown,flat.length);
    assert.equal(r.priced+Object.values(r.unpriced).reduce((v,n)=>v+n,0),r.pass);
    assert.equal(r.commonDays,summary.commonDays);
    for (const dimension of [r.byEnvironment,r.byStyle])
      assert.equal(Object.values(dimension).reduce((v,x)=>v+x.priced,0),r.priced);
  }
});
