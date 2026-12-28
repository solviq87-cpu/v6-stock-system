# 12 月 20 日增量复核 · #1149 攻坚分片 2/6

以 [4eb5e41b883fb785000370bad203880bf869a238](https://github.com/solviq87-cpu/v6-stock-system/tree/4eb5e41b883fb785000370bad203880bf869a238) 为准。该树继承 25ee989。下列报告名相对 docs/validation，源码相对 V6_BO。本页更新此前检索对 116、326 的阶段结论。并行线的成果不在本次重复销账。

## 从原 326 到 307

fayo-307-antidouble-rolling-recheck-20261220.md 第 4–22 行记录内部已销 19，含 FD025、C31，剩 307（ready 100、blocked 207）。正式 453/1229，未签 776。按 fayo-307-blocker-reclassification-20261220.json 原始 307 个唯一编号导出[主阻断表](remaining307.csv)。系统自修 21、开源复用为主阻断 0、隔离环境可解 177、负责人决定 49、外部 60。隔离实现仍要证明操作语义，不能据此核准真实账户。复算下表和 307 有 16 个同名编号，不能直接相减。其他报告所写“交集 0”只适用于计数不互扣。

## 已找到 116 原审计及 89 个缺项

[逐号导出](new-audit.csv)来自 test/muse-12-closure116.test.mjs 第 128 行所在 D1。用该文件原 fakeFetch、auditWith 与 fetchP1aPublicSupply 离线跑至首个 auditWith 返回，取 items，按 id 连接 fayo-116-internal-truth-unlock-20261220.json 和 307 表。日期 2026-12-18，代码 600000。不是现场实取，不能用 sourceKind 的模拟值作为市场证明。

- 89 missing 的 ID 集与 89 条真值缺口表完全相同。公开部分 31、登录后端 32、内部台账 22、视图设备 4。按供数通道分为直接视图 37、路由 40、池及分母 12。
- 5 ready 为 REVIEW01、FN084、C02、REVIEW06、REVIEW07。D1 的闭环判定只通过 4 项，REVIEW06 缺题材口径。16 partial 仍需补条件，6 rejected 为 POOL05/06/07/20/21/22，受编辑权限约束。
- public/nova/muse-p1a-closeout.mjs 的 auditP1aRealPayloads 已有 53 专用和 63 规格提取器，空供数 116 全缺。单独只喂公开 14 的另一个快照为 102 missing、9 partial、5 ready。fayo-116-three-caliber-central-confirm-20261220.md 的 14、C01 后 15、EV14 后 16 是另一套登记时点，EV14 证据时点待确认，均不能折算正式签收。

## 行业与门禁

fayo-distill13-industry-source-20261219.md、fayo-industry-wikidata260-live-20261219.md 中 13 是工作组号。新浪 49 行业榜缺成分，Wikidata P452（CC0）单行业 260 只经校验可用 255，3 个裸标签及 2 个 B 股被排除，多行业冲突 35 只另列。255/5582 约 4.57%，不能冒充申万或覆盖全部市场。fayo-18-defect-reverify-20261219.md 中 18 也是工作号，列有无效导入及新模块未接判定真源等门禁失败。仍无证据把 13 个行业或 18 项门禁逐一对应到这两个工作号。已找到的 18 个权限阻断另见[原编号](ledger-search.md)。

在此固定分片提取 public/nova、server、test、Wikidata 快照，Node 22 从 V6_BO 离线运行如下命令。8 文件 39 项通过 34，5 项失败，均为页面接线检查，缺少 loadAuthRoutes、sessionAuthenticated 严格布尔提取、getInternal22、btnP1aPublicSupply 和 wikidata260MappingInput 的预期源码形态。完整分片及页面仍须复查，不能由该结果断定部署站点状态。

~~~bash
node --test test/muse-{116*,12-*116*,distill13-industry*,industry-wikidata*}.test.mjs
~~~
