// batch71 线02 P1-B evidence13 严格语义校验（独立新模块，未接共享分发）。
// 对象：judgeEvidence 绑定的 13 条（17.a/27.a/28.a/31.a/31.b/32.j/FN090/
// FN115/SYS05/SYS06/STR05/EV01/FLOW02）。现行语义层实测假通过见
// docs/validation/batch71-line02-20261219.md。本模块只做离线可复算校验，
// 最高 partial（研究未重跑/动作未真实执行/哈希为自报），绝不 executed、
// 不冒充签收；不发明策略阈值。集成点：主工程在 muse-wiring-semantics
// 的 studyCheck/CUSTOM/actionCheck 中以本模块结果收紧，或 dispatch 前置。
import { payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';
import { PATTERNS6 } from './muse-wiring-batch1.mjs';

export const EVIDENCE13_IDS = Object.freeze([
  '17.a', '27.a', '28.a', '31.a', '31.b', '32.j', 'FN090', 'FN115',
  'SYS05', 'SYS06', 'STR05', 'EV01', 'FLOW02',
]);

const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const nonEmptyStr = v => typeof v === 'string' && v.trim() !== '';
const code6 = v => typeof v === 'string' && /^\d{6}$/.test(v);
const hash64 = v => typeof v === 'string' && /^[a-f0-9]{64}$/i.test(v);
const dayOk = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(v + 'T00:00:00Z')) &&
  new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const norm = v => v.trim().toLowerCase();
// 非空、元素为非空字符串、归一化后无重复的字符串数组
const strList = v => Array.isArray(v) && v.length > 0 && v.every(nonEmptyStr) &&
  new Set(v.map(norm)).size === v.length;

const R = (id, state, reason, computed = null) => ({
  id, state, level: 'partial', ok: false, reason, computed,
  acceptance: 'not-formally-accepted',
});
const partial = (id, computed) =>
  R(id, 'partial', '严格语义复核通过；研究未重跑/动作未真实执行/真源未验，不冒充结论', computed);
const rejected = (id, reason, computed = null) => R(id, 'rejected', reason, computed);
const missing = (id, fields) =>
  R(id, 'missing', `必需入参缺失：${fields.join('、')}`, { missingFields: fields });

// 研究类共同底座：分母/分子/来源/双时点/率值复算。
// 与现行 studyCheck 差异：decisionAt 不得在未来（现行放宽 +1 天）、
// firstKnownAt 须为非负 epoch、extra 逐条类型由各条校验（现行仅查存在）。
function studyBase(id, p, now) {
  const s = p.sample ?? p.evidence;
  if (!isObj(s)) return { err: missing(id, ['sample{denominator,numerator,source,firstKnownAt,decisionAt}']) };
  const need = ['denominator', 'numerator', 'source', 'firstKnownAt', 'decisionAt'];
  const miss = need.filter(k => s[k] === undefined || s[k] === null || s[k] === '');
  if (miss.length) return { err: missing(id, miss.map(k => `sample.${k}`)) };
  if (!Number.isSafeInteger(s.denominator) || s.denominator <= 0)
    return { err: rejected(id, '分母须为正整数') };
  if (!Number.isSafeInteger(s.numerator) || s.numerator < 0 || s.numerator > s.denominator)
    return { err: rejected(id, '分子须在 0–分母之间') };
  if (!nonEmptyStr(s.source) || /无证据|没有来源|无来源|unknown|none/i.test(s.source))
    return { err: rejected(id, '样本来源须为明确字符串') };
  if (!fin(s.firstKnownAt) || !fin(s.decisionAt) || s.firstKnownAt < 0)
    return { err: rejected(id, '首次可知/决策时点须为非负 epoch ms') };
  if (s.firstKnownAt > s.decisionAt)
    return { err: rejected(id, '首次可知晚于决策时点：未来函数') };
  if (s.decisionAt > now)
    return { err: rejected(id, '决策时点在未来：未来函数') };
  const ratePct = s.numerator / s.denominator * 100;
  if (fin(s.claimedRatePct) && Math.abs(s.claimedRatePct - ratePct) > 0.11)
    return { err: rejected(id, `声称率 ${s.claimedRatePct}% 与复核 ${ratePct.toFixed(2)}% 不符`, { ratePct }) };
  return { s, ratePct };
}

const STUDY13 = {
  // 冲高回落/假突破：pattern 须为非空字符串（现行 123 亦过）
  '17.a': (id, p, now) => {
    const b = studyBase(id, p, now); if (b.err) return b.err;
    if (!nonEmptyStr(b.s.pattern)) return rejected(id, 'sample.pattern 须为非空字符串（形态名）');
    return partial(id, { pattern: b.s.pattern.trim(), denominator: b.s.denominator, numerator: b.s.numerator, ratePct: b.ratePct });
  },
  // 策略×环境矩阵：regimes/strategies 须非空无重复字符串数组（现行 []/字符串亦过）；
  // 指标为「矩阵格覆盖」，分母须等于格数 regimes×strategies（口径待主工程确认，
  // 若分母实为样本数则本条须改口径后接入，不得默默放宽）。
  '27.a': (id, p, now) => {
    const b = studyBase(id, p, now); if (b.err) return b.err;
    if (!strList(b.s.regimes) || !strList(b.s.strategies))
      return rejected(id, 'sample.regimes/strategies 须为非空、无重复字符串数组');
    const cells = b.s.regimes.length * b.s.strategies.length;
    if (b.s.denominator !== cells)
      return rejected(id, `矩阵格覆盖分母 ${b.s.denominator}≠格数 ${cells}（${b.s.regimes.length}环境×${b.s.strategies.length}策略）`, { cells });
    return partial(id, { regimes: b.s.regimes.length, strategies: b.s.strategies.length, cells, coveredCells: b.s.numerator, ratePct: b.ratePct });
  },
  // 极端环境存活：regime 须非空字符串
  '28.a': (id, p, now) => {
    const b = studyBase(id, p, now); if (b.err) return b.err;
    if (!nonEmptyStr(b.s.regime)) return rejected(id, 'sample.regime 须为非空字符串（极端环境名）');
    return partial(id, { regime: b.s.regime.trim(), denominator: b.s.denominator, numerator: b.s.numerator, ratePct: b.ratePct });
  },
  // 正式/研究策略独立验证：strategies 非空无重复、类别不串项、
  // 每策略至少 1 样本（分母<策略数即有策略零样本冒充已验证）
  '31.a': (id, p, now) => study31(id, p, now, 'formal'),
  '31.b': (id, p, now) => study31(id, p, now, 'research'),
  // 六大形态可成交：patterns 须恰为 PATTERNS6 集合（现行 ['only1'] 亦过），
  // tradability 须明示可成交（true 或非空字符串；false/缺失不报可成交表现）
  '32.j': (id, p, now) => {
    const b = studyBase(id, p, now); if (b.err) return b.err;
    if (!strList(b.s.patterns) || b.s.patterns.length !== PATTERNS6.length ||
        !PATTERNS6.every(n => b.s.patterns.map(x => x.trim()).includes(n)))
      return rejected(id, `sample.patterns 须恰为六大形态集合 ${PATTERNS6.join('/')}`);
    if (!(b.s.tradability === true || nonEmptyStr(b.s.tradability)))
      return rejected(id, 'sample.tradability 须明示可成交口径（true/非空字符串）');
    return partial(id, { patterns: [...PATTERNS6], denominator: b.s.denominator, numerator: b.s.numerator, ratePct: b.ratePct });
  },
  // 共振增益：单/共振率须在 0–100、增益复算、共振率与分子/分母率一致
  // （现行 single=999/combined=-50、增益为负、率与样本脱钩均过）
  STR05: (id, p, now) => {
    const b = studyBase(id, p, now); if (b.err) return b.err;
    const { singleRatePct: sg, combinedRatePct: cb } = b.s;
    if (!fin(sg) || !fin(cb) || sg < 0 || sg > 100 || cb < 0 || cb > 100)
      return rejected(id, 'sample.singleRatePct/combinedRatePct 须为 0–100 有限数');
    if (Math.abs(cb - b.ratePct) > 0.11)
      return rejected(id, `共振率 ${cb}% 与样本复核率 ${b.ratePct.toFixed(2)}% 不符（同一样本对照脱钩）`, { ratePct: b.ratePct });
    const gainPct = cb - sg;
    if (fin(b.s.claimedGainPct) && Math.abs(b.s.claimedGainPct - gainPct) > 0.11)
      return rejected(id, `声称增益 ${b.s.claimedGainPct}% 与复核 ${gainPct.toFixed(2)}% 不符`, { gainPct });
    return partial(id, { singleRatePct: sg, combinedRatePct: cb, gainPct, denominator: b.s.denominator });
  },
};
function study31(id, p, now, kind) {
  const b = studyBase(id, p, now); if (b.err) return b.err;
  if (b.s.strategyKind !== kind)
    return rejected(id, `策略类别串项：应为 ${kind}，实际 ${b.s.strategyKind ?? '未标'}`);
  if (!strList(b.s.strategies))
    return rejected(id, 'sample.strategies 须为非空、无重复字符串数组');
  if (b.s.denominator < b.s.strategies.length)
    return rejected(id, `分母 ${b.s.denominator}<策略数 ${b.s.strategies.length}：有策略零样本，不得称全部独立验证`);
  return partial(id, { strategyKind: kind, strategies: b.s.strategies.length, denominator: b.s.denominator, numerator: b.s.numerator, ratePct: b.ratePct });
}

const CUSTOM13 = {
  // 36 规则采集评估（动作）：日期不得未来（现行 2999 亦过）；若附 evaluations
  // 须恰 36 条、ruleId 无重复。未真实 POST/回读，最高 partial。
  FN090: (id, p, now) => {
    if (p.action !== 'strategy36Observe') return rejected(id, `动作串项：本条 strategy36Observe，入参 ${p.action ?? '未标'}`);
    if (p.role !== 'edit') return rejected(id, `写动作须 edit 角色，实际 ${p.role ?? '未标'}`);
    if (!code6(p.code) || !dayOk(p.date)) return rejected(id, '须 code(六位)+合法 date');
    if (p.date > new Date(now).toISOString().slice(0, 10) &&
        Date.parse(p.date + 'T00:00:00Z') > now + 86400000)
      return rejected(id, `观察日期 ${p.date} 在未来`);
    if (p.evaluations !== undefined) {
      if (!Array.isArray(p.evaluations) || p.evaluations.length !== 36)
        return rejected(id, `evaluations 须恰 36 条，实际 ${Array.isArray(p.evaluations) ? p.evaluations.length : '非数组'}`);
      const ids = p.evaluations.map(x => x?.ruleId ?? x?.id);
      if (!ids.every(nonEmptyStr) || new Set(ids).size !== 36)
        return rejected(id, 'evaluations ruleId 须非空字符串且无重复');
    }
    return partial(id, { code: p.code, date: p.date, evaluations: p.evaluations?.length ?? null });
  },
  // 四体系对照（动作）：systems 须恰 4 个无重复非空字符串（现行 ['a','a']/
  // [{},{}] 亦过）、sampleId 须非空字符串（现行对象亦过）。
  FN115: (id, p) => {
    if (p.action !== 'ruleComparison') return rejected(id, `动作串项：本条 ruleComparison，入参 ${p.action ?? '未标'}`);
    if (p.role !== 'edit') return rejected(id, `写动作须 edit 角色，实际 ${p.role ?? '未标'}`);
    if (!strList(p.systems) || p.systems.length !== 4)
      return rejected(id, 'systems 须恰为 4 个无重复非空字符串（四体系）');
    if (!nonEmptyStr(p.sampleId)) return rejected(id, 'sampleId 须为非空字符串（同一可比样本标识）');
    return partial(id, { systems: p.systems.map(x => x.trim()), sampleId: p.sampleId.trim() });
  },
  // 参数版本绑定同输入复现：strategyVersion 须非空字符串（现行对象亦过）；
  // params/input/output 三哈希不得同值（自报同哈希冒充复现）；哈希未复算，
  // 降 partial（现行 executed 过头）。
  SYS05: (id, p) => {
    const need = ['strategyVersion', 'paramsHash', 'inputHash', 'outputHash', 'replayOutputHash'];
    const miss = need.filter(k => p[k] === undefined || p[k] === null || p[k] === '');
    if (miss.length) return missing(id, miss);
    if (!nonEmptyStr(p.strategyVersion)) return rejected(id, 'strategyVersion 须为非空字符串');
    if (![p.paramsHash, p.inputHash, p.outputHash, p.replayOutputHash].every(hash64))
      return rejected(id, 'params/input/output/replay 哈希须为 64 位十六进制');
    if (p.outputHash.toLowerCase() !== p.replayOutputHash.toLowerCase())
      return rejected(id, '同输入复现输出不一致');
    const distinct = new Set([p.paramsHash, p.inputHash, p.outputHash].map(x => x.toLowerCase()));
    if (distinct.size !== 3)
      return rejected(id, 'params/input/output 哈希同值：自报哈希冒充绑定/复现');
    return partial(id, { strategyVersion: p.strategyVersion.trim(), reproducibleClaim: true });
  },
  // 冻结信号判据：signalId 非空字符串、day 不得未来、四类判据须为非空
  // 字符串或非空对象（现行 {} / [] / true / 0 亦过且 executed）。
  SYS06: (id, p, now) => {
    const need = ['signalId', 'code', 'day', 'hitCriteria', 'excludeCriteria', 'riskCriteria', 'notifyCriteria', 'freezeHash'];
    const miss = need.filter(k => p[k] === undefined || p[k] === null || p[k] === '');
    if (miss.length) return missing(id, miss);
    if (!nonEmptyStr(p.signalId)) return rejected(id, 'signalId 须为非空字符串');
    if (!code6(p.code) || !dayOk(p.day) || !hash64(p.freezeHash))
      return rejected(id, '冻结信号代码/日/摘要参数域异常');
    if (Date.parse(p.day + 'T00:00:00Z') > now + 86400000)
      return rejected(id, `冻结日 ${p.day} 在未来`);
    const critOk = v => nonEmptyStr(v) || (isObj(v) && Object.keys(v).length > 0);
    const bad = ['hitCriteria', 'excludeCriteria', 'riskCriteria', 'notifyCriteria'].filter(k => !critOk(p[k]));
    if (bad.length) return rejected(id, `判据须为非空字符串/非空对象：${bad.join('、')}`);
    return partial(id, { signalId: p.signalId.trim(), code: p.code, day: p.day, frozenClaim: true });
  },
  // 六大形态与量化六条件分离：patterns 须恰为 PATTERNS6 集合（现行任意
  // 6 字符串 executed）、conditions 6 个无重复且与形态归一化不重叠
  // （现行 'A' vs ' a' 混同未检出）；六条件正名清单仓内无真源，不发明。
  EV01: (id, p) => {
    if (!Array.isArray(p.patterns) || !Array.isArray(p.conditions))
      return missing(id, ['patterns[]', 'conditions[]']);
    if (!strList(p.patterns) || p.patterns.length !== PATTERNS6.length ||
        !PATTERNS6.every(n => p.patterns.map(x => x.trim()).includes(n)))
      return rejected(id, `patterns 须恰为六大形态集合 ${PATTERNS6.join('/')}`);
    if (!strList(p.conditions) || p.conditions.length !== 6)
      return rejected(id, 'conditions 须为 6 个无重复非空字符串（量化六条件）');
    const patNorm = new Set(p.patterns.map(norm));
    const overlap = p.conditions.filter(x => patNorm.has(norm(x)));
    if (overlap.length) return rejected(id, `形态与条件混同：${overlap.join('、')}`);
    return partial(id, { patterns: [...PATTERNS6], conditions: 6, separated: true });
  },
  // 扫描→策略同样本全链：sampleId 非空字符串（现行 ' ' 亦过）、chain 每阶段
  // 至多一条（防同阶段双标识）、scan 须在 strategy 之前（现行顺序不查）。
  FLOW02: (id, p) => {
    if (!nonEmptyStr(p.sampleId) || !Array.isArray(p.chain))
      return missing(id, ['sampleId(非空字符串)', 'chain[]']);
    const stages = p.chain.map(x => x?.stage);
    if (!stages.every(nonEmptyStr) || new Set(stages).size !== stages.length)
      return rejected(id, 'chain 阶段须为非空字符串且无重复阶段');
    const iScan = stages.indexOf('scan'), iStrat = stages.indexOf('strategy');
    if (iScan < 0 || iStrat < 0) return rejected(id, 'chain 缺 scan/strategy 阶段');
    if (iScan > iStrat) return rejected(id, 'chain 顺序异常：strategy 在 scan 之前');
    const bad = p.chain.filter(x => x.sampleId !== p.sampleId).map(x => x.stage);
    if (bad.length) return rejected(id, `全链标识不一致阶段：${bad.join('、')}`);
    return partial(id, { sampleId: p.sampleId.trim(), stages });
  },
};

export function strictEvidence13(id, payload, { now = Date.now() } = {}) {
  if (!EVIDENCE13_IDS.includes(id))
    return R(id ?? null, 'rejected', '非 evidence13 编号，不在本模块范围');
  if (!isObj(payload)) return missing(id, ['payload(普通对象)']);
  if (payloadRejection(payload) || simulatedMarker(payload))
    return rejected(id, '入口信封拒绝：模拟/拒绝载荷不得判通过');
  if (payload.itemId !== undefined && payload.itemId !== id)
    return rejected(id, `编号串项：本条 ${id}，入参 ${payload.itemId}`);
  const fn = STUDY13[id] || CUSTOM13[id];
  try { return fn(id, payload, now); }
  catch (e) { return rejected(id, `严格校验异常：${String(e?.message || e)}`); }
}
