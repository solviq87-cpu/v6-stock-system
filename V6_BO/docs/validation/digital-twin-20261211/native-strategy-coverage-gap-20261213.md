# 原31.a/b接续：原生子策略执行覆盖尚未完整保存

本说明只记录原31“全部现有正式策略/研究策略独立历史验证”的工程接续边界，不新增专项、策略名册、ID、撮合器、UI、manifest或模块；不签31.a/b完成。不运行任何Node、评估器、统计、市场、测试、接口或网络。本次仅定点读源码、原目录和已有证据，新增本文件；原四family×500 unknown、三catalog研究9/22/0及第三全unknown、原历史失败全部保留，不重跑或追填。

## 两处实际覆盖丢失

1. `native-strategy-daily-runner.runNativeDaily` 的GPT同日完整快照门禁通过后，实际调用原 `evaluateMultiStrategy({snapshot,market,strategies:pack.strategies})`。原引擎已返回逐项 `r.strategies`（原identity、strategyId/name/family、pass、配置/规则证据等），但runner只保存GPT整体 `verdict/score/regime`，丢弃逐子策略返回值。未进入原调用、调用异常、实际返回后被其他输入门禁降为unknown等情况，不能仅凭最终family verdict可靠还原每个子项的实际执行状态。
2. `native-strategy-experiment.runRegisteredExperiment` 归档又只保留 `mode/datasetFingerprint/asOf/coverage/audit/independentPortfolios/strategyDiagnostics/strategyComparison/gate/warnings`，另加四family的 `nativeEvaluatorVersions`。原统一返回中的 `native.signals/details` 未写入该归档白名单。`unified-run-audit.strategyEvidenceSha256`只绑定details摘要，不保存内容，也不能从SHA反推出子项。

所以只改DTL读侧映射无法恢复旧归档丢失的事实；只在runner保留 `r.strategies` 也不足以持久保存。原未登记子项应为 **not-recorded（原件未保存）**，不能填成0次、0失败、已独立运行或整体成功。原sourceObservation观察全部src/strategies及analysis/公开config的文件身份，不等于这些文件定义的策略全部执行；注册 `scope.systems` 与 `singleVersionBindings` 目前都只覆盖原 `fourteen/bazi/gpt/python` 四体系。

## 原5子项身份与版本：复用，不造ID

原 `strategies/a-share-strategy-pack.json` 是版本 `1.0.0` 的五条定义：trend、momentum、breakout、quality、reversal，不是“15个正式策略”；旧条件行也不是独立策略数量。该pack五条均无显式 `id`；不能给它们新造strategy ID。原 `strategy-engine.strategyIdentity` 已定义无id时的legacy身份，原 `multi-strategy-engine.scoreStrategy` 已返回 `strategyId:null` 和该identity。

|原name/family|原定义的identity表达式|原strategyId|版本身份|
|---|---|---|---|
|trend/trend|`["legacy","trend","trend"]`|null|pack `1.0.0`及原pack字节SHA|
|momentum/momentum|`["legacy","momentum","momentum"]`|null|同上|
|breakout/breakout|`["legacy","breakout","breakout"]`|null|同上|
|quality/quality|`["legacy","quality","quality"]`|null|同上|
|reversal/reversal|`["legacy","reversal","reversal"]`|null|同上|

表中是原函数定义对原JSON的静态标识说明，本次未调用该函数，不冒实际运行回执。原pack字节SHA为 `f9feecd40bfdc21a647fb2252672eb677887ebf928c4be6178860d0b7a4cf534`。其语义版本不等于完整模型版本；还须保实际Git/module源码身份、原sourceObservation pack SHA与冻结输入身份。已有strategy-service返回的 `strategyVersion/strategyConfigHash` 若原件存在可直接继承；不得用当前配置替旧运行补认证。

原family evaluatorVersion仍按原runner保留：fourteen为 `v6-fourteen-native-2`；bazi/GPT为 `v6-native-daily-2`；Python优先其已核原回执 `python-native/...` 版本，缺证据时原占位版本不表示Python已执行。不能将GPT整体版本自动认作五子项各自已运行的证据。

## 给C原owner的最小两hook合同（提案，未实现）

- **原runner调用处保存原返回。** 只在已有一次 `evaluateMultiStrategy` 周围保留原 `r.strategies` 的有界逐项投影和原pack版本/来源身份；不额外评估、不改阈值/最终score/pass、不改正式策略。逐项必须使用原strategyIdentity/strategyId/name/family，不按名称猜版本。明确原调用是否进入、是否完成、缺数/异常原因，以及最终输入准入状态；实际计算结果和被原门禁拒入不能混淆。原调用未进入时是未运行/缺输入，不是五次实际evaluated unknown；旧件缺字段时是not-recorded。若实际结果含unknown/非法配置/缺规则证据，应保留原声明，不转为fail或有效票。
- **原注册归档保存同一份投影。** 在现有report白名单追加上述有界覆盖记录，并按原冻结输入/程序指纹/原audit核一致性及权限；再沿原原子journal写入和只读归档验证消费。仍嵌在GPT family内，不扩 `SYSTEMS`、不新增账户、独立组合或另一套manifest。原audit可继续绑定同次details，但hash不替代投影正文；旧归档只读保留，不能追补为当时已保存。C应在原归档一致性断言中约束此新增正文，不能仅把它当任意展示字段追加。

建议原测试合同只复用已有native实验夹具：完整同日输入确实进入原调用并保五原identity；缺快照不进入；调用异常不记完成；整体因其他原输入门禁为unknown时不提升子项准入；保存后原只读归档返回相同投影；原pack/实现/输入改变仍拒错误reuse。保fixture/synthetic声明，不用人工positive当真实历史/PIT；无需重跑已有效的四family×500或重放旧市场。这是待C处理的断言合同，本轮未新写或执行测试。

## 实际已有consumer与其余研究目录

现成消费路径为 `runUnifiedStrategyProject → runRegisteredExperiment`，读侧 `native-strategy-experiment-view.readNativeExperiment(root,{experimentId,includeReport:true,asOf})` / `readExperimentConfig`，以及原 `scripts/unified-strategy-project.js --read-experiment --experiment-config <私有实验配置>`。原read只读取原journal及已存报告，不执行评估器，不认证收益；沿此接续不需要新API或正式UI。DTL可以提供本说明、原数据身份与上述断言合同，未来仅摘录已存覆盖报告；无法以当前只读consumer替代C必须保留的执行事实。

研究目录也已存在，不需重建：

|原目录/导出|现有版本或身份|已有执行/消费范围及不可自动覆盖的部分|
|---|---|---|
|`research36.json`；`research36.getCatalog/settings/evaluateResearch36/backtestResearch36/experimentResearch36`|catalog `research36-20261113-v1-data1`；36项原id/各version/configHash|evaluate返回逐项evaluations；backtest接受一个原strategyId，experiment对该ID分窗，不会自动轮完36。观察流水线的36项快照不自动等于36项独立历史回放。|
|`research-playbooks.json`；`research-playbook-engine.evaluatePlaybooks`|原目录版本 `2026-11-04`；10项原id|strategy-service/scanUniverse保playbookAnalysis；不是native四体系独立账户名册，不能据末端快照签全部逐日验证。|
|`open-source-research-signals.catalog/evaluateOpenSourceRules`|原2项id；原Git/module SHA，无单独semver不发明|原historicalExplanations已消费并保原状态；不在native四体系manifest中逐项映射。|
|`linked-factor-research.catalog/evaluateLinkedResearch`|原3项id；原Git/module SHA|旧linked-three已执行及独验9/22/0、第三全unknown继续继承，不因其它名册缺口重算。|
|`quality-volume-reversal-research.catalog/evaluateQualityMomentumResearch`|原3项id；原Git/module SHA|原historicalExplanations已消费；某原research36独立入口也可选其原reversal规则，不自动等整目录已独立回放。|

`research-explanation-projection.historicalExplanations` 已输出上述2/3/3三个原catalog及各自结果，`eight-point-research-pipeline.publicRules.researchCatalogCount`只计这2+3+3，不涵盖research36、10playbook和native全集。原公开模型库是上游工具/设计元数据，不是策略执行覆盖manifest。当前未找到一个可直接继承、跨这些原命名空间且同时绑定全部原版本/输入时点/独立运行事实的等价完整manifest；这不表示未映射条目都从未运行，只表示不能由现有四体系manifest自动证明覆盖。

原93bb五形态、9815六风险形态是具体数学研究输出，和上述原策略体系/目录分开。不能将形态谓词、同源OHLC多次条件或48b条件消融换名为新的正式策略、独立证据或全策略历史验证。

## owner等待与真实缺数分列

**工程等待：C原native研究版本/归档owner。** 两处持久覆盖hook和原一致性门禁属于C core，DTL不自行修改。root沿原共享台账交C，用户已授权继续有价值执行，不需再次向用户索批准。C接续前只能解释旧报告not-recorded，不能用sourceObservation或“代码存在”补造执行；该等待仅约束这项覆盖，不阻原80其他独立研究。

**真实输入缺项：DAT/C供数、QS证据合同与原策略owner。** 当前五股历史K线首次可知仍为2026-12-12；不能倒填2024至2026-12-11的当日正式判断。GPT需原同日完整因子和六项市场字段；fourteen/bazi/Python也需各自独立来源/时点/证据，Python三轮不能由OHLC或另一模型补造。完整PIT名册/历史状态/公司行为/合法适用来源和成熟可成交条件未具备处继续unknown；收益与样本外效果不从缺数据推出0或失败。工程补好并不解除这些数据门禁，补数据也不能恢复旧丢失的正文。

## 固定源码身份（选定引用，不冒全依赖闭包）

定向读本 `6622fe7a5051aee658ffb9a9aad520697fa9ce81`；下列19文件与dev基线 `a5f3dbe2d95dc6267fb2af265c7d7649745e7e8d` 原字节相同。这里只读Git对象/计算文件身份，不运行源码；后续C合法修复不要求现工作区永远等于此历史字节。本说明不是已修证明、实验结果或验收条目。

|原path|bytes|SHA256|Git blob|
|---|---:|---|---|
|`V6_BO/src/core/native-strategy-daily-runner.js`|18489|`9d01e04455e8dd0888e078474ee1f442ec1efa232a535b99cd010668a7d71cc4`|`6aec33d593c1e9dd95844fdac488b3c432c9f691`|
|`V6_BO/src/core/native-strategy-experiment.js`|20617|`014689fd25beb1c3a309cef636e12fffb8204fa5e0db368a979ce04d74de7ec1`|`682d1322b07bd4ccfc87b58d8b5c01a9e0db2543`|
|`V6_BO/src/core/unified-strategy-project.js`|3037|`38235f7acc8149a349b2024ac1ea8920d2ec911afa1fc405b43ded2131506512`|`70762f7cd6dada13a3f46dd559495ab64ea7156a`|
|`V6_BO/src/core/unified-run-audit.js`|1802|`beecf0aff05505d06e24f54478881f0869df98d2fdf577d010350dae10425434`|`c3a5fc0c6b99517f069ec253a222aa4e18ef971c`|
|`V6_BO/src/core/native-strategy-experiment-view.js`|7949|`00389ac404f8cf5f2035d03280c4c68cffac46545a9d053b58a502a8dc729d4a`|`31e4f559c2322dae6820a85c4b3078d12e9a1167`|
|`V6_BO/src/core/independent-strategy-attribution.js`|15807|`1b04cbc23c112e6247bb4f1f2167f270408f2fa187b202ad3cc3da7a32c01101`|`764c7bb024eda02a8d24f0cd4e2b85342679a57e`|
|`V6_BO/src/core/strategy-engine.js`|4554|`ea4fd27d8ac5044088da462a782060328eca7bfc99e229303b7f41acef6243b9`|`19049860652365af0c6260057abed045e43d3136`|
|`V6_BO/src/core/multi-strategy-engine.js`|3661|`54d5a85c69c3da72d533552918dc582f3ac828f84b278b42271bdf725407a1fa`|`7d4af87bc87fc2e827cd3af158225ccfdc613943`|
|`V6_BO/src/strategy/strategy-service.js`|5605|`9a2141da7823db635440bbab3da24da29f81feafe9d5ae77ffb83336b2a363cf`|`43eccb41a0bc06d675f4851946dbbbea11ec32c6`|
|`V6_BO/strategies/a-share-strategy-pack.json`|3603|`f9feecd40bfdc21a647fb2252672eb677887ebf928c4be6178860d0b7a4cf534`|`aaab1d62217d8f37419fc9a205481e85c6619534`|
|`V6_BO/strategies/research36.json`|30474|`e7d837f69d9e8a8c2a230cd78ce90fc42796c4567ec5d16925d49ac52963d8b2`|`17f3948c717af20f9a4e9ea128f5fb514014eeda`|
|`V6_BO/strategies/research-playbooks.json`|3664|`7e86fdcd7dd0c4aadb8bcb0b2ccbebb225d721b370759ddc423ea201d9a1b751`|`767be406af7358df31b135d05667e19c0af15d96`|
|`V6_BO/src/strategy/research36.js`|29402|`0effaec2d9f5908434f2f1d83c528a8f74c81173a64edea57b739fd4fc073731`|`acfbe582091a9c7acb48b0d299c8ac5ec05ca5e6`|
|`V6_BO/src/strategy/open-source-research-signals.js`|6506|`644b772f25a00ed4454a515ba7e43a6e32ce395f621e04431b41232c5919c076`|`dcab5f9721df12fdb49c8dcf1bb191af25ca9be9`|
|`V6_BO/src/strategy/linked-factor-research.js`|8525|`64284322bab38b526ee90f41a6b7ab475d342f976f859b8bfcf3399dc56ee27c`|`3d8533591e8bbfc7253d5042f781c5727a3ab028`|
|`V6_BO/src/strategy/quality-volume-reversal-research.js`|8298|`76d187b9662190ac1f2dda2c754f6f1e8366e4639288bd00ccf8d5609da57297`|`50d7e0f11b6e0c3c8272ed9ee3c9f8458535ceec`|
|`V6_BO/src/core/research-explanation-projection.js`|10436|`4ba07c3f2e020c9635a057cc1f33fbf3fb437255cde3f7c7743c6068f548f419`|`7350472c42a6a9ac74f5250717c963e3f077b9da`|
|`V6_BO/src/core/eight-point-research-pipeline.js`|13124|`fc57dc68ee343e6da53cd1c44944d94a668a82df97d3f48f0b7e2a79f27e6081`|`a3980e0480eb5b55ba136ad04c51aa19972b7ffd`|
|`V6_BO/scripts/unified-strategy-project.js`|3025|`aed169b5be92a689ac644679b51592cc176e7da48daa267bf767073b11254aa2`|`f6f3dc4c662bc4429e08394f1fbe22fe794739c6`|
