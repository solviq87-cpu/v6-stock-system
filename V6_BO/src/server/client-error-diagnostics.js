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

// The content guard also uses this detection view. Keep credential redaction
// separate from log formatting so a harmless newline is not treated as a leak.
function redactDiagnosticText(value) {
  return String(value || '')
    .replace(/https?:\/\/[^\s<>"'`\\]+/gi, value => diagnosticUrl(value) || '[URL]')
    .replace(/\bFYR1-[A-Za-z0-9_-]{43}\b/g, '[REDACTED]')
    .replace(/\b(Bearer|Basic)\s+([A-Za-z0-9._~+/=-]+)/gi, (match, scheme, value) =>
      /^Bearer$/i.test(scheme) || Buffer.from(value, 'base64').includes(58) ? scheme + ' [REDACTED]' : match)
    .replace(/((?:["']?)(?:access[_-]?token|refresh[_-]?token|device[_-]?token|reset[_-]?token|otp[_-]?token|recovery[_-]?code|auth[_-]?code|token|authorization|sharecode|cookie|session|sign|otp|password|passwd|pwd|secret|api[_-]?key|machine[_-]?key|密码|口令|密钥|秘钥|验证码)(?:["']?)\s*[:=：]\s*)("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s,;&}\]]+)/gi,
      '$1[REDACTED]')
    .replace(/\b1[3-9]\d{9}\b/g,'[REDACTED]');
}

function diagnosticText(value, limit) {
  // A whole Cookie header can contain multiple unlabelled capabilities.
  // Never retain a prefix of a credential sliced at the input boundary.
  if(typeof value!=='string')return '';
  const raw=value.slice(0,limit*4)
    .replace(/\b(?:set-cookie|cookie|authorization)\s*:\s*[^\r\n]*/gi,'[REDACTED]')
    .replace(/\beyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g,'[REDACTED]')
    .replace(/\bFYR1-[A-Za-z0-9_-]+/g,'[REDACTED]')
    .replace(/-----BEGIN [^\r\n]*PRIVATE KEY-----[\s\S]*/g,'[REDACTED]');
  return redactDiagnosticText(raw)
    .replace(/[\r\n\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g,' ')
    .slice(0, limit);
}

function sanitizeClientError(input) {
  const b = input && typeof input === 'object' ? input : {};
  return {
    msg: diagnosticText(b.msg, 500), stack: diagnosticText(b.stack, 4000),
    where: diagnosticText(b.where, 60), ua: diagnosticText(b.ua, 300),
    url: diagnosticUrl(b.url).slice(0, 500)
  };
}

// Format first so credentials split across console arguments stay together.
// Never pass objects, format directives or custom inspect hooks to the sink.
function diagnosticConsole(sink) {
  const {formatWithOptions}=require('node:util');
  return Object.fromEntries(['log','warn','error'].map(level=>[level,(...args)=>{
    let line='[diagnostic-format-failed]';
    try{
      const formatted=formatWithOptions({colors:false,customInspect:false,getters:false,
        depth:2,maxArrayLength:12,maxStringLength:4096},...args);
      line=diagnosticText(formatted,4096);
    }catch{}
    sink[level](line);
  }]));
}

module.exports = { diagnosticConsole, diagnosticUrl, redactDiagnosticText, diagnosticText, sanitizeClientError };
