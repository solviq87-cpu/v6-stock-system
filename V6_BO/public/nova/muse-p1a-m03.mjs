// P1-A 子线1 模块03 34条映射审计（2026-12-19）：API sol 产出经审查修正。
// 只读复用 SPECS_423/POOL_DEFS/POOLS22，不改共享文件；partial 不冒充签收。
import { SPECS_423 } from './muse-semantics-423.mjs';
import { POOL_DEFS } from './muse-wiring-shell.mjs';
import { POOLS22 } from './muse-wiring-batch1.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';

export const M03_IDS = Object.freeze([
  'POOL19',
  'C03',
  'EV08',
  'EV09',
  'EV10',
  'EV12',
  'FN003',
  'FN004',
  'FN005',
  'FN006',
  'FN007',
  'FN008',
  'FN009',
  'POOL01',
  'POOL02',
  'POOL03',
  'POOL04',
  'POOL05',
  'POOL06',
  'POOL07',
  'POOL08',
  'POOL09',
  'POOL10',
  'POOL11',
  'POOL12',
  'POOL13',
  'POOL14',
  'POOL15',
  'POOL16',
  'POOL17',
  'POOL18',
  'POOL20',
  'POOL21',
  'POOL22',
]);

const SPEC_BY_ID = new Map(
  Array.isArray(SPECS_423)
    ? SPECS_423.map((spec) => [spec?.id, spec])
    : [],
);

const FN_POOL_NAMES = Object.freeze({
  FN003: '量化发现',
  FN004: '竞价引力',
  FN005: '盘中动量',
  FN006: '洗盘观察',
  FN007: '封板前哨',
  FN008: '短线信号',
  FN009: '全部命中',
});

const FN_IDS = Object.freeze(Object.keys(FN_POOL_NAMES));

function poolNumber(id) {
  const match = /^POOL(\d{2})$/.exec(id);
  return match ? Number(match[1]) : null;
}

function poolDefIndexByName(poolName, route = null) {
  const byName = POOL_DEFS.findIndex((definition) => definition?.pool === poolName);
  if (byName >= 0) return byName;

  if (typeof route === 'string' && route) {
    return POOL_DEFS.findIndex((definition) => definition?.source === route);
  }

  return -1;
}

function poolBoardChain(index) {
  return index >= 0
    ? `poolBoard(POOL_DEFS[${index}])`
    : 'poolBoard(对应池映射缺失)';
}

function findSampleRow(rows, id, poolName, index) {
  if (!Array.isArray(rows)) return null;

  // 审查修正：poolBoard 真实行 id 为 quant/auction 等而非 POOLxx，
  // 只按 pool 名匹配，不用位置回退（防乱序样本串池）。
  void id; void index;
  return rows.find((row) => row?.pool === poolName) ?? null;
}

function baseItem(id) {
  const spec = SPEC_BY_ID.get(id);
  return {
    id,
    title: typeof spec?.title === 'string' ? spec.title : null,
    kind: spec?.kind ?? null,
    coreChain: [],
    verdict: 'gap',
    evidence: '',
    gaps: [],
  };
}

function auditPool(id, rows) {
  const item = baseItem(id);
  const number = poolNumber(id);
  const index = number === null ? -1 : number - 1;
  const definition = index >= 0 ? POOL_DEFS[index] : null;
  const declaredName = item.title === null
    ? null
    : SPEC_BY_ID.get(id)?.poolName ?? null;
  const orderedName = index >= 0 ? POOLS22[index] ?? null : null;
  const definitionName = definition?.pool ?? null;

  const namesAligned =
    number !== null &&
    declaredName !== null &&
    definitionName === declaredName &&
    orderedName === declaredName;

  item.coreChain = [
    poolBoardChain(index),
    'deriveCoreInputs.pools',
    'pipeline.pool',
  ];
  item.verdict = namesAligned ? 'wired-view' : 'gap';
  item.evidence = [
    `poolNo=${number ?? '缺失'}`,
    `POOL_DEFS.pool=${definitionName ?? '缺失'}`,
    `SPECS_423.poolName=${declaredName ?? '缺失'}`,
    `POOLS22=${orderedName ?? '缺失'}`,
    `三方池名一致=${namesAligned}`,
  ].join('；');

  item.gaps = [
    'denominator 分母 poolBoard 不提供',
    '真实回包未验',
    '行无自身日期时，deriveCoreInputs 核心链不判入池',
  ];

  if (!namesAligned) {
    item.gaps.push('POOL_DEFS、SPECS_423 与 POOLS22 的池名映射不一致');
  }

  if (definition?.editOnly) {
    item.gaps.push('editOnly 池在查看角色下可能为 forbidden');
  }

  const sample = findSampleRow(rows, id, definitionName, index);
  if (
    sample &&
    sample.state !== 'ready' &&
    sample.state !== 'empty'
  ) {
    const state = String(sample.state);
    item.evidence += `；当前样本 state=${state}`;
    item.gaps.push(`当前样本 state=${state}，未进入 ready/empty`);
  }

  return item;
}

function auditFunction(id) {
  const item = baseItem(id);
  const spec = SPEC_BY_ID.get(id);
  const route = typeof spec?.route === 'string' ? spec.route : null;
  const poolName = FN_POOL_NAMES[id];
  const definitionIndex = poolDefIndexByName(poolName, route);
  const definition = definitionIndex >= 0 ? POOL_DEFS[definitionIndex] : null;

  item.coreChain = [
    route ?? 'route 缺失',
    poolBoardChain(definitionIndex),
  ];

  if (id === 'FN009') {
    item.coreChain.push('matchesView');
  }

  item.verdict = definitionIndex >= 0 && route !== null ? 'wired-view' : 'gap';
  item.evidence = [
    `SPECS_423.route=${route ?? '缺失'}`,
    `目标池=${poolName}`,
    `POOL_DEFS.pool=${definition?.pool ?? '缺失'}`,
    `映射索引=${definitionIndex}`,
  ].join('；');

  item.gaps = [
    'count 与行数一致性无法核验：poolBoard 不保留后端 count',
    'poolBoard 不去重',
    '真实回包未验',
  ];

  if (definitionIndex < 0 || route === null) {
    item.gaps.push('当前静态元数据中的 route 或对应池映射缺失');
  }

  if (id === 'FN009') {
    item.gaps.push('分页 page/pageSize poolBoard 不保留');
  }

  if (id === 'FN006' || id === 'FN008') {
    item.gaps.push('snapshotDay 仅以 tradeDate 透传');
  }

  if (id === 'FN008') {
    item.gaps.push('marketFrozen 不透传');
  }

  return item;
}

function auditC03() {
  const item = baseItem('C03');
  const chains = [];

  for (const id of FN_IDS) {
    const spec = SPEC_BY_ID.get(id);
    const route = typeof spec?.route === 'string' ? spec.route : null;
    const poolName = FN_POOL_NAMES[id];
    const definitionIndex = poolDefIndexByName(poolName, route);

    chains.push(route ?? `${id}.route 缺失`);
    chains.push(poolBoardChain(definitionIndex));
  }

  item.coreChain = chains;
  item.verdict = 'gap';
  item.evidence = '可离线核对 FN003-FN009 的七条 route 与对应 poolBoard 静态映射；未执行网络请求';
  item.gaps = [
    '标题要求的分母、分页、去重，poolBoard 均不提供',
    'checks 仅 pools7/dayMatch，弱于标题语义',
    '七池与22池口径并存，待主工程确认',
    '真实回包未验',
  ];

  return item;
}

function auditEV08() {
  const item = baseItem('EV08');
  item.coreChain = ['poolStateView', 'poolBoard.state'];
  item.verdict = 'gap';
  item.evidence = 'poolStateView 静态要求 ran/judged 布尔值；poolBoard 输出仅提供其自身 state 枚举';
  item.gaps = [
    'poolBoard 无 ran/judged 字段',
    'missing/forbidden/locked/stale/simulated/error 与 not-run/unjudged/zero-hit 非一一映射',
    '无行原因不能由 poolBoard 单独区分',
    '真实回包未验',
  ];
  return item;
}

function auditEV09() {
  const item = baseItem('EV09');
  item.coreChain = ['learningBoard', '/api/learn-status', 'poolBoard(POOL_DEFS[12])'];
  item.verdict = 'gap';
  item.evidence = `POOLS22[12]=${POOLS22[12] ?? '缺失'}；learningBoard 的学习来源为 /api/learn-status`;
  item.gaps = [
    '标题称学习池13，但 POOL13=形态前沿，存在命名冲突',
    'modelVersion/learningProfileDay 在 poolBoard/learningBoard 输出无对应字段',
    '核心链 learning 来自 /api/learn-status，与池13/14 未关联',
    '真实回包未验',
  ];
  return item;
}

function auditEV10() {
  const item = baseItem('EV10');
  item.coreChain = ['deriveCoreInputs.pools', 'poolBoard'];
  item.verdict = 'gap';
  item.evidence = '现有静态核心链和 poolBoard 输出未声明输入保留及失效隔离计数字段';
  item.gaps = [
    'inputCount/keptCount/invalidatedCount（518/55）在核心链与 poolBoard 中无来源',
    '失效隔离追踪未接',
    '真实回包未验',
  ];
  return item;
}

function auditEV12() {
  const item = baseItem('EV12');
  item.coreChain = [
    'poolBoard(POOL_DEFS[4])',
    'poolBoard(POOL_DEFS[5])',
    'poolBoard(POOL_DEFS[6])',
  ];
  item.verdict = 'gap';
  item.evidence = '仅能离线核对 poolBoard 中接力05/06/07的结构接线，未见晋级核验字段';
  item.gaps = [
    'sealedAmount/promoted/sealVerified 无来源字段与核验逻辑',
    '晋级不得由池成员推断',
    '真实回包未验',
  ];
  return item;
}

function auditGapEvent(id) {
  if (id === 'EV08') return auditEV08();
  if (id === 'EV09') return auditEV09();
  if (id === 'EV10') return auditEV10();
  if (id === 'EV12') return auditEV12();

  const item = baseItem(id);
  item.evidence = '未找到模块03的静态审计规则';
  item.gaps = ['映射规则缺失', '真实回包未验'];
  return item;
}

export function auditM03(input = {}) {
  const { poolBoardRows = null, payloadByRoute = null, role = null } =
    input && typeof input === 'object' ? input : {};
  // batch95: null 入参此前抛错;样本行天文量逐池 find 放大扫描,
  // 超上限降 null 如实 gap,不冒充已审计。
  const rows = Array.isArray(poolBoardRows) &&
    poolBoardRows.length <= 10000 && !payloadRejection(poolBoardRows)
    ? poolBoardRows : null;

  void payloadByRoute;
  void role;

  const items = M03_IDS.map((id) => {
    if (/^POOL\d{2}$/.test(id)) return auditPool(id, rows);
    if (FN_IDS.includes(id)) return auditFunction(id);
    if (id === 'C03') return auditC03();
    return auditGapEvent(id);
  });

  const summary = {
    wiredView: items.filter((item) => item.verdict === 'wired-view').length,
    gap: items.filter((item) => item.verdict === 'gap').length,
    unverifiedRealPayload: items.filter((item) =>
      item.gaps.some((gap) => gap.includes('真实回包未验')),
    ).length,
  };

  return {
    total: items.length,
    items,
    summary,
  };
}
