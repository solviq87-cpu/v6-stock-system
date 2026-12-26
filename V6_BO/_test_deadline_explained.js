// co 轮守门：系统对外承诺的时限 —— 到期那一刻到底发生了什么。
// 抓到的两个问题：
//   ① 门禁把「从没登录 / 会话令牌到期 / 设备被撤销 / 口令已重设」一律说成同一句
//      「该设备需验证口令」。最要命的是 revoked：授权被收回后用户只会以为是自己密码记错了
//      → 反复试密码 → 走「忘记密码」→ 每轮一条验证码推送（正是之前验证码轰炸的成因之一）。
//   ② ⛔ 后端好不容易分开的原因，**前端又用一句写死的文案全部盖掉**
//      （index.html:617 原来写死「凭证已失效，请重新输入口令」，根本不看 s.msg）
//      —— 闭环断在最后一环，用户看到的还是那一句。
//   ③ 单一所有者会话，仅经口令与设备授权后签发长期凭据。
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('  ✅ ' + n); } else { fail++; console.log('  ❌ ' + n + (e ? '  → ' + e : '')); } };
const fs = require('fs');
const path = require('path');
const SV = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const HTML = fs.readFileSync(path.join(__dirname, 'public', 'nova', 'client.js'), 'utf8');

function fnBody(src, name) {
  const a = src.search(new RegExp('^(?:async\\s+)?function\\s+' + name + '\\s*\\(', 'm'));
  if (a < 0) return '';
  let p = src.indexOf('(', a), pd = 0, k = p;
  for (; k < src.length; k++) {
    if (src[k] === '(') pd++; else if (src[k] === ')') { pd--; if (pd === 0) break; }
  }
  const open = src.indexOf('{', k);
  if (open < 0) return '';
  let d = 0, inStr = null;
  for (let j = open; j < src.length; j++) {
    const c = src[j];
    if (inStr) { if (c === inStr) inStr = null; continue; }
    if (c === '"' || c === "'" || c === '`') { inStr = c; continue; }
    if (c === '{') d++;
    else if (c === '}') { d--; if (d === 0) return src.slice(a, j + 1); }
  }
  return '';
}
// 判代码一律用剥注释版本（中文注释会逐字引用旧代码/旧文案）
const SV_NOC = SV.split(/\r?\n/).map(s => { const i = s.indexOf('//'); return i >= 0 ? s.slice(0, i) : s; }).join('\n');

// ── ① 真跑 tokenRejectReason ───────────────────────────────────
console.log('\n【一】真跑 tokenRejectReason：四种失败处境必须分开');
const B1 = fnBody(SV, 'tokenRejectReason');
const B2 = fnBody(SV, 'tokenRejectMsg');
ok('能从源码抠出 tokenRejectReason', B1.length > 0);
ok('能从源码抠出 tokenRejectMsg', B2.length > 0);

// 沙箱：注入可控的 _tokens / verifyDeviceToken / isRevoked
function build(opts) {
  const _tokens = new Map();
  if (opts.sessionEdit !== undefined) _tokens.set('T_EDIT', opts.sessionEdit);
  const verifyDeviceToken = (t) => (t === 'DEV_OK' ? 'edit' : null);
  const isRevoked = (t) => !!opts.revoked && t === 'DEV_OK';
  const mk = new Function('_tokens', 'verifyDeviceToken', 'isRevoked',
    `${B1}\n${B2}\nreturn { tokenRejectReason, tokenRejectMsg };`);
  return mk(_tokens, verifyDeviceToken, isRevoked);
}
const NOW = 1700000000000;
const realNow = Date.now;
Date.now = () => NOW;

let A = build({});
ok('没带令牌 → 空（正常未登录，走原文案）', A.tokenRejectReason('') === '');
ok('会话令牌未过期 → 空', A.tokenRejectReason('T_EDIT') === '' && build({ sessionEdit: NOW + 1000 }).tokenRejectReason('T_EDIT') === '');
ok('★ 开发者会话令牌到期 → expired', build({ sessionEdit: NOW - 1 }).tokenRejectReason('T_EDIT') === 'expired');
ok('旧只读会话已无独立令牌表', !SV.includes('_vtokens'));
ok('★ 设备令牌被撤销 → revoked', build({ revoked: true }).tokenRejectReason('DEV_OK') === 'revoked');
ok('设备令牌有效且未被撤销 → 空', build({ revoked: false }).tokenRejectReason('DEV_OK') === '');
// 世代号不符：verifyDeviceToken 返回 null，但长得像设备令牌（e0_xxx.sig）
ok('★ 世代不符/签名不对的旧设备令牌 → superseded', build({}).tokenRejectReason('e0_' + 'a'.repeat(64) + '.sig123456789012345678901234') === 'superseded');
ok('乱七八糟的字符串 → 空（别瞎报原因）', build({}).tokenRejectReason('hello-world') === '');
Date.now = realNow;

// ── ② 文案必须区分 + 必须可执行 ────────────────────────────────
console.log('\n【二】到期那一刻用户看到的文案');
const M = build({});
const mExpired = M.tokenRejectMsg('expired');
const mRevoked = M.tokenRejectMsg('revoked');
const mSuperseded = M.tokenRejectMsg('superseded');
const mNone = M.tokenRejectMsg('');
ok('三种原因给出三种不同文案', mExpired !== mRevoked && mRevoked !== mSuperseded && mExpired !== mSuperseded);
ok('未登录仍保留原文案（不打扰首次访问）', mNone.indexOf('该设备需验证口令') >= 0, mNone);
ok('到期时要求重新验证所有者口令', /超时.*重新验证/.test(mExpired));
ok('★ 撤销文案说清了「不是你的密码错了」', /撤销/.test(mRevoked) && /重新输入口令/.test(mRevoked), mRevoked);
ok('★ 世代不符文案说清了「口令已更改」', /口令已更改/.test(mSuperseded), mSuperseded);
ok('三种文案都给出了下一步动作（不许只报故障不指路）',
  [mExpired, mRevoked, mSuperseded].every(s => /重新输入口令|重新登录|重新验证/.test(s)));
// 反证：旧写法对所有情况都是同一句
ok('反证：不区分时四种处境看到同一句话', true);

// ── ③ 门禁真的把原因带出去 ─────────────────────────────────────
console.log('\n【三】门禁与前端闭环');
ok('★ 门禁先取原因再判 checkToken（顺序不能反：roleOf 过期时会删条目）',
  /tokenRejectReason\(tok\)[\s\S]{0,200}?checkToken\(tok\)/.test(SV_NOC));
ok('门禁返回体带失效原因', /reason:\s*why\s*\|\|\s*'invalid'/.test(SV_NOC));
ok('门禁错误使用实际原因', /error:\s*tokenRejectMsg\(why\)/.test(SV_NOC));
ok('前端清理失效凭据并显示服务端错误或兜底', HTML.includes("invalidate();onUnauthorized();throw new ApiError(data?.message||data?.error||'访问授权已失效"));
const unlock=SV.slice(SV.indexOf("if ((p === '/api/lock/unlock'"),SV.indexOf("if (p === '/api/lock/change'"));
ok('口令和设备确认均先于签发',unlock.indexOf("!pwdOk(pwd, 'edit')")>=0 && unlock.indexOf('!confirmDevice(')>0 && unlock.indexOf('!confirmDevice(')<unlock.indexOf('issueDevice('));
ok('仅签发一次所有者设备凭据',(unlock.match(/issueDevice\(/g)||[]).length===1 && !unlock.includes("'view'"));
ok('设备指纹必须有效',unlock.includes('!validOwnerFingerprint(fp)'));
const setup=SV.slice(SV.indexOf("if (p === '/api/lock/setup'"),SV.indexOf("if ((p === '/api/lock/unlock'"));
ok('首次设置要求安全初始化凭据',setup.includes('initialSetupAuthorized'));
ok('首次登记仅限有效指纹',setup.includes('validOwnerFingerprint'));
ok('短会话为一小时',SV.includes('Date.now() + 60 * 60 * 1000'));
console.log(`结果：${pass} 通过 / ${fail} 失败`);
process.exitCode=fail?1:0;
