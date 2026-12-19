# P3-BC21 权威分母真源 / SITE05 入口引用 / 证据原件校验闭环（2026-12-19）

基线：本地源 `~/workspace/fayo-frontend-wiring-src`（#1149）。只改
P3-BC 相关模块与其测试，未推送/合并/部署，不签收，零新增费用，
API 消耗 0。依据 `fayo-145-complete-conditions-20261219.md` §3 与
`fayo-369-reclassify-20261219.md` §4 P3-BC21 内部项。

## 核查发现（原反例，修复前）

中等21 已接可达，但三处仍可自报冒充：

- REPORT04/11 分母只是调用方传的裸数字
  `opts.expectedIndicators/expectedFeatures`，与载荷自报一致即
  closeoutReady，无名册全集、无来源、无指纹（测试夹具 268/117
  甚至只是字段/功能规模数字，非权威名册）。
- SITE05 `entryRef` 仅校验非空字符串，任意字符串自报隔离入口
  即通过，关键路径无登记基准对账。
- 证据原件只有 provenance 标注 + evidenceHash 字符串格式校验，
  原件从未取回、哈希从未重算，假哈希（如补零串）可送审。

## 本次补闭环（新模块 muse-p3bc21-authority.mjs，接现有判定路径）

- 权威分母真源接口：`createAuthoritativeDenominator({kind, ids,
  revision, sourceRef, issuedAt})`，分母由 ids 全集派生并带
  SHA-256 指纹；`validateAuthoritativeDenominator` 重算
  count/fingerprint，篡改/串名册/串版/过期/自报来源全暴露。
  `p3bcCheck` REPORT04/11 改经 `denominatorIssuesFor` 对账
  （options.denominators.indicators/features 注入），裸数字
  仅作冲突检测、不再放行。
- SITE05 入口引用：`createIsolatedEntryRegistry` 登记
  entryRef/environment=isolated/productionTouched=false/
  revision/sourceRef/criticalPath；`p3bcCheck` SITE05 经
  `isolatedEntryIssuesFor` 解析引用，未注入注册表/未知引用/
  串版/过期/生产环境/关键路径逐步不符一律 unmet。
- 证据原件校验：`verifyEvidenceArtifact` 经注入的
  `artifactResolver(evidenceRef, item)` 取回原件清单
  {content, id, revision}，同步纯 JS SHA-256 重算与
  evidenceHash 比对并核 id/revision/provenance/capturedAt
  绑定。已接三条组装路径：`validateP3bc36Evidence`（36）、
  `validateP3bcEvidenceItem`（全49，含简单13）、
  `assembleP3CEvidence`（P3-C21，新增 artifactIssues）。
  无 resolver/原件缺失/哈希不符/串项/旧版重放一律不送审。
- `p3bc21AuthorityStatus(options)` 汇总三真源注入状态与外部
  待办，供中央台账引用；signoffAllowed 恒 false、签收新增 0。
- 新模块 import 且实际调用判定真源 `isRejectedOk`（信封层），
  经 closeout/evidence 两层被 hub 派发路径实际调用，非孤儿模块。

## 测试

新增 `V6_BO/test/muse-p3bc21-authority.test.mjs`（7 项：21 同集、
sha256 与 node crypto 向量一致、名册篡改/串版/自报、裸数字
原反例经 hub、SITE05 注册表对账、原件篡改/串项/旧版、组装
闭环、注入状态）；更新 p3bc36-evidence / p3bc-ev /
p3bc-evidence-integration / p3bc-remaining36 / p3bc-closeout
夹具为真源注入式（合成名册/入口/原件模拟主工程注入，268/117
仅既有夹具规模、非权威确认；跨包 rev-2 同步换真源）。
本批范围合跑（p3bc21 + p3bc 六文件）见汇报；关联回归
architecture/batch83/batch84/mod0912 中 2 项失败为并行线
在途文件（muse-live-entry.mjs 未接判定真源、候选页 overlay
断言），与本批改动无关，未触碰其文件。未跑全量（中央攒批）。

## 完成/剩余（分开统计，不混）

- 代码闭环完成：三真源接口 + 三条组装路径原件门 + 原反例
  回归。注入齐备时中等21 可交主工程复核（封顶 partial）。
- 仍剩余（外部/E3，不冒充）：指标/功能权威名册内容由主工程
  确认、真实隔离入口与关键路径实跑登记、真实证据原件与
  resolver 由主工程/服务端提供、全21 真实回包/正式入口
  原反例复跑、中央裁决转档与正式签收。21 条仍 partial、
  正式签收 453/1229 新增 0、1229 分布不变；未合并、未部署、
  不申请交付。
