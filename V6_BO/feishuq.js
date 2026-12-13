// 飞书机器人发送队列 —— 串行 + 最小间隔 + 限频退避重发 + 队列上限
// ---------------------------------------------------------------------------
// 为什么要有这一层（2026-09-29 线上事故）：
//   同一次 tick 里会连着触发好几类信号（竞价异动 / 补涨龙 / 选股 / 模拟盘 …），
//   原来 pushAll 是「来一条并发打一次 open.feishu.cn」，同一秒能冲出 5 条，
//   线上 push-log 实拍到：❌ 发送失败 code=9499 too many request。
//   丢的是随机一条，**丢了用户也不知道**，属于典型的静默失败。
// 所以：串行化 + 两条之间留出间隔；真撞限频了退避补发几次；补发仍失败才回调 false。
// 队列有上限 —— 宁可丢一条旧快报并记日志，也不能让内存被慢慢撑爆。
//
// 抽成独立模块是为了能单测（本项目铁律：凡是「丢了也没人知道」的逻辑都要有测试）。
//
// ⛔⛔ 2026-10-06 补（本轮角度：错误分支里的资源与状态回滚）：
//    `st.running` 是这里唯一的互斥资源 —— 取出任务时置 true、**回调里**才置回 false。
//    而 `sendOnce` 是外部传入的，只要有**任何一条出口忘了调回调**，这个标志就永久停在 true：
//      · 未配置机器人地址时 feishuSendOnce 直接 return（旧版连 cb 都不调）→ 第一条就锁死；
//      · https 请求没设超时，对端接受连接却永不响应 / socket 半开 → 回调永远不来；
//      · sendOnce 内部抛异常 → 同样没人收尾。
//    后果是整个飞书通道此后**一条都发不出去**，而且静悄悄：pushAll 照样返回 true，
//    面板推送流水里一条"已送达/失败"都没有（那是回调里才写的），用户只看到"今天没消息"。
//    实测复现：sendOnce 不回调 → 3 条消息只飞出去第 1 条，队列积压 2 条且 running 恒真。
//    现在加看门狗：guardMs 内没有回音就按失败结算、强制放行队列，并计入 stats.guarded。
'use strict';
const runtimeTrace = require('./src/core/runtime-trace');

// 判定是否属于「可以重试」的限频错误。
// 飞书自定义机器人撞频时会返回 {"code":9499,"msg":"too many request"}，
// 网关层还可能直接给 HTTP 429。其余错误（地址无效、消息格式非法、签名过期）
// 重试多少次都一样，必须立即回调失败，别把队列堵死。
// A bare business code is not proof of rate limiting (9499 can be a bad request).
const RETRYABLE = /too many requests?|\b429\b|\b11232\b/i;
const UNKNOWN = /结果未知|未确认|超时|未回调|timeout|timed?\s*out|ETIMEDOUT|ESOCKETTIMEDOUT|socket|ECONN|EPIPE|ENOTFOUND|EAI_AGAIN|EHOST|ENET|网络异常|请求失败|Premature|aborted|断连|回执.*矛盾|HTTP\s+(?:408|5\d\d)\b/i;

// Lower numbers dispatch first. Keep the original boolean callers compatible;
// unknown values must not become urgent merely because they are truthy.
function queuePriority(value) {
  switch (value) {
    case true: case 'P0': return 0;
    case 'P1': return 1;
    case false: case undefined: case 'P2': return 2;
    case 'P3': default: return 3;
  }
}

function createQueue(sendOnce, opt) {
  const o = opt || {};
  const trace = o.trace || runtimeTrace;
  const minGap = Number.isFinite(o.minGap) ? o.minGap : 1200;   // 两条之间最小间隔(ms)
  const maxQ = Math.max(1, o.maxQ || 200);                      // 队列上限
  const retry = Number.isFinite(o.retry) ? o.retry : 2;         // 限频补发次数
  const log = o.log || null;                                    // 形如 { warn(){}, error(){} }
  const sleepFn = o.sleep || ((ms, fn) => setTimeout(fn, ms));  // 可注入假时钟做单测
  const now = o.now || Date.now;
  const setTimer = o.setTimer || setTimeout;
  const clearTimer = o.clearTimer || clearTimeout;
  const scheduleAttempt = typeof o.scheduleAttempt === 'function' ? o.scheduleAttempt : null;
  // 看门狗时限：超过这么久还没回调就按失败结算，把 running 还回去（可用 guardMs 覆盖做测试）
  const guardMs = Number.isFinite(o.guardMs) ? o.guardMs : 25000;
  // DTL 62.f: 普通消息回执挂起不得无限阻塞 P0。普通任务已派发且回执未归、
  // 队列出现 P0 时，超过 p0PreemptMs 按结果未知结算普通任务（不重试、保留
  // 去重持有语义），放行 P0。抢占检查有两个触发点：派发后 p0PreemptMs 的
  // 定时器（覆盖 P0 已在等待），以及 P0 入队时（覆盖 P0 在定时器到期之后
  // 才到达——此时普通回执已挂起超过 p0PreemptMs，入队即结算，不等看门狗）。
  // 与主Codex统一收口前以此为可审查候选。
  const p0PreemptMs = Number.isFinite(o.p0PreemptMs) ? o.p0PreemptMs : 3000;
  // The ordinary attempt currently awaiting its receipt, if any:
  // { dispatchedAt, preempt }. Cleared on settle; P0 attempts never register.
  let activeOrdinaryAttempt = null;

  const st = { q: [], running: false, lastAt: null, dropped: 0, retried: 0, guarded: 0, callbackErrors: 0 };

  function report(level, message) {
    try { if (log && typeof log[level] === 'function') log[level](message); } catch {}
  }
  function notify(job, ok, info) {
    // Restore the originating job even if the callback is invoked by a later timer.
    try { job.queueSpan.run(() => { if (typeof job.cb === 'function') job.cb(ok, info); }); }
    catch { st.callbackErrors++; report('error', '发送结果回调异常，队列继续运行'); }
  }

  function drain() {
    if (st.running) return;
    const job = st.q.shift();
    if (!job) return;
    st.running = true;
    const wait = st.lastAt === null ? 0 : Math.max(0, minGap - (now() - st.lastAt));
    sleepFn(wait, () => runJob(job));
  }

  // 真正发起一次发送。补发时会被再次调用（每次都重新上哨），因此"已结算"标记必须每次新建。
  function runJob(job) {
    // Queue duration ends at its first dispatch, not at receiver confirmation.
    // Every retry stays associated with the original enqueue, not a previous job.
    job.queueSpan.end();
    return job.queueSpan.run(() => {
      const attempt = trace.begin('notification.attempt');
      return attempt.run(() => runAttempt(job, attempt));
    });
  }
  function runAttempt(job, attempt) {
    let settled = false;
    let guard = null;
    let admitted = false;
    const finish = (ok, info, noRetry = false, outcome = null) => {
      if (settled) return;                 // 只认第一次结果：真实回调与看门狗可能都来
      settled = true;
      if (activeOrdinaryAttempt && activeOrdinaryAttempt.finish === finish) activeOrdinaryAttempt = null;
      if (guard !== null) { try { if (guard && typeof guard.clear === 'function') guard.clear(); else clearTimer(guard); } catch {} guard = null; }
      st.lastAt = now();
      // An uncertain transport outcome may include a copied 429/rate-limit
      // message. Only a definite rejection can release this attempt for retry.
      const canRetry = !noRetry && !ok && !UNKNOWN.test(String(info)) && RETRYABLE.test(String(info));
      if (canRetry && (job.tries || 0) < retry) {
        attempt.end('failed', 'DELIVERY_RETRY');
        job.tries = (job.tries || 0) + 1;
        st.retried++;
        // DTL 62.f: ordinary retry backoff must not hold the queue ahead of
        // a waiting P0 risk alert; defer retry behind queued P0 (bounded
        // occupation). Unknown outcomes never reach here, so retry
        // idempotency is preserved. P0's own retry is unchanged.
        if (job.priority > 0 && st.q.some(q => q.priority === 0)) {
          st.running = false;
          const idx = st.q.findIndex(q => q.priority > 0);
          if (idx < 0) st.q.push(job); else st.q.splice(idx, 0, job);
          report('warn', '普通消息补发让位于等待中的重大风险通知');
          drain();
          return;
        }
        const back = Math.max(minGap, 1500 * job.tries);
        report('warn', `撞飞书限频，${back}ms 后第 ${job.tries} 次补发`);
        sleepFn(back, () => runJob(job));  // 插回最前：这条已经在用户"该收到"的时间窗里了
        return;
      }
      // Only classify the original transport callback; do not record a
      // notification.delivery span or claim that any receiver saw the message.
      if (outcome === 'blocked') attempt.end('blocked', 'NOTIFICATION_BLOCKED');
      else if (outcome === 'unknown' || (ok !== true && UNKNOWN.test(String(info)))) attempt.end('unknown', 'DELIVERY_UNKNOWN');
      else if (ok === true) attempt.end('completed');
      else if (ok === false) attempt.end('failed', 'DELIVERY_FAILED');
      else attempt.end('unknown', 'DELIVERY_UNKNOWN');
      st.running = false;                  // ⛔ 唯一把互斥资源还回去的地方
      try { notify(job, ok, info); } finally { drain(); }
    };
    const run = () => {
      if (settled || admitted) return;
      admitted = true;
      // Recheck only after a shared platform slot is available. The receipt
      // watchdog must not expire while waiting and permit a later ghost send.
      if (typeof job.beforeSend === 'function') {
        try {
          const reviewed=job.beforeSend();
          if(reviewed!==true && (!reviewed || reviewed.ok!==true)) { finish(false,reviewed&&reviewed.why||'派发前审核未通过',true,'blocked');return; }
        } catch (_) { finish(false,'派发前审核不可用',true,'blocked');return; }
      }
      try {
        guard = setTimer(() => {
          if (settled) return;
          st.guarded++;
          report('error', `发送超过 ${guardMs}ms 没有回音，强制放行队列（结果未知）`);
          finish(false, `送达结果未知：发送超时（${guardMs}ms 未回调）`);
        }, guardMs);
        if (job.priority > 0 && p0PreemptMs > 0 && p0PreemptMs < guardMs) {
          const preempt = () => {
            if (settled || !st.q.some(q => q.priority === 0)) return;
            st.guarded++;
            report('warn', '普通消息回执挂起，让位于等待中的重大风险通知（结果未知，不重试）');
            finish(false, '送达结果未知：普通消息回执挂起被重大风险通知抢占', true, 'unknown');
          };
          const preemptTimer = setTimer(preempt, p0PreemptMs);
          const origGuard = guard;
          guard = { clear: () => { clearTimer(origGuard); clearTimer(preemptTimer); } };
          // Register so a P0 arriving after the timer already fired (no P0
          // was waiting then) can still trigger the check at enqueue time.
          activeOrdinaryAttempt = { dispatchedAt: now(), finish, preempt };
        }
      } catch { finish(false,'发送回执看门狗不可用，未发送',true,'blocked');return; }
      try {
        sendOnce(job.text, finish);
      } catch (_) {
        // A synchronous throw can occur after request.end(). Keep the public
        // callback unknown as well as its trace, so callers retain dedup holds.
        finish(false, '送达结果未知：发送请求异常', true, 'unknown');
      }
    };
    const reject = (reason, outcome) => {
      if (settled || admitted) return;
      finish(false,typeof reason==='string'?reason:'发送调度不可用，未发送',true,outcome==='unknown'?'unknown':'blocked');
    };
    if (!scheduleAttempt) { run();return; }
    try { scheduleAttempt(job.text,{priority:'P'+job.priority,run,reject}); }
    catch { reject('发送调度不可用，未发送'); }
  }

  function send(text, cb, opts) {
    // Do not pass message text, webhook credentials, OTPs or callback payloads
    // into trace metadata. The existing bounded ring controls diagnostic cost.
    const job = { text, cb, priority: queuePriority(opts ? opts.priority : undefined),beforeSend:opts&&typeof opts.beforeSend==='function'?opts.beforeSend:null,
      queueSpan:trace.begin('notification.queue') };
    if (st.q.length >= maxQ) {
      // The queue is ordered by priority and then arrival. Evict the oldest
      // member of the lowest eligible level, never a higher-priority job or P0.
      const lowest = st.q[st.q.length - 1].priority;
      const index = lowest > 0 && lowest >= job.priority
        ? st.q.findIndex(item => item.priority === lowest) : -1;
      st.dropped++;
      report('error', '发送队列已满，拒绝或移除一条尚未发送的消息');
      // Do not evict a pending OTP/risk alert to accommodate a routine bulletin.
      if (index < 0) { job.queueSpan.end('blocked','QUEUE_FULL');notify(job, false, '发送队列已满，该条未发送'); return st.q.length; }
      const [drop] = st.q.splice(index, 1);
      // Insert first, then notify: a reentrant callback must still see a bounded queue.
      job.droppedJob = drop;
    }
    // Insert after every existing job at the same level: P0 > P1 > P2 > P3,
    // FIFO within each level. An active attempt/retry retains its original slot.
    const index = st.q.findIndex(item => item.priority > job.priority);
    st.q.splice(index < 0 ? st.q.length : index, 0, job);
    // A durable risk reservation is not evidence of queue admission. Report
    // actual insertion before dispatch; if its archive cannot be saved, stop
    // this job without claiming an external attempt or bypassing any review.
    if(typeof opts?.onQueued==='function'){
      let recorded=false;try{recorded=opts.onQueued({queuedAt:now()})!==false;}catch{}
      if(!recorded){
        st.q.splice(st.q.indexOf(job),1);
        job.queueSpan.end('blocked','NOTIFICATION_BLOCKED');
        if(job.droppedJob){const drop=job.droppedJob;delete job.droppedJob;drop.queueSpan.end('blocked','QUEUE_FULL');notify(drop,false,'发送队列已满，该条被丢弃');}
        notify(job,false,'入队记录未确认，该条未发送');drain();return st.q.length;
      }
    }
    if (job.droppedJob) { const drop = job.droppedJob; delete job.droppedJob; drop.queueSpan.end('blocked','QUEUE_FULL');notify(drop, false, '发送队列已满，该条被丢弃'); }
    // DTL 62.f: a late P0 must not wait out the watchdog behind an ordinary
    // receipt that has already hung past p0PreemptMs. If the grace period
    // has not elapsed yet, the dispatch timer fires on schedule and sees
    // this P0 in the queue. Insert-first above keeps drain order correct:
    // preempting settles the ordinary job and drain() picks this P0 next.
    if (job.priority === 0 && activeOrdinaryAttempt &&
        now() - activeOrdinaryAttempt.dispatchedAt >= p0PreemptMs) {
      activeOrdinaryAttempt.preempt();
    }
    drain();
    return st.q.length;
  }

  return {
    send,
    get size() { return st.q.length; },
    get running() { return st.running; },
    stats: () => ({ queued: st.q.length, dropped: st.dropped, retried: st.retried, guarded: st.guarded, callbackErrors: st.callbackErrors, running: st.running })
  };
}

module.exports = { createQueue, RETRYABLE };
