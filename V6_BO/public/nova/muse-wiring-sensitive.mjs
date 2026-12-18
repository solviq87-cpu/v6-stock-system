// 敏感字段单一真源：键名判定、文本脱敏、结构剥离。
// 口径：宁可多脱敏不可漏原值；has/is 前缀的布尔存在性标记不是秘密本身。
const SENSITIVE_PARTS = new Set([
  'token', 'password', 'passwd', 'secret', 'credential', 'credentials',
  'auth', 'authorization', 'session', 'cookie', 'sharecode', 'webhook',
  'phone', 'mobile', 'otp', 'ticket', 'apikey', 'accesskey', 'privatekey',
  'boundphone', 'verificationcode', 'otpcode', 'sessionid', 'authcode', 'pwd', 'dsn', 'deviceid',
  'bearer', 'jwt', 'signing', 'private', 'email', 'cellphone', 'telephone', 'mail',
]);

export function isSensitiveKey(key) {
  if (key == null) return false;
  const raw = String(key);
  const parts = raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((p) => p.toLowerCase());
  const joined = parts.join('').replace(/\d+$/, '');
  if (SENSITIVE_PARTS.has(joined) || joined === 'key') return true;
  // apiKey / shareCode / boundPhone 等驼峰组合
  if (/apikey|sharecode|boundphone|accesskey|privatekey|sessionid|verificationcode|otpcode|authcode|webhookurl/.test(joined)) return true;
  return parts.some((p) => SENSITIVE_PARTS.has(p.replace(/\d+$/, '')));
}

const isPresenceFlag = (key, value) =>
  typeof value === 'boolean' && /^(has|is)[A-Z_]/.test(String(key ?? ''));

// 文本级脱敏：顶层标量、错误消息、日志里夹带的凭据形态一律抹掉。
export function redactText(value) {
  // 全角数字/＠与零宽字符归一，防变体绕过（脱敏输出口径）
  let s = String(value ?? '')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/[０-９]/g, (c) => String(c.charCodeAt(0) - 0xff10))
    .replace(/＠/g, '@');
  // PEM 必须最先：否则 key=value 正则吃掉 BEGIN 头、密钥体漏原值
  s = s.replace(/-----BEGIN[^-----]*PRIVATE KEY-----[\s\S]*?(?:-----END[^-----]*PRIVATE KEY-----|$)/g, '•••私钥•••');
  s = s.replace(/\bBasic\s+[A-Za-z0-9+/=]{4,}/gi, 'Basic •••');
  s = s.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer •••');
  s = s.replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, '•••');
  s = s.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\b/g, '•••');
  // key=value / key: value 形态（apiKey/auth/session/cookie/sharecode/webhook/phone/otp 等）
  s = s.replace(
    /\b(api[_-]?key|access[_-]?key|auth(?:orization)?|session(?:id)?|cookie|sharecode|webhook(?:url)?|token|secret|password|passwd|pwd|dsn|credential|otp(?:code)?|verification[_-]?code|phone|mobile|bound[_-]?phone)\b(\s*[:=]\s*)[^\s,;，；&]+/gi,
    '$1$2•••',
  );
  // URL 查询串里的敏感参数
  s = s.replace(/([?&](?:sharecode|token|api[_-]?key|auth|session|cookie|otp|phone|webhook)=)[^&\s]+/gi, '$1•••');
  // webhook 地址本身（飞书/通用 bot webhook 路径）
  s = s.replace(/https?:\/\/[^\s]*\/(?:open-apis\/bot|webhook)[^\s]*/gi, '•••webhook•••');
  s = s.replace(/(https?:\/\/)[^@\s/:]+:[^@\s/]+@/gi, '$1•••@');
  // JSON/复合键形态: {"token":"x"} 'apiKey': 'x' access_token=x client_secret=x
  s = s.replace(
    /(["']?[A-Za-z0-9_-]*?(?:token|secret|password|passwd|pwd|api[_-]?key|access[_-]?key|private[_-]?key|credential|authorization|cookie|session|sharecode|webhook|otp|phone|mobile|dsn|bearer|jwt)[A-Za-z0-9_-]*["']?\s*[:=]\s*["']?)[^\s,;，；&"']+/gi,
    '$1•••',
  );
  // 独立邮箱
  s = s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '•••邮箱•••');
  // 独立手机号：含 +86/0086 国家码、空格/连字符分隔变体
  s = s.replace(/(?<!\d)(?:\+?86|0086)?[\s.\-_/]?\(?1[3-9]\d\)?[\s.\-_/]?\d{4}[\s.\-_/]?\d{4}(?!\d)/g, '•••手机号•••');
  return s;
}

export const isSensitiveScalar = (value) =>
  typeof value === 'string' && redactText(value) !== value;

export function maskSensitiveValue(value) {
  if (value === null || value === undefined || value === '' ||
      (typeof value === 'number' && !Number.isFinite(value)) ||
      (typeof value === 'string' && value.trim() === '')) return '—';
  return '已绑定（脱敏）';
}

// 结构剥离：敏感键整键删除（持久化/视图模型用），递归处理数组与嵌套对象，防循环。
export function stripSensitive(value, seen = new WeakSet()) {
  if (typeof value === 'string') return redactText(value);
  if (Array.isArray(value)) {
    if (seen.has(value)) return [];
    seen.add(value);
    const out = value.map((v) => stripSensitive(v, seen));
    seen.delete(value);
    return out;
  }
  if (value && typeof value === 'object') {
    if (value instanceof Date) return value;
    if (seen.has(value)) return {};
    seen.add(value);
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (isSensitiveKey(k) && !isPresenceFlag(k, v)) continue;
      out[k] = stripSensitive(v, seen);
    }
    seen.delete(value);
    return out;
  }
  return value;
}
