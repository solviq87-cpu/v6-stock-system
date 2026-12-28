// 守门测试：「找回密码」不得把本人自己的设备全部踢下线（用户反馈「总弹密码找回」的根因）
//
// 事故复盘：
//   /api/lock/reset-pwd 原本 devices:{} + gen:+1 双管齐下，
//   源码注释却写着「设备令牌保留，本人常用设备不受影响」—— 注释是假的。
//   后果是一条自我强化的死循环：
//     找回 → 手机上那枚长期令牌当场作废 → 下次打开又是登录页（页面底部挂着「🔑 忘记开发者密码？」）
//          → 再点找回 → 再重置 → 再把自己踢掉 ……
//   实测线上世代号已被推到第 4 代，正好对应这条循环。
//
// 语义区分（本文件锁死的就是这个区分）：
//   找回密码 = 本人用绑定手机号验证后换一把自己忘掉的钥匙 → 不该踢人（默认）
//   主动改密 = 怀疑钥匙外泄，明确换锁                → 必须全网下线（change(edit) / kick=true）
//
// 之所以用「源码静态断言」而不是真跑一遍 HTTP：真跑会把本机 access.json 的口令改掉，
// 一旦测试中途失败，本机/发布脚本的口令就留在了错的状态，代价太大。
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? '✅ ' : '❌ ') + m); };

const srv = read('server.js');
const html = read('public/nova/app.js');

// 截取 reset-pwd 路由整段（下一个同级 if 路由之前）
const cut = (src, startMark, endMark) => {
  const i = src.indexOf(startMark);
  if (i < 0) return '';
  const j = src.indexOf(endMark, i + startMark.length);
  return j < 0 ? src.slice(i) : src.slice(i, j);
};
// 去掉行注释再断言：事故复盘写进注释里的 `devices:{}` 字面量会把「不得出现」的断言误伤。
const strip = src => src.split('\n').map(l => l.replace(/\/\/.*$/, '')).join('\n');
const resetBlk = strip(cut(srv, "if (p === '/api/lock/reset-pwd'", "if (p === '/api/lock/bind-phone'"));
const changeBlk = strip(cut(srv, "if (p === '/api/lock/change'", "if (p === '/api/lock/forgot'"));

console.log('=== ① 找回密码：不踢设备、不 bump 世代 ===');
ok(resetBlk.length > 500, '能截到 reset-pwd 整段代码（' + resetBlk.length + ' 字符）');
ok(!/gen:\s*_devGenBump\(/.test(resetBlk), 'reset-pwd 不得【无条件】bump 世代号');
ok(/gen:\s*kick\s*\?\s*_devGenBump\(\)\s*:\s*keepGen/.test(resetBlk),
  '世代号只在显式 kick（全网下线）时才 +1，默认沿用原值');
ok(!/devices:\s*\{\}/.test(resetBlk), '不得【无条件】清空设备台账 devices:{}');
ok(/devices:\s*kick\s*\?\s*\{\}\s*:\s*keepDevices/.test(resetBlk), '设备台账只在 kick 时才清空，默认保留');
ok(/revoked:\s*keepRevoked/.test(resetBlk),
  'revoked 名单必须接着传下去（否则被手动撤销过的旧令牌会"复活"回台账）');
ok(/issueDevice\(/.test(resetBlk), '找回的这台设备当场签发长期令牌（省掉前端二次 trust 的往返）');
ok(/deviceToken:\s*devTok/.test(resetBlk), '响应体带上 deviceToken，前端可直接 applyToken');
ok(/keptDevices/.test(resetBlk) && /已保留.*台设备授权/.test(resetBlk), '返回里明确告知"多少台设备保持登录"');
ok(/kick\s*=\s*\(\s*b\.kick\s*===\s*true\s*\|\|/.test(resetBlk), 'kick 开关可被前端/面板显式打开');

console.log('\n=== ② 主动改密：必须全网下线（防止有人把两条一起"顺手"改掉）===');
ok(/gen:\s*_devGenBump\(\)/.test(changeBlk), 'change(edit) 仍然 bump 世代号 → 旧令牌作废');
ok(/devices:\s*\{\}/.test(changeBlk), 'change(edit) 仍然清空设备台账');

console.log('找回需要私密确认或独立恢复凭据');
const gateBlk = cut(html, "const recoveryCode=emergency.open", "const recovery=h('details'");
ok(gateBlk.includes("if(!resetToken&&!recoveryCode)throw"), '无本人证明时停止重置');
ok(gateBlk.includes('newPassword.value!==repeat.value') || html.includes('newPassword.value!==repeat.value'), '两次新密码必须一致');
ok(gateBlk.includes("api('/api/lock/reset-pwd'"), '调用原重置接口');
ok(gateBlk.includes('{recoveryCode}:{resetToken}'), '恢复凭据与临时授权二选一');
ok(gateBlk.includes('await loginResult(r)'), '重置完成后按同一所有者流程登录');
const stBlk = cut(srv, "if (p === '/api/lock/status')", "if (p === '/api/lock/setup'");
ok(stBlk.includes('gen: _devGen()'), '本人会话可核对世代号');
ok(!stBlk.includes('viewGen'), '已取消只读世代号');
ok(stBlk.includes("role0 === 'edit' ? { gen:"), '世代号仅向所有者公开');
console.log(`通过 ${pass} / ${pass + fail}`);
if (fail) process.exitCode=1;
