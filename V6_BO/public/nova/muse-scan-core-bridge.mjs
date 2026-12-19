// 扫描执行桥（07下一波，接03遗留）：把 ScanExecutor 的 fetchBatch
// 注入真实取数，并把分片增量发布接进核心链证据面。
// 文件边界（与06供数接线协调）：
// - 本模块不改 muse-source-supply.mjs 的 fetchersByField/健康/熔断，
//   腾讯批量经 supply.quoteBatch(failover:false,crosscheck:false)
//   共享06的健康记账与熔断；调度层主备切换由 MarketScheduler 决定，
//   不在供数层内再叠一层 failover 冒充调度切换。
// - supply 无新浪批量面（只有单股 quoteSina），备源分片走同一既有
//   适配器 fetchSinaQuotes 批量；此缺口登记待06补 sinaBatch 后切换，
//   本模块不擅改供数层。行来源如实标 tencent/sina，不互冒充。
// - 正式入口接线：建桥单例、核心链点击后台启动全市场轮、页面显式
//   触发面（全市场/重点按钮+状态行，06下一波）、快照进 wired 行。
// - 名册协调（与07权威名册）：入参可为代码数组，或名册描述符
//   {codes|roster, authoritative, provenance, source, label}；只有
//   authoritative===true 且 provenance==='authoritative-roster' 且
//   source 非空才认权威（同 p3bc21 权威名册口径），自报权威缺
//   provenance/来源一律降级非权威并如实标注，07权威名册接通后
//   页面换传描述符即可，本桥不自产权威名册。
// 红线：串日/拒绝/模拟/无正价行不入扫描库；缺批如实 missing；
// 名册优先腾讯 getBoardRankList 分页全册（startAuthoritativeRound，
// 覆盖率/缺失原因随轮次登记；aStock total 实测4605≠5582参考、
// bjs total=0，不冒充沪深北全市场）；腾讯名册失败才回退页面已取
// 回包汇总并如实标注非权威；扫描行只作证据，15秒门未过不产信号。
import { ScanExecutor, MarketScheduler, decisionGate }
  from './muse-market-scheduling.mjs';
import { fetchSinaQuotes } from './muse-closure-batch4.mjs';
import { normalizeCode } from './muse-source-tencent-extra.mjs';
import { payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';
import { fetchMergedFullMarketRoster, fd173CoverageEvidence }
  from './muse-sina-roster.mjs';
import { watchPoolView } from './muse-distill13-supply-scan.mjs';
import { validateScreenProfile } from './muse-distill13-screening.mjs';
import { buildIndustryMapping }
  from './muse-distill13-industry-source.mjs';

const canon = c => {
  const m = typeof c === 'string' ? /^(?:sh|sz|bj)?(\d{6})$/i.exec(c.trim()) : null;
  return m ? m[1] : null;
};
const rowOk = (r, targetDay) => r && !payloadRejection(r) &&
  !simulatedMarker(r) && canon(r.code) &&
  Number.isFinite(r.price) && r.price > 0 &&
  Number.isFinite(r.at) && r.at > 0 &&
  (!targetDay || r.date === targetDay);

// 真实 fetchBatch：按调度选定的 source 取该分片，返回归一行数组。
// 抛错/空回由 ScanExecutor 计失败切备源，本层不吞错不填零。
export function createScanFetchBatch(input = {}) {
  const { supply, fetchImpl } =
    input && typeof input === 'object' ? input : {};
  const targetDayFn = typeof input?.targetDayFn === 'function'
    ? input.targetDayFn : () => null;
  if (!supply || typeof supply.quoteBatch !== 'function')
    throw new Error('supply-quoteBatch-required');
  if (typeof fetchImpl !== 'function')
    throw new Error('fetchImpl-required');
  return async (req = {}) => {
    const { source, codes } =
      req && typeof req === 'object' ? req : {};
    // batch95: null/非数组 codes 此前解构/map 抛 TypeError 掩盖
    // 明确拒绝;天文批量不进取数。
    if (!Array.isArray(codes) || codes.length > 20000)
      throw new Error('scan-codes-required');
    const targetDay = targetDayFn() ?? null;
    const wanted = new Set(codes.map(canon).filter(Boolean));
    if (source === 'tencent') {
      const r = await supply.quoteBatch(codes,
        { crosscheck: false, failover: false, targetDay });
      // 信封内 snapshot.ok=false 仅表快照不可发信号(周末旧时点),
      // 行本身仍可入库存作证据;整信封深扫会误杀真实回包(实测)。
      // 只认顶层拒绝,逐行仍过判定真源。
      if (!r || payloadRejection({ ok: r.ok, status: r.status }))
        throw new Error('supply-rejected');
      return (Array.isArray(r?.rows) ? r.rows : [])
        .filter(x => wanted.has(canon(x?.code)) && rowOk(x, targetDay))
        // 13再下一波:保留筛选/展示字段,此前剥到只剩价,漏斗因子
        // 全缺只能未判定、观察池无名称。行业字段腾讯行实测没有,
        // 有才带、无不造(null 由行业审计如实计缺失)。
        .map(x => ({ code: canon(x.code), name: x.name ?? null,
          price: x.price, changePct: x.changePct ?? null,
          pe: x.pe ?? null, pb: x.pb ?? null,
          volumeRatio: x.volumeRatio ?? null,
          turnoverPct: x.turnoverPct ?? null,
          amountWan: x.amountWan ?? null,
          totalMcapYi: x.totalMcapYi ?? null,
          circMcapYi: x.circMcapYi ?? null,
          amplitudePct: x.amplitudePct ?? null,
          industry: typeof x.industry === 'string' && x.industry.trim()
            ? x.industry.trim() : null,
          date: x.date ?? null, time: x.time ?? null, at: x.at,
          quoteAt: x.at, source: 'tencent', kind: 'native' }));
    }
    if (source === 'sina') {
      const keys = [...wanted].map(c => normalizeCode(c)?.code)
        .filter(Boolean);
      const r = await fetchSinaQuotes(keys,
        { fetchImpl, expectedDate: targetDay ?? undefined });
      if (!r || r.status === 'error' || r.status === 'rejected')
        throw new Error(`sina-${r?.status ?? 'no-response'}`);
      return Object.values(r.quotes ?? {})
        .filter(q => q?.status === 'ok' && wanted.has(canon(q.code)))
        .map(q => ({ code: canon(q.code), price: q.price,
          name: q.name ?? null,
          amountYuan: Number.isFinite(q.amount) ? q.amount : null,
          industry: typeof q.industry === 'string' && q.industry.trim()
            ? q.industry.trim() : null,
          date: q.date, time: q.time,
          at: Date.parse(`${q.date}T${q.time}+08:00`),
          source: 'sina', kind: 'native' }))
        .filter(x => rowOk(x, targetDay))
        .map(x => ({ ...x, quoteAt: x.at }));
    }
    throw new Error(`unknown-scan-source:${source}`);
  };
}

// 名册入参归一：数组=非权威；描述符须 provenance+source 双齐才权威。
export function normalizeScanRoster(input, opts = {}) {
  const rosterLabel = opts && typeof opts === 'object'
    ? opts.rosterLabel : undefined;
  const desc = Array.isArray(input) ? null
    : (input && typeof input === 'object' ? input : null);
  const raw = Array.isArray(input) ? input
    : Array.isArray(desc?.codes) ? desc.codes
    : desc?.roster && typeof desc.roster === 'object'
      ? Object.keys(desc.roster) : [];
  // batch95: 天文名册逐码归一放大;超全市场量级整份不认。
  const oversize = raw.length > 20000;
  const codes = oversize ? []
    : [...new Set(raw.map(canon).filter(Boolean))];
  const authoritative = desc?.authoritative === true &&
    desc?.provenance === 'authoritative-roster' &&
    typeof desc?.source === 'string' && desc.source.trim() !== '';
  const claimed = desc?.authoritative === true && !authoritative;
  const base = typeof rosterLabel === 'string' && rosterLabel
    ? rosterLabel
    : typeof desc?.label === 'string' && desc.label ? desc.label
    : (authoritative ? '权威名册' : '名册(非权威全名册)');
  const label = authoritative ? base
    : /非权威/.test(base) ? base : `${base}(非权威全名册)`;
  return { codes, size: codes.length, authoritative,
    provenance: authoritative ? 'authoritative-roster' : null,
    source: authoritative ? desc.source : (desc?.source ?? null),
    label, downgradedClaim: claimed, oversize,
    authoritativeScope: desc?.authoritativeScope ?? null,
    fullMarketVerified: desc?.fullMarketVerified === true,
    coverage: desc?.coverage ?? null,
    fetchedAt: desc?.fetchedAt ?? null };
}

// 扫描桥：单例持有 executor+扫描库；startFullRound 后台跑一轮
// （在途不重复开轮），onShard 哪批先回先入库存并逐行过15秒门计数；
// snapshot() 给核心链证据行与选中股扫描行，不升级裁决。
export function createScanCoreBridge(input = {}) {
  const { supply, fetchImpl, scheduler = new MarketScheduler(),
    targetDayFn, sleepFn, screenProfile = null,
    scanCache = null } =
    input && typeof input === 'object' ? input : {};
  const nowFn = typeof input?.nowFn === 'function'
    ? input.nowFn : () => Date.now();
  const onShard = typeof input?.onShard === 'function'
    ? input.onShard : null;
  const rosterFetcher = typeof input?.rosterFetcher === 'function'
    ? input.rosterFetcher : null;
  const screenStages = Array.isArray(input?.screenStages)
    ? input.screenStages : [];
  const store = new Map(); // code -> 最新扫描行（时点不倒退）
  let inFlight = null, lastRound = null, lastError = null;
  let rosterInFlight = null, lastRoster = null;
  let focusInFlight = null, lastFocus = null, focusShards = [];
  let shardsPublished = 0;
  // 04闭环(MD30/SYS38):正式入口共享 MaterializedCache 实例经
  // scanCache 注入扫描执行器,与供数日级/K线计划同一实例同一
  // 失效口径;未注入/伪造形状由 ScanExecutor 自建不冒充共享。
  const executor = new ScanExecutor({ scheduler, screenProfile,
    screenStages, scanCache,
    fetchBatch: createScanFetchBatch({ supply, fetchImpl, targetDayFn }),
    nowFn, ...(sleepFn ? { sleepFn } : {}),
    onShard: async rec => {
      shardsPublished++;
      for (const r of rec.rows) {
        if (payloadRejection(r) || simulatedMarker(r)) continue;
        const old = store.get(r.code);
        if (!old || (r.sourceAt ?? 0) >= (old.sourceAt ?? 0))
          store.set(r.code, r);
      }
      if (rec.kind === 'focus' || rec.kind === 'anomaly')
        focusShards.push(rec);
      if (onShard) await onShard(rec);
    } });

  function startFullRound(input, opts = {}) {
    if (!opts || typeof opts !== 'object') opts = {};
    const roster = normalizeScanRoster(input, opts);
    if (inFlight) return { started: false, reason: 'round-in-flight',
      rosterLabel: roster.label, roster };
    if (!roster.codes.length) return { started: false,
      reason: 'roster-empty', rosterLabel: roster.label, roster };
    lastError = null;
    inFlight = executor.runFullRound(roster.codes)
      .then(round => { lastRound = { ...round,
        rosterLabel: roster.label, roster, rows: undefined };
        return round; })
      .catch(e => { lastError = String(e?.message ?? e); return null; })
      .finally(() => { inFlight = null; });
    return { started: true, rosterSize: roster.size,
      rosterLabel: roster.label, roster };
  }

  // 重点/异动轮页面触发：与全市场轮同调度器（异动优先插队、重点
  // 5–10秒节流由 MarketScheduler 定），在途重点轮不重复开；全市场
  // 轮在途不阻塞重点轮。分片经 onShard 入库存，执行器结果与分片
  // 收集合并（并发 drain 抢派发时行不丢）。anomalyReason 给定才
  // 走异动插队，缺省普通重点轮，不冒充异动。
  function startFocusRound(input, optsIn = {}) {
    const { anomalyReason = null, ...opts } =
      optsIn && typeof optsIn === 'object' ? optsIn : {};
    const roster = normalizeScanRoster(input, opts);
    if (focusInFlight) return { started: false,
      reason: 'focus-in-flight', rosterLabel: roster.label, roster };
    if (!roster.codes.length) return { started: false,
      reason: 'roster-empty', rosterLabel: roster.label, roster };
    focusShards = [];
    focusInFlight = executor.runFocusRound(roster.codes,
      { anomalyReason })
      .then(round => {
        const byCode = new Map();
        for (const r of [...focusShards.flatMap(x => x.rows),
          ...round.rows]) {
          const old = byCode.get(r.code);
          if (!old || (r.sourceAt ?? 0) >= (old.sourceAt ?? 0))
            byCode.set(r.code, r);
        }
        const rows = [...byCode.values()];
        lastFocus = { kind: round.kind, startedAt: round.startedAt,
          finishedAt: round.finishedAt, stopReason: round.stopReason,
          anomalyReason, rosterLabel: roster.label, roster,
          expected: roster.size, rows: rows.length,
          refreshed: rows.filter(r => r.refreshed).map(r => r.code),
          staleRepeat: rows.filter(r => r.staleRepeat)
            .map(r => r.code),
          rejected: round.rejectedRows?.length ?? 0,
          scan: round.scan ?? null };
        return { ...round, rows, roster };
      })
      .catch(e => { lastError = String(e?.message ?? e); return null; })
      .finally(() => { focusInFlight = null; });
    return { started: true, rosterSize: roster.size,
      kind: anomalyReason ? 'anomaly' : 'focus',
      rosterLabel: roster.label, roster };
  }

  // 权威名册开轮：先分页取腾讯名册（在途防重），覆盖率/缺失原因
  // 随轮次登记；名册失败/为空才回退 fallbackCodes（页面回包汇总）
  // 并标注非权威，两者皆无如实不启动。不阻塞调用方（后台 promise）。
  function startAuthoritativeRound(opts = {}) {
    const fallbackCodes = opts && typeof opts === 'object' &&
      Array.isArray(opts.fallbackCodes) ? opts.fallbackCodes : [];
    if (inFlight || rosterInFlight)
      return { started: false, reason: 'round-in-flight' };
    lastError = null;
    rosterInFlight = (async () => {
      let roster = null, rosterError = null;
      try {
        roster = rosterFetcher ? await rosterFetcher()
          : await fetchMergedFullMarketRoster({ fetchImpl, nowFn,
              ...(sleepFn ? { sleepFn } : {}) });
      } catch (e) { rosterError = String(e?.message ?? e); }
      if (roster?.codes?.length) {
        lastRoster = { source: roster.source,
          authoritativeScope: roster.authoritativeScope,
          rosterComplete: roster.rosterComplete === true,
          fullMarketVerified: roster.fullMarketVerified === true,
          authorization: roster.authorization ?? null,
          coverage: roster.coverage, fetchedAt: roster.fetchedAt,
          merged: roster };
        const c = roster.coverage;
        // 权威只认名册完整时(腾讯板块total或合并hs_a全册);
        // partial如实非权威标注,授权口径随roster.authorization。
        const complete = roster.authoritativeScope ===
            'tencent-board-total' ||
          roster.authoritativeScope === 'merged-hs_a-full-roster';
        return startFullRound({ codes: roster.codes,
          authoritative: complete,
          provenance: complete ? 'authoritative-roster' : null,
          source: roster.source,
          authoritativeScope: roster.authoritativeScope,
          fullMarketVerified: false, coverage: c,
          fetchedAt: roster.fetchedAt,
          label: `${roster.source === 'tencent-getBoardRankList' ? '腾讯名册' : '合并名册'}[${roster.source}:${roster.authoritativeScope}]` +
            ` 覆盖${c.coveragePct ?? '未判定'}%` +
            `(${c.unique}/${c.expectedTotal ?? '?'})` +
            (c.supplementCounts
              ? ` 新浪补科创${c.supplementCounts['star-688'] ?? 0}` +
                `+北交${c.supplementCounts['bse-920'] ?? 0}` : '') +
            (complete ? '' : '(非权威全名册)') });
      }
      lastRoster = { source: 'page-fetched-fallback',
        authoritativeScope: 'non-authoritative',
        fullMarketVerified: false, coverage: null,
        rosterError: rosterError ?? 'roster-empty' };
      const fb = startFullRound({ codes: fallbackCodes,
        authoritativeScope: 'non-authoritative',
        label: '页面已取回包名册(非权威全名册,腾讯名册' +
          `${lastRoster.rosterError})` });
      if (!fb.started) lastError = `roster:${lastRoster.rosterError}`;
      return fb;
    })().catch(e => { lastError = String(e?.message ?? e);
      return { started: false, reason: lastError }; })
      .finally(() => { rosterInFlight = null; });
    return { started: true, phase: 'roster-fetch' };
  }

  function snapshot(opts = {}) {
    const { code = null, now = nowFn() } =
      opts && typeof opts === 'object' ? opts : {};
    let eligible = 0, undetermined = 0;
    for (const r of store.values())
      decisionGate(r, now).canSignal ? eligible++ : undetermined++;
    const row = code ? store.get(canon(code)) ?? null : null;
    const missingReasons = {};
    for (const m of lastRound?.missing ?? [])
      missingReasons[m.reason] = (missingReasons[m.reason] ?? 0) + 1;
    const focusNewer = (lastFocus?.finishedAt ?? -1) >
      (lastRound?.publishedAt ?? -1);
    const latestScan = focusNewer ? lastFocus?.scan ?? null
      : lastRound?.scan ?? lastFocus?.scan ?? null;
    return { running: !!(inFlight || rosterInFlight),
      // MD30/SYS38 缓存证据:共享实例是否真注入、当前条目数;
      // 只报形状不回显缓存值,命中/失效由各消费面版本键判定。
      cache: { sharedInjected: !!scanCache &&
          executor.scanCache === scanCache,
        size: executor.scanCache?.size ?? null },
      screenProfileInjected: !!executor.screenProfile,
      industryMapping: executor.industryMapping
        ? { injected: true, status: executor.industryMapping.status,
            sourceId: executor.industryMapping.sourceId ?? null,
            taxonomy: executor.industryMapping.taxonomy ?? null,
            asOf: executor.industryMapping.asOf ?? null,
            mappedCount: executor.industryMapping.mappedCount ?? null }
        : { injected: false, status: 'not-injected',
            reason: 'industry-mapping-not-injected' },
      watchPool: watchPoolView(latestScan),
      rosterFetching: !!rosterInFlight,
      focusRunning: !!focusInFlight,
      lastFocus,
      roster: lastRoster ? { ...lastRoster, merged: undefined } : null,
      fd173Coverage: lastRoster?.merged
        ? fd173CoverageEvidence(lastRoster.merged, lastRound) : null,
      stored: store.size,
      shardsPublished, eligible, undetermined,
      lastRound: lastRound ? { cycleId: lastRound.cycleId,
        startedAt: lastRound.startedAt, publishedAt: lastRound.publishedAt,
        deadlineAt: lastRound.deadlineAt, expected: lastRound.expected,
        scanned: lastRound.scanned, missing: lastRound.missing.length,
        complete: lastRound.complete, overdue: lastRound.overdue,
        coveragePct: lastRound.expected
          ? Math.round(lastRound.scanned / lastRound.expected * 1000) / 10
          : null,
        missingReasons,
        rosterLabel: lastRound.rosterLabel,
        roster: lastRound.roster ?? null } : null,
      lastError,
      selected: row ? { code: row.code, price: row.price,
        source: row.source, sourceAt: row.sourceAt ?? row.at ?? null,
        receivedAt: row.receivedAt ?? null,
        gate: decisionGate(row, now) } : null,
      note: '扫描行仅作核心链证据，15秒门未过未判定不产信号；' +
        '名册覆盖率/缺失原因见 roster.coverage 与 lastRound.' +
        'missingReasons，腾讯板块口径不冒充全市场签收' };
  }

  // 核心链 wired 证据行（单行摘要，缺失/未跑如实写明）。
  function wiredLine(opts = {}) {
    const s = snapshot(opts);
    const r = s.lastRound;
    return `scanExecutor:${s.running ? '轮次进行中' : '未在跑'}` +
      ` 已发布分片${s.shardsPublished} 库存${s.stored}只` +
      ` 15秒门 eligible${s.eligible}/未判定${s.undetermined}` +
      (r ? ` 上轮[${r.rosterLabel}] 应扫${r.expected} 实扫${r.scanned}` +
        ` 扫描覆盖${r.coveragePct ?? '未判定'}% 缺${r.missing}` +
        (r.missing ? ` 缺失原因=${Object.entries(r.missingReasons)
          .map(([k, v]) => `${k}x${v}`).join(',')}` : '') +
        ` complete=${r.complete} overdue=${r.overdue}`
        : ' 上轮无') +
      (s.roster?.coverage ? ` 名册缺失原因=${s.roster.coverage
        .missingReasons.map(x => `${x.reason}x${x.count}`).join(',') || '无'}`
        : '') +
      (s.fd173Coverage ? ` FD173分母=${s.fd173Coverage.totalStocks ?? '未判定'}` +
        ` 实扫=${s.fd173Coverage.totalScanned ?? '未跑'}` +
        ` 差后端matches归档` : '') +
      (s.lastFocus ? ` 重点轮[${s.lastFocus.rosterLabel}]` +
        ` kind=${s.lastFocus.kind} 应扫${s.lastFocus.expected}` +
        ` 实收${s.lastFocus.rows} 真刷新${s.lastFocus.refreshed.length}` +
        ` 同戳旧价${s.lastFocus.staleRepeat.length}` +
        ` 拒绝${s.lastFocus.rejected}` : ' 重点轮无') +
      (s.lastError ? ` 错误=${s.lastError}` : '') +
      (s.selected ? ` 选中股扫描行=${s.selected.source}@${s.selected.price}` +
        ` 门=${s.selected.gate.canSignal ? 'eligible' : '未判定'}`
        : ' 选中股无扫描行') +
      ` 行业映射=${s.industryMapping.injected ? `${s.industryMapping.sourceId}/${s.industryMapping.taxonomy}@${s.industryMapping.asOf} ${s.industryMapping.mappedCount}只` : '未注入(外部授权待供,行业未判定)'}` +
      ` 观察池=${s.watchPool.state}` +
      (s.watchPool.state === 'candidates'
        ? ` 候选${s.watchPool.candidates.length}只 signal=false(非买入信号)` +
          ` 行业字段=${s.watchPool.industryAudit?.state ?? '未判定'}`
        : `(${s.watchPool.reason ?? '未判定'}) signal=false`);
  }

  // 正式策略 profile 注入面:校验不过拒绝且不覆盖旧 profile;
  // 本桥不自创阈值,未注入时观察池恒 profile-not-injected。
  function setScreenProfile(profile, stages = []) {
    if (profile === null) {
      executor.screenProfile = null; executor.screenStages = [];
      return { ok: true, injected: false };
    }
    const v = validateScreenProfile(profile);
    if (!v.ok) return { ok: false, errors: v.errors,
      injected: !!executor.screenProfile };
    executor.screenProfile = profile;
    executor.screenStages = Array.isArray(stages) ? stages : [];
    return { ok: true, injected: true, profileId: profile.id };
  }

  // 13闭环:行业映射正式注入面。只认原始输入经授权门控
  // buildIndustryMapping 校验(来源/体系/授权证据/保鲜期);
  // 未判定拒绝且不覆盖旧映射,自报已校验对象不直认。
  // 授权映射本身为外部条件(所有者自备/书面授权/Tushare权益),
  // 未注入时行业恒未判定,不猜桶。
  function setIndustryMapping(input) {
    if (input === null) {
      executor.industryMapping = null;
      return { ok: true, injected: false };
    }
    const m = buildIndustryMapping(input ?? {});
    if (m.status !== 'ok') return { ok: false, reason: m.reason,
      injected: !!executor.industryMapping };
    executor.industryMapping = m;
    return { ok: true, injected: true, sourceId: m.sourceId,
      taxonomy: m.taxonomy, asOf: m.asOf,
      mappedCount: m.mappedCount, conflicts: m.conflicts.length,
      rejectedRows: m.rejectedRows };
  }

  return { executor, scheduler, store, setScreenProfile,
    setIndustryMapping,
    startFullRound, startFocusRound,
    startAuthoritativeRound, snapshot, wiredLine,
    get inFlight() { return inFlight; },
    get rosterInFlight() { return rosterInFlight; },
    get focusInFlight() { return focusInFlight; } };
}
