// P1-B 后台集成/入口 10 条隔离接线（2026-12-19，#1149 本地隔离新建，
// 未推送/未合并/未部署/不签收）。
// 范围：224 重分 P1-B 内部 92 中 p1b82 明确排除的「后台集成/入口 10」
// = R01 原行情中心复用、R02 原机会雷达复用、R03 真实扫描队列、
// R10 私密证据隔离、R11 原雷达后台集成、R13 六大策略完整识别、
// R16 多策略共振增强、R19 次日自动复盘调度、R23 全系统回归、
// SYS50 逐模块核对（docs/validation/fayo-224-reclassify-20261219.md）。
// 既有 muse-semantics-mod060302/mod0912 只做入参语义判定（partial，
// 自报自证层）；本层补的是后台侧可自解部分：单一隔离后台实例持有
// 原中心注册表/扫描队列/证据库/策略注册表/调度表/回归套件/模块
// 清单，10 条各有入口路由与状态机/复算，结论由后台实际状态导出，
// 不认载荷自报的进度/识别数/共振/全通过/核对结论：
//  R01/R02 只读原注册表同一份数据并回指纹，载荷另带一份不一致即拒；
//  R03 队列入队去重、状态机推进、进度后台复算，心跳过期不报运行中；
//  R10 证据按可信 ctx.accountId 隔离，错账号/查看角色全拒，公开
//      投影递归剥敏感键，审计只记动作不记敏感值；
//  R11 同端点只许注册一个原后台 handler（重复逻辑注册即拒），
//      集成核对靠实际调用原 handler 回读样本指纹，不认自报 sampleId；
//  R13 六大策略注册表由可信配置注入（恰六条），逐条实际调用
//      evaluator，缺 evaluator/抛错记 unknown 绝不计命中；
//  R16 只认本后台 R13 同 runId 同股同日结果，≥2 命中才共振，
//      增强量由结果账本逐行复算，串 run/串股拒绝；
//  R19 交易日历由可信配置注入，次一交易日排期，tick 干跑幂等
//      执行并留痕，迟到标 late 不倒填，干跑不冒充自然触发；
//  R23 实际执行注册套件逐项收集，空套件/抛错/失败不得报全通过，
//      汇总后台复算与声称对账；
//  SYS50 逐模块 01–12 证据清单，verdict 由规则导出（缺证据=missing、
//      重复实现=duplicate、测试失败=defect、无调用路径=wiring、
//      否则 reuse），自报 verdict 与导出不符即拒。
// 红线：isolated=true、countsAsReal=false、formallyAcceptedNew=0、
// acceptance 恒 not-formally-accepted；身份只认调用方 ctx，载荷自报
// accountId/role 与 ctx 不符即拒；不操作真实账户、不发真实通知、
// 不接正式入口；真实回包逐项核、正式入口集成、自然盘中/自然触发、
// 主工程签收仍属外部/验收层。未知编号/路由一律 out-of-scope。
// 中央集成判定真源：拒绝信封（ok=false/success=false/error）
// 零执行/不报正常，业务字段不误杀。
import { payloadRejection, simulatedMarker }
  from './muse-wiring-state.mjs';
import { stripSensitive, isSensitiveKey } from './muse-wiring-sensitive.mjs';
import { radarEvents } from './takeover-03.mjs';

const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = v => typeof v === 'string' && v.trim() ? v.trim() : null;
const code6 = v => typeof v === 'string' && /^\d{6}$/.test(v);
const dayOk = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(v + 'T00:00:00Z')) &&
  new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const BASE = Object.freeze({ isolated: true, countsAsReal: false,
  formallyAcceptedNew: 0, acceptance: 'not-formally-accepted',
  externalRemainder: '真实回包逐项核/正式入口集成/自然触发/主工程签收' });

function canon(v) {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (isObj(v)) return `{${Object.keys(v).sort()
    .map(k => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  return JSON.stringify(v) ?? '"#undefined"';
}
function hash53(s, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < s.length; i++) { const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0))
    .toString(16).padStart(14, '0');
}
const fpOf = v => `${hash53(canon(v), 1)}-${hash53(canon(v), 2)}`;
const clone = v => v === undefined ? undefined
  : JSON.parse(JSON.stringify(v));

export const P1B_BACKEND10_IDS = Object.freeze(
  ['R01', 'R02', 'R03', 'R10', 'R11', 'R13', 'R16', 'R19', 'R23', 'SYS50']);
// 入口路由表：隔离命名空间，路径可达只证明隔离接线，不冒充正式入口。
export const P1B_BACKEND10_ROUTES = Object.freeze({
  R01: 'GET /isolated/p1b/market-center/quote',
  R02: 'GET /isolated/p1b/opportunity-radar/events',
  R03: 'POST /isolated/p1b/scan-queue',
  R10: 'POST /isolated/p1b/private-evidence',
  R11: 'POST /isolated/p1b/radar-backend/invoke',
  R13: 'POST /isolated/p1b/strategies/recognize',
  R16: 'POST /isolated/p1b/strategies/resonance',
  R19: 'POST /isolated/p1b/review-schedule',
  R23: 'POST /isolated/p1b/regression/run',
  SYS50: 'POST /isolated/p1b/module-audit',
});
export const p1bBackend10Contract = id =>
  P1B_BACKEND10_IDS.includes(id)
    ? { id, route: P1B_BACKEND10_ROUTES[id], ...BASE } : null;

// 中央接线登记（2026-12-19 根因 A 批更新，取代此前 owner=null
// 缺口登记）：dispatch-truth 已登记 integrated 唯一 owner/分支
// p1b-backend10-isolation；hub dispatchIntegrated 在宿主供给
// opts.backend10 单实例+可信 ctx 时真执行本模块（路由表载荷
// 经 hub 供数翻译 seed 后回读），无供给时只贴隔离契约并明示
// supplyMissing，不冒充执行；live-entry mount 持有单实例并经
// dispatchLive→dispatchByTruth 透传，候选页供 sessionRole 与
// 已取回包路由表。仍缺（外部/主工程）：server 生产注册、真实
// 后台 handler/策略 evaluator/交易日历/回归套件供数、/api/state
// 暴露会话 accountId（R10 私密证据恒须真 accountId）、真实回包
// 逐项核与正式签收。导出名保留旧名防消费方断裂，语义以本登记为准。
export const P1B_BACKEND10_OWNER_NULL_GAP = Object.freeze({
  ids: P1B_BACKEND10_IDS,
  owner: 'integrated',
  ownerRoute: 'p1b-backend10-isolation',
  dispatchTruth: 'registered (integrated, unique branch, no shadow)',
  hub: 'execute-when-host-supplied (opts.backend10+ctx), ' +
    'else classified-isolated-contract with supplyMissing',
  liveEntry: 'mount holds single instance, dispatchLive passes ' +
    'backend10+ctx through dispatchByTruth',
  serverInjection: 'none (no production import/registration)',
  isolatedModule: 'muse-p1b-backend10-isolation',
  factory: 'createP1bBackend10',
  entries: Object.freeze(P1B_BACKEND10_IDS.map(id => Object.freeze({
    id, route: P1B_BACKEND10_ROUTES[id], owner: 'integrated',
    hubWired: true, countsAsReal: false }))),
  remainingSupply: Object.freeze([
    'R11 原雷达后台 handler、R13 六大策略 evaluator、R19 交易' +
      '日历、R23 回归套件须宿主/主工程注入，候选页无此供数恒 missing',
    'R10 须服务端会话 accountId（/api/state 现只给 sessionRole），' +
      'session-role 身份层级不放行私密证据',
    'R16 须同实例先跑 R13 得 runId 且结果账本有单/共振样本',
    'SYS50 须逐模块历史/原实现/调用路径/测试证据清单供数',
    '真实回包逐项核、自然盘中/触发、正式入口与主工程签收未验',
  ]),
  countsAsReal: false,
  acceptance: 'not-formally-accepted',
  signoffDelta: 0,
});
export const P1B_BACKEND10_CENTRAL_WIRING =
  P1B_BACKEND10_OWNER_NULL_GAP;

const ok = (id, computed, extra = {}) => ({ ok: true, id,
  state: 'isolated-ok', ...BASE, computed: stripSensitive(clone(computed)),
  ...extra });
const bad = (id, reason, computed = null) => ({ ok: false, id,
  state: 'rejected', ...BASE, reason,
  computed: computed === null ? null : stripSensitive(clone(computed)) });
const miss = (id, fields) => ({ ok: false, id, state: 'missing', ...BASE,
  reason: `必需入参缺失：${fields.join('、')}`,
  computed: { missingFields: fields } });

// config（可信注入，非载荷）：
//  tradingDays: 交易日历数组（R19）；strategies: [{id,evaluator?}]
//  恰六条（R13/R16）；radarBackend: {endpoint, handler} 原雷达后台
//  （R11）；suites: {name: () => ({total,passed,failed,skipped?})}
//  （R23）；now: () => epoch ms；staleMs: R03 心跳过期阈值。
export function createP1bBackend10(config = {}) {
  const now = typeof config.now === 'function' ? config.now : Date.now;
  const staleMs = fin(config.staleMs) && config.staleMs > 0
    ? config.staleMs : 60_000;
  const tradingDays = Array.isArray(config.tradingDays)
    ? [...new Set(config.tradingDays.filter(dayOk))].sort() : [];
  const strategies = Array.isArray(config.strategies)
    ? config.strategies : [];
  const suites = isObj(config.suites) ? config.suites : {};

  const marketCenter = new Map();   // `${code}|${day}` -> quote（原中心）
  const radarOrigin = new Map();    // eventId -> event（原机会雷达）
  const queue = new Map();          // code -> job（R03）
  let rosterCount = 0, queueDay = null, heartbeatAt = null;
  let rosterKey = null; // 当日名册指纹，防中途换分母
  const evidence = new Map();       // id -> {owner,visibility,sharedWith,data}
  const radarHandlers = new Map();  // endpoint -> handler（R11 单注册）
  if (isObj(config.radarBackend) && str(config.radarBackend.endpoint) &&
      typeof config.radarBackend.handler === 'function')
    radarHandlers.set(config.radarBackend.endpoint,
      config.radarBackend.handler);
  const runs = new Map();           // runId -> R13 结果（R16 唯一来源）
  const outcomeRows = [];           // R16 结果账本逐行
  const schedules = new Map();      // `${signalDay}` -> R19 排期
  const audit = [];                 // 只记 id/动作/结果，不记敏感值
  let seq = 0;
  const trace = (id, action, result) =>
    audit.push({ seq: ++seq, id, action, result, at: now() });

  // 身份门：只认 ctx；载荷自报身份与 ctx 不符即拒（防自报冒充）。
  // 两层级如实分列（结果 identityTier 标注）：account=服务端会话
  // accountId+role；session-role=宿主只拿到服务端 sessionRole
  // （候选页 /api/state 现状，无 accountId）——仅非私密条目可走，
  // R10 私密证据恒须 account 层级，session-role 不合并多账号证据。
  function identityTierOf(id, ctx) {
    if (!isObj(ctx)) return null;
    if (str(ctx.accountId) && ['edit', 'view'].includes(ctx.role))
      return 'account';
    if (id !== 'R10' && ['edit', 'view'].includes(ctx.sessionRole) &&
        (ctx.role === undefined || ctx.role === ctx.sessionRole))
      return 'session-role';
    return null;
  }
  function identityGate(id, p, ctx) {
    if (!identityTierOf(id, ctx))
      return bad(id, id === 'R10'
        ? 'R10 私密证据须可信 ctx.accountId+role，session-role 不放行'
        : '缺可信 ctx（accountId+role 或宿主 sessionRole），不认自报身份');
    if (p.accountId !== undefined && p.accountId !== ctx.accountId)
      return bad(id, '载荷自报 accountId 与可信 ctx 不符');
    const role = ctx.role ?? ctx.sessionRole;
    if (p.role !== undefined && role !== undefined && p.role !== role)
      return bad(id, '载荷自报 role 与可信 ctx 不符');
    return null;
  }
  const need = (p, fields) =>
    fields.filter(f => p[f] === undefined || p[f] === null || p[f] === '');

  const handlers = {
    // R01：种子写入原行情中心（隔离供数面），读取只回同一份+指纹；
    // 载荷若另带 radar 值与原中心不一致（另取一份/旧值）即拒。
    R01(p, ctx) {
      const id = 'R01';
      if (p.action === 'seed-origin') {
        // pct 可缺（真实 quote observation 无 pct 字段）：缺失记
        // null 如实暴露，不填零、不由 price 反推冒充原值。
        const m = need(p, ['code', 'day', 'price', 'quoteAt']);
        if (m.length) return miss(id, m);
        if (!code6(p.code) || !dayOk(p.day) || !fin(p.price) ||
            p.price <= 0 ||
            (p.pct !== undefined && p.pct !== null && !fin(p.pct)) ||
            !fin(p.quoteAt) || p.quoteAt <= 0 ||
            p.quoteAt > now() + 300_000)
          return bad(id, 'code/day/price(>0)/pct/quoteAt(非未来) 参数域异常');
        const key = `${p.code}|${p.day}`;
        const prev = marketCenter.get(key);
        if (prev && prev.quoteAt > p.quoteAt)
          return bad(id, '拒绝旧报价回写原行情中心', { key });
        const quote = { code: p.code, day: p.day, price: p.price,
          pct: fin(p.pct) ? p.pct : null, quoteAt: p.quoteAt,
          originCenter: 'market-center' };
        marketCenter.set(key, quote);
        trace(id, 'seed-origin', 'ok');
        return ok(id, { ...quote, fingerprint: fpOf(quote) });
      }
      const m = need(p, ['code', 'day']);
      if (m.length) return miss(id, m);
      if (!code6(p.code) || !dayOk(p.day))
        return bad(id, 'code/day 参数域异常');
      const quote = marketCenter.get(`${p.code}|${p.day}`);
      if (!quote)
        return { ok: false, id, state: 'missing', ...BASE,
          reason: '原行情中心无此股当日报价，如实缺失不填零',
          computed: { code: p.code, day: p.day } };
      if (isObj(p.radar)) {
        if ((p.radar.code !== undefined && p.radar.code !== p.code) ||
            p.radar.quoteAt !== quote.quoteAt ||
            p.radar.price !== quote.price ||
            (p.radar.pct !== undefined && p.radar.pct !== quote.pct))
          return bad(id, '雷达值与原行情中心非同一份（串股/另取/旧值/' +
            '原中心缺 pct 无法核声称 pct）',
            { originFingerprint: fpOf(quote) });
      }
      trace(id, 'read-reuse', 'ok');
      return ok(id, { ...quote, reused: true,
        fingerprint: fpOf(quote) });
    },

    // R02：原机会雷达事件注册表；读取经 radarEvents 去重/时效分级，
    // 事件身份与原注册逐项一致，载荷另带事件不一致即拒。
    R02(p) {
      const id = 'R02';
      if (p.action === 'seed-origin') {
        const m = need(p, ['event']);
        if (m.length) return miss(id, m);
        const e = p.event;
        if (!isObj(e) || !str(e.id) || !code6(e.code) || !str(e.type) ||
            !fin(e.at) || e.at <= 0 || e.at > now() + 300_000 ||
            payloadRejection(e) || simulatedMarker(e))
          return bad(id, 'event 须 id+code(六位)+type+at(非未来/非模拟/非拒绝信封)');
        const prev = radarOrigin.get(e.id);
        if (prev && canon(prev) !== canon(e))
          return bad(id, '同事件 id 内容冲突，隔离不覆盖', { eventId: e.id });
        radarOrigin.set(e.id, clone(e));
        trace(id, 'seed-origin', 'ok');
        return ok(id, { eventId: e.id, fingerprint: fpOf(e) });
      }
      const events = [...radarOrigin.values()];
      if (isObj(p.radarEvent)) {
        const o = radarOrigin.get(p.radarEvent.id);
        if (!o || o.code !== p.radarEvent.code ||
            o.type !== p.radarEvent.type || o.at !== p.radarEvent.at)
          return bad(id, '事件身份与原机会雷达不一致',
            { eventId: p.radarEvent.id ?? null });
      }
      const deduped = radarEvents(events, now());
      trace(id, 'read-reuse', 'ok');
      return ok(id, { originCount: events.length,
        events: deduped, reused: true,
        fingerprint: fpOf(events.map(e => e.id).sort()) });
    },

    // R03：扫描队列状态机 queued→running→done/failed，进度后台复算。
    R03(p) {
      const id = 'R03';
      const progress = () => {
        const jobs = [...queue.values()];
        const done = jobs.filter(j => j.status === 'done').length;
        return { day: queueDay, rosterCount, queued: jobs.length, done,
          running: jobs.filter(j => j.status === 'running').length,
          failed: jobs.filter(j => j.status === 'failed').length,
          progressPct: rosterCount ? done / rosterCount * 100 : null,
          heartbeatAt,
          heartbeatStale: heartbeatAt === null ||
            now() - heartbeatAt > staleMs };
      };
      if (p.action === 'enqueue') {
        const m = need(p, ['day', 'roster', 'codes']);
        if (m.length) return miss(id, m);
        if (!dayOk(p.day) || !Array.isArray(p.roster) ||
            !p.roster.length || p.roster.some(c => !code6(c)) ||
            new Set(p.roster).size !== p.roster.length)
          return bad(id, 'roster 须六位代码无重复名册');
        if (!Array.isArray(p.codes) || p.codes.some(c => !code6(c)))
          return bad(id, 'codes 须六位代码数组');
        if (queueDay !== null && queueDay !== p.day &&
            [...queue.values()].some(j => j.status === 'running'))
          return bad(id, '上一交易日队列仍在运行，禁止跨日混队');
        // 先全量校验再改状态：被拒入队不得清队/换分母（原反例）。
        const roster = new Set(p.roster);
        const outside = p.codes.filter(c => !roster.has(c));
        if (outside.length)
          return bad(id, `入队代码不在当日名册：${outside.join('、')}`);
        const key = fpOf([...roster].sort());
        if (queueDay === p.day && rosterKey !== null &&
            rosterKey !== key && queue.size)
          return bad(id, '同日名册变更且队列已有任务，禁止中途换进度分母');
        if (queueDay !== p.day) { queue.clear(); }
        queueDay = p.day; rosterCount = p.roster.length;
        rosterKey = key;
        let added = 0, duplicates = 0;
        for (const c of p.codes) {
          if (queue.has(c)) { duplicates++; continue; }
          queue.set(c, { code: c, status: 'queued',
            enqueuedAt: now(), attempts: 0 });
          added++;
        }
        heartbeatAt = now();
        trace(id, 'enqueue', 'ok');
        return ok(id, { ...progress(), added, duplicates });
      }
      if (['start', 'finish', 'fail'].includes(p.action)) {
        const m = need(p, ['code']);
        if (m.length) return miss(id, m);
        const job = queue.get(p.code);
        if (!job) return bad(id, `队列无此股：${p.code}`);
        if (p.action === 'start') {
          if (job.status !== 'queued' && job.status !== 'failed')
            return bad(id, `状态 ${job.status} 不可 start`);
          if (job.attempts >= 3)
            return bad(id, '重试已达上限 3 次，不再撞源');
          job.status = 'running'; job.startedAt = now();
          job.attempts++;
        } else if (p.action === 'finish') {
          if (job.status !== 'running')
            return bad(id, `状态 ${job.status} 不可 finish（未运行冒充完成）`);
          job.status = 'done'; job.finishedAt = now();
        } else {
          if (job.status !== 'running')
            return bad(id, `状态 ${job.status} 不可 fail`);
          job.status = 'failed'; job.failedAt = now();
        }
        heartbeatAt = now();
        trace(id, p.action, 'ok');
        return ok(id, { job: clone(job), ...progress() });
      }
      // status：声称进度/运行中与后台复算对账，心跳过期不报运行中。
      const cur = progress();
      if (fin(p.claimedProgressPct) &&
          (cur.progressPct === null ||
           Math.abs(p.claimedProgressPct - cur.progressPct) > 0.11))
        return bad(id, '声称进度与队列复算不符', cur);
      if (p.claimedRunning === true &&
          (cur.running === 0 || cur.heartbeatStale))
        return bad(id, '声称运行中但无 running 任务或心跳已过期', cur);
      trace(id, 'status', 'ok');
      return ok(id, cur);
    },

    // R10：私密证据隔离。owner 只认 ctx；private 仅 owner 可读，
    // sharedWith 只认账号 id（view/public/anonymous 一律拒写）；
    // 公开投影递归剥敏感键且永不含 private。
    R10(p, ctx) {
      const id = 'R10';
      if (p.action === 'put') {
        const m = need(p, ['evidenceId', 'visibility', 'data']);
        if (m.length) return miss(id, m);
        if (!str(p.evidenceId))
          return bad(id, 'evidenceId 须非空字符串');
        if (!['private', 'public'].includes(p.visibility) ||
            !isObj(p.data))
          return bad(id, 'visibility 须 private/public 且 data 为对象');
        const sharedWith = p.sharedWith ?? [];
        if (!Array.isArray(sharedWith) ||
            sharedWith.some(s => !str(s) ||
              ['view', 'public', 'anonymous'].includes(s)))
          return bad(id, 'sharedWith 只认具体账号 id，禁止共享给查看/公开/匿名');
        const prev = evidence.get(p.evidenceId);
        if (prev && prev.owner !== ctx.accountId)
          return bad(id, '证据 id 已属其他账号，禁止覆盖');
        evidence.set(p.evidenceId, { owner: ctx.accountId,
          visibility: p.visibility, sharedWith: [...sharedWith],
          data: clone(p.data) });
        trace(id, 'put', 'ok');
        return ok(id, { evidenceId: p.evidenceId,
          visibility: p.visibility, ownerBound: true });
      }
      if (p.action === 'read') {
        const m = need(p, ['evidenceId']);
        if (m.length) return miss(id, m);
        if (!str(p.evidenceId))
          return bad(id, 'evidenceId 须非空字符串');
        const e = evidence.get(p.evidenceId);
        if (!e) return bad(id, '证据不存在');
        const allowed = e.owner === ctx.accountId ||
          e.sharedWith.includes(ctx.accountId) ||
          e.visibility === 'public';
        if (!allowed) {
          trace(id, 'read', 'denied');
          return bad(id, '私密证据隔离：非 owner/被共享账号不可读');
        }
        trace(id, 'read', 'ok');
        return ok(id, { evidenceId: p.evidenceId,
          visibility: e.visibility,
          // owner 读回亦剥敏感键：敏感值不进页面/日志/回包。
          data: stripSensitive(clone(e.data)) });
      }
      if (p.action === 'public-list') {
        const list = [...evidence.entries()]
          .filter(([, e]) => e.visibility === 'public')
          .map(([evidenceId, e]) => ({ evidenceId,
            data: stripSensitive(clone(e.data)) }));
        const leaked = JSON.stringify(list);
        trace(id, 'public-list', 'ok');
        return ok(id, { public: list,
          sealedCount: [...evidence.values()]
            .filter(e => e.visibility === 'private').length,
          sensitiveKeysPresent: list.some(x =>
            Object.keys(x.data ?? {}).some(k => isSensitiveKey(k))),
          leakCheckBytes: leaked.length });
      }
      return bad(id, `未知 action：${p.action}`);
    },

    // R11：原雷达后台集成。注册面单 handler，重复逻辑注册即拒；
    // invoke 实际调用原 handler，样本指纹由回读导出。
    R11(p) {
      const id = 'R11';
      if (p.action === 'register') {
        // 载荷不能注册函数（防注入重复逻辑）；注册只走可信 config，
        // 此 action 只核对端点是否已单注册。
        const m = need(p, ['endpoint']);
        if (m.length) return miss(id, m);
        if (p.duplicateLogic === true)
          return bad(id, '存在重复实现逻辑，未真正集成原后台');
        const registered = radarHandlers.has(p.endpoint);
        trace(id, 'register-check', registered ? 'ok' : 'missing');
        return registered
          ? ok(id, { endpoint: p.endpoint, singleHandler: true,
              integrated: true })
          : { ok: false, id, state: 'missing', ...BASE,
              reason: '原雷达后台 handler 未注册（须可信 config 注入）',
              computed: { endpoint: p.endpoint } };
      }
      const m = need(p, ['endpoint', 'request']);
      if (m.length) return miss(id, m);
      const handler = radarHandlers.get(p.endpoint);
      if (!handler)
        return { ok: false, id, state: 'missing', ...BASE,
          reason: '原雷达后台 handler 未注册，如实缺失不自写替代',
          computed: { endpoint: p.endpoint } };
      let resp;
      try { resp = handler(clone(p.request)); }
      catch { return bad(id, '原雷达后台 handler 执行抛错'); }
      if (!isObj(resp) || payloadRejection(resp) ||
          simulatedMarker(resp) || !str(resp.sampleId))
        return bad(id, '原后台回包为拒绝信封或缺 sampleId，集成未证实');
      if (p.claimedSampleId !== undefined &&
          p.claimedSampleId !== resp.sampleId)
        return bad(id, '声称样本标识与原后台回读不一致',
          { readbackSampleId: resp.sampleId });
      trace(id, 'invoke', 'ok');
      return ok(id, { endpoint: p.endpoint, sampleId: resp.sampleId,
        fingerprint: fpOf(resp), integrated: true,
        response: stripSensitive(clone(resp)) });
    },

    // R13：六大策略完整识别。注册表可信注入恰六条；逐条实际调用
    // evaluator(input) → {hit:boolean, evidence?}，缺/抛错=unknown。
    R13(p) {
      const id = 'R13';
      if (strategies.length !== 6 ||
          strategies.some(s => !isObj(s) || !str(s.id)) ||
          new Set(strategies.map(s => s.id)).size !== 6)
        return { ok: false, id, state: 'missing', ...BASE,
          reason: '六大策略注册表须可信注入恰六条唯一 id，如实缺失',
          computed: { registered: strategies.length } };
      const m = need(p, ['code', 'day', 'input']);
      if (m.length) return miss(id, m);
      if (!code6(p.code) || !dayOk(p.day) || !isObj(p.input))
        return bad(id, 'code/day/input 参数域异常');
      const results = strategies.map(s => {
        if (typeof s.evaluator !== 'function')
          return { strategyId: s.id, status: 'unknown',
            reason: 'evaluator 未接线' };
        let r;
        try { r = s.evaluator(clone(p.input)); }
        catch { return { strategyId: s.id, status: 'unknown',
          reason: 'evaluator 抛错' }; }
        if (!isObj(r) || typeof r.hit !== 'boolean')
          return { strategyId: s.id, status: 'unknown',
            reason: 'evaluator 回包无 hit 布尔' };
        return { strategyId: s.id, status: r.hit ? 'hit' : 'miss',
          evidenceFingerprint: fpOf(r.evidence ?? null) };
      });
      const recognized = results.filter(r => r.status !== 'unknown').length;
      if (fin(p.claimedRecognizedCount) &&
          p.claimedRecognizedCount !== recognized)
        return bad(id, '声称已识别数与实际调用结果不符',
          { recognized, results });
      const runId = `run-${fpOf({ code: p.code, day: p.day,
        input: p.input, at: seq + 1 }).slice(0, 12)}`;
      const run = { runId, code: p.code, day: p.day, results,
        hitCount: results.filter(r => r.status === 'hit').length,
        recognized, unknownCount: 6 - recognized };
      runs.set(runId, run);
      trace(id, 'recognize', recognized === 6 ? 'ok' : 'partial');
      return { ...ok(id, clone(run)),
        state: recognized === 6 ? 'isolated-ok' : 'partial',
        reason: recognized === 6 ? undefined
          : '六大策略未完整识别（unknown 如实保留，不计命中）' };
    },

    // R16：多策略共振。只认 R13 同 run 结果；增强量由结果账本逐行
    // 复算（单命中行 vs 共振行 outcome 均值差），账本不足如实缺失。
    R16(p) {
      const id = 'R16';
      if (p.action === 'ingest-outcome') {
        const m = need(p, ['code', 'day', 'hitCount', 'outcomePct']);
        if (m.length) return miss(id, m);
        if (!code6(p.code) || !dayOk(p.day) ||
            !Number.isSafeInteger(p.hitCount) || p.hitCount < 0 ||
            p.hitCount > 6 || !fin(p.outcomePct))
          return bad(id, 'code/day/hitCount(0–6)/outcomePct 参数域异常');
        const dup = outcomeRows.find(r => r.code === p.code &&
          r.day === p.day);
        if (dup) {
          if (dup.hitCount === p.hitCount &&
              dup.outcomePct === p.outcomePct) {
            trace(id, 'ingest-outcome', 'duplicate');
            return ok(id, { ledgerRows: outcomeRows.length,
              duplicate: true });
          }
          return bad(id, '同股同日结果账本冲突，隔离不覆盖',
            { code: p.code, day: p.day });
        }
        outcomeRows.push({ code: p.code, day: p.day,
          hitCount: p.hitCount, outcomePct: p.outcomePct });
        trace(id, 'ingest-outcome', 'ok');
        return ok(id, { ledgerRows: outcomeRows.length });
      }
      const m = need(p, ['runId']);
      if (m.length) return miss(id, m);
      const run = runs.get(p.runId);
      if (!run) return bad(id, 'runId 不在本后台 R13 结果内，串 run 拒绝');
      if ((p.code !== undefined && p.code !== run.code) ||
          (p.day !== undefined && p.day !== run.day))
        return bad(id, '串股/串日：与 R13 run 样本不一致',
          { runCode: run.code, runDay: run.day });
      if (run.hitCount < 2 &&
          run.hitCount + (run.unknownCount ?? 0) >= 2) {
        trace(id, 'resonance', 'partial');
        return { ok: false, id, state: 'partial', ...BASE,
          reason: 'R13 有 unknown 策略，共振与否未定，不报共振也不报不共振',
          computed: { runId: run.runId, hitCount: run.hitCount,
            unknownCount: run.unknownCount, resonance: null } };
      }
      const resonance = run.hitCount >= 2;
      if (p.claimedResonance !== undefined &&
          p.claimedResonance !== resonance)
        return bad(id, `声称共振=${p.claimedResonance}，实际命中 ${run.hitCount} 条`,
          { hitCount: run.hitCount });
      const single = outcomeRows.filter(r => r.hitCount === 1);
      const multi = outcomeRows.filter(r => r.hitCount >= 2);
      if (!single.length || !multi.length)
        return { ok: false, id, state: 'missing', ...BASE,
          reason: '结果账本单命中/共振样本不足，增强量如实缺失不估算',
          computed: { runId: run.runId, hitCount: run.hitCount,
            resonance, singleRows: single.length,
            multiRows: multi.length } };
      const avg = rows =>
        rows.reduce((s, r) => s + r.outcomePct, 0) / rows.length;
      const singleAvgPct = avg(single), combinedAvgPct = avg(multi);
      const enhancementPct = combinedAvgPct - singleAvgPct;
      if (fin(p.claimedEnhancementPct) &&
          Math.abs(p.claimedEnhancementPct - enhancementPct) > 0.01)
        return bad(id, '声称增强量与账本复算不符', { enhancementPct });
      trace(id, 'resonance', 'ok');
      return ok(id, { runId: run.runId, code: run.code, day: run.day,
        hitCount: run.hitCount, resonance,
        singleRows: single.length, multiRows: multi.length,
        singleAvgPct, combinedAvgPct, enhancementPct });
    },

    // R19：次日自动复盘调度。日历可信注入；schedule 排次一交易日，
    // tick 干跑执行到期排期（幂等、留痕、迟到标 late 不倒填）。
    R19(p) {
      const id = 'R19';
      if (!tradingDays.length)
        return { ok: false, id, state: 'missing', ...BASE,
          reason: '交易日历须可信注入，不臆造节假日',
          computed: { tradingDays: 0 } };
      if (p.action === 'schedule') {
        const m = need(p, ['signalDay']);
        if (m.length) return miss(id, m);
        if (!dayOk(p.signalDay)) return bad(id, 'signalDay 参数域异常');
        const idx = tradingDays.indexOf(p.signalDay);
        if (idx < 0 || idx === tradingDays.length - 1)
          return bad(id, '信号日不在日历内或无次一交易日');
        const reviewDay = tradingDays[idx + 1];
        if (p.claimedReviewDay !== undefined &&
            p.claimedReviewDay !== reviewDay)
          return bad(id, `声称复盘日 ${p.claimedReviewDay}≠次一交易日 ${reviewDay}（自然日不算）`,
            { reviewDay });
        const prev = schedules.get(p.signalDay);
        if (!prev)
          schedules.set(p.signalDay, { signalDay: p.signalDay,
            reviewDay, status: 'scheduled', executedAt: null,
            late: false });
        trace(id, 'schedule', 'ok');
        return ok(id, { ...schedules.get(p.signalDay),
          duplicate: Boolean(prev), mode: 'dry-run-schedule' });
      }
      if (p.action === 'tick') {
        const m = need(p, ['today']);
        if (m.length) return miss(id, m);
        if (!dayOk(p.today)) return bad(id, 'today 参数域异常');
        const executed = [];
        for (const s of schedules.values()) {
          if (s.status === 'scheduled' && s.reviewDay <= p.today) {
            s.status = 'reviewed-dry-run';
            s.executedAt = now();
            s.late = s.reviewDay < p.today;
            executed.push(clone(s));
          }
        }
        trace(id, 'tick', 'ok');
        return ok(id, { today: p.today, executed,
          pending: [...schedules.values()]
            .filter(s => s.status === 'scheduled').length,
          mode: 'dry-run', naturalTrigger: false });
      }
      return bad(id, `未知 action：${p.action}`);
    },

    // R23：全系统回归。实际执行可信注入套件；空套件/抛错/计数
    // 不守恒/有失败一律不得全通过，汇总复算与声称对账。
    R23(p) {
      const id = 'R23';
      const names = Object.keys(suites);
      if (!names.length)
        return { ok: false, id, state: 'missing', ...BASE,
          reason: '回归套件须可信注入，空套件不报全通过',
          computed: { suites: 0 } };
      const rows = [];
      for (const name of names) {
        let r;
        try { r = suites[name](); }
        catch { rows.push({ name, total: 1, passed: 0, failed: 1,
          skipped: 0, threw: true }); continue; }
        const row = { name, total: r?.total, passed: r?.passed,
          failed: r?.failed, skipped: r?.skipped ?? 0 };
        if (![row.total, row.passed, row.failed, row.skipped]
            .every(v => Number.isSafeInteger(v) && v >= 0) ||
            row.passed + row.failed + row.skipped !== row.total ||
            row.total === 0)
          return bad(id, `套件 ${name} 计数不守恒或为空`, { row });
        rows.push(row);
      }
      const total = rows.reduce((s, r) => s + r.total, 0);
      const passed = rows.reduce((s, r) => s + r.passed, 0);
      const failed = rows.reduce((s, r) => s + r.failed, 0);
      const allPassed = failed === 0;
      if ((fin(p.claimedTotal) && p.claimedTotal !== total) ||
          (fin(p.claimedPassed) && p.claimedPassed !== passed))
        return bad(id, '声称回归汇总与实际执行复算不符',
          { total, passed, failed, rows });
      if (p.claimedAllPassed !== undefined &&
          p.claimedAllPassed !== allPassed)
        return bad(id, `声称全通过=${p.claimedAllPassed}，实际失败 ${failed}`,
          { total, passed, failed, rows });
      trace(id, 'run', allPassed ? 'ok' : 'failed');
      return allPassed
        ? ok(id, { total, passed, failed, suites: rows, allPassed })
        : { ok: false, id, state: 'rejected', ...BASE,
            reason: `回归未通过：失败 ${failed}`,
            computed: { total, passed, failed, suites: rows,
              allPassed } };
    },

    // SYS50：逐模块核对。证据清单入参，verdict 规则导出不认自报；
    // 01–12 未全覆盖如实 partial 并列缺失模块。
    SYS50(p) {
      const id = 'SYS50';
      const m = need(p, ['modules']);
      if (m.length) return miss(id, m);
      if (!Array.isArray(p.modules) || !p.modules.length)
        return bad(id, 'modules 须非空数组');
      const expect = Array.from({ length: 12 },
        (_, i) => String(i + 1).padStart(2, '0'));
      const seen = new Set();
      const rows = [];
      for (const x of p.modules) {
        if (!isObj(x) || !expect.includes(x.module))
          return bad(id, `module 须 01–12，入参 ${x?.module}`);
        if (seen.has(x.module))
          return bad(id, `模块重复核对：${x.module}`);
        seen.add(x.module);
        // 证据四面：历史/原实现/调用路径/测试；缺任一面不可判 reuse。
        const hasHistory = Boolean(str(x.history));
        const hasOrigin = Boolean(str(x.originImpl));
        const hasCallPath = Boolean(str(x.callPath));
        const tests = isObj(x.tests) ? x.tests : null;
        const testsConsistent = tests &&
          [tests.passed, tests.skipped].every(v => v === undefined ||
            (Number.isSafeInteger(v) && v >= 0)) &&
          (tests.passed === undefined ||
            tests.passed + (tests.failed ?? 0) +
              (tests.skipped ?? 0) === tests.total);
        const testsOk = tests && Number.isSafeInteger(tests.total) &&
          tests.total > 0 && tests.failed === 0 && testsConsistent;
        const testsFailed = tests &&
          Number.isSafeInteger(tests.failed) && tests.failed > 0;
        let verdict;
        if (x.duplicateImpl === true) verdict = 'duplicate';
        else if (!hasHistory || !hasOrigin || !tests) verdict = 'missing';
        else if (testsFailed) verdict = 'defect';
        else if (!hasCallPath) verdict = 'wiring';
        else if (!testsOk) verdict = 'defect';
        else verdict = 'reuse';
        if (x.claimedVerdict !== undefined &&
            x.claimedVerdict !== verdict)
          return bad(id,
            `模块 ${x.module} 声称 ${x.claimedVerdict}≠证据导出 ${verdict}`,
            { module: x.module, verdict });
        rows.push({ module: x.module, verdict,
          evidence: { hasHistory, hasOrigin, hasCallPath,
            testsTotal: tests?.total ?? null,
            testsFailed: tests?.failed ?? null } });
      }
      const missingMods = expect.filter(mo => !seen.has(mo));
      const verdicts = ['reuse', 'wiring', 'defect', 'duplicate',
        'missing'];
      const byVerdict = Object.fromEntries(verdicts.map(v =>
        [v, rows.filter(r => r.verdict === v).length]));
      trace(id, 'audit', missingMods.length ? 'partial' : 'ok');
      const computed = { covered: rows.length, missingMods, rows,
        byVerdict };
      return missingMods.length
        ? { ok: false, id, state: 'partial', ...BASE,
            reason: `逐模块核对未覆盖：${missingMods.join('、')}`,
            computed }
        : ok(id, computed);
    },
  };

  // 统一入口：id/路由双核对（路由串项拒绝），身份门先行，审计留痕。
  function dispatch(id, payload = {}, ctx = {}, route) {
    if (!P1B_BACKEND10_IDS.includes(id)) {
      return { ok: false, id: id ?? null, state: 'out-of-scope', ...BASE,
        reason: '不在 P1-B 后台集成 10 范围内，不冒充覆盖',
        computed: null };
    }
    if (route !== undefined && route !== P1B_BACKEND10_ROUTES[id])
      return bad(id, `入口路由串项：本条 ${P1B_BACKEND10_ROUTES[id]}，入参 ${route}`);
    const p = isObj(payload) ? payload : {};
    const env = {}; for (const k of ['ok', 'success', 'error']) if (k in p) env[k] = p[k];
    if (payloadRejection(env)) return bad(id, '判定真源拒绝信封，零执行');
    if (p.itemId !== undefined && p.itemId !== id)
      return bad(id, `编号串项：本条 ${id}，入参 ${p.itemId}`);
    const gate = identityGate(id, p, ctx);
    if (gate) { trace(id, 'identity', 'denied'); return gate; }
    const WRITE_ACTIONS = ['seed-origin', 'enqueue', 'start', 'finish',
      'fail', 'put', 'ingest-outcome', 'schedule', 'tick'];
    const effRole = ctx.role ?? ctx.sessionRole;
    if (effRole === 'view' && WRITE_ACTIONS.includes(p.action)) {
      trace(id, 'identity', 'denied');
      return { ...bad(id, '查看角色不可执行写/调度动作'),
        identityTier: identityTierOf(id, ctx) };
    }
    const before = audit.length;
    const r = handlers[id](p, ctx);
    if (audit.length === before)
      trace(id, str(p.action) || 'dispatch', r.ok ? 'ok' : r.state);
    return { ...r, route: P1B_BACKEND10_ROUTES[id],
      identityTier: identityTierOf(id, ctx) };
  }

  return { dispatch,
    routes: P1B_BACKEND10_ROUTES,
    auditLog: () => clone(audit),
    summary: () => ({ ids: [...P1B_BACKEND10_IDS],
      routes: { ...P1B_BACKEND10_ROUTES },
      auditEntries: audit.length, ...BASE }) };
}

// ── 执行供数翻译层（2026-12-19 326 路11/C2b，本模块 owner 面）──
// 中央 hub 现行 backend10RouteSupply 只覆盖 R01/R02/R03/R13/R19
// 形状且 R16/R23/SYS50 无供数翻译；本层在 owner 模块内补齐
// 10/10 逐条翻译供中央攒批采用（本批不改中央文件）：已证路由
// 形状才 seed/执行，路由表无形状的条目只认宿主结构化供数
// （opts.outcomeRows/modules/request/claimed*，与 config 注入的
// handler/evaluator/日历/套件同级），缺供数逐条 missing/拒绝，
// 不拿快照冒充原后台/策略/账本/模块证据。手动粘贴路由表
// （supplySource='manual'）不 seed/不入队，防自贴自证；路由回包
// 为拒绝信封/模拟标记时整路零供数并登记 rejectedRoutes。
// 结果恒 isolated/countsAsReal=false/签收新增 0，执行 ok 只证
// 隔离供数链，不转完整。
export const P1B_BACKEND10_SUPPLY_CONTRACT = Object.freeze({
  R01: '池 items[].currentCardObservation.quote seed 原中心后回读',
  R02: '/api/state opportunityRadar.items（须 id+code+type+at）seed 后复用读',
  R03: 'opts.roster + /api/v6/matches.items 入队（edit）后状态复算',
  R10: '路由表不供私密证据，只读公开投影；恒须 account ctx',
  R11: 'opts.endpoint/request 真调用原 handler 回读；无 request 只核注册',
  R13: '/api/kline rows + opts.targetCode/targetDay 作 input.bars',
  R16: 'opts.runId（同实例 R13）+ opts.outcomeRows 账本逐行 ingest 后复算',
  R19: '/api/state marketClock.day（或 opts.tradeDay）作信号日排期',
  R23: 'config 注入回归套件真执行；opts.claimed* 与复算对账',
  SYS50: 'opts.modules 逐模块证据清单，verdict 规则导出',
});

export function dispatchBackend10Supply(instance, id, table, ctx,
    opts = {}) {
  const u = typeof id === 'string' ? id.trim().toUpperCase() : id;
  const o = isObj(opts) ? opts : {};
  if (!P1B_BACKEND10_IDS.includes(u))
    return { ok: false, id: u ?? null, state: 'out-of-scope', ...BASE,
      executed: false, reason: '不在 backend10 范围内', computed: null };
  if (!instance || typeof instance.dispatch !== 'function')
    return { ok: false, id: u, state: 'rejected', ...BASE,
      executed: false, reason: '宿主未供给 backend10 单实例，零执行',
      computed: null };
  if (!isObj(table) ||
      !Object.keys(table).every(k => k.startsWith('/api/')))
    return { ok: false, id: u, state: 'rejected', ...BASE,
      executed: false,
      reason: '供数须 /api/ 路由表（宿主已取回包），非路由表零执行',
      computed: null };
  const canSeed = o.supplySource !== 'manual';
  const supply = { source: 'route-table',
    supplySource: o.supplySource ?? 'host',
    routes: Object.keys(table).sort(), rejectedRoutes: [],
    seeded: 0, skipped: 0, skippedReasons: {} };
  const skip = why => { supply.skipped++;
    supply.skippedReasons[why] = (supply.skippedReasons[why] ?? 0) + 1; };
  // 拒绝信封/模拟标记整路零供数（不 seed、不执行其形状）。
  const body = {};
  for (const [route, v] of Object.entries(table)) {
    if (isObj(v) && (payloadRejection(v) || simulatedMarker(v)))
      supply.rejectedRoutes.push(route);
    else body[route] = v;
  }
  const state = isObj(body['/api/state']) ? body['/api/state'] : {};
  const c = isObj(ctx) ? ctx : {};
  const seedCtx = str(c.accountId) ? { accountId: c.accountId, role: 'edit' }
    : { sessionRole: 'edit', role: 'edit' };
  const role = c.role ?? c.sessionRole;
  let payload = {};
  try {
    if (u === 'R01') {
      const seeded = [];
      for (const [route, b] of Object.entries(body)) {
        const items = isObj(b) && Array.isArray(b.items) ? b.items : [];
        for (const it of items) {
          if (!isObj(it) || !isObj(it.currentCardObservation)) continue;
          const q = it.currentCardObservation.quote;
          if (!code6(it.code) || !isObj(q) || !fin(q.price) ||
              q.price <= 0 || !fin(q.at) || !dayOk(q.tradeDay)) {
            skip('quote-observation 形状不全'); continue; }
          if (!canSeed) { skip('manual 不 seed'); continue; }
          const r = instance.dispatch('R01', { action: 'seed-origin',
            code: it.code, day: q.tradeDay, price: q.price,
            pct: fin(q.pct) ? q.pct
              : fin(q.changePct) ? q.changePct : null,
            quoteAt: q.at }, seedCtx, P1B_BACKEND10_ROUTES.R01);
          if (r.ok) { supply.seeded++;
            seeded.push({ code: it.code, day: q.tradeDay, route }); }
          else skip('seed 被原中心拒绝（旧报价/域异常）');
        }
      }
      supply.seededFrom = [...new Set(seeded.map(x => x.route))].sort();
      const target = seeded.find(x => x.code === o.targetCode &&
          (!o.targetDay || x.day === o.targetDay)) ??
        seeded.sort((a, b) => a.code.localeCompare(b.code))[0];
      supply.target = target ? { code: target.code, day: target.day,
        basis: o.targetCode ? 'host-target' : 'first-seeded-sample' }
        : null;
      if (!target) supply.note = canSeed
        ? '路由表无可用 quote observation 行' : '手动粘贴不 seed，防自贴自证';
      payload = target ? { code: target.code, day: target.day } : {};
    } else if (u === 'R02') {
      const items = Array.isArray(state.opportunityRadar?.items)
        ? state.opportunityRadar.items : null;
      supply.radarItems = items ? items.length : null;
      for (const e of items ?? []) {
        const at = fin(e?.at) ? e.at
          : typeof e?.at === 'string' ? Date.parse(e.at) : NaN;
        const eid = str(e?.id) ? e.id.trim()
          : fin(e?.id) ? String(e.id) : null;
        if (!eid || !code6(e?.code) || !str(e?.type) || !fin(at)) {
          skip('事件缺 id/code/type/at'); continue; }
        if (!canSeed) { skip('manual 不 seed'); continue; }
        const r = instance.dispatch('R02', { action: 'seed-origin',
          event: { id: eid, code: e.code, type: e.type.trim(), at } },
          seedCtx, P1B_BACKEND10_ROUTES.R02);
        if (r.ok) supply.seeded++;
        else skip('seed 被原雷达拒绝（冲突/未来/模拟）');
      }
      if (!items) supply.note = '/api/state 无 opportunityRadar.items，未供数';
      else if (!items.length)
        supply.note = 'opportunityRadar.items 为空，零事件与未供数不可区分';
      else if (!canSeed) supply.note = '手动粘贴不 seed，防自贴自证';
    } else if (u === 'R03') {
      const day = dayOk(o.tradeDay) ? o.tradeDay
        : dayOk(state.marketClock?.day) ? state.marketClock.day : null;
      const roster = Array.isArray(o.roster) ? o.roster.filter(code6)
        : isObj(o.roster) ? Object.keys(o.roster).filter(code6) : [];
      const matches = isObj(body['/api/v6/matches'])
        ? body['/api/v6/matches'] : null;
      supply.day = day; supply.rosterSize = roster.length;
      supply.rosterSource = 'host-ctx（页面已取回包汇总，非权威全名册）';
      supply.matches = matches ? {
        totalStocks: matches.totalStocks ?? null,
        totalScanned: matches.totalScanned ?? null,
        note: 'totalScanned 不冒充逐股完成，进度只按队列状态复算' }
        : null;
      if (day && roster.length && role === 'edit' && canSeed) {
        const rosterSet = new Set(roster);
        const codes = [...new Set((Array.isArray(matches?.items)
          ? matches.items : []).map(i => i?.code)
          .filter(x => rosterSet.has(x)))];
        const r = instance.dispatch('R03',
          { action: 'enqueue', day, roster, codes }, c,
          P1B_BACKEND10_ROUTES.R03);
        supply.enqueue = r.ok ? { added: r.computed.added,
          duplicates: r.computed.duplicates, codes: codes.length }
          : { rejected: r.reason };
        if (r.ok) supply.seeded = r.computed.added;
      } else supply.note = !day || !roster.length
        ? '缺 tradeDay/roster 供数，只读队列状态'
        : role !== 'edit' ? 'view 角色不入队，只读队列状态'
        : '手动粘贴不入队，只读队列状态';
    } else if (u === 'R10') {
      payload = { action: 'public-list' };
      supply.note = '路由表不供私密证据，只读公开投影；account ctx 缺失如实拒绝';
    } else if (u === 'R11') {
      const endpoint = str(o.endpoint) ? o.endpoint
        : '/api/opportunity-radar/receiver';
      if (isObj(o.request)) {
        payload = { endpoint, request: o.request,
          ...(str(o.claimedSampleId)
            ? { claimedSampleId: o.claimedSampleId } : {}) };
        supply.note = '宿主 request 真调用原 handler 回读，快照不冒充 handler';
      } else {
        payload = { action: 'register', endpoint };
        supply.note = '无宿主 request，只核原后台 handler 单注册';
      }
    } else if (u === 'R13') {
      const kline = isObj(body['/api/kline']) ? body['/api/kline'] : null;
      const rows = Array.isArray(kline?.rows) ? kline.rows : null;
      supply.klineRows = rows ? rows.length : null;
      if (rows && code6(o.targetCode) && dayOk(o.targetDay)) {
        if (kline.code !== undefined && kline.code !== o.targetCode) {
          supply.note = 'kline 代码与 targetCode 串股，整组拒绝供数';
          skip('kline 串股');
        } else if (!rows.length || rows.some(r => !isObj(r))) {
          supply.note = 'kline rows 为空或行形状异常，未供数';
          skip('kline rows 异常');
        } else payload = { code: o.targetCode, day: o.targetDay,
          input: { bars: rows } };
      } else supply.note =
        '须 /api/kline rows + 宿主 targetCode/targetDay，缺一未供数';
    } else if (u === 'R16') {
      const rows = Array.isArray(o.outcomeRows) ? o.outcomeRows : [];
      supply.outcomeRows = rows.length;
      supply.ingested = 0; supply.ingestDuplicates = 0;
      for (const row of rows) {
        if (!isObj(row)) { skip('账本行非对象'); continue; }
        const r = instance.dispatch('R16',
          { action: 'ingest-outcome', code: row.code, day: row.day,
            hitCount: row.hitCount, outcomePct: row.outcomePct }, c,
          P1B_BACKEND10_ROUTES.R16);
        if (r.ok && r.computed.duplicate) supply.ingestDuplicates++;
        else if (r.ok) { supply.ingested++; supply.seeded++; }
        else skip('账本行被拒（域异常/冲突/角色）');
      }
      if (str(o.runId)) payload = { runId: o.runId,
        ...(code6(o.targetCode) ? { code: o.targetCode } : {}),
        ...(dayOk(o.targetDay) ? { day: o.targetDay } : {}) };
      else supply.note = '须同实例先跑 R13 得 runId（opts.runId），路由表无此供数';
    } else if (u === 'R19') {
      const day = dayOk(state.marketClock?.day) ? state.marketClock.day
        : dayOk(o.tradeDay) ? o.tradeDay : null;
      supply.signalDay = day;
      if (day) payload = { action: 'schedule', signalDay: day };
      else supply.note = '无 marketClock.day/tradeDay 信号日供数';
    } else if (u === 'R23') {
      payload = { ...(fin(o.claimedTotal)
          ? { claimedTotal: o.claimedTotal } : {}),
        ...(fin(o.claimedPassed)
          ? { claimedPassed: o.claimedPassed } : {}),
        ...(typeof o.claimedAllPassed === 'boolean'
          ? { claimedAllPassed: o.claimedAllPassed } : {}) };
      supply.note = '回归套件由 config 注入真执行，路由表不供套件结果';
    } else if (u === 'SYS50') {
      if (Array.isArray(o.modules) && o.modules.length)
        payload = { modules: o.modules };
      else supply.note = '须宿主 opts.modules 逐模块证据清单，路由表无此形状';
    }
    const r = instance.dispatch(u, payload, c, P1B_BACKEND10_ROUTES[u]);
    // 空供数不报执行正常（handler 状态查询契约不变，降级只在
    // 供数计数层）：R02 空注册表、R03 从未入队、R10 空证据库
    // 的 ok 都是「无数据」而非「已证实」，逐条降 missing。
    const emptySupply = r.ok && (
      (u === 'R02' && r.computed.originCount === 0) ||
      (u === 'R03' && r.computed.day === null) ||
      (u === 'R10' && !r.computed.public.length &&
        !r.computed.sealedCount));
    if (emptySupply)
      return { ...r, ok: false, state: 'missing', executed: true,
        supply, countsAsReal: false, formallyAcceptedNew: 0,
        reason: '无供数证据（空注册表/空队列/空证据库），' +
          '不报执行正常，如实缺失' };
    return { ...r, executed: true, supply,
      countsAsReal: false, formallyAcceptedNew: 0 };
  } catch {
    return { ok: false, id: u, state: 'rejected', ...BASE,
      executed: false, supply,
      reason: '供数翻译执行异常，fail-closed 不回显异常信息',
      computed: null };
  }
}
