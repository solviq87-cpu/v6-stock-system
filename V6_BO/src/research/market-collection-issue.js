'use strict';

// Public projections contain diagnostic codes only. Provider messages may carry
// URLs, credentials, remote document contents or identifiers from the host.
const adapterIssues = new Set([
  'access-denied', 'rate-limited', 'timeout', 'network-unavailable',
  'certificate-error', 'http-error', 'source-failed', 'empty-response',
  'invalid-response', 'invalid-clock', 'no-usable-data', 'local-capacity',
  'legacy-cooldown-unattributed'
]);
function collectionIssue(error) {
  if (error instanceof SyntaxError) return 'invalid-response';
  if (error?.code === 'MARKET_RESTRICTED' && error.restrictionOrigin === 'legacy-other-unattributed') return 'legacy-cooldown-unattributed';
  const status = error?.statusCode ?? error?.status ?? error?.response?.status;
  if (status === 401 || status === 403) return 'access-denied';
  if (status === 429) return 'rate-limited';
  if (Number.isInteger(status) && status >= 400 && status <= 599) return 'http-error';
  const code = error?.cause?.code ?? error?.code;
  // curl exit codes from the repository's bounded byte transport.
  if (code === 60) return 'certificate-error';
  if ([6,7,56].includes(code)) return 'network-unavailable';
  if (code === 28 || ['ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT'].includes(code) || ['AbortError','TimeoutError'].includes(error?.name)) return 'timeout';
  if (['ECONNRESET','ENETUNREACH','EAI_AGAIN','ENOTFOUND','ECONNREFUSED'].includes(code)) return 'network-unavailable';
  if (['CERT_HAS_EXPIRED','ERR_TLS_CERT_ALTNAME_INVALID','UNABLE_TO_VERIFY_LEAF_SIGNATURE'].includes(code)) return 'certificate-error';
  return 'source-failed';
}
// Only fixed archive codes cross the private workspace/public market boundary.
const archiveIssues=new Set([
  'WORKSPACE_BUSY','MARKET_ARCHIVE_AUTHORITY','MARKET_ARCHIVE_CAPACITY',
  'MARKET_ARCHIVE_INTEGRITY','MARKET_ARCHIVE_LOCK_BUSY','MARKET_ARCHIVE_LOCK_FAILED',
  'MARKET_ARCHIVE_MEMORY_PRESSURE','MARKET_ARCHIVE_WORKER_OUT_OF_MEMORY',
  'MARKET_ARCHIVE_STORAGE_FULL','MARKET_ARCHIVE_STORAGE_UNWRITABLE','MARKET_ARCHIVE_STORAGE_IO',
  'MARKET_ARCHIVE_WORKER_TIMEOUT','MARKET_ARCHIVE_WORKER_EXIT','MARKET_ARCHIVE_WORKER_START',
  'MARKET_ARCHIVE_WORKER_ERROR','MARKET_ARCHIVE_WORKER_UNAVAILABLE',
  'MARKET_ARCHIVE_REJECTED','MARKET_ARCHIVE_INVALID_RECEIPT'
]);
function archiveWorkerIssue(error){
  if(error?.code==='SHORTLINE_ARCHIVE_MEMORY_PRESSURE')return 'MARKET_ARCHIVE_MEMORY_PRESSURE';
  if(error?.code==='ERR_WORKER_OUT_OF_MEMORY')return 'MARKET_ARCHIVE_WORKER_OUT_OF_MEMORY';
  if(error?.httpStatus===413)return 'MARKET_ARCHIVE_CAPACITY';
  if(error?.httpStatus===403||['WORKSPACE_AUTHORIZATION','WORKSPACE_AUTH_REVOKED'].includes(error?.code))
    return 'MARKET_ARCHIVE_AUTHORITY';
  if(error?.lockCode==='ACCOUNT_BUSY')return 'MARKET_ARCHIVE_LOCK_BUSY';
  if(error?.lockCode==='ACCOUNT_LOCK_FAILED')return 'MARKET_ARCHIVE_LOCK_FAILED';
  if(error?.message==='私有研究档案校验失败，请检查受控备份')return 'MARKET_ARCHIVE_INTEGRITY';
  if(['ENOSPC','EDQUOT'].includes(error?.code))return 'MARKET_ARCHIVE_STORAGE_FULL';
  if(['EACCES','EPERM','EROFS'].includes(error?.code))return 'MARKET_ARCHIVE_STORAGE_UNWRITABLE';
  if(['EIO','EMFILE','ENFILE'].includes(error?.code))return 'MARKET_ARCHIVE_STORAGE_IO';
  return 'MARKET_ARCHIVE_REJECTED';
}
function archiveReceiptIssue(receipt){
  // Boolean callbacks are retained for existing isolated callers. Production
  // workers must return explicit success and an actual positive revision.
  if(receipt===true)return null;
  if(receipt===false)return 'MARKET_ARCHIVE_REJECTED';
  if(!receipt||typeof receipt!=='object'||Array.isArray(receipt))return 'MARKET_ARCHIVE_INVALID_RECEIPT';
  if(receipt.ok===true)return Number.isSafeInteger(receipt.result?.revision)&&receipt.result.revision>0&&
    !Object.hasOwn(receipt,'code')&&!Object.hasOwn(receipt,'error')?null:'MARKET_ARCHIVE_INVALID_RECEIPT';
  if(receipt.ok!==false)return 'MARKET_ARCHIVE_INVALID_RECEIPT';
  if(archiveIssues.has(receipt.code))return receipt.code;
  if(receipt.httpStatus===413)return 'MARKET_ARCHIVE_CAPACITY';
  if(receipt.httpStatus===403)return 'MARKET_ARCHIVE_AUTHORITY';
  if(receipt.httpStatus===503)return 'MARKET_ARCHIVE_WORKER_UNAVAILABLE';
  return 'MARKET_ARCHIVE_REJECTED';
}
module.exports = {collectionIssue, adapterIssues,archiveIssues,archiveWorkerIssue,archiveReceiptIssue};
