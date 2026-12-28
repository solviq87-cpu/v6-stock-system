# 326 主任务 20 路之 10：研究/Radar 样本 C2a 后半（2026-12-19）

> 本地源 `~/workspace/fayo-frontend-wiring-src`，草稿 PR #1149。
> 未推送、未合并、未部署、不签收、不申请交付，零新增费用，
> 未调用付费 API。只改 owner 模块 + 自己专项测试 + 本凭据；
> 中央文件（live-entry/hub/dispatch-truth/live.html）未动。
> 本文件不改分布、不自报转完整：转完整 **0/326，剩余 326**；
> 正式签收 453/1229，新增 0。

## 范围

C2a 研究 38 后半 19 条：53.e、16.a、16.b、20.a、21.a、21.b、
22.b、25.a、17.a、27.a、28.a、31.a、31.b、32.j、STR05、MD17、
MD18、14.b、12.a；雷达样本 7 条为其子集（16.a/16.b/20.a/21.a/
21.b/22.b/25.a），不重复计数。前半 19 条传入一律 out-of-scope。

## 合法样本源核实（实地核查，结论：失败 → 整组登记外部）

- 仓内无真实研究样本全集导出：只有 manifest 签发/校验工具
  （`muse-p1b-manifest`，待导出方注入真实行）、合成测试夹具；
  无后端样本导出路由回包、无可信 datasetId/source 钉住值、
  无正式阈值真值。真实历史批次 b（2026-12-18 收盘）consumed
  15 全在 B4 字段类，C2a 19 条无一获得真实样本供数。
- 按敏感降档规则（台账 §5：C2 研究合法样本源核实失败证实即
  整组移外部并重算 326）：**C2a 后半 19 条整组登记外部候选
  （E4 外部数据不可自产），待中央重算 326**；本凭据只登记
  提请，不擅自改台账分布/外部 43 计数。
- 给定行复算 computed 只作候选证据，不抵扣外部登记。

## 本波代码（owner 模块内）

`V6_BO/public/nova/muse-p1b-research38b-radar.mjs`：

1. **样本源核实** `assessResearch38bSampleSource(payload, trusted)`：
   成立须同时 ①非拒绝信封/非模拟标记；②datasetId/source 由
   调用方可信注入钉住且与载荷一致（自报身份不算核实）；
   ③manifest 在场且三指纹/分母/分层复算 verified、身份与钉住
   一致。manifest verified 只证行集与清单自洽，不证签发方
   真伪，结论只到候选。未核实 → `register-external-E4-pending-
   central-recalc`。
2. **复算/雷达门禁**：结果单列 `sourceVerification/sourceReasons/
   manifestState`；manifest 在场却复算不符（漏行/改行/串样本）
   整批 rejected；`trusted.requireVerifiedSource=true` 而未核实
   → insufficient-samples、比率/覆盖率停显；manifest 分母与
   管线分母交叉核对不一致拒绝。
3. **整组 ingest** `ingestResearch38bGroup({payloads, radarPayload},
   trusted)`：19 条逐编号派发复算（雷达 7 条另须事件审计双过）
   + 雷达样本审计；缺编号如实 missing 不跳过、未知编号单列；
   任一源核实失败/载荷缺失/雷达源未核实 → 整组
   `register-external`（externalIds 全 19 条）；全源核实且全
   computed 也只 `candidate-pending-central`，
   `transferComplete` 恒 0。
4. **假正常收紧（原反例留回归）**：
   - 22.b trend-repair 旧版恒 true（量比 0、收益 -5 也算
     classified）→ 按 semantics 同口径量价一致性复算
     （缩量反弹量比<1、放量类量比≥1）；
   - 25.a 非 bull/bear 标签旧版恒 true → range/weak-repair/
     strong-accel/ebb 广度一致性、liquidity-contraction 缺
     `liquidityChangePct` 整批拒绝（不可复算不冒充）；
   - 可信阈值域校验：幅度类门槛为负（如 degradationDropPct
     -100）按未注入处理 insufficient，不平凡命中；
     bullBreadthPct≤bearBreadthPct 同理；
   - 雷达：tradeDate 真实日历日校验（2026-13-01/02-30 拒绝
     不抛错）、同 sampleId 指向不同事件拒绝、派发入口雷达面
     透传身份/radarManifest。
   - （并行同 owner 线同期落地：MD18 非法日历日拒绝、雷达同
     事件不同结果时点冲突拒绝、统一派发 `dispatchResearch38b`；
     本波在其上叠加，未覆盖。）

## 实测

- 专项 `node --test V6_BO/test/muse-p1b-research38b-radar.test.mjs`：
  **16/16 pass，fail/cancelled/skipped 0**（合成行只验隔离逻辑；
  含 wave10 新增 4 组：源核实三态、复算门禁、整组外部登记/
  全核实候选/缺编号、22.b/25.a/负阈值/雷达串样本反例）。
- 关联回归 p1b82-isolation + p1b-manifest：**20/20 pass**。
- 未跑全量（20 路并行同目录改动中，中央攒批统一门禁）。

## 剩余 / 阻断（如实）

- **外部登记待中央裁决**：19 条整组 E4 候选移外部后 326/外部
  43 如何重算，归中央/主工程，本波不改数。
- 真实样本全集导出（后端样本导出 + manifest 签发 + 可信身份
  钉住值 + 正式阈值）到位后，`requireVerifiedSource` 口径
  逐编号复跑才可能进候选队列；签发方真伪仍归导出方。
- 中央集成未接：本模块仍无 hub/live-entry 生产调用者
  （`dispatchResearch38b`/`ingestResearch38bGroup` 待中央单链
  挂载），隔离层不升已接。
- 22.b 真反转/趋势修复的 aboveTrend/priorDownDays、25.a 的
  indexPct20d 全口径原始字段不在本行契约内，现只验量价/广度
  面并已标注；补字段契约归主工程。
- 真实回包逐卡、正式入口集成、真机双端、自然盘中（个别
  C2a 盘中样本）、飞书实发、全量回归+CI 终态、主工程签收
  全部未验。
