# FAYO 能力融合研究 · RES-FUSION-01

本执行线复用已有能力，交付固定源码资产索引、消费者候选关系、业务组合合同与隔离复验。唯一任务状态仍在 [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7608205788)，本目录是证据附件，不是第二套任务平台。原 DAT/ANA/LNK、PERM17、U44、OPP25/LRN13/N28、ARC30 条件继续有效；原182/Radar分母不变。聊天外缺失原文仍是来源缺失，不能声称全历史签收。

基线 `dev@2c9fdbb07a84915b387294cca44d5bb848c5f73e`，独立分支 `research/fayo-capability-fusion-20261211`。本轮修改研究目录及根交接指针，运行程序、正式策略、参数、UI、通知、生产配置没有修改。

## 实际交付与阅读顺序

| 产物 | 内容与证据边界 |
|---|---|
| [能力入口清单](capabilities.json) / [关系矩阵](evidence/capability-relations.tsv) | 24个语义能力组的输入、输出、预期消费者、owner、实际源码hash与引用行；不是24个新模块。运行/价值未知单列 |
| [组合关系清单](combinations.tsv) / [结构化合同](combinations.json) | 最低25项全部逐项覆盖，另有4项主动候选；输入由capabilities映射，输出/场景/消费者责任/价值/必要与可选依赖/验证各自登记 |
| [全资产](evidence/assets.tsv.gz) | 固定Git树9474个文件逐路径、blob、SHA256、大小、类别。含数据/指标因子目录、策略模型实现、技能、接口、卡片、任务、历史与研究文件；只证明存在，不认证每个内部函数语义或压缩包内全部历史 |
| [声明索引](evidence/declarations.tsv.gz) | 源码词法function/class名称及行号；箭头函数/生成代码/动态注册可能遗漏，非完整导出接口表 |
| [消费引用关系](evidence/references.tsv.gz) | 3478份JS/TS文件的18206条字面量引用；7535可解析、539相对路径未解析，其余外部/别名。不是实际数据消费关系的完整动态证明 |
| [消费缺口候选](evidence/consumer-gaps.tsv.gz) | 2589份文件未找到非测试/文档字面量消费者；含测试、工具和入口，不能称2589个闲置能力，不据此删除 |
| [同字节文件](evidence/byte-duplicates.tsv) | 精确重复文件供核查；历史副本/兼容副本不应自动去重 |
| [生产点观测](evidence/production-observation.json) | 一次只读落盘元数据，未采账户/通知正文；不能证明当前dev已部署或全链运行 |
| [综合分析合同](SYNTHESIS.md) | 四态证据、血缘去重、跨模块上下文、修订和降级的最小消费约定，交C/D/Q/A各自处理 |

大表使用确定性gzip，降低仓库体积；可用 `gzip -dc 路径 | less` 查看。所有生成结果绑定固定Git树，而非当前工作区私有文件；生成器不连接网络、不导入业务、不读取运行目录、不递归解压历史归档。不得向本工具传生产私有目录。

## 本轮发现与价值裁决

1. **已有综合能力，应直接复用。** `decision-research-pipeline.js` 已结合市场、候选风险、四体系与历史验证，且明确保持原排名；`research-daily-conclusion.js:85` 已按原封存事件组织市场、方向、优先、观察、风险、变化、覆盖与拒绝原因。另建综合评分器会重复能力，且可能绕过既有风险与输入冻结。
2. **已有联动不等于运行服务。** `six-linkage-research-runner.js` 已串接扫描→生命周期→信号冻结→期限观察→归档；只有显式输入才能运行，返回 `canNotify=false/canTrade=false`，注释明确实际调度与数据源另证。`intelligence-skills.json` 也写明候选库存/不执行第三方，`autoEnable=false`。两者是“存在但持续运行待证”，不直接定性闲置。
3. **共振需要证据族。** `data-source-lineage.js:71` 已将SDK包装映射上游；`candidate-rationale.js:149` 保留原规则与反证，声明市场/板块同向非因果；`factor-redundancy.js` 仅训练期影子审查。规则数、家族数、来源名称数都不等于独立支持份数。FUS-11复用现有机制，交Q验证边际价值，C保持正式权重。
4. **当前最有价值的是可信度和服务证明。** 2026-12-11 03:03:30.977 UTC（北京时间11:03），只读落盘快照为12-11，涨停池36、板块200、候选0，情绪“未判定”且externalDecisionEligible=false；stocksAt、candidatePool等多个fieldDays为空；recovery仍partial、referenceDay=12-10。当前字段计数不能证明数据完整、零结果合法或15秒恢复。优先研究FUS-19/21/29，避免在不完整盘面上强化判断。主线#994的原始报价修复仍由C负责。
5. **跨时点、跨口径是合理联动的主要阻断。** 资金缺失时FUS-03只能报轮动，FUS-07只能报价格事实；基本面低频披露不能当盘中实时证据；公告必须首次可知以后才用于反应研究；候选确认不能回填早期条件。修订关联必须保留旧输入与旧信号，不能用重算抹去失败样本。
6. **无消费者和重复须分级核查。** 无字面量引用只是一条线索，HTTP路由、SSE、文件读取、动态require、任务入口及脚本命令都可能是真消费者。相同字节可能为合法历史恢复资产。尚未逐个完成动态消费审计，运行消费率、各能力实际价值不报百分比。

## 组合优先级及责任边界

| 优先 | 候选 | 消费者与可验证价值 | 接入约束 |
|---|---|---|---|
| P0研究交接 | FUS-19/21/25/29 数据可信度、异常、降级、完成证明 | 原健康巡检/日报；分别说明实扫、未扫、缺数、合法零与仍可用能力 | C实现业务合同，A反验；不增加采集或调度 |
| P1研究交接 | FUS-11/12/26 独立证据、风险优先、结论一致 | 原解释及工作台；保留冲突，避免重复加成与高分掩盖风险 | C原解释输出；Q审独立性；D只消费原结论 |
| P1研究交接 | FUS-14/15/24/27 跟踪、变化、修订影响、期限 | 原signal/message关联历史；旧信号不复活，错误有据更正 | C统一接入，不另建发送器；A核连续性 |
| P2实证 | FUS-01..10/16..18/22/23/28 | 环境适配、热点阶段、相似、经验、集中风险 | Q离线统计/时间外/成本验证；结果成熟前不调正式策略 |
| 候选合同 | FUS-13/20 | 观察转正式与授权关注风险 | C原生产者签发，D展示；关注不是正式选股 |

FUS是本专项验收子条件索引，归并原DAT/ANA/LNK/LRN/N28/CAND；不是29个强制开发项。处置列“复用/待证/合同”不替代#168的八种工程状态，组合整体仍执行中。消费者列是拟复用/已定位入口，实际调用需原事件回执证明。

## 复用原证据，不重复验收

- 来源登记：`V6_BO/config/data-source-registry-2026.json`、`data-source-catalog.json`，源名及upstreamGroup不是合法实时授权。
- 技能：`V6_BO/config/intelligence-skills.json`、`scripts/skills-manager.js`，不安装或启用候选技能。
- 原接口/卡片/消费者：`docs/validation/fayo-opensource-20261202/capabilities/{matrix,functional-matrix,api-capabilities}.tsv`、`docs/validation/fayo-unified-acceptance-20261202/validation/`；历史行包含合成HTTP/浏览器范围，不升级为当前生产认证。
- 综合分析/冻结/原解释：`docs/validation/fayo-intelligence-quality-20261130/{INTERFACES,README,NATURAL_OBSERVATION}.md`，已有同源、反证、时钟、尝试分母及report-only边界全部继承。
- 十开源53文件及20维对标沿 `docs/design/fayo-terminal-20261210/CONTINUATION.md`，本线不重复抓取/安装/对标，不代量化效果验证。
- 主线#985/#992/#993的通知/研究隔离/五期限工程证据沿原PR；本线没有复跑这些完整旧套件或冒称现场恢复。

## 复现、状态及回退

在仓库根运行：

```sh
python docs/research/fayo-capability-fusion-20261211/inventory.py
python docs/research/fayo-capability-fusion-20261211/verify.py
node --test docs/research/fayo-capability-fusion-20261211/reuse-check.cjs
```

本轮离线生成器是唯一必要的候选实现：只建立证据索引，不参与业务计算。新增验证检查固定树全覆盖、相对/外部引用分类、29合同完整度、缺消费者不冒 unused、全产物重建逐字节一致；Node隔离组合复用原模块验证包装血缘、未知候选与日报权限、空作用域六联动输出。合成夹具不是行情样本或收益/通知证明。准确结果及首次失败见[验证记录](VALIDATION.md)。

未运行全仓原生/浏览器/服务启动，因为未改运行源码/依赖/页面；这些原业务证据不能拿本轮8项检查代签。PR原文档/工作流门禁另取，安全合并须通过最新组合必要门禁；不部署。回退只撤本研究目录与两条交接增量；不删历史、私有数据、业务记录或其他线成果。正式接入由C统一排期并按准确SHA原门禁验收。

未完成：逐内部能力语义审计、动态消费者全覆盖、各组合真实净价值、正式接入、自然成熟、生产真实回执与独立总验收。缺失生产证据不能以静态矩阵补齐，也不能为了本专项人为制造通知/信号。


## 实际收口与维护入口（2026-12-11）

用户本轮已授权本线完成门禁、审查和安全合并。永久维护消费者为根 `npm run research:fusion:verify`：只读校验MANIFEST列出的每份报告、工具、表格、原回执的大小、SHA256及文件集合，无需历史Git对象。原维护缺陷已复现：篡改生产点观察为999候选，旧5项检查仍通过；现入口拒绝同长度事实变更、缺文件、未登记文件及重复/越界条目。Git提交身份仍是清单信任锚，清单hash本身不认证生产真实性。

`npm run research:fusion:rebuild-check` 保留原基线重建检查，需要本地已有 `2c9fdbb07a84915b387294cca44d5bb848c5f73e` 的Git对象；浅克隆/源码压缩包使用前一条离线校验，不为此自动联网。原Node回归入口新增维护测试，保证实际npm消费者被原完整回归执行，无新调度或业务依赖。

CAP-FUSION同范围成果统一归并：只直接保存其332注册身份索引和38个仅测试引用的逐名复核（`evidence/cap-attachment/`），附原准确提交/blob/SHA256。重复盘点器、全资产与28候选矩阵留原Git分支永久保全，不复制、不重建、不重复测试。原61/61等旧证据仍限原范围，本次不冒认证动态消费者。

本线可独立收口的范围为维护缺陷、证据永久保全、既有PR集成；没有正式业务接线权限。跨线已确认待办只沿原owner：C的G17相似案例接线（原similarCases算法→research-interaction-workbench，Q验时点/样本，D展示）；C原FUS-19/21/25/29真实分母/未知/故障合同；C/D原workbenchLayout CAS兼容。审计已认领通知/持久化问题不重复修。历史相似/热点效果等缺成熟样本、来源权利或真实外部条件者保持待证，不循环运行无价值测试。
