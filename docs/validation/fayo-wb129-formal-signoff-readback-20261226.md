# WB-129 · 四项原范围正式签收登记核对与回读（2026-12-26）

**结论：继承既有 WB-125 登记、不重复登记；登记回读成功（`readbackSuccess=true`），据此报 `953/1229`、剩余 `276`。**

## 一、所有者本次确认与范围限制

来源：`C:/Users/28957/AppData/Local/Temp/wb129-share.txt` 第一节【原1229项正式账】；全文 SHA256 `5ef25d74ebe3202136c18529d9fc2eea76b122d1bc190dedb7ce101cc6d65b91`。

> 本文件由所有者发送给麒麟，确认上述4项仅按各自原范围正式签收登记：C16隔离找回与脱敏、RT013/RT015路由权限异常边界、REPORT12问题根因修复验证记录。不得扩张到实际手机找回、真实盘中、真实送达等其他编号。立即核原台账并登记；登记回读成功才报953/1229、剩余276。若此前已办理则直接继承，不重复登记。其余技术裁定不得擅自签收，全部可技术通过的编号一次性提交阿音和所有者确认，不要求用户逐编号反复发继续指令。

仅按各自原范围正式签收登记，不得扩张到实际手机找回、真实盘中、真实送达等其他编号。

## 二、核原台账（只读）

唯一正式台账 Issue #168 与 PR #1150 仅作口径参考，未发任何网络写操作；本地历史快照 `docs/validation/fayo-168-20261217/items.csv` 共 1229 行，SHA256 `bd68728d1c8e5417399e399955f858cfad07fa5e4f37f2b07c5bd954fc130472`，本轮 `itemsCsvModified=false`。

| 编号 | items.csv 独立验收对象 | 历史核对状态 | 未完动作或边界（历史快照，不在本次登记范围） |
|---|---|---|---|
| C16 | 找回手机 · 校验绑定状态与脱敏展示。隔离验证取消、过期和错码，禁止实发 | 开发待验 | 实际设备和原身份现场验收待补。仅本地临时身份，未使用真实口令、手机或私密通道，未验真实送达。 |
| RT013 | /api/decision-sector-context 路由权限及异常边界 GET V | 处理中 | 仅验证所列分支。payload只代表返回内容，rejected不推定越权。原业务结果、参数、断线与恢复待核。 |
| RT015 | /api/fast-stock-moves 路由权限及异常边界 GET M | 处理中 | 仅验证所列分支。payload只代表返回内容，rejected不推定越权。原业务结果、参数、断线与恢复待核。 |
| REPORT12 | 问题、根因、修复及验证 | 处理中 | 见修复记录与证据包，未签收全部业务。 |

## 三、既有 WB-125 登记证据核实

| 文件 | SHA256 | 登记状态 | 提交对象 | 4 项 | 当时 `formalSignoff` / `selfSignoff` |
|---|---|---|---|---|---|
| `docs/validation/fayo-wb125-formal-signoff-registration-20261226.json` | `793c403a491c3e4e846d9dd5b8fc96e1ba48110e528da0e7dc98897a1a7ca9a0` | formal-signoff-registration-submitted | 阿音（技术裁决与验收） | C16, RT013, RT015, REPORT12 | false / false |
| `docs/validation/fayo-wb125-formal-signoff-registration-20261226.md` | `bab98138ff7082421a954f6067f0ec674d9bc259d49909018c976b00e81f6005` | 同上（可读登记说明） | 阿音 | 同上 | false / false |

登记文件写明 `formalSignoff=false` 系「提交阿音、等待裁定」的当时状态；本次所有者第一节已明确确认四项仅按原范围正式签收登记，故按「若此前已办理则直接继承、不重复登记」处理，不新增登记条目、不重复计数。

## 四、逐号回读检查

| 编号 | 原范围 | 原证据 | 原台账/附录A/WB-126 一致性 | 全部检查 |
|---|---|---|---|---|
| C16 | 隔离找回与脱敏（取消、过期、错码、脱敏回读，禁止实发） | docs/validation/fayo-1149-masked-read.json, docs/validation/fayo-1149-phone220.json（文件存在且 SHA256 已核） | 原验收对象与 appendixA / items.csv 一致；在 174 清单、WB-126 四项登记与摘要中均存在 | 通过 |
| RT013 | /api/decision-sector-context 路由权限及异常边界 GET V | docs/validation/fayo-1149-read-roles.json（文件存在且 SHA256 已核） | 原验收对象与 appendixA / items.csv 一致；在 174 清单、WB-126 四项登记与摘要中均存在 | 通过 |
| RT015 | /api/fast-stock-moves 路由权限及异常边界 GET M | docs/validation/fayo-1149-read-roles.json（文件存在且 SHA256 已核） | 原验收对象与 appendixA / items.csv 一致；在 174 清单、WB-126 四项登记与摘要中均存在 | 通过 |
| REPORT12 | 问题根因修复验证记录 | docs/validation/fayo-1149-fixes216.json（文件存在且 SHA256 已核） | 原验收对象与 appendixA / items.csv 一致；在 174 清单、WB-126 四项登记与摘要中均存在 | 通过 |

检查项：`inWb125RegistrationJson`、`inWb125RegistrationMd`、`inWb126SignoffSubmissionFormalRegistration`、`in174TechnicalPassList`、`inWb126SummaryFormalSignoffRegistrationIds`、`inAppendixA`、`originalAcceptanceMatchesAppendixA`、`originalLedgerRowFound`、`originalAcceptanceMatchesItemsCsv`、`allProofFilesExist`、`proofsVerifiedByWb125Submission`、`technicalAcceptancePassInOriginalScope`、`notExpandedBeyondOriginalScope`、`formalSignoffInRegistrationFile`。四项均为 `allChecksPassed=true`。

## 五、回读成功后的对账口径

- 正式签收：**953/1229**（949 原继承 + 4 项原范围正式登记）。
- 真正剩余：**276** = 170 待正式签收且技术已通过 + 106 未满足原验收条件。
- 174 项技术通过清单仍为 174（含上述 4 项），待正式签收且技术已通过 = 170；其余技术裁定不得擅自签收。
- 三类互斥：953 + 170 + 106 = 1229；分组：174 + 106 = 280（不是 174 + 4 + 106）；分母 1229 不变、不另增分母。

## 六、边界

- 登记回读成功才报 953/1229 与剩余 276，不虚报
- 四项仅按原范围正式签收登记，其余技术裁定不得擅自签收
- 不把技术候选、申请、文件存在、哈希、代码测试、处理事实、读屏当正式通过
- 不新增分母、不重复开发、不降低标准、零新增费用

## 七、回读复核

本回读记录 `docs/validation/fayo-wb129-formal-signoff-readback-20261226.json` 已重新以 `json.load` 读取成功，SHA256 `41aa55b486ed1b143716d3de607a8f72dd40303927375bf82648efe9d2b5dd20`；4 项登记证据 SHA256 与上文一致，回读结论与 `docs/validation/fayo-wb129-formal-signoff-readback-20261226.json` 中 `readbackSuccess` 一致。

**证据索引**：`fayo-wb129-formal-signoff-readback-20261226.json`、`fayo-wb125-formal-signoff-registration-20261226.json` / `.md`、`fayo-wb126-signoff-submission-20261226.json`、`fayo-wb125-arbiter-ruling-submission-20261226.json`、`fayo-wb126-lineage-acceptance-1229.json`、`fayo-168-20261217/items.csv`（只读）。
