// 守门测试：源码与密码不得推送（2026-10-02 用户明确要求）
// 「以后股票信息推送到飞书群大有可为，注意源码和密码不要推送」
// 行情类信息照推不误；本项目禁止的是【源码包】【开发者/观看密码明文】出网。
// 三层防护都在这里验：①业务层不再写明文 ②出网闸门兜底打码 ③会泄露的脚本默认拒绝执行。
const fs = require('fs');
const { execFileSync } = require('child_process');
let pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('✅ ' + m)) : (fail++, console.log('❌ ' + m)); };
const SV = fs.readFileSync(__dirname + '/server.js', 'utf8');
(async () => {
  console.log('=== A. 业务层：密码卡片不得再含明文 ===');
  const fnStart = SV.indexOf('async function sendPwdCard');
  const fn = SV.slice(fnStart, SV.indexOf('// 允许在线编辑的源码清单', fnStart));
  ok(fn.length > 100, '能取到 sendPwdCard 源码');
  ok(!/emphasis_content:\s*\{\s*title:\s*devPwd/.test(fn), '卡片标题不再是密码本体 devPwd');
  ok(!/\$\{devPwd\}/.test(fn), '卡片文案里不再插值 ${devPwd}');
  ok(!/观看密码[：:]\s*\$\{viewTxt\}/.test(fn), '不再明文推送观看密码');
  ok(!/value:\s*viewTxt/.test(fn), '卡片字段里不再出现 viewTxt');
  ok(/feishuProbe\(channel.id, channel.secret, redactSecrets\(message\)\)/.test(fn) && !/wecomPost\(|pushAll\(/.test(fn), '私密变更通知经过脱敏且不走公共备用');
  ok(!/开发者密码[：:]\s*\$\{devPwd\}/.test(SV), 'server.js 全文无「开发者密码：${devPwd}」');

  console.log('\n=== B. 出网闸门 redactSecrets 行为 ===');
  const gi = SV.indexOf('const SECRET_LINE_RE');
  const guardSrc = SV.slice(gi, SV.indexOf('\n}',SV.indexOf('function redactSecrets(', gi))+2);
  let redact = null;
  try {
    redact = new Function('process','S',guardSrc + '\nreturn redactSecrets;')(
      {env:{V6_FEISHU_PRIVATE_SECRET:'fixture-private-signature'}},{config:{feishuSecSecret:'fixture-volume-signature'}});
    const hook=new URL('/open-apis/bot/v2/hook/'+require('node:crypto').randomUUID(),'https://open.feishu.cn').href;
    const hidden=redact([hook,'fixture-volume-signature','fixture-private-signature'].join(' '));
    ok(!hidden.includes('open.feishu.cn')&&!hidden.includes('fixture-'),'私密地址与签名不可进入投递正文');
    ok(typeof redact === 'function', '能从 server.js 抽出 redactSecrets 真跑');
  } catch (e) {
    ok(false, '抽出 redactSecrets 失败：' + e.message + '（切片长度 ' + guardSrc.length + '）');
  }
  if (typeof redact === 'function') {
    const t1 = redact('🔓 开发者密码：Abc123xy\n这是正文');
    ok(t1.indexOf('Abc123xy') < 0 && /\*\*\*\*/.test(t1), '开发者密码被打码 → ' + JSON.stringify(t1));
    // ⚠️ 夹具一律用假串，绝不写真口令（2026-10-02 自查踩到：一开始手滑写了真实历史口令，
    //    那段体检 todo 的性质就变成"把口令写进版本库"了 —— 正是本项目要躲的事）
    const t2 = redact('👁 观看密码：Xy7fA2Qm');
    ok(t2.indexOf('Xy7fA2Qm') < 0, '观看密码被打码 → ' + JSON.stringify(t2));
    const t3 = redact('🔑 token: e4_e652cc112ec6b4493');
    ok(t3.indexOf('e4_e652cc') < 0, '设备令牌被打码 → ' + JSON.stringify(t3));
    const t4 = redact('🔐 找回验证码 482913（10分钟有效）');
    ok(t4.indexOf('482913') >= 0, '验证码不受影响（找回流程靠它，保持可用）');
    const normal = '▪ 中岩大地(003001) 评分82 现价26.51 (+10.00%)\n  八字 73分｜趋势100·资金70·位置50·承接60';
    ok(redact(normal) === normal, '正常行情文案零误伤（原样返回）');
    ok(redact('') === '', '空串不炸');
  }

  console.log('\n=== C. pushAll 必须接到闸门上 ===');
  // ⛔ 2026-10-27：旧写法只取函数头 400 字符 —— 函数里一加中文注释就把闸门顶出窗口，
  //    报出来的却是「闸门没了」（假红）。改成括号配平取全函数体 + 剥注释，钉语义不钉字距。
  const pi = SV.indexOf('function pushAll(');
  const pa = (() => {
    if (pi < 0) return '';
    let d = 0, j = SV.indexOf('{', pi), k = j;
    for (; k < SV.length; k++) { if (SV[k] === '{') d++; else if (SV[k] === '}') { d--; if (d === 0) break; } }
    return SV.slice(pi, k + 1).split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
  })();
  ok(/text = redactSecrets\(text\);/.test(pa), 'pushAll 第一行就把文本过闸门');
  {
    const g = pa.indexOf('text = redactSecrets(text)');
    const b = pa.indexOf('if (isReplica()');
    ok(g >= 0 && b > g, '打码发生在副本拦截/外发之前（顺序反了等于没闸）', `gate@${g} blocker@${b}`);
  }

  console.log('\n=== D. 废弃的外发脚本不得进入部署包 ===');
  for (const name of ['_push_phone.py','send_backup_wecom.py','_mail_heartbeat.js','mailer.js']) {
    ok(!fs.existsSync(__dirname+'/'+name),name+' 不存在');
  }
  const self=fs.readFileSync(__dirname+'/_selfcheck.js','utf8');
  ok(/sendDailySelfCheck/.test(self)&&!/fetch\(|feishuWebhook|webhook/i.test(self),'自检复用私密发送，无独立目标');

  console.log('\n=== E. Git 红线：含口令的文件不得入库 ===');
  const git=process.env.GIT_EXE || 'git';
  for (const name of ['_publish.py','_post_publish.py','_restore_local.py','_push_phone.py','_build_zip.py',
      '_test_otp.js','_test_role.js','config.json','access.json','holdings.json','.selfcheck/report.md','run/owner-setup-token']) {
    let ignored=false;
    try{
      execFileSync(git,['check-ignore','-q','--',name],{cwd:__dirname,stdio:'ignore'});
      ignored=true;
    }catch{}
    ok(ignored,name+' 已被拦在版本库外');
  }
  console.log(`\n=== 汇总：通过 ${pass} 项，失败 ${fail} 项 ===`);
  process.exit(fail ? 1 : 0);
})();
