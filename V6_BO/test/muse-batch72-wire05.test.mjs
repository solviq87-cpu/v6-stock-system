import test from "node:test";
import assert from "node:assert/strict";
import {
  WIRE05_IDS,
  WIRE05_ROUTES,
  handlesWire05,
  normalizeWire05Result,
  dispatchWire05
} from "../public/nova/muse-batch72-wire05.mjs";
import { RADAR_STUDY_IDS } from "../public/nova/muse-radar-study-guard-batch71.mjs";

const IDS = ["16.a", "16.b", "20.a", "21.a", "21.b", "22.b", "23.a", "25.a"];
const D = Date.parse("2026-12-18T07:00:00Z");
const marketPayload = {
  pattern: "market-regime",
  source: "tencent-quote-archive",
  firstKnownAt: D - 86400000,
  decisionAt: D,
  features: {
    indexPct20d: 6,
    breadthPct: 65,
    volatilityPct: 18,
    liquidityChangePct: 5
  },
  thresholds: {
    bullPct: 3,
    bearPct: 3,
    accelPct: 8,
    liquidityDropPct: 20
  },
  claimedState: "bull",
  asOf: D - 3600000,
  observationDays: 20,
  breadthSampleCount: 5000
};

test("标识、路由与严格识别", () => {
  assert.deepEqual(WIRE05_IDS, IDS);
  assert.deepEqual(WIRE05_IDS, RADAR_STUDY_IDS);
  assert.equal(Object.isFrozen(WIRE05_IDS), true);
  assert.equal(Object.isFrozen(WIRE05_ROUTES), true);
  assert.deepEqual(Object.keys(WIRE05_ROUTES), IDS);
  for (const id of IDS) assert.equal(WIRE05_ROUTES[id], "checkRadarStudyGuarded");

  assert.equal(handlesWire05("16.a"), true);
  for (const value of [" 16.a ", "16.A", 16, null, undefined, {}, Symbol("16.a")]) {
    assert.doesNotThrow(() => handlesWire05(value));
    assert.equal(handlesWire05(value), false);
  }
});

test("未知分派一律关闭失败", () => {
  for (const value of ["99.z", "", null, 42]) {
    const result = dispatchWire05(value, marketPayload, { now: D });
    assert.equal(result.ok, false);
    assert.equal(result.state, "rejected");
    assert.equal(result.level, "missing");
    assert.equal(result.acceptance, "not-formally-accepted");
    assert.deepEqual(result.checks, []);
    assert.equal(result.id, typeof value === "string" ? value : null);
  }
});

test("合规路由结果保持部分态且不升级", () => {
  const result = dispatchWire05("25.a", marketPayload, { now: D });
  assert.equal(result.state, "partial");
  assert.equal(result.ok, false);
  assert.equal(result.level, "partial");
  assert.equal(result.acceptance, "not-formally-accepted");
  assert.equal(result.computed.guard.sourceBinding, "self-reported-unverified");
  assert.equal(result.checks.some(check => check?.name === "batch71-study-guard"), true);
});

test("守卫反例经路由后被阻断", () => {
  const payload = {
    pattern: "auction-valid-window",
    source: "tencent-quote-archive",
    firstKnownAt: D - 86400000,
    decisionAt: D,
    buckets: [
      { windowMinutes: 5, numerator: 1, denominator: 1 },
      { windowMinutes: 10, numerator: 99, denominator: 100 }
    ],
    failureFeatures: [{}, ""],
    claimedBestWindowMinutes: 5
  };
  const result = dispatchWire05("16.b", payload, { now: D });
  assert.equal(result.ok, false);
  assert.notEqual(result.state, "partial");
  assert.ok(result.computed.issues.length >= 2);
});

test("样本不足状态被保留", () => {
  const payload = {
    pattern: "size-style-divergence",
    source: "tencent-quote-archive",
    firstKnownAt: D - 86400000,
    decisionAt: D,
    groups: { large: 2, small: -1, growth: 1, value: 0 },
    divergenceThresholdPct: 2,
    claimedSpreadPct: 3,
    claimedDiverged: true,
    asOf: D - 3600000,
    groupCounts: { large: 5, small: 800, growth: 500, value: 400 }
  };
  const result = dispatchWire05("21.a", payload, { now: D });
  assert.equal(result.state, "insufficient-sample");
  assert.equal(result.ok, false);
});

test("规范化绝不升级结果", () => {
  const base = {
    ok: true,
    state: "executed",
    level: "full",
    id: "25.a",
    reason: "x",
    computed: { a: 1 },
    checks: [],
    acceptance: "accepted"
  };
  const executed = normalizeWire05Result("25.a", base);
  assert.equal(executed.ok, false);
  assert.equal(executed.state, "partial");
  assert.equal(executed.level, "partial");
  assert.equal(executed.acceptance, "not-formally-accepted");

  for (const state of ["pass", "full"]) {
    const result = normalizeWire05Result("25.a", { ...base, state });
    assert.equal(result.ok, false);
    assert.equal(result.state, "partial");
    assert.equal(result.level, "partial");
    assert.equal(result.acceptance, "not-formally-accepted");
  }

  assert.equal(normalizeWire05Result("25.a", { ...base, state: "banana" }).state, "rejected");
  for (const raw of [null, "raw"]) {
    const result = normalizeWire05Result("25.a", raw);
    assert.equal(result.ok, false);
    assert.equal(result.state, "rejected");
  }

  const mismatch = normalizeWire05Result("25.a", { ...base, id: "16.a" });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.state, "rejected");
  assert.equal(mismatch.id, "25.a");

  const unknown = normalizeWire05Result("99.z", base);
  assert.equal(unknown.ok, false);
  assert.equal(unknown.state, "rejected");
  assert.equal(unknown.level, "missing");
});

test("异常输入与访问器永不抛出", () => {
  const throwingPayload = { ...marketPayload };
  Object.defineProperty(throwingPayload, "features", {
    enumerable: true,
    get() {
      throw new Error("features");
    }
  });
  let result;
  assert.doesNotThrow(() => {
    result = dispatchWire05("25.a", throwingPayload, { now: D });
  });
  assert.equal(result.ok, false);
  assert.notEqual(result.state, "partial");

  const throwingOpts = {};
  Object.defineProperty(throwingOpts, "now", {
    enumerable: true,
    get() {
      throw new Error("now");
    }
  });
  assert.doesNotThrow(() => {
    result = dispatchWire05("25.a", marketPayload, throwingOpts);
  });
  assert.equal(result.ok, false);
  assert.equal(result.state, "rejected");

  const throwingRaw = {};
  Object.defineProperty(throwingRaw, "state", {
    enumerable: true,
    get() {
      throw new Error("state");
    }
  });
  assert.doesNotThrow(() => {
    result = normalizeWire05Result("25.a", throwingRaw);
  });
  assert.equal(result.ok, false);
  assert.equal(result.state, "rejected");

  for (const payload of [null, undefined, 42, []]) {
    assert.doesNotThrow(() => {
      result = dispatchWire05("25.a", payload);
    });
    assert.equal(typeof result, "object");
    assert.notEqual(result, null);
    assert.equal(result.ok, false);
  }
});

test("选项白名单阻止状态与验收注入", () => {
  const result = dispatchWire05("25.a", marketPayload, {
    now: D,
    acceptance: "accepted",
    state: "executed",
    evil: true
  });
  assert.equal(result.ok, false);
  assert.equal(result.state, "partial");
  assert.equal(result.level, "partial");
  assert.equal(result.acceptance, "not-formally-accepted");
});
