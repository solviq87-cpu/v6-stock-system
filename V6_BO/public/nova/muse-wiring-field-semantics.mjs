import { retiredOwnerItem, retiredOwnerField } from './muse-wiring-permissions.mjs';
// 字段语义层（306/FD235 深化）：给每个 FD 字段挂来源/计算逻辑/业务含义/类型/单位/时效，
// 渲染前校验类型、值域、单位与时效；类型异常不展示原值冒充正常，缺失显—不填零。
// 类型真源：registry FIELD_BINDINGS（268 条契约，235 条 FD 全部命中）；未命中时按路径推断并标注 inferred。
// 口径：本层只校验前端可判的语义（类型/值域/跨字段复核/时效），后端数值真伪未验，层级最高 partial。
import { isSixRulePage, sixRulePageIssue } from './muse-p2a-fdget158.mjs';
import { FIELD_BINDINGS } from './muse-wiring-registry.mjs';
import { isSensitiveKey, maskSensitiveValue, redactText } from './muse-wiring-sensitive.mjs';
// ARCH-H1 整改：终态判定接判定真源，不再豁免自判 success——
// 信封拒绝/模拟载荷（ok:false、status:'error'、meta.ok:false、
// locked 非布尔等）一律 success:false，见 payloadTerminalState。
import { presealRateIssue, payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';

const REG = new Map(FIELD_BINDINGS.map(f => [`${f.method} ${f.path} ${f.field}`, f]));
const fin = v => typeof v === 'number' && Number.isFinite(v);
export const tailKey = path => String(path ?? '').split('.').pop()?.replace(/\[\]$/, '') ?? '';

// 路径尾名 -> [业务含义, 单位, 计算逻辑]。未收录尾名用通用说明并标 meaningSource=inferred。
const MEANING = {
  count: ['本池/本次返回的条目数', '条', '应等于同包 items/candidates 行数（分页时为本页行数），前端跨字段复核'],
  shown: ['本次实际展示条数', '条', '应 ≤ count 且等于展示行数，前端复核'],
  sentToday: ['今日已发送条数', '条', '后端按自然日统计，前端不重算'],
  totalScanned: ['本轮实际扫描股票数', '只', '六条件页可大于命中股数，按真实扫描回执复核'],
  totalStocks: ['六条件页命中股票总数', '只', '仅此快照的命中股数，不代表名册总数'],
  totalSignals: ['本轮命中信号总数', '条', '六条件页逐股 hit 条数之和，分页只核本页下界'],
  sealedN: ['已封板家数', '只', '后端统计，前端不重算'],
  preN: ['封板前发现家数', '只', '后端统计，前端不重算'],
  preRate: ['封板前发现占比', '%', 'preN/sealedN×100，前端可复核（分母为 0 时应为 null）'],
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
  sessionRole: ['会话角色', '本人 edit', '权限判定真源之一'],
  role: ['角色', '本人 edit', '权限判定真源之一'],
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

// Exact contracts only. A same-named property on a different route cannot
// inherit these units, timing rules or the meaning of a gateway receipt.
const SOURCE_FIELDS = new Map([
  // stock-measurements.chartSeries, kline-read-pagination.paginateKlineRows
  ...['open','close','high','low'].map((key,i) => ['GET /api/kline rows[].' + key,
    ['K 线' + ['开盘价','收盘价','最高价','最低价'][i], '元/股',
     '沿用返回周期与复权口径，不作为即时报价']]),
  ['GET /api/kline n', ['本页 K 线条数','条','按实际返回行数核对，非请求上限或历史总数']],
  // quote-observation-view.klineObservation
  ['GET /api/kline dataQuality.priceBasis', ['历史价格口径','标识','前复权和未复权不可混算，未核实不推断']],
  ['GET /api/kline dataQuality.quoteAt', ['历史日线的实时报价时间占位','null','必须为空，日线接收时间不能作为实时报价时点']],
  // server.js GET /api/analyze and POST /api/test-push
  ...[5,10,20].map(n => ['GET /api/analyze ma.ma' + n,
    [n + ' 日均线','元/股','取同一行情口径的收盘均线，核对 asOf 与历史来源，空值不补零']]),
  ['GET /api/analyze paperHidden', ['模拟盘成交层不可见说明','文本','权限提示不代表空仓或无成交']],
  ['POST /api/test-push gatewayStatus', ['通道网关受理状态','枚举','受理不等于用户实收，未知时先核对，不自动重推']],
  ['POST /api/test-push channel', ['通道自检名称','文本','仅标明本次自检通道，不能证明送达']],
  ['POST /api/test-push mask', ['自检目标的脱敏摘要','脱敏文本','仅使用后端脱敏摘要，禁止拼接原始目标']],
  ['POST /api/test-push tip', ['自检结果说明','文本','结合网关回执解释失败或未知，不能替代送达证明']],
]);

export function fieldSemantic(spec = {}) {
  spec = spec && typeof spec === 'object' ? spec : {}; // batch79: null spec 不抛错
  const method = String(spec.method || 'GET').toUpperCase();
  const route = spec.route || spec.pathRoute || '';
  const path = spec.path || spec.field || '';
  const retired = retiredOwnerItem(spec.id) || retiredOwnerField(route, path);
  const reg = REG.get(`${method} ${route} ${path}`);
  const tail = tailKey(path);
  const m = SOURCE_FIELDS.get(`${method} ${route} ${path}`) ?? MEANING[tail];
  const sensitive = ['token','ticket','otpToken','resetToken','password','secret','apiKey'].includes(tail) ||
    (isSensitiveKey(tail) && !/^(has|is)[A-Z_]/.test(tail) && !['sessionRole','closeSession','boundPhone','masked','role'].includes(tail));
  return {
    id: spec.id ?? null, method, route, path, tail,
    source: `${method} ${route} → ${path}`,
    meaning: retired ? '原共享字段已撤销，仅保留历史编号' : m ? m[0] : `${tail}（后端字段，含义未收录，按原值展示不作判定）`,
    meaningSource: retired ? 'retired' : m ? 'dictionary' : 'inferred',
    unit: m ? m[1] : '—',
    calc: retired ? '不执行，不计通过' : m ? m[2] : '后端返回原值，前端不重算',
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

// 单值校验：返回 {state: ok|ok-null|missing|invalid|stale|future, valid, present, nullValue, issues[], meta}
// batch70 三态：undefined=missing（present=false,nullValue=false）；契约允许的 null=ok-null
// （valid=true 但 present=false,nullValue=true，与缺失可区分）；不允许的 null=missing+nullValue=true。
export function validateFieldValue(spec, value, ctx = {}) {
  ctx = ctx && typeof ctx === 'object' ? ctx : {};
  const meta = fieldSemantic(spec);
  const t = String(meta.type ?? '').trim(), tail = meta.tail;
  const typeTokens = t.split('|').map(v => v.trim()).filter(Boolean);
  const issues = [];
  const done = (state, patch = {}) => ({
    state, valid: state === 'ok' || state === 'ok-null',
    present: patch.present ?? !['missing', 'ok-null'].includes(state),
    nullValue: patch.nullValue ?? state === 'ok-null',
    issues: patch.issues ?? issues, meta,
    ...(patch.counts ? { counts: patch.counts } : {}),
  });
  if (retiredOwnerItem(meta.id) || retiredOwnerField(meta.route,meta.path))
    return done('retired',{present:false,issues:['原共享字段已撤销，不计通过']});
  if (value === undefined)
    return done('missing', { present: false, nullValue: false, issues: ['字段值缺失'] });
  if (value === null) {
    if (t === 'null' || typeTokens.includes('null'))
      return done('ok-null', { present: false, nullValue: true, issues: [] });
    return done('missing', { present: false, nullValue: true, issues: ['字段值为 null，但类型契约不允许 null'] });
  }
  if (typeof value === 'number' && Number.isNaN(value))
    return done('invalid', { present: true, nullValue: false, issues: ['字段值为 NaN'] });
  // 数组标量（rows[].volume / items[].…quote）整组传入时逐值聚合，missing 不吞成 ok
  if (Array.isArray(value) && String(spec?.path ?? '').includes('[]') && !String(spec?.path ?? '').endsWith('[]'))
    return validateFieldValues(spec, value, ctx);
  // 恒定契约值
  if (t === 'false' && !Object.is(value, false)) issues.push(`契约恒 false，实际 ${typeof value}`);
  if (t === 'true' && value !== true) issues.push(`契约恒 true，实际 ${typeof value}`);
  if (t === '1' && value !== 1) issues.push('契约恒 1（快照结构版本），结构已变更');
  if (t === '20' && value !== 20) issues.push('契约恒 20（关注上限）');
  if (t === '5 minutes' && value !== 5) issues.push('契约恒 5 分钟');
  if (t === 'null' && value !== null) issues.push('契约恒 null，出现非空值须核来源');
  if (issues.length) return done('invalid');
  if (t === 'false' || t === 'true' || t === '1' || t === '20' || t === '5 minutes') return done('ok');

  if (typeTokens.includes('observation')) {
    // batch70 quote（FD182/191/200/209/229/238）：observation|null 必须是普通对象，
    // 内价/时点/来源只认现有字段 price/at/source，至少一个存在且合理，出现者皆须合理，坏对象 invalid。
    const proto = value && typeof value === 'object' ? Object.getPrototypeOf(value) : undefined;
    const plain = typeof value === 'object' && !Array.isArray(value) &&
      (proto === Object.prototype || proto === null);
    if (!plain) issues.push('observation 必须为普通对象');
    else {
      const own = k => Object.prototype.hasOwnProperty.call(value, k) && value[k] !== undefined;
      if (!own('price') && !own('at') && !own('source'))
        issues.push('observation 至少需要 price、at、source 之一');
      if (own('price') && !(fin(value.price) && value.price > 0))
        issues.push('observation.price 必须为有限正数');
      if (own('at') && !(fin(value.at) && value.at > 0) &&
          !(typeof value.at === 'string' && value.at.trim() !== '' && Number.isFinite(Date.parse(value.at))))
        issues.push('observation.at 必须为有限正数 epoch ms 或可解析 ISO 时间字符串');
      if (own('source') && !(typeof value.source === 'string' && value.source.trim() !== ''))
        issues.push('observation.source 必须为非空字符串');
    }
  } else if (t.includes('boolean') || t.startsWith('boolean')) {
    if (typeof value !== 'boolean') issues.push(`应为布尔，实际 ${typeof value}`);
  } else if (t.includes('integer') || tail === 'count' || tail === 'shown' || tail === 'sentToday') {
    if (!Number.isSafeInteger(value)) issues.push(`应为整数，实际 ${typeof value === 'number' ? value : typeof value}`);
    else if (value < 0 && !/profit/.test(tail)) issues.push('计数/版本不得为负');
  } else if (t === 'symbol' || tail === 'code') {
    if (!/^\d{6}$/.test(String(value)) || typeof value !== 'string') issues.push('应为六位数字字符串代码');
  } else if (t === 'price condition, may be omitted' && tail === 'condition') {
    // FD161/165 use the stored watch condition, not a scalar stock price.
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).length !== 4 ||
        !['direction','price','approachDistance','expiresAt'].every(k => Object.hasOwn(value,k)) ||
        !['above','below'].includes(value.direction) || !fin(value.price) || value.price <= 0 ||
        !fin(value.approachDistance) || value.approachDistance < 0 || value.approachDistance >= value.price ||
        !Number.isSafeInteger(value.expiresAt) || value.expiresAt <= 0 || !fin(new Date(value.expiresAt).getTime()))
      issues.push('自选价格条件的方向、价格、接近距离或到期时间无效');
  } else if (t.includes('price') || tail === 'price') { // batch79: 无注册表类型时 price 负/零此前 ok
    if (!fin(value) || value <= 0) issues.push('价格应为正数，缺价应为 null');
  } else if (t.includes('percentage points') || tail === 'preRate' || tail === 'upRatio' || tail === 'pct' || tail.endsWith('Pct')) {
    if (!fin(value)) issues.push('百分比应为有限数');
    else if (['pct', 'changePct', 'pctChange'].includes(tail) && Math.abs(value) > 35) issues.push('单日涨跌幅超出 ±35% 合理域'); // batch79/80: pct/changePct=999 此前 ok
    else if ((tail === 'preRate' || tail === 'upRatio' || tail === 'positionPct' ||
        // batch82: 胜率/命中率类百分比此前 150/-1 仍 ok
        ['winRatePct', 'hitRatePct', 'successRatePct'].includes(tail)) &&
        (value < 0 || value > 100))
      issues.push('占比应在 0–100');
    else if (value < -100 || value > 1000) issues.push('百分比超出合理值域');
  } else if (t.includes('CNY') || ['capital', 'market', 'profit', 'rzBalance', 'rqBalance', 'totalBalance', 'amount'].includes(tail)) {
    if (!fin(value)) issues.push('金额应为有限数（元）');
    else if (value < 0 && tail !== 'profit') issues.push('金额不得为负');
  } else if (t.includes('YYYYMMDD') || tail === 'snapshotDay' || tail === 'nextEnd') {
    if (value !== '' && !isDay8(value)) issues.push('应为合法 YYYYMMDD 日期');
  } else if (tail === 'volume') { // batch79: volume 负数此前 ok
    if (!fin(value) || value < 0) issues.push('成交量应为非负有限数');
  } else if (t.includes('YYYY-MM-DD') || t === 'date string' || t === 'last bar date' ||
             ['date', 'day', 'tradeDate'].includes(tail)) { // batch79: 2026-02-30 此前 ok
    if (value !== '' && !isDay10(value) && !isDay8(value)) issues.push('应为合法日期');
    // batch81: 数据所属日/交易日在未来此前 ok(上海今日为界)
    else if (value !== '' && ['date', 'tradeDate'].includes(tail)) {
      const d = String(value).replaceAll('-', '');
      const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10).replaceAll('-', '');
      if (d > today) issues.push('数据日期在未来');
    }
  } else if (t.includes('epoch ms') || ['generatedAt', 'observedAt', 'at'].includes(tail)) {
    if (!fin(value) || value <= 0) issues.push('应为 epoch ms 正数');
  } else if (t === 'seconds' || tail === 'expiresIn' || tail === 'resendAfter') {
    if (!fin(value) || value < 0) issues.push('秒数应为非负数');
  } else if (t === '1 | 2 | 3') {
    if (![1, 2, 3].includes(value)) issues.push('优先级应为 1/2/3');
  } else if (t.includes('edit | view')) {
    if (value!=='edit') issues.push('角色应为本人 edit');
  } else if (t.includes('masked')) {
    if (typeof value !== 'string' || !value.includes('*')) issues.push('应为脱敏字符串（含 *），原值不得展示');
  } else if (['candidate', 'holding', 'signal', 'observation', 'window', 'delivery'].includes(t) ||
             spec?.path?.endsWith('[]')) {
    if (!Array.isArray(value) && typeof value !== 'object') issues.push('应为数组/对象行');
  } else if (t.includes('object') || t.includes('preferences') || t.includes('settings') || t.includes('ranges')) {
    if (typeof value !== 'object' || Array.isArray(value)) issues.push('应为对象');
  } else if (t.includes('string') || t === 'digest' || t === 'request id' || t.includes('opaque')) {
    if (typeof value !== 'string') issues.push(`应为字符串，实际 ${typeof value}`);
  } else if (t.includes('number') || t === 'number') {
    if (!fin(value)) issues.push('应为有限数');
    else if ((tail === 'volume' || tail === 'amount') && value < 0) issues.push('量/额不得为负');
  } else if (['marketCap', 'floatMarketCap', 'totalMarketCap', 'shares',
      'floatShares', 'totalShares'].includes(tail)) {
    // batch80: 市值/股本负数此前 ok
    if (!fin(value) || value < 0) issues.push('市值/股本应为非负有限数');
  } else if (tail === 'rank') {
    if (!Number.isSafeInteger(value) || value < 1) issues.push('排名应为正整数');
  } else if (tail === 'month' || tail === 'hour' ||
      tail === 'minute' || tail === 'second') {
    const max = tail === 'month' ? 12 : tail === 'hour' ? 23 : 59;
    const min = tail === 'month' ? 1 : 0;
    if (!Number.isSafeInteger(value) || value < min || value > max)
      issues.push(`${tail} 超出合法范围 ${min}–${max}`);
  } else if (tail === 'time') {
    // batch80: time=99:99 此前 ok
    if (typeof value !== 'string' ||
        !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value.trim()))
      issues.push('应为合法 HH:MM[:SS] 时刻');
  } else if (['updatedAt', 'createdAt'].includes(tail)) {
    // batch80: 更新/创建时间在未来或垃圾此前 ok(5 分钟时钟偏差容忍)
    const tms = fin(value) ? value
      : typeof value === 'string' ? Date.parse(value) : NaN;
    if (!Number.isFinite(tms) || tms <= 0) issues.push('应为可解析时点');
    else if (tms > Date.now() + 5 * 60000) issues.push('时点在未来');
  } else if (tail === 'timestamp') {
    const tms = fin(value) ? (value < 1e11 ? value * 1000 : value) : NaN;
    if (!Number.isFinite(tms) || tms <= 0) issues.push('应为 epoch 时点正数');
    else if (tms > Date.now() + 5 * 60000) issues.push('时点在未来');
  } else if (['open', 'close', 'high', 'low', 'prevClose', 'limitUp',
      'limitDown'].includes(tail)) {
    // batch81: OHLC/前收/涨跌停价非正此前 ok(price 已判,同类价漏判)
    if (!fin(value) || value <= 0) issues.push('价格应为正数，缺价应为 null');
  } else if (tail === 'amplitude' || tail === 'amplitudePct') {
    if (!fin(value) || value < 0 || value > 100) issues.push('振幅应在 0–100');
  } else if (tail === 'volumeRatio') {
    if (!fin(value) || value < 0) issues.push('量比应为非负有限数');
  } else if (['winRate', 'hitRate', 'successRate', 'rsi', 'rsi6', 'rsi12',
      'rsi14', 'rsi24'].includes(tail)) {
    // batch82: 胜率/命中率/RSI 此前 150/-1 仍 ok(均为 0–100 口径,
    // winRate 既有 0.8 与 62.5 两种写法均在域内不误杀)
    if (!fin(value) || value < 0 || value > 100)
      issues.push(`${tail} 应在 0–100`);
  } else if (tail === 'page' || tail === 'pageSize' || tail === 'total' ||
      tail === 'year' || tail === 'quarter') {
    // batch82: page=0/-1、pageSize=0、total=-1、year=2999、quarter=5 此前 ok
    const range = { page: [1, 100000], pageSize: [1, 1000],
      total: [0, Number.MAX_SAFE_INTEGER], year: [1900, 2100],
      quarter: [1, 4] }[tail];
    if (!Number.isSafeInteger(value) || value < range[0] || value > range[1])
      issues.push(`${tail} 超出合法范围 ${range[0]}–${range[1]}`);
  } else if (tail === 'weekday') {
    if (!Number.isSafeInteger(value) || value < 0 || value > 7)
      issues.push('weekday 应为 0–7 整数');
  } else if (['url', 'href', 'link'].includes(tail)) {
    // batch81: javascript:/data: 链接此前 ok,渲染成 href 即脚本注入
    // batch82: 协议相对 //host、无主机 http://、含空格主机此前 ok,
    // 渲染成 href 可跳外站/坏链;相对路径与 http(s)://host 不误杀
    if (typeof value !== 'string' || value.trim() === '' ||
        /\s/.test(value.trim()) ||
        /^(javascript|data|vbscript):/i.test(
          value.replace(/[\s\u0000-\u0020]+/g, '')) ||
        value.trim().startsWith('//') ||
        (/^https?:/i.test(value.trim()) &&
          !/^https?:\/\/[^\s/]+/i.test(value.trim())))
      issues.push('链接应为 http/https 或相对路径字符串');
  } else if (t.includes(' | ')) {
    const opts = t.split('|').map(s => s.trim()).filter(s => s !== 'null');
    if (opts.length && opts.every(o => /^[a-z][a-z-]*$/.test(o)) && !opts.includes(String(value)))
      issues.push(`应为枚举 ${opts.join('/')}`);
  }
  // 数组标量整组已在入口走 validateFieldValues 聚合（missing 不跳过、不吞成 ok）
  if (issues.length) return done('invalid');
  // 单位校验：调用方声明单位与字段单位不一致即异常（防股/手、元/万元混用）
  if (ctx.unit && meta.unit !== '—' && !meta.unit.includes(ctx.unit) && ctx.unit !== meta.unit) {
    issues.push(`单位不一致：字段 ${meta.unit}，调用方 ${ctx.unit}`);
    return done('invalid');
  }
  // 时效校验
  const now = fin(ctx.now) ? ctx.now : null;
  // stamp 候选：时点字段本身 / quote 对象内 at / ctx 报价或生成时点；普通数值字段不当时点
  const stamp = fin(value) && ['generatedAt', 'observedAt', 'at', 'asOf'].includes(tail) ? value
    : value && typeof value === 'object' && fin(value.at) ? value.at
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

// 数组标量聚合（batch70）：逐值校验，优先级 invalid>missing>future>stale>全ok-null>ok；
// 任一 missing 绝不吞成 ok，present=任一元素有值，全 null 时 present=false/nullValue=true。
export function validateFieldValues(spec, values, ctx = {}) {
  if (!Array.isArray(values)) return validateFieldValue(spec, values, ctx);
  const meta = fieldSemantic(spec);
  if (retiredOwnerItem(meta.id) || retiredOwnerField(meta.route,meta.path))
    return validateFieldValue(spec,undefined,ctx);
  const counts = { total: values.length, ok: 0, okNull: 0, missing: 0, invalid: 0, stale: 0, future: 0 };
  if (values.length === 0)
    return { state: 'missing', valid: false, present: false, nullValue: false, issues: ['空数组无行值'], meta, counts };
  const rows = values.map((value, index) => ({ index, result: validateFieldValue(spec, value, ctx) }));
  for (const { result } of rows) {
    if (result.state === 'ok') counts.ok += 1;
    else if (result.state === 'ok-null') counts.okNull += 1;
    else if (result.state === 'missing') counts.missing += 1;
    else if (result.state === 'future') counts.future += 1;
    else if (result.state === 'stale') counts.stale += 1;
    else counts.invalid += 1;
  }
  const state = counts.invalid ? 'invalid' : counts.missing ? 'missing'
    : counts.future ? 'future' : counts.stale ? 'stale'
    : counts.okNull === counts.total ? 'ok-null' : 'ok';
  const issues = [];
  for (const { index, result } of rows) {
    if (result.state === 'ok' || result.state === 'ok-null') continue;
    if (result.issues?.length) for (const i of result.issues) issues.push(`第${index + 1}行：${i}`);
    else issues.push(`第${index + 1}行：${result.state}`);
  }
  return {
    state, valid: state === 'ok' || state === 'ok-null',
    present: rows.some(({ result }) => result.present === true),
    nullValue: values.every(v => v === null),
    issues, meta, counts,
  };
}

// 整包终态（batch70）：locked/freezeUnavailable/snapshotRetained旧日/boardFallback 明确终态、
// 默认不报成功（success=false/degraded=true）。字段本身可 valid，但整包 ok/success 不通过。
// snapshotRetained 已证明同日不阻断（reasons 记 retained-same-day）；无参考日无法证明同日按旧日降级。
export function payloadTerminalState(payload, ctx = {}) {
  ctx = ctx && typeof ctx === 'object' ? ctx : {};
  // batch79: null/标量/数组载荷此前 state=ok success=true 假成功
  if (!payload || typeof payload !== 'object' || Array.isArray(payload))
    return { state: 'missing', success: false, degraded: true, reasons: ['payload-missing'] };
  const body = payload;
  const reasons = [];
  // batch79: generatedAt 垃圾/未来时点此前终态 ok
  let generatedBad = false;
  if (body.generatedAt != null && body.generatedAt !== '') {
    const g = body.generatedAt;
    const t = fin(g) ? g : typeof g === 'string' ? Date.parse(g) : NaN;
    const now = fin(ctx.now) ? ctx.now : Date.now();
    if (!Number.isFinite(t) || t <= 0) { generatedBad = true; reasons.push('generatedAt-invalid'); }
    else if (t > now + 5 * 60000) { generatedBad = true; reasons.push('generatedAt-in-future'); }
  }
  const normDay = v => {
    if (v === undefined || v === null || v === '') return undefined;
    const raw = String(v).trim();
    if (isDay8(raw)) return raw;
    if (isDay10(raw)) return raw.replaceAll('-', '');
    return undefined;
  };
  // ARCH-H1：先过判定真源。locked:'locked' 等非布尔锁、嵌套拒绝、
  // 模拟标记此前被自判终态放行 success:true，现一律降级不报成功。
  // 业务行 status/code 等真源已豁免的形态不受影响（口径同真源）。
  const rejection = payloadRejection(body);
  const simulated = simulatedMarker(body);
  if (rejection) reasons.push(`payload-rejected:${rejection}`);
  if (simulated) reasons.push('simulated-payload');
  const locked = body.locked === true || rejection === 'locked';
  const freezeUnavailable = body.freezeUnavailable === true;
  const boardFallback = body.boardFallback === true;
  let retainedStale = false;
  if (body.locked === true) reasons.push('locked');
  if (freezeUnavailable) reasons.push('freeze-unavailable');
  if (body.snapshotRetained === true) {
    const snap = normDay(body.snapshotDay);
    const ref = normDay(ctx.tradeDay ?? body.day ?? body.marketClock?.day);
    if (!snap) { retainedStale = true; reasons.push('snapshot-retained-stale：snapshotDay 缺失或不可规范化'); }
    else if (!ref) { retainedStale = true; reasons.push('snapshot-retained-stale：无参考日，无法证明与参考日同日'); }
    else if (snap !== ref) { retainedStale = true; reasons.push(`snapshot-retained-stale：snapshotDay=${snap}，referenceDay=${ref}`); }
    else reasons.push('retained-same-day');
  }
  if (boardFallback) reasons.push('board-fallback');
  const state = locked ? 'locked'
    : rejection ? (rejection === 'stale' ? 'stale' : 'rejected')
    : simulated ? 'simulated'
    : freezeUnavailable ? 'freeze-unavailable'
    : retainedStale ? 'snapshot-retained-stale' : boardFallback ? 'board-fallback'
    : generatedBad ? 'invalid' : 'ok';
  const success = state === 'ok';
  return { state, success, degraded: !success, reasons };
}

// 跨字段复核：count/items、totalScanned/totalStocks、preRate、totalBalance、positionPct、hasMore/cursor、pending/list
export function validateFieldSet(payload = {}, specs = [], ctx = {}) {
  ctx = ctx && typeof ctx === 'object' ? ctx : {};
  // batch79: payload=null/specs=null 此前整包 ok 或抛错
  const payloadBad = payload === null ||
    (payload != null && (typeof payload !== 'object' || Array.isArray(payload)));
  const specsBad = !Array.isArray(specs);
  if (specsBad) specs = [];
  payload = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
  const byPath = new Map();
  const headIssues = [];
  if (payloadBad) headIssues.push({ rule: 'payload-present', detail: '载荷缺失/非对象，不报成功', fields: [] });
  if (specsBad) headIssues.push({ rule: 'specs-array', detail: '字段规格非数组', fields: [] });
  const get = p => p.split('.').reduce((o, k) => (o == null ? undefined : o[k.replace(/\[\]$/, '')]), payload);
  for (const s of specs) byPath.set(s.path, get(s.path));
  const issues = [...headIssues];
  const rowsOf = (...ps) => { for (const p of ps) { const v = get(p); if (Array.isArray(v)) return v; } return null; };
  const count = get('count'), rows = rowsOf('items', 'candidates', 'log');
  if (fin(count) && rows && count !== rows.length && !ctx.paged)
    issues.push({ rule: 'count=items.length', detail: `count=${count} 行数=${rows.length}`, fields: ['count', 'items', 'candidates', 'log'] });
  const shown = get('shown');
  if (fin(shown) && fin(count) && shown > count)
    issues.push({ rule: 'shown<=count', detail: `shown=${shown} count=${count}`, fields: ['shown', 'count'] });
  const ts = get('totalScanned'), tst = get('totalStocks'), tsg = get('totalSignals');
  if (isSixRulePage(payload)) {
    const problem = sixRulePageIssue(payload);
    if (problem?.state === 'invalid')
      issues.push({ rule: 'six-rule-page', detail: problem.issue, fields: [problem.field] });
  } else if (fin(ts) && fin(tst) && ts > tst) issues.push({ rule: 'totalScanned<=totalStocks', detail: `${ts}>${tst}`, fields: ['totalScanned', 'totalStocks'] });
  if (fin(tsg) && rows && tsg < rows.length) issues.push({ rule: 'totalSignals>=items.length', detail: `${tsg}<${rows.length}`, fields: ['totalSignals', 'items'] });
  const sealed = get('sealedN'), pre = get('preN'), rate = get('preRate');
  const rateIssue=presealRateIssue(sealed,pre,rate);
  if(rateIssue)issues.push({rule:'preRate=preN/sealedN*100',detail:rateIssue,fields:['preRate','sealedN','preN']});
  const rz = get('external.items.margin.rzBalance'), rq = get('external.items.margin.rqBalance'),
    tot = get('external.items.margin.totalBalance');
  if (fin(rz) && fin(rq) && fin(tot) && Math.abs(tot - rz - rq) > 1)
    issues.push({ rule: 'totalBalance=rz+rq', detail: `${tot}≠${rz}+${rq}`, fields: ['totalBalance', 'rzBalance', 'rqBalance'] });
  const cap = get('summary.capital'), mkt = get('summary.market'), pp = get('summary.positionPct');
  if (fin(cap) && cap > 0 && fin(mkt) && fin(pp) && Math.abs(pp - mkt / cap * 100) > 0.11)
    issues.push({ rule: 'positionPct=market/capital*100', detail: `positionPct=${pp} 复核=${(mkt / cap * 100).toFixed(2)}`, fields: ['positionPct', 'market', 'capital'] });
  if (get('hasMore') === false && (get('nextCursor') != null || get('nextEnd') != null))
    issues.push({ rule: 'hasMore-false=>cursor-null', detail: '无下一页时游标应为 null', fields: ['hasMore', 'nextCursor', 'nextEnd'] });
  if (get('hasMore') === true && get('nextCursor') == null && get('nextEnd') == null &&
      specs.some(s => ['nextCursor', 'nextEnd'].includes(tailKey(s.path))))
    issues.push({ rule: 'hasMore-true=>cursor-present', detail: '有下一页但游标缺失', fields: ['hasMore', 'nextCursor', 'nextEnd'] });
  const pending = get('stats.pending'), list = get('list');
  if (fin(pending) && Array.isArray(list) && pending !== list.length)
    issues.push({ rule: 'pending=list.length', detail: `pending=${pending} 行数=${list.length}`, fields: ['pending', 'list'] });
  // batch69 P2-A 跨字段: 冻结/保留/预封一致性
  if (get('snapshotRetained') === true && get('snapshotDay') == null && get('day') == null)
    issues.push({ rule: 'snapshotRetained=>snapshotDay', detail: '保留快照须有快照日', fields: ['snapshotRetained', 'snapshotDay'] });
  if (get('freezeUnavailable') === true && rows && rows.length === 0 && ctx.claimEmpty === true)
    issues.push({ rule: 'freezeUnavailable-not-empty', detail: '冻结不可用不得判真实空池', fields: ['freezeUnavailable', 'items', 'count'] });
  if (get('locked') === true && rows && rows.length === 0 && ctx.claimEmpty === true)
    issues.push({ rule: 'locked-not-empty', detail: '锁页不得判真实空池/零命中', fields: ['locked', 'items', 'count'] });
  const dayV=get('day'), snapV=get('snapshotDay');
  if (dayV != null && snapV != null && String(dayV).replace(/-/g,'').slice(0,8) !== String(snapV).replace(/-/g,'').slice(0,8))
    issues.push({ rule: 'day=snapshotDay', detail: `${dayV}≠${snapV}`, fields: ['day', 'snapshotDay'] });
  if (rows && rows.length) {
    const codes=rows.map(r=>r?.code).filter(c=>typeof c==='string');
    if (codes.length !== new Set(codes).size)
      issues.push({ rule: 'row-code-unique', detail: '行code重复', fields: ['items', 'candidates', 'code'] });
  }
  if (get('marketFrozen') === true && ctx.claimLive === true)
    issues.push({ rule: 'frozen-not-live', detail: '冻结快照不得声称实时', fields: ['marketFrozen'] });
  // batch70 整包判定：valid=跨字段一致；success/ok 还须终态可报成功。
  // count 矛盾等矛盾 => valid/ok/success 全 false；locked/降级终态 valid 可 true 但 ok/success false。
  const valid = issues.length === 0;
  const terminal = payloadTerminalState(payload, ctx);
  const success = valid && terminal.success;
  return { ok: success, valid, state: !valid ? 'invalid' : terminal.state, success, terminal, issues };
}

// 语义渲染：类型异常不展示原值；敏感只显脱敏；缺失显—、合契约 null 显—（null，合契约）；过期带标注。
// batch70：数组标量逐值聚合（missing 不吞 ok/present）；跨字段矛盾提升相关字段 state=invalid/valid=false；
// 每行附 terminal/terminalState/success/setOk/setValid，降级终态默认不报成功。
export function semanticFieldView(payload, specs, ctx = {}, getPathFn) {
  ctx = ctx && typeof ctx === 'object' ? ctx : {};
  const root = payload && typeof payload === 'object' ? payload : {};
  const specList = Array.isArray(specs) ? specs : [];
  const defaultGet = (obj, path) => {
    const parts = String(path ?? '').split('.').filter(Boolean);
    const walk = (cur, i) => {
      if (i >= parts.length) return cur;
      if (cur == null) return undefined;
      const spread = parts[i].endsWith('[]'), key = spread ? parts[i].slice(0, -2) : parts[i];
      const next = key ? cur[key] : cur;
      if (!spread) return walk(next, i + 1);
      if (!Array.isArray(next)) return undefined;
      if (i === parts.length - 1) return next; // 末段 [] 返回数组本身
      return next.flatMap(item => {
        const v = walk(item, i + 1);
        return Array.isArray(v) ? v : [v];
      });
    };
    return walk(obj, 0);
  };
  const get = typeof getPathFn === 'function' ? getPathFn : defaultGet;
  const setCheck = validateFieldSet(root, specList, ctx);
  const terminal = setCheck.terminal;
  return specList.map(spec => {
    const value = get(root, spec.path);
    const isArrScalar = Array.isArray(value) && String(spec.path ?? '').includes('[]') &&
      !String(spec.path ?? '').endsWith('[]');
    const v = isArrScalar ? validateFieldValues(spec, value, ctx) : validateFieldValue(spec, value, ctx);
    const tail = v.meta.tail;
    const related = setCheck.issues.filter(i => Array.isArray(i.fields) && i.fields.includes(tail));
    let state = v.state, valid = v.valid;
    const rowIssues = [...v.issues];
    if (related.length) { // 整包矛盾提升到字段：只看 state/valid 的消费者也不假成功
      state = 'invalid'; valid = false;
      for (const i of related) if (!rowIssues.includes(i.detail)) rowIssues.push(i.detail);
    }
    let text;
    if (v.meta.sensitive) text = v.present ? maskSensitiveValue(value) : '—';
    else if (state === 'missing') text = '—';
    else if (state === 'ok-null') text = '—（null，合契约）';
    else if (state === 'invalid') text = `⚠异常（${rowIssues[0]}）`;
    else if (Array.isArray(value)) text = value.length === 0 ? '0 行（真实空）' : `${value.length} 行`;
    else if (typeof value === 'object') text = '（对象，见详情）';
    else text = value === '' ? '（空字符串）' : redactText(String(value));
    if (state === 'stale') text += '（已过期）';
    if (state === 'future') text += '（时点异常）';
    return {
      id: spec.id, path: spec.path, label: spec.label,
      present: v.present, nullValue: v.nullValue,
      text, state, valid, issues: rowIssues,
      success: valid && (state === 'ok' || state === 'ok-null') && setCheck.success === true,
      terminal, terminalState: terminal.state, setOk: setCheck.ok, setValid: setCheck.valid,
      ...(v.counts ? { counts: v.counts } : {}),
      unit: v.meta.unit, meaning: v.meta.meaning, source: v.meta.source,
      calc: v.meta.calc, type: v.meta.type, freshness: v.meta.freshness,
      level: v.meta.level, setIssues: setCheck.issues,
    };
  });
}

export function fieldSemanticSummary(specs = []) {
  const metas = (Array.isArray(specs) ? specs : []).map(fieldSemantic); // batch79: null 不抛错
  return {
    total: metas.length,
    registryTyped: metas.filter(m => m.typeSource === 'registry').length,
    meaningKnown: metas.filter(m => m.meaningSource === 'dictionary').length,
    retired: metas.filter(m => m.meaningSource === 'retired').length,
    sensitive: metas.filter(m => m.sensitive).length,
    level: 'partial',
    note: '字段渲染语义（类型/单位/时效/跨字段复核）已挂载；后端数值真伪与写路由实发未验，不冒充 full',
  };
}
