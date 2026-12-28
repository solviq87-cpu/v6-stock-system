// 凤凰 UI 线子任务F round2 回归：红方高4/中10/低5 + 设计落地投影。
// 原反例复跑：畸形回包、敏感转储、假绿口径不得换容易样例。
import vm from 'node:vm';
import { aShareCalendarDate } from '../src/core/a-share-calendar.js';
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isSensitiveKey, scrubSensitiveString, redactSensitive }
  from "../public/nova/phoenix-sensitive.mjs";
import { SHORTLINE_HUB_LINKS, assistantCardRows, sourceAuthRows, releaseCardRows,
  abnormalMoveRows, auctionStrongRows, scanStatusRows, isEmptyArchiveError }
  from "../public/nova/phoenix-card-readouts.mjs";
import { decisionAccountReviewRows, reviewEnvelopeState }
  from "../public/nova/daily-pick-review.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (rel) => fs.readFileSync(path.join(here, rel), "utf8");
const T = 1766620800000;

test("H3 敏感键：api_key/privateKey/sessionId/sharecode 等全过滤", () => {
  for (const key of ["api_key", "apiKey", "privateKey", "private_key", "sessionId",
    "sharecode", "signingKey", "accessKey", "authCode", "machineKey",
    "clientSecret", "refreshToken", "id_token", "otp", "webhookUrl"])
    assert.equal(isSensitiveKey(key), true, key);
  assert.equal(isSensitiveKey("symbol"), false);
});

test("H3 普通键下敏感字符串值脱敏（webhook/Bearer/query/userinfo）", () => {
  const scrubbed = scrubSensitiveString(
    "https://open.feishu.cn" + "/open-apis/bot/v2/hook/" + "SECRET123?token=abc&x=1");
  assert.ok(!scrubbed.includes("SECRET123") && !scrubbed.includes("abc"));
  assert.ok(!scrubSensitiveString("Authorization: Bearer abcdefgh12345678")
    .includes("abcdefgh12345678"));
  assert.ok(!scrubSensitiveString("https://user:pass123@example.com/a")
    .includes("pass123"));
  assert.ok(!scrubSensitiveString("sharecode=xyz789 note").includes("xyz789"));
});

test("H3 导出整包过滤 + 循环引用不崩", () => {
  const pack = { ok: 1, api_key: "k", nested: { sessionId: "s", fine: 2 },
    endpoint: "https://x.test/hook/abc?token=zzz" };
  pack.self = pack;
  const out = redactSensitive(pack);
  const text = JSON.stringify(out);
  assert.ok(text.includes('"ok":1') && text.includes('"fine":2'));
  assert.ok(!/api_key|sessionId|hook\/abc|zzz/.test(text));
  assert.match(text, /循环引用已省略/);
});

test("H3 各导出点接入 redactSensitive（整包过滤）", () => {
  for (const file of ["../public/nova/ui.js", "../public/nova/research.js",
    "../public/nova/research-extensions.js", "../public/nova/deep-research.js",
    "../public/nova/kline-learning-view.js", "../public/nova/research-records.js"])
    assert.match(read(file), /redactSensitive/, file);
  for (const file of ["../public/nova/market.js", "../public/nova/evolution-view.js",
    "../public/nova/operations.js"])
    assert.match(read(file), /isSensitiveKey/, file);
});

test("P0 短线 hub 深链 16 个既有 nova 路由", () => {
  assert.equal(SHORTLINE_HUB_LINKS.length, 16);
  assert.ok(SHORTLINE_HUB_LINKS.every(([, route]) =>
    /^lab\/shortline-[a-z]+$/.test(route)));
  const app = read("../public/nova/app.js");
  for (const [, route] of SHORTLINE_HUB_LINKS)
    assert.ok(app.includes(route.split("/")[1]), route);
});

test("C39 assistantCardRows：缺失未判定不转储", () => {
  const text = assistantCardRows(null, null).map((r) => r.join("=")).join("\n");
  assert.match(text, /未判定/);
  assert.match(text, /inbox\/assistant/);
  const ok = assistantCardRows(["条件A"], { matchedTransitions: 3, offset: 0,
    rows: 2, fromAt: T, throughAt: T + 1000 })
    .map((r) => r.join("=")).join("\n");
  assert.match(ok, /条件A/);
  assert.match(ok, /匹配 3 条/);
});

test("C34 sourceAuthRows 退役凭据无权读取，开卡不拉 source-all", () => {
  const text = sourceAuthRows("view", null).map((r) => r.join("=")).join("\n");
  assert.match(text, /所有者身份待核验/);
  for(const role of [null, "viewer", "maintenance", "unknown"]){
    const restricted = sourceAuthRows(role,12)[0][1];
    assert.match(restricted, /所有者身份待核验/);
    assert.doesNotMatch(restricted, /12/);
  }
  assert.match(text, /不在开卡时拉取/);
  assert.match(sourceAuthRows("edit", 12).map((r) => r.join("=")).join("\n"),
    /所有者可选 12 个文件/);
});

test("C35 releaseCardRows：count 不一致标未判定+issue", () => {
  const bad = releaseCardRows({ ok: true, count: 5, requests: [{ file: "a.js",
    status: "pending", summary: "x" }], source: "inbox", syncedAt: T });
  assert.ok(bad.issues.length >= 1);
  assert.match(bad.rows.map((r) => r.join("=")).join("\n"), /count 与列表不一致/);
  const good = releaseCardRows({ ok: true, count: 1, requests: [{ file: "a.js",
    status: "pending", summary: "x" }], source: "inbox", syncedAt: T,
    onlineVer: "v1", lastRelease: null });
  assert.deepEqual(good.issues, []);
  assert.equal(releaseCardRows(null).issues.length, 1);
});

test("C38 abnormalMoveRows：partial 不假绿", () => {
  const partial = abnormalMoveRows({ status: "partial", asOf: T, count: 1,
    total: 10, items: [{ code: "002559", name: "样本", kind: "急涨", pct: 3,
      at: T, reason: "放量" }], stockSnapshotAt: T });
  assert.ok(partial.issues.length >= 1);
  assert.match(partial.rows.map((r) => r.join("=")).join("\n"), /部分覆盖/);
  assert.equal(abnormalMoveRows(null).issues.length, 1);
  const ok = abnormalMoveRows({ status: "ok", asOf: T, count: 0, total: 10,
    items: [], stockSnapshotAt: T });
  assert.deepEqual(ok.issues, []);
  assert.match(ok.rows.map((r) => r.join("=")).join("\n"), /不等于全市场无异动/);
});

test("C04 auctionStrongRows：sent=true 拒绝呈现为 dry 预览", () => {
  const sent = auctionStrongRows({ ok: true, sent: true, validCount: 9,
    strong: 2, preview: "x" });
  assert.ok(sent.issues.length >= 1);
  const dry = auctionStrongRows({ ok: true, sent: false, validCount: 9,
    strong: 2, auctionTime: "09:25", preview: "强势样本" });
  assert.deepEqual(dry.issues, []);
  assert.match(dry.rows.map((r) => r.join("=")).join("\n"), /未发送到飞书/);
});

test("C03 scanStatusRows：缺字段未判定 + scan-now 边界", () => {
  const text = scanStatusRows({}).map((r) => r.join("=")).join("\n");
  assert.match(text, /未判定/);
  assert.match(text, /scan-now.*不作普通扫描/);
  const day = "2026-12-25", scannedAt = Date.parse(day + "T16:00:00+08:00");
  const legacy = { trendScan: [{ code: "600000" }],
    trendScanProg: { ok: true }, trendScanBasis: { day } };
  assert.match(scanStatusRows(legacy)[0][1], /结果 未判定/);
  const ok = scanStatusRows({ marketClock: { day }, dailyPoolRuns: { trendScan: "unconfirmed" },
    trendScan: [{ code: "600000", trendScannedAt: scannedAt, researchEvidence: { tradeDate: day } }],
    taskState: { trendScan: { ok: true, done: "yield", n: 1, t: scannedAt } },
    outN: { trendScan: { n: 1, shown: 1 } },
    trendScanProg: { ok: true, scanned: 1, total: 1, t: scannedAt },
    trendScanBasis: { day, expect: day, stale: false, freshN: 1, totalN: 1,
      publication: { codes: ["600000"], scannedAt, screened: 1, scanned: 1, excluded: 0, unjudged: 0,
        n: 5, ver: 2, model: "a".repeat(64), skipped: {}, reasons: [] } } })
    .map((r) => r.join("=")).join("\n");
  assert.match(ok, /结果 1 只 · 状态 上轮完成 · 依据日\/时点 2026-12-25/);
});

test("C24 isEmptyArchiveError：空档案识别、真错误不吞", () => {
  assert.equal(isEmptyArchiveError({ error: { message:
    "研究查询、输入或私有档案校验失败，原档案保留" } }), true);
  assert.equal(isEmptyArchiveError({ error: { message: "暂无封存档案" } }), true);
  assert.equal(isEmptyArchiveError({ error: { code: "EMPTY_ARCHIVE",
    message: "x" } }), true);
  assert.equal(isEmptyArchiveError({ error: { message: "数据库连接失败" } }), false);
  assert.equal(isEmptyArchiveError(null), false);
});

test("M8 C37 cards 任意数组不直接计数", () => {
  const rows = decisionAccountReviewRows({ decisionCenter: { ok: true,
    day: "2026-12-25", calculatedAt: Date.now() - 1000,
    cards: [{ foo: 1 }, "x", null] } });
  const text = rows.map((r) => r.join("=")).join("\n");
  assert.match(text, /身份待核验/);
  assert.ok(!/当期入选=3 只/.test(text));
});

test("M8 C37 positions/账本 empty 与数量矛盾标待核验", () => {
  const now = Date.now() - 1000;
  const rows = decisionAccountReviewRows({ accountSummary: { ok: true, summary: {
    schemaVersion: 1, asOf: now,
    positions: { state: "empty", open: 3, lastFillAt: now },
    pool: { state: "empty", count: 5, authoritative: true },
    pre: { state: "empty", count: 0, authoritative: true },
    notice: { state: "empty", window: 0 },
    pickReview: null } } });
  const text = rows.map((r) => r.join("=")).join("\n");
  assert.match(text, /确认成交持仓=状态与数量矛盾/);
  assert.match(text, /精选模拟账本=状态与数量矛盾/);
  assert.match(text, /预选模拟账本=.*已核现存 0 条/);
});

test("M8 reviewEnvelopeState has 不恒真", () => {
  assert.equal(reviewEnvelopeState({ decisionCenter: { cards: [] } }), "empty");
  assert.equal(reviewEnvelopeState({ decisionCenter: { weather: {} } }), "empty");
  assert.equal(reviewEnvelopeState({ accountSummary: { summary:
    { schemaVersion: 1 } } }), "empty");
  assert.equal(reviewEnvelopeState({ decisionCenter: { day: "2026-12-25",
    cards: [{ code: "600000" }] } }), "ok");
  assert.equal(reviewEnvelopeState({ decisionCenter: { day: "2026-12-25" },
    partialErrors: ["x"] }), "stale");
});

test("M1/M10/L1 market 候选身份与节流口径（源码断言）", () => {
  const market = read("../public/nova/market.js");
  assert.match(market, /因子未判定（后端未返回 candidateFactor/);
  assert.match(market, /原字段为是，须统一裁定/);
  assert.ok(!market.includes("quota===0"));
  const evolution = read("../public/nova/evolution-view.js");
  assert.match(evolution, /candidateFactor\?\.promotionEligible|candidateFactor\.promotionEligible/);
});

test("H4/M5/M7/L3 muse-live 守卫与 handoff 落点（源码断言）", () => {
  const live = read("../public/nova/muse-live.js");
  for (const label of ["补发新闻摘要", "运行自适应研究", "预览风险配置"])
    assert.ok(live.includes(label), label);
  for (const view of ["pulse/review", "opportunities/intraday",
    "settings/security", "lab/strategies", "settings/diagnostics",
    "settings/preferences", "pulse/auction-review", "pulse/sectors"])
    assert.ok(live.includes(view), view);
  assert.match(live, /stopImmediatePropagation/);
  assert.match(live, /characterData:\s*true/);
});

test("M9 server 防御：publishedAt/watch.items/study.facts（源码断言）", () => {
  const server = read("../server.js");
  assert.match(server, /const acquisition=boundMarketReceipt\(day\|\|session\.day\)/);
  const body=server.match(/function boundMarketReceipt\([\s\S]+?\n\}/)?.[0];
  assert.match(body,/Number\.isSafeInteger\(a\.publishedAt\)/);
  const t=Date.parse('2026-12-25T15:01:00+08:00');
  const S={};
  const project=vm.runInNewContext('('+body+')',{S,aShareCalendarDate});
  const day='20261225';
  assert.equal(project(day,t),null);
  S.marketAcquisition={stockSnapshotAt:t,publishedAt:t};
  assert.equal(project(day,t),null);
  S.stocksAt=t; S.stocksVersion='batch-one';
  const receipt={snapshotVersion:S.stocksVersion,stockSnapshotAt:t,publishedAt:t};
  for(const patch of [{snapshotVersion:'other'},{stockSnapshotAt:t-1},{publishedAt:undefined},
    {publishedAt:t-1},{publishedAt:t+1},{publishedAt:t-.5},{publishedAt:Infinity}]){
    S.marketAcquisition={...receipt,...patch};
    assert.equal(project(day,t),null);
  }
  S.marketAcquisition=receipt;
  assert.equal(project(day,t),receipt);
  assert.equal(project('20261224',t),null);
  S.marketAcquisition={...receipt,publishedAt:t+86400000};
  assert.equal(project(day,t+86400000),null);
  assert.match(server, /Array\.isArray\(watch\.items\)/);
  assert.match(server, /typeof study\.facts==='object'/);
  assert.match(server, /Number\.isSafeInteger\(S\.marketAcquisition\.publishedAt\)/);
});

test("导航命名对齐：市场/持仓/推送落点不变", () => {
  const app = read("../public/nova/app.js");
  assert.ok(app.includes("['市场','pulse','overview'"));
  assert.ok(app.includes("['持仓','assets','holdings'"));
  assert.ok(app.includes("['推送','inbox','all'"));
});
