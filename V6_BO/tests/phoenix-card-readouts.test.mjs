// 凤凰补验收 B：C19 政策/新闻结构化 + C31 缓存正式卡面投影回归。
// 夹具按既有接口真实形状（news-evidence-journal query / capital-policy /
// capabilities），缺字段必须标未判定，不得硬编或填零。
import { test } from "node:test";
import assert from "node:assert/strict";
import { newsCardReadout, policyStageRows, cacheCardReadout, safeOriginalUrl }
  from "../public/nova/phoenix-card-readouts.mjs";

const T = 1766620800000; // 2025-12-25 00:00 北京时间附近的合法时点
const newsReply = (over = {}) => ({ ok: true, result: {
  schemaVersion: 1, mode: "news-evidence-readonly", total: 2, readonly: true,
  canTrade: false, canTrain: false, canNotify: false,
  summary: { totalRevisions: 2, currentEvents: 1, retractedEvents: 0,
    eligibleForResearchSupport: 1, unknownEvents: 0 },
  contentCoverage: { eligibleStatements: 1, distinctExactTexts: 1,
    duplicateStatements: 0, independentSourcesVerified: false },
  receiptTiming: { unknownPublicationOrReceipt: 0,
    policyClassificationCertified: false, realTimeDetectionCertified: false },
  rows: [{ sequence: 2, recordedAt: T + 3000, current: true, associated: true,
    supportStatus: "source-declared-unverified",
    evidence: { source: "eastmoney-fast-news", kind: "original", title: "政策发布",
      bodyScope: "provider-summary", url: "https://example.com/a",
      securities: ["002559"], publishedAt: T, receivedAt: T + 1000,
      uncertainty: ["SOURCE_NOT_INDEPENDENTLY_VERIFIED", "SUMMARY_ONLY"] } }],
  ...over } });

test("C19 新闻：结构化行含发布/接收/入档三时点与关联证券", () => {
  const { rows, items, issues } = newsCardReadout(newsReply());
  const text = rows.map((r) => r.join("=")).join("\n");
  assert.deepEqual(issues, []);
  assert.match(text, /版本记录 2 条 · 当前事件 1/);
  assert.match(text, /独立来源未核验/);
  assert.match(text, /政策分类未判定/);
  assert.match(text, /事件 · 政策发布/);
  assert.match(text, /发布 .*北京时间 · 接收 .*北京时间 · 入档 .*北京时间/);
  assert.match(text, /关联 002559/);
  assert.equal(items[0].url, "https://example.com/a");
  assert.deepEqual(items[0].uncertainty, ["来源未独立核验", "仅供应商摘要"]);
});

test("C19 新闻：缺字段标未判定，不填零不借时点", () => {
  const reply = newsReply({ total: undefined, summary: {}, contentCoverage: {},
    receiptTiming: {}, rows: [{ recordedAt: null, current: null,
      evidence: { kind: "original", title: "", securities: ["bad"], publishedAt: null,
        receivedAt: null, url: "javascript:alert(1)", uncertainty: [] } }] });
  const { rows, items } = newsCardReadout(reply);
  const text = rows.map((r) => r.join("=")).join("\n");
  assert.match(text, /版本记录 未判定/);
  assert.match(text, /事件 · 未判定/);
  assert.match(text, /发布 未判定 · 接收 未判定 · 入档 未判定/);
  assert.match(text, /关联 未判定/);
  assert.match(text, /原文链接未判定/);
  assert.equal(items[0].url, null);
  assert.ok(!/版本记录 0/.test(text));
});

test("C19 新闻：回包模式/权限旗不符不假绿；空 rows 不等于无重大事项", () => {
  const bad = newsCardReadout({ ok: true, result: { mode: "other", rows: [] } });
  assert.ok(bad.issues.length);
  assert.match(bad.rows[0][1], /未判定/);
  const empty = newsCardReadout(newsReply({ rows: [], total: 0 }));
  assert.match(empty.rows.map((r) => r.join("=")).join("\n"), /不等于无重大事项/);
  assert.equal(safeOriginalUrl("https://user:pw@example.com/"), null);
});

test("C19 政策阶段：同 capital-policy 字段口径，缺失未判定", () => {
  const ok = policyStageRows({ ok: true, result: {
    mode: "capital-policy-readout-v1", researchOnly: true, canTrade: false,
    canNotify: false, stages: [{ stage: "announced", policyId: "p1",
      status: "current-declaration", source: "gov", publishedAt: T,
      declaredAt: T + 1000, effectiveDate: "2026-01-01", securities: ["002559"],
      url: "https://example.com/p" }] } });
  assert.deepEqual(ok.issues, []);
  assert.match(ok.rows[0].join("="), /政策 · 文件发布 · p1/);
  assert.match(ok.rows[0][1], /当前来源声明 · 来源 gov/);
  const missing = policyStageRows(null);
  assert.match(missing.rows[0][1], /未判定/);
  assert.ok(missing.issues.length);
  const empty = policyStageRows({ result: { mode: "capital-policy-readout-v1",
    researchOnly: true, canTrade: false, canNotify: false, stages: [] } });
  assert.match(empty.rows[0][1], /暂无已归档/);
});

const capsReply = (over = {}) => ({ ok: true, verifiedLive: false,
  capabilities: { uploadScan: true, uploadLedger: true, memoryCacheScan: true,
    diskCacheScan: true, diskCacheLedger: true, liveProviderVerified: false,
    remoteHttpAuthTested: false },
  memoryKlineCount: 12, diskKlineCountAtMost100: 100, diskError: null,
  note: "数据来源未经供应商认证；研究结果不构成实时行情或实盘收益", ...over });

test("C31 正式卡面：GET 计数结构化，磁盘达上限标至少 100", () => {
  const { rows, issues } = cacheCardReadout(capsReply());
  const text = rows.map((r) => r.join("=")).join("\n");
  assert.deepEqual(issues, []);
  assert.match(text, /内存 K 线条目=12/);
  assert.match(text, /磁盘证券文件=至少 100/);
  assert.match(text, /实时供应商已验证=否/);
  assert.match(text, /保存 K 线缓存到磁盘=POST-only/);
  assert.match(text, /无 GET 投影/);
});

test("C31：diskError/缺字段不填零，形状不符不假绿", () => {
  const err = cacheCardReadout(capsReply({ diskError: "研究磁盘目录不可读，请检查存储后重新读取。",
    diskKlineCountAtMost100: null, memoryKlineCount: undefined }));
  const text = err.rows.map((r) => r.join("=")).join("\n");
  assert.match(text, /内存 K 线条目=未判定/);
  assert.match(text, /磁盘证券文件=未知/);
  assert.ok(err.issues.length);
  const bad = cacheCardReadout({ ok: false });
  assert.match(bad.rows[0][1], /未判定/);
  assert.ok(bad.issues.length);
});
