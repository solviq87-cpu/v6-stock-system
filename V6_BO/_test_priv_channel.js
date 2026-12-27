// 仅已核验的本人私密飞书可承载通知。缺少绑定、失败和超时均不得切换通道。
// 分别核对安全队列、普通推送、持仓脱敏、私有部署配置与正式入口版本。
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

const id = require('node:crypto').randomUUID();
const SEC_URL = new URL('/open-apis/bot/v2/hook/'+id,'https://open.feishu.cn').href;
const settings=require('./src/server/feishu-settings');
console.log('① 只承认可用的所有者路由，未核验时一律关闭');
{
  const api=new Function('privateOwnerRoute','feishuSettings',
    ['feishuChannel','feishuSecId','feishuSecReady','feishuSecMask','privReady'].map(n=>grabFn(n)).join('\n')+
    '\nreturn {feishuChannel,feishuSecId,feishuSecReady,feishuSecMask,privReady};')(()=>route,settings);
  let route=null;
  ok(!api.feishuSecReady()&&!api.privReady()&&api.feishuSecMask()==='(未核验)','无绑定时禁用通道');
  route={channel:settings.channelValues({}, {V6_FEISHU_PRIVATE_WEBHOOK:SEC_URL}, 'private')};
  ok(api.feishuSecReady()&&api.privReady()&&api.feishuSecId()===id,'核验路由可用');
  ok(api.feishuSecMask()===id.slice(0,4)+'****'+id.slice(-4),'只返回首尾');
  ok(!api.feishuChannel('public').id,'旧通道不再有效');
  route={channel:settings.channelValues({}, {V6_FEISHU_PRIVATE_WEBHOOK:'invalid'}, 'private')};
  ok(!api.feishuSecReady()&&!api.privReady(),'无效地址不可用');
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

console.log('\n③ 所有业务推送统一经过额度、静默和同一个私密队列');
{
  const fn=grabFn('pushAll');
  const iPriv=fn.indexOf('feishuSendPrivate(text');
  ok(iPriv>0&&fn.split('feishuSendPrivate(text').length===2,'只有一次私密派发');
  for(const gate of ['msgGate(','inQuietHours()'])
    ok(fn.indexOf(gate)>=0&&iPriv>fn.indexOf(gate),'派发前核对 '+gate);
  ok(!/\b(?:feishuSend|qqMail|sendQQMail)\s*\(/.test(fn),'无群发或邮件兜底');
  ok(/manual:_manual/.test(fn)&&/inManualPush\(\)/.test(fn),'手动通知沿用私密队列');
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

  const pub = mk(() => false);      // 未核验时只允许本地脱敏预览
  const priv = mk(() => true);      // 核验后只发本人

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

console.log('\n⑥ 安全部署环境是唯一凭据来源');
{
  const disabled=settings.channelValues({feishuPrivateOverride:true,feishuSecWebhook:''},{V6_FEISHU_PRIVATE_WEBHOOK:SEC_URL},'private');
  ok(!disabled.id,'主动停用不回退到环境');
  ok(!settings.channelValues({feishuSecWebhook:SEC_URL},{},'private').id,'未受保护的旧配置不授予路由');
  ok(SRC.includes('feishuSecMask: feishuSecMask()'),'状态只显示掩码');
  const secret=require('node:crypto').randomBytes(16).toString('hex');
  const pair=settings.channelValues({}, {V6_FEISHU_PRIVATE_WEBHOOK:SEC_URL,V6_FEISHU_PRIVATE_SECRET:secret},'private');
  ok(pair.secret===secret&&pair.id===id,'地址与签名来自同一部署来源');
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
