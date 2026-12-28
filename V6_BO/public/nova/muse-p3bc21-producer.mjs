// P3-BC21 证据生产者（2026-12-19，新文件）：补 overlay 只有判定、
// 无供数层的根因（fayo-rootcause-zero-complete A18+B3=21）。
// 供数链两条，皆不造数：
//   1) 本地计算（无外部输入即可判定 2 条）：REPORT01 由 423 规格
//      名册逐模块复算（checked=已审计、issues=pending 规格数，
//      不报 0 问题冒充体检通过）；REPORT03 由卡注册表+
//      auditAllCards 复算（有证据卡才计 checked，无证据 6 卡
//      如实 unchecked）。两条本地结果均为 unmet 可判定，
//      不冒充 ready。
//   2) 本地归档（其余 19 条 + 上述 2 条的真实记录）：宿主/主工程
//      把真实回包/正式入口复跑/权威名册等原始记录归档后注入
//      archive=[{id,provenance,capturedAt,sourceRef?,data}]，
//      生产者从原始行/清单派生计数（筛选前后行数、覆盖率、
//      指标/功能分母、移除差集、四类样本数、流程步数、包哈希
//      等一律复算，归档自报计数不采信），组装证据项并以
//      归档原文为原件：evidenceHash=SHA-256(规范化原件)，
//      artifactResolver 按 evidenceRef 取回同一原件供
//      verifyEvidenceArtifact 重算绑定。provenance 必须满足
//      p3bc36 规格，self-reported/fixture 永不送审；生产者
//      只绑定哈希/版本/时点，不认证 provenance 真伪——真实
//      归档与权威分母/隔离入口仍由主工程注入（E3）。
// 组装复用 assembleP3bc36Evidence 单真源；ready 仅表示可交
// 主工程复核候选，signoffAllowed 恒 false、正式签收新增 0。
import { isRejectedOk } from './muse-wiring-state.mjs'; // 判定真源(信封层)
import { SPECS_423 } from './muse-semantics-423.mjs';
import { CARD_REGISTRY } from './muse-wiring-registry.mjs';
import { auditAllCards } from './muse-card-evidence.mjs';
import { P3BC_AUTHORITATIVE } from './muse-p3bc-closeout.mjs';
import {
  P3BC36_EVIDENCE_SPEC, assembleP3bc36Evidence,
} from './muse-p3bc36-evidence.mjs';
import { P3BC21_IDS, sha256Hex } from './muse-p3bc21-authority.mjs';
import {
  P3BC15_STATE_IDS, P3BC15_INTERNAL_IDS, STATE_STAGES,
  runStateInjection, verifyStatePayload,
  createUi05Session, runUi05Isolated,
} from './muse-p3bc15-isolated.mjs';

export const P3BC21_PRODUCER_IDS = P3BC21_IDS;
export const P3BC21_LOCAL_COMPUTED_IDS = Object.freeze(['REPORT01', 'REPORT03']);
export const P3BC21_ARCHIVE_REQUIRED_IDS = Object.freeze(
  P3BC21_IDS.filter(id => !P3BC21_LOCAL_COMPUTED_IDS.includes(id)));

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const fin = v => typeof v === 'number' && Number.isFinite(v);
const nonEmpty = v => typeof v === 'string' && v.trim().length > 0;
const arr = v => (Array.isArray(v) ? v : null);
const dayStr = ms => new Date(ms).toISOString().slice(0, 10);
const stable = v => Array.isArray(v) ? `[${v.map(stable).join(',')}]`
  : isObj(v) ? `{${Object.keys(v).sort()
      .map(k => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`
  : JSON.stringify(v) ?? 'null';

// ---- 本地计算（仓内真源复算，范围如实标注）----
function localReport01() {
  const modules = P3BC_AUTHORITATIVE.modules.map(name => {
    const specs = SPECS_423.filter(s => s.module === name);
    const pending = specs.filter(s => s.state !== 'done-view').length;
    const structural = specs.filter(s =>
      !nonEmpty(s.id) || !nonEmpty(s.title) ||
      !Array.isArray(s.required) || !s.required.length).length;
    return { name, checked: specs.length > 0, issues: pending + structural,
      specCount: specs.length, pendingSpecs: pending,
      structuralIssues: structural };
  });
  return { payload: { modules: modules.map(
      ({ name, checked, issues }) => ({ name, checked, issues })) },
    raw: { scope: 'local-registry-audit', modules,
      note: 'issues=pending 规格+结构问题，本地审计不冒充底层体检通过' } };
}
function localReport03() {
  const audit = auditAllCards();
  const noEvidence = [...audit.noEvidenceCards];
  const checked = audit.cards - noEvidence.length;
  return { payload: { cardsTotal: CARD_REGISTRY.length,
      cardsChecked: checked, unchecked: noEvidence.length },
    raw: { scope: 'local-card-registry-audit', cards: audit.cards,
      contractCards: audit.contractCards, noteCards: audit.noteCards,
      noEvidenceCards: noEvidence,
      responseVerifiedCards: audit.responseVerifiedCards,
      note: 'checked=有契约/note 证据卡；真实回包逐卡未验不计 checked 通过' } };
}
const LOCAL = { REPORT01: localReport01, REPORT03: localReport03 };

// ---- 归档原始记录 -> payload（计数派生，自报计数不采信）----
const pct = (n, d) => (fin(n) && fin(d) && d > 0 ? n / d * 100 : null);
function transform(id, d, ctx) {
  const miss = [];
  const need = (cond, field) => { if (!cond) miss.push(field); };
  let p = null;
  switch (id) {
    case 'ACT01':
      need(nonEmpty(d.query), 'query'); need(arr(d.items), 'items');
      p = { query: d.query, generation: d.generation,
        displayedGeneration: d.displayedGeneration, items: d.items };
      break;
    case 'ACT02': {
      const before = arr(d.itemsBefore) ?? arr(d.beforeItems);
      const after = arr(d.itemsAfter) ?? arr(d.items);
      need(isObj(d.filters), 'filters');
      need(before, 'itemsBefore（筛选前行，计数由此派生）');
      need(after, 'itemsAfter/items（筛选后行，计数由此派生）');
      if (before && after) p = { filters: d.filters,
        beforeCount: before.length, afterCount: after.length, items: after };
      break;
    }
    case 'ACT03':
      need(fin(d.quoteAtBefore), 'quoteAtBefore');
      need(fin(d.quoteAtAfter), 'quoteAtAfter');
      need(fin(d.receivedAt), 'receivedAt');
      if (!miss.length) p = { quoteAtBefore: d.quoteAtBefore,
        quoteAtAfter: d.quoteAtAfter, receivedAt: d.receivedAt,
        claimedRefreshed: d.quoteAtAfter > d.quoteAtBefore };
      break;
    case 'ACT06': {
      const stack = arr(d.stack);
      need(stack && stack.length >= 2, 'stack[≥2]');
      if (stack) p = { from: stack[0], to: stack[stack.length - 1], stack };
      break;
    }
    case 'ACT07':
      need(arr(d.stack), 'stack'); need(isObj(d.savedState), 'savedState');
      need(isObj(d.restoredState), 'restoredState');
      p = { stack: d.stack, savedState: d.savedState,
        restoredState: d.restoredState };
      break;
    case 'ACT08':
      p = { selectedDay: d.selectedDay, displayedDay: d.displayedDay,
        generation: d.generation, displayedGeneration: d.displayedGeneration };
      break;
    case 'ACT09': {
      need(nonEmpty(d.historyDay), 'historyDay');
      const today = ctx.today;
      p = { historyDay: d.historyDay, today,
        isHistoricalLabel: d.isHistoricalLabel === false ? false
          : nonEmpty(d.historyDay) && d.historyDay < today };
      break;
    }
    case 'ACT10':
      need(arr(d.bars), 'bars');
      p = { code: d.code, period: d.period, previousPeriod: d.previousPeriod,
        barPeriod: d.barPeriod ?? d.period, bars: d.bars };
      break;
    case 'ACT12':
      p = { mode: d.mode, previousMode: d.previousMode,
        displayedMode: d.displayedMode ?? d.mode,
        dataDay: d.dataDay, displayedDay: d.displayedDay ?? d.dataDay };
      break;
    case 'ACT13': {
      const seq = arr(d.sequence);
      need(seq && seq.length, 'sequence');
      if (seq?.every(x => isObj(x))) {
        const last = seq[seq.length - 1];
        p = { sequence: seq.map(x => x.name ?? x.sector ?? x.code),
          displayedCode: last.displayedCode ?? last.code,
          lastCode: last.code,
          staleShown: seq.some(x =>
            (x.displayedCode ?? x.code) !== x.code) };
      } else if (seq) p = { sequence: seq, displayedCode: d.displayedCode,
        lastCode: d.lastCode, staleShown: d.staleShown };
      break;
    }
    case 'UI07': {
      const page = fin(d.page) ? d.page : 1;
      const pageSize = fin(d.pageSize) ? d.pageSize : 10;
      const allLedger = arr(d.allLedgerRows), allRejected = arr(d.allRejectedRows);
      if (allLedger && allRejected) {
        const all = [...allLedger.map(r => ({ r, k: 'ledgerRows' })),
          ...allRejected.map(r => ({ r, k: 'rejectedRows' }))];
        const slice = all.slice((page - 1) * pageSize, page * pageSize);
        p = { accountId: d.accountId,
          ledgerRows: slice.filter(x => x.k === 'ledgerRows').map(x => x.r),
          rejectedRows: slice.filter(x => x.k === 'rejectedRows').map(x => x.r),
          page, pageSize, total: all.length };
      } else {
        need(arr(d.ledgerRows), 'ledgerRows/allLedgerRows');
        need(arr(d.rejectedRows), 'rejectedRows/allRejectedRows');
        need(fin(d.total), 'total（或 all*Rows 全集派生）');
        p = { accountId: d.accountId, ledgerRows: d.ledgerRows,
          rejectedRows: d.rejectedRows, page, pageSize, total: d.total };
      }
      break;
    }
    case 'REPORT01':
      need(arr(d.modules), 'modules');
      p = { modules: (d.modules ?? []).map(m => ({ name: m?.name,
        checked: m?.checked === true,
        issues: fin(m?.issues) ? m.issues
          : arr(m?.issueList) ? m.issueList.length : m?.issues })) };
      break;
    case 'REPORT02': {
      need(arr(d.sources), 'sources');
      p = { sources: (d.sources ?? []).map(s => {
        const coveragePct = pct(s?.covered, s?.universe) ?? s?.coveragePct;
        const staleRatePct = pct(s?.stale, s?.universe) ?? s?.staleRatePct;
        const conflictRatePct = pct(s?.conflict, s?.universe)
          ?? s?.conflictRatePct;
        return { id: s?.id, coveragePct, staleRatePct, conflictRatePct,
          asOf: s?.asOf };
      }) };
      break;
    }
    case 'REPORT03': {
      const perCard = arr(d.perCard) ?? arr(d.cards);
      if (perCard) {
        const checked = perCard.filter(c =>
          c?.checked === true || c?.evidenceLevel === 'contract'
          || c?.evidenceLevel === 'note').length;
        p = { cardsTotal: perCard.length, cardsChecked: checked,
          unchecked: perCard.length - checked };
      } else p = { cardsTotal: d.cardsTotal, cardsChecked: d.cardsChecked,
        unchecked: d.unchecked };
      break;
    }
    case 'REPORT04': {
      const list = arr(d.indicators);
      if (list) p = { indicatorsTotal: list.length,
        indicatorsChecked: list.filter(x => x?.checked === true).length,
        evidenceMissing: list.filter(x =>
          !(nonEmpty(x?.evidenceRef) || nonEmpty(x?.evidenceHash))).length };
      else { need(fin(d.indicatorsTotal), 'indicators 清单（分母由此派生）');
        p = { indicatorsTotal: d.indicatorsTotal,
          indicatorsChecked: d.indicatorsChecked,
          evidenceMissing: d.evidenceMissing }; }
      break;
    }
    case 'REPORT07':
      need(arr(d.flows), 'flows');
      p = { flows: (d.flows ?? []).map(f => {
        const steps = arr(f?.steps);
        return { name: f?.name, ranAt: f?.ranAt,
          steps: steps ? steps.length : f?.steps,
          passedSteps: steps
            ? steps.filter(s => s?.passed === true).length : f?.passedSteps };
      }) };
      break;
    case 'REPORT11': {
      const before = arr(d.featuresBeforeList) ?? arr(d.featuresBefore);
      const after = arr(d.featuresAfterList) ?? arr(d.featuresAfter);
      if (before && after) {
        const afterSet = new Set(after.map(String));
        p = { featuresBefore: before.length, featuresAfter: after.length,
          featuresBeforeList: [...before], featuresAfterList: [...after],
          removed: before.map(String).filter(x => !afterSet.has(x)) };
      } else { need(fin(d.featuresBefore), 'featuresBeforeList（分母由此派生）');
        p = { featuresBefore: d.featuresBefore,
          featuresAfter: d.featuresAfter, removed: d.removed }; }
      break;
    }
    case 'REPORT12':
      need(arr(d.issues), 'issues');
      p = { issues: d.issues };
      break;
    case '80.i': {
      const kinds = ['selected', 'unselected-outperformer',
        'excluded-good', 'excluded-bad'];
      const samples = arr(d.samples);
      if (samples) p = { categories: kinds.map(kind => ({ kind,
        count: samples.filter(s => (s?.kind ?? s) === kind).length })) };
      else { need(arr(d.categories), 'samples/categories');
        p = { categories: d.categories }; }
      break;
    }
    case 'SITE05':
      need(nonEmpty(d.entryRef), 'entryRef');
      need(arr(d.steps), 'steps');
      need(Object.is(d.productionTouched, false),
        'productionTouched=false（归档须明示，生产者不代填）');
      p = { entryKind: d.entryKind ?? 'isolated', entryRef: d.entryRef,
        productionTouched: d.productionTouched, steps: d.steps };
      break;
    case 'OUT01': {
      const content = nonEmpty(d.packageContent) ? d.packageContent
        : nonEmpty(d.content) ? d.content : null;
      need(content || nonEmpty(d.packageHash), 'packageContent/packageHash');
      p = { version: d.version,
        packageHash: content ? sha256Hex(content) : d.packageHash,
        testedSteps: d.testedSteps, rollbackPlan: d.rollbackPlan,
        testedRevision: d.testedRevision ?? ctx.revision,
        packageRevision: d.packageRevision ?? ctx.revision };
      break;
    }
    default:
      miss.push(`非 P3-BC21 编号：${id}`);
  }
  return { payload: miss.length ? null : p, missing: miss };
}

function normalizeArchive(archive) {
  const map = new Map(), issues = [];
  const rows = Array.isArray(archive) ? archive
    : isObj(archive) ? Object.entries(archive).map(([id, r]) =>
        isObj(r) ? { id, ...r } : r)
    : archive == null ? [] : null;
  if (!rows) return { map, issues: ['archive 须为数组或 id->记录对象'] };
  for (const r of rows) {
    if (!isObj(r) || !P3BC21_IDS.includes(r.id)) {
      issues.push(`归档记录编号无效：${r?.id ?? '?'}`); continue;
    }
    if (map.has(r.id)) { issues.push(`归档记录重复：${r.id}`); continue; }
    map.set(r.id, r);
  }
  return { map, issues };
}

/**
 * 单项生产：归档记录优先，REPORT01/03 无归档时本地计算。
 * 返回 {id,state:'produced'|'missing'|'invalid',source,item,
 * payload,issues}；missing/invalid 不产 payload，不填假值。
 */
export function produceP3bc21Item(id, { archiveRecord, revision,
  nowMs, today } = {}) {
  const now = fin(nowMs) ? nowMs : Date.now();
  const ctx = { revision, today: nonEmpty(today) ? today : dayStr(now) };
  const fail = (state, issues, source = null) =>
    ({ id, state, source, item: null, payload: null, issues });
  if (!P3BC21_IDS.includes(id))
    return fail('invalid', [`非 P3-BC21 编号：${id}`]);
  let source, provenance, capturedAt, raw, payload;
  if (archiveRecord != null) {
    if (!isObj(archiveRecord) || archiveRecord.id !== id)
      return fail('invalid', ['归档记录与编号不符（串项归档不采信）'],
        'local-archive');
    if (isRejectedOk(archiveRecord))
      return fail('invalid', ['归档记录信封被判定真源拒绝'], 'local-archive');
    const data = isObj(archiveRecord.data) ? archiveRecord.data
      : isObj(archiveRecord.payload) ? archiveRecord.payload : null;
    if (!data) return fail('invalid',
      ['归档记录缺 data 原始记录（只有结论/status 不构成供数）'],
      'local-archive');
    const t = transform(id, data, ctx);
    if (!t.payload) return fail('invalid',
      t.missing.map(f => `归档原始记录缺 ${f}`), 'local-archive');
    source = 'local-archive'; payload = t.payload; raw = data;
    provenance = archiveRecord.provenance;
    capturedAt = archiveRecord.capturedAt;
    const spec = P3BC36_EVIDENCE_SPEC[id];
    const issues = [];
    if (provenance === 'self-reported' || provenance === 'fixture')
      issues.push(`归档 provenance=${provenance} 为自报/fixture，永不送审`);
    else if (!spec.provenance.includes(provenance))
      issues.push(`归档 provenance=${provenance} 不满足规格（须 ${spec.provenance.join('/')}）`);
    if (!fin(capturedAt) || capturedAt <= 0)
      issues.push('归档 capturedAt 缺失，证据时点未证明');
    else if (capturedAt > now + 300000) issues.push('归档 capturedAt 在未来');
    if (archiveRecord.revision != null && revision != null
        && archiveRecord.revision !== revision)
      issues.push(`归档 revision=${archiveRecord.revision} 与受测版本 ${revision} 串版`);
    if (issues.length) return fail('invalid', issues, source);
  } else if (LOCAL[id]) {
    const local = LOCAL[id]();
    source = 'local-computed'; payload = local.payload; raw = local.raw;
    provenance = 'authoritative-roster'; capturedAt = now;
  } else {
    return fail('missing',
      [`缺本地归档原始记录（须 ${P3BC36_EVIDENCE_SPEC[id].needs.join('；')}）`]);
  }
  const evidenceRef = `p3bc21-${source}:${revision ?? 'unversioned'}:${id}`;
  const content = stable({ id, revision: revision ?? null, provenance,
    capturedAt, source, raw, payload });
  const item = { id, revision: revision ?? null, provenance, capturedAt,
    evidenceRef, evidenceHash: sha256Hex(content), payload,
    producerSource: source };
  return { id, state: 'produced', source, item, payload, issues: [],
    artifact: { content, id, revision: revision ?? null, provenance,
      capturedAt } };
}

/**
 * 21 条供数+组装：archive 注入归档记录，options 透传权威
 * denominators/isolatedEntries/maxAgeMs。artifactResolver 由
 * 生产者原件表提供（归档原文取回重算），调用方另注入的
 * resolver 优先。counts 分开：produced 可判定 / ready 可交
 * 复核候选 / missing 缺归档 / notReady 已供数未达标。
 */
export function produceP3bc21Evidence(input = {}) {
  // batch92:null 入参/options 此前解构与读 .nowMs 抛错，降为空
  // 归档如实 missing，不抛错也不冒充产出。
  const { archive, revision } = isObj(input) ? input : {};
  const options = isObj(input?.options) ? input.options : {};
  const nowMs = fin(options.nowMs) ? options.nowMs : Date.now();
  const { map, issues: archiveIssues } = normalizeArchive(archive);
  const produced = P3BC21_IDS.map(id => produceP3bc21Item(id,
    { archiveRecord: map.get(id), revision, nowMs, today: options.today }));
  const items = produced.filter(r => r.item).map(r => r.item);
  const artifacts = new Map(produced.filter(r => r.artifact)
    .map(r => [r.item.evidenceRef, r.artifact]));
  const artifactResolver = typeof options.artifactResolver === 'function'
    ? options.artifactResolver
    : ref => artifacts.get(ref) ?? null;
  const bundle = nonEmpty(revision)
    ? assembleP3bc36Evidence({ items, revision,
        options: { ...options, nowMs, artifactResolver } })
    : null;
  const readyIds = bundle?.readyIds ?? [];
  const judgableIds = produced.filter(r => r.state === 'produced')
    .map(r => r.id);
  const missingIds = produced.filter(r => r.state === 'missing')
    .map(r => r.id);
  const invalidIds = produced.filter(r => r.state === 'invalid')
    .map(r => r.id);
  const notReadyIds = judgableIds.filter(id => !readyIds.includes(id));
  return {
    ok: false, // 生产者不自签；就绪看 readyIds/mediumSubsetReady
    revision: revision ?? null, items, artifactResolver, bundle,
    mediumSubsetReady: bundle?.mediumSubsetReady === true,
    readyForMainReview: false,
    signoffAllowed: false, formalSignoffDelta: 0,
    acceptance: 'not-formally-accepted',
    counts: { total21: 21, produced: judgableIds.length,
      localComputed: produced.filter(r => r.source === 'local-computed').length,
      fromArchive: produced.filter(r => r.source === 'local-archive'
        && r.state === 'produced').length,
      readyForReview: readyIds.length, notReady: notReadyIds.length,
      missing: missingIds.length, invalid: invalidIds.length },
    judgableIds, readyIds, notReadyIds, missingIds, invalidIds,
    archiveIssues,
    rows: produced.map(r => ({ id: r.id, state: r.state, source: r.source,
      provenance: r.item?.provenance ?? null,
      evidenceRef: r.item?.evidenceRef ?? null,
      ready: readyIds.includes(r.id), issues: r.issues })),
    reason: !nonEmpty(revision)
      ? 'revision 必填（证据须绑定受测版本，未组装送审）'
      : `供数 ${judgableIds.length}/21 可判定，可交复核候选 ${readyIds.length}/21，`
        + `缺归档 ${missingIds.length}、归档无效 ${invalidIds.length}、`
        + `已供数未达标 ${notReadyIds.length}；不签收，正式签收新增 0`,
  };
}

/** 供数状态汇总（供 hub/candidate 描述符与中央台账）。 */
export function p3bc21ProducerStatus(result) {
  const r = isObj(result) ? result : produceP3bc21Evidence({});
  return { total21: 21, localComputedIds: [...P3BC21_LOCAL_COMPUTED_IDS],
    archiveRequiredIds: [...P3BC21_ARCHIVE_REQUIRED_IDS],
    counts: r.counts, readyIds: r.readyIds, missingIds: r.missingIds,
    mediumSubsetReady: r.mediumSubsetReady === true,
    signoffAllowed: false, formalSignoffDelta: 0,
    acceptance: 'not-formally-accepted' };
}

// ---- C6 STATE7+UI05 供数（326 第 18 路，2026-12-19）----
// 此前生产者只覆盖 A18+B3 21 条，C6 八项只有隔离注入/会话
// 运行（p3bc15）与证据规格（p3bc36 externalBlocker），无供数
// 入口：生产注入记录无处注入、UI05 无全流程离线复跑登记。
// 本段补供数层，口径不变：
//   STATE：无生产归档时本地隔离注入复跑（trace 由运行产生、
//     独立复核器 verifyStatePayload 复验、p3bcCheck 交叉封顶
//     unmet），productionTruth 如实 'missing'——隔离 ok 不冒充
//     生产注入真值；有归档时只收 provenance=fault-injection 的
//     原始 trace，逐项复验（假零/平均冲突/冒充实时/下游自愈/
//     恢复复发全拒），自报/fixture 永不送审。生产者不认证
//     provenance 真伪，归档合格也只到候选，外部阻断不解除。
//   UI05：离线复跑走入口会话 select+runFlow 全流程（市场→
//     22池→选股→六形态/十四/36→K线依据），注入载荷缺哪步
//     哪步 undecided 如实登记，不填假 ready；会话残留四场景
//     （正常/改输入清旧/迟到丢弃/串日丢弃）一并复跑。正式
//     入口真实回包/真机复跑归档（formal-entry-replay/
//     real-device）合格只到候选，离线复跑 countsAsReal=false。
// STATE07（权限受限）不在 C6 八项内，明确拒绝防串项。
export const C6_STATE_UI05_IDS = P3BC15_INTERNAL_IDS;
export const C6_STATE_IDS = P3BC15_STATE_IDS;
const UI05_FLOW_STEPS = Object.freeze(['market', 'pools', 'select',
  'patterns', 'fourteen', 'rules36', 'kline-basis']);
const dayOkC6 = d => typeof d === 'string'
  && /^\d{4}-\d{2}-\d{2}$/.test(d)
  && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

function c6ArchiveGate(id, rec, { revision, now }) {
  const issues = [];
  if (!isObj(rec) || rec.id !== id)
    return ['归档记录与编号不符（串项归档不采信）'];
  if (isRejectedOk(rec)) issues.push('归档记录信封被判定真源拒绝');
  const spec = P3BC36_EVIDENCE_SPEC[id];
  if (rec.provenance === 'self-reported' || rec.provenance === 'fixture')
    issues.push(`归档 provenance=${rec.provenance} 为自报/fixture，永不送审`);
  else if (!spec.provenance.includes(rec.provenance))
    issues.push(`归档 provenance=${rec.provenance} 不满足规格（须 ${spec.provenance.join('/')}）`);
  if (!fin(rec.capturedAt) || rec.capturedAt <= 0)
    issues.push('归档 capturedAt 缺失，证据时点未证明');
  else if (rec.capturedAt > now + 300000)
    issues.push('归档 capturedAt 在未来');
  if (rec.revision != null && revision != null
      && rec.revision !== revision)
    issues.push(`归档 revision=${rec.revision} 与受测版本 ${revision} 串版`);
  if (!isObj(rec.data) && !isObj(rec.payload))
    issues.push('归档记录缺 data 原始记录（只有结论/status 不构成供数）');
  return issues;
}
function c6Candidate(id, rec, payload, { revision }) {
  const raw = isObj(rec.data) ? rec.data : rec.payload;
  const evidenceRef = `c6-archive:${revision ?? 'unversioned'}:${id}`;
  const content = stable({ id, revision: revision ?? null,
    provenance: rec.provenance, capturedAt: rec.capturedAt,
    source: 'archive-claimed', raw, payload });
  return { id, state: 'archive-candidate', source: 'archive-claimed',
    productionTruth: 'archive-claimed-unverified',
    provenanceClaimed: rec.provenance, provenanceAuthenticated: false,
    readyForReview: true, externalBlocker:
      P3BC36_EVIDENCE_SPEC[id].externalBlocker,
    externalBlockerLifted: false, countsAsReal: false,
    evidenceRef, evidenceHash: sha256Hex(content), payload,
    artifact: { content, id, revision: revision ?? null,
      provenance: rec.provenance, capturedAt: rec.capturedAt },
    issues: [],
    note: '归档原件复验合格只到候选；provenance 真伪与外部阻断'
      + '解除由中央/主工程核验原件裁决，生产者不自签' };
}
const c6Invalid = (id, issues, source = 'archive-claimed') =>
  ({ id, state: 'invalid', source, productionTruth: 'missing',
    readyForReview: false,
    externalBlocker: P3BC36_EVIDENCE_SPEC[id]?.externalBlocker ?? null,
    externalBlockerLifted: false, countsAsReal: false,
    evidenceRef: null, evidenceHash: null, payload: null,
    artifact: null, issues });

function produceStateC6(id, { archiveRecord, revision, now }) {
  if (archiveRecord != null) {
    const issues = c6ArchiveGate(id, archiveRecord, { revision, now });
    if (issues.length) return c6Invalid(id, issues);
    const data = isObj(archiveRecord.data)
      ? archiveRecord.data : archiveRecord.payload;
    const payload = isObj(data.payload) ? data.payload : data;
    const verify = verifyStatePayload(id, payload);
    if (!verify.ok) return c6Invalid(id,
      verify.issues.map(s => `归档 trace 独立复验不过：${s}`));
    return c6Candidate(id, archiveRecord, {
      injectedState: payload.injectedState,
      stages: payload.trace.map(x => x.stage),
      stageStates: payload.trace.map(x => x.state),
      stageCount: payload.trace.length,
      downstreamStates: [...new Set(
        payload.trace.slice(1).map(x => x.state))],
    }, { revision });
  }
  const run = runStateInjection(id, { nowMs: now });
  const verify = verifyStatePayload(id, run.payload);
  return { id, state: run.ok && verify.ok
      ? 'isolated-ok' : 'isolated-failed',
    source: 'isolated-injection', productionTruth: 'missing',
    readyForReview: false,
    externalBlocker: P3BC36_EVIDENCE_SPEC[id].externalBlocker,
    externalBlockerLifted: false, countsAsReal: false,
    evidenceRef: null, evidenceHash: null,
    payload: run.payload, trace: run.trace,
    verify, crossCheck: run.crossCheck, artifact: null,
    issues: verify.ok ? [] : verify.issues,
    note: '本地隔离注入复跑；生产注入真值缺失如实，'
      + '隔离 ok 不计生产注入/转完整/签收' };
}

function produceUi05C6({ archiveRecord, revision, now, ui05Input }) {
  const id = 'UI05';
  if (archiveRecord != null) {
    const issues = c6ArchiveGate(id, archiveRecord, { revision, now });
    if (issues.length) return c6Invalid(id, issues);
    const data = isObj(archiveRecord.data)
      ? archiveRecord.data : archiveRecord.payload;
    const steps = arr(data.steps);
    const bad = [];
    if (!/^\d{6}$/.test(data.code ?? '')) bad.push('归档 code 非 6 位股票代码');
    if (!dayOkC6(data.day)) bad.push('归档 day 非有效交易日');
    if (!steps) bad.push('归档缺 steps 全流程原始记录');
    else {
      const names = steps.map(s => s?.step);
      if (JSON.stringify(names) !== JSON.stringify([...UI05_FLOW_STEPS]))
        bad.push('归档 steps 未覆盖市场→池→选股→依据规范链（缺段/重复/乱序）');
      const undecided = steps.filter(s => s?.state !== 'ready')
        .map(s => s?.step ?? '?');
      if (undecided.length)
        bad.push(`归档全流程未齐备，undecided 步：${undecided.join('/')}`);
      if (steps.some(s => (s?.code != null && s.code !== data.code)
          || (s?.day != null && s.day !== data.day)))
        bad.push('归档步内 code/day 与全链绑定不一致（串股/串日）');
    }
    if (bad.length) return c6Invalid(id, bad);
    return c6Candidate(id, archiveRecord, {
      code: data.code, day: data.day,
      steps: steps.map(s => ({ step: s.step, state: s.state })),
      readySteps: steps.length, totalSteps: UI05_FLOW_STEPS.length,
    }, { revision });
  }
  const input = isObj(ui05Input) ? ui05Input : {};
  const code = /^\d{6}$/.test(input.code ?? '') ? input.code : '600000';
  const day = dayOkC6(input.day) ? input.day : dayStr(now);
  const session = createUi05Session();
  const sel = session.select(code, day);
  const flow = session.runFlow(sel.generation,
    { ...input, code, day });
  const scenarios = ['ok', 'change-clears', 'late-response', 'cross-day']
    .map(s => { const r = runUi05Isolated(s);
      return { scenario: s, ok: r.ok, state: r.state }; });
  const steps = (flow.result?.steps ?? []).map(s =>
    ({ step: s.step, state: s.state, reason: s.reason ?? null }));
  const complete = flow.accepted && flow.result?.state === 'ready';
  return { id, state: complete ? 'offline-ready' : 'offline-undecided',
    source: 'offline-replay', productionTruth: 'missing',
    readyForReview: false,
    externalBlocker: P3BC36_EVIDENCE_SPEC[id].externalBlocker,
    externalBlockerLifted: false, countsAsReal: false,
    evidenceRef: null, evidenceHash: null,
    payload: { code, day, steps,
      readySteps: steps.filter(s => s.state === 'ready').length,
      totalSteps: UI05_FLOW_STEPS.length,
      summary: flow.result?.summary ?? null },
    session: { accepted: flow.accepted, scenarios,
      scenariosOk: scenarios.every(s => s.ok),
      snapshot: session.snapshot() },
    artifact: null,
    issues: complete ? []
      : steps.filter(s => s.state !== 'ready')
          .map(s => `${s.step} undecided：${s.reason ?? '依据缺失'}`),
    note: '离线复跑（注入载荷缺哪步哪步 undecided）；正式入口'
      + '真实回包/真机双端未验，不计真实/转完整/签收' };
}

/**
 * C6 单项供数：STATE 无归档=隔离注入复跑+生产真值 missing，
 * UI05 无归档=全流程离线复跑；有归档=原件复验到候选为止。
 * 非 C6 编号（含 STATE07）invalid，不串项。
 */
export function produceC6Item(id, opts = {}) {
  const o = isObj(opts) ? opts : {};
  const now = fin(o.nowMs) ? o.nowMs : Date.now();
  if (!C6_STATE_UI05_IDS.includes(id))
    return { id, state: 'invalid', source: null,
      productionTruth: 'missing', readyForReview: false,
      externalBlocker: null, externalBlockerLifted: false,
      countsAsReal: false, evidenceRef: null, evidenceHash: null,
      payload: null, artifact: null,
      issues: [`非 C6 编号：${id}（C6=STATE01-06/08+UI05，STATE07 不在内）`] };
  return id === 'UI05'
    ? produceUi05C6({ archiveRecord: o.archiveRecord,
        revision: o.revision, now, ui05Input: o.ui05Input })
    : produceStateC6(id, { archiveRecord: o.archiveRecord,
        revision: o.revision, now });
}

/**
 * C6 八项聚合：archive 注入生产/正式入口归档，ui05Input 注入
 * 离线复跑载荷。计数分开：localJudgable 本地可判定 /
 * archiveCandidate 归档候选 / productionTruthMissing 生产真值
 * 仍缺 / invalid 归档无效；转完整恒 0、签收新增恒 0。
 */
export function produceC6StateUi05Evidence(input = {}) {
  const { archive, revision, ui05Input } = isObj(input) ? input : {};
  const nowMs = fin(input?.nowMs) ? input.nowMs : Date.now();
  const map = new Map(), archiveIssues = [];
  const rowsIn = Array.isArray(archive) ? archive
    : isObj(archive) ? Object.entries(archive).map(([id, r]) =>
        isObj(r) ? { id, ...r } : r)
    : archive == null ? [] : null;
  if (!rowsIn) archiveIssues.push('archive 须为数组或 id->记录对象');
  for (const r of rowsIn ?? []) {
    if (!isObj(r) || !C6_STATE_UI05_IDS.includes(r.id)) {
      archiveIssues.push(`归档记录编号无效：${r?.id ?? '?'}`); continue;
    }
    if (map.has(r.id)) {
      archiveIssues.push(`归档记录重复：${r.id}`); continue;
    }
    map.set(r.id, r);
  }
  const rows = C6_STATE_UI05_IDS.map(id => produceC6Item(id,
    { archiveRecord: map.get(id), revision, nowMs, ui05Input }));
  const by = s => rows.filter(r => r.state === s).map(r => r.id);
  const candidateIds = by('archive-candidate');
  const invalidIds = by('invalid');
  const localIds = rows.filter(r =>
    r.source === 'isolated-injection' || r.source === 'offline-replay')
    .map(r => r.id);
  return {
    ok: false, // 生产者不自签；候选看 candidateIds
    total8: 8, revision: revision ?? null, rows, archiveIssues,
    counts: { total8: 8, localJudgable: localIds.length,
      isolatedOk: by('isolated-ok').length,
      offlineReady: by('offline-ready').length,
      offlineUndecided: by('offline-undecided').length,
      archiveCandidate: candidateIds.length,
      invalid: invalidIds.length,
      productionTruthMissing:
        rows.filter(r => r.productionTruth === 'missing').length,
      converted: 0 },
    candidateIds, invalidIds, localIds,
    readyForMainReview: false, signoffAllowed: false,
    formalSignoffDelta: 0, acceptance: 'not-formally-accepted',
    reason: `C6 本地可判定 ${localIds.length}/8（STATE 隔离注入`
      + `${by('isolated-ok').length}/7、UI05 离线`
      + `${by('offline-ready').length ? '齐备' : 'undecided'}），`
      + `归档候选 ${candidateIds.length}、归档无效 ${invalidIds.length}、`
      + `生产真值仍缺 ${rows.filter(r =>
          r.productionTruth === 'missing').length}/8；`
      + '转完整 0/8，不签收，正式签收新增 0',
  };
}

/** C6 供数状态汇总（供中央台账；不改分布、不自报转完整）。 */
export function c6ProducerStatus(result) {
  const r = isObj(result) && Array.isArray(result.rows)
    ? result : produceC6StateUi05Evidence({});
  return { total8: 8, ids: [...C6_STATE_UI05_IDS],
    stateIds: [...C6_STATE_IDS], counts: r.counts,
    candidateIds: r.candidateIds, invalidIds: r.invalidIds,
    signoffAllowed: false, formalSignoffDelta: 0,
    acceptance: 'not-formally-accepted' };
}
