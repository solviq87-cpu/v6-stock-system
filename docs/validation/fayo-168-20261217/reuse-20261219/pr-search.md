# #168 补充清单的 PR 与附件追溯

截至本次查询，GitHub 仓库 `solviq87-cpu/v6-stock-system` 可见最大编号为 #1149。**未定位到同时给出 116 项原行、89 条 missing、5 条 ready 的原始审计结果，也未定位到能按行重建“13 行业供数、18 门禁阻塞”的原表。** 有关联的工程记录见下。原审计口径、取数时刻与逐行状态不能由近似数量补写。

## 检索范围

- 经 GitHub 连接器按创建时间倒序、每次 100 条、此前一页末项时间为上界继续查询，跨 12 页取到 1140 条 PR 结果。#41 在边界重复，按编号去重后 **1139 个 PR**，其中 1135 个关闭、4 个打开。检索范围含已合并、关闭未合并及草稿。以 `is:issue` 独立核号，#1 至 #1149 中另 10 个编号为 #23、62、98、158、167、168、244、310、980、983，均为 Issue。#317 的正文为空，取单条详情复核仍为空。
- 全量扫描返回的 PR 标题与正文，检查全半角、空白、中文单位、数字分隔及缩写。另用 `in:title,body,comments` 检索 `116`、`116项`、`missing 89`、`ready 5`、`missing`、`ready`、`40卡`、`40张卡片`、`13行业`、`13个行业`、`18门禁`、`18项门禁`、`EV14`、`EV08`、`MD30`、`SYS38`、`FN072`、`FN048` 等。平台分词会把“ready”与散落的“5”合并命中，亦会漏掉并列编号。
- 逐个调取 PR 详情与合并讨论流（普通评论、行评、评审提交），覆盖 23 个 PR 共 30 条讨论。已合并为 #317、#689、753、1021、1022、1030、1125、1128、1129、1130、1132、1133、1134、1138、1142、1143、1144、1145。#613 关闭未合并。#1146–1149 全部仍开，仅 #1149 有 2 条讨论。另取 [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168) 返回的 442 条评论全文复查。其余 PR 的评论只走检索索引，未逐条调取所有评审内容。
- 全部 PR 正文与上述 472 条直接读取的评论中，未见常规 `user-attachments`、`githubusercontent.com/assets/` 或 `/files/数字` 直传链接。实际材料多在固定提交的 blob、原台账 Issue 和仓库内文档。核了 #1128、#1146、#1147、#1148、#1149 的变更文件清单，分别为 116、9、193、354、862 路径。#1146 的 9 份文件按固定头 `fd1d89804c6746978c1002d67ba6f060532c1205` 全部取回并检索。未把 PR 中的发布记录、外站预览或 CI 日志当作原审计，未逐个下载所有历史构件。

## 命中与排除

| 线索 | 原件、实文与可复核结论 |
|---|---|
| 116、missing 89、ready 5 | 直接检索 116 返回 #567、#568、#613，前两项是 8,116 条测试，#613 是第一批 116/126。#1128 的 116 是提交文件数。检索 ready 5 返回 #1142 和 #689，实文都没有这组计数。#1142 处理 partialErrors 被 ready 掩盖。#1149 的 P1-A 对应 116 条业务视图，详见后表。 |
| 40 卡、缺证与待核价 | [#1128](https://github.com/solviq87-cpu/v6-stock-system/pull/1128) 指向 `docs/validation/fayo-muse-handoff-20261215/INDEX.md`，含 integration/cards.csv、fields.csv、FAYO.xlsx 和原归档包。[#1138](https://github.com/solviq87-cpu/v6-stock-system/pull/1138) 为 40 卡、105 路由的接线说明。[#1143](https://github.com/solviq87-cpu/v6-stock-system/pull/1143) 及 [实文](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7787043903) 载明当时两宽度 7 张部分未通。[#1144/1145 续记](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7795747010) 分列 C17/20/26/34/39/40 部分未通，C22/24/38 缺数据，C02/06 过期。这些均是对应提交的历史状态。 |
| 冻结原型与主工程 | [#1146](https://github.com/solviq87-cpu/v6-stock-system/pull/1146) 包括《原系统功能台账核查》《UI功能补全交付与逐项对应表》《UI附属资料包》及 HTML 等，未见目标原表。[#1147](https://github.com/solviq87-cpu/v6-stock-system/pull/1147) 记 5581 条盘后同日报价、15 秒内 0。[#1148](https://github.com/solviq87-cpu/v6-stock-system/pull/1148) 正文有 50 次 /blob/ 路径引用，包括 [4543186 的 items.csv](https://github.com/solviq87-cpu/v6-stock-system/blob/45431869982445ed7997cc9c448e9d87d9487e88/docs/validation/fayo-168-20261217/items.csv)、[cd8a7f3 的逐项联调](https://github.com/solviq87-cpu/v6-stock-system/blob/cd8a7f30a294b2a5f8c05512f0c66187578363c8/docs/validation/fayo-168-20261217/muse-integration-20261218.json)。两宽度打开 40 卡、24 个受限入口另核与逐项真实签收需分开。 |
| 13 行业 | 未命中逐行业名单、映射版本、时点和所缺字段。#1148 的行业筛选、复盘分组、13/13 测试等零散记载不能重建供数范围，行业验收保留缺口。 |
| 18 门禁 | [#1130](https://github.com/solviq87-cpu/v6-stock-system/pull/1130) 对应 #1129 的 `3eade684` 及合并 `15ac4019` 同树，18 项门禁和 16494 条主测试通过。[#1134](https://github.com/solviq87-cpu/v6-stock-system/pull/1134) 记 `9a6d112a` 当时 18/18 通过。另有 [#1022 评论](https://github.com/solviq87-cpu/v6-stock-system/pull/1022#issuecomment-7617425414) 和 [#1030 评论](https://github.com/solviq87-cpu/v6-stock-system/pull/1030#issuecomment-7625726071) 讲生产维护 18 域、外卷和保新回滚。两类对象都不足以推出当前 18 条阻塞明细。 |

## 点名编号的真实接点

[#1149 的首次复核](https://github.com/solviq87-cpu/v6-stock-system/pull/1149#issuecomment-7840562206) 关联 [#168 原账](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7801310973)、Muse 交接书和 MUSE.md，[整改回复](https://github.com/solviq87-cpu/v6-stock-system/pull/1149#issuecomment-7840759657) 涉及 C06、C29、EV07、EV03 等。原账还记录 FN072 原 Nova 两宽度临时实例的申请、拒绝和只读放行，真实设备权限未验。#1148 头 `ac685781c4f1c67c087f2943fe204d590b40b07f` 将 MD30 写入 MD23/24/30/33、MD05/23/26/30 等并列编号。以下行号是该头的 `docs/validation/fayo-168-20261217/items.csv`，对应实现按 [#1149 当次远端头](https://github.com/solviq87-cpu/v6-stock-system/tree/bdd59ad245a892566814d4c705272dbbc5cc30cd/V6_BO/public/nova) 核对，路径相对 V6_BO/public/nova。

| 编号 | 原账行 | #1149 源码核对 |
|---|---:|---|
| EV14 | 1165 | muse-p1a-closeout.mjs:284 的 extractEV14 核缺项、错误、原因、影响、复验条件。 |
| EV08 | 1159 | 同文件 343 的 extractEV08 区分未运行、未判和有效零命中。 |
| FN072 | 565 | 同文件 89 的 extractFN072 处理待批准数量和最老等待时长。 |
| FN048 | 541 | 同文件 111 的 extractFN048 核在线设备，区别 FN047 受信设备。 |
| MD30 | 1086 | muse-semantics-mod060302.mjs:729 起按用途分别核同交易段基础缓存和定向复取的 15 秒时效。 |
| SYS38 | 1127 | muse-p1b-handler-complete.mjs:299 核缓存陈旧、异常源无标志复用，不能代替后台版本切换实测。 |

在 `bdd59ad245a892566814d4c705272dbbc5cc30cd` 只读导入 P1A_CLASSIFICATION 和 p1aRemaining，实得 116 个唯一编号，六个点名编号中只有表的前四个属于此集合。模块自报 extractorWired 53、blockedBackendOrExternal 22、realPayloadUnverified 116、formallyAcceptedNew 0。见 [P1-A 核查记录](https://github.com/solviq87-cpu/v6-stock-system/blob/bdd59ad245a892566814d4c705272dbbc5cc30cd/docs/validation/fayo-wave20-02-p1a.md)。将 116 减 89 再减 5 也得到 22，这一巧合不能证明两张清单相同。没有按此算式补状态或签收。
