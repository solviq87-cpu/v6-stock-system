// 字段语义层（306/FD235 深化）：给每个 FD 字段挂来源/计算逻辑/业务含义/类型/单位/时效，
// 渲染前校验类型、值域、单位与时效；类型异常不展示原值冒充正常，缺失显—不填零。
// 类型真源：registry FIELD_BINDINGS（268 条契约，235 条 FD 全部命中）；未命中时按路径推断并标注 inferred。
// 口径：本层只校验前端可判的语义（类型/值域/跨字段复核/时效），后端数值真伪未验，层级最高 partial。
import { FIELD_BINDINGS } from './muse-wiring-registry.mjs';
import { isSensitiveKey, maskSensitiveValue, redactText } from './muse-wiring-sensitive.mjs';

const REG = new Map(FIELD_BINDINGS.map(f => [`${f.method} ${f.path} ${f.field}`, f]));
const fin = v => typeof v === 'number' && Number.isFinite(v);
export const tailKey = path => String(path ?? '').split('.').pop()?.replace(/\[\]$/, '') ?? '';

// 路径尾名 -> [业务含义, 单位, 计算逻辑]。未收录尾名用通用说明并标 meaningSource=inferred。
const MEANING = {
  count: ['本池/本次返回的条目数', '条', '应等于同包 items/candidates 行数（分页时为本页行数），前端跨字段复核'],
  shown: ['本次实际展示条数', '条', '应 ≤ count 且等于展示行数，前端复核'],
  sentToday: ['今日已发送条数', '条', '后端按自然日统计，前端不重算'],
  totalScanned: ['本轮实际扫描股票数', '只', '应 ≤ totalStocks，前端复核'],
  totalStocks: ['本轮扫描范围股票总数（分母）', '只', '后端名册口径，前端不重算'],
  totalSignals: ['本轮命中信号总数', '条', '应 ≥ 本页 items 行数，前端复核'],
  sealedN: ['已封板家数', '只', '后端统计，前端不重算'],
  preN: ['预封/曾封家数', '只', '后端统计，前端不重算'],
  preRate: ['预封成功率', '%', 'sealedN/preN×100，前端可复核（分母为 0 时应为 null）'],
  upRatio: ['上涨家数占比', '%', '上涨家数/有效样本×100，前端只核值域 0–100'],
  price: ['最新价/收盘价', '元', '后端行情原值，前端不重算；缺价为 null 不填零'],
  pct: ['涨跌幅', '%', '(现价/前收-1)×100，前端只核值域'],
  capital: ['申报总资金', '元', '用户申报口径，非券商核验，前端不重算'],
  market: ['持仓市值合计', '元', 'Σ持仓股数×现价，缺价时应为 null'],
  profit: ['持仓浮动盈亏合计', '元', '市值-成本合计，缺价/缺成本时应为 null'],
  positionPct: ['仓位占比', '%', '市值/总资金×100，前端可复核'],
  maxPosPct: ['单票仓位上限配置', '%', '风控配置原值'],
  stopPct: ['止损阈值配置', '%', '风控配置原值'],
  reducePct: ['减仓阈值配置', '%', '风控配置原值'],
  takePct: ['止盈阈值配置', '%', '风控配置原值'],
  rzBalance: ['融资余额', '元', '两融外部源原值，带 date 口径'],
  rqBalance: ['融券余额', '元', '两融外部源原值，带 date 口径'],
  totalBalance: ['两融余额合计', '元', 'rzBalance+rqBalance，前端可复核'],
  volume: ['成交量', '股/手（以后端契约为准）', '后端原值，缺失 null 不填零'],
  amount: ['成交额', '元', 'reported 为源报值；close-times-volume-estimate 为收盘价×量估算，须标注估算'],
  amountMethod: ['成交额口径', '枚举', 'reported=源报 / close-times-volume-estimate=估算'],
  marketFrozen: ['行情是否冻结（非实时）', '布尔', 'true 时价格为冻结快照，不得冒充实时'],
  freezeUnavailable: ['冻结快照是否不可用', '布尔', 'true 时无可用冻结数据，区别于零命中'],
  snapshotRetained: ['是否保留旧快照', '布尔', 'true 时数据为保留快照，须带 snapshotDay'],
  snapshotDay: ['快照所属交易日', 'YYYYMMDD', '与 marketClock.day 不一致即旧快照'],
  snapshotId: ['快照唯一标识', '字符串', '同批分页须一致'],
  generatedAt: ['后端生成时点', 'epoch ms', '时效判定基准，不是报价时点'],
  observedAt: ['看板观察时点', 'epoch ms', '收到/观察时点，不等于 quoteAt'],
  quote: ['个股报价观察对象', '对象', '含价/时点/来源；缺失 null，不借旧价'],
  code: ['六位股票代码（保留前导零）', '字符串', '必须为 6 位数字字符串'],
  name: ['股票/设备名称', '字符串', '展示原值'],
  note: ['说明文本', '字符串', '展示原值，不作判定依据'],
  boardFallback: ['是否板块兜底结果', '布尔', 'true 时非本池原生命中，须标注'],
  hasMore: ['是否还有下一页', '布尔', '与 nextCursor/nextEnd 一致性复核'],
  nextCursor: ['下一页游标', '字符串', 'hasMore=false 时应为 null'],
  nextEnd: ['K线下一页结束日', 'YYYYMMDD', 'hasMore=false 时应为 null'],
  learningEligible: ['该K线是否可入学习样本', '布尔', '数据质量门禁结果'],
  flowWhy: ['资金流向解释文本', '字符串', '解释性文本，不作数值判定'],
  ok: ['请求/诊断是否成功', '布尔', 'false 时须展示错误，不得报成功'],
  at: ['诊断时点', 'epoch ms', '时效判定基准'],
  ts: ['时间戳', 'ISO 8601/epoch ms', '时效判定基准'],
  backoff: ['采集退避状态', '对象', '含退避原因/下次重试，前端不推算'],
  dayGuard: ['交易日守卫状态', '对象', '休市/跨日拦截状态'],
  financial: ['财务数据状态', '对象', '含错误时为部分可用'],
  receiverDeliveryCertified: ['接收端交付是否已认证', '布尔（恒 false）', '网关受理不等于设备实收'],
  items: ['条目数组', '数组', '行数与 count 复核；空数组=真实零行，缺失≠空'],
  candidates: ['候选数组', '数组', '空数组须结合 ran/judged 区分零命中与未运行'],
  log: ['推送日志数组', '数组', '行数与 count/shown 复核'],
  result: ['结果对象/明细', '对象', '按路由语义展示，不作通用成功判定'],
  templates: ['证据模板数组', '数组', '仅 templates 模式有值'],
  timing: ['时序信息对象', '对象', '含生成/扫描时点'],
  cycle: ['扫描周期信息对象', '对象', '含周期/轮次'],
  day: ['交易日', 'YYYYMMDD/YYYY-MM-DD', '与快照日/目标日一致性复核'],
  date: ['数据所属日期（两融等外部源口径日）', 'YYYY-MM-DD', '与交易日不一致时为滞后数据，须标注'],
  via: ['命中路径/来源', '字符串', '展示原值'],
  hit: ['命中依据数组', '数组', '逐条 id/text 为规则证据'],
  id: ['标识', '字符串', '唯一性由后端保证，前端查重复'],
  text: ['命中依据文本', '字符串', '展示原值'],
  completeForScope: ['扫描范围内是否完整', '布尔（恒 true 契约）', 'false 时不得报全市场结论'],
  liveCertified: ['是否实时认证', '布尔（恒 false 契约）', 'true 出现即契约异常，须报警'],
  indices: ['指数观察数组', '数组', '同批时点核对'],
  rows: ['数据行数组', '数组', '逐行代码/日期核对'],
  margin: ['两融对象', '对象', '带 date/partial 口径'],
  partial: ['是否部分数据', '布尔', 'true 时合计不可当完整值'],
  sourceQuoteAt: ['源报价时点', 'epoch ms/null', 'null 时不得声称实时'],
  closeSession: ['收盘会话对象', '对象', '收盘后状态'],
  cards: ['收盘卡片对象', '对象', '按卡展示'],
  configRevisionHint: ['配置版本提示', '整数', '与 config revision 不一致须重读'],
  snapshotSchemaVersion: ['快照结构版本', '整数（契约 1）', '非 1 即结构变更，须停显并报警'],
  sessionRole: ['会话角色', '枚举 edit/view', '权限判定真源之一'],
  role: ['角色', '枚举 edit/view', '权限判定真源之一'],
  trading: ['是否交易时段', '布尔', '控制轮询，休市不扫'],
  limit: ['关注列表上限', '条（契约 20）', '超限须拒绝新增'],
  condition: ['触发条件', '对象/字符串', '价格条件，缺失表示无条件关注'],
  status: ['状态', '枚举', '按路由状态机判定，未知状态不报成功'],
  revision: ['配置/接收设置版本', '整数', '写操作须带期望版本，冲突重读'],
  focus: ['重点关注代码数组', '数组', '元素须为六位代码'],
  minimumPriority: ['最低优先级', '1–3', '值域 1/2/3'],
  mode: ['模式', '字符串', '研究模式标识'],
  researchOnly: ['是否仅研究', '布尔（恒 true）', '不得发信号/交易'],
  canNotify: ['是否可通知', '布尔（恒 false）', 'true 出现即契约异常'],
  canTrade: ['是否可交易', '布尔（恒 false）', '未核验账户恒 false'],
  brokerVerified: ['是否券商核验', '布尔（恒 false）', '申报持仓非券商核验'],
  valuationStatus: ['估值状态', '枚举', 'pending/incomplete 时收益不可算'],
  muted: ['是否静音（回读值）', '布尔', '以回读布尔为准，不以按钮态为准'],
  fired: ['巡检触发条数', '条', '巡检响应计数'],
  time: ['时点文本', '字符串', '展示原值'],
  bound: ['是否已绑定', '布尔', '绑定状态'],
  masked: ['脱敏展示值', '脱敏字符串', '只显脱敏，绝不显原值'],
  boundPhone: ['绑定手机脱敏值', '脱敏字符串', '只显脱敏'],
  ownershipVerified: ['所有权是否核验', '布尔（恒 false）', '绑定不等于所有权核验'],
  hasPassword: ['是否已设编辑密码', '布尔', '只显有无'],
  hasViewPassword: ['是否已设观看密码', '布尔', '只显有无'],
  hasBoundPhone: ['是否已绑手机', '布尔', '只显有无'],
  appVer: ['页面版本串', '字符串', '不证明运行进程与源码一致'],
  unchanged: ['密码是否未变化', '布尔', '改密响应'],
  purpose: ['验证码用途', '枚举', '须与申请用途一致，防串用'],
  req: ['设备申请标识', '字符串', '审批目标唯一标识'],
  pending: ['待批准数', '条', '应等于 list 行数，前端复核'],
  recent: ['近期审批记录数组', '数组', '展示原值'],
  state: ['状态', '枚举', '按状态机判定'],
  expiresIn: ['有效期', '秒', '过期后须重新申请'],
  resendAfter: ['可重发等待', '秒', '未到时不得重发'],
  deliveryStatus: ['投递状态', '字符串', '受理≠实收'],
  deliveryChannel: ['投递通道', '枚举', '私密通道标识'],
  idleLeftHours: ['空闲剩余时长', '小时', '≤0 即过期'],
  viewIdleHours: ['观看空闲上限', '小时', '配置原值'],
  removed: ['已移除设备数', '条', '须回读设备列表复核'],
  revoked: ['已撤销数', '条', '须回读复核受影响计数'],
  expMin: ['授权码有效期', '分钟（契约 5）', '过期失效'],
  writable: ['配置是否可写', '布尔', 'false 时禁写'],
  investmentAssistant: ['投资助手偏好对象', '对象', '偏好原值，写须版本回读'],
  cfgSet: ['服务端配置对象', '对象', '配置原值'],
  cfgRange: ['服务端配置范围对象', '对象', '写前按范围校验'],
  freezeHash: ['冻结信号摘要', '哈希字符串', '关联冻结批次，不可现价回填'],
  windows: ['复盘窗口数组', '数组', '按 days 键核对期限'],
  asOf: ['数据截至时点', 'epoch ms/日期', '时效判定基准'],
  token: ['会话令牌（敏感）', '敏感字符串', '绝不展示原值'],
  ticket: ['找回票据（敏感）', '敏感字符串', '绝不展示原值'],
  otpToken: ['验证码令牌（敏感）', '敏感字符串', '绝不展示原值'],
  resetToken: ['重置令牌（敏感）', '敏感字符串', '绝不展示原值'],
};

// 时效口径：行情类字段默认决策级 15 秒、全市场 10 分钟；日期类按交易日；配置/身份类不判秒级时效。
function freshnessFor(spec, tail) {
  const route = spec.route || '';
  if (['generatedAt', 'observedAt', 'at', 'ts', 'asOf'].includes(tail))
    return { basis: tail, maxAgeMs: 600000, note: '生成/观察时点超过10分钟标过期，不冒充实时' };
  if (tail === 'quote' || route.includes('intraday') || route.includes('quant-picks') || route.includes('auction-resonance'))
    return { basis: 'quoteAt/generatedAt', maxAgeMs: 15000, note: '决策级15秒：报价时点超15秒标过期' };
  if (['snapshotDay', 'day'].includes(tail))
    return { basis: 'tradeDay', maxAgeMs: null, note: '与目标交易日不一致标旧快照' };
  if (route.startsWith('/api/lock') || route.startsWith('/api/config') || route.startsWith('/api/auth'))
    return { basis: null, maxAgeMs: null, note: '身份/配置类不判秒级时效，以版本/回读为准' };
  return { basis: 'generatedAt', maxAgeMs: 600000, note: '无生成时点时时效未知，不默认新鲜' };
}

export function fieldSemantic(spec = {}) {
  const method = String(spec.method || 'GET').toUpperCase();
  const route = spec.route || spec.pathRoute || '';
  const path = spec.path || spec.field || '';
  const reg = REG.get(`${method} ${route} ${path}`);
  const tail = tailKey(path);
  const m = MEANING[tail];
  const sensitive = ['token','ticket','otpToken','resetToken','password','secret','apiKey'].includes(tail) ||
    (isSensitiveKey(tail) && !/^(has|is)[A-Z_]/.test(tail) && !['sessionRole','closeSession','boundPhone','masked','role'].includes(tail));
  return {
    id: spec.id ?? null, method, route, path, tail,
    source: `${method} ${route} → ${path}`,
    meaning: m ? m[0] : `${tail}（后端字段，含义未收录，按原值展示不作判定）`,
    meaningSource: m ? 'dictionary' : 'inferred',
    unit: m ? m[1] : '—',
    calc: m ? m[2] : '后端返回原值，前端不重算',
    type: reg ? reg.type : 'unknown',
    typeSource: reg ? 'registry' : 'inferred',
    permission: reg ? reg.permission : null,
    nullable: reg ? /null|may be|omitted/.test(reg.type) : true,
    sensitive,
    freshness: freshnessFor({ route }, tail),
    level: 'partial', // 渲染语义可判，后端数值真伪未验
  };
}

const isDay8 = v => {
  const s = String(v);
  if (!/^\d{8}$/.test(s)) return false;
  const d = new Date(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10).replaceAll('-', '') === s;
};
const isDay10 = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(v + 'T00:00:00Z')) &&
  new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;

// 单值校验：返回 {state: ok|missing|invalid|stale|future, issues[], ...meta}
export function validateFieldValue(spec, value, ctx = {}) {
  const meta = fieldSemantic(spec);
  const issues = [];
  const done = state => ({ state, valid: state === 'ok', issues, meta });
  if (value === undefined || value === null || (typeof value === 'number' && Number.isNaN(value))) {
    if (meta.type === 'null') return done('ok'); // 契约恒 null（如 sourceQuoteAt）
    return done('missing');
  }
  const t = meta.type, tail = meta.tail;
  // 恒定契约值
  if (t === 'false' && value !== false) issues.push(`契约恒 false，实际 ${typeof value}`);
  if (t === 'true' && value !== true) issues.push(`契约恒 true，实际 ${typeof value}`);
  if (t === '1' && value !== 1) issues.push('契约恒 1（快照结构版本），结构已变更');
  if (t === '20' && value !== 20) issues.push('契约恒 20（关注上限）');
  if (t === '5 minutes' && value !== 5) issues.push('契约恒 5 分钟');
  if (t === 'null' && value !== null) issues.push('契约恒 null，出现非空值须核来源');
  if (issues.length) return done('invalid');
  if (t === 'false' || t === 'true' || t === '1' || t === '20' || t === '5 minutes') return done('ok');

  if (t.includes('boolean') || t.startsWith('boolean')) {
    if (typeof value !== 'boolean') issues.push(`应为布尔，实际 ${typeof value}`);
  } else if (t.includes('integer') || tail === 'count' || tail === 'shown' || tail === 'sentToday') {
    if (!Number.isSafeInteger(value)) issues.push(`应为整数，实际 ${typeof value === 'number' ? value : typeof value}`);
    else if (value < 0 && !/profit/.test(tail)) issues.push('计数/版本不得为负');
  } else if (t === 'symbol' || tail === 'code') {
    if (!/^\d{6}$/.test(String(value)) || typeof value !== 'string') issues.push('应为六位数字字符串代码');
  } else if (t.includes('price')) {
    if (!fin(value) || value <= 0) issues.push('价格应为正数，缺价应为 null');
  } else if (t.includes('percentage points') || tail === 'preRate' || tail === 'upRatio' || tail.endsWith('Pct')) {
    if (!fin(value)) issues.push('百分比应为有限数');
    else if ((tail === 'preRate' || tail === 'upRatio' || tail === 'positionPct') && (value < 0 || value > 100))
      issues.push('占比应在 0–100');
    else if (value < -100 || value > 1000) issues.push('百分比超出合理值域');
  } else if (t.includes('CNY') || ['capital', 'market', 'profit', 'rzBalance', 'rqBalance', 'totalBalance', 'amount'].includes(tail)) {
    if (!fin(value)) issues.push('金额应为有限数（元）');
    else if (value < 0 && tail !== 'profit') issues.push('金额不得为负');
  } else if (t.includes('YYYYMMDD') || tail === 'snapshotDay' || tail === 'nextEnd') {
    if (value !== '' && !isDay8(value)) issues.push('应为合法 YYYYMMDD 日期');
  } else if (t.includes('YYYY-MM-DD') || t === 'date string' || t === 'last bar date') {
    if (!isDay10(value) && !isDay8(value)) issues.push('应为合法日期');
  } else if (t.includes('epoch ms') || ['generatedAt', 'observedAt', 'at'].includes(tail)) {
    if (!fin(value) || value <= 0) issues.push('应为 epoch ms 正数');
  } else if (t === 'seconds' || tail === 'expiresIn' || tail === 'resendAfter') {
    if (!fin(value) || value < 0) issues.push('秒数应为非负数');
  } else if (t === '1 | 2 | 3') {
    if (![1, 2, 3].includes(value)) issues.push('优先级应为 1/2/3');
  } else if (t.includes('edit | view')) {
    if (!['edit', 'view'].includes(value)) issues.push('角色应为 edit/view');
  } else if (t.includes('masked')) {
    if (typeof value !== 'string' || !value.includes('*')) issues.push('应为脱敏字符串（含 *），原值不得展示');
  } else if (['candidate', 'holding', 'signal', 'observation', 'window', 'delivery'].includes(t) ||
             spec.path?.endsWith('[]')) {
    if (!Array.isArray(value) && typeof value !== 'object') issues.push('应为数组/对象行');
  } else if (t.includes('object') || t.includes('preferences') || t.includes('settings') || t.includes('ranges')) {
    if (typeof value !== 'object' || Array.isArray(value)) issues.push('应为对象');
  } else if (t.includes('string') || t === 'digest' || t === 'request id' || t.includes('opaque')) {
    if (typeof value !== 'string') issues.push(`应为字符串，实际 ${typeof value}`);
  } else if (t.includes('number') || t === 'number') {
    if (!fin(value)) issues.push('应为有限数');
    else if ((tail === 'volume' || tail === 'amount') && value < 0) issues.push('量/额不得为负');
  } else if (t.includes(' | ')) {
    const opts = t.split('|').map(s => s.trim()).filter(s => s !== 'null');
    if (opts.length && opts.every(o => /^[a-z][a-z-]*$/.test(o)) && !opts.includes(String(value)))
      issues.push(`应为枚举 ${opts.join('/')}`);
  }
  // 数组路径逐行：value 为行数组时逐项查尾名语义
  if (!issues.length && Array.isArray(value) && spec.path?.includes('[]') && !spec.path.endsWith('[]')) {
    for (const item of value) {
      if (item === null || item === undefined) continue;
      const sub = validateFieldValue({ ...spec, path: tail }, item, ctx);
      if (sub.state === 'invalid') { issues.push(`行值异常：${sub.issues.join('；')}`); break; }
    }
  }
  if (issues.length) return done('invalid');
  // 单位校验：调用方声明单位与字段单位不一致即异常（防股/手、元/万元混用）
  if (ctx.unit && meta.unit !== '—' && !meta.unit.includes(ctx.unit) && ctx.unit !== meta.unit) {
    issues.push(`单位不一致：字段 ${meta.unit}，调用方 ${ctx.unit}`);
    return done('invalid');
  }
  // 时效校验
  const now = fin(ctx.now) ? ctx.now : null;
  const stamp = fin(value) && ['generatedAt', 'observedAt', 'at', 'asOf'].includes(tail) ? value
    : fin(ctx.quoteAt) ? ctx.quoteAt : fin(ctx.generatedAt) ? ctx.generatedAt : null;
  if (now !== null && stamp !== null && meta.freshness.maxAgeMs) {
    if (stamp > now) { issues.push('时点在未来'); return done('future'); }
    if (now - stamp > meta.freshness.maxAgeMs) {
      issues.push(`已过期 ${Math.round((now - stamp) / 1000)}s（上限 ${meta.freshness.maxAgeMs / 1000}s）`);
      return done('stale');
    }
  }
  if (ctx.tradeDay && (tail === 'snapshotDay' || tail === 'day')) {
    const norm = s => String(s).replaceAll('-', '');
    if (value !== '' && norm(value) !== norm(ctx.tradeDay)) {
      issues.push(`数据日 ${value} ≠ 目标交易日 ${ctx.tradeDay}（旧快照）`);
      return done('stale');
    }
  }
  return done('ok');
}

// 跨字段复核：count/items、totalScanned/totalStocks、preRate、totalBalance、positionPct、hasMore/cursor、pending/list
export function validateFieldSet(payload = {}, specs = [], ctx = {}) {
  const byPath = new Map();
  const get = p => p.split('.').reduce((o, k) => (o == null ? undefined : o[k.replace(/\[\]$/, '')]), payload);
  for (const s of specs) byPath.set(s.path, get(s.path));
  const issues = [];
  const rowsOf = (...ps) => { for (const p of ps) { const v = get(p); if (Array.isArray(v)) return v; } return null; };
  const count = get('count'), rows = rowsOf('items', 'candidates', 'log');
  if (fin(count) && rows && count !== rows.length && !ctx.paged)
    issues.push({ rule: 'count=items.length', detail: `count=${count} 行数=${rows.length}` });
  const shown = get('shown');
  if (fin(shown) && fin(count) && shown > count)
    issues.push({ rule: 'shown<=count', detail: `shown=${shown} count=${count}` });
  const ts = get('totalScanned'), tst = get('totalStocks'), tsg = get('totalSignals');
  if (fin(ts) && fin(tst) && ts > tst) issues.push({ rule: 'totalScanned<=totalStocks', detail: `${ts}>${tst}` });
  if (fin(tsg) && rows && tsg < rows.length) issues.push({ rule: 'totalSignals>=items.length', detail: `${tsg}<${rows.length}` });
  const sealed = get('sealedN'), pre = get('preN'), rate = get('preRate');
  if (fin(sealed) && fin(pre) && pre > 0 && fin(rate) && Math.abs(rate - sealed / pre * 100) > 0.11)
    issues.push({ rule: 'preRate=sealedN/preN*100', detail: `preRate=${rate} 复核=${(sealed / pre * 100).toFixed(2)}` });
  if (fin(pre) && pre === 0 && rate !== null && rate !== undefined)
    issues.push({ rule: 'preRate-null-when-preN-0', detail: '分母为0时应为 null' });
  const rz = get('external.items.margin.rzBalance'), rq = get('external.items.margin.rqBalance'),
    tot = get('external.items.margin.totalBalance');
  if (fin(rz) && fin(rq) && fin(tot) && Math.abs(tot - rz - rq) > 1)
    issues.push({ rule: 'totalBalance=rz+rq', detail: `${tot}≠${rz}+${rq}` });
  const cap = get('summary.capital'), mkt = get('summary.market'), pp = get('summary.positionPct');
  if (fin(cap) && cap > 0 && fin(mkt) && fin(pp) && Math.abs(pp - mkt / cap * 100) > 0.11)
    issues.push({ rule: 'positionPct=market/capital*100', detail: `positionPct=${pp} 复核=${(mkt / cap * 100).toFixed(2)}` });
  if (get('hasMore') === false && (get('nextCursor') != null || get('nextEnd') != null))
    issues.push({ rule: 'hasMore-false=>cursor-null', detail: '无下一页时游标应为 null' });
  if (get('hasMore') === true && get('nextCursor') == null && get('nextEnd') == null &&
      specs.some(s => ['nextCursor', 'nextEnd'].includes(tailKey(s.path))))
    issues.push({ rule: 'hasMore-true=>cursor-present', detail: '有下一页但游标缺失' });
  const pending = get('stats.pending'), list = get('list');
  if (fin(pending) && Array.isArray(list) && pending !== list.length)
    issues.push({ rule: 'pending=list.length', detail: `pending=${pending} 行数=${list.length}` });
  // batch69 P2-A 跨字段: 冻结/保留/预封一致性
  if (get('snapshotRetained') === true && get('snapshotDay') == null && get('day') == null)
    issues.push({ rule: 'snapshotRetained=>snapshotDay', detail: '保留快照须有快照日' });
  if (get('freezeUnavailable') === true && rows && rows.length === 0 && ctx.claimEmpty === true)
    issues.push({ rule: 'freezeUnavailable-not-empty', detail: '冻结不可用不得判真实空池' });
  if (pre == null && rate != null)
    issues.push({ rule: 'preRate-null-when-preN-missing', detail: 'preN缺失时preRate应为null' });
  const dayV=get('day'), snapV=get('snapshotDay');
  if (dayV != null && snapV != null && String(dayV).replace(/-/g,'').slice(0,8) !== String(snapV).replace(/-/g,'').slice(0,8))
    issues.push({ rule: 'day=snapshotDay', detail: `${dayV}≠${snapV}` });
  if (rows && rows.length) {
    const codes=rows.map(r=>r?.code).filter(c=>typeof c==='string');
    if (codes.length !== new Set(codes).size)
      issues.push({ rule: 'row-code-unique', detail: '行code重复' });
  }
  if (get('marketFrozen') === true && ctx.claimLive === true)
    issues.push({ rule: 'frozen-not-live', detail: '冻结快照不得声称实时' });
  return { ok: issues.length === 0, issues };
}

// 语义渲染：类型异常不展示原值；敏感只显脱敏；缺失显—；过期带标注。
export function semanticFieldView(payload, specs, ctx = {}, getPathFn) {
  const get = getPathFn || ((obj, path) => {
    let cur = obj;
    for (const part of String(path).split('.')) {
      if (cur == null) return undefined;
      const spread = part.endsWith('[]'), key = spread ? part.slice(0, -2) : part;
      cur = key ? cur[key] : cur;
      if (spread) {
        if (!Array.isArray(cur)) return undefined;
        // 末段 [] 返回数组本身；中间 [] 由调用方 getPath 处理，此处简化为首行展开
        cur = cur;
      }
    }
    return cur;
  });
  const setCheck = validateFieldSet(payload && typeof payload === 'object' ? payload : {}, specs || [], ctx);
  return (Array.isArray(specs) ? specs : []).map(spec => {
    const value = get(payload && typeof payload === 'object' ? payload : {}, spec.path);
    const v = validateFieldValue(spec, value, ctx);
    const present = value !== undefined && value !== null;
    let text;
    if (v.meta.sensitive) text = present ? maskSensitiveValue(value) : '—';
    else if (v.state === 'missing') text = '—';
    else if (v.state === 'invalid') text = `⚠异常（${v.issues[0]}）`;
    else if (Array.isArray(value)) text = value.length === 0 ? '0 行（真实空）' : `${value.length} 行`;
    else if (typeof value === 'object') text = '（对象，见详情）';
    else text = value === '' ? '（空字符串）' : redactText(String(value));
    if (v.state === 'stale') text += '（已过期）';
    if (v.state === 'future') text += '（时点异常）';
    return {
      id: spec.id, path: spec.path, label: spec.label, present,
      text, state: v.state, valid: v.valid, issues: v.issues,
      unit: v.meta.unit, meaning: v.meta.meaning, source: v.meta.source,
      calc: v.meta.calc, type: v.meta.type, freshness: v.meta.freshness,
      level: v.meta.level, setIssues: setCheck.issues,
    };
  });
}

export function fieldSemanticSummary(specs = []) {
  const metas = specs.map(fieldSemantic);
  return {
    total: metas.length,
    registryTyped: metas.filter(m => m.typeSource === 'registry').length,
    meaningKnown: metas.filter(m => m.meaningSource === 'dictionary').length,
    sensitive: metas.filter(m => m.sensitive).length,
    level: 'partial',
    note: '字段渲染语义（类型/单位/时效/跨字段复核）已挂载；后端数值真伪与写路由实发未验，不冒充 full',
  };
}
