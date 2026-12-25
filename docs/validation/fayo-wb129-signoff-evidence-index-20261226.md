# WB-129 · 953 项正式签收逐号证据路径索引（2026-12-26）

**结论**：逐号索引 953 项；`verified` 500 项、`unavailable` 453 项；2067 条证据路径（去重 493 条）全部文件存在并实算 SHA256，缺失路径 0、既有 SHA256 不一致 0。
949 项已签收继承只做索引、不重做验收、不复查；文件存在与 SHA256 不作为通过判据；缺失项不补路径、不伪造哈希。

## 一、口径来源

- 949 原已签收继承（WB-126 items status=formally-signed-inherited，note 明确不重做不重复验证）+ 4 项原范围正式签收登记（所有者第一节确认、WB-125 既有登记继承、fayo-wb129-formal-signoff-readback-20261226.json readbackSuccess=true）= 953/1229
- 953 正式签收 + 170 待正式签收且技术已通过 + 106 未满足原验收条件 = 1229；174+106=280，4 项含在 174 内；分母 1229 不变
- 本索引不构成任何新的正式签收或验收通过；文件存在与 SHA256 仅证明证据原件可核，不作为通过判据；949 项不重做、不复查

## 二、汇总（与 JSON summary 一致）

| 指标 | 数值 |
|---|---|
| totalIndexed | 953 |
| inherited949 | 949 |
| registered4 | 4 |
| verifiedItems | 500 |
| unavailableItems | 453 |
| verifiedInherited949 | 496 |
| unavailableInherited949 | 453 |
| verifiedRegistered4 | 4 |
| totalEvidencePaths | 2067 |
| existingPaths | 2067 |
| missingPaths | 0 |
| sha256ComputedPaths | 2067 |
| expectedSha256MismatchCount | 0 |
| signoffBatchFiles | 107 |
| batchIdsCoveredBy949 | 496 |
| distinctEvidencePaths | 493 |

路径类型分布：per-number-signoff-evidence=1562、signoff-batch=496、registration-proof=5、appendix-a-evidence=4

## 三、来源链与已尝试来源输出

1. `fayo-wb126-lineage-acceptance-1229.json` items 逐号 evidenceFiles/evidenceSha256Verified/sourceEvidence：949 项全部为空（note：949 已签收不重做、不重复验证）。
2. `fayo-1149-development.json` 的 `signoffBatches`：107 份签收批次文件，文件 SHA256 全核，其中 496 个 949 编号出现在批次 `items` 内，带 `subject`/`decision`/`finding`/`evidence[]`，并由批次 `evidenceSHA256` 给出原证据哈希。
3. `fayo-wb123-per-item-acceptance-20261225.json`：47/39/46 共 132 项逐号证据，与本索引 949 项交集为 0，仅覆盖 4 项登记中的对应编号。
4. 附录A 原 280 项逐号「证据：」行：与 949 项交集为 0，仅 4 项登记有附录A 证据行。
5. `fayo-wb125-formal-signoff-registration-20261226.json` / `.md`、`fayo-wb129-formal-signoff-readback-20261226.json`：4 项原范围登记证据与回读（`readbackSuccess=true`、4/4 checks 通过、继承不重复登记）。
6. `fayo-168-20261217/items.csv`：1229 行原台账，核对状态/复用分类/证据或现为文本描述，不转写为证据路径；本轮不改写。

## 四、4 项原范围正式签收登记逐号证据

| 编号 | 原验收对象 | 证据路径数 | 全部存在且 SHA256 实算 | 登记说明 |
|---|---|---|---|---|
| C16 | 找回手机 · 校验绑定状态与脱敏展示。隔离验证取消、过期和错码，禁止实发 | 3 | True | WB-125 登记内 formalSignoff=false 为提交阿音等待裁定的当时状态；所有者第一节确认后按回读结论继承登记，不扩张到实际手机找回/真实盘中/真实送达 |
| RT013 | /api/decision-sector-context 路由权限及异常边界 GET V | 2 | True | WB-125 登记内 formalSignoff=false 为提交阿音等待裁定的当时状态；所有者第一节确认后按回读结论继承登记，不扩张到实际手机找回/真实盘中/真实送达 |
| RT015 | /api/fast-stock-moves 路由权限及异常边界 GET M | 2 | True | WB-125 登记内 formalSignoff=false 为提交阿音等待裁定的当时状态；所有者第一节确认后按回读结论继承登记，不扩张到实际手机找回/真实盘中/真实送达 |
| REPORT12 | 问题、根因、修复及验证 | 2 | True | WB-125 登记内 formalSignoff=false 为提交阿音等待裁定的当时状态；所有者第一节确认后按回读结论继承登记，不扩张到实际手机找回/真实盘中/真实送达 |

4 项路径明细（path / sha256）：
- C16
  - `docs/validation/fayo-1149-masked-read.json` / `390f4e92a5e627d0763a1675d7e11edeee428e27d8a6061bb08659cd6b084383`（registration-proof）
  - `docs/validation/fayo-1149-phone220.json` / `c85d5161ed79cf8a0dfbde396e7dbffcfe24f52da802283ca7310b2539fe21a7`（registration-proof）
  - `docs/validation/fayo-wb123-per-item-acceptance-20261225.json` / `0bb1b7dbbced4465435a4be4898d726879989c8bdf8fa379146582540ea358c3`（appendix-a-evidence）
- RT013
  - `docs/validation/fayo-1149-read-roles.json` / `b8e1b7f2d21b6a907df80b4c9da8308f425e71392e63a8d30178abd19002093d`（registration-proof）
  - `docs/validation/fayo-wb123-per-item-acceptance-20261225.json` / `0bb1b7dbbced4465435a4be4898d726879989c8bdf8fa379146582540ea358c3`（appendix-a-evidence）
- RT015
  - `docs/validation/fayo-1149-read-roles.json` / `b8e1b7f2d21b6a907df80b4c9da8308f425e71392e63a8d30178abd19002093d`（registration-proof）
  - `docs/validation/fayo-wb123-per-item-acceptance-20261225.json` / `0bb1b7dbbced4465435a4be4898d726879989c8bdf8fa379146582540ea358c3`（appendix-a-evidence）
- REPORT12
  - `docs/validation/fayo-1149-fixes216.json` / `170c2b9c04fc2df554dbd44c0f3e09a9d5ddb520c94ff7f618488a8edb9263b9`（registration-proof）
  - `docs/validation/fayo-wb123-per-item-acceptance-20261225.json` / `0bb1b7dbbced4465435a4be4898d726879989c8bdf8fa379146582540ea358c3`（appendix-a-evidence）

## 五、unavailable 项（453 项，均为 949 继承项）

不可核原因统一为：949 项已签收不重做不复查：WB-126 逐号证据字段为空；WB-123 逐号清单（132 项）、附录A（280 项）、WB-125 四项登记与 107 个签收批次 items 均不含本号；仅 items.csv 原台账行与「#168 已签范围」口径存在，故无可核逐号证据路径，不补路径、不伪造哈希

已尝试来源与输出逐号记录在 JSON 的 `items[].attemptedSources`（6 类来源 + 4 项额外 2 类）。示例编号：01.a, 01.b, 01.c, 01.d, 01.e, 01.f, 01.g, 01.h, 01.i, 01.j, 01.k, 01.l, 01.m, 01.n, 01.o, 01.p, 02.a, 02.b, 02.c, 02.d …（完整 453 项见 JSON）。

## 六、边界与交叉复核

- 不新增正式签收、不重做验收、不复查 949 项；不把文件存在、哈希、报告或申请当通过。
- 不补路径、不伪造哈希、不复制/改写任何既有证据文件；本索引仅记录真实字节 SHA256。
- 索引 JSON `docs/validation/fayo-wb129-signoff-evidence-index-20261226.json` 已 `json.load` 复核，SHA256 `4f83f6adc2da24ed11752e799eb9976b3a330acc62c701b927bd90b76c931f9d`；本 MD 的统计值直接取自其 `summary`。

**证据索引**：`fayo-wb129-signoff-evidence-index-20261226.json`（953 逐号）、`fayo-wb129-formal-signoff-readback-20261226.json`、`fayo-1149-development.json`（107 批次）、`fayo-wb123-per-item-acceptance-20261225.json`、`fayo-wb125-formal-signoff-registration-20261226.json`。
