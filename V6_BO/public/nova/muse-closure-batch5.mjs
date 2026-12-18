// 第五批：partial 剩余可独立项 + 候选入口完整业务链隔离驱动 + 双端模拟。
// 链路：市场→股票池→个股→K线/判断依据。fetchers 注入（隔离/真实由调用方决定），
// 本模块不发请求、不切生产。串股/旧行情/失败/锁定一律不显正常；代次守卫防旧覆盖新。
import { permissionFor, normalizeRole } from './muse-wiring-permissions.mjs';
import { stripSensitive } from './muse-wiring-sensitive.mjs';
import { NO_EVIDENCE_CARDS } from './muse-closure-batch4.mjs';

const code6 = c => /^\d{6}$/.test(String(c ?? ''));
const fin = v => typeof v === 'number' && Number.isFinite(v);

/** 6 张无字段证据卡：不虚构字段，只做状态机校验（十态中的可判定子集）。 */
export function validateNoEvidenceCard(cardId, payload, { role } = {}) {
  if (!NO_EVIDENCE_CARDS.includes(cardId))
    return { cardId, status: 'not-in-scope', note: '非无证据卡，走字段契约校验' };
  if (normalizeRole(role) === 'unknown')
    return { cardId, status: 'permission-denied', note: '未知角色默认拒绝' };
  if (payload == null) return { cardId, status: 'missing', note: '无回包不显正常' };
  if (typeof payload !== 'object') return { cardId, status: 'invalid' };
  if (payload.ok === false || payload.error)
    return { cardId, status: payload.locked ? 'locked' : 'rejected',
      note: '业务拒绝/锁定不显正常', detail: stripSensitive(payload.error ?? null) };
  if (payload.stale === true) return { cardId, status: 'stale', note: '过期数据不显实时' };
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
export function createCandidateChain({ fetchers = {}, role = 'view',
  expectedDate, now = () => Date.now() } = {}) {
  let generation = 0;
  const r = normalizeRole(role);
  return {
    get generation() { return generation; },
    async run({ poolId, code } = {}) {
      const gen = ++generation;
      const steps = [];
      const done = (status, extra = {}) => ({ status, generation: gen,
        simulated: fetchers.simulated === true, countsAsReal: false,
        productionSwitch: false, steps, ...extra,
        note: '隔离驱动验证；真实回包/真机/正式入口集成未验' });
      if (!code6(code)) return done('rejected', { reason: '个股代码须六位' });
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
        try { payload = await fn({ poolId, code }); }
        catch (e) { steps.push({ id: step.id, status: 'error' });
          return done('error', { at: step.id, reason: String(e?.message || e) }); }
        if (gen !== generation) return done('superseded',
          { reason: '已被新一轮驱动取代，旧结果不覆盖' });
        if (payload == null || payload.ok === false || payload.error) {
          steps.push({ id: step.id, status: payload?.locked ? 'locked' : 'rejected' });
          return done(payload?.locked ? 'locked' : 'rejected', { at: step.id });
        }
        // 串股守卫：回包声明的代码必须与目标一致
        const declared = payload.code ?? payload.symbol;
        if (declared != null && String(declared) !== String(code)) {
          steps.push({ id: step.id, status: 'cross-stock' });
          return done('cross-stock', { at: step.id,
            reason: `回包代码 ${declared} 与目标 ${code} 不一致` });
        }
        if (step.id === 'pool') {
          const members = payload.members ?? payload.items ?? [];
          if (!Array.isArray(members) || !members.some(m =>
            String(m?.code ?? m) === String(code))) {
            steps.push({ id: step.id, status: 'not-in-pool' });
            return done('not-in-pool', { at: step.id,
              reason: '目标股不在该池回包中，不继续冒充链路' });
          }
        }
        if (step.id === 'stock' || step.id === 'evidence') {
          const bars = payload.bars ?? payload.kline ?? [];
          if (!Array.isArray(bars) || !bars.length) {
            steps.push({ id: step.id, status: 'missing' });
            return done('missing', { at: step.id, reason: 'K线为空不显正常' });
          }
          if (bars.some(b => b?.code != null && String(b.code) !== String(code))) {
            steps.push({ id: step.id, status: 'cross-stock' });
            return done('cross-stock', { at: step.id, reason: 'K线内含异股 bar' });
          }
          const last = bars[bars.length - 1];
          if (!fin(last?.close)) { steps.push({ id: step.id, status: 'invalid' });
            return done('invalid', { at: step.id, reason: '末根收盘非有限数' }); }
          const d = last.date ?? payload.date;
          if (expectedDate && d && d !== expectedDate) {
            steps.push({ id: step.id, status: 'stale', date: d });
            return done('stale', { at: step.id, reason: `行情日期 ${d} 非 ${expectedDate}` });
          }
        }
        steps.push({ id: step.id, status: 'ok',
          detail: stripSensitive(payload.summary ?? null) });
      }
      return done('partial-ok', { code, poolId, level: 'partial',
        note: '四步隔离走通只到 partial；真实回包/真机/盘中未验' });
    },
  };
}

/** 双端模拟校验：对候选页 HTML 做静态布局断言（非真机）。
 *  390 手机：viewport、overflow-x 隐藏、移动媒体查询、触摸目标≥44px；
 *  1440 桌面：内容限宽居中。缺任一即 fail，不冒充真机通过。 */
export function dualViewportSimulation(html) {
  const s = String(html || '');
  const checks = {
    viewportMeta: /name="viewport"[^>]*width=device-width/.test(s),
    safeArea: /viewport-fit=cover/.test(s),
    noHorizontalOverflow: /overflow-x:\s*hidden/.test(s),
    mobileMediaQuery: /@media\(max-width:\s*640px\)/.test(s),
    touchTarget44: /min-height:\s*44px/.test(s),
    desktopMaxWidth: /max-width:\s*1120px/.test(s),
    tableScrollWrap: /overflow-x:\s*auto/.test(s),
  };
  const fixedWide = [...s.matchAll(/(?:^|[;{])\s*width:\s*(\d{4,})px/g)]
    .map(m => Number(m[1])).filter(w => w > 1440);
  const pass = Object.values(checks).every(Boolean) && fixedWide.length === 0;
  return { pass, checks, fixedWide,
    viewports: [{ name: 'mobile-390', simulated: true },
      { name: 'desktop-1440', simulated: true }],
    realDeviceVerified: false,
    note: '浏览器静态模拟，非 iOS/Android 真机；真机待验' };
}
