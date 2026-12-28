// 后端缺口接口契约清单生成器（2026-12-19，本地未推送）：
// 缺接口补契约规格——把 muse-backend-gaps 的缺口明细机器派生为
// 可直接交主工程后端实现的契约规格，不手抄 id/路由/字段：
// - P2-A 复杂 52：路由已知、字段契约缺，按路由归并为字段契约，
//   逐字段列路径/类型/权限字母/可空/待定子键/敏感标记；
// - P1-A 复杂 22：规格表无路由登记，生成「待指派路由」契约，
//   路由/方法/权限一律 null 待后端裁决，绝不臆造接口冒充已存在；
// - P1-A 中等 21：提取已接、只差真实回包证据，单列 awaitingEvidence，
//   不计入缺契约数（其中无路由登记者标注需后端指明数据来源）。
// 本模块只生成规格与自检，不实现后端、不发请求、不计签收。
import { backendGapInventory } from './muse-backend-gaps.mjs';
import { SPECS_423 } from './muse-semantics-423.mjs';

// 全契约通用条款（与既有信封/语义口径一致，后端实现须逐条满足）。
export const CONTRACT_CLAUSES = Object.freeze([
  { id: 'envelope', text: '回包信封：顶层 ok 为严格布尔；业务拒绝用 '
    + 'ok:false+error{code,message}，不得 ok:true 与 error 并存；'
    + '嵌套业务 ok（如 conditions[].ok）不作信封拒绝。' },
  { id: 'null-semantics', text: '缺失语义：无数据用 null 或省略并注明，'
    + '严禁用 0/空串/旧日期冒充；有效零与未运行/未判定须可区分。' },
  { id: 'freshness', text: '时点：回包带数据时点与交易日字段，'
    + '旧快照须标 stale/快照日，不得冒充实时。' },
  { id: 'permission', text: '权限：逐字段权限字母（V/M/E/A）由后端'
    + '给出角色真值；未授权回明确拒绝信封，不回空数据冒充无数据。' },
  { id: 'sensitive', text: '敏感：口令/令牌/设备标识只回掩码或不透明值，'
    + '明文永不进回包；配置类字段注明可写范围与修订号。' },
  { id: 'evidence', text: '验收证据：每契约附脱敏真回包样本一份'
    + '（含 null/拒绝各一例），前端以样本逐字段复核后才算接通。' },
]);

const specOf = id => SPECS_423.find(s => s.id === id) ?? null;
const NULLABLE = /\|\s*null|may be omitted/;
const NEEDS_SUBKEYS = new RegExp('object|candidate|signal|holding'
  + '|delivery|window|preferences|server |observation|template'
  + '|mode-specific|array<');
const SENSITIVE_TYPE = /masked|opaque/;
const SENSITIVE_ROUTE = /^\/api\/(lock|config)\b/;
const UNIT_STATED = new RegExp('CNY|price|epoch ms|integer|boolean'
  + '|string|false|edit \\| view|ISO 8601|YYYYMMDD');

function fieldSpec(row) {
  const type = row.type ?? null;
  return {
    id: row.id, path: row.path ?? null, type,
    permission: row.permission ?? null,
    nullable: type ? NULLABLE.test(type) : null,
    needsSubkeys: type ? NEEDS_SUBKEYS.test(type) : true,
    sensitive: Boolean((type && SENSITIVE_TYPE.test(type))
      || (row.route && SENSITIVE_ROUTE.test(row.route))),
    unitStatus: type && UNIT_STATED.test(type)
      ? 'type-stated' : 'to-be-confirmed-by-backend-sample',
    gap: row.gap ?? null,
  };
}

function backendMustProvide(fields) {
  const must = ['脱敏真回包样本（含 null 与拒绝各一例）',
    '逐字段权限字母的角色真值与未授权回包形态'];
  if (fields.some(f => f.needsSubkeys)) {
    must.push('对象/行字段的子键清单：每子键名、类型、单位、可空性');
  }
  if (fields.some(f => f.nullable)) {
    must.push('可空字段 null/省略/有效零三者的区分口径');
  }
  if (fields.some(f => f.unitStatus !== 'type-stated')) {
    must.push('类型未定单位的字段补单位与取值域');
  }
  if (fields.some(f => f.sensitive)) {
    must.push('敏感字段掩码规则，明文不进回包的保证');
  }
  return must;
}

// P2-A 52 按路由归并（路由字母序，字段保缺口清单原序，结果确定）。
function p2aContracts(rows) {
  const byRoute = new Map();
  for (const row of rows) {
    if (!byRoute.has(row.route)) byRoute.set(row.route, []);
    byRoute.get(row.route).push(row);
  }
  return [...byRoute.keys()].sort().map((route, i) => {
    const fields = byRoute.get(route).map(fieldSpec);
    return {
      contractId: `BC-P2A-${String(i + 1).padStart(2, '0')}`,
      kind: 'field-contract', route, method: null,
      methodStatus: 'to-be-confirmed-by-backend（注册表含 GET/POST 变体）',
      ids: fields.map(f => f.id), fields,
      clauses: CONTRACT_CLAUSES.map(c => c.id),
      backendMustProvide: backendMustProvide(fields),
      acceptance: 'not-formally-accepted',
    };
  });
}

// P1-A 复杂 22：无路由登记，规格只给必需字段与复核项，接口待指派。
function p1aComplexContracts(ids) {
  return ids.map(id => {
    const spec = specOf(id);
    const fields = (spec?.required ?? []).map(name => ({
      id, path: name, type: null, permission: null, nullable: null,
      needsSubkeys: true, sensitive: false,
      unitStatus: 'to-be-confirmed-by-backend-sample',
      gap: '无路由登记，字段类型/单位/权限未定',
    }));
    return {
      contractId: `BC-P1A-${id}`, kind: 'missing-route',
      route: spec?.route ?? null, method: spec?.method ?? null,
      methodStatus: spec?.route ? 'registered' : 'awaiting-assignment',
      title: spec?.title ?? null, ids: [id], fields,
      acceptanceChecks: spec?.checks ?? [],
      decisionsNeeded: spec?.route ? [] : [
        '后端指派路由与方法，或指明复用的既有路由+字段路径',
        '请求参数（代码/日期/分页等）与权限字母',
        '逐必需字段的类型、单位、可空性',
      ],
      clauses: CONTRACT_CLAUSES.map(c => c.id),
      backendMustProvide: backendMustProvide(fields),
      acceptance: 'not-formally-accepted',
    };
  });
}

export function backendContractList() {
  const inv = backendGapInventory();
  const contracts = [
    ...p2aContracts(inv.p2aComplex52),
    ...p1aComplexContracts(inv.p1a.complex22),
  ];
  const awaitingEvidence = inv.p1a.medium21.map(r => ({
    id: r.id, kind: 'awaiting-real-payload', route: r.route,
    method: r.method, requiredFields: r.requiredFields,
    checks: r.checks, extractorWired: r.extractorWired,
    sourceRouteMissing: !r.route,
    evidenceRemaining: r.evidenceRemaining,
  }));
  const covered = contracts.flatMap(c => c.ids);
  return {
    source: 'muse-backend-gaps.backendGapInventory+SPECS_423',
    clauses: CONTRACT_CLAUSES, contracts, awaitingEvidence,
    summary: {
      fieldContracts: contracts.filter(c => c.kind === 'field-contract').length,
      missingRouteContracts:
        contracts.filter(c => c.kind === 'missing-route').length,
      gapIdsCovered: covered.length,
      gapIdsUnique: new Set(covered).size,
      sensitiveFields: contracts.flatMap(c => c.fields)
        .filter(f => f.sensitive).length,
      awaitingEvidence: awaitingEvidence.length,
      awaitingSourceRoute: awaitingEvidence
        .filter(r => r.sourceRouteMissing).length,
      formallyAcceptedNew: 0,
    },
    note: '契约规格生成不等于后端已实现；样本复核前不计接通/签收',
    acceptance: 'not-formally-accepted', formallyAcceptedNew: 0,
  };
}

export function contractForId(id, list = backendContractList()) {
  // batch89: 畸形 list 此前抛错,无契约返回 null 不猜
  if (!list || !Array.isArray(list.contracts)
    || !Array.isArray(list.awaitingEvidence)) return null;
  return list.contracts.find(c => Array.isArray(c?.ids) && c.ids.includes(id))
    ?? list.awaitingEvidence.find(r => r?.id === id) ?? null;
}

// 自检：缺口 id 全覆盖且不重不漏、无路由者不得臆造路由、
// 字段规格不得缺项、敏感字段必须带 sensitive 条款。
export function validateContractList(list = backendContractList()) {
  // batch89: 畸形 list 此前抛错;结构不全直接报问题不报 ok
  if (!list || !Array.isArray(list.contracts)
    || !Array.isArray(list.awaitingEvidence))
    return { ok: false, problems: ['契约清单结构不全'] };
  const problems = [];
  const inv = backendGapInventory();
  const expected = [...inv.p2aComplex52.map(r => r.id),
    ...inv.p1a.complex22];
  const covered = list.contracts.flatMap(c => Array.isArray(c?.ids) ? c.ids : []);
  for (const id of expected) {
    const n = covered.filter(x => x === id).length;
    if (n !== 1) problems.push(`${id} 覆盖 ${n} 次，应恰 1 次`);
  }
  for (const id of covered) {
    if (!expected.includes(id)) problems.push(`${id} 非缺口 id，混入契约`);
  }
  for (const c of list.contracts) {
    if (c.kind === 'missing-route' && c.route
      && !specOf(c.ids[0])?.route) {
      problems.push(`${c.contractId} 臆造路由 ${c.route}`);
    }
    if (c.kind === 'field-contract' && !c.route?.startsWith('/api/')) {
      problems.push(`${c.contractId} 字段契约缺合法路由`);
    }
    if (!Array.isArray(c.fields)) { problems.push(`${c.contractId} fields 非数组`); continue; }
    for (const f of c.fields) {
      if (!f.path) problems.push(`${c.contractId}/${f.id} 缺字段路径`);
      if (c.kind === 'field-contract' && (!f.type || !f.permission)) {
        problems.push(`${c.contractId}/${f.id} 缺类型或权限字母`);
      }
      if (f.sensitive && !c.clauses.includes('sensitive')) {
        problems.push(`${c.contractId}/${f.id} 敏感字段缺 sensitive 条款`);
      }
    }
    if (!c.backendMustProvide?.length) {
      problems.push(`${c.contractId} 缺后端交付项`);
    }
  }
  if (list.formallyAcceptedNew !== 0) problems.push('签收数必须为 0');
  return { ok: problems.length === 0, problems };
}

const esc = v => String(v ?? '待定').replace(/\|/g, '\\|');

// 交后端的人读清单（Markdown）；规格数据仍以 backendContractList 为准。
export function renderContractMarkdown(list = backendContractList()) {
  // batch89: 畸形 list 此前抛错;结构不全不渲染冒充清单
  if (!list || !list.summary || !Array.isArray(list.clauses)
    || !Array.isArray(list.contracts) || !Array.isArray(list.awaitingEvidence))
    return '';
  const s = list.summary;
  const lines = [
    '# 后端缺口接口契约清单（生成器派生，未签收）',
    '',
    `字段契约 ${s.fieldContracts} 份（按路由归并）、待指派路由 `
      + `${s.missingRouteContracts} 份、覆盖缺口 ${s.gapIdsCovered} 条；`
      + `另有 ${s.awaitingEvidence} 条提取已接、只差真实回包证据`
      + `（其中 ${s.awaitingSourceRoute} 条无路由登记，需指明数据来源）。`,
    '', '## 通用条款', '',
    ...list.clauses.map(c => `- **${c.id}**：${c.text}`),
  ];
  for (const c of list.contracts) {
    lines.push('', `## ${c.contractId} ${c.kind} `
      + `${c.route ?? '路由待指派'}`, '',
      `覆盖：${c.ids.join(', ')}；方法：${c.method ?? c.methodStatus}`,
      ...(c.title ? [`规格：${c.title}`] : []),
      ...(c.acceptanceChecks?.length
        ? [`复核项：${c.acceptanceChecks.join('；')}`] : []),
      ...(c.decisionsNeeded?.length
        ? ['待后端裁决：', ...c.decisionsNeeded.map(d => `- ${d}`)] : []),
      '', '| id | 字段路径 | 类型 | 权限 | 可空 | 敏感 |',
      '|---|---|---|---|---|---|',
      ...c.fields.map(f => `| ${f.id} | ${esc(f.path)} | ${esc(f.type)} `
        + `| ${esc(f.permission)} | ${f.nullable ?? '待定'} `
        + `| ${f.sensitive ? '是' : '否'} |`),
      '', '后端须交付：',
      ...c.backendMustProvide.map(d => `- ${d}`));
  }
  lines.push('', '## 只差真实回包证据（不计缺契约）', '',
    ...list.awaitingEvidence.map(r => `- ${r.id} `
      + `${r.route ?? '无路由登记，需指明数据来源'}：${r.evidenceRemaining}`),
    '');
  return lines.join('\n');
}

import { payloadRejection } from './muse-wiring-state.mjs';
// 判定真源自检：拒绝信封不报正常（架构门禁）
export const envelopeRejection = (payload) => payloadRejection(payload);
