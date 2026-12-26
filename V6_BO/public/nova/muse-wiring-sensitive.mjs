import { normalizeConfusableText } from './muse-wiring-state.mjs';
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
  // 第六轮：refresh/access/hash/digest/fingerprint/webauthn/cell/contact/birth 类
  // 注：accountId/code/uuid 结构键不入表（业务标识，避免误杀股票代码/
  // 账户绑定核对）；但文本标签形态 accountId:/uuid: 在 redactText 脱敏，
  // 且值本身呈手机号/邮箱/卡号形态时 stripSensitive 按值脱敏（第七轮）。
  'refresh', 'access', 'hash', 'digest', 'fingerprint', 'webauthn', 'cell',
  'contact', 'contactinfo', 'birth', 'birthdate', 'birthday', 'recoverycode',
  'backupcode', 'securitycode', 'logincode', 'confirmationcode',
  'authenticatorcode', 'recoveryphrase', 'authenticator', 'securityanswer',
  'mothermaidenname', 'imei', 'imsi', 'deviceserial', 'latitude', 'longitude',
  'gpscoordinates', 'driverslicense', 'licensenumber', 'vehicleplate',
  'confidential', 'sensitivedata', 'clientid', 'userid',
  'nationalinsurancenumber', 'recovery', 'backup',
  // batch22 H3/P9：assertion/cred/qq/wechat/telegram/username/ip/经纬度
  'assertion', 'cred', 'creds', 'qq', 'wechat', 'telegram', 'whatsapp',
  'username', 'ip', 'lat', 'lng', 'lon', 'identitycardno',
  // batch23 M3：车牌/驾照/定位/税号/客户会员标识
  'licenseplate', 'platenumber', 'plate', 'driverlicense', 'gps',
  'geolocation', 'coordinates', 'coordinate', 'taxnumber', 'customerid',
  'memberid',
  // batch24a H2：连接串/云与无线密钥/证书材料键
  'databaseurl', 'connectionstring', 'connstr', 'redisurl', 'mongouri',
  'amqpurl', 'psk', 'presharedkey', 'certpem', 'cakey', 'knownhosts',
  'authorizedkeys', 'gcpkey', 'azurekey', 'wifikey', 'serviceaccountkey',
  // batch25a：凭据文件/无线与磁盘密钥/产品与消费者密钥键
  'keytab', 'kubeconfig', 'netrc', 'pgpass', 'htpasswd', 'keychain',
  'serialnumber', 'wpakey', 'wepkey', 'bitlockerkey', 'decryptkey',
  'encryptkey', 'cipherkey', 'cryptokey', 'consumerkey', 'productkey',
  'registrationkey', 'lukskey', 'mackey',
  // batch26a：云服务角色/服务账号密钥键（精确全名，不泛化 *key）
  'servicerolekey', 'supabasekey', 'gcpserviceaccount', 'anonkey',
  'publishablekey',
  // batch78: 地址/资金账号/登录标识/证件号缩写键此前漏检
  'homeaddr', 'bankacct', 'fundaccount', 'securitiesaccount',
  'stockaccount', 'loginid', 'loginname', 'idno', 'certno',
  'certnumber', 'docnumber', 'residenceaddress',
  // batch79: 财务/设备类键此前漏检
  'salary', 'income', 'annualsalary', 'monthlyincome', 'accountbalance',
  'bankbalance', 'cashbalance', 'totalassets', 'networth', 'creditlimit',
  'loanamount', 'macaddr', 'devicemac', 'providentfund', 'creditcard',
  // batch80: 定位/生物识别/车辆标识键此前漏检
  'vin', 'location', 'preciselocation', 'currentlocation', 'biometric',
  'biometrics', 'faceid', 'faceprint', 'voiceprint', 'retina', 'iris',
  // batch81: 医疗/血型/助记词类键此前漏检
  'medical', 'diagnosis', 'healthrecord', 'bloodtype', 'medicalrecord',
  // batch82: 支付/广告标识/亲属与敏感属性类键此前漏检
  'alipay', 'advertisingid', 'idfa', 'gaid', 'udid', 'mothername',
  'religion', 'ethnicity', 'dna', 'genetic', 'disability',
]);

const ZH_SENSITIVE = /工资|年收入|月收入|账户余额|存款余额|净资产|信用卡|公积金|资产总额|账号|账户号码|联系方式|联系电话|联系人|微信|支付宝|短信码|密保|密匙|校验码|通行码|出生日期|出生年月|户名|开户行|密码|口令|验证码|密钥|秘钥|令牌|身份证|证件号码|证件号|银行卡|社保|护照|手机号|手机号码|手机|电话号码|电话|邮箱|电子邮件|住址|地址|真实姓名|姓名|实名|私钥|公钥|凭据|凭证|会话|授权码|动态码|安全码|支付密码|交易密码|车牌|QQ|家庭电话|社保卡|驾驶证|纳税人|定位|经纬度|精确位置|人脸|虹膜|声纹|生物识别|病历|指纹|助记词|血型|诊断|健康记录|医疗记录|医保|门牌|民族|宗教|残疾|基因/;
// 任务D性能：同一批键名在 326 逐项派发深扫中重复判定数万次，
// 纯函数有界缓存（仅缓存键名字符串本身，不缓存任何值）。
const _sensitiveKeyCache = new Map();
export function isSensitiveKey(key) {
  if (typeof key === 'string' && key.length <= 128) {
    if (_sensitiveKeyCache.has(key)) return _sensitiveKeyCache.get(key);
    const r = isSensitiveKeyUncached(key);
    if (_sensitiveKeyCache.size >= 4096) _sensitiveKeyCache.clear();
    _sensitiveKeyCache.set(key, r);
    return r;
  }
  return isSensitiveKeyUncached(key);
}
function isSensitiveKeyUncached(key) {
  if (key == null) return false;
  if (ZH_SENSITIVE.test(String(key))) return true;
  // 与信封同口径 Unicode 归一（NFKC+去重音+同形字）：𝐭𝐨𝐤𝐞𝐧/ⓣⓞⓚⓔⓝ/töken/pässword
  const raw = normalizeConfusableText(key).replace(/passw0rd/gi, 'password');
  // 架构收敛：键名先归一（leet/复数/分隔）再判定，枚举变体不再逐个补；
  // pa55word/p@55w0rd 的 5->s、4->a、7->t 同口径。原形与 deleet 形双候选，
  // 防 pin123 这类尾数字被 deleet 吃掉后漏判。
  const deleet = (t) => t.replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e')
    .replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't')
    .replace(/@/g, 'a').replace(/\$/g, 's').replace(/!/g, 'i');
  const rawParts = raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9@$!]+/)
    .filter(Boolean)
    .map((p) => p.toLowerCase());
  const parts = [...new Set([
    ...rawParts.map((p) => p.replace(/\d+$/, '')),
    ...rawParts.map((p) => deleet(p)),
    ...rawParts.map((p) => deleet(p).replace(/\d+$/, '')),
  ])];
  const joinedRaw = rawParts.map((p) => deleet(p)).join('');
  const joined = joinedRaw.length > 4 ? joinedRaw.replace(/s$/, '') : joinedRaw;
  const joinedAlt = rawParts.join('').replace(/\d+$/, '');
  if (SENSITIVE_PARTS.has(joined) || SENSITIVE_PARTS.has(joinedAlt) ||
      joined === 'key' || joined === 'pass') return true;
  if (/passcode|accountnumber|creditcard|iban|magiclink|decryptionkey|keyfile|fullname|dateofbirth|taxid|nationalid|apikey|sharecode|boundphone|accesskey|privatekey|sessionid|verificationcode|otpcode|authcode|webhookurl|encryptionkey|masterkey|licensekey|sshkey|refreshtoken|homeaddress|realname|passport|openid|unionid|socialsecurity/.test(joined)) return true;
  // 第九轮 H5：*Key 加密语境复合键与 key 材料类（sortKey/cacheKey/
  // primaryKey 等业务键不入表，monkey/keyboard 单词不误杀）
  if (/keystore|keymaterial|encryptionmaterial|cryptomaterial|keypair|keyblob/.test(joined)) return true;
  // batch21 A-H9：kmsKey/dataKey/wrappedKey/dek/kek 敏感
  if (['dek','kek','kmskey','datakey','wrappedkey','wrappingkey','keyencryptionkey',
      'masterkey','rootkey','envelopekey'].includes(joined)) return true;
  if (/(kms|wrapped|wrapping|envelope|master|root)key/.test(joined)) return true;
  // batch24a H2：连接串类复合键（databaseUrl/redisUrl/mongoUri/
  // connectionString/任意 *ConnectionString）与云/无线 *Key
  if (/(database|redis|mongo|mongodb|amqp|mysql|postgres|postgresql|jdbc|dsn|connection)(url|uri|string|str)$/.test(joined) ||
      joined.endsWith('connectionstring') || joined === 'connectionstring')
    return true;
  if (/(gcp|azure|wifi|cloud|serviceaccount|preshared|ca|cert|tls|ssl|wpa2?|wep|bitlocker|filevault|luks|decrypt|encrypt|cipher|crypto|consumer|product|registration|mac|bluetooth)key$/.test(joined) ||
      /(cert|key|ca)pem$/.test(joined)) return true;
  if (/(gpg|pgp|tls|ssl|cert|certificate|wallet|encryption|decryption|signing|vault|activation|rsa|aes|hmac|seed|mnemonic|credential|session|auth|device|host|client|server|user|account|recovery|backup)key/.test(joined)) return true;
  if (/key(material|store|pair|file|data|blob|bytes|pem|der)/.test(joined)) return true;
  if (parts.includes('material') &&
      parts.some((p) => ['key', 'encryption', 'crypto', 'secret', 'credential'].includes(p))) return true;
  if (/(token|secret|password|phone|email|credential)s?$/.test(joined)) return true;
  // batch22 H3 复合键词干：去 value/val/data 等后缀后按词干判定
  // （passWordValue/clientIdValue/securityCodeValue/passVal/credValue）
  for (const base of [joined, joinedAlt]) {
    let stem = base;
    for (let i = 0; i < 3; i++) {
      if (SENSITIVE_PARTS.has(stem) || stem === 'pass' || stem === 'key')
        return true;
      if (/(password|passphrase|bankcard|idcard|identitycard|clientid|userid|deviceid|bankaccount|cardnumber|accountno|securitycode|logincode|confirmationcode|driverslicense|driverlicense|licensenumber|vehicleplate|licenseplate|platenumber|geolocation|taxnumber|customerid|memberid|assertion|token|secret|credential|privatekey|apikey)/.test(stem))
        return true;
      const next = stem.replace(/(value|val|data|text|str|info|detail)s?$/, '');
      if (next === stem) break;
      stem = next;
    }
    if (SENSITIVE_PARTS.has(stem) || stem === 'pass') return true;
  }
  return parts.some((p) => SENSITIVE_PARTS.has(p) || SENSITIVE_PARTS.has(p.replace(/s$/, '')));
}

const isPresenceFlag = (key, value) =>
  (typeof value === 'boolean' && /^(has|is)[A-Z_]/.test(String(key ?? ''))) ||
  // 模块11 FD052/FD078：已掩码手机号是设计内展示字段，只放行严格掩码
  // 形态（138****5678）或 null；原始号码/任意字符串仍剥离。
  ((key === 'boundPhone' || key === 'masked') &&
    (value === null || /^\d{3}\*{4}\d{4}$/.test(String(value))));

// 文本级脱敏：顶层标量、错误消息、日志里夹带的凭据形态一律抹掉。
export function redactText(value) {
  // 与信封/敏感键同口径 Unicode 归一（NFKC+去重音+同形字+零宽）：
  // 𝐭𝐨𝐤𝐞𝐧:/töken: 与 token: 同等脱敏。
  let s = normalizeConfusableText(value ?? '')
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/　/g, ' ').replace(/\u00ad/g, '');
  // 编码形态先解码再判定：JSON unicode 转义键 pass\u0077ord、token%3A、
  // password&#61; 等分隔符编码不绕过标签规则。
  s = s.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  s = s.replace(/\b(password|passwd|pwd|passphrase|token|secret|cookie|authorization|api[_-]?key|session|otp|passcode|credential)(?:%3[ad]|&#0*61;|&#0*58;|&equals;|&colon;)/gi, '$1:');
  // batch21 A-H9：转义 JSON {\"password\":\"x\"} / \'token\':\'x\' 脱敏
  s = s.replace(/(\\["']?(?:password|passwd|pwd|passphrase|token|secret|api[_-]?key|access[_-]?key|private[_-]?key|credential|authorization|cookie|session|otp|passcode|kms[_-]?key|data[_-]?key|wrapped[_-]?key|dek|kek)\\["']?\s*[:=]\s*\\["'])[^\\"']*(\\["'])/gi, '$1•••$2');
  s = s.replace(/(\\["'](?:password|passwd|pwd|passphrase|token|secret|api[_-]?key|credential|authorization|cookie|session|otp|passcode)\\["']\s*[:=]\s*)[^\s,;，；&}]+/gi, '$1•••');
  // batch22 H4：百分号/HTML 实体编码标签解码后判定（pass%77ord/
  // %70assword/pass&#119;ord/password%253A…），leet 标签归一。
  // 18号性能:无[:=]时标签解码正则不可能命中,长串上逐位回溯
  // (32000 a 实测数百ms)——前置守卫跳过,语义不变。
  if (/[:=]/.test(s)) s = s.replace(/([A-Za-z0-9%&#;]{3,80})(?=\s*[:=])/g, (tok) => {
    let d = tok;
    for (let i = 0; i < 3; i++) {
      const next = d.replace(/%([0-9a-fA-F]{2})/g,
          (_, h) => String.fromCharCode(parseInt(h, 16)))
        .replace(/&#x([0-9a-fA-F]+);/gi,
          (_, h) => String.fromCharCode(parseInt(h, 16)))
        .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
      if (next === d) break;
      d = next;
    }
    return /^[A-Za-z][A-Za-z0-9_-]*$/.test(d) ? d : tok;
  });
  s = s.replace(/\b(password|passwd|pwd|passphrase|token|secret|credential|api[_-]?key)%253[ad]/gi, '$1:');
  // batch28a：多层百分号编码凭据形态（Bearer%20X、Authorization%253A
  // Bearer X、password%2525253DX）——有限层解码标签/分隔符后按明文
  // 口径脱敏，不整段解码正文（防误伤合法 % 编码文本）。
  for (let i = 0; i < 4; i++) {
    const next = s
      .replace(/\b(Bearer|Basic)(?:%20|%2520|%252520|\+)([A-Za-z0-9._~+/=-]{4,})/gi, '$1 •••')
      .replace(/\b(authorization|password|passwd|pwd|passphrase|token|secret|credential|api[_-]?key)(?:%3[ad]|%253[ad]|%25253[ad]|%2525253[ad]|&#37;3[ad]|&#x25;3[ad])\s*/gi, '$1:')
      .replace(/\b(authorization\s*:\s*)(?:Bearer|Basic)(?:%20|\s+)[^\s,;]+/gi, '$1•••');
    if (next === s) break;
    s = next;
  }
  s = s.replace(/\bpassw0rd\b/gi, 'password').replace(/\bp@ssw0rd\b/gi, 'password')
    .replace(/\bpa55word\b/gi, 'password').replace(/\bt0ken\b/gi, 'token')
    .replace(/\bs3cret\b/gi, 'secret').replace(/\bsecr3t\b/gi, 'secret');
  // 裸令牌形态（hf_/npm_/dop_v1_/SG./xapp-1-/ya29./Telegram bot）
  s = s.replace(/\b(?:hf_[A-Za-z0-9]{8,}|npm_[A-Za-z0-9]{8,}|dop_v1_[A-Za-z0-9]{8,}|SG\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}|xapp-1-[A-Za-z0-9-]{8,}|ya29\.[A-Za-z0-9_-]{8,}|shpat_[A-Za-z0-9]{8,}|pypi-[A-Za-z0-9_-]{8,}|gsk_[A-Za-z0-9]{8,}|r8_[A-Za-z0-9]{8,}|xai-[A-Za-z0-9]{8,})\b/g, '•••');
  s = s.replace(/\b\d{8,10}:[A-Za-z0-9_-]{30,}\b/g, '•••');
  // batch23 M3：身份证空格分隔任意分组（6-8-4/4-4-4-4-2 等）全段抹除，
  // 不被卡号分组规则截断留尾段
  s = s.replace(/(?<!\d)(?:\d{2,8} ){2,5}\d{1,7}[\dXx](?![\dXx])/g, (m) => {
    const digits = m.replace(/[^0-9Xx]/g, '');
    return digits.length === 18 ? '•••身份证•••' : m;
  });
  // base64 编码的 password:/token: 等凭据串
  s = s.replace(/\b[A-Za-z0-9+/]{16,8192}={0,2}\b/g, (m) => { // batch27a 超长串不整段解码（大文本耗时）
    try {
      const d = typeof atob === 'function' ? atob(m)
        : Buffer.from(m, 'base64').toString('utf8');
      return /(password|passwd|token|secret|credential|api[_-]?key)\s*[:=]/i.test(d)
        ? '•••' : m;
    } catch { return m; }
  });
  // publicKey/privateKey 多 token 值整段到行尾（ssh-rsa AAA…）
  s = s.replace(/\b(publicKey|privateKey|public[\s_-]key|private[\s_-]key)\b(\s*[:=]\s*)[^\r\n;；]+/gi, '$1$2•••');
  // Slack webhook 全 URL 脱敏（hooks.slack.com/services/T../B../secret）
  s = s.replace(/https?:\/\/hooks\.slack\.com\/[^\s"'<>]+/gi, '•••webhook•••');
  s = s.replace(/\bhooks\.slack\.com\/services\/[^\s"'<>]+/gi, '•••webhook•••');
  // pass-word/pass_word/pass phrase 归一为 password/passphrase
  s = s.replace(/\bpass[\s_-]+word\b/gi, 'password')
    .replace(/\bpass[\s_-]+phrase\b/gi, 'passphrase');
  // 中文标签空格形态：密 码/验 证 码/校 验 码 等去空格后按标签脱敏
  for (const label of ['密码','口令','验证码','校验码','通行码','密匙','密钥','秘钥','令牌',
    '身份证号','银行卡号','手机号','手机号码','电话号码','联系电话','电子邮件','居住地址',
    '家庭住址','出生年月','证件号码','真实姓名','姓名','授权码','动态码','安全码','账号','微信号','短信码'])
    s = s.replace(new RegExp(label.split('').join('\\s*'), 'g'), label);
  // PEM 最先，大小写/PGP 变体
  s = s.replace(/-----BEGIN[^-----]{0,60}PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END[^-----]{0,60}PRIVATE KEY(?: BLOCK)?-----|$)/gi, '•••私钥•••');
  // Authorization/Cookie 整段（scheme 与多项 cookie 不截断）
  s = s.replace(/\b(authorization\s*[:=]\s*)[^\r\n]+/gi, '$1•••');
  s = s.replace(/\b(cookie\s*[:=]\s*)[^\r\n]+/gi, '$1•••');
  s = s.replace(/\bBasic\s+[A-Za-z0-9+/=]{4,}/gi, 'Basic •••');
  s = s.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer •••');
  s = s.replace(/\b(?:sk-[A-Za-z0-9_-]{8,}|sk_(?:live|test)_[A-Za-z0-9]{8,}|rk_(?:live|test)_[A-Za-z0-9]{8,}|whsec_[A-Za-z0-9]{8,}|glpat-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{8,}|gho_[A-Za-z0-9]{8,}|github_pat_[A-Za-z0-9_]{8,}|(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{8,}|AIza[A-Za-z0-9_-]{8,})\b/g, '•••');
  s = s.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\b/g, '•••');
  // 带空格/引号口令：password 后整段到行尾或分隔符
  // password/secret/passphrase/recovery phrase 冒号后多词整段到行尾
  s = s.replace(/\b(password|passwd|pwd|passphrase|secret|recovery\s+phrase|seed\s+phrase|mnemonic)\b(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\r\n;；]+)/gi, '$1$2•••');
  s = s.replace(/(密码|口令|密匙|密钥|秘钥|令牌)(\s*[:：=]\s*)(?:"[^"]*"|'[^']*'|[^\r\n;；]+)/g, '$1$2•••');
  s = s.replace(
    /\b(api[_-]?key|access[_-]?key|auth(?:orization)?|session(?:id)?|cookie|sharecode|webhook(?:url)?|token|secret|dsn|credential|otp(?:code)?|verification(?:[_-]?code)?|passcode|mfa|sms|account[_-]?number|bank[_-]?account(?:[_-]?number)?|credit[_-]?card(?:[_-]?number)?|iban|seed(?:\s+phrase)?|mnemonic|magic[_-]?link|decryption[\s_-]?key|key[\s_-]?file|refresh[\s_-]?token|signing[\s_-]?key|private[\s_-]?key|client[\s_-]?secret|phone|mobile|bound[_-]?phone|sms[_-]?code|verify[_-]?code|captcha|csrf|signature|sign|hmac|salt|cvv2?|pin)\b(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;，；&]+)/gi,
    '$1$2•••',
  );
  s = s.replace(/\b(recovery|backup|security|login|confirmation|authenticator|verification|one[\s_-]?time)[\s_-]?code\b(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;，；&]+)/gi, '$1 code$2•••');
  // 第九轮 H5：*Key/key 材料类文本标签
  s = s.replace(/\b((?:gpg|pgp|tls|ssl|cert|certificate|wallet|encryption|decryption|signing|master|ssh|license|activation|vault|kms|data|wrapped|wrapping|envelope|root|api|access|private|public|secret|session|auth|client|server|host|device|account|user|recovery|backup|wpa2?|wep|bitlocker|filevault|luks|decrypt|encrypt|cipher|crypto|consumer|product|registration|mac|bluetooth)[\s_.-]?key|key[\s_-]?(?:material|store|pair|file|blob)|encryption[\s_-]?material|dek|kek)\b(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;，；&]+)/gi, '$1$2•••');
  // 空格分隔 *Key 标签无冒号：api Key abc / kms Key abc
  s = s.replace(/\b((?:api|kms|data|wrapped|gpg|tls|cert|wallet|encryption|master|ssh|access|private|secret)[\s_.-]key)(\s+)\S+/gi, '$1$2•••');
  s = s.replace(/\b(dek|kek)(\s+)\S+/gi, '$1$2•••');
  // api.key / confirm 标签
  s = s.replace(/\b(api\.key|confirm(?:ation)?(?:[_-]?code|[_-]?token)?)(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;，；&]+)/gi, '$1$2•••');
  s = s.replace(/\b(recovery|backup|security|login|confirmation|authenticator) code(\s+)\S+/gi, '$1 code$2•••');
  // 中文标签形态：密码/验证码/密钥/令牌/身份证号等后整值抹除（致命项）
  s = s.replace(/(通讯地址|联系地址|户籍地址|收货地址|家庭地址|居住地址|家庭住址|住址)(\s*[:：=]\s*)[^\r\n;；]+/g, '$1$2•••');
  s = s.replace(/(密码|口令|验证码|校验码|通行码|密匙|密钥|秘钥|令牌|身份证号?|证件号码|证件号|银行卡号?|社保卡号|社保号?|护照号?|手机号|手机号码|电话号码|联系电话|家庭电话|邮箱|电子邮件|真实姓名|姓名|出生年月|私钥|授权码|动态码|安全码|账号|账户号码|微信号?|支付宝账号|支付宝|短信码|密保问题|密保答案|联系方式|车牌号|QQ号)(\s*[:：=是为]\s*)(?:"[^"]*"|'[^']*'|[^\s,;，；&]+)/g, '$1$2•••');
  s = s.replace(/\b(cred|creds|credValue|assertion|samlAssertion|clientAssertion|username|telegramId|telegramBot|wechat|qq|licensePlate|plateNumber|driverLicense|gps|geoLocation|coordinates|taxNumber|customerId|memberId)\b(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;，；&]+)/gi, '$1$2•••');
  s = s.replace(/(密码|口令|验证码|校验码|通行码|密匙|密钥|秘钥|令牌|身份证号?|证件号码|银行卡号?|手机号|联系电话|电子邮件|居住地址|姓名|出生年月|账号|微信号|短信码)(\s+)(?!(?:是|为)(?:\s|$))[^\s,;，；&]+/g, '$1$2•••');
  s = s.replace(/(【(?:密码|口令|验证码|密钥|令牌|账号|微信号|短信码)】\s*)[^\s,;，；&]+/g, '$1•••');
  s = s.replace(/\b(seed\s+phrase|mnemonic)(\s*[:=]\s*)[^\r\n;；]+/gi, '$1$2•••');
  s = s.replace(/((?:密码|口令)\s*(?:是|为)\s*)[^\r\n;；]+/g, '$1•••');
  // verification code 空格/连字符形态 + pass= + ssn/passport/openid/real name/home address
  s = s.replace(/\b(verification[\s_-]?code|verify[\s_-]?code|sms[\s_-]?code|one[\s_-]?time[\s_-]?code|pass|ssn|passport(?:[\s_-]?(?:no|number))?|openid|unionid|real[\s_-]?name|home[\s_-]?address|social[\s_-]?security(?:[\s_-]?number)?)\b(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s;；&]+)/gi, '$1$2•••');
  s = s.replace(/\b(verification code|verify code|sms code|one time code)(\s+)\S+/gi, '$1$2•••');
  s = s.replace(/\b(keytab|kubeconfig|netrc|pgpass|htpasswd|keychain)(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;，；&]+)/gi, '$1$2•••');
  // batch26a：助记词/种子词整段（seed words:/mnemonic phrase: 后多词到行尾）
  s = s.replace(/\b(seed\s+words?|mnemonic\s+phrase|seed\s+phrase|recovery\s+phrase)(\s*[:=]\s*)[^\r\n;；]+/gi, '$1$2•••');
  // batch26a：CLI 凭据形态（sshpass/mysql/curl -u/docker login/aws configure）
  s = s.replace(/\bsshpass\s+-p\s*(?:"[^"]*"|'[^']*'|\S+)/gi, 'sshpass -p •••');
  s = s.replace(/\b(mysql|mysqldump|mariadb)\b([^\r\n;]*?)\s-p\s*(?:"[^"]*"|'[^']*'|\S+)/gi, '$1$2 -p•••');
  s = s.replace(/\bcurl\b([^\r\n;]*?)\s(?:-u|--user)(?:\s+|=)([^:\s"']+):(?:"[^"]*"|'[^']*'|\S+)/gi, 'curl$1 -u $2:•••');
  s = s.replace(/\bdocker\s+login\b([^\r\n;]*?)\s(?:-p|--password)(?:\s+|=)(?:"[^"]*"|'[^']*'|\S+)/gi, 'docker login$1 -p •••');
  s = s.replace(/\b(aws\s+configure\s+set\s+(?:aws_secret_access_key|aws_session_token))\s+(?:"[^"]*"|'[^']*'|\S+)/gi, '$1 •••');
  s = s.replace(/\bhtpasswd\s+-b\s+(\S+)\s+(\S+)\s+(?:"[^"]*"|'[^']*'|\S+)/gi, 'htpasswd -b $1 $2 •••');
  // batch27a：通用 CLI 长选项口令（gpg --passphrase X/--token X 等空格形；
  // --password-stdin 是标志不带值不误伤）+ redis-cli/压缩工具口令形态
  s = s.replace(/--(password|passphrase|token|secret|api-key|access-key|vault-password)(?!-stdin)(?:\s+|=)(?:"[^"]*"|'[^']*'|\S+)/gi, '--$1 •••');
  s = s.replace(/\bredis-cli\b([^\r\n;]*?)\s(?:-a|--pass)(?:\s+|=)(?:"[^"]*"|'[^']*'|\S+)/gi, 'redis-cli$1 -a •••');
  s = s.replace(/\bzip\b([^\r\n;]*?)\s-P\s*(?:"[^"]*"|'[^']*'|\S+)/gi, 'zip$1 -P •••');
  s = s.replace(/\b(7z|rar)\b([^\r\n;]*?)\s-p(?:"[^"]*"|'[^']*'|\S+)/gi, '$1$2 -p•••');
  s = s.replace(/(--password-stdin\s*<<<\s*)(?:"[^"]*"|'[^']*'|\S+)/gi, '$1•••');
  // 自然语言形态：password is X / token is X / 验证码是123456（整值抹除，防半脱敏）
  s = s.replace(/\b(password|passwd|pwd|secret|token|otp|api[_-]?key)\s+(?:is|was)\s+\S+/gi, '$1 is •••');
  s = s.replace(/\b(refresh[\s_-]?token|signing[\s_-]?key|private[\s_-]?key|client[\s_-]?secret|access[\s_-]?token|api[\s_-]?key|passcode)\s+(?:is\s+)?\S+/gi, '$1 •••');
  s = s.replace(/(验证码\s*(?:是|为)\s*)\d{4,8}\b/g, '$1•••');
  // batch24a M4：code/verification is 123456 自然语言验证码
  s = s.replace(/\b(code|verification|otp|pin)\s+(?:is|was)\s+\d{4,8}\b/gi, '$1 is •••');
  s = s.replace(/\b(password|passwd|pwd|secret|token)%3[dD][^\s&]+/gi, '$1=•••');
  if (/\[at\]|\(at\)|\{at\}/i.test(s)) s = s.replace(/[A-Za-z0-9._%+-]{1,64}\s*(?:\[at\]|\(at\)|\{at\})\s*[A-Za-z0-9-]+(?:\s*(?:\[dot\]|\(dot\)|\{dot\}|\.)\s*[A-Za-z]{2,24})+/gi, '•••邮箱•••');
  s = s.replace(/(https?:\/\/[^\s/]+\/(?:sharecode|share|webhook|hooks?|token|auth|session|password-reset|reset-password|reset|verify|magic-link|invite|activate|confirm|confirmation|sso|oauth|callback|login)\/)(?:[^\s/?#]+)(?:\/[^\s/?#]+)*/gi, '$1•••');
  // sso/confirm URL 查询与路径尾段
  s = s.replace(/(https?:\/\/[^\s]*\/(?:sso|confirm|confirmation|oauth)(?:\/[^\s/?#]+)*[?&](?:code|token|state|ticket|assertion|saml)[^=\s]*=)[^&\s]+/gi, '$1•••');
  s = s.replace(/(^|[^A-Za-z0-9])((?:\/[^\s/]+)*\/(?:hooks?|webhook)\/)[^\s/?#]+/gi, '$1$2•••');
  // Amex 4-6-5 / 点分卡号 4111.1111.1111.1111
  s = s.replace(/(?<!\d)\d{4}[ .-]\d{6}[ .-]\d{5}(?!\d)/g, '•••卡号•••');
  s = s.replace(/(?<!\d)(?:\d{4}\.){3}\d{4,7}(?!\d)/g, '•••卡号•••');
  // 空格分隔卡号/身份证（4-4-4-4 等分组）
  s = s.replace(/(?<!\d)(?:\d{4}[ ]){3}\d{4,7}(?!\d)/g, '•••卡号•••');
  // batch24a M4：下划线/斜杠分组卡号同口径
  s = s.replace(/(?<!\d)(?:\d{4}[_/]){3}\d{4,7}(?!\d)/g, '•••卡号•••');
  s = s.replace(/(?<!\d)(?:\d{4}-){3}\d{4,7}(?!\d)/g, '•••卡号•••');
  s = s.replace(/(?<!\d)\d{4}(?:-\d{4}){2}-\d{1,7}(?!\d)/g, '•••卡号•••');
  s = s.replace(/(?<!\d)\d{6}[ ]\d{8}[ ]\d{3}[\dXx](?!\d)/g, '•••身份证•••');
  // 空格分隔形态 password/secret/cookie/authorization XXX（is/was 形态已先行处理）
  s = s.replace(/\b(password|passwd|pwd|secret|cookie|authorization)(\s+)(?!is\b|was\b)\S+/gi, '$1$2•••');
  // 空格分隔形态 session xxx / x-api-key xxx / otp 123456 / 验证码 123456
  s = s.replace(/\b(session|token|x-api-key|api[_-]?key|otp|sms[_-]?code|验证码)(\s+)\S+/gi, '$1$2•••');
  s = s.replace(/(验证码\s*[:：]?\s*)\d{4,8}\b/g, '$1•••');
  // 账户/会话标识文本标签形态脱敏（结构化绑定核对不受影响）
  s = s.replace(/([\"']?\b(?:account[_-]?id|uuid|guid|session[_-]?uuid)\b[\"']?\s*[:=]\s*)(?:\"[^\"]*\"|'[^']*'|[^\s,;，；&]+)/gi, '$1•••');
  s = s.replace(/\b(recovery|backup|security answer|mother maiden name|imei|imsi|latitude|longitude|authenticator|client[_-]?id|user[_-]?id)\b(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;，；&]+)/gi, '$1$2•••');
  s = s.replace(/\b(uuid|guid)(\s+)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '$1$2•••');
  // URL 查询串敏感参数（含 key/sign/signature/code）
  s = s.replace(/([?&](?:sharecode|token|api[_-]?key|auth|session|cookie|otp|phone|webhook|key|sign|signature|code|csrf|secret|password|verification|passcode|mfa|sms|magic[_-]?link)=)[^&\s]+/gi, '$1•••');
  s = s.replace(/https?:\/\/[^\s]*\/(?:open-apis\/bot|webhook)[^\s]*/gi, '•••webhook•••');
  s = s.replace(/(https?:\/\/)[^@\s/:]+:[^@\s/]+@/gi, '$1•••@');
  // batch24a H2：任意 scheme 连接串凭据（postgres/redis/mongo/
  // amqp/ftp/mysql 等 scheme://user:pass@ 与 scheme://:pass@）
  s = s.replace(/\b([a-z][a-z0-9+.-]{1,30}:\/\/)[^@\s/:]*:[^@\s/]+@/gi, '$1•••@');
  s = s.replace(/(https?:\/\/[^\s/]+\/(?:token|auth|session|hooks?)\/)[^\s/?#]+/gi, '$1•••');
  // JSON/复合键（有界量词防二次回溯）
  if (/[:=]/.test(s)) s = s.replace(
    /(["']?[A-Za-z0-9_-]{0,48}?(?:token|secret|password|passwd|pwd|passcode|verification|mfa|sms|iban|mnemonic|seed|accountnumber|creditcard|magiclink|api[_-]?key|access[_-]?key|private[_-]?key|credential|authorization|cookie|session|sharecode|webhook|otp|phone|mobile|dsn|bearer|jwt|signature|sign|hmac|salt|cvv|pin|captcha|csrf|phpsessid|connect\.sid|assertion|clientid|userid|deviceid|securitycode|logincode|confirmationcode|bankcard|idcard|cardnumber|accountno|vehicleplate|licenseplate|platenumber|driverslicense|driverlicense|licensenumber|geolocation|taxnumber|customerid|memberid|passphrase)[A-Za-z0-9_-]{0,48}["']?(?:\[\d+\])?\s*[:=]\s*["']?)[^\s;；&"']+/gi,
    '$1•••',
  );
  if (s.includes('@')) s = s.replace(/[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,128}\.[A-Za-z]{2,24}/g, '•••邮箱•••');
  // batch21 M7：裸 UUID 脱敏（结构化 accountId 值位保留口径不变，文本层抹除）
  s = s.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '•••uuid•••');
  // 13-15 位卡号 Luhn 校验通过才脱敏（Amex 15/Visa 13 等），普通长数字不误杀
  s = s.replace(/(?<!\d)\d{13,15}(?!\d)/g, (m) => {
    let sum = 0, alt = false;
    for (let i = m.length - 1; i >= 0; i--) {
      let d = Number(m[i]);
      if (alt) { d *= 2; if (d > 9) d -= 9; }
      sum += d; alt = !alt;
    }
    return sum % 10 === 0 ? '•••卡号•••' : m;
  });
  // 身份证 18 位 / 银行卡 16-19 位连续数字
  s = s.replace(/(?<!\d)\d{17}[\dXx](?!\d)/g, '•••身份证•••');
  s = s.replace(/(?<!\d)\d{16,19}(?!\d)/g, '•••卡号•••');
  s = s.replace(/(?<!\d)(?:\+?86|0086)?[\s.\-_/]?\(?1[3-9]\d\)?[\s.\-_/]?\d{4}[\s.\-_/]?\d{4}(?!\d)/g, '•••手机号•••');
  s = s.replace(/(?<!\d)0\d{2,3}[-\s]\d{7,8}(?!\d)/g, '•••座机•••');
  s = s.replace(/\+1[\s.-]?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?!\d)/g, '•••电话•••');
  // 国际电话 +44 20 7946 0958 等：+国家码后 7-14 位数字（分隔符不限）
  s = s.replace(/\+\d{1,3}(?:[\s.-]?\(?\d+\)?){2,5}(?!\d)/g, (m) => {
    const digits = m.replace(/\D/g, '');
    return digits.length >= 8 && digits.length <= 15 ? '•••电话•••' : m;
  });
  return s;
}

export const isSensitiveScalar = (value) =>
  (typeof value === 'string' && redactText(value) !== value) ||
  ((typeof value === 'number' || typeof value === 'bigint') &&
    /^(?:1[3-9]\d{9}|\d{17}[\dXx]|\d{16,19})$/.test(String(value)));

export function maskSensitiveValue(value) {
  if (value === null || value === undefined || value === '' || Object.is(value, false) ||
      value === 0 || (Array.isArray(value) && !value.length) ||
      (value && typeof value === 'object' && !Object.keys(value).length) ||
      (typeof value === 'number' && !Number.isFinite(value)) ||
      (typeof value === 'string' && ['', 'null', 'undefined', 'none', '未绑定', '-']
        .includes(value.trim().toLowerCase()))) return '—';
  return '已绑定（脱敏）';
}

// 键位秘密判定（第九轮 H5，普通对象与 Map 共用）：键本身是秘密值
// （邮箱/手机/卡号/令牌形态、长 hex、uuid、长随机串）时键也要脱敏，
// 不能只脱敏值把秘密留在键位。股票代码/短业务键不受影响。
export function isSecretLikeKey(key) {
  const ks = String(key);
  if (isSensitiveKey(key)) return true;
  return isSecretValueKey(key);
}
// 键本身是秘密值形态（区别于 password 等敏感键名）
function isSecretValueKey(key) {
  const ks = String(key);
  if (redactText(ks) !== ks) return true;
  if (/^[0-9a-fA-F]{16,}$/.test(ks)) return true; // hex 键（md5/sha/随机 hex）
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ks)) return true;
  // batch22 中风险：字母数字高频交替随机串键（a1b2c3…）、长连续
  // 字母序/低元音随机串键判 secret-like；camelCase 业务键不误杀。
  if (/^[A-Za-z0-9]{14,}$/.test(ks) && /[A-Za-z]/.test(ks) && /\d/.test(ks)) {
    let transitions = 0;
    for (let i = 1; i < ks.length; i++)
      if (/\d/.test(ks[i]) !== /\d/.test(ks[i - 1])) transitions++;
    if (transitions >= 6) return true;
  }
  if (/^[a-z]{16,}$/.test(ks) || /^[A-Z]{16,}$/.test(ks)) {
    const lower = ks.toLowerCase();
    let seq = 1, maxSeq = 1;
    for (let i = 1; i < lower.length; i++) {
      seq = lower.charCodeAt(i) === lower.charCodeAt(i - 1) + 1 ? seq + 1 : 1;
      maxSeq = Math.max(maxSeq, seq);
    }
    const vowels = (lower.match(/[aeiou]/g) || []).length;
    if (maxSeq >= 8 || vowels / lower.length < 0.15) return true;
  }
  if (/^[A-Za-z0-9][A-Za-z0-9_-]{11,}$/.test(ks) && /[A-Za-z]/.test(ks) &&
      /\d/.test(ks) &&
      // 全大写+数字（FAKESECRET123 形）或长混合随机串；camelCase 业务键
      // （pattern6Count 形，含小写且较短）不误杀
      ((/[A-Z]/.test(ks) && !/[a-z]/.test(ks)) ||
       (ks.length >= 20 && /[A-Z]/.test(ks) && /[a-z]/.test(ks)) ||
       (ks.length >= 20 && /[-_]/.test(ks)))) return true;
  return false;
}

// 结构剥离：敏感键整键删除（持久化/视图模型用），递归处理数组与嵌套对象，防循环。
export function stripSensitive(value, seen = new WeakSet(), depth = 0) {
  // batch28a：共享 DAG 指数展开 DoS（d14 实测 11.8s）——完成态 memo
  // 按对象缓存净化结果，共享子图只展开一次；祖先环仍走 seen 返回
  // {}/[]。memo 仅本顶层调用内有效，不跨调用缓存（防状态污染）。
  if (depth === 0 && value && typeof value === 'object')
    return stripSensitiveInner(value, seen, depth, new WeakMap());
  return stripSensitiveInner(value, seen, depth, null);
}
function stripSensitiveInner(value, seen = new WeakSet(), depth = 0, memo = null) {
  if (typeof value === 'string') return redactText(value);
  if (typeof value === 'function' || typeof value === 'symbol') return undefined;
  if (typeof value === 'bigint' || typeof value === 'number')
    return isSensitiveScalar(value) ? '•••' : value;
  if (depth > 100) return '•••过深•••';
  if (Array.isArray(value)) {
    if (memo?.has(value)) return memo.get(value);
    if (seen.has(value)) return [];
    seen.add(value);
    const out = value.map((v) => stripSensitiveInner(v, seen, depth + 1, memo));
    seen.delete(value);
    memo?.set(value, out);
    return out;
  }
  if (value && typeof value === 'object') {
    if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return '•••二进制•••';
    if (value instanceof Date) return new Date(value.getTime());
    if (value instanceof Map)
      return [...value.entries()].map(([k, v]) => {
        const ks = String(k);
        // 秘密值形态键只掩键、值递归剥离；敏感键名掩键+值
        return [isSecretLikeKey(k) ? '•••' : stripSensitiveInner(ks, seen, depth + 1, memo),
          isSensitiveKey(k) && !isSecretValueKey(k) ? '•••'
            : stripSensitiveInner(v, seen, depth + 1, memo)];
      });
    if (value instanceof Set)
      return [...value].map((v) => stripSensitiveInner(v, seen, depth + 1, memo));
    if (memo?.has(value)) return memo.get(value);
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
      // 第九轮 H5：普通对象键位秘密（{<令牌/邮箱/hex>: v}）键掩码，
      // 与 Map 同口径；值仍递归剥离。
      const outKey = isSecretLikeKey(k) ? '•••' : k;
      let v; try { v = value[k]; } catch { out[outKey] = '•••'; continue; }
      out[outKey] = stripSensitiveInner(v, seen, depth + 1, memo);
    }
    seen.delete(value);
    memo?.set(value, out);
    return out;
  }
  return value;
}
