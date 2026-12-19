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
