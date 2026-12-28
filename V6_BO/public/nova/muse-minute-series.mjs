// 第二十三轮：腾讯免费分时（1 分钟点）接核心链 series，涨速 calcSpeed
// 此前零真实输入。只解析/取数不下单；串股、旧日期、畸形行整组如实
// 标状态，不静默过滤冒充完整分时。骨架由 API gpt-5.6-sol 产出后按
// 判定真源口径修正（payloadRejection、expectedDate 两种格式归一）。
// 格式（2026-12-19 隔离实测 sh600000）：data.sh600000.data.date=
// "20261218"，data.data=["0930 10.50 3022 3173100.00",...]（时刻 价格
// 累计量手 累计额），qt.sh600000[2]=代码。
import {withSourceDeadline} from './muse-source-deadline.mjs';
import {payloadRejection} from './muse-wiring-state.mjs';

const KEY_RE = /^(?:sh|sz|bj)(\d{6})$/;
const DATE_RE = /^(\d{4})(\d{2})(\d{2})$/;
const LINE_RE =
  /^(\d{2})(\d{2}) ((?:0|[1-9]\d*)(?:\.\d+)?) ((?:0|[1-9]\d*)) ((?:0|[1-9]\d*)(?:\.\d+)?)$/;

function validDate(value) {
  const match = DATE_RE.exec(value ?? '');
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  if (year < 2000 || year > 2099) return null; // 业务年份域,避 Date.UTC 0-99 特例
  const probe = new Date(0);
  probe.setUTCHours(0, 0, 0, 0);
  probe.setUTCFullYear(year, month - 1, day);
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 ||
      probe.getUTCDate() !== day) return null;
  return {year, month, day};
}
const result = (status, code, date, points = []) => ({status, code, date, points});

export function parseTencentMinute(payload, key, expectedDate) {
  const keyMatch = typeof key === 'string' ? KEY_RE.exec(key) : null;
  const code = keyMatch?.[1] ?? null;
  if (!keyMatch) return result('invalid', code, null);
  const expected = typeof expectedDate === 'string' && /^\d{8}$/.test(expectedDate) ? expectedDate
    : typeof expectedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(expectedDate)
      ? expectedDate.replaceAll('-', '') : expectedDate;
  if (expected !== undefined && (typeof expected !== 'string' || !validDate(expected)))
    return result('invalid', code, null);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
      payloadRejection(payload) ||
      !payload.data || typeof payload.data !== 'object' || Array.isArray(payload.data))
    return result('invalid', code, null);
  if (!Object.hasOwn(payload.data, key)) return result('missing', code, null);
  const group = payload.data[key];
  if (!group || typeof group !== 'object' || Array.isArray(group) ||
      !group.data || typeof group.data !== 'object' || Array.isArray(group.data) ||
      !group.qt || typeof group.qt !== 'object' || Array.isArray(group.qt))
    return result('invalid', code, null);
  const minute = group.data;
  const quote = group.qt[key];
  if (typeof minute.date !== 'string' || !validDate(minute.date) ||
      !Array.isArray(minute.data) || !minute.data.length ||
      !Array.isArray(quote) || quote.length < 3 || quote[2] !== code)
    return result('invalid', code, minute?.date ?? null);
  if (minute.data.length > 242 + 25) return result('invalid', code, minute.date);
  const dp = validDate(minute.date);
  const points = [];
  let afterHoursCount = 0;
  let prevAt = -Infinity, prevVol = -1, prevAmount = -1;
  let minPrice = Infinity, maxPrice = -Infinity;
  for (const line of minute.data) {
    const match = typeof line === 'string' ? LINE_RE.exec(line) : null;
    if (!match) return result('invalid', code, minute.date);
    const hour = Number(match[1]), min = Number(match[2]);
    const price = Number(match[3]), vol = Number(match[4]), amount = Number(match[5]);
    // batch77: 分时点须在交易时段(09:30-11:30/13:00-15:00),
    // 凌晨/夜盘时刻此前报 ok 并进涨速计算。
    const hhmm = hour * 100 + min;
    const inSession = (hhmm >= 930 && hhmm <= 1130) ||
      (hhmm >= 1300 && hhmm <= 1500);
    // G05 盘后固定价格撮合 15:05–15:30。腾讯按分钟末尾标时，
    // 15:06–15:30 的附加行不能回填普通收盘、参与涨速或增加盘中点数。
    // 只接受已有 15:00 收盘锚、价格相同且量额连续的附加段。
    const afterHours = !key.startsWith('bj') && hhmm >= 1506 && hhmm <= 1530 &&
      points.at(-1)?.at === Date.UTC(dp.year, dp.month - 1, dp.day, 7) &&
      price === points.at(-1).price;
    if ((!inSession && !afterHours) || min > 59 || !Number.isFinite(price) || price <= 0 || price > 1e6 ||
        !Number.isSafeInteger(vol) || vol < 0 || vol > 1e12 ||
        !Number.isFinite(amount) || amount < 0 || amount > 1e14)
      return result('invalid', code, minute.date);
    // batch86: 零量零额时均价自洽检查被绕过,1分钟价格翻10倍
    // 此前报 ok 进涨速;相邻点跳变>50%为字段错位整组拒绝。
    if (points.length &&
        Math.abs(price / points[points.length - 1].price - 1) > 0.5)
      return result('invalid', code, minute.date);
    minPrice = Math.min(minPrice, price);
    maxPrice = Math.max(maxPrice, price);
    // 累计量(手)/累计额须自洽:均价=额/(量*100) 应落在已见
    // 分钟价区间附近;量增额平/额为零=字段错位整组 invalid。
    if (vol === 0 ? amount !== 0
        : !(amount > 0) ||
          amount / (vol * 100) < minPrice * 0.85 ||
          amount / (vol * 100) > maxPrice * 1.15)
      return result('invalid', code, minute.date);
    const at = Date.UTC(dp.year, dp.month - 1, dp.day, hour - 8, min, 0, 0);
    if (!Number.isFinite(at) || at <= prevAt || vol < prevVol || amount < prevAmount)
      return result('invalid', code, minute.date);
    prevAt = at; prevVol = vol; prevAmount = amount;
    if (afterHours) afterHoursCount++;
    else points.push({code, price, at, vol});
  }
  const date = `${minute.date.slice(0, 4)}-${minute.date.slice(4, 6)}-${minute.date.slice(6, 8)}`;
  // batch86: stale 不再暴露 points,防下游忽略 status 直接误用
  // 旧日/未来日分时(同日线 future-bar 不暴露口径)。
  if (expected !== undefined && minute.date !== expected)
    return result('stale', code, date, []);
  const parsed = result('ok', code, date, points);
  if (afterHoursCount) parsed.afterHoursCount = afterHoursCount;
  return parsed;
}

export async function fetchTencentMinute(key, opts = {}) {
  // batch96: opts=null 解构抛错;期望日非法先发请求、对象期望日
  // 原样回显;text 正文无体积上限直接 JSON.parse。
  const {fetchImpl, expectedDate, timeoutMs} =
    opts && typeof opts === 'object' ? opts : {};
  const keyMatch = typeof key === 'string' ? KEY_RE.exec(key) : null;
  const code = keyMatch?.[1] ?? null;
  if (!keyMatch) return result('invalid', code, null);
  const expOk = expectedDate === undefined ||
    (typeof expectedDate === 'string' &&
      validDate(expectedDate.replaceAll('-', '')) &&
      (/^\d{8}$/.test(expectedDate) || /^\d{4}-\d{2}-\d{2}$/.test(expectedDate)));
  if (!expOk) return result('invalid', code, null);
  if (typeof fetchImpl !== 'function')
    return result('missing', code, expectedDate ?? null);
  try {
    const payload = await withSourceDeadline(async signal => {
      const response = await fetchImpl(
        `https://web.ifzq.gtimg.cn/appstock/app/minute/query?code=${encodeURIComponent(key)}`,
        {signal});
      if (!response || (typeof response.ok === 'boolean' && !response.ok)) return null;
      if (typeof response.json === 'function') return response.json();
      if (typeof response.text !== 'function') return null;
      const text = await response.text();
      return typeof text === 'string' && text.length <= 1048576
        ? JSON.parse(text) : null;
    }, timeoutMs);
    if (payload === null) return result('invalid', code, null);
    return parseTencentMinute(payload, key, expectedDate);
  } catch {
    return result('invalid', code, null);
  }
}
