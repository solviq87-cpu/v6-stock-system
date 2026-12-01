# 字段需求与 E1、E2 供应契约联查

原来源审核命令新增 `--need`。不带该参数仍返回既有的注册与就绪度审计。九个字段表描述中国股票报价、日线、五分钟线、公告索引、财报、美国 SEC 申报、美国国债收益率、世界银行年度指标和 ECB 欧元参考汇率。每表标出适用周期、范围、必需与辅助字段、登记上游、访问条件及已有代码路径。数值字段是否有值、是否过期、供应商能否供给指定日期，都要读取实际行。现金流特征另附现有 F10 实现的来源路径，此来源的专属路由登记及授权仍为空。

```sh
node V6_BO/scripts/audit-data-source-readiness.js --need
node V6_BO/scripts/audit-data-source-readiness.js --need cn-announcement title body
node V6_BO/scripts/audit-data-source-readiness.js --need us-treasury-yield value observedAt publishedAt --demand /absolute/private/demand.json
```

`--demand` 接受原 E1 v1 需求对象，可取自 E2 的 `items[].demand`。文件沿用审核 CLI 的私有 JSON 读入规则。审核器只调用已安装的 E1 `matchEvidenceSupply`，按其精确路由 ID 查已有适配代码所能解释的字段，并对照原始注册的市场、类别、上游、访问条件及适配器。无 E1 时仍可查看本地字段或缺口；`registrationReview.status=e1-contract-unavailable`，登记匹配分母为 null。E1 存在但损坏、拒绝输入或返回与目录矛盾的资料时，命令失败。

## 2026-12-01 UTC 联合验证

在 Linux、Node 24.22.3 临时目录复原 #661 的 V6_BO 树，使用本轮审核器和测试；叠加 #663 的契约及血缘两个原文件、#662 的 E2 覆盖表及原 CLI 两个原文件。代码版本分别为 `216834b8e100f839b0451fc35252ac617b942330`（字段查询当时为本地增量）、`fcbb5c369b08b1bb1e4f88c7d860b0b1b66a316f`、`6af30a724f345e43962ecdd114d67867667ee8f0`。首次装配缺少策略目录，补齐 V6_BO 树后重新执行。该组合仅覆盖这些入口及实际依赖，不代表上述三条完整分支已验收。

1. 实际运行 `node V6_BO/scripts/e2-market-evidence-audit.js`，31 项需求中 22 项找到登记类别候选、9 项没有登记类别。取唯一 `dataClass=us-rates` 的原需求，含 `US:10Y`、`treasury-yield`、`percent`、`published-daily:2026-12-01`。
2. 以该需求调用上面的 `--need us-treasury-yield` 命令。E1 返回一个候选 `us-treasury-yield-curve`，与本轮 2025 年真实历史收益率适配器相符。字段 `value` 为十年期收益率百分比，`observedAt` 为本地完成取得时间；原始精确发布时间 `publishedAt` 未映射。完整命令输出 SHA256 为 `75a1e55f502a8c49192bc96d7ede23df48431dad3f35d461c0e1cb1fb9295e03`。原始年度请求及业务读取见 [财政部单次回执](treasury-receipt.json)。
3. 使用同一 E2 需求查询中国股票价格字段，E1 与本地已审路由交集为空。两份同上游东财日线可分别用于可用性诊断，不能据此增加独立发布者数量。公告标题和链接无法提供公告全文、情绪评分。
4. 原工作树运行 `node --test V6_BO/tests/{reviewed-source-fields,data-source-readiness-audit,data-source-runtime-usage}.test.js`，30/30 通过。联合目录运行字段专测 2/2 通过。每次查询的 `actualFieldCoverage=null`、`dispatchAllowed=false`，无外部网络请求、授权变更或数据写入。采集时点和实际字段覆盖须由原适配器及存档记录验证。
