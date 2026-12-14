'use strict';

// Error reports can contain legacy query credentials or a failed fetch's
// Authorization header. Keep locations and error text, never those credentials.
function diagnosticUrl(value) {
  try {
    const u = new URL(String(value || ''));
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    u.username = ''; u.password = ''; u.search = ''; u.hash = '';
    // Webhook capabilities live in the path, not only in query parameters.
    // Decode for detection only; preserve ordinary source-map locations exactly.
    let pathname = u.pathname;
    for (let i = 0; i < 2; i++) {
      try { pathname = decodeURIComponent(pathname); } catch { break; }
    }
    if (/\/(?:hook|webhooks?)\/[^/]/i.test(pathname) ||
        (/^(?:hooks\.)?slack\.com$/i.test(u.hostname) && /^\/services\//i.test(pathname))) {
      u.pathname = '/[REDACTED]';
    }
    return u.href;
  } catch { return ''; }
}

function diagnosticText(value, limit) {
  return String(value || '').slice(0, limit * 4)
    .replace(/https?:\/\/[^\s<>"'`\\]+/gi, value => diagnosticUrl(value) || '[URL]')
    .replace(/\bFYR1-[A-Za-z0-9_-]{43}\b/g, '[REDACTED]')
    .replace(/\b(Bearer|Basic)\s+([A-Za-z0-9._~+/=-]+)/gi, (match, scheme, value) =>
      /^Bearer$/i.test(scheme) || Buffer.from(value, 'base64').includes(58) ? scheme + ' [REDACTED]' : match)
    .replace(/((?:["']?)(?:access[_-]?token|refresh[_-]?token|device[_-]?token|reset[_-]?token|otp[_-]?token|recovery[_-]?code|auth[_-]?code|token|authorization|sharecode|cookie|session|sign|otp|password|passwd|pwd|secret|api[_-]?key|machine[_-]?key|密码|口令|密钥|秘钥|验证码)(?:["']?)\s*[:=：]\s*)("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s,;&}\]]+)/gi,
      '$1[REDACTED]')
    .slice(0, limit);
}

function sanitizeClientError(input) {
  const b = input && typeof input === 'object' ? input : {};
  // Phone numbers and log-forging control characters are stripped only at
  // this log/report boundary. diagnosticText itself must stay an identity
  // transform on benign multiline text: push-rules content-safety reuses it
  // as an equality detector, so rewriting newlines there would reject every
  // multiline message as a credential.
  const logSafe = (value, limit) => diagnosticText(value, limit)
    .replace(/\b1[3-9]\d{9}\b/g, '[REDACTED]')
    .replace(/[\r\n\u0000-\u001f\u007f]+/g, ' ');
  return {
    msg: logSafe(b.msg, 500), stack: logSafe(b.stack, 4000),
    where: logSafe(b.where, 60), ua: logSafe(b.ua, 300),
    url: diagnosticUrl(b.url).slice(0, 500)
  };
}

module.exports = { diagnosticUrl, diagnosticText, sanitizeClientError };
