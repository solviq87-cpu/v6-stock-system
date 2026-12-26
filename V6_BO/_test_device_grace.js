// 设备重登宽限守门（dz+ 轮 · #291，2026-10-17）
// ── 为什么要有这套 ────────────────────────────────────────────────────
// 用户反复抱怨「频繁踢设备下线」。根因不是令牌过期，而是同一台设备换个标签页/换个
// 浏览器配置再登录时，issueDevice 按 fp 作废旧记录 → 旧令牌当场进 revoked 名单 →
// 另一个还开着的页面下一次请求就被判失效，弹回登录门。
// 修法：同 fp 重签 / 同 fp 去重给 24 小时宽限（revoked 词条带 graceUntil），
//      宽度期内 isRevoked 返回 false；到期自动按撤销处理。
// ⛔ 人工撤销（/api/lock/revoke）与一键清理（prune）**绝不宽限** —— 收回权限必须当场生效，
//    这套守门专门钉死「哪些路径有宽限、哪些没有」。
const fs = require('fs');
const path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('✓ ' + name); }
  else { fail++; console.log('✗ ' + name + (extra ? '  → ' + extra : '')); }
};
function span(sig) {
  const i = SRC.indexOf(sig);
  if (i < 0) return '';
  let depth = 0, j = SRC.indexOf('{', i);
  if (j < 0) return '';
  const start = i;
  for (; j < SRC.length; j++) {
    if (SRC[j] === '{') depth++;
    else if (SRC[j] === '}') { depth--; if (depth === 0) return SRC.slice(start, j + 1); }
  }
  return '';
}

// ── ① isRevoked / inDeviceGrace 真跑（注入 accessSecret 与 devDigest）────────
const codeRev = 'const DEVICE_GRACE_MS=86400000;const _revokedBag = () => (accessSecret.revoked = accessSecret.revoked || {});\n'
  + span('const isRevoked = t =>') + '\n'
  + span('function inDeviceGrace(digest)') + '\n'
  + 'return { isRevoked, inDeviceGrace };';
ok('isRevoked / inDeviceGrace 可定位', span('const isRevoked = t =>').length > 100 && span('function inDeviceGrace(digest)').length > 80);
let mk = null;
try {
  mk = (secret) => new Function('accessSecret', 'devDigest', codeRev)(secret, (t) => 'D:' + t);
} catch (e) { console.error('沙箱构造失败:', e.message); process.exit(1); }

const NOW = Date.now();
const withBag = (bag) => mk({ revoked: bag });

ok('无词条 → 不算撤销', withBag({}).isRevoked('t1') === false);
ok('老格式（数字时间戳）= 永久撤销 → 仍然算撤销（不因本次改动把历史撤销放回活人）',
  withBag({ 'D:t1': NOW - 86400000 }).isRevoked('t1') === true);
ok('老格式（对象但无 graceUntil）= 永久撤销', withBag({ 'D:t1': { at: 'x', reason: 'y' } }).isRevoked('t1') === true);
ok('宽限中（graceUntil 在未来）→ 不算撤销（#291 的核心）',
  withBag({ 'D:t1': { reason: '同fp重签', graceUntil: NOW + 3600000 } }).isRevoked('t1') === false);
ok('宽限已到期（graceUntil 在过去）→ 恢复算撤销',
  withBag({ 'D:t1': { reason: '同fp重签', graceUntil: NOW - 1000 } }).isRevoked('t1') === true);
ok('graceUntil 是脏值（字符串/NaN）→ 按永久撤销处理，不放行',
  withBag({ 'D:t1': { graceUntil: 'abc' } }).isRevoked('t1') === true
  && withBag({ 'D:t1': { graceUntil: NaN } }).isRevoked('t1') === true);
ok('inDeviceGrace：宽限中 true', withBag({ 'D:t1': { graceUntil: NOW + 60000 } }).inDeviceGrace('D:t1') === true);
ok('inDeviceGrace：已到期 false', withBag({ 'D:t1': { graceUntil: NOW - 60000 } }).inDeviceGrace('D:t1') === false);
ok('inDeviceGrace：无词条 false', withBag({}).inDeviceGrace('D:t1') === false);

// ── ② 哪些路径给了宽限、哪些没给（结构断言，钉的是「谁来买得到宽限」）────────
const issueB = span('function issueDevice(meta, role)');
ok('issueDevice 可定位', issueB.length > 500);
ok('同 fp 重签 → 写 graceUntil（用户痛点的正解）',
  /reason: '同一设备\(fp\)重新签发[^']*'[^}]*graceUntil: Date\.now\(\) \+ DEVICE_GRACE_MS/.test(issueB));
const compactB = span('function compactDeviceRegistry()');
ok('compactDeviceRegistry 同 fp 去重 → 写 graceUntil（启动清理不该把刚发版的用户登出）',
  /reason: '启动清理:同fp去重[^']*'[^}]*graceUntil: Date\.now\(\) \+ DEVICE_GRACE_MS/.test(compactB));
ok('DEVICE_GRACE_MS = 24 小时（不是分钟也不是 7 天）', /const DEVICE_GRACE_MS = 24 \* 3600000;/.test(SRC));
const touchB = span('function touchDevice(t, role, ip)');
const mkTouch = acc => new Function('accessSecret', 'devDigest', 'saveAccessOrRestore', '_devTouch',
  touchB+'\nreturn touchDevice;')(acc, t => 'D:'+t, () => true, new Map());
const records={devices:{'D:active':{role:'edit',fp:'desktop',ts:1}}};
const touch=mkTouch(records);
touch('missing','edit','127.0.0.1');
touch('retired','view','127.0.0.1');
ok('已删除的旧凭据和旧角色都不能凭访问新建占位',Object.keys(records.devices).length===1);
touch('active','edit','127.0.0.1');
ok('已登记的所有者设备仍能刷新时间',records.devices['D:active'].ts>1);
for (const value of ['Infinity', Infinity, NOW+86400001*2, String(NOW+3600000)])
  ok('异常宽限期限一律按永久撤销',withBag({'D:t1':{graceUntil:value}}).isRevoked('t1'));

// Exercise the actual token family, HMAC and ledger validation together.
const crypto=require('node:crypto'), key=crypto.randomBytes(32);
const digest=t=>crypto.createHash('sha256').update(t).digest('hex');
const hmac=t=>crypto.createHmac('sha256',key).update(t).digest('hex');
const ledger={devices:{current:{role:'edit',fp:'desktop'}},revoked:{},gen:0};
const runtime=new Function('accessSecret','devDigest','_hmac','hasDev','SYSTEM_FP','crypto',
  'const DEVICE_GRACE_MS=86400000;\n'+[
    'const isRevoked = t =>','function inDeviceGrace(digest)','function _devGen()',
    'function mkDeviceToken(role)','function verifyDeviceToken(t)','function authorizedDevice(t)'
  ].map(span).join('\n')+'\nreturn {authorizedDevice,mkDeviceToken};')(
  ledger,digest,hmac,()=>true,new Set(require('./src/core/maintenance-fingerprints')),crypto);
const old=runtime.mkDeviceToken('edit'),oldKey=digest(old);
const same={fp:'desktop',graceUntil:Date.now()+60000};
ledger.revoked[oldKey]={...same};
ok('旧格式无角色宽限仅允许同世代签名所有者与当前登记设备共存',!!runtime.authorizedDevice(old));
ledger.revoked[oldKey].role='view';
ok('同指纹但明确为旧角色的记录不可用',!runtime.authorizedDevice(old));
ledger.revoked[oldKey].role='edit';
const viewerBody='v0_'+crypto.randomBytes(32).toString('hex');
const viewer=viewerBody+'.'+hmac(viewerBody).slice(0,24);
ledger.revoked[digest(viewer)]={...same};
ok('即使签名有效、同指纹且在宽限期，原只读令牌仍不可用',!runtime.authorizedDevice(viewer));
ledger.devices.current.role='view';
ok('只读替代记录不能延续签名令牌',!runtime.authorizedDevice(old));
ledger.devices.current.role='edit';ledger.gen++;
ok('更新凭据世代立即令旧签名失效',!runtime.authorizedDevice(old));
ledger.gen--;ledger.revoked[oldKey]=Date.now();
ok('手工撤销立即失效',!runtime.authorizedDevice(old));
const revokeB = span("if (p === '/api/lock/revoke' && req.method === 'POST')");
ok('明确撤销同时清理同指纹的历史宽限',revokeB.includes('rev[key] = Date.now()'));
const pruneB = span("if (p === '/api/lock/devices' && req.method === 'POST')");
ok('主动清理同时终止对应设备的历史宽限',pruneB.includes('prunedFingerprints.has(item.fp)'));
ok('原只读设备过期与自动清理字段已退役',!/viewIdleMs|idleLeftDays|tradeDaysLeft/.test(SRC));
console.log(`[device_grace] ${pass} 通过 / ${fail} 失败`);
process.exitCode=fail?1:0;
