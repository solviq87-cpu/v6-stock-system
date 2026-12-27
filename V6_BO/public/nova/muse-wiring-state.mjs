// 状态语义单一真源（架构根因整改）：反复出现的「空/否定/拒绝报正常」
// 源于各模块自写 truthiness/meaningful 判定。统一收敛于此，禁止再各写一份。
// 装箱原语解包（第十轮红方）：new Boolean(true)/new String('rejected')
// 等装箱值不得绕过标志/状态判定。用原生 valueOf 验品牌，不调用输入
// 对象自有 valueOf/toString（恶意覆盖不执行）；普通对象原样返回。
const _apply = Reflect.apply;
// 任务D性能：同一载荷对象在 326 逐项派发中被深扫数百次，每次
// 三连 try/catch 品牌验是头号热点。装箱内槽不可变、普通对象恒
// 返回自身，故按对象身份 WeakMap 缓存结果语义精确不变（不缓存
// 载荷内容，对象被改字段不影响解包结果；WeakMap 不留引用）。
const _unboxCache = new WeakMap();
export function unboxPolicyPrimitive(v) {
  if (!v || typeof v !== 'object') return v;
  if (_unboxCache.has(v)) return _unboxCache.get(v);
  let r = v;
  try { r = _apply(Boolean.prototype.valueOf, v, []); } catch {
    try { r = _apply(Number.prototype.valueOf, v, []); } catch {
      try { r = _apply(String.prototype.valueOf, v, []); } catch { r = v; }
    }
  }
  _unboxCache.set(v, r);
  return r;
}
export function isMeaningfulValue(v, seen = new WeakSet()) {
  if (v == null) return false;
  if (typeof v === 'string') return /[\p{L}\p{N}]/u.test(v);
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v === 'boolean') return true;
  if (typeof v === 'bigint') return true;
  if (v instanceof Error) return true;
  if (Array.isArray(v)) {
    if (seen.has(v)) return false;
    seen.add(v);
    const r = v.some((x) => isMeaningfulValue(x, seen));
    seen.delete(v);
    return r;
  }
  if (typeof v === 'object') {
    if (v instanceof Date) return Number.isFinite(v.getTime());
    if (v instanceof Map || v instanceof Set) return v.size > 0;
    if (seen.has(v)) return false;
    seen.add(v);
    const r = Object.values(v).some((x) => isMeaningfulValue(x, seen));
    seen.delete(v);
    return r;
  }
  return false;
}
// ok 字段存在且非明确真值一律拒绝（0/-1/'fail'/'false'/null/{} 等）；
// 数组/对象/bigint/function 冒充真值（ok:['true']）同样拒绝，只认标量真值。
// Native JSON receipts require an own boolean. A missing or malformed flag
// cannot authorize a write or stand in for an explicit negative diagnostic.
export function receiptOk(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  try {
    const flag = Object.getOwnPropertyDescriptor(value, 'ok')?.value;
    return typeof flag === 'boolean' ? flag : null;
  } catch { return null; }
}
// Read projections may also receive an unwrapped local section without an
// ok flag. Never treat a malformed flag or a denied envelope as that section.
// This is not authority for a write or an independent result certification.
export function readableSection(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    if ('ok' in value && receiptOk(value) !== true) return false;
    for (const key of ['locked','hidden','denied','needPassword']) {
      if (key in value && Object.getOwnPropertyDescriptor(value,key)?.value !== false) return false;
    }
    return true;
  } catch { return false; }
}
export const isRejectedOk = (p) => {
  if (!p || typeof p !== 'object' || !('ok' in p)) return false;
  let ok; try { ok = unboxPolicyPrimitive(p.ok); } catch { return true; }
  return !(ok === true || ok === 1 ||
    (typeof ok === 'string' &&
      ['true', '1', 'yes', 'ok', 'success', 'succeeded']
        .includes(normalizeConfusableText(ok).trim().toLowerCase())));
};
// 判断依据的否定语：出现即不算依据
export const isNegativeBasisText = (t) =>
  /未判定|待判定|待观察|尚待观察|仍需观察|初步证据|初步判定|无证据|没有证据|没有依据|无依据|依据不足|证据不足|证据不充分|缺乏证据|缺乏依据|待确认|未确认|无法核实|无法验证|尚待确认|证据缺失|依据缺失|缺失|未知|暂无|暂缺|待核实|待验证|未验证|未通过|不成立|已失效|无信号|未满足|无数据|没有数据|无法判断|无法确认|不确定|依据不充分|证据尚不充分|样本不足|数据不足|尚无结论|结论待定|未核实|尚未核实|未经验证|没有通过|依据薄弱|证据欠缺|依据欠缺|尚未证实|未证实|有待观察|无法得出结论|不能确认|缺少依据|缺少证据|依据未明|证据未明|暂不能判断|不能判断|结论不明确|结论未明|尚不能确认|inconclusive|not enough evidence|awaiting verification|awaiting confirmation|not yet verified|yet to be verified|tentative|preliminary|provisional|tbd|insufficient[-\s]evidence|insufficient[-\s]data|no[-\s]evidence|no[-\s]conclusive[-\s]evidence|evidence[-\s]is[-\s]weak|weak[-\s]evidence|insufficient[-\s]basis|no[-\s]basis|unconfirmed|pending[-\s]confirmation|no data|not verified|pending|unverified|missing|unknown|none|null|undefined|n\/a|^\s*(无|-{1,2})\s*$/i
    .test(normalizeConfusableText(t));
// 严格日期：YYYY-MM-DD，可带 T/空格 HH:MM[:SS]，拒绝垃圾后缀与非法日历日
export function isStrictDateString(v) {
  const s = String(v ?? '');
  const m = s.match(/^(\d{4})-\d{2}-\d{2}(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|([+-])(\d{2}):?(\d{2}))?)?$/);
  if (!m || m[1] === '0000') return false;
  if (m[2] !== undefined && (+m[2] > 23 || +m[3] > 59 ||
      (m[4] !== undefined && +m[4] > 59))) return false;
  if (m[5] !== undefined && (+m[6] > 14 || +m[7] > 59 ||
      (+m[6] === 14 && +m[7] !== 0))) return false;
  // batch24a H1：月份13/日00 等非法日历日 Date 为 Invalid，
  // toISOString 抛 RangeError 使信封校验崩溃——先验 NaN 再比较。
  const d = new Date(s.slice(0, 10) + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) &&
    d.toISOString().slice(0, 10) === s.slice(0, 10);
}

// 拒绝语义单一真源：后端用 ok/error/locked/stale/status/success/denied/
// httpStatus/errno/ret 任一表达拒绝/锁定/过期，前端都不得报正常。
// 架构收敛：键名与值统一归一（大小写/全角/零宽/同形字），递归全部嵌套
// 对象/数组（不再只认白名单嵌套键），getter 抛错降级为 error 不崩溃。
// 契约：数组元素是业务行，行内 status/state/code 是行字段不算信封拒绝，
// 但行内 ok/success/error/locked 等强信封标志仍判拒绝。
const HOMO = { 'а':'a','е':'e','о':'o','р':'p','с':'c','у':'y','х':'x','і':'i','ј':'j','ѕ':'s','һ':'h','к':'k','м':'m','н':'h','т':'t','в':'b','ο':'o','α':'a','е':'e','τ':'t','κ':'k','ν':'v','ρ':'p','χ':'x','ω':'w','ι':'i','ѕ':'s','ԁ':'d','ɡ':'g','ⅼ':'l' };
// Unicode 归一单一真源：NFKC（𝐨𝐤/ⓞⓚ/全角→ok）+ 去重音（ók/töken/pässword/
// fàiled→ok/token/password/failed）+ 零宽剥离 + 同形字表。信封键/值、
// 敏感键、脱敏文本同口径共用，禁止各模块自写一份。
// 任务D性能：键名/状态值在逐项派发中重复归一数万次。纯函数
// 有界缓存：仅短键形字符串（≤64 字、字母数字与 _-./ 空格，
// 覆盖键名/状态/代码/日期），长文本与凭据形态不入缓存防留存；
// 满 4096 条整表清空（批内命中率不受影响）。
const _normCache = new Map();
const _NORM_CACHEABLE = /^[\p{L}\p{N}_\-./ ]{1,64}$/u;
export const normalizeConfusableText = (v) => {
  const s = String(v);
  const cacheable = _NORM_CACHEABLE.test(s);
  if (cacheable && _normCache.has(s)) return _normCache.get(s);
  const r = s
    .normalize('NFKC')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\ufe00-\ufe0f\u00ad\u180e]/g, '')
    .replace(/[ａ-ｚＡ-Ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .split('').map((c) => HOMO[c] || HOMO[c.toLowerCase()] || c).join('');
  if (cacheable) {
    if (_normCache.size >= 4096) _normCache.clear();
    _normCache.set(s, r);
  }
  return r;
};
export const normalizeEnvelopeKey = (k) => normalizeConfusableText(k).trim().toLowerCase().replace(/[^a-z0-9]/g, '');
// 负向标志真值单一真源：标志存在且非明确否定值即视为成立（locked:2/-1/'blocked!' 不漏）；
// 明确否定词表按标志语义给出（unlocked/fresh/allowed/passed 等不误伤）。
const FLAG_FALSEY = new Set(['false','0','no','n','off','none','null','undefined','','ok','success','succeeded','passed','pass','allowed','granted','unlocked','notlocked','fresh','notstale','notexpired','unblocked','notblocked','notdenied','notfailed','real','production','prod','actual','正常','未锁定','未过期','已通过','成功','真实','实盘','正式']);
export function isTruthyFlag(v) {
  v = unboxPolicyPrimitive(v);
  if (v == null || Object.is(v, false) || v === 0) return false;
  if (typeof v === 'number') return Number.isFinite(v) && v !== 0;
  if (typeof v === 'string') {
    const t = normalizeConfusableText(v).trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g, '');
    return t !== '' && !FLAG_FALSEY.has(t);
  }
  if (typeof v === 'boolean') return v;
  if (typeof v === 'bigint') return v !== 0n; // locked:1n/revoked:1n 非布尔真值不漏
  if (typeof v === 'function' || typeof v === 'symbol') return true; // denied:()=>true 存在即成立
  if (Array.isArray(v)) return v.some((x) => isTruthyFlag(x));
  if (typeof v === 'object') return isMeaningfulValue(v);
  return false;
}
export function isExplicitFalseFlag(v) {
  v = unboxPolicyPrimitive(v);
  if (Object.is(v, false) || v === 0) return true;
  if (typeof v === 'number') return Number.isFinite(v) && v === 0;
  if (Array.isArray(v)) return v.length > 0 && v.every((x) => isExplicitFalseFlag(x));
  if (typeof v === 'string') {
    const raw = normalizeConfusableText(v).trim().toLowerCase();
    if (/^-?0+(\.0+)?$/.test(raw)) return true;
    const t = raw.replace(/[^a-z0-9\u4e00-\u9fff]/g, '');
    return ['false','0','no','n','off','none','notapplied','unchanged','notchanged',
      'disabled','inactive','invalid','unverified','unauthorized','unauthorised',
      'unauthenticated','offline','unhealthy','stale','expired','denied','forbidden',
      'blocked','rejected','revoked','notready','unavailable','notavailable',
      'disallowed','notallowed','failed','failure','error','locked','frozen',
      'suspended','deleted','deactivated','banned','incomplete','partial',
      '未生效','未应用','尚未生效','尚未应用','未改变','无变化','没有生效',
      '已禁用','禁用','已停用','失效','已失效','过期','已过期','离线','未验证',
      '未授权','不可用','未就绪','已锁定','已冻结','异常','失败'].includes(t);
  }
  return false;
}
const normText = (v) => normalizeConfusableText(v).trim().toLowerCase();
const normKey = (k) => normText(k).replace(/[^a-z0-9]/g, '');
// 模拟标记单一真源：任意嵌套层 simulated/dryRun/mock/provenance=simulated
// 都不得作真实数据/真实回读。深度超限 fail-closed 视为模拟不可见。
// provenance/source 值判定：字符串 token（demo/test/fake/synthetic/sample-data）
// 与嵌套形态（{kind:simulated}/['simulated']）同口径；深扫字符串值。
const SIM_TOKENS = new Set(['simulated','simulation','mock','demo','test','fake',
  'synthetic','fixture','sample','sampledata','dryrun','sim','sandbox','staging-demo','模拟','演示','测试数据','样本数据',
  // batch21 A-H8 词干：dummy/placeholder/example/seeded/stub/dev/local 等
  'dummy','placeholder','example','seeded','stub','stubbed',
  'playground','pretend','fictional','fabricated',
  // 第九轮 H3：paper-trading/virtual/backtest/replay 类值（joined 形态同口径）
  'papertrading','papertrade','virtualtrading','virtualaccount','backtest',
  'backtesting','replay','simtrading','simulatedtrading','sandboxaccount']);
// batch22 H2：强来源键值生成/虚构/估算/未知/缓存/历史不作真实来源；
// kind:'estimated' 是值种类（估算口径另行降级）不在此误杀为模拟。
const SIM_STRONG_ONLY_TOKENS = new Set(['generated','invented','fictitious',
  'hypothetical','illustrative','modeled','modelled','estimated',
  'interpolated','projected','unknown','cached','historical','approx',
  'approximate','aigenerated',
  // batch23 M1：外推/合成/预测/投影/种子/AI 来源不作真实来源（仅强来源键）
  'extrapolated','extrapolation','synthesized','synthesised','synthetic',
  'forecast','forecasted','predicted','prediction','projection','seed','ai',
  // batch25a：缓存/归档/快照/人工/派生/LLM/影子/延迟来源不作真实来源
  'cache','archived','archive','snapshot','manual','derived','llm','gpt',
  'shadow','preview','delayed','offline','imported','backfilled',
  // batch26a：estimate/generator 来源不作真实来源（vendor-estimate 同口径）
  'estimate','generator']);
// 裸 paper/virtual 仅强来源键（sourceType/dataNature/accountType 等）判模拟；
// kind:'paper' 是双账账本种类（模拟盘账 vs 申报账）业务字段，不误杀。
const SIM_BARE_TOKENS = new Set(['paper', 'virtual', '虚拟']);
function provenanceSimulated(v, depth = 0, bare = false) {
  v = unboxPolicyPrimitive(v);
  if (depth > 6) return true;
  if (typeof v === 'string') {
    const t = normText(v);
    if (/simulat|mock|模拟|演示|fixture|仿真|纸面|回测|重演|回放|虚拟盘|虚拟交易|虚拟账户|虚拟持仓/.test(t)) return true;
    if (bare && /缓存|历史|预测|估算|推算|合成|快照|归档|延迟|离线|人工录入|影子/.test(t)) return true;
    // paper-trading-account 等复合值：kind 弱来源键亦判（裸 paper 除外）
    const joined = t.replace(/[^a-z0-9]/g, '');
    if (/^(paper|virtual)(trading|trade|account|mode|data|portfolio)/.test(joined) ||
        /^(sandbox|mock|demo|fake|dummy|placeholder|example|seeded|stub)(data|account|mode|trading)?$/.test(joined))
      return true;
    return t.split(/[^a-z0-9\u4e00-\u9fff]+/).filter(Boolean)
      .some((tok) => SIM_TOKENS.has(tok) ||
        (bare && (SIM_BARE_TOKENS.has(tok) || SIM_STRONG_ONLY_TOKENS.has(tok)))) ||
      SIM_TOKENS.has(t.replace(/[^a-z0-9]/g, '')) ||
      (bare && SIM_STRONG_ONLY_TOKENS.has(t.replace(/[^a-z0-9]/g, '')));
  }
  if (Array.isArray(v)) return v.some((x) => provenanceSimulated(x, depth + 1, bare));
  // batch23 M1：provenance 为 Set/Map 容器同口径（Set(['simulated']) 不绕过）
  if (v instanceof Set)
    return [...v].some((x) => provenanceSimulated(x, depth + 1, bare));
  if (v instanceof Map)
    return [...v.entries()].some(([k, x]) =>
      provenanceSimulated(k, depth + 1, bare) ||
      provenanceSimulated(x, depth + 1, bare));
  if (v && typeof v === 'object')
    return Object.values(v).some((x) => provenanceSimulated(x, depth + 1, bare));
  return false;
}
const SIM_BOOL_KEYS = new Set(['simulated','issimulated','simulation','issimulation','simulationmode',
  'simulateddata','issimulateddata','dryrun','isdryrun','dryrunmode',
  'mock','ismock','mockmode','mockdata','noop','isnoop',
  'demo','isdemo','demomode','fake','isfake','fakemode','synthetic',
  'issynthetic','syntheticdata','testdata','istestdata','testmode',
  // 第九轮 H3 布尔键盲区
  'ispaper','papertrading','papermode','virtual','isvirtual','virtualmode',
  'sandboxmode','issandbox','istest','testing','istesting','simmode',
  'isbacktest','backtestmode','isreplay','replaymode','issandboxmode',
  'ispaperaccount','paperaccount','isvirtualaccount','virtualaccount',
  'simulatedaccount','issimulatedaccount','testaccount','istestaccount',
  // batch21 A-H8 布尔键词干
  'isdemodata','demodata','sandbox','issandboxdata','sandboxdata','mocked',
  'ismocked','dummy','isdummy','dummydata','placeholder','isplaceholder',
  'placeholderdata','example','isexample','exampledata','seeded','isseeded',
  'seededdata','stub','isstub','stubbed','stubdata','fakedata','isfakedata',
  'syntheticdata','issyntheticdata','sampledata','issampledata','isdemoaccount',
  'demoaccount','mockaccount','ismockaccount','fakeaccount','isfakeaccount',
  // batch24a M2：裸 test 布尔标志同口径（test:true 不得作真实回包；
  // paper 裸标志是模拟盘开关业务字段不入表，paperTrading 口径保留）
  'test','devmode','shadowmode','previewmode','qamode','stagingmode',
  'uatmode','localmode','offlinemode','canarymode']);
const SIM_STRONG_PROVENANCE_KEYS = new Set(['provenance','source','origin',
  'dataprovenance','datasource','sourcetype','datasourcetype','sourcekind',
  'originkind','originnature','origintype','datanature','provenancetype',
  'dataorigin','datakind','accounttype','accountkind','trademode',
  'tradingmode','executionmode','mode','channel','venue','dataset',
  'datasourcekind','sourcenature','provenancekind',
  'environment','env','datamode',
  // batch22 H2 强来源键扩：feed/sourceSystem/provider/vendor 等同口径
  'feedtype','feed','sourcesystem','provider','vendor','recordsource',
  'quotesource','dataorigintype','originator','publisher','supplier']);
const SIM_WEAK_PROVENANCE_KEYS = new Set(['kind']);
const SIM_ENV_VALUES = new Set(['dev','local','development','localhost',
  'staging','test','testing','sandbox','demo','mock','simulated','开发','本地','测试','演示',
  'uat','qa','preprod','preview','beta','alpha','shadow','canary','gray','grey','pre','sit']);
const envSimulated = (nk, v) => ['environment','env','runtimeenv','runtimeenvironment','deployenv','deploymentenv','mode','channel','dataset'].includes(nk) &&
  typeof (v = unboxPolicyPrimitive(v)) === 'string' && normText(v).split(/[^a-z0-9\u4e00-\u9fff]+/)
    .some((t) => SIM_ENV_VALUES.has(t));
// batch22 H2 布尔键词干归一：去 is/has 前缀与 flag/mode/enabled/data/
// account/trading 后缀后核心词判定（mockFlag/sim/isSim/demoFlag/
// dryRunFlag/mockModeEnabled/fixtureData/seedData 同口径）。
const SIM_BOOL_CORES = new Set(['sim','simulated','simulation','mock','demo',
  'dryrun','sandbox','fixture','seed','seeded','stub','dummy','placeholder',
  'fake','faked','fabricated','fictional','pretend','synthetic',
  'papertrading','virtual','testdata','backtest','replay','mocking','simulating',
  // batch26a：generatorMode/generatedData/isGenerated 布尔同口径
  'generator','generated']);
function isSimBoolKey(nk) {
  if (SIM_BOOL_KEYS.has(nk)) return true;
  let core = nk.replace(/^(is|has|use|using|enable|with|force|allow)/, '');
  for (let i = 0; i < 4; i++) {
    if (SIM_BOOL_CORES.has(core) || SIM_BOOL_CORES.has(core.replace(/ed$/, '')))
      return true;
    const next = core.replace(/(flag|mode|enabled|data|account|trading)$/, '');
    if (next === core) break;
    core = next;
  }
  return SIM_BOOL_CORES.has(core) || SIM_BOOL_CORES.has(core.replace(/ed$/, ''));
}
// batch23 M1：模拟布尔键值域——simulated:'enabled'/mock:'available'/
// dryRun:'live' 等非明确否定值即成立（isTruthyFlag 的 enabled/available/
// live 是为负标志设的 falsey，不能套到模拟键上）；明确否定
// （false/off/disabled/real/production/真实/实盘等）不判模拟。
const SIM_VALUE_NEGATIVE = new Set(['false','0','no','n','off','none','null',
  'undefined','','disabled','inactive','notsimulated','notmock','real',
  'actual','production','prod','正式','真实','实盘','未模拟','非模拟','否']);
export function isSimulatedFlagValue(v) {
  v = unboxPolicyPrimitive(v);
  if (v == null || Object.is(v, false) || v === 0) return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) && v !== 0;
  if (typeof v === 'bigint') return v !== 0n;
  if (typeof v === 'string') {
    const t = normalizeConfusableText(v).trim().toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff]/g, '');
    return !SIM_VALUE_NEGATIVE.has(t);
  }
  if (Array.isArray(v)) return v.some((x) => isSimulatedFlagValue(x));
  if (typeof v === 'object') return isMeaningfulValue(v);
  return false;
}
// batch24a H3 访问器属性真源：getter 校验时/消费时翻转（TOCTOU）
 // 使 ok/error/simulated 判定不可信。JSON 载荷只有数据属性；
 // 任意层出现 accessor 即 fail-closed（模拟判定 true/拒绝 error）。
export function hasAccessorProperty(p, depth = 0, seen = new WeakSet()) {
  if (!p || typeof p !== 'object' || depth > 12 || seen.has(p)) return depth > 12;
  if (Array.isArray(p) && p.length > 200000) return true; // batch27a 超大数组 fail-closed
  if (p instanceof Date || ArrayBuffer.isView(p)) return false;
  if (p instanceof Map || p instanceof Set) {
    if (seen.has(p)) return false;
    seen.add(p);
    try {
      const items = p instanceof Map ? [...p.entries()].flat() : [...p];
      return items.some((x) => x && typeof x === 'object' &&
        hasAccessorProperty(x, depth + 1, seen));
    } catch { return true; } finally { seen.delete(p); }
  }
  seen.add(p);
  try {
    let node = p;
    while (node && node !== Object.prototype) {
      for (const k of [...Object.getOwnPropertyNames(node),
          ...Object.getOwnPropertySymbols(node)]) {
        const d = Object.getOwnPropertyDescriptor(node, k);
        if (d && (d.get || d.set)) return true;
      }
      node = Object.getPrototypeOf(node);
    }
    for (const v of Object.values(p))
      if (v && typeof v === 'object' && hasAccessorProperty(v, depth + 1, seen))
        return true;
    return false;
  } catch { return true; } finally { seen.delete(p); }
}
// batch28a：显式非真实标志（isReal/real/isProduction/actual/genuine/
// authentic 明确 false）与 simulated:true 同口径，不作真实数据。
const SIM_REAL_KEYS = new Set(['isreal','real','isactual','actual',
  'isgenuine','genuine','isauthentic','authentic','isproduction','production']);
// batch70：服务端幂等重放标记 replayed:true 是真实终态回放（同键同载荷
// 不重执行），不是模拟/回放数据，不命中模拟标记；仅精确键 replayed
// 豁免，isReplay/replayMode/replay 等模拟口径仍拒。replayed 的字符串值
// 若自述 simulated/replay 等模拟来源仍判模拟，不借豁免夹带。
function simBoolHit(nk, v) {
  if (nk === 'replayed')
    return typeof v === 'string' && provenanceSimulated(v, 0, false);
  return isSimBoolKey(nk) && isSimulatedFlagValue(v);
}
// Scope producer labels to their own reader. Generic/live consumers stay strict.
function readOnlySchemaChild(scope, p, k, v) {
  if (scope === 'workbench' && k === 'result' && p.ok === true &&
      v.researchOnly === true && v.canTrade === false && v.canNotify === false &&
      v.accountMutated === false && v.productionWeightsChanged === false &&
      Array.isArray(v.templates) && Array.isArray(v.removed)) return 'template-list';
  if (scope === 'template-list' && k === 'taskSchemaReceipt' &&
      v.schemaVersion === 1 && v.kind === 'i03-research-task-schema-readout' &&
      v.diagnosticOnly === true && v.canTrade === false && v.canNotify === false &&
      v.status === 'unknown' && v.reason === 'read-only-get-no-task-input') return 'schema-readout';
  if (scope === 'schema-readout' && k === 'enums') return 'schema-enums';
  return null;
}
export function observationSimulated(route, payload) {
  const scope = route === '/api/kline' ? 'chart' : route === '/api/state' ? 'market'
    : route === '/api/analyze' ? 'analysis' : null;
  const reader = route === '/api/research/evidence-workbench' ? 'workbench' : scope;
  if (simulatedMarker(payload, 0, new WeakSet(), reader)) return true;
  if (!payload || typeof payload !== 'object') return false;
  // An explicit replay flag in the producer or its rows vetoes observation,
  // even when a different field on the envelope names a real vendor.
  const rows = scope === 'chart' ? payload.rows : scope === 'market' ? payload.dashboard?.indices : null;
  const flagged = item => item && typeof item === 'object' &&
    ['status','state','priceType','quoteMode','quoteSource','dataMode','provenance'].some(key =>
      provenanceSimulated(item[key], 0, false));
  return !!(flagged(payload) || (scope && flagged(scope === 'chart' ? payload.dataQuality : payload.dashboard))
    || (Array.isArray(rows) && rows.some(flagged)));
}
// analysis.js emits level reasons seven containers below the root. Only the
// native reason enum is a technical label. Keep the depth guard on all sources.
function closeLevelChild(scope, p, k, v) {
  if ((scope === 'chart' || scope === 'analysis') && k === 'currentQuote' &&
      p.ok === true && p.historicalOnly === true && p.canTrade === false && p.canNotify === false &&
      typeof p.closeSnapshotId === 'string' && /^[a-f0-9]{24}$/.test(p.closeSnapshotId) &&
      typeof p.code === 'string' && /^\d{6}$/.test(p.code) && p.code === v.code &&
      typeof p.asOf === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.asOf) && p.asOf === v.tradeDate &&
      v.verifiedLive === false && v.canTrade === false && v.canNotify === false &&
      v.source === 'tencent' && v.quoteSource === 'tencent') return 'close-quote';
  if (scope === 'close-quote' && k === 'closeReview' && p.code === v.code &&
      p.tradeDate === v.tradeDate && Number.isSafeInteger(p.quoteAt) && p.quoteAt === v.quoteAt &&
      typeof p.quoteRecordId === 'string' && /^[a-f0-9]{64}$/.test(p.quoteRecordId) &&
      p.quoteRecordId === v.quoteRecordId && v.retrospective === true &&
      v.canTrade === false && v.canNotify === false) return 'close-review';
  if (scope === 'close-review' && k === 'levels' && v.period === 'day' &&
      v.priceBasis === 'qfq' && typeof v.throughDay === 'string' && v.throughDay < p.tradeDate) return 'levels';
  if (scope === 'levels' && (k === 'supports' || k === 'resistances') && Array.isArray(v)) return 'level-list';
  if (scope === 'level' && k === 'reasons' && Array.isArray(v)) return 'reason-list';
  return null;
}
const levelKinds = new Set(['ma','platform-high','platform-low','swing-high','swing-low','range-high','range-low']);

export function simulatedMarker(p, depth = 0, seen = new WeakSet(), scope = null) {
  if (depth === 0 && p && typeof p === 'object' && hasAccessorProperty(p))
    return true;
  if (!p || typeof p !== 'object') return false;
  if (depth > 12) return true;
  if (seen.has(p)) return false;
  seen.add(p);
  try {
    if (Array.isArray(p)) {
      // batch27a：超大/稀疏数组 fail-closed 不逐项扫（DoS）；数组命名
      // 属性（items.simulated=true）与元素同口径，不因容器形态绕过。
      if (p.length > 200000) return true;
      for (const k of Object.keys(p)) {
        if (/^(0|[1-9]\d*)$/.test(k)) continue;
        const nk = normKey(k); let v; try { v = p[k]; } catch { return true; }
        if (simBoolHit(nk, v)) return true;
        if (SIM_REAL_KEYS.has(nk) && isExplicitFalseFlag(v)) return true;
        if (SIM_STRONG_PROVENANCE_KEYS.has(nk) && provenanceSimulated(v, depth, true)) return true;
        if (v && typeof v === 'object' && simulatedMarker(v, depth + 1, seen)) return true;
      }
      const elementScope = scope === 'level-list' ? 'level' : scope === 'reason-list' ? 'level-reason' : null;
      return p.some((x) => simulatedMarker(x, depth + 1, seen, elementScope));
    }
    // Map/Set 载荷同口径（中风险）：键位模拟标志/值内模拟不因容器形态绕过
    if (p instanceof Map) {
      for (const [k, v] of p) {
        const nk = typeof k === 'string' ? normKey(k) : '';
        if (simBoolHit(nk, v)) return true;
        if (SIM_REAL_KEYS.has(nk) && isExplicitFalseFlag(v)) return true;
        if (envSimulated(nk, v)) return true;
        if (SIM_STRONG_PROVENANCE_KEYS.has(nk) && provenanceSimulated(v, depth, true)) return true;
        if (SIM_WEAK_PROVENANCE_KEYS.has(nk) && provenanceSimulated(v, depth, false)) return true;
        if (k && typeof k === 'object' && simulatedMarker(k, depth + 1, seen)) return true;
        if (v && typeof v === 'object' && simulatedMarker(v, depth + 1, seen)) return true;
      }
      return false;
    }
    if (p instanceof Set)
      return [...p].some((x) => x && typeof x === 'object' &&
        simulatedMarker(x, depth + 1, seen));
    // 非枚举 own 键 + symbol 描述键 + 原型链继承键与 payloadRejection 同口径直探
    const probeKeys = []; const probeSeen = new Set(); const symSeen = new Set();
    try {
      let node = p;
      while (node && node !== Object.prototype) {
        for (const k of Object.getOwnPropertyNames(node))
          if (!probeSeen.has(k)) { probeSeen.add(k); probeKeys.push(k); }
        for (const sym of Object.getOwnPropertySymbols(node)) {
          const d = sym.description ?? '';
          if (d && !symSeen.has(d)) { symSeen.add(d); probeKeys.push(sym); }
        }
        node = Object.getPrototypeOf(node);
      }
    } catch { return true; }
    for (const k of probeKeys) {
      let v; try { v = p[k]; } catch { return true; }
      const nk = normKey(typeof k === 'symbol' ? (k.description ?? '') : k);
      // This is the list of permitted input modes, never a selected task mode.
      if (scope === 'schema-enums' && k === 'mode' && Array.isArray(v) &&
          v.length === 2 && Object.getOwnPropertyDescriptor(v,'0')?.value === 'replay' &&
          Object.getOwnPropertyDescriptor(v,'1')?.value === 'shadow' &&
          Object.getPrototypeOf(v) === Array.prototype && Reflect.ownKeys(v).length === 3) continue;
      if (scope === 'level-reason' && depth === 7 && k === 'kind' && levelKinds.has(v)) continue;
      if (scope === 'quality' && k === 'mode' && v === 'historical-bars'
          && p.frequency === '1d' && p.verifiedLive === false
          && p.canTrade === false && p.canNotify === false) continue;
      if (k === 'source' && p.verifiedLive === false &&
          ((scope === 'dashboard' && v === '现有行情快照 · 未完成供应商认证') ||
           (scope === 'risk' && v === '现有后端快照，未认证' && p.canTrade === false))) continue;
      if (simBoolHit(nk, v)) return true;
      if (SIM_REAL_KEYS.has(nk) && isExplicitFalseFlag(v)) return true;
      if (envSimulated(nk, v)) return true;
      if (SIM_STRONG_PROVENANCE_KEYS.has(nk) && provenanceSimulated(v, depth, true)) return true;
      if (SIM_WEAK_PROVENANCE_KEYS.has(nk) && provenanceSimulated(v, depth, false)) return true;
      const child = scope === 'chart' && k === 'dataQuality' ? 'quality'
        : scope === 'market' && k === 'dashboard' ? 'dashboard'
        : scope === 'dashboard' && k === 'riskEvidence' ? 'risk' : null;
      if (v && typeof v === 'object' && simulatedMarker(v, depth + 1, seen, child || closeLevelChild(scope, p, k, v) || readOnlySchemaChild(scope, p, k, v))) return true;
    }
    return false;
  } finally { seen.delete(p); }
}
// Only the versioned native close-review contract uses ok as a rule
// result. The enclosing API, aliases and every other rejection stay guarded.
const nativeItems = Symbol('native-fourteen-items');
// The retained provider batch may arrive after both quote and history.
// Bind that later clock to the exact security and original quote receipt.
export function fourteenAvailableAt(r){
  // A resolved turnover disagreement is known only after the third
 // provider's receipt, even if no board archive was attached.
 const w=r.turnoverCheck;
 if(w!=null&&!validTurnoverCheck(w,r.code,r.tradeDate,r.evaluatedAt))return NaN;
 const b=r.board, base=Math.max(r.receivedAt,r.historyReceivedAt,w?.receivedAt??0);
  if(b?.scope!=='paired-close-sealed')return base;
  if(!/^[a-f0-9]{64}$/.test(b.boardVersion)||b.source!=='eastmoney'||b.tradeDate!==r.tradeDate||b.code!==r.code||b.price!==r.price||
     b.quoteRecordId!==r.quoteRecordId||b.unit!=='CNY'||b.retrospective!==true||
     b.canTrade!==false||b.canNotify!==false||b.canTrain!==false||
     !Number.isSafeInteger(b.limitUpCount)||b.limitUpCount<1||
     b.breakCount!==null&&(!Number.isSafeInteger(b.breakCount)||b.breakCount<0)||
     b.sealAmount!==null&&(!Number.isFinite(b.sealAmount)||b.sealAmount<0)||
     b.amount!==null&&(!Number.isFinite(b.amount)||b.amount<=0)||
     !Number.isSafeInteger(b.receivedAt)||b.receivedAt<Date.parse(r.tradeDate+'T15:00:00+08:00')||
     b.receivedAt>r.evaluatedAt||payloadRejection(b)||simulatedMarker(b))return NaN;
  return Math.max(base,b.receivedAt);
}
export function nativeFourteenReview(r) {
  return r?.comparisonVersion === 1 && r.evaluatorVersion === 'v6-fourteen-native-2' &&
    r.status === 'available' && r.retrospective === true && r.canTrade === false &&
    r.canNotify === false && r.canTrain === false && /^\d{6}$/.test(r.code) &&
    typeof r.quoteRecordId === 'string' && /^[a-f0-9]{64}$/.test(r.quoteRecordId) &&
    Array.isArray(r.items) && r.items.length === 14 &&
    r.items.every((x,i) => x?.i === i+1 && typeof x.ok === 'boolean' &&
      Array.isArray(x.branches) && (x.unknown === true ? !x.ok && !x.branches.length : x.branches.length > 0));
}
export function payloadRejection(p, depth = 0, seen = new WeakSet(), inRow = false, parentKey = '') {
  if (depth === 0 && p && typeof p === 'object' && hasAccessorProperty(p))
    return 'error';
  // batch25a：Map/Set 载荷同口径（Map{ok:false}/Set{denied:true} 不绕过）
  if (p instanceof Map) {
    if (depth > 12) return 'error';
    const obj = {};
    for (const [k, v] of p) {
      if (typeof k !== 'string' && typeof k !== 'symbol') {
        const r = (v && typeof v === 'object')
          ? payloadRejection(v, depth + 1, seen, false, parentKey) : null;
        if (r) return r;
        continue;
      }
      obj[k] = v;
    }
    return payloadRejection(obj, depth + 1, seen, inRow, parentKey);
  }
  if (p instanceof Set) {
    if (depth > 12) return 'error';
    for (const el of p) {
      const r = (el && typeof el === 'object')
        ? payloadRejection(el, depth + 1, seen, true, parentKey) : null;
      if (r) return r;
    }
    return null;
  }
  if (Array.isArray(p)) {
    if (seen.has(p)) return null;
    if (depth > 12) return 'error'; // 深嵌拒绝不可见：fail-closed，不再返回 null 放行
    if (p.length > 200000) return 'error'; // batch27a 超大/稀疏数组不逐项扫（DoS）
    seen.add(p);
    try {
      // batch27a：数组命名属性（items.ok=false/items.denied=true）是
      // 信封层标志，与对象形同口径，不因挂在数组上绕过。
      const named = {};
      for (const k of Object.keys(p))
        if (!/^(0|[1-9]\d*)$/.test(k)) named[k] = p[k];
      if (Object.keys(named).length) {
        const r = payloadRejection(named, depth + 1, seen, false, parentKey);
        if (r) return r;
      }
      for (const x of p) { const r = payloadRejection(x, depth + 1, seen, true, parentKey); if (r) return r; }
      return null;
    } finally { seen.delete(p); }
  }
  if (!p || typeof p !== 'object') return null;
  if (seen.has(p)) return null;
  if (depth > 12) return 'error';
  seen.add(p);
  try {
    // 归一键视图：OK/Status/全角/零宽键名与小写等价；getter 抛错即拒绝
    const view = Object.create(null);
    let keys = [];
    try { keys = Object.keys(p); } catch { return 'error'; }
    // 非枚举 own 键 + 原型链继承键 + symbol 描述键同口径直探：
    // httpStatus/code/data 不可枚举、inherited lockedFlag、Symbol('ok') 不漏。
    const probeKeys = [...keys];
    const probeSeen = new Set(keys); const symSeen = new Set();
    try {
      let node = p;
      while (node && node !== Object.prototype) {
        for (const k of Object.getOwnPropertyNames(node))
          if (!probeSeen.has(k)) { probeSeen.add(k); probeKeys.push(k); }
        for (const sym of Object.getOwnPropertySymbols(node)) {
          const d = sym.description ?? '';
          if (d && !symSeen.has(d)) { symSeen.add(d); probeKeys.push(sym); }
        }
        node = Object.getPrototypeOf(node);
      }
    } catch { return 'error'; }
    for (const k of probeKeys) {
      let v; try { v = p[k]; } catch { return 'error'; }
      const nk = normKey(typeof k === 'symbol' ? (k.description ?? '') : k);
      if (nk && nk in view) {
        let same = false;
        try { same = JSON.stringify(view[nk]) === JSON.stringify(v); } catch { same = view[nk] === v; }
        if (!same) return 'rejected'; // 归一化重复键值矛盾（ok:true+OK:false 任一顺序）信封不可信
      } else if (nk) view[nk] = unboxPolicyPrimitive(v);
    }
    // 信封键直读兜底（getter 定义在更深原型/代理等）：抛错即 error
    for (const k of ['ok','error','locked','stale','status','state','result','success',
      'allowed','denied','expired','failed','httpStatus','statusCode','code','data',
      'ret','errno','errcode','errorcode','freshness','lockedFlag']) {
      const nk = normKey(k);
      if (nk in view) continue;
      let v; try { v = p[k]; } catch { return 'error'; }
      if (v !== undefined) view[nk] = unboxPolicyPrimitive(v);
    }
    const norm = normText;
    const truthy = (v) => isTruthyFlag(v);
    if (truthy(view.locked) || truthy(view.islocked) || truthy(view.accountlocked)) return 'locked';
    const staleFlag = (v) => {
      // expired:'2999-01-01' 是到期日不是标志：未来日期不 stale，过去日期 stale
      if (typeof v === 'string' && isStrictDateString(v.trim()))
        return Date.parse(v.trim()) <= Date.now();
      return truthy(v);
    };
    if (staleFlag(view.stale) || staleFlag(view.isstale) ||
        staleFlag(view.expired) || staleFlag(view.isexpired)) return 'stale';
    if (['halted','ishalted','paused','ispaused','throttled','isthrottled'].some((k) => truthy(view[k]))) return 'rejected';
    // batch22 H1 强负标志词干（任意非行节点）：revoked/banned/
    // deactivated/invalidated 含复合键（accountRevoked 等）。
    // disabled/deleted/offline/invalid 等实体状态走下方信封佐证层，
    // 单实体详情（设备已禁用等）不误杀为信封拒绝。
    if (!inRow || parentKey === nativeItems) {
      for (const [k, v] of Object.entries(view)) {
        if (!isTruthyFlag(v)) continue;
        if (/(revoked|banned|deactivated|invalidated|blacklisted|quarantined|terminated)/.test(k) &&
            !/(notrevoked|unbanned|notblacklisted|notquarantined|notterminated)/.test(k)) return 'rejected';
      }
    }
    if (['failed','isfail','isfailed','hasfailed','failedflag','failure','iserror','haserror',
      'errorflag','errored','denied','isdenied','permissiondenied','accessdenied',
      'unauthorized','isunauthorized','forbidden','isforbidden','blocked','isblocked',
      'rejected','isrejected'].some((k) => truthy(view[k]))) return 'rejected';
    // 标志键后缀/前缀归一：lockedFlag/isAccountLocked/hasExpired/dataStale/
    // authDenied 等任意组合，truthy 即成立（falsey 值由 isTruthyFlag 守卫）
    for (const [k, v] of Object.entries(view)) {
      if (!isTruthyFlag(v)) continue;
      // A retained market snapshot is displayable. Account/session freezes
      // and every independent denial in the same envelope still apply.
      if (k === 'marketfrozen' && v === true) continue;
      if (/locked|frozen|suspended/.test(k) && !/unlocked/.test(k)) return 'locked';
      if (/stale|expired/.test(k) && !/notstale|notexpired/.test(k)) {
        if (typeof v === 'string' && isStrictDateString(v.trim()) &&
            Date.parse(v.trim()) > Date.now()) continue;
        return 'stale';
      }
      if (/denied|forbidden|unauthorized|unauthorised|blocked|rejected/.test(k) &&
          !/notdenied|notblocked|notrejected/.test(k)) return 'rejected';
    }
    if (typeof view.freshness === 'string' &&
        /stale|expired|outdated|out-of-date|historical|cached|delayed|lagging|not[-_\s]?fresh|(^|[-_\s])(lag|delay|old)($|[-_\s])|过期|陈旧|过旧|历史|缓存|延迟/i.test(normText(view.freshness))) return 'stale';
    if ('allowed' in view && view.allowed !== undefined && !(view.allowed === true || view.allowed === 1 ||
        (typeof view.allowed === 'string' && ['true','1','yes'].includes(norm(view.allowed))))) return 'rejected';
    // 第九轮 H4：弱状态/完整性判定层——顶层、任意包装键（payload/response/
    // content/body/envelope 等）、信封形节点（键全为信封/集合键且有佐证键）
    // 同口径；outcome:{result:'pending'} 等业务嵌套与业务行不误杀。
    const WRAPPER_PARENT_KEYS = new Set(['data','result','meta','detail','info',
      'payload','response','content','body','envelope','wrapper','output',
      'reply','document','root','value','record','entity','item','status','state']);
    const ENV_SHAPE_KEYS = new Set(['ok','success','allowed','error','status',
      'state','result','code','httpstatus','statuscode','errno','errcode',
      'errorcode','ret','locked','stale','expired','denied','failed',
      'unauthorized','forbidden','blocked','rejected','simulated','dryrun',
      'items','rows','list','results','holdings','positions','devices',
      'pending','alerts','watchlist','members','bars','total','count','meta',
      'data','detail','info','message','reason','generatedat','at','timestamp',
      'date','tradedate','updatedat','createdat','revision','complete',
      'iscomplete','truncated','istruncated','dataquality','quality',
      'coverage','completeness','partial','ispartial','provenance','source',
      'origin','id']);
    const ENV_CORROB_KEYS = new Set(['ok','success','allowed','error',
      'httpstatus','statuscode','errno','errcode','errorcode','total','count',
      'items','rows','list','results','holdings','positions','devices',
      'pending','alerts','watchlist','members','bars','meta','data','detail',
      'info','complete','iscomplete','truncated','istruncated','dataquality',
      'coverage','completeness']);
    const viewKeys = Object.keys(view);
    const envelopeShaped = viewKeys.length > 0 &&
      viewKeys.every((k) => ENV_SHAPE_KEYS.has(k)) &&
      viewKeys.some((k) => ENV_CORROB_KEYS.has(k));
    const envelopeLayer = depth === 0 || WRAPPER_PARENT_KEYS.has(parentKey) ||
      envelopeShaped;
    if (!inRow) {
      // complete/isComplete 明确 false、truncated 真值：数据不完整不报正常
      if (isExplicitFalseFlag(view.complete) ||
          isExplicitFalseFlag(view.iscomplete)) return 'rejected';
      if (isTruthyFlag(view.truncated) || isTruthyFlag(view.istruncated))
        return 'rejected';
      // outcome 包装完整性（batch21 中风险）：outcome 内 partial/coverage/
      // dataQuality 同信封层口径；outcome.result='pending' 业务状态仍不误杀
      const completenessLayer = envelopeLayer || parentKey === 'outcome';
      if (completenessLayer && (isTruthyFlag(view.partial) ||
          isTruthyFlag(view.ispartial) || isTruthyFlag(view.incomplete) ||
          isTruthyFlag(view.isincomplete))) return 'rejected';
      if (envelopeLayer) {
        // 信封数值矛盾：revision/total/count 非非负整数、total<count 行数
        for (const nk of ['revision', 'total', 'count']) {
          if (view[nk] != null &&
              (!Number.isSafeInteger(view[nk]) || view[nk] < 0))
            return 'rejected';
        }
        for (const dk of ['total', 'count']) {
          if (view[dk] == null) continue;
          for (const ak of ['items','rows','list','results','holdings',
              'positions','devices','pending','alerts','watchlist','members','bars'])
            if (Array.isArray(view[ak]) && view[dk] < view[ak].length)
              return 'rejected';
        }
      }
      if (completenessLayer) {
        const dqText = (v) => typeof v === 'string' &&
          /(^|[-_\s])(partial|low|degraded|incomplete|poor|insufficient|bad|weak|unknown|missing|unverified|questionable|suspect|stale)([-_\s]|$)|部分|不完整|质量低|较差|不可靠|存疑/.test(normText(v));
        const dq = view.dataquality ?? view.quality ??
          view.completenessstatus ?? view.datacompleteness;
        if (dqText(dq)) return 'rejected';
        if (dq && typeof dq === 'object' && !Array.isArray(dq) &&
            (dqText(dq.status ?? dq.state ?? dq.level ?? dq.quality) ||
             isExplicitFalseFlag(dq.complete) ||
             isExplicitFalseFlag(dq.iscomplete))) return 'rejected';
        // coverage/completeness 低：比率 <1 或百分比 <100 均不完整
        // （=1 按比率 100%、>=100 按百分比满格；coveragePct 业务指标不入此口径）
        for (const ck of ['coverage', 'completeness']) {
          const raw = view[ck];
          const num = typeof raw === 'number' && Number.isFinite(raw) ? raw
            : (typeof raw === 'string' && /^\s*\d+(\.\d+)?\s*%?\s*$/.test(raw)
                ? Number(raw.replace('%', '')) : null);
          if (num !== null && (num < 0 || num > 100 ||
              (num >= 0 && num < 1) || (num > 1 && num < 100)))
            return 'rejected'; // coverage>100 百分比不可能，信封矛盾
        }
        // batch22 H1 字符串完整性同口径（coverageRatio:'0.5' 等）
        const numOf = (raw) => typeof raw === 'number' && Number.isFinite(raw) ? raw
          : (typeof raw === 'string' && /^\s*-?\d+(\.\d+)?\s*%?\s*$/.test(raw)
              ? Number(raw.replace('%', '')) : null);
        const cr = numOf(view.coverageratio ?? view.completenessratio);
        if (cr !== null && cr !== 1) return 'rejected';
        for (const pk of ['completepct', 'completenesspct']) {
          const pv = numOf(view[pk]);
          if (pv !== null && pv !== 100) return 'rejected';
        }
        const dqNum = numOf(view.dataquality);
        if (dqNum !== null && ((dqNum >= 0 && dqNum < 1) || dqNum < 0 || dqNum > 100))
          return 'rejected';
      }
      // batch22 H1 弱负标志/正标志 false：仅信封佐证时拒绝（集合键/
      // ok/status/state/total/count/http 或包装父键/信封形），
      // receiver enabled:false、semantics degraded:true 等实体不误杀。
      // batch23 H4：本层带包装键（data/result/payload/detail/content 等）
      // 即信封形，与弱/正标志并存时佐证拒绝；无包装键的单实体
      // （receiver enabled:false、semantics degraded:true）不误杀。
      const corroborated = envelopeShaped ||
        WRAPPER_PARENT_KEYS.has(parentKey) ||
        viewKeys.some((k) => ['items','rows','list','results','holdings',
          'positions','devices','alerts','watchlist','members','bars',
          'ok','success','status','state','total','count','httpstatus',
          'statuscode','data','result','payload','detail','content','body',
          'response','envelope','meta','info'].includes(k));
      if (corroborated) {
        for (const [k, v] of Object.entries(view)) {
          if (isTruthyFlag(v) &&
              (/(maintenance|degraded|conflict|processing|loading|notready|unverified|circuitopen|overloaded)/.test(k) ||
               // batch23 M2：fail/err/exception/revoke/ban/suspend/freeze/
               // lock/deny/reject 基础形标志（带包装/信封佐证时拒绝；
               // bank/banner 等含 ban 子串的业务键锚定词干不误杀）
               /(^|is|has|account|session|service|data|feature)(fail|err|errors|exception|revoke|ban|suspend|freeze|lock|deny|reject)(flag)?$/.test(k) ||
               /(^|is|account|session|service|data|feature)(disabled|deleted|offline)(flag)?$/.test(k) ||
               k === 'invalid' || k === 'isinvalid' || k.endsWith('invalid') ||
               (k === 'pending' && typeof v === 'boolean')))
            return 'rejected';
        }
        for (const pk of ['ready','available','valid','verified','authorized',
            'authenticated','online','healthy','hasaccess','canread',
            'enabled','active']) {
          if (pk in view && isExplicitFalseFlag(view[pk])) return 'rejected';
        }
        if (isExplicitFalseFlag(view.fresh) || isExplicitFalseFlag(view.isfresh))
          return 'stale';
        // batch24a M2：信封佐证层 delayed/cached/historical 真值
        // 是旧数据冒充实时（与 freshness:'delayed' 同口径）；无佐证
        // 单实体/业务行同名字段不误杀。
        if (['delayed','isdelayed','cached','iscached','historical',
            'ishistorical','lagging','islagging'].some((k) => truthy(view[k])))
          return 'stale';
      }
    }
    // batch27a 架构收敛：状态类键统一判定——verdict/decision/disposition/
    // health/availability/access/permission 及任意 *Status/*State
    // （healthStatus/permissionState/authState/tokenState 等）与
    // status/state/result 同口径，强拒绝值不因键名换装绕过；
    // 弱状态仍仅信封层、业务行仍豁免（inRow 不进此层）。
    const nativeReview = parentKey === 'fourteenreview' && nativeFourteenReview(p);
    const statusLikeKeys = inRow ? [] : Object.keys(view).filter((k) =>
      ['status','state','result','verdict','decision','disposition','health',
       'availability','access','permission','outcome','conclusion'].includes(k) ||
      k.endsWith('status') || k.endsWith('state') ||
      // batch28a：authResult/finalVerdict/reviewDecision 强拒绝值同口径
      k.endsWith('result') || k.endsWith('verdict') || k.endsWith('decision'));
    for (const key of statusLikeKeys) {
      const v = view[key];
      // A missing volume denominator on the historical quote is not a
      // failed /api/analyze response. Keep the absent metric unavailable.
      if (parentKey==='volumestats' && key==='status' && v==='unavailable' &&
          p.unit==='shares' && p.observedRatio===null && p.liveVolumeRatio===null &&
          typeof p.reason==='string' && Number.isSafeInteger(p.quoteAt)) continue;
      if (nativeReview && key === 'verdict' && ['fail','pass','unknown'].includes(p.verdict)) continue;
      // 嵌套 status{}/state{} 空对象或数组冒充状态：信封层拒绝
      if (envelopeLayer && v != null && typeof v === 'object' &&
          (Array.isArray(v) || Object.keys(v).length === 0))
        return 'rejected';
      if (Object.is(v, false) || v === 0 || (typeof v === 'number' && v < 0)) return 'rejected';
      if (typeof v === 'number' && v >= 400) return 'rejected';
      if (typeof v === 'string') {
        const raw = v.trim();
        // batch28a：状态类键字符串 falsey（status:'0'/'-1'、result/state:
        // 'false'/'no'/'none'、verdict/decision:'no'、access/permission/
        // health/availability/disposition:'none'）与布尔 false 同口径拒绝；
        // 后缀业务键（valuationStatus 等）不在此层，不误杀缺价口径。
        if (['status','state','result','verdict','decision','disposition',
            'health','availability','access','permission','outcome',
            'conclusion'].includes(key) &&
            /^(false|no|none|0|-1)$/i.test(raw) &&
            // status/state/result 的 'none' 可能是无信号业务值，仅
            // false/no/0/-1 强拒绝；none 只对权限/健康/可用类拒绝
            !(/^(none)$/i.test(raw) &&
              ['status','state','result','outcome','conclusion'].includes(key)))
          return 'rejected';
        // FD102 describes an unfinished valuation, not the request status.
        if (key === 'valuationstatus' && /^(pending|incomplete)$/i.test(raw)) continue;
        // batch27a：*Status/*State 后缀键的 missing/invalid/unknown 是
        // 业务字段歧义词（valuationStatus:'missing' 缺价口径），仅
        // 信封类前缀（session/auth/token/permission/health/service 等）
        // 才按拒绝判；denied/revoked/expired 等强词任意后缀键均拒绝。
        if (!['status','state','result','verdict','decision','disposition',
            'health','availability','access','permission','outcome',
            'conclusion'].includes(key) &&
            /^(missing|invalid|unknown)$/i.test(raw) &&
            !/^(session|auth|token|permission|access|health|service|system|connection|data|feed|account|login|user|device|network|server|api|gateway|channel|source|sync)/.test(key))
          continue;
        if (/已锁定|账户锁定|账号锁定|已冻结|账户冻结|账号冻结|被冻结|冻结中|已停用|已禁用/.test(raw)) return 'locked';
        if (/已过期|过期|超时/.test(raw)) return 'stale';
        if (/失败|无权限|拒绝|未授权|禁止|错误|异常|权限不足|登录已失效|登录失效|会话失效|操作未成功|未成功|不可用|维护中|服务异常|已拒绝|访问被拒|已注销|已作废|已失效|离线|未登录|访问受限|已删除|账号异常|账户异常|封禁|系统繁忙|请求过于频繁|过于频繁|繁忙|服务中断|系统中断|宕机|已隔离|已拉黑|被拉黑/.test(raw)) return 'rejected';
        if (envelopeLayer && /限流中|熔断中|降级中|待审核|已暂停|数据延迟|审核中|暂停中/.test(raw)) return 'rejected';
        const st = norm(String(v).replace(/([a-z0-9])([A-Z])/g, '$1-$2'))
          .replace(/[_\s]+/g, '-').replace(/[!。.:：]+$/, '');
        if (key === 'status' && st === 'market-frozen') continue;
        if (/(^|-)locked(-|$)|account-locked/.test(st)) return 'locked';
        if (/(^|-)(stale|expired|timeout|timed-out|outdated|out-of-date)(-|$)/.test(st)) return 'stale';
        if (/(^|-)(frozen|suspended|locked|disabled)(-|$)/.test(st)) return 'locked';
        const httpM = st.match(/^(?:http-?)?(\d{3})(?:\.|-|$|:)/);
        if (httpM && +httpM[1] >= 400) return 'rejected';
        const eM = st.match(/^e(?:rr)?-?(\d{3})$/);
        if (eM && +eM[1] >= 400) return 'rejected'; // status E500
        if (/(^|-)(error|errors|failed|failure|fail|rejected|denied|permission-denied|access-denied|invalid|missing|unauthorized|unauthorised|unauthenticated|not-authorized|no-permission|authentication-required|login-required|rate-limited|rate-limit|too-many-requests|quota-exceeded|degraded|offline|down|unhealthy|revoked|banned|declined|refused|aborted|crashed|fatal|errored|restricted|access-restricted|insufficient-balance|forbidden|cancelled|canceled|blocked|not-found|exception|err|not-ok|unsuccessful|unavailable|maintenance|server-error|timed-out|timeout|not-available|not-allowed|disallowed|insufficient-permission|permission-required|verification-required|auth-failed|authentication-failed|conflict|gone|deleted|deactivated|invalidated|not-ready|unverified|bad-request|bad-gateway|unprocessable-entity|quarantined|blacklisted|terminated|circuit-open|overloaded|outage|critical|service-down|system-down|not-operational|inoperable)(-|$|:)/.test(st))
          return 'rejected';
        // 弱状态 pending/queued/unknown/warning/partial：信封层（顶层/任意
        // 包装键/信封形节点）拒绝；outcome:{result:'pending'} 等业务嵌套
        // 字段是业务状态不误杀（业务行 status 豁免同口径）。
        // 数据完整性弱状态（partial/incomplete）语义无歧义：任意非行节点
        // 拒绝，不因包装键/业务字段绕过；流程弱状态（pending/queued 等）
        // 仅信封层，业务实体待处理状态不误杀。
        if (/(^|-)(partial|incomplete|partial-success|partial-data|incomplete-data|partially-complete|partially|truncated|degraded-data)(-|$|:)/.test(st) ||
            /部分成功|数据不完整|不完整|部分完成|已截断/.test(raw))
          return 'rejected';
        if (envelopeLayer &&
            (/(^|-)(pending|queued|queue|unknown|warning|throttled|busy|not-ready|notready|delayed|unverified|halted|paused|busy-retry|processing|waiting|awaiting|in-progress|inprogress|scheduled|initializing|initialising|loading|fetching|syncing|retrying|draft|submitted|accepted-pending|not-started|notstarted|preparing|warming-up|warming|standby)(-|$|:)/.test(st) ||
             /处理中|等待中|待处理|未完成|进行中|加载中|同步中|排队|未就绪|初始化|重试中|已受理|受理中|待确认|未确认|草稿/.test(raw)))
          return 'rejected';
      }
    }
    const strictTrue = (v) => v === true || v === 1 ||
      (typeof v === 'string' && ['true','1','yes','ok','success','succeeded','成功'].includes(norm(v)));
    if ('success' in view && view.success !== undefined && !strictTrue(view.success))
      return 'rejected';
    if ('ok' in view && view.ok !== undefined && !strictTrue(view.ok) &&
        !(parentKey === nativeItems && inRow && p.ok === false &&
          probeKeys.filter(k=>normKey(typeof k==='symbol'?k.description:k)==='ok').length === 1))
      return 'rejected';
    const num = (v) => typeof v === 'number' && Number.isFinite(v) ? v
      : (typeof v === 'string' && /^\s*-?\d+(\.\d+)?/.test(v)
          ? Number(v.match(/^\s*-?\d+(\.\d+)?/)[0])
          : (typeof v === 'string' && /(\d{3})/.test(v) && /http/i.test(v)
              ? Number(v.match(/(\d{3})/)[1]) : null));
    let http = num(view.httpstatus ?? view.statuscode);
    if (http === null && typeof (view.httpstatus ?? view.statuscode) === 'string') {
      const m = String(view.httpstatus ?? view.statuscode).match(/(\d{3})/);
      if (m) http = Number(m[1]);
    }
    if (http !== null && http >= 400) return 'rejected';
    for (const key of ['errno','errcode','errorcode']) {
      if (!(key in view) || view[key] == null || view[key] === '' || view[key] === false ||
          view[key] === 0 || view[key] === '0' || view[key] === '0.0') continue;
      return 'rejected';
    }
    // ret 非零（含 ret:1）为拒绝口径，但仅信封层（顶层/data·result 包装）；
    // metrics.ret 收益等业务嵌套字段不误杀。
    const ret = (inRow || !envelopeLayer) ? null : num(view.ret);
    if (ret !== null && ret !== 0) return 'rejected';
    // batch22 H1 复合 code/ret 词干（ACCOUNT_LOCKED/AUTH_FAILED/
    // TOKEN_EXPIRED/NOT_AVAILABLE/INSUFFICIENT_PERMISSION 等）
    const compositeBadCode = (s) => {
      const toks = normText(s).split(/[^a-z0-9]+/).filter(Boolean);
      const joined = toks.join('-');
      if (/(^|-)(locked|failed|failure|expired|denied|forbidden|unauthorized|unauthenticated|invalid|revoked|banned|disabled|deleted|conflict|unavailable|maintenance|offline|degraded|error|err|errno|exception|timeout|refused|blocked|rejected|not-available|not-allowed|insufficient-permission|permission-denied|access-denied|rate-limited|rate-limit|quota-exceeded|bad-request|bad-gateway|unprocessable-entity)(-|$)/.test(joined))
        return true;
      return false;
    };
    if (!inRow && typeof view.ret === 'string' &&
        (compositeBadCode(view.ret) ||
         /error|fail|denied|invalid|错误|失败|拒绝/i.test(view.ret))) return 'rejected';
    if (!inRow && 'code' in view) {
      const c = view.code;
      if (typeof c === 'number' && Number.isFinite(c) && c !== 0 &&
          !(c >= 200 && c <= 299) && !/^\d{6}$/.test(String(c))) return 'rejected';
      if (typeof c === 'string') {
        const cs = norm(c);
        const csn = cs.replace(/_/g, '-');
        if (compositeBadCode(c) ||
            /^(error|err|errno|failed|failure|fail|denied|invalid|unauthorized|unauthorised|unauthenticated|not-authorized|no-permission|authentication-required|login-required|rate-limited|too-many-requests|quota-exceeded|degraded|offline|down|unhealthy|revoked|banned|declined|refused|aborted|crashed|fatal|errored|restricted|access-restricted|insufficient-balance|forbidden|rejected|timeout|timed-out|exception|permission-denied|access-denied|not-found|unavailable)$/.test(csn) ||
            (envelopeLayer &&
             /^(pending|queued|unknown|warning|partial|incomplete|throttled|busy|not-ready|delayed|unverified|halted|paused)$/.test(csn)) ||
            /^e(rr)?[_-]/.test(cs) || /^e(rr)?\d+$/.test(cs) ||
            (/^-?\d+(\.0+)?$/.test(cs) && +cs !== 0 && !(+cs >= 200 && +cs <= 299) &&
             !/^\d{6}$/.test(cs)) ||
            (/^http[-_]?(\d{3})$/.test(cs) && +cs.match(/(\d{3})/)[1] >= 400)) return 'rejected';
      }
    }
    const err = view.error;
    if (!Object.is(err, false) && err !== 0 && err != null &&
        !(typeof err === 'string' && ['none','null','0','false',''].includes(norm(err))) &&
        isMeaningfulValue(err)) return 'rejected';
    // 递归全部嵌套对象/数组（信封外嵌套拒绝同样不得报正常）
    for (const k of probeKeys) {
      let inner; try { inner = p[k]; } catch { return 'error'; }
      if (inner && typeof inner === 'object') {
        const r = payloadRejection(inner, depth + 1, seen, false,
          nativeReview && k === 'items' ? nativeItems : typeof k === 'symbol' ? '' : normKey(k));
        if (r) return r;
      }
    }
    return null;
  } finally { seen.delete(p); }
}
// 安全投影真源（batch22）：业务行强拒绝判定——行 status 弱状态
// （pending/queued 等业务待处理）不误杀，强拒绝/吊销/错误行不透传。
export function rowRejection(row) {
  if (row instanceof Map) {
    const obj = {};
    for (const [k, v] of row) if (typeof k === 'string') obj[k] = v;
    row = obj;
  }
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  let view;
  try {
    view = Object.create(null);
    for (const k of Object.keys(row)) {
      const nk = normKey(k);
      if (nk && !(nk in view)) view[nk] = unboxPolicyPrimitive(row[k]);
    }
  } catch { return 'error'; }
  const strongStatus = /(^|-)(error|errors|failed|failure|fail|rejected|denied|locked|frozen|suspended|disabled|unauthorized|unauthenticated|forbidden|blocked|invalid|exception|unavailable|offline|down|revoked|banned|deactivated|invalidated|deleted|gone|conflict|maintenance|not-available|not-allowed|disallowed|fatal|crashed|bad-request|bad-gateway|rate-limit|rate-limited|unprocessable-entity|quarantined|blacklisted|terminated|circuit-open|overloaded|outage|critical|service-down|system-down)(-|$|:)/;
  for (const k of Object.keys(view).filter((x) =>
      ['status','state','result','verdict','decision','disposition','health',
       'availability','access','permission','outcome','conclusion'].includes(x) ||
      x.endsWith('status') || x.endsWith('state') ||
      x.endsWith('result') || x.endsWith('verdict') || x.endsWith('decision'))) {
    const v = view[k];
    if (typeof v === 'string') {
      const st = normText(v).replace(/([a-z0-9])([A-Z])/g, '$1-$2')
        .replace(/[_\s]+/g, '-');
      if (k === 'status' && st === 'market-frozen') continue;
      if (strongStatus.test(st)) return 'rejected';
      if (/已注销|已作废|已失效|离线|未登录|访问受限|失败|无权限|拒绝|错误|异常|不可用|维护中|封禁|被冻结|系统繁忙|过于频繁/.test(v))
        return 'rejected';
    }
    if (typeof v === 'number' && v >= 400) return 'rejected';
  }
  for (const [k, v] of Object.entries(view)) {
    if (k === 'marketfrozen' && v === true) continue;
    if (isTruthyFlag(v) &&
        /(revoked|banned|deactivated|invalidated|blacklisted|quarantined|terminated|denied|forbidden|unauthorized|blocked|rejected|failed|locked|frozen|suspended)/.test(k) &&
        !/(notrevoked|notdenied|notblocked|notrejected|unlocked|notblacklisted|notquarantined|notterminated)/.test(k))
      return 'rejected';
  }
  if (isRejectedOk(row)) return 'rejected';
  if ('success' in view && view.success !== undefined &&
      !(view.success === true || view.success === 1)) return 'rejected';
  if ('allowed' in view && isExplicitFalseFlag(view.allowed)) return 'rejected';
  if (isExplicitFalseFlag(view.ready) || isExplicitFalseFlag(view.available))
    return 'rejected';
  const err = view.error;
  if (!Object.is(err, false) && err !== 0 && err != null &&
      !(typeof err === 'string' && ['none', 'null', '0', 'false', '']
        .includes(normText(err))) && isMeaningfulValue(err)) return 'rejected';
  const http = view.httpstatus ?? view.statuscode;
  if (typeof http === 'number' && http >= 400) return 'rejected';
  if (typeof view.code === 'string' &&
      strongStatus.test(normText(view.code).replace(/_/g, '-')))
    return 'rejected';
  return null;
}
// batch23 H3/M4：任意业务数组行强吊销判定真源——revoked/banned/
// deactivated/invalidated 标志或 status 行不因集合键名（rules/items/
// evidence/holdings）绕过；locked/stale/disabled 等行状态数据不在此
// 误杀（与业务集合口径一致），合法 rules 行（enabled/generic id）放行。
export function hasRevokedRow(p, depth = 0, seen = new WeakSet()) {
  if (!p || typeof p !== 'object' || depth > 12 || seen.has(p)) return false;
  seen.add(p);
  try {
    if (p instanceof Map || p instanceof Set) {
      const items = p instanceof Map ? [...p.values()] : [...p];
      // Map 键位吊销标志同口径
      if (p instanceof Map) for (const [k, v] of p)
        if (typeof k === 'string' && isTruthyFlag(v) &&
            /(revoked|banned|deactivated|invalidated)/.test(normKey(k)) &&
            !/(notrevoked|unbanned)/.test(normKey(k))) return true;
      return items.some((x) => x && typeof x === 'object' &&
        (hasRevokedRow(x, depth + 1, seen) ||
         hasRevokedRow([x], depth + 1, seen)));
    }
    if (Array.isArray(p)) {
      for (const el of p) {
        if (el && typeof el === 'object' && !Array.isArray(el)) {
          for (const k of Object.keys(el)) {
            const nk = normKey(k);
            let v; try { v = el[k]; } catch { return true; }
            if (isTruthyFlag(v) &&
                /(revoked|banned|deactivated|invalidated)/.test(nk) &&
                !/(notrevoked|unbanned)/.test(nk)) return true;
            if (['status', 'state', 'result'].includes(nk) &&
                typeof v === 'string' &&
                /(^|-)(revoked|banned|deactivated|invalidated)(-|$|:)/.test(
                  normText(v).replace(/([a-z0-9])([A-Z])/g, '$1-$2')
                    .replace(/[_\s]+/g, '-'))) return true;
            if (['status', 'state', 'result'].includes(nk) &&
                typeof v === 'string' && /已注销|已作废|封禁|已停用/.test(v))
              return true;
          }
        }
        if (hasRevokedRow(el, depth + 1, seen)) return true;
      }
      return false;
    }
    for (const v of Object.values(p))
      if (v && typeof v === 'object' && hasRevokedRow(v, depth + 1, seen))
        return true;
    return false;
  } finally { seen.delete(p); }
}
export const todayShanghai = () => {
  try { return new Intl.DateTimeFormat('en-CA',
    { timeZone: 'Asia/Shanghai' }).format(new Date()); }
  catch { return new Date().toISOString().slice(0, 10); }
};

export function validTurnoverCheck(w,code,day,knownAt){
 return w?.code===code&&w.tradeDate===day&&w.source==='sina-hs_a'&&
  Number.isSafeInteger(w.receivedAt)&&w.receivedAt>0&&Number.isSafeInteger(knownAt)&&w.receivedAt<=knownAt&&
  typeof w.rawHash==='string'&&/^[a-f0-9]{64}$/.test(w.rawHash)&&['ths','tencent'].includes(w.selectedSource)&&
  [w.sinaTurnover,w.quoteTurnover,w.historyTurnover].every(v=>Number.isFinite(v)&&v>=0)&&
  w.turnover===(w.selectedSource==='ths'?w.historyTurnover:w.quoteTurnover);
}

// /api/preseal reports prior discoveries within the distinct limit-up pool.
// Items also include unsealed events and do not supply either denominator.
export function presealRateIssue(sealed,prior,rate){
 if(rate==null)return null;
 if(!Number.isSafeInteger(sealed)||sealed<=0||!Number.isSafeInteger(prior)||prior<0||prior>sealed)
  return '封板前发现数需在去重在池数范围内，在池数缺失或为零时比例应为空';
 if(!Number.isFinite(rate)||rate!==Number((prior/sealed*100).toFixed(1)))
  return '封板前发现比例与 preN/sealedN 不符';
 return null;
}
