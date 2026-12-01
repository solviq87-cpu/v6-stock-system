'use strict';

// Public projections contain diagnostic codes only. Provider messages may carry
// URLs, credentials, remote document contents or identifiers from the host.
const adapterIssues = new Set([
  'access-denied', 'rate-limited', 'timeout', 'network-unavailable',
  'certificate-error', 'http-error', 'source-failed', 'empty-response',
  'invalid-response', 'invalid-clock', 'no-usable-data', 'local-capacity'
]);
function collectionIssue(error) {
  if (error instanceof SyntaxError) return 'invalid-response';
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
module.exports = {collectionIssue, adapterIssues};
