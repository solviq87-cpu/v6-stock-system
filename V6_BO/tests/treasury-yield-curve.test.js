'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {collect,project} = require('../src/core/treasury-yield-curve');
const {readBackgroundAsOf,readBackgroundOverview} = require('../src/core/market-data-evidence');
const provider = 'us-treasury-yield-curve', scope = {year:2025};
const header = 'Date,"3 Mo","2 Yr","10 Yr"\n';
const now = Date.parse('2025-12-31T22:00:00Z');
test('Treasury series handles missing, zero, inverted slope and future local dates', () => {
  const projectRows = text => project(Buffer.from(header + text), scope, now).rows;
  const rows = projectRows('12/30/2025,2,3,0\n12/29/2025,0,,1');
  assert.deepEqual(rows.map(r => [r.date,r.twoYearPct,r.spread10y2yBps]), [
    ['2025-12-29',null,null],['2025-12-30',3,-300]]);
  for (const invalid of ['12/31/2024,2,3,4','02/30/2025,1,2,3','12/30/2025,2,3,?',
    '12/30/2025,2,3,4\n12/30/2025,2,3,5','12/30/2025,2,3,N/A']) assert.throws(() => projectRows(invalid));
  assert.throws(() => project(Buffer.from(header + '12/31/2025,2,3,4'),scope,Date.parse('2025-12-31T01:00:00Z')));
  assert.throws(() => project(Buffer.from(header.replace('10 Yr','10 Yr REAL') + '12/31/2025,2,3,4'),scope,now));
});
test('Treasury official collector reaches the shared overview with original bytes and as-of versioning', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'fayo-treasury-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const capture = async (value,clock) => collect({year:2025,archiveRoot:root,clock:()=>clock,
    fetchImpl:async (url,options) => {
      assert.equal(new URL(url).host,'home.treasury.gov');
      assert.equal(options.redirect,'error');
      return new Response(header + '12/30/2025,1,2,'+value,{headers:{'content-type':'text/csv'}});
    }});
  const a = await capture(3,now);
  const read = decisionAt => readBackgroundAsOf({root,scope,provider,decisionAt});
  assert.equal(read(a.archiveReceipt.availableAt-1).status,'unavailable-at-decision');
  const b = await capture(4,now+1);
  assert.equal(b.archiveReceipt.version,2);
  // Millisecond ties, if present, are visible at the shared clock cutoff.
  if (b.archiveReceipt.availableAt>a.archiveReceipt.availableAt) assert.equal(read(a.archiveReceipt.availableAt).data.rows[0].value,3);
  const overview = readBackgroundOverview({root});
  assert.equal(overview.rows[0].records[0].spread10y2yBps,200);
  assert.equal(overview.rows[0].sourceTimePrecision,'observation-date');
  assert.equal(overview.rows[0].sourcePublishedAt,null);
  assert.equal(read(b.archiveReceipt.availableAt).canTrade,false);
});
test('partial data, access restriction and oversized responses do not create a receipt', async () => {
  for (const res of [new Response('x',{status:403}),new Response('x',{status:206}),
    new Response('x',{headers:{'content-type':'text/csv','content-range':'bytes 0-1/20'}}),
    new Response('x',{headers:{'content-type':'text/csv','content-length':'9999999'}})]) {
    await assert.rejects(collect({year:2025,clock:()=>now,fetchImpl:async()=>res}));
  }
});
