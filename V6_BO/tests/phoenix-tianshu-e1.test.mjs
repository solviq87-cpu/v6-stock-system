// E1 前端可自主修复专属回归：胶囊触控高、通用摘要截断提示、C05/C06/C14 卡面、
// sourceCadenceHealth.nextRetryAt、learn-status newOutcomes。只读 tianshu.html，
// helper 逻辑抽取真跑，不冒充生产回包或真机验收。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../public/nova/tianshu.html", import.meta.url), "utf8");

function extract(start, end) {
  const a = html.indexOf(start);
  const b = html.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `抽取区间缺失: ${start}`);
  return html.slice(a, b);
}
const scrub = extract("function scrubSensitiveText", "\n  async function readinessText");
const e1 = extract("function summarizeRaw(d,maxRows){", "/* /E1 通用摘要与字段守卫 */");
const timeText = (ms) =>
  new Date(ms + 28800000).toISOString().slice(0, 19).replace("T", " ") + " 北京时间";
const { summarizeRaw, cadenceRetryRows, learningNewOutcomeRow } = new Function(
  "timeText",
  `${scrub}\n${e1}\nreturn { summarizeRaw, cadenceRetryRows, learningNewOutcomeRow };`,
)(timeText);

test("refresh-capsule 最终覆盖规则触控高 ≥44px（桌面与手机）", () => {
  assert.match(html, /\.refresh-capsule\{height:44px;min-height:44px;/);
  assert.match(html, /body\.mobi \.refresh-capsule\{[^}]*height:44px;min-height:44px;/);
  assert.ok(!/\.refresh-capsule\{height:40px/.test(html), "胶囊仍有 40px 最终规则");
});

test("summarizeRaw 完整时不加截断提示，截断时明示显示/总项数且不超上限", () => {
  assert.deepEqual(summarizeRaw({ a: 1, b: "x" }, 28), [["a", "1"], ["b", "x"]]);
  const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => ["k" + i, i]));
  const rows = summarizeRaw(many, 28);
  assert.equal(rows.length, 28);
  assert.equal(rows.at(-1)[0], "摘要完整性");
  assert.match(rows.at(-1)[1], /已截断：显示 27 \/ 共 40 项/);
  const zero = summarizeRaw(many, 0);
  assert.equal(zero.length, 1);
  assert.match(zero[0][1], /显示 0 \/ 共 40 项/);
});

test("summarizeRaw 数组余项、深层分支、长文本、敏感字段都明示且不泄敏感值", () => {
  const rows = summarizeRaw({
    list: [1, 2, 3, 4, 5],
    deep: { a: { b: { c: 1 } } },
    long: "x".repeat(200),
    token: "should-not-leak",
  }, 28);
  const note = rows.at(-1);
  assert.equal(note[0], "摘要完整性");
  assert.match(note[1], /数组另有 2 项未展开/);
  assert.match(note[1], /深层分支未展开/);
  assert.match(note[1], /长文本已截断至160字/);
  assert.match(note[1], /敏感字段已过滤/);
  assert.ok(!JSON.stringify(rows).includes("should-not-leak"));
});

test("cadenceRetryRows 只认原口径，nextRetryAt 缺失标未判定", () => {
  const base = {
    scope: "existing-process-cadence-only", sourceHealthCertified: false,
    completeSourceCoverage: false, canTrade: false,
    rows: [
      { key: "limit-up-clock", status: "callback-fulfilled", nextRetryAt: 1766700000000, evidenceVerified: false, canTrade: false },
      { key: "industry-flow", status: "unverified", nextRetryAt: null, evidenceVerified: false, canTrade: false },
      { key: "unknown-source", status: "queued", nextRetryAt: 1766700000000, evidenceVerified: false, canTrade: false },
    ],
  };
  const rows = cadenceRetryRows({ systemReadiness: { sourceCadenceHealth: base } });
  assert.equal(rows.length, 2, "未知来源行应过滤");
  assert.match(rows[0][1], /北京时间/);
  assert.match(rows[0][1], /不代表分层刷新已排定/);
  assert.match(rows[1][1], /未判定 · 回包未下发 nextRetryAt/);
  assert.match(cadenceRetryRows({})[0][1], /未判定/);
  assert.match(
    cadenceRetryRows({ systemReadiness: { sourceCadenceHealth: { ...base, canTrade: true } } })[0][1],
    /未判定/,
  );
});

test("learningNewOutcomeRow 当日完成才计入，缺失/未完成/非当日标未判定不补零", () => {
  const now = Date.parse("2026-12-25T12:00:00+08:00");
  const today = learningNewOutcomeRow(
    { status: { operation: { state: "success", newOutcomes: 7, finishedAt: now - 3600000 } } }, now);
  assert.match(today[1], /^7 个/);
  assert.match(today[1], /当日多次处理不累计/);
  const yesterday = learningNewOutcomeRow(
    { status: { operation: { state: "success", newOutcomes: 7, finishedAt: now - 86400000 } } }, now);
  assert.match(yesterday[1], /未判定/);
  assert.match(yesterday[1], /非当日/);
  const idle = learningNewOutcomeRow(
    { status: { operation: { state: "idle", newOutcomes: 0, finishedAt: null } } }, now);
  assert.match(idle[1], /未判定/);
  assert.match(learningNewOutcomeRow(null, now)[1], /未判定 · 回包未提供/);
  assert.match(learningNewOutcomeRow({ status: { operation: {} } }, now)[1], /未判定/);
});

test("C05 不空搜、C06 不读 market、C14 安全摘要、抽屉与 C23 接线在位", () => {
  assert.ok(!html.includes('C05:function(){return API.search("")}'), "C05 仍空搜");
  assert.match(html, /C05:function\(\)\{[\s\S]*?searchInput[\s\S]*?API\.search\(q\)/);
  assert.ok(!html.includes("C06:function(){return API.market()}"), "C06 仍读 market");
  assert.match(html, /C06:function\(\)\{[\s\S]*?API\.stock\(code\)/);
  assert.match(html, /cardId==="C14"[\s\S]*?改密入口[\s\S]*?验证码挑战/);
  assert.match(html, /TianShuAPI\.cadenceRetryRows\(rawState\)/);
  assert.match(html, /分层刷新下一次时点未判定（后台未下发 nextDueAt/);
  assert.match(html, /learningNewOutcomeRow\(learn\.status\)/);
});

test("C01 reads actual scheduled callbacks, never substitutes retry or page time", async () => {
  const {createScheduledTrace}=(await import("../src/core/runtime-trace.js")).default;
  const {buildSystemReadiness}=(await import("../src/core/system-readiness.js")).default;
  const project=new Function(e1+";return callbackDeadlineRows")();
  const now=Date.parse("2026-12-25T09:35:00+08:00");
  const trace=createScheduledTrace({clock:()=>now,monotonic:()=>0});
  const specs=["market-tick","sectorszt","allstocks"].map((id,i)=>({
    id,intervalMs:[5000,10000,600000][i],maxRunMs:600000
  }));
  trace.expect(specs);
  const state=()=>({systemReadiness:buildSystemReadiness({now,schedules:trace.report()})});
  assert.deepEqual(project(state(),now),[]);
  for(const spec of specs)await trace.wrap(spec.id,()=>undefined,spec.intervalMs)();
  const observed=state(),rows=project(observed,now);
  assert.equal(rows.length,3);
  assert.match(rows[0][1],/09:35:05.*不代表已采集/);
  assert.match(rows[1][1],/09:35:10/);
  assert.match(rows[2][1],/09:45:00/);
  assert.match(project(observed,now+5000)[0][1],/已到期/);
  assert.deepEqual(project(observed,now+15001),[]);
  assert.deepEqual(project(observed,now-1),[]);
  assert.deepEqual(project({},now),[]);
});

test('C01 distinguishes stored snapshot time and poll completion from a successful quote',()=>{
 const project=new Function('timeText',e1+';return producerClockRows')(timeText);
 const now=Date.parse('2026-12-25T10:00:00+08:00');
 assert.deepEqual(project({stocksAt:now-600000,sectorsAt:now+1,loop:{lastTick:now,running:true}},now),[
  ['全市场快照时点',timeText(now-600000)],['板块快照时点','未判定'],
  ['重点层上次轮询',timeText(now)+' · 采集中 · 不代表逐票报价有效']]);
 assert.deepEqual(project({stocksAt:0,loop:{lastTick:null}},now),[]);
 assert.deepEqual(project({loop:{lastTick:'bad'}},now),[['重点层上次轮询','未判定 · 不代表逐票报价有效']]);
});

test('C01 collection success requires the matching saved and published live generation',()=>{
 const project=new Function('timeText',e1+';return producerClockRows')(timeText);
 const at=Date.parse('2026-12-25T13:00:44+08:00'),version='a'.repeat(64);
 const row={id:'market-storage',status:'normal',consumerKind:'live-collection',consumerVersion:version,
  persistedVersion:version,pendingFetches:0,consecutiveFailures:0,acceptedRows:5584,lastAttemptAt:at-2000,
  lastCollectionSuccessAt:at,lastSaveAttemptAt:at,lastSaveSuccessAt:at+1};
 const report={stocksAt:at,marketAcquisition:{snapshotVersion:version,stockSnapshotAt:at,startedAt:at-1000,publishedAt:at+2},
  systemReadiness:{asOf:at+3,components:[row]}};
 const observed=(state,now=at+5)=>project(state,now).filter(r=>r[0]==='全市场上次采集成功');
 assert.match(observed(report)[0][1],/13:00:44.*不代表逐票报价有效/);
 const earlier=structuredClone(report);
 earlier.systemReadiness.components[0].lastCollectionSuccessAt=at-2;
 assert.match(observed(earlier)[0][1],/13:00:43/);
 assert.deepEqual(observed(report,at+16000),[]);
 for(const change of [s=>s.stocksAt++,s=>s.marketAcquisition.snapshotVersion='b'.repeat(64),
  s=>s.systemReadiness.components.push(row),s=>s.systemReadiness.components[0].status='failed',
  s=>s.systemReadiness.components[0].consumerKind='historical-recovery',
  s=>s.systemReadiness.components[0].lastCollectionSuccessAt=at-1001,
  s=>s.systemReadiness.components[0].lastCollectionSuccessAt=at+1,
  s=>s.systemReadiness.components[0].lastSaveAttemptAt=at+10,
  s=>s.systemReadiness.components[0].persistedVersion=null,s=>s.systemReadiness.components[0].pendingFetches=1]){
   const state=structuredClone(report);change(state);assert.deepEqual(observed(state),[]);
 }
});
