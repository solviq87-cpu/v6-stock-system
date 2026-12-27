// 私密派发卡住时必须释放队列，保留尝试过的占位。派发前拦截可撤回。
// 保留设备签发失败与持仓快照的实际回归。旧设备共享审批和邮件补发已撤销。
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = __dirname;
const SV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const HJ = fs.readFileSync(path.join(ROOT, 'holdings.js'), 'utf8');
// ⛔ 一律在剥掉注释的版本上判"活代码"：本项目注释里会逐字引用旧写法来解释历史 bug（已踩 12 次）
const { stripNoise } = require('./_codescan.js');
const CODE_K = stripNoise(SV, { keepStrings: true });
// ⛔ holdings.js 的注释里会逐字引用旧写法 `JSON.stringify(HOLD)` 来解释这个 bug ——
//    在原文上判"旧写法是否还在"必然误伤（第 13 次踩），必须走剥注释版本。
const HJ_K = stripNoise(HJ, { keepStrings: true });

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('对勾 ' + name); }
  else { fail++; console.log('❌ ' + name + (detail ? '  → ' + detail : '')); }
}
function group(t) { console.log('\n── ' + t + ' ──'); }
// ⛔ 语义边界取块：钉死 slice(i, i+N) 会被上游新加的注释/代码切歪（已踩多次）
function block(startMarker, endMarker) {
  const i = CODE_K.indexOf(startMarker);
  if (i < 0) return '';
  const j = endMarker ? CODE_K.indexOf(endMarker, i) : CODE_K.indexOf('\nfunction ', i + 1);
  return CODE_K.slice(i, j < 0 ? CODE_K.length : j);
}

(async () => {
  // ============================================================
  group('[1] 飞书队列：一次"永不回调"不许把整个通道锁死');
  {
    const Q = require('./feishuq.js');
    const sleep = 300;
    const mk = (sendOnce, cfg) => Q.createQueue(sendOnce, Object.assign({
      minGap: 0, maxQ: 10, retry: 0, guardMs: 60,
      sleep: (ms, fn) => setImmediate(fn),
      log: { warn() {}, error() {} }
    }, cfg || {}));

    // ① sendOnce 永不回调（= 未配置机器人地址 / 请求挂住）
    {
      const sent = [], cbs = [];
      const q = mk((text, cb) => { sent.push(text); /* 就是不回调 */ });
      q.send('第一条', (o, i) => cbs.push({ o, i }));
      q.send('第二条', (o, i) => cbs.push({ o, i }));
      q.send('第三条', (o, i) => cbs.push({ o, i }));
      await new Promise(r => setTimeout(r, sleep));
      ok('三条都发了出去（看门狗把队列放行了）', sent.length === 3, '只发了 ' + sent.length + ' 条');
      ok('队列已排空', q.size === 0, 'size=' + q.size);
      ok('running 已复位（互斥资源还回去了）', q.running === false);
      ok('看门狗计数已记录', q.stats().guarded >= 1, JSON.stringify(q.stats()));
      ok('被卡住的那几条都收到了失败回调（不静默）',
        cbs.length === 3 && cbs.every(c => c.o === false), JSON.stringify(cbs));
      ok('失败原因写明是超时', cbs.length > 0 && /超时/.test(String(cbs[0].i)), String(cbs[0] && cbs[0].i));
      // 反证：把看门狗时限改成极大值，队列必须重新锁死 —— 证明这条断言真的在测看门狗
      const q2 = mk((text, cb) => { /* 不回调 */ }, { guardMs: 60 * 60 * 1000 });
      let n2 = 0;
      q2.send('A', () => {}); q2.send('B', () => {});
      await new Promise(r => setTimeout(r, 120));
      ok('反证：没有看门狗（时限极大）时队列照样锁死', q2.running === true && q2.size === 1,
        `running=${q2.running} size=${q2.size}`);
    }
    // ② sendOnce 同步抛异常
    {
      const sent = [];
      const privateReason = 'boom: webhook=PRIVATE_WEBHOOK_CANARY otp=PRIVATE_OTP_CANARY';
      let attempts = 0;
      const q = mk(() => { attempts++; throw new Error(privateReason); }, { retry: 3 });
      let got = null;
      q.send('X', (o, i) => { got = { o, i }; });
      q.send('Y', () => { sent.push('Y'); });
      await new Promise(r => setTimeout(r, sleep));
      ok('sendOnce 抛异常也要结算（不许带走队列）', !!got && got.o === false, JSON.stringify(got));
      ok('异常之后队列仍能继续发', sent.indexOf('Y') >= 0);
      // 同步异常可能发生在 request.end() 之后。公开回调须保留未知态，
      // 并使用隐私化原因；原始异常可能带 webhook / OTP，不能要求回显。
      ok('异常回调明确保留送达未知和请求异常原因',
        !!got && got.i === '送达结果未知：发送请求异常', String(got && got.i));
      ok('异常回调不泄露原始异常中的 webhook / OTP',
        !!got && !/PRIVATE_|webhook=|otp=/.test(String(got.i)));
      ok('异常结果未知不自动重发原消息（即使允许限频重试）',
        attempts === 2 && q.stats().retried === 0, JSON.stringify(q.stats()));
      ok('反证：直接把原始异常带回会泄露私密值',
        /PRIVATE_WEBHOOK_CANARY/.test(String(new Error(privateReason).message)));
    }
    // ③ 正常回调不受影响：看门狗不能把成功的消息误判成失败
    {
      const q = mk((text, cb) => cb(true, 'ok'), { guardMs: 40 });
      const got = [];
      q.send('A', (o) => got.push(o)); q.send('B', (o) => got.push(o));
      await new Promise(r => setTimeout(r, sleep));
      ok('正常路径全部回调成功，没被看门狗误伤', got.length === 2 && got.every(x => x === true), JSON.stringify(got));
      ok('正常路径不产生看门狗计数', q.stats().guarded === 0, JSON.stringify(q.stats()));
    }
  }

  // ============================================================
  group('[2] 私密派发的占位与归档');
  {
    const send=block('function feishuSendPrivate(');
    ok('缺少路由也返回可结算回执',send.includes('if (!job.id) return Promise.resolve('));
    ok('必须先有原始归档才允许入队',send.indexOf('if(!job.archiveAdmission)return Promise.resolve(')>0 &&
      send.indexOf('_fsPrivateQueue.send(')>send.indexOf('if(!job.archiveAdmission)return Promise.resolve('));
    ok('只用私密队列并保存回执',send.includes("feishuChannel('private')")&&send.includes('job.archiveAdmission.settle(ok,msg)'));
    const push=block('function pushAll(text, force, opts) {','const pushWecom = pushAll;');
    ok('零外发才允许从回执释放占位',/if \(deliveryAudit\?\.attemptCount===0\) \{[^{}]*?(?:\{[^{}]*\}[^{}]*)?_release\(/s.test(push));
    ok('无旧通道和邮件补发',!/\b(?:feishuSend|sendQQMail|qqMail)\s*\(/.test(push));
  }
  // Reuse the actual isolated publisher/receipt replay. No alternate sender
  // or simulated success condition is maintained in this legacy entry.
  group('[3] 已尝试、超时和网关拒绝均不得释放占位');
  {
    const result=require('node:child_process').spawnSync(process.execPath,['--test','tests/producer-claim-recovery.test.js'],
      {cwd:ROOT,encoding:'utf8',timeout:90000});
    ok('原业务发送端的实际异步结算',result.status===0&&/^# fail 0$/m.test(result.stdout||''));
  }

  group('[4] 授权码：先签发、后烧码（签不出来就把码还回去）');
  {
    const rd = block("if (p === '/api/auth/redeem' && req.method === 'POST') {");
    const iDel = rd.indexOf('AUTH_CODES.delete(code)');
    const iIssue = rd.indexOf('issueDevice(');
    ok('取到 redeem 路由块', rd.length > 0);
    ok('仍然有用后即焚', iDel >= 0);
    ok('⛔ 烧码排在签发之后（旧写法是先烧，签不出来就白烧一次）',
      iDel >= 0 && iIssue >= 0 && iDel > iIssue, `delete=${iDel} issue=${iIssue}`);
    ok('签发包在 try 里', /try \{[\s\S]{0,200}issueDevice\(/.test(rd));
    ok('签发失败时明确告诉用户码没被消耗', /没有被消耗/.test(rd));
    ok('签发失败回 ok:false 而不是把异常冒出去',
      /catch \(e\) \{[\s\S]{0,400}return json\(res, \{ ok: false/.test(rd));
    ok('签不出令牌（空值）也不烧码', /if \(!_dt \|\| !_tk\) return json\(res, \{ ok: false/.test(rd));
  }

  // ============================================================
  group('[5] 旧共享审批不可再签发令牌');
  ok('不存在分享设备处理器',!CODE_K.includes('/api/lock/pending-')&&!CODE_K.includes('_vpGet('));

  group('[6] 快照必须存"操作之前"的持仓（一键还原的救命按钮）');
  {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rollback-snap-'));
    const seed = {
      capital: 100000,
      items: [
        { code: '600905', name: '三峡能源', cost: 5.2, shares: 2000 },
        { code: '601398', name: '工商银行', cost: 6.1, shares: 1000 }
      ],
      stopPct: -8, reducePct: -4, takePct: 15, maxPosPct: 90
    };
    fs.writeFileSync(path.join(tmp, 'holdings.json'), JSON.stringify(seed));
    const HD = require('./holdings.js')({
      fs, path, dir: tmp,
      S: { stocks: [], klines: new Map() },
      em: { emit() {}, fetchBatchSnapshot: async () => [] },
      sseSend() {}, sseSendEdit() {}, pushAll: async () => ({ ok: true })
    });
    const snapshotPath=file=>path.join(tmp,'.holdings_bak',path.basename(file));
    ok('起点两条持仓', (HD.raw.items || []).length === 2, String((HD.raw.items || []).length));
    HD.remove('601398');
    const rec = HD.ops(50).slice(-1)[0];
    ok('删除留了快照文件名', !!(rec && rec.snapshot), rec && String(rec.snapshot));
    ok('快照文件真的存在', !!(rec && rec.snapshot && rec.snapshot===path.basename(rec.snapshot)&&fs.existsSync(snapshotPath(rec.snapshot))));
    const snapItems = JSON.parse(fs.readFileSync(snapshotPath(rec.snapshot), 'utf8')).items || [];
    const codes = snapItems.map(x => x.code);
    // ⛔ 这就是本轮最要命的一条：旧写法快照里只有"删剩下的"，被删的那只根本不在
    ok('⛔ 快照里含被删掉的那只（否则一键还原救不回来）',
      codes.indexOf('601398') >= 0, '快照里只有: ' + codes.join(','));
    ok('快照里也含没被删的那只', codes.indexOf('600905') >= 0, codes.join(','));
    // 一键还原要真能还原回两条
    const rr = HD.restore(path.basename(rec.snapshot));
    ok('一键还原返回 ok', rr && rr.ok, JSON.stringify(rr));
    ok('⛔ 还原后【被删的那只】真的回来了',
      (HD.raw.items || []).some(x => x.code === '601398'),
      (HD.raw.items || []).map(x => x.code).join(','));
    // 清空：旧写法下快照是空的，彻底救不回来
    HD.clearAll();
    const recC = HD.ops(50).slice(-1)[0];
    ok('清空也留了快照', !!(recC && recC.snapshot));
    const snapC = JSON.parse(fs.readFileSync(snapshotPath(recC.snapshot), 'utf8')).items || [];
    ok('⛔ 清空的快照不是空列表（旧的写法下它恒为空，还原出来还是空的）',
      snapC.length >= 1, '快照条数=' + snapC.length);
    ok('清空的快照里含被清掉的那只', snapC.some(x => x.code === '601398') || snapC.some(x => x.code === '600905'),
      snapC.map(x => x.code).join(','));
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
    // 源码层面：snapshot 必须接受要保存的那一份，commit 必须传 before
    ok('snapshot 接受 items 参数', /function snapshot\(reason, items\)/.test(HJ));
    ok('快照写的是传入的那一份而不是当前 HOLD',
      HJ.includes('const snap = {...HOLD, items};'));
    ok('commit 传的是 before', /snapshot\(act, before\)/.test(HJ));
    // 反证
    // ⚠️ 只能在 snapshot 这一段里判：saveHold() 本来就写 JSON.stringify(HOLD)（那是落当前持仓，正确）
    const snapFn = HJ_K.slice(HJ_K.indexOf('function snapshot(reason, items) {'), HJ_K.indexOf('function commit('));
    ok('snapshot 落的是合并出来的那份，不是当前 HOLD', /JSON\.stringify\(snap\)/.test(snapFn));
    ok('反证：snapshot 里不再直接写当前 HOLD（那落的是改完之后的状态）',
      snapFn.length > 0 && !/JSON\.stringify\(HOLD\)/.test(snapFn));
  }

  console.log(`\n${pass} 通过 / ${fail} 失败`);
  process.exit(fail ? 1 : 0);
})();
