## 117项最新工程候选（20261202ai，未部署）

原117行均补有明确范围的展示/原适配器证据，0项缺此类有限证据；不等于117项完整业务或生产签收。最后20项40个双端案例、167项组合与同树原117契约/原生业务再验通过，准确源、原失败及范围见[最新回执](validation/capability-final-paths/manifest.json)与[实际修复和现场步骤](CAPABILITY_CLOSURE.md)。最终HEAD完整门禁另验，历史结果只属于各自精确提交。

## 117项续验第四批（20261202ah，未部署）

#687已合并dev@ce84abc5。准确代码检查点6d93c05280ae06cee441707068a59195fd97f3ac的40个双端原生研究案例、82项定向测试及原纪律浏览器检查通过；全仓静态检查通过，最终HEAD完整CI另验。原117行台账97项具有限定原生展示证据、20项仍待补齐，完整业务/生产签收另计。[原始回执](validation/capability-research-paths/manifest.json) · [汇总](validation/capability-research-paths/summary.json)。

## 117项续验第三批（账户与授权，未部署）

准确代码检查点b8572a875eb57af15ed238db8750a6f720275955：20项原能力、40个双端原生案例及67项原有安全/持久化定向测试通过（0失败/跳过/取消）。[原始回执](validation/capability-account-paths/manifest.json)与[汇总](validation/capability-account-paths/summary.json)绑定该提交，不代替最终HEAD完整CI。当前77项有有限原生展示证据，40项仍待补齐；完整业务和生产签收另计。

## 117项续验第二批（20261202ag，未部署）

#684已合并dev@a7c2e2d。本批20项原能力、40个双端原生案例及59项定向回归，准确代码检查点71acb4e8f3366b9ed8f628632579fe0340062656通过；完整CI另验。原117行台账当前57项具有有限原生展示证据、60项仍须补齐；所有117项完整业务与生产验收均未据此签收。见[原始回执](validation/capability-market-paths/manifest.json)、[汇总](validation/capability-market-paths/summary.json)及[实际修复和剩余条件](CAPABILITY_CLOSURE.md)。

## 117项续验（20261202af，未部署）

[当前缺陷、实际回执、117项分层与仍待继续的工程工作](CAPABILITY_CLOSURE.md)。保留所有历史范围，不把局部合并当作全部签收。

## 20261202ae 精细联动续作

[真实缺陷、当前117项证据、事件接线、反向检查及回退](LINKAGE.md)。基线8d0e130；不替代下方历史版本记录，原40/305任务及生产待验范围保留。

# 绯曜三组统一验收与部署交接

[40 项主台账](tasks.tsv)按工程、真实设备和正式运行分别记录。每行列出原要求、对应原组编号、已测条件、回执和剩余条件。原三组共 305 条，第一组 72 条、第二组 60 条、第三组 173 条。原文、批次和原版本状态可向两个方向追溯。第二组已有 60 条原表，另称 18 章的长任务书尚未取得。第三组已恢复 96 条核心和 77 条分章条款。[原 305 条逐项索引](original-items.tsv) · [原材料、批次和证据范围](scope-recovery.md) · [第三组原文](source-group3.md)

## 版本和并行来源

| 检查点 | 准确标识与适用范围 |
| --- | --- |
| 开工基线 | dev 的 36f9daab7ec367096650aa96ad1d5c4c1ca1b5d0，首轮纳入 #668–677，历史报告依各自所测提交保留。 |
| 首次组合 | bf538773d161aa2f5879466e927bc902c9808644 初始定向组合 381 项中 380 通过，另有完整设置浏览器失败。各修复的前后证据随分项提交。[初次组合](validation/regression-initial/manifest.json) |
| 共享修复检查点 | ff0ffd09840e060f8b6c04ad13a359bc99736c21，V6_BO 树 1323b6a7ec5b32ae6a6267e81b790cea3d165e85。包括视口、原双通道输入保护、市场摘要消费及对比度修复。随后继续接收保护性优化。 |
| 后续并行来源 | #678 的 97d2ec0fd8fd0925c3e43ffdb02236ec0fb2c1be 保留分组历史，#679 的 cb97861c0cfde20aae760964e583e730a61d4fab 是另一合并候选。总管选入三形态工程包及原测试、只读交付体积审计、两套基准、ws 锁文件安全修复。共享函数按差异复核，两套候选各自的历史测试留在原范围。[#678](https://github.com/solviq87-cpu/v6-stock-system/pull/678) · [#679](https://github.com/solviq87-cpu/v6-stock-system/pull/679) · [保护性优化交接](../fayo-lightweight-20261202/README.md) |
| 交付版本 | 拟交付版本标签 20261202ac，由总管统一后端、原生页面资产及 SW。现场正在使用 738c92b617b9ca0a790c989ac029881ef05a864e 为用户自报，当前未读取线上实例。签收使用最终审查 SHA、树、包哈希和对应 CI。 |

上述旧组合及实验不能签发最终版本的全量或双端验收。源候选、精确回执、现场负责人分别签收。用户报告既有公共 19e1****64f1 和私密 db0f****0198 两路已配置工作。本次验收只记录脱敏标识。接口配置状态、网关受理、手机收到和用户查看分别留证。[分支与历史门禁](validation/source-ci/manifest.json) · [原设置隔离浏览器](validation/technical-browser.json)

## 按目的查验

| 核验对象 | 工程证据 |
| --- | --- |
| 顶栏、导航、两端视口、颜色和图形 | [视口和几何](validation/visual-review.md) · [补充颜色样本](validation/visual-surfaces-summary.json) · [图形字形实测](validation/visual-chart-ink.json) |
| 117 个入口、角色、字段和业务结果 | [能力台账](validation/api-capabilities.tsv) · [原 HTTP 和浏览器](validation/api-audit.md) · [补齐市场旧摘要字段的双端回执](validation/api-digest-native.json) |
| 双通道、候选输入、验证码和升级 | [第一组07–11的30条](validation/technical-07-11.json) · [两个会话交错](validation/coord-stack-settings-crossing.json) · [配置回滚演练](validation/technical-rollback.json) |
| 实时通信、权限、事件、性能及自动化 | [业务路径和八项能力](coordination.md) · [原本地 HTTP](validation/coord-stack-config-http.json) · [同输入 Node 基准](validation/coord-stack-benchmark.json) |
| 源码来源和研究 | [原材料审计](source-audit.json) · [十项目研究](research.md) · [固定十份许可、十二份源码或规范](validation/research.json) |

## 部署方签收与回滚

1. 记录总管最终指定的完整提交、源码树、CI 链接、包的 SHA-256 和实际环境。完整运行入口是 V6_BO 的 Node 后端和原生页面。桌面和手机分别访问同一后端的 / 和 /m。配置、账户、授权设备、自选、推送/学习/历史数据保留原持久卷和原路径映射。盘点 V6_USER_SETTINGS_DIR、原 config.json 路径及其他已设置的数据目录，只保存脱敏状态、备份时间与代次。[原发布入口](../../../DEPLOYMENT.md) · [原配置连续性审计](../../../V6_BO/scripts/settings-continuity-audit.js)
2. 使用同一精确 SHA 的三种包。full 用于完整留档，development 保留开发测试与历史索引，runtime 服从原运行入口的文件选择。使用仓库外的新输出路径，按相同 profile 分别 build 和 verify，核对清单中逐文件哈希、权限、被排除项目的恢复索引与整包哈希。构建成功、部署软件接收、线上运行须分别登记。[打包和逐文件校验程序](../../../V6_BO/scripts/build-complete-engineering-bundle.py)
3. 部署方获现场授权后，在原实例部署。恢复锁定依赖、运行只读预检，切换前记录在用版本、资产缓存及快照。切换后分别核对 /api/lock/status、双 HTML 的版本、资源与 SW、编辑/观看权限、配置修订、双通道脱敏状态、账户历史及重启持久。任何正式验证通知均需按现有授权单独执行；两路网关及设备实际结果分别登记。[只读来源交接](../../../V6_BO/scripts/fayo-release-handoff.cjs) · [本地版本接口样本](validation/regression-initial/version-contract.json)
4. 如版本不一致、授权/配置失效、丢历史或共享读回错误，记录错误时间、角色、接口、版本和脱敏回执，暂停新版本写入。保留现场新旧卷和版本，按原部署软件回退到上个已验程序。若升级期间有新写入，先用原迁移与兼容核验核对修订及历史，再决定数据恢复范围；直接用空目录或旧快照覆盖会丢失有效记录。回退后核对上述入口、真实配置继承、账户/历史和防重复发送。原隔离演练验证9项保护；实际容器重建、安全回退和真机签收仍需现场回执。[隔离回退演练](validation/technical-rollback.json)

离线执行 python3 docs/validation/fayo-unified-acceptance-20261202/validation/verify-ledger.py 可复核 305 个编号、173 句原条文、批次和双向映射。它只签发索引完整性。[复核程序](validation/verify-ledger.py)
