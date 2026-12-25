// E2 tianshu 集成接法回归：C36 普通信封、C21 publicFactorRows、C38 publicOnly、
// C40 evidenceExtraRows、C23 学习日报日期选择器 selectedDate。
// 模块逻辑真跑；tianshu 接线为静态断言，不冒充生产回包或真机验收。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  publicFactorRows, learningDailyRows, learnHistoryDates, normalizeLearnDate,
} from "../public/nova/phoenix-business-readouts.mjs";
import { abnormalMoveRows, evidenceExtraRows } from "../public/nova/phoenix-card-readouts.mjs";

const html = readFileSync(new URL("../public/nova/tianshu.html", import.meta.url), "utf8");

test("C36 live 走普通信封，演示模式统一 mockEnv 入口不变", () => {
  assert.ok(!html.includes('C36:function(){return mockEnv'), "C36 仍走 mockEnv");
  assert.match(html, /C36:function\(\)\{return Promise\.resolve\(envelope\(\{note:"外观与本机偏好仅本机保存（live 真实本机读取，非演示信封/);
  assert.ok(html.includes('if(CFG.mode!=="live")return mockEnv({note:"演示模式："'),
    "演示模式入口统一 mockEnv 应保留");
});

test("C21 行拼 publicFactorRows({agent})：注册表呈现、未计算明示、不触发计算", () => {
  assert.match(html, /\.\.\.publicFactorRows\(\{agent:env\.data\.agent\}\)/);
  const rows = publicFactorRows({ agent: { catalog: [
    { id: "mom20", label: "20日动量", version: "1", formula: "close/close[-20]-1", minBars: 21 },
  ] } });
  assert.match(rows[0][0], /公开因子注册表 · 20日动量/);
  assert.match(rows[0][1], /id mom20/);
  assert.match(rows.at(-1)[1], /未执行计算/);
  assert.match(publicFactorRows({})[0][1], /未判定/);
});

test("C38 abnormalMoveRows 传 receiver||radar，publicOnly 存在才呈现", () => {
  assert.ok(html.includes(
    "readout.abnormalMoveRows(env.data.abnormal,env.data.receiver||env.data.radar)"));
  const base = { status: "ok", asOf: 1766700000000, count: 0, total: 10, items: [] };
  const pub = abnormalMoveRows(base, { publicOnly: true });
  assert.ok(pub.rows.some(([k, v]) => k.includes("publicOnly") && v.includes("仅公开")));
  const priv = abnormalMoveRows(base, { receiver: { publicOnly: false } });
  assert.ok(priv.rows.some(([k, v]) => k.includes("publicOnly") && v.includes("编辑私有")));
  const none = abnormalMoveRows(base, {});
  assert.ok(!none.rows.some(([k]) => k.includes("publicOnly")), "未下发不得猜范围");
});

test("C40 rows=evidenceRows().concat(evidenceExtraRows())：白名单外安全展示", () => {
  assert.ok(html.includes(
    "rows=evidenceRows(env.data).concat(readout.evidenceExtraRows(env.data))"));
  const rows = evidenceExtraRows({
    deep: { score: 66, sampleCount: 120, token: "should-not-leak", note: "x".repeat(200) },
    signals: { records: [{ a: 1 }, { a: 2 }] },
  });
  const text = JSON.stringify(rows);
  assert.ok(text.includes("sampleCount"), "白名单外标量应展示");
  assert.ok(!text.includes("should-not-leak"), "敏感键整键过滤");
  assert.ok(!text.includes("score"), "白名单内字段不重复展示");
  assert.match(text, /2 项/);
});

test("C23 日期选择器只列 learnHistory 实际日期并传 selectedDate", () => {
  assert.match(html, /learnDates=learnHistoryDates\(learnHistory\)/);
  assert.match(html, /selectedDate:learnSelectedDate\|\|undefined/);
  assert.match(html, /learnSel\.id="learnDailyDate"/);
  assert.match(html, /box\.dataset\.learnDate=learnSel\.value/);
  const hist = [
    { date: "20261224", time: "21:55", kind: "学习", item: "甲" },
    { date: "2026-12-25", time: "21:55", kind: "学习", item: "乙" },
    { date: "not-a-date", kind: "学习", item: "丙" },
  ];
  assert.deepEqual(learnHistoryDates(hist), ["2026-12-25", "2026-12-24"]);
  assert.equal(normalizeLearnDate("20261301"), null);
  const rows = learningDailyRows({ learnHistory: hist, selectedDate: "2026-12-24" });
  const rec = rows.find(([k]) => k.includes("历史学习记录"));
  assert.match(rec[0], /2026-12-24/);
  assert.match(rec[1], /甲/);
  assert.ok(!rec[1].includes("乙"), "选定日期不得混入其他日记录");
});
