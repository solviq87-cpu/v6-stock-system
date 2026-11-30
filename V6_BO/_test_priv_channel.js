// 守门测试：私密发布通道（2026-10-05 用户要求）
//   原话一：「找回密码可以换个机器人吗 人有点多的话可能会被盗用 或者被人恶意修改密码」
//   原话二：「持仓和验证码能不能推送到单独机器人，这样持仓就可以把金额显示出来了」
//   —— 同一个诉求的两面：群里人多，验证码会被盗用、持仓金额不敢写。
//   所以这两类消息（都是 opts.private）统一走 feishuSecWebhook，只发给本人：
//     · 验证码：不再落到群里被围观
//     · 持仓：私密了才把成本/金额/股数写出来，没配则照旧脱敏（绝不泄露到群里）
//   当前安全政策：私密缺失、拒绝或超时均不改发公共通道，必须如实报告未送达。
const fs = require('fs'), path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const HSRC = fs.readFileSync(path.join(__dirname, 'holdings.js'), 'utf8');

async function main() {
let pass = 0, fail = 0;
const ok = (c, n, g) => { if (c) { pass++; console.log('  ✅ ' + n + (g !== undefined ? '  → ' + g : '')); } else { fail++; console.log('  ❌ ' + n + '  → ' + g); } };

// 按函数名抠源码（大括号配平）—— 测的是真实代码，改了立刻跟着变
function grabFn(name, src) {
  src = src || SRC;
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('未找到函数 ' + name);
  const tail = src.slice(i);
  const b = blank(tail);
  let d = 0;
  for (let j = 0; j < tail.length; j++) {
    const c = b[j];
    if (c === '{') d++;
    else if (c === '}') { d--; if (d === 0) return tail.slice(0, j + 1); }
  }
  throw new Error('括号不平衡 ' + name);
}
// 把字符串 / 正则 / 注释涂成等长空白，再做括号配平。
// ⚠️ 不涂会踩坑：stripAmt 里有正则 /\s{2,}/，裸扫会把 {2,} 当成代码块 → 在 } 处提前收尾，
//    抓出来的片段是 ".replace(/\s{2,};" 这种残肢，new Function 直接 SyntaxError。
function blank(s) {
  let out = '', prev = '', i = 0;
  const isWord = c => /[\w$)\]}]/.test(c);
  while (i < s.length) {
    const c = s[i];
    if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') { out += ' '; i++; } continue; }
    if (c === '/' && s[i + 1] === '*') {
      out += '  '; i += 2;
      while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) { out += s[i] === '\n' ? '\n' : ' '; i++; }
      out += '  '; i += 2; continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      const q = c; out += ' '; i++;
      while (i < s.length) {
        if (s[i] === '\\') { out += '  '; i += 2; continue; }
        if (s[i] === q) { out += ' '; i++; break; }
        out += s[i] === '\n' ? '\n' : ' '; i++;
      }
      prev = q; continue;
    }
    if (c === '/' && !isWord(prev)) {           // 正则字面量（前一个字符不是标识符/右括号=除法）
      out += ' '; i++;
      let cls = false;
      while (i < s.length) {
        const d = s[i];
        if (d === '\\') { out += '  '; i += 2; continue; }
        if (d === '[') cls = true; else if (d === ']') cls = false;
        else if (d === '/' && !cls) { out += ' '; i++; break; }
        out += d === '\n' ? '\n' : ' '; i++;
      }
      prev = '/'; continue;
    }
    out += c; prev = c; i++;
  }
  return out;
}
// 抠 const xxx = ...（箭头函数或表达式）：大括号配平，无括号则到分号
function grabConst(name, src) {
  src = src || SRC;
  const i = src.indexOf('const ' + name + ' =');
  if (i < 0) throw new Error('未找到 const ' + name);
  // ⚠️ 只涂白【目标之后】的片段：从文件头扫的话，前面任意一处注释里的引号/斜杠
  //    都会让状态机错位，后面全跟着歪（实测踩过）。
  const tail = src.slice(i);
  const b = blank(tail);         // 涂白副本与原文等长，索引一一对应
  // ⚠️ 箭头函数的【解构参数】里也有花括号：const riskLine = ({ x, a }) => {
  //    从等号开始数的话，参数那对 {} 会被当成函数体，配平立刻在 `}` 收尾 → 抓出残肢。
  //    所以有 => 时一律从箭头之后的第一个 { 起配平。
  // ⚠️ 必须是箭头后【紧邻】的那个 { 才算函数体。写成 indexOf('{', arrow) 会一路找到后面
  //    别的语句去（实测 lvlName 抓出 1025 字符、pushTail 抓出 2579 字符，把后面的声明
  //    一起卷进来 → sandbox 里重复声明直接崩）。
  const arrow = b.indexOf('=>');
  let lb = -1;
  if (arrow >= 0) {
    let k = arrow + 2;
    while (k < tail.length && /\s/.test(b[k])) k++;   // 跳空白
    if (b[k] === '{') lb = k;                          // 表达式体（=> (...)）不算
  }
  if (lb >= 0) {
    let d = 0;
    for (let j = lb; j < tail.length; j++) {
      const c = b[j];
      if (c === '{') d++;
      else if (c === '}') { d--; if (d === 0) return tail.slice(0, j + 1) + ';'; }
    }
    throw new Error('未闭合 const ' + name);
  }
  let d = 0;
  for (let j = 0; j < tail.length; j++) {
    const c = b[j];
    if (c === '{') d++;
    else if (c === '}') { d--; if (d === 0) return tail.slice(0, j + 1) + ';'; }
    else if (c === ';' && d === 0) return tail.slice(0, j + 1);
  }
  throw new Error('未闭合 const ' + name);
}

const SEC_URL = 'https://open.feishu.cn/open-apis/bot/v2/hook/00000000-0000-4000-8000-000000000002';

console.log('① 私密通道识别（未配置 / 合法 / 非法 / 打码）');
{
  const build = new Function('S','feishuSettings',
    grabFn('feishuChannel') + '\n' + grabFn('maskHook') + '\n' + grabFn('feishuSecId') + '\n' + grabFn('feishuSecReady') + '\n'
    + grabFn('feishuSecMask') + '\n' + grabFn('privReady')
    + '\nreturn { feishuSecId, feishuSecReady, feishuSecMask, privReady };');

  const mk = state=>build(state,require('./src/server/feishu-settings'));
  let api = mk({ config: {} });
  ok(api.feishuSecReady() === false, '未配置 → 私密通道不可用，不能借此授权公共兜底');
  ok(api.privReady() === false, 'privReady 与 feishuSecReady 一致（未配置=false）');
  ok(api.feishuSecMask() === '(未配置)', '未配置 → 打码显示(未配置)', api.feishuSecMask());

  api = mk({ config: { feishuSecWebhook: SEC_URL } });
  ok(api.feishuSecReady() === true, '配置合法地址 → 启用私密通道');
  ok(api.privReady() === true, 'privReady=true（持仓据此敢写金额）');
  ok(api.feishuSecId() === '00000000-0000-4000-8000-000000000002', '机器人 id 解析正确', api.feishuSecId());
  ok(api.feishuSecMask() === '0000****0002', '⛔ 打码只露首尾4位（面板可见但不泄露完整地址）', api.feishuSecMask());

  api = mk({ config: { feishuSecWebhook: 'https://example.com/not-a-bot' } });
  ok(api.feishuSecReady() === false, '非法地址 → 不启用（不能拿错地址当通道，否则码和持仓都丢）');
  ok(api.privReady() === false, '非法地址 → privReady=false（持仓继续脱敏，绝不裸奔进群）');
}

console.log('\n② 验证码：必须优先走私密通道，且绝不再落群');
{
  const fn = grabFn('pushVerifyCode');
  const queueFn=grabFn('feishuSecurityQueue'),authorityFn=grabFn('feishuProbeAuthority');
  const iSec = fn.indexOf('feishuSecurityQueue().send(');
  const iUnavailable = fn.indexOf('if (!feishuSecReady())');
  // The original direct probe was replaced by the bounded private security
  // lane. Execute the current three server adapters and the REAL queue; only
  // the final HTTP sender and shared platform slot are isolated test doubles.
  function harness({ready=true,replica=false,configReplica=false,receipt={ok:true,status:'accepted'},reject=false,hold=false}={}) {
    const calls=[],logs=[],publicCalls=[],states=[],scheduled=[];
    const state={ready,replica,epoch:0,revision:0,channelRevision:0,current:true};
    let complete,scheduledResolve,guardChecks=0;
    const done=new Promise(resolve=>{complete=resolve;}),waiting=new Promise(resolve=>{scheduledResolve=resolve;});
    const dependencies={
      require:name=>name==='./src/server/feishu-security-queue'?require(name):
        name==='./src/research/shortline-notice-scheduler'?{noticeAuthorityVersion:()=>state.epoch}:
          (()=>{throw Error('unexpected isolated OTP dependency '+name);})(),
      S:{config:{pushRole:configReplica?'replica':'primary'}},isReplica:()=>state.replica,feishuSecReady:()=>state.ready,
      phoneStore:()=>({masked:'***1234'}),pushLog:(...args)=>logs.push(args),userConfigStore:{verify:()=>state.revision},
      feishuChannel:kind=>{if(kind!=='private')throw Error('OTP attempted a nonprivate channel');return {id:'fixture-private-id',secret:'fixture-private-signature',revision:state.channelRevision};},
      feishuProbeSend:(...args)=>{calls.push(args);return reject?Promise.reject(Error('isolated timeout')):Promise.resolve(receipt);},
      feishuTransportScheduler:{schedule:job=>{scheduled.push(job);scheduledResolve();if(!hold)job.run();}},
      pushAll:(...args)=>publicCalls.push(args),feishuSend:(...args)=>publicCalls.push(args),qqMail:(...args)=>publicCalls.push(args)
    };
    const send=new Function(...Object.keys(dependencies),'let _feishuSecurityQueue=null;\n'+authorityFn+'\n'+queueFn+'\n'+fn+'\nreturn pushVerifyCode;')(...Object.values(dependencies));
    const admitted=send('123456',5,value=>{states.push(value);complete();},'隔离验证码检查',
      {expiresAt:Date.now()+300000,isCurrent:()=>{guardChecks++;return state.current;}});
    return {admitted,calls,logs,publicCalls,states,state,done,waiting,scheduled,checks:()=>guardChecks};
  }
  const accepted=harness();await accepted.done;
  const unavailable=harness({ready:false});await unavailable.done;
  const replica=harness({replica:true}),configReplica=harness({configReplica:true});await Promise.all([replica.done,configReplica.done]);
  const rejected=harness({receipt:{ok:false,status:'rejected'}}),unknown=harness({reject:true}),ambiguous=harness({receipt:{ok:true,status:'unknown'}});
  await Promise.all([rejected.done,unknown.done,ambiguous.done]);
  const late=[];
  for(const revoke of [h=>{h.state.replica=true;},h=>{h.state.epoch++;},h=>{h.state.revision++;},h=>{h.state.channelRevision++;},h=>{h.state.current=false;}]){
    const h=harness({hold:true});await h.waiting;revoke(h);h.scheduled[0].run();await h.done;late.push(h);
  }
  const all=[accepted,unavailable,replica,configReplica,rejected,unknown,ambiguous,...late];
  ok(/feishuSecReady\(\)/.test(fn), '判据用 feishuSecReady()');
  ok(iSec>=0&&accepted.admitted===true&&accepted.calls.length===1&&accepted.calls[0][0]==='fixture-private-id'&&
    accepted.calls[0][1]==='fixture-private-signature'&&/123456/.test(accepted.calls[0][2])&&accepted.checks()>=2,
    '现有私密安全队列复核挑战后调用原运输入口，目标为私密机器人');
  ok(!/\bpushAll\s*\(/.test(fn)&&all.every(h=>h.publicCalls.length===0),'⛔ 接受、拒绝、未知和撤权均不能公共兜底');
  ok(iUnavailable>=0&&iUnavailable<iSec&&unavailable.admitted===false&&unavailable.calls.length===0&&
    unavailable.scheduled.length===0&&JSON.stringify(unavailable.states)==='["unavailable"]',
    '私密缺失先拒发并报告不可用，不入队也不外发');
  ok(fn.indexOf('isReplica()')>=0&&fn.indexOf('isReplica()')<iSec&&[replica,configReplica].every(h=>h.admitted===false&&
    h.calls.length===0&&h.scheduled.length===0&&JSON.stringify(h.states)==='["blocked"]')&&
    late.every(h=>h.admitted===true&&h.calls.length===0&&JSON.stringify(h.states)==='["blocked"]'),
    '副本入队前拒绝；排队后角色、epoch、配置、通道或挑战撤权均在运输前阻止');
  ok(JSON.stringify(accepted.states)==='["accepted"]'&&JSON.stringify(rejected.states)==='["failed"]'&&
    [unknown,ambiguous].every(h=>JSON.stringify(h.states)==='["unknown"]')&&
    accepted.logs.some(row=>/网关已受理，设备送达待确认/.test(row[2]?.note||''))&&
    all.every(h=>!JSON.stringify(h.logs).includes('123456')),
    '真实队列分别返回网关受理、失败或未知，不伪造设备送达且日志不泄漏验证码');
}

console.log('\n③ pushAll 路由：opts.private 命中私密通道');
{
  const fn = grabFn('pushAll');
  const iPriv = fn.indexOf('if (opts && opts.private) {');
  const iGate = fn.indexOf('msgGate(');
  const iQuiet = fn.indexOf('inQuietHours()');
  // ⚠️ 锚点不能用 indexOf('feishuSend(text')：私密分支【内部】就有一条退回用的 feishuSend，
  //    那样会先命中自己人，iPriv<iFs 永远为真等于没测。用主通道的注释锚点才是真下游。
  const iFs = fn.indexOf('通道1：飞书自定义机器人');
  ok(iFs >= 0, '（前置）找得到主通道发送段');
  ok(iPriv >= 0, '⛔ private 消息在配了私密通道后改投私密机器人');
  ok(iPriv > iGate, '⛔ 仍排在条数闸门之后（私密化不许顺手绕过"少而精"额度）');
  ok(iPriv > iQuiet, '⛔ 仍排在夜间静默之后（私密化不许顺手绕过静默）');
  ok(iPriv < iFs, '⛔ 排在群机器人发送之前（先被私密截走）', iPriv + ' < ' + iFs);
  const seg = fn.slice(iPriv, iFs);
  ok(/feishuSendPrivate\(text/.test(seg), '私密分支走现行私密发送队列');
  ok(!/qqMail/.test(seg), '⛔ 私密分支不发邮箱（成本/金额不该再复制一份到邮箱）');
  ok(/return true;\s*\/\//.test(seg), '⛔ 私密分支接管后返回，不再往下走群机器人+邮箱');
  ok(!/\bfeishuSend\s*\(/.test(seg) && /禁止退回公共群/.test(seg), '⛔ 私密通道失败或未知均禁止公共兜底');
  ok(/manual:_manual/.test(seg) && /inManualPush\(\)/.test(fn), '手动推送上下文传递到现行私密队列');
}

console.log('\n④ 持仓推送：私密才写金额，没配必须继续脱敏');
{
  // 把 holdings.js 里真实的脱敏/金额/文案逻辑抠出来跑 —— 不看注释，看产出
  const sandbox = [
    'const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };',
    grabConst('RISK_TAG', HSRC),
    grabConst('stripAmt', HSRC),
    grabConst('lvlName', HSRC),
    grabFn('amtLine', HSRC),   // ⚠️ amtLine 是 function 声明（不是 const 箭头），抓错会直接崩
    grabConst('_priv', HSRC),
    grabConst('riskLine', HSRC),
    grabConst('pushTail', HSRC),
    'return { riskLine, amtLine, pushTail, stripAmt };'
  ].join('\n');
  const mk = new Function('privReady', sandbox);

  const item = { name: '奥士康', code: '002913', cost: 32.5, shares: 1000, price: 28.4, market: 28400, costAmt: 32500, profitAmt: -4100, floatPct: -12.62, dayPnl: -800, level: 'danger' };
  const act = { type: '止损', urgent: true, text: '已跌破止损线 -8%（当前 28.40 元，成本 32.50 元）', why: '跌破5日线29.10 · 主力净流出1200万 · 当日-3.2%' };

  const pub = mk(() => false);      // 未配私密 → 发群里
  const priv = mk(() => true);      // 已配私密 → 只发本人

  const sPub = pub.riskLine({ x: item, a: act });
  const sPriv = priv.riskLine({ x: item, a: act });

  ok(!/元/.test(sPub), '⛔ 未配私密：推送里一个"元"都不许出现（金额/成本不能进群）', JSON.stringify(sPub.slice(0, 60)));
  ok(!/32\.5/.test(sPub) && !/股/.test(sPub), '⛔ 未配私密：成本与股数同样抹掉');
  ok(/止损/.test(sPub) && /跌破5日线/.test(sPub), '未配私密：风险动作与技术依据照常保留（脱敏不是失声）');

  ok(/28\.4/.test(sPriv) && /32\.5/.test(sPriv), '⛔ 配了私密：现价与成本都写出来');
  ok(/1000\s*股/.test(sPriv), '⛔ 配了私密：股数写出来', (sPriv.match(/股[^·\n]*/) || [])[0]);
  ok(/浮亏\s*-4100\s*元/.test(sPriv), '⛔ 配了私密：浮亏金额写出来（这才是"亏了多少"）', (sPriv.match(/浮[盈亏][^·\n]*/) || [])[0]);
  ok(/市值 28400 元/.test(sPriv), '配了私密：市值写出来');
  ok(sPriv.indexOf('💰') > 0, '金额独立成行（不混进依据里，好读）');

  ok(/只发你的私密机器人/.test(priv.pushTail()), '私密态尾注说明"群里看不到"');
  ok(/不在消息中显示/.test(pub.pushTail()), '非私密态尾注仍是"不显示金额"的老说法');

  // 缺行情/缺成本时不能硬凑出假金额（price=0 会算出 -成本×股数 的巨额假亏损）
  const bad = { name: '测试', code: '000000', cost: 0, shares: 1000, price: 0, market: 0, costAmt: 0, profitAmt: 0, floatPct: null, dayPnl: 0, level: 'ok' };
  const sBad = priv.riskLine({ x: bad, a: { type: '持有', text: 'x', why: 'y' } });
  ok(!/浮[盈亏]/.test(sBad) && !/成本/.test(sBad), '⛔ 缺行情/缺成本时不硬凑金额（避免算出巨额假亏损）', JSON.stringify(sBad.slice(-40)));
}

console.log('\n⑤ 持仓清空通知：明细不许再被 force 参数吃掉');
{
  // ⛔ 老 bug：pushAll('标题', '正文') —— 第二参是 force，正文被当成 force=true 吞掉，
  //    手机只收到一行标题，被清了哪几只根本看不到。现在正文必须并入第一个参数。
  const fn = grabFn('clearAll', HSRC);
  const i = fn.indexOf('pushAll(');
  const call = fn.slice(i, fn.indexOf(');', i) + 2);
  ok(/持仓已清空 ═══\\n/.test(call), '⛔ 标题与正文合成一个 text（不再把正文塞进 force）');
  ok(/true, \{ private: true \}/.test(call) || /true,\s*\{\s*private:\s*true\s*\}/.test(call), '清空通知显式 force=true 且走私密通道');
  ok(/已被清空/.test(call), '正文含"已被清空"明细');
  ok(/一键还原/.test(call), '正文含还原指引（误删时唯一的补救提示）');
}

console.log('\n⑥ 配置接口：格式校验 + 先体检后落盘 + 可停用');
{
  const settings=require('./src/server/feishu-settings');
  ok(SRC.includes("['private','feishuSecWebhook','feishuSecSecret','secVerify']"), '旧私密通道写入合同仍接纳原字段');
  ok(!settings.hookId('https://wrong.example/open-apis/bot/v2/hook/fake-private'), '私密地址必须是飞书 HTTPS 原址');
  ok(SRC.includes('return handleFeishuSettings(req,res,{'), '旧入口复用经过校验的新私密通道处理器');
  const disabled=settings.channelValues({feishuPrivateOverride:true,feishuSecWebhook:''},{V6_FEISHU_PRIVATE_WEBHOOK:SEC_URL},'private');
  ok(!disabled.id,'停用的私密通道不会回落到环境默认值');
  ok(SRC.includes('feishuSecMask: feishuSecMask()'), '状态读回打码地址');
  ok(settings.channelValues({feishuSecSecret:'per-channel'}, {},'private').secret==='per-channel','私密签名独立');

}

console.log('\n⑦ 行尾与版本');
{
  ok(!/\r/.test(SRC), 'server.js 无 CRLF（Edit 陷阱）');
  ok(!/\r/.test(HSRC), 'holdings.js 无 CRLF');
  const v = (SRC.match(/APP_VER = '([^']+)'/) || [])[1];
  ok(/^\d{8}[a-z]{2}$/.test(v || ''), '版本号格式正常', v);
  const html = fs.readFileSync(path.join(__dirname, 'public', 'nova', 'index.html'), 'utf8');
  const hv = (html.match(/name="application-version" content="([^"]+)"/) || [])[1];
  ok(v === hv, '⛔ 当前双端正式FAYO入口版本必须与服务端一致', v + ' vs ' + hv);
}

console.log(`\n──── 结果：${pass} 通过 / ${fail} 失败 ────`);
process.exit(fail ? 1 : 0);
}
main().catch(error=>{console.error('私密通道检查未完成：',error?.stack||error);process.exit(1);});
