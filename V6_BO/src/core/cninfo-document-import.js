'use strict';
const fs = require('node:fs');
const crypto = require('node:crypto');
const journal = require('./news-evidence-journal');
const {documentKey, negativeMetadata, revoked} = require('../strategy/issuer-event-linkage');

const source = 'cninfo-operator-pdf';
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const hash = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
const compact = s => s.replace(/[\s\u200b\ufeff]/g, '');
function localFile(file, limit, {privateOnly=false}={}) {
  const fd = fs.openSync(journal.safePath(file), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size < 2 || stat.size > limit || privateOnly&&(stat.nlink!==1||(stat.mode&0o077)!==0)) throw Error('DOCUMENT_INPUT_SIZE_OR_TYPE');
    const bytes = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      const n = fs.readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (!n) throw Error('DOCUMENT_INPUT_CHANGED');
      offset += n;
    }
    const after = fs.fstatSync(fd);
    if (stat.size !== after.size || stat.ctimeMs !== after.ctimeMs || privateOnly&&(stat.mtimeMs!==after.mtimeMs||stat.nlink!==after.nlink||stat.mode!==after.mode)) throw Error('DOCUMENT_INPUT_CHANGED');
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
// Narrow, page-local extraction. Exact literal clues are never verified
// financial amounts, report periods, audit conclusions or issuer statements.
function extractLocalPageClues(page){
 if(!page||!Number.isSafeInteger(page.pageNumber)||page.pageNumber<1||page.pageNumber>100||
  typeof page.text!=='string'||page.text.length>2*1024*1024||sha(page.text)!==page.textHash)
  throw Error('LOCAL_PDF_PAGE_RECEIPT_INVALID');
 const result={fields:[],tableRows:[],riskLines:[],limited:false,verified:false};
 const cap=64,location=(start,end)=>({page:page.pageNumber,pageTextHash:page.textHash,
  offsetEncoding:'utf16-code-unit',start,end,excerpt:page.text.slice(start,end)});
 const add=(key,row)=>{if(result[key].length>=cap){result.limited=true;return;}result[key].push(row);};
 const labels=/^(报告期|报告期间|披露日期|公告日期|证券代码|股票代码|币种|单位|审计意见|审计报告意见类型)\s*[:：]\s*(\S.*?)\s*$/;
 const risk=/(审计意见|持续经营重大不确定性|保留意见|否定意见|无法表示意见|监管问询|诉讼|减持|质押|退市风险|商誉减值|资产减值)/;
 const financial=/^(?:营业收入|净利润|扣除非经常性损益后的净利润|归属于(?:母公司所有者|上市公司股东)的净利润|经营活动产生的现金流量净额|资产总计|负债合计|应收账款|存货|商誉|有息负债|货币资金|自由现金流)$/;
 const number=/^(?:[-−－]?(?:\d{1,15}|\d{1,3}(?:,\d{3}){1,4})(?:\.\d{1,8})?%?|[（(][\d,.]+[）)]|—|--|-|未披露|不适用)$/;
 let offset=0;
 for(const raw of page.text.split('\n')){
  const line=raw.trim(),start=offset+raw.indexOf(line);
  offset+=raw.length+1;
  if(!line)continue;
  if(line.length>512){result.limited=true;continue;}
  const match=labels.exec(line);
  if(match){
   const valueStart=start+line.lastIndexOf(match[2]);
   add('fields',{label:match[1],value:location(valueStart,valueStart+match[2].length),line:location(start,start+line.length),status:'literal-unverified'});
  }
  if(risk.test(line))add('riskLines',{line:location(start,start+line.length),status:'context-review-required',riskConfirmed:false});
  const cells=line.split(/(?: {2,}|\t+)/).map(x=>x.trim()).filter(Boolean);
  if(cells.length<2||cells.length>8||!financial.test(cells[0])||!cells.slice(1).every(v=>number.test(v)))continue;
  let cursor=0;
  const bound=cells.map(value=>{const at=line.indexOf(value,cursor);cursor=at+value.length;return location(start+at,start+cursor);});
  add('tableRows',{label:bound[0],cells:bound.slice(1),reportedUnit:null,reportPeriod:null,status:'unbound-columns-review-required',valuesVerified:false});
 }
 return result;
}
// Separate read-only local document command: never enters the original news
// archive, claims an issuer, executes text, or sends a network request.
function inspectLocalPdf(files,{clock=Date.now}={}){
 if(!Array.isArray(files)||files.length!==2)throw Error('EXPECTED_LOCAL_RECEIPT_PDF');
 let receipt,pdf;
 try{receipt=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(localFile(files[0],4096,{privateOnly:true})));}
 catch{throw Error('LOCAL_PDF_RECEIPT_UNREADABLE');}
 const keys=['schemaVersion','documentKind','permissionScope','permissionRef','pdfSha256'];
 if(!receipt||typeof receipt!=='object'||Array.isArray(receipt)||Object.keys(receipt).length!==keys.length||!keys.every(k=>Object.hasOwn(receipt,k))||
  receipt.schemaVersion!==1||receipt.permissionScope!=='inspect-once'||!['financial-report','research-report','announcement'].includes(receipt.documentKind)||
  typeof receipt.permissionRef!=='string'||!/^[a-zA-Z0-9._-]{1,100}$/.test(receipt.permissionRef)||!hash(receipt.pdfSha256))throw Error('LOCAL_PDF_PERMISSION_OR_RECEIPT_INVALID');
 try{pdf=localFile(files[1],2*1024*1024,{privateOnly:true});}catch{throw Error('LOCAL_PDF_INPUT_UNREADABLE');}
 const now=clock();
 const parsed=require('./fayo-e3-pdf-pages').parseLocalPdfDocument(pdf,{schemaVersion:1,documentKind:receipt.documentKind,
  permissionScope:receipt.permissionScope,permissionRef:receipt.permissionRef,rawSha256:receipt.pdfSha256,receivedAt:now,knownAt:now,asOf:now});
 return projectLocalPdfInspection(parsed);
}
// Keep empty/scanned page evidence distinct from trusted financial extraction.
function projectLocalPdfInspection(parsed){
 // Both empty and nonempty pages are evidence. Validate the same original
 // parser's ordered page identity and bytes before projecting manual-review
 // status; an empty-page claim must not erase real text or bypass its hash.
 if(!parsed||!Array.isArray(parsed.pages)||parsed.pages.length>100)throw Error('LOCAL_PDF_PAGE_RECEIPT_INVALID');
 let total=0;
 for(let i=0;i<parsed.pages.length;i++){
  const p=parsed.pages[i];
  if(!p||p.pageNumber!==i+1||typeof p.text!=='string'||sha(p.text)!==p.textHash||
   p.status!==(p.text.trim()?'extracted-text-unverified':'text-empty-or-scanned')||
   (total+=Buffer.byteLength(p.text))>2*1024*1024)throw Error('LOCAL_PDF_PAGE_RECEIPT_INVALID');
 }
 const reviewPages=parsed.pages.filter(p=>p.status==='text-empty-or-scanned').map(p=>p.pageNumber);
 const reviewReasons=[];
 if(reviewPages.length)reviewReasons.push('EMPTY_OR_SCANNED_PAGE');
 if(parsed.status!=='text-extracted-review'||!parsed.pages.some(p=>p.status==='extracted-text-unverified'))reviewReasons.push('TEXT_EXTRACTION_NOT_RELIABLE');
 if(parsed.limited===true)reviewReasons.push('PAGE_LIMIT_REACHED');
 if(parsed.parserWarnings===true)reviewReasons.push('PARSER_WARNING');
 const result={schemaVersion:1,source:parsed.source,status:parsed.status,parser:parsed.parser??'poppler-pdftotext-layout',
  manualReviewRequired:reviewReasons.length>0,manualReviewReasons:reviewReasons,ocrOrManualReviewPages:reviewPages,
  limited:parsed.limited,parserWarnings:parsed.parserWarnings,pages:[],archived:false,tableValuesVerified:false,
  completeTextExtraction:false,sourceAuthenticated:false,researchOnly:true,canTrain:false,canTrade:false,canNotify:false};
 // A wholly empty PDF still has page-boundary evidence. Do not invent OCR text.
 if(parsed.status==='text-unavailable'&&parsed.limited===false&&parsed.parserWarnings===false){
  result.pages=parsed.pages.map(p=>({...p}));
  return result;
 }
 if(parsed.status!=='text-extracted-review'||parsed.limited!==false||parsed.parserWarnings!==false)return result;
 // Literal text and original page hashes remain paired. Numeric columns are
 // only layout clues, not typed financial statements or verified figures.
 const numeric=/^[-−(]?[\d,]+(?:\.\d+)?%?\)?$/;
 result.pages=parsed.pages.map(p=>({...p,numericColumnLines:p.text.split(/\r?\n/).filter(line=>
  line.trim().split(/\s{2,}/).filter(cell=>numeric.test(cell)).length>=2).length,
  fieldEvidence:extractLocalPageClues(p)}));
 result.financialReview=require('./fayo-e3-financial-table').reviewLocalFinancialReport(parsed);
 return result;
}
module.exports = {runDocumentCommand,inspectLocalPdf,extractLocalPageClues,projectLocalPdfInspection};
