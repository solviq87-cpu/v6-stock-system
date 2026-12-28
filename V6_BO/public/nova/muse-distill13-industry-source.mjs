// muse-distill13-industry-source.mjs — 13号再下一波:个股行业真源核查
// (2026-12-19)。断点:筛选漏斗行业桶需要个股->行业成分映射,但腾讯
// 批量行/新浪报价行无行业字段,新浪49行业榜只有板块聚合+领涨股、
// 无成分映射(上一波实测)。本波核查公开免费成分映射候选的授权:
//
// 结论:未找到「公开免费 + 授权明确可程序化复用」的个股行业成分
// 真源。公开可看 != 授权可接;授权不明确一律不接、不抓、不反推,
// 行业恒未判定。候选逐项裁决见 INDUSTRY_SOURCE_CANDIDATES。
//
// 因此本模块只做授权门控的映射接入层:只有调用方带明确授权依据
// (所有者自备数据 / 开放许可证 / 书面授权,附证据说明)注入映射时
// 才成立;无授权、过期、冲突、缺失一律未判定,不猜桶、不填零。
// 映射行须带 taxonomy(分类体系)与 asOf(分类时点),不同体系
// (证监会/申万/中证/东财...)不混用、不互相冒充。

import { payloadRejection } from './muse-wiring-state.mjs';
import { normalizeStockCode } from './muse-code-normalize.mjs';

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const clean = v => (typeof v === 'string' && v.trim() && v.trim().length <= 64)
  ? v.trim() : null;

// 候选真源裁决(2026-12-19 核查,证据见凭据文档):
// verdict: pending-authorization=公开免费但授权未证实,待所有者
//   取得/确认授权后以书面/自备依据注入; rejected=条款明确禁止
//   未授权抓取/复用或成分数据为授权商品,无书面授权不接。
export const INDUSTRY_SOURCE_CANDIDATES = Object.freeze([
  Object.freeze({ id: 'capco-csrc', name: '中国上市公司协会《上市公司行业分类结果》',
    taxonomy: 'csrc', verdict: 'pending-authorization',
    note: '证监会行业分类权威口径,半年度公开 PDF(门类/次类/大类逐股);'
      + '未查到明确复用授权条款,公开可看不等于授权程序化复用,不抓取' }),
  Object.freeze({ id: 'baostock-sw1', name: 'BaoStock query_stock_industry(申万一级)',
    taxonomy: 'shenwan-l1', verdict: 'pending-authorization',
    note: '免费免注册 API;官网未见明确数据授权条款,第三方称非商用,'
      + '申万分类本身为申万宏源成果,授权链未证实,不接' }),
  Object.freeze({ id: 'shenwan-swsindex', name: '申万宏源行业分类成分(swsindex)',
    taxonomy: 'shenwan', verdict: 'pending-authorization',
    note: '分类体系与成分调整为申万宏源研究成果,未见开放授权,不接' }),
  Object.freeze({ id: 'csindex-industry', name: '中证全指行业指数成分',
    taxonomy: 'csi', verdict: 'rejected',
    note: '指数成分/权重为中证指数授权商品,官网展示不等于授权复用' }),
  Object.freeze({ id: 'sina-industry-constituents', name: '新浪行业板块成分(网页接口)',
    taxonomy: 'sina', verdict: 'rejected',
    note: '新浪财经用户协议:未经书面授权不得复制/抓取/数据使用;'
      + '49行业榜聚合证据已接核心链,但成分映射不接' }),
  Object.freeze({ id: 'eastmoney-industry-constituents', name: '东方财富行业板块成分(push2/clist)',
    taxonomy: 'eastmoney', verdict: 'rejected',
    note: '网页接口无开放授权且有风控封禁先例,不接、不绕限制' }),
  Object.freeze({ id: 'tushare-stock-basic', name: 'Tushare stock_basic 行业字段',
    taxonomy: 'tushare', verdict: 'pending-authorization',
    note: '需本人 token/积分,属所有者账号权益;未获所有者注入不接' }),
  Object.freeze({ id: 'akshare-wrapper', name: 'AkShare 行业成分封装',
    taxonomy: null, verdict: 'rejected',
    note: '封装代码许可证不转移底层数据授权(东财/申万同上游),'
      + '不以封装冒充独立授权源' }),
  Object.freeze({ id: 'owner-provided', name: '所有者自备/已获授权映射文件',
    taxonomy: null, verdict: 'connectable-with-evidence',
    note: '所有者确认权利来源并附证据说明后可接;体系与时点必填' }),
  // 17-18组扩围排查(2026-12-19晚):不限少数源,逐类登记。
  Object.freeze({ id: 'wikidata-cc0', name: 'Wikidata P452 行业(CC0)',
    taxonomy: 'wikidata-p452', verdict: 'connectable-with-evidence',
    note: '结构化数据 CC0 公共领域可自由复用;但 A股覆盖不全、'
      + '粒度粗、时效靠志愿者维护,只作部分覆盖补充不冒充全市场,'
      + '未覆盖股恒未判定' }),
  Object.freeze({ id: 'self-built-filings', name: '自建分类(年报主营收入事实)',
    taxonomy: 'self-built', verdict: 'connectable-with-evidence',
    note: '以法定披露年报分部收入等事实自建分类口径,不复制厂商'
      + '分类体系/成分表;须逐股留证据出处与分类规则版本,'
      + '批量抓取披露平台仍须遵守其条款与频率' }),
  Object.freeze({ id: 'jrt0020-standard', name: 'JR/T 0020-2024 上市公司行业统计分类与代码',
    taxonomy: 'csrc', verdict: 'pending-authorization',
    note: '2024-11-20实施的金融行业标准,只给分类结构与代码表,'
      + '不含逐股映射;逐股结果仍由中上协发布,授权同 capco-csrc' }),
  Object.freeze({ id: 'exchange-cninfo', name: '交易所/巨潮公司概况所属行业',
    taxonomy: 'csrc', verdict: 'pending-authorization',
    note: '法定披露平台公司概况含所属行业,权威;批量程序化'
      + '复用授权未证实,机构数据授权走深圳证券信息有限公司' }),
  Object.freeze({ id: 'cni-industry', name: '国证指数行业样本(深证信息)',
    taxonomy: 'cni', verdict: 'rejected',
    note: '指数样本/行业分布为指数编制机构数据商品,官网下载'
      + '不等于授权复用,同中证口径' }),
  Object.freeze({ id: 'gics-icb', name: 'GICS(MSCI/S&P)/ICB(FTSE) 国际行业分类',
    taxonomy: 'gics', verdict: 'rejected',
    note: '国际分类体系为授权商品,全量映射须付费许可,零费用不接' }),
  Object.freeze({ id: 'tdx-ths-client', name: '通达信/同花顺客户端行业板块文件',
    taxonomy: null, verdict: 'pending-authorization',
    note: '客户端本地含行业映射文件(如 tdxhy.cfg 含通达信/申万'
      + '代码);属厂商数据,所有者本人客户端导出自用与再分发'
      + '须按其用户协议确认,不擅自抓取分发' }),
  Object.freeze({ id: 'tiingo-eodhd', name: 'Tiingo/EODHD 等海外 API 行业字段',
    taxonomy: null, verdict: 'pending-authorization',
    note: '覆盖 A股但免费层个人/内部使用、禁止再分发与持久化'
      + '存储,商用须付费许可;零新增费用下不接' }),
  Object.freeze({ id: 'hf-github-datasets', name: 'HuggingFace/GitHub 第三方行业数据集',
    taxonomy: null, verdict: 'rejected',
    note: '多为申万/东财等上游转存,数据集许可证不转移上游'
      + '数据授权,来源链不清不接' }),
]);

const LICENSE_BASES = new Set(
  ['owner-provided', 'open-license', 'written-authorization']);

function readLicense(license, sourceId) {
  try {
    if (!isObj(license)) return { ok: false, reason: 'license-absent' };
    const basis = license.basis, evidence = clean(license.evidence);
    if (!LICENSE_BASES.has(basis) || !evidence)
      return { ok: false, reason: 'license-basis-or-evidence-absent' };
    const cand = INDUSTRY_SOURCE_CANDIDATES.find(c => c.id === sourceId);
    // 被拒源(条款禁止/授权商品)只有书面授权可翻案,自备/开放
    // 许可证自报不采信;未知源同理须书面授权或开放许可证证据。
    if (cand?.verdict === 'rejected' && basis !== 'written-authorization')
      return { ok: false, reason: `source-rejected:${sourceId}` };
    if (!cand && basis === 'owner-provided')
      return { ok: false, reason: 'unknown-source-needs-license-evidence' };
    return { ok: true, basis, evidence };
  } catch { return { ok: false, reason: 'license-unreadable' }; }
}

const DAY = 86400000;
function parseAsOf(asOf) {
  if (typeof asOf !== 'string') return null;
  const m = asOf.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(ms);
  // 非法日历日(2026-02-30)回读不一致即拒,不静默进位
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 ||
      d.getUTCDate() !== +m[3]) return null;
  return ms;
}

// 构建授权门控的个股行业映射。
// input: {sourceId, taxonomy, asOf:'YYYY-MM-DD', maxAgeDays,
//         license:{basis,evidence}, rows:[{code,industry,...}],
//         nowMs}
// 任一门不过 -> {status:'undetermined', byKey:{}, reason} 全未判定。
// 行级:代码归一失败/行业空/同股同体系冲突 -> 该股未判定并登记,
// 不静默取一、不猜桶;同股同行业重复幂等。
export function buildIndustryMapping(input = {}) {
  const undetermined = reason => ({ status: 'undetermined', reason,
    sourceId: isObj(input) ? (input.sourceId ?? null) : null,
    taxonomy: null, asOf: null, byKey: {}, mappedCount: 0,
    conflicts: [], rejectedRows: 0, signal: false });
  try {
    if (!isObj(input)) return undetermined('input-not-object');
    if (payloadRejection(input)) return undetermined('envelope-rejected');
    const sourceId = clean(input.sourceId);
    const taxonomy = clean(input.taxonomy);
    if (!sourceId || !taxonomy) return undetermined('source-or-taxonomy-absent');
    const cand = INDUSTRY_SOURCE_CANDIDATES.find(c => c.id === sourceId);
    if (cand?.taxonomy && cand.taxonomy !== taxonomy)
      return undetermined(`taxonomy-mismatch:${cand.taxonomy}!=${taxonomy}`);
    const lic = readLicense(input.license, sourceId);
    if (!lic.ok) return undetermined(lic.reason);
    const asOfMs = parseAsOf(input.asOf);
    const nowMs = Number.isFinite(input.nowMs) ? input.nowMs : Date.now();
    if (asOfMs === null) return undetermined('asof-invalid');
    if (asOfMs > nowMs) return undetermined('asof-future');
    if (!Number.isInteger(input.maxAgeDays) || input.maxAgeDays < 1)
      return undetermined('max-age-undeclared');
    if (nowMs - asOfMs > input.maxAgeDays * DAY)
      return undetermined('mapping-stale');
    if (!Array.isArray(input.rows) || !input.rows.length)
      return undetermined('rows-absent');
    if (input.rows.length > 20000) return undetermined('rows-oversize');
    const byKey = {}, conflicts = [];
    let rejectedRows = 0;
    for (const row of input.rows) {
      const industry = isObj(row) ? clean(row.industry) : null;
      const norm = isObj(row) ? normalizeStockCode(row.code) : null;
      if (!industry || !norm?.key) { rejectedRows++; continue; }
      const prev = byKey[norm.key];
      if (prev && prev !== industry) {
        if (!conflicts.includes(norm.key)) conflicts.push(norm.key);
        delete byKey[norm.key]; // 冲突股整股未判定,不取任一
        continue;
      }
      if (!conflicts.includes(norm.key)) byKey[norm.key] = industry;
    }
    if (!Object.keys(byKey).length) return undetermined('no-valid-rows');
    return { status: 'ok', reason: null, sourceId, taxonomy,
      asOf: input.asOf, licenseBasis: lic.basis, byKey,
      mappedCount: Object.keys(byKey).length, conflicts,
      rejectedRows, signal: false };
  } catch { return undetermined('mapping-unreadable'); }
}

// 把映射注入行情行:命中写 industry + 出处三件套;未命中/映射
// 未判定 -> industry:null + industryState:'undetermined',不保留
// 行上自报行业冒充真源(自报值登记 discardedSelfReported)。
export function enrichRowsWithIndustry(rows, mapping) {
  const list = Array.isArray(rows) ? rows : [];
  const ok = isObj(mapping) && mapping.status === 'ok' &&
    isObj(mapping.byKey);
  let mapped = 0;
  const out = list.map(row => {
    if (!isObj(row)) return row;
    const selfReported = clean(row.industry);
    const norm = typeof row.code === 'string'
      ? normalizeStockCode(row.code) : null;
    const industry = ok && norm?.key ? (mapping.byKey[norm.key] ?? null)
      : null;
    if (industry) mapped++;
    return { ...row, industry,
      industryState: industry ? 'mapped' : 'undetermined',
      industrySource: industry ? mapping.sourceId : null,
      industryTaxonomy: industry ? mapping.taxonomy : null,
      industryAsOf: industry ? mapping.asOf : null,
      ...(selfReported && selfReported !== industry
        ? { discardedSelfReportedIndustry: selfReported } : {}) };
  });
  return { rows: out, mappedCount: mapped, rowCount: list.length,
    coverage: list.length ? mapped / list.length : null,
    mappingStatus: ok ? 'ok' : 'undetermined',
    mappingReason: ok ? null : (mapping?.reason ?? 'mapping-absent') };
}
