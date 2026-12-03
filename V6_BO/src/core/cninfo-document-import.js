'use strict';
const fs = require('node:fs');
const crypto = require('node:crypto');
const journal = require('./news-evidence-journal');
const {documentKey, negativeMetadata, revoked} = require('../strategy/issuer-event-linkage');

const source = 'cninfo-operator-pdf';
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const hash = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
const compact = s => s.replace(/[\s\u200b\ufeff]/g, '');
function localFile(file, limit) {
  const fd = fs.openSync(journal.safePath(file), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size < 2 || stat.size > limit) throw Error('DOCUMENT_INPUT_SIZE_OR_TYPE');
    const bytes = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      const n = fs.readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (!n) throw Error('DOCUMENT_INPUT_CHANGED');
      offset += n;
    }
    const after = fs.fstatSync(fd);
    if (stat.size !== after.size || stat.ctimeMs !== after.ctimeMs) throw Error('DOCUMENT_INPUT_CHANGED');
    return bytes;
  } finally { fs.closeSync(fd); }
}
function extract(pdf, receipt) {
  // E3 owns the offline parser and its sandbox. Its absence does not prevent
  // the ordinary journal, archive readers or other sources from starting.
  let parser;
  try { parser = require('./fayo-e3-pdf-pages').parsePdfDocument; }
  catch { throw Error('PDF_PARSER_UNAVAILABLE_OR_REJECTED'); }
  const result = parser(pdf, receipt);
  if (result.status !== 'text-extracted-review' || result.limited !== false || result.parserWarnings !== false ||
      !result.pages?.length || result.pages.some((p,i) => p.pageNumber !== i + 1 || p.status !== 'extracted-text-unverified'))
    throw Error('PDF_PARSER_UNAVAILABLE_OR_REJECTED');
  return result.pages.map(p => p.text + '\f').join('');
}
function checkPermission(receipt, persist) {
  const scope = receipt?.permissionScope;
  if (!receipt || !['inspect-once', 'private-research-archive'].includes(scope) || persist && scope !== 'private-research-archive' ||
      typeof receipt.permissionRef !== 'string' || !/^[a-zA-Z0-9._-]{1,100}$/.test(receipt.permissionRef))
    throw Error('DOCUMENT_PERMISSION_REQUIRED');
}
function documentInput(receipt, directoryBytes, pdf, {now, extractText = extract}) {
  const {code, announcementId: id, url} = receipt;
  if (typeof code !== 'string' || !/^\d{6}$/.test(code) || typeof id !== 'string' || !/^\d{1,32}$/.test(id) ||
      !documentKey(url, now) || !url.toLowerCase().endsWith('/' + id + '.pdf') ||
      !hash(receipt.catalogueSha256) || sha(directoryBytes) !== receipt.catalogueSha256 ||
      !hash(receipt.pdfSha256) || sha(pdf) !== receipt.pdfSha256 || pdf.subarray(0, 5).toString('ascii') !== '%PDF-')
    throw Error('DOCUMENT_ID_OR_RECEIPT_MISMATCH');
  const catalogue = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(directoryBytes));
  const unusable = item => revoked(item) || negativeMetadata(item) || item.conflict === true || item.sourceConflict === true ||
    ['revokedAt','retractedAt','withdrawnAt','supersededAt'].some(key => item[key] != null);
  if (!Array.isArray(catalogue?.announcements) || catalogue.announcements.length > 100 || unusable(catalogue))
    throw Error('DOCUMENT_CATALOGUE_UNAVAILABLE');
  // Match every occurrence of the event ID so a conflicting catalogue peer
  // cannot be hidden by the order of the response.
  const rows = catalogue.announcements.filter(r => r?.announcementId === id);
  const row = rows[0];
  if (!row || rows.some(r => r.secCode !== code || typeof r.announcementTitle !== 'string' ||
      r.announcementTitle !== row.announcementTitle || r.announcementTime !== row.announcementTime || r.secName !== row.secName ||
      r.adjunctType?.toUpperCase() !== 'PDF' || 'https://static.cninfo.com.cn/' + r.adjunctUrl !== url ||
      unusable(r) ||
      !Number.isSafeInteger(r.announcementTime) || r.announcementTime < 946684800000 || r.announcementTime > now))
    throw Error('DOCUMENT_CATALOGUE_CONFLICT');
  const title = row.announcementTitle.replace(/<[^>]*>/g, '').trim();
  if (!title || title.length > 1000) throw Error('DOCUMENT_TITLE_INVALID');
  const body = extractText(pdf, {sourceUrl:url,rawSha256:receipt.pdfSha256,receivedAt:now,knownAt:now,asOf:now}).replace(/\r\n/g, '\n');
  const pages = body.split('\f');
  if (!pages.at(-1)?.trim()) pages.pop();
  if (!pages.length || pages.length > 300 || pages.some(p => !compact(p)) || !compact(body) || body.length > 50000)
    throw Error('PDF_TEXT_INCOMPLETE_OR_OVER_LIMIT');
  const header = compact(pages[0].slice(0, 2400));
  const symbols = [...header.matchAll(/(?:证券代码|股票代码)[:：](\d{6})(?!\d)/g)].map(m => m[1]);
  const shortName = typeof row.secName === 'string' ? compact(row.secName) : '';
  const subject = compact(title).replace(/^.*?[:：]/, '');
  const documentTitle = shortName && subject.startsWith(shortName) ? subject.slice(shortName.length) : subject;
  if (!symbols.length || symbols.some(s => s !== code) || documentTitle.length < 4 ||
      !header.includes(documentTitle) || compact(body).length <= compact(title).length + 32)
    throw Error('PDF_SECURITY_TITLE_OR_BODY_MISMATCH');
  // Page separators are archival data. A text layer cannot attest that all
  // visual cells, diagrams and scanned regions were faithfully transcribed.
  const chinaTime = row.announcementTime + 8 * 3600000;
  const publicationDate = new Date(chinaTime).toISOString().slice(0,10);
  const publishedAt = chinaTime % 86400000 === 0 ? null : row.announcementTime;
  const attachment = {catalogueSha256: receipt.catalogueSha256, permissionRef: receipt.permissionRef, pages: pages.length, publicationDate};
  return {schemaVersion: 1, source, eventId: id, sourceRevisionId: receipt.pdfSha256, kind: 'original', supersedes: null,
    url, title, body, bodyScope: 'pdf-text-layer', attachment, securities: [code], publishedAt,
    receivedAt: now, revisedAt: null};
}
function runDocumentCommand(mode, files, {root = journal.ROOT, clock = Date.now, extractText} = {}) {
  if (['inspect-cninfo-components', 'import-cninfo-components'].includes(mode))
    return runComponentCommand(mode, files, {root, clock, extractText});
  if (!['inspect-cninfo', 'import-cninfo'].includes(mode) || files.length !== 3) throw Error('EXPECTED_RECEIPT_CATALOGUE_PDF');
  const receipt = JSON.parse(localFile(files[0], 4096));
  const persist = mode === 'import-cninfo';
  checkPermission(receipt, persist);
  const catalogue = localFile(files[1], 2 * 1024 * 1024), pdf = localFile(files[2], 8 * 1024 * 1024);
  const now = clock();
  const input = documentInput(receipt, catalogue, pdf, {now, extractText});
  const numericCell = /^[-−(]?[\d,]+(?:\.\d+)?%?\)?$/;
  const numericColumnLines = input.body.split(/\r?\n/).filter(line =>
    line.trim().split(/\s{2,}/).filter(cell => numericCell.test(cell)).length >= 2).length;
  const result = {source, announcementId: input.eventId, symbol: input.securities[0], url: input.url,
    pdfSha256: input.sourceRevisionId, extractedTextSha256: sha(input.body), characters: input.body.length,
    pages: input.attachment.pages, numericColumnLines, tableValuesVerified: false,
    financialReview: require('./fayo-e3-financial-table').reviewArchivedFinancialReport(input,{knownAt:now,asOf:now}),
    publicationDate: input.attachment.publicationDate, publishedAt: input.publishedAt,
    publicationPrecision: input.publishedAt===null?'date-only-or-midnight':'provider-instant-unverified', bodyScope: input.bodyScope, ...journal.FLAGS};
  if (!persist) return {...result, archived: false};
  const recordedAt = clock();
  if (recordedAt < now) throw Error('DOCUMENT_CLOCK_ROLLBACK');
  const chain = journal.readJournal(root, {now: recordedAt}).filter(e => e.evidence.source === source && e.evidence.eventId === input.eventId);
  const last = chain.at(-1);
  if (last && (last.evidence.kind === 'retracted' || last.evidence.url !== input.url ||
      last.evidence.securities[0] !== result.symbol || last.evidence.publishedAt !== input.publishedAt ||
      last.evidence.attachment?.publicationDate !== input.attachment.publicationDate))
    throw Error('DOCUMENT_IDENTITY_CHANGED_OR_RETRACTED');
  const prior = chain.find(e => e.evidence.sourceRevisionId === input.sourceRevisionId);
  if (prior) {
    if (prior !== last || prior.evidence.bodyHash !== result.extractedTextSha256 || prior.evidence.title !== input.title)
      throw Error('DOCUMENT_SUPERSEDED_OR_EXTRACTION_CONFLICT');
    // Recheck the same head under the existing append lock. A withdrawal
    // after the initial read must not be acknowledged as a current import.
    const {bodyHash, uncertainty, ...original} = prior.evidence;
    const saved = journal.appendBatch(root, [original], {now: recordedAt, requireCurrent: true}).results[0];
    return {...result, archived: true, reused: saved.reused, eventHash: saved.eventHash};
  }
  // A replacement at the same URL has no supplier revision clock. Preserve
  // both versions and leave the new interpretation subject to human review.
  if (last) { input.kind = 'revised'; input.supersedes = last.eventHash;
    result.financialReview={status:'revision-needs-review',...journal.FLAGS}; }
  const saved = journal.appendBatch(root, [input], {now: recordedAt, requireCurrent: true}).results[0];
  return {...result, archived: true, reused: saved.reused, eventHash: saved.eventHash};
}
// Opt-in acquisition ledger. The legacy three-file path above, its primary
// evidence and its four attachment fields remain byte-for-byte unchanged.
function runComponentCommand(mode, files, {root, clock, extractText}) {
  const path = require('node:path');
  const contract = require('./cninfo-document-components');
  const {readBoundedEvidenceBytes} = require('./bounded-evidence-json');
  if (files.length !== 3) throw Error('EXPECTED_RECEIPT_CATALOGUE_PDF');
  const directory = path.dirname(journal.safePath(files[0]));
  if (files.some(file => path.dirname(journal.safePath(file)) !== directory) || (fs.statSync(directory).mode & 0o077) !== 0)
    throw Error('PRIVATE_SAME_DIRECTORY_REQUIRED');
  const read = (file, maxBytes) => {
    const result = readBoundedEvidenceBytes(file, {maxBytes, minBytes:2, rejectPublic:true, localOnly:true});
    if ((result.stat.mode & 0o077n) !== 0n) throw Error('PRIVATE_COMPONENT_FILE_REQUIRED');
    return result.raw;
  };
  const receipt = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(read(files[0], 32768)));
  const persist = mode === 'import-cninfo-components';
  checkPermission(receipt, persist);
  const expectedKeys = ['code','announcementId','url','catalogueSha256','pdfSha256','permissionScope','permissionRef','components'];
  if (Object.keys(receipt).some(key => !expectedKeys.includes(key)) || !receipt.components ||
      Object.keys(receipt.components).sort().join(',') !== 'entries,schemaVersion' || receipt.components.schemaVersion !== 1 ||
      !Array.isArray(receipt.components.entries) || receipt.components.entries.length > contract.MAX_COMPONENTS)
    throw Error('INVALID_COMPONENT_MANIFEST');
  const catalogue = read(files[1], 2*1024*1024), pdf = read(files[2], 8*1024*1024), now = clock();
  const input = documentInput(receipt, catalogue, pdf, {now, extractText});
  const rows = JSON.parse(catalogue).announcements;
  let totalBytes = pdf.length, lastObservedAt = now;
  const components = receipt.components.entries.map(item => {
    const entryKeys = ['componentId','role','announcementId','url','file','sha256','permissionScope','permissionRef'];
    if (!item || Object.keys(item).sort().join(',') !== entryKeys.sort().join(',') ||
        item.file !== null && (typeof item.file !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(item.file)) ||
        item.sha256 !== null && !hash(item.sha256)) throw Error('INVALID_COMPONENT_MANIFEST_ENTRY');
    checkPermission(item, persist);
    const peers = rows.filter(row => row?.announcementId === item.announcementId), first = peers[0];
    if (!first || peers.some(row => row.secCode !== receipt.code || row.adjunctType?.toUpperCase() !== 'PDF' ||
        'https://static.cninfo.com.cn/' + row.adjunctUrl !== item.url || row.announcementTitle !== first.announcementTitle ||
        row.announcementTime !== first.announcementTime || row.secName !== first.secName || revoked(row) || negativeMetadata(row) ||
        row.conflict === true || row.sourceConflict === true || ['revokedAt','retractedAt','withdrawnAt','supersededAt'].some(key => row[key] != null) ||
        !Number.isSafeInteger(row.announcementTime) || row.announcementTime < 946684800000 || row.announcementTime > now))
      throw Error('COMPONENT_CATALOGUE_IDENTITY_CONFLICT');
    const result = {componentId:item.componentId,role:item.role,announcementId:item.announcementId,url:item.url,
      permissionRef:item.permissionRef,expectedSha256:item.sha256,status:'missing',reason:item.file === null?'local-file-not-provided':'local-file-not-found',
      sha256:null,bytes:null,contentType:null,typeValidation:null,observedAt:now};
    if (item.file !== null) {
      let exists = true;
      const filename = path.join(directory, item.file);
      // Only an initially absent leaf is "missing". Disappearance during an
      // opened descriptor/ancestry check is an unsafe changed read, not absence.
      try { fs.lstatSync(filename); } catch (error) { if (error.code !== 'ENOENT') throw error; exists = false; }
      const bytes = exists ? read(filename, contract.MAX_COMPONENT_BYTES) : null;
      if (bytes) {
        totalBytes += bytes.length;
        if (totalBytes > contract.MAX_TOTAL_BYTES) throw Error('COMPONENT_TOTAL_BYTE_BUDGET');
        if (!hash(item.sha256) || sha(bytes) !== item.sha256 || bytes.subarray(0,5).toString('ascii') !== '%PDF-')
          throw Error('COMPONENT_HASH_OR_CONTENT_TYPE_MISMATCH');
        const parseStartedAt = clock();
        if (!Number.isSafeInteger(parseStartedAt) || parseStartedAt < lastObservedAt) throw Error('DOCUMENT_CLOCK_ROLLBACK');
        const parsed = require('./fayo-e3-pdf-pages').parsePdfDocument(bytes,
          {sourceUrl:item.url,rawSha256:item.sha256,receivedAt:parseStartedAt,knownAt:parseStartedAt,asOf:parseStartedAt});
        if (!['text-extracted-review','text-unavailable'].includes(parsed.status) || parsed.limited !== false ||
            parsed.parserWarnings !== false || !parsed.pages?.length)
          throw Error('COMPONENT_PDF_CONTAINER_UNVERIFIED');
        const observedAt = clock();
        if (!Number.isSafeInteger(observedAt) || observedAt < parseStartedAt) throw Error('DOCUMENT_CLOCK_ROLLBACK');
        Object.assign(result,{status:'obtained',reason:null,sha256:sha(bytes),bytes:bytes.length,
          contentType:'application/pdf',typeValidation:'sandboxed-pdf-container',observedAt});
        lastObservedAt = observedAt;
      }
    }
    if (result.status === 'missing') {
      const absentAt = clock();
      if (!Number.isSafeInteger(absentAt) || absentAt < lastObservedAt) throw Error('DOCUMENT_CLOCK_ROLLBACK');
      result.observedAt = lastObservedAt = absentAt;
    }
    return result;
  });
  const observedAt = clock();
  if (!Number.isSafeInteger(observedAt) || observedAt < lastObservedAt) throw Error('DOCUMENT_CLOCK_ROLLBACK');
  const body = {protocol:contract.PROTOCOL,primary:{source,eventId:input.eventId,pdfSha256:input.sourceRevisionId,
    bodySha256:sha(input.body),catalogueSha256:receipt.catalogueSha256,symbol:receipt.code,url:input.url},
    observedAt,manifestHash:null,components};
  body.manifestHash = contract.fingerprint(contract.stableObservation(body));
  contract.validateBody(body);
  const auxiliary = {schemaVersion:1,source:contract.SOURCE,eventId:input.eventId,sourceRevisionId:body.manifestHash,kind:'original',supersedes:null,
    url:input.url,title:'公告声明附件取得记录',body:JSON.stringify(body),bodyScope:'declared-body',securities:[],publishedAt:null,receivedAt:observedAt,revisedAt:null};
  const primaryResult = {source,announcementId:input.eventId,symbol:receipt.code,url:input.url,pdfSha256:input.sourceRevisionId,
    extractedTextSha256:sha(input.body),pages:input.attachment.pages,bodyScope:input.bodyScope,...journal.FLAGS};
  const projected = parent => contract.projectDocumentComponents(parent,[{evidence:journal.normalize(auxiliary,{now:observedAt}),recordedAt:observedAt,eventHash:null}],{asOf:observedAt});
  if (!persist) return {...primaryResult,archived:false,documentComponents:projected({current:true,evidence:journal.normalize(input,{now:observedAt})})};
  const recordedAt = clock();
  if (!Number.isSafeInteger(recordedAt) || recordedAt < observedAt) throw Error('DOCUMENT_CLOCK_ROLLBACK');
  const events = journal.readJournal(root,{now:recordedAt});
  const primaryChain = events.filter(event => event.evidence.source === source && event.evidence.eventId === input.eventId);
  const last = primaryChain.at(-1), prior = primaryChain.find(event => event.evidence.sourceRevisionId === input.sourceRevisionId);
  if (last && (last.evidence.kind === 'retracted' || last.evidence.url !== input.url || last.evidence.securities[0] !== receipt.code ||
      last.evidence.publishedAt !== input.publishedAt || last.evidence.attachment?.publicationDate !== input.attachment.publicationDate))
    throw Error('DOCUMENT_IDENTITY_CHANGED_OR_RETRACTED');
  let primaryInput = input;
  if (prior) {
    if (prior !== last || prior.evidence.bodyHash !== sha(input.body) || prior.evidence.title !== input.title)
      throw Error('DOCUMENT_SUPERSEDED_OR_EXTRACTION_CONFLICT');
    const {bodyHash,uncertainty,...original} = prior.evidence; primaryInput = original;
  } else if (last) { input.kind = 'revised'; input.supersedes = last.eventHash; }
  const auxiliaryChain = events.filter(event => event.evidence.source === contract.SOURCE && event.evidence.eventId === input.eventId);
  const latestAuxiliary = auxiliaryChain.at(-1), same = auxiliaryChain.find(event => event.evidence.sourceRevisionId === auxiliary.sourceRevisionId);
  let auxiliaryInput = auxiliary;
  if (same) {
    if (same !== latestAuxiliary) throw Error('COMPONENT_OBSERVATION_SUPERSEDED');
    const {bodyHash,uncertainty,...original} = same.evidence; auxiliaryInput = original;
  } else if (latestAuxiliary) { auxiliary.kind = 'revised'; auxiliary.supersedes = latestAuxiliary.eventHash; }
  const saved = journal.appendBatch(root,[primaryInput,auxiliaryInput],{now:recordedAt,requireCurrent:true}).results;
  const visible = journal.queryAt(root,{symbol:receipt.code,asOf:recordedAt,now:recordedAt}).rows.find(row => row.eventHash === saved[0].eventHash);
  return {...primaryResult,archived:true,reused:saved[0].reused,eventHash:saved[0].eventHash,
    componentEventHash:saved[1].eventHash,componentsReused:saved[1].reused,documentComponents:visible?.documentComponents};
}
module.exports = {runDocumentCommand};
