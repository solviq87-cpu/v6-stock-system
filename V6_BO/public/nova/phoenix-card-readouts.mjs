// phoenix-card-readouts.mjs — 凤凰 UI 线补验收 B：C19 政策/新闻与 C31 缓存磁盘
// 结构化呈现投影（纯函数，可单测）。只消费既有接口字段：
//   C19: GET /api/research/news-evidence（news-evidence-journal query 回包）
//        GET /api/research/deep/capital-policy（stages 政策阶段，C18 同源）
//   C31: GET /api/research/capabilities（内存/磁盘计数与能力旗）
// 缺字段一律标「未判定」，不硬编、不以空值填 0、不把研究证据冒充交易信号。
// 扫描/账本/保存/历史刷新为 POST-only，本投影只给说明态，不触发任何写动作。

import { isSensitiveKey, scrubSensitiveString } from "./phoenix-sensitive.mjs";
import { receiptOk, readableSection } from './muse-wiring-state.mjs';
import { dailyEmptyReceipt, dailyPublicationWindow, poolArchiveDate } from "./pool-receipt.mjs";

const UNJUDGED = "未判定";
const isInt = (v) => Number.isSafeInteger(v);
const isCount = (v) => isInt(v) && v >= 0;
const isTime = (v) => isInt(v) && v >= 946684800000 && v < 4102444800000;
const text = (v, max = 300) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;

// 北京时间文本；无效/缺失返回 null，由调用方标未判定（不借用其他时点）。
export function beijingTime(v) {
  if (!isTime(v)) return null;
  return new Date(v + 28800000).toISOString().slice(0, 19).replace("T", " ") + " 北京时间";
}

// 原文链接只接受 http/https 且无内嵌凭据，与 capital-policy-workspaces 同口径。
export function safeOriginalUrl(v) {
  if (typeof v !== "string" || !v) return null;
  try {
    const u = new URL(v);
    return ["https:", "http:"].includes(u.protocol) && !u.username && !u.password ? u.href : null;
  } catch { return null; }
}

const KIND_NAMES = { original: "原始记录", revised: "已修订", retracted: "已撤回" };
const SUPPORT_NAMES = {
  "source-declared-unverified": "来源声明 · 未独立核验",
  superseded: "已被后续版本替代",
  retracted: "已撤稿",
  "security-removed": "证券关联已移除",
  unknown: "未知 · 不作研究支持",
};
const UNCERTAINTY_NAMES = {
  SOURCE_NOT_INDEPENDENTLY_VERIFIED: "来源未独立核验",
  LOCAL_CLOCK_NOT_ATTESTED: "本地时钟未认证",
  UNKNOWN_ORIGINAL_PUBLICATION_TIME: "原始发布时间未知",
  UNKNOWN_SOURCE_REVISION_TIME: "来源修订时间未知",
  MISSING_ORIGINAL_LINK: "缺原文链接",
  UNKNOWN_PDF_VISUAL_COMPLETENESS: "PDF 视觉完整性未知",
  MISSING_BODY: "缺正文",
  SUMMARY_ONLY: "仅供应商摘要",
};
const STAGE_NAMES = {
  consultation: "征求意见", announced: "文件发布", "effective-reported": "原文声明生效",
  "disbursement-reported": "原文声明拨付", "effect-reported": "原文声明效果",
  "issuer-retrospective": "主体事后说明", delayed: "延期", withdrawn: "撤回",
};
const DECLARATION_NAMES = {
  "current-declaration": "当前来源声明",
  "superseded-or-withdrawn-source": "历史声明 · 来源已修订或撤回",
  unbound: "原文引用待核验",
};

// The local journal's first record is an original in the local chain only.
function orderedClocks(clocks, cutoff) {
  let previous = 0;
  for (const ms of clocks) {
    if (ms == null) continue;
    if (!isTime(ms) || ms < previous || ms > cutoff) return false;
    previous = ms;
  }
  return true;
}
function newsItem(row,cutoff) {
  const e = row && typeof row === "object" ? row.evidence : null;
  if (!e || typeof e !== "object") return null;
  const firstCorrection = Object.hasOwn(e,'firstObservedEditionRevisedAt');
  const correction = firstCorrection ? e.firstObservedEditionRevisedAt : e.revisedAt;
  if ((firstCorrection && (e.kind !== 'original' || !isTime(correction))) ||
      (e.kind === 'original' && e.revisedAt != null) ||
      (correction != null && (!isTime(e.receivedAt) || !isTime(row.recordedAt))) ||
      !orderedClocks([e.publishedAt,correction,e.receivedAt,row.recordedAt],cutoff)) return null;
  const securities = Array.isArray(e.securities)
    ? [...new Set(e.securities.filter((c) => typeof c === "string" && /^\d{6}$/.test(c)))] : [];
  const uncertainty = Array.isArray(e.uncertainty)
    ? e.uncertainty.map((c) => UNCERTAINTY_NAMES[c] || String(c)).filter(Boolean) : [];
  return {
    title: text(e.title, 200),
    source: text(e.source, 80),
    kind: KIND_NAMES[e.kind] || null,
    support: SUPPORT_NAMES[row.supportStatus] || null,
    current: row.current === true ? true : row.current === false ? false : null,
    publishedAt: beijingTime(e.publishedAt),
    revision: beijingTime(correction),
    receivedAt: beijingTime(e.receivedAt),
    recordedAt: beijingTime(row.recordedAt),
    securities,
    url: safeOriginalUrl(e.url),
    bodyScope: text(e.bodyScope, 40),
    uncertainty,
  };
}

// A bare journal projection has no ok flag. If a receipt carries a flag,
// check it at both levels before treating an empty page as a valid archive.
function c19Result(reply, requireReceipt = false) {
  if (!readableSection(reply)) return null;
  if (!("result" in reply)) return reply;
  if (requireReceipt && receiptOk(reply) !== true) return null;
  const result = Object.getOwnPropertyDescriptor(reply, "result")?.value;
  return readableSection(result) ? result : null;
}

// C19 新闻证据结构化投影。reply 为 news-evidence 原始回包 {ok,result} 或 result 本身。
// 返回 {rows, items, issues}：rows 供通用卡行渲染，items 供机会池卡面列表，
// issues 为 partialErrors（回包形状/权限旗不符时不假绿）。
export function newsCardReadout(reply, { maxItems = 8 } = {}) {
  const issues = [];
  const result = c19Result(reply, true);
  if (!result || result.mode !== "news-evidence-readonly" || result.readonly !== true ||
      result.canTrade !== false || result.canNotify !== false || result.canTrain !== false) {
    return { rows: [["新闻证据", UNJUDGED + " · 回包模式/只读/权限旗未核平，不展示"]],
      items: [], issues: ["新闻证据回包未通过只读核对"] };
  }
  const now = Date.now();
  const cutoff = result.asOf === undefined ? now : result.asOf;
  if (!isTime(cutoff) || cutoff > now) {
    return { rows: [["新闻证据", UNJUDGED + " · 查询时点未核平，不展示"]],
      items: [], issues: ["新闻证据查询时点异常"] };
  }
  const s = result.summary && typeof result.summary === "object" ? result.summary : {};
  const cov = result.contentCoverage && typeof result.contentCoverage === "object"
    ? result.contentCoverage : {};
  const timing = result.receiptTiming && typeof result.receiptTiming === "object"
    ? result.receiptTiming : {};
  const count = (v) => (isCount(v) ? String(v) : UNJUDGED);
  const rows = [
    ["证据范围", "版本记录 " + count(result.total) + " 条 · 当前事件 " + count(s.currentEvents) +
      " · 已撤回 " + count(s.retractedEvents) + " · 未知 " + count(s.unknownEvents)],
    ["可作研究支持", count(s.eligibleForResearchSupport) + " 条 · 独立来源" +
      (cov.independentSourcesVerified === true ? "已核验" : "未核验（同文转载不重复计数）")],
    ["文本覆盖", "合格声明 " + count(cov.eligibleStatements) + " · 不同原文 " +
      count(cov.distinctExactTexts) + " · 重复声明 " + count(cov.duplicateStatements)],
    ["时点完整性", "发布时间/接收时点未知 " + count(timing.unknownPublicationOrReceipt) +
      " 条 · 政策分类" + (timing.policyClassificationCertified === true ? "已认证" : "未判定") +
      " · 实时检出" + (timing.realTimeDetectionCertified === true ? "已认证" : "未判定")],
    ["用途边界", "仅研究证据 · 不交易 · 不通知 · 不训练"],
  ];
  const rawRows = Array.isArray(result.rows) ? result.rows : null;
  if (!rawRows) issues.push("新闻证据 rows 缺失，逐条事件未判定");
  const checked = (rawRows || []).map(row=>newsItem(row,cutoff)).filter(Boolean);
  const items = checked.slice(0, maxItems);
  if (rawRows && checked.length !== rawRows.length) issues.push("新闻证据逐条字段或时点未核平");
  for (const item of items) {
    rows.push(["事件 · " + (item.title || UNJUDGED),
      [item.kind || UNJUDGED, item.support || UNJUDGED,
       "来源 " + (item.source || UNJUDGED),
       "发布 " + (item.publishedAt || UNJUDGED),
       "接收 " + (item.receivedAt || UNJUDGED),
       "入档 " + (item.recordedAt || UNJUDGED),
       ...(item.revision ? ["修订 " + item.revision] : []),
       "关联 " + (item.securities.length ? item.securities.join("、") : UNJUDGED),
       item.url ? "原文可打开" : "原文链接" + UNJUDGED].join(" · ")]);
  }
  if (rawRows && !rawRows.length)
    rows.push(["逐条事件", "暂无已入档事件（不等于无重大事项）"]);
  return { rows, items, issues };
}

// Both policy entry points consume the same dated projection.
export function policyTimeline(result,now=Date.now()) {
  if (!Array.isArray(result?.stages) || result.policyTimelineInvalid === true ||
      (Object.hasOwn(result,"asOf") && !isTime(result.asOf)) ||
      !orderedClocks([result.reportAt,result.asOf],now) ||
      (result.stages.length && result.reportAt === null)) return {stages:[],rejected:true};
  const cutoff = result.reportAt ?? result.asOf ?? now;
  const stages = result.stages.filter(s=>isTime(s?.declaredAt) &&
    (s.status !== "current-declaration" || text(s.source,80)) &&
    (!(Object.hasOwn(s,"sourceReceivedAt") || Object.hasOwn(s,"newsRecordedAt")) ||
      (isTime(s.sourceReceivedAt) && isTime(s.newsRecordedAt))) &&
    orderedClocks([s.originalPublishedAt,s.publishedAt,s.sourceReceivedAt,s.newsRecordedAt,s.declaredAt],cutoff));
  return {stages,rejected:stages.length !== result.stages.length || result.rejectedStageCount > 0};
}

// C19 政策阶段结构化投影。reply 为 capital-policy 原始回包 {ok,result} 或 result。
// 与 muse-live policyPanels 同字段口径；缺失标未判定，阶段不推断。
export function policyStageRows(reply, { maxStages = 8 } = {}) {
  const result = c19Result(reply);
  if (!result || result.mode !== "capital-policy-readout-v1" ||
      result.researchOnly !== true || result.canTrade !== false || result.canNotify !== false) {
    return { rows: [["政策阶段", UNJUDGED + " · capital-policy 回包未核平或本次未读取"]],
      issues: ["政策阶段回包未通过只读研究核对"] };
  }
  if (!Array.isArray(result.stages)) return { rows: [["政策阶段", UNJUDGED + " · stages 字段缺失"]],
    issues: ["政策阶段 stages 缺失"] };
  const {stages,rejected} = policyTimeline(result);
  const issues = rejected ? ["政策阶段来源或时点未核平，相关记录未展示"] : [];
  if (rejected && !stages.length) return {rows:[["政策阶段",UNJUDGED + " · " + issues[0]]],issues};
  if (!stages.length)
    return { rows: [["政策阶段", "暂无已归档政策阶段证据（取得原文、可知时间与关联证券后展示）"]],
      issues: [] };
  const rows = stages.slice(0, maxStages).map((st) => {
    const o = st && typeof st === "object" ? st : {};
    const securities = Array.isArray(o.securities)
      ? [...new Set(o.securities.filter((c) => typeof c === "string" && /^\d{6}$/.test(c)))] : [];
    return ["政策 · " + (STAGE_NAMES[o.stage] || UNJUDGED) + " · " + (text(o.policyId, 80) || UNJUDGED),
      [DECLARATION_NAMES[o.status] || UNJUDGED,
       "来源 " + (text(o.source, 80) || UNJUDGED),
       "原文首发 " + (beijingTime(o.originalPublishedAt) || UNJUDGED),
       "本版发布 " + (beijingTime(o.publishedAt) || UNJUDGED),
       "接收 " + (beijingTime(o.sourceReceivedAt) || UNJUDGED),
       "资讯入档 " + (beijingTime(o.newsRecordedAt) || UNJUDGED),
       "归档 " + (beijingTime(o.declaredAt) || UNJUDGED),
       "原文生效 " + (text(o.effectiveDate, 20) || UNJUDGED),
       "关联 " + (securities.length ? securities.join("、") : UNJUDGED),
       safeOriginalUrl(o.url) ? "原文可打开" : "原文链接" + UNJUDGED].join(" · ")];
  });
  return { rows, issues };
}

// C31 缓存磁盘正式卡面投影。reply 为 capabilities 原始回包。
// GET 只给计数与能力旗；扫描/账本/保存/历史刷新 POST-only，逐项说明态，
// 不自动触发、不冒充已扫描。磁盘计数上限 100，达上限标「至少 100」。
export function cacheCardReadout(reply) {
  const issues = [];
  const d = reply && typeof reply === "object" ? reply : null;
  const caps = d && d.capabilities && typeof d.capabilities === "object" ? d.capabilities : null;
  if (!d || d.ok !== true || !caps) {
    return { rows: [["缓存磁盘", UNJUDGED + " · capabilities 回包未核平"]],
      issues: ["缓存能力回包未通过核对"] };
  }
  const flag = (v) => (v === true ? "可用" : v === false ? "不可用" : UNJUDGED);
  const memory = isCount(d.memoryKlineCount) ? String(d.memoryKlineCount) : UNJUDGED;
  let disk;
  if (text(d.diskError, 200)) { disk = "未知 · " + text(d.diskError, 200); issues.push("研究磁盘目录不可读"); }
  else if (!isCount(d.diskKlineCountAtMost100) || d.diskKlineCountAtMost100 > 100) disk = UNJUDGED;
  else disk = d.diskKlineCountAtMost100 === 100 ? "至少 100" : String(d.diskKlineCountAtMost100);
  const postOnly = "POST-only · 本卡不自动触发 · 请到编辑工作区操作并回读";
  const rows = [
    ["内存 K 线条目", memory],
    ["磁盘证券文件", disk + "（按证券文件计数，最多列 100 份；数量不证明历史有效或实时）"],
    ["导入扫描 / 导入账本", flag(caps.uploadScan) + " / " + flag(caps.uploadLedger)],
    ["内存扫描能力", flag(caps.memoryCacheScan)],
    ["磁盘扫描 / 磁盘账本能力", flag(caps.diskCacheScan) + " / " + flag(caps.diskCacheLedger)],
    ["实时供应商已验证", caps.liveProviderVerified === true ? "是" :
      caps.liveProviderVerified === false ? "否 · 数据来源未经供应商认证" : UNJUDGED],
    ["远程认证已实测", flag(caps.remoteHttpAuthTested)],
    ["内存扫描执行", postOnly],
    ["缓存账本读取", postOnly],
    ["磁盘扫描 / 磁盘账本", postOnly],
    ["保存 K 线缓存到磁盘", postOnly + " · 写磁盘须确认"],
    ["刷新历史", postOnly],
    ["只读投影阻塞", "扫描/账本无 GET 投影（不新增接口边界下交统一裁定）；本卡只呈现 GET 计数与能力旗"],
  ];
  if (text(d.note, 200)) rows.push(["回包说明", text(d.note, 200)]);
  return { rows, issues };
}

// ---- 凤凰 UI 线子任务 F：设计落地结构化投影（纯函数）----
// 短线研究入口：只深链既有 nova lab/shortline-* 路由，不搬渲染器、不新增后端。
export const SHORTLINE_HUB_LINKS = [
  ["短线研究总览", "lab/shortline-overview"], ["短线自动校验", "lab/shortline-new"],
  ["校验记录", "lab/shortline-checks"], ["95项战法因子", "lab/shortline-library"],
  ["参数验证与审批", "lab/shortline-versions"], ["参数与黑名单", "lab/shortline-settings"],
  ["因子代号词典", "lab/shortline-dictionary"], ["题材梯队", "lab/shortline-structure"],
  ["公告压力与筹码", "lab/shortline-pressure"], ["K线样本回测", "lab/shortline-backtest"],
  ["数据导入", "lab/shortline-import"], ["交易样本学习", "lab/shortline-trades"],
  ["结构化复盘", "lab/shortline-review"], ["纪律与错题", "lab/shortline-mistakes"],
  ["日志与打包", "lab/shortline-journal"], ["开始使用", "lab/shortline-setup"],
];

// C39 投资助手结构化：facts 来自 investment-assistant-view 只读口径
// （assistantAuditReadout/assistantAuditFacts），history 为已核验分页摘要。
export function assistantCardRows(facts, history) {
  const rows = [];
  if (Array.isArray(facts) && facts.length)
    for (const line of facts) rows.push(["发送条件与历史覆盖", String(line)]);
  else rows.push(["发送条件", UNJUDGED + " · 助理只读概览未核平，不展示转储"]);
  if (history && typeof history === "object") {
    rows.push(["历史分页",
      "已保存区间匹配 " + (isCount(history.matchedTransitions) ? history.matchedTransitions : UNJUDGED) +
      " 条 · 本页 " + (isCount(history.offset) && isCount(history.rows)
        ? (history.offset + 1) + "—" + (history.offset + history.rows) : UNJUDGED) +
      " · 更早历史完整性未知 · 手机接收未确认"]);
    rows.push(["历史覆盖区间",
      (beijingTime(history.fromAt) || UNJUDGED) + " 至 " + (beijingTime(history.throughAt) || UNJUDGED) +
      "（归档起点之前未知）"]);
  } else rows.push(["历史分页", UNJUDGED + " · 历史页未核平，不以空历史冒充无记录"]);
  rows.push(["保存入口", "订阅设置保存请到编辑工作区（inbox/assistant）；本卡只读核对"]);
  return rows;
}

// C34 受控源码：只呈现授权清单计数与按需说明，绝不开卡拉 source-all 全量。
export function sourceAuthRows(role, count) {
  return [
    ["源码权限", role !== "edit" ? "所有者身份待核验" :
      count === null || count === undefined ? "授权范围" + UNJUDGED :
      "所有者可选 " + count + " 个文件"],
    ["读取范围", "仅核对授权清单，未读取文件内容；全量源码汇总（source-all）不在开卡时拉取"],
    ["按需读取", "单文件读取/下载/保存请到源码管理（settings/source）逐文件操作并回读"],
  ];
}

// C35 发布收件箱结构化：请求列表计数/来源/上次发布，缺字段未判定。
export function releaseCardRows(reply) {
  const d = reply && typeof reply === "object" ? reply : null;
  if (!d || d.ok !== true || !Array.isArray(d.requests))
    return { rows: [["发布请求", UNJUDGED + " · release/requests 回包未核平"]],
      issues: ["发布请求回包未通过核对"] };
  const byStatus = {};
  for (const r of d.requests) {
    const s = text(r && r.status, 40) || UNJUDGED;
    byStatus[s] = (byStatus[s] || 0) + 1;
  }
  const rows = [
    ["请求总数", isCount(d.count) && d.count === d.requests.length
      ? String(d.count) : UNJUDGED + "（count 与列表不一致）"],
    ["按状态", Object.entries(byStatus).map(([k, v]) => k + " " + v).join(" · ") || "暂无请求"],
    ["收件箱来源", text(d.source, 40) || UNJUDGED],
    ["同步时点", beijingTime(d.syncedAt) || UNJUDGED],
    ["在线版本", text(d.onlineVer, 40) || UNJUDGED],
    ["上次发布", d.lastRelease && typeof d.lastRelease === "object"
      ? (text(d.lastRelease.version, 40) || UNJUDGED) + " · " +
        (beijingTime(d.lastRelease.at) || text(d.lastRelease.at, 40) || UNJUDGED)
      : UNJUDGED + " · 无发布记录回包"],
    ["发布动作", "发布/更新阶段不在本卡执行；正式部署仅限既有发布流程，请到编辑工作区核对"],
  ];
  for (const r of d.requests.slice(0, 8))
    rows.push(["请求 · " + (text(r && r.file, 80) || UNJUDGED),
      (text(r && r.status, 40) || UNJUDGED) + " · " + (text(r && r.summary, 160) || UNJUDGED)]);
  return { rows, issues: isCount(d.count) && d.count === d.requests.length
    ? [] : ["发布请求 count 与列表不一致"] };
}

// C38 雷达范围：publicOnly 为后端按身份裁剪的范围旗（true=仅公开发现、
// false=含编辑私有记录）。字段存在（布尔）才呈现；回包未下发时不猜身份范围。
// 可传多个回包（radar market-frame / receiver / abnormal），取首个布尔值。
export function radarScopeRows(...replies) {
  const levels = [];
  for (const reply of replies) {
    if (!reply || typeof reply !== "object") continue;
    levels.push(reply, reply.result, reply.frame, reply.receiver, reply.result?.receiver);
  }
  for (const level of levels) {
    if (level && typeof level === "object" && typeof level.publicOnly === "boolean") {
      return [["雷达范围 publicOnly", level.publicOnly
        ? "true · 仅公开市场发现（只读范围，私有记录未下发）"
        : "false · 含编辑私有记录（编辑范围）"]];
    }
  }
  return [];
}

// C38 异动证据（abnormal-move GET cacheOnly 只读呈现）。
// 第二参可选传雷达回包（market-frame/receiver），用于呈现 publicOnly 范围旗。
export function abnormalMoveRows(reply, radarReply, now = Date.now()) {
  const d = reply && typeof reply === "object" ? reply : null;
  if (!d || typeof d.status !== "string")
    return { rows: [["异动证据", UNJUDGED + " · abnormal-move 回包未核平"],
        ...radarScopeRows(d, radarReply)],
      issues: ["异动证据回包未通过核对"] };
  const issues = [];
  const statusNames = { ok: "已取得", partial: "部分覆盖", unavailable: "不可用",
    computing: "计算中", error: "读取失败" };
  if (d.status !== "ok") issues.push("异动证据状态 " + (statusNames[d.status] || d.status));
  const items = Array.isArray(d.items) ? d.items : null;
  if (!items) issues.push("异动证据 items 缺失");
  // scanAbnormalMove returns page count, hit total, then the independently
  // evaluated denominator. Missing history is outside that denominator.
  const c = d.scanCoverage;
  const modern = "totalScanned" in d || (c && typeof c === "object");
  const complete = !!c && c.evaluated > 0 && c.missingHistory === 0 && c.unprocessed === 0;
  const covered = c && [c.evaluated, c.eligible, c.missingHistory, c.unprocessed].every(isCount) &&
    c.evaluated === d.totalScanned && c.eligible === c.evaluated + c.missingHistory + c.unprocessed &&
    c.completeForEligible === complete &&
    d.status === (complete ? "ok" : c.evaluated ? "partial" : "unavailable");
  const counts = covered && items && d.total === c.reportedHits &&
    (d.total === null ? !complete && d.count === null && !items.length :
      isCount(d.total) && d.total <= c.evaluated && d.count === items.length &&
      d.count <= d.total && (d.count > 0 || (complete && d.total === 0)));
  const expired = !isTime(now) || !isTime(d.asOf) || d.asOf > now ||
    (d.validThrough != null && (!isTime(d.validThrough) || d.validThrough < now));
  // Check only evidence supplied by this receipt. Older journal entries
  // never borrow a closing price or a timestamp from the current stock list.
  const symbols = new Set();
  const invalidHit = modern && items && items.some(item => {
    if (typeof item?.code !== "string" || !/^\d{6}$/.test(item.code) || symbols.has(item.code)) return true;
    symbols.add(item.code);
    const h = item.historyEvidence;
    const day = poolArchiveDate(item.evidenceDay);
    const end = h?.endBasis === "daily-bar" ? h.endClose :
      h?.endBasis === "intraday-quote" ? h.endPrice : null;
    if (!day || h?.endDay !== day || !poolArchiveDate(h.startDay) || h.startDay >= day ||
        item.days !== 3 || !Number.isFinite(h.startClose) || h.startClose <= 0 ||
        !Number.isFinite(end) || end <= 0 || !Number.isFinite(item.gain) ||
        !Number.isFinite(item.threshold) || item.threshold <= 0) return true;
    for (const at of [item.quoteAt, item.receivedAt, h.endQuoteAt, h.receivedAt]) {
      if (at != null && (!isTime(at) || at > d.asOf)) return true;
    }
    if (item.quoteAt != null && (beijingTime(item.quoteAt).slice(0, 10) !== day ||
        (item.receivedAt != null && item.receivedAt < item.quoteAt))) return true;
    if (h.endBasis === "intraday-quote" && (!isTime(h.endQuoteAt) ||
        h.endQuoteAt !== item.quoteAt || (h.expiresAt != null && (!isTime(h.expiresAt) || h.expiresAt < now)))) return true;
    const gain = (end - h.startClose) / h.startClose * 100;
    // The provider classifies on the raw gain, then rounds only for display.
    return !Number.isFinite(gain) || +gain.toFixed(2) !== item.gain ||
      (item.nearThr != null && (!Number.isFinite(item.nearThr) || gain < item.nearThr)) ||
      item.status !== (gain >= item.threshold ? "top" : "near");
  });
  const conflict = modern && (!counts || invalidHit);
  if (expired) issues.push("异动证据已过期或时点待核对");
  if (conflict) issues.push(invalidHit ? "异动逐票时点、身份或区间涨幅不一致" : "异动分母与命中记录不一致");
  const usable = !expired && !conflict && items;
  const visible = usable ? items.slice(0, 8) : [];
  const state = expired ? "时点失效" : conflict ? "分母待核对" : statusNames[d.status] || UNJUDGED;
  const rows = [
    ["异动状态", state + " · " + (beijingTime(d.asOf) || UNJUDGED)],
    ["命中 / 已判定", usable && counts && c.evaluated > 0
      ? (d.total ?? UNJUDGED) + " / " + c.evaluated +
        (d.count == null ? "" : " · 本页 " + d.count + " 只 · 展示 " + visible.length + " 只")
      : UNJUDGED],
    ["判定覆盖", usable && counts && c.eligible > 0
      ? c.evaluated + " / " + c.eligible + " · 缺日线 " + c.missingHistory + " · 未处理 " + c.unprocessed
      : UNJUDGED],
    ["行情快照时点", beijingTime(d.stockSnapshotAt) || UNJUDGED],
  ];
  if (usable && text(d.note, 200)) rows.push(["回包说明", text(d.note, 200)]);
  for (const item of visible) {
    const o = item && typeof item === "object" ? item : {};
    const stage = o.status === "top" ? "达到" : o.status === "near" ? "接近" : null;
    const gain = o.days === 3 && Number.isFinite(o.gain) ? "3 日累计 " + o.gain + "%" : UNJUDGED;
    const threshold = stage && Number.isFinite(o.threshold) ? stage + " " + o.threshold + "% 观察阈值" +
      (o.status === "near" && Number.isFinite(o.nearThr) ? "（接近线 " + o.nearThr + "%）" : "") : null;
    const end = o.historyEvidence, day = poolArchiveDate(o.evidenceDay);
    const basis = end?.endBasis === "intraday-quote" ? "盘中" : end?.endBasis === "daily-bar" ? "日线" : null;
    const endpoint = day && end?.endDay === day && basis ? basis + "终点 " + day : null;
    rows.push(["异动 · " + (text(o.name, 40) || "") + " " +
      (/^\d{6}$/.test(o.code || "") ? o.code : UNJUDGED),
      [gain, threshold || text(o.kind, 40) || text(o.type, 40),
       "当日 " + (Number.isFinite(o.pct) ? o.pct + "%" : UNJUDGED), endpoint,
       beijingTime(o.quoteAt) || beijingTime(o.at), text(o.reason, 120)].filter(Boolean).join(" · ")]);
  }
  if (usable && !items.length && d.status === "ok")
    rows.push(["异动条目", counts && d.total === 0 ? "本次缓存扫描无命中（不等于全市场无异动）"
      : "未返回条目，覆盖待核对（不等于全市场无异动）"]);
  rows.push(...radarScopeRows(d, radarReply));
  rows.push(["触发边界", "本卡只读缓存结果（GET cacheOnly），不强制扫描；强制扫描请到编辑工作区"]);
  return { rows, issues };
}

// C04 竞价强势 dry 预览（不发送）：只呈现计数/时点/预览文本摘要。
export function auctionStrongRows(reply) {
  const d = reply && typeof reply === "object" ? reply : null;
  if (!d || d.ok !== true || d.sent !== false)
    return { rows: [["竞价强势预览", UNJUDGED + " · " +
        (text(d && d.error, 200) || "dry 预览回包未核平，未发送")]],
      issues: ["竞价强势 dry 预览未取得"] };
  return { rows: [
    ["竞价强势预览", "dry 预览 · 未发送到飞书"],
    ["有效竞价样本", isCount(d.validCount) ? String(d.validCount) : UNJUDGED],
    ["强势票数", isCount(d.strong) ? String(d.strong) : UNJUDGED],
    ["竞价时点", text(d.auctionTime, 40) || beijingTime(d.auctionTime) || UNJUDGED],
    ["预览正文", text(d.preview, 600) || UNJUDGED],
    ["真实补发", "真实发送请到编辑工作区确认（将真实发送到飞书）；本卡只做 dry 预览"],
  ], issues: [] };
}

// C03 扫描状态行：复用 /api/state 既有 trendScan/steadyUp/ztPre 字段。
// The closing archive can restore a different list/basis from the live task.
// A task failure may also leave outN (and older task.n) at the last success.
export function dailyScanDeadlines(state, now=Date.now()) {
  if (!state) return [];
  return ["trendScan", "steadyUp", "ztPre"].map(key=>dailyPublicationWindow(state,key,now).deadline)
    .filter(Number.isSafeInteger);
}
export function scanStatusRows(state) {
  const s = state && typeof state === "object" ? state : {};
  const now = Date.now(), target = poolArchiveDate(s.closeSession?.day ?? s.marketClock?.day);
  const line = (label, key, taskKey = key) => {
    const items = s[key], basis = s[key + "Basis"], p = basis?.publication;
    const run = s.dailyPoolRuns?.[key], prog = s[key + "Prog"];
    const task = s.taskState?.[taskKey], out = s.outN?.[taskKey];
    const day = poolArchiveDate(basis?.day), shown = Array.isArray(items) ? items.length : null;
    const basisText = day || poolArchiveDate(basis?.tradeDate) || beijingTime(basis?.at) || UNJUDGED;
    const row = (result, status) => [label, result + " · 状态 " + status + " · 依据日/时点 " + basisText];
    const unknown = "结果 " + UNJUDGED + (shown ? " · 保留列表 " + shown + " 只" : "");
    if (run === "computing" || prog?.running === true) return row(unknown, "扫描中");
    if (dailyPublicationWindow(s, key, now).invalid) return row("结果 " + UNJUDGED, "日线原件已失效");
    if (receiptOk(task) === false || task?.done === "fail" || receiptOk(prog) === false && (prog.t || prog.error)) {
      return row(unknown, "上轮失败");
    }
    if (run === "not-run" && !basis && shown === 0 && !task?.t) return row(unknown, "未运行");
    if (s.staleState?.[key]?.kind === "held") return row(unknown, "沿用上次");
    if (basis?.stale || day && target && day !== target) return row(unknown, "依据日不符");
    if (!day || day !== target || basis.stale !== false || poolArchiveDate(basis.expect) !== day ||
        s.freezeUnavailable || !isTime(p?.scannedAt) || !isTime(task?.t) ||
        p.scannedAt > task.t || task.t > now || receiptOk(task) !== true || task.error || prog?.error || !isCount(task.n) ||
        task.n !== out?.n || task.n !== p.screened || shown === null ||
        !isCount(out.shown) || out.shown < shown || out.shown > task.n ||
        (key !== "steadyUp" && (receiptOk(prog) !== true || prog.total !== task.n || prog.scanned !== p.scanned)))
      return row(unknown, UNJUDGED);
    if (task.n === 0)
      return task.done === "empty" && dailyEmptyReceipt(s, key, now)?.count === 0
        ? row("结果 0 只", "上轮完成") : row(unknown, UNJUDGED);
    if (task.done !== "yield" || run !== "unconfirmed" || !shown ||
        basis.freshN !== basis.totalN || !isCount(basis.totalN) || basis.totalN < task.n ||
        !isCount(p.excluded) || !isCount(p.unjudged) || !isCount(p.scanned) ||
        p.screened + p.excluded + p.unjudged !== p.scanned ||
        !Array.isArray(p.codes) || p.codes.length !== shown || new Set(p.codes).size !== shown ||
        !items.every((r, i) => r?.trendScannedAt === p.scannedAt && typeof r.code === "string" && /^\d{6}$/.test(r.code) &&
          r.code === p.codes[i] && poolArchiveDate(r.researchEvidence?.tradeDate) === day))
      return row(unknown, UNJUDGED);
    return row("结果 " + task.n + " 只" + (task.n > shown ? " · 列出前 " + shown + " 只" : ""),
      p.unjudged ? "部分未判定" : "上轮完成");
  };
  return [
    line("趋势扫描 trend-scan", "trendScan"),
    line("连续收涨 steady-up", "steadyUp"),
    line("涨停前形态 ztpre", "ztPre", "ztpre"),
    ["扫描触发", "所有者可在工作区手动触发扫描（trend-scan / steady-up / ztpre）。scan-now 为巡检自检、可能发送自检消息，不作普通扫描按钮"],
  ];
}

// C40 证据白名单（与 tianshu evidenceRows 同口径的键名集合）：
// 白名单内字段由结构化行呈现，白名单外字段走 evidenceExtraRows 安全展示。
export const EVIDENCE_KNOWN_KEYS = Object.freeze([
  "runId", "symbol", "tradeDate", "day", "asOf", "generatedAt", "observedAt",
  "triggerAt", "knownAt", "sourceAt", "updatedAt", "source", "sourceLabel",
  "score", "finalScore", "evidenceScore", "totalScore", "threshold",
  "thresholds", "verdict", "status", "contra", "opposition",
  "counterEvidence", "knownRisks", "risk", "risks", "invalid",
  "invalidation", "invalidWhen",
]);

// C40 白名单外字段安全展示：只取各证据路顶层（result 解包后）标量与
// 数组计数/标量前几项，对象只报字段数不展开，避免把不同记录分支拼成一条证据。
// 敏感键整键过滤、普通键下敏感字符串脱敏、长串截断、总行数封顶并明示截断。
export function evidenceExtraRows(data, { maxRows = 24 } = {}) {
  const sections = [["workbench", "封存研究档案"], ["deep", "深度研究"],
    ["automatic", "自动研究证据"], ["closeReview", "收盘复盘证据"],
    ["signals", "冻结信号证据"]];
  const known = new Set(EVIDENCE_KNOWN_KEYS);
  const rows = [];
  let omitted = 0;
  const showScalar = (v) => {
    if (v == null) return null;
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
    if (typeof v === "boolean") return String(v);
    if (typeof v === "string" && v.trim()) {
      const scrubbed = scrubSensitiveString(v.trim());
      return scrubbed.length > 160 ? scrubbed.slice(0, 160) + "…" : scrubbed;
    }
    return null;
  };
  for (const [key, label] of sections) {
    let value = data && typeof data === "object" ? data[key] : null;
    if (value && value.result && typeof value.result === "object" &&
        !Array.isArray(value.result)) value = value.result;
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    for (const field of Object.keys(value)) {
      if (known.has(field) || isSensitiveKey(field)) continue;
      const v = value[field];
      let shown = showScalar(v);
      if (shown == null && Array.isArray(v)) {
        const scalars = v.slice(0, 5).map(showScalar).filter(x => x != null);
        shown = v.length + " 项" + (scalars.length ? "：" + scalars.join("；") : "（条目为对象，未展开）") +
          (v.length > 5 ? "；…余 " + (v.length - 5) + " 项" : "");
      } else if (shown == null && v && typeof v === "object") {
        shown = "对象 · " + Object.keys(v).filter(k => !isSensitiveKey(k)).length +
          " 个非敏感字段（未展开，不与白名单字段拼凑）";
      }
      if (shown == null) continue;
      if (rows.length >= maxRows) { omitted++; continue; }
      rows.push([label + " · 其他字段 " + field, shown + "（字段 " + key + "." + field + "）"]);
    }
  }
  if (omitted)
    rows.push(["其他字段截断", "还有 " + omitted + " 个白名单外字段未展示（行数封顶 " + maxRows + "，不等于不存在）"]);
  return rows;
}

// C24 空档案 422 识别：仅明确空档案语义才算空态，真错误不吞。
export function isEmptyArchiveError(env) {
  const msg = env && env.error && typeof env.error.message === "string"
    ? env.error.message : "";
  const code = env && env.error && env.error.code;
  return /暂无.*(档案|记录|封存)|空档案|no archive|empty archive|研究查询、输入或私有档案校验失败，原档案保留/.test(msg) ||
    code === "EMPTY_ARCHIVE";
}
