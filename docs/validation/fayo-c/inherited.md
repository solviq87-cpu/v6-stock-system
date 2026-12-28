# 绯曜 FAYO C 线 · 研究补丁与复验证据

供主工程整合和 B 线按原号复验。唯一台账仍是 [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168)。本次未登记新编号，未签收、合并或部署，未改正式权重。候选分支 `candidate/fayo-c-research-1ca78963` 直接基于 [#1151](https://github.com/solviq87-cpu/v6-stock-system/pull/1151) 的 [1ca78963efe390c02172ecdcc1ddbb24dc1d75ba](https://github.com/solviq87-cpu/v6-stock-system/commit/1ca78963efe390c02172ecdcc1ddbb24dc1d75ba)。

**以下为 356c975c 上的历史记录。最新整合入口见[当前索引](README.md)。** 本分支只写 `scripts/fayo-c/` 和 `docs/validation/fayo-c/`。共享源码没有被覆盖。首批以当时的 c798e631 开始，后续主工程新增同证券归属、重复日期与学习窗口约束。新候选保留这些变化，在新版文件上重做两处冲突的差异。原提交只供追溯，不与当前版本叠加。逐份检查、隔离应用、对比和撤销见[联合复验](integration/README.md)。

## 结果与验收边界

- **有三项原回归失败。** 未打补丁 588/591，合用 628/631，均为旧断言要求 456 个诊断文件，当前实测 460 个。未跳过或更改断言。[逐文件复核](integration/manifest.json)显示 460 个路径相同，其中四个文件随补丁改变，诊断指纹有变。25 个信号来源和指纹相同。未运行全仓 CI。
- **仅为历史研究。** [WB122 原档](../fayo-wb122-real-market-input-20261225.json)含 24 股、389 个共同交易日，前 280 日训练，后 109 日为已研究过的留出段。原价、存活样本、历史收件声明和不完整的公司行动均限制解释。使用已有划分与公式，未按尾段表现调参。没有首次盲测或自然前向新增样本。
- **不支持晋级或调权。** 固定前三、次日开盘模拟、持有三日，81 笔平仓。假设佣金 8 基点、最低 5 元、卖税 5 基点、滑点 10 基点，四种场景的模拟收益率分别为基准 −6.9367%、仅双倍滑点 −12.0147%、仅双倍佣金 −11.0391%、两者均加倍 −15.6037%。费用为研究参数。上述回放与策略日单的五日持有及因子消融的多期限协议分别报告。
- **未判定保留为未判定。** 4 因子 × 5 期限消融共 20 组。同时剔除输入窗或后效窗含已知权益事件的截面后，验证段没有完整配对样本，留出段每组仅 0 至 6 个不重叠日。13 条可算注册公式的同日匹配研究中，盈利的 459 个公式命中里有 131 个未超过对照。43 个可配对日的多家族减单家族均值为 −113.08 基点。均不能外推正式策略。
- **没有真实学习或影子晋级。** 456 条已有信号按 1、5、20、60 日分别有 432、432、360、216 个原价观察，分别有 2、8、29、52 个跨已知权益事件。历史比较的 108 个次日截面中，严格筛选剩 25 个，未触发联合衰减条件。既不能认定正式模型稳定，也没有增加真实前向天数。

## 最新候选交付

下表与历史批次有重叠，不累加测试数。所有提交链接均指向完整 SHA。证据目录由本页相对定位。

| 原编号 | 提交 SHA | 修复和真实测试 | 证据 |
| --- | --- | --- | --- |
| STR08、C23、FN095、STR06、49.b/d/e/g 及下表继承项 | [79c9ec64427ac152ae1c5219fd8ea8ee7a03eb76](https://github.com/solviq87-cpu/v6-stock-system/commit/79c9ec64427ac152ae1c5219fd8ea8ee7a03eb76) | 移植七补丁。另查批次、首次观察、发布时间、修订及行情时点，16/20 → 20/20 | [修前](integration/clocks-before.tap.gz) · [修后](integration/clocks-after.tap) |
| FN095、FN096、STR06、31.a/b、STR05、11.b、28.a、40.a、45.b | [b80855317fe0921ac81aa4f910a38518091ffda9](https://github.com/solviq87-cpu/v6-stock-system/commit/b80855317fe0921ac81aa4f910a38518091ffda9) | 原 HTTP 与工作线程 6/6，策略复验 47/47。24 股缺四指数全部不准入，分日期成本用合成夹具核原账本 | [HTTP](http/README.md) · [策略](integration/latest-strategy.tap) |
| STR01、STR08、STR12、STR13、SYS46、EV04、C23、FN099、FN103 等 | [18b6dae11ac3ca0be4097a54c682a189c6c520fd](https://github.com/solviq87-cpu/v6-stock-system/commit/18b6dae11ac3ca0be4097a54c682a189c6c520fd) | 原回归及合用结果见上，既有形态与前向 253/253，学习与影子 228/228 | [原回归](integration/latest-base.log.gz) · [合用](integration/latest-combined.log.gz) · [前向](integration/inherited.tap.gz) · [学习](integration/observations.tap.gz) |
| 42.b | [1637441af146bee73c2fe4f48911260befbe4dd9](https://github.com/solviq87-cpu/v6-stock-system/commit/1637441af146bee73c2fe4f48911260befbe4dd9) | 同日同交易板块先取对照，再读后效，1,020 组可估，17/17 | [方法及逐组](strategy/matched.md) · [测试](strategy/matched.tap) |
| 14.b、30.g | [ea0bdb1705e6d2a15f959bb3c289a4d3aad191f2](https://github.com/solviq87-cpu/v6-stock-system/commit/ea0bdb1705e6d2a15f959bb3c289a4d3aad191f2) | 原恢复日期及连续信号，34 段前后可配对。缺口、未确认、未恢复分列，10/10 | [方法与分母](strategy/continuity.md) · [测试](strategy/continuity.tap) |

## 初批原编号与补丁来源

以下 SHA 在 [c798e631 起始分支](https://github.com/solviq87-cpu/v6-stock-system/tree/candidate/fayo-c-research-c798e631) 可追溯。各目录的早期 after.tap 等文件只对应当批版本。补丁链接均取本页所在的新版本。

| 原编号 | 初批提交 SHA | 验证及证据 | 最新独立补丁 |
| --- | --- | --- | --- |
| STR06、STR08、STR10、FN096 | [19cb187932eae3e421280ba3e0f5a1da4e807ace](https://github.com/solviq87-cpu/v6-stock-system/commit/19cb187932eae3e421280ba3e0f5a1da4e807ace) | [按生效日加压 1/3 → 3/3](cost/README.md) · [四情景重放](cost/wb122.json) | [cost/dated.patch](../../../scripts/fayo-c/cost/dated.patch) |
| STR08、48.c/e | [351db3b97e3042cb7887a93ffc87c589989810e9](https://github.com/solviq87-cpu/v6-stock-system/commit/351db3b97e3042cb7887a93ffc87c589989810e9) | [剔除跨窗标签及纠正净化分母，50/50](factors/training.md) | [factors/training.patch](../../../scripts/fayo-c/factors/training.patch) |
| C23、FN099、FN093、STR08 | [ad2de93097ff1705853be5f3ce69e4bad2e01ede](https://github.com/solviq87-cpu/v6-stock-system/commit/ad2de93097ff1705853be5f3ce69e4bad2e01ede) | [日期与历史回执，156/156](shadow/README.md) | [shadow/receipt.patch](../../../scripts/fayo-c/shadow/receipt.patch) |
| 48.c、48.e | [ef67e5173ac916b680d5020ec2f02b81721b6612](https://github.com/solviq87-cpu/v6-stock-system/commit/ef67e5173ac916b680d5020ec2f02b81721b6612) | [逐项移除和五期限比较，21/21、6/6](factors/ablation.md) · [逐笔](factors/paired.json.gz) | 研究或复验脚本 |
| 31.a/b、27.a、21.b、51.a–d、STR05 | [2e156886c7d82bc8a759379305b8eea1f8c99367](https://github.com/solviq87-cpu/v6-stock-system/commit/2e156886c7d82bc8a759379305b8eea1f8c99367) | [补接原布林带及回踩公式，96/96、8/8，另见旧锁失败](strategy/README.md) | [strategy/research36.patch](strategy/research36.patch) |
| 09.p、53.e、STR13、SYS46、C23 | [8e664402076b393286d34f2a07a82c29980578a4](https://github.com/solviq87-cpu/v6-stock-system/commit/8e664402076b393286d34f2a07a82c29980578a4) | [衰减、恢复及窗口，3/3](shadow/monitor.tap) · [实际回放](shadow/monitor.json) | 研究或复验脚本 |
| 49.b/d/e/g、STR08 | [8c0efe0dfd46b529f2b9f15e251d66b9a0c722c5](https://github.com/solviq87-cpu/v6-stock-system/commit/8c0efe0dfd46b529f2b9f15e251d66b9a0c722c5) | [预测截止及数据版本，93/93](pairs/README.md) | [pairs/paired-clock.patch](../../../scripts/fayo-c/pairs/paired-clock.patch) |
| STR06 | [00163169488c39287d91014c0db2c1e10d4539b6](https://github.com/solviq87-cpu/v6-stock-system/commit/00163169488c39287d91014c0db2c1e10d4539b6) | [两笔除息参考价事后对照，29/29](limits/README.md) | [limits/limit-reference.patch](../../../scripts/fayo-c/limits/limit-reference.patch) |
| 11.b、28.a、40.a、45.b | [3ed958fd7ff116173ea0f4706ca3591805196232](https://github.com/solviq87-cpu/v6-stock-system/commit/3ed958fd7ff116173ea0f4706ca3591805196232) | [广度、容量及单条件拒绝，39/39](strategy/exposure.md) | 研究或复验脚本 |
| FN095、STR08 | [57d8243ad41b8e01b54c5fb6b4a68b86431f815e](https://github.com/solviq87-cpu/v6-stock-system/commit/57d8243ad41b8e01b54c5fb6b4a68b86431f815e) | [指数、行业、权重和学习时钟，179/179](adaptive/README.md) | [adaptive/timing.patch](../../../scripts/fayo-c/adaptive/timing.patch) |
| STR08 等 | [5074d0017dbe74fc84836487fdd99eea9f7ccb9d](https://github.com/solviq87-cpu/v6-stock-system/commit/5074d0017dbe74fc84836487fdd99eea9f7ccb9d) | [初批合用 621/624，原组 585/588](integration/README.md) | 研究或复验脚本 |

## 继承的证据和未满足条件

依据 [原条件](../fayo-168-20261217/items.csv)、[#1151 逐号证据](../fayo-1151-evidence/index.json)、[原复核映射](../fayo-1227-integration/review.csv)、[独审原档](https://github.com/solviq87-cpu/v6-stock-system/tree/c1a8e6f30d5e2db1e97f2d66f22c84accaa29c52/docs/validation/fayo-independent-20261226/recheck/strategy)与仓库内 WB127 至 WB129 既有实现。本批初验时缺少的两份原件已在后续收到，[原文核对结果](original/alignment.json)已补齐。#168 查阅时全项目签收 1029/1229，C 线未改数。本页是证据索引。

| 原编号 | 已继承，未重做 | 仍缺的真实条件 |
| --- | --- | --- |
| STR01、EV04、FN103、09.r | 原形态分位整数计算、扫描反例与资格拒绝 | 完整同日应扫、实扫、首知行情和排除名单。不能把公式误差归为行情异常 |
| 41.c/d、44.a、45.a、80.i | 12/18 接力原榜 50 股，入选 9、排除 41。原核查仍按次日晋级、未晋级和净涨跌分别计算 | 该口径限原榜，未用事后日线构造其他中央决策身份 |
| STR04、STR05、27.a、31.a/b、51.a–d、C20、FN011、FN115/116 | 复用既有四体系版本、原评分与未知状态。54 项中 13 条可同口径算公式，另有 12 条旁路可算 | 未补造四体系 8 个原叶项、当时市场评分、行业和资金、原 Python 轮次及可校准样本，未排全策略名次 |
| STR06、FN104/106/109 | 原导入、内存及磁盘账本缺资料分支，现有两条除息参考价反例 | 逐日证券状态、首次收件、完整公司行动、盘口和真实可成交正例。未获原私有 654 行工作簿明细 |
| STR08、STR10、48.c/e、49.b/d/e/g、FN093、FN095/096 | 继承已修代理名单、资金口径、财报及原费用链，保留各版本原始限制 | 完整事前试验选择记录、独立新时期、当时可见的新闻修订和资金、财报、知识双臂预测，真实成交额和同窗四指数 |
| 14.b、30.g、EV06、EV09/10、FN101 | 研究连续性和缺证拒绝、原学习池及模型状态 | 实际跨日推荐、失效与退出身份、盘中扫描和图表原记录，学习池 13、全市场池 14 原训练档、518/55 原批次差集及已获准的本机模型环境 |
| C23、C37、FN099、STR12/13、09.p、53.e、SYS46 | 原五期限复盘、影子回退及晋级拒绝，保留旧历史数据和缺口 | 独立事前冻结及自然成熟回执、真实前向 60 交易日、同版衰减与恢复，采样和晋级审批 |
| 49.d、REPORT06 | 原新闻版本与已存历史费率情景 | 外部来源授权、当时实际可知版本和获准费用口径 |

未接生产、真实交易账户或通知通道，未购买数据，未启动付费服务。没有改变 dev、main、#1151 或 B 线工作文件。
