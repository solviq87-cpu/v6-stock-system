# 根因B：P3-BC A18+B3 共21项证据生产者（2026-12-19）

基线：本地源 `~/workspace/fayo-frontend-wiring-src`，不推送/不合并/
不部署、不签收，零新增费用，API 消耗 0。只改 p3bc 相关
（新生产者模块 + hub p3bc 分支/中央汇总 + candidate p3bc 展示）
+ 测试 + 本凭据。

## 根因与修复前证据

21 项（ACT01/02/03/06/07/08/09/10/12/13、UI07、REPORT01/02/03/
04/07/11/12、80.i、SITE05、OUT01）只有 overlay 判定
（`p3bcCheck`）与证据规格/组装（p3bc36/p3bc-ev/authority），
无生产者把真实数据喂进去：空载荷经 hub 派发 21/21 `missing`。

## 供数链（新模块 muse-p3bc21-producer.mjs）

- 本地计算 2 条（无外部输入）：REPORT01 由 423 规格名册逐模块
  复算（issues=pending 规格+结构问题，不报 0 冒充体检通过）；
  REPORT03 由卡注册表+`auditAllCards` 复算（有证据卡 34 计
  checked，无证据 6 卡如实 unchecked，真实回包未验不计通过）。
- 本地归档 19 条（+上述 2 条真实记录优先）：宿主注入
  `archive=[{id,provenance,capturedAt,revision?,data}]` 原始
  记录，生产者派生计数——筛选前后行数、账本分页 total、源
  覆盖/过期/冲突率、指标/功能分母与移除差集、四类样本数、
  流程步数、刷新/连切/跳转派生字段、包哈希（SHA-256 内容）
  一律复算，归档自报计数不采信（测试故意写错 999/1 验证）。
- 原件闭环：证据项 `evidenceHash=SHA-256(规范化归档原件)`，
  生产者 `artifactResolver` 按 evidenceRef 取回同一原件，
  复用 `verifyEvidenceArtifact` 重算绑定 id/revision/
  provenance/capturedAt；组装复用 `assembleP3bc36Evidence`
  单真源。provenance 须满足 p3bc36 规格，self-reported/
  fixture、只有 status 结论、缺原始行、串版/串项/未来时点、
  SITE05 未明示 productionTouched=false 全拦，不填假值。
  生产者只绑定哈希/版本/时点，不认证 provenance 真伪
  （`countsAsReal` 恒 false），真实归档与权威分母/隔离入口
  仍由主工程注入。
- 接 hub/candidate：hub 空载荷时 REPORT01/03 本地计算供数
  判定，`opts.p3bc21Archive` 注入归档则 21 条供数判定，
  结果带 `producerEvidence` 描述符；中央汇总
  `summarizeP3bcEvidenceCentral({archive,revision,options})`
  先生产再组装（显式 items 优先）并回 `producer21` 计数；
  candidate p3bc 区展示生产者状态/来源/问题。非空载荷不被
  生产者覆盖。

## 可转完整数证据（分开统计，不混签收）

| 场景 | 可判定 | ready 候选 | 缺/未达标 |
|---|---|---|---|
| 修复前空载荷 | 0/21 | 0 | 21 missing |
| 现真实状态（无归档注入） | 2/21（本地计算） | 0 | 19 缺归档 + 2 本地 unmet |
| 归档齐备、无权威注入 | 21/21 | 18 | REPORT04/11/SITE05 待权威名册/入口注册表 |
| 归档齐备+权威注入 | 21/21 | 21 | 0（mediumSubsetReady） |

后两行由测试合成归档模拟宿主注入通道验证（非真实证据确认）：
即真实归档+权威真源齐备时 21 条可转「可交主工程复核候选」；
当前无真实归档注入，实际 ready 仍 0、正式签收 453/1229 新增 0、
1229 分布不变，不申请交付。

## 测试

- 新增 `V6_BO/test/muse-p3bc21-producer.test.mjs` 7 项：范围
  21=2+19、无归档 2 可判定 0 ready、归档齐备 21 ready 且
  计数派生、缺权威 18 ready、防冒充全拦、hub/candidate、
  中央汇总。
- p3bc 合跑 9 文件 53/53；hub 关联（central7/dispatch-truth/
  hub-shape/central-shared/live-entry）36/36；architecture/
  batch84/central6 30/30。未跑全量（中央攒批）。

## 剩余

真实归档记录（真实回包/正式入口复跑原件）、指标/功能权威
名册、隔离入口注册表由主工程/宿主注入后，21 条才实际转
ready 候选；正式入口集成、真机、中央裁决与正式签收仍外部。
