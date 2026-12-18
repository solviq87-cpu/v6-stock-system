// 敏感字段单一真源：键名判定、文本脱敏、结构剥离。
// 口径：宁可多脱敏不可漏原值；has/is 前缀的布尔存在性标记不是秘密本身。
const SENSITIVE_PARTS = new Set([
  'token', 'password', 'passwd', 'secret', 'credential', 'credentials',
  'auth', 'authorization', 'session', 'cookie', 'sharecode', 'webhook',
  'phone', 'mobile', 'otp', 'ticket', 'apikey', 'accesskey', 'privatekey',
  'boundphone', 'verificationcode', 'otpcode', 'sessionid', 'authcode', 'pwd', 'dsn', 'deviceid',
  'bearer', 'jwt', 'signing', 'private', 'email', 'cellphone', 'telephone', 'mail',
  'smscode', 'verifycode', 'captcha', 'securitycode', 'pin', 'cvv', 'cvv2',
  'idcard', 'idnumber', 'bankcard', 'cardnumber', 'accountno', 'signature',
  'sign', 'hmac', 'salt', 'passphrase', 'mnemonic', 'seedphrase', 'totp',
  'mfacode', 'twofactorcode', 'onetimecode', 'logincode', 'csrf', 'xsrf',
  'identitycard', 'residentid', 'bankaccount', 'cardno', 'acctno',
  'passcode','verification','accountnumber','bankaccountnumber','creditcardnumber','iban','seed','mfa','sms','keyfile','decryptionkey','magiclink','fullname','dateofbirth','dob','taxid','nationalid','mnemonic','seedphrase','ssn', 'passport', 'passportno', 'passportnumber', 'openid', 'unionid',
  'homeaddress', 'realname', 'address', 'socialsecurity', 'socialsecuritynumber',
]);

const ZH_SENSITIVE = /账号|账户号码|联系方式|微信号|支付宝|短信码|密保|出生日期|户名|开户行|密码|口令|验证码|密钥|秘钥|令牌|身份证|银行卡|社保|护照|手机号|手机号码|电话号码|邮箱|住址|家庭地址|真实姓名|实名|私钥|公钥|凭据|凭证|会话|授权码|动态码|安全码|支付密码|交易密码/;
export function isSensitiveKey(key) {
  if (key == null) return false;
  if (ZH_SENSITIVE.test(String(key))) return true;
  const HOMO = { 'а':'a','е':'e','о':'o','р':'p','с':'c','у':'y','х':'x','і':'i','ј':'j','ѕ':'s','һ':'h','к':'k','м':'m','н':'h','т':'t','в':'b','ο':'o','α':'a','τ':'t','κ':'k','ν':'v','ρ':'p','χ':'x','ι':'i','ԁ':'d' };
  const raw = String(key)
    .replace(/[ａ-ｚＡ-Ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .split('').map((c) => HOMO[c] || HOMO[c.toLowerCase()] || c).join('')
    .replace(/passw0rd/gi, 'password');
  // 架构收敛：键名先归一（leet/复数/分隔）再判定，枚举变体不再逐个补
  const deleet = (t) => t.replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e')
    .replace(/@/g, 'a').replace(/\$/g, 's');
  const parts = raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9@$]+/)
    .filter(Boolean)
    .map((p) => deleet(p.toLowerCase()).replace(/\d+$/, ''));
  const joinedRaw = parts.join('');
  const joined = joinedRaw.length > 4 ? joinedRaw.replace(/s$/, '') : joinedRaw;
  if (SENSITIVE_PARTS.has(joined) || joined === 'key' || joined === 'pass') return true;
  if (/passcode|accountnumber|creditcard|iban|magiclink|decryptionkey|keyfile|fullname|dateofbirth|taxid|nationalid|apikey|sharecode|boundphone|accesskey|privatekey|sessionid|verificationcode|otpcode|authcode|webhookurl|encryptionkey|masterkey|licensekey|sshkey|refreshtoken|homeaddress|realname|passport|openid|unionid|socialsecurity/.test(joined)) return true;
  if (/(token|secret|password|phone|email|credential)s?$/.test(joined)) return true;
  return parts.some((p) => SENSITIVE_PARTS.has(p) || SENSITIVE_PARTS.has(p.replace(/s$/, '')));
}

const isPresenceFlag = (key, value) =>
  typeof value === 'boolean' && /^(has|is)[A-Z_]/.test(String(key ?? ''));

// 文本级脱敏：顶层标量、错误消息、日志里夹带的凭据形态一律抹掉。
export function redactText(value) {
  const HOMO_T = { 'а':'a','е':'e','о':'o','р':'p','с':'c','у':'y','х':'x','і':'i','ј':'j','ѕ':'s','ο':'o','α':'a','τ':'t','κ':'k','ν':'v','ρ':'p','χ':'x','ι':'i' };
  let s = String(value ?? '').split('').map((c, i, arr) => {
      const rep = HOMO_T[c] || HOMO_T[c.toLowerCase()];
      if (!rep) return c;
      const near = /[A-Za-z]/.test(arr[i - 1] ?? '') || /[A-Za-z]/.test(arr[i + 1] ?? '');
      return near ? rep : c;
    }).join('')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/　/g, ' ');
  // PEM 最先，大小写/PGP 变体
  s = s.replace(/-----BEGIN[^-----]{0,60}PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END[^-----]{0,60}PRIVATE KEY(?: BLOCK)?-----|$)/gi, '•••私钥•••');
  // Authorization/Cookie 整段（scheme 与多项 cookie 不截断）
  s = s.replace(/\b(authorization\s*[:=]\s*)[^\r\n]+/gi, '$1•••');
  s = s.replace(/\b(cookie\s*[:=]\s*)[^\r\n]+/gi, '$1•••');
  s = s.replace(/\bBasic\s+[A-Za-z0-9+/=]{4,}/gi, 'Basic •••');
  s = s.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer •••');
  s = s.replace(/\b(?:sk-[A-Za-z0-9_-]{8,}|sk_live_[A-Za-z0-9]{8,}|ghp_[A-Za-z0-9]{8,}|github_pat_[A-Za-z0-9_]{8,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{8,}|AIza[A-Za-z0-9_-]{8,})\b/g, '•••');
  s = s.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\b/g, '•••');
  // 带空格/引号口令：password 后整段到行尾或分隔符
  s = s.replace(/\b(password|passwd|pwd|passphrase)\b(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\r\n;；]+)/gi, '$1$2•••');
  s = s.replace(
    /\b(api[_-]?key|access[_-]?key|auth(?:orization)?|session(?:id)?|cookie|sharecode|webhook(?:url)?|token|secret|dsn|credential|otp(?:code)?|verification(?:[_-]?code)?|passcode|mfa|sms|account[_-]?number|bank[_-]?account(?:[_-]?number)?|credit[_-]?card(?:[_-]?number)?|iban|seed(?:\s+phrase)?|mnemonic|magic[_-]?link|decryption[\s_-]?key|key[\s_-]?file|refresh[\s_-]?token|signing[\s_-]?key|private[\s_-]?key|client[\s_-]?secret|phone|mobile|bound[_-]?phone|sms[_-]?code|verify[_-]?code|captcha|csrf|signature|sign|hmac|salt|cvv2?|pin)\b(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;，；&]+)/gi,
    '$1$2•••',
  );
  // 中文标签形态：密码/验证码/密钥/令牌/身份证号等后整值抹除（致命项）
  s = s.replace(/(密码|口令|验证码|密钥|秘钥|令牌|身份证号?|银行卡号?|社保号?|护照号?|手机号|手机号码|电话号码|邮箱|家庭住址|住址|真实姓名|私钥|授权码|动态码|安全码|账号|账户号码|微信号|支付宝账号|短信码|密保问题|联系方式)(\s*[:：=是为]\s*)(?:"[^"]*"|'[^']*'|[^\s,;，；&]+)/g, '$1$2•••');
  s = s.replace(/(密码|口令|验证码|密钥|秘钥|令牌|身份证号?|银行卡号?|手机号|账号|微信号|短信码)(\s+)[^\s,;，；&]+/g, '$1$2•••');
  s = s.replace(/(【(?:密码|口令|验证码|密钥|令牌|账号|微信号|短信码)】\s*)[^\s,;，；&]+/g, '$1•••');
  s = s.replace(/\b(seed\s+phrase|mnemonic)(\s*[:=]\s*)[^\r\n;；]+/gi, '$1$2•••');
  s = s.replace(/((?:密码|口令)\s*(?:是|为)\s*)[^\r\n;；]+/g, '$1•••');
  // verification code 空格/连字符形态 + pass= + ssn/passport/openid/real name/home address
  s = s.replace(/\b(verification[\s_-]?code|verify[\s_-]?code|sms[\s_-]?code|one[\s_-]?time[\s_-]?code|pass|ssn|passport(?:[\s_-]?(?:no|number))?|openid|unionid|real[\s_-]?name|home[\s_-]?address|social[\s_-]?security(?:[\s_-]?number)?)\b(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s;；&]+)/gi, '$1$2•••');
  s = s.replace(/\b(verification code|verify code|sms code|one time code)(\s+)\S+/gi, '$1$2•••');
  // 自然语言形态：password is X / token is X / 验证码是123456（整值抹除，防半脱敏）
  s = s.replace(/\b(password|passwd|pwd|secret|token|otp|api[_-]?key)\s+(?:is|was)\s+\S+/gi, '$1 is •••');
  s = s.replace(/\b(refresh[\s_-]?token|signing[\s_-]?key|private[\s_-]?key|client[\s_-]?secret|access[\s_-]?token|api[\s_-]?key|passcode)\s+(?:is\s+)?\S+/gi, '$1 •••');
  s = s.replace(/(验证码\s*(?:是|为)\s*)\d{4,8}\b/g, '$1•••');
  s = s.replace(/\b(password|passwd|pwd|secret|token)%3[dD][^\s&]+/gi, '$1=•••');
  s = s.replace(/[A-Za-z0-9._%+-]{1,64}\s*\[at\]\s*[A-Za-z0-9.-]+\.[A-Za-z]{2,24}/gi, '•••邮箱•••');
  s = s.replace(/(https?:\/\/[^\s/]+\/(?:sharecode|webhook|hooks?|token|auth|session|reset-password|reset|verify|magic-link|invite|activate)\/)[^\s/?#]+/gi, '$1•••');
  s = s.replace(/(^|[^A-Za-z0-9])((?:\/[^\s/]+)*\/(?:hooks?|webhook)\/)[^\s/?#]+/gi, '$1$2•••');
  // 空格分隔卡号/身份证（4-4-4-4 等分组）
  s = s.replace(/(?<!\d)(?:\d{4}[ ]){3}\d{4,7}(?!\d)/g, '•••卡号•••');
  s = s.replace(/(?<!\d)(?:\d{4}-){3}\d{4,7}(?!\d)/g, '•••卡号•••');
  s = s.replace(/(?<!\d)\d{4}(?:-\d{4}){2}-\d{1,7}(?!\d)/g, '•••卡号•••');
  s = s.replace(/(?<!\d)\d{6}[ ]\d{8}[ ]\d{3}[\dXx](?!\d)/g, '•••身份证•••');
  // 空格分隔形态 session xxx / x-api-key xxx / otp 123456 / 验证码 123456
  s = s.replace(/\b(session|token|x-api-key|api[_-]?key|otp|sms[_-]?code|验证码)(\s+)\S+/gi, '$1$2•••');
  s = s.replace(/(验证码\s*[:：]?\s*)\d{4,8}\b/g, '$1•••');
  // URL 查询串敏感参数（含 key/sign/signature/code）
  s = s.replace(/([?&](?:sharecode|token|api[_-]?key|auth|session|cookie|otp|phone|webhook|key|sign|signature|code|csrf|secret|password|verification|passcode|mfa|sms|magic[_-]?link)=)[^&\s]+/gi, '$1•••');
  s = s.replace(/https?:\/\/[^\s]*\/(?:open-apis\/bot|webhook)[^\s]*/gi, '•••webhook•••');
  s = s.replace(/(https?:\/\/)[^@\s/:]+:[^@\s/]+@/gi, '$1•••@');
  s = s.replace(/(https?:\/\/[^\s/]+\/(?:token|auth|session|hooks?)\/)[^\s/?#]+/gi, '$1•••');
  // JSON/复合键（有界量词防二次回溯）
  s = s.replace(
    /(["']?[A-Za-z0-9_-]{0,48}?(?:token|secret|password|passwd|pwd|passcode|verification|mfa|sms|iban|mnemonic|seed|accountnumber|creditcard|magiclink|api[_-]?key|access[_-]?key|private[_-]?key|credential|authorization|cookie|session|sharecode|webhook|otp|phone|mobile|dsn|bearer|jwt|signature|sign|hmac|salt|cvv|pin|captcha|csrf|phpsessid|connect\.sid)[A-Za-z0-9_-]{0,48}["']?(?:\[\d+\])?\s*[:=]\s*["']?)[^\s;；&"']+/gi,
    '$1•••',
  );
  s = s.replace(/[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,128}\.[A-Za-z]{2,24}/g, '•••邮箱•••');
  // 身份证 18 位 / 银行卡 16-19 位连续数字
  s = s.replace(/(?<!\d)\d{17}[\dXx](?!\d)/g, '•••身份证•••');
  s = s.replace(/(?<!\d)\d{16,19}(?!\d)/g, '•••卡号•••');
  s = s.replace(/(?<!\d)(?:\+?86|0086)?[\s.\-_/]?\(?1[3-9]\d\)?[\s.\-_/]?\d{4}[\s.\-_/]?\d{4}(?!\d)/g, '•••手机号•••');
  s = s.replace(/(?<!\d)0\d{2,3}[-\s]\d{7,8}(?!\d)/g, '•••座机•••');
  s = s.replace(/\+1[\s.-]?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?!\d)/g, '•••电话•••');
  return s;
}

export const isSensitiveScalar = (value) =>
  (typeof value === 'string' && redactText(value) !== value) ||
  ((typeof value === 'number' || typeof value === 'bigint') &&
    /^(?:1[3-9]\d{9}|\d{17}[\dXx]|\d{16,19})$/.test(String(value)));

export function maskSensitiveValue(value) {
  if (value === null || value === undefined || value === '' || value === false ||
      value === 0 || (Array.isArray(value) && !value.length) ||
      (value && typeof value === 'object' && !Object.keys(value).length) ||
      (typeof value === 'number' && !Number.isFinite(value)) ||
      (typeof value === 'string' && ['', 'null', 'undefined', 'none', '未绑定', '-']
        .includes(value.trim().toLowerCase()))) return '—';
  return '已绑定（脱敏）';
}

// 结构剥离：敏感键整键删除（持久化/视图模型用），递归处理数组与嵌套对象，防循环。
export function stripSensitive(value, seen = new WeakSet(), depth = 0) {
  if (typeof value === 'string') return redactText(value);
  if (typeof value === 'function' || typeof value === 'symbol') return undefined;
  if (typeof value === 'bigint' || typeof value === 'number')
    return isSensitiveScalar(value) ? '•••' : value;
  if (depth > 100) return '•••过深•••';
  if (Array.isArray(value)) {
    if (seen.has(value)) return [];
    seen.add(value);
    const out = value.map((v) => stripSensitive(v, seen, depth + 1));
    seen.delete(value);
    return out;
  }
  if (value && typeof value === 'object') {
    if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return '•••二进制•••';
    if (value instanceof Date) return new Date(value.getTime());
    if (value instanceof Map)
      return [...value.entries()].map(([k, v]) =>
        [stripSensitive(String(k), seen, depth + 1),
         isSensitiveKey(k) ? '•••' : stripSensitive(v, seen, depth + 1)]);
    if (value instanceof Set)
      return [...value].map((v) => stripSensitive(v, seen, depth + 1));
    if (seen.has(value)) return {};
    seen.add(value);
    const out = {};
    let keys = [];
    try { keys = Object.keys(value); } catch { keys = []; }
    for (const k of keys) {
      if (['__proto__', 'constructor', 'prototype', 'toJSON'].includes(k)) continue;
      if (isSensitiveKey(k)) {
        let v; try { v = value[k]; } catch { continue; }
        if (!isPresenceFlag(k, v)) continue;
        out[k] = v; continue;
      }
      let v; try { v = value[k]; } catch { out[k] = '•••'; continue; }
      out[k] = stripSensitive(v, seen, depth + 1);
    }
    seen.delete(value);
    return out;
  }
  return value;
}
