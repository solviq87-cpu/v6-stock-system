# 绯曜 FAYO｜G组第一批工程专项局部交接

2026-11-28。本专项保留原60、ABCD、66、78、F01—F50共228项及其他有效成果，不改UI、生产发布、账户、交易权限、风控或发布者。96项分两批：G01—G04共56项；G05—G07共40项。

## 精确基线

dev b936ebdddb8c11948dd0e63f95332898dd5c1cf5，树 e2bf753356244f11a3f6a2d22a0414ed48f15944，4347个blob，[原CI](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46109690422)、双端及逐提交均成功。F统一候选#612 14ec08aa50d31660b0f4f46c29a95cc11ac1bc6f，树c31cb3bc13bfa558ca6dc267a00ae394e67b817a，4756个blob，新增409、修改175、删除0；该候选6项CI工作流成功，[PR CI](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46132847173)。这些均为原精确SHA证据，不是本组新候选CI。原225局部覆盖/3条件暂缓不是最终签收。

读取根与后台AGENTS、任务/交接、DEPLOYMENT、npm入口、活动PR、原CI；两棵完整Git树未截断。排除归档、测试、文档、历史、vendor、dist、public后，按blob SHA分组至少120字节JS/MJS/CJS/Python/TS/TSX源文件，未发现完全相同组；不证明语义去重完成，不删除业务代码。

## 原契约局部核查

- 数据中心：market-data-center.js、market-snapshot-quote-time.js、data-source-lineage.js；原始vendor时间、错日、未知和交易授权边界。
- 模型：approved-factor-cache.js、factor-maturity-manifest.js、factor-shadow-evolution.js；批准观察、背景证据和成熟边界。
- 账户/风控：risk-state-contract.js、paper-plan-entry-binding.js、risk-workbench.js；15秒门禁、账户修订/fingerprint绑定、计划不授予交易权限。
- 成交/学习：paper-fill-evidence.js、paper-account-ledger.js、learning-outcome-integrity.js；证券日期、单位、原报价和次交易日完整结果。
- 上述六个相关源文件已定向读取；研究与执行/成交档案的时效不同，不能据研究时效认定交易可使用旧价。实际生产消费者、配置传播、撤销、兼容性和语义重复待核。保留原权威契约。
- 复用 scripts/resume-context.js、verify-tap-completeness.js、verify-pr-commit-statuses.js、audit-fayo-integration-gates.js、run-full-regression.sh；不改原64/32/65和CI。

## 实际修改与测试

四个父blob在dev和#612一致。只修改原续接脚本、原TAP检查及相应两个原测试文件。续接以realpath绑定真实Git根，拒绝上层仓库SHA；600个长名脏文件原64KiB上限失败，现8MiB硬上限、仍只显示12条。TAP拒绝零/非安全整数计划、计划后用例、bailout及重复/非零失败或取消摘要；保留原文件包装器和独立skip语义。

Node22.16.0，原文件逐blob核对。TAP原5项与新增4项，修前6/9、修后9/9，真实Node TAP通过校验。续接两项新反例修前失败；真实临时Git隔离组合4/4通过。完整HANDOFF未复制，原仓库检查点用例首次因ENOENT失败，故明确隔离选取4项；已检查两个远端原HANDOFF唯一标记，完整仓库原用例待新CI。未删原测试。
命令：
- node --check scripts/resume-context.js
- node --check V6_BO/scripts/verify-tap-completeness.js
- node --test V6_BO/tests/tap-completeness.test.js
- node --test --test-name-pattern='resume reads|resume shows|resume rejects|resume bounds' V6_BO/tests/resume-context.test.js

本地已验四个修改blob：scripts/resume-context.js e3c10da19e608b9ab5ac3f8c0e228f323f9963a6；V6_BO/tests/resume-context.test.js 641fc2aeb4cd35908f3d468ee728430a3ba80124；V6_BO/scripts/verify-tap-completeness.js 13244427b1b595ea031e775a383c55a6cf06a82c；V6_BO/tests/tap-completeness.test.js d2e80e90d47c9bf622f05af9705f57412d3f1dda。
新精确SHA仍须原正式CI，不移用历史测试结果。

## 原编号登记

黄色=局部证据或整改，待完整验收；灰色=待继续；绿色=整项验收。当前G专项绿色0，黄色33，灰色63。不影响历史任务状态，不以测试数量计算完成率。

| 模块 | 黄色编号 | 灰色编号 |
|---|---|---|
| G01(12) | 1,2,3,9,10,11,12（树、目录映射、非删除、保留及回退） | 4—8 |
| G02(12) | 1,2,3,4,8,10,12（原契约局部核对） | 5,6,7,9,11 |
| G03(16) | 1,2,3,4,8,13,14（入口复用、版本与续接） | 5—7,9—12,15—16 |
| G04(16) | 1—4,8,10—16（原框架、局部检查、反例、证据分层） | 5—7,9 |
| G05(16) | 无 | 1—16 |
| G06(12) | 无 | 1—12 |
| G07(12) | 无 | 1—12 |

第一批56项中局部33、待23；第二批40项待继续。G04.7最终全量由原总管执行。完整仓库及现场环境未下载/未验收；不宣称整批完成。

## 集成和回退

独立候选分支以dev为父，#612仍未合入，不越权合并。四个父blob与#612一致，由总管检查后纳入；HANDOFF/DEPLOYMENT与其他组共享文档需保留双方增量。失败阻断合并，撤销这两个脚本和测试的局部补丁；不回退业务历史、账户、账本或数据卷。没有新增依赖、API、外部模型调用或生产权限，未部署。后续在同一分支继续原任务，优先完成本批余项及专项CI，再进入G05—G07。


## 2026-11-28 续批：精确 CI 核对及后续门禁修复（以本节为最新状态）

- 旧候选 `b5bc39a62b31c353784a4c44bbf648a93b4d0d39` 对应 PR [#614](https://github.com/solviq87-cpu/v6-stock-system/pull/614)。[CI](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46134154607) verify 日志 job 140945614420，8035/8035、0失败、0取消、0跳过；12个CI job成功。另 [逐提交覆盖](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46134154580)、[浏览器几何](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46134154591)、[每提交状态](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46134145745/attempts/1)成功。此证据只适用旧候选，不作为新提交的全量签收。
- 进一步复现TAP接受负数、非数字、过大数值或带尾缀失败/取消摘要，以及计划前的失败摘要；嵌套 not ok 和 Bail out 也可能被父级成功掩盖。原文件按 blob SHA 复刻，Node22.16.0 新增三项测试组，修前10/12、修后12/12；node --check通过。真实Node TAP嵌套套件、跳过、TODO正常对照通过。保留原测试及既有TODO语义；未改CI配置、业务逻辑、账户、交易、UI。新两个 blob 预期为 6f7bab3c52b5581c4a2bcaf30e712e789e786505、8c5ac0838292d331bc1dad6cc42741e0c26fd741。新SHA正式CI待核。
- G05 初步供应链盘点（旧候选完整树 1728cc8232f0fb5b7b20f875ea392101ddc865eb，未截断）：4个package.json、2个package-lock.json、5份requirements。根工作区无第三方依赖；后台 TypeScript 5.9.3 / 可选 WorkBuddy SDK 0.1.4-dev.ca27990.202610161713；Web开发依赖 esbuild 0.25.12、jsdom 27.0.0、TypeScript ^5.9.3，两个lock v3中非根非链接包均有integrity字段（2/75个），esbuild有安装脚本，不能将声明完整性等同漏洞扫描或离线安装成功。研究SDK mootdx、efinance、baostock、akshare、easyquotation为隔离可选；默认模型 scikit-learn 1.8.0，挑战者lightgbm 4.6.0/xgboost 3.1.3；Python直依赖有版本范围/未锁定传递依赖，streamlit只读配置按Python版本选择。CI原有OpenAI/ChatGPT运行依赖门禁通过，但尚不能证明DeepSeek等全部隐性外部访问不存在。CI日志同时提示三个固定SHA的GitHub Actions Node20运行时弃用；先登记升级风险，不越权修改工作流。实际许可证逐项核验、当前漏洞扫描、离线构建、全部SDK端点与模型完整性仍待核查。
- 任务台账更新（按本组已实施步骤、而非系统上线计数）：G01 保留原7黄5灰；G02 原7黄5灰；G03 已验本次流程 G03.1—4、8—14（11绿），G03.15—16（2绿），G03.5—7（3灰）；G04.1—4、8、10、12—16（11绿，指本专项原框架、映射、局部语法/测试、保留CI与证据规范，不代表新SHA全量通过），G04.5—6、11（3黄），G04.7、9（2灰）；G05.1—3、7、9、13—14（7黄，其余9灰）；G06.2（1黄，其余11灰）；G07.1、11（2黄，变更及冲突清单仍需汇总），G07.12（1绿，不合并不发布），余9灰。合计25绿、27黄、44灰。任务项整项状态仅限本专项工程流程证据；生产、完整集成及跨模块功能均未完成最终验收。新CI通过后仍不得代替总管签收。未修改UI或业务依赖，无新增外部API。


## 2026-11-28 第三批：自主运行静态门禁及依赖盘点（本节状态最新）

- 上一精确候选 87978256802dcf7732e9bf0905cbb9f1fce04ce8，PR #614，[正式CI](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46141345387) verify job 140967757922：8038/8038、0失败、0取消、0跳过，另20/20、40/40、24/24；12个CI job成功。[逐提交](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46141345377)、[双端](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46141345381)、[每提交](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46141340868/attempts/1)均通过。只证明旧候选，不冒充新SHA。
- 原 scripts/audit-no-openai-runtime.py 精确blob 8e536a65680aea11215ba6855b271f185e0c959d：仅检查OpenAI/ChatGPT，漏两独立应用、requirements/constraints、内嵌HTML、env样例及Windows脚本；读失败静默跳过。复用原CI入口，补常见托管模型显式域名/凭据变量/SDK/manifest、扩展实际应用范围，拒绝缺失/非UTF8/符号链接等无法安全扫描文件；仅输出路径及规则标签，不输出源内容或密钥。原OpenAI规则、合法行情接口及本地模型名称保留。不改运行时网络、账户、数据授权、模型权重及交易门禁。
- 新增 V6_BO/tests/runtime-dependency-audit.test.js，实际临时Git仓库和真实Python子进程，Node22.16.0/Python3.13.5；同一测试修前2/9、7失败，修后9/9、0失败0跳过。python3 -m py_compile scripts/audit-no-openai-runtime.py 通过。两修改blob预期 0cbd02046f256843723feb234875ce84cbc5907d 与 343a167c52dde998f878182efc37422f243bc264。命令 node --test V6_BO/tests/runtime-dependency-audit.test.js。新精确SHA的正式全量及完整仓库扫描仍待CI；静态规则不证明所有动态拼接、间接SDK、传递依赖、网络行为或外部依赖已消除。
- 继续检查原树：4348个blob，无符号链接，4个应用范围；五个requirements清单及两份lock见上节，完整第三方依赖安装/许可证、漏洞、实际网络隔离、模型权重来源仍待，不移除合法行情服务、不添加第三方API。完整源码不能在本环境直接克隆，采用精确源blob本地隔离和远端CI证据。
- G04.5—6 因上一精确候选正式关联及组合回归通过，记2项专项流程已验（新变更仍需新CI）。G05.5、G06.6 由灰转黄；G05.13保持黄（新增门禁但完整运行链/所有隐式依赖尚未证实）。其他状态不变：G01 0绿7黄5灰；G02 0/7/5；G03 13/0/3；G04 13/1/2；G05 0/8/8；G06 0/2/10；G07 1/2/9。共27绿27黄42灰；仅第一组专项流程，不代表生产签收。
- 当前变更清单：scripts/resume-context.js（版本/续接）、V6_BO/tests/resume-context.test.js、V6_BO/scripts/verify-tap-completeness.js（测试完整性）、V6_BO/tests/tap-completeness.test.js、scripts/audit-no-openai-runtime.py（外部模型静态门禁）、V6_BO/tests/runtime-dependency-audit.test.js、HANDOFF.md、DEPLOYMENT.md、本专项台账。原业务文件不删不改。保持原PR #614独立候选，最终总管协调共享交接文档与#612，禁止本组擅自合并发布。回退仅撤销本次门禁及测试补丁，保留旧精确CI与历史，不回退业务状态。


## 2026-11-28 第四批：开发优先，工程清点工具

用户调整顺序：先完成G01—G07全部开发整改，再统一完整验收与逐项转绿。原96项编号及边界保留，不调整上一批27绿27黄42灰的历史验收统计，不用工具数量计算任务完成率。

新增 scripts/audit-engineering-inventory.py（原有上游许可证清单及业务数据源目录保留，不替代）及 V6_BO/tests/engineering-inventory.test.js。工具绑定本地真实Git工作树及精确commit/tree，以批量只读对象读取去重，忽略脏文件，不安装依赖、不执行被扫描代码、不访问外部服务，不修改任何文件。支持同blob重复源码、同名待比较项、JS静态相对引用/未解析或多义引用、字面HTTP主机及来源路径（不输出URL凭据或查询参数）、npm manifest/lock声明一致性/完整性元数据/安装脚本/来源/许可证缺项、Python requirements直依赖及引用/条件/未锁定项、候选模型文件Git身份及扫描缺口。已归档资料、测试、vendor等排除于业务扫描范围；限制2MiB/文本、128MiB/去重文本和30000项，超限/非UTF8/不支持manifest明确登记。静态结果不是语义去重、实际不可达、联网/SDK动态端点、许可证法律认证、漏洞扫描、安装/模型权重验证或生产签收。留给G01/G02/G05/G06实际逐项处理。

Node22.16.0/Python3.13.5/Git2.47.3隔离真实Git测试：python3 -m py_compile scripts/audit-engineering-inventory.py；node --check V6_BO/tests/engineering-inventory.test.js；node --test V6_BO/tests/engineering-inventory.test.js，5/5，0失败、0取消、0跳过。覆盖历史SHA不受脏文件/后续提交影响、重复/相对引用、lock差异/完整性/脚本/许可缺口、Python声明/模型文件/脱敏、不可读与超限。两个已测blob预期44954a2ec716a3d08530eecd20c7e9e062888b6a / e64af8ac1b23bffce139478ef64f58fdd10454fd。

运行（有完整本地Git对象的环境）：python3 scripts/audit-engineering-inventory.py --ref HEAD。若使用明确历史SHA传40位/64位完整ID；报告绑定该SHA，不可冒充其他版本。当前本环境无法克隆完整仓库，尚未在完整工程实际运行此工具；需要以真实输出逐一消除未解释的重复、契约、依赖和外部访问缺口。不删业务代码、不改UI/发布/账户/交易，不新增第三方依赖，不宣称剩余任务开发已全部完成。新提交继续原PR #614、正式CI；回退仅撤销两个新增工程文件及本批交接记录。


## 2026-11-28 第五批：公共日期契约去重与异常时间整改

G01.4—7、G02.3—4定向实施，不调整已记录的验收颜色。检查同名文件发现CLI与core、前端与后台分别承担调用和业务职责的候选，不能因同名删除；原市场数据导入调用historical-validation已严格校验asOf，未误判该项为缺陷。本次只修改下述三个精确源文件；原父blob同时与F统一候选#612一致，合并仍由总管协调。

- 原 a-share-calendar.js 接受null/布尔/可强制转换对象为市场时间，极大合法JS Date可能输出非YYYY-MM-DD或抛出未结构化异常。复用新增的isAShareCalendarDate及公共UTC+8/四位年份边界；保留原数字（显式0亦非未知）、Date及既有字符串输入，拒绝不可能的日期标签和越界日期。日K完成度返回原invalid-clock/untrusted-observation状态，不改变15:10研究时点门禁。
- market-snapshot-quote-time.js 复用公共日期转换、日期标签校验、偏移及有效时钟上限，拒绝非四位年时钟；报价原时点、接收证据、跨日、90秒研究阈值与canTrade=false不变。trading-calendar.js 复用相同日期标签校验，交易所日历来源及完整覆盖规则不变。未把日历转换、日K完成度、报价研究资格合并为交易授权。其他历史日期校验、非显式时区字符串调用兼容性、全部消费者和语义重复还需审查。
- 三原始blob按Git hash-object精确复刻：de3cf5148e6694ba72770800a779f6099052acb9 / 1eb14423cf3a0e997bcd1e72a1fa8d19e0939a42 / f3e2cf0f549d743346e5f4b54ef9ce3cc8c062ce。Node22.16.0 本地 node --check 三个模块通过；新增 calendar-contract-reuse.test.js 组合测试修前1/4、修后4/4，零失败零取消零跳过。覆盖缺失/布尔/对象、超范围时钟、闰日/非法日期、北京时间跨日/15:10/报价时效不混用；新源及测试blob预期444b9366a92caf265ce473bac4595861bd161fe6、3c2fb60180798db99f5a25dd4043239f13ff7226、840e6f3061ffed3ca80e4e38dab46b92c450dcf5、5ce19572b9b3a266d2edd7d6e18c992b206d7459。
- 命令 node --test V6_BO/tests/calendar-contract-reuse.test.js。现有跨模块全量回归由原CI继续，完整仓库尚未在本地克隆。未删任何已有测试或业务功能，不改UI、账户、模型批准、实盘权限、发布或CI。回退可单独撤销三个日期模块局部补丁及新增测试，不影响历史数据。保留前批工具和记录。


## 2026-11-28 第六批：缓存K线双入口去重及数据契约一致性

G01.4—7、G02.3—4及相关依赖消费整改。直接对比原cached-kline-adapter与research-v2-cached-kline-adapter，确认共同OHLCV/复权/周期/历史日期/24小时/日K最终性/原始证据门禁重复，V2另有独立逐日限价与交易状态字段。保留两套策略、原两个模块路径、原公共函数与原兼容错误语义，将公共适配器合为一个内部实现、两入口分派；原V1不新增V2字段，不改变V2原逐日风控校验，继续明确研究数据不是已认证实时或交易授权。共享行切片仅计算一次；不是全系统性能基准。

原三修改blob与F统一候选#612完全一致：ca65f1cb14f136cb977e1b3f6d2b7173210caf55 / fb6252a6212e9209d9ef79fb57042df2b644dae2 / b4d8b5db2f74e1a6176d17e840e673f94da32ec7。以V2既有北交所920代码分类修复V1差异；时钟在任何减法及日期转换前先验证安全整数及公共市场日期上限，拒绝BigInt、Symbol、超范围及未知值；连续性模块复用原公共日期和时钟上限，保留独立跨源价格/复权/停牌证据与研究权限，不扩大交易授权。原24小时边界及显式缺失字段检查不变。

Node22.16.0本地精确原blob隔离对比：新增cached-kline-contract-reuse.test.js修前2/5，修后5/5；与calendar-contract-reuse.test.js组合9/9，零失败/取消/跳过。三个修改模块node --check通过。新blob预期ff6e153b666292a75729db0c63b0998d39472ef4、dd2bb7649812ff20fb78abc66e239d570c27a61a、6311076cb40dc17fbdd3125eee2a5bb25f696e49、c72b8549024afb387d13e087a021f193e3e92aee。全量现有策略及缓存消费者仍需原正式CI，其他重复实现仍需按功能区别逐项检查。回退仅撤销本批三源模块与新增测试。保持原PR、未合并未发布、不增加任务绿色数量。


## 2026-11-28 第六批：公共报价契约及获批因子停用安全

遵照用户最新要求：先开发整改全部96项，最后统一验收；本节不重新计算颜色。以本批父提交 c5c83836fc8e4f8f5d95451949dbc3bfdf8ccf77 的公共日期契约为基准，保留已加入的工程盘点、日历和历史修改，不重建重复工具。

- G01/G02：报价视图、资金视图、日K观测复用现有 a-share-calendar.js 转换及 MAX_MARKET_INSTANT；原15秒执行观察门禁、90秒研究门禁、15:10日线研究时点与真实0资金值不变。拒绝非整数/非有限/越界的观测时钟，禁止将跨日原始报价当作当日可用。
- G02/G07：approved-factor-cache.js 增加已观察权限失效代次，停用后清除内存结果和刷新节流；在途旧结果不能在观察到停用并重新启用后重新填充，恢复必须重新读取。过期只清除缓存、不阻断正常刷新；时钟倒退/非法读时间清除原结果。读取和状态均否决旧证据，单次采样加载时钟，拒绝重复空观察行导致的崩溃。未观察到的瞬时权限切换仍须真实配置修订传播核对；不新增模型训练、授权、交易或权重逻辑。
- 真实旧发布包提取的原三个源码blob与仓库父版本一致；原两模块、公共日期模块、原研究快照模块及新增测试在本地Node22.16.0执行。原版相同13项组合8/13（5项缺陷反例失败），修复并纳入本批父日历后13/13。首次隔离组合因缺public/nova依赖失败2项，随后补齐同一原发布包的公共模块并完整重跑，不冒充整仓。修改文件及精确blob：V6_BO/src/core/quote-observation-view.js 4e395671b3ad4d8f7af273bb871cceef0d7abac9；V6_BO/src/server/approved-factor-cache.js 3ec2a72045c795262a14a7593012b55b22b64b99；V6_BO/tests/shared-observation-contract.test.js 9eae63956cc57dbb543a10d6f974b5b8ae6beffe；V6_BO/tests/approved-factor-cache.test.js 1c1e0f85efde45caa0456ac513371e895f4d7d03。公共日期444b9366a92caf265ce473bac4595861bd161fe6与研究快照3c2fb60180798db99f5a25dd4043239f13ff7226未覆盖。命令 node --test V6_BO/tests/shared-observation-contract.test.js V6_BO/tests/approved-factor-cache.test.js（实际本地隔离目录）。最新完整CI、实际配置传播、真实环境及总管统一组合仍待。

完整原编号工作不删减：G01.1—12工程去重和引用清点；G02.1—12跨模块业务契约；G03.1—16集中开发与精确续接；G04.1—16原测试及新增反例；G05.1—16依赖、许可、漏洞、离线和外部服务；G06.1—12真实采集和自主运行；G07.1—12完整集成准备。继续开发未闭合项，不能以工具存在或已阅读证明整项完成。保留所有历史结果，回滚仅针对本批四文件，不回退数据、模型、账户或账本。未修改UI、CI、发布与生产授权。


## 2026-11-28 开发优先续批：公共证据输入、学习消费契约与静态依赖门禁合并

用户明确先全部开发整改，再集中验收；保留前批96项原编号及历史验收状态，本批不更新颜色/百分比。

- 取得正式 Windows 构建 [run 46141258383](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46141258383) 的只读源码载荷（artifact 15261663954，source SHA 54c1160f5524cc552b9703d920ff4a4b5e90bbeb）。内部ZIP SHA256 9df10120352f2b0f63fb4e1b851d77e208dba3e1bc2f8c457495c697461e9864 与回执相同，1333/1333载荷清单逐文件SHA256一致。没有执行安装器。该载荷不是#614或#612完整源码；对dc64f384候选的822个V6_BO目标运行文件进行远端树对比，812个同blob、10个不同；所有本批实际修改的原文件逐Git blob核验，日期共享模块同步最新并发成果。临时载荷Git库存用于静态辅助审查，不冒充远端完整树。
- G01/G02：原三份CLI（audit-product-quality.js、audit-data-source-readiness.js、quote-source-window-quality.js）共用 bounded-evidence-json.js。原质量审核接受非法UTF8替换后的JSON、同长度读取中修改、路径身份替换；新模块统一有界描述符读取、纳秒stat身份、目录身份、UTF8和脱敏JSON错误检查；保留128KiB私有行情目录、1MiB质量输入、4MiB报价窗口上限及正常公开研究输入的原差异。不是操作系统文件沙箱，不改账户/档案权威写入。新增5组测试原2/5、修后5/5。
- G02：learning-outcome-integrity.js 接入同分支已完成的 isAShareCalendarDate；合法YYYYMMDD（含旧数字）和YYYY-MM-DD保留，错误插入连字符的日期拒绝，坏K线行拒绝而非异常中断，开盘收益仅有限数或明确null。server.js 原resolveWithKline增加数组/行对象检查；与#612对应函数原1423字符完全相同，但两份server文件整体不同，集成时只移植这一行，不整体覆盖。4组反例原0/4、修后4/4；与共用证据测试在新日期契约下本地合计9/9。未改变策略权重、价格基准、交易门禁、已有历史记录。新测试中的server函数隔离执行，不是生产HTTP验收。
- G05/G06：复用#612原脚本的HTML/CSS远程资源检查（源blob ff011e35b7ba3e960c16a2d6ecaffa8fdf3e24eb）并保留G组已有托管模型端点、requirements/constraints、SDK、不可读文件门禁；扩展ashare独立页面及htm，普通来源链接和本地资源仍允许。原9项及新2项真实Git/Python隔离测试11/11；检查载荷public的HTML/CSS未发现上述规则命中。没有修改页面设计、合法行情接口或CI工作流，不宣称动态网络无依赖。并发提交已有工程库存Python工具及测试，保留唯一工具，不重复提交本地JS试验脚本。
- 载荷辅助检查：418个src JS加server的字面相对依赖检查无未解析项，未发现整文件完全相同组；更宽的1049个源码辅助扫描发现84组同名函数、128份含字面HTTP主机的源文件、69个不同主机、14份Python源文件。由于入口/动态引用/历史脚本不全，不能认定冗余或授权实际调用。目录读取：14项原来源、122项登记来源（2个guarded-research，默认不可交易且不自动启用新供应商）、53项模型设计目录（24项implemented设计、13候选、16参考、installed=0）；不是已安装或实时可用证明。原Python库存需在完整工程运行，并进一步审查所有实际重复逻辑、动态依赖与业务消费者。
- 本批局部测试环境 Node22.16.0/Python3.13.5/Git2.47.3。命令 node --test V6_BO/tests/bounded-evidence-json.test.js V6_BO/tests/learning-contract-boundaries.test.js；node --test V6_BO/tests/runtime-dependency-audit.test.js；对应JS node --check及Python py_compile通过。精确10个已测新增/修改blob见本提交树；保留所有旧测试。完整回归、现场/离线恢复、第三方安装包许可证/漏洞、Python传递依赖、动态SDK/遥测、模型权重实物、全部配置传播与停用消费者、最终统一候选合并仍有明确缺口；不以本批局部测试宣称96项全部开发完成。无新增依赖/外部API/实盘权限。回退只撤本批补丁，保留原账户与业务历史。

集成：优先保留并发的库存、公共日期和其他已提交成果；共享的scanner、server及HANDOFF/DEPLOYMENT需总管做局部合并，不覆盖F组完整文件。原PR #614不合主线、不发布。


## 2026-11-28 开发优先：工程清点工具继续补齐真实引用与供应链边界

沿用原Python库存工具，不新增第二套。G01.2—8/G04.2、11/G05.1—4、7—10：将测试字面引用单列，避免历史/测试夹具主机进入运行主机列表；新增同名函数候选和没有字面引用候选，禁止直接当作死代码。npm锁文件由仅匹配SRI形状增强为校验规范base64及SHA摘要长度，SHA1独立标记，记录安全元数据版本/许可/安装脚本而不输出凭据。保留原锁和全部业务依赖，不把SRI声明当实际安装包验真；实际漏洞与许可仍待。追加两组隔离测试及真实完整Git树检查入口（运行原CI才会得到真实整仓输出），均尚待新候选实际执行，不冒报通过。无新增依赖、API、UI或交易权限。部署与交接入口保留。原G01—G07 96项全部保留，停止调整绿色，继续开发未闭合项。回退仅撤销库存增量与新增测试。


## 2026-11-28 集中开发收口及逐项证据更新

遵照用户“先把未做项一次集中处理”，优先对原灰色任务形成实际证据；完整验收仍冻结在27项，不将本次阅读、开发、静态清点或隔离测试冒充最新整仓签收。原96项编号不变。

### 实际改动及精确证据

- 上次候选 82e8d72ae24ed63d763f225958b55e95bed02294：补根/嵌套依赖配置、Python组导入、CSS/Bash、测试夹具分类，共4次提交及6组回归测试。查询该SHA的 V6 CI 46146883719、逐提交46146883711、浏览器46146883724均尚排队，未取得新全量成功证据。
- 本轮4d43b6a865c825fd58850a4b5fab032039247f1a：获批模型缓存要求上游显式ready且未要求来源复验；原排序消费入口逐行拒绝交易权限不符的观察，返回本次独立排序元数据，停用或缺失时清除旧factorRanking，避免将旧结果当当前获批。保留原评分、共振优先、账户、交易风控，浏览器同名文件是独立只读展示验证，不覆盖。新增2组原生回归（撤销/缺失及复用对象/权限冲突），尚待原生CI。核心decision-model父blob与#612完全相同。
- G05.7/8/10、G06.8：最初f949653f05b79c7ee8237ac3d15f0d13152266a6增加本地离线入口；全树复核发现F候选已存在--offline-dir，故本次撤销重复环境变量入口，直接复用F候选原安装脚本a89108dde5eb2afef23841d7b3472717cc1697fd及相应原README eaf42ec22a5572be773cb3912fa685e1e2597ff6（#612已通过其原正式CI）。保留原架构固定版本和SHA256、官方清单双核对、拒绝符号链接及有界文件、原安全解包、不覆盖现有Node、不调用新服务。新增测试精确blob69462e10d8f29cdf9b501353caa3a6b39f14b863：用真实bash/Node22.16.0/Python3.13.5、隔离HOME、显式假curl记录网络尝试及假uname固定x64，原dev精确安装器70b2dfa8bb9afb8b54f6f7a10d1f8f0c5bc68309为1/3，F精确安装器3/3，零失败/取消/跳过；bash -n通过。错误摘要、缺失/空/超大/符号链接、保留现有Node均覆盖。未使用真实合法Node安装包或用户主机，未证明完整Python wheel/npm缓存离线安装。使用原入口 bash install-node.sh --offline-dir /合法离线目录，目录需有固定架构压缩包及官方SHASUMS256.txt；本轮未实际安装。

### 全树、依赖和实际入口核查

- 对精确G树0461df746f8ee512883fa7cfe0f90eaa1f32aaec与dev e2bf753356244f11a3f6a2d22a0414ed48f15944及F c31cb3bc13bfa558ca6dc267a00ae394e67b817a逐路径/Blob比较，三棵树均未截断，分别4358/4347/4756个blob；G相对dev 21修改/11新增/0删除。随后f949653f树4359个blob，按运行源范围排除档案/测试/vendor等，1146个源码文件、0组≥120字节完全同blob、44组同basename候选；不能等同语义去重或实际可达性。CLI/core同名和浏览器/服务端同名承担不同职责，保留。
- 4份npm manifest、2份lock v3及5份requirements已逐份读取。后台lock 24b191b0aa18fc9227bbac9f790273502eff7a7e：2个包、Apache-2.0/MIT声明，无安装脚本标记；web lock 0108be787c2d3cd08cf98ee6ad280b25d52791a8：75个包、8种许可声明、esbuild 0.25.12有安装脚本标记；两锁均无缺失integrity/许可字段。声明不等于真实安装包许可审核、SCA或无遥测。根及策略实验室无第三方运行依赖声明。Python研究默认scikit-learn 1.8.0；挑战者lightgbm 4.6.0/xgboost 3.1.3；可选行情mootdx 0.11.7、efinance 0.5.9、baostock 0.9.4、akshare 1.20.35、easyquotation 0.7.7；只读Streamlit按Python版本有条件范围，未证明传递依赖锁/合法离线包完整。原CI Web npm ci --ignore-scripts，主回归实际运行node测试与TAP门禁，未发现复用旧测试结果的缓存配置。实际依赖缓存/远端CI及完整库许可/漏洞扫描须另验。
- 7个实际Python入口：collect-baostock-eod-research.py、collect-baostock-industry.py、collect-center-hfq-baostock.py、collect-center-hfq.py均明确BaoStock login/query/logout；optional-research-sources.py明确mootdx/efinance/Ashare/BaoStock及巨潮公开公告请求，有原许可门禁；six-photo-sources.py明确akshare/efinance/baostock/easyquotation及巨潮接口，缺权限不调用；fit-market-models.py使用本地sklearn及可选LightGBM/XGBoost。SDK不是普通网页抓取，隐式传递端点、遥测、实际包字节和授权仍待逐包检查。原14基础/122登记来源中41许可审查、2 guarded-research、50仅登记、27需凭据、2需客户端；不启用新增供应商，无实盘权限。53个开源模型设计登记：24已借鉴设计、13候选、16参考，installed=0、inferenceExecuted=0（仅此登记的上游模型）；完整当前树未见列入范围的常见权重扩展名，不代表本机私有模型不存在。保留原本地模型代码及合法行情链路，不把缺项变成0。
- 启动代码：原start.sh转发本地Node host-runtime.js，bootstrap.js使用内置HTTP；只证明这些入口，不证明全部实际服务器在境外网络阻断时可启动。完整源码克隆失败（本地DNS无法解析github.com）；通过授权GitHub连接器取得真实树和源文件，本地仅执行精确复刻的隔离测试。真实网络隔离、离线全依赖、线上授权和长期运行由第二组及总管验收。

### 本批后开发证据分轴（不是验收完成率）

绿色沿用历史27项专项流程已验，黄色含局部实际修改或已核对的相关证据，灰色为尚缺实质工作/保留总管执行。具体编号：
- G01：0绿、12黄；原4—8已有日期/K线/证据逻辑复用及完整树同blob/同名候选核对，全部语义和无用入口仍待。
- G02：0绿、12黄；原5—7、9、11已有兼容入口、共用计算、下游排序与配置门禁的代码证据；完整动态配置传播/实际HTTP仍待。
- G03：13绿、3黄；5—7按相关任务集中实施、轻量清单查询及安全问题反例处理，未做独立效率基准。
- G04：13绿、2黄（9、11）、1灰（7）；总管最终全量必须保留。
- G05：0绿、15黄、1灰（6）；第三方遥测和敏感信息外传需实际包级/网络级证据，不以字面URL扫描签收。许可证、漏洞、实际离线全依赖、权重来源等黄色仍有缺口。
- G06：0绿、12黄；已核对采集入口、SDK用途、原本地程序和显式离线入口，真实环境隔离、全部授权与依赖仍未证明。
- G07：1绿（12）、8黄（1—6、10、11）、3灰（7—9）；尚未取得四套策略逐项绩效淘汰/保留证据，不擅自撤销策略，不将无修改视为验证有效。原始历史和策略均保留。
合计27绿、64黄、5灰；37项由无充分证据转为局部有证据，不代表37项完整开发/验收完成。G组新SHA与F、H、UI统一候选的正式组合回归未执行，不得合并、发布或签收生产。

### 总管冲突、回退和交付

原四个共享不同blob：HANDOFF.md、DEPLOYMENT.md、V6_BO/server.js、scripts/audit-no-openai-runtime.py。保留F双方记录；server仅移植G已记录的坏K线行拒绝，scanner保留F页面资源检查和G托管模型/manifest增强，不整体覆盖。离线安装脚本和README在本提交改为F相同blob，消除重复接口；新增离线测试保留。原决策model核心与F父一致。公共日期先于K线、报价和学习消费者；bounded-evidence-json先于三个CLI；批准缓存先于排序消费；所有回归保留。历史27项证据仅对应原SHA；执行本PR最新原CI后由总管复验。回退按独立补丁及共享文件局部移除，不回退原账户、策略历史或数据卷。


## 2026-11-28：第一组最后4个灰色任务的定向整改

G05.6、G07.7—9 均取得实质代码和专项验证证据，先转入待完整验收。原96项编号保留，27绿、68黄、1灰；唯一灰色G04.7由总管在最终集成阶段完成，不能在本组单独签收。黄色是已处理并有局部证据，不等于全部验收。

- G05.6：复用原 scripts/audit-no-openai-runtime.py，在现有运行范围内拦截明确的第三方追踪服务域名、JS/Python SDK导入、嵌套依赖/requirements/锁定声明和未审核的绝对地址sendBeacon；仍允许本地诊断、普通行情接口、原显式配置的可选云备份及本地追踪规范。仅输出路径与规则名称，不回显凭据或URL。真实Git/Python隔离反例修前1/2、修后2/2。静态规则不能证明任意间接SDK或动态网络流量无外传。
- 核查实际 V6_BO/cloud.js：可选WorkBuddy SDK在显式配置后加载；原SDK错误文本和成功标题可能泄露私密记录或凭据。改用固定操作日志，保留原插入/批量同步/读取/本地降级和备份数据格式，不改账户或发布接口。隔离SDK调用回执修前1/3、修后3/3。原备份仍可能传输已配置的推送内容；未检查实际云端ACL、真实SDK包代码/遥测、用户节点网络或云端历史数据，禁止把日志修复当作全链隐私认证。不得未经授权向云端传送私人数据，实际出站路径由总管及现场复验。
- G07.7—9：复用四套策略原 strategy-health-monitor.js、原独立模拟组合版本归因及滚动诊断。在既有 unified-strategy-project.js 消费入口不新增第二套权威接口。缺失风险指标、数据质量与历史指纹不一致、评估器/账户归因不一致时，禁止据此判定可比较或正常有效；每套策略输出独立研究复核状态、原数据/信号证据指纹、评估器版本、窗口门限、阻塞原因和可复算复核摘要指纹。有可比纸面证据才允许提出人工风险或衰减复核；始终禁止自动淘汰、授权、实盘或修改生产权重，保留既有历史。原版0/4、新版4/4（新复核契约及异常反例）。没有真实完整的独立样本外与持续运行证据，不能宣称任何具体策略已被证明无效、已经替换或具有实盘资格。

验证：本地 Node22.16.0/Python3.13.5/Git2.47.3，三原始源blob精确核对；策略测试仅将原独立归因模块的SYSTEMS常量作隔离依赖夹具，其余实际执行策略健康代码；云端SDK替身与VM捕获日志，不访问任何真实云；遥测扫描使用真实临时Git仓库及Python进程。新三组组合9/9、0失败0取消0跳过，语法检查通过。六个已测Git blob与待提交树逐一一致：strategy-health-monitor.js 41ee5433a50f372963da5b1213f07b1e143e03fb，cloud.js caa4bf87e7fda20267115cd75180e286485eab2a，audit-no-openai-runtime.py dbc646d7947cb1ec2921ab2786d870d29ce87d0d，strategy-governance-review.test.js 250ede82b3fa89ddd3c4627d5c3355a55cc4dd7f，cloud-pushlog-log-privacy.test.js 3c00b6a9e9eea44a8d3af914cdc773de81567d6d，runtime-telemetry-audit.test.js 5f6925f44df74f4f5d187cf9a0280ab7c896de7f。执行 node --test V6_BO/tests/strategy-governance-review.test.js V6_BO/tests/cloud-pushlog-log-privacy.test.js V6_BO/tests/runtime-telemetry-audit.test.js。新SHA全量CI尚待，不宣称通过。未改变四套策略的正式运行状态、实际交易、历史档案、UI、部署或依赖；未合并。

最新分轴：G01 0绿12黄；G02 0绿12黄；G03 13绿3黄；G04 13绿2黄1灰（7）；G05 0绿16黄；G06 0绿12黄；G07 1绿11黄。合计27绿68黄1灰。第一组自身已无未取得实质处理证据的灰项，剩余集中逐项验收及真实证据补齐，不提前转绿。总管集成时保留前述F共享文件冲突处理方案，新增健康及云日志模块父blob与F固定候选一致；原静态门禁仍需合并双方规则而非覆盖。回退仅撤本批六文件的局部增量，不回退业务状态或已有历史。


## 2026-11-28 第一批集中验收：34项专项工程签收（非总管最终业务签收）

冻结被验代码头 aeb552b0272cc9ce8957dba9f6a6b267d7d72ba3，树 bcd29d05e3e6278e587e93187d4162dccf38c9b4。PR CI [46148575707](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46148575707)，原verify job 140989910260实际checkout为cb4d6e425cf5a601b52e453c23b582f5e9607ad0（合入固定dev基线的PR测试提交，树与被验头完全相同），主TAP tests/pass 8102/8102、fail/cancelled/skipped/todo均0；另20/20、40/40、24/24，不能与主回归重复相加。12/12 CI jobs成功，包含原全源树构建、完整性/隐私校验、实际Python依赖安装、Web构建与原HTTP启动烟测。[逐提交覆盖46148575777](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46148575777)、[双端46148575725](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46148575725)、[Windows离线包及真实EXE三作业46148575703](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46148575703)全部成功。该工程验收只对上述代码树、环境及原任务边界成立，不是生产上线/真实收益/最终统一回归。

### 本次独立复核
- 取得同头Windows构建 artifact 15264956192；内ZIP SHA256 03b11f1e56697611061e703de20336ec1bc16b3ee2d75430a20b982cd073c529 与原回执一致；manifest绑定上述源SHA和树，本地逐文件校验1334/1334载荷及1362/1362全包清单通过。未运行安装器，Windows真实安装是原CI而非用户实体主机。首轮本地自写核对命令误将相对载荷路径按外层目录解释，随后用manifest实际payload根重跑并验证全部；不是包损坏。Node22.16.0本地真实载荷 server.js语法检查通过。源载荷不是整个Git仓库（不含完整测试与Web源）；不伪称本地完整克隆。
- 原CI完整工程库存测试实际通过（TAP1698），4362个blob、2543份扫描文本、0未解释扫描文件、0组限定范围完全重复、205同名函数候选、627个直接测试目标、497个无字面引用候选；同名/无字面引用不是重复或死代码。扩展至vendor/dist/public的真实完整Git树≥120字节JS/MJS/CJS/PY/TS/TSX/JSX/JSON/CSS/HTML，13个同blob组（6对策略源镜像、1对因子配置、6对静态分发资产），不得误删。两个已知跨端不同契约：historical-universe.js（后台314c8f2d、浏览器87c7ad81；F后台已进至3232f55a），feed-quality.js（后台4bae3395、浏览器a6974431）。仍需统一真实消费者语义和构建分发；不自动复制、不改UI。
- 实际调用图（G组改动范围，非全ABCD重审）：a-share-calendar→market-snapshot-quote-time/trading-calendar/kline-source-continuity→两缓存适配器与quote-observation-view→server.ingestPx/decisionCenterInput；bounded-evidence-json→三CLI；learning-outcome-integrity→server.resolveWithKline及原次日成熟检查；approved-factor-cache→server.approvedFactorCache/decisionCenterInput→decision-center→decision-model.rankDecisionCandidates；strategy-health-monitor→unified-strategy-project→原独立回放/版本归因；cloud→原推送日志插入、同步、恢复。原公开浏览器decision-model只验证后台结果，不应和后台评分器合并。核对实际server读取角色/centerEvidenceEnabled当前JSON、私密排名只给includePrivate、5秒后台tick与原账户门禁。原cache刷新TTL为15分钟；对停用和在途代次有回归，但档案内模型/来源撤销、配置修改后在TTL内尚缺实际revision联动，G02.8/.9保持黄。paperPrices含历史展示/估值备用，实际成交必须使用原独立新鲜报价/权威账户门禁，不以该函数存在证明实时成交。
- 正式CI关键TAP：40原15秒价格与未知账户权益；58缓存边界与原时点；93T+1/费用；315账户revision/fingerprint变化拒绝；324买卖15000/15001ms；330跨午夜拦截；438非法UTF8、440身份替换；931/932双缓存适配器北交所920及异常时间；236/242/243/246/247获批投影、停用/在途/撤销回退；3604坏K线行；3662真实隔离学习HTTP；7126隔离结算与学习；6368—6371续接；7492版本对照；1024—1026云日志隔离；4401—4403离线入口；6655遥测扫描。原测试框架、原断言与现有执行/研究时效分离。
- 本地使用校验过的真实载荷直接require原sourceSummary与auditRegisteredSourceReadiness，122登记、81声明上游组、21条静态接线共27个存在的文件、41许可审查/2 guarded-research/50仅登记/27凭据/2客户端，0授权实盘源被验证，autoEnableNewProviders=false/canTrade=false。原SDK、合法公开公告、原文文件、本地模型和授权网关分层；不把SDK伪称纯网页、不启用任何新来源。实际执行quoteUseEligibility断言：15000ms允许原具备权限行，15001/缺时点/未来/只读/研究/冲突拒绝，真实0资金值与null未知的独立视图已核对；不构成实盘授权。
- 完整树对账：dev4347→G4362 blob，26修改15新增0删除，15个G组新增/修改测试文件；原package/lock/requirements及数据源配置无改动、public和V6_WEB无改动。实际CI库存确认后台2与Web75锁包的元数据一致、无缺失/弱摘要/许可字段，根与策略实验室无外部声明；5份Python要求和原选装SDK/本地算法入口已登记。Windows payload SBOM有2声明组件，真实包许可/SCA/权重/遥测/安装字节和全离线依赖不是本项清点证明。CI workflow无旧测试结果复用，实际执行npm test及精确树库存、原逐提交覆盖；不以测试数作功能完成率。

### 本次逐编号验收（从此前68个黄色中选择34个具有足够专项证据的工程/约束项）
G01.1/.2/.6/.7/.9/.10/.11/.12（8）：原索引与当前树、调用/测试图、共享日期/K线/有界证据具体比较和复用，保留镜像与历史、零文件删除、按批回退。
G02.3/.4/.7/.10/.11/.12（6）：已改范围证券日期/单位/原时间和缺值边界通过，实际调用图与原CI，使用原权威合同、定向修复、固定冲突清单。其余跨端契约、全部运行消费者和配置/启停传播仍黄。
G03.5/.6/.7（3）：实际以关联任务批次集中、轻量精确树与静态工具处理常规工作、复杂金融边界用失败反例与组合测试；未给未经测量的性能提升比例。
G04.9（1）：原实际工作流、精确树/提交、全量TAP及逐提交复验，无跨SHA旧测试结果缓存替代。G04.11测试价值与变异门禁须结合并行#615。
G05.1/.11/.12/.15/.16（5）：代码及清单范围供应链清点完成；完整树对账无新增依赖/新框架/API/授权绕过，不把包元数据当许可或漏洞认证。
G06.1/.3/.4/.5/.9/.10/.11/.12（8）：原122路线/21接线及实际Python入口，SDK和外部API明确登记，保留合法公开数据、本地算法、授权限制、现有替代目录、缺失说明与原安全门禁；不签收真实网络与运行环境。
G07.1/.10/.11（3）：精确差异、测试回执和本PR交接、共享修改处置清单。交付给总管不等于总管已签字或主线已合并。
合计新增34个绿色，61/96专项验收、34/96部分证据、1/96总管最终全量待办。绿色只限原G工程任务可独立完成的工作及约束，不能解释成交易安全/所有策略有效/生产验收。

### 并行候选的精确冲突
同基线五树均未截断：dev e2bf7533 (4347 blob)，G bcd29d05 (4362)，F #612 head 14ec08aa tree c31cb3bc (4756)，H #613 head 88d3c5a72c63747396ccfc5d285dd4a4c9e90bca tree ed93fe3e5682cf6aa9071668867c07f63b9b3d0d (4356)，另一G #615 head b136068385fcaf55752f9901dfaa1d10a571059e tree eb4861b3963ea50b4aab98d955ed801428023d6d (4357)。G与F共6路径：两离线安装README/install-node完全同blob可直接复用；HANDOFF、DEPLOYMENT、server局部学习行及静态依赖扫描需保留双方增量。H仅共享两个交接文档。#615与本PR共7路径：resume-context.js及其测试同blob；TAP工具与测试、运行依赖扫描及两个交接文件不同，须逐块合并，不整文件覆盖。#615独有变异分类、镜像门禁、工程证据身份/时点修复及相关CI不可丢失，也不能把其验收数字加到#614；#615精确新头三项PR工作流成功，未合并。总管选择唯一组合候选，保留各方历史；本组不关闭、不合并并行PR，不更改分支保护/发布者。

### 第二批尚待34个黄色（准确原编号）
G01.3/.4/.5/.8（4）；G02.1/.2/.5/.6/.8/.9（6）；G04.11（1）；G05.2—10及13—14（11）；G06.2/.6/.7/.8（4）；G07.2—9（8）。合计34。包括205同名/497无字面引用复核、两处前后端差异、模型档案修订传播、测试价值、实际SDK/遥测/许可/漏洞/权重/完整离线环境、四策略独立真实依据及最终统一业务影响。G04.7最终全量（唯一灰）仍归总管。
本次仅写验收证据，不改已验证的运行代码、测试、UI或发布配置；新文档提交需要原CI，不能用前一代码树回执冒充新提交全量。


## 第二批验收续接：档案修订传播与缓存失效（局部整改）

固定父提交 7e56f070185a7ad2edbbffd357ffcf32766d7c13；原 CI 8102/8102 对应上一已验代码树，父文档提交的新全量尚未确认。本次使用已核清单的同源 Windows 源码载荷，原 server.js 及缓存模块 blob 与父提交一致。G02.8/.9 定向补足主研究档案 research.json 和智能中心配置的原文件身份传播。复用原私有路径约束、原 worker 的档案摘要验证及原角色/启用/交易日门禁；同步读取仅取有界文件元数据（inode/device、size、纳秒修改和变更时点），不在首页读取整个研究档案；同一读取前后身份不一致、权限变化、缺失/非普通/符号链接/超限文件均否决旧缓存，在途任务代次失效后不得复活。仍是原缓存内的研究排序，不授予交易权限，不更改数据、历史或模型权重。实际源和服务器工厂接线隔离验证6/6，原版对同一修订回归0/1（实际仍返回旧评分）；两源语法检查通过，三精确已测 blob 14484b4013627cd3ae6cda4959dc1cfd2d63944c、c87e98f24cc7159777fb06ddc6078893a1d476f8、c5cb565985fd61a1a0d30cf2ab582f468531dec0。测试命令 node --test V6_BO/tests/approved-factor-revision.test.js。服务器工厂接线采用真实函数隔离执行，不冒充完整HTTP；元数据身份不是内容验真、文件系统安全沙箱或任意外部来源修订的全链认证，真实部署和全部配置消费者仍待。此次不将未确认新CI的整改提前标绿，继续维持61绿34黄1总管灰。


## 第二批续验：浏览器研究与后台合同版本差异

G01.3/.4/.5、G02.1/.5/.6 的已确认差异定向整改：浏览器原历史股票池 blob 87c7ad815d4bfc214a554c80738744114bf08881 对晚到证券主数据、重叠成员、非字符串证券和非法民用日期校验弱于后台；行情质量 blob a6974431a5d08cd42a3e076bba25fb8468357d1a 未传播后台的原时间/模拟标记/日期完整性检查。保留原独立浏览器研究及既有API。后台历史股票池直接复用F候选#612精确blob3232f55ac998c8a680809a5fead9a882585dd7dd（与G旧后台共同源，仅已知时点/重叠及证券生命周期投影增强）；浏览器只同步无Node依赖的纯投影前缀，不冒充后台完整公司行为、费用与证券覆盖认证。行情质量使用后台完全同blob4bae33953cafc02575ddd34275af8cee3f3026bc。新增同源/语义防漂移测试，复用原相同指标与K线验证依赖。

本地Node22.16.0以精确原浏览器源与F后台复刻做对照；首次漏复制原kline-bar-validation导致加载失败，已补入与两端均同blob的原依赖cd0b5301d0da653a8ab8f2898015a0b776a670d7并完整重跑，实际业务反例修前0/4、修后4/4，零失败零跳过。新增浏览器历史纯投影e6d562794c85562ba378a22d634e1a1969726f86、测试7b6b7491dfeca0092ecaf9c575dcd87ff911a18c。命令 node --test V6_BO/tests/browser-contract-parity.test.js。未更改UI布局/权威账户/发布者。原Web构建、全量CI与静态分发产物的精确同步仍须验收；未重新发布WorkBuddy或修改已有编译产物，不提前签收全部剩余任务。


## 第二批续验：复用并行测试价值整改，保留原断言

G04.11 定向核对：原aeb552b0正式verify主TAP 8102项中的8099个不同Subtest标题，恰有3个同名标题各出现两次；逐源核对 `V6_BO/tests/auction-session-cache.test.js` 03114e5ed10ac0318055908a7a4dcbd08d647e45 与 `backend-pool-source-evidence.test.js` e85ef6a2e58b617bf96456a64ef40602ef4f7345，三个竞价缓存用例的原函数提取、固定时钟、假供应商输入与断言相同。它们不是6项独立业务能力；保留两套原测试，未删减历史断言或强制降低回归数。其它同名/无字面引用候选不自动归为冗余。

复用并行 #615 精确已验候选 b136068385fcaf55752f9901dfaa1d10a571059e（[V6 CI 46140137622](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46140137622)，verify job 140964049719 原生8053/8053、0失败/取消/跳过；逐提交46140137624、双端46140137623成功）。原check-critical-mutations.js与测试的父blob在本G及F#612均一致，直接复用修复后的精确blob f31d074820120ffcc75f294e0598445a14dfbd97、72e7093cea0ceee3010fe943ace9f8f5d4c2c18e，并保留其独有工程镜像检查 a1511d85380d33d341cb65614c5976e8b5bb60c6。原变异定义、四条业务变异及断言不改，严格区分stdout证据、stderr、终止计划和非断言错误；既有原生CI与隔离6/9→9/9来自#615，不能代替本组合CI。原镜像6对与新增两合同的防漂移测试互补，不创建第二套运行引擎。#615其余独有成果仍由总管协调，不关闭并行PR。本次仅复用精确源/测试，等待本组合CI；不宣称全部205/497候选已完成逐项语义评估。


## 第二批阶段验收回执（非最终签收）

档案修订补丁 b9cb931d438f366c910b0561bd00cb8bbb33afed，精确树 a0204a48e787633c6b207ffc474f86dceef8c6d5；[正式CI 46150374964](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46150374964) 12/12 jobs成功，verify job 140995482096 实际checkout 46321386a41923a1012042f8d8a5cdc7f92660e7 的树同上，主回归8108/8108、0失败/取消/跳过/TODO；新增修订测试TAP248—253全通过，另20/20、40/40、24/24。逐提交与Windows一键通过，双端几何本次尚运行。此CI只绑定该树，不能冒充后续合并版本成功。

在原G任务限定的已识别整合缺口范围，G02.8/.9（获批因子停用与原研究档案/智能中心配置传播）及G04.11（实际测试价值检查：3个确定重复测试、并行已验变异分类与镜像检查复用）完成专项核查，新增3项绿色。并非证明所有动态外部数据、所有配置变化或生产环境启停已通过；G04.11的组合代码CI仍须执行，原测试未删除。其他第二批项目保持黄色，不提前签收。

后续组合1fb23d6c2d0ba2f35439ad4bf30aa36ccba0e649，树d12ced50c3e9ccc29ceee8be355e0903f36cf1ca：相对固定dev 4365个blob、32修改18新增0删除，原历史/归档不变。新增浏览器合同精确同步与#615已验工具直接复用；当前逐提交通过，主CI/双端/Windows运行中，不将8108冒充组合通过。浏览器源码尚未生成并核实新的已发布静态包，保留原发布者；完整依赖许可/漏洞/实际遥测与合法离线依赖、真实策略取舍、所有并行候选最终联合验证仍有条件缺口。

原96项计数：G01 8绿4黄；G02 8绿4黄（.1/.2/.5/.6）；G03 16绿；G04 15绿1灰（.7）；G05 5绿11黄；G06 8绿4黄；G07 4绿8黄。总计64绿31黄1灰。未完成第二批全部，不合并、不发布、不改变策略运行资格。最终全量灰项归总管。


## 第二批续验：构建产物对账、本地模型与供应链专项核查

### 实际构建缺陷及修复
- cc694647c02a1e5b528b420ca4b6cfee93743346 的 [PR CI 46150722716](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46150722716) verify-web job 140996574209：npm ci、Web实际构建和浏览器测试已运行，最终git diff --exit-code -- dist因V6_WEB/dist/assets/analysis.bundle.js不同失败，不能称整项Web CI通过。日志精确hunk为旧blob 797645ce0d1c128a97a8d6017cd0976feba57e3d → 新blob短ID e44f5f3，只有一个产物文件。
- 逐字核对旧文件与完整CI差异中的删除行及未变第二行完全一致，提取实际构建新增行与原第二行、保留末尾换行；核对当时并行推进至e86ce7df3c52885f0d0386434994ab37070fcde8，相对cc694647未修改V6_WEB任何文件且无落后。未用不同分支构建物覆盖。创建树8187d36cf09f919e61e2d7bb586fcec2386ef6ba，产物86393字节，精确新blob e44f5f3e566efbb732be0a47de9d848ce9d1cfcd 与CI输出索引一致；原分支不强推，实际提交d13a7dab873ff7e4afb3f8fb8c279480189f1153。保留原构建命令及dist一致性门禁，不改UI、不发布。新[CI 46151013523](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46151013523) 上次实查queued，逐提交/双端/Windows运行中。G01.3/.4/.5、G02.1/.5/.6仍须新CI及其余语义复核，不提前签收。

### 本地模型真实隔离运行与依赖核查
- 以已验证Windows源码载荷中的实际V6_BO/tools/fit-market-models.py为原入口，git hash-object为9082aafbd351deda6ecf31bf271f9fd1efefbd54，当前d13a7dab同blob；requirements-models.txt fa718f1fba42c55b393f7624ae21d8a9c669cd9a 与可选requirements-models-optional.txt 1333cb6dee47ffc012b676619643186f0ab59979 保持原声明。原53个模型设计目录80ee7d39b4486614051ae2f3756b8ce662a8c8c9未改变（24设计已借鉴、13候选、16参考，登记的上游框架未安装/执行）；前述完整树无候选权重文件，现有五个本地算法为训练时产生的模型，不假设存在已批准权重或预训练文件。
- 当前工作容器Python3.13.5，直接使用已安装真实scikit-learn1.8.0、LightGBM4.6.0、XGBoost3.1.3；不联网、不安装新包。以标准库importlib.metadata读取这三个库及其当前默认依赖NumPy2.3.5、SciPy1.17.0、joblib1.5.3、threadpoolctl3.6.0、nvidia-nccl-cu12 2.30.4，按packaging的实际平台marker（extra为空）解析，所核8个分发的当前非extra声明版本均满足。尤其XGBoost Linux声明NCCL，即使CPU模型也不能把该传递包忽略。
- 使用安装RECORD的hash/size字段逐文件流式重算摘要，按8个分发顺序列出（已验哈希/无哈希）：962/627、17/10、57/49、903/410、1426/974、144/74、6/2、61/1，合计3576个带摘要记录全一致，缺失0、摘要不符0，读843266866字节；2147个无摘要记录不认证。RECORD为本地自述，不等于上游可信签名/原wheel哈希或整个系统无篡改。7个分发有许可文本文件记录；XGBoost此次已装RECORD中未见独立许可证文本（元数据宣称Apache-2.0），不得把元数据当再分发许可证明；NCCL声明LicenseRef-NVIDIA-Proprietary，后续合法离线分发须单独审查。未安装AKShare/efinance/BaoStock/easyquotation/mootdx/Streamlit；未核实际目标机SDK、全部包及漏洞数据库，不把这8个分发推广为全量。
- 实际Linux libseccomp filter以EPERM禁止socket/connect/socketpair/sendto/sendmsg/sendmmsg；子进程先逐个核实AF_INET、AF_INET6、AF_UNIX的socket创建被拒，再用runpy执行原fit-market-models.py。输入为独立合成数值矩阵：rows=[[sin(i/7), (i%5)/5, i/100] for i in range(96)]；前80行训练、后16行推理，y=0.01*x0+0.003*x1-0.005*x2。OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1，五个模型ridge/extraTrees/histBoost/lightgbm/xgboost均返回16个有限预测数；实际完整运行两次，在内核网络限制下stdout逐字一致，SHA256 e83dfb44de0b1b22e7ac1e37bed57df14fb037ba413757cebf5a6c3c25eef69d。LightGBM有sklearn特征名称提示，两次均成功，未静默删日志。此为本地模型工程验证，不是实际策略收益、用户Windows设备、整个生产服务内核禁网或外部数据可用证明；没有更改现有模型权重。
- 结合原aeb552b0精确CI的全仓托管模型/遥测门禁、实际完整服务隔离HTTP启动成功（仅测试夹具和原JS隔离门禁）、原本地四套策略源码及上述五模型真实内核禁网试验，已对核心已知大模型调用依赖作代码范围检查。未认证SDK隐式遥测和任意动态出站，不能推断全部生产功能在断网后正常。G05.2（本地模型/研究依赖清点，范围为当前源码及已核实际隔离环境）、G05.13（核心已知外部大模型API依赖代码核查）按本专项范围签收；G05.3/.4/.5/.6/.7/.8/.9/.10/.14和G06.2/.6/.7/.8仍待相应证据。
- 原aeb552b0正式CI TAP7458—7461实际验证四套策略独立评估、版本/风险不一致不能改变资格、全部没有自动运行授权或自动淘汰；strategy-health-monitor.js 41ee5433a50f372963da5b1213f07b1e143e03fb 在当前头未改。G07.7（不赋予原四策略永久运行资格的设计/约束）专项验收，G07.8/.9仍需要真实绩效和保存淘汰依据，不能以人工复核机制冒充已验证有效或已淘汰。

本轮新增3项有证据的绿色，G01 8绿4黄；G02 8绿4黄；G03 16绿；G04 15绿1灰；G05 7绿9黄（绿.1/.2/.11/.12/.13/.15/.16）；G06 8绿4黄；G07 5绿7黄（绿.1/.7/.10/.11/.12）；合计67绿28黄1灰，第二批尚未结束。新源码组合与全部静态产物的正式CI、真实依赖许可/SCA/全离线安装及SDK访问/四策略独立价值/最终集成仍未签收。只回退本次代码/产物或记录，不回退运行数据，不合并不发布。


## 第二批续验：正式构建通过、内核断网实测与可选组件安全整改

- 固定功能头 d13a7dab873ff7e4afb3f8fb8c279480189f1153，树8187d36cf09f919e61e2d7bb586fcec2386ef6ba。正式[CI 46151013523](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/46151013523) 完成success，12/12 jobs成功；verify job 140997445732 的实际checkout为8c00684合并固定dev与该head，原主TAP 8122/8122、0失败/取消/跳过/TODO；另20/20、40/40、24/24。此前1fb23d6的verify 8122通过但verify-web因dist旧产物失败，保留失败证据；本精确头verify-web成功、原dist一致性门禁通过，逐提交46151013562与Windows三作业46151013520成功；双端几何46151013521上次核对尚运行。新文档及下述安全补丁均不能冒用该旧树正式CI。
- 真实树dev4347→该头4365 blob，33修改18新增0删除，原账户/订单状态机/风险权威/数据源目录/主依赖/工作流与归档未修改；F#612共享8路径中三项同blob（Windows安装README、脚本、后端历史股票池），server学习+缓存修订、依赖扫描和交接文档须保留双方增量，V6_WEB/dist必须在最终统一源上重新构建而非任选一方。H仍共享两文档；#615共享10路径，变异工具/测试与镜像测试、续接工具/测试同blob，其余按原冲突清单局部合并。不自行合并。
- Windows artifact 15265781504 内ZIP SHA256 1df5fab7a9de165f8a7cad8f78a4071a8cc8122f3bb015953345e75304538fdf，内manifest确认源SHA和树；本地1362/1362外层SHA256清单、1334/1334载荷逐文件哈希通过。未执行安装器。source server blob c87e98f24cc7159777fb06ddc6078893a1d476f8。已校验载荷复制到独立临时目录；显式创建合成access.json、config.json和临时账户目录，清空继承凭据、HOME和实际运行路径。Linux libseccomp拒绝connect/sendto/sendmsg/sendmmsg，验证IPv4和IPv6出站连接均返回EPERM；父进程仅通过本地环回HTTP检查子进程。主实例/副本分别以真实config.pushRole验证，隔离启动与正常启动（不设置V6_ISOLATED_BOOT_SMOKE）共4/4组合成功；每次真实状态接口、首页、匿名设备清单拒绝、错误密码拒绝、正确合成登录、鉴权决策接口、无数据时空候选、无密码回显、内核限制均通过。首轮使用PUSH_ROLE环境变量而未验证原config角色，不作为角色覆盖；按原配置重新完整执行四组才签收。全部进程与临时运行状态清理，不触碰原账户、不发送真实通知、不访问任何外部API。启动可用不代表真实行情、长时调度、用户设备或真实大陆网络验收。结合原已登记采集/SDK/模型入口，GitHub/Node/PyPI/npm依赖安装、发布、可选云备份/通知、境外服务及行情采集可能受阻，核心本地启动与本地模型验证不依赖它们；全合法离线安装包和实际SDK字节仍未齐。
- 供应链公共公告定向核对（2026-11-28）：原esbuild 0.25.12仅npm构建，GHSA-67mh-4wv8-2f99受影响<=0.24.2，GHSA-g7r4-m6w7-qqqr针对0.27.3至0.28.1前的Windows开发服务器，GHSA-gv7w-rqvm-qjhr针对Deno安装器；LightGBM 4.6.0为GHSA-2586-f3p4-hq84修复版。scikit-learn维护者当前安全策略只支持1.9.1及相应新支持版本，本地1.8.0需安排兼容回归后升级，不直接改变生产模型；这不是已确认1.8.0存在特定CVE。核查入口 https://github.com/advisories/GHSA-67mh-4wv8-2f99 、https://github.com/advisories/GHSA-g7r4-m6w7-qqqr 、https://github.com/advisories/GHSA-gv7w-rqvm-qjhr 、https://github.com/advisories/GHSA-2586-f3p4-hq84 、https://github.com/scikit-learn/scikit-learn/security/policy 。该定向核对不是全依赖SCA。
- 实际发现可选独立Streamlit预览原Windows依赖允许受影响版本：GHSA-7p48-42j8-8846/CVE-2026-33682影响Windows上1.54.0以前，GHSA-rxff-vr5r-8cj5/CVE-2024-42474影响Windows上1.37.0以前；官方PyPI 1.54.0要求Python>=3.10。只收紧Windows的原Streamlit依赖>=1.54,<2，原Linux/WSL及Mac兼容条件和其他依赖保持，Windows Python3.9不得静默退回旧版。原config已关闭gatherUsageStats。来源：https://github.com/advisories/GHSA-7p48-42j8-8846 、https://github.com/advisories/GHSA-rxff-vr5r-8cj5 、https://pypi.org/project/streamlit/1.54.0/ 。原精确requirements blob c8fe21e21b80244c7a36fe2bc6d3c2832d924763，使用真实Python3.13.5/packaging25.0解析环境marker，Windows Python3.9—3.13及Linux/Mac兼容对照测试修前1/2（Windows5个子用例失败），修后2/2。运行 python -m unittest discover -s streamlit_readonly/tests -p test_requirements_security.py -v 。新两个已测blob 1cf23848076b09d8f254c05b18d3874e1aa5ddbe 和 c19d99a5ab76bb615fd538a429f3450505ff956d。未安装真实Streamlit、未升级现有用户环境、未改streamlit-release或发布、未实际验证Windows新版兼容。G05.4仍黄（全依赖SCA待），其他许可/全部SDK和遥测/离线制品与权重实物不可凭局部通过签收。

在此前67绿28黄1灰的原台账上，结合本精确正式CI、实测和前述已核调用图，本轮新增14个专项绿：G01.3/.4/.5（已识别跨批重复及两端合同差异修正、共享工具/常量和构建对账；G01.8无字面引用用途复核仍黄）；G02.1/.2/.5/.6（原G限定整合缺口，四套策略/行情/风险/账户、原HTTP与两端版本兼容、统一消费及计算入口；并非认证全部并行成果已合入）；G05.7/.14（原安装更新异常门禁及正式Windows构建，境外不可达影响检查）；G06.6/.7（实际禁网核心启动和本地模型）；G07.2/.5/.6（G候选原功能/权威契约保留、实际CI、配置档案身份与模型停用联动；最终统一组合和实际策略价值另验）。之前3项G02.8/.9和G04.11已获组合正式CI确认，不重复计数。

原96项最新：G01 11绿1黄(.8)；G02 12绿；G03 16绿；G04 15绿1灰(.7)；G05 9绿7黄(.3/.4/.5/.6/.8/.9/.10)；G06 10绿2黄(.2/.8)；G07 8绿4黄(.3/.4/.8/.9)。合计81绿14黄1灰。剩余14项涉及未完全核实的源用途、实际SDK/许可证/传递依赖/漏洞/权重和合法离线完整性，以及最终跨组组合与真实策略绩效历史。严禁把工程测试通过改写成实际外部授权、生产收益、全部依赖安全或最终签收。保留原测试、策略、历史、原发布者和交易授权；新增可选组件安全兼容条件需要正式新SHA CI，不合并、不部署。
