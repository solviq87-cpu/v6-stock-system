# 02下一波：summarizeHubShapes 接正式链汇总消费（2026-12-19）

> 范围：#1149 本地源 `~/workspace/fayo-frontend-wiring-src`，
> 未推送、未合并、未部署、零新增费用、API 消耗 0。

## 断点（探针实证）

- `summarizeHubShapes` 生产零消费：`V6_BO/public/nova/` 内除
  定义文件 `muse-hub-shape.mjs` 外无引用（grep exit 1），只有
  测试在用。正式链 `muse-live-entry` mount 无批量汇总入口
  （`dispatchLiveSummary`/`card40Summary` 均为 undefined）。
- 后果：40卡总览/326 批量汇总靠各页手写计数，汇总层已有的
  逐行复核（自报 verdict/green 不可信、缺项/重复/多余/
  expectedIds 非法不全绿、空清单不真空全绿）没人消费，
  自报全绿无复核。

## 接线（正式链唯一汇总口径）

`V6_BO/public/nova/muse-live-entry.mjs`（正式页/候选页共用
mount）新增两入口，汇总只走 `summarizeHubShapes`：

1. `dispatchLiveSummary(ids, opts)`（326 等批量编号汇总）：
   - ids 由台账调用方供给（代码内无 326 canonical 名册，
     不手抄冒充）；`expectedTotal` 给定时条数不符（如拿
     子集冒充 326）强制未判定不全绿。空/非数组/>1000
     条未判定，不真空全绿。
   - 逐编号经 `dispatchLive` 唯一真源派发，汇总行取 shape
     并叠加正式链降级取严：counting 明确拒绝→rejected，
     拒绝信封路由→至少 undecided，`live.ok` 非 true 时
     shape 绿降 undecided（注入未核/stale/影子拒绝不被
     shape 绿掩盖）。汇总绿数恒 ≤ live.ok=true 行数。
   - expectedIds 用 canonical 编号，别名与 canonical 同批
     按重复计数拒绝全绿。
2. `card40Summary(gap)`（40卡汇总）：`cardGapCentral` 模型
   逐卡映射汇总行，expectedIds 固定 C01–C40（缺卡/重复/
   多余不全绿）。映射恒 `ok:false`+`responseVerified:false`，
   契约全覆盖且无缺失/无效/拒绝字段的卡最高 partial（只差
   真实回包），其余 undecided；调用方自报
   `responseVerifiedCards`/逐卡 `responseVerified` 不采信，
   真实回包逐卡未验前永不全绿。
3. 两入口返回统一封顶：`ok=allGreen`（仅离线判定全过）、
   `acceptance=not-formally-accepted`、`signoffDelta=0`，
   不等于转完整/正式签收。
4. 页面实际消费：`muse-live.html`（正式页）与
   `muse-candidate.html` 40卡总览表头新增 hub 汇总行
   （verdict + ok/partial/undecided/rejected 计数 +
   allGreen），经 `liveEntry.card40Summary(gap)` 取数，
   不再只靠手写计数。

## 探针结果（修复后实跑）

- 空/字符串清单：undecided、allGreen=false。
- 未知编号：undecided 1；别名重复：duplicateIds=[FN038]、
  不全绿；子集+expectedTotal=326：undecided 并明示条数不符。
- 批量 EV08/FN110/RT095 空载荷：rejected 1、undecided 2、
  ok 0，不全绿（counting 拒绝进汇总 rejected 不被平均掉）。
- 40卡真实模型（空回包）：total 40、ok 0、undecided 40、
  不全绿；伪造 40 卡全契约+自报已验：最高 partial 40、
  ok 0、不全绿、responseVerifiedCards 仍 0；缺 C40：
  missingIds=[C40]、undecided。

## 验证

- 新增永久回归 `V6_BO/test/muse-02-hub-summary-live.test.mjs`
  6 项（空/非法清单、未知/重复/子集、绿数不超 live.ok、
  40卡真实模型、伪造最高 partial、双页实际消费断言）。
- 本批+live-entry 13/13 pass；hub-shape 13/13 pass（首跑
  撞并行线写 hub-shape 中途 1 红，落定后复跑全过，非本批）；
  live-formal-entry+card-gap 8/8 pass。

## 如实口径

- 转完整 **0**，326 还剩 **326 项**，正式签收 453/1229
  新增 0，不虚报。本批只把汇总判定接进正式链，不产生
  任何条目转完整。
- 326 全量实跑汇总待中央台账调用方以 326 编号清单+
  `expectedTotal:326` 调用 `dispatchLiveSummary`（本批未
  手抄 326 名册）；真实回包逐卡、真机、盘中、飞书未验。
- 待中央统一攒批推送 #1149；未合并、未部署。
