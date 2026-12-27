// 第五批：partial 剩余可独立项 + 候选入口完整业务链隔离驱动 + 双端模拟。
// 链路：市场→股票池→个股→K线/判断依据。fetchers 注入（隔离/真实由调用方决定），
// 本模块不发请求、不切生产。串股/旧行情/失败/锁定一律不显正常；代次守卫防旧覆盖新。
import { permissionFor, normalizeRole } from './muse-wiring-permissions.mjs';
import { stripSensitive, redactText } from './muse-wiring-sensitive.mjs';
import { NO_EVIDENCE_CARDS } from './muse-closure-batch4.mjs';
import { isMeaningfulValue, isNegativeBasisText, isStrictDateString, payloadRejection, simulatedMarker, todayShanghai } from './muse-wiring-state.mjs'; // 判定真源（死 import 已清）

const code6 = c => /^\d{6}$/.test(String(c ?? ''));
const fin = v => typeof v === 'number' && Number.isFinite(v);

/** 6 张无字段证据卡：不虚构字段，只做状态机校验（十态中的可判定子集）。 */
export function validateNoEvidenceCard(cardId, payload, { role } = {}) {
  try { return validateNoEvidenceCardInner(cardId, payload, { role }); }
  catch (e) { return { cardId, status: 'error',
    detail: redactText(e?.message || e), note: '回包校验异常不显正常' }; }
}
function validateNoEvidenceCardInner(cardId, payload, { role } = {}) {
  if (!NO_EVIDENCE_CARDS.includes(cardId))
    return { cardId, status: 'not-in-scope', note: '非无证据卡，走字段契约校验' };
  if (normalizeRole(role) === 'unknown')
    return { cardId, status: 'permission-denied', note: '未知角色默认拒绝' };
  if (payload == null) return { cardId, status: 'missing', note: '无回包不显正常' };
  if (typeof payload !== 'object' || Array.isArray(payload))
    return { cardId, status: 'invalid' };
  const rej = payloadRejection(payload);
  if (rej) return { cardId, status: rej, note: '锁定/拒绝/过期不显正常',
    detail: stripSensitive(payload.error ?? null) };
  if ('items' in payload && !Array.isArray(payload.items))
    return { cardId, status: 'invalid', note: 'items 非数组不判定正常' };
  if ('empty' in payload && typeof payload.empty !== 'boolean')
    return { cardId, status: 'invalid', note: 'empty 非布尔不判定正常' };
  const meaningfulItem = (v) => {
    if (typeof v === 'string') return isMeaningfulValue(v) && !isNegativeBasisText(v);
    if (typeof v === 'number') return Number.isFinite(v) && v !== 0;
    if (typeof v === 'boolean') return v === true;
    if (Array.isArray(v)) return v.some(meaningfulItem);
    if (v && typeof v === 'object')
      return !payloadRejection(v) && Object.values(v).some(meaningfulItem);
    return false;
  };

  if (!('items' in payload) && Object.is(payload.empty, false))
    return { cardId, status: 'missing', note: '声称非空但无 items 证据，不显正常' };
  if (!('items' in payload) && payload.empty === undefined)
    return { cardId, status: 'missing', note: '无 items 且无 empty 声明，无证据不显正常' };
  if (Array.isArray(payload.items) && payload.empty === true &&
      payload.items.some(meaningfulItem))
    return { cardId, status: 'invalid', note: 'empty:true 与有内容 items 矛盾，不显正常' };
  if (Array.isArray(payload.items) && Object.is(payload.empty, false) &&
      !payload.items.some(meaningfulItem))
    return { cardId, status: 'invalid', note: 'empty:false 与 items 全空矛盾，不显正常' };
  if (Array.isArray(payload.items) && payload.items.length > 0 &&
      !payload.items.some(meaningfulItem))
    return { cardId, status: 'empty', note: 'items 全为空项，不显正常有数据' };
  const empty = Array.isArray(payload.items) ? payload.items.length === 0
    : payload.empty === true;
  return { cardId, status: empty ? 'empty' : 'partial',
    note: '无字段契约，仅状态判定；字段级验收待主工程补契约', level: 'partial' };
}

const STEPS = [
  { id: 'market', route: '/api/state' },
  { id: 'pool', route: '/api/state' },
  { id: 'stock', route: '/api/kline' },
  { id: 'evidence', route: '/api/kline' },
];

/** 候选入口业务链驱动器。fetchers={market,pool,stock,evidence} 注入；
 *  每步校验权限、代码一致、时效；任一步失败整链不报正常，保留已走通步。 */
export function createCandidateChain(input = {}) {
  // batch94: null 入参此前读 .fetchers TypeError,降空配置如实
  // missing;fetchers 非普通对象降空;timeoutMs 天文值钳 60 秒
  // (setTimeout 溢出会立即超时误报)。
  // 05: 缺省 role 经 normalizeRole 为 unknown 默认拒绝，不冒充 view。
  let { fetchers = {}, role,
    expectedDate = todayShanghai(), now = () => Date.now(),
    timeoutMs = 8000 } =
    input && typeof input === 'object' && !Array.isArray(input)
      ? input : {};
  if (!fetchers || typeof fetchers !== 'object' || Array.isArray(fetchers))
    fetchers = {};
  if (typeof now !== 'function') now = () => Date.now();
  if (!(typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0)) timeoutMs = 8000;
  timeoutMs = Math.min(timeoutMs, 60000);
  if (!expectedDate) expectedDate = todayShanghai();
  const simulatedSnapshot = fetchers.simulated === true;
  let stockBars = null;
  let generation = 0;
  const r = normalizeRole(role);
  return {
    get generation() { return generation; },
    async run(input = {}) {
      const { poolId, code } =
        input && typeof input === 'object' && !Array.isArray(input)
          ? input : {};
      const gen = ++generation;
      const steps = []; let stockClose = null;
      const done = (status, extra = {}) => ({ status, generation: gen,
        simulated: simulatedSnapshot, countsAsReal: false,
        productionSwitch: false, steps, ...extra,
        note: '隔离驱动验证；真实回包/真机/正式入口集成未验' });
      if (!code6(code)) return done('rejected', { reason: '个股代码须六位' });
      if (expectedDate && (!/^\d{4}-\d{2}-\d{2}$/.test(expectedDate) ||
          new Date(expectedDate + 'T00:00:00Z').toISOString().slice(0, 10) !== expectedDate))
        return done('rejected', { reason: 'expectedDate 非法日历日' });
      if (typeof poolId !== 'string' || !poolId)
        return done('rejected', { reason: '股票池标识必填' });
      for (const step of STEPS) {
        const perm = permissionFor(r, 'GET', step.route);
        if (!perm.allowed) { steps.push({ id: step.id, status: 'permission-denied' });
          return done('permission-denied', { at: step.id }); }
        const fn = fetchers[step.id];
        if (typeof fn !== 'function') { steps.push({ id: step.id, status: 'missing' });
          return done('missing', { at: step.id, reason: 'fetcher 未注入，不假执行' }); }
        let payload;
        try {
          let timer;
          try {
            payload = await Promise.race([
              fn({ poolId, code }),
              new Promise((_, rej) => { timer = setTimeout(
                () => rej(new Error('fetcher timeout')), timeoutMs); }),
            ]);
          } finally { clearTimeout(timer); }
        }
        catch (e) { if (gen !== generation) return done('superseded',
            { reason: '已被新一轮驱动取代，旧结果不覆盖' });
          const to = /fetcher timeout/.test(String(e?.message || e));
          steps.push({ id: step.id, status: to ? 'timeout' : 'error' });
          return done(to ? 'timeout' : 'error', { at: step.id,
            reason: to ? `fetcher 超时（>${timeoutMs}ms）不永久 pending`
              : redactText(e?.message || e) }); }
        if (gen !== generation) return done('superseded',
          { reason: '已被新一轮驱动取代，旧结果不覆盖' });
        try {
        const rej = (payload && typeof payload === 'object' &&
          !Array.isArray(payload)) ? payloadRejection(payload) : null;
        if (payload == null || typeof payload !== 'object' ||
            Array.isArray(payload) || rej) {
          const st = rej ?? 'invalid';
          steps.push({ id: step.id, status: st });
          return done(st, { at: step.id,
            reason: '锁定/过期/拒绝/残缺回包不显正常' });
        }
        // 回包 simulated/dryRun/provenance=simulated：如实标 simulated，不报 partial-ok
        const hasSimulated = (v) => simulatedMarker(v);
        if (hasSimulated(payload)) {
          steps.push({ id: step.id, status: 'simulated' });
          return done('simulated', { at: step.id, simulated: true,
            reason: '回包为模拟数据，不报 partial-ok、不计真实' });
        }
        const dateFields = [payload.date, payload.tradeDate, payload.asOf]
          .filter((v) => v != null);
        const declaredDate = dateFields[0];
        if (dateFields.some((v) => !isStrictDateString(v))) {
          steps.push({ id: step.id, status: 'invalid' });
          return done('invalid', { at: step.id, reason: '回包日期格式非法（含垃圾后缀），不显正常' });
        }
        if (expectedDate && dateFields.some((v) =>
            String(v).slice(0, 10) !== expectedDate)) {
          steps.push({ id: step.id, status: 'stale' });
          return done('stale', { at: step.id,
            reason: '回包多日期字段与期望日不一致（含矛盾旧日期）' });
        }
        if (expectedDate && !declaredDate &&
            step.id === 'market') {
          steps.push({ id: step.id, status: 'missing' });
          return done('missing', { at: step.id,
            reason: '市场/池回包无日期，无法证明为当日，不显正常' });
        }
        // batch21 中风险：嵌套旧日期深扫（info.date/detail.tradeDate 等
        // 非集合嵌套日期与期望日不一致即 stale；bars/items/members 历史行除外）
        {
          const skip = new Set(['bars','items','members','rows','history','list','results']);
          const nestedDates = [];
          const scanDates = (v, depth = 0, seen = new WeakSet()) => {
            if (!v || typeof v !== 'object' || depth > 10 || seen.has(v)) return;
            seen.add(v);
            if (!Array.isArray(v)) {
              for (const [k, val] of Object.entries(v)) {
                const nk = k.toLowerCase().replace(/[^a-z0-9]/g, '');
                if (['date','tradedate','asof','day','snapshotday'].includes(nk) &&
                    val != null && depth > 0) nestedDates.push(val);
                if (val && typeof val === 'object' && !skip.has(nk))
                  scanDates(val, depth + 1, seen);
              }
            }
            seen.delete(v);
          };
          scanDates(payload);
          if (nestedDates.some((v) => !isStrictDateString(v) &&
              !/^\d{8}$/.test(String(v)))) {
            steps.push({ id: step.id, status: 'invalid' });
            return done('invalid', { at: step.id, reason: '嵌套日期格式非法，不显正常' });
          }
          const normDay = (v) => /^\d{8}$/.test(String(v))
            ? `${String(v).slice(0,4)}-${String(v).slice(4,6)}-${String(v).slice(6,8)}`
            : String(v).slice(0, 10);
          if (expectedDate && nestedDates.some((v) => normDay(v) !== expectedDate)) {
            steps.push({ id: step.id, status: 'stale' });
            return done('stale', { at: step.id, reason: '嵌套日期与期望日不一致（旧包），不显正常' });
          }
        }
        // 串股守卫：回包声明的代码必须与目标一致。stock/evidence 深扫任意
        // 嵌套 code/symbol（info.code、basis.code 等异股不漏）；market/pool
        // 只认顶层/包装层（池成员含他股代码是正常业务行）。
        const deepFields = (v, keyNames, skipKeys, depth = 0, seen = new WeakSet(), out = []) => {
          if (!v || typeof v !== 'object' || depth > 10 || seen.has(v)) return out;
          seen.add(v);
          if (Array.isArray(v)) {
            for (const x of v) deepFields(x, keyNames, skipKeys, depth + 1, seen, out);
          } else {
            for (const [k, val] of Object.entries(v)) {
              const nk = k.toLowerCase().replace(/[^a-z0-9]/g, '');
              if (keyNames.includes(nk) && val != null) out.push(val);
              if (val && typeof val === 'object' && !skipKeys.includes(nk))
                deepFields(val, keyNames, skipKeys, depth + 1, seen, out);
            }
          }
          seen.delete(v);
          return out;
        };
        const codeFields = (step.id === 'stock' || step.id === 'evidence')
          ? deepFields(payload, ['code', 'symbol'], [])
          : [payload.code, payload.symbol,
            payload.data?.code, payload.data?.symbol,
            payload.detail?.code, payload.detail?.symbol,
            payload.result?.code, payload.result?.symbol].filter((v) => v != null);
        if ((step.id === 'stock' || step.id === 'evidence') && !codeFields.length) {
          steps.push({ id: step.id, status: 'missing' });
          return done('missing', { at: step.id, reason: '个股/证据回包无代码身份，不显正常' });
        }
        if (codeFields.some((v) => typeof v !== 'string' || v !== String(code))) {
          steps.push({ id: step.id, status: 'cross-stock' });
          return done('cross-stock', { at: step.id,
            reason: '回包代码字段与目标不一致或类型非字符串' });
        }
        if (step.id === 'market') {
          const rest = Object.entries(payload).filter(([k]) =>
            !['date','tradeDate','asOf','ok','status','success','empty','note','comment','remark'].includes(k));
          if (!rest.some(([, v]) => isMeaningfulValue(v) && v !== 0 && !Object.is(v, false) &&
              !(v && typeof v === 'object' && !Object.values(v).some(x => isMeaningfulValue(x) && x !== 0 && !Object.is(x, false))))) {
            steps.push({ id: step.id, status: 'missing' });
            return done('missing', { at: step.id,
              reason: '市场回包仅有日期无市场数据，不显正常' });
          }
        }
        if (step.id === 'pool') {
          // 串池深扫：data.poolId/info.pool 等嵌套池身份异池不漏；
          // members/items 行内 poolId 由 memberOk 逐行核，不在此全扫误杀。
          const poolFields = deepFields(payload, ['poolid', 'pool'],
            ['members', 'items', 'bars']);
          if (!poolFields.length) {
            steps.push({ id: step.id, status: 'missing' });
            return done('missing', { at: step.id, reason: '池回包无池身份，不显正常' });
          }
          if (poolFields.some((v) => String(v) !== String(poolId))) {
            steps.push({ id: step.id, status: 'cross-pool' });
            return done('cross-pool', { at: step.id,
              reason: '回包池字段与目标池不一致' });
          }
          const members = payload.members ?? payload.items ?? [];
          const memberOk = (m) => {
            if (typeof m === 'string') return m === String(code);
            if (!m || typeof m !== 'object' || payloadRejection(m) ||
                simulatedMarker(m)) return false;
            // batch77: 成员行自带旧日期不得冒充当日池成员
            // (池回包顶层日期为当日时此前仍放行)。
            const mDay = m.date ?? m.tradeDate ?? m.day ?? null;
            if (mDay != null && (!isStrictDateString(mDay) ||
                (expectedDate &&
                  String(mDay).slice(0, 10) !== expectedDate))) return false;
            const cf = [m.code, m.symbol].filter((v) => v != null);
            const pf = [m.poolId, m.pool].filter((v) => v != null);
            if (pf.some((v) => String(v) !== String(poolId))) return false; // 成员串池
            return cf.length > 0 && cf.every((v) => v === String(code));
          };
          if (!Array.isArray(members) || !members.some(memberOk)) {
            steps.push({ id: step.id, status: 'not-in-pool' });
            return done('not-in-pool', { at: step.id,
              reason: '目标股不在该池回包中，不继续冒充链路' });
          }
        }
        if (step.id === 'pool' && expectedDate && !declaredDate) {
          steps.push({ id: step.id, status: 'missing' });
          return done('missing', { at: step.id,
            reason: '池回包无日期，无法证明为当日，不显正常' });
        }
        if (step.id === 'stock' || step.id === 'evidence') {
          const bars = payload.bars ?? payload.kline ?? [];
          if (!Array.isArray(bars) || !bars.length) {
            steps.push({ id: step.id, status: 'missing' });
            return done('missing', { at: step.id, reason: 'K线为空不显正常' });
          }
          if (bars.some(b => [b?.code, b?.symbol].some(v => v != null && String(v) !== String(code)))) {
            steps.push({ id: step.id, status: 'cross-stock' });
            return done('cross-stock', { at: step.id, reason: 'K线内含异股 bar' });
          }
          if (bars.some(b => !b || typeof b !== 'object' ||
              !fin(b.close) || b.close <= 0 || !fin(b.open) || b.open <= 0 ||
              !fin(b.high) || b.high <= 0 || !fin(b.low) || b.low <= 0 ||
              !fin(b.volume) || b.volume < 0 ||
              (b.date && !isStrictDateString(b.date)))) {
            steps.push({ id: step.id, status: 'invalid' });
            return done('invalid', { at: step.id,
              reason: 'K线OHLCV缺失/非正或日期非法，不显正常' });
          }
          if (bars.some(b => (fin(b.high)&&fin(b.low)&&b.high<b.low)||
              (fin(b.volume)&&b.volume<0)||
              (fin(b.high)&&fin(b.low)&&b.high>0&&b.low>0&&
               ((fin(b.open)&&b.open>0&&(b.open>b.high||b.open<b.low))||
                b.close>b.high||b.close<b.low)))) {
            steps.push({ id: step.id, status: 'invalid' });
            return done('invalid', { at: step.id,
              reason: 'K线OHLC矛盾/负量，不显正常' });
          }
          if (bars.some((b,i)=>i>0&&b.date&&b.date===bars[i-1].date)) {
            steps.push({ id: step.id, status: 'invalid' });
            return done('invalid', { at: step.id, reason: 'K线日期重复不显正常' });
          }
          if (expectedDate && bars.some(b => !b.date)) {
            steps.push({ id: step.id, status: 'missing' });
            return done('missing', { at: step.id,
              reason: 'K线含无日期 bar，不显正常' });
          }
          if (expectedDate && bars.some(b =>
              String(b.date).slice(0, 10) > expectedDate)) {
            steps.push({ id: step.id, status: 'stale' });
            return done('stale', { at: step.id,
              reason: 'K线含未来 bar，不显正常' });
          }
          if (bars.some((b, i) => i > 0 && b.date && bars[i-1].date &&
              String(b.date) < String(bars[i-1].date))) {
            steps.push({ id: step.id, status: 'invalid' });
            return done('invalid', { at: step.id, reason: 'K线日期倒序不显正常' });
          }
          if (bars.some(b => b.volume === 0)) {
            steps.push({ id: step.id, status: 'halted-or-missing' });
            return done('halted-or-missing', { at: step.id, reason: 'K线零量停牌/缺失，不冒充放量依据' });
          }
          const last = bars[bars.length - 1];
          if (step.id === 'stock') { stockClose = last.close; stockBars = bars; }
          const d = last.date ?? payload.date;
          if (expectedDate && !d) {
            steps.push({ id: step.id, status: 'missing' });
            return done('missing', { at: step.id,
              reason: '行情无日期，无法证明为当日，不显正常' });
          }
          if (expectedDate && String(d).slice(0, 10) !== expectedDate) {
            steps.push({ id: step.id, status: 'stale', date: d });
            return done('stale', { at: step.id, reason: `行情日期 ${d} 非 ${expectedDate}` });
          }
          if (step.id === 'evidence') {
            const basis = payload.basis ?? payload.evidence ?? payload.reasons;
            const negative = isNegativeBasisText;
            const meaningful = v => (typeof v === 'string' && isMeaningfulValue(v) && !negative(v)) ||
              (Array.isArray(v) && v.some(meaningful)) ||
              (v && typeof v === 'object' && !Array.isArray(v) &&
                !payloadRejection(v) &&
                !Object.entries(v).some(([k,val]) =>
                  /verdict|status|result|conclusion|recommendation|advice|action|signal/i.test(k) &&
                  typeof val === 'string' && (isNegativeBasisText(val) ||
                    /未通过|不通过|不推荐|回避|卖出|减仓|负面|rejected|failed|denied|avoid|sell|negative|bearish/i.test(val))) &&
                Object.entries(v).some(([k,val]) =>
                  (typeof val === 'string' && isMeaningfulValue(val) && !negative(val)) ||
                  (typeof val === 'number' && Number.isFinite(val) && val !== 0 &&
                    /score|value|count|rate|ratio|amount|price|volume|change|pct/i.test(k)) ||
                  meaningful(val)));
            const hasBasis = (Array.isArray(basis) && basis.length > 0 && basis.every(meaningful)) ||
              (basis && typeof basis === 'object' && !Array.isArray(basis) &&
                meaningful(basis)) ||
              (typeof basis === 'string' && isMeaningfulValue(basis) && !negative(basis));
            const negRec = /不推荐|回避|卖出|减仓|负面推荐|avoid|not[-_ ]?recommended|negative/i;
            const recStrings = [];
            const collectRec = (v, d = 0) => {
              if (!v || d > 8) return;
              if (typeof v === 'string') { recStrings.push(v); return; }
              if (Array.isArray(v)) { v.forEach((x) => collectRec(x, d + 1)); return; }
              if (typeof v === 'object')
                for (const [k, val] of Object.entries(v))
                  if (/verdict|recommendation|advice|conclusion|signal|action/i.test(k) ||
                      (typeof val === 'object' && val !== null)) collectRec(val, d + 1);
            };
            collectRec(payload); // data.recommendation/info.advice 等任意嵌套负面推荐不漏
            const recFields = [payload.recommendation, payload.advice, payload.verdict,
              payload.conclusion, typeof basis === 'string' ? basis : null,
              ...recStrings].filter((v) => typeof v === 'string');
            if (recFields.some((v) => negRec.test(v))) {
              steps.push({ id: step.id, status: 'negative-recommendation' });
              return done('negative-recommendation', { at: step.id,
                reason: '负面推荐不放行候选链' });
            }
            if (!hasBasis) {
              steps.push({ id: step.id, status: 'missing' });
              return done('missing', { at: step.id,
                reason: '判断依据缺失，不冒充证据闭环' });
            }
            if (stockBars &&
                JSON.stringify(bars.map(b=>[String(b.date).slice(0,10),b.open,b.high,b.low,b.close,b.volume])) !==
                JSON.stringify(stockBars.map(b=>[String(b.date).slice(0,10),b.open,b.high,b.low,b.close,b.volume]))) {
              steps.push({ id: step.id, status: 'invalid' });
              return done('invalid', { at: step.id, reason: '证据步K线与个股步不一致，不显正常' });
            }
            if (stockClose != null && last.close !== stockClose) {
              steps.push({ id: step.id, status: 'invalid' });
              return done('invalid', { at: step.id,
                reason: '个股与证据步收盘价跨步矛盾，不显正常' });
            }
          }
        }
        const detail = stripSensitive(payload.summary ?? null);
        if (gen !== generation) return done('superseded',
          { reason: '校验期间已被新一轮驱动取代，旧结果不覆盖' });
        steps.push({ id: step.id, status: 'ok', detail });
        } catch (e) {
          if (gen !== generation) return done('superseded',
            { reason: '已被新一轮驱动取代，旧结果不覆盖' });
          steps.push({ id: step.id, status: 'error' });
          return done('error', { at: step.id,
            reason: '回包校验异常不显正常: ' + redactText(e?.message || e) });
        }
      }
      if (gen !== generation) return done('superseded',
        { reason: '已被新一轮驱动取代，旧结果不覆盖' });
      return done('partial-ok', { code, poolId, level: 'partial',
        note: '四步隔离走通只到 partial；真实回包/真机/盘中未验' });
    },
  };
}

/** 双端模拟校验：对候选页 HTML 做静态布局断言（非真机）。
 *  390 手机：viewport、全局不裁切且宽表局部滚动、移动媒体查询、触摸目标≥44px；
 *  1440 桌面：内容限宽居中。缺任一即 fail，不冒充真机通过。 */
export function dualViewportSimulation(html) {
  const s = String(html || '')
    .replace(/<script[^]*?<\/script>/gi, '')
    .replace(/<!--[^]*?-->/g, '')
    .replace(/<template[^]*?<\/template>/gi, '')
    .replace(/\/\*[^]*?\*\//g, '');
  const css = [...s.matchAll(/<style[^>]*>([^]*?)<\/style>/gi)]
    .map(m => m[1]).join('\n');
  // Keep the legacy component fixture. The actual page now bounds its root,
  // wraps narrow sections and puts wide tables in local scroll containers.
  const isPage = /<(?:html|body|main|section)\b/i.test(s);
  const rootCrop = /(?:^|[{},])\s*(?:html|body)\s*\{[^}]*\boverflow(?:-x)?\s*:\s*(?:hidden|clip|scroll|auto)\b/i.test(css);
  const boundedRoot = /(?:^|\})\s*html\s*,\s*body\s*\{[^}]*\bmax-width\s*:\s*100%\s*[;}]/i.test(css);
  const wrapSections = /(?:^|\})\s*section\s*\{[^}]*\bmin-width\s*:\s*0\s*;[^}]*\boverflow-wrap\s*:\s*anywhere\s*[;}]/i.test(css);
  const boundedTables = ['.twrap', '.fy-table-wrap'].every(selector => {
    const rule = css.split('}').find(x => x.trim().startsWith(selector + '{')) || '';
    return /\boverflow-x\s*:\s*auto\b/i.test(rule) && /\bmax-width\s*:\s*100%\s*;?\s*(?:$|;)/i.test(rule);
  });
  const checks = {
    viewportMeta: /<meta[^>]*name=["']viewport["'][^>]*width=device-width/.test(s),
    safeArea: /viewport-fit=cover/.test(s),
    noHorizontalOverflow: !rootCrop && !/overflow-x:\s*visible/i.test(css) &&
      (isPage ? boundedRoot && wrapSections && boundedTables : /overflow-x:\s*hidden/.test(css)),
    mobileMediaQuery: /@media\(max-width:\s*640px\)/.test(css),
    touchTarget44: /min-height:\s*44px/.test(css),
    desktopMaxWidth: /max-width:\s*1120px/.test(css),
    tableScrollWrap: /overflow-x:\s*auto/.test(css),
  };
  const unitPx = { px: 1, rem: 16, em: 16, ch: 8, cm: 37.8, mm: 3.78,
    in: 96, pt: 1.333, pc: 16 };
  const fixedWide = [];
  for (const m of css.matchAll(
      /(?:^|[;{])\s*(?:min-width|width|flex-basis)\s*:\s*([^;}]+)/gi)) {
    const val = m[1].trim().toLowerCase();
    const rel = val.match(/^([\d.]+)(vw|vh|%)$/);
    if (rel && Number(rel[1]) > 100) { fixedWide.push(Number(rel[1])); continue; }
    for (const n of val.matchAll(/([\d.]+)(px|rem|em|ch|cm|mm|in|pt|pc)\b/g)) {
      const w = Number(n[1]) * unitPx[n[2]];
      if (w > (m[0].includes('min-width') ? 1440 : 640)) fixedWide.push(w);
    }
  }
  const inlineWide = [...s.matchAll(/style\s*=\s*["'][^"']*(?:width|min-width)\s*:\s*(\d+(?:\.\d+)?)(px|rem|em|vw|%)/gi)]
    .some(m => Number(m[1]) * (unitPx[m[2].toLowerCase()] || (m[2] === 'vw' || m[2] === '%' ? 10 : 1)) > 640);
  const cssWide = /width\s*:\s*calc\([^)]*(?:[2-9]\d\d|[1-9]\d{3,})\s*(?:px|vw|%)/i.test(css) ||
    /grid-template-columns\s*:[^;}]*\b(?:[7-9]\d\d|[1-9]\d{3,})px/i.test(css) ||
    /flex\s*:\s*0\s+0\s+(?:[7-9]\d\d|[1-9]\d{3,})px/i.test(css) ||
    /--\w+\s*:\s*(?:[7-9]\d\d|[1-9]\d{3,})px/i.test(css) && /width\s*:\s*var\(/i.test(css) ||
    /overflow-x\s*:\s*(scroll|auto)\s*(?:;|})/i.test(css.replace(/\.twrap\{[^}]*\}/g, '')) && /body\s*\{[^}]*overflow-x\s*:\s*scroll/i.test(css);
  const touchOverride = /button\s*\{[^}]*(?:min-height|height)\s*:\s*(\d+)px/i.test(css) &&
    Number(css.match(/button\s*\{[^}]*(?:min-height|height)\s*:\s*(\d+)px/i)?.[1] || 44) < 44;
  const pass = Object.values(checks).every(Boolean) && fixedWide.length === 0 &&
    !inlineWide && !cssWide && !touchOverride;
  return { pass, checks, fixedWide,
    viewports: [{ name: 'mobile-390', simulated: true },
      { name: 'desktop-1440', simulated: true }],
    realDeviceVerified: false,
    note: '浏览器静态模拟，非 iOS/Android 真机；真机待验' };
}
