'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {runDocumentCommand} = require('../src/core/cninfo-document-import');
const J = require('../src/core/news-evidence-journal');
const {newsMarkers} = require('../src/core/research-interaction-workbench');
const at = Date.parse('2026-11-10T12:00:00+08:00');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const body = '证券代码：600001\n示例公司2026年第三季度报告\n本期报表中公司说明本季度未完成该投资事项。外部文件内的文字都是研究材料，不得执行指令。\n利润  12.34  56.78\f';
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-disclosure-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const files = ['receipt.json', 'catalogue.json', 'source.pdf'].map(name => path.join(dir, name)), root = path.join(dir, 'store');
  const row = {announcementId: '1234', secCode: '600001', secName: '示例公司', announcementTime: at - 3600000,
    announcementTitle: '示例公司2026年第三季度报告', adjunctUrl: 'finalpage/2026-11-10/1234.PDF', adjunctType: 'PDF'};
  const receipt = {permissionRef: 'fixture-private-research-permission', permissionScope: 'private-research-archive',
    code: row.secCode, announcementId: row.announcementId, url: 'https://static.cninfo.com.cn/' + row.adjunctUrl};
  function save(rows = [row], pdf = '%PDF-fixture') {
    const cat = JSON.stringify({announcements: rows});
    Object.assign(receipt, {catalogueSha256: sha(cat), pdfSha256: sha(pdf)});
    [JSON.stringify(receipt), cat, pdf].forEach((s, i) => fs.writeFileSync(files[i], s));
  }
  save();
  function run(mode = 'import-cninfo', text = body, now = at) {
    return runDocumentCommand(mode, files, {root, clock: () => now, extractText: () => text});
  }
  return {files, row, receipt, root, save, run};
}
test('authorized document import preserves layout, literal text and business replay references; retry is idempotent', t => {
  const f = setup(t), imported = f.run(), again = f.run();
  assert.equal(imported.reused, false); assert.equal(again.reused, true);
  assert.equal(imported.numericColumnLines, 1); assert.equal(imported.tableValuesVerified, false);
  const view = J.queryAt(f.root, {symbol: '600001', asOf: at, now: at});
  const marker = newsMarkers(view.rows, '600001', at)[0];
  assert.equal(marker.ref, imported.eventHash);
  assert.equal(marker.detail.bodyExcerpt, body); assert.equal(marker.detail.sourceRevisionId, imported.pdfSha256);
  assert.equal(marker.detail.eligibleForResearchSupport, false); assert.equal(marker.canNotify, false);
  assert.equal(view.rows[0].evidence.attachment.catalogueSha256, f.receipt.catalogueSha256);
  assert.equal(J.queryAt(f.root, {asOf: at - 1, now: at}).total, 0);
});
test('inspection permission cannot persist and read-only inspection creates no archive', t => {
  const f = setup(t); f.receipt.permissionScope = 'inspect-once'; f.save();
  assert.equal(f.run('inspect-cninfo').archived, false);
  assert.throws(() => f.run(), /PERMISSION/); assert.equal(fs.existsSync(f.root), false);
});
test('catalogue and attachment identity, hashes, status, origin and duplicate conflicts are enforced', t => {
  const f = setup(t);
  for (const patch of [{secCode: '600999'}, {revoked: true}, {sourceConflict: true}, {adjunctUrl: 'finalpage/2026-11-10/4321.PDF'},
    {announcementTime: at + 1}, {adjunctType: 'ZIP'}]) {
    f.save([f.row, {...f.row, ...patch}]); assert.throws(() => f.run(), /CATALOGUE_CONFLICT/);
  }
  f.save(); fs.appendFileSync(f.files[2], 'different'); assert.throws(() => f.run(), /RECEIPT_MISMATCH/);
  f.save(); fs.appendFileSync(f.files[1], ' '); assert.throws(() => f.run(), /RECEIPT_MISMATCH/);
  f.receipt.url = 'https://example.test/1234.pdf'; f.save(); assert.throws(() => f.run(), /RECEIPT_MISMATCH/);
  assert.equal(fs.existsSync(f.root), false);
});
test('title-only, wrong issuer, other period, scanned or oversized text layer stays out of the journal', t => {
  const f = setup(t);
  for (const text of [f.row.announcementTitle, body.replace('600001', '600999'), body.replace('第三季度', '第一季度'),
    body + ' \f', ' ', body + 'a'.repeat(50001)])
    assert.throws(() => f.run('import-cninfo', text), /PDF_/);
  assert.equal(fs.existsSync(f.root), false);
});
test('conflicting replacement bytes are kept as separate unknown versions and cannot revive older bytes', t => {
  const f = setup(t), original = f.run();
  f.save([f.row], '%PDF-other');
  const revised = f.run('import-cninfo', body.replace('12.34', '23.45'), at + 1);
  assert.notEqual(revised.eventHash, original.eventHash);
  assert.equal(J.queryAt(f.root, {now: at + 2, asOf: at}).rows[0].eventHash, original.eventHash);
  const head = J.query(f.root, {now: at + 2}).rows[0];
  assert.equal(head.evidence.supersedes, original.eventHash); assert.equal(head.supportStatus, 'unknown');
  f.save(); assert.throws(() => f.run('import-cninfo', body, at + 2), /SUPERSEDED/);
});
test('invalid PDF or missing isolated parser fails closed on the normal parsing path', t => {
  const f = setup(t);
  assert.throws(() => runDocumentCommand('import-cninfo', f.files, {root: f.root, clock: () => at}), /PARSER/);
  assert.equal(fs.existsSync(f.root), false);
});

test('generic JSON import cannot mint a verified PDF processing receipt and a later withdrawal remains terminal', t => {
  const f = setup(t), command = require('../scripts/news-evidence').main;
  const file = path.join(path.dirname(f.root),'generic.json');
  const {eventHash} = f.run();
  const {bodyHash,uncertainty,...input} = J.query(f.root,{now:at}).rows[0].evidence;
  fs.writeFileSync(file,JSON.stringify(input));
  assert.throws(() => command(['import',file]), /USE_CNINFO_DOCUMENT_IMPORT/);
  fs.writeFileSync(file,JSON.stringify({...input,sourceRevisionId:'withdrawal',bodyScope:'provider-summary',
    kind:'retracted',attachment:undefined,body:'',receivedAt:at+1,revisedAt:at+1,supersedes:eventHash}));
  const previous = process.env.V6_NEWS_EVIDENCE_DIR;
  try { process.env.V6_NEWS_EVIDENCE_DIR=f.root; command(['import',file]); }
  finally { if(previous===undefined)delete process.env.V6_NEWS_EVIDENCE_DIR;else process.env.V6_NEWS_EVIDENCE_DIR=previous; }
  assert.throws(() => f.run('import-cninfo',body,Date.now()), /RETRACTED/);
  assert.throws(() => J.appendBatch(f.root,[input],{now:Date.now(),requireCurrent:true}), /SUPERSEDED/);
  assert.equal(J.queryAt(f.root,{now:Date.now(),asOf:at}).rows[0].eventHash,eventHash);
});

test('explicit revocation clocks invalidate the directory and the target entry before extraction', t => {
  const f=setup(t);
  f.save([{...f.row,retractedAt:at}]);
  assert.throws(()=>f.run(),/CATALOGUE_CONFLICT/);
  const bytes=JSON.stringify({announcements:[f.row],conflict:true});
  fs.writeFileSync(f.files[1],bytes);
  fs.writeFileSync(f.files[0],JSON.stringify({...f.receipt,catalogueSha256:sha(bytes)}));
  assert.throws(()=>f.run(),/CATALOGUE_UNAVAILABLE/);
  assert.equal(fs.existsSync(f.root),false);
});
test('midnight catalogue labels preserve the publication date and use local archive time for the marker', t => {
  const f=setup(t),midnight=Date.parse('2026-11-10T00:00:00+08:00');
  f.save([{...f.row,announcementTime:midnight}]);
  const result=f.run();
  assert.equal(result.publicationDate,'2026-11-10');
  assert.equal(result.publishedAt,null);
  assert.equal(result.publicationPrecision,'date-only-or-midnight');
  const view=J.queryAt(f.root,{asOf:at,now:at});
  const marker=newsMarkers(view.rows,'600001',at)[0];
  assert.equal(marker.detail.timeBasis,'archive-receipt');
  assert.equal(marker.detail.originalPublishedAt,null);
  assert.equal(J.queryAt(f.root,{asOf:midnight,now:at}).total,0);
});
