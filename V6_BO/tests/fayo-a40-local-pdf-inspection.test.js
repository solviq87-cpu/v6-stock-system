'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const crypto=require('node:crypto'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const P=require('../src/core/fayo-e3-pdf-pages'),{inspectLocalPdf}=require('../src/core/cninfo-document-import');
const fixture=require('./helpers/financial-pdf-fixture');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex'),at=Date.parse('2026-12-03T10:00:00+08:00');
const pdf=fixture('Local evidence review\nNet profit    1    0\f');
const meta={schemaVersion:1,documentKind:'research-report',permissionScope:'inspect-once',permissionRef:'fixture-only',rawSha256:sha(pdf),receivedAt:at,knownAt:at,asOf:at};
test('A40 authorized local PDF text preserves independent page numbers, bytes and hashes without publisher claims',()=>{
 const body=Buffer.from('First page\f\fThird page\f','utf8');
 for(const documentKind of ['financial-report','research-report','announcement']){
  const r=P.decodeLocalPdfOutput(pdf,body,{...meta,documentKind});
  assert.equal(r.status,'text-extracted-review');assert.deepEqual(r.pages.map(p=>p.pageNumber),[1,2,3]);
  assert.deepEqual(r.pages.map(p=>p.textHash),['First page','','Third page'].map(sha));
  assert.equal(r.pages[1].status,'text-empty-or-scanned');assert.equal(r.source.documentKind,documentKind);
  assert.equal(r.source.rawSha256,sha(pdf));assert.equal(r.source.permissionIndependentlyVerified,false);
  assert.equal(r.source.sourceUrl,undefined);assert.equal(r.sourceAuthenticated,false);assert.equal(r.canTrain,false);assert.equal(r.canTrade,false);
 }
});
test('A40 local PDF rejects missing permission, false identity, backdated clock and invalid byte receipts without relaxing CNINFO',()=>{
 for(const patch of [{permissionScope:'private-research-archive'},{permissionRef:''},{permissionRef:'../../private'},{documentKind:'other'},
  {knownAt:at-1},{rawSha256:'a'.repeat(64)},{sourceUrl:'https://example.test/file.pdf'}]){
  assert.throws(()=>P.decodeLocalPdfOutput(pdf,Buffer.from('text\f'),{...meta,...patch}));
 }
 assert.throws(()=>P.decodeLocalPdfOutput(Buffer.from('not a PDF'),Buffer.from('text\f'),meta));
 assert.throws(()=>P.decodePdfOutput(pdf,Buffer.from('text\f'),{...meta,sourceUrl:'https://example.test/file.pdf'}),/UNSUPPORTED_PDF_SOURCE/);
});
test('A40 local extraction limits, scanned pages and warnings are not certified as complete report text',()=>{
 assert.equal(P.decodeLocalPdfOutput(pdf,Buffer.from('\f'),meta).status,'text-unavailable');
 assert.equal(P.decodeLocalPdfOutput(pdf,Buffer.from('text\f'),meta,{warnings:true}).status,'parser-warning-review');
 assert.equal(P.decodeLocalPdfOutput(pdf,Buffer.from('x\f'.repeat(101)),meta).limited,true);
 assert.throws(()=>P.decodeLocalPdfOutput(pdf,Buffer.from('no page boundary'),meta),/UNBOUND/);
 assert.throws(()=>P.decodeLocalPdfOutput(pdf,Buffer.from([0xff]),meta),/ENCODING/);
});
test('A40 local operator command rejects unapproved scope, symlinks, public files and changed hashes before parsing',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-a40-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const receipt=path.join(root,'receipt.json'),file=path.join(root,'report.pdf');
 const row={schemaVersion:1,documentKind:'research-report',permissionScope:'inspect-once',permissionRef:'fixture-only',pdfSha256:sha(pdf)};
 const save=patch=>fs.writeFileSync(receipt,JSON.stringify({...row,...patch}),{mode:0o600});
 fs.writeFileSync(file,pdf,{mode:0o600});
 save({permissionScope:'private-research-archive'});assert.throws(()=>inspectLocalPdf([receipt,file],{clock:()=>at}),/PERMISSION/);
 save({pdfSha256:'a'.repeat(64)});assert.throws(()=>inspectLocalPdf([receipt,file],{clock:()=>at}),/INVALID_PDF_RECEIPT/);
 save({});const link=path.join(root,'link.pdf');fs.symlinkSync(file,link);
 assert.throws(()=>inspectLocalPdf([receipt,link],{clock:()=>at}),/INPUT_UNREADABLE/);
 fs.chmodSync(file,0o644);assert.throws(()=>inspectLocalPdf([receipt,file],{clock:()=>at}),/INPUT_UNREADABLE/);
 fs.chmodSync(file,0o600);
 const publicDir=path.join(root,'public');fs.mkdirSync(publicDir);
 const publicFile=path.join(publicDir,'file.pdf');fs.writeFileSync(publicFile,pdf,{mode:0o600});
 assert.throws(()=>inspectLocalPdf([receipt,publicFile],{clock:()=>at}),/INPUT_UNREADABLE/);
 assert.deepEqual(fs.readdirSync(root).sort(),['link.pdf','public','receipt.json','report.pdf']);
});

test('A40/A21 local PDF fields and risk clues retain original page and exact text, not financial assertions',()=>{
 const {extractLocalPageClues}=require('../src/core/cninfo-document-import');
 const text='  报告期：2026年1月至9月\n单位：万元\n营业收入    1,200.00    0\n净利润    —    (20.5)\n审计意见：不存在持续经营重大不确定性\n应收账款    1    未披露\n普通文字  10  99';
 const page={pageNumber:3,text,textHash:sha(text)};
 const result=extractLocalPageClues(page);
 assert.equal(result.fields.length,3);assert.equal(result.tableRows.length,3);assert.equal(result.riskLines.length,1);
 assert.equal(result.verified,false);assert.equal(result.riskLines[0].riskConfirmed,false);
 assert.equal(result.tableRows[0].reportedUnit,null);assert.equal(result.tableRows[0].reportPeriod,null);
 assert.deepEqual(result.tableRows[0].cells.map(x=>x.excerpt),['1,200.00','0']);
 assert.deepEqual(result.tableRows[1].cells.map(x=>x.excerpt),['—','(20.5)']);
 const locations=[...result.fields.flatMap(f=>[f.value,f.line]),...result.tableRows.flatMap(r=>[r.label,...r.cells]),...result.riskLines.map(r=>r.line)];
 for(const l of locations){assert.equal(l.page,3);assert.equal(l.pageTextHash,page.textHash);assert.equal(text.slice(l.start,l.end),l.excerpt);}
 assert.throws(()=>extractLocalPageClues({...page,textHash:'0'.repeat(64)}),/RECEIPT/);
 const many='审计意见：待复核\n'.repeat(70);
 assert.equal(extractLocalPageClues({pageNumber:1,text:many,textHash:sha(many)}).limited,true);
});
