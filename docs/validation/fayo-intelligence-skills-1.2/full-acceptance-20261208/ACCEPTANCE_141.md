# 绯曜 FAYO｜原141项完整验收审查报告

验收日期：2026年12月8日（北京时间）；报告封存时间：2026-12-08T01:16:29+08:00。

## 一、验收结论

**原141项已逐项完成审查；全部通过的条件尚未满足。** 历史正式台账为78绿、63黄。本轮按原任务书核验后，76项可继承既有范围和阶段的验收，2项历史绿色需复审，4项已有明确反例，27项完整证据不足，32项原现场或外部条件待核。新增结案0项。

这次只完成原成果验收、原任务书对照、证据对账与报告保存。产品代码、测试、配置和生产均未改动；此前尚未完成的9份源文件改动已独立保全，未计入本基线或验收成果。后续补缺须使用本报告的原编号，不增加专项、分母或付费能力。

本报告作为既有 LINKAGE_1_4_MATRIX.md 的证据附件，区分历史登记与本轮复审结论。A12/A47 的历史绿色原文保留，当前不能继续无条件视为通过；未以新报告静默改写主线登记。

| 本轮分类 | 项数 | 含义 |
|---|---:|---|
| 继承原范围验收 | 76 | 只继承原参考、处置或工程范围；不代表生产现场已通过。 |
| 历史绿色需复审 | 2 | A12、A47；保留历史，暂停无条件继承。 |
| 已证实验收失败 | 4 | A21、A36、L18、L23；原受控反例与失败日志可追溯。 |
| 完整证据不足 | 27 | 已有能力或部分接线，但原完整映射/消费/验证证据不足。 |
| 原现场或外部条件待核 | 32 | 保留原自然日、合法供数、授权、真实接收或生产恢复等条件。 |
| 合计 | 141 | 逐项审查完成；无新增绿色。 |

## 二、准确基线与实际验证

- 本次固定验收基线：`826e3aaf58915040982df5762f65d0d2b45b61f1`；完整Git树：`8d9e136f6344e6e151bc63d21de60033f20bc546`。封存时并行原41工作线已合入#837，dev为`67939da5313f03c91a70044294d6a92fc459a33a`。原141注册、正式矩阵及本报告逐项checkedPaths均未变化；完整413文件差异见MAINLINE_AT_SEAL.json。本报告不将826的整仓CI当作新dev的整仓CI。
- #835已正常合并。最终实际测试合并提交 `dae4a115ae970cb0baa473309d4e1a03bad01a0b` 与本基线完整树相同，非仅版本字符串相同。
- [最终原完整CI](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/47857730071)：14,864/14,864；失败、取消、跳过和TODO均0，12个原作业成功。
- [最终原浏览器](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/47857730090)：69个唯一登记命令逐项实际退出0，原三步成功；完整artifact字节、摘要和17个检查身份已复核。使用受控数据与真实Chromium页面，不认证实体手机或生产行情。
- 本轮没有重跑上述整套测试。另实际运行既有只读技能验证及治理盘点：51项候选、36组既有参考/工作流文件匹配，50项治理登记路径齐备。清单可读不等于全部功能或现场验收通过。
- 生产只读回执时间为北京时间2026年12月8日00:40左右：双端HTTP 200、版本20261205aa；实际server.js为2003061字节、SHA256 948679a99520413a47aaa789603d6016625e5d8e437a0f8c09dece771bcabf73。验收基线对应2010215字节、SHA256 b1d3e32e9289656c9b20d21823f227738bd19bb5ff999d9a4cbcbccfd17431da。不能据相同版本号认定本基线已部署。
- 行情恢复仍为partial；16个API读取均HTTP 200，其中14个业务入口返回锁页，2个为公开心跳/锁状态。未取得受保护业务正文，不据此认证全部卡片、账户或通知正常。

## 三、明确失败与需复审项

| 原ID | 验收发现 | 精确限制与后续 |
|---|---|---|
| A21 财务排雷 | 类型化财务披露最新记录标记 withdrawn:true，仍被认作observed并输出标准无保留意见。 | 原函数反例；子记录只检查retracted。保留失败，后续定向修复。 |
| A12 基本面研究 | 原签收范围含财务风险反证和未知状态；原实际reader→演进报告→页面读取链消费同一撤回缺口。 | 历史绿需复审；未声称完整HTTP/DOM或生产事故已动态复现。 |
| A36 当日复盘 | 原人工日志有买100、卖40、余60股和已实现3500分，原dailyReview无冻结信号时仍返回空rows。 | 原持仓/操作复盘缺口；已存在的五期限选股复盘仍保留。 |
| L18 财务排雷→选股 | 同份原财务输入识别4类风险，但完整候选卡financialHealth=null、基本面100、会商支持4/4。 | 原归档→校验reader→候选核心链；合成受控输入，不冒称生产或全HTTP验收。 |
| L23 股票池→观察 | 原refreshStrategyCards无推送发布产生1行股票池，原HTTP观察队列仍0→0。 | 原失败TAP为1 fail、0 skip；只证明该发布出口，不能替代全部出口覆盖。 |
| A47 热点工作流 | 原任务含盘中热点扫描和题材催化；当前登记回执覆盖行情热点/rotationTrail，缺原催化消费者接入证明。 | 历史绿需复审；L14已有催化机制，先查复用接线，不把缺证直接判为缺代码。 |

L31只定位到日报paperReturn仍为entry-only/unknown且未消费原完整结算证据；其原结算importer及账务绑定已经存在。该项为源码/完整消费证据缺口，本轮没有动态失败运行，未归入四项失败。

## 四、原16组141格

🟢表示继承原范围验收；🟠表示历史绿色复审；❌表示已有原反例；🟡表示缺证或原外部条件待核。每个原ID仅一格。

| 原分组 | 原ID逐项状态 | 历史绿 | 本轮继承 | 复审 | 失败 | 缺证 | 外部待核 | 合计 |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| 组A01 · 金融量化开源项目 | 🟢 A01　🟢 A02　🟢 A03　🟢 A04　🟢 A05　🟢 A06　🟢 A07　🟢 A08　🟢 A09　🟢 A10　🟢 A11　🟠 A12　🟢 A13　🟢 A14　🟡 A15　🟢 A16 | 15 | 14 | 1 | 0 | 1 | 0 | 16 |
| 组A02 · 专项金融技能 | 🟡 A17　🟢 A18　🟡 A19　🟡 A20　❌ A21　🟢 A22 | 2 | 2 | 0 | 1 | 1 | 2 | 6 |
| 组A03 · 扩展金融能力 | 🟡 A23　🟢 A24　🟢 A25　🟢 A26　🟡 A27　🟡 A28　🟢 A29　🟢 A30　🟢 A31　🟢 A32 | 7 | 7 | 0 | 0 | 1 | 2 | 10 |
| 组A04 · FAYO Design | 🟢 A33 | 1 | 1 | 0 | 0 | 0 | 0 | 1 |
| 组A05 · 金融工作流及安全 | 🟢 A34　🟢 A35　❌ A36　🟢 A37　🟢 A38　🟡 A39　🟡 A40　🟢 A41　🟢 A42　🟡 A43 | 6 | 6 | 0 | 1 | 1 | 2 | 10 |
| 组A06 · 交易日及数据技能 | 🟡 A44　🟡 A45　🟢 A46　🟠 A47　🟢 A48 | 3 | 2 | 1 | 0 | 0 | 2 | 5 |
| 组A07 · 高级量化研究 | 🟢 A49　🟢 A50　🟢 A51 | 3 | 3 | 0 | 0 | 0 | 0 | 3 |
| 组B01 · 数据真实性及一致性 | 🟡 B01　🟡 B02　🟡 B03　🟡 B04　🟡 B05　🟡 B06　🟡 B07　🟡 B08　🟡 B09　🟡 B10 | 0 | 0 | 0 | 0 | 3 | 7 | 10 |
| 组B02 · 技能与策略治理 | 🟡 B11　🟡 B12　🟢 B13　🟢 B14　🟢 B15　🟢 B16　🟡 B17　🟢 B18　🟢 B19　🟢 B20 | 7 | 7 | 0 | 0 | 2 | 1 | 10 |
| 组B03 · 自主学习与复盘 | 🟡 B21　🟢 B22　🟡 B23　🟢 B24　🟢 B25　🟢 B26　🟢 B27　🟡 B28　🟢 B29　🟡 B30 | 6 | 6 | 0 | 0 | 1 | 3 | 10 |
| 组B04 · 性能与轻量化 | 🟢 B31　🟡 B32　🟡 B33　🟢 B34　🟢 B35　🟢 B36　🟢 B37　🟢 B38　🟢 B39　🟡 B40 | 7 | 7 | 0 | 0 | 1 | 2 | 10 |
| 组B05 · 安全运维及发布 | 🟢 B41　🟢 B42　🟡 B43　🟡 B44　🟢 B45　🟡 B46　🟡 B47　🟢 B48　🟡 B49　🟡 B50 | 4 | 4 | 0 | 0 | 1 | 5 | 10 |
| 组C01 · 行情与市场联动 | 🟡 L01　🟡 L02　🟡 L03　🟡 L04　🟢 L05　🟢 L06　🟡 L07　🟢 L08　🟡 L09　🟢 L10 | 4 | 4 | 0 | 0 | 4 | 2 | 10 |
| 组C02 · 资金新闻财务联动 | 🟡 L11　🟡 L12　🟡 L13　🟢 L14　🟢 L15　🟡 L16　🟢 L17　❌ L18　🟡 L19　🟢 L20 | 4 | 4 | 0 | 1 | 4 | 1 | 10 |
| 组C03 · 策略选股模拟盘联动 | 🟢 L21　🟢 L22　❌ L23　🟡 L24　🟢 L25　🟡 L26　🟡 L27　🟡 L28　🟢 L29　🟡 L30 | 4 | 4 | 0 | 1 | 3 | 2 | 10 |
| 组C04 · 复盘学习系统联动 | 🟡 L31　🟢 L32　🟢 L33　🟢 L34　🟢 L35　🟡 L36　🟡 L37　🟢 L38　🟡 L39　🟡 L40 | 5 | 5 | 0 | 0 | 4 | 1 | 10 |
| 合计 | 原141个ID唯一、齐全 | 78 | 76 | 2 | 4 | 27 | 32 | 141 |

## 五、全仓盘点与已有成果

准确Git树共8653个文件/对象条目，合计205480301字节；完整路径、blob、尺寸及确定性分类见SOURCE_TREE.csv.gz。文件数不等于功能数，路径分类不等于实际运行可达。

| 文件类别 | 数量 |
|---|---:|
| CI及仓库协作 | 15 |
| 业务源码及运行入口 | 1330 |
| 其他数据或资源 | 17 |
| 前端源码及静态资源 | 239 |
| 历史归档或备份 | 27 |
| 工具与运维脚本 | 303 |
| 文档及说明 | 2237 |
| 构建或生成产物 | 16 |
| 测试与夹具 | 1674 |
| 配置或结构化记录 | 116 |
| 验收证据与记录 | 2679 |

已实现的原共享行情合同、请求治理、财务报告读取、知识版本/撤回、原策略信号冻结、五期限复盘、原失败案例与双端投影均按具体原编号引用；未因旧文案重复开发。B15的事务化停用恢复、B25的知识实际消费者已有#832证据，原注册摘要中的“待实现/待验证”已在本报告标明为陈旧描述。A19现有财务/估值、A40现有本地PDF链及A23已修复的传输机制同样保留，供应商失败或供数缺失不等于未写模块。

验收阶段单列：源码/工程和已合并状态可依据准确Git对象与原回执判断；本基线已部署、真实接收、全生产现场和全部自然交易日结果均没有被整体认证。A18/A51仅原允许的安全停用处置；A33仅原允许的仓库设计技能备用；A50仅原资源索引，不将这些计作外部软件已安装或数据已启用。

## 六、141项完整长表

下列每项保留原目标、登记与复审差异、已有证据、缺口和下一动作。完整原测试标题、通过编号、逐文件SHA256及blob在同目录A/B/L_REVIEW.json.gz；原始CI完整日志和artifact同时封存。

### 组A01 · 金融量化开源项目

#### A01 · OpenBB

**本轮判定：继承原范围验收；原登记：绿。**

原目标：统一金融数据接口、标准化和供应商管理；借鉴适配架构。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/data-source-lineage.js; V6_BO/src/core/market-request-governor.js; V6_BO/src/core/market-data-center.js

原测试：V6_BO/tests/data-source-lineage.test.js; V6_BO/tests/market-request-governor.test.js; V6_BO/tests/fayo-d-history-archive-combination.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/CONTINUATION_833_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A02 · daily_stock_analysis

**本轮判定：继承原范围验收；原登记：绿。**

原目标：多源行情、每日分析、自动推送；复用故障切换和报告机制。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/market-failover.js; V6_BO/src/core/market-data-center.js; V6_BO/src/core/close-review-evidence.js

原测试：V6_BO/tests/fayo-d-history-archive-combination.test.js; V6_BO/tests/close-review-evidence.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A03 · ai-hedge-fund

**本轮判定：继承原范围验收；原登记：绿。**

原目标：多智能体、组合研究、风险控制；只作研究。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/decision-center.js; V6_BO/src/core/decision-evidence.js; V6_BO/src/core/portfolio-adverse-path-evidence.js

原测试：V6_BO/tests/decision-evidence.test.js; V6_BO/tests/c-adverse-path-odds.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/INTEGRATED_833_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A04 · Qlib

**本轮判定：继承原范围验收；原登记：绿。**

原目标：多因子研究、机器学习、因子有效性、样本外验证；隔离计算。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/factor-research-agent.js; V6_BO/src/core/factor-marginal-contribution.js; V6_BO/src/server/worker-admission-budget.js; V6_BO/src/server/public-factor-job.js

原测试：V6_BO/tests/factor-research-agent.test.js; V6_BO/tests/factor-marginal-contribution.test.js; V6_BO/tests/worker-budget-jobs.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/CONTINUATION_833_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A05 · vnpy

**本轮判定：继承原范围验收；原登记：绿。**

原目标：国内量化研究、订单状态、仿真与对账；不接真实下单。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/paper-replay.js; V6_BO/src/core/paper-account-reconciliation.js

原测试：V6_BO/tests/paper-replay.test.js; V6_BO/tests/paper-account-reconciliation.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/A22-A26-A34-A41-822-acceptance-receipt.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A06 · FinceptTerminal

**本轮判定：继承原范围验收；原登记：绿。**

原目标：专业金融终端、研究工作台及数据可视化；借鉴设计。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/public/nova/product-workspaces.mjs; V6_BO/public/nova/research.js; V6_BO/public/nova/ui.js

原测试：V6_BO/tests/fayo-ux-acceptance-group1.test.mjs; V6_BO/tests/fayo-research-observation-render.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/INTEGRATED_833_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A07 · backtrader

**本轮判定：继承原范围验收；原登记：绿。**

原目标：历史回测、策略验证；优先复用已有回测。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/strategy/position-ledger-backtest.js; V6_BO/src/core/paper-replay.js

原测试：V6_BO/tests/position-ledger-backtest.test.js; V6_BO/tests/paper-replay.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A08 · Lean

**本轮判定：继承原范围验收；原登记：绿。**

原目标：事件驱动回测、交易仿真、交易规则；选择性借鉴。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/paper-replay.js; V6_BO/src/core/paper-account-reconciliation.js; V6_BO/src/strategy/position-ledger-backtest.js

原测试：V6_BO/tests/position-ledger-backtest.test.js; V6_BO/tests/paper-replay.test.js; V6_BO/tests/paper-account-reconciliation.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/A22-A26-A34-A41-822-acceptance-receipt.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A09 · Vibe-Trading

**本轮判定：继承原范围验收；原登记：绿。**

原目标：金融技能体系、行情路由、因子与研究工具；按需筛选。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/scripts/skills-manager.js; V6_BO/scripts/factor-research-agent.js; V6_BO/src/core/data-source-lineage.js

原测试：V6_BO/tests/skills-manager.test.js; V6_BO/tests/factor-research-agent.test.js; V6_BO/tests/intelligence-batch19-final-governance-boundaries.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/CONTINUATION_833_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A10 · FinGPT

**本轮判定：继承原范围验收；原登记：绿。**

原目标：金融语义理解、新闻情绪研究；按需调用，不常驻大模型。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/strategy/issuer-event-linkage.js; V6_BO/src/core/deep-research-evidence.js; V6_BO/src/core/investment-assistant-center.js; V6_BO/src/core/fayo-news-attention.js

原测试：V6_BO/tests/deep-research-evidence.test.js; V6_BO/tests/investment-assistant-center.test.js; V6_BO/tests/fayo-news-attention.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/CONTINUATION_833_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A11 · nofx

**本轮判定：继承原范围验收；原登记：绿。**

原目标：风控、异常停用与紧急停止机制；禁止接真实自动交易。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/account-safety-state.js; V6_BO/src/core/paper-application-service.js; V6_BO/src/core/paper-plan-entry-check.js; V6_BO/src/core/paper-order-state-machine.js; V6_BO/src/server/optional-research-control.js; V6_BO/src/server/worker-admission-budget.js; V6_BO/src/server/user-config-store.js

原测试：V6_BO/tests/fayo-a11-defense-capacity.test.js; V6_BO/tests/fayo-a11-defense-http.test.js; V6_BO/tests/optional-research-control.test.js; V6_BO/tests/worker-admission-native.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A12 · ai-berkshire

**本轮判定：历史绿色需复审；原登记：绿。**

原目标：企业基本面、价值研究、估值。

已有成果与判定依据：已证实原签收范围和实际读路径关联，非仅共享文件推测。A12 明文签收现金流/盈利质量与风险反证、无法核实时的未知状态，并登记 evolution-market-evidence.js 与 typed disclosures 的父快照安全原测试。原档案保留披露子对象，原财务 reader 只对父 data/datasets 使用 real 校验并原样返回 data；实际 evolution HTTP/worker 读路径将该 disclosures 交给已复现问题的 financialDisclosures，再由原财务披露风险表显示 status/auditLabel。原 real 合同明确拒绝 withdrawn，但该子记录校验只拒绝 retracted，故已知撤回不能继续被当作已观察审计意见。已有函数反例与静态实际消费者路径足以要求复审；本轮未新跑 HTTP/DOM，不声称已观察到生产事故。

当前剩余：原已签收风险反证/无法核实未知范围存在具体 typed 披露撤回反例：withdrawn:true 子记录仍显示 observed/标准无保留意见。正式绿历史保留，本轮须复审该原消费者边界；不能凭既有标题通过无条件继承。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/public-stock-financials.js; V6_BO/src/core/decision-evidence.js; V6_BO/src/core/evolution-market-evidence.js; V6_BO/src/core/research-evidence-bundle.js

原测试：V6_BO/tests/decision-evidence.test.js; V6_BO/tests/evolution-market-safety.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_COUNTEREXAMPLES.json

下一动作：原绿色纳入复审清单；先定位现有消费者和证据，确认原条款缺口后再决定最小补证或修复。

#### A13 · TradingAgents

**本轮判定：继承原范围验收；原登记：绿。**

原目标：多空辩论、多角色联合研究、风险审核。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/decision-center.js; V6_BO/src/core/decision-evidence.js; V6_BO/public/nova/research-review.mjs

原测试：V6_BO/tests/decision-evidence.test.js; V6_BO/tests/fayo-research-review.test.mjs

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/INTEGRATED_833_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A14 · FinRobot

**本轮判定：继承原范围验收；原登记：绿。**

原目标：自动研报、财报分析、证据管理。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/stock-observation-research.js; V6_BO/src/core/public-stock-financials.js; V6_BO/src/core/research-evidence-bundle.js; V6_BO/public/nova/research.js; V6_BO/src/research/automatic-research.js; V6_BO/src/core/research-workspace-decision.js; V6_BO/src/core/deep-research-workspace.js; V6_BO/src/core/decision-evidence.js

原测试：V6_BO/tests/stock-observation-research.test.js; V6_BO/tests/stock-research-closed-loop.test.js; V6_BO/tests/fayo-research-observation-render.test.js; V6_BO/tests/automatic-research-and-close.test.js; V6_BO/tests/decision-evidence.test.js; V6_BO/tests/deep-research-http.test.js; V6_BO/tests/intelligent-linkage-automatic-history-evidence.test.js; V6_BO/tests/intelligent-linkage-learning-knowledge.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/INTEGRATED_833_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A15 · go-stock

**本轮判定：完整证据不足；原登记：黄。**

原目标：A股行情、资金流向、热点、智能盯盘、交互体验。

已有成果与判定依据：现有市场页面、A06 终端设计及 A38 盯盘已有后续合并成果和原浏览器证据；缺的是原 A15 条件与这些成果的完整绑定及历史所列现场事实，不应直接判为需要重做界面。

当前剩余：原 A15 完整链路条件对应的独立回执未齐；历史原条件仍列真实供数、盯盘及双端体验待验。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/public/nova/decision-view.mjs; V6_BO/public/nova/shortline/market.mjs; V6_BO/src/core/fast-stock-watch.js; V6_BO/scripts/fayo-capability-market-browser-check.js

原测试：见本项既有范围回执；未据缺少测试路径新建占位测试。

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### A16 · MarS

**本轮判定：继承原范围验收；原登记：绿。**

原目标：市场模拟、压力测试；仅作为离线研究候选。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/portfolio-adverse-path-evidence.js; V6_BO/src/core/market-shock-learning-gate.js

原测试：V6_BO/tests/c-adverse-path-odds.test.js; V6_BO/tests/market-shock-learning-gate.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

### 组A02 · 专项金融技能

#### A17 · AKShare

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：行情、历史K线、财务、基金与宏观数据；优先复用既有依赖，核验上游。

已有成果与判定依据：五条 AKShare 路线已存在，软件 MIT 许可不替代各数据源条件。不得把同东财/新浪/腾讯的包装重复计作独立来源；本轮没有新安装或真实采集。

当前剩余：原五条已登记行情路线之外的真实目标覆盖、逐来源使用权及兼容性没有完整核验。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/config/data-source-catalog.json; V6_BO/src/core/data-source-lineage.js

原测试：V6_BO/tests/skills-manager.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### A18 · tushare-data

**本轮判定：继承原范围验收；原登记：绿。**

原目标：专业行情、财务、资金流与历史数据；默认不接入。仅核实真正免费、无付费积分或扣费风险且已获授权的具体接口；收费、充值、购买积分的部分永久排除于本方案。

已有成果与判定依据：已按原允许方式完成安全停用；不等于 Tushare 数据供给接通。

当前剩余：原登记范围没有新增未结验收条件；停用/本地备用边界保留。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/config/data-source-catalog.json; V6_BO/src/core/skill-zero-cost-gate.js

原测试：V6_BO/tests/fayo-original-a18-paid-route-exclusion.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A19 · china-stock-analysis

**本轮判定：完整证据不足；原登记：黄。**

原目标：财务筛选、行业比较、估值与盈利质量。

已有成果与判定依据：当前原 financialHealth 已有 16 指标、现金质量、三项估值和同期同行业对照；A19 自身登记仍仅五条财务/现金原生标题。A12/L17 的后续原生及 HTTP/worker/双端证据可复用，但不能只凭模块存在或全量 CI 把原适用比较/估值范围及供数条件判通过。

当前剩余：原财务筛选、行业比较、估值与盈利质量的完整证据绑定及实际授权财报供给仍待验；原定义没有要求对所有行业穷尽覆盖。历史登记的“行业全覆盖”用语只作原记录保留，不追加为新验收门槛。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/evolution-market-evidence.js; V6_BO/scripts/fayo-l17-financial-browser-check.cjs; V6_BO/src/core/decision-evidence.js; V6_BO/src/core/decision-center.js

原测试：V6_BO/tests/financial-disclosure-review.test.js; V6_BO/tests/fayo-l17-financial-linkage.test.js; V6_BO/tests/decision-evidence.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/INTEGRATED_833_ACCEPTANCE_RECEIPT.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### A20 · astock-data-source

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：个股查价、行情调度、备用源及缓存。

已有成果与判定依据：统一身份、缓存、限流、降级和原始档案机制已存在；与 A39/A44 共享三条原路线，不能增加重复来源。没有证据说明需另造采集架构。

当前剩余：既有路线的完整真实供数、同截点同口径核验、恢复及逐来源权利证据未齐。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/config/data-source-catalog.json; V6_BO/src/core/data-source-lineage.js; V6_BO/src/core/market-data-center.js

原测试：见本项既有范围回执；未据缺少测试路径新建占位测试。

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### A21 · minesweeper

**本轮判定：已证实验收失败；原登记：黄。**

原目标：财报体检、附注、审计意见与财务风险排查；不依赖付费Tushare权限，优先采用合法免费公开财报及本地规则实现。

已有成果与判定依据：基线原 buildFinancialHealthEvidence 在同一披露最新版本 withdrawn:true 时，返回 audit.status=observed、revisionId=withdrawn 和标准无保留意见。原实现只对 retracted 标志拒绝，不能把此输入解释成正常风险证据；这是具体原范围反例，既有 PDF/财表/现金等功能仍保留。

当前剩余：已复现明确撤回的类型化审计披露仍按 observed/标准无保留意见消费；原完整附注/审计结论及真实授权财报覆盖仍未全验。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/evolution-market-evidence.js; V6_BO/src/core/fayo-e3-financial-table.js; V6_BO/src/core/fayo-e3-pdf-pages.js

原测试：V6_BO/tests/financial-disclosure-review.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_COUNTEREXAMPLES.json

下一动作：保留原反例和失败日志；验收交付后处理已证实的原缺口，并按实际影响复验。

#### A22 · alphaear-news

**本轮判定：继承原范围验收；原登记：绿。**

原目标：新闻快讯、公告聚合、事件催化分析。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/index-news-association.js; V6_BO/src/strategy/issuer-event-linkage.js; V6_BO/src/core/news-evidence-journal.js

原测试：V6_BO/tests/index-news-association.test.js; V6_BO/tests/issuer-event-linkage.test.js; V6_BO/tests/news-evidence-journal.test.js; V6_BO/tests/news-current-projection.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/A22-A26-A34-A41-822-acceptance-receipt.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

### 组A03 · 扩展金融能力

#### A23 · BaoStock

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：历史行情补充；复用现有采集任务。

已有成果与判定依据：SDK 0.9.4 的 EOF 运输问题已有修复、正常协议字节一致证据和六入口复用。原一次有界真实尝试进程 exitCode=0 仅代表返回，businessStatus=source-failed、rows/calendarRows=null，不能算数据验收，也不等于 SDK 尚未实现。

当前剩余：现有一次真实来源调用明确 source-failed，没有可用行情或日历行；真实供数条件未满足。

源码与合同：V6_BO/config/intelligence-skills.json

原测试：见本项既有范围回执；未据缺少测试路径新建占位测试。

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/A23-live-attempt-receipt.json; docs/validation/fayo-intelligence-skills-1.2/A23-sdk-eof-proof.json; docs/validation/fayo-intelligence-skills-1.2/A23-sdk-success-proof.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### A24 · astock-cache

**本轮判定：继承原范围验收；原登记：绿。**

原目标：缓存与请求去重。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/market-request-governor.js; V6_BO/src/core/market-data-center.js; V6_BO/src/core/close-review-evidence.js

原测试：V6_BO/tests/close-review-evidence.test.js; V6_BO/tests/fayo-d-history-archive-combination.test.js; V6_BO/tests/market-request-governor.test.js; V6_BO/tests/batch-quote-publication.test.js; V6_BO/tests/em-request-budget.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/A24-A30-A35-A42-batch-acceptance-receipt.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A25 · astock-utils

**本轮判定：继承原范围验收；原登记：绿。**

原目标：证券代码、交易日、数据单位标准化。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/strategy/kline-bar-validation.js; V6_BO/src/strategy/feed-quality.js; V6_BO/src/strategy/historical-indicators.js; V6_BO/src/strategy/public-factor-features.js; V6_BO/src/core/trading-calendar.js; V6_BO/src/core/a-share-calendar.js; V6_BO/src/strategy/signal-outcome-journal.js; V6_BO/src/core/close-review-evidence.js; V6_BO/src/core/decision-evidence.js

原测试：V6_BO/tests/intelligent-linkage-signal-identity-closeout.test.js; V6_BO/tests/close-review-evidence.test.js; V6_BO/tests/decision-evidence.test.js; V6_BO/tests/a-share-session-coverage.test.js; V6_BO/tests/fayo-d-fund-calendar-combined.test.js; V6_BO/tests/baostock-historical-normalizer.test.js; V6_BO/tests/public-quote-real-sample-20261110.test.js; V6_BO/tests/fayo-d-daily-history-integrity.test.js; V6_BO/tests/public-stock-history.test.js; V6_BO/tests/market-feed-input-integrity.test.js; V6_BO/tests/public-factor-features.test.js; V6_BO/tests/feed-scan-backtest.test.js; V6_BO/tests/close-review-history.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A26 · trade-journal

**本轮判定：继承原范围验收；原登记：绿。**

原目标：选股、交易日志、结果追踪与复盘。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/daily-pick-review.js; V6_BO/src/core/paper-account-reconciliation.js; V6_BO/src/core/six-linkage-research-runner.js; V6_BO/src/strategy/signal-outcome-journal.js; V6_BO/src/core/paper-shadow-reconciliation.js; V6_BO/src/core/pick-execution-evidence.js

原测试：V6_BO/tests/daily-pick-review.test.js; V6_BO/tests/paper-account-reconciliation.test.js; V6_BO/tests/six-linkage-persistence.test.js; V6_BO/tests/phase4-paper-reconciliation-identity-integrity.test.js; V6_BO/tests/paper-shadow-reconciliation.test.js; V6_BO/tests/phase4-shadow-audit-chain-integrity.test.js; V6_BO/tests/pick-execution-evidence-consistency.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A27 · watchlist-monitor

**本轮判定：完整证据不足；原登记：黄。**

原目标：自选股监控。

已有成果与判定依据：原 fast-stock-watch、monitor-capacity 和 tick 已复用持仓优先与私密自选余量，A38 还已有条件接近/成立/撤回和重启证据。L23 股票池自动送观察的另一缺口不能替代对整个 A27 的判定，现有监控不能统称未实现。

当前剩余：完整原 A27 条件到消费者的独立证据尚缺，历史原条件保留生产自然交易日及完整触发待验。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/fast-stock-watch.js; V6_BO/src/core/monitor-capacity.js; V6_BO/src/core/stock-observation-monitor.js

原测试：V6_BO/tests/monitor-capacity.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### A28 · alphaear-stock

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：多市场行情补充。

已有成果与判定依据：已固定公开提交与技能/脚本 blob；现有四条路线中 AKShare 东财和东财同上游，Yahoo 两路线也同上游。上游脚本含数据库写入/自动更新/代理环境修改，本轮未运行，不以根软件许可证明市场数据授权。

当前剩余：原多市场数据权利、时区/币种/延迟及实际目标覆盖未齐。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/config/data-source-catalog.json

原测试：V6_BO/tests/skills-manager.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### A29 · alphaear-sentiment

**本轮判定：继承原范围验收；原登记：绿。**

原目标：新闻情绪研究。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/news-sentiment.js; V6_BO/src/core/news-evidence-journal.js; V6_BO/src/core/fayo-news-attention.js; V6_BO/src/core/research-interaction-workbench.js; V6_BO/public/nova/evidence-workbench.mjs

原测试：V6_BO/tests/fayo-news-rule-workflow.test.js; V6_BO/tests/fayo-evidence-continuation-client.test.mjs

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/CONTINUATION_833_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A30 · alphaear-signal-tracker

**本轮判定：继承原范围验收；原登记：绿。**

原目标：信号持续跟踪。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/strategy/signal-outcome-journal.js; V6_BO/src/core/six-linkage-research-runner.js; V6_BO/scripts/run-six-linkages.js; V6_BO/src/core/daily-pick-review.js; V6_BO/src/server/daily-pick-runtime.js; V6_BO/src/core/pick-review-horizons.js; V6_BO/src/server/research-workspace-job.js

原测试：V6_BO/tests/intelligent-linkage-signal-identity-closeout.test.js; V6_BO/tests/six-linkage-persistence.test.js; V6_BO/tests/daily-pick-review.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/A24-A30-A35-A42-batch-acceptance-receipt.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A31 · alphaear-logic-visualizer

**本轮判定：继承原范围验收；原登记：绿。**

原目标：题材逻辑与事件传导。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/deep-research-evidence.js; V6_BO/src/core/event-path-review.js; V6_BO/src/core/deep-research-workspace.js; V6_BO/src/server/deep-research-http.js; V6_BO/src/server/research-workspace-job.js; V6_BO/public/nova/deep-research.js; V6_BO/scripts/fayo-deep-research-browser-check.js

原测试：V6_BO/tests/deep-research-evidence.test.js; V6_BO/tests/deep-research-evidence-integrity.test.js; V6_BO/tests/deep-research-workspace.test.js; V6_BO/tests/deep-research-http.test.js; V6_BO/tests/research-relationship-logic.test.mjs

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/NEXT_TEN_20261207_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A32 · alphaear-reporter

**本轮判定：继承原范围验收；原登记：绿。**

原目标：自动投研报告。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/research-workspace.js; V6_BO/src/core/research-workspace-store.js; V6_BO/src/core/research-workspace-decision.js; V6_BO/src/core/screening-research-context.js; V6_BO/src/strategy/research-context-evidence.js; V6_BO/src/core/research-daily-conclusion.js; V6_BO/src/core/research-daily-notice.js; V6_BO/src/server/research-workspace-job.js; V6_BO/public/nova/research-records.js; V6_BO/scripts/fayo-research-discipline-browser-check.js

原测试：V6_BO/tests/research-daily-conclusion.test.js; V6_BO/tests/research-daily-notice.test.js; V6_BO/tests/research-daily-priority-boundaries.test.js; V6_BO/tests/research-workspace.test.js; V6_BO/tests/research-workspace-http.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/WORKFLOW_SIX_828_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

### 组A04 · FAYO Design

#### A33 · FAYO Design Skill

**本轮判定：继承原范围验收；原登记：绿。**

原目标：参考 Apple HIG、Apple Design Skill、专业交互动效与金融界面规范，改善绯曜双端体验。

已有成果与判定依据：已交付本地设计技能与真实开发入口；不声称私有插件已连接。

当前剩余：原登记范围没有新增未结验收条件；停用/本地备用边界保留。

源码与合同：V6_BO/config/intelligence-skills.json

原测试：V6_BO/tests/fayo-a33-design-skill.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

### 组A05 · 金融工作流及安全

#### A34 · Policy-Monitor

**本轮判定：继承原范围验收；原登记：绿。**

原目标：监管政策、行业新闻与影响追踪；并入资讯与事件中心，使用合法公开来源。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/fayo-policy-macro-study.js; V6_BO/src/core/deep-research-evidence.js; V6_BO/src/core/capital-policy-readout.js

原测试：V6_BO/tests/fayo-policy-macro-study.test.js; V6_BO/tests/intelligent-skills-local-workflows.test.js; V6_BO/tests/capital-policy-workspaces.test.js; V6_BO/tests/deep-research-http.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/A22-A26-A34-A41-822-acceptance-receipt.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A35 · Stock-Analyst

**本轮判定：继承原范围验收；原登记：绿。**

原目标：技术面、基本面、资金面综合分析；复用现有分析智能体及结构化规则。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/decision-center.js; V6_BO/src/core/decision-evidence.js; V6_BO/public/nova/research-review.mjs; V6_BO/src/core/intelligence-visuals.js

原测试：V6_BO/tests/decision-evidence.test.js; V6_BO/tests/fayo-research-review.test.mjs

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/INTEGRATED_833_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/A24-A30-A35-A42-batch-acceptance-receipt.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A36 · Daily-Trade-Review

**本轮判定：已证实验收失败；原登记：黄。**

原目标：当日行情、持仓、操作得失及选股结果复盘；并入现有复盘模块，区分真实持仓与模拟账务。

已有成果与判定依据：既有五期限窗口、失败/缺失分母、版本、案例和策略重核已通过。固化反例中原账务存在 600099、剩余 60 股、两次成交和已实现盈亏 3500 分，原 review 却为 no-freeze/rows=[]；该原持仓操作覆盖缺口不需另加自然日等待门槛。

当前剩余：原 dailyReview 只从 daily-pick-freeze 的 selected/controls 建行，未入选但有真实原账务持仓与当日操作的证券不进入完整复盘。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/daily-pick-review.js; V6_BO/src/core/manual-decision-loop.js; V6_BO/src/core/confirmed-position-projection.js; V6_BO/public/nova/daily-pick-review.mjs; V6_BO/src/core/pick-review-horizons.js

原测试：V6_BO/tests/daily-pick-review.test.js; V6_BO/tests/intelligent-linkage-daily-window-closeout.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_COUNTEREXAMPLES.json

下一动作：保留原反例和失败日志；验收交付后处理已证实的原缺口，并按实际影响复验。

#### A37 · Quant-KB

**本轮判定：继承原范围验收；原登记：绿。**

原目标：本地量化知识库；积累策略原理、指标定义、证据、失效案例与研究结论，不依赖付费向量数据库或模型API。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/research-knowledge-index.js; V6_BO/src/core/research-workspace.js; V6_BO/src/core/research-workspace-store.js; V6_BO/src/core/research-workspace-decision.js; V6_BO/src/core/research-storage-review.js; V6_BO/src/core/research-problem-intake.js; V6_BO/src/core/model-forward-evaluation.js; V6_BO/src/server/research-workspace-job.js; V6_BO/public/nova/research-records.js; V6_BO/scripts/fayo-research-knowledge-browser-check.js

原测试：V6_BO/tests/research-knowledge-index.test.js; V6_BO/tests/research-workspace-http.test.js; V6_BO/tests/fayo-r-research-problem-intake.test.js; V6_BO/tests/research-problem-http-authority.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/NEXT_TEN_20261207_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A38 · Stock-Watcher

**本轮判定：继承原范围验收；原登记：绿。**

原目标：自选股异动、涨跌、突破与风险提醒；与watchlist-monitor去重，复用现有提醒渠道。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/fast-stock-watch.js; V6_BO/src/core/watch-condition-alert.js; V6_BO/src/core/quote-observation-view.js; V6_BO/src/core/production-signal-journal.js; V6_BO/src/server/opportunity-radar.js; V6_BO/src/server/assistant-intraday-producer.js; V6_BO/src/core/investment-assistant-preferences.js

原测试：V6_BO/tests/fast-stock-watch-identity.test.js; V6_BO/tests/opportunity-radar.test.js; V6_BO/tests/assistant-intraday-producer.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/WORKFLOW_SIX_828_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A39 · A-Shares-Data

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：A股行情、历史K线、基本面、财务及资金数据；纳入统一数据源注册表，不重复建设行情层。

已有成果与判定依据：东财、腾讯、新浪路线已经存在并经身份及权限保护；缺真实目标供给与权利事实，不应称为系统尚无 A 股数据能力。

当前剩余：未核实同名外部来源身份与完整目标供数，三条共享报价不能证明财务/资金/基础数据全部覆盖和使用权。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/config/data-source-catalog.json

原测试：V6_BO/tests/skills-manager.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### A40 · Report-Extractor

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：财报、研报、公告PDF解析与结构化提取；仅处理有权访问的文件，优先本地免费解析工具，保留页码证据。

已有成果与判定依据：现有本地文件→受限 Poppler→页码和哈希→字段/位置→严格财表/风险语境→私有 HTTP 和原双端组件已实现并有原通过证据。原文同时涵盖财报、研报、公告 PDF，且要求扫描件必要时采用免费本地 OCR、解析不可靠时标待人工核验；这些条件不能因财报夹具已过而省略，也不扩为所有版式自动化。真实授权文件与适用内容覆盖仍未全验，保留外部阻塞及证据缺口。

当前剩余：原有权访问的财报、研报、公告 PDF 的页码/字段证据及适用内容覆盖尚未完整认证；扫描件必要时本地免费 OCR，解析不可靠则明确待人工核验。本轮没有这些原条件的完整实证，不认定所有版式都必须自动解析。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/fayo-e3-financial-table.js; V6_BO/src/core/fayo-e3-pdf-pages.js; V6_BO/scripts/fayo-financial-disclosure-browser-check.js

原测试：V6_BO/tests/fayo-a40-local-pdf-inspection.test.js; V6_BO/tests/fayo-e3-financial-table.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### A41 · Risk-Alert-System

**本轮判定：继承原范围验收；原登记：绿。**

原目标：持仓回撤、利空、市场异常与数据风险预警；复用既有风险监控、通知和安全门禁。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/risk-alert-lifecycle.js; V6_BO/src/server/risk-workbench-runtime.js; V6_BO/src/core/account-safety-risk-evidence.js; V6_BO/src/core/account-equity-evidence.js; V6_BO/src/core/risk-workbench.js

原测试：V6_BO/tests/risk-alert-lifecycle.test.js; V6_BO/tests/risk-workbench-runtime-notifications.test.js; V6_BO/tests/risk-workbench-account-safety-integration.test.js; V6_BO/tests/fayo-r-holding-news-relevance.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/A22-A26-A34-A41-822-acceptance-receipt.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A42 · Backtest-Engine

**本轮判定：继承原范围验收；原登记：绿。**

原目标：历史策略验证、收益、回撤及胜率；优先使用现有引擎，补齐缺失的测试机制。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/paper-replay.js; V6_BO/src/strategy/position-ledger-backtest.js; V6_BO/src/strategy/walk-forward-backtest.js; V6_BO/src/core/performance-statistics.js

原测试：V6_BO/tests/paper-replay.test.js; V6_BO/tests/position-ledger-backtest.test.js; V6_BO/tests/feed-scan-backtest.test.js; V6_BO/tests/quant-research-numeric-boundaries.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/A24-A30-A35-A42-batch-acceptance-receipt.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A43 · Skill-Vetter

**本轮判定：完整证据不足；原登记：黄。**

原目标：第三方技能许可证、安全、权限、数据外发与计费风险审计；必须先于所有新技能安装实施，可在现有系统内自主开发规则。

已有成果与判定依据：已验候选规划门禁对未知条件保持拒绝，代码明确 TRUSTED_APPROVAL_AND_RUNTIME_GATE_NOT_IMPLEMENTED；这不是已经发生越权，也不是把全部候选都要求安装。四条原门禁测试不能替代未取得的全依赖/实际运行审查。

当前剩余：原登记剩余第三方完整依赖链、许可证、数据权利、生产全部调用点及实际沙箱证据未齐。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/skill-zero-cost-gate.js

原测试：V6_BO/tests/skills-manager.test.js; V6_BO/tests/system-governance.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

### 组A06 · 交易日及数据技能

#### A44 · a-stock-data

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：A股多来源数据工具；图片宣称34个公开数据源，仅作为待核验线索，逐接口审查、去重，不将宣传数量当作接通数量。

已有成果与判定依据：现有三条路线与 A20/A39 共用，固定 README 的来源数量不作为真实接入数量；没有证据需要再建重复适配器。

当前剩余：固定上游所述多来源能力不等于本工程真实接通，逐来源免费使用权与完整原目标供数待验。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/config/data-source-catalog.json

原测试：V6_BO/tests/skills-manager.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### A45 · global-stock-data

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：港股、美股、指数与外围市场研究；仅接入经证实免费且合法的公开数据，区分延迟、币种、市场时区和交易日。

已有成果与判定依据：现有 Yahoo 行情、SEC 披露、ECB 宏观分别属于不同数据类型，不能合成三个相互印证的报价源。A51 按原要求安全停用结案不等于本项全球行情可用。

当前剩余：原 HK/US 等目标行情的权利、真实覆盖、时区币种时段/延迟条件未齐。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/config/data-source-catalog.json

原测试：V6_BO/tests/skills-manager.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### A46 · cls-morning-briefing

**本轮判定：继承原范围验收；原登记：绿。**

原目标：盘前资讯早报；借鉴过去18小时快讯的聚合逻辑，免费且合法的公告、政策、新闻来源优先，不绕过财联社或其他站点访问限制。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/investment-assistant-center.js; V6_BO/src/core/investment-assistant-preferences.js; V6_BO/src/core/investment-assistant-message.js; V6_BO/src/server/investment-assistant-runtime.js; V6_BO/src/server/investment-assistant-settings.js; V6_BO/src/server/investment-assistant-policy.js; V6_BO/src/server/assistant-snapshot-sources.js; V6_BO/src/server/assistant-send-authority.js

原测试：V6_BO/tests/investment-assistant-center.test.js; V6_BO/tests/investment-assistant-preferences.test.js; V6_BO/tests/investment-assistant-report-preferences.test.js; V6_BO/tests/investment-assistant-runtime.recovered-subset.test.js; V6_BO/tests/investment-assistant-news-recheck.test.js; V6_BO/tests/investment-assistant-http.test.js; V6_BO/tests/assistant-send-authority.test.js; V6_BO/tests/assistant-snapshot-sources.test.js; V6_BO/tests/assistant-approved-timing.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/INTEGRATED_833_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/WORKFLOW_SIX_828_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A47 · cue-hotspot-tracker

**本轮判定：历史绿色需复审；原登记：绿。**

原目标：盘中热点扫描及题材催化研究；仅借鉴工作流，使用绯曜已有免费行情及公开资讯实现，不接入Cue收费或积分服务。

已有成果与判定依据：新取回原文第47项及第十章明确要求题材催化研究并区分行情强度、消息时间和研究推断。既有热点行情聚合、历史回放、重启和双端成果有效，但当前10个登记文件和9条回执没有建立新闻/催化消费者证据。原 L14 潜在催化机制已存在可复用，不能据此推断功能不存在，也不能未绑定就无条件认定 A47 全部原范围已完成。此为原范围证据映射待复审，不是本轮执行失败。

当前剩余：原逐项明确盘中热点扫描及题材催化研究；现有登记与9条回执只绑定行情热点/资金/rotationTrail，尚未绑定原公开资讯/消息时间/催化研究到该工作流的完整证据。正式绿历史保留，复审这项原范围映射。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/server/opportunity-study.js; V6_BO/src/core/opportunity-visuals.js; V6_BO/src/core/quote-observation-view.js; V6_BO/src/core/research-workspace-store.js; V6_BO/src/core/bounded-evidence-json.js; V6_BO/public/nova/opportunity-map.mjs

原测试：V6_BO/tests/hotspot-workflow-http.test.mjs; V6_BO/tests/opportunity-visual-research.test.mjs; V6_BO/tests/intelligent-trading-day-workflows.test.js; V6_BO/tests/quant-funds-use-flag-types.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/WORKFLOW_SIX_828_ACCEPTANCE_RECEIPT.json

下一动作：原绿色纳入复审清单；先定位现有消费者和证据，确认原条款缺口后再决定最小补证或修复。

#### A48 · cue-after-market-assistant

**本轮判定：继承原范围验收；原登记：绿。**

原目标：收盘后深度复盘与次日情景研究；仅借鉴工作流，使用现有行情、复盘及本地规则实现，不接入Cue收费或积分服务。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/close-review-evidence.js; V6_BO/src/core/close-review-history.js; V6_BO/src/core/public-market-context.js; V6_BO/src/core/limit-reason-evidence.js; V6_BO/src/core/lhb-evidence.js; V6_BO/src/research/shortline-close-runner.js; V6_BO/src/server/research-workspace-job.js; V6_BO/public/nova/close-review.js; V6_BO/scripts/fayo-browser-check.js

原测试：V6_BO/tests/close-review-evidence.test.js; V6_BO/tests/close-review-history.test.js; V6_BO/tests/intelligent-linkage-pool-retraction-fallback.test.js; V6_BO/tests/intelligent-linkage-event-review-boundaries.test.js; V6_BO/tests/intelligent-linkage-batch-constituent-pool-candidate.test.js; V6_BO/tests/intelligent-trading-day-workflows.test.js; V6_BO/tests/automatic-research-and-close.test.js; V6_BO/tests/shortline-auto-identify.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/WORKFLOW_SIX_828_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

### 组A07 · 高级量化研究

#### A49 · NautilusTrader

**本轮判定：继承原范围验收；原登记：绿。**

原目标：高性能事件驱动回测与交易仿真。优先借鉴事件排序、确定性重放、订单状态、可成交性、滑点及风险控制；复用现有回测和模拟账务，默认不安装完整Rust/Python引擎，不增加服务或算力，不连接真实交易、券商或付费数据。上游源码采用LGPL-3.0，实际复用前还须审查所选版本及依赖许可证。

已有成果与判定依据：原登记 scope 与后续已合并源文件一致；逐一核对所引文件 blob 和全部原生标题，并用同整树最终原生及浏览器证据确认继承。原边界保留，不把软件参考项目误说成已经安装外部项目。

当前剩余：原登记的本地工程/参考机制范围已通过；不把声明的真实供数、外部授权、生产或实际接收边界当作已认证。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/paper-replay.js; V6_BO/src/core/paper-account-reconciliation.js; V6_BO/src/strategy/position-ledger-backtest.js

原测试：V6_BO/tests/paper-replay.test.js; V6_BO/tests/position-ledger-backtest.test.js; V6_BO/tests/paper-account-reconciliation.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/A22-A26-A34-A41-822-acceptance-receipt.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A50 · awesome-quant

**本轮判定：继承原范围验收；原登记：绿。**

原目标：开源量化金融资源索引，纳入本地Quant-KB，按用途整理因子、回测、风险、数据质量及研究方法的来源链接。仅登记有价值且可免费合法使用的资源；不批量下载目录中所有项目，不自动执行第三方程序，不把资源推荐视为已经验证的策略。

已有成果与判定依据：原本地资源索引已交付；不要求安装全部引用项目，不授予来源或运行权限.

当前剩余：原登记范围没有新增未结验收条件；停用/本地备用边界保留。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/src/core/quant-resource-index.js; V6_BO/scripts/learning-runtime-preflight.js

原测试：V6_BO/tests/quant-resource-index.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/A50_RESOURCE_INDEX.md

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### A51 · yfinance

**本轮判定：继承原范围验收；原登记：绿。**

原目标：Yahoo Finance金融数据的开源Python工具，作为外围市场（美股、港股、指数及其他适用市场）个人研究候选。默认停用，须单独核实数据使用条款、授权范围、费用及环境连通性；上游说明Yahoo Finance API面向个人使用，不得作为公开或商业行情服务直接接入。仅在合格的免费个人研究范围内按需使用，不作为A股实时行情主源，不再分发受限数据。

已有成果与判定依据：原 yfinance/yfinance-hk 保留 Yahoo 同上游身份与 permission-review/candidate，安全停用已完成；非外部数据功能上线。

当前剩余：原登记范围没有新增未结验收条件；停用/本地备用边界保留。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/config/data-source-catalog.json

原测试：V6_BO/tests/skills-manager.test.js; V6_BO/tests/quant-resource-index.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

### 组B01 · 数据真实性及一致性

#### B01 · 统一数据接口

**本轮判定：完整证据不足；原登记：黄。**

原目标：所有页面、策略、复盘和推送使用同一套标准化数据契约。

已有成果与判定依据：原共享报价视图、来源合同和消费者回归已有；仍无全部运行消费者同证券/口径/原时点的完整对账。路径存在不等于统一消费验收。

原入口/消费线索：原共享报价视图、来源合同和消费者回归已有；仍无全部运行消费者同证券/口径/原时点的完整对账。路径存在不等于统一消费验收。

当前剩余：全部原运行消费者同合同、同证券、同口径、同原始时点逐入口真实回执。

源码与合同：V6_BO/em.js; V6_BO/src/core/data-source-lineage.js; V6_BO/src/core/market-data-evidence.js; V6_BO/src/core/data-source-readiness-audit.js

原测试：V6_BO/tests/market-consumer-contract.test.js; V6_BO/tests/data-source-readiness-audit.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; V6_BO/docs/DATA_CONSUMER_TRUTHFULNESS_20261113.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### B02 · 数据溯源

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：保留真实上游来源、证券代码、交易日期、原始报价时点、获取时间和口径。

已有成果与判定依据：原证券、来源、时点、单位及价格事件冲突拒绝机制已有。脱敏落盘来源样本不能证明全部供应商原始真实性、用途权利和实际接收时间。

原入口/消费线索：原证券、来源、时点、单位及价格事件冲突拒绝机制已有。脱敏落盘来源样本不能证明全部供应商原始真实性、用途权利和实际接收时间。

当前剩余：全部适用原始上游响应、报价/接收时点、交易日、单位及合法用途证据。

源码与合同：V6_BO/src/core/data-source-lineage.js; V6_BO/src/core/market-data-evidence.js; V6_BO/src/core/runtime-acceptance.js; V6_BO/src/core/price-event-research-agent.js

原测试：V6_BO/tests/price-event-source-integrity.test.js; V6_BO/tests/data-source-lineage.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### B03 · 冲突检测

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：同证券、同日期、同报价时点、同复权及统计范围进行核验；禁止简单平均冲突价格。

已有成果与判定依据：原同源包装去重、同口径冲突隔离及不利声明保留已有。尚无真实交易时段同证券同原时点的独立上游交叉回执。

原入口/消费线索：原同源包装去重、同口径冲突隔离及不利声明保留已有。尚无真实交易时段同证券同原时点的独立上游交叉回执。

当前剩余：真实独立上游同证券、同日期、同原始时点和同口径对账及冲突处置。

源码与合同：V6_BO/scripts/multi-source-quote.js; V6_BO/src/core/data-source-lineage.js; V6_BO/src/core/data-source-readiness-audit.js; V6_BO/src/core/price-event-research-agent.js

原测试：V6_BO/tests/price-event-source-integrity.test.js; V6_BO/tests/multi-source-price-consensus.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### B04 · 时效门禁

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：区分实时、延迟、历史、休市冻结、过期和无法核验，禁止旧数据冒充实时。

已有成果与判定依据：15秒及同日门槛、历史/撤回不复活的工程回归保留。现场字段有不同原日，刷新时间和HTTP200不能证明盘中新鲜度。

原入口/消费线索：15秒及同日门槛、历史/撤回不复活的工程回归保留。现场字段有不同原日，刷新时间和HTTP200不能证明盘中新鲜度。

当前剩余：真实盘中报价/接收时点，原实际消费者过期/缺失展示与资格拒绝回执。

源码与合同：V6_BO/src/core/public-quote-endpoint-health.js; V6_BO/src/research/shortline-quote-fallback.js; V6_BO/src/core/runtime-acceptance.js; V6_BO/src/core/system-readiness.js

原测试：V6_BO/tests/quote-observation-view.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### B05 · 数据隔离

**本轮判定：完整证据不足；原登记：黄。**

原目标：实时行情、历史选股价格、模拟成交、复权价格、测试数据严格分离。

已有成果与判定依据：#833已修正式模拟账户复权估值，当前TAP仍有原HTTP/成交/估值/日报分价回归，不重复开发。独立指数、历史图、申报持仓、风险、回放等全部双端价格表面缺完整对账。

原入口/消费线索：#833已修正式模拟账户复权估值，当前TAP仍有原HTTP/成交/估值/日报分价回归，不重复开发。独立指数、历史图、申报持仓、风险、回放等全部双端价格表面缺完整对账。

当前剩余：原全部双端价格表面及正式模拟账户的原价/收盘/历史信号/复权/模拟成交隔离对账。 原任务书明确包含测试数据隔离，须一并保留。

源码与合同：V6_BO/src/core/historical-execution-price-basis.js; V6_BO/src/core/pick-execution-evidence.js; V6_BO/public/nova/market.js; V6_BO/src/core/daily-pick-review.js; V6_BO/src/core/runtime-acceptance.js

原测试：V6_BO/tests/fayo-b05-paper-valuation.test.js; V6_BO/tests/historical-execution-price-basis.test.js; V6_BO/tests/fayo-market-recovery-ui.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/INTEGRATED_833_ACCEPTANCE_RECEIPT.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### B06 · 完整性检查

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：识别缺字段、空值、历史断层、单位错误和异常变化；缺失不得填零或伪造。

已有成果与判定依据：原质量模块和扫描回执保留缺项/真实扫描数。4602与5576为不同范围，局部池计数不能替代全市场统一分母。

原入口/消费线索：原质量模块和扫描回执保留缺项/真实扫描数。4602与5576为不同范围，局部池计数不能替代全市场统一分母。

当前剩余：实际全市场或原声明证券范围的完整分母、缺项、断层、异常单位和重复身份核对。

源码与合同：V6_BO/src/core/market-evidence-quality.js; V6_BO/src/core/data-source-readiness-audit.js; V6_BO/src/core/runtime-acceptance.js

原测试：V6_BO/tests/data-source-readiness-audit.test.js; V6_BO/tests/market-consumer-contract.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### B07 · 可信度分级

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：按来源独立性、有效时点、覆盖率和核验结果分级，不使用未经校准的虚假准确率。

已有成果与判定依据：原可信度与多源模块区分独立性/覆盖/外部未认证；同上游包装不增加独立票。许可/费用声明仍标未独立验证。

原入口/消费线索：原可信度与多源模块区分独立性/覆盖/外部未认证；同上游包装不增加独立票。许可/费用声明仍标未独立验证。

当前剩余：持续真实来源独立性、合法用途、原始真值/时效及同范围覆盖证据。

源码与合同：V6_BO/src/core/market-evidence-quality.js; V6_BO/src/core/data-source-lineage.js; V6_BO/src/core/runtime-acceptance.js

原测试：V6_BO/tests/data-source-lineage.test.js; V6_BO/tests/multi-source-price-consensus.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### B08 · 故障切换

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：超时、有界重试、指数退避、熔断和合法免费备用源；无可靠来源时明确降级。

已有成果与判定依据：有限重试、冷却、备用源和写失败保旧已有工程证据。旧生产最新仍partial、3次未完整恢复及多来源retrying，未形成现场闭环；不能归因于未上线826源码。

原入口/消费线索：有限重试、冷却、备用源和写失败保旧已有工程证据。旧生产最新仍partial、3次未完整恢复及多来源retrying，未形成现场闭环；不能归因于未上线826源码。

当前剩余：实际合法备用源恢复成功、原价/日期/缺口核对、限流/熔断及持续采样，绑定运行版本。

源码与合同：V6_BO/src/research/market-recovery.js; V6_BO/src/research/shortline-quote-fallback.js

原测试：V6_BO/tests/shortline-market-recovery.test.js; V6_BO/tests/market-recovery-detail-commit.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### B09 · 共享缓存

**本轮判定：完整证据不足；原登记：黄。**

原目标：同口径数据采集一次、按需共享；避免重复请求，同时隔离不同用途和时效要求。

已有成果与判定依据：#833已有真实TLS同进程等价证券集合复用，B34物理运输/冷却证据保留。原跨进程限额及全部实际调用计数未完整验收。

原入口/消费线索：#833已有真实TLS同进程等价证券集合复用，B34物理运输/冷却证据保留。原跨进程限额及全部实际调用计数未完整验收。

当前剩余：原跨进程共享/限额及全部同口径消费者物理请求计数；逻辑命中不能冒充物理次数。

源码与合同：V6_BO/em.js; V6_BO/src/core/research-content-dedup.js; V6_BO/src/research/shortline-runtime.js; V6_BO/src/core/runtime-trace.js

原测试：V6_BO/tests/fayo-b34-physical-transport.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/CONTINUATION_833_ACCEPTANCE_RECEIPT.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### B10 · 全端对账

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：电脑、手机、后台、飞书以及股票池共用同口径快照；核验涨跌家数、涨跌停、成交额、炸板率、连板高度、题材扩散度等指标。

已有成果与判定依据：已有隔离双端同发布版本和原来源投影。生产16API全部200但14为锁页，没有同业务飞书接收回执；版本串相同不是业务对账。

原入口/消费线索：已有隔离双端同发布版本和原来源投影。生产16API全部200但14为锁页，没有同业务飞书接收回执；版本串相同不是业务对账。

当前剩余：合法会话下同日/同证券/同范围PC、手机、后台、策略及对应真实飞书接收回执。

源码与合同：V6_BO/public/nova/market.js; V6_BO/public/nova/app.js; V6_BO/src/core/notification-delivery-view.js; V6_BO/src/core/system-readiness.js; V6_BO/src/core/runtime-acceptance.js

原测试：V6_BO/tests/notification-delivery-view.test.js; V6_BO/tests/market-consumer-contract.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

### 组B02 · 技能与策略治理

#### B11 · 技能去重

**本轮判定：完整证据不足；原登记：黄。**

原目标：51项候选按业务能力归并，保留成熟实现。

已有成果与判定依据：51唯一候选、7重复项目和原四CLI共享库存读取已有原回归。缺14原复用组全部实际运行消费者单链路对账，不重复实现身份去重。

原入口/消费线索：51唯一候选、7重复项目和原四CLI共享库存读取已有原回归。缺14原复用组全部实际运行消费者单链路对账，不重复实现身份去重。

当前剩余：14原复用组实际同功能消费者链路、调用入口与重复功能的完整对账。

源码与合同：V6_BO/config/intelligence-skills.json; V6_BO/scripts/skills-manager.js

原测试：V6_BO/tests/fayo-b11-reuse-boundaries.test.js; V6_BO/tests/skills-manager.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/CONTINUATION_833_ACCEPTANCE_RECEIPT.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### B12 · 技能隔离

**本轮判定：完整证据不足；原登记：黄。**

原目标：第三方代码在受限环境运行，不直接取得生产写权限及凭据。

已有成果与判定依据：原私密目录、父路径/权限/链接拒绝与只读计划已验；这不是第三方执行的操作系统权限沙箱。未安装也不能当作完整运行隔离通过。

原入口/消费线索：原私密目录、父路径/权限/链接拒绝与只读计划已验；这不是第三方执行的操作系统权限沙箱。未安装也不能当作完整运行隔离通过。

当前剩余：原审查后第三方实际执行边界的完整权限/沙箱证据，不以私有路径校验替代系统隔离。

源码与合同：V6_BO/scripts/skills-manager.js; V6_BO/src/core/bounded-evidence-json.js; V6_BO/src/core/paper-durable-order-service.js; V6_BO/src/core/research-workspace-store.js

原测试：V6_BO/tests/paper-durable-path-isolation.test.js; V6_BO/tests/bounded-evidence-json.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### B13 · 按需调度

**本轮判定：继承原范围验收；原登记：绿。**

原目标：按任务选择必要技能，不允许全部常驻或同时启动。

已有成果与判定依据：#832原调度及六类可选工作者已在真实隔离全服务验按需准入、延后、释放重试、核心HTTP和风险槽；原确切标题匹配最终同树TAP。

原入口/消费线索：#832原调度及六类可选工作者已在真实隔离全服务验按需准入、延后、释放重试、核心HTTP和风险槽；原确切标题匹配最终同树TAP。

当前剩余：

源码与合同：V6_BO/src/research/shortline-runtime.js; V6_BO/src/server/worker-admission-budget.js; V6_BO/src/core/runtime-trace.js; V6_BO/src/server/daily-pick-runtime.js; V6_BO/src/server/research-job.js; V6_BO/src/server/adaptive-research-job.js; V6_BO/src/server/research-workspace-job.js; V6_BO/src/server/public-factor-job.js; V6_BO/src/server/linked-intelligence-job.js; V6_BO/src/server/learning-runtime-job.js

原测试：V6_BO/tests/worker-admission-native.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/NEXT_TEN_20261207_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/B13-B15-B31-native-acceptance.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B14 · 方法对比

**本轮判定：继承原范围验收；原登记：绿。**

原目标：同类技能采用相同数据、样本及评价口径进行离线比较。

已有成果与判定依据：原同样本、同费用、同评价窗比较已登记通过；当前原比较/因子/持有期/跨报告协议回归仍在最终TAP。仅验比较机制，不认证真实盈利或晋级。

原入口/消费线索：原同样本、同费用、同评价窗比较已登记通过；当前原比较/因子/持有期/跨报告协议回归仍在最终TAP。仅验比较机制，不认证真实盈利或晋级。

当前剩余：

源码与合同：V6_BO/src/core/factor-model-comparison.js; V6_BO/src/core/factor-rank-baselines.js; V6_BO/src/core/holding-period-comparison.js; V6_BO/src/core/strategy-health-monitor.js; V6_BO/src/core/strategy-portfolio-lab.js; V6_BO/src/core/execution-risk.js; V6_BO/src/core/performance-statistics.js; V6_BO/src/core/return-distribution.js; V6_BO/src/core/high-low-spread-review.js; V6_BO/src/core/ohlc-volatility-research.js; V6_BO/src/core/close-sequence-research.js; V6_BO/src/core/close-response-replay.js; V6_BO/src/strategy/historical-session.js; V6_BO/src/strategy/position-ledger-backtest.js; V6_BO/src/strategy/research-v2-position-ledger-backtest.js; V6_BO/src/strategy/model-experiment.js; V6_BO/src/core/research-risk-adjusted-strength.js; V6_BO/src/core/corporate-settlements.js; V6_BO/src/core/paper-account-ledger.js; V6_BO/src/core/native-strategy-experiment.js; V6_BO/src/core/unified-strategy-project.js; V6_BO/scripts/unified-strategy-project.js; V6_BO/src/core/research-workspace.js; V6_BO/src/core/independent-strategy-attribution.js; V6_BO/src/core/strategy-evidence-replay.js; V6_BO/src/core/native-strategy-experiment-view.js; V6_BO/src/core/strategy-engine.js; V6_BO/src/core/multi-strategy-engine.js; V6_BO/src/core/strategy-ensemble-research.js; V6_BO/public/nova/research-records.js; V6_BO/public/nova/native-experiment-summary.mjs; V6_BO/public/nova/fayo.css; V6_BO/scripts/fayo-research-discipline-browser-check.js; V6_BO/server.js

原测试：V6_BO/tests/strategy-comparison-protocol.test.js; V6_BO/tests/strategy-portfolio-liquidity.test.js; V6_BO/tests/strategy-comparison-view.test.js; V6_BO/tests/quant-research-numeric-boundaries.test.js; V6_BO/tests/fayo-a-five-integrity.test.js; V6_BO/tests/historical-status-unknown.test.js; V6_BO/tests/research-risk-strength-boundaries.test.js; V6_BO/tests/settlement-conservation-boundaries.test.js; V6_BO/tests/native-strategy-experiment.test.js; V6_BO/tests/independent-strategy-attribution.test.js; V6_BO/tests/native-strategy-experiment-view.test.js; V6_BO/tests/strategy-ensemble-research.test.js; V6_BO/tests/native-experiment-summary.test.js; V6_BO/tests/research-workspace-http.test.js; V6_BO/tests/factor-model-comparison.test.js; V6_BO/tests/factor-rank-baselines.test.js; V6_BO/tests/holding-period-comparison.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B15 · 技能停用

**本轮判定：继承原范围验收；原登记：绿。**

原目标：异常、失效、超预算及未授权能力自动隔离；淘汰须核查依赖。

已有成果与判定依据：#832事务化暂停、排空、恢复、CAS、断链拒绝、重启和原HTTP已有证据，最终标题逐条存在。注册表旧“仍待实现”文字滞后，不能据此重复开发。

原入口/消费线索：#832事务化暂停、排空、恢复、CAS、断链拒绝、重启和原HTTP已有证据，最终标题逐条存在。注册表旧“仍待实现”文字滞后，不能据此重复开发。

当前剩余：

源码与合同：V6_BO/scripts/skills-manager.js; V6_BO/src/core/system-readiness.js; V6_BO/src/server/worker-admission-budget.js; V6_BO/src/server/optional-research-control.js; V6_BO/src/server/user-config-store.js; V6_BO/server.js

原测试：V6_BO/tests/optional-research-control.test.js; V6_BO/tests/worker-admission-native.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/NEXT_TEN_20261207_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/B13-B15-B31-native-acceptance.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B16 · 策略诊断

**本轮判定：继承原范围验收；原登记：绿。**

原目标：检测样本覆盖、信号失效、收益分布、回撤及稳定性变化。

已有成果与判定依据：原成熟窗口、版本一致、重复排除和风险未知诊断已登记通过；当前四策略健康、留出和治理缓存测试仍有准确回执。不扩为盈利或衰退因果认证。

原入口/消费线索：原成熟窗口、版本一致、重复排除和风险未知诊断已登记通过；当前四策略健康、留出和治理缓存测试仍有准确回执。不扩为盈利或衰退因果认证。

当前剩余：

源码与合同：V6_BO/src/core/strategy-health-monitor.js; V6_BO/src/core/research-governance-cache.js

原测试：V6_BO/tests/fayo-a-strategy-health-integrity.test.js; V6_BO/tests/strategy-governance-review.test.js; V6_BO/tests/research-governance-cache.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B17 · 环境适配

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：研究不同市场环境下的策略表现，不凭短期结果自动调整生产权重。

已有成果与判定依据：原市场/证券匹配、留出、行业多期限和样本不足未知机制已有；尚无原市场环境分层的真实独立成熟样本验收。能计算不等于效果成立。

原入口/消费线索：原市场/证券匹配、留出、行业多期限和样本不足未知机制已有；尚无原市场环境分层的真实独立成熟样本验收。能计算不等于效果成立。

当前剩余：分市场环境真实时间外/样本外完整样本、窗口、费用和覆盖证据，不自动改权重。

源码与合同：V6_BO/src/core/fayo-research-governance.js; V6_BO/src/core/factor-industry-multihorizon.js; V6_BO/src/core/strategy-health-monitor.js; V6_BO/scripts/factor-research-agent.js

原测试：V6_BO/tests/strategy-governance-review.test.js; V6_BO/tests/sector-walkforward-oos-causality.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### B18 · 策略去重

**本轮判定：继承原范围验收；原登记：绿。**

原目标：识别重复因子、同质信号和高度相关策略，保留有效差异。

已有成果与判定依据：#832原walk-forward消费者已实测同池Top-K、边界并列份额、信号重叠和因果分期，原相关性/边际贡献保留；六条原标题匹配最终同树。

原入口/消费线索：#832原walk-forward消费者已实测同池Top-K、边界并列份额、信号重叠和因果分期，原相关性/边际贡献保留；六条原标题匹配最终同树。

当前剩余：

源码与合同：V6_BO/src/core/factor-redundancy.js; V6_BO/src/core/factor-marginal-contribution.js; V6_BO/scripts/factor-research-agent.js; V6_BO/src/core/strategy-health-monitor.js; V6_BO/src/core/factor-rank-baselines.js; V6_BO/src/core/intelligence-research.js

原测试：V6_BO/tests/fayo-b18-signal-overlap.test.js; V6_BO/tests/factor-rank-baselines.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/NEXT_TEN_20261207_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/B18-B34-B48-local-acceptance.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B19 · 选股解释

**本轮判定：继承原范围验收；原登记：绿。**

原目标：记录真实输入、入选理由、策略版本、风险及失效条件。

已有成果与判定依据：原冻结归档保留决策身份、时点、理由、规则/模型版本、风险，后到证据不改解释。当前原日选/信号链回归存在；不由此结B21全量日报。

原入口/消费线索：原冻结归档保留决策身份、时点、理由、规则/模型版本、风险，后到证据不改解释。当前原日选/信号链回归存在；不由此结B21全量日报。

当前剩余：

源码与合同：V6_BO/src/core/signal-evidence-chain.js; V6_BO/src/core/recommendation-evidence-review.js; V6_BO/src/core/daily-pick-review.js; V6_BO/src/research/automatic-research.js

原测试：V6_BO/tests/daily-pick-review.test.js; V6_BO/tests/signal-evidence-chain.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B20 · 反向验证

**本轮判定：继承原范围验收；原登记：绿。**

原目标：主动寻找反方证据，区分事实、推断及不确定性。

已有成果与判定依据：原支持/反证/缺证、拒绝原因和失效条件保留，重复不冒充独立反例、单例不得晋级。当前拒绝审计、推荐证据和原源风险否决回归存在。

原入口/消费线索：原支持/反证/缺证、拒绝原因和失效条件保留，重复不冒充独立反例、单例不得晋级。当前拒绝审计、推荐证据和原源风险否决回归存在。

当前剩余：

源码与合同：V6_BO/src/core/rejection-audit.js; V6_BO/src/core/recommendation-evidence-review.js; V6_BO/src/core/daily-pick-review.js; V6_BO/src/core/strategy-health-monitor.js; V6_BO/src/core/research-risk-gate.js

原测试：V6_BO/tests/research-risk-source-veto.test.js; V6_BO/tests/rejection-audit-rotation.test.js; V6_BO/tests/recommendation-evidence-review.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

### 组B03 · 自主学习与复盘

#### B21 · 自动复盘

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：冻结每日全部入选股票及信号，跟踪第1、3、5、10、20个交易日的真实结果。

已有成果与判定依据：五窗口、未成熟/缺价和#835保存回验/历史读回已有完整工程证据。原B21要求真实全部日选与五期限全量对账，三日合成夹具/案例索引不能替代。

原入口/消费线索：五窗口、未成熟/缺价和#835保存回验/历史读回已有完整工程证据。原B21要求真实全部日选与五期限全量对账，三日合成夹具/案例索引不能替代。

当前剩余：真实全部日选冻结样本的1/3/5/10/20交易日结果、未到期/缺价/撤回完整分母及全部适用消费者。

源码与合同：V6_BO/src/core/daily-pick-review.js; V6_BO/src/core/pick-review-horizons.js; V6_BO/src/core/forward-tracking-store.js; V6_BO/src/server/daily-pick-runtime.js; V6_BO/src/core/research-decision-review.js; V6_BO/src/core/price-event-research-agent.js; V6_BO/src/core/independent-strategy-attribution.js; V6_BO/src/core/strategy-evidence-replay.js

原测试：V6_BO/tests/hypothesis-timeline-maturity.test.js; V6_BO/tests/independent-strategy-attribution.test.js; V6_BO/tests/pick-review-horizons.test.js; V6_BO/tests/daily-pick-review.test.js; V6_BO/tests/fayo-l32-strategy-review-linkage.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### B22 · 失败学习

**本轮判定：继承原范围验收；原登记：绿。**

原目标：保存失败样本、误判及错失机会，禁止只保留成功案例。

已有成果与判定依据：#833真实持久journal、失败/缺证/撤回、重启和拒绝档案已验，八个原标题在当前TAP全部存在。#835案例历史索引保留原分母，不重计本项。

原入口/消费线索：#833真实持久journal、失败/缺证/撤回、重启和拒绝档案已验，八个原标题在当前TAP全部存在。#835案例历史索引保留原分母，不重计本项。

当前剩余：

源码与合同：V6_BO/src/core/learning-outcome-integrity.js; V6_BO/src/core/forward-tracking-store.js; V6_BO/src/core/rejection-audit.js; V6_BO/src/core/daily-pick-review.js; V6_BO/src/core/pick-review-diagnostics.js

原测试：V6_BO/tests/learning-outcome-integrity.test.js; V6_BO/tests/forward-tracking-store.test.js; V6_BO/tests/rejection-audit-rotation.test.js; V6_BO/tests/daily-pick-review.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/CONTINUATION_833_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/INTEGRATED_833_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B23 · 概率校准

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：在充分样本和一致定义下对比预测概率与真实频率；样本不足明确标记。

已有成果与判定依据：原冻结概率合同、分箱/Brier/ECE、晚到标签和留出门禁已有。尚无真实独立成熟样本量、实际频率和校准误差完整验收。

原入口/消费线索：原冻结概率合同、分箱/Brier/ECE、晚到标签和留出门禁已有。尚无真实独立成熟样本量、实际频率和校准误差完整验收。

当前剩余：独立成熟预测/结果的完整样本量、真实频率、目标/模型身份及校准误差审计。

源码与合同：V6_BO/src/core/probability-reliability.js; V6_BO/src/core/probability-contract.js; V6_BO/src/core/probability-reliability-store.js

原测试：V6_BO/tests/probability-reliability.test.js; V6_BO/tests/probability-target-integrity.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### B24 · 模型治理

**本轮判定：继承原范围验收；原登记：绿。**

原目标：防止未来函数、数据泄漏、幸存者偏差、过拟合及模型漂移，新增策略先离线、再影子验证。

已有成果与判定依据：原5日隔离、时间外/样本外、未来信息拒绝、跨版本90日试验预算和衰退/冷却已登记通过；当前原泄漏/预算/可靠性回归仍在准确TAP。

原入口/消费线索：原5日隔离、时间外/样本外、未来信息拒绝、跨版本90日试验预算和衰退/冷却已登记通过；当前原泄漏/预算/可靠性回归仍在准确TAP。

当前剩余：

源码与合同：V6_BO/src/core/sector-walkforward-leakage-audit.js; V6_BO/src/core/factor-learning-reliability.js; V6_BO/src/core/factor-global-trial-budget.js; V6_BO/src/core/pick-review-protocol.js; V6_BO/src/core/strategy-health-monitor.js

原测试：V6_BO/tests/sector-walkforward-leakage-audit.test.js; V6_BO/tests/factor-global-trial-budget.test.js; V6_BO/tests/factor-learning-reliability.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B25 · 知识沉淀

**本轮判定：继承原范围验收；原登记：绿。**

原目标：建立可溯源的策略、因子、财务风险、政策及研究知识库，记录适用条件和版本。

已有成果与判定依据：#832原知识同身份版本、有效期、成熟反例、来源、撤回、CAS、历史及HTTP已有真实临时档案证据，十个标题匹配当前TAP。旧“知识库待验证”不能导致重复实现。

原入口/消费线索：#832原知识同身份版本、有效期、成熟反例、来源、撤回、CAS、历史及HTTP已有真实临时档案证据，十个标题匹配当前TAP。旧“知识库待验证”不能导致重复实现。

当前剩余：

源码与合同：V6_BO/src/core/learning-profile-registry.js; V6_BO/config/data-source-registry-2026.json; V6_BO/config/intelligence-skills.json; V6_BO/src/research/automatic-research.js; V6_BO/src/core/research-knowledge-index.js; V6_BO/src/core/research-problem-intake.js; V6_BO/src/core/research-workspace.js; V6_BO/public/nova/research-records.js; V6_BO/scripts/fayo-research-knowledge-browser-check.js

原测试：V6_BO/tests/research-knowledge-index.test.js; V6_BO/tests/research-workspace-http.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/NEXT_TEN_20261207_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/A31-A37-B25-local-acceptance.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B26 · AI调用优化

**本轮判定：继承原范围验收；原登记：绿。**

原目标：共享证据及有效研究缓存，优先规则计算，按需调用现有零增费AI能力。

已有成果与判定依据：#815实现和#817登记均为当前祖先。原完整有效输入/共享在途与缓存/修订隔离/本机适配器实际计数已有回执；进程内和适配器派发不冒充Token、真实模型质量或生产费用审计。

原入口/消费线索：#815实现和#817登记均为当前祖先。原完整有效输入/共享在途与缓存/修订隔离/本机适配器实际计数已有回执；进程内和适配器派发不冒充Token、真实模型质量或生产费用审计。

当前剩余：

源码与合同：V6_BO/src/core/research-content-dedup.js; V6_BO/src/core/research-governance-cache.js; V6_BO/src/research/automatic-research.js; V6_BO/src/server/worker-admission-budget.js

原测试：V6_BO/tests/intelligence-cache-efficiency.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/B26-815-acceptance-receipt.json; docs/validation/fayo-intelligence-skills-1.2/B26-817-merged-receipt.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B27 · AI防幻觉

**本轮判定：继承原范围验收；原登记：绿。**

原目标：没有可靠输入时拒绝确定性结论；研报、财务和新闻分析保留原始证据。

已有成果与判定依据：#798原正常合并、原生和浏览器已留档。无原引用/撤回/混合引用抑制无据定性文案、事实与推断分离及原HTTP/worker在当前TAP保留，不认证外部模型质量。

原入口/消费线索：#798原正常合并、原生和浏览器已留档。无原引用/撤回/混合引用抑制无据定性文案、事实与推断分离及原HTTP/worker在当前TAP保留，不认证外部模型质量。

当前剩余：

源码与合同：V6_BO/src/core/fayo-model-evidence-audit.js; V6_BO/src/core/research-evidence-bundle.js; V6_BO/src/core/daily-pick-review.js; V6_BO/src/core/system-readiness.js

原测试：V6_BO/tests/stage4-ai-explanation-close.test.js; V6_BO/tests/stage4-research-layers-runtime.test.js; V6_BO/tests/fayo-model-evidence-audit.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/B27_EXACT_CLOSEOUT.md

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B28 · 模块联动

**本轮判定：完整证据不足；原登记：黄。**

原目标：行情、策略、财务排雷、政策新闻、风险、模拟盘、复盘联动，但不越过原有门禁。

已有成果与判定依据：行情/财报/新闻/风险/研究档案和多个消费者已有分链回执；#835五项联动不自动补齐全部原跨业务链。完整七类业务身份/时点对账仍缺，原L31也未结案。

原入口/消费线索：行情/财报/新闻/风险/研究档案和多个消费者已有分链回执；#835五项联动不自动补齐全部原跨业务链。完整七类业务身份/时点对账仍缺，原L31也未结案。

当前剩余：行情、选股、财报、新闻、风险、模拟账务、复盘全部原生产者/消费者按身份、时点和权限的完整逐链回执。

源码与合同：V6_BO/src/core/intelligence-research.js; V6_BO/src/core/signal-evidence-chain.js; V6_BO/src/core/system-readiness.js; V6_BO/src/core/runtime-trace.js; V6_BO/src/core/native-strategy-experiment-view.js; V6_BO/src/core/research-workspace.js; V6_BO/scripts/unified-strategy-project.js; V6_BO/public/nova/research-records.js; V6_BO/public/nova/native-experiment-summary.mjs; V6_BO/public/nova/fayo.css; V6_BO/scripts/fayo-research-discipline-browser-check.js; V6_BO/server.js

原测试：V6_BO/tests/native-strategy-experiment-view.test.js; V6_BO/tests/native-experiment-summary.test.js; V6_BO/tests/research-workspace-http.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### B29 · 智能预警

**本轮判定：继承原范围验收；原登记：绿。**

原目标：数据失效、股票异常、策略风险、账务异常、系统故障分级提醒。

已有成果与判定依据：原unknown/info/warning/critical、来源、影响、时点和权限分级已登记通过；当前风险生命周期/监测/调度回归有效。真实送达另属B30。

原入口/消费线索：原unknown/info/warning/critical、来源、影响、时点和权限分级已登记通过；当前风险生命周期/监测/调度回归有效。真实送达另属B30。

当前剩余：

源码与合同：V6_BO/src/core/risk-alert-lifecycle.js; V6_BO/scripts/private-risk-monitor.js; V6_BO/src/core/system-readiness.js; V6_BO/src/core/strategy-health-monitor.js; V6_BO/src/research/shortline-notice-scheduler.js

原测试：V6_BO/tests/risk-alert-lifecycle.test.js; V6_BO/tests/private-risk-monitor-identity.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B30 · 通知治理

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：飞书去重、冷却、幂等及优先级管理；私密信息不得降级发送到公共通道。

已有成果与判定依据：原公私隔离、拒绝不降级、去重/冷却、接受与送达分离已有隔离回归。未执行真实发送，配置revision/绑定存在性不能证明接收。

原入口/消费线索：原公私隔离、拒绝不降级、去重/冷却、接受与送达分离已有隔离回归。未执行真实发送，配置revision/绑定存在性不能证明接收。

当前剩余：原获授权公私两通道实际业务触发、去重/冷却和真实接收回执；不以队列接受代替。

源码与合同：V6_BO/src/core/private-risk-feishu-delivery.js; V6_BO/src/core/notification-delivery-view.js; V6_BO/src/research/shortline-notice-scheduler.js; V6_BO/src/core/runtime-trace.js

原测试：V6_BO/tests/private-risk-feishu-delivery.test.js; V6_BO/tests/notification-delivery-view.test.js; V6_BO/tests/shortline-notice-scheduler.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

### 组B04 · 性能与轻量化

#### B31 · CPU优化

**本轮判定：继承原范围验收；原登记：绿。**

原目标：盘中优先核心行情、策略和风险任务；重型研究让出资源。

已有成果与判定依据：#832同输入/输出/源码的真实单核服务和后台负载对照已分别记录CPU、核心HTTP、风险槽、RSS，当前标题存在。原CPU与核心P95未一致改善，不制造生产提速/SLA。

原入口/消费线索：#832同输入/输出/源码的真实单核服务和后台负载对照已分别记录CPU、核心HTTP、风险槽、RSS，当前标题存在。原CPU与核心P95未一致改善，不制造生产提速/SLA。

当前剩余：

源码与合同：V6_BO/src/server/worker-admission-budget.js; V6_BO/src/core/runtime-acceptance.js; V6_BO/scripts/benchmark-worker-admission.js

原测试：V6_BO/tests/worker-admission-cpu.test.js; V6_BO/tests/worker-admission-native.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/NEXT_TEN_20261207_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/B13-B15-B31-native-acceptance.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B32 · 内存优化

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：限制并发、缓存、队列和子进程，防止积压及内存泄漏。

已有成果与判定依据：原有界缓存/队列/工作者已有；B31短程RSS采样不等于本项实际长时峰值。旧生产短时增长缺OOM/泄漏因果，不作诊断。

原入口/消费线索：原有界缓存/队列/工作者已有；B31短程RSS采样不等于本项实际长时峰值。旧生产短时增长缺OOM/泄漏因果，不作诊断。

当前剩余：实际运行环境和原负载的长时RSS/峰值，关联缓存、队列、工作者及资源限额。

源码与合同：V6_BO/src/server/worker-admission-budget.js; V6_BO/src/core/research-governance-cache.js; V6_BO/src/core/stock-observation-queue.js

原测试：V6_BO/tests/worker-admission-budget.test.js; V6_BO/tests/stock-observation-queue.test.js; V6_BO/tests/research-governance-cache.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### B33 · 磁盘治理

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：建立容量监控、有效归档和安全清理，禁止误删历史、有效备份及生产数据。

已有成果与判定依据：安全分卷、容量拒绝、加密备份和隔离恢复已有，#717仓库归档已结。点占用和150MiB合成回读不能替代保留周期、长时增长及全部真实历史恢复。

原入口/消费线索：安全分卷、容量拒绝、加密备份和隔离恢复已有，#717仓库归档已结。点占用和150MiB合成回读不能替代保留周期、长时增长及全部真实历史恢复。

当前剩余：原实际容量/增长/保留周期长时记录及全部合法历史在原恢复流程中的完整对账。

源码与合同：V6_BO/src/core/segmented-audit-store.js; V6_BO/scripts/audit-delivery-footprint.py; V6_BO/scripts/advanced-safety-operations.js; V6_BO/src/core/research-workspace-store.js

原测试：V6_BO/tests/shortline-archive-capacity.test.js; V6_BO/tests/advanced-safety-operations.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### B34 · 网络优化

**本轮判定：继承原范围验收；原登记：绿。**

原目标：批量采集、请求合并、限流及退避；按接口权限及真实时效配置刷新频率。

已有成果与判定依据：#832原批量/去重/1000ms间隔、TLS/curl物理尝试、429持久冷却、403不降级、CONNECT无上游响应都有真实本机运输回执，七原标题匹配当前TAP。

原入口/消费线索：#832原批量/去重/1000ms间隔、TLS/curl物理尝试、429持久冷却、403不降级、CONNECT无上游响应都有真实本机运输回执，七原标题匹配当前TAP。

当前剩余：

源码与合同：V6_BO/em.js; V6_BO/src/research/shortline-quote-fallback.js; V6_BO/src/core/runtime-trace.js; V6_BO/src/core/market-request-governor.js; V6_BO/src/research/market-collection-issue.js

原测试：V6_BO/tests/market-governor-classification-compat.test.js; V6_BO/tests/fayo-b34-physical-transport.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/NEXT_TEN_20261207_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/B18-B34-B48-local-acceptance.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B35 · 启动优化

**本轮判定：继承原范围验收；原登记：绿。**

原目标：非核心模块延迟加载，第三方依赖故障不阻止主服务启动。

已有成果与判定依据：#828五种可选SDK状态各两次真实正常server初始化，桌面/手机/登录/受权风险读侧和可比时间已验；当前原标题存在。不扩为全部后台完成或生产SLA。

原入口/消费线索：#828五种可选SDK状态各两次真实正常server初始化，桌面/手机/登录/受权风险读侧和可比时间已验；当前原标题存在。不扩为全部后台完成或生产SLA。

当前剩余：

源码与合同：V6_BO/server.js; V6_BO/src/server/bootstrap.js; V6_BO/src/server/worker-admission-budget.js; V6_BO/src/core/system-readiness.js

原测试：V6_BO/tests/optional-startup-isolation.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/WORKFLOW_SIX_828_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/B35-startup-local-acceptance-receipt.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B36 · 前端优化

**本轮判定：继承原范围验收；原登记：绿。**

原目标：降低重复渲染、过度动画、无效轮询及页面资源体积，保证手机电脑端可读性和交互。

已有成果与判定依据：#832双端同档案同动作四次Chromium资源/响应测量已存，80次恢复事件合并及轮询/权限原断言保留。最终69原命令含原资源浏览器，不扩为真机/生产提速。

原入口/消费线索：#832双端同档案同动作四次Chromium资源/响应测量已存，80次恢复事件合并及轮询/权限原断言保留。最终69原命令含原资源浏览器，不扩为真机/生产提速。

当前剩余：

源码与合同：V6_BO/public/nova/app.js; V6_BO/public/nova/ui.js; V6_BO/public/nova/market.js; V6_BO/public/nova/client.js; V6_BO/scripts/fayo-browser-check.js; V6_BO/scripts/fayo-frontend-resources-browser.cjs

原测试：V6_BO/tests/fayo-ux-acceptance-group1.test.mjs; V6_BO/tests/fayo-polling.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/NEXT_TEN_20261207_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/B36-frontend-resource-local-receipt.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_SUMMARY.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B37 · 任务优化

**本轮判定：继承原范围验收；原登记：绿。**

原目标：合并重复定时任务，设置超时、互斥锁、并发上限、重试上限和中断恢复。

已有成果与判定依据：原单飞、重入保护、有界扫描/任务/失败退避已登记通过，原实验ID跨进程幂等亦留证。当前原调度/实验回归存在，不扩为B09全天网络无重复。

原入口/消费线索：原单飞、重入保护、有界扫描/任务/失败退避已登记通过，原实验ID跨进程幂等亦留证。当前原调度/实验回归存在，不扩为B09全天网络无重复。

当前剩余：

源码与合同：V6_BO/src/research/shortline-runtime.js; V6_BO/src/research/shortline-notice-scheduler.js; V6_BO/src/core/runtime-trace.js; V6_BO/src/server/daily-pick-runtime.js; V6_BO/src/core/native-strategy-experiment.js; V6_BO/src/core/unified-strategy-project.js; V6_BO/scripts/unified-strategy-project.js

原测试：V6_BO/tests/native-strategy-experiment.test.js; V6_BO/tests/shortline-notice-scheduler.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B38 · 测试优化

**本轮判定：继承原范围验收；原登记：绿。**

原目标：影响分析后执行专项及联动回归，复用未受影响的有效证据；高风险共享模块按需扩大测试。

已有成果与判定依据：#721风险分级和准确SHA/环境/配置/独立原作业证据机制已验，当前CI智能验收回归存在。补读GitHub确认merged及原merge SHA；本轮未重跑或宣称提速百分比。

原入口/消费线索：#721风险分级和准确SHA/环境/配置/独立原作业证据机制已验，当前CI智能验收回归存在。补读GitHub确认merged及原merge SHA；本轮未重跑或宣称提速百分比。

当前剩余：

源码与合同：V6_BO/scripts/run-full-regression.sh; V6_BO/scripts/check-critical-mutations.js; V6_BO/scripts/fayo-operations-browser-check.js; V6_BO/src/core/research-risk-adjusted-strength.js; V6_BO/src/core/research-risk-gate.js; V6_BO/src/core/native-strategy-experiment.js; V6_BO/src/core/unified-strategy-project.js; V6_BO/scripts/unified-strategy-project.js; V6_BO/src/core/research-workspace.js; V6_BO/src/core/independent-strategy-attribution.js; V6_BO/src/core/strategy-evidence-replay.js; V6_BO/src/core/native-strategy-experiment-view.js; V6_BO/src/core/strategy-engine.js; V6_BO/src/core/multi-strategy-engine.js; V6_BO/src/core/strategy-ensemble-research.js; V6_BO/public/nova/research-records.js; V6_BO/public/nova/native-experiment-summary.mjs; V6_BO/public/nova/fayo.css; V6_BO/scripts/fayo-research-discipline-browser-check.js; V6_BO/server.js

原测试：V6_BO/tests/skills-manager.test.js; V6_BO/tests/market-request-governor.test.js; V6_BO/tests/strategy-portfolio-liquidity.test.js; V6_BO/tests/governance-local-receipts-readout.test.mjs; V6_BO/tests/market-governor-classification-compat.test.js; V6_BO/tests/hypothesis-timeline-maturity.test.js; V6_BO/tests/price-event-source-integrity.test.js; V6_BO/tests/quant-research-numeric-boundaries.test.js; V6_BO/tests/fayo-a-five-integrity.test.js; V6_BO/tests/historical-status-unknown.test.js; V6_BO/tests/phase4-execution-limit-integrity.test.js; V6_BO/tests/research-risk-strength-boundaries.test.js; V6_BO/tests/research-risk-source-veto.test.js; V6_BO/tests/settlement-conservation-boundaries.test.js; V6_BO/tests/native-strategy-experiment.test.js; V6_BO/tests/independent-strategy-attribution.test.js; V6_BO/tests/native-strategy-experiment-view.test.js; V6_BO/tests/strategy-ensemble-research.test.js; V6_BO/tests/native-experiment-summary.test.js; V6_BO/tests/research-workspace-http.test.js; V6_BO/tests/ci-smart-impact.test.js; V6_BO/tests/ci-smart-acceptance.test.js; V6_BO/tests/ci-smart-runtime.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-ci-smart-20261204/baseline.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B39 · 仓库治理

**本轮判定：继承原范围验收；原登记：绿。**

原目标：禁止整体引入大型开源仓库、模型权重、缓存、历史库及临时调试产物；清理前核对依赖和恢复能力。

已有成果与判定依据：补读GitHub确认#717已合并；固定archive树仍可读，完整632 blob/148342756字节与原验收吻合。验活动检出治理和历史保留，不认证缺卷解密、异地备份或生产磁盘改善。

原入口/消费线索：补读GitHub确认#717已合并；固定archive树仍可读，完整632 blob/148342756字节与原验收吻合。验活动检出治理和历史保留，不认证缺卷解密、异地备份或生产磁盘改善。

当前剩余：

源码与合同：V6_BO/scripts/audit-delivery-footprint.py; V6_BO/scripts/build-fayo-static.js

原测试：见本项既有范围回执；未据缺少测试路径新建占位测试。

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-lightweight-20261202/README.md

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B40 · 依赖治理

**本轮判定：完整证据不足；原登记：黄。**

原目标：固定可信版本及校验值，检查许可证、漏洞、安装脚本和兼容性；不执行未知远程安装脚本。

已有成果与判定依据：已有固定候选/依赖清单和本地锁，原manager明确库存不等于许可/运行认证。全部实际依赖与传递链的版本、完整性、许可、漏洞及数据/模型权利缺完整逐项证据。

原入口/消费线索：已有固定候选/依赖清单和本地锁，原manager明确库存不等于许可/运行认证。全部实际依赖与传递链的版本、完整性、许可、漏洞及数据/模型权利缺完整逐项证据。

当前剩余：全部适用依赖/传递链固定版本、哈希、许可证、漏洞审查及数据/模型用途权利对账。 原任务书明确包含安装脚本与兼容性，不能遗漏。

源码与合同：V6_BO/requirements-research-sources.txt; V6_BO/requirements-six-photo-sources.txt; V6_BO/config/intelligence-skills.json

原测试：V6_BO/tests/runtime-dependency-audit.test.js; V6_BO/tests/skills-manager.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

### 组B05 · 安全运维及发布

#### B41 · 权限治理

**本轮判定：继承原范围验收；原登记：绿。**

原目标：最小权限、网络访问白名单、隔离执行，禁止第三方技能自动获得部署、通知或真实交易权限。

已有成果与判定依据：原受限私密读取、路径隔离、未授权HTTP/worker拒绝及不授予生产写/外发已登记通过。当前隔离恢复安全反例和工作区权限回归保留，不当作B12第三方OS沙箱。

原入口/消费线索：原受限私密读取、路径隔离、未授权HTTP/worker拒绝及不授予生产写/外发已登记通过。当前隔离恢复安全反例和工作区权限回归保留，不当作B12第三方OS沙箱。

当前剩余：

源码与合同：V6_BO/src/core/bounded-evidence-json.js; V6_BO/src/core/security-lifecycle-evidence.js; V6_BO/scripts/advanced-safety-operations.js

原测试：V6_BO/tests/advanced-safety-operations.test.js; V6_BO/tests/bounded-evidence-json.test.js; V6_BO/tests/research-workspace-http.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B42 · 凭据保护

**本轮判定：继承原范围验收；原登记：绿。**

原目标：Token、私钥、Webhook、访问码及身份绑定等只由现有安全配置管理，不输出明文、不写入仓库或日志。

已有成果与判定依据：原凭据可见性审计、白名单trace和受限证据输入已登记通过。当前拒绝/日志不泄露回执和生产保护响应边界保留；本审查未读或外发私密值。

原入口/消费线索：原凭据可见性审计、白名单trace和受限证据输入已登记通过。当前拒绝/日志不泄露回执和生产保护响应边界保留；本审查未读或外发私密值。

当前剩余：

源码与合同：V6_BO/src/core/bounded-evidence-json.js; V6_BO/scripts/audit-password-visibility.js; V6_BO/src/core/runtime-trace.js

原测试：V6_BO/tests/runtime-trace.test.js; V6_BO/tests/advanced-safety-operations.test.js; V6_BO/tests/ui-login-gate-redesign.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B43 · 零费用门禁

**本轮判定：完整证据不足；原登记：黄。**

原目标：收费接口、积分充值、付费模型、付费订阅、增加服务器配置及费用不明确的服务一律禁用。

已有成果与判定依据：skill-zero-cost-gate明示候选计划边界，source-commercial-evidence明示未独立验证且不授予权限；本轮无新费用不能证明全部运行调用点收费/过期/超额强制拦截。

原入口/消费线索：skill-zero-cost-gate明示候选计划边界，source-commercial-evidence明示未独立验证且不授予权限；本轮无新费用不能证明全部运行调用点收费/过期/超额强制拦截。

当前剩余：全部原运行调用点对收费、未知费用、过期授权、超额请求的强制拦截及原权利证据。

源码与合同：V6_BO/src/core/source-commercial-evidence.js; V6_BO/src/core/skill-zero-cost-gate.js; V6_BO/scripts/skills-manager.js

原测试：V6_BO/tests/skills-manager.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### B44 · 健康监控

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：记录实际业务链路、原始数据时效、任务进度、失败原因及资源状态，不把HTTP 200等同于业务正常。

已有成果与判定依据：50治理/20健康映射与只读报告明确SOURCE_PRESENT_UNVERIFIED，源码数量不是业务健康。生产16API可达但14锁页，20域真实正文/回执未取得。

原入口/消费线索：50治理/20健康映射与只读报告明确SOURCE_PRESENT_UNVERIFIED，源码数量不是业务健康。生产16API可达但14锁页，20域真实正文/回执未取得。

当前剩余：原20健康域真实业务回执、缺证/失效状态和运行版本；HTTP200不替代。

源码与合同：V6_BO/scripts/system-governance.js; V6_BO/scripts/audit-data-source-readiness.js; V6_BO/src/core/system-readiness.js; V6_BO/src/core/runtime-acceptance.js

原测试：V6_BO/tests/system-governance.test.js; V6_BO/tests/system-readiness.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### B45 · 故障隔离

**本轮判定：继承原范围验收；原登记：绿。**

原目标：单个技能、供应商或研究任务异常不得拖垮核心服务；无有效数据的相关输出安全停止。

已有成果与判定依据：原实际Worker异常、诊断写失败、退出后释放及后继任务成功已登记通过；原风险专用槽当前回归存在。保持工程隔离范围，不认证生产长期不重启。

原入口/消费线索：原实际Worker异常、诊断写失败、退出后释放及后继任务成功已登记通过；原风险专用槽当前回归存在。保持工程隔离范围，不认证生产长期不重启。

当前剩余：

源码与合同：V6_BO/src/research/market-recovery.js; V6_BO/src/research/shortline-runtime.js; V6_BO/src/server/worker-admission-budget.js; V6_BO/src/core/system-readiness.js

原测试：V6_BO/tests/cloud-worker-failure-isolation.test.js; V6_BO/tests/worker-admission-budget.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B46 · 自动恢复

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：有限次数重试、备用源切换、任务恢复及异常隔离；严重故障保留证据并按授权处理。

已有成果与判定依据：warmDetails先持久化再发布、失败保旧/重试/零值/副本不落盘已修且已有原回归。现场仍partial，三级实际恢复和带外恢复未闭环，不重复修改已修顺序。

原入口/消费线索：warmDetails先持久化再发布、失败保旧/重试/零值/副本不落盘已修且已有原回归。现场仍partial，三级实际恢复和带外恢复未闭环，不重复修改已修顺序。

当前剩余：原真实三级故障/恢复和严重故障门禁、完整数据恢复及带外入口，绑定实际运行源。

源码与合同：V6_BO/src/research/market-recovery.js; V6_BO/scripts/paper-recover.js; V6_BO/src/core/stock-observation-queue.js

原测试：V6_BO/tests/market-recovery-detail-commit.test.js; V6_BO/tests/intelligent-resource-recovery-boundaries.test.js; V6_BO/tests/paper-recovery.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### B47 · 发布治理

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：保持唯一有效正式发布责任主体及签名、审计和验收门禁，不恢复旧发布通道或新增竞争发布任务。

已有成果与判定依据：原owner=retired和旧自动发布关闭已有；原说明明确不等于终止冻结事务或撤权。生产server字节不同于基线，正式签名发布/在途事务清空/准确运行源读回仍缺。

原入口/消费线索：原owner=retired和旧自动发布关闭已有；原说明明确不等于终止冻结事务或撤权。生产server字节不同于基线，正式签名发布/在途事务清空/准确运行源读回仍缺。

当前剩余：旧托管journal/锁/定时器永久退役及授权撤销、唯一正式签名发布和在途事务门禁、运行身份。

源码与合同：V6_BO/config/repository-auto-update-owner.json; V6_BO/src/core/release-provenance.js

原测试：V6_BO/tests/workbuddy-readonly-audit.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-legacy-publisher-retirement-20261204/README.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### B48 · 版本治理

**本轮判定：继承原范围验收；原登记：绿。**

原目标：代码、依赖、配置、策略、数据契约及验收证据可追踪，记录实际运行SHA及版本。

已有成果与判定依据：#832原learnall、模型缓存/融合/生产信号/journal绑定源码/配置/目标/合同，八个原标题匹配当前TAP。旧归档身份和未知不改，同版本串不当同源码。

原入口/消费线索：#832原learnall、模型缓存/融合/生产信号/journal绑定源码/配置/目标/合同，八个原标题匹配当前TAP。旧归档身份和未知不改，同版本串不当同源码。

当前剩余：

源码与合同：V6_BO/src/core/release-provenance.js; V6_BO/src/core/signal-evidence-chain.js; V6_BO/config/intelligence-skills.json; V6_BO/config/data-source-registry-2026.json; V6_BO/server.js; V6_BO/src/core/signal-rule-manifest.js; V6_BO/src/core/production-signal-journal.js

原测试：V6_BO/tests/fayo-b48-version-binding.test.js; V6_BO/tests/signal-rule-manifest.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/NEXT_TEN_20261207_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/B18-B34-B48-local-acceptance.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### B49 · 回滚机制

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：演练代码和配置回滚；数据结构变更须有兼容及恢复方案，不覆盖运行期间新增有效业务数据。

已有成果与判定依据：设置回滚脚本明确仅配置/access字节，fullAccountSchemaVerified、actualContainerLifecycleVerified、productionVerified均false。加密备份隔离恢复亦有覆盖限制，尚无完整新版业务恢复并保留新增合法数据的现场闭环。

原入口/消费线索：设置回滚脚本明确仅配置/access字节，fullAccountSchemaVerified、actualContainerLifecycleVerified、productionVerified均false。加密备份隔离恢复亦有覆盖限制，尚无完整新版业务恢复并保留新增合法数据的现场闭环。

当前剩余：可信独立版本完整业务隔离恢复/回滚，逐项保留更新期间新增账户/设置/授权/研究/通知，现场完整生命周期回执。

源码与合同：V6_BO/scripts/fayo-settings-rollback-rehearsal.js; V6_BO/src/core/authority-audit-backup.js; V6_BO/scripts/advanced-safety-operations.js

原测试：V6_BO/tests/advanced-safety-operations.test.js; V6_BO/tests/settings-continuity-audit.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### B50 · 统一验收

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：每项能力必须有真实证据，明确区分代码完成、离线通过、影子验证、生产启用及生产实测。

已有成果与判定依据：准确合并同树完整原生/浏览器工程门禁已通过且本次不重跑；50源码映射存在。统一验收仍需分项业务、正式运行源、资源和费用实证，不能由全量CI代替。

原入口/消费线索：准确合并同树完整原生/浏览器工程门禁已通过且本次不重跑；50源码映射存在。统一验收仍需分项业务、正式运行源、资源和费用实证，不能由全量CI代替。

当前剩余：原101项分项静态/离线/运行/生产证据与实际业务、正式版本、资源及费用；本表未完条件不删除。

源码与合同：V6_BO/scripts/system-governance.js; V6_BO/scripts/audit-fayo-integration-gates.js; V6_BO/src/core/runtime-acceptance.js; V6_BO/src/core/system-readiness.js

原测试：V6_BO/tests/system-governance.test.js; V6_BO/tests/ci-smart-acceptance.test.js

证据：V6_BO/config/system-governance.json; docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

### 组C01 · 行情与市场联动

#### L01 · 行情→所有卡片

**本轮判定：完整证据不足；原登记：黄。**

原目标：统一发布当前行情，消费者使用相同版本。

已有成果与判定依据：存在统一发布及多个独立历史缓存合同，不能仅由共享首页两端同源推断全卡片同步。未复现新的动态失败；缺的是原全范围验收证据。

原入口/消费线索：行情/扫描发布 → marketDisplaySnapshots、marketResponseSnapshots、closingCardSnapshots → state/mobile/各池卡片；分别以行情发布与扫描完成触发。已存扫描代次在重启、行数限制和板块投影下稳定；失败保留原值及原日，不取得交易权限。

当前剩余：原 L01 的当前行情所有卡片仍缺完整消费者清单及同一代次逐卡对账；L38 的共享 state/mobile 证明不自动等于所有独立池/扫描/缓存都使用同版本。

源码与合同：V6_BO/server.js; V6_BO/src/core/market-response-snapshot.js; V6_BO/src/core/market-display-snapshot.js; V6_BO/src/core/closing-card-snapshot.js; V6_BO/src/core/dashboard-view.js

原测试：V6_BO/tests/market-response-snapshot.test.js; V6_BO/tests/intelligent-linkage-auction-risk-publication.test.js; V6_BO/tests/fayo-shared-authority-http.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### L02 · 行情→数据核验

**本轮判定：完整证据不足；原登记：黄。**

原目标：异常报价触发必要的独立来源核验。

已有成果与判定依据：核验工具可用与异常自动触发是不同的验收事实；此轮只读未新增反例或修复。

原入口/消费线索：扫描快照标记同身份矛盾副本；server.checkStockQuote 调用原独立多源核验，sampleDecisionCrossChecks 每 30 秒轮询当前候选及原手动 HTTP 入口。核验保留供应商原时点、接收时点、15 秒有效性、单飞/冷却，结果只作研究诊断。

当前剩余：未找到且现有证据未证明“异常报价事件 → 必要的独立来源核验”自动触发闭环；定时抽样/手动查价不能直接替代该触发要求。；原实时独立市场核验条件未由当前只读供数证明满足。

源码与合同：V6_BO/server.js; V6_BO/src/core/market-response-snapshot.js; V6_BO/src/core/quote-cross-check.js; V6_BO/src/core/multi-source-price-consensus.js

原测试：V6_BO/tests/market-response-snapshot.test.js; V6_BO/tests/quote-cross-check.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### L03 · 行情→风控

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：符合时效的价格变化触发风险监测。

已有成果与判定依据：工程机制已有较完整实跑证据；保留原现场条件，不能因缺现场回执认定还需开发或直接转绿。

原入口/消费线索：原主实例 5 秒 risk-participation/计划观察 → 原账户、报价及 planObserver → 持久派生风险/通知候选；同一计划和持仓批次绑定，报价必须在原 15 秒窗口且不早于冻结/触发。重复观察按原触发身份和通知预留去重；失效/角色变化不形成新风险依据。

当前剩余：原矩阵保留的真实行情自动触发及独立风险执行器现场回执未取得；现有受控原服务测试不证明自然盘中执行。

源码与合同：V6_BO/server.js; V6_BO/src/server/risk-workbench-runtime.js; V6_BO/src/core/paper-plan-observer.js; V6_BO/src/core/risk-workbench.js

原测试：V6_BO/tests/paper-plan-observer.test.js; V6_BO/tests/risk-workbench-runtime-notifications.test.js; V6_BO/tests/risk-workbench-http.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### L04 · 行情→模拟盘

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：仅向通过现有成交门禁的流程提供价格证据。

已有成果与判定依据：没有发现本项新的准确基线反例；属于已具备工程证据、原自然日/私密现场事实仍待核。

原入口/消费线索：原自动/手动模拟流程 → paper-application-service 的原成交门禁 → createFillEvidence → 原订单/账户原子写入；原报价身份、时间、未复权口径、停牌/价格限制/资金/参与率/风险独立检查；重复成交 ID 幂等、冲突拒绝，旧封存记录保留。

当前剩余：原矩阵明确保留的实际模拟账本全部门禁及交易日自然回执未由本次只读生产证据满足；隔离账户不冒充生产私密账本。

源码与合同：V6_BO/server.js; V6_BO/src/core/paper-application-service.js; V6_BO/src/core/paper-plan-entry-check.js; V6_BO/src/core/paper-fill-evidence.js; V6_BO/src/core/paper-ledger-reconciliation.js

原测试：V6_BO/tests/paper-application-service.test.js; V6_BO/tests/paper-plan-entry-check.test.js; V6_BO/tests/paper-fill-evidence.test.js; V6_BO/tests/paper-execution-observed-price.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### L05 · 大盘→策略

**本轮判定：继承原范围验收；原登记：绿。**

原目标：提供有效市场环境，研究策略适用条件。

已有成果与判定依据：现有正式登记的原工程范围与证据一致；本轮未重复运行测试。真实供应商全覆盖、生产上线及独立收益增益仍不是该既有工程绿色的认证内容。

原入口/消费线索：原双扫描器 → prepareStrategyResearch → 原多策略研究/固定与动态影子比较；同市场时点、唯一证券覆盖、同成本风险/时间点股票池约束，缺项和未来/冲突拒绝，不改正式评分和权重。

当前剩余：

源码与合同：V6_BO/src/strategy/universe-scanner.js; V6_BO/src/strategy/research-v2-universe-scanner.js; V6_BO/src/core/strategy-ensemble-research.js; V6_BO/src/core/multi-strategy-engine.js; V6_BO/src/core/eight-core-opportunity-review.js; V6_BO/src/strategy/walk-forward-policy-adapter.js

原测试：V6_BO/tests/strategy-ensemble-research.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### L06 · 大盘→风险

**本轮判定：继承原范围验收；原登记：绿。**

原目标：产生系统性风险观察，避免未经验证的因果结论。

已有成果与判定依据：现有正式登记的原工程范围与证据一致；本轮未重复运行测试。盘中现场与生产部署仍独立未认证。

原入口/消费线索：原市场冲击证据 → market-shock-learning-gate → 原因子健康/研究链/规则前向审计；根/宽度/指数声明冲突拒绝，系统性风险仅观察、不推因果，失败/损失样本保留。

当前剩余：

源码与合同：V6_BO/src/core/market-shock-learning-gate.js; V6_BO/src/core/factor-health.js; V6_BO/src/core/eight-point-research-pipeline.js; V6_BO/src/strategy/public-rule-forward-audit.js

原测试：V6_BO/tests/market-shock-learning-gate.test.js; V6_BO/tests/market-shock-promotion-guard.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### L07 · 板块→个股

**本轮判定：完整证据不足；原登记：黄。**

原目标：把已核验板块变化关联至有效成分股。

已有成果与判定依据：源码和测试证明能拒绝已声明的矛盾，尚不足证明原“已核验板块变化 → 有效成分股”全链。未以几个代表策略替代原范围。

原入口/消费线索：原板块研究输入 → evaluateLinkage → 双扫描器和研究池；按证券/交易日/源时点/成员声明/覆盖拒绝错配，负面与未知保留，不改变原策略分或正式候选门槛。

当前剩余：原有效成分的来源/生效区间到实际股票消费的完整正向证据未齐；现有 optional sector 字段与声明成员核对不能证明全部原策略已核验成分有效期。

源码与合同：V6_BO/src/strategy/market-sector-pattern-linkage.js; V6_BO/src/strategy/universe-scanner.js; V6_BO/src/strategy/research-v2-universe-scanner.js; V6_BO/src/strategy/research-context-evidence.js

原测试：V6_BO/tests/market-sector-pattern-linkage.test.js; V6_BO/tests/intelligent-linkage-batch-constituent-pool-candidate.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### L08 · 个股→板块

**本轮判定：继承原范围验收；原登记：绿。**

原目标：研究异动贡献；采用独立聚合事件，避免与07循环。

已有成果与判定依据：现有正式登记的原工程范围与证据一致；本轮未重复运行测试。保留声明等权代理、全市场成分许可/覆盖及实际贡献未认证边界。

原入口/消费线索：原一次行情快照 → 独立 sector-breadth 聚合 → daily-sector-strength；冻结成员哈希/原报价/范围，真实临时磁盘幂等与失败保旧，不回写个股排名、不与 L07 循环。

当前剩余：

源码与合同：V6_BO/src/core/live-market-research.js; V6_BO/src/core/sector-breadth-market-bridge.js; V6_BO/src/strategy/daily-sector-strength.js

原测试：V6_BO/tests/sector-breadth-market-bridge.test.js; V6_BO/tests/intelligent-linkage-sector-attention-tracking.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### L09 · 题材→龙头

**本轮判定：完整证据不足；原登记：黄。**

原目标：根据可追溯依据识别和跟踪核心候选。

已有成果与判定依据：不能由 sector phase 和单次 observed-leading-return 直接宣布完整核心跟踪验收；缺证不等于必须另建跟踪系统。

原入口/消费线索：原冻结板块历史 → prepareSectorRotationResearch/bindSectorRotationResearch → 双扫描器角色观察；绑定成员哈希、分类版本、三/五交易日窗口及领涨引用，平局不强选唯一龙头，旧无成员明细保持未知角色。

当前剩余：原真实题材成员和核心候选持续跟踪的逐对象档案/消费回执未齐；三/五日板块强弱描述不能直接替代核心候选的长期跟踪证明。

源码与合同：V6_BO/src/strategy/sector-rotation-history.js; V6_BO/src/strategy/universe-scanner.js; V6_BO/src/strategy/research-v2-universe-scanner.js; V6_BO/src/core/sector-breadth-market-bridge.js

原测试：V6_BO/tests/sector-rotation-history.test.js; V6_BO/tests/intelligent-linkage-sector-attention-tracking.test.js; V6_BO/tests/intelligent-linkage-batch-constituent-pool-candidate.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### L10 · 龙头→题材

**本轮判定：继承原范围验收；原登记：绿。**

原目标：更新题材延续性观察，不重复触发09同轮计算。

已有成果与判定依据：现有正式登记的原工程范围与证据一致；本轮未重复运行测试。没有认证真实长期效果或因果贡献。

原入口/消费线索：原顺序两次已存在快照 → compareSectorPath → 题材延续观察；同日/同源/同成员/前向原时点配对、独立领导变化代理和证据 hash，不反向触发 L09 重算。

当前剩余：

源码与合同：V6_BO/src/core/live-market-research.js; V6_BO/src/core/recent-market-expansion.js; V6_BO/src/core/adjacent-market-path-review.js; V6_BO/src/core/market-phenomenon-review.js

原测试：V6_BO/tests/fayo-adjacent-path-and-sector-transition.test.js; V6_BO/tests/recent-market-expansion-integration.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

### 组C02 · 资金新闻财务联动

#### L11 · 资金→板块

**本轮判定：完整证据不足；原登记：黄。**

原目标：使用统一口径研究板块资金变化。

已有成果与判定依据：已有机制较多，当前没有新增动态失败；只读审查未取得能关闭原剩余范围的完整证据包。

原入口/消费线索：原行情资金字段 → fundsObservationView → opportunity-study/marketFrame 板块分组；相同源/方法才汇总，CNY、原源时点/接收时间、证券一致性及撤回门禁共享；真实零/负数保留，缺项不补零。

当前剩余：原板块有效范围及实际独立供数到全部板块消费者的完整对照回执仍缺；现有原生局部门禁不替代原全路径验收。

源码与合同：V6_BO/src/server/opportunity-study.js; V6_BO/src/core/opportunity-visuals.js; V6_BO/src/core/quote-observation-view.js

原测试：V6_BO/tests/funds-linkage-integrity.test.js; V6_BO/tests/fayo-market-funds-scoring-eligibility.test.js; V6_BO/tests/intelligent-linkage-review-funds-risk.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### L12 · 资金→个股

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：补充个股资金异常证据。

已有成果与判定依据：本项工程已有直接消费者及回归，剩余主要是原真实接口证据；不能把未知源时点替换成刷新时间后结案。

原入口/消费线索：原个股资金字段/连续监控 → fundsObservationView → dashboard、持仓和投资助理；供应商时钟与本地接收估计明确区分，错股/混单位/冲突/撤回/断档不能形成当前异常支持，历史值保留来源。

当前剩余：原个股真实资金接口的时点、授权和异常来源回执未齐；当前生产只读快照不能认证供应商资金字段或独立来源。

源码与合同：V6_BO/src/core/quote-observation-view.js; V6_BO/src/core/dashboard-view.js; V6_BO/holdings.js; V6_BO/src/core/investment-assistant-message.js

原测试：V6_BO/tests/funds-linkage-integrity.test.js; V6_BO/tests/funds-monitor-continuity.test.js; V6_BO/tests/fayo-third-batch-quote-funds.test.js; V6_BO/tests/quant-assistant-funds-contract.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### L13 · 资金→策略

**本轮判定：完整证据不足；原登记：黄。**

原目标：向策略提供明确时点与有效范围的资金证据。

已有成果与判定依据：当前可验证的是共享合同和部分实际消费者，不把函数存在或全量 CI 成功数当作原完整策略范围证据。

原入口/消费线索：原候选/信号及行情授权 → opportunity-radar → fundsObservationView.analysisEligible 资金研究证据；源方法/单位/源时间/范围明确，未达门禁不作为当前策略支持，原信号身份与撤回历史保留。

当前剩余：原真实策略条件使用资金证据的全范围、覆盖和独立验证回执仍缺；共享 view 合格不自动证明所有实际策略条件正确消费。

源码与合同：V6_BO/src/server/opportunity-radar.js; V6_BO/src/core/quote-observation-view.js; V6_BO/src/core/signal-evidence-chain.js

原测试：V6_BO/tests/funds-linkage-integrity.test.js; V6_BO/tests/intelligent-linkage-review-funds-risk.test.js; V6_BO/tests/fayo-third-batch-quote-funds.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### L14 · 新闻→题材

**本轮判定：继承原范围验收；原登记：绿。**

原目标：事件去重并识别潜在催化，区分事实与推断。

已有成果与判定依据：现有正式登记的原工程范围与证据一致；本轮未重复运行测试。标题或同正文多引用不被认证为独立来源或真实因果催化。

原入口/消费线索：原指数窗口事件 → createIndexNewsInvestigator(S.news/原准入/板块) → 新闻题材调查；保留原文/修订时点、正文指纹去重、反证及事实/推断分离，归档失败关闭。

当前剩余：

源码与合同：V6_BO/server.js; V6_BO/src/core/index-news-association.js; V6_BO/src/core/index-window-research.js

原测试：V6_BO/tests/index-news-association.test.js; V6_BO/tests/intelligent-linkage-event-review-boundaries.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### L15 · 政策→行业

**本轮判定：继承原范围验收；原登记：绿。**

原目标：跟踪政策来源、生效时间和可能影响范围。

已有成果与判定依据：现有正式登记的原工程范围与证据一致；本轮未重复运行测试。不认证政策因果或全部行业实际效果。

原入口/消费线索：原政策来源/修订记录 → policyStudy → deep-research-evidence；保留政策 ID、原生效日期/阶段和行业影响研究范围，源修订/迟到/撤回/未来结果降级未知。

当前剩余：

源码与合同：V6_BO/src/core/deep-research-evidence.js; V6_BO/src/core/fayo-policy-macro-study.js

原测试：V6_BO/tests/fayo-policy-macro-study.test.js; V6_BO/tests/intelligent-linkage-event-review-boundaries.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### L16 · 公告→风控

**本轮判定：完整证据不足；原登记：黄。**

原目标：识别减持、监管问询、重大风险等可核验事件。

已有成果与判定依据：源码明确使用“公告标题包含风险类词语，正文及影响尚待核实”；不能把线索解释为已核实减持/问询/重大风险事件。

原入口/消费线索：原 CNINFO 文档引用/公告标题 → issuer-event-linkage → 双扫描器/holding-signal-evidence；保留 URL、原发布时间/可知时点、修订/撤回，幂等文档键区分冲突；标题分类只标 risk-clue 并明确正文和影响待核。

当前剩余：原可核验公告正文到风险事实的完整证据仍缺；独立风险审批与实际通知也未由后续同 scope 回执关闭。

源码与合同：V6_BO/src/strategy/issuer-event-linkage.js; V6_BO/src/strategy/holding-signal-evidence.js; V6_BO/src/strategy/universe-scanner.js; V6_BO/src/strategy/research-v2-universe-scanner.js

原测试：V6_BO/tests/issuer-event-linkage.test.js; V6_BO/tests/intelligent-linkage-review-funds-risk.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### L17 · 财报→个股

**本轮判定：继承原范围验收；原登记：绿。**

原目标：新报告发布或修订后更新受影响的基本面分析。

已有成果与判定依据：现有正式登记的原工程范围与证据一致；本轮未重复运行测试。L18 财务风险漏消费及原 typed 风险披露反例单独保留，不据 L17 的报告更新验收宣称完整财务排雷已通过。

原入口/消费线索：新报告/修订原 bytes → 最新整份 F10 回执 → 决策/选股/演进财务消费者及原 HTTP/worker/nova；同 cutoff、缺项不借旧期、原报撤回/错股/字节变化拒绝，冻结旧结果保留。

当前剩余：

源码与合同：V6_BO/src/core/decision-evidence.js; V6_BO/src/server/decision-financial-cache.js; V6_BO/src/core/evolution-market-evidence.js; V6_BO/src/core/research-evidence-bundle.js; V6_BO/server.js

原测试：V6_BO/tests/fayo-l17-financial-linkage.test.js; V6_BO/tests/evolution-market-evidence.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/L17-local-receipt.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/integrated-L17-source-receipt-20261207.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### L18 · 财务排雷→选股

**本轮判定：已证实验收失败；原登记：黄。**

原目标：共享财务风险证据；缺失不等于无风险。

已有成果与判定依据：使用已保存的准确基线隔离原路径反例，不是生产行情认证。实际失败可定位到财务风险证据未进入该完整候选；不扩大到所有财务规则或新增评分方案。

原入口/消费线索：原 raw 财报+冻结档案 → 原逐文件哈希校验 financial reader → 原完整候选 buildDecisionCenter；同份输入可被原 financialHealth 识别风险，但候选只消费 fundamentalEvidence。

当前剩余：准确 826 基线受控完整候选反例：cardCount=1、plan.complete=true、fundamental.score=100、council.support/assessed=4/4；同财务原 financialHealth 有高负债、现金支持偏弱、负经营现金和保留意见四类风险，而 card.financialHealth=null。；原共享财务排雷的消费验收失败；本轮未修复、未运行新增 HTTP/浏览器链。

源码与合同：V6_BO/src/core/decision-evidence.js; V6_BO/src/core/decision-center.js; V6_BO/src/core/evolution-market-evidence.js; V6_BO/src/core/research-evidence-bundle.js

原测试：V6_BO/tests/decision-evidence.test.js; V6_BO/tests/decision-evidence-integration.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_COUNTEREXAMPLES.json

下一动作：保留原反例和失败日志；验收交付后处理已证实的原缺口，并按实际影响复验。

#### L19 · 竞价→盘中追踪

**本轮判定：完整证据不足；原登记：黄。**

原目标：保存竞价时点信号并验证后续表现。

已有成果与判定依据：缺的是原后续消费和运行证明；不能由开盘价核对直接宣布盘中追踪完成，也不能把未来收盘重算当当时信号。

原入口/消费线索：原竞价缓存/公开分钟读取及当日未复权开盘 → attachAuctionObservation → 原股票/日 K 的 auctionGap/auctionEvidence；同证券/日/09:25 截点，错股分钟/重复/未来收盘不回填。

当前剩余：未取得原“保存竞价时点信号 → 后续盘中跟踪与表现验证”的完整冻结/任务/结果档案链；现有 attachment 仅证明竞价幅度证据。；原真实 09:25 归档及自然后续盘中表现回执仍缺。

源码与合同：V6_BO/src/research/shortline-v6-data.js; V6_BO/src/research/shortline-auction-observation.js; V6_BO/src/research/auction-display.js

原测试：V6_BO/tests/shortline-auction-observation.test.js; V6_BO/tests/intelligent-linkage-auction-risk-publication.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### L20 · 涨停池→题材研究

**本轮判定：继承原范围验收；原登记：绿。**

原目标：利用同日期、同范围的有效专题数据。

已有成果与判定依据：现有正式登记的原工程范围与证据一致；本轮未重复运行测试。受控原服务证据没有伪称真实市场供数或生产部署。

原入口/消费线索：同日同范围原涨停池 → 完整范围档案 → 原主题分组/分类/归因/角色消费者；HTTP、源修订/前日撤回、持久重启与双端均保留原日期/来源/范围，fallback 不借另一总体分类。

当前剩余：

源码与合同：V6_BO/src/core/close-review-evidence.js; V6_BO/src/core/public-market-context.js; V6_BO/src/core/linked-market-intelligence.js; V6_BO/public/nova/close-review.js

原测试：V6_BO/tests/intelligent-linkage-theme-scope-receipts.test.js; V6_BO/tests/intelligent-linkage-theme-http.test.js; V6_BO/tests/intelligent-linkage-pool-retraction-fallback.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/l20-l21-local-receipt.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/integrated-theme-static-local-receipt.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

### 组C03 · 策略选股模拟盘联动

#### L21 · 炸板→风险研究

**本轮判定：继承原范围验收；原登记：绿。**

原目标：研究题材退潮风险，不直接认定必然下跌。

已有成果与判定依据：现有正式登记的原工程范围与证据一致；本轮未重复运行测试。没有推导必然下跌或认证真实自然日风险效果。

原入口/消费线索：原同批 broken/poolPair → 原题材风险观察；混批/缺池/重叠/错域/撤回/过期取消比率支持，保留事实/来源/原时点及未知分类，不推必跌。

当前剩余：

源码与合同：V6_BO/src/core/close-review-evidence.js; V6_BO/src/core/public-market-context.js; V6_BO/src/core/linked-market-intelligence.js; V6_BO/public/nova/close-review.js

原测试：V6_BO/tests/intelligent-linkage-theme-scope-receipts.test.js; V6_BO/tests/intelligent-linkage-theme-http.test.js; V6_BO/tests/intelligent-linkage-pool-retraction-fallback.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/l20-l21-local-receipt.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/integrated-theme-static-local-receipt.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### L22 · 策略→股票池

**本轮判定：继承原范围验收；原登记：绿。**

原目标：归档带版本、依据和时间的信号。

已有成果与判定依据：现有正式登记的原工程范围与证据一致；本轮未重复运行测试。生产全策略自然日供数和后续收益没有由夹具认证。

原入口/消费线索：原策略/双扫描器 → 信号版本/配置/规则与原时点投影 → freezeSignals/createSixLinkageRunner 真实持久档案；重启、重放、篡改/倒序/并发拒绝，旧历史和权限不变。

当前剩余：

源码与合同：V6_BO/src/strategy/signal-pool-lifecycle.js; V6_BO/src/strategy/universe-scanner.js; V6_BO/src/strategy/research-v2-universe-scanner.js; V6_BO/src/core/six-linkage-research-runner.js

原测试：V6_BO/tests/signal-pool-holding-linkage.test.js; V6_BO/tests/intelligent-linkage-signal-identity-closeout.test.js; V6_BO/tests/six-linkage-persistence.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### L23 · 股票池→观察监控

**本轮判定：已证实验收失败；原登记：黄。**

原目标：按明确规则生成去重的观察任务，不擅自改用户自选配置。

已有成果与判定依据：只将已执行的一个原发布出口反例判为实际失败；不声称所有池均已动态验证。新增测试/helper 留在旧工作树，未进入本次干净基线；产品尚未修复。

原入口/消费线索：当前实际原接线只有推荐 pushAll 尝试 → queuePushedStockObservations → 原 queue/monitor/worker；opt-in、主实例、授权 epoch、指定股/源/未复权及封存状态检查已存在，队列/档案按原身份去重，不更改用户自选。

当前剩余：准确 826 基线隔离原 refreshStrategyCards 无推送发布实际产出 1 行，而原状态 HTTP 观察队列 0→0；首轮期望去重观察意图的测试 1 fail/0 skip。；原全部股票池无推送自动触发未闭环，不能用推送链或一个已覆盖池代替全部原范围；自然日回执仍未知。

源码与合同：V6_BO/server.js; V6_BO/src/core/stock-observation-queue.js; V6_BO/src/core/stock-observation-monitor.js; V6_BO/src/server/stock-observation-job.js; V6_BO/src/core/stock-observation-research.js

原测试：V6_BO/tests/stock-observation-queue.test.js; V6_BO/tests/stock-observation-monitor.test.js; V6_BO/tests/intelligent-linkage-automatic-research-authority.test.js; V6_BO/tests/stock-observation-authority-http.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_COUNTEREXAMPLES.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/L23_FIRST_COUNTEREXAMPLE.tap

下一动作：保留原反例和失败日志；验收交付后处理已证实的原缺口，并按实际影响复验。

#### L24 · 选股→AI研究

**本轮判定：完整证据不足；原登记：黄。**

原目标：仅对需要深入分析的候选启动免费且授权的研究任务。

已有成果与判定依据：保留原可用机制及权限边界，未据名称“自动研究”直接结案，也未要求另建 AI 服务。 原书允许无免费模型时沿用既有规则，缺口不是必须新增外部AI。

原入口/消费线索：原候选财务后台、推送观察及编辑者 automatic-evidence 读取复用原工作器/分析；启动前显式授权、主实例、预算/单飞，归档同股同源同截止时点；未知/撤回不得成功复用。

当前剩余：尚缺原“仅对需要深入分析的候选”判定到实际免费且授权研究启动的完整触发/筛选回执；手动 GET 或所有推送观察不能直接替代。；原按需候选到零费用且授权研究的完整运行回执未齐；依原1.4第3.3节，无免费授权模型可采用既有规则/研究并明确AI分析未完成，不强制接通外部AI，也不能冒充调用模型。

源码与合同：V6_BO/server.js; V6_BO/src/research/automatic-research.js; V6_BO/src/server/stock-observation-job.js; V6_BO/src/core/stock-observation-monitor.js; V6_BO/src/server/decision-center-background.js

原测试：V6_BO/tests/intelligent-linkage-automatic-research-authority.test.js; V6_BO/tests/automatic-research-and-close.test.js; V6_BO/tests/decision-center-background.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### L25 · 选股→财务排雷

**本轮判定：继承原范围验收；原登记：绿。**

原目标：复用现有财务证据，有新数据才更新。

已有成果与判定依据：现有正式登记的原工程范围与证据一致；本轮未重复运行测试。复用/更新机制不替代 L18 全财务风险消费。

原入口/消费线索：原新财务 bytes/receipt → 按股失效 → 原 worker 文件身份校验 → 决策/条件查询/后台增量；不变档案合并校验与复用，不重复采集；修订/撤回不会保留旧干净分。

当前剩余：

源码与合同：V6_BO/src/server/decision-financial-cache.js; V6_BO/src/core/decision-evidence.js; V6_BO/src/server/decision-center-background.js; V6_BO/src/core/research-evidence-bundle.js

原测试：V6_BO/tests/fayo-financial-revision-continuation.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/INTEGRATED_833_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/CONTINUATION_833_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### L26 · 选股→风险审查

**本轮判定：完整证据不足；原登记：黄。**

原目标：核验数据质量、信号条件及风险限制。

已有成果与判定依据：未复现本项新的动态失败；本轮只读不能把抽样候选检查扩大成全原始信号验收。

原入口/消费线索：原候选/报价/止损依据/账户快照 → enrichDecisionEvidence.riskEvidence/decision-center → 研究风险分及计划；15 秒、同日同股、原止损来源、账户预算/独立后续成交风控保留，缺项未知。

当前剩余：原全信号入口从候选到风险审查/独立审批链的逐入口消费证明未齐；风险分公式通过不能替代完整审批/限制证据。

源码与合同：V6_BO/src/core/decision-evidence.js; V6_BO/src/core/decision-center.js; V6_BO/src/core/paper-plan-entry-check.js; V6_BO/src/core/common-entry-risk.js

原测试：V6_BO/tests/decision-evidence.test.js; V6_BO/tests/decision-evidence-integration.test.js; V6_BO/tests/paper-plan-entry-check.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### L27 · 选股→模拟盘

**本轮判定：完整证据不足；原登记：黄。**

原目标：只生成候选，按原有模拟流程及权限独立审批/执行。

已有成果与判定依据：只读源码明确 preflight/simulator 不提交订单；不能将离线模拟成功冒充现有受权流程已实际执行。

原入口/消费线索：原策略委托计划 → 只读 preflight → offline simulator，另原服务执行保留原审批/角色/原价/账户门禁；两者均不能由研究候选授予交易权限，重复 ID 按原来源处理。

当前剩余：原实际选股候选到原模拟审批/成交的完整接线证据仍缺；分别测试离线意图和账户服务不能证明两者实际关联身份/授权完整。；原生产接线及真实模拟审批/成交现场回执未满足。

源码与合同：V6_BO/src/core/strategy-paper-intent-plan.js; V6_BO/src/core/paper-execution-preflight.js; V6_BO/src/core/paper-intent-simulator.js; V6_BO/src/core/paper-plan-entry-check.js; V6_BO/src/core/paper-application-service.js; V6_BO/server.js

原测试：V6_BO/tests/strategy-paper-intent-plan.test.js; V6_BO/tests/paper-execution-preflight.test.js; V6_BO/tests/paper-intent-simulator.test.js; V6_BO/tests/paper-plan-entry-check.test.js; V6_BO/tests/paper-application-service.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### L28 · 选股→次日复盘

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：冻结全部真实入选信号并登记后续交易日任务。

已有成果与判定依据：工程链已较完整，原现场条件仍在。保留全部版本与首次独立样本口径，不把同日版本数当不同独立入选，也不自动改原验收范围。

原入口/消费线索：原精选发布后及原 15 秒调度 → daily-pick-runtime → 原 worker freezeBoard/dailyReview → 原私有冻结/后续任务；全部已冻结版本保留，原同日角色/证券首次样本计分母，1/3/5/10/20 交易日目标、缺档有界补采及重试。

当前剩余：原矩阵明确保留的真实生产全部入选、定时任务及自然交易日回执尚未取得；受控 20 日样本不替代真实自然日供数或全部真实入选覆盖。

源码与合同：V6_BO/server.js; V6_BO/src/server/daily-pick-runtime.js; V6_BO/src/server/research-workspace-job.js; V6_BO/src/core/daily-pick-review.js; V6_BO/src/core/pick-review-horizons.js

原测试：V6_BO/tests/daily-pick-review.test.js; V6_BO/tests/intelligent-linkage-daily-window-closeout.test.js; V6_BO/tests/intelligent-linkage-review-funds-risk.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### L29 · 多策略→综合研究

**本轮判定：继承原范围验收；原登记：绿。**

原目标：按统一证券身份合并研究视图，保留各策略独立信号及反证。

已有成果与判定依据：现有正式登记的原工程范围与证据一致；本轮未重复运行测试。没有因为展示综合视图自动改变原策略或授权。

原入口/消费线索：原各策略独立信号与反证 → 同证券综合研究视图 → 双扫描器、归档/日报及原 UI；独立规则版本不折叠成重复赞成，保留来源/反证/界限。

当前剩余：

源码与合同：V6_BO/src/strategy/candidate-rationale.js; V6_BO/src/core/screening-research-context.js; V6_BO/src/core/research-daily-conclusion.js; V6_BO/src/strategy/universe-scanner.js; V6_BO/src/strategy/research-v2-universe-scanner.js

原测试：V6_BO/tests/candidate-rationale.test.js; V6_BO/tests/research-explanation-projection.test.js; V6_BO/tests/research-explanation-ui.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/L29-814-acceptance-receipt.json; docs/validation/fayo-intelligence-skills-1.2/L29-816-merged-receipt.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### L30 · 模拟盘→风险监控

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：按私密权限检查持仓、成交、资金及账务异常。

已有成果与判定依据：现有工程证据可以引用，不能为缺私密现场回执重复开发新风险服务或认定原账户已经现场验收。

原入口/消费线索：原 pool/pre 权威账本/有效挂单/逐笔成交/报价 → risk-workbench → 编辑者私密 HTTP 与原主实例派生监控；按账号 epoch、revision、fingerprint 同快照核验，账务/规则/来源异常未知，GET 不写账不交易。

当前剩余：原账户真实风险检查及生产私密权限现场回执仍缺；本次生产只读公开诊断不能替代私密账本核验。

源码与合同：V6_BO/server.js; V6_BO/src/server/risk-workbench-runtime.js; V6_BO/src/core/risk-workbench.js; V6_BO/src/core/effective-risk-evidence.js; V6_BO/src/core/account-equity-evidence.js; V6_BO/src/core/paper-ledger-reconciliation.js

原测试：V6_BO/tests/risk-workbench.test.js; V6_BO/tests/risk-workbench-http.test.js; V6_BO/tests/risk-workbench-account-safety-integration.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

### 组C04 · 复盘学习系统联动

#### L31 · 模拟盘→复盘

**本轮判定：完整证据不足；原登记：黄。**

原目标：区分策略信号、理论收益、成交和真实模拟账务。

已有成果与判定依据：原要求是区分策略信号、理论收益、成交及真实模拟账务；保留原“完整账务核对及真实模拟结算待验”，不把新增净收益公式或新账户系统作为验收要求。

原入口/消费线索：原 dailyReview → pick-execution-evidence/observation-execution-projection 区分理论观察、成交摘要、手工核对净收益；原 shortline-paper-import 已有独立逐笔 FIFO 净结算及工作区 paperBinding，但当前日报 paperReturn 固定 entry-only/unknown、netReturnPct=null。

当前剩余：完整原模拟账务/结算尚未在该日报消费者中核对消费；未取得原计划、账户、逐笔来源身份到日报结算的完整运行证明。；本轮只读没有执行新的结算反例，不能把该源码定位写成动态验收失败；也不能凭当前 snapshot 补造历史可知时点。

源码与合同：V6_BO/src/core/daily-pick-review.js; V6_BO/src/core/pick-execution-evidence.js; V6_BO/src/core/observation-execution-projection.js; V6_BO/src/research/shortline-paper-import.js; V6_BO/src/core/research-interaction-workbench.js; V6_BO/src/core/paper-application-service.js

原测试：V6_BO/tests/daily-pick-review.test.js; V6_BO/tests/pick-execution-evidence-consistency.test.js; V6_BO/tests/paper-execution-reports.test.js; V6_BO/tests/paper-ledger-reconciliation.test.js; V6_BO/tests/fayo-research-discipline-boundaries.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_COUNTEREXAMPLES.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### L32 · 复盘→策略评估

**本轮判定：继承原范围验收；原登记：绿。**

原目标：基于真实后续结果形成有效性证据，不直接改正式权重。

已有成果与判定依据：现有正式登记的原工程范围与证据一致；本轮未重复运行测试。当前重核与保存案例原回验时点在页面分别标明，受控数据不冒充真实自然日收益。

原入口/消费线索：原冻结选择/原20交易日后续 OHLC/执行 → 当前截止重读 → 按规则/协议/策略/来源/口径/五期限只读有效性；撤回重核、失败/缺证分母保留，毛价/人工结算分列、不改权重。

当前剩余：

源码与合同：V6_BO/src/core/daily-pick-review.js; V6_BO/src/core/pick-review-diagnostics.js; V6_BO/src/core/pick-execution-evidence.js; V6_BO/src/server/research-workspace-job.js; V6_BO/public/nova/daily-pick-review.mjs

原测试：V6_BO/tests/fayo-l32-strategy-review-linkage.test.js; V6_BO/tests/fayo-review-receipt-readback.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/L32-local-receipt.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/clarified-review-linkage-source-receipt.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### L33 · 复盘→失败案例库

**本轮判定：继承原范围验收；原登记：绿。**

原目标：保留失败、缺失、未成交及误判样本。

已有成果与判定依据：现有正式登记的原工程范围与证据一致；本轮未重复运行测试。不因当前策略源失效重写保存的原案例事实；不把 L31 未核完的真实模拟结算补造为已结算案例。

原入口/消费线索：原亏损/缺证/未执行及成熟模型反例 → 有界案例索引 → 原筛选/分页/历史页；原计划与执行时钟、模型/输出/知识版本可追溯，撤回/未知保留，不把同股关联说成选股误判。

当前剩余：

源码与合同：V6_BO/src/core/daily-pick-review.js; V6_BO/src/core/pick-review-diagnostics.js; V6_BO/src/core/pick-execution-evidence.js; V6_BO/public/nova/daily-pick-review.mjs

原测试：V6_BO/tests/intelligent-linkage-review-case-index.test.js; V6_BO/tests/fayo-review-receipt-readback.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/LINKAGE_835_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/l33-local-receipt.json; docs/validation/fayo-intelligence-skills-1.2/linkage-closeout-20261207/clarified-review-linkage-source-receipt.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### L34 · 复盘→知识库

**本轮判定：继承原范围验收；原登记：绿。**

原目标：沉淀可追溯、可撤回、按版本管理的研究证据。

已有成果与判定依据：现有正式登记的原工程范围与证据一致；本轮未重复运行测试。不宣称知识条目真实投资有效性或自动晋级。

原入口/消费线索：原成熟预测误差/失败诊断 → 私有受控问题登记 → 原知识版本/引用；真实 HTTP/worker、持久重读/撤回/历史可知时点同链，不另建队列。

当前剩余：

源码与合同：V6_BO/src/core/research-problem-intake.js; V6_BO/src/core/research-workspace.js; V6_BO/src/core/research-interaction-workbench.js; V6_BO/src/core/research-knowledge-index.js; V6_BO/src/server/research-workspace-job.js

原测试：V6_BO/tests/research-knowledge-consumption.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/INTEGRATED_833_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/CONTINUATION_833_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### L35 · 知识库→AI分析

**本轮判定：继承原范围验收；原登记：绿。**

原目标：按决策时点读取当时可知的有效资料。

已有成果与判定依据：现有正式登记的原工程范围与证据一致；本轮未重复运行测试。未授权/未配置不外发，源价格不得由知识引用捏造。

原入口/消费线索：原知识版本/引用 → 原 explain 适配及 automatic-evidence 本地分析 → 同证券/供应商/价格口径/决策截止；撤回/过期/源修订隔离复用，异步返回再次核对，原同类入口逐项盘点。

当前剩余：

源码与合同：V6_BO/src/research/automatic-research.js; V6_BO/src/core/research-interaction-workbench.js; V6_BO/src/core/single-model-interface.js; V6_BO/src/core/research-workspace.js; V6_BO/src/core/research-knowledge-index.js

原测试：V6_BO/tests/research-knowledge-consumption.test.js; V6_BO/tests/automatic-research-knowledge.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/INTEGRATED_833_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/CONTINUATION_833_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### L36 · AI分析→策略研究

**本轮判定：完整证据不足；原登记：黄。**

原目标：输出改进假设，必须离线与影子验证。

已有成果与判定依据：保留原假设与受控实验能力，不新增自动优化，不把“无自动晋级”当作已经完成全部验证。

原入口/消费线索：原成熟诊断/模型反例 → 私有问题假设登记 → bound candidate forecast → 原前向评估；按原模型/问题/输入指纹/证券/日期/期限绑定，重复/未来/修订不凑样本，保留失败、不自动晋级或改正式权重。

当前剩余：原 AI 分析所有入口到改进假设、离线及独立影子验证的完整同范围回执未齐；模型预测误差评估不自动等于策略影子验证。；原独立样本外/影子结果仍未认证，不能用全量测试数代替其业务证据。

源码与合同：V6_BO/src/core/research-problem-intake.js; V6_BO/src/core/model-forward-evaluation.js; V6_BO/src/core/research-workspace.js; V6_BO/src/server/research-workspace-job.js

原测试：V6_BO/tests/fayo-r-research-problem-intake.test.js; V6_BO/tests/model-forward-evaluation.test.js; V6_BO/tests/intelligent-linkage-learning-knowledge.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### L37 · 风险→飞书

**本轮判定：原现场或外部条件待核；原登记：黄。**

原目标：按既有通知权限、通道及去重规则发送。

已有成果与判定依据：代码侧通知规则与去重可引用既有证据；保留真实发送条件而非重开发或擅自发消息。

原入口/消费线索：原风险观察 → 持久通知预留 → 原 pushAll/私密通道 beforeSend → 原网关回执；主实例、用户订阅、限额、授权 epoch、相同原风险事实/报价重核，回调不确定不重复发送，副本/撤回拒绝。

当前剩余：原真实飞书通道及接收端回执未取得；当前授权没有允许为验收擅自外发，受控 sender 回调不能冒充实际接收。

源码与合同：V6_BO/server.js; V6_BO/src/server/risk-workbench-runtime.js; V6_BO/src/core/risk-alert-lifecycle.js; V6_BO/src/server/feishu-transport-scheduler.js

原测试：V6_BO/tests/risk-workbench-runtime-notifications.test.js; V6_BO/tests/risk-workbench-http.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/PRODUCTION_READONLY.json

下一动作：等待或取得原允许的现场、授权、自然交易日、真实回执或发布恢复条件；不伪造、不移除条件。

#### L38 · 业务结果→手机电脑

**本轮判定：继承原范围验收；原登记：绿。**

原目标：投影统一的已提交结果和明确时效。

已有成果与判定依据：现有正式登记的原工程范围与证据一致；本轮未重复运行测试。不把浏览器视口仿真称为物理真机或生产部署；L01 所有独立卡片代次核验仍独立。

原入口/消费线索：原持久已提交行情发布 → state/mobile 统一授权投影 → 原 nova390/1440独立会话；失败/陈旧发布不推进，离线/重开保留原时效，权限变化立即重新投影。

当前剩余：

源码与合同：V6_BO/server.js; V6_BO/src/core/dashboard-view.js; V6_BO/src/core/market-display-snapshot.js; V6_BO/src/core/market-response-snapshot.js

原测试：V6_BO/tests/fayo-shared-authority-http.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/INTEGRATED_833_ACCEPTANCE_RECEIPT.json; docs/validation/fayo-intelligence-skills-1.2/CONTINUATION_833_ACCEPTANCE_RECEIPT.json

下一动作：保留原定义和已验阶段；只有相关源码、合同或适用条件变化时再复验。不得把本阶段结案扩写为生产已验。

#### L39 · 数据异常→调度

**本轮判定：完整证据不足；原登记：黄。**

原目标：熔断、合法备用源切换、暂停不满足质量门禁的任务。

已有成果与判定依据：现有工程部分不需重造治理器；原范围未齐不能凭一个默认请求路径代表全部调度，也不能通过旁路规避供应商限制。

原入口/消费线索：原 HTTP 请求/同步调度 → 原 governor 熔断/限流 → 合法独立源 failover → 原历史档案质量门禁；403/429 冷却、同供应商共享、完整读取占位、排队后权限/时钟重核，失败不覆盖旧档案，不把备用旧值当可交易实时价。

当前剩余：原其余调度消费者及跨进程预算/全部受约束调用清单未有完整验收；原真实免费授权仍未知。

源码与合同：V6_BO/src/core/market-request-governor.js; V6_BO/src/core/market-data-center.js; V6_BO/src/core/market-failover.js; V6_BO/scripts/market-data-sync.js

原测试：V6_BO/tests/market-request-governor.test.js; V6_BO/tests/market-data-center-e2e.test.js; V6_BO/tests/phase4-market-failover-recovery.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

#### L40 · 系统负载→技能中心

**本轮判定：完整证据不足；原登记：黄。**

原目标：限制非核心任务并发，保护主服务，保留恢复进度。

已有成果与判定依据：并发保护与恢复机制已有大量实际原生证据；原全队列/压力验收仍缺，不能因这一缺证继续扩大改造。

原入口/消费线索：原可选研究工作器 → shared admission/租约 → 原任务执行/推迟恢复；保留独立风险槽，负载不足降并发、释放/继承能力失效拒绝、暂停/恢复经原配置与权限；核心服务不中断。

当前剩余：原全部工作队列断点进度与实际生产资源压力的完整范围证据仍缺；若只有 admission/配置重启恢复，不应推断每种业务任务的恢复进度已保全。

源码与合同：V6_BO/src/server/worker-admission-budget.js; V6_BO/src/server/optional-research-control.js; V6_BO/src/server/research-workspace-job.js; V6_BO/src/server/stock-observation-job.js; V6_BO/src/server/public-factor-job.js

原测试：V6_BO/tests/worker-admission-budget.test.js; V6_BO/tests/worker-admission-native.test.js; V6_BO/tests/worker-admission-cpu.test.js; V6_BO/tests/intelligent-linkage-candidates-budget.test.js

证据：docs/validation/fayo-intelligence-skills-1.2/LINKAGE_1_4_MATRIX.md; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/SOURCE_EVIDENCE_RECHECK.json; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/NATIVE_FULL.tap.gz; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BROWSER_FULL.zip; docs/validation/fayo-intelligence-skills-1.2/full-acceptance-20261208/BASELINE_MERGE_RECEIPT.json

下一动作：先补全原消费者、合同和已有回执的映射；缺证本身不等于缺代码，只有证实实现缺口后才补开发。

## 七、保存、复用及后续边界

本轮交付为独立验收证据分支，未向dev合并新产品代码，也未生产发布。报告与源码基线身份分开；继承的完整CI只证明其准确源码树。本次报告文件的校验不冒称新产品功能测试。

所有已有失败、历史日志和正常合并事实均保留。此前暂停的9份源文件由DEFERRED_WORK.json逐文件登记，并保留可恢复补丁DEFERRED_SOURCE.patch.gz；已对干净826基线执行git apply --check通过，但没有应用。

后续先处理本报告中证实的原缺口和两项复审，再补原消费者/现场证据；只有全部原条件满足才可更新正式颜色。零新增费用、原141分母、原16分组、数据授权和发布门禁保持原要求。

文件入口：ACCEPTANCE_141.txt（可复制全文）、ACCEPTANCE_141.csv（141行筛选表）、ACCEPTANCE_141.json（结构化记录）、A/B/L_REVIEW.json.gz（逐文件和测试身份）、REPORT_VALIDATION.json（交付一致性校验）、MANIFEST.json（所有交付文件SHA256）。
