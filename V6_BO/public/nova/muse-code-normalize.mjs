// C6 北交所前缀：股票代码归一（保守判定，不猜前缀）。
//
// 已有格式证据（2026-12-19 仓内静态核查，非真实回包）：
// - 报价 key 既有格式为小写 (sh|sz|bj)+六位数字：新浪
//   muse-closure-batch4、腾讯 muse-quote-backup、日线/财务/分时/
//   资金流/板块等模块均以 /^(sh|sz|bj)\d{6}$/ 校验，bj 已被接受。
// - 市场标签归一 muse-batch71-line01-classify：BJ/BSE -> 'BJ'
//   （与 SH/SSE、SZ/SZSE 并列）。
// - 缺口在生产端：muse-candidate.html 现以 /^[69]/ -> 'sh' 否则
//   'sz' 推 market，920xxx 北交所股被误判 sh、4/8 开头旧码被误判
//   sz，报价 key 必然错（docs/validation/
//   fayo-390-core-wiring-20261219.md C6，北交所代码 4/8/92 开头）。
// - 仓内无北交所真实回包样本、无 920/83 等北交所代码实例；新浪/
//   腾讯北交所真实回包格式仍未验（C6 前置条件）。本模块只做代码
//   归一，不声称报价源已实测可用；东财 secid 中 bj 的市场号亦未
//   核实（muse-minute-fund-flow 现将 bj 落入 0. 前缀），不在此提供。
//
// 保守判定规则：
// - 显式市场证据（bj920001 / 920001.BJ / 920001.BSE / market 入参）
//   与代码段已知归属冲突（如 sh920001、bj600000）-> invalid，
//   不偏信任何一方（sh000001 为指数形态，亦在此列）。
// - 裸六位仅按无歧义代码段判定：
//     sh: 600/601/603/605/688/689
//     sz: 000/001/002/003/300/301
//     bj: 920（北交所现行代码段）；旧码 43/83/87/88（880 为上证
//         板块指数段，排除）标 legacy，提示可能已切换 920 新码。
// - 其余一律 unknown 不猜：921-929、81/82 等新三板段、900/200
//   B 股段、5/1 开头基金段、未分配段等；399 指数段 invalid
//   （非个股代码）。unknown 时 market/key 为 null，调用方须如实
//   标缺失，不得回退默认 sz/sh 拼 key。
// - 输入须为字符串（数字型会丢前导零，如 000001 -> 1），拒绝强转；
//   仅裁首尾空白，内部空格/全角数字不静默修正。

const MARKET_ALIAS = Object.freeze({
  sh: 'sh', sse: 'sh',
  sz: 'sz', szse: 'sz',
  bj: 'bj', bse: 'bj',
});

// 已知代码段归属；返回 { market, legacy } 或 null（未知段）。
function segmentOf(code) {
  const p3 = code.slice(0, 3), p2 = code.slice(0, 2);
  if (['600', '601', '603', '605', '688', '689'].includes(p3))
    return { market: 'sh', legacy: false };
  if (code === '302132' || ['000', '001', '002', '003', '300', '301'].includes(p3))
    return { market: 'sz', legacy: false };
  if (p3 === '920') return { market: 'bj', legacy: false };
  if (p2 === '43' || p2 === '83' || p2 === '87' ||
      (p2 === '88' && p3 !== '880'))
    return { market: 'bj', legacy: true };
  return null;
}

const base = (status, note) => ({
  status, code: null, market: null, marketLabel: null, key: null,
  basis: null, legacy: false, segmentVerified: false, note,
});

export function normalizeStockCode(input, opts = {}) {
  // batch96: opts=null 解构抛错;hint='constructor' 原型链取到
  // 继承函数冒充市场生成假 key。opts 降空、别名只认自有键。
  const hint = opts && typeof opts === 'object' ? opts.market : undefined;
  if (typeof input !== 'string')
    return base('invalid', '代码须为字符串，数字型会丢前导零不强转');
  const raw = input.trim();
  let explicit = null, basis = null, code = null;
  let m;
  if ((m = /^([A-Za-z]{2})(\d{6})$/.exec(raw))) {
    explicit = MARKET_ALIAS[m[1].toLowerCase()] ?? null;
    if (!explicit) return base('invalid', `市场前缀非法：${m[1]}（须 sh/sz/bj）`);
    basis = 'explicit-prefix'; code = m[2];
  } else if ((m = /^(\d{6})\.([A-Za-z]{2,4})$/.exec(raw))) {
    explicit = MARKET_ALIAS[m[2].toLowerCase()] ?? null;
    if (!explicit) return base('invalid', `市场后缀非法：${m[2]}（须 SH/SZ/BJ）`);
    basis = 'explicit-suffix'; code = m[1];
  } else if (/^\d{6}$/.test(raw)) {
    code = raw;
  } else {
    return base('invalid', '代码格式非法（须六位数字，可带 sh/sz/bj 前缀或 .SH/.SZ/.BJ 后缀）');
  }

  if (hint != null) {
    const hintKey = typeof hint === 'string' ? hint.trim().toLowerCase() : '';
    const hinted = Object.hasOwn(MARKET_ALIAS, hintKey)
      ? MARKET_ALIAS[hintKey] : null;
    if (!hinted) return base('invalid', 'market 入参非法（须 sh/sz/bj）');
    if (explicit && explicit !== hinted)
      return { ...base('invalid', `显式市场 ${explicit} 与 market 入参 ${hinted} 冲突，不偏信`),
        code };
    if (!explicit) { explicit = hinted; basis = 'market-hint'; }
  }

  // batch88: 880 为上证板块指数段,显式 sh 此前 ok 生成个股 key;
  // 与 399 同口径拒绝冒充个股。
  if (code.startsWith('880') && explicit)
    return { ...base('invalid', '880 为指数代码段，非个股，不归一为股票 key'), code };
  // 399 为深证指数段，非个股代码，显式 sz 也不放行冒充个股。
  if (code.startsWith('399'))
    return { ...base('invalid', '399 为指数代码段，非个股，不归一为股票 key'), code };

  const seg = segmentOf(code);
  if (explicit && seg && seg.market !== explicit)
    return { ...base('invalid',
      `市场 ${explicit} 与代码段归属 ${seg.market} 冲突（如指数形态或串市场），不偏信`),
      code };
  const market = explicit ?? seg?.market ?? null;
  if (!market)
    return { ...base('unknown',
      '代码段归属未核实（921-929/新三板/B股/基金/未分配段等），不猜前缀，key 不生成'),
      code };
  return {
    status: 'ok', code, market, marketLabel: market.toUpperCase(),
    key: market + code,
    basis: basis ?? (seg.legacy ? 'legacy-segment' : 'segment'),
    legacy: seg?.legacy ?? false,
    // 显式市场但代码段未知（如 bj921001）：信显式证据，段未核实如实标。
    segmentVerified: seg != null,
    note: seg?.legacy
      ? '北交所旧代码段，可能已切换 920 新码，报价前须核现行代码'
      : seg ? null : '代码段未核实，仅凭显式市场证据归一',
  };
}

// 候选页 /^[69]/ ? 'sh' : 'sz' 的保守替代：判不出返回 null，
// 调用方须标缺失，不得以 null 拼 key 或回退默认市场。
export function marketForCode(input, opts) {
  const r = normalizeStockCode(input, opts);
  return r.status === 'ok' ? r.market : null;
}

export function quoteKeyForCode(input, opts) {
  const r = normalizeStockCode(input, opts);
  return r.status === 'ok' ? r.key : null;
}

import { payloadRejection } from './muse-wiring-state.mjs';
// 判定真源自检：拒绝信封不报正常（架构门禁）
export const envelopeRejection = (payload) => payloadRejection(payload);
