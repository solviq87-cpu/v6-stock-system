'use strict';

const { diagnosticText } = require('../../server/client-error-diagnostics');

const MAX_TEXT_BYTES = 64 * 1024;
const URL_RE = /https?:\/\/[^\s<>"'`\\]+/gi;
const LABELS = 'password|passwd|pwd|密码|口令|secret|api[_ -]?key|machine[_ -]?key|private[_ -]?key|密钥|秘钥|私钥|签名(?:密钥|秘钥)?|signing[_ -]?(?:key|secret)|signature|sign|feishu(?:sec)?secret|webhook(?:地址)?|access[_ -]?token|refresh[_ -]?token|device[_ -]?(?:token|credential|secret)|reset[_ -]?token|otp[_ -]?token|recovery[_ -]?code|auth[_ -]?code|登录令牌|访问令牌|刷新令牌|设备凭证|设备令牌|登录token|token|authorization|sharecode|session(?:[_ -]?(?:id|token|key|secret))?|credentials?|cookie|set-cookie|jwt';
const ASSIGNMENT_RE = new RegExp('(?:["\']?)(' + LABELS + ')(?:["\']?)\\s*(?:[:=：]|为|是|\\bis\\b)\\s*("(?:\\\\.|[^"\\\\])*"|\'(?:\\\\.|[^\'\\\\])*\'|[^\\r\\n]*)', 'gi');
const OTP_RE = /(?:验证码|校验码|登录授权码|\botp\b|\b(?:verification|one[ _-]?time)[ _-]?(?:code|password)\b)["']?\s*(?:(?:[:=：]|为|是)\s*["']?[A-Za-z0-9]{4,12}|(?:(?:[:=：]|为|是|\bis\b)\s*)?["']?\d(?:[ -]?\d){3,9})(?![A-Za-z0-9])/gi;
const PRIVATE_KINDS = new Set(['account', 'holdings', 'assets', 'asset', 'portfolio', 'positions', 'position', 'security', 'device', 'private', 'personal', 'pii', 'otp']);
const SAFE_STATUS = /^(?:(?:\*{3,}|[·•●]{3,})(?:\((?:已隐藏|已打码)\))?|\[redacted\]|<redacted>|\[已隐藏\]|\[已打码\]|已设置|未设置|已修改|已更新|已重置|修改成功|重置成功|已隐藏|已打码|不展示|不发送|禁止发送|不得发送|\(已设置(?:,未变更)?\))$/i;
const PRIVATE_KEY_RE = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/i;
const JWT_RE = /\beyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/;
const RECOVERY_RE = /\bFYR1-[A-Za-z0-9_-]{20,}\b/;

function denied(ruleId, reason) {
  // Never return the original body, matched value, URL, or parser exception.
  return { ok: false, ruleId, reason };
}

function decodeOnce(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}

function inspectText(value) {
  // This is a detection-only view. No rewritten body is exposed or sent.
  return value.normalize('NFKC').replace(/[\u200b-\u200d\u2060\ufeff]/g, '');
}

function sensitiveUrl(value, depth = 0) {
  if (depth > 4) return true;
  const raw = decodeOnce(decodeOnce(value.replace(/&amp;/gi, '&')));
  let url;
  try { url = new URL(raw); } catch { return /(?:token|password|secret|sharecode|credential|signature)\s*=/i.test(raw); }
  if (url.username || url.password) return true;
  if (PRIVATE_KEY_RE.test(raw) || JWT_RE.test(raw) || RECOVERY_RE.test(raw)) return true;
  if (/\/(?:hook|webhooks?)\/(?!$)[^/?#]+/i.test(url.pathname)) return true;
  if (/^(?:hooks\.)?slack\.com$/i.test(url.hostname) && /^\/services\//i.test(url.pathname)) return true;
  const isSecretKey = key => /^(?:accesskeyid|accesskey|accesstoken|refreshtoken|devicetoken|devicecredential|devicesecret|resettoken|otptoken|recoverycode|authcode|token|authorization|auth|sharecode|password|passwd|pwd|secret|key|apikey|machinekey|privatekey|session|sessionid|sessiontoken|sessionkey|sessionsecret|credential|credentials|signature|sig|sign|xamzsignature|xamzcredential|xgoogsignature|xgoogcredential|密码|口令|密钥|秘钥|私钥)$/i.test(decodeOnce(key).replace(/[_ -]/g, ''));
  for (const [key, content] of url.searchParams) if (content && (isSecretKey(key) || secretParameter(content, depth))) return true;
  const fragments = new URLSearchParams(url.hash.slice(1).replace(/^.*?\?/, ''));
  for (const [key, content] of fragments) if (content && (isSecretKey(key) || secretParameter(content, depth))) return true;
  return false;
}

function assignmentRule(label) {
  if (/(?:password|passwd|pwd|密码|口令)$/i.test(label)) return 'C04.01';
  if (/^session/i.test(label)) return 'C04.03';
  if (/(?:secret|key|webhook(?:地址)?|sign|signature|密钥|秘钥|私钥|签名)$/i.test(label)) return 'C04.02';
  return 'C04.03';
}

function safeDescription(value) {
  if (!value || SAFE_STATUS.test(value)) return true;
  if (/^(?:不得|禁止|不应|不要|勿|严禁)(?:发送|推送|公开|展示|记录|泄露|泄漏|出现在|写入|保存)(?:到|在|至)?(?:消息正文|消息|正文|日志|运行日志|公共群|公开通道|公共通道|聊天|推送)(?:中|里|内)?[。.!！]?$/.test(value)) return true;
  return /^(?:(?:must|should) (?:never|not) be (?:logged|sent|shown|published|exposed|disclosed|stored)|required|敏感信息)[。.!！]?$/i.test(value);
}

function inspectAssignments(text) {
  let ruleId = null;
  const scan = text.replace(ASSIGNMENT_RE, (match, label, rawValue) => {
    let value = rawValue.trim();
    if (/^(["']).*\1$/s.test(value)) value = value.slice(1, -1).trim();
    if (safeDescription(value)) return '[credential-status]';
    ruleId ||= assignmentRule(label);
    return '[credential-present]';
  });
  return { scan, ruleId };
}

function secretParameter(value, depth) {
  // Values may hide a recognizable credential under an innocuous key such as
  // "data". Do not let excluding reviewed source URLs erase that evidence.
  const plain = inspectText(decodeOnce(decodeOnce(value)));
  if (PRIVATE_KEY_RE.test(plain) || JWT_RE.test(plain) || RECOVERY_RE.test(plain)) return true;
  for (const match of plain.matchAll(URL_RE)) if (sensitiveUrl(match[0], depth + 1)) return true;
  const candidate = plain.replace(URL_RE, '[nested-source-url]');
  const labels = inspectAssignments(candidate);
  if (labels.ruleId) return true;
  return diagnosticText(labels.scan, labels.scan.length + 1) !== labels.scan;
}

/**
 * Text guard only: it cannot verify facts, identify every personal datum, or
 * establish channel ownership / request validity. The caller must resolve
 * those original records before supplying privateChannel / allowOtp as true.
 * allowOtp is solely an exception for a currently authorized, bound OTP body;
 * it never permits passwords, tokens, signing keys, cookies or secret URLs.
 */
function reviewPushContent(text, options = {}) {
  if (typeof text !== 'string') return denied('D01', 'CONTENT_TYPE_INVALID');
  if (Buffer.byteLength(text, 'utf8') > MAX_TEXT_BYTES) return denied('D01', 'CONTENT_TOO_LARGE');
  if (!options || typeof options !== 'object' || Array.isArray(options)) return denied('D09', 'CONTENT_CONTEXT_INVALID');
  if (options.sensitiveKind !== undefined && typeof options.sensitiveKind !== 'string') return denied('D09', 'SENSITIVITY_INVALID');
  const kind = (options.sensitiveKind || 'none').trim().toLowerCase();
  if (kind !== 'none' && !PRIVATE_KINDS.has(kind)) return denied('D09', 'SENSITIVITY_UNKNOWN');

  let scan = inspectText(text);
  for (const match of scan.matchAll(URL_RE)) {
    if (sensitiveUrl(match[0])) return denied('C04.02', 'SECRET_URL_FORBIDDEN');
  }
  // diagnosticText removes *all* URL queries. Exclude the URLs already reviewed
  // above so ordinary article links do not become false credential matches.
  scan = scan.replace(URL_RE, '[reviewed-source-url]');
  // A literal generic "token" inside an explicit prohibition is policy prose;
  // this exemption cannot consume a token suffix or any actual supplied value.
  scan = scan.replace(/(?:禁止|不得|不要|勿|不允许|严禁)(?:泄露|泄漏|暴露|发送|公开|分享|展示|推送)\s*(?:Bearer|Basic)\s+token(?![A-Za-z0-9._~+\/-])/gi, '[credential-policy]');
  if (/(?:open\.feishu\.cn|open\.larksuite\.com)\/open-apis\/bot\/v2\/hook\/[^\s<>"'`]+/i.test(scan)) return denied('C04.02', 'WEBHOOK_FORBIDDEN');
  if (PRIVATE_KEY_RE.test(scan)) return denied('C04.03', 'PRIVATE_KEY_FORBIDDEN');
  if (JWT_RE.test(scan)) return denied('C04.03', 'TOKEN_FORBIDDEN');
  if (RECOVERY_RE.test(scan)) return denied('C04.03', 'RECOVERY_CREDENTIAL_FORBIDDEN');
  if (/\bBearer\s+[A-Za-z0-9._~+\/-]+=*/i.test(scan)) return denied('C04.03', 'AUTHORIZATION_FORBIDDEN');
  for (const match of scan.matchAll(/\bBasic\s+([A-Za-z0-9+/]+={0,2})/gi)) {
    if (Buffer.from(match[1], 'base64').toString('utf8').includes(':')) return denied('C04.03', 'AUTHORIZATION_FORBIDDEN');
  }

  let hasOtp = kind === 'otp';
  scan = scan.replace(OTP_RE, () => { hasOtp = true; return '[one-time-code]'; });

  const labels = inspectAssignments(scan);
  if (labels.ruleId) return denied(labels.ruleId, 'LONG_TERM_CREDENTIAL_FORBIDDEN');
  scan = labels.scan;
  // Reuse the existing detector as a final check without truncation, whitespace
  // trimming, HTML removal, or returning any potentially partial redaction.
  if (diagnosticText(scan, scan.length + 1) !== scan) return denied('C04.03', 'CREDENTIAL_FORBIDDEN');

  if (hasOtp && (options.privateChannel !== true || options.allowOtp !== true)) return denied('C04.05', 'OTP_AUTHORIZATION_REQUIRED');
  if (PRIVATE_KINDS.has(kind) && options.privateChannel !== true) {
    return denied(['account', 'holdings', 'assets', 'asset', 'portfolio', 'positions', 'position'].includes(kind) ? 'C04.06' : 'C04.08', 'PRIVATE_CONTENT_PUBLIC_ROUTE');
  }
  return { ok: true, ruleId: null, reason: 'CONTENT_CHECK_PASSED' };
}

module.exports = { reviewPushContent, MAX_TEXT_BYTES };
