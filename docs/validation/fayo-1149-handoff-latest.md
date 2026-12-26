# 绯曜 FAYO #1149 跨账号接续开发总指令

## 2026-12-26 · 统一隔离候选 #1151

- [本轮 TXT 交接](fayo-1151-handoff.txt) 与[原档增量及页面回读](fayo-1151-progress.md#batch350)。基线 82203c67，#168 正式 953。下次先核对 PR #1151 远端 SHA 和 CI。
- [79330c88 后续断点](fayo-1151-progress.md#batch345) 核同股撤回、收盘两池、采集时间和双角色读数。#168 正式登记未变。
- [4d7a387a 后续断点](fayo-1151-progress.md#batch335) 包括收盘恢复、UI13、EV05 与 C26。12 月 22 日和 25 日矩阵分开，未更改 #168。
- [33e7d725 后续断点](fayo-1151-progress.md#batch332) 包含首轮计时、只读隔离、申报及财报原档、诊断回读、UI12 核对。旧提交后端未过缓存指纹门禁，勿沿用为绿。仅 PR #1151，待复核和正式登记分列。
- [bd15844e 后续断点](fayo-1151-progress.md#batch324) 包括 C29/C38 实际身份、SYS39 恢复和预算、验收查询隔离及 R23 双股回读。正式签收只认 #168。未发布。
仅在 `integration/fayo-wb129-phoenix-20261226` 继续。实际 head 和门禁见 [PR 1151](https://github.com/solviq87-cpu/v6-stock-system/pull/1151)。尚未获准合并或上线。下文历史批次按其原时间、原范围保留。
- C01 先前在指数不完整时丢失有效快照时点，也把重点轮询完成误标成行情成功。已分离这两类时钟。用 [12 月 25 日 5584 行原档](fayo-1151-browser/snapshot-clock.json) 启动隔离实例，根入口和 /m 分别以编辑、只读身份复核快照时间、503 清除与恢复。原档字节未变。此项不证明盘中实时成功。
- [MD36 原盘中失败证据](fayo-1151-browser/focus-gaps.json) 上午实收间隔峰值 12454 ms，早、下午均有主备同时缺报。尾部窗口正常不能推翻全程缺口。保留 8 项待验和 42 项外部原编号。
- 3ea39442 的[双宽度隔离回归](fayo-1151-browser/isolated-regression.json)和[变更明细](fayo-1151-progress.md)含选股按钮遮挡、风险配置并发与权限切换。最新 CI 按 PR 实际提交另判。
- [14 个字段提请复核](fayo-1151-field-review.json) 仅限原批次和原范围。诊断、量化精选与竞价共振均未计入签收。
- 0cb99ea9 后续复验覆盖启动前检查点、私有写回调及重放错误脱敏、离线壳静态依赖、C23/C37 分母与拒绝标志、相似样本证据、DTL 旧源码分代核验。完整回归须以同 SHA 最终状态为准，前批取消不计通过。
- S3-K3 已复验独立备份及权限。空白主实例原先缺治理文件，现于首次读取前使用原治理写入器，仅从当前时刻起记录。见 [设备恢复](fayo-1151-browser/devices.json) 和 [原件恢复](fayo-1151-browser/notifications.json)。新进程拒绝旧短会话和三项私有读取，原件重复导入增量为零。使用隔离身份，无实发、无真机。server.js 变更同步复算候选指纹，另核对其余 24 个信号文件保持原凤凰字节。
- #1151 的 af33e530 网页构建及 44 项网页测试通过，后端完整包超限，已改为外层首批加续卷，仍核对全部 Git 文件并限制总展开预算为 512 MiB。完整 CI 以候选新 SHA 的流水线为准。
- C19 [修订回读](fayo-1151-browser/news-revision.json) 使用 12 月 25 日上午封存原档，265 条记录含 30 条修订。对一例修订按前后截点回读，编辑与只读各两个视口通过，未发送通知。没有真实撤回样本，未签收。

- dev 为 `9afcee50a5de318aa48b6bfa10e152120ec534f1`，共同基点为 `e59f7a05baefb499200029ae86561e6c90e84fbf`。#1149 的 `4baad166ee0d8c879e1f4cfce30fc55188e2fc0d` 已在两支。WB129 `9f6f551d2edbe969c4abb9b6bccaf0b40bdf9e65` 与凤凰 `9846b205729ff05d543923cb872fce27922c828d` 从 `6defad0079b8517109cc7914fdf3062244e4756f` 分开。统一提交 `a846db3347735896dd44eb0e9f4457e0cd351610` 保留两父提交。回退联调时另建隔离工作树检出该提交，回到整合前则分别检出两个父提交。不得强推或改写 dev。
- [Issue 168](https://github.com/solviq87-cpu/v6-stock-system/issues/168) 在 2026-12-25T23:24:51Z 的正文已登记本人确认的 C16、RT013、RT015、REPORT12 原范围。953 正式签收，170 待技术裁定，23 缺口、33 依赖、8 盘中、42 外部。原 949 是历史基线。用 `python V6_BO/scripts/verify-unified-168.py issue.json export.csv` 交叉核对，更新 Issue 后须重新核实版本。处置事实、汇总和候选均不能代签。
- [46 个缺失的逐提交回执](fayo-1151-per-sha.json) 已逐项核对实际作业。WB129 的 38 个之外，另 8 个来自原 #1149。候选 76e3cc5f 的 [全历史覆盖](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/51866263067/job/160352608541) 和 [Linux 回归](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/51866256196/job/160352587169) 成功。后续 SHA 须以其独立门禁为准。
- 真实原档隔离浏览器取证见 [逐字段](fayo-1151-browser/matrix3.json)、[128 项对照](fayo-1151-browser/compare3.json)、[连切三股](fayo-1151-browser/switch.json)、[四组 22 池](fayo-1151-browser/pools.json)、[原入口及只读限制](fayo-1151-browser/pool-entry.json)。编辑与只读均未发起重算。POOL01 缺完整扫描回执，POOL04 缺 65 条原生涨速，POOL22 缺同批候选。
- [40 项目录四组操作](fayo-1151-browser/catalog.json) 分开记录页面可见、定位标题、查看内容与超时。HTTP 清单记录操作期间请求，含并发刷新。只读 C38 两次超时源于误请求编辑专用异动明细导致会话失效，修复后[两种宽度回读](fayo-1151-browser/readonly-radar.json)均保留会话，数据不完整仍展示部分未接通。另见 [C23 日期选择回读](fayo-1151-browser/learning.json)。浏览器宽度不代替真机。复核命令为设置原档环境后在 V6_BO/scripts 下运行 `FAYO_PHOENIX_CATALOG=1 python verify-frozen-switch.py 新文件.json`。可用 FAYO_PHOENIX_ONLY=C38 与 FAYO_PHOENIX_PROFILE=1440-view,390-view 限定增量范围。
- 调度计划取自原回调实际开始时间及统一周期，来源退避、页面读取、回调、业务成功和报价时效分别处理。未观测到回调时不预测。12 月 25 日下午原档复核 12 批，上午 11 批缺同批名册，不能用下午名册替代。后续守候已补同批归档及摘要核对。FD182、FD191、FD200、FD209、FD229、MD14、MD15、R17 保持盘中待验。
- 长版 24 点仍按 S1-K1 至 S8-K3 各自原条件。原核证程序本轮复算为继承 2、通过 3、部分完成 17、未通过 2。上述新增证据只补相应子条件，未自动晋级整点。不得以 Radar 编号代替。
## 2026-12-25 · WB-121 真实历史样本外回测、5 项失败统一核对与最终统一交接

- 指令来源：用户《请主代理直接继承 G1～G3 已完成的全部成果，不要重复开发……完成真实历史样本外回测，核实筑底识别、次日低开风险、误报漏报率及交易成本，不以单元测试代替实际效果验证》；直接继承 WB-119 已闭合的 LAUNCH-G1/G2、GAP-G1～G3、BT-G1/G2、DISPLAY-G3，零重复开发、零新增回测引擎、不调参、不改正式权重/阈值、不扩范围、不放宽验收标准。
- 提交与远端核实：`14adcc3508b2d8841d2f9e3176e5f7bd90661b08`（WB-121 真实历史样本外回测与实际效果验证）已推送候选分支 `workbuddy/fayo-lineage-coverage-20261223`；GitHub API 核实 PR #1150 head=`14adcc35…`、state=open、draft=true、merged=false、commits=170；本交接提交及最终 SHA 以推送后再次核实为准，见最终统一交接报告。
- 关联测试 5 项失败统一核对：冻结常量组合 196/193/3 + 相邻组合 161/159/2 共 5 项，逐项定位为 3 项既有合并基线漂移自指门（钉不可变 SHA `be9953c8` / `cd775109` / `63fc9678` 与 #1149 侧独立修改 operations.js / research.js / tianshu.html）与 2 项既有 Windows 环境门（symlink EPERM、隔离 learning HTTP 服务未启动）；`batchIntroduced=0`、`existing=5`。本批未改任何源码或测试断言，不放宽门禁、不改写原负责人基线、不虚假签收；Linux CI 复验确认环境差异，失败不计通过。证据 `docs/validation/fayo-wb121-real-history-holdout-20261225.json`。
- 真实历史样本外回测（不以单元测试代替实际效果验证）：合法免费公开源、零新增费用、不落生产行情数据；新浪不复权 400 根真实日线 × 6 标的（600519/601318/600036/000001/000858/601899），腾讯 qfq 仅价格口径交叉核对、不混入未复权成交/限价判定；共同交易日 400（2025-05-09～2026-12-25），`splitDay=280`，样本内 280 / 样本外 120 个交易日（2026-07-03～2026-12-25）；720 名义单元、714 个有次日证据的可评价单元，末日 6 单元保留未知、不补零；严格门拒绝 mock/simulated/fixture/synthetic/dummy/stub/test-sample 来源标识。可复现输入 `docs/validation/fayo-wb121-holdout-real-input-20261225.json`（SHA `4f5a0f451290b17e6e3e178fd0ac956c851864d53765414dd4e47b656b4b9535`）。
- 真实执行：复用既有 `evaluateEarlyOpportunity`（60 根真实未复权收盘 bar 滚动）、`evaluateOvernightGapRisk` / `riskOverridesOpportunity` / `gateOpportunity`、`validateLaunchGapHoldout`、`costStress`、`barsToIndicators`；CLI `node V6_BO/tools/research-runner.js launch-gap-holdout docs/validation/fayo-wb121-holdout-real-input-20261225.json` 真实执行 status=0，CLI 与进程内报告 `datasetFingerprint=56cf14956d4666f79cd231040c43f2ed66f62d59ac88673ac460e302d69e78f5` 一致，六类指标均 `descriptive-only`。
- 实际效果（描述性观测，不构成收益承诺、校准概率、因果或独立样本认证）：筑底识别信号命中 129，其中 `early_ma_convergence`=16、`early_macd_near_zero`=16（G1/G2 如实统计、无补零）；次日低开风险 level low=704 / elevated=10 / high=0 / unknown=0，类别 overnight-gap-down=461 / none=253，低开 >3% 10 次、>5% 0 次、veto 0，平均缺口 -0.1997%；混淆矩阵 TP=17/FP=14/FN=351/TN=332（denom=714），误报率 0.0405、漏报率 0.9538（沿用"同股命中/未命中日期与次日收盘方向"既有口径，非全市场漏选率）；突破失败 8/714（0.0112）；最大不利波动 -7.1509%；往返成本口径 2×8+2×10+5=41 bps，四场景成本压力零成交（`selectCandidates=null`、`returnPct=0`），仅登记成本敏感性与口径、不宣称收益或可成交认证；次日 9:25 竞价证据与前日预测分离，前日缺证据返回 insufficient-data/unknown、不默认低风险。
- 证据链保护测试：`V6_BO/tests/real-history-holdout-effect.test.mjs`（4/4/0）仅保护输入/证据/CLI/5 项分类逐链一致，明确"实际效果验证来自真实 CLI 执行，不以单元测试代替"。一次必要统一复验：关联 8 文件组合 49/49/0、`npm run check` failures=[]、`git diff --check 4baad166 HEAD`=0、工作区提交后干净；本批仅新增 3 文件（1 测试 + 2 证据），未改任何正式源码。
- CI 结论（head_sha=`14adcc35…`）：6 次运行中 5 项 success（`V6 CI`、`V6 UI Browser Geometry`、`V6 Release Gate Quiescence Guard` PR/push 两次、`V6 Per-Commit Smoke`）；`V6 PR Commit Coverage` 于 `Check exact PR head against each real per-SHA test result` 步骤 failure，经查该 workflow 连续 8 批（7aea0622、9d2e293b、99e976b5、cb64f4ca、9a35bc41、80ad698b、b014c939、14adcc35）均 failure，属既有合并历史结构性缺 `v6/per-commit-smoke` 状态，交阿音统一裁定，不擅自发布状态、不改门禁、不伪造结论。
- 接口冻结核实：`diagnosticImplementationManifest` 456 文件 / `43ee211c0078445f61ce7a6849290f3276ae49b39a284fcf462ad11116799b3e`；`buildSignalRuleSourceManifest` complete/25 / `7c04181ffa1e9f539927b25d936cd6165ef5eb8e1b2f075e1ede7dd6e1769b11`；SEEDS=26、policyFiles=16、research-workspace files=24、signal-rule-manifest FILES=25 未变；本批新增文件均不在冻结闭包内，指纹与 WB-119/WB-120 一致。
- 凤凰（MUSE）交接：本索引与 HANDOFF / DEPLOYMENT / handoff-latest 四处交接已同步 WB-121 真实回测结论、SHA、CI 与指纹；凤凰九项评分正式化、**原卡片逐卡接线**与**真机双端验收**仍属 MUSE 侧，验证有效后再提交晋级申请；零新增接口、零重复开发。证据目录 `docs/validation/`（本批 2 份 WB-121 证据 + 1 个证据链保护测试）。
- 剩余集中登记（交阿音统一裁定，单项不停止任务）：3 项自指基线漂移门与 2 项 Windows 环境门、C03/C37 正式签收、`V6 PR Commit Coverage` 结构性缺状态、47 项候选技术签收结论、C65 原数据/观察期、8 项盘中只读验证延期、42 项外部条件阻断、BSE 2027 原站休市证据、凤凰九项评分与真机双端验收。
- 边界：零新增费用、不合并 dev、不部署、不实发通知、不实盘交易、不擅自签收、不改正式策略权重/阈值、不新增任务或重复卡片、不覆盖历史证据、不重做 949 项已签收、不放宽验收标准。

## 2026-12-25 · WB120 后最终收口裁决、最终整合与凤凰（MUSE）交接

- 裁决来源：用户 16:04《【FAYO｜WB120后最终收口裁决】》，阿音已核对最新远端提交 `99e976b5`，由其承担技术裁决与验收；直接执行、不再反复请示，单项阻塞不停止整个任务，全部可自主完成事项收口后一次性交付。
- 批前不可变 SHA：`99e976b57337212eb444d5a27ec73365771e7a84`（用户裁决时核实的远端提交）；本批提交序列 `cb64f4ca`（裁决 #3/#1）→ `9a35bc41`（裁决 #2/#5）→ `80ad698b`（裁决 #4）→ 本交接提交；最终远端 SHA 以推送后 GitHub API 核实为准，见最终报告。候选分支 `workbuddy/fayo-lineage-coverage-20261223` 仍独立，PR #1150 仍 open/draft、未合并 dev、未部署、未上线。
- 台账不变：1229 项唯一台账与六类 949/62/121/47/8/42 分母不变；949 已签收不重做、禁止重复计数；C/QS/DAT 维持原正式口径；影子回滚仅影子、正式权重不动；凤凰九项评分维持候选研究；定时发布/publisher 暂不解禁。62/121 内部闭合判定 A46/B39/C65/D33=183 分布不变。
- 裁决 #1：47 项候选按各自原验收条件复核，不叠加其他任务验收条件；REPORT03/REPORT12/REPORT13/UI12 复用 `fayo-1149-development.json` 对应 *Proof 索引共 17 份既有证据文件，禁止重复开发；47/47 证据齐备，全部提交阿音技术签收（不擅自签收）。证据 `fayo-wb120-final-candidate-recheck-20261225.json`。
- 裁决 #2：C03 40/33/7、C37 86/62/24 与原基线一致；Linux 主 CI 草稿预检通过，`V6 CI` verify/verify-web success，`V6 UI Browser Geometry`、`V6 Release Gate Quiescence Guard`、`V6 Per-Commit Smoke`（per-sha 收据与 per-commit-evidence）success；Windows 0700/0600、flock、symlink/EPERM 归为环境差异，失败不计通过、不提前认定 C03/C37 完成。第一亲链 11 提交真实逐提交冒烟 421/6/0（6 项为已登记的自指基线漂移门），不伪造状态、不降低门禁、不重复跑无关测试。证据 `fayo-wb120-regression-acceptance-20261225.json`、`wb120-per-commit-smoke-20261225.json`。
- 裁决 #3：上交所 `c_20261223_10841920.shtml` 与深交所 `stcn id=10140063` 公告原文哈希留证；按原格式补齐 2027 研究日历，七个休市区间、五个周末休市声明、复市日与沪深公告逐项一致；跨年切换 2026-12-31 → 2027-01-01..03（休市）→ 2027-01-04（首个交易日）无缺口无重叠；来源发表日期 2026-12-23 不倒填；冻结接口（BUNDLED_CALENDAR 仍指 2026 文件）与 456/25 指纹不变。证据 `fayo-wb120-calendar-2027-closure-20261225.json`、`V6_BO/tests/research-calendar-2027-crossyear.test.js`（5/5/0）。
- 裁决 #4：日历/数据条件阻塞解除后，A46 直接继承、B39 并入候选复核补证、C65 逐项补证登记（剩余仅原日序列/同日冻结原档/观察期）、D33 按实际条件登记；8 项盘中验证本轮延期、42 项外部阻断保留且不再反复排查，不影响其他任务推进。证据 `fayo-wb120-remaining-1229-closure-20261225.json`。
- 裁决 #5：筑底启动与隔夜低开风险沿原任务验收三契约——前一日缺真实风险证据不得默认低风险（最小加严：`gap===null && category===null` 返回 insufficient-data/unknown，保留时钟、既有 G4 断言不变）；次日 9:25 竞价证据与前日预测分离（三段状态机、previous 仅作阶段/时钟门、post-open 独立类别）；未验证策略不得改变正式准入（researchOnly/canTrade/canNotify/certifiedLive/weightsChanged 与 server.js 三处 veto、四处 nextDayLimitProb 形态不变）。组合 40/40/0。证据 `fayo-wb120-launch-gap-acceptance-20261225.json`、`V6_BO/tests/overnight-gap-final-acceptance.test.js`。
- 接口冻结核实：`diagnosticImplementationManifest` 456 文件 / `43ee211c0078445f61ce7a6849290f3276ae49b39a284fcf462ad11116799b3e`；`buildSignalRuleSourceManifest` complete/25 / `7c04181ffa1e9f539927b25d936cd6165ef5eb8e1b2f075e1ede7dd6e1769b11`；本批新增/修改文件均不在冻结闭包内，指纹与 WB-119 一致。SEEDS=26、policyFiles=16、research-workspace files=24、signal-rule-manifest FILES=25 未变。
- 一次必要统一复验：`npm run check` failures=[]；`git diff --check 4baad166 HEAD` 0；`changedDocs` 草稿预检复现 OK；关键组合（日历 5/5/0、裁决 #5 40/40/0、draft 49/49/0、Windows 五组合 56/49/7 环境门）条件跳过 0；工作区干净。
- 凤凰（MUSE）交接：本索引与 HANDOFF / DEPLOYMENT / handoff-latest 四处交接已同步并核实最终 SHA、CI 结论与指纹；九项评分正式化、**原卡片逐卡接线**与**真机双端验收**由 MUSE 侧接手，验证有效后再提交晋级申请；零新增接口、零重复开发。证据目录 `docs/validation/`（本批 9 份 WB-120 证据 + 日历配置与两个测试文件）。
- 剩余集中登记（交阿音统一裁定，单项不停止任务）：`V6 PR Commit Coverage` 合并历史结构性缺 `v6/per-commit-smoke` 状态（不擅自发布状态、不改门禁）；C03/C37 正式签收与 3 项自指基线门、2 项 Windows 环境门；47 项候选技术签收结论；C65 原数据/观察期；8 项盘中延期、42 项外部条件；BSE 2027 原站休市证据未取得；凤凰九项评分与真机双端验收属 MUSE 侧。
- 边界：零新增费用、不合并 dev、不部署、不实发通知、不实盘交易、不擅自签收、不改正式策略权重/阈值、不新增任务或重复卡片、不覆盖历史证据、不重做 949 项已签收。

## 2026-12-25 · WB-120 统一裁决落地、现有 CI 根因修复与凤凰交接核实

- 裁决来源：用户 15:08《【FAYO统一裁决】》，由阿音代表用户承担技术裁决与验收，替代 15:06 的逐项裁决回复；不再逐项提出选择题，在已有授权内持续推进，单项阻塞不停止整个任务，全部可自主完成事项闭合后统一交付。
- 批前不可变 SHA（经核实、按裁决第 5 条钉住）：`7aea0622695fde34504dca477453191195d0e26c`；候选分支 `workbuddy/fayo-lineage-coverage-20261223` 仍独立，未合并 dev、未部署、未上线。
- 台账：1229 项唯一台账与六类 949/62/121/47/8/42 分母不变；949 已签收不重做；C/QS/DAT 维持原正式口径；影子回滚仅影子、正式权重不动；凤凰九项评分维持候选研究（验证有效后再提交晋级申请）；定时发布/publisher 暂不解禁。
- 本批完成：47 项候选逐项按原标准复核补证（43 项证据齐备可提交阿音裁定、4 项需补证）；42 项外部阻断逐项登记真实阻断与解除条件（不擅自采购或解除权限限制）；8 项真实交易时段只读验证安排（2026-12-25 15:08 已收盘，待下一真实交易时段，不实盘交易、不实发通知、不伪造结果）；C26/C39 共 65 项逐项核实点名证据并登记真实剩余动作；现有 CI 失败根因定位与最小修复。
- CI 根因与修复：`V6 CI` run `51743382623` 的 `Draft batch preflight without repeating complete acceptance` 因 `scripts/ci/runner.cjs` → `changedDocs(p)` 末尾 `git diff --check 4baad166 HEAD` 失败：两个文件以 CRLF 提交进 blob，共 384 行被判 trailing whitespace。仅将 `V6_BO/docs/validation/workbuddy-complete-workbench-run-evidence80p-20261224.json` 与 `V6_BO/tests/governance-factor-attempt-coverage-readout.test.mjs` 行尾 CRLF→LF，内容逐字等价（JSON 解析、`node --check` 通过），不降低任何断言、不掩盖真实变化。`V6 PR Commit Coverage` run `51743382684` 因 PR #1150 commits=162 中 #1149 侧并入提交缺 `v6/per-commit-smoke` 状态而失败，属合并历史结构性状态缺口，不擅自发布状态、不改门禁，交阿音裁定。
- 指纹核实：`diagnosticImplementationManifest` 456 文件 / `43ee211c0078445f61ce7a6849290f3276ae49b39a284fcf462ad11116799b3e`；`buildSignalRuleSourceManifest` complete/25 / `7c04181ffa1e9f539927b25d936cd6165ef5eb8e1b2f075e1ede7dd6e1769b11`；修复文件不在闭包内，指纹与 WB-119 一致。
- 一次必要复验：`npm run check` failures=[]；修复后 `git diff --check 4baad166` 通过；draft 四组合 49/49/0；Windows 五组合 56/49/7（7 项均为 `ci-smart-runtime.test.js` 的 symlink/EPERM 环境门，须 Linux 真实复验后再分类，失败不得直接计为通过）；条件跳过 0。C03/C37 通过 Linux 及原验收门禁后交阿音统一裁定，不提前认定完成。
- 数据条件（裁决第 3 条）：腾讯/新浪合法免费历史行情源只读探测可达（18/30 根真实日线，未落生产数据），东财源不稳定已如实登记；跨年官方日历已取得国务院办公厅 2027 年节假日安排权威原文（国办发明电〔2026〕10号，2026-11-05）；【WB120后最终收口裁决 #3】已取得上证函〔2026〕4229号与深证会〔2026〕492号休市公告原文，按原系统格式补齐 `V6_BO/config/research-calendar-2027.json`（365 日显式 sessions / 243 交易日）并验证跨年切换 5/5，2026 内置日历与冻结接口不变、BSE 原站证据未取得、FLAGS 不认证交易资格；详见 `docs/validation/fayo-wb120-calendar-2027-closure-20261225.json` 与 `fayo-unified-ruling-free-data-20261225.json`。使用现有免费 GitHub Linux CI 与合规推送通道（代理 http://127.0.0.1:51220），不新增费用、服务器或付费服务。
- 本批证据：`docs/validation/fayo-unified-ruling-20261225.json`、`fayo-unified-ruling-candidate-recheck-20261225.json`、`fayo-unified-ruling-external-blockers-20261225.json`、`fayo-unified-ruling-intraday-20261225.json`、`fayo-unified-ruling-c39-c26-20261225.json`、`fayo-unified-ruling-ci-rootcause-20261225.json`、`fayo-unified-ruling-free-data-20261225.json`。
- 凤凰实际接收结果：本索引与 HANDOFF / DEPLOYMENT / handoff-latest 四处交接已更新并核实最终 SHA、CI 结论与指纹；凤凰（MUSE）侧九项评分正式化、真实卡片逐卡接线与真机双端验收仍属 MUSE 侧事项。
- 边界：零新增费用、不合并 dev、不部署、不实发通知、不实盘交易、不擅自签收、不改正式策略权重/阈值、不新增任务或重复卡片、不覆盖历史证据。

## 2026-12-25 · WB-119 策略风控完善与最终收口（统一接续、只闭合真实缺口）

证据 [UNIFIED-19 收口证据](workbuddy-wb119-core-closure-20261225.json)，三份只读侦察：[筑底启动](wb119-launch-breakout-recon-20261225.json)、[隔夜低开](wb119-overnight-gap-recon-20261225.json)、[回测/CI/展示](wb119-backtest-ci-display-recon-20261225.json)。批前用替代通道补齐 WB-118 三提交推送并核实远端 `7e47716a`。按"已有成果直接继承、不重复开发"只闭合 11 项真实缺口：筑底启动 `early_ma_convergence` / `early_macd_near_zero` 两观察信号（复用既有指标与观察池链）；新增独立 `overnight-gap-risk-evaluation.js`（风险对象与机会分不可折算、三段状态机、三类互斥波动、`OPEN_GAP_UNIT='percent'` 归一化、反未来函数、公告时点复用），`probability-contract` 加 `RISK_TARGETS.lowOpenNext`，`learning-outcome-integrity` 加单位声明与范围拒绝，`server.js` 三处消费链及 9:25 竞价链加独立 veto 门；`launch-gap-holdout` 只读样本外编排与六类专有指标；机会池隔夜风险只读投影。最终基线：闭包 456 / `43ee211c0078445f61ce7a6849290f3276ae49b39a284fcf462ad11116799b3e`，signal complete/25 / `7c04181ffa1e9f539927b25d936cd6165ef5eb8e1b2f075e1ede7dd6e1769b11`，四名单 26/16/24/25；一次同步 22+1 个常量并加严 runner 合同断言，历史证据不覆盖。真实根因修复：veto 门 `typeof` 守卫使源码切片 vm 上下文不再 ReferenceError（HEAD 对照 161/159/2 一致）。回归：新测试 33/33/0、相邻 161/159/2、冻结组合 196/193/3、C37 86/62/24、C03 40/33/7、`npm run check` failures=[]、`git diff --check`=0、条件跳过 0。剩余阻塞集中登记于 UNIFIED-19 与凤凰交接索引：3 项自指漂移门、62/121 真实缺口、47 候选裁定、8 盘中待验、42 外部阻断、C03/C37 正式签收（需 Linux CI）、凤凰九项评分正式化与逐卡双端验收。边界：未改正式策略权重与阈值、未擅自签收、未合并 dev、未部署、未实发、未交易、未加 schedule、未解禁 publisher=retired、1229 项不变、零新增费用。

## 2026-12-25 · WB-118 原 1229 项接力收口：#1149 最新候选无损整合、台账核实与统一回归

证据 [UNIFIED-18 统一整合证据](workbuddy-wb118-unified-integration-20261225.json)（位于 `docs/validation/`）。以 Issue #168 为唯一正式台账，逐字继承 #1150 WB117 `29f1d797` 与 PR #1149 最新候选 `4baad166`：替代网络通道拉取 `refs/pull/1149/head` 后 `git merge --no-ff` 得 `a77917d4`，merge-base `c8250563`、零冲突，#1149 侧 91 提交/200 文件（127 新增、73 修改）全部入链，两侧原头均为 HEAD 祖先。整合后新冻结基线：闭包 456 文件 / `cacae71194c7c187c4a5a37ef7a15ff9166d00f54673e31afcc3369e5c52a0f1`，signal complete/25 / `422197402571641699f1e322e02679ad721cd078e3dd8ed5186ddfc18562d320`，四名单 26/16/24/25 不变；一次同步 22 个测试闭包常量 + 1 处 signal 常量，历史证据保留原值、未放宽任何断言。台账六类 949/62/121/47/8/42 逐类核实相符（[核实报告](wb118-taskbook-reconciliation-20261225.json)）；183 个 62/121 编号逐项闭合判定（[闭合核实](wb118-integration-development-closure-20261225.json)）；125 份文档 1256 链接中 38 处失效已修正至 1256/1256 可达（[链接报告](wb118-evidence-links-20261225.json)）；168 提交逐提交冒烟 33 个真实执行（[冒烟报告](wb118-per-commit-smoke-20261225.json)）。CI 根因修复把 5 处 `git show HEAD` 自指门钉到批前不可变 SHA，3 项转绿、3 项因 #1149 独立前端修改登记不放宽。完整回归：常量组合 196/193/3、C37 86/62/24、C03 40/33/7、`npm run check` failures=[]、`git diff --check`=0、语法全通过；条件跳过 0。C03/C37 未签收、1229 项编号/分母/验收标准不变；未加 schedule、未解禁 publisher=retired、未合并、未部署、未实发、未交易、未新增费用。

2026-12-21 北京时间午后交接。用户要求保留现有成果、优先消化等待集成、统一公共底层、持续清零自主项，直到原始 1229 项全部完成、接入并真实验证。先交付能运行的候选，再完成长期稳定性和最终验收。后续按下列用户授权与正式批次执行。





## 2026-12-25 · WB-117 裁决 6=A：真实总市值完整接线与最终指纹冻结

按用户单独裁决 A 完成 `tshare` 真实总市值接线（合法来源同一东财四池响应，与 `ltsz` 流通市值独立口径、不混用、不补零、不改正式阈值）：两条四池映射 → `server.js` items 逐字段挑选 → 复盘/短线消费链 → `close-review.js` 只读明细；接线后计算最终指纹 `7d5186f0…`（456 文件名单不变）、signal manifest complete/25 `35480dd4…`，四名单 26/16/24/25 冻结。一次同步 21 个测试常量与 7 处真实测试合同断言，历史证据 JSON 保留原值不覆盖、不放宽任何门。复验：新测试 5/5/0、相邻 65/65/0、常量组合 196/191/5（5 项既往 `git show HEAD` 自指漂移门，所比对文件 HEAD 与工作树逐字一致）、C37 86/62/24、C03 40/33/7、`npm run check` failures=[]、`git diff --check`=0。证据 `docs/validation/workbuddy-total-market-cap-wiring-20261225.json`。C03/C37 未签收、1229 五类不变；未加 schedule、未解禁 publisher、未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-25 · WorkBuddy WB-116 用户授权裁决批（A/A/A/A/B/A/A）

按用户裁决逐项收口：1=A 逐字继承同花顺提交 `37c0300e`（git merge --no-ff，原 SHA 未改写，5 文件无冲突面；`em.js:1728` 三源 [em,tx,ths] 与 governor/failover/cross-check/ths-close-history 真正热备链验证，新增测试 9/9/0、15 文件热备组合 173/143/27，27 项均为既有 Windows 环境门且其中 2 项在继承前 `f4a0f237` 上同样失败、非回归，`npm run check` failures=[]）；2=A 影子环境回滚执行器 `src/core/shadow-rollback-executor.js`（仅 environment='shadow'、复用原 `learning-profile-registry.rollback` 原子写链、requiresOriginalHumanApproval/approvedUses/productionWeightsChanged 严格门、append-only 回执不覆盖、正式权重不动，9/9/0）；3=A 策略 C/QS/DAT 分类草案仅出文档不改台账；4=A HTTP 侧 watchJournal 私有卷持久化（复用 `V6_USER_SETTINGS_DIR` 原私有设置权威，客户端不可传路径，同一 CLI 严格门与只读回执二次跑同一 `runCompleteWorkbench`，8/8/0）；5=B 暂不解禁 schedule/publisher，定位当前 CI 失败真实根因为闭包指纹硬编码断言；6=A 真实总市值核查（行情主链 `em.js:745/2939` 已有 mktcap 总市值与 floatCap 分离，四池只暴露 floatCapCny 未混用，tshare 接线需改闭包/名单故登记单独裁决）；7=A 凤凰九项评分仍仅候选研究。证据：`docs/validation/workbuddy-hithink-hotstandby-20261225.json`、`docs/validation/workbuddy-strategy-classification-draft-20261225.md`、`docs/validation/workbuddy-fingerprint-and-market-cap-ruling-20261225.json`。

需单独裁决：同花顺继承使闭包内 `src/core/market-request-governor.js` 由 `459d3f3a…` 变为 `8493f69c…`，456 文件名单不变但指纹由 `8ed5dc7b…` 变为 `dc04a878…`；20 个测试硬编码旧指纹断言因此失败（当前 CI 真实失败根因），本批未擅自批量改写或冻结新基线。不合并到 dev、不部署、不实发、不实盘、不新增费用；C03/C37 未签收，1229 项五类不变。

## 2026-12-25 · WorkBuddy 整合阶段第一批：UNIFIED-17 与凤凰（MUSE）交接索引

统一复验证据 docs/validation/workbuddy-staged-uniform-recheck-20261225-16.json；剩余任务与完成证据清单 docs/validation/fayo-1149-phoenix-muse-handoff-20261225.md（九项能力闭合状态、十类真实阻塞、接口冻结面、最终回归验收现状、凤凰交接指针）。本批零生产代码/CI 配置改动，仅修自指基线门根因。C37 86/62/24、C03 40/33/7 与基线一致；闭包 456 / 指纹 8ed5dc7b… / 四名单不变；1229 五类不变，不擅自签收、不合并、不部署、零新增费用。

## 2026-12-25 · WorkBuddy WB-115 九项核心能力集中收口与全系统整合前状态

四份证据见 V6_BO/docs/validation/workbuddy-*-20261225.json（audit-archived-funds-dated / research-runner-walk-forward-v2 / history-session-inventory-limit-gate / eight-point-watch-journal-receipt）。三份只读审计证明 9 项能力绝大多数已闭合，本批只闭合 4 处真实缺口，均为原业务链的执行入口或回执一致性修复，非零碎展示接线。统一红 33/12/21 → 绿 33/33/0，闭包 456 / 指纹 8ed5dc7b… / 四名单不变。同花顺 37c0300e 继承不重做。保留阻塞集中登记：CI cron/publisher、影子回滚执行器、22.b 晋级、策略分母裁定、过拟合证据、供应商授权与真实交易时段、Windows 环境门；不擅自签收、不合并、不部署、零新增费用。下阶段：全系统整合、修复 CI、最终回归并交接凤凰 MUSE。

## 2026-12-25 · WorkBuddy WB-114 交易成本压力回测完整业务闭环

证据：V6_BO/docs/validation/workbuddy-complete-workbench-cost-stress-20261225.json、V6_BO/docs/validation/workbuddy-complete-workbench-cost-stress-display-20261225.json。闭合 runCompleteWorkbench → costStress → 17 键 observed/8 键 unavailable 回执 → renderCostStress 四场景逐项只读明细 → 三处精确断言同步；描述性 costStressPassed 三态不构成准入或验收。同花顺接入继承 37c0300e，零重复开发。闭包 456 / 指纹 8ed5dc7b… / 四名单不变；未合并、未部署、不擅自签收、零新增费用。下批继续按「完成一个完整业务闭环再进入下一个」推进自主学习净化与行情历史底座核心链。

## 2026-12-25 · WorkBuddy WB-113 C4/C5 两项真实业务增量与自指基线门根因修复

证据：V6_BO/docs/validation/workbuddy-risk-workbench-runtime-readout-20261225.json、V6_BO/docs/validation/workbuddy-tianshu-readiness-mapping-readout-20261225.json。C4 把 risk-workbench-runtime.js 的 runtime 14 键只读诊断逐项接进原风险工作台页；C5 把 requirementMapping/localWorkflowReceipts/gaps 严格门只读文本接进 tianshu.html 第三链。统一红 26/12/14 → 绿 26/26/0，C5 一次复核 18/18/0，项目检查与闭包指纹/四名单全通过。tianshu-readiness-trace-text.test.mjs 归一化 git show HEAD 自指基线，未放宽门。保留阻塞：Windows 0700/flock/symlink/网络 schannel 等环境门；零新增费用，不合并、不部署、不擅自签收。

## 2026-12-25 · WorkBuddy WB-112 C1/C2/C3 三项真实业务增量与阶段性统一复验

- 证据：[C1 研究页 80 台账差集只读回执](../../V6_BO/docs/validation/workbuddy-research-ledger-diff-readout-20261225.json)、[C2 智能中心衰减原因逐项明细](../../V6_BO/docs/validation/workbuddy-intelligence-decay-reasons-20261225.json)、[C3 深研运行验收逐项只读明细](../../V6_BO/docs/validation/workbuddy-deep-research-acceptance-readout-20261225.json)（位于 `V6_BO/docs/validation/`），[统一复验 UNIFIED-16](workbuddy-staged-uniform-recheck-20261225-15.json)（位于 `docs/validation/`）。
- 批前核对：`git ls-remote` 与本地同为 `cd7751090e8a3344eba55b50e156fba23448cd6e`、无未推送提交；总任务书与 `fayo-1149-development.json#exclusiveCounts` 五类（949/43/123/64/8/42）不变；在途 WB-112 三代理成果按互不重叠文件所有权全部保留。按 recon-wb112 侦察的前三项直接并行开发，C4/C5 保留为下一批备料。
- C1（`public/nova/research.js` +119/-0）：把 `finalEvaluation80.ledgerDiffReadout`（WB-105 产出但 `public/` 零字面消费者）接进原 integrated-research 报告。`:991-1033` 新增只读 box/detail 段与一次条件 append；`:1200-1274` 独立可测纯投影 `projectLedgerDiffReadout` 逐项复刻生产者 15 键 `LEGAL_KEYS` 与 10 键 `UNKNOWN_KEYS` 形状（64hex `dataFingerprint`、三计数非负安全整数、两 idArray 唯一非空、issueCode 正则、`consistent` 与逐项证据一致、空输入拒绝、`autoModified/canTrade=false`、`readOnly=true`、两种 status 与 consistent 对齐、固定 scope/limitations）；不符整段「80 台账剩余差集 · 整段未知」+ 可核原因，不补零；合法时原样列 452/51/51、两差集 3 表、issues 与固定标注。`:3097` 命名导出，既有 2978 行逐字未动、既有断言 0 行同步。
- C2（`public/nova/intelligence-view.mjs` +78/-2）：把 `governance.decay.reasons[]` 五类逐项严格门明细接进智能中心 L2。`:281-354` 纯追加五类 code/scope 白名单与逐类精确键集、`decayReasonRejection`、`decayReasonsReadout` 纯投影、`decayReasonsView`（`h('dl')` dt/dd 逐项只读）；`:361`/`:380` 两处既有 `governanceDriftReadout` 的 `h('div')` 调用仅追加尾参数。固定标注「衰减未验证；不等于因果归因、权重认证或晋级结论」，沿用 `verifiedDecay:false`；门不符 `reasons=[]`、无 dl/table/控件、不补零。`:494` 原单句 `reasons.map(r=>r.meaning).join('；')` 按既有调用逐字未动，建议另批。
- C3（`public/nova/deep-research.js` +114/-0）：把运行验收 `distinctions` 六项与 `missingCostEvidence` 四类逐项只读明细接进 deep-research acceptance 页。`:217-330` 新增 `acceptanceReadoutReason`（10 类可核原因严格门，逐项复刻 `src/core/runtime-acceptance.js:555-635` 键名/枚举/scope/计时覆盖三态/响应目标状态/提案算法/成本与 CPU 认证标志）与 `acceptanceReadoutBlock`（原六项区别表、四类成本证据缺项表、原标志位与口径 dl/dt/dd 原样列示）；`:528` 在既有导出按钮后纯追加一次 `output.append`。`:602` 回复合同、既有六段调用与渲染顺序逐字未动；`monetaryCostEvidence:'unknown'` 与 `totalCpuTimeCertified:false` 只原样列示。同步 `tests/runtime-acceptance-view.test.mjs` `:3` 导入两个导出与 `:137-144` 追加 1 个精确断言，既有计数/顺序/文案断言逐行核对后无需改写、未放宽门。
- 三项均为既有能力接进原三条真实用户路径，无独立函数/测试/文档式完成声明，未新增端点/请求/定时器/控件/写入、未新增第二套引擎或重复建卡。三个落点均 OUT 闭包、非四份名单：实测闭包 456 文件、fingerprint `8ed5dc7bd7c793171d32289dec05b37299995da2e168d3bbb088a91c0a57aba4`、SEEDS=26、policyFiles=16、research-workspace 24、signal FILES=25、buildSignalRuleSourceManifest 25 文件/complete 与 `367a8d1b…` 全不变，旧诊断不需重跑。
- 主代理统一复验：4 测试文件组合 38/38/0、0 skipped；各代理红→绿（C1 0/6→6/6 含 48 负例、C2 1/6→6/6 含 25 负例、C3 1/8→8/8 且含同步既有测试 1/9→26/0），主代理以 HEAD 覆盖 3 生产文件做统一红态 21/2/19（19 项功能失败 + 两份冻结门通过；`runtime-acceptance-view.test.mjs` 因 HEAD 缺导出而 ESM 链接错误中止，属预期红态）→ 绝对路径恢复后绿态 38/38/0，恢复后 `git diff --stat` 与批前逐字一致。三项相邻组合独立复跑 68/68/0、79/79/0、51/51/0，C3 B 53/46/7 失败编号 `[22,23,41,42,43,44,50]` 改前/改后一致，C3 所有权组合 47 项既有 Windows 环境门失败编号不变；C37 86/62/24、C03 40/33/7 编号 `[13,14,16,22,27,29,38]` 与 UNIFIED-13/14/15 基线一致；`npm run check` failures=[]、`git diff --check`=0、7 个代码文件语法检查全通过。条件跳过 0、不计通过。
- 下一批备料与保留阻塞：recon-wb112 候选 C4（`public/nova/risk-workbench-view.mjs` 账户错误/检查/时点/通知来源零字面消费者）与 C5（`public/nova/tianshu.html` 第三链 `requirementMapping`/`localWorkflowReceipts`/`gaps` 等零字面消费者，且涉及 WB-106 自指基线门）为本批未派发、依赖已满足的备料；总市值 `tshare` 独立字段接线须先裁决 IN 闭包指纹与 signal FILES(25) 名单代价；一进二晋级率独立分子分母、凤凰 6.1 长文源、6.6 概念成员源按原条件保留；九项评分如需研究须走既有候选因子预注册与样本外/交易成本/可成交性门禁并保留 INFERRED 标注，禁止缺失补零与固定 3% 亏损承诺。既有须先裁决项（`core-C3`/`core-C4`/`core-C5`、80.e 上游口径差异、三项名单/指纹代价候选、`recon-wb107` 候选 E）按原条件保留。完整原 Linux 门禁、真实双角色、真机、盘中 8 项与 42 项外部阻断仍留待适用阶段。C03、C37 未签收，1229 项五类不变；未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-25 · WorkBuddy WB-111 凤凰技术交接对照与封单占流通市值消费链补齐

- 证据：[凤凰交接对照与十项字段逐项映射](../../V6_BO/docs/validation/workbuddy-phoenix-handoff-field-mapping-20261224.json)（位于 `V6_BO/docs/validation/`），源文档《A股复盘工作台-技术交接-完整版-20261224.txt》765 行 / 42332 字节已下载读取到工作区根（不进 git）。四文件核查：`src/core/public-market-context.js`（132 行）、`src/research/shortline-market-backfill.js`（410 行）、`src/research/auction-display.js`（192 行）、`src/core/public-market.js`（180 行）。
- 批前核对：上一批正常快进推送 `e5089e7f..eff6a3dc` 成功，`git ls-remote` 与本地同为 `eff6a3dc315ed5819004ae40bb76d261c88de0a6`，工作树干净、无未推送提交；总任务书与 `fayo-1149-development.json#exclusiveCounts` 五类（949/43/123/64/8/42）不变。
- 已有接口不重复开发：东财四池（ZT/ZB 在 `public-market-context.js:9`，DT/YZT 在 `shortline-market-backfill.js:164-168 emUrl`，主池 `em.js:952`）、同花顺 `limit_up_pool`（`thsUrl`/`fetchZTPoolThs`/`auction-display.js:54`）、新浪 `hq.sinajs.cn`（`public-market.js:25/:125`，Referer + GB18030）全部已存在并被真实业务消费；qdate 交易日校验、tc>0 但 pool 空防护、`market-request-governor` 频率冷却与 `research-curl-bytes` 传输沿用原调度与治理。零新增接口、零新增请求、不新增第二套引擎、不重复建卡。
- 逐项映射（十项）结论：封单金额（`fund`→`sealedFundsCny`/`sealAmount`）、首末封时间（`fbt`/`lbt`→`firstSealTime`/`lastSealTime` + `poolTime` 门）、开板次数（`zbc`/`open_num`→`breakCount`）、详细原因（`limit-reason-evidence.js` 供应商时点与交易日双重门 + 标签层兜底）、板块成员（`em.js fetchStockBoards` + `secOfStock` 四层归属 + `diffusion` canonicalTheme 三源归组带来源留痕）、连板晋级（`close-review.js promotion.stages` 按 level 分档 `promoted/total` 同口径，无凤凰 6.5 的 8/27 混算）、评分归因（既有 `candidate-factor-registry`/`factor-candidate-prereg`/`factor-shadow-*`/`historical-validation` 候选因子链与 `backtest.mjs`/`catalog.json`/`recognize.mjs` 回测归因、`analysis.js nextDayLimitProb` 14 因子正式模型）均已有既有真实消费链。板型由 `analysis.js isOneLineBoard` + `nd.oneLine/openGap` + 模拟盘买入封板票拦截 + `catalog.json` 一字板避坑因子的可成交性证据链覆盖，比同花顺 `limit_up_type` 标签更严谨（对应凤凰缺陷 6.3）。
- 唯一缺失字段**总市值**：东财四池 `tshare` 未被 `parsePool` 或 `em.js fetchZTPool` 映射，`server.js` 无 `mktcap`/`totalCapCny`；`public/nova/market.js:77` 与 `muse-live.js` 只在实时报价冲突标签/展示层出现。用户硬约束「本人筛选总市值口径仍为沪深主板 50 至 150 亿元，不得与流通市值混用」：`myrules.js:288 capLo:50/capHi:100` 注释为流通市值（亿）、`analysis.js:625` 趋势票池 ≥50 亿用流通市值作保守代理并声明「流通市值≥50 ⇒ 总市值必然≥50」，两者均承认口径不同，本批不擅自修改正式规则或阈值。合法来源已定位为同一东财四池响应，但 `public-market-context.js` 在 diagnosticImplementationManifest 456 文件闭包内（指纹必变）、`server.js` 在 `signal-rule-manifest.js:5 FILES(25)` 名单内，须先裁决名单/指纹代价，按既有规则保留阻塞、不拿流通市值冒充。
- 真实接线：`public/nova/close-review.js` +18/-1（OUT 闭包、非四份名单），把 `cloudReport` 已产出的 `floatCap`/`sealAmount` 接进既有「涨停原因」逐股只读明细。新增 `export function sealFloatCapRatioPct(row)` 严格门与 `export function sealFloatCapFacts(row)` 纯投影，仅当两项同源观测有限、流通市值>0、`100*seal/cap` 有限且 0~100% 才计算，否则 null / '—'（既有 `.filter(([,value])=>value!=='—')` 自动剔除缺项），不补零、不拿成交额或总市值代入；在「封单金额」之后以 `...sealFloatCapFacts(chosen)` 追加「流通市值」「封单 / 流通市值」两项，既有 8 项、dl/dt/dd 结构、filter、渲染顺序与文案逐字保留；追加固定只读标注「封单 / 流通市值为只读描述性比值，只使用流通市值口径；本人筛选总市值口径仍为沪深主板 50 至 150 亿元，不与流通市值混用；不等于可成交性、收益或风险认证」。无新增接口/请求/定时器/控件/写入/状态枚举，不产出晋级/交易/通知结论，无 3% 亏损承诺。
- 用户硬约束登记：九项评分（INFERRED 档位、verdict「能干/观察」、`planLossPct=3`、失效位涨停价*0.97）只作为候选策略研究，须经多交易日样本外回测、交易成本及实际可成交性验证后才考虑正式使用；本批未接进任何正式准入、风险门、通知或交易链，禁止缺失补零和固定 3% 亏损承诺；未改正式权重、策略池或签收状态。凤凰 6.1 长文源、6.6 概念成员源与一进二晋级率独立分子分母展示按原条件保留阻塞。
- 主代理统一复验：新测试 `V6_BO/tests/close-review-seal-float-cap-readout.test.mjs` 6 项绿 6/6/0（仓库根与 V6_BO 两种 cwd 一致，显式 ROOT 无 cwd 依赖）；以 `git show HEAD` 覆盖生产文件做红态 6/1/5 → 恢复绿态 6/6/0（namespace access 令 HEAD 态表现为缺少纯函数的红断言而非 ESM 链接错误）。真实链用凤凰样本 `fund=214427983` 经 `sealedFundsCny`/`floatCapCny` → `cloudReport` 得 4.29% 与「50.00 亿」，并断言 `cloudReport` 既有 17 键/stats/promotion/poolRejections 合同不变；16 类负例与源码门/口径门/闭包名单冻结门全过。4 个既有相邻文件组合改前（HEAD 版）与改后同为 36/25/11，失败编号 `[10,17,18,19,20,21,22,23,24,29,35]` 逐条一致（既有 Windows 0700/symlink/权限/设备回执环境门），加新测试 42/31/11 无新增失败、条件跳过不计通过；C37 86/62/24、C03 40/33/7 与 UNIFIED-13/14/15 基线一致；`npm run check` failures=[]、`git diff --check`=0、两文件语法检查全通过；闭包 456 文件、fingerprint `8ed5dc7bd7c793171d32289dec05b37299995da2e168d3bbb088a91c0a57aba4`、SEEDS=26、buildSignalRuleSourceManifest 25 文件/complete 均不变，旧诊断不需重跑。
- 下一批备料与保留阻塞：总市值 `tshare` 独立字段接线须先裁决 IN 闭包指纹与 signal FILES(25) 名单代价；一进二晋级率独立分子分母、凤凰 6.1/6.6 未验证源按原条件保留；九项评分如需研究须走既有候选因子预注册与样本外/交易成本/可成交性门禁并保留 INFERRED 标注。既有须先裁决项（`core-C3` classifyFrozenReview、`core-C4` identityReconciliation、`core-C5` reviewEvidenceTransition、80.e 上游口径差异、三项名单/指纹代价候选、`recon-wb107` 候选 E）按原条件保留。完整原 Linux 门禁、真实双角色、真机、盘中 8 项与 42 项外部阻断仍留待适用阶段。C03、C37 未签收，1229 项五类不变；未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-25 · WorkBuddy WB-107～110 四项真实业务增量（研究/终端/就绪/完整四条链只读明细接线）

- 证据：[WB-107 I03 任务模式前端严格门](../../V6_BO/docs/validation/workbuddy-evidence-workbench-task-schema-receipt-20261224.json)、[WB-108 逐项计时与问题分组明细](../../V6_BO/docs/validation/workbuddy-terminal-workbench-timing-breakdown-20261224.json)、[WB-109 DTL 回执逐行段](../../V6_BO/docs/validation/workbuddy-readiness-dtl-receipt-rows-20261224.json)、[WB-110 80.p 真实运行证据接线](../../V6_BO/docs/validation/workbuddy-complete-workbench-run-evidence80p-20261224.json)、[阶段性统一复验 UNIFIED-15](workbuddy-staged-uniform-recheck-20261224-14.json)。四项均把既有能力接进原真实用户路径，无独立函数/测试/文档式完成声明。
- 批前核对：`git ls-remote origin workbuddy/fayo-lineage-coverage-20261223` 遇 `schannel: server closed abruptly (missing close_notify)`，按用户规则不反复重试失败通道，改用已连接 GitHub 只读 API `list_commits` 独立核实远端分支 HEAD 与本地同为 `e5089e7f9d1fc88e519f0eaaca2908702aaedea2`、前 4 条提交 SHA/message 逐条一致；工作树干净、无未推送提交；总任务书与 `fayo-1149-development.json#exclusiveCounts` 五类（949/43/123/64/8/42）不变。`recon-wb107` 只读侦察返回 5 候选：A/B/C/D 为零指纹/名单代价、落点互不重叠的 OUT 闭包，E（`strategy-registry-coverage.js` 为 IN 闭包、改动会变 implementationFingerprint）须先裁决；主代理按 A/B/C/D 派发四个互不重叠文件所有权的实现代理，候选 E 与 B/C/D 的须先裁决变体按原条件保留。
- 业务链追踪：WB-107 沿 `src/server/research-interaction-http.js` WB-104 已挂进的 `taskSchemaReceipt` → /api/research/evidence-workbench → `public/nova/evidence-workbench.mjs:420-421 researchLayerDetails`，新增 `:320-379 taskSchemaReceiptBlock(receipt)` 严格门纯投影，仅在 `Object.hasOwn(result,'taskSchemaReceipt')` 时条件 push 第 4 块；WB-108 沿 `src/core/runtime-trace.js` → `src/core/system-readiness.js projectTimingBreakdown / projectRuntimeIssues` → /api/system/readiness → `public/nova/terminal-workbench.js:554-694 timingDetailGate / issueGroupsGate`，`:709` 追加 `...timingDetailBlock`；WB-109 沿 `src/core/system-readiness.js dtlDataReceiptReadiness.rows[]` → `readiness-diagnostics.mjs` WB-91 投影 → `public/nova/operations.js:2041-2068 dtl-receipts` details 内追加只读 IIFE（17 键 / 逐行 14 键严格门、合法才 `slice(0,128)` 七列）；WB-110 沿 `src/core/complete-workbench.js finalEvaluation80.runEvidence80p`（WB-86 已产出） → /api/research/complete-run → `public/assets/complete-workbench.js:849-975 renderRunEvidence80p` 纯 DOM 构造，`:1016` 在既有六 render 后追加、`:1022` 补 else remove。四项均不改 IN 闭包生产者或 server.js，未新增端点/请求/定时器/控件/写入。
- 主代理统一复验：4 个新增测试组合 32/32/0、0 skipped；各代理以 `git show HEAD` 覆盖做红→绿 0/9→9/9、1/6→6/6、2/9→9/9、1/8→8/8；主代理另以 HEAD 覆盖 4 个生产文件做统一红态 32/4/28 → 恢复绿态 32/32/0，恢复后 `git diff --stat` 与批前逐字一致。相邻组合主代理独立复跑：WB-107 定向 5 文件 26/26/0（`.baseline-wb105` 同 26/26/0）、宽组合 38/29/9 编号 [1,8,9,10,11,13,15,16,18] 为既有 0700 门且与基线逐条一致、withNewTest 35/35/0；WB-108 九文件 97/95/2[66,71]，HEAD 覆盖对照同为 [66,71]、独立基线 87/87/0、既有两测试 12/12 全绿；WB-109 七文件改前/改后同为 51/46/5[27,37,41,43,48]、加新测试 60/55/5 仅 +9 位移、`.baseline-wb105` 六文件基线 41/38/3 前三项逐条一致；WB-110 八文件 50/50/0（改前 42/42/0）、额外 6 harness 28/27/1 唯一失败编号 4 与基线一致。C37 86/62/24、C03 40/33/7 与 HEAD 独立基线失败编号逐条一致；`npm run check` failures=[]、`git diff --check`=0、10 个代码文件语法检查全通过，6 个已跟踪文件共 386 insertions/13 deletions；闭包 456 文件、fingerprint `8ed5dc7bd7c793171d32289dec05b37299995da2e168d3bbb088a91c0a57aba4`、buildSignalRuleSourceManifest 25 文件 / complete 与四份名单不变，旧诊断不需重跑。
- 必要取舍如实登记：WB-107 规格内在矛盾（条件 push 与 WB-95 `receipt()` 夹具仅 3 键）按真实测试合同处理，代理先说明方案并继续实现，最终同步 6 行（3 行断言 `:84`/`:112`/`:162` + 3 行夹具/import/解构改用真实 `taskSchemaReceiptFor()`），`baseline.length===2`、`slice(0,2)`、`walk` 与纯函数断言全部保留，不删断言、不放宽门；WB-109 同步既有测试时仅把 WB-99 七列/三行门 scoped 到原 gaps 表 + 新增定值断言，`HEAD_BASELINE`/`HEAD_REQUESTS`/deepEqual 语义完全保留、`:346` 已登记 HEAD 漂移门保持失败；WB-110 既有 `complete-workbench-*-display.test.mjs` fixture 不含 `finalEvaluation80`，新 renderer 收到 undefined 即 return，0 行同步，固定标注「可追溯投影不等于独立验收通过；来源真实性、真实执行及独立效果仍须原验收证据」静态保留。既有失败 `[66,71]`（tianshu-readiness-trace-text 自指基线门，HEAD 已含 WB-106 `traceSuffix`）、`[27,37,41,43,48]`（既有 HEAD 漂移门与 WB-106 登记失败）、`[4]`（`complete-workbench-descriptive-research-ui.test.js:189` historicalSelection 基线门）及 0700 环境门均如实登记、不擅自修改、条件跳过不计通过。主代理统一红态 trap 因 `cd` 后相对路径失效导致一次备份恢复失败，立即用绝对路径恢复并复跑绿态后继续，未污染在途成果，属复核过程事件非业务缺陷。
- 下一批备料与保留阻塞：最新 Phoenix《A股复盘工作台-技术交接-完整版-20261224.txt》对照任务已到达，按用户「保留其他代理有效改动、不重复开发、每批真实验证后正常上传」规则，本批正常提交推送后转入交接文件只读核查、核查 `public-market-context.js`/`shortline-market-backfill.js`/`auction-display.js`/`public-market.js` 及真实业务消费者、逐项映射封单金额/封单占流通市值/总市值/首末封时间/开板次数/板型/连板晋级/板块成员/详细原因/评分归因并补齐已有字段消费链；已有东财四池、同花顺和新浪接口不得重复开发；九项评分只作候选策略研究，多交易日样本外回测/交易成本/可成交性验证前不正式使用，禁止缺失补零与固定 3% 亏损承诺；本人筛选总市值口径仍为沪深主板 50 至 150 亿元，不得与流通市值混用；使用原统一数据底座、原调度、风险及归档接口，不新增第二套引擎、不重复建卡。仍须先裁决名单/指纹代价者：`core-C3` classifyFrozenReview（daily-pick-review.js IN 闭包、implementationFingerprint 必变）、`core-C4` identityReconciliation（server.js 在 signal FILES(25) 名单首位）、`core-C5` reviewEvidenceTransition（需追加只读截点参数）；80.e 上游口径差异、既有三项名单/指纹代价候选（public-stock-history.js 外层 receipt、research-explanation-contract 接 validateResearchOutput、quoteSsot 第五健康族）及 `recon-wb107` 候选 E 按原条件保留。
- 完整原 Linux 门禁、真实双角色、真机、盘中 8 项与 42 项外部阻断仍留待适用阶段。C03、C37 未签收，1229 项五类不变；未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-105～106 两项真实业务增量（台账差集回执与第三链只读文本）

- 证据：[WB-105 80 台账差集回执接进 finalEvaluation80](../../V6_BO/docs/validation/workbuddy-final-evaluation-ledger-diff-20261224.json)、[WB-106 timingBreakdown/diagnosticIssues 状态接进 tianshu readinessText](../../V6_BO/docs/validation/workbuddy-tianshu-readiness-trace-text-20261224.json)、[阶段性统一复验 UNIFIED-14](workbuddy-staged-uniform-recheck-20261224-13.json)。两项均把既有能力接进原真实用户路径，无独立函数/测试/文档式完成声明。
- 批前核对：`git ls-remote origin workbuddy/fayo-lineage-coverage-20261223` 与本地 HEAD 同为 `5adcd2478188bec47b881990f4af2a9d54878d28`，工作树干净、无未推送提交；总任务书与 `fayo-1149-development.json#exclusiveCounts` 五类（949/43/123/64/8/42）不变。上一批正常快进推送后网络稳定。按 UNIFIED-13 已登记的 `core-C2`（80 台账差集回执）与 `UI-C5`（timingBreakdown/diagnosticIssues 第三链只读文本）两项备料直接开发，未重新侦察；建 `.baseline-wb105` HEAD 独立基线工作树（5adcd247）供统一复验比对，另派 `recon-wb107` 只读侦察为 WB-107+ 备料（结果不计入本批验收）。
- 业务链追踪：WB-105 沿 `src/core/acceptance-ledger-validator.js:20 remainingLedgerDiff` / `:100 readLedgerProjection`（同模块兄弟 `projectRunEvidenceTraceability` :131 已由 WB-86 接线，差集能力仅 CLI 自入口与测试消费）→ `src/core/complete-workbench.js runCompleteWorkbench()` → `finalEvaluation80` → `src/server/research-worker.js:4` / `research-job.js` → `server.js:30057-30064 /api/research/complete-run` → `public/nova/research.js:158 renderReport`；复用既有 `readLedgerProjection()` 默认目录只读能力，不新增端点/请求/定时器/payload 入参/写入。WB-106 沿 `src/core/runtime-trace.js:65-110 projectRuntimeIssues` / `:234-266 summary()` → `src/core/system-readiness.js:386 runtimeTrace` / `:467-504 projectTimingBreakdown` → `server.js:31038-31053 /api/system/readiness` → 三条前端链，其中 `readiness-diagnostics.mjs:59` 已映射 timingStatus/issueStatus、`operations.js:2042` 只展示状态串、`tianshu.html:2668-2680 readinessText` 连 trace 都不用；本次用同一次 `projectReadinessDiagnostics` 投影补只读文本。两项均不改 IN 闭包生产者或 server.js。
- 主代理统一复验：2 个新增测试组合 16/16/0、0 skipped；各代理红→绿 6 测试 1/6→6/6、10 项 3/10→10/10，恢复 cmp 逐字一致；主代理另以 HEAD 覆盖 3 个已跟踪文件做统一红态 16/4/12 → 恢复绿态 16/16/0。相邻组合与 HEAD 独立基线失败编号逐条一致（WB-105 7 文件 47/45/2、6 文件子集 41/39/2 与 `.baseline-wb100` 同为 ID [39,40]；WB-106 改前/改后 42/41/1[42]、加新测试 52/51/1[42]，主代理 5 文件与 `.baseline-wb105` 同为 42/41/1）。唯一相邻失败 #42 为 `tests/readiness-worker-admission-frontend-readout.test.mjs:346`『两处生产改动剥离后与 HEAD 逐字一致』的既有 HEAD 漂移门（剥离 WB-101 块后与 git show HEAD 比对，当前 HEAD 已含该块），红态与基线同样失败，如实登记、不擅自修改、条件跳过不计通过。C37 86/62/24、C03 40/33/7 与 HEAD 基线失败编号逐条一致；`npm run check` failures=[]、`git diff --check`=0、3 个 JS/MJS 文件与 tianshu.html 两个内联 <script> 块语法检查全通过，3 个已跟踪文件共 52 insertions/2 deletions（含 `final-evaluation-80de-projections.test.js` EXISTING_KEYS 13→14 精确键断言同步，属真实测试合同变更非环境门）；闭包 456 文件、fingerprint `8ed5dc7bd7c793171d32289dec05b37299995da2e168d3bbb088a91c0a57aba4`、buildSignalRuleSourceManifest `367a8d1b…` 与四份名单不变，旧诊断不需重跑。
- 必要取舍如实登记：WB-105 两个台账原档为仓库内既有真实原档（acceptance-80.json 80 items / 452 条件，MUSE_REMAINING_96_20261213.json 51 rows），实测 consistent=true、51 未验收 / 51 剩余行、两差集与 issues 皆空，未用合成数据冒充；同步读约 1.5MB 实测 11/12/14ms、无超时、无新增失败。WB-106 既有返回串前缀逐字不变，只在 `projection.status==='observed'` 且 trace 合规时追加两状态只读文本，null 一律「待核验」、invalid-evidence 写「证据非法」，不补零、不写认证/送达/健康/成功结论，无新 import/fetch/定时器/控件/innerHTML；额外定向补跑 `tianshu-ui-integration.test.js` + `tianshu-session-http.test.js` 被宿主 'Hook operation cancelled' 取消，属非必需组合、未计通过、未掩盖。
- 下一批备料：`recon-wb107` 只读侦察在途（明确排除本批两落点、已改的 `readiness-diagnostics.mjs` 及全部须先裁决项）。仍须先裁决名单/指纹代价者：`core-C3` classifyFrozenReview（`src/core/daily-pick-review.js:700-711` IN 闭包、implementationFingerprint 必变、旧诊断按 WB-87 先例 fail-closed 需重跑）、`core-C4` identityReconciliation（`server.js:14569-14580` 在 signal-rule-manifest.js:5 FILES(25) 名单首位）、`core-C5` reviewEvidenceTransition（`scripts/audit-data-source-readiness.js` 需追加只读截点参数、依赖部分满足）。80.e 上游口径差异与既有三项名单/指纹代价候选（public-stock-history.js 外层 receipt、research-explanation-contract 接 validateResearchOutput、quoteSsot 第五健康族）与既有排除项按原条件保留。
- 完整原 Linux 门禁、真实双角色、真机、盘中 8 项与 42 项外部阻断仍留待适用阶段。C03、C37 未签收，1229 项五类不变；未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-100～104 五项真实业务增量（前端零消费者清零、门控回执与 I03 任务模式）

- 证据：[WB-100 marketPublicationTiming 接进终端工作台](../../V6_BO/docs/validation/workbuddy-terminal-workbench-market-publication-20261224.json)、[WB-101 worker-budget 八项门控回执接进就绪前端](../../V6_BO/docs/validation/workbuddy-readiness-worker-admission-frontend-20261224.json)、[WB-102 strategies 五键接进原研究页](../../V6_BO/docs/validation/workbuddy-research-strategy-registry-readout-20261224.json)、[WB-103 modelHistory.candidates 逐候选明细接进 L2](../../V6_BO/docs/validation/workbuddy-intelligence-model-history-candidates-20261224.json)、[WB-104 I03 任务模式接进研究 HTTP 回执](../../V6_BO/docs/validation/workbuddy-research-interaction-task-schema-20261224.json)、[阶段性统一复验 UNIFIED-13](workbuddy-staged-uniform-recheck-20261224-12.json)。五项均把既有能力接进原真实用户路径或原 HTTP/workbench 回执链，无独立函数/测试/文档式完成声明。
- 批前核对：`git ls-remote origin workbuddy/fayo-lineage-coverage-20261223` 与本地 HEAD 同为 `e143864e1b19cff2b990bf7f82cb4373258b2804`，工作树干净、无未推送提交；总任务书与 `fayo-1149-development.json#exclusiveCounts` 五类（949/43/123/64/8/42）不变。上一批正常快进推送后网络稳定恢复。UNIFIED-12 登记的下一批备料清零，重新派两路只读侦察：recon-wb100-ui 前端链 5 候选、recon-wb100-core 后端/core 链 5 候选（编号统一前缀 `core-C*` 消歧；两路落点无重叠，前端链全在 public/nova、后端链全在 src/、scripts/、server.js）。筛 5 项依赖已满足、文件所有权两两不相交、零指纹代价者并行开发，并建 `.baseline-wb100` HEAD 独立基线工作树（e143864）用于统一红态与相邻组合比对。
- 业务链追踪：WB-100 沿 runtime-trace.js:114-151/:266 → system-readiness.js:450-466 projectMarketPublication → server.js:15102 → /api/system/readiness（:31038-31053）→ client.js:287/app.js:653 → terminal-workbench.js:399 paintReadiness，修 hooks 段无算术门与 :407-495 scheduleGate 的相邻强度短板；WB-101 沿 worker-admission-budget.js:204/208 stats() → system-readiness.js:350-370 component('worker-budget',…,{extra}) → 同一 /api/system/readiness → operations.js:2008 projectReadinessDiagnostics / readinessPanel，补 readiness 三链共同强度短板；WB-102 沿 strategy-registry-coverage.js:318-337 projectStrategyRegistryEvidence → complete-workbench.js:159 Object.assign(strategies,…) → /api/research/complete-run（server.js:30057-30064）→ research.js:158 renderReport，该投影另被 native-adaptive-adapter.js、native-strategy-experiment.js、research-causal-diagnostics.js、unified-strategy-project.js 等 6 处真实业务消费者复用；WB-103 沿 fayo-research-governance.js:388 → intelligence-research.js:1041-1045 → intelligence-view.mjs modelHistoryDetail，纯门模块 model-history-readout.mjs:95-114 已产出 view.candidates；WB-104 沿 research-task-contract.js:10 createResearchTaskSchema（零生产消费者，同模块兄弟 checkReverseEvidence 已由 WB-94/95 接线）→ /api/research/evidence-workbench → research-interaction-http.js handle() → research-workspace-job.js（IN 闭包 job）→ research-interaction-workbench.js run():805-807（IN 闭包）。五项均不改 IN 闭包生产者或 server.js。
- 主代理统一复验：5 个新增测试组合 36/36/0、0 skipped；各代理红→绿 0/5→5/5、4/10→10/10、1/5→5/5、2/7→7/7、1/9→9/9，恢复 cmp 逐字一致；主代理另以 HEAD 覆盖 6 个生产文件做统一红态 36/8/28 → 恢复绿态 36/36/0，证明新增断言依赖本批生产改动而非恒绿。相邻组合与 `.baseline-wb100` HEAD 基线失败编号逐条一致（WB-100 8 文件 87/87/0、WB-101 7 文件 44/35/9、WB-102 8 文件 50/47/3 编号 #4/#48/#49、WB-103 8 文件 79/74/5 与基线 72/67/5 编号 6/7/9/12/13、WB-104 7 文件 29/20/9 编号 [1,8,9,10,11,13,15,16,18]），均为既有 Windows 0700/0600、flock、陈旧基线断言与 HEAD 基线断言 bug，如实登记、不擅自修改、条件跳过不计通过。C37 86/62/24、C03 40/33/7 与 HEAD 基线失败编号逐条一致；`npm run check` failures=[]、`git diff --check`=0、12 个代码文件语法检查全通过，7 个已跟踪文件共 393 insertions/9 deletions（含 WB-104 一处既有精确键断言同步，属真实测试合同变更非环境门）；闭包 456 文件、fingerprint `8ed5dc7bd7c793171d32289dec05b37299995da2e168d3bbb088a91c0a57aba4`、buildSignalRuleSourceManifest `367a8d1b…` 与四份名单不变，旧诊断不需重跑。
- 必要取舍如实登记：WB-100 严格口径下 clockBasis 仅 observed、不可用时四计数与两百分位全 null，后端「原始回执合法但零配对样本」投影前端 fail-closed 显示「未知 · 可核原因」（gate.strictnessNote）；stamp 用 `JSON.stringify([...schedule])+JSON.stringify(publication)` 保留 WB-97 字面子串。WB-101 投影挂 `resources.workerAdmission` 保持既有 15 键断言与 HEAD 冻结基线不变。WB-103 因 WB-98 既有测试逐字断言 block 内 table 数==1 且 L2 全部 details 标题序列，采用 detail + h('dl') 的 dt/dd 结构并复用已过滤标题，不新增 table 标签或 details 标题。WB-104 I03 validate 结果绝不用作正式准入或拒绝依据，正式门八行逐字断言通过，「通过校验仅代表结构合法；研究结论仍须证据绑定（I01）与逐字段认证（I02）」原串语义保留。
- 下一批备料：下批首项 `core-C2` 80 台账差集回执（`remainingLedgerDiff`/`readLedgerProjection` 接进 `src/core/complete-workbench.js:291-294`，OUT 闭包零指纹；pure 版不新增读取，目录版会新增两个私有台账文件读取须先裁决；需同步 `tests/final-evaluation-80de-projections.test.js` 的 EXISTING_KEYS/ALL_KEYS 与 Object.keys 精确断言、`tests/dtl-final-evaluation-consumer.test.js:9-17`）；`UI-C5`（timingBreakdown/diagnosticIssues 明细在 `tianshu.html:2668-2680` 第三条前端链缺失）只做只读文本依赖已满足，做 groups/rows 明细须与 WB-101 同文件串行。须先裁决名单/指纹代价者：`core-C3` classifyFrozenReview（`src/core/daily-pick-review.js:700-711` IN 闭包、implementationFingerprint 必变、旧诊断按 WB-87 先例 fail-closed 需重跑）、`core-C4` identityReconciliation（`server.js:14569-14580` 在 signal-rule-manifest.js:5 FILES(25) 名单首位）、`core-C5` reviewEvidenceTransition（`scripts/audit-data-source-readiness.js` 需追加只读截点参数、依赖部分满足）。保留阻塞：80.e 上游口径差异、既有三项名单/指纹代价候选（public-stock-history.js 外层 receipt、research-explanation-contract 接 validateResearchOutput、quoteSsot 第五健康族）与既有排除项按原条件保留。
- 完整原 Linux 门禁、真实双角色、真机、盘中 8 项与 42 项外部阻断仍留待适用阶段。C03、C37 未签收，1229 项五类不变；未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-97～99 三项真实业务增量（调度回执、治理历史与注册缺口逐项）

- 证据：[WB-97 scheduleTrace 接进终端工作台](workbuddy-terminal-workbench-schedule-trace-20261224.json)、[WB-98 modelHistory 接进智能中心 L2](workbuddy-intelligence-view-model-history-20261224.json)、[WB-99 dtl 注册缺口逐项接进就绪面](workbuddy-readiness-dtl-registry-gaps-20261224.json)、[阶段性统一复验 UNIFIED-12](workbuddy-staged-uniform-recheck-20261224-11.json)。三项均把既有能力接进原真实用户路径，无独立函数/测试/文档式完成声明。
- 批前核对：上一批网络恢复后远端与本地同为 `df63e2e6f7d5c986ee2eb372b78e752d72d48a54`（git ls-remote / fetch tracking / GitHub API 一致）、无未推送提交、工作树干净；总任务书与 `fayo-1149-development.json#exclusiveCounts` 五类（949/43/123/64/8/42）不变。按 UNIFIED-11 已登记的 recon-wb97 前 3 候选直接开发，备料清零。
- 业务链追踪：WB-97 沿 server.js:739-740/:25502-25510 的 tracedInterval 真实定时器 → system-readiness.js:359 projectScheduledTrace（runtime-trace.js:411-462）→ /api/system/readiness → client.js:287 → app.js:653 → terminal-workbench.js:399 paintReadiness，并把 schedule 纳入 :406 stamp 去重键；WB-98 沿 fayo-research-governance.js:388 → intelligence-research.js:1041-1045 → research-workspace-job.js:280 → /api/decision-center/research → intelligence-view.mjs L2 panel；WB-99 沿 dtl-rerun-schedule.js:50-62 gaps[] → buildSystemReadiness → /api/system/readiness → projectReadinessDiagnostics → readinessPanel（WB-84/91 已闭合链），并同步 3 处既有精确键断言（真实测试合同变更，非环境门）。三项均不改 IN 闭包生产者或 server.js。
- 主代理统一复验：3 个新增测试组合 21/21/0、0 skipped；各项红→绿 7/7→0/7→7/7、7/7→0/7→7/7、27/26/1→27/16/11→27/26/1；WB-97 三文件组合 43/43/0、WB-98 组合 19/19/0、WB-99 四文件组合唯一失败 #27 为 `system-readiness-dtl-rerun-registry.test.js:108` 的 HEAD 既有基线断言 bug（WB-91 阶段已登记同一条，红态 HEAD 生产文件状态同样失败），如实登记、不擅自修改、条件跳过不计通过。C37 86/62/24、C03 40/33/7 与 HEAD 独立基线失败编号逐条一致；`npm run check` failures=[]、`git diff --check`=0、11 个代码文件语法检查全通过，7 个已跟踪文件共 195 insertions/14 deletions；闭包 456 文件、fingerprint `8ed5dc7bd7c793171d32289dec05b37299995da2e168d3bbb088a91c0a57aba4` 与四份名单不变，旧诊断不需重跑。
- 下一批备料清零，需重新侦察识别下一项依赖已满足的未完成任务。本批新登记的小缺口：`marketPublicationTiming` 仍 public 0 消费；`readiness-diagnostics.mjs` 未纳入 scheduleTrace；`modelHistory.candidates` 逐候选明细需另立合同；WB-97 时效基准用 result.asOf、客户端时钟偏差需外部监督确认。保留阻塞：80.e 上游口径差异（真实链恒 unknown，修复需改 IN 闭包或归属方裁定）、C4（public-stock-history.js:230-242 外层 receipt，IN 闭包字节变更）、C3（research-explanation-contract 接 validateResearchOutput 会令闭包 456→457）、第五健康族（落点 server.js 在 signal FILES(25) 名单内），均须先裁决名单/指纹代价；既有排除项按原条件保留。
- 完整原 Linux 门禁、真实双角色、真机、盘中 8 项与 42 项外部阻断仍留待适用阶段。C03、C37 未签收，1229 项五类不变；未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-95～96 两项真实业务增量（上下游缺口闭合）

- 证据：[WB-95 I05 反证 contract 只读 verdict 接进证据工作台](workbuddy-evidence-workbench-reverse-evidence-20261224.json)、[WB-96 两投影只读回执接进原研究页](workbuddy-environment-strategy-registry-readout-20261224.json)、[阶段性统一复验 UNIFIED-11](workbuddy-staged-uniform-recheck-20261224-10.json)。两项均把既有能力接进原真实用户路径，无独立函数/测试/文档式完成声明。
- 批前核对：本地 HEAD `f2b5fda`，`9ac1290..f2b5fda` 共 11 条未推送提交与 `wb-unpushed-wb89-94-20261224.bundle`（136K，prerequisite `9ac1290`、目标 `f2b5fda`）完整；远端经 GitHub 只读 API 读回仍 `9ac1290`，HTTPS 通道仍遇 `CONNECT tunnel 502`/`schannel`，属已登记真实外部网络阻塞，未强推、未覆盖他人成果、未反复排查，恢复后及时补传。总任务书与 `fayo-1149-development.json#exclusiveCounts` 五类（949/43/123/64/8/42）不变。
- 本批由 UNIFIED-10 已登记的 2 项真实上下游缺口直接开发，备料清零；另派 recon-wb97 只读侦察得 4 个 WB-97+ 候选与优先级前 3。业务链追踪：WB-95 沿 /api/research/evidence-workbench → handle（:81 挂字段）→ research-workspace-job → explain → buildCounterEvidence → 前端 get()（:49 返回 response.result、仅 noWrite 检查）→ createModelTools 的 r → researchLayerDetails，核实字段可达、无需改后端；WB-96 沿 CLI/worker → runCompleteWorkbench → finalEvaluation80 → complete-run 回执 → research.js renderReport → :990 新条件调用。
- 主代理统一复验：2 个新增测试组合 13/13/0、0 skipped；各项红→绿 6 项 6/6→0/6→6/6、7 项 7/7→0/7→7/7，恢复 cmp 逐字一致；C37 86/62/24、C03 40/33/7 与 HEAD 独立基线失败编号逐条一致；`npm run check` failures=[]、`git diff --check`=0、4 个代码文件 node --check 全通过，2 个生产文件共 286 insertions/0 deletions；闭包 456 文件、fingerprint `8ed5dc7bd7c793171d32289dec05b37299995da2e168d3bbb088a91c0a57aba4` 与四份名单不变，旧诊断不需重跑。条件跳过不计通过。
- 沿完整业务链核实并保留一处真实上游口径差异（非本批可修范围）：`src/core/final-evaluation-evidence.js:226-235` 的 leafEvaluations.status 为 `evaluated-on-supplied-history`|`unknown-insufficient-input` 且不含 evidenceHash/scope/samples，而 `src/core/strategy-registry-coverage.js:500 projectAllStrategyEvaluation` 只在 status==='evaluated' 且 evidenceHash 64hex、scope 非空时标 evaluated-descriptive，故真实链 80.e 恒 unknown（0 evaluated/43 pending-owner-ruling/11 unknown）。简单映射状态名等于伪造评价凭据且会产生 invalidEvaluations；修复需改 IN 闭包文件（指纹变化、旧诊断按 WB-87 先例 fail-closed 需重跑）或由归属方裁定 80.e 凭据来源。按「宁可诚实拒判、不填假数」保留阻塞，WB-93/WB-96 的 unknown fail-closed 展示即正确行为。
- 下一批备料（recon-wb97 优先级前 3，落点集合两两不相交、均零指纹变化）：C1 `scheduleTrace` 接进 `public/nova/terminal-workbench.js:399-405`（顶层合法纯投影 + 真实定时器供给 + HTTP 回执链、前端两条链均 0 字面消费）；C2 `governance.modelHistory` 接进 `public/nova/intelligence-view.mjs:451-474` L2（可新建 `model-history-readout.mjs` 纯门模块，须保留 WB-79/WB-82 条件渲染语义）；C3 `dtlRerunConsumerRegistry.gaps` 逐项接进 `src/core/system-readiness.js:20-42` + `readiness-diagnostics.mjs:87-100` + `operations.js:2025-2035`（需同步 3 处既有精确键断言，属真实测试合同变更非环境门）。C4（public-stock-history.js:230-242 外层 receipt，IN 闭包字节变更）与既有暂缓两项（research-explanation-contract 接 validateResearchOutput；quoteSsot 第五健康族落点 server.js 在 signal FILES(25) 名单内）须先裁决名单/指纹代价。既有排除项按原条件保留。
- 完整原 Linux 门禁、真实双角色、真机、盘中 8 项与 42 项外部阻断仍留待适用阶段。C03、C37 未签收，1229 项五类不变；未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-89～94 六项真实业务增量（前端零消费者接线、双套口径闭环与合同适配）

- 证据：[WB-89 八大核心机会回执接进完整工作台](workbuddy-eight-core-opportunity-workbench-readout-20261224.json)、[WB-90 80.d 环境矩阵接进原研究页](workbuddy-environment-matrix-research-readout-20261224.json)、[WB-91 dtl 三项接进系统就绪前端](workbuddy-readiness-dtl-frontend-readout-20261224.json)、[WB-92 去重审计接进风险工作台前端](workbuddy-risk-workbench-dedup-audit-frontend-20261224.json)、[WB-93 双套 80.d/80.e 口径闭环](workbuddy-final-evaluation-80de-projections-20261224.json)、[WB-94 I05 反证合同接进研究 HTTP 回执](workbuddy-research-interaction-reverse-evidence-20261224.json)、[阶段性统一复验 UNIFIED-10](workbuddy-staged-uniform-recheck-20261224-09.json)。六项均把既有能力/回执接进原真实用户路径或原 workbench/HTTP 回执链，无独立函数/测试/文档式完成声明。
- 批前核对：本地 HEAD `5939f03`；四个未推送提交 `e1bcfd3`/`125ed46`/`351baae`/`5939f03` 与保底增量 bundle `wb-unpushed-wb86-88-20261224.bundle`（prerequisite `9ac1290`）完整；远端读取与两次正常快进补传均遇 `CONNECT tunnel failed, response 502` / `schannel: server closed abruptly`，属已登记真实外部网络阻塞，未强推、未覆盖他人成果、未反复排查，恢复后及时补传。总任务书与 `fayo-1149-development.json#exclusiveCounts` 五类（949/43/123/64/8/42）不变。
- 本批由两路只读侦察识别 8 个候选，筛 6 项依赖满足、文件所有权互不重叠且指纹零变化者并行开发；另 2 项代价明确暂缓：I01 输出合同适配（`src/core/research-explanation-contract.js` 接 validateResearchOutput 会把 research-output-contract.js 拉入闭包，456→457、implementationFingerprint 变化、旧诊断按 WB-87 先例 fail-closed 需重跑）与第五健康族 quoteSsot 接线（唯一合理落点 `server.js` 在 signal-rule-manifest FILES(25) 名单内，会变更 buildSignalRuleSourceManifest fingerprint 并影响 3 个既有测试）。须先裁决名单/指纹代价，不擅自改动正式名单。
- 业务链追踪：WB-93 沿 CLI/worker → runCompleteWorkbench → finalEvaluation80 → WB-86 已接线的 renderReport 追踪，确认两投影零生产消费者与第二套汇编口径冲突，用同一次 environments/cells/evidence80de 复用而非新建引擎；WB-94 沿 /api/research/evidence-workbench → handle → runWorkspaceJob → explain → buildCounterEvidence → HTTP 回执 → researchLayerDetails 追踪，用同一次 counterEvidence 做适配，不新增读取或权限；WB-89～92 各自核实后端已产出而 public/ 下 0 字面消费者，落点均为既有渲染列表/面板/投影返回对象，未改服务端正式合同。
- 主代理统一复验：6 个新增测试组合首轮 40/39/1，唯一失败为 WB-93 测试 `root=process.cwd()` 的 cwd 依赖（ENOENT lstat analysis.js），已要求改为显式 V6_BO 根路径并复验仓库根/V6_BO 单文件均 7/7、组合 40/40/0；该失败按真实测试缺陷修复，不作条件跳过、不绕过。C37 86/62/24、C03 40/33/7 与 HEAD 独立基线失败编号逐条一致；`npm run check` failures=[]、`git diff --check`=0、13 个代码文件 node --check 全通过；7 个生产文件共 633 insertions/3 deletions；闭包 456 文件、fingerprint `8ed5dc7bd7c793171d32289dec05b37299995da2e168d3bbb088a91c0a57aba4`、四份名单与 currentResearchCodeFingerprint 不变，旧诊断不需重跑。
- 会话压缩后的在途纠偏：误判 WB-91 未落盘而重派 impl-wb91，核实旧代理成果已在树后立即停掉重复代理并把 `.wb91-backup/` 本地排除；WB-89/90 的旧代理与新代理双报告逐一核对为同一份等价实现（cmp 逐字一致、无冲突残留）。未重复开发、未覆盖他人有效改动。
- 下一批备料（真实上下游缺口，本批未虚报已闭环）：`public/nova/evidence-workbench.mjs:262` 仍未展示 `reverseEvidenceContract.verdict`；`public/nova/research.js` 仍未逐字段展示 `environmentStrategyMatrix80d` / `allStrategyEvaluation80e`。两项依赖已满足、文件所有权可互不重叠。既有排除项（strategy-report.js#buildStrategyReport、30.c/30.h 注册表扩展、板块成员接线、指数广度背离接天气/仓位上限、center-history.js:133、intelligence-visuals.js:77、iFinD 挂起传输、evidence-followup-executor.js 的 RESEARCH-ISOLATED 锁）按原条件保留。
- 完整原 Linux 门禁、真实双角色、真机、盘中 8 项与 42 项外部阻断仍留待适用阶段。C03、C37 未签收，1229 项五类不变；未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-86～88 三项真实业务增量（最终评价、调度预检与风险工作台回执）

- 证据：[WB-86 最终评价 80j/80p 接进原研究页](workbuddy-data-factor-increment-research-readout-20261224.json)、[WB-87 到期 horizon 预检接进 15s 调度链](workbuddy-daily-pick-horizon-precheck-wiring-20261224.json)、[WB-88 预留去重只读审计接进风险工作台](workbuddy-risk-workbench-dedup-audit-20261224.json)、[阶段性统一复验 UNIFIED-09](workbuddy-staged-uniform-recheck-20261224-08.json)。三项均把既有能力/回执接进原真实用户路径或原调度/风险工作台链，无独立函数/测试/文档式完成声明，未新增接口或第二套引擎。
- 批前核对：`git fetch`/`git ls-remote` 与 GitHub API 读回确认远端/本地 HEAD 同为 `9ac1290`、无未推送提交、工作树干净；总任务书与 `fayo-1149-development.json#exclusiveCounts` 五类（949/43/123/64/8/42）不变。按 UNIFIED-08 已登记的 3 项备料直接开发，备料清零。
- 业务链追踪：WB-87 的 worker 复用同一次日历读/名册读/请求时点追加只读预检，runtime 用精确 allowlist + fail-closed null 校验并进 status()，既有 sweep/冻结/复盘判定逐字未动，无新定时器或调度；WB-88 复用同一次 alertView.groups[].notificationReview.rows 与同一 now，无第二读取或预留来源；WB-86 未触碰 WB-68 的 market-judgment 段与 :420 既有渲染顺序。
- 诊断实现指纹变化（本批唯一例外，如实登记）：WB-87 落点 `src/server/research-workspace-job.js` 在 455 文件诊断闭包内，新增 require 边把 `src/core/pick-review-precheck.js` 拉入闭包，闭包 455→456、implementationFingerprint `5256ca6a…`→`8ed5dc7b…`；实测 `assertDiagnosticImplementationFingerprint(旧值)` 抛 DIAGNOSTIC_IMPLEMENTATION_UNAVAILABLE，旧诊断复用按 intelligence-evolution.js:352 既有 fail-closed 需重跑。与 policyFiles 预注册算法源码指纹失效不同；未改 policyFiles 名单、intelligence-evolution.js 或任何 SEEDS 去『修复』指纹，也未跑诊断复用绕过。WB-86/88 生产文件均 OUT 闭包，本批自身不产生指纹变化。
- 主代理统一复验：3 个新增测试 18/18、0 skipped；统一红态覆盖 4 个已跟踪生产文件得 1/18（17 fail），恢复 cmp 逐字验证后 18/18/0；十二文件相邻大组合与 HEAD `9ac1290` 独立基线工作树同为 93/50/43（失败编号 11-26、32、34、59、72-93 共 43 项逐条一致）；C37 86/62/24、C03 40/33/7 失败编号逐条一致；`npm run check` failures=[]、`git diff --check=0`。条件跳过不计通过。
- 下一批备料已清零，需重新侦察识别下一项依赖已满足的未完成任务；既有排除项（strategy-report.js#buildStrategyReport、30.c/30.h 注册表扩展、板块成员接线、指数广度背离接天气/仓位上限、center-history.js:133、intelligence-visuals.js:77、iFinD 挂起传输、evidence-followup-executor.js 的 RESEARCH-ISOLATED 锁）按原条件保留。
- 完整原 Linux 门禁、真实双角色、真机、盘中 8 项与 42 项外部阻断仍留待适用阶段。C03、C37 未签收，1229 项五类不变；未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-81～85 五项真实业务增量（缺陷闭环与零消费者接线）

- 证据：[WB-81 ETF 月报 partial 状态门修复](workbuddy-etf-monthly-partial-archive-fix-20261224.json)、[WB-82 尝试覆盖回执接进 L2](workbuddy-attempt-coverage-l2-readout-20261224.json)、[WB-83 形态环境投影接进工作台](workbuddy-pattern-environment-workbench-readout-20261224.json)、[WB-84 重跑注册表接进就绪面](workbuddy-dtl-rerun-readiness-registry-20261224.json)、[WB-85 通知身份对账接进日报链](workbuddy-notification-identity-review-wiring-20261224.json)、[阶段性统一复验 UNIFIED-08](workbuddy-staged-uniform-recheck-20261224-07.json)。五项均把既有能力/回执接进原真实用户路径或原调度/就绪链，无独立函数/测试/文档式完成声明，未新增接口或第二套引擎。
- 批前核对：`git fetch`/`git ls-remote` 与 GitHub API 读回确认远端/本地 HEAD 同为 `28df3d3`、无未推送提交；总任务书与 `fayo-1149-development.json#exclusiveCounts` 五类（949/43/123/64/8/42）不变。上一批备料清零后派两路只读侦察（前端只读消费者缺口、后端链接线缺口），共 8 个候选，筛 5 项依赖已满足且文件所有权互不重叠者直接开发。
- 业务链追踪与缺陷闭环：WB-81 发现 `etf-monthly-facts.mjs:4` 的 `archiveStatus!=='available'` 丢弃合法 partial 档案（后端枚举含 partial、overview 门不限状态、月报档案仍显示而「相邻月份成交额」整块消失），单行放宽为 `['available','partial']` 并保留逐行校验与 flags 门；不改后端正式回执合同。WB-84/WB-85 分别把零生产消费者的 `dtlRerunRegistryReport` 与 `reconcileNotificationIdentities` 接进 /api/system/readiness 链与推送复盘日报唯一写者，均复用同一次读取与同一把锁，无新增读写。
- 必要取舍：WB-82 沿用 WB-79 条件渲染保护旧夹具整树文本；WB-83 三处新增剥离后全文与 HEAD 逐字一致、invalid 与字段篡改整段未知；WB-84 懒 require 防循环、严格白名单与算术一致性 fail-closed null、闭包内被调用文件字节未变；WB-85 未读源不传、matched 恒 0 不伪造、写前合同门不符写 null。本批 5 个生产文件全不在四份指纹名单与 455 文件闭包内，实测两树 implementationFingerprint 同为 `5256ca6a…`，旧诊断复用不受影响、无需重跑。
- 主代理统一复验：5 个新增测试 28/28、0 skipped；统一红态覆盖 5 个已跟踪生产文件得 8/28（20 fail），恢复 cmp 逐字验证后 28/28/0；十九文件相邻大组合与 HEAD `28df3d3` 独立基线工作树同为 155/134/21（失败编号 8,12,14,15,16,17,18,19,20,21,22,25,26,35,74,75,76,124,128,135,155 逐条一致）；C37 86/62/24、C03 40/33/7 失败编号逐条一致；`npm run check` failures=[]、436 前端模块、`git diff --check=0`。条件跳过不计通过。
- 下一批备料：第一路 C4（`public/nova/research.js` 的 dataFactorIncrement80j / incrementalStudy / runEvidence80p 前端只读回执）；第二路候选3（`src/server/research-workspace-job.js:211` 的 pickReviewHorizonPrecheck 接线，落点在 455 闭包内，需登记 implementationFingerprint 变化与旧诊断重跑）；第二路候选4（`src/server/risk-workbench-runtime.js:176` 的 notificationDedupAudit，环境门噪声较大）。两路侦察补充确认这些落点与历史备料无重叠。
- 完整原 Linux 门禁、真实双角色、真机、盘中 8 项与 42 项外部阻断仍留待适用阶段。C03、C37 未签收，1229 项五类不变；未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-78～80 三项真实业务增量（真实缺陷闭环与只读展示）

- 证据：[WB-78 live-market 扁平回执缺陷与市场判断只读投影](workbuddy-live-market-flat-reply-judgment-20261224.json)、[WB-79 行业多期限 IC 冻结诊断接进 L2](workbuddy-industry-horizon-frontend-readout-20261224.json)、[WB-80 深研生命周期六态与四级 condition](workbuddy-deep-risk-lifecycle-readout-20261224.json)、[阶段性统一复验 UNIFIED-07](workbuddy-staged-uniform-recheck-20261224-06.json)。三项均把既有能力/回执接进原真实用户路径，无独立函数/测试/文档式完成声明，未新增接口或第二套引擎。
- 批前核对：`git fetch origin` 与 `git ls-remote` 确认远端/本地 HEAD 同为 `566500c`、本地无未推送提交；复核总任务书与 `fayo-1149-development.json#exclusiveCounts` 五类（949/43/123/64/8/42）不变；工作树仅三个并行代理的 9 个有效改动，文件所有权互不重叠、全部保留。自动识别上一批登记的下一批备料，依赖已满足即直接开发。
- 业务链追踪：WB-78 发现 /api/research/live-market 用 `reply(200,{ok:true,...result,candidateInputScope})` 把结论展开到顶层，而 `research-workbench.js:247` 的 `data.analysis||data.result||{}` 使四卡/候选交集/风险证据全显「不可用」；grep 全仓确认唯一前端消费者（其余命中均为服务端路由/冒烟断言），故在该点修复即闭合，不改服务端正式回执合同，也未留下断开的同类入口。同时以同源 module 桥复用既有 `projectMarketJudgment` 纯投影，桥缺失时可选链守卫使原流程逐字不变。
- 必要取舍：WB-79 生产者合法回执不自带 readout.schemaVersion，按「缺省或 ===1」校验，字段完全不存在时不渲染新块以保护 WB-72 整树文本合同；WB-80 以 lifecycle 六态全 null 为合法强约束，六态未确认不等于未发生或已发生，不改变原风险阈值或交易权限。本批生产改动全在 public/ 前端目录，实测 implementationFingerprint 两树同为 `5256ca6a…`、闭包 455 文件不变，四份名单均不含本批文件，旧诊断复用不受影响、无需重跑。
- 主代理统一复验：3 个新增测试 16/16、0 skipped；统一红态覆盖 4 个已跟踪生产文件得 3/16，恢复后 16/16/0（cmp 逐字验证）；十五文件相邻组合与 HEAD `566500c` 独立基线工作树同为 136/124/12（失败编号 25,26,44,45,46,48,51,55,56,57,58,64 逐条一致）；C37 86/62/24、C03 40/33/7 失败编号逐条一致；`npm run check` failures=[]、435 前端模块、`git diff --check=0`。条件跳过不计通过。
- 完整原 Linux 门禁、真实双角色、真机、盘中 8 项与 42 项外部阻断仍留待适用阶段。C03、C37 未签收，1229 项五类不变；未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-74～77 四项真实业务增量（治理回执与只读展示）

- 证据：[WB-74 风险中心治理只读回执](workbuddy-risk-center-governance-readout-20261224.json)、[WB-75 成本压力与同口径配对比较](workbuddy-research-records-cost-stress-readout-20261224.json)、[WB-76 三类描述性研究接进工作台](workbuddy-complete-workbench-descriptive-research-20261224.json)、[WB-77 attemptCoverage 治理回执](workbuddy-attempt-coverage-governance-readout-20261224.json)、[阶段性统一复验 UNIFIED-06](workbuddy-staged-uniform-recheck-20261224-05.json)。四项均把既有能力/回执接进原真实用户路径或原治理链，无独立函数/测试/文档式完成声明，未新增接口或第二套引擎。
- 必要取舍：WB-74 放宽的是前端过严状态门（三态均属后端合法状态），其余 shape 断言逐字保留；源码 REASONS 实为 5 个白名单码而非侦察文案所称 6 个，按源码落实。WB-77 的 fayo-research-governance.js / intelligence-research.js 在 455 文件诊断闭包内，implementationFingerprint `541fb4a8…`→`5256ca6a…`，旧诊断复用按既有 fail-closed 需重跑（与 policyFiles 预注册失效不同），未改 intelligence-evolution.js 或任何 SEEDS。
- 主代理统一复验：4 个新增测试 25/25、0 skipped；十五文件相邻组合与 HEAD `44658d5` 独立基线工作树同为 147/143/4（失败编号 131,142,143,144 逐条一致）；C37 86/62/24、C03 40/33/7 失败编号逐条一致；`npm run check` failures=[]、433 前端模块、`git diff --check=0`。条件跳过不计通过。
- 下一批备料：recon-fusion-next2 候选2（public/assets/research-workbench.js 的 live-market 扁平回执 + research.html + market-judgment-summary.js）、候选3（public/nova/intelligence-view.mjs 的 industryHorizonReadout 前端回执）与 recon-risk-next2 候选C（public/nova/deep-research.js 深研风险生命周期），文件所有权互不重叠，尚未执行。
- 完整原 Linux 门禁、真实双角色、真机、盘中 8 项与 42 项外部阻断仍留待适用阶段。C03、C37 未签收，1229 项五类不变；未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-70～73 四项真实业务增量（研究能力接线与只读展示）

- 证据：[WB-70 E03/E07 分组收缩与样本权重](workbuddy-evolution-group-shrinkage-readout-20261224.json)、[WB-71 多窗口样本外评估接进工作台](workbuddy-multi-window-workbench-consumer-20261224.json)、[WB-72 配对漂移接进智能中心 L2](workbuddy-governance-drift-readout-20261224.json)、[WB-73 逐策略判据接进天枢策略引擎分解页](workbuddy-strategy-dashboard-rules-readout-20261224.json)、[阶段性统一复验 UNIFIED-05](workbuddy-staged-uniform-recheck-20261224-04.json)。四项均把既有能力接进原真实用户路径或原研究入口，无独立函数/测试/文档式完成声明，未新增接口或第二套引擎。
- 配套同步：TASKS 9→11 项后，两处原消费者读回断言（`tests/stage4-validation-wiring-http.test.js`、`scripts/fayo-evolution-browser-check.js`）同步为 11 项同序，消除本批引入的 Linux CI/浏览器回读回归；其余断言逐字不变。`research-stage4-validation-review.js` 在 455 文件诊断闭包内，implementationFingerprint 变化使旧诊断复用按既有 fail-closed 需重跑（与 policyFiles 预注册失效不同），未改 intelligence-evolution.js 或任何 SEEDS。
- 主代理统一复验：6 个新增测试文件 49/49、0 skipped；十文件相邻组合与 HEAD `fcd69aa` 独立基线工作树同为 106/106/0；C37 86/62/24、C03 40/33/7 失败编号逐条一致；`npm run check` failures=[]、433 前端模块、`git diff --check=0`。条件跳过不计通过。
- 侦察裁决：`strategy-report.js#buildStrategyReport` 因零生产消费者且可接入点都在 signal-FILES / workspace files 名单内明确排除；recon-fusion-next 候选1（stockDetail 三类描述性研究）因与 WB-71 同文件所有权冲突，登记为下一批优先项；两路新侦察共 6 个候选已登记为再下一批备料。
- 完整原 Linux 门禁、真实双角色、真机、盘中 8 项与 42 项外部阻断仍留待适用阶段。C03、C37 未签收，1229 项五类不变；未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-66～69 四项真实业务增量（只读投影与治理回执）

- 证据：[WB-66 组合攻防五类明细](workbuddy-portfolio-defense-readout-20261224.json)、[WB-67 G06 收缩协方差](workbuddy-archive-shrinkage-consumer-20261224.json)、[WB-68 同源采样现象与日广度](workbuddy-market-judgment-readout-20261224.json)、[WB-69 行业多期限 IC 治理回执](workbuddy-governance-horizon-readout-20261224.json)。四项均把既有后端能力接进原真实用户路径，无独立函数/测试/文档式完成声明，未新增接口或第二套引擎。
- 主代理统一复验：5 个新增测试文件 24/24、0 skipped；七文件相邻组合 HEAD 与修复版同为 64/63/1（唯一为 util-linux flock 环境门）；C37 86/62/24、C03 40/33/7 失败编号逐条一致；`npm run check` failures=[]、433 前端模块、`git diff --check=0`。条件跳过不计通过。
- 侦察裁决：30.c/30.h 纳入 `candidate-factor-registry.js` 被否（已正式签收且 registry 会把状态降为 shadow-candidate，需重写评估内核并触碰 policyFiles 算法指纹）；板块成员接线缺合法归档成员原件、指数广度背离接天气/仓位上限会触正式阈值与冻结档，均按原条件保留阻塞或排除。
- 完整原 Linux 门禁、真实双角色、真机、盘中 8 项与 42 项外部阻断仍留待适用阶段。C03、C37 未签收，1229 项五类不变；未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy 阶段性统一复验（WB-56～65 后，只读）

- [本批证据](workbuddy-staged-uniform-recheck-20261224-02.json)。`c44355f` 定向复跑：10 个本阶段新增/改动测试文件 97/97、0 skipped；C37 86/62/24（较 85/61/24 基线多 WB-64 的 1 条纯 JS 反例，24 个环境门失败编号逐条一致）；C03 40/33/7 失败编号逐条一致；项目检查 failures=[]、git diff --check 通过。无新增业务失败。
- 侦察排除项：center-history.js:133 归 other 族属刻意设计；intelligence-visuals.js:77 的 <=day 与回退 sourceTimes 是合法财报历史回执设计；server.js:30097 已由 WB-65 在 buildSession 共用内核闭合；iFinD 超时后忽略 signal 的挂起传输因 governor.complete() 不执行仍不进门禁，未放宽。
- 完整原 Linux 门禁、真实双角色、真机、盘中 8 项与 42 项外部阻断仍留待适用阶段。C03、C37 未签收，1229 项五类不变；未合并、未部署、未实发、未交易、未新增费用，本证据不等于全系统验收。

## 2026-12-24 · WorkBuddy WB-20261224-64 开盘撮合回执复用既有不利来源门

- 父提交 `68165a3`。[本批证据](workbuddy-expectation-gap-adverse-gate-20261224.json)。`expectation-gap-replay.js:45-47` 的 09:30 分支只挡 3 个标记，同函数 :61 收盘历史分支已用 declaredObservationProblem；现追加 `!marketEvidenceAdverse(r)`。未复用 declaredObservationProblem 的原因已实测：同构 identity 会因开盘行 source 误挡全部干净行，且其时钟名单不含 quoteRetractedAt。
- 真实消费者：/api/research/workspace → research-workspace-job.js:154,161-170,364 → daily-pick-review.js:354,508-509 复盘投影。红绿 43/18/25 → 43/19/24（新增反例转绿，24 个既有 0700/隔离进程环境门编号一致）；相邻四文件组合 85/45/40（基线 84/44/40）失败编号按文件归属一致；项目检查 failures=[]、git diff --check 与 node --check 通过。
- 未跑完整 Linux 回归/真实双角色/真机。C03、C37 未签收，1229 项五类不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-20261224-65 交互账户会话复用历史不利证据门

- 父提交 `3e4d629`。[本批证据](workbuddy-paper-session-adverse-gate-20261224.json)。`server.js:30097` 的 /api/research/paper-account append 只调 validateDataset 而 market-data-quality 已把 ADVERSE_MARKET_EVIDENCE 列为 blocker；现于 `paper-session.js#buildSession` 的 normalize 之后复用 `assertAdmissibleHistoricalEvidence`。选 buildSession 而非 server.js 单点，因其实测为 server.js:30100、scripts/paper-session.js:13、paper-monitor.js:49、complete-workbench.js:63 四条真实会话链共用内核，单点修复会留三个 fail-open 入口；未改 server.js 与读取/恢复链。
- 红绿 6 项 3 通过 3 失败 → 6/6；五文件必复验 43/32/11 与 HEAD 基线及 11 项 util-linux flock 环境门编号逐条一致，六文件组合 HEAD 49/35/14 → 修复版 49/38/11，恰为新增 3 个红项转绿；项目检查 failures=[]、git diff --check 与 node --check 通过。
- 未跑完整 Linux 回归/真实双角色/真机。C03、C37 未签收，1229 项五类不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-20261224-61 决策中心与冻结链共用扫描回执证据门

- 父提交 `17da0f6`。[本批证据](workbuddy-decision-center-scan-receipt-gate-20261224.json)。`decision-center.js#scanState` 与 `daily-pick-review.js#completedEmptyScan` 原先只核当日性/时钟/版本/覆盖与自报计数，现抽出共用 `scanReceiptEvidenceGate` 复用 marketEvidenceAdverse / validateScanEvidence / ok-error-pending / stocksVersion 绑定；真实消费者 /api/decision-center → decision-brief.mjs / tianshu.html 与 freezeBoard → pick-close-scorecard.js。
- legacy 注入分支只跳过版本绑定与「必须带漏斗」，adverse/失败声明与带 funnel 时的校验始终生效（6 条 legacy 反例）；无 require 循环，board 仅在版本已声明时附带同源 stocksVersion 供冻结链回放，前端逐字段读取、无精确键集合断言。
- 红绿 5 项 0 通过 5 失败 → 5/5；既有四套 102/77/25 与 HEAD 基线及 25 个『研究目录须为0700』失败编号逐条一致，加新测试 107/82/25 无新增失败；项目检查 failures=[]、git diff --check 与 node --check 通过。
- 未跑完整 Linux 回归/真实双角色/真机。C03、C37 未签收，1229 项五类不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-20261224-63 收盘快照行不利声明门

- 父提交 `cd2fb65`。[本批证据](workbuddy-closing-snapshot-adverse-gate-20261224.json)。`src/server/closing-snapshot-reference.js:50-53` 行级只拒 stale / sourceConflict / quoteSourceConflict / conflict，未覆盖 marketEvidenceAdverse 的撤回/模拟/失效标记；现在行级 continue 复用该门禁，保留原时钟/身份/冲突判定与 chooseDuplicate。真实消费者 em.js:1346-1349 → :1464、:1538 → :1352 当日 K 线重建。
- 红绿 7 项 5 通过 2 失败（not ok 5、7）→ 7/7；相邻组合 A 8 文件 102/102（HEAD 共享 95/95）、组合 B 74/68/6 与 HEAD 失败编号逐条一致（既有 Windows 环境门）。项目检查 failures=[]、git diff --check 与 node --check 通过。
- 未跑完整 Linux 回归/真实双角色/真机。C03、C37 未签收，1229 项五类不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-20261224-62 机会雷达合法空结果不利证据门

- 父提交 `4ffae9c`。[本批证据](workbuddy-opportunity-radar-adverse-scan-gate-20261224.json)。`src/server/opportunity-radar.js` 的 emptyMissing 对透传的 `candidateScanReceipt.scanEvidence` 只核漏斗与当日性，撤回/模拟/冲突/失效声明仍得 valid-empty；现复用 marketEvidenceAdverse 并补 ok/error/pending 与 checkedAt 当日性，向既有 statusEvidenceMissing 追加原因，不新增状态枚举或改 status 优先级。
- 红绿 23 项 1 通过 22 失败 → 23/23；相邻 5 文件 51/38/13，13 个既有 Windows 环境门失败编号（24,25,30,31,32,37,39,40,41,42,43,44,50）与 HEAD 基线逐条一致，条件跳过 0。项目检查 failures=[]、node --check 通过。干净合法空池仍 valid-empty。
- 未跑完整 Linux 回归/真实双角色/真机。C03、C37 未签收，1229 项五类不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-20261224-60 雷达事实分支不利来源门

- 父提交 `69faaf1`。[本批证据](workbuddy-radar-fact-adverse-gate-20261224.json)。`intelligence-visuals.js:82` fact 条件追加 `!marketEvidenceAdverse(fact)`（默认参数，与 scan-market-scores.js、strategy-evidence-replay.js:57 一致），阻断撤回/冲突/失效/模拟的 factorScores 成为 observed 轴。
- 不误伤真实财报历史回执：`chinaDay(fact.knownAt)<=day`、attributedTimes 与 factTimes 为空时回退 sourceTimes 均未改；真实 fundamental/liquidity/risk 对象在默认与 historical:true 两种口径下 adverse 均 false，decision-evidence.test.js #9 真实决策中心链 radar.known===9 通过。红绿 14 项 13 通过 1 失败（not ok 13）→ 14/14；决策中心 7 文件组合 HEAD 90/73/17 → 92/75/17，17 个既有环境门失败编号逐条一致。
- 未跑完整 Linux 回归/真实双角色/真机。C03、C37 未签收，1229 项五类不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-20261224-59 回测与归因复用历史不利证据门

- 父提交 `022d26c`。[本批证据](workbuddy-historical-adverse-evidence-gate-20261224.json)。`assertAdmissibleHistoricalEvidence` 原只有行情中心与 feed consensus 两个消费者；现 `runValidatedBacktest` 与 `attributeIndependentStrategies` 入口复用同一门禁，被 market-data-quality 列为 ADVERSE_MARKET_EVIDENCE 的 history 不再出完整回测/归因/离线闭合/统一研究投影报告，抛原消息含 dataset/股票/bar 的 where 定位，干净正例不误杀。
- 红绿 8 项 2 通过 6 失败（not ok 3-8）→ 8/8；相邻 6 文件 55/42/13，5 个既有文件与 HEAD 基线同为 47/34/13 且 13 个 Windows 环境门编号一致。项目检查 failures=[]、git diff --check 与 node --check 通过。
- 取舍：historical:true 口径比非 historical 质量审计更严（complete=false / readOnlyBackup 亦 fail-closed），单独覆盖、不改质量审计口径；`server.js:30097` 直调 validateDataset 登记为 relatedCandidate。未跑完整 Linux 回归/真实双角色/真机。C03、C37 未签收，1229 项五类不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-20261224-58 iFinD 报价链接入既有退避门回执

- 父提交 `b275451`。[本批证据](workbuddy-ifind-quote-circuit-wiring-20261224.json)。全仓最后一个忽略 receipt 的真实 governor.run：`ifind-stock-quote.js:86` 任务接 fetchStart/fetchStatus（fetchImpl 前 / checkResponse 前），使 ths 族 5xx 与无状态传输失败计入既有退避门；同链 429/403 cooldown 早已复用。真实消费者 /api/quote-cross-check → quote-cross-check.js:55 → createBudgetedIfindQuote，另有自动决策链与 scripts/multi-source-quote.js CLI。
- 红绿 9 项 2 通过 7 失败（1,2,3,4,6,7,9）→ 9/9；相邻 5 文件组合 63/63（HEAD 基线 56/63，失败编号即新增用例）。项目检查及 433 个前端模块通过、git diff --check 与 node --check 通过。实测吞异常不阻断结算；唯一剩余空白是超时后既不响应 signal 也不结算的挂起传输（governor.complete() 不执行），已登记未放宽。`center-history.js:133` 的 other 族排除属刻意设计，未改。
- 未跑完整 Linux 回归/真实双角色/真机。C03、C37 未签收，1229 项五类不变；正常提交，未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy 阶段性统一复验（WB-51～57 后，只读）

- [本批证据](workbuddy-staged-uniform-recheck-20261224.json)。`b252e43` 定向复跑：C37 统一复验 85/61/24 与 `e4e3d1f` 基线一致（23 项『研究目录须为0700』+ 1 项 flock/目录 fsync 派生）；C03 定向 40/33/7，失败编号 13/14/16/22/27/29/38 逐条一致（6 项 0600 mode 门 + 1 项 studio fixture/flock 派生 ECONNREFUSED）；12 文件相邻组合 90/90、0 skipped；项目检查 failures=[]。均为既有 Windows 环境门，业务断言未执行、不计通过，无新增业务失败。
- 远端经 GitHub 只读 API 核为 `362f6da`，WB-56/57 尚未送达；`wb-unpushed-wb56-57-20261224.bundle`（19K，prerequisite 362f6da，目标 b252e43）在浅基线独立副本完整恢复，两提交 SHA 与 tree SHA 逐条一致、fsck 干净。仓库本身为 shallow，故用 uploadpack.allowReachableSHA1InWant 的 --depth=1 基线副本验证；未强推、未逐文件覆盖、未重做提交。
- 完整原 Linux 门禁、真实双角色、真机与盘中 8 项仍留待适用阶段。C03、C37 未签收，1229 项五类不变；未合并、未部署、未实发、未交易、未新增费用，本证据不等于全系统验收。

## 2026-12-24 · WorkBuddy WB-20261224-57 影子运行健康门消费无效运行回执

- 父提交 `362f6da`（WB-56 为直接前序）。[本批证据](workbuddy-shadow-runtime-receipt-health-gate-20261224.json)。`assessShadowRuntimeHealth` 原样返回 `runtimeProjection` 结果，但 `invalid-runtime-receipt` / `manifest-unmatched-or-unknown` 既不进 issues 也不影响 status，被改写 attempt（canTrade:true）或清单不匹配的伪造心跳仍可得 `recent-heartbeat-only-not-live-certified`。现归集为 `invalid-runtime-receipt` / `runtime-manifest-unmatched` 并在心跳判定之后、日历复核之前失败关闭为既有 `watch-not-confirmed`，不新增状态枚举。
- 真实消费者：`scripts/factor-shadow-worker.js#runHealth` → `assessShadowRuntimeHealth`，回执由 `fayo-final-model-review.js#runtimeAttempt` 生成、`readWatchHeartbeat` 读取；未改 runtimeProjection、validAttempt、私有心跳 integrity、预注册或预算，readOnly/verifiedLive/canTrade/canTrain 保持原值。
- 主代理红绿对照（HEAD 生产文件覆盖）本批 3 个新增反例修前全失败，修后本批相关 16/16；12 文件相邻组合 90/90、0 skipped，项目检查 failures=[]。反例含完整 CLI 链 writeWatchHeartbeat → 改写 attempt 并重算 integrity → readWatchHeartbeat → runHealth fail-closed；正例含合法同源回执与无 attempt 旧心跳不误杀。
- 未跑完整 Linux 回归/真实双角色/真机。C03、C37 未签收，1229 项五类不变；正常提交与推送，未合并、未部署、未实发、未交易、未新增费用，本批不等于总任务完成。

## 2026-12-24 · WorkBuddy WB-20261224-56 公共历史日K第4链退避门回执接线

- 父提交 `362f6da`。[本批证据](workbuddy-public-history-fourth-circuit-20261224.json)。WB-55 后仍存同根因第4链：`public-stock-history.js:79` 的 `requestPublicStockJson` 自有 curl 传输与 `:230` 注入适配器的 task 都忽略冻结 receipt，持续 503/无 HTTP 头传输失败不进 settleCircuit。现分别接 `start('curl')`/`endWire()`（含 headers 解析失败分支）/`response(status)` 与 `fetchStart/fetchStatus`，均位于既有 `checkResponse` 之前。
- 真实消费者链：/api/shortline → `shortline-v6-data.js:335` → `public-history-fallback.js:6` → `fetchPublicStockHistory`，另有 `stock-observation-research.js:157`、`history-receipt-projection.js:58`、`replay-archived-history.js:25`。403/429 cooldown、MARKET_RESTRICTED、host 族隔离、默认物理分支单次预约与 WB-48/50-B/55 接线均未破坏。
- 主代理红绿对照修前 0/9 → 修后 9/9；离线 Module._compile 注入、假时钟、stateFile:null、minIntervalMs:0，无网络/无真实 curl 成功依赖。断言 `transports.curl.attempts/responses=3`、`unobservedDispatches=0`、`historyCircuit.failures=3/openings=1` 且第 4/5 次不再物理发送，退避到期单次探测、429/403 不打开退避、腾讯端点不受牵连。12 文件相邻组合 90/90、0 skipped，项目检查 failures=[]、git diff --check 与 node --check 通过。
- 未改正式阈值、schema、权重、预算或历史冻结档；未跑完整 Linux 回归/真实双角色/真机。C03、C37 未签收，1229 项五类不变；正常提交与推送，未合并、未部署、未实发、未交易、未新增费用，本批不等于总任务完成。

## 2026-12-24 · WorkBuddy WB-20261224-55 三条真实消费链的退避门回执接线

- 父提交 `34e83fa`。[本批证据](workbuddy-transport-circuit-wiring-20261224.json)。同根因：governor.run 的冻结 receipt 未被任务上报时，settleCircuit 因 !started 早退，5xx/传输超时永不累加熔断；WB-50-B 只修行情中心一条链。现东财快照（/api/breadth、/api/research/live-market）、主备切换（scripts/market-failover-sync.js status.json）、研究 curl（公共历史日K研究请求）三条链分别接 fetchStart/fetchStatus 与 start/response/endWire。
- 必要偏离：market-data-center.js 仅当存在 outerReceipt 且非 MARKET_RESTRICTED 时上抛 wire 异常，避免外层 governor.run 把被 catch 吞掉的失败当成 published 完成而重置退避；无外层 receipt 的 WB-50-B 直连路径不变。403/429 cooldown、cached-degraded、WB-48 olderThanPersisted 未破坏。
- 主代理红绿对照（HEAD 四生产文件覆盖）5/17 → 17/17；三链 + 必复验 26/26，market-data-center-circuit-wiring 3/3、phase4-market-failover-recovery 6/6 不回归；相邻组合 18/17/1、24/22/2、33/32/1→76/75/1、74/67/7 与 HEAD 基线失败编号逐条一致（既有隔离 HTTP 超时、Windows 路径分隔/私有目录/原子写环境门），不计通过、无新增失败。项目检查 failures=[]、node --check 七文件通过。
- 相邻项登记：public-stock-history.js:230 的 governor.run 中 request 仍忽略 receipt，仅注入适配器路径启用，生产默认走已闭合的 createResearchRequest；下一批评估是否构成同根因第4链。未改正式阈值、schema、权重、预算或历史冻结档；未跑完整 Linux 回归/真实双角色/真机。
- C03、C37 未签收，1229 项五类不变；正常提交与推送，未合并、未部署、未实发、未交易、未新增费用，本批不等于总任务完成。

## 2026-12-24 · WorkBuddy WB-20261224-54 RT052/FN011 参考策略统计发布回执门

- 父提交 `865459c`。[本批证据](workbuddy-reference-stats-publication-gate-20261224.json)。`src/ui/reference-strategy-stats.js#completeScan` 原只查名册/时点/版本/数量，不读 receivedAt、scanEvidence、adverse 标记、当日性与 ok/error/pending，与 scan-market-scores.js / market-display-snapshot.js#candidatePublication / decision-center.js 的同一回执合同不一致。现复用既有三个门禁函数追加四组条件，旧档、未来时点、伪造/撤回/冲突标记、缺证据回执不再 matched，也不展示旧 day/旧版本。
- 真实消费者：server.js:6367-6383 产出 scanReceipt → :30886 /api/reference-strategy-stats → research-extensions.js:111-135 归属批次展示。未改 server.js、未走导出 candidatePublication 路线。
- 主代理红绿对照（HEAD 源码覆盖）8/9 → 9/9；三处玩具时钟夹具补为真实同日时钟与合法闭合漏斗 scanEvidence，原断言语义保留；新增 10 个 patch 反例与六天前完整旧档反例，干净同日正例仍 matched。七文件相邻组合 72/69/3 对 HEAD 基线 72/68/4（含新增反例），失败编号逐条一致（#16、#17、#72；#17 为『研究目录须为0700』，另两项为同类前置门派生断言失败），业务断言未执行、不计通过、无新增失败。
- 未改正式阈值、schema、权重、预算或历史冻结档；未跑完整 Linux 回归/真实双角色/真机。C03、C37 未签收，1229 项五类不变；正常提交与推送，未合并、未部署、未实发、未交易、未新增费用，本批不等于总任务完成。

## 2026-12-24 · WorkBuddy WB-20261224-53 雷达归因时点的跨日来源门

- 父提交 `679d1bd`。[本批证据](workbuddy-radar-crossday-clock-20261224.json)。WB-51 的 attributedTimes 用 `chinaDay(e.sourceAt)<=day`，仍允许任意更早交易日来源；现收紧为 `===day`（与同函数 dated 合同一致），factTimes 过滤与全伪造回退不变。未做 source 身份绑定以免误杀可能多来源拼接的真实 council evidence。
- 真实消费者链：decision-center.js evidenceByCode → /api/decision-center/visuals → intelligence-view.mjs 九维雷达；decision-evidence.js 产出的真实 sourceTimes 均为同日同名册原钟。
- 主代理红绿对照（HEAD 源码覆盖）9/12 → 12/12；五文件组合 76/76（基线 73/73 + 新增 3）；decision-evidence.test.js 第 #9 真实九维消费者通过，HEAD 基线失败编号同为 #7 #8 的既有 Windows 0700/0600 私有目录门，无新增失败、条件跳过不计通过。
- 未改正式阈值、schema、权重、预算或历史冻结档；未跑完整 Linux 回归/真实双角色/真机。C03、C37 未签收，1229 项五类不变；正常提交与推送，未合并、未部署、未实发、未交易、未新增费用，本批不等于总任务完成。

## 2026-12-24 · WorkBuddy WB-20261224-52 地基一真实缺项接入同批计账证书

- 父提交 `fb0ee46`。[本批证据](workbuddy-market-missing-field-gate-20261224.json)。`normalized-quote-view.js#batchConsistency` 原只累计 `missingFields` 作诊断，批次 conflicts 与整体 `consistent` 忽略缺项；`market-governance-projection.js` 的 `complete` 也不消费，导致缺 volume/turnover/speed 时 Muse 仍显示「本批计账一致」。现新增 `MISSING_FIELD` 批次冲突、`missingFieldCount` 并纳入 `consistent`，`complete` 追加 `missingFieldCount===0`，`normalized`/`consistency` 透出计数与 `missingFieldReasons`。
- 真实消费者链：`market-batch-evidence.js:613` commit → `marketQuoteGovernance` → server `/api/state`、`/api/diag` → `muse-live.js:2215-2221`。显式缺项保持 null + missing 列表、不填 0；声明式 unknown/stale/legal-close/true-zero 全 null 属既有设计，不进批次冲突以免改变既有 `['ADJUST_MIX']` 精确断言，但 `missingFieldCount` 仍统计全部缺项、complete 门对两类都封死。
- 主代理红绿对照（HEAD 生产文件覆盖）68/69 → 69/69；投影+视图 23/23、批次证据 46/46、源覆盖/血缘/日历/Muse 诊断 96/96、`node -e` 核验 HTTP 夹具 `complete=true`，项目检查 failures=[]，无条件跳过计入通过。未跑完整 Linux 回归/真实双角色/真机。
- 未改正式阈值、schema、权重、预算或历史冻结档；C03、C37 未签收，1229 项五类不变；正常提交与推送，未合并、未部署、未实发、未交易、未新增费用，本批不等于总任务完成。

## 2026-12-24 · WorkBuddy WB-20261224-51 残差IC独立门禁接线与雷达归因时点合同

- 父提交 `faee0c5`。[本批证据](workbuddy-factor-purification-visuals-20261224.json)。第五章净化：`factor-shadow-evolution.js` 原生产出 `factorMarginalContribution` 残差IC记分卡，但 `factor-shadow-candidate-proposer.js#proposeFromSealedResearch` 不读取；现新增 `reviewMarginalContribution`，声明时校验记分卡身份、布尔块门、有害／不可比 id 列表及可选 `factors` 的 comparable/confirmedHarm 一致性，`blocksPromotion` 为真即失败关闭，门禁状态挂到既有 `evidenceReview`。真实消费者 `scripts/factor-shadow-worker.js#registerCandidateLocked` 与 `src/core/local-model-learning-proposer.js#proposeLocalModel`，门禁失败前不发起本地模型请求。
- 第六章模块融合／接口交接：`intelligence-visuals.js` 抽出共用 `attributedTimes` 合同，使 `fact.sourceTimes` 与 council 证据同样要求非空来源、合法且不过未来／当日之后的时点，全为伪造时回退原 `knownAt`；阻断未来／空／无时点来源进入原 `/api/decision-center/visuals` 九维雷达，只改展示层证据归因。
- 修前 0/4 与 8/9，修后 4/4 与 9/9，主代理以 HEAD 原版生产文件覆盖独立做红→绿对照。模块融合五文件 73/73；净化相邻十文件 130/116/14 对基线 114/100/14（14 个失败编号一致）；prereg/预算 115/72/43、提议者消费者 114/102/12 与修前基线一致；主代理 15 文件组合 203/189/14 对基线 199/184/15，14 个失败编号一致，失败全为既有 Windows 0700/0600、symlink、flock、fsync 环境门，不计通过。
- 按 `factor-candidate-prereg.js` 原 policyFiles 规则，算法源码指纹 `fd4df16c…` → `9a6f65df…`，旧指纹历史预注册按既有 fail-closed 自然失效、须重新事前预注册；未绕过、未改 prereg 文件、未把指纹错配当环境门。未改正式权重、风险门、6次/90日预算、预注册规则、schema 或历史冻结档；未跑完整 Linux 回归／真实双角色／真机。
- C03、C37 未签收，1229 项五类不变；正常提交与推送，未合并、未部署、未实发、未交易、未新增费用，本批不等于总任务完成。

## 2026-12-24 · WorkBuddy WB-20261224-50 风控证据门、传输退避接线与版本回显清洗

- 父提交 `e4e3d1f`。[本批证据](workbuddy-risk-circuit-version-20261224.json)与 [C37 阶段性统一复验](workbuddy-c37-unified-recheck-20261224.json)。`risk-filter.js` 不再把未知/伪造证据经 `Number()` 补成中性 0 通过（真实消费者 `scripts/strategy-smoke.js`）；`market-data-center.js` 的 `receive` 接收原 governor receipt 并上报 fetchStart/fetchStatus，503 与传输超时计入既有退避门；`decision-center.js` 仅合法 64hex 时回显 `ruleFingerprint`。
- 修前风控 1/3、退避 0/3、版本回显 3/4；修后 3/3、3/3、4/4。合并定向 46/46、风控相邻 43/43、行情中心六文件 87 项组合与 HEAD 基线同为 49/38 且失败编号一致、`npm run smoke:strategy` 通过、项目检查和 433 个前端模块通过。
- C37 入选总账与冻结卡片双向一致性、版本与证据校验的阶段性统一复验 61/85，24 项失败全部止于既有 `研究目录须为0700` 与 ENV-WIN-FLOCK 前置门，业务断言未执行，不计通过，不写成全系统验收。
- 未改正式阈值、schema、权重、预算或历史冻结档；C03、C37 未签收，1229 项五类不变；正常提交与推送，未合并、未部署、未实发、未交易、未新增费用，本批不等于总任务完成。

## 2026-12-24 · WorkBuddy WB-20261224-49 攻防回放准入与决策身份版本证据

- 父提交 `635bd66`。[本批证据](workbuddy-strategy-admission-identity-20261224.json)。既有 `marketEvidenceAdverse` 只接在分层维度路径，主链 signals 与归因白名单把不利来源标记丢弃，伪造信号可走到纸面委托；现于白名单重建前在原始信号/证据上复用同一门禁，覆盖 `offline-research-closure` 入口，11 种标记逐例拒绝且干净原生证据不误杀。
- `decisionIdentity` 的 canonical 仅在完整小写 sha256 时纳入 `ruleFingerprint`，`decision-center.js` 两处调用传入 `state.decisionRuleFingerprint`；缺档或非法值保持原冻结哈希，不伪造版本、不重写历史，cards 与 decisionEntries 同指纹下仍一致。
- 修前回放 14/16、身份 0/4；修后 16/16、4/4，相邻五文件 40/40、`fayo-decision-model` 31/32（唯一 0700 门）、C37 7/7、生产者 24/24、合并定向 51/51、项目检查和 433 个前端模块通过。
- 未改阈值、白名单、正式权重、试验预算或验收状态；C03、C37 未签收，1229 项五类不变；正常提交与推送，未合并、未部署、未实发、未交易、未新增费用，本批不等于总任务完成。

## 2026-12-24 · WorkBuddy WB-20261224-48 C03 七池回执、行情主备与内部学习真实接线

- 父提交 `0a42016f5de3cb53eff15cab1f5b17759b398856`。[本批证据](workbuddy-c03-pool-receipt-closure-20261224.json)。C03 回执测试 VM 漏掉 `market.js` 的 `shortlineScope`，现只回补该真实依赖，11 份 2026-12-21 原始响应的零行、归档日、unjudged 与「未判定／板块不足／同批绑定否／来源声明数量未知」断言实际执行；生产 Blob 与七池路由不变。
- 行情底座 `market-failover.js` 在原 `sync()` 验证与缓存降级分支接入 `olderThanPersisted`，拒绝比已持久化投影更旧的主备值，真实消费者 `scripts/market-failover-sync.js`；内部学习把原 `factor-health.js` 冻结诊断经 `scripts/factor-health.js → factor-health-diagnostic.json → factor-shadow-worker.js health → assessShadowRuntimeHealth` 接成只读链路，缺档保持原回执、伪造／越权诊断失败关闭。
- 修前 C03 定向 32/40、行情反例 5/6、健康反例 1/4；修后 33/40、6/6、含相邻 16/16。C37 统一复验 62/63（唯一 0700 门）、接口交接 8/8、三模块组合 24/24、项目检查和 433 个前端模块通过，PR #1150 远端 27 检查 16 success／11 skipped／0 failed。六文件关联组合 37/46 的 9 个失败编号与 HEAD 基线一致。
- C03 剩余 7 项失败集中登记为 6 项 0600 mode 门与 1 项 ENV-WIN-FLOCK，预置账本绕过 `withAccountLock` 的尝试已回退；不放宽安全门、不把局部通过写成整组通过。C03、C37 均未签收，1229 项五类不变；正常提交与推送，未合并、未部署、未实发、未交易、未新增费用，本批不等于总任务完成。

## 2026-12-24 · WorkBuddy C37 WB-20261224-47 人工未执行同源回执闭合

- 父提交 `d1dd36a49a6c850cd0f3961d72e714e6884dfad4`。[本批证据](workbuddy-c37-manual-nonexecution-identity-20261224.json)把原案例索引的人工未执行校验抽成共享规则并接入原策略汇总，不再接受只有裸 `not-executed` 状态和三个身份字段的计数。
- 两个真实消费者共同要求同决策／证券／冻结身份、有效回执时钟、version=1只读投影、原basis／reason及双视图零成交；缺投影、错父级、越权标志、伪造成交或未来回执均保留执行未知。生产schema、账本、券商口径和正式权重不变。
- 修前6/7、修后7/7，同一原 `executionEvidence` 正例实际通过案例索引和策略汇总；原投影与执行一致性10/10、L32可执行分组1/1通过。原人工案例文件集成0/1停在0700前置门，未计通过；项目检查和433个前端模块通过，未跑完整回归、Linux、真实双角色或真机。
- 无券商回执仍 `brokerArrived=null`。C37继续 `state=2、signed=false`，原1229项五类不变；未合并、未部署、未实发、未交易、未新增费用，本批不等于总任务完成。用户已要求本批完成后正常推送既有候选成果，远端状态仅以实际push回执为准。

## 2026-12-24 · WorkBuddy C37 WB-20261224-46 人工对账同源身份与算术闭合

- 父提交 `01872665038af0bb33b3c3fd23325caba6d51b4e`。[本批证据](workbuddy-c37-manual-settlement-identity-20261224.json)使原汇总只消费 `observationExecution.manualSettlement` 已验证投影，绑定当前决策／代码、计划、对账、成交与只读权限，并交叉核对兼容视图及净收益算术；缺投影、错身份和篡改不再计入人工已对账。
- 修前5/6、修后6/6，含原投影器到汇总的真实纯内存调用；原投影3/3、执行一致性7/7、L32可执行分组1/1通过。人工私有账本文件集成0/7均停在0700，安全门及业务断言未改；项目检查和433个前端模块通过，未跑完整回归、Linux、真实双角色或真机。
- 无券商回执仍 `brokerArrived=null`。C37继续 `state=2、signed=false`，原1229项五类不变；未合并、未部署、未实发、未交易、未新增费用，本批不等于总任务完成。

## 2026-12-24 · WorkBuddy C37 WB-20261224-45 同源总账、版本回执与到账分类展示

- 父提交 `b0ccd8dfaa495ef8bfe8d62a63ae81978ef692b0`。[本批证据](workbuddy-c37-review-readout-execution-20261224.json)将完整总账及逐股条目接入原复盘页，决策时待评估与入选后到期回验分开；后续冻结版本展示自身五期限回执，不借用首次版本。
- 人工对账、人工未执行、人工执行未知与模拟账本结算分别展示，可重叠不相加；无券商回执时 `brokerArrived=null`，实际到账显示未知而非0。目标反例最终5/5，篡改、错误身份及伪造pending／券商标志均拒绝。
- L32完整文件仍1/11、10项0700前置阻断，可执行纯函数相邻1/1；项目检查及433个前端模块通过，未跑完整回归、真实双角色或真机。此前推送502补记随本批纳入，不force、不循环重试。C37仍 `state=2、signed=false`，原1229项五类不变；未合并、未部署、未实发、未交易、未新增费用，本批不等于总任务完成。

## 2026-12-24 · WorkBuddy C37 WB-20261224-44 完整决策总账与稳定身份

- 父提交 `29befab32f3673abb045db97b4bc2dbad4725ef5`。[本批证据](workbuddy-c37-decision-ledger-20261224.json)以全量 `decisionEntries` 取代“5条留样即分母”的缺口，共享入选／拒绝ID算法；pending不编ID，weather-cap及排名溢出有稳定身份，决策时分母闭合且冲突失败关闭。
- 新总账进入冻结键与文件校验，入选卡和留样必须匹配；复盘只在保存总账重验ready时投影全量条目，旧档缺字段保持missing。修前26/31，修后31/32，5个C37合同全通过；唯一目标失败仍为0700，文件业务断言未执行。
- 相邻排除／调用8/24、后台／研究计划36/41均保留环境失败；`npm run check`、433个前端模块及目标语法通过，未跑完整回归或Linux。本批不纳入主线在途UI／到账分类及环境JSON补记。C37仍 `state=2、signed=false`，原1229项及五类不变；未合并、未部署、未实发、未交易、未新增费用，本批不等于总任务完成。

## 2026-12-24 · WorkBuddy C37 WB-20261224-43 实际到账分母与环境边界

- 父提交 `cc34d84a925c2a8a9ec456a1de76513b10f1ef26`。[到账口径证据](workbuddy-c37-arrival-selected-bound-20261224.json)只改隔离producer：实际到账不得超过 `selected`，不再使用含拒绝和待回验的总分母；正式extractor逻辑不变。
- 修前 `selected=0、arrived=2` 反例为produced、定向0/1；修后生产者定向1/1、extractor相邻2/2，完整受影响测试文件19/19和5/5，目标语法检查通过。隔离 `countsAsReal=false` 不变，不认定真实券商到账。
- [环境与外部真值集中登记](workbuddy-environment-external-boundaries-20261224.json)纳入同一候选，6类宿主/工具链及4类外部真值边界保留原安全门，不再以重复Windows排查占据业务主线。
- C03四份定向文件实测32/40、8失败，VM/持久化/fixture边界未转绿；静态穿透确认最低C03复用既有shortline与quant/matches，不另造七池或制造零命中，自然盘中及真实完整范围证据仍缺。
- WB-42经主执行线独立复验28/28；两项0700阻断集成仍未计通过。C37继续 `state=2、signed=false`，原1229项及五类数量不变。未推送、未合并、未部署、未实发、未交易、未新增费用；本批不等于总任务完成。

## 2026-12-24 · WorkBuddy C37 WB-20261224-42 后续冻结版本独立到期结果

- 独立候选父提交为 `2d67736b9781e85008aac971fdd3e88a72bd3065`，[本批证据](workbuddy-c37-frozen-revision-outcomes-20261224.json)只覆盖原C37后续冻结版本独立到期结果，不扩原1229项，不签收也不改写历史冻结哈希。
- 同一 `calculateRevisionOutcome` 复用原T+1/3/5/10/20算法计算全部 `(freezeHash,code,role)`；facts仍用原四元组但覆盖全部修订。主 `rows/counts.selected`、pairedDay独立日口径、scanStage及dailyDiagnostics首次行T+1不变，只有longHorizonDiagnostics消费全修订outcomes。
- `frozenRevision` 复用原严格读链和最新outcomes回执，只对精确revision+code+role且唯一无歧义的fact附windows；无fact为missing、畸形为unknown、重复/冲突为conflict，均不借用首次版本价格、收益或窗口。原D07/B21“后续版本没有自己回执”仍必须missing-frozen-receipt。
- 新增集成两项修前和修后均0/2：都在首次 `freezeBoard → privateRoot` 被 `研究目录须为0700` 阻断，未执行到期facts/windows业务断言。未修Windows、未mock安全门、未删除或跳过断言。可执行的D07/B21、horizons、长窗、A36与review-case合计28/28通过，另一直接全修订长窗纯函数探针1/1通过；`npm --prefix V6_BO run check`、433个前端模块、目标语法及diff检查通过。
- 两项新增集成、完整npm test、Linux Node 22和发布兼容仍未通过验收，不以28项局部绿色代替。C37继续 `state=2、signed=false`；949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。未推送、未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-41 策略包读取拦截Windows路径回补

- 独立候选PR #1150的WB-41父提交为 `e1408add9dd46ab8f8922d144cb54326d38c02fc`（WB-40，仅本地），[唯一新增证据](workbuddy-p0-strategy-pack-read-interceptor-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- 修前 `strategy-run` 2项0通过，legacy与research-v2均在首次扫描后得到 `reads=0` 而预期1。真实探针显示生产以 `V6_BO\strategies\a-share-strategy-pack.json` 读取配置，原测试却只接受 `/a-share-strategy-pack.json` 后缀，故mock未命中，后续绑定、排名、回测和脱敏断言均未执行。
- 现只在测试mock匹配前把反斜杠归一为 `/`，非目标文件仍委托原 `readFileSync`。生产 `strategy-run.js`、两个strategy-service及策略JSON Blob不变，未改AsyncLocalStorage、快照、配置哈希、策略阈值、权限、锁、schema或任何原断言。
- 修后目标2/2，策略元数据与扫描生命周期相邻合同18/18，`npm run check`、433个前端模块及语法/diff检查通过。每次扫描一次读取、跨扫描变化、私有字段不导出、篡改拒绝、排名共享配置、13个回测时点及空候选不重复读取均实际通过。
- 未重跑完整npm test，不改写WB-18全量失败分母，不宣称Linux实机或发布兼容通过。仅使用合成股票和真实本地策略JSON，未连接真实行情供应商、实发通知、操作账户或交易。未推送、未合并、未部署、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-40 行情代理传输VM真实闭包回补

- 独立候选PR #1150的WB-40父提交为 `9752a5483a69fd86e1278a05ca7716a1dcec1244`（WB-39，仅本地），[唯一新增证据](workbuddy-p0-market-proxy-vm-closure-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- 当前HEAD修前 `market-proxy-transport` 8项0通过，八项均在业务断言完成前报 `wireBudget is not defined`。生产 `em.js` 已真实定义该函数及 `wireMarks`、`wireSequence`、`startWire`、`markWire`；测试VM只加载 `usesMarketProxy`、`nodeGetBytes`、`curlGet`，遗漏其词法闭包，因此不是生产接口缺失。
- 现只修改测试宿主，从生产原文截取状态与 `startWire`/`markWire` 块并补抽真实 `wireBudget`，再加载原三个入口。`em.js` Blob保持 `89253a422c89794202b07e6c0ac59fe7feffdaf7`，未使用恒等budget或空helper stub，未改八项测试、原断言、供应商限制、权限、锁、schema或跳过条件。
- 修后目标8/8，行情预算与资金恢复相邻合同77/77，`npm run check`、433个前端模块及语法/diff检查通过。真实本地回环物理传输仍8/10，剩余两个governor私有状态持久化用例与WB-18完整TAP相同，未计入上述绿色，0700/0600门未放宽。
- 未重跑完整npm test，不改写WB-18全量失败分母，不宣称外部供应商、Linux实机或发布兼容通过。目标与相邻测试使用合成传输，物理测试仅访问自建回环服务；未连接真实行情供应商、实发通知、操作账户或交易。未推送、未合并、未部署、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-39 助手配额持久化Windows同步与延迟提交

- 独立候选PR #1150的WB-39父提交为 `b6b31711f195107e83579315c7cfd396a64aec11`（WB-38，仅本地），[唯一新增证据](workbuddy-p0-assistant-quota-durability-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- 修前 `assistant-message-quota-persistence` 42项17通过、25失败。一次性诊断副本透出真实首因：Windows对只读 `r` 文件句柄执行 `fsync` 返回 `EPERM`，使初始保存及后续追加失败关闭；系统探针证明 `r+` 文件同步成功、目录同步仍不受支持。表面 `release is not a function` 是gate拒绝后的派生现象，不是生产接口漂移。
- 现只修改 `server.js`：Windows用可写文件句柄执行强制同步，非Windows保持原句柄；目录仍打开、实际尝试并关闭，只兼容win32的 `EACCES/EPERM/EINVAL/EISDIR`，`EIO` 等继续抛出。仅同步候选达到40/42后，另两项穿透为加载后的eager空归档提交；现保留 `loadPushGov()` 和内存采集起点，移除该次保存，首个有效转换仍走原唯一写入器、CAS、原子替换和读回。测试Blob不变，未改schema、权限、锁或断言，不宣称Windows目录项耐久同步。
- 修后目标42/42，相邻助手预留与归档查询22/22，`npm run check`、433个前端模块及语法/diff检查通过；五类故障注入、跨日、重启、释放、隐私和防重复发送反例均保留并实际执行。另一 `assistant-delivery-history` 文件仍5/25，通知与推送准入组合仍14/16，均未计入本批绿色。
- 未重跑完整npm test，不改写WB-18全量失败分母，不宣称Linux实机或发布兼容通过。未连接真实通知网关、实发通知、操作账户或交易；未改认证、权限、锁、行情规则、策略、发布入口或磁盘schema。未推送、未合并、未部署、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-38 资金批量回退VM扫描闭包回补

- 独立候选PR #1150的WB-38父提交为 `adc94cf8232a26fb7739796c956e44a471d3c455`（WB-37，仅本地），[唯一新增证据](workbuddy-p0-fund-batch-vm-scan-guard-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- 修前 `fund-batch-capture` 8项6通过、2失败。目标用例抽取 `server.js` 候选池资金回退片段，却未注入 `rebuildPool` 在5837行定义的 `scanIsCurrent` 词法闭包，在首个检查即抛ReferenceError；生产快照、集合、规则/模型、基础行情及lease有效性检查均真实存在。
- 现只在该VM上下文加入 `scanIsCurrent:()=>true`，表达本用例所需的扫描有效前提，不替代生产权限、供应商限制或私有存储授权。`server.js` Blob及归档runtime不变；成功和失败供应商、只处理缺失的600000、不纳入600001、消费者精确范围、调用次数及私有错误脱敏断言全部保留。
- 修后定向1/1、完整文件7/8，资金覆盖与候选证据15/15，`npm run check`、433个前端模块及语法/diff检查通过。剩余真实adapter经同输入直接归档探针确认 `研究目录须为0700`，当前Windows临时目录为0666；`fund-batch-archive` 仍0/6，0700/0600及后续未达断言未计通过。
- 未重跑完整npm test，不改写WB-18全量失败分母，不宣称Linux实机私有归档或发布兼容通过。未连接真实供应商、使用付费服务、实发通知或交易；未改认证、权限、锁、行情规则、策略、发布入口或磁盘schema。未推送、未合并、未部署、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-37 六图批量行情VM真实依赖回补

- 独立候选PR #1150的WB-37父提交为 `4413abfc3d2a0d18d3e7edd26d866abca992f039`（WB-36，仅本地），[唯一新增证据](workbuddy-p0-six-photo-vm-require-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- 修前定向0/1。`em.js` 真实从 `quote-observation-view` 解构并调用 `nonMarketQuote`，定义与导出均存在；失败是测试VM的 `require` 忽略模块ID，把该依赖也替换成只有 `photoQuoteFallback` 的对象，且后续真值保护不会恢复真实require。不是生产函数缺失或批量回退规则缺陷。
- 现只以 `em.js` 为锚点创建 `localRequire`，精确拦截 `./src/core/six-photo-backups` 并保留合成只读行和计数，其他模块全部真实解析。生产 `em.js`、报价观察视图和六图核心Blob均不变；两个原始源失败、空返回、成功原源及备份只读标志的原断言保留，未删除用例、放宽期望或新增跳过。
- 修后定向1/1，完整六图29项26通过、3失败：原27项24/3，WB-36新增两项仍2/2。相邻来源合同32/32、真实报价观察视图15/15，`npm run check`、433个前端模块及语法/diff检查通过。剩余三项仍为JS `EPERM` 和两个Python `WinError 1314`，均停在原生符号链接创建，后续链接拒绝断言未执行。
- 未重跑完整npm test，不改写WB-18全量失败分母，不宣称Linux实机或发布兼容通过。未连接真实供应商、安装SDK、使用付费服务、实发通知或交易；未改认证、权限、锁、行情规则、策略、发布入口或磁盘schema。未推送、未合并、未部署、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-36 六图发布与激活目录同步Windows兼容

- 独立候选PR #1150的WB-36父提交为 `363e6a57f3dffa34be1ef2b4fccaa1d687f4bbba`（WB-35，仅本地），[唯一新增证据](workbuddy-p0-six-photo-directory-sync-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- 修前 `six-photo-backups` 27项23通过、4失败。`publish` 和 `activate` 分别完成普通文件fsync与 `os.link`/`os.replace` 后，在Windows目录 `os.open` 以 `errno=13` 失败；另两项是既有JS符号链接 `EPERM` 和独立 `nonMarketQuote` 夹具缺口，本批未混修。
- 现两个入口只在 `win32` 的 `EACCES/EPERM/EINVAL/EISDIR` 目录打开或fsync错误下使用受限兼容；目录描述符强制关闭，Windows `EIO` 和非Windows错误原样抛出。`safe_path`、普通文件fsync、不可覆盖硬链接、原子替换及临时清理不变，不宣称Windows目录项耐久同步。
- 新增两平台×两阶段×五类错误故障矩阵和真实非链接发布/激活两项回归均通过，相邻六图、读取与目录合同32/32，`npm run check`、433个前端模块及语法/diff检查通过。合计29项25通过、4失败：原27项仍为23/4，两个Python项已越过目录首因但随后在 `link.symlink_to` 得到 `WinError 1314`，符号链接断言未执行；新增两项不与原项混作全绿。
- 未重跑完整npm test，不改写WB-18全量失败分母，不宣称Linux实机目录fsync或发布兼容通过。未连接真实供应商、安装SDK、使用付费服务、实发通知或交易；未改认证、权限、锁、行情规则、策略、发布入口或磁盘schema。未推送、未合并、未部署、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-35 Python研究证据目录同步Windows兼容

- 独立候选PR #1150的WB-35父提交为 `32acc711fceecfc89c001927f2e0d35822bf78b9`（WB-34，仅本地），[唯一新增证据](workbuddy-p0-python-directory-sync-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- 修前 `optional-research-sources` 12项11通过、1失败。真实探针证明可写普通文件fsync、不可覆盖硬链接及字节读回均成功，只有Windows目录 `os.open` 以 `PermissionError errno=13` 失败；不能用跳过测试或吞掉所有I/O错误处理。
- 现新增 `sync_directory`，只在 `win32` 的 `EACCES/EPERM/EINVAL/EISDIR` 目录打开或fsync错误下返回不可用；已打开描述符始终关闭，Windows `EIO` 和非Windows错误原样抛出。普通文件flush/fsync、`os.link` 不可覆盖、FileExistsError、原字节保护及临时文件清理均保持原顺序，不宣称Windows目录项耐久同步已实现。
- 修后完整13/13，含两平台、两阶段、五类错误的20组故障矩阵及正常成功/关闭路径；真实二次发布仍拒绝且不改原字节、不留临时文件。相邻读取与来源合同43/43、目录及注册11/11，`npm run check`、433个前端模块、Python/JS语法和diff检查通过。数据源就绪审计仍23/24，唯一剩余为创建原生符号链接 `EPERM`，未计通过。
- 未重跑完整npm test，不改写WB-18全量失败分母，不宣称Linux实机目录fsync或发布兼容通过。未连接真实供应商、安装SDK、实发通知或交易；未改认证、权限、锁、行情规则、策略、发布入口或磁盘schema。未推送、未合并、未部署、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-34 离线依赖包夹具Windows字节固定

- 独立候选PR #1150的WB-34父提交为 `bedd33a398493115b36fab7bc2f0cae33711c059`（WB-33，仅本地），[唯一新增证据](workbuddy-p0-offline-kit-fixture-bytes-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- 修前原始Node包装0/1，内部Python八项为1 failure＋3 errors，首见 `git-source-contract-mismatch`。临时仓库探针证明Windows文本写入产生 `CRLF`，而临时仓库继承 `core.autocrlf=true` 后提交为 `LF`；生产验证器逐字节拒绝该差异属于正确失败关闭，不能靠忽略换行或放宽Git合同修复。
- 现只把 `test_offline_dependency_kit.py` 的合法夹具生成及恢复改为共享 `SOURCE_CONTRACT` 二进制常量；生产 `verify-offline-dependencies.py` Blob保持 `260bcf5781e402262623dc71484b7360e70cc387`，Git提交/工作树比较、外部manifest pin及符号链接安全门均不变，未删除断言、修改期望或新增跳过。
- 修后七个非符号链接用例7/7；原始Node入口仍0/1，内部八项为7项OK、1项ERROR。唯一剩余为创建文件符号链接时的 `WinError 1314`，发生在反例建立阶段，后续 `symlink-in-kit` 断言尚未执行，未计通过。`npm run check`、433个前端模块、Python语法和diff检查通过。
- 未重跑完整npm test，不改写WB-18全量失败分母，不宣称完整离线依赖包、Linux或发布兼容通过，也未安装依赖或授予生产/金融数据权限。未改生产服务器、认证、权限、锁、行情供应商、策略、交易、发布或磁盘schema；未推送、未合并、未部署、未实发、未交易、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-33 命令选股显式冲突归集修复

- 独立候选PR #1150的WB-33父提交为 `319c804352d0c0b1da9122fa8a5275da046b0a06`（WB-32，仅本地），[唯一新增证据](workbuddy-p0-selection-conflict-admission-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- 修前命令选股30项28通过、2失败。纯函数探针证明基础夹具的交易日、报价时点和来源合法，同代码同时点异价已返回 `evidence-conflict`；显式 `sourceConflict`、`evidenceStatus=conflict` 却被共享 `eligiblePick` 前置过滤，使冲突归集不可达、覆盖计数归零并误报 `data-missing`，不是夹具漂移或异价检测失效。
- 现只在只读命令选股归集中集中识别五种显式冲突标记；普通记录路径不变，显式冲突记录仅在副本上中性化这五个标记后重新执行完整资格检查，原记录不改写。撤回、quoteConflict、身份错配、伪造数据、未来报价、停牌及风险阻断均不能借冲突绕过，新增九组负面反例和 `null/undefined` 兼容断言；共享浏览器/后端规则Blob不变。
- 修后31/31，共享规则与浏览器平价10/10。三个直接消费者53项为50通过、3失败，另一重叠组合16项为14通过、2失败，剩余均为研究目录 `0700` 前置边界；重叠范围不相加、未计通过。因修改预缓存模块，既有生成器仅把CACHE_NAME由 `aaae21b1fac5` 续签为 `a518df19f847`，离线安装1/1、缓存合同5/5，`npm run check`、433个前端模块及语法/diff检查通过。
- 未重跑完整npm test或完整产品合同，不改写WB-18全量失败分母，不宣称真实浏览器离线、Linux或发布兼容通过。未改认证、权限、锁、行情供应商、策略、交易、发布或磁盘schema；未推送、未合并、未部署、未实发、未交易、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-32 旧审计与现行调度/目录同步合同对齐

- 独立候选PR #1150的WB-32父提交为 `508c0c02a0530392ee38f49c756330ff3e7821f6`（WB-31，仅本地），[唯一新增证据](workbuddy-p0-legacy-audit-contract-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- 旧审计仍寻找三参数 `tracedInterval` 和提交路径直接 `io.fsyncSync(dirFd)`，生产则已使用四参数可注入 `schedule` 与 `syncDirectory(io, dirFd)`；修前13项10通过、3失败。当前代码审计误报、timer锚点不存在及shared snapshot `pos=-1` 均属审计合同漂移，不写成生产调度或原子写缺陷已由本批修复。
- 现只修改 `_test_logic_audit.js` 和其变异测试。定时器反例保留注入调度器、只移除观察包装器；持久化审计同时要求提交路径调用辅助函数、辅助函数内部仍执行真实 `fsync`、仅兼容win32的EPERM/EINVAL/EISDIR且其他错误继续抛出，并保持全部耐久步骤顺序。新增辅助函数内部 `fsync` 绕过反例；生产 `server.js` Blob保持 `54fc6f2252e8cd02c29e36c611ce3de81e76963a`，`settings-paths.js` 保持 `55936c02f132122cbd6acaed7adcbcf111b132e4`。
- 修后独立13/13、原审计CLI 104通过/0失败；六个直接及相邻文件合计57项为56通过、0失败、0取消、1个Linux `/dev/full` 条件跳过，其中WB-20三个真实消费者29通过/1条件跳过、调度活跃度13/13、Windows目录同步1/1。两文件语法、`npm run check`、433个前端模块和diff检查通过。
- 未重跑完整npm test，不改写WB-18全量失败分母，不将局部结果写成完整调度/持久化、Linux或发布兼容通过。未改认证、权限、锁、行情供应商、策略、交易、发布或磁盘schema；未推送、未合并、未部署、未实发、未交易、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-31 离线eager依赖图补齐

- 独立候选PR #1150的WB-31父提交为 `5db83802b3b343a955c7c95d8a1bbfed7c2bd632`（WB-30，仅本地），[唯一新增证据](workbuddy-p0-offline-eager-graph-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- 原PRECACHE有116个公开条目，但app.js真实静态相对import闭包有92个模块，其中九项已存在于public/nova却未进入安装缓存；离线单项修前0/1，首先在 `/nova/pool-receipt.mjs` 失败关闭，完整探针继续找齐其余八项而非只修首个报错。
- 现只补入 `pool-receipt`、`market-batch-timing`、`exchange-turnover`、`reference-index-read`、`fourteen-receipt`、`muse-wiring-batch10`、`muse-wiring-batch12`、`muse-wiring-sensitive` 和 `takeover-04`，清单增至125项；APP_VER、运行时模块和测试断言不变，既有生成器续签CACHE_NAME为 `aaae21b1fac5`。
- 修后完整依赖图 `missing=[]`，离线单项1/1，缓存与版本平价8/8，独立 `--check` 通过且不写文件；`npm run check`、433个前端模块语法和diff检查通过。完整产品合同为1/2，另一项仍在业务请求前因studio fixture fatal-runtime退出，未计本批通过。
- 未执行Chromium九视口、真机或真实浏览器离线安装，未重跑完整npm test，不改写WB-18全量失败分母，不宣称Linux、产品入口HTTP或发布兼容通过。未改认证、权限、锁、行情供应商、策略、交易、发布或磁盘schema；未推送、未合并、未部署、未实发、未交易、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-30 Service Worker内容哈希续签

- 独立候选PR #1150的WB-30父提交为 `2f471335ebca0a196e79811e0dce322316b6e6ba`（WB-29，仅本地），[唯一新增证据](workbuddy-p0-sw-cache-hash-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- 当前 `public/sw.js` 嵌入 `47e36c6d505c`，既有算法对当前worker和预缓存资产计算为 `220d2191c27b`，修前5项3通过，源检查与CLI --check均真实拒绝。
- 现按源码指定运行既有生成器，只续签CACHE_NAME一行；APP_VER=20261217ao、预缓存清单、所有资产及生成器Blob不变，未修改校验或测试期望。
- 缓存与版本平价修后8/8、0取消、0跳过，独立 `--check` 通过且不写文件；`npm run check`、433个前端模块语法和diff检查通过。未执行Chromium九视口、真机或离线安装，未重跑完整npm test，不改写WB-18全量失败分母，不宣称Linux或发布兼容通过。
- 未改认证、权限、锁、行情供应商、策略、交易、发布或磁盘schema；未推送、未合并、未部署、未实发、未交易、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-29 策略规则加载竞态Windows路径回补

- 独立候选PR #1150的WB-29父提交为 `ddb184e1f5e7e9ae9c145730857a5cb1e7780204`（WB-28，仅本地），[唯一新增证据](workbuddy-p0-policy-loader-windows-path-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- 真实加载器在指纹与require之间文件变化时本已返回重启型版本变更，VM夹具却只识别斜杠，Windows下源选择和模块注入先后失效，表面报成 `RULE_MODULE_MISSING`；修前13项12通过。
- 三组探针分别保留原写法5次读取、只修existsSync仍2次读取后失败、全部路径匹配可移植后4次读取并得到 `RULE_VERSION_CHANGED_RESTART_REQUIRED`。现只改测试宿主，生产加载器Blob不变。
- 修后13/13、0取消、0跳过，`npm run check`、433个前端模块语法和diff检查通过。未重跑完整npm test，不改写WB-18全量失败分母，未实发通知或执行手机/网关验收，不宣称Linux或发布兼容通过。
- 未改规则目录、认证、权限、锁、行情供应商、策略、交易、发布或磁盘schema；未推送、未合并、未部署、未实发、未交易、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-28 历史会话镜像与总注册表回补

- 独立候选PR #1150的WB-28父提交为 `2d55141a0cbffe43807498383d27311969e57164`（WB-27，仅本地），[唯一新增证据](workbuddy-p0-historical-session-mirror-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- 浏览器 `historical-session` 缺少后端交易所边界别名、参考价、整数分/冲突及 `limitKnownAt` 开盘可知门，WB-25新增四组依赖镜像也未列入总注册表；修前28项25通过，三项失败分层保留。
- 现浏览器与后端历史会话Blob均为 `bbeafc6c…`，opposite-side也消费归一别名；注册表补入 `model-evidence-clock`、`research-context-evidence`、`observed-market-timing`、`a-share-calendar`，后端与四组既有实现未改。
- 新增真实浏览器模块有效边界、缺时点、冲突、非法分值及收盘时钟反例，修后33/33、0取消、0跳过；`npm run check`、433个前端模块语法和diff检查通过。未执行Chromium九视口或真机，未重跑完整npm test，不改写WB-18全量失败分母，不宣称Linux或发布兼容通过。
- 未改后端策略、认证、权限、锁、行情供应商、交易、发布或磁盘schema；未推送、未合并、未部署、未实发、未交易、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-27 日历标签显式成熟时钟回补

- 独立候选PR #1150的WB-27父提交为 `defc241d6302407ca33da64b2470636f84275ffa`（WB-26，仅本地），[唯一新增证据](workbuddy-p0-calendar-explicit-clock-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- 日历用例给 `usableBars` 传入2027-01-05的 `now`，却在 `validNext` 漏传并落回真实2026-12-24；探针证明默认窗口为pending、显式窗口为matured，生产最终时点门没有误判，联合修前35项34通过。
- 现只在有效标签和无效日历两处补齐同一显式 `now`，并新增目标日15:09:59仍拒绝的反例；生产 `learning-outcome-integrity.js` Blob不变，未改系统时间或放宽成熟规则。
- 修后35/35、0取消、0跳过，`npm run check`、433个前端模块语法和diff检查通过。未重跑完整npm test，不改写WB-18全量失败分母，不宣称Linux或发布兼容通过。
- 未改认证、权限、锁、行情供应商、策略、交易、发布或磁盘schema；未推送、未合并、未部署、未实发、未交易、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-26 旧版控制器双版本精确迁移

- 独立候选PR #1150的WB-26父提交为 `12c1100a8c8ef9b5c3f5262b117dea6e27f39159`（WB-25，仅本地），[唯一新增证据](workbuddy-p0-legacy-controller-migration-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- 当前 `public/assets/app.js` 已是 `d2929d30…` 集合竞价分母与披露修正版，旧迁移器只接受修正前 `f7a0d9ce…`，导致锁会话测试在真实迁移入口抛 `Unknown legacy controller`；修前两文件联合9项8通过。
- 现旧版与修正版分别精确绑定 `4fd5d0ad…`、`2a08917a…` 受保护输出。新输出仅反向移除两处批准修正后逐字节等于旧输出；双输出幂等、两版追加换行及截断拒绝均保留，页面和 `legacy-source-editor.js` Blob不变，未接受任意哈希。
- 修后9/9、0取消、0跳过，`npm run check`、433个前端模块语法和diff检查通过。多源故障切换另穿透为Windows目录0700不可满足边界，未改权限门、未计通过。未重跑完整npm test，不改写WB-18全量失败分母，不将Node VM结果写成九视口、真机、Linux或发布兼容通过。
- 未改认证、权限、锁、行情供应商、策略、交易、发布或磁盘schema；未推送、未合并、未部署、未实发、未交易、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-25 浏览器行情质量镜像与证据时钟平价

- 独立候选PR #1150的WB-25父提交为 `6232ea8aecaafab0f235c2ee4db64e98b38a5ed0`（WB-24，仅本地），[唯一新增证据](workbuddy-p0-browser-feed-mirror-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- 修前纯函数平价6项仅4通过：V6_WEB旧 `feed-quality` 缺少后端 `visiblePrefixResearchEligible`，并未同步精确成交量、`barEvidenceAsOf` 和重复身份撤销逻辑。没有忽略字段或修改expected。
- 现逐字节镜像行情质量及 `model-evidence-clock`、`research-context-evidence`、`observed-market-timing`、`a-share-calendar` 最小依赖闭包，五份后端源Blob不变；源相等断言覆盖五组镜像，并新增浏览器端可见前缀正例及不新鲜撤销反例。
- 浏览器七项与后端日期五项联合12/12、0取消、0跳过。未执行Chromium九视口或真机，未重跑完整npm test，不改写WB-18全量失败分母，不将Node原生模块结果写成Linux或发布兼容通过。
- 未改后端策略、认证、权限、锁、行情供应商、交易、发布或磁盘schema；未推送、未合并、未部署、未实发、未交易、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-24 Windows npm与融合清单可移植基线

- 独立候选PR #1150的WB-24父提交为 `39e92c83dcdbdce94cfe81bba9b846f0e5c3374f`（WB-23，仅本地），[唯一新增证据](workbuddy-p0-windows-npm-artifact-path-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- 三个真实npm消费者修前均受Windows启动边界阻断：`npm` 为ENOENT，简单改 `npm.cmd` 为EINVAL。现共享helper优先使用 `npm_execpath`，否则由当前Node执行随附 `npm-cli.js`，不启用shell；数据源双cwd、根check和融合验证均仍走真实npm入口。
- 穿透启动后未掩盖后续失败：根check实测39.338秒成功，30秒上限改为有界120秒；融合actual路径统一 `as_posix()`，并按自绑定门要求只续签 `verify.py` 的真实4758字节及SHA256，未改基线、其他证据或完整集合断言。
- 三文件修前24/28，最终27/28、0取消、0跳过。三个npm入口、根check、融合哈希/大小/集合及逃逸反例均通过；唯一剩余是原生 `fs.symlinkSync EPERM`，未删除、跳过或放宽，仍需适用环境。
- 未重跑完整npm test，不改写WB-18全量失败分母，不将局部结果写成Linux或发布兼容通过。未改生产服务器、认证、权限、锁、行情、策略、发布或磁盘schema；未推送、未合并、未部署、未实发、未交易、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-23 台账验证器Python UTF-8宿主契约

- 独立候选PR #1150的WB-23父提交为 `0f4d2f5af9fd621603751058ebb8ec51d112887f`（WB-22，仅本地），[唯一新增证据](workbuddy-p0-ledger-python-utf8-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- 修前12项仅2通过、10失败。首因是Windows中文locale下Python stdin/stdout/stderr均为GBK，而测试按UTF-8写补丁、读JSON；canonical目录键和变异sheet键分别是同一双向编码首因的出站、入站表现。只读探针已确认工作簿sheet名及60/78目录完整，未将两者虚构为业务台账内容缺失。
- 现只在解释器发现、内存变异、验证器调用及Git版本绑定四处加入 `-X utf8` 并保留隔离参数，修后12/12、0取消、0跳过，原结构、变异、安全和版本绑定断言均未删除或放宽。生产验证器Blob保持 `84e32ac6300ec6b0a05057dac3390cc0e3663837`，工作簿Blob保持 `7da3911afa8eea0ff4ce32744c9532e97eda6761`。
- 未重跑完整npm test，不改写WB-18全量失败分母，不将定向结果写成Linux或发布兼容通过。228项/50模块工作簿不是1229项总台账；未改认证、权限、锁、行情、策略、发布或磁盘schema，未推送、未合并、未部署、未实发、未交易、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-22 宏观模块68缺档空值保护

- 独立候选PR #1150的WB-22父提交为 `122427bb1224814359b745483f83e961b55e22d2`（WB-21，仅本地），[唯一新增证据](workbuddy-p0-macro-missing-module-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- `renderDeepResearch` 的模块68数据本就可缺失，生产却直接读取 `data.macroStudy`，WB-18完整TAP和当前定向均触发既有可选链接线断言。现只改为 `data?.macroStudy`，缺档交给原未知展示，正常数据和宏观时序政策不变；没有修改测试来接受直接解引用。
- 修前12项11通过、1失败，修后12/12；宏观、关系、UX及运行验收五文件58/58、0跳过，`npm run check` 通过并覆盖433个前端模块。未执行九视口浏览器或真机，未重跑完整npm test，不改写WB-18全量失败分母，不将局部结果写成Linux或发布兼容通过。
- 未改认证、权限、锁、行情、策略、发布或磁盘schema；未推送、未合并、未部署、未实发、未交易、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-21 TAP保留证据主机路径回补

- 独立候选PR #1150的WB-21父提交为 `11d021c4758495cd58cb0e217a68b8530d2550b7`（WB-20，仅本地），[唯一新增证据](workbuddy-p0-tap-host-path-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- WB-18已单列的 `tap-completeness` 缺口在WB-20基线复现为15项14通过、1失败：MSYS回报 `/tmp/...`，Windows Node误读为 `C:\tmp\...`，在诊断断言前ENOENT。现只在win32测试宿主以现有 `cygpath -w` 转换保留路径并验证实际可读；非Windows路径不变，运行器和TAP校验器未改。
- 修后15/15通过、0取消、0跳过。首次超时、runner/writer、失败位置、shim清理、重试成功以及首次TAP SHA不被覆盖的原断言全部保留。未重跑完整npm test，不改写WB-18全量失败分母，不将定向结果写成Linux或发布兼容通过。
- 未改生产、认证、权限、锁、行情、策略、发布或磁盘schema；未推送、未合并、未部署、未实发、未交易、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-20 共享调度测试夹具签名回补

- 独立候选PR #1150的WB-20父提交为 `f348cc7bc8a2ce24fd80956735afc3672009079e`（WB-19，仅本地），[唯一新增证据](workbuddy-p0-traced-scheduler-fixture-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- WB-01原审计已登记共享helper与生产签名漂移：生产 `tracedInterval(name,fn,ms,schedule=setInterval)` 使用注入适配器，helper仍只识别旧三参数 `setInterval` 声明。修前三个真实消费者30项为10通过、19失败、1条件跳过；现只接受旧三参数配 `setInterval`、当前四参数配注入 `schedule` 两种完整精确声明，原trace注册和全部业务断言不变。
- 修后三个真实消费者29通过、0失败、0取消、1个Linux `/dev/full` 条件跳过；相邻调度活跃度13/13通过。生产 `server.js` Git Blob前后均为 `54fc6f2252e8cd02c29e36c611ce3de81e76963a`。第一版精确正则的右括号转义错误及修正均写入证据，没有将模块加载失败计为业务验证。
- 未在本批后重跑完整npm test，不改写WB-18全量失败分母。未改生产调度、通知、认证、权限、锁、行情、策略、发布或磁盘schema；未推送、未合并、未部署、未实发、未交易、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-19 状态卡抽取夹具依赖回补

- 独立候选PR #1150的WB-19父提交为 `256edddaf60150753d8d4f7167ccd624c5428efd`（WB-18，仅本地），[唯一新增证据](workbuddy-p0-state-card-fixture-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- WB-01原审计和WB-18完整TAP均指向 `1149-state-card-lines` 抽取的 `stateObservationLines` 缺 `TianShuAPI.closeReceipt`，新基线定向修前0/2。现以显式形参注入无收盘档案边界，新增原state调用一次、空雷达保留及不生成 `reviewDashboard.*` 的反例；只改测试，生产页面Git Blob保持 `5477c7a7aa353654a9c33c944d986e36bd5a5454`。
- 修后定向3/3、原登记与状态卡五文件56/56，均0失败、0取消、0跳过。六个直接页面文件44项为30通过、13失败、1个Linux专用跳过；13项为10个既有studio启动终止、1个离线依赖缺失、2个Windows符号链接EPERM，未计通过。
- 未在夹具修复后重跑完整npm test，不改写WB-18全量失败分母。未改生产、认证、权限、行情、策略、发布或磁盘schema；未推送、未合并、未部署、未实发、未交易、未新增费用。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-18 完整回归 Windows 参数边界

- 独立候选PR #1150的WB-18父提交为 `227fb28c72fc5bca05cabc023afaa31af94ea360`（WB-17，仅本地），[唯一新增证据](workbuddy-p0-full-regression-glob-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- 原运行器由shell展开1,829个目标文件（1,740 JS、89 MJS），命令行74,997字符超过Windows上限，修前退出126且未执行测试。现两条reporter路径均把两组加引号的glob交给Node 22.6+展开；编译器预检、Python shim、超时、tee、退出码及TAP完整性校验不变。
- 新增永久回归修前0/1、修后定向2/2，临时完整套件实际写回JS和MJS两个成功标记；语法、diff和 `npm run check` 通过。没有修改业务生产代码、测试选择范围或 `verify-tap-completeness.js`。
- 完整Windows Node 22.23.4回归实际结束：唯一结束计划和顶层结果17,782，Node汇总 tests=17,794、14,069通过、3,653失败、31取消、41跳过，runner=1、writer=0，耗时1,620,618.0656ms。完整性校验因失败摘要拒绝通过；原始TAP SHA256 `ccca2e1262c11c84f6f5dda3baad85270d8a65bf62066ddcf3abf38b62670899` 及本地保留位置见证据。
- 3,684个not ok仅按公开错误文本分类：2,412个具有显式类别，其余1,272个不得未经复核写成环境问题。下一项无外部依赖基线为 `1149-state-card-lines` 两项缺 `TianShuAPI` 的既有夹具缺口；TAP临时MSYS路径ENOENT另列，均不借本批提前宣称修复。
- 远端PR实读仍为open draft、未合并、head `1990a9e2d89bd7b3b4d12d68e815a28dd36b3014`（WB-15）；WB-16～WB-18未推送、无对应远端checks。未合并、未部署、未实发、未交易、未新增费用；949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断及1229分母不变。

## 2026-12-24 · WorkBuddy WB-17 持久研究缓存目录同步与同字节恢复

- 独立候选PR #1150的WB-17父提交为 `0d5ffede5163d41b74d2fc5c5837f77f4a310326`（WB-16，本批开始时仅本地），[唯一新增证据](workbuddy-p0-persistent-cache-durability-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- `persistent-research-cache` 首次 `link` 后仍直接目录 `fsync`，同字节重放及目录故障后的恢复又以只读文件句柄同步，Windows均在已见缓存字节后返回 `CACHE_PUBLICATION_UNCONFIRMED`。目录同步现复用共享边界；非Windows保持只读，Windows只以 `O_RDWR` 同步已核验inode，不写字节、不替换、不重命名。
- 新增回归证明同字节重放hash不变、文件和目录各同步一次、零写入、零 `link/rename`，字节及inode不变。文件 `EPERM` 由独立计数器证明实际注入一次，只断言公开 `CACHE_PUBLICATION_UNCONFIRMED`；初版要求公共异常包含内部探针标记的测试写法已修正，生产脱敏未改。
- 主脚本18项断言通过；工作器11项8通过、3项既有 `flock` 前置阻断，`cache66` 11项9通过、2项同样阻断；账本回执4/4、重复读取单跑1/1。WB-10至WB-16十四文件加无锁账本消费者联合151/151，0失败、0取消、0跳过，但不是完整Windows/Linux全量。
- 其他直接消费者仍有Windows文件/目录符号链接权限、系统 `flock`、锁持窗子进程取消及完整HTTP末尾同回执重放空 `saved` 等限制，均未计通过。已有缓存内容变化继续使用 `withAccountLock`，没有mock锁、删除断言或把前置失败写成业务算法结论。
- 缓存schema、哈希、origin白名单、27至500行及400KB边界、首次文件写入和同步、发布协议、授权复核、原档/较新回执保护均不变。WB-16/WB-17不得写成已推送或已有远端检查；准确SHA仍须Linux Node 22完整适用回归与发布兼容核验。
- 949已签收、43候选、123待集成、64待开发、8盘中待验、42外部阻断及1229分母不变。未合并、未部署、未实发、未交易、未新增费用；下一步继续无外部阻断的基线/P0缺口，不提前扩展策略因子。

## 2026-12-24 · WorkBuddy WB-16 统一研究运行包与持续研究持久化

- 独立候选PR #1150的WB-16父提交为 `1990a9e2d89bd7b3b4d12d68e815a28dd36b3014`，[唯一新增证据](workbuddy-p0-integrated-run-durability-20261224.json)仍属第①阶段基线与P0修复，不签收原编号，也不关闭第①阶段。
- `integrated-run-bundle` 修前54项27通过、27失败，其中25项堵在归档文件只读句柄 `fsync EPERM`。现五个文件都在独占可写 `wx`/0600句柄上写入并同步；文件EPERM仍失败关闭，只有重命名后的根目录同步复用 `syncDirectory`。
- 真实消费者 `continuous-research-ops` 的运行包已可生成，但状态文件父目录仍直接 `fsync`，首跑返回 `updated:false`。该目录步骤也已复用同一边界；文件同步、输入身份、程序指纹、重放、旧档案复用和状态篡改拒绝不变。
- 最终运行包三文件57/57、持续研究13/13、WB-10至本批十四文件147/147，均0失败、0跳过。新增故障注入证明文件EPERM和目录EIO均不会吞错。Windows目录junction继续实际执行路径拒绝；文件符号链接权限不可用的子断言明确未覆盖。源码变化反例不再依赖 `/proc`，本机已实际验证重启门。
- WB-15准确SHA远端检查已实读为11成功、11条件跳过、0失败；draft scoped verify和条件跳过不得冒充完整Linux Node 22/L4 acceptance。云CAS的 `0700`、DTL agent前置配置/证据/锁、收盘卡片 `0600` 和系统 `flock` 仍保留到相应前置阶段。
- 949已签收、43候选、123待集成、64待开发、8盘中待验、42外部阻断及1229分母不变。未合并、未部署、未实发、未交易、未新增费用；下一步继续无外部阻断的基线/P0缺口，不提前扩展策略因子。

## 2026-12-24 · WorkBuddy WB-15 第①阶段历史回补预算目录同步

- 独立候选PR #1150的WB-15父提交为 `5cdca48ad22afd9ae95df9ccb2e13ca3342edd14`，[唯一新增证据](workbuddy-p0-history-budget-sync-20261224.json)对应最新八阶段顺序的①基线与P0修复。不得把本批写成#1149正式分支或Issue #168签收。
- `history-backfill-budget` 的真实保存路径仍直接对目录 `fsync`；修前16项2通过、14失败，全部堵在 `历史预算无法持久化：EPERM`。现复用 `settings-paths.js syncDirectory`，只处理Windows不支持的目录同步，文件fsync、固定路径、每日6000/单批60、任务身份、其他I/O失败关闭、磁盘schema及“先持久化后供应商调用”不变。
- 生产修复后曾余2项Windows文件符号链接EPERM；最终定向16/16、WB-10/WB-14及本批八文件74/74、WB-13二十文件173/173，均0失败、0跳过。支持链接的环境保留原断言；Windows未覆盖的链接子断言不计通过，第二项另以真实临时路径目录冲突验证两次持久化失败均不进入供应商。
- 根因复核已纠正旧分类：`complete-development` 和注册覆盖的首因为研究目录 `0700`，studio fatal首因为系统 `util-linux flock`；相邻归档51项中50项也明确停在 `0700`。收盘卡片一次性同步探针后仍被自身 `0600` 回读门拒绝，探索补丁已撤回。这些均留第③阶段，不删除安全门，不冒充相邻业务已验证。
- WB-14远端11项成功、11项条件跳过、0失败；workflow实读确认draft `verify` 执行的是scoped preflight，只有L4 acceptance且未复用证据时才运行完整 `npm run check && npm test` 等步骤。本批准确SHA仍须Linux Node 22完整适用回归与发布兼容核验，条件跳过不计通过。
- 本批不关闭第①阶段，不签收任何原编号，949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断不变。继续下一项无外部阻断且不依赖 `0700/flock` 的基线/P0缺口，不提前扩展A08或公开因子；未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-14 第①阶段观察日志目录同步回补

- 独立候选PR #1150的WB-14父提交为 `619810e6eccad5f617ffb848a11776b0a4fb045b`，[唯一新增证据](workbuddy-p0-watch-journal-sync-20261224.json)对应最新八阶段顺序的①基线与P0修复。不得把本批写成#1149正式分支或Issue #168签收。
- WB-10遗留的 `research-watch-journal` 直接目录 `fsync` 已在当前Windows实复现：同组14项9通过、5失败。现复用 `settings-paths.js syncDirectory`，只处理Windows不支持的目录同步，文件fsync、锁、摘要CAS、其他I/O故障、磁盘schema及 `canTrade/canNotify=false` 不变。
- 修后观察日志及八段流程14/14、WB-10自包含44/44、既有二十文件联合173/173，均0失败、0跳过。Windows无文件符号链接权限的子断言明确留给适用环境，目录junction拒绝已执行；POSIX 0600模式位不冒充Windows ACL验证，准确SHA仍须Linux Node 22完整适用回归与发布兼容核验。
- 本批不关闭第①阶段，不签收任何原编号，949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断不变。继续回补下一项无外部阻断的基线/P0缺口，不提前扩展A08或公开因子；未合并、未部署、未实发、未交易、未新增费用。

## 2026-12-24 · WorkBuddy WB-13 公开因子真实消费者与执行隔离

- 独立候选PR #1150的WB-13父提交为 `4e4fd0df33142cdb2be4a1ef2376f1e3e70a4939`，[唯一新增证据](workbuddy-public-factor-consumer-20261224.json)记录四个公开因子的真实历史消费者。不得把本批写成#1149正式分支或Issue #168签收。
- 复用 `featureObservation` 的 CORD20、VSUMD20、WVMA20、Amihud 原公式和全部PIT门，只读 `stock.factorHistory`、共享 `decisionAt` 下已知的显式研究日历；原 `stock.bars` 继续服务评分、未复权执行价、回测和paper账本，候选因子不进入规则、资格、排序、训练、通知、正式权重或自动晋级。
- 最终定向44/44、20文件联合173/173、研究回复权限46/46，均0失败、0跳过。新增因子输入合法改变数据集指纹及派生信号ID；测试先复用原审计核哈希与订单引用，再归一化身份并深比较完整paper、backtest、reconciliation和strategies，未删除产品指纹或掩盖执行差异。
- 扩展31项组合实测26通过、5失败，失败为既有studio启动、3项模型训练依赖和Windows `flock`；另一模型文件6项中3通过、3项训练依赖失败。未安装依赖或删除断言，Windows及Linux完整门禁不得写成通过，仍须按本批准确SHA核验。
- 只读独立终审复跑44/44及173/173，无P0/P1阻断，可形成隔离候选；明确保留P2：当前workbench对照为91个signals、0个orders，完整空订单深比较不等于非空订单/成交路径已覆盖，须在第④阶段增加非零成交隔离对照。
- 本批只有隔离合成夹具，不证明IC/IR、分层、样本外、walk-forward、成本、容量或正式策略有效性。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断不变；未合并、未部署、未实发、未交易、未新增费用。按最新指令，执行顺序固定为①基线与P0（含WB10）→②行情及证据底座→③调度、容错、持久化与权限稳定→④回测、模拟交易、风控及评价基准→⑤攻防策略与因子扩展→⑥自主学习及净化→⑦全系统统一融合、减负及接口冻结→⑧完整回归验收和MUSE（凤凰）交接。当前策略因子成果保留为隔离候选，先回补前置依赖，A08及Qlib、RQAlpha、VeighNa证据不得用于跳过前置阶段。

## 2026-12-24 · WorkBuddy WB-12 序列研究真实消费者与统一时钟

- 独立候选PR #1150的WB-12父提交为 `5d455b12a5fded94dae365363662fe4468056bce`，[唯一新增证据](workbuddy-close-sequence-consumer-20261224.json)记录序列描述接入与独立终审。不得把本批写成#1149正式分支或Issue #168签收。
- 原历史投影固定15:00与序列模块15:10完成门使合法序列不可达。现未提供 `history.decisionAt` 时旧合同不变；显式时只接受末柱当日15:00至23:59:59.999（北京时间）且不在未来，扫描、评分、RPS、OHLC和序列共用实际 `evidenceAsOf`。
- `closeSequenceResearch` 只经白名单投影当期描述字段；`responseReplay`、`positiveRun3`和其他后验结果不进入当期解释、训练或权限。连续收涨明确是close-to-close，不冒充完整阳线。
- 最终定向37/37、19文件联合153/153，均0失败、0跳过。独立终审用旧版内存对照及原始攻击探针确认无P0/P1阻断；后补上游诊断reason和边界断言后重跑通过。Windows既有studio、时间夹具、目录fsync限制及Linux Node 22完整门禁仍待准确SHA核验。
- 本批不证明IC/IR、样本外、成本、容量或因子有效性，不启用正式策略。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断不变；未合并、未部署、未实发、未交易、未新增费用。下一批继续publicFactorResearch、A08及固定开源源码证据。

## 2026-12-24 · WorkBuddy WB-11 策略证据真实消费者与P0时钟门

- 独立候选PR #1150的WB-11父提交为 `302ad9adc72baf33ac39e5350f1c3b496947a037`，[唯一新增证据](workbuddy-strategy-evidence-visibility-20261224.json)记录第4段首批真实消费者接线和独立反例终审。不得把本批写成#1149正式分支或Issue #168签收。
- early、板块、RPS与OHLC波动复用原模块进入 `historicalExplanations → complete-workbench`；early/sector只作附加证据，不再创造原观察资格或改变观察顺序。真实workbench对照的backtest、paper、reconciliation和strategies保持相同。
- `barEvidenceAsOf` 在原评分前拒绝迟到、修订未覆盖、非最终K线；RPS统一 `closedResearchBarClock + dailyModelClock`，逐柱拒绝混合复权和公司行为。只有唯一末柱迟到且其他质量及feed新鲜度全合法时才保留前一可见日前缀，且不恢复原评分或观察资格。
- 19个策略、行情身份和真实消费者测试文件实测150/150、0跳过。独立终审原始未来修订999、quoteAt、final:false、stale feed及扩展探针均通过；更大116项Windows组合在最终修复前111通过、5失败，环境/夹具缺口继续保留，Linux Node 22完整门禁仍待新准确SHA。
- 本批不证明IC/IR、样本外、成本、容量或因子有效性，不启用正式策略。949已签收、43候选、123待集成、64待开发、8盘中、42外部阻断不变；未合并、未部署、未实发、未交易、未新增费用。下一批继续closeSequence、publicFactorResearch、A08及固定开源源码证据。

## 2026-12-24 · WorkBuddy WB-10 Windows目录同步与下一批策略证据

- 独立候选 PR #1150 的 WB-10 父提交为 `14b5f1b6b060f1f8445f94c3382cc4ea62c5b1ac`，[唯一新增证据](workbuddy-windows-directory-sync-20261224.json)记录统一目录同步边界。不得把本批写入 #1149 正式分支或 Issue #168 签收。
- `market-snapshot-commit.js` 与板块不可变归档不再绕过 `settings-paths.js` 直接对目录 `fsync`；Windows 不支持的目录同步单独处理，文件同步、读回、回滚、其他 I/O 故障及 pending marker 恢复不确定门保持严格。
- 云快照发布 15/15、恢复 5/5、Windows 同步边界 1/1、板块归档 7/7，均 0 跳过。WB-09 的 `product-market-scope.test.js` replay 断言已补跑 16/16，不再保留“新增断言未本地执行”的当前缺口。
- 本地发布兼容脚本因 Windows 无 `process.getuid` 失败，未计通过；完整 Linux Node 22 门禁仍待新 SHA 核验。更大 Windows 组合仍有既有 POSIX 权限位、文件符号链接及时间夹具问题，不得宣称全量回归绿色。
- WB-09 推送后的 PR 已实读：head `14b5f1b6b060f1f8445f94c3382cc4ea62c5b1ac`，open draft、未合并，11 项成功、11 项条件跳过；标题和正文仍停留 WB-01～08，下一候选推送时必须更新。
- 949 已签收、43 候选、123 待集成、64 待开发、8 盘中、42 外部阻断不变。本批不签收、不晋级、不部署、不实发、不交易、不新增费用。继续第4段策略因子和固定开源源码蒸馏，不以 WB-10 为终点。

## 2026-12-23 · WorkBuddy WB-09 名册覆盖门与下一检查点

- 独立候选 PR #1150 的父提交为 `7938369a8350cbbe02cf025defdb0e6243f77f8c`，不得把本批写入 #1149 正式分支或 Issue #168 签收。`workbuddy-roster-bound-breadth-20261223.json` 是本批唯一新增证据入口。
- 原 `currentMarketRows → marketMood/computeBreadth → /api/state、/api/mobile-digest` 现要求同日已回放名册、同批发布身份、整体及逐板块覆盖；小样本、偏置样本、名册外证券和畸形板块映射不得取得市场级决策资格。合法完整批次仍走原业务路径，`fullMarketCertified=false`，不等于生产或交易授权。
- 实测 24/24、144/144、5/5 和真实隔离 HTTP 5/5，均 0 跳过。所有行情和名册夹具均为合成样本。原 `product-market-scope.test.js` 已补 replay 后五板块映射断言，但受本地安全命令限制未执行，不计通过；新 SHA 须核适用 Linux CI。
- 云市场两组联合回归实测 16 项中 3 通过、13 失败，底层已定位 Windows 目录 `fsync` 的 `EPERM` 与 pending marker 留存。WB-10 直接复用 `settings-paths.js` 的 `syncDirectory` 边界，保留文件同步、替换读回、恢复不确定门及其他 I/O 故障；不得通过忽略所有同步错误或删除门禁转绿。
- 949 已签收、43 候选、123 待集成、64 待开发、8 盘中、42 外部阻断的原分母不变。本批不签收、不晋级、不部署、不实发、不交易、不新增费用。完成后继续 MD17 官方文档与合规免费备选、逐章进度证据和后续自主项，不以 WB-09 或 WB-10 为终点。

## 2026-12-23 · 下午收盘前补验结果

- [午后证据](fayo-1149-pm-20261223.json)。验收基线 6221c2e2，FD104 签收在 1ea1fda0。09:03 对应自动检查曾恢复守候，未留下 am 批次。09:47 仅有 armed 记录，已于下午补验 FD104。竞价归档 18 条均在午后获知，不补签。
- 原工作区 /workspace/live/2026-12-23/pm 下 report.json、journal-index.json、stocks-* 及 1057 份流水已核验。verify-focus-publication.cjs 按原发布时点逐股核对，verify-1149-live-receipts.py 核报告与 signal-evidence。7 批逐批 5583 只符合十分钟口径，首轮即时有效 2009。173 条从成快照到发布间过期的权限撤回，未发现过期放行。全批均缺原生涨速。另有 14:40、14:50 两份 pm-recovery 快照，只核对原件、名册和快照时点。
- 页面检查点止于 14:35，报告含读取异常、390 提名页及检测中心双宽超时。原脚本编辑凭据 60 分钟到期，已改为只在临时本机实例用原合法登录在第 55 分钟重新取证，失败停止，不重发业务操作。3 项针对性测试及隔离实例两次独立登录成功，未宣称已验证自然跨小时。回退仅恢复 1ea1fda0 的取证脚本，不改产品认证。下次留足真实竞价及跨小时窗口。
- FD182、FD191、FD200、FD209、FD229、R17、MD14、MD15 均待验，原因见统一台账。949 正式、43 候选、123 集成、64 开发、8 盘中、42 外部。首发只建议隔离试用。未合并或投放。

## 2026-12-23 · 盘中恢复及 FD104

- 09:03 守候检查已执行，09:01 北京时间进程取得锁。恢复工作区后未见 am 目录或当日早盘原档，不能认定早盘采集成功。FD104 的 09:47 仅有前一日 armed 日志。竞价 FD200、FD209 留待下一实际窗口。
- 13:34 在原工作区按 verify-1149-next-session.py 独占锁恢复，下午原始数据目录 /workspace/live/2026-12-23/pm，实际服务从 13:35:02 开始，非配置时刻 13:00。底稿为 seed181 和 prior189 的 2127 份日线，旧行情不作盘中证据。已有 pm 时不可重复启动。
- [第 110 批](fayo-1149-signoff-110.json) [FD104 原件](fayo-1149-declared-position-pm.json)。6221c2e2 上用 verify-live-declared-position.py 取得两次腾讯 600519 盘中估值。仓位 15.3%，15 秒过期后两宽三卡及风控均转未知。临时申报参数、390 触控模拟、未接券商，未发通知。正式 949，候选 43，集成 123，开发 64，盘中 8，外部 42。仅验收记录，运行版本不变；回查原基线 6221c2e2。

## 2026-12-22 · MD18 批量收盘补缺续采

- [收盘复算、双宽逐条核对和次日底稿摘要](fayo-1149-history-batch-187.json)。复用 f7666c97 的 prepare-scan-history.js，原缺口 2754 只新增 2222，未收到合格数据 531（含 001330），601988 隔离。加旧档 233 共复算 2455。初筛评分 502/503、命中 314。无新增签收或任务。390 为触屏模拟。
- 私有预览读取 frozen187，回退 frozen185。次日守候在原锁内指定 seed181 和 close22/prior187，仅 1931 份连续直采；496 份同源补末柱及 28 份日历不连续不导入。不可把复算当成盘中验证。
- 同花顺本轮已走完，部分深市数据仍停在上一日，15:00 的头部更新时间不满足 15:10 完成要求。腾讯、东财遇 5xx 由原治理器退避。续采先确认 backfill.lock，复用 close22/ths、auction152、increment22b 三目录及 progress-tail184.jsonl 的同源尝试记录。私有原件、名单不随仓库分发。

## 2026-12-22 · 原 MD18 收盘补缺及初筛验收

- [同批证据](fayo-1149-history-batch-185.json)。8a3e2ff7 上继续用 prepare-scan-history.js 读取 close22/ths、auction152、increment22b，按未补名单限定来源批次。只在私有目录保存原件。frozen185 双宽实测 1662 只复算，初筛评分 502/503，命中 232。原缺口 2754 中填入 1429（优先组 147/148），1324 缺失、1 隔离。001330 同花顺与收盘不符、腾讯未给合格序列、东财 5xx，未判定。
- 601988 同花顺金额落在万元舍入中点，原扫描不通过。采集发布前复用扫描同一核验，旧原件不覆盖。verify-scan-intake-close.cjs 以 688083、601988 原件验证一收一拒，再清点不误报。stock-measurements 和 local-close-review 51 项通过。旧版运行包可读冻结数据，采集修正须使用此提交。回退用 8a3e2ff7 和 frozen183。
- 次日备选 prior185 仅连续直采 1155 只。484 同源补末柱、23 日期不连续不送盘中。390 为模拟视口，收盘回算不替代真盘，未签收全量。续采先清点 increment22b，遵守同源退避，不重复请求合格原件。

## 2026-12-22 · 原 MD18 收盘金额精度及同批实证

- 基线 5b3f0936fb4e1ae281fce897a36ff0e25a8962ac，远端 14 成功、11 跳过。由 c152a078 和 frozen182 回退验证。工作区接续目录仍为 increment22b。新预览稳定批次 frozen183，日线 1001/2987，复用 233、补入 768、缺 1986，双宽原页面 454 评分、132 命中。仅盘后研究，未将缺项计零或纳入正式签收。
- [原值及核验](fayo-1149-history-amount-183.json)。腾讯 37 字段转人民币后，沪深 5214 条均整万元，北交所 360 条均整百元，其中 356 条非整万元。9 份 920 日线被原固定万元核对误隔离。共用行情层按该板块的原始精度核实，UI 复核同步，独立原值相邻一档均拒绝。成交量、价格、策略、权限、报价时效不变。verify-tencent-close-step.cjs 传收盘名册目录和交易日。9 只全部未命中。
- 578 只可作为连续直采日线备选，414 份含同源末柱核实、9 份日期间断另列。仍须下一交易日核实真实行情，不能用收盘复算覆盖盘中。

## 2026-12-22 · MD18 优先补齐核心初筛日线

- 2b210f876e577bc7594952eb043f744400420712 已推送，远端检查 14 成功、11 跳过。继续使用 c152a078 运行包。私有预览第三目录改为 frozen182，退回用 frozen181。盘后 51e4d8028e3a42479911cc4e 双宽逐笔展开，见 [初筛实证](fayo-1149-history-priority-182.json)。正式签收数未变。
- 12 月 22 日收盘范围 2987。复用 233，新增 361，共 594，缺 2393。初筛 503 中从 355 评分补到 454，仍有 49 只缺口（45 未通过日期及末柱校验、4 收盘冲突）。成交量、交易日和换手口径未放宽。命中 81，只用于历史研究。单批核 C03、C20，不改 40 卡累计数。次日直接日线备选 503 是另一范围，82 份同源末柱凭据与 9 份日历断档不混入直采。当前守候仍使用已核验 prior181，待最终稳定批次后统一更新。
- 原始日线、补缺清单和采集游标仅存私有工作区。/workspace/live/close22/backfill-ths182.cjs 和 priority-remainder.cjs 调用原 prepare，分别使用 ths-b.lock、backfill.lock。接续先查进程、progress-ths.jsonl、priority-remainder.jsonl、/workspace/log1149/ths22f 及供应商治理器，勿重复采集。腾讯历史 501、东财 503 按原限流器冷却，未授权访问限制不绕行。补采只写 increment22b，不覆盖预览或已冻结原档。

## 2026-12-22 · MD18 日线补缺、收盘复算与次日只读复用

- 运行版 c152a078bf8cfcc0c1c0609056211c2098055ec2。Windows 包 SHA256 92532b4bc4a8e6ddeedd7e24978919e3a0a290a5cac07bf13a85ded3c1832a68，CI 14 成功，原 11 跳过不计通过。本次改动采集、核验脚本和证据，不改运行端策略。预览沿用同一包，第三历史目录从 increment22 切至 frozen181，可还原。未合并或部署生产。
- 原 12 月 22 日收盘档。筛选范围 2987，复用 233，新增腾讯 128、同花顺 124。5582 名册中实收有效 5574，政策排除 2587，历史缺失 2502，485 复算，355 有独立评分，63 命中。核对 1440 编辑和 390 触控模拟观看，两端分页及逐只原依据一致。其余 148 只初筛对象优先补采。收盘不当盘中。见 [日线回执](fayo-1149-history-intake-181.json)。
- 工作区 /workspace/live（不提交原行情）。V6_CLOSE_HISTORY_DIR 按 close22/ths、auction152、frozen181 三目录绝对路径排列。继续采集改第三目录为 increment22b，优先读 close22/priority181-result.json 和 progress-c.jsonl、progress-ths.jsonl。断点重启先核进程及供应商实际退避，勿重复启动。仅在原治理器允许时以 scripts/prepare-scan-history.js --batch 上限 名册目录 2026-12-22 目标目录 来源 eligible 增补。名册目录为 close22/fayo-history。prepare 的最后参数可传同日同源已尝试证券 Set，失败保留缺口。日期不符不能用旧柱；仅上一日连续原档可走已有同花顺实报收盘凭据核验，冲突不入库。稳定快照以 verify-shared-backfill.cjs 和 verify-two-scan-routes.py 同批核验后再切换。不得让采集中目录使预览反复失效。
- --stage-prior 名册目录 2026-12-22 新私有目录 仅导出原始直采且日历连续的已核对日线，不覆盖旧目录。485 中 468 直接复用，9 为补充收盘档、8 不连续，另查异常不插值。核验器已持有唯一 watch.lock，重启入口 python -u scripts/verify-1149-next-session.py 2026-12-23 /workspace/live --seed /workspace/live/seed181 --prior-history /workspace/live/close22/prior181 --arm。仅隔离运行，不携带前一日盘中未定稿的主缓存。开盘后还须逐股核原时点、昨收和当日身份；此前不能确认盘中可用量。
- [SYS10 补证](fayo-1149-queue-resume-181.json) 为两个 600884 真实历史源在隔离实例的受控中断与恢复。保留 1 完成 1 待办，再开仅补一次，未认证触发源。正式 948、候选 44、集成 123、开发 64、盘中 8、外阻 42，未新增签收。

## 2026-12-22 · 同批下跌暴露（11.a、11.b）

- 从 287f1550 接续。机会池第 10 池的六条件历史命中页展开「各组当日下跌占比」。只在盘后同批回执核对后展示。复用逐条件原判定，未评分仍参与复算的证券也计入对应组，不更改快照身份、策略及评分。空组显示无样本。
- verify-close-declines.py 隔离核对 1440 编辑与 390 触控观看（未用真机），见 fayo-1149-close-declines.json。12 月 22 日 4404/5574 下跌，复算 151/233，六条件命中 33 只逐只验原价涨跌幅。条件 3、4 各有 224 只未判定。缺少事前对照与后续结果，两项仍待开发。原台账 948 正式、44 候选、123 集成、64 开发、8 盘中、42 外部。回退运行版本 0a3ee79f。

## 2026-12-22 · 次日申报仓位核验入口

- 运行候选 0a3ee79f23b477359366f232197ecfd2fa08a08b 已隔离升级并快进推送，预览入口 / 和 /m 本机各 200。包 SHA256 5c4ad6bdf4913f0de4b0c4f2e900b573424389e723fcf90af39f8773e042e1cd。CI 14 成功，10 项未进入验收阶段及合并历史 1 项跳过。可回退 6faad6cd。此批仅增加验证脚本及交接记录，运行包及签收数量不变。
- 连续交易时段执行 python scripts/verify-live-declared-position.py 私有新输出路径。12 月 23 日 09:47 北京时间计划单次隔离核验，先查独立守候及输出，不重复执行。仅临时空白申报簿，600519 申报数量及总资金为隔离参数，成本和估价用原行情适配器，非真实账户、非委托。等待原估值缓存自然失效后再开第二宽度，不触发全市重扫。与八项主采集、跨日观察分开。
- FD104 保留候选。校验器隔离对照只证 15000 毫秒边界、过期、冲突和仓位错值处理。须核对真实时段原响应、双宽三卡及到期撤回，不以脚本启动替代实证。工作区挂起可能中断守候。

## 2026-12-22 · C38 原根与次日观察

- 948 正式、44 候选、123 集成、64 开发、8 盘中、42 外阻。自主 187。R18、R20 真实单日已接，FD116、FD176 有入口及降级实证，四项移至集成，未增加签收。短线需非空真实样本，六条件完整字段保留 true 契约，不能用分页完整或部分命中代替。
- 日内机会 → 每日战绩及跨日策略，编辑端单日不显示不存在的后半期。原档 694 条归并 17 个公开根，10 缺首次确认依据；后续报价不回填。7 只等待 12 月 23 日收盘，000795 原报价 9.17 元，来源腾讯，取价到首次公开确认 13623 毫秒。次日复盘按原根、代码、交易日及原价口径核对，仅供研究，不代表用户收到通知。R19 仍待同源原价。严禁把未观察当成零收益。
- verify-radar-daily-roots.py 输出路径 原公共凭据目录，在目标收盘前双宽实测。参见 radar-daily-roots.json。75 项相关检查通过。上一候选 6faad6cded98aa420d742f70c2786a003a46b073 已推送，CI 14 成功、11 条件跳过，包 SHA256 d1f5799d89997a1e299783e42822d069a16e38d99f9d36ad1b8d218e2b6e2a8c，可供回退。次日盘中和跨日观察沿用原入口。

## 2026-12-22 · 申报持仓在页面停留期间失效

- 6c1d7399ec03d269a812cc0ba1f3be6eb7d4aed1 已推送、隔离升级通过，候选包 SHA256 1e8cbe18c3511b9897f8b791037d947dca84741187556b24495a81e2d915bdb9。84600f1a 的限流失败选择器恢复后原提交烟测通过，新头 commit-status-coverage 通过。新头 14 项成功，草稿条件 10 项和合并历史 1 项跳过，不计通过。该包可用于回退。
- FD104 继续待盘中非零申报验证。原接口会在读取时复查报价；本次修复已打开页面在 15 秒后仍可能保留仓位。C07、C08、C09、风控总仓位共享最早原报价时限，含 15000 毫秒，过期仅保留带时点估值。触控模拟 390 和桌面 1440，原估值对照及总仓位读回见 declaration-expiry。15 秒临界、后台切回与换页隔离属工程验证。未接实盘、未发通知。
- 正式 948、候选 44、集成 119、开发 68、盘中 8、外阻 42 不变。观察进程沿用既有入口，不要重复启动。

## 2026-12-22 · 冻结入池凭证、持仓集中度和恢复核键

- 948 正式、44 候选、119 集成、68 开发、8 盘中、42 外阻。未签 281，自主 187。SYS21 按原流水四键恢复实证签收，空助理索引另计。RT010 和 FLOW03 见 signoff-109。保留旧清单作为历史快照，以 development.json 为准。
- C37 每日复盘 → 逐股依据和后续走势 → 2026-12-22 → 000837 → 核对当日最后一次冻结扫描。仅编辑可查。原档 14:40:11 冻结，报价早于判断约 451 秒，只核入池记录。scanDay 缺 scanCode 或参数混用拒绝，不返回当前决策。selection 仅关联同版 published 记录，缺证不补算。复验入口 verify-frozen-stage-route.py 新输出 同日原始公共证据目录。31 项相关回归通过。
- C09 使用同一账户已对账权益、原有效报价和持仓原文时点，显示最大单股占比。8 项相关回归通过，verify-news-risk-chain.py 双宽核对 603228 原文。未用现金推断避险权重，SYS41 待盘中非零估值和公告等证据。
- 上一远端 84600f1a 的 Actions 在读取提交列表及状态时限流，10 成功、2 失败、13 跳过。不要把跳过计成功或重复提交触发。两个观察进程保持原调度，版本回退用 ee43e075 运行包。

## 2026-12-22 · 未签收任务与下一窗口

- 运行包 ee43e075abc17de4ea330af33ceae53cb064ba16，SHA256 3d7bb3a0d26cea8565c3f2a559c887cbad8cf916bc11d601087ef1026d2fdd92。旧包 ee304acb 14 项成功、11 跳过，可回滚。新包 GitHub commit-status-coverage 任务 157607447842 因安装级 API 限流未取全提交状态，不计通过，不改门禁，不批量重跑。
- 本批只改台账和导出，未改运行代码。945 正式、46 候选、120 集成、68 开发、8 盘中、42 外阻。284 行未签收明细随提交导出。37 个通用复验条件改为明确操作和取证口径，38 个通用待集成说明回指原台账留证，均不等同当前通过。外部授权事项仍按原分组，不执行实发、生产或收费操作。
- 复验入口为 V6_BO/scripts/track-1149.py、export-1149.py 输出目录、verify-1149-export.py 证据包路径 提交全号。盘中和跨日按已有实例运行，别重复调度。优先检查跨日两身份、原名册、同版本缺口及恢复、五个原池即时报价和雷达因子。原文件路径见下文。

## 2026-12-22 · C26 观察档上限与版本复原

- SYS17 见 signoff-107。945 正式、46 候选、120 集成、68 开发、8 盘中、42 外阻。原 67 中 21 已签。剩余 284，自主 188，距 1179 差 234。上一包 ee304acb 可回滚。
- C26 → 核对原始历史。stock-observations 原档查询返回 observationLimits.bars 和 revisions，界面按证券、来源、价格口径显示。原上限各 500，单条 512 KiB、同档链 128 MiB 不变。达到数量上限不代表数据被删除，超限写入拒绝，原件和旧版本可回读。不同于七周期 K 线缓存。
- verify-archive-capacity.py --extract 已校验数据库 > 私有样本，再传新回执与样本路径，复现 C26 腾讯原档及隔离历史容量验证。33 项相关回归通过，含 500 版上限与 96 MiB 堆读取。两个观察进程和盘中交接口径不变，未发外部通知。

## 2026-12-22 · 历史同名证券与行业归属

- SYS03 正式签收见 signoff-106。944 正式、47 候选、120 集成、68 开发、8 盘中、42 外阻。剩余 285，自主 188，距 1179 差 235。上一运行版 d15413e9 已核 14 成功、11 跳过，可回滚。
- 编辑由 C20 → 核对市场宽度与涨跌分布 → 验证市场观测 → 历史证券与行业归属。仅原 observed-regime 的历史 snapshot 可选附 identities，每行 code、securityId（如 CN:SSE:600637）、masterName、listedOn、delistedOn（未退市 null）、industryDate、industry。与 stocks 的 code、tradeDate 和快照日期绑定，交易所、代码、别名或重复冲突隔离。跨日行业显示未核实，不以现有成员倒填，主档名不声称当日简称，不进入判断或评分。
- 隔离执行 V6_BO/scripts/verify-historical-identity.py --extract 原校验库 > 私有样本文件，再用同一脚本传新回执路径和样本文件。验证两期真实行业、检索与拒权，原始数据库不进 Git。缺历史可知时间、完整名册与状态区间，SYS04、04.a、04.b 不变。盘中继续沿用现有守候，09:07 核名册，09:13 启动隔离实例。

## 2026-12-22 · 短线池入选行情与时效

- 943 正式、47 候选、121 集成、68 开发、8 盘中、42 外阻，合计 1229。上版 1ec2071b 检查 14 成功、11 跳过，可保留私有目录回滚。未修改正式签收。
- C03 短线研究池使用原入选报价，不能用同证券后到价格覆盖原入选依据。按原批次与最早报价 10 分钟含边界，午休与 14:57 截止，刷新生成时点不延寿。冻结档沿用原历史口径，15 秒确认不变。桌面与窄屏受控时钟验证见 verify-shortline-expiry.py 和 shortline-expiry。仅测试，非市场证据。
- 12/23 盘中原守候优先采集八项，首次重点采样之后，有原池且批次发布 30 到 240 秒内才查短线。每版仅一次双宽尝试，读取原 GET 和屏显，前后同版、逐行同价同涨幅才留成对记录。留存 shortlineAttempts、shortlineScreens，用原行情档另核后才可判断 FD116、POOL22。不新增服务、不触发独立扫盘。跨日观察仍沿用原独立进程。

## 2026-12-22 · 行情分态及公式冲突隔离

- MD26 转正式见 signoff-105。943 正式、47 候选、121 集成、68 开发、8 盘中、42 外阻。剩余 286 项，1179 阶段尚差 236。上版 eb3f51c0 检查 14 成功、11 跳过。
- 原字段集合已判冲突但单字段仍记符合。沿用原公式与阈值，对仓位比例、两融总额、预封率的同包相关字段撤回符合，不外溢到其他字段。原件只读，verify-formula-conflict.py 在临时浏览器内加 1 亿元形成受控故障，双宽 C01、C02、C17、C38 均显示冲突，恢复原值重读均通过。
- verify-1149-core-close.py 同批复核见 formula-close。40 卡全部读取流程完成，60/68 路径与 228/297 实值、逐项状态与 close-increment 完全相同。六条件 completeForScope 为 false 仍不达完整契约。旧分页测试补有效命中编号与快照版本，保留无编号和缺归属日拒绝。回滚包 eb3f51c0。跨日与盘中实例不变。

## 2026-12-22 · 诊断页字段反查

- MD27 正式签收见 signoff-104、fields170。942 正式、47 候选、122 集成、68 开发、8 盘中、42 外阻。原 67 项已签 20。剩余 287 项，1179 阶段尚差 237。上版 edf95819 检查 14 成功、11 跳过，跳过不算通过。
- 设置 → 诊断 → 指标依赖与异常影响。精确编号单选，父字段、同口径核对依据和直接影响可双向跳转，选择清除过期回执，仅按需读取所选原 GET。12/22 隔离收盘实例运行 scripts/verify_fields170.py，逐项对原表及 1440/390 页面，另核市值、两融及 FD132 四卡读取、中断与恢复。契约反查不增加实值覆盖。
- 运行包回滚沿用 70bcdbfb，私有目录不覆盖。继续保留原跨日和次日盘中守候，未新增调度。

## 2026-12-22 · C06 日线成交额真零

- FD025 正式签收见 signoff-103、daily-zero。原运行包 70bcdbfbec20a6fe7b1e521525015a5a0aecc6a1 不变。941 正式、48 候选、122 集成、68 开发、8 盘中、42 外阻。原 67 项已签 19。剩余 288 项逐项见导出，1179 阶段尚差 238。
- 已有 FREE_DATA_v0 数据库只读，校验固定 SHA256 及交易日历。688065 的 82 条日线在同一复权因子区间，按 2023-06-30 基准转换，仅隔离副本。四条零量零额有明确证券身份和原状态。两端逐根读图表核对，不将历史副本时间当作原市场可知时间，不纳入生产、当日策略或 MD21 逐笔验证。
- 私有工作区复核入口为 V6_BO/scripts/verify-daily-zero.py，参数依次是新回执文件、原隔离数据目录和已校验 DuckDB 文件。原始行情不入库。下一步继续按前节的跨日与盘中证据归档，勿重启或复用既有临时凭证。

## 2026-12-22 · 异动行情隔离及次日验证

- 回滚 33090e8df8baa05489da4718b40e6b4d58b68f74，CI 14 成功、11 条件跳过，Windows 构建 51038310446。940 正式、49 候选、122 集成、68 开发、8 盘中、42 外阻。冲刺 1179 还差 239。交接时先看当前导出的 closure-remaining.csv 及 candidate-67.csv。
- 异动页不再用最旧一股决定整轮时效。每条报价在 15 秒含边界后撤下到页时延说明，转为历史观察，继续核对其余股票。轻量请求若服务时间或采样时间倒退则重读完整状态。增量 129 通过，verify-fast-expiry.py 双宽真实浏览器定时回归用受控输入，非盘中签收。次日正常双宽提名成功后，RT015 每时段仅拦一次本地页面 GET 再核原自然恢复。15 个采集边界测试通过。
- SYS01、SYS02 独立时钟见 scripts/verify-natural-rollover.py。运行中实例使用 33090e8d 隔离服务副本，日志 /workspace/live/overnight168f.json.jsonl。12/22 18:52 两角色同批 a4e1d4d29bbbec6a01406d98，33/33 与原行摘要一致。首次配对两次站内钩子单列，无外部通道。23:59、00:00:08、09:11:40 复读，09:15 撤档和游标失效待核。保留小于 50 条真实名单，分页改用同批真实评分。休眠缺段不能追认。原盘中进程独立，勿重复启动。
- 当前脚本输出不自动改签收。实际盘中证据到位后先看 am/pm 的 source.json、report.json、partial.json 和 stocks-* 原档，检查双宽原文、复核状态、服务时点和同批摘要。缺原始报价、缺派发依据、只见时效回退均不作即时核验正例。

## 2026-12-22 · 持仓风险回查原文与盘中共用取证

- 回滚 715b533c945d587c0c57fa07f2b874c421dc835e，CI 14 成功、11 条件跳过。正式 940、候选 49、集成 122、开发 68、盘中 8、外阻 42。原 67 项中 18 项已签，其余参见导出缺口。
- FLOW06 见 signoff-102、news-risk-chain。603228 两条东财原件和隔离模拟仓在原文证据室、持仓风险页面按完整标识串联。短摘要只用于人工对照，未变更风控、账户或外发规则。恢复学习页对无效证据、独立样本的说明，旧用例改核当前原生研究路由和学习计数契约。
- 原交易日守候不重开。次日量化及竞价重算共用原点击，补留命中原因、历史截点、开盘报价与来源、显示字段比对。对应 FD187–195、FD205–212。校验器复用既有 12 月 21 日回执作边界测试，不能替代自然盘中双宽正例，不能放宽即时价时限。

## 2026-12-22 · MD09 跨进程恢复与 C12 实操

- 回滚 9013f41e9ae1dfe846feb22304237703ac0dddec（14 成功、11 条件跳过），运行包 bdbd7f00。正式 939、候选 50、集成 122、开发 68、盘中 8、外阻 42。原 67 项中 17 项已签。保留 09:03 检查与已有采集锁。
- 同目录按供应商共享熔断和恢复，历史与普通报价分离。拦截次数只计本进程。沿用原私有 0700 目录和系统 flock，同机同 PID 空间，换版先停旧进程。新增 cooldown.json.<来源>.circuit 和 .guard，仅保存故障计数、时间和试读进程标识等，不写请求内容。损坏时隔离该源并保留原件，勿删锁或上游限制。旧版不识别共享熔断，禁止混跑。
- 见 signoff-101、shared-circuit。沿用盘中自然收件，与本轮隔离跨进程及 C12 实点分列。受影响测试 386 通过、0 跳过，含研究取消语义和全市场异动测试缺失依赖修复。没有新增自然行情正例，不调整 40 卡单次覆盖。下一窗口核对同目录自然状态及 MD36 实收链。

## 2026-12-22 · 下一交易日守候与雷达原分值核验

- 可运行基线及回滚点 bdbd7f000ccb0888be80b1f8c1b9eebf0f73ef38。CI 14 成功、11 条件跳过。Windows 工作流 51033523995 原生安装器检查成功。诊断和评分双端复测已归档。938 正式、51 候选、122 集成、68 开发、8 盘中、42 外阻，没有将本次准备计入签收。
- 已核实一次性云端检查 12 月 23 日北京时间 09:03 启用，覆盖之前创建失败记录。工作区守候仍需保持可运行，任务调度不等于已实测。先检查原进程、watch.lock 和仓外日志。仅在同日同一原工作区且确认未运行时从 V6_BO 目录恢复：
  `python -u scripts/verify-1149-next-session.py 2026-12-23 /workspace/live --seed /workspace/live/saved141 --arm`
  09:07 名册、09:13 启动、09:15 竞价、09:30 和 13:00 连续竞价。留存 /workspace/live/2026-12-23 下 am、pm 证据。不要在另一工作区重复采集。原守候在启动各时段时读取最新取证脚本，不需要重启。
- R17 原逻辑一次打开就把所有股票版本标记已看，失败也不再尝试。改为按证券和版本有界核对，优先保障首次 15 秒池核验，原分值只核对两个实际读屏数值。零分可核对，待核验、前次分数、条件变化和总分均不替代逐因子贡献。R17 保持盘中待验。未修改策略、线上服务或 UI。

## 2026-12-22 · 检测中心接入收盘扫描隔离状态

- 回滚 fc83d4fc75a624051518975c4dafa50ceb5230ff。该版 CI 14 成功，11 条件跳过。原 Windows 工作流 51032037092 编译安装检查成功，制品下载重定向返回 403，未在本机运行安装器。
- 批次 100 按 SYS13 原职责从待集成转正式。正式 938、候选 51、集成 122、开发 68、盘中 8、外阻 42，合计 1229。自主开发与集成还剩 190。FD139 更新真实剩余条件，旧批次原件不改。
- /api/diag 复用已有收盘扫描同批计数，closeCoverage.scan 仅投影汇总，不含代码或账户。C12 展示实评、缺失、不符隔离、评分、已知命中、批次和可知时点。分母或时点异常则未判定。C20 与 C12 双端实测详见 scan-quarantine。用 verify-close-isolation.py 只在私有副本截断 603728，恢复原文件后前 50 行及原版本一致。未改采集档案。诊断断线为受控注入，非生产故障。
- 次日真实观察进程入口仍为 verify-1149-next-session.py。交易窗口前检查守候进程和日志，不能将收盘复核、窗口计划或跳过的检查计为盘中验收。

## 2026-12-22 · 研究采集中断和回读

- 回滚 66ad5b0d。批次 99 签 RT088，复用 002077 实收和原判据复算。正式 937，候选 51，集成 123，开发 68，盘中 8，外阻 42。原始 1229，首发仍限候选验证。下一窗口按 verify-1149-next-session.py 计划，先检查现有进程，勿重复启动。
- 实际 HTTP 连接中断而编辑身份仍有效时，旧采集会在供应返回后写入原档。两条个股采集路由复用现有工作线程写入许可，同时核对连接与主副本。已成功写入的内容不回滚。隔离供应测试由红转绿。人工执行记录测试补齐已有 HD.raw 风控依赖，保留原权限断言。
- 战法实验台断网提示核对原档。verify-capture-recovery.py 通过 600884 两种尺寸的编辑页面实点、匿名及只读拒绝、参数异常与历史回读，未重发 POST。断网为受控故障，回读的是 120 根原件。实际营业时段及真实外发未计入。

## 2026-12-22 · 四卡收盘复核与真实空集

- 回滚 d2048ef4（14 成功，11 条件跳过）。批次 98 签 FD138、FD140。正式 936，候选 52，待集成 123，待开发 68，盘中 8，外阻 42。原 67 项已有 15 项签收。范围及分母不变。
- C01、C02、C17、C38 从同一 /api/state 读取，复用 historicalDisplay 及原指数校验。实时面板缺档仍显示未提供，单独列收盘时间、版本、四指数、上涨比例及前 50 个代码。两端对照原始指数及评分接口，见 dashboard-close。FD139 为 1080/5574，显示 19.38%，无真实零上涨日，不签零值。
- dashboard-empty 使用同日同一名册及单独复制的同花顺 600036 原档，FAYO_VERIFY_EMPTY_SCORES=1，实评一只且命中，但评分池为空，不能当作全市场无命中。常规页面核验用 verify-1149-close-fields.py，沿用三个日线目录。无交易、外发或额外费用。
- C26 编辑端原按钮读取 12/22 行业、概念两目录均 HTTP 503，双宽重读确认同一失败记录。directory-1222 仅为故障证据，FN082、FN086、RT013 未据此结案。无需重复请求。

## 2026-12-22 · 当日增量扫描与自动研究恢复

- 回滚 bb17bfe7（CI 14 成功，11 条条件跳过未计通过）。批次 97 签 RT060。934 正式，54 候选，123 集成，68 开发，8 盘中，42 外阻，总数 1229。12/23 守候需工作区持续运行。
- 复用 113 只，增量取得 120 只。3 无序列、7 上游 5xx，000831 触发来源限制后立即停采，不切换绕过。close-increment 同批 233 实评，225 评分，33 命中，2754 缺历史。两种身份逐行核对，40 卡 60/68、228/297。9 只有两日换手输入，不外推完整排名。恢复后使用 prepare-scan-history.js --batch，沿用三个原档目录，勿覆盖。
- linked-tencent 与 automatic-recovery 同一快照。FAYO_LINK_PROVIDER=tencent 逐根按腾讯字段顺序比对 120 根原始日线并换算手与股。战法实验台 1440/390 各一次断线无残留、重试成功、四体系与策略面板共享原档。只签路由职责，C26 仍缺板块和决策链，不将未知作未命中。

## 2026-12-22 · 收盘实值、雷达设置与策略原档

- 回滚 f2e9e6bd（上版 CI 14 成功，10 项草稿门禁和 1 项合并条件跳过）。用 verify-1149-core-close.py 在单个隔离服务核验。core-close.json 同快照 40 卡读取 60/68、实值 228/297，累计仍为 64/68 和 270/297。未更改签收。正式 933，候选 55，待集成 123，待开发 68，盘中 8，外阻 42。
- 收盘名册 5582，5574 有效，301073、301611、600180、600491、603213、603359、603360、688311 零量，未推断停牌。2587 被规则排除，2874 缺历史，113 实评。电脑编辑与 390 宽触控只读端 105 评分、21 命中逐行摘要一致。仅收盘复核，未实测手机硬件。继续限量补缺，不能当作全量策略覆盖。
- 600884 腾讯未复权 120 根与报价同为 23931700 股，同花顺 23931717 股。精确核对整手取整和独立来源，36 规则分别代入后结论和分数不变，3 研究候选、12 未命中、21 不足。无交易、训练或通知权限。雷达设置核验先验证原始记录，再隔离无关策略结论。17 条当日记录。修复同花顺归档读取，资金流上游 503 仍未解除。公开新闻本轮有返回，不代表联网 AI 全链路通过。

## 2026-12-22 · 竞价观察与重算取证修复

- 回滚基线 ef4db451。12/23 北京时间 09:07 核名册，09:13 启动隔离服务，原程序自行观察 09:15 至 09:25 竞价。09:30–11:30、13:00–14:57 才采连续竞价证据。覆盖旧版 09:24 准备安排。本地工作区休眠无法保证执行。服务退出留存独立 auction_snapshot.json（若存在），不跨时段回灌。
- 原采集器若任一即时价不足即丢弃整个重算页面。现在分别记录原字段、逐股代码和价格、实际页面与响应摘要。15 秒门禁不变。竞价输入失效会明示原原因，不能误报换时段。重算双宽原档演练见 recompute-readiness，两端均有量化 50/66 行、无有效即时价、竞价输入缺失，未计盘中签收。
- 本版未变更状态，933/55/123/68/8/42。ef4db451 CI 14 成功、11 跳过。启动命令在 V6_BO 下运行 python -u scripts/verify-1149-next-session.py 2026-12-23 /workspace/live --seed /workspace/live/saved141 --arm。已有守候时禁止重复启动。

## 2026-12-22 · 第 96 批七池、封板前哨和复盘入口

- 回滚基线 35f02e11。七池切换清除旧状态，未取得共享状态时按当前身份限制私池请求。12/22 原档双宽核 50+16 条且无重复。5582 行仅评估 225 只，条件 5 未参与。尚缺短线原始入选、全量日线与两日换手资料。C03 转待集成。
- C03 沿用池回执显示封板冻结、缺档与保留标志。用 preseal182 原响应经本地归档写入和重启读取，与无归档实例逐项核对，均验证 503 后恢复。正式签收 FD221、FD222、FD223、RT047，详见 signoff-96。未发送通知。
- C37、REVIEW09、11、13 转待集成。C23/C37 与复盘五入口双宽实测，独立 27 版、135 窗口不充当中心正式入选。REVIEW12 只展示既有观察和风险，缺正式计划生成日与失效依据。运行入口见 verify-1149-review-core.py、verify-1149-pools-core.py、verify-1149-preseal-archive.py（缺档加 --no-archive）。
- 正式 933、候选 55、集成 123、开发 68、盘中 8、外部 42。35f02e11 CI 14 成功、11 跳过。第一版交付件见第 95 批，首发可用性未作全绿认定。

## 2026-12-22 · 第 95 批共享行情批次与本机交付件

- 回滚基线 6ce293ae。保留全市场批次时间与版本，四卡回执在较早批次、同时异版、未来时点及 503 时撤回，恢复同一版本后重新显示。STATE03/04 转待集成，其余链仍须核验。双身份故障注入见 batch-order。
- FD150 按收盘原档十条、单只实评零条、缺归档三种结果签收。OUT01 仅签收 FAYO-1149-6ce293ae.zip 本机包交付，包摘要及两包核对见 package-6ce293ae。解压后按 README.zh-CN.md 在独立 WSL 目录检查，勿接生产账户或通知。回退时停用候选实例，保留数据副本，切回 58b8e08d 原目录及对应数据副本，不双写。无 Windows 实机、全市场认证或上线结论。
- 正式 929、候选 59、集成 118、开发 73、盘中 8、外部 42。6ce293ae CI 14 成功、11 跳过，未把跳过计为通过。

## 2026-12-22 · 第 94 批新闻风险与采集留存

- 回滚基线 58b8e08d。补齐 C06 原来缺失的公告说明节点，沿用消息核验函数。切股、断线和过期不复用旧结论。603069 两栏真实快讯，002617 切换断网，600797 历史资金原因回归，600418 既有利空原档，详见 signoff-94。签收 RT100，不代表公告完整或实际触发推送。
- 次交易日隔离实例退出后将 stats.json 和 auction_log.json 按时段留在仓外 research 目录，校验见 journal-index.json。未复制账户、访问凭证、配置或持仓，不回灌新会话。仅用于后续核对 FN099、16.a/b，缺样本不签收。已重启本地守候，工作区休眠仍可能中断。
- 签收 927，候选 61，集成 116，开发 75，盘中 8，外部 42，合计 1229。

## 2026-12-22 · 第 93 批就绪组件回执

- 回滚基线 f5a8575c。C12 和 C33 复用原就绪投影与同次 API 结果，无额外探测。双端原服务核对 18 项组件，正常 1、未核实 16、未配置 1，断线清旧、恢复重新核对。见 fayo-1149-readiness-cards.json、signoff-93。
- 仅签 RT102，C12 同批盘中实测仍需补齐。正式 926，候选 62，集成 116，开发 75，盘中 8，外部 42。

## 2026-12-22 · 第 92 批个股原因及雷达归档

- 回滚基线 2512dbfe。C06 修复字符串 flowWhy 未展示，历史日线不混用当前资金。C01、C02、C17、C38 共用同一行情版本和雷达归档来源，不额外请求。
- 双端核对 600797 原因及 12/22 行情批次的 17 只雷达原档。相同行情缺雷达档案时显示未提供。正向指数、广度和候选行本批仍缺，未签 FD138 至 FD140。签收 FD046 和 FD141，见 signoff-92 和所附原档摘要。
- 签收 925，候选 63，集成 116，开发 75，盘中 8，外部 42，共 1229。

## 2026-12-22 · 第 91 批竞价复盘次交易日闭环

- 回滚基线 b8563697。复盘中心竞价入口定位到 C04，竞价详情独立日线断线时明确标出未完成交叉核对。原信号和已取得的同股资料保留。
- 12/21 原档 11 股对 12/22 收盘后腾讯前复权日线。verify-frozen-auction.cjs --mature 以机会入口核桌面编辑、移动观看，加 --menu 以复盘目录核桌面观看、移动编辑。末参数为仓外原档目录。双入口各核两日开高低收、信号价、涨跌幅、未扣费说明及断开恢复。原 106 分钟点、缺档与迟到不重复测。以信号日收盘为基数，不能作为竞价买入收益。
- 见 fayo-1149-auction-mature.json 与 signoff-91。正式签收 C04、FN017、REVIEW08、RT090。签收 923，候选 65，集成 116，开发 75，盘中 8，外部 42，合计 1229。

## 2026-12-22 · 第 90 批雷达原始信号查档

- 回滚基线 8579a943。RT096 读取成功后原组件重绘导致回执写入离线节点。改为跟随当前引用的信号、日期及身份重绘，重读清旧，切换退出后丢弃迟到回包。
- verify-1149-radar-journal.py 读取仓外 12/22 601360 的 64 版公开原档，列表、限量、单条、异常与恢复均核对。1440、390 触控替代实机。见 fayo-1149-radar-journal.json 及 signoff-90，未实发。签收 919，候选 66，集成 119，开发 75，盘中 8，外部 42。

## 2026-12-22 · 第 89 批普通提醒冷却

- 回滚基线 1dff91bf。C07 表单按服务端 cooldownMinutes 显示普通提醒的冷却分钟数，去除整点合并、逐条发送等不成立的承诺。阈值、投递和风控逻辑不变。
- verify-1149-preference-cooldown.py 在隔离产品两端先取消后依次保存 60、0、5 分钟，版本 1 至 6。核对每次差量请求、服务端配置与 C07/C25 显示，其他偏好未变。见 fayo-1149-preference-cooldown.json。未外发，未将配置回读签为实收，台账数量沿用第 88 批。

## 2026-12-22 · 第 88 批盘中原档留存及独立策略复盘

- 回滚基线 e4b4b724。12/23 本地守候需工作区持续运行，09:24 核名册，09:30、13:00 分段启动。隔离服务结束保留信号、新闻、资金、选股和竞价 JSON，核对各段 data/journal-index.json 的 SHA-256、缺失和失败清单。原档留仓外，缺竞价档不推断无事件。
- verify-1149-pick-journal.py 在隔离原服务加载 12/22 原档，桌面及触屏视口按四个策略核 27 个信号、各 135 个窗口，见 fayo-1149-pick-journal.json。T+1/3/5 分别登记 12/23、25、29 北京时间 15:10，T+10/20 原登记缺跨年日历，取得交易所日历前不得按工作日推算或改写冻结记录。
- 五次中心冻结均不可用，缺同日市场宽度、同口径涨跌停家数、封板率等。独立发布不能充当中心入选，未到期不能记收益。本批只补证，正式签收 918，候选 67，集成 119，开发 75，盘中 8，外部 42。

## 2026-12-22 · 第 87 批全屏图表和日期操作

回滚点 671f8aa9。[ACT11 与 ACT17](fayo-1149-signoff-87.json) 由集成转正式，正式 918、候选 67、集成 119、开发 75、盘中 8、外部 42。正式与候选共用原图表及聚合，补齐候选页原缺的市场批次展示。方向锁定不可用时支持图内旋转，设备已横屏不再旋转，触控和桌面指针按实际可见柱读取。

[600797 实测](fayo-1149-chart-controls.json) 用仓库外 ths-close 逐股原档及 fayo-history/2026-12-21.json，对照原始开高低收及原生日期标记。回放时钟仅用于历史批次隔离，未替代实时验收。实机按授权豁免，私有 HTTPS 现场条件仍单列。

## 2026-12-22 · 第 86 批助手配置、新闻截点与读取恢复

回滚点 6ff10d58。[签收 C39、RT020、021、022、050、057、066、076](fayo-1149-signoff-86.json)。正式 916、候选 67、集成 121、开发 75、盘中 8、外部 42。四个既有路由复用原档与异常恢复实证，不改变 297 字段或 68 路累计覆盖。

[投资助手](fayo-1149-assistant-session.json) 双宽跨端并发编辑，预览不写配置。首次安装空区间不等于完整历史，游标不符409与存储异常503明确区分。无真实通知。[新闻截点](fayo-1149-news-latest.json) 使用仓库外 saved141/public-evidence/news-evidence 原档，600418 六条新闻的首次留存截点为 14:43:49.095。显式刷新至最新会清空历史时间并重新查询，普通重试仍绑定原截点。该操作仅重读本地证据，不表示供应商新增新闻或实时认证。

## 2026-12-22 · 第 85 批登录恢复与私密自检路由

回滚点 5d19278d。[签收记录](fayo-1149-signoff-85.json)。正式 908，候选 75，集成 121，开发 75，盘中 8，外部 42。第 84 批候选表为当时截面，后续以统一台账与 closure-remaining.csv 为准。

[FN070、FN072](fayo-1149-gate-recovery.json) 初始设置回包丢失后先查身份状态，已设置时清除凭证并返回登录，禁止重放写入。一次性授权领取时落盘失败返回 ok=false、pending、APPROVAL_SAVE_RETRY，保留原申请，沿用原轮询及超时。两宽互换，重启后不可重复领取。[RT103](fayo-1149-probe-recovery.json) 仅签原路由，隔离网关下逐次核对原页面和持久流水，外部实收保持原状态。

## 2026-12-22 · 第 84 批候选逐项复核与次日盘中取证

回滚点 e69d801e。[151 项复核](fayo-1149-candidate-review-84.json)中 74 项符合各自原始条件，77 项列明缺口。另补 [RT094 配置失败与并发恢复](fayo-1149-channel-revision.json) 和 [RT095 旧交易日短线读回](fayo-1149-retained-shortline.json)。[第 84 批记录](fayo-1149-signoff-84.json)包含证据摘要与本批受测源文件摘要。正式 905、候选 77、集成 122、开发 75、盘中 8、外部 42。导出 closure-remaining.csv 按原编号列出未签收条件。75 项原分类中 FN082、FN086 已实现待接线，先核现有入口，其余 73 项部分实现待补齐。仍按原标准核对真实业务结果。

12 月 23 日北京时间 09:24 准备名册，09:30、13:00 分段启动。工作区内 V6_BO/scripts/verify-1149-next-session.py 已挂起等待，云端唤醒任务创建失败，需工作区保持运行。仓库外 /workspace/live/2026-12-23 分段保留检查点和结果。MD14、MD15 需同页修复和独立来源，FD182、191、200、209、229 需双端真实同股同批次且报价合时，R17 需真实原模型分。历史重建、午休及未触发不计。没有新增费用、实发或生产变动。

上版 CI 14 成功、11 跳过。scripts/ci/runner.cjs 将草稿 PR 归为预检，.github/workflows/v6-ci.yml 的十项 L4 正式验收门禁未运行。v6-per-commit-smoke.yml 的合并历史复用检查不适用普通单提交。跳过未计通过。

## 2026-12-22 · 第 83 批三池行情调度和设备限流恢复

回滚点 57b5f7d7。[签收 RT030、RT037、RT038](fayo-1149-signoff-83.json)、[原时钟实测](fayo-1149-device-window.json)、[服务端独立过期确认](fayo-1149-trust-expiry.json)。正式 829、候选 151、集成 124、开发 75、盘中 8、外部 42，合计 1229，自主余 199。原 64 项中已签 11、集成 10、转盘中 1、外部 42。临时安装禁外发，304 秒时原页面过期，603 秒后重新申请，信任、登录均进入安全设置，撤权后刷新均回到登录。未签真实送达。

[尾盘两批原始时钟复算及容量测试](fayo-1149-pool-order.json)。两批各 5582 股，发布时 15 秒内且可用的报价分别为 2751、3038。之前排在前面的块有整块超时。仅在同日同窗、上轮完整名册和同版本公开池时，取量化、竞价、盘中强势现有全板块缓存的代码，利用腾讯全市场轮次原 220 个尾部位置的余量。重点股保持原顺序，缺页补齐和实时监控不改。只改调度，不带入旧价或修改原扫描判断。按 5582 股和原 120 个重点代码测试，100 个空位落在第 9、10 块，仍为 10 次请求。该顺序测试不代表实际入选、不证明新一轮时效提升。

导出包内 intraday-11.csv 保留原范围，current-intraday.csv 随统一台账变化。下一交易窗口要抓连续两轮同日发布，先看实际三池名单重叠及原价时钟，再按原页面与版本逐行验 FD182、FD191、FD200、FD209、FD229。MD14、MD15 仍需原始主源和同页修复，R17 仍需雷达原分，MD36 保留候选。

## 2026-12-22 · 第 82 批换绑与私密回执

回滚点 463d55e0。[RT027、RT031、RT039 签收](fayo-1149-signoff-82.json) 与 [页面、撤权和重发证据](fayo-1149-bind-recovery.json)。正式 826、候选 151、集成 127、开发 75、盘中 8、外部 42，合计 1229，自主余 202。原外部 64 项中已签 8 项、13 项集成、1 项盘中、42 项仍需外部条件。

V6_BO/scripts/verify-1149-bind-recovery.py 接收新建回执路径。独立临时设备、真实设置页及原服务，外发仅本地传输替身。拒绝、断连、受理均在原页查询并区分。重发等满原 60 秒，票据剩余 239 秒，旧码拒绝，新码核验后保存并重启读回。仅签路由行为，未验证真实收信或手机归属。RT030 的限流恢复仍待核对。盘中证据与第 80 批相同。

## 2026-12-22 · 第 81 批隔离代理与设备恢复

回滚点 ef910802。[RT036、RT028 签收](fayo-1149-signoff-81.json) 与 [代理、页面和重启回执](fayo-1149-proxy-status.json)。正式 823、候选 151、集成 130、开发 75、盘中 8、外部 42，共 1229。自主余 205。原 64 项中已签 5 项、16 项集成、1 项盘中、42 项外部。

运行 V6_BO/scripts/verify-1149-proxy-status.py，参数为新建回执路径。临时目录与回环代理，服务禁止外发，桌面和 390 触控实测。撤权后刷新回登录，重启未恢复已撤权限。只读口令落盘失败后重启保留授权，实际设置页重试并重新登录通过。私密消息仅投本地测试收件箱。未计真实送达、生产网关或手机实机。RT037、RT038、RT039 保留补证，仍需核对过期和限流恢复等各自条件。盘后不追加盘中计数，下一交易窗口沿用第 80 批缺口。

## 2026-12-22 · 第 80 批尾盘提名与双端雷达

回滚点 41d5e405。[R22 签收](fayo-1149-signoff-80.json) 与 [尾盘实收、双宽操作、逐股原钟和后续研究留档](fayo-1149-final-hour.json)。正式 821、候选 151、集成 132、开发 75、盘中 8、外部 42，合计 1229。自主余 207。原 64 项中已签 3 项，18 项恢复集成，1 项转盘中，42 项仍需外部条件。

14:43 和 14:50 两次发布，603712 和 603955 在桌面和触控页面分别打开雷达依据和评分变化，核对原规则版本及来源时点。评分缺失未填零。36 轮公开提名共 2358 股次，2290 待核，68 撤回，0 准入，均缺原生涨速。保留每版各证券首份合时收件，未代替原始交易所事件。新闻两段不相加，未取得更正链。诊断名单仅作跟踪基线，不认定 T+20 成熟。

原盘中范围 11 项已签 MD16、MD24、ACT13，MD36 候选保留。MD14、MD15 以及 FD182、FD191、FD200、FD209、FD229 未达标，另 R17 由原外部项转盘中。下一窗口优先保留真实主源恢复、同页修复和同批有效即时价。另在独立历史页面核对 ACT11 时，旧日线和过期报价触发业务拒绝，未计通过，未解除过期保护。

## 2026-12-22 · 第 79 批盘中时效与切股

回滚点 3d592f98。[签收明细](fayo-1149-signoff-79.json) 与 [自然盘中公开证据](fayo-1149-closing-window.json)。正式 820、候选 151、集成 133、开发 75、盘中 8、外部 42，共 1229。MD16、MD24、ACT13 正式签收。原先双宽切换超时。个股主动分析在连续竞价且已发布的同日行情过期时，用原批量取价和请求合并定向补读，最多等待 3500 毫秒。归档、搜索、只读副本和全市场扫描不改写。首轮沿用恒瑞医药原同花顺日线，科技选取已有缓存的华胜天成，半导体为电科芯片。双宽 6 次逐票匹配，另核两票 4 次分时量比及换手倍数。

14:20、14:30 及后续两个自然窗口内发布版各 5582 股，时效归因详见逐轮证据。雷达 39 条带规则观察版本核对原钟，不当作 39 个独立信号。量化池触控重算 50 行无即时价，竞价池触控重算无行，桌面有超时。Playwright 页面关闭出现等待警告，后续改用实际响应体读取。未将 HTTP 成功或缺值计入通过。尾盘继续保留原始提名和确认时点。

## 2026-12-22 · 第 78 批外部条件逐项复核

回滚点 e3f27a07。[原 64 项分流明细](fayo-1149-external-review.json) 继承原证据和条件。22 项移出外部，含 [C15、RT034 两项正式验收](fayo-1149-signoff-78.json)、19 项恢复集成、R17 返回盘中观察。正式 817、候选 151、集成 133、开发 75、盘中 11、外部 42，共 1229。自主余 208，增加来自原阻断分流。原始 64 项全表保留编号和新状态，current-external.csv 只列仍受阻项。

审批与撤销复用第 1、2、24 批；[绑定状态与身份](fayo-1149-lock-reads.json) 独立临时服务三身份、双宽、断开和重启实操。仅签绑定状态读取，不据此证明号码归属。用户豁免手机实机，实机缺口单独披露。现场身份、真实验证码和飞书仍需单独授权，禁止接收或上传密钥。历史名册优先复用自存档和交易所原始公告。T+20 和 T+60 按 12 月 22 日合格起点分别暂估 2027 年 1 月 20 日和 3 月 25 日，起点和真实开市须另核，不能拿日期代替成熟样本。

## 2026-12-22 · 第 77 批盘中行情故障隔离

回滚点 1f21469b。正式 815、候选 151、集成 114、开发 75、盘中 10、外部 64，共 1229，自主余 189。[MD04 计时签收](fayo-1149-signoff-77.json) 复用检测中心双宽原件及[两个自然盘中窗口](fayo-1149-history-circuit.json)。本次只签请求等待和传输耗时拆分。MD36 转候选，手机使用 390 触控视口。

旧窗口腾讯历史接口三次 501 后首 30 秒拦截 6 次重点报价，14:00 全市采集失败，末次有效版本保留。新版在同一治理器中单独处理两个历史主机的 HTTP 故障，公共队列、限频、403/429 冷却与网络故障保护不变。新窗口同类 30 秒只拦 25 次历史请求，普通和重点报价仍有 200。历史试读恢复一次后再次暂停，C12 双宽均显示供应商整体未熔断、历史累计熔断 3 次。东财仍有列表故障。两段负载不同，不作单因素性能归因。

14:02 起跨 14:10 两版各 5582 股，十分钟基础有效全覆盖，超时即时放行零，原生涨速均缺。C12 桌面/触控的 115/116 批为重叠窗口，不相加。触控 6789 对最长 6958 毫秒，3843 对在 5–10 秒且原钟推进，157 次原钟重复，另有 4 次乱序。无整轮双空，末批 67/67 在 15 秒内。此前缺轮保留，继续核实事件到首个有效价、逐票轮转和跨进程故障恢复，不推定即时确认达标。

## 2026-12-22 · 第 76 批持续运行与释放

回滚点 c2e52bab。正式 814、候选 151、集成 114、开发 75、盘中 11、外部 64，共 1229，自主余 189。[SYS30 签收](fayo-1149-signoff-76.json) 及 [原始采样和释放](fayo-1149-state-soak.json)。单实例 7202.01 秒、241 点，跨午休与开盘。编辑桌面和触控只读交替重载真实 C01，页面 P95 为 2146 毫秒，关闭后文件描述符由 25 降至 19，停服后进程、端口及临时目录均释放。仅签进程资源观测，未启用外部采集，不作生产满载稳定性结论。此前中断记录保留，未拼接计时。

下一步按来源拆分连续缺报的排队、熔断和冷却证据。已有 C12 及双宽异动轨迹读数不重复测。核对 15 秒正例及实际原生涨速覆盖，保留主源失败、无信号和不可判定的区别。

## 2026-12-22 · 重点行情实测与逆序隔离

回滚点 a6acc29c。计数同第 75 批。[C12 双宽实测](fayo-1149-focus-afternoon.json) 最近 128 批有 19 轮两源都无时窗内报价。相邻有数据的 2932 对最长 6243 毫秒，不能推定连续达标。主源熔断不算净救回。13:30 整轮 88 秒，5582 股满足基础十分钟要求。即时过期 4046，其中 127 条在生成快照后过期，全部拒绝。

三次时间逆序提示后复现了观察席位低价倒退形成假反弹。沿用已有原始时钟，早于已观察报价的包不再进入比较窗口。原始数据不改。[短窗实收及独立回放](fayo-1149-focus-order.json) 记录 1590 请求股次，实收 1589。84 股交换前两包的处理顺序，均拦截并在后续有效样本恢复。双宽异动轨迹原页面与提名核对，17 轮各 80 股，缺原生涨速全部保留待核。MD07、MD30、MD36 尚未签收。原始 JSONL 留在本机，用 verify-focus-order.cjs 按公开席位记录、提名记录顺序重算。

## 2026-12-22 · 午后实收与重点行情排队

回滚点 3863ce39，签收与剩余数同第 75 批。13:00、13:10 两轮分别耗时 29669、34022 毫秒，均覆盖 5582 股，缺涨速 5582。首轮主源失败，第二轮不推算主源净救回。三池均未取得候选行。双宽首轮及按实际发布时间重放见 [afternoon-base](fayo-1149-afternoon-base.json)。第二轮另有 105 股在生成快照后到发布之间过期，即时门禁全部拒绝。

原重点股相邻实收最长 53293 毫秒。限定重点请求主源重试和备用源等待总时长。备用源在原队列下一个可用时点可优先一次，随后按队首派发，不跳过冷却、熔断或并发限制。原始 5 秒调度、10 秒间隔上限与 15 秒报价门禁不变。新增 --focus-page 核对双宽 C12，verify-focus-publication.cjs 以原实测报告、名册和对应快照逐条复算。未以限时逻辑或测试代替实收验收。

## 2026-12-22 · 第 75 批模拟账本与风险证据

回滚点 f9e3ae5c。正式 813、候选 151、集成 115、开发 75、盘中 11、外部 64，共 1229，自主余 190。
C27 直达原主账户及审计，补操作类型。C28 以 12 月 21 日封板池 86 股原行业摘录预检、导入与防重。双账、风险版本及 14 个动作匿名和只读拒绝已核。无效结算仅新增拒绝审计，不改两份模拟账本。签收 FN040–042、FN044–046、RT078，详见 signoff-75。未将无效结算或控制样本计为 FN043 正式权益事件。未连真实账户。

## 2026-12-22 · C26 涨跌停标记与日档一致性

回滚点 0204cc9e。正式 806、候选 158、集成 115、开发 75、盘中 11、外部 64，共 1229，自主余 190。
市场观测与日档共用有效行，剔除冲突收益、零成交等不可比记录。涨跌停按两个方向分别核实全样本标记，有冲突则隔离。未提供标记不推算涨跌停。双宽三日和前版原输入、涨跌分布一致，未判定不签 12.a、13.a。见 limit-flags。
SYS30 在环境恢复后未见原进程，仅保留 2a053b75 的 57 点记录，见 state-interrupted。0204cc9e 独立重启长稳，完成须单段连续计时、真实读数与服务释放回执，不能累加两次。

## 2026-12-22 · C26 同批涨跌分布

回滚点 7b3d91e7。正式 806、候选 158、集成 115、开发 75、盘中 11、外部 64，共 1229，自主余 190。
C26 编辑端打开市场环境，收盘、盘中绑定回执和显式历史导入复用原宽度过滤。snapshot.historicalOnly 为 true 时仅描述，不赋评分、交易或训练权限。独立导入不被无关行情刷新清除，换文件、切身份与离开仍失效。名册缺失只影响下跌占比上下界，统计范围外保留原值。
12 月 21 日腾讯收盘双宽核实 5574/5582。FREE_DATA_v0 沪深未复权 2025 年 4 月 3、7、8 日依当日上市退市信息回溯，实收下跌占比 59.555%、98.186%、39.895%。4 月 8 日新股 603257 涨 386.8421%，按原区间单列。非北交所或完整历史名册认证，无首次可知时点。11.a 尚缺策略分母及恐慌抛售证据，FN111 待自然盘及独立评分，均未签。见 decline-entry、receipt-distribution。

## 2026-12-22 · 第 74 批市场时钟与收盘会话

回滚点 f89e925c。正式 806、候选 158、集成 115、开发 75、盘中 11、外部 64，共 1229，自主余 190。
FD132–137、FD149 见 signoff-74。11:29 至 11:31 自然时钟同页切换核实四入口，空档仍为空。另用 11:00 实收批次隔离时钟回放，收盘会话与快照日期独立，面板采集精确至毫秒。新增只读收盘摘要，10 条命中仅覆盖 26 股扫描，其他无档池不报零，FD150 待真实有效零条证据。未采集实机，不作自然收盘或全市场通过。

## 2026-12-22 · C20 原生四体系逐日回放

回滚点 2a053b75。正式 799、候选 164、集成 115、开发 75、盘中 12、外部 64，共 1229，自主余 190。
编辑入口与行情是否齐全解耦，仍按已认证状态和原服务端权限控制。FN116 从开发转待集成，未签。复用已核验的 FREE_DATA_v0 十股 90 日未复权档案，保留原交易状态和 ST 标记。此前仅显示前 500 行，现两个入口共享分页及逐项未判定依据。verify-native-entry.py 双宽实点 C20、原路由、36 页、回翻和导出比对，见 native-entry。900 根均缺收盘后可知时点，四体系共 3600 条未判定，不能推断为零命中或用于收益结论。未增加模型调用。

## 2026-12-22 · 冻结股票池基础价与面板采集时间

回滚点 5de6f058。数量同第 73 批。C03 量化、竞价、盘中强势共享原工作台的基础价判定和过期处理。指数等缺失时，已认证的状态仍保留会话与面板，供独立报价核对。即时行情缺失时只显示符合原门禁的 10 分钟观察价，不得用作即时确认。四入口分列面板采集毫秒时点，缺失显示未提供。
verify-frozen-base.py 用 11:00 真实快照和本地日线在隔离时钟回放，原 GET 仅判定 26 股，10 条入选记录双宽逐笔核对，过期清空。见 frozen-base 和 clock-fields。非自然盘即时验收。上一提交 CI 14 通过、11 跳过。

## 2026-12-22 · 第 73 批盘中扫描调度

回滚点 7879ddbc。正式 799、候选 164、集成 114、开发 76、盘中 12、外部 64，共 1229，自主余 190。
10:56 同名册十批 5582 股，研究在途且有积压的第七批排队 0 毫秒、执行 153 毫秒。实际双宽 C01 回执同版。复核预算与即时门禁，按原范围签 SYS08、SYS12。详见 live-pressure。11:00 触控量化池六行缺三条当前报价。腾讯相邻实收最长 12850 毫秒，双源同名单 66 批窗口中有 19 轮无时窗内报价。FD182、MD36 未签。

## 2026-12-22 · 第 72 批全市场覆盖报告

回滚点 2731ed16。正式 797、候选 164、集成 114、开发 76、盘中 14、外部 64，共 1229，自主余 190。
REPORT05 从集成转正式。验收包 scan-coverage.csv 从原始证据生成，verify-scan-report.py 独立逐股复算后锁定输出摘要。两次隔离进程共四轮，10:30 本地拒发导致 1982 股未取得，10:50 主源熔断，备用净救回未知。覆盖率按原名册，15 秒仅作发布诊断。签收范围仅限报告，不改变 MD13、MD15、MD16、MD36 及策略验收。盘中采集可指定 --pool-get --mobile-first 优先补核窄屏。

## 2026-12-22 · 盘中两轮、量化池与空轮

回滚点 f925e824。数量沿用第 71 批，未追加签收。10:40 与 10:50 自然采集相隔 600005 毫秒，原名册、快照、落盘和消费版本均核对。每轮 5582 股十分钟报价有效，均缺涨速。首轮主源失败，次轮熔断未派发，不推算净救回。10:40 双宽抽屉核发布时效，量化池桌面 6 股原报价、价格分栏及 GET 同版，390 未取得合格整卡证据。见 pool-session。原始快照留在隔离目录。

重点相邻实收最长 11061 毫秒，超过上限。历史窗口只比较相邻有报价的记录，本轮不能推断缺多少空轮。新诊断仅在同次请求、公开名单相同时分列两源均无有效报价的批次，采集脚本保留空轮和超时，待新自然盘核验。--pool-get 须配合 --live --skip-lock，记录缺报价、过期和错版，不做重算。未调高请求频率。
C01 区分页面收件与后台采集，移除真实模式演示提示和模拟失败按钮。四组页面实核见 refresh-entry。

## 2026-12-22 · 第 71 批状态与诊断

回滚点 9043327a。正式 796、候选 164、集成 115、开发 76、盘中 14、外部 64，共 1229，自主余 191。
无指数、板块和情绪时继续显示已认证的状态日期与权限，行情照常报缺。不新增请求。原四入口桌面与窄屏、编辑与观看实核，临时配置版本 0 更新至 1，观看不可见。签 FD151。复用六组 UTC 原值及断线清空验证，按用户免实机授权签 FD003。FD007 仍缺实收证据，FD132–136 仍待跨时段核对。详见 signoff-71 和 state-entry。

## 2026-12-22 · 全市两轮与重点股时效

回滚点 4836d56a。状态数沿用第 70 批。原调度下 10:20 与 10:30 两次采集起点相隔 600000 毫秒，落盘消费版本均一致。第二轮腾讯第七批为 admission-held，实收 3600，缺 1982。两轮涨速均缺失。FD182 原 GET 与 000678 原始报价同版，浏览器调用原报价投影核 15000/15001 毫秒，尚未取得实盘整卡双宽证据。见 fayo-1149-scan-storage.json。

原重点股回执实收最长 16038 毫秒。采集脚本现保留全程超时，禁止较早有效样本掩盖超时。检测中心区分不足 5 秒、5–10 秒与超过 10 秒。重点任务改为按实际启动时刻安排下一次，等待本轮结束，超过周期不补排旧任务，最短启动间隔仍为 5 秒。仅通过调度与边界测试，需新进程自然盘实测，未变更供应商额度或 15 秒确认限制。

## 2026-12-22 · 第 70 批共享模板

回滚点 c5fc96a6。正式 794、候选 166、集成 115、开发 76、盘中 14、外部 64，共 1229，自主余 191。
恢复桌面 C24 菜单入口，C24、C40 链接到同一证据工作台模板区。双向跨卡保存、重读、删除及再次进入验证见 template-entry，复用原拒绝及版本冲突证据。签收 FD090–095、RT072，不改变 UI10 或整卡状态。

## 2026-12-22 · 第 69 批 C18 只读资金研究

回滚点 335e950e。正式 787、候选 173、集成 115、开发 76、盘中 14、外部 64，共 1229，自主余 191。
冻结首页改为进入机会池读取，编辑成功后 60 秒内复用，观看不请求。复用原 monthlyFacts，分列研究模式、通知与交易权限。原采集器保存深交所 2025-03 与 04 两份公开月报，档案留在隔离目录。五只基金各自按相同跟踪指数核对环比及来源时钟见 fayo-1149-capital-readout.json。按 signoff-69 验收 FD096–100、RT067。原发布时间未知，不回填历史信号。C18 整卡仍缺五分钟资金实证。

## 2026-12-22 · 盘中发布时效归因

回滚点 802a979d。09:54:03 至 10:12:35 同名册仅观察到 09:59:29 一个新版本。主源失败，腾讯补回 5582 家，发布时 15 秒诊断 2312 家，208 家收到时超时、3062 家发布前超时。缺涨速 5582。原始文件留在隔离目录，摘要及双宽自然页与离线复验分列于 fayo-1149-published-age.json。刷新抽屉新归因行仅完成回放。不可据此确认连续达标或推断缺轮原因。后续同轮记录 /api/system/readiness 的持久化回执区分未派发、失败及未发布。MD13/15/16 保留缺口，未签收。

## 2026-12-22 · 第 68 批系统版本与源码授权

回滚点 8550f06b。正式 781、候选 179、集成 115、开发 76、盘中 14、外部 64，共 1229，自主余 191。
C33 分列页面与运行版本、部署提交。C34 仅核授权，取消卡片读取时隐式请求文件与完整源码，编辑可显式进入原工作区。双宽双身份 8 组核对，源码请求为零。详见 signoff-68 与 version-access。未做安装或更新声明。0967e74c 因 GitHub 限流中断的冒烟检查已由原工作流第 2 次执行通过。

## 2026-12-22 · FN111 盘中观测接线

回滚点 c606285e。研究桌「验证市场观测」复用已发布行情与交易所名册，只传版本、名册摘要、发布时间。服务端复核同日同时段、原始接收时间和 15 秒单股时效，按原值转 ISO 采集时间。错版、混传、过期批次拒绝，不触发抓取。保留显式导入与盘后档案。
09:40:11 真实批次隔离回放见 fayo-1149-market-publication.json。双宽 2316/5582，覆盖不足，未输出环境或权重。待自然盘页面联验与独立评分，未签收。原 1229 项互斥状态不变。

## 2026-12-22 · 第 67 批雷达接收与同名册补缺

回滚点 c2c2fb23。正式 779、候选 181、集成 115、开发 76、盘中 14、外部 64，共 1229，自主余 191。
[签收](fayo-1149-signoff-67.json) FD124–131、RT042、UI09。[双端设置](fayo-1149-receiver-fields.json) 由冻结入口进入既有雷达页，真实隔离存储。共享修订号与各身份独立关注及提醒分开，损坏档返回不可用时撤下旧代码，禁止保存，恢复后重读。未启用任何提醒。

[自然盘中三轮](fayo-1149-intraday-108.json) 分别覆盖 5582、2400、2400，后两轮实际重叠 1800。主源对照不足，未记录截断批的失败原因，不归因于特定供应商。后续采集保存逐批状态。重点股存在超过十秒间距，FD209 桌面重算超时，均未签收。FN029 另见第 65 批。

[MD13 原档顺序对照](fayo-1149-market-priority.json) 只调整下一轮同名册普通证券请求顺序，重点股位置、十分钟周期、限流、重试和时效不变。等长前缀中待补代码由 600 增至 2400，不将离线顺序视为实际补回。待新版连续盘中验证。原始大档留在私有目录。上批 GitHub commit-status-coverage 报安装级 API 限流，不视为通过。

## 2026-12-22 · 第 66 批 C12 行情质量

回滚点 0016214e。正式 769、候选 191、集成 115、开发 76、盘中 14、外部 64，共 1229，自主余 191。

MD05 [签收](fayo-1149-signoff-66.json)。检测中心 → 诊断明细复用 focus-receipt，同一诊断回包，无额外请求。[重点三股](fayo-1149-focus-page.json) 与 [单源未知](fayo-1149-focus-single.json)、[双源比较](fayo-1149-focus-comparison.json) 分列。云端既有代理环境使用 Node 22.24 的 NODE_USE_ENV_PROXY=1、NODE_USE_SYSTEM_CA=1 启动 verify-focus-comparison.py，保留 TLS 校验。新浪沿用公开行情请求头。600519 腾讯、新浪同刻同价，东财 302 拒绝。MD06、MD08 仍缺真实连续调序和上游独立性证据。403/429 物理拒绝与冷却期本地拒发分列，不增加重试。

09:40 第二轮同名册仅 2400/5582，缺 3182。待核原始缺口和轮间恢复，禁止拼接第一轮。原隔离采集仍在进行。

## 2026-12-22 · 第 65 批冻结持仓快捷锁仓

回滚点 1c541bf9。正式 768、候选 191、集成 116、开发 76、盘中 14、外部 64，共 1229，自主余 192。
FN029 在“持仓 → 静默 · 锁仓”接原 lock 接口，空簿直接进入核对，有持仓时保留原状态切换。两种操作均绑定资产簿版本。09:30 原 Nova 回读超时仍保留，未在该簿重放。独立空簿于自然盘中完成 [桌面新增、触控保留成本及观看拒写](fayo-1149-quick-declaration.json)。viewDenied 记录拒写时的 HTTP 状态，业务层拒绝且股数未变。见 [签收](fayo-1149-signoff-65.json)。不涉及真实账户或真实交易。

## 2026-12-22 · 第 64 批沪深两融与盘中分批回执

回滚点 702e591c。正式 767、候选 191、集成 116、开发 76、盘中 15、外部 64，共 1229，自主余 192。
[第 64 批](fayo-1149-signoff-64.json) 复用 [四卡双端原值](fayo-1149-margin-entry.json) 和 [分所勾稽](fayo-1149-margin175.json)，仅签 FD142–147。日频披露有采集时间，源报价时间为空。

MD15、MD16、FD137 共用分批回执，按同批名册、发布时点分列十分钟初筛和主备来源，个股确认仍限 15 秒。verify-1149-intraday.py 可用 --roster-root 复制并离线复核当日及前一期交易所原档，--checkpoint 单独保存中间观测。09:30 已在隔离空簿启动。[首轮](fayo-1149-opening-108.json) 53088 毫秒，双端同版核对名册及十分钟有效 5582，发布时十五秒可用 2586。主源熔断无对照，原批次缺涨速 5582，不能算全策略有效。后续定向补读另核，未完成记录不作签收依据。FN029 原入口写入后回读超时，禁止盲重放。

## 2026-12-22 · 第 63 批扫描列表往返

回滚点 a1dd0493。正式 761、候选 197、集成 116、开发 76、盘中 15、外部 64，共 1229，自主余 192。

冻结入口从扫描行打开个股曾导致浏览器返回离开应用。历史记录仅存随机导航标识，不存行情或账户。原页面按证券、会话角色、快照、列表及开市截止核对前进恢复。切池后拒绝旧详情。verify-frozen-return.py 复用 12/21 三目录原档及隔离盘前显示时钟。桌面编辑和触控观看对照真实回包，40 行筛至 24，展开收起 600797，返回后核对原滚动和完整列表。见 [操作记录](fayo-1149-frozen-return.json) 和 [第 63 批签收](fayo-1149-signoff-63.json)，仅 ACT02、ACT04、ACT07。已进入当日竞价，旧批候选包比较用 verify-upgrade-replay.py --preopen-replay 在隔离进程重放，回执标记 replayClock。未计自然盘中。

## 2026-12-22 · 盘前上一交易日股本复算

回滚点 c958a334。正式 758、候选 200、集成 116、开发 76、盘中 15、外部 64，共 1229，自主余 192。未新增签收。

盘前按当天时钟过滤导致 12/21 收盘复算整段缺失。现仅允许服务端指定的同档只读交易日，跨日须有未到的下一开市时点。verify-exchange-turnover.py 以真实 12/22 盘前时钟在 / 和 /m 核对 18 页北交所名册及 360 只报价，原市场总览一致。350 相符、10 不同，不改原报。09:15 边界、交易中、无截止、错日及非只读均拒绝。见 [盘前记录](fayo-1149-turnover-rollover.json)及 [逐项差异](fayo-1149-bse-turnover.json)。沪市名册无股本列，未据市值反推。

## 2026-12-22 · 分钟原档跨进程恢复

回滚点 024036c9。正式 758、候选 200、集成 116、开发 76、盘中 15、外部 64，共 1229，自主余 192。未新增签收。

复用 minutes-v1 存储，目录及迁移见 [行情继承](fayo-1149-kline-windows.md)。verify-frozen-minutes.py 输出路径 --restart 用上批相同 FAYO_MINUTE_RAW。第一实例读取一次新浪原始字节，第二实例换程序目录并禁用分时来源，双端 5、15、30、60 分钟完全一致，0 次请求。最终 [回执](fayo-1149-minute-restart.json) 两个文件合计 1936 字节，摘要及修改时间不变。30 项回归和 2 项新增对照通过。未签盘中断档修复或全市场覆盖。

## 2026-12-22 · 冻结图表七档接入

回滚点 4b83f19b。正式 758、候选 200、集成 116、开发 76、盘中 15、外部 64，共 1229，自主余 192。未将单股回放升级为全市场或整卡签收。

复用 stock-chart-periods 和原 /api/kline。周起点与原图表共用，保留年 K。仅点击分钟档时按股和已收盘交易日请求，未复权分钟不叠加日线标注。原新浪备用源需独立日线交叉核验，现传入当前已核收盘档，参照变化时分时缓存失效。服务端原成功缓存 15 分钟、空值及失败 30 秒。未启用手机全库下载。

[双端证据](fayo-1149-frozen-minutes.json)使用恒瑞医药 12/21 新浪原始响应及腾讯收盘参照，1440 编辑、375 触控观看共读一次。FAYO_MINUTE_RAW 指向独立行情目录 minute-replay/600276-20261221.raw，verify-frozen-minutes.py 在隔离实例仅回放供应商原字节和原收件时钟。错日为负控。35 项增量测试通过，修正旧测试缺失末页连续性凭据的样本。原日月年双端回执逐字一致。未覆盖全市场分钟持久化、全天候供数或自然盘中。

## 2026-12-22 · 第 62 批冻结图表交互

回滚点 480de8f7。正式 758、候选 200、集成 116、开发 76、盘中 15、外部 64，共 1229，自主余 192。

月、年 K 点选曾固定标日线。现沿用当前周期和复权来源，并展示聚合样本区间。verify-frozen-periods.py 使用 12/21 三目录原档（ths-close、tx-paging、supplement），1440 编辑及 375 触控观看从首页查询恒瑞医药，月线中断清旧，重试后核对日月年量价。年线仅 5/29 至 12/21，未按全年计。[实测](fayo-1149-frozen-periods.json)及[签收](fayo-1149-signoff-62.json)限 ACT06、ACT10、ACT16。未替代七档供数及浏览器历史恢复。

## 2026-12-22 · 第 61 批 C36 本机偏好

回滚点 0967e74c，前批 select 与 commit-status-coverage 因 GitHub API 限流失败。正式 755、候选 203、集成 116、开发 76、盘中 15、外部 64，共 1229，自主余 192。

冻结入口曾只切换当前页面，重载丢失。现复用 fayo-ui-theme-v2，auto 对应 system，未设置时保留默认深色。verify-frozen-theme.py 通过原账户菜单核实双宽双角色的三个按钮、重载与配色响应。待授权列表查询单列，无偏好外发。见 [实测](fayo-1149-frozen-theme.json) 和 [签收](fayo-1149-signoff-61.json)。仅免实体手机，不声明跨设备同步。

## 2026-12-22 · 补读与收盘扫描统一选源

回滚点 a60ca2fd。正式 754、候选 204、集成 116、开发 76、盘中 15、外部 64，共 1229，自主余 192。前批 commit-status-coverage 遇 GitHub API 限流，未计通过。

原先腾讯目录优先时清点误报腾讯 79、同花顺 4。补读与正式扫描现共用 selectHistory，排队期间重新检查已到档日线，写入碰撞时复核首份原件并清理临时文件。4 项补读测试通过。用 verify-shared-backfill.cjs 对 12/21 原件（前日 12/18）交换前两目录验证，均复用腾讯 74、同花顺 9，未下载，错误身份原件隔离。verify-two-scan-routes.py 逆序回放桌面编辑、触屏只读均 40 命中、79 评分。快照含来源目录索引，两次快照及行摘要不同，业务汇总与排名区间一致。见 fayo-1149-history-precedence.json。仍缺 2948 只日线，保留供应商限流暂停，未按全量签收。

## 2026-12-22 · 全市场两日换手排名边界

回滚点 d4f346c1，前批 CI 14 通过、11 跳过。正式 754、候选 204、集成 116、开发 76、盘中 15、外部 64，共 1229，自主余 192。未新增签收。

原排名最差位置漏计 8 只未取得可比行情的名册成员，可能影响规则一前百判断。现用完整名册减已取得的两日换手数计算未知数量。两端拒绝与名册不符的排名区间。verify-two-scan-routes.py 使用 12/21 名册及 ths-close、tx-paging、supplement 三目录，逐行核对 40 命中与 79 评分。展示的 7 只具备排名证据的证券，两端区间上限均扩大 8 位。修前修后该批命中、分数和未判列表相同。26 项增量测试通过。见 fayo-1149-turnover-roster.json。只有 9/5582 只有两日换手，2948 只缺日线，尚无全覆盖证据。

## 2026-12-22 · REPORT03、04、13、14 验收包核验

受测与运行版本 9f0907b495cd9f92468bf33b2d06f9a8d8bf2e41。本批只更新验收工具与归档，未改变运行系统。正式 754、候选 204、集成 116、开发 76、盘中 15、外部 64，共 1229，自主余 192。无新增签收。

旧校验器在内存副本中放过等总数状态调换、签收依据变更。现用本地导出器从指定提交重建原件和清单，逐文件比较解压内容，忽略压缩时间。验收时运行 `python V6_BO/scripts/verify-1149-export.py 包路径 预期完整SHA`，需对应 Git 对象、与导出时一致的第一父链记录及兼容导出器。省略预期 SHA 只核对包内声明版本。verify-export-integrity.py 同参数执行五项反例，见 fayo-1149-export-integrity.json。证据完整性不等于产品全量验收。

## 2026-12-22 · C23、C37 共用逐股冻结证据

回滚点 108b50e6，前批 CI 14 通过、11 跳过。正式 754、候选 204、集成 116、开发 76、盘中 15、外部 64，共 1229，自主余 192。FD155–158 开发转待集成，无新增签收，累计字段仍为 270/297。

沿用次日成绩单的交易日输入与原 GET。C23 可展开全部冻结入选，C37 行详情同口径显示代码、冻结编号、原价及按 days 匹配的五期限。改日撤回两处旧值并作废在途读取。平盘与不足显示精度的小幅变动分列。verify-review-entry.cjs 用隔离工程冻结样本覆盖双宽、平盘、冲突、移除原价及窗口、换日清除。verify-learning-entry.py 复验无冻结记录与权限，详见 fayo-1149-review-cohort.json、fayo-1149-review-empty.json。55 项增量测试通过。待真实事前入选、独立目标日和公司行为资料，历史价格窗口不能代签。

## 2026-12-22 · C25、UI12 双通道设置入口与回执

回滚点 5f4e4bee，前批 CI 14 通过、11 跳过。正式 754、候选 204、集成 112、开发 80、盘中 15、外部 64，共 1229，自主余 192。无新增签收。

冻结页从 C25 单独读取通道配置，只投影验证过的掩码和状态。变更前进入原设置页再次读取。保存、候选确认、停用及自检按操作核对通道、版本及阶段，写入后比对两路掩码、配置和签名状态。verify-channel-entry.py 在隔离实例用浏览器双宽实测未配置、取消、503 清旧和恢复，观看 403，无通道写入或外发。见 fayo-1149-channel-entry.json。原服务写入只在本地传输替身中验证，不作真实送达证据。关联增量测试 141 项通过，含修复测试上下文漏载 poolScope 后单项复验，新增重启清除旧池断言。

## 2026-12-22 · C07、C25 设置读写，第 60 批签收

回滚点 d04d271c，前批 CI 14 通过、11 跳过。正式 754、候选 204、集成 112、开发 80、盘中 15、外部 64，共 1229，自主余 192。见 fayo-1149-signoff-60.json，签收 FD259–FD268。

普通提醒额度 0 关闭助理普通提醒，同步到 pushDailyMsgs 的 0 表示该消息总额不限。保存前提示联动范围，今日外发统计与普通提醒上限分开。保留服务端原规则。两卡共享同一配置版本，POST 核对服务端静默、额度、冷却，再同版 GET 比对。verify-push-policy.py 核对双端实际保存和缺字段对照，verify_start216.py 核对观看隔离及 409，见 fayo-1149-push-policy.json、fayo-1149-policy-start.json。49 项增量测试通过。未实发，UI12 其余写链和通道实收不在本批。

## 2026-12-22 · 申报持仓估值，第 59 批签收

回滚点 98946602，前批 CI 14 通过、11 跳过。正式 744、候选 214、集成 112、开发 80、盘中 15、外部 64，共 1229，自主余 192。见 fayo-1149-signoff-59.json，签收 FD101、FD102、FD105、FD106。

申报展示读缓存时复核 15 秒报价，过期撤下实时仓位及依赖总仓位的加仓建议。冲突缺价不合计。增量测试 47 通过。verify-holding-valuation.py 默认及 --pending 分别验证双端估价与桌面冷启动同版重读。见 fayo-1149-holding-valuation.json 及 fayo-1149-holding-pending.json。历史估价不授予交易权限。FD104 等待盘中非零仓位实测，未签整卡。

## 2026-12-22 · FD113 申报持仓静音，第 58 批签收

回滚点 c02901f7，前批 CI 14 通过、11 跳过。正式 740、候选 218、集成 112、开发 80、盘中 15、外部 64，共 1229，自主余 192。见 fayo-1149-signoff-58.json。

冻结版静音使用申报版本，按布尔 POST 回执及独立 GET 确认。失败待核，刷新后再操作。申报持仓静音包含该股手工巡检提醒，其他账户规则独立。verify-holding-mute.py 使用隔离申报和腾讯历史原价，核对三卡静音与恢复、四次过期版本拒绝、缺值和字符串回执。未外发，未签整卡。见 fayo-1149-holding-mute.json。

## 2026-12-22 · C07、C08、C09 申报资产与风险边界，第 57 批签收

回滚点 71471886，前批 CI 14 通过、11 跳过。正式 739、候选 219、集成 112、开发 80、盘中 15、外部 64，共 1229，自主余 192。FD103 和 FD107–112 见 fayo-1149-signoff-57.json。

原表单按正幅度录入，统一使用 account-readout.mjs 展示申报资金、带符号的风险边界及非券商、不可交易标识。零、缺值与权限未核对分开。verify-declaration-terms.py 隔离实例桌面配置非零后，按 12 月 21 日腾讯 600276 收盘价手工申报 100 股，再用触摸浏览器核对、保存零值。两个入口逐卡核对，原始回执和缺字段对照见 fayo-1149-declaration-terms.json。正式簿、风险逻辑、默认阈值均未变更。未签估值和整卡。

## 2026-12-22 · C07、C08、C09 手工巡检，第 56 批签收

回滚点 a50e0069，前批 CI 14 通过、11 跳过。正式 732、候选 226、集成 112、开发 80、盘中 15、外部 64，共 1229，自主余 192。FN032、FD114、FD115 见 fayo-1149-signoff-56.json。

冻结版与详细工作台共享 account-write.mjs 巡检回执校验。只显示 POST check 服务端 time、fired，零触发不代表安全，不代表实发。回执不完整时撤下旧结论。verify-frozen-inspection.py 和 verify_check76.py 在独立空申报簿、无接收通道下核对两宽度与三卡，真实请求与浏览器缺值对照分开。UI12 仅补巡检部分，未签整卡及通知。

## 2026-12-22 · POOL01、POOL10 撤回与共振投票

回滚点 595ddb21，上一批 CI 14 通过、11 跳过。正式 729、候选 229、集成 112、开发 80、盘中 15、外部 64，共 1229，无新增签收。

服务端与浏览器统一排除撤回、冲突及原时钟矛盾行。共振仅撤销无效票，风险观察与入选分开。重点原记录全部失效时数量未判定。冻结页面在报价未变而判据变化时重读两池。测试隔离上下文补载生产 participationQuotes 函数，无实发。

verify-pool-withdrawal.py 使用 12 月 21 日腾讯历史样本 002045、002724，经原 dashboardView 生成两版，受控替换隔离 /api/state 的候选行和重点计数。桌面编辑及触摸只读在两池验证 2→1→2，见 fayo-1149-pool-withdrawal.json。只证明撤回与恢复，不作为实际盘中入池签收依据。

## 2026-12-22 · SYS22 自选配置中断与恢复

回滚点 dde846af。正式 729、候选 229、集成 112、开发 80、盘中 15、外部 64，共 1229。SYS22 保留待集成。无新增签收。

自选复用原单写者设置存储，暂存后替换前再次核对原文件字节和有无，超出读取上限拒写。保留原格式和路径。该校验不能替代跨进程写锁。watch-commit-recovery.test.js 覆盖并发文件变化、超限和四个 SIGKILL 时点。相关 25 项通过。verify-watch-recovery.py 复用第 55 批名单，备份后中断冷启动读回 20 只，替换后中断重读 19 只，原页面继续删除读回 18 只。见 fayo-1149-watch-recovery.json。无通知，未模拟物理断电，不能据此签收全系统恢复。

## 2026-12-22 · C07 与 C38 自选配置，第 55 批签收

回滚点 5519e9d5，前批 CI 14 通过、11 跳过。正式 729、候选 229、集成 112、开发 80、盘中 15、外部 64，共 1229，自主余 192。FD159–166 与 RT016 见 fayo-1149-signoff-55.json、watch-capacity 实测及 verify-watch-capacity.py。

编辑身份在原页面增删自选，价格条件由 C38 保存，POST 后独立 GET 逐项核对再展示。桌面和触摸浏览器核对 20 只真实档案股票，超限拒绝、异常回读清空及手动恢复通过。未启用模拟的涨跌幅、量比、评分订阅或预览。未发送通知，未签整卡、触发及送达。

## 2026-12-22 · C06 日线原始字段与分页，第 54 批签收

回滚点 c6fdf359，前批 CI 14 通过、11 跳过。正式 720、候选 238、集成 112、开发 80、盘中 15、外部 64，共 1229，自主余 192。授权签收 FD024、FD027、FD028、FD032，见 fayo-1149-signoff-54.json。未签整卡。

原股票研究面板对连续性回执缺少翻页标志、末页游标异常改为拒绝拼接并允许原游标重试。日线逐根保留原始股数，金额区分实报与估算，单位或方法冲突局部隔离。verify-daily-cursor.py 和 verify-daily-rejections.py 使用独立行情目录 page88/688008.json（腾讯 fetchKlineTx 250 根）与 ths-close/600276.json（140 根），绑定代码及原件摘要。两端各逐根对照 390 根，688008 翻页 240 加 10，断网和错版等拒绝单独记录。390 为触摸浏览器，按用户授权免手机实机。

FD025 还缺真实零成交额。MD21 仅补充了科创板日线，未签逐笔。原始大文件保留在独立行情目录，提交仅含校验脚本、精简回执及签收记录。

## 2026-12-22 · MD21、MD24、EV06 成交量与换手基准

回滚点 414993c8，前批 CI 14 通过、11 跳过。正式 716、候选 242、集成 112、开发 80、盘中 15、外部 64，共 1229。自主余 192。MD24 已转盘中待验，本批未签收。

个股和命中快照同用 volumeStats.avgTurnover5，前五个完整交易日均换手率单列，缺日不补零。冻结摘要绑定当前选股原报价和接收时间，只显示 15 秒内的盘中量比，晚到历史限同日收盘复算。K 线点读以 volumeShares 计股，报价与日线分源保留。策略阈值与容差未改。

见 fayo-1149-volume-readout.json。verify-volume-readout.py 在 12/21 同批 600276、600410、600797 桌面编辑与触摸只读核对腾讯原手数、同花顺原股数、五日分母及两种倍数。下一次 verify-1149-intraday.py 新文件 --live --switch 复用 ACT13 的真实页面、日线和报价，按原报价时分秒剔除午休复算 MD24。MD21 仍缺科创板逐笔原量，MD23 仍需独立流通股本时点，不以换手倍数替代。

## 2026-12-22 · ACT13、EV06 冻结图表标记与跨股校验

回滚点 429d2305，前批 CI 14 通过、11 跳过。正式 716、候选 242、集成 113、开发 80、盘中 14、外部 64，共 1229，自主余 193。本批无新增签收。

冻结首页原先未消费 /api/kline-marks 的 algo.buy、t、lock。改为一次选股复用标记，逐日核对同股同源、历史接收时间、复权、末根 OHLC 和收盘批次。缺证保留日线并提示标记待核。模拟盘层不混入算法标记。分析、新闻及图表回执核对证券编号。

见 fayo-1149-chart-marks.json 和 chart-retry.json。12/21 原收盘档 600276、600410、600797 各 60 根日线，独立按原 4% 振幅规则重算，桌面编辑、390 触摸只读各点击 7、47、28 个做 T 区间。无真实买点或锁仓标记样本。错股拒绝、迟到不回跳、重试恢复已核。EV06 仍待其余复盘结论与图表。ACT13 按授权免实体手机，已有原三股延迟响应证据，待自然连续竞价运行 verify-1149-intraday.py 新文件 --live --switch，双宽顺序读取 600276、601777、600877，不人为延迟，仅收同交易段有效原始报价和图表。

## 2026-12-22 · SYS08、SYS12 扫描排队与风险专位

回滚点 0aab58d1，前批 CI 14 通过、11 跳过。两项转自然盘中待验，未签收。正式 716、候选 242、集成 114、开发 80、盘中 13、外部 64，共 1229。自主余 194。

同一版行情分别绑定快照采集及发布时点，FD137 与股票池不再要求两者同毫秒，个股原始 15 秒门禁不变。逐批记录入队时研究档案待读、研究占用和风控专位。修正隔离测试未领取只读令牌导致与未登录请求重复的问题。

见 fayo-1149-scan-pressure.json。verify-scan-pressure.cjs 用 12/21 腾讯历史 5574 条受控回放，56 批均遇积压，过期全部拦截，未进入策略。后台占满时隔离空账风险读取 122 毫秒，无交易和写账，结束占用清零。实际 muse-live.html 注入回放生成的 dashboard 与采集回执，编辑 1440 和只读 390 均展开同版 56 批。该结果不代表盘中吞吐或实机。下一步 verify-1149-intraday.py 在自然连续竞价采同名册同版积压和策略首读，核对完整覆盖、排队及饥饿后再验收。

## 2026-12-22 · MD14 分页补采与发布回执

回滚点 0899f1c7，前批 CI 14 通过、11 跳过。MD14 由待集成转盘中待验，未签收。正式 716、候选 242、集成 116、开发 80、盘中 11、外部 64，共 1229。自主余 196。

短页补读遇排序漂移时，旧逻辑在 101 条对照中丢 1 条。现在按页保留本轮取得的代码并集，按证券维持原报价时点及冲突核验。页数、逐页覆盖和唯一代码数对平后停止补读。原限频和失败退避不变。

[离线回放](fayo-1149-page-repair.json) 用 verify-page-repair.cjs 读取 FAYO_DATA_ROOT 下 12/21 腾讯原始归一化行情，V6_CLOSE_HISTORY_DIR 依次用 ths-close、tx-paging、supplement。仅模拟分页窗口和原发布时钟，未请求东财。两次并发刷新只发布一次，56 页中 7 短页错位、24 空页、44 重复，只补这三页。重新打开临时快照后 5574 行与原件逐字段一致，复算与[双端原回执](fayo-1149-shared-history.json)同一快照，79 评分、40 命中。名册缺 8 只、缺历史 2948 只没有补造。

下一自然连续竞价沿用 verify-1149-intraday.py --live 的隔离流程。逐批时点保留补页轮次、首次出现证券数、同名册同报价发布时通过基础门禁数量。必须取得同页初读及实际补回，核对版本、名册、时点、逐批展示后再验收。离线回放不能证明自然盘中补回或全市场时效。

## 2026-12-22 · C03 洗盘、吸筹与动量市值边界

回滚点 0f14d43b，前批 CI 14 通过、11 跳过。正式 716、候选 242、待集成 117、待开发 80、盘中 10、外部 64。自主余 197。未新增签收。

[历史与对照分列](fayo-1149-cap-boundaries.json)。洗盘和吸筹复用 capTooSmall，40 亿含边界。盘中动量沿用 35 亿。先比较原值再展示，缺流通市值记未判定，已跟踪对象保留原复核，不绕过入池限制。原有 100、500 亿评分条件同样使用未取整值。

verify-wash-cap.cjs 读取原 12/21 腾讯 5574 行，独立复算量价通过 574 只，实际扫描剔除 75 只，含原先会把 39.99 亿舍入放行的 300096。未提供同日板块归属，499 只未判定，不能据此认定无命中。verify-wash-sectors.cjs 和 verify-momentum-speed.cjs 用隔离输入核对双宽读写及缺项。动量仍需真实 f22，洗盘仍需同日板块、资金及实际入选行，禁止用控制组签收。

## 2026-12-22 · 四指数身份第 53 批

回滚点 6c5bb8a7，前批 CI 14 通过、11 跳过。[签收](fayo-1149-signoff-53.json) MD31 从候选转正式。正式 716、候选 242、待集成 117、待开发 80、盘中 10、外部 64，共 1229。自主余 197。

腾讯 fetchIdxRt 和 C17 在填入展示名之前检查回包内码和可用名称，新浪检查源名称。显式交易日与报价日冲突的记录不入会话。首页投影先遍历全批去重及隔离冲突，再显示四条。78 项增量测试通过。

[历史回放](fayo-1149-index-disputes.json) 用 scripts/verify-index-disputes.py 离线重编码 transport-clocks 的腾讯回执，桌面编辑和触控只读依次核对首页和 C17。原批四条，另两组分别追加上证内码错配及同码错名，均保留其余三条。已有冻结快照会保留先前有效的带日期历史值，故各反例独立冷启动，不作实时、盘中主备切换或手机实机证据。MD07 仍待集成。

## 2026-12-22 · 报价冲突与共享扫描第 52 批

回滚点 47f7a41c，前批 CI 14 通过、11 跳过。[签收](fayo-1149-signoff-52.json) MD12 从待集成、SYS09 从候选转正式。正式 715、候选 243、待集成 117、待开发 80、盘中待验 10、外部阻断 64，共 1229，自主余 197。累计 64/68 路、270/297 字段，单轮 224。

[回读](fayo-1149-frozen-conflicts.json)覆盖冻结页编辑桌面和只读触控视口。分析和日线返回 quoteReview 冲突时清除争议报价，复用原研究页明细，保留历史蜡烛。verify-frozen-conflicts.py 在临时服务内重放 12/21 腾讯证券，重复 600036 核价 42.52，000586 另加同刻错价对照，旧包与缺收件时点的后包不能恢复。未改源档、成交量容差或盘中时效，未签 MD07。

verify_close_workers93.cjs 新增 --dec21 使用 scan-detail-chain 原批次；失去交易日后必须重新生成，旧对象不可复用。verify_timeout93.cjs 用同一批次、前交易日 12/18 和空板块输入。首次超时为隔离注入，重试同批计数一致，原候选 26 只均完成复读。

## 2026-12-22 · 研究权限及样本外分界第 51 批

回滚点 c3ca3722，前批 CI 14 通过、11 跳过。[签收](fayo-1149-signoff-51.json) C21 和 C30 从候选转正式。正式 713、候选 244、待集成 118、待开发 80、盘中待验 10、外部阻断 64，共 1229，自主余 198。累计 64/68 路、270/297 字段，单轮 224。

[研究权限](fayo-1149-research-viewer.json)双端通过。查看身份不再发起 C21、C30 私有请求，明确展示需要编辑权限。编辑端可读模型状态及两个任务监视器。复用原计算、跨页、取消及失败证据。移动为触控视口。

[原策略回放](fayo-1149-split-review.json)通过 verify-split-review.py 读取 verify-holding-history.py 提取的原始未复权面板。完整实验的 strategyComparison.scopeReview.splitReview 仅核原策略 T+1 开盘至 T+2 开盘估算。双端核 10 股 90 日四体系，4 月 15 日分界，样本内 2320、样本外 1200、跨界剔除 80。样本外另有 80 条末端窗口不完整。全部 3600 条均未判定，未生成估算。成本和亏损展示仅有隔离单测，STR11 仍缺真实成熟样本。未改变训练、权重或交易阈值。

## 2026-12-22 · 共享报价与 36 规则第 50 批

回滚点 f2a61ca1，前批 CI 14 通过、11 跳过。[签收](fayo-1149-signoff-50.json) MD11 从待集成转正式，C29 和 EV03 从候选转正式。正式 711、候选 246、待集成 118、待开发 80、盘中待验 10、外部阻断 64，共 1229，自主余 198。累计 64/68 路、270/297 字段，单轮 224。

[双端核对](fayo-1149-bound-rules.json)由 verify-bound-rules.py 与 verify-frozen-switch.py 取得。冻结页选股后，用 /api/analyze 的 currentQuote 核对日线和同股 C29 的证券、交易日、报价编号、价格、报价及接收时点。不同来源的日线价格与报价各自保留，不用容差合并同一凭据的矛盾值。600797 两端各 36 条 100 个判据，桌面错价、触控错收件时点均清空并可恢复，三股切换双角色迟到隔离通过。只验证真实历史收盘共享，未认证盘中时效或实盘选股。移动为触控浏览器。

## 2026-12-22 · C11 受理记录分页

回滚点 c10e7791，前批 CI 14 通过、11 跳过。正式 708、候选 248、待集成 119、待开发 80、盘中待验 10、外部阻断 64，自主余 199。此次未增加签收。累计 64/68 路、270/297 字段，单轮 224。

[窗口验证](fayo-1149-accepted-window.json)覆盖 / 与 /m。GET /api/push-log?n=200&only=accepted 按统一回执投影先核网关受理再截取，shown 为返回数，count 为全流水数。原 only=sent 和 sentToday 仍含未知外发，防重与限额未改。隔离构造前 200 条外发均未确认，两个入口仍找到更早受理 1 条，设备保持未确认。另核临时配对产生的本地流水、缺计数恢复与越权拒绝。31 项增量测试通过。首次并行计数检查末尾联合断言曾失败，拆分日志和调用断言后并行复测通过，单跑通过，原因未复现。无实发。C11、SYS24 和 FD017 仍缺对应真实回执，禁止用隔离记录补签。

## 2026-12-22 · 跨页身份与账户隔离第 49 批

回滚点 89d38950，前批 CI 14 通过、11 跳过。[签收](fayo-1149-signoff-49.json) SYS28 从待集成转正式，C13、C35 从候选转正式。正式 708、候选 248、待集成 119、待开发 80、盘中待验 10、外部阻断 64，共 1229，自主余 199。累计 64/68 路、270/297 字段，单轮 224 未变。

[隔离回读](fayo-1149-authority-isolation.json)由 V6_BO/scripts/verify-authority-isolation.py 生成。12/21 真实收盘样本 600797，100 股仅临时静默申报。两模拟账、通知日志及发布队列前后不变。冻结页 / 和 /m 收到同源身份替换后先清除私人内容，沿用权限变更的重新读取按钮，保留新会话，不重放操作。会话 HTTP 10 项通过，verify-session-transition.cjs 双宽迟到回包结果与原件相同。移动为触控视口。未接券商、实发通知或发布。STATE07 全链恢复仍待集成。

## 2026-12-22 · 板块池与同股证据第 48 批

回滚点 bde8ec77，前批 CI 14 通过、11 跳过。[签收](fayo-1149-signoff-48.json) FLOW01、02、04、05。正式 705、候选 250、待集成 120、待开发 80、盘中待验 10、外部阻断 64，共 1229，自主余 200。累计 64/68 路、270/297 字段，单次 224。

[同股链路](fayo-1149-scan-detail-chain.json)在桌面编辑与移动查看从市场概览进入 12/21 收盘扫描、六条件和独立评分，两池打开 600797，报价凭证相同。修复 /api/analyze 已通过收盘身份核对的技术位原因在十四条件被通用深度检查误标模拟，复用原分析路由校验。6/14 可判，编辑端 36 条中 35 条证据不足、1 条未命中，查看端无私有请求。仅签收四段原身份传递。FLOW03 尚缺自然盘发布、入池与冻结原件。

[蓄势与补涨](fayo-1149-board-hold.json)在来源更新和异步归组间拒绝旧归组，缺资金证据与真实非正净流入分开。持有上次结果时不展示成新候选或零命中，刷新无需重选。双宽以真实收盘空档加浏览器 held 负控验恢复。两池仍待同批真实正例、排除和风险。verify-board-hold.py、verify-scan-detail-chain.py 使用 FAYO_DATA_ROOT 及 V6_CLOSE_HISTORY_DIR，顺序 ths-close、tx。C24 同步补清编辑身份降级时的旧档案。

## 2026-12-22 · 多来源收盘日线、C26 与第 47 批

回滚点 441de704，上批 CI 14 通过、11 跳过。[第 47 批](fayo-1149-signoff-47.json)转正式 C05、ACT01、FN015、RT084。正式 701、候选 254、待集成 120、待开发 80、盘中待验 10、外部阻断 64。合计 1229，自主余 200。累计 64/68 路、270/297 字段，单次仍 224。

[收盘回放](fayo-1149-close-order.json)由 verify-close-order.cjs 读取 FAYO_DATA_ROOT 下 12/21 档案。此前 tx 目录在前会让收盘价乘成交量的估算挡住后续实报。现在按整份已验证档案择源，保留原始目录索引和摘要，换序批次标识不同。两种顺序的命中、评分、规则覆盖和解释一致。9 只可查实报中 5 只同时有估算。名册 5582、收到 5574、能评估 30、评分 26、命中 15，不能外推全市场。改单股金额的负控隔离该股，不以估算绕过冲突。

[切股](fayo-1149-close-order-pages.json)与[采集](fayo-1149-collect-scope.json)由 verify-frozen-switch.py 与 verify-collect-scope.py 读取 tx 在前、ths-close 在后的 V6_CLOSE_HISTORY_DIR，后者设置 FAYO_OBSERVATIONS 指向 session36/observations。C26 区分真正空档、身份错误和版本异常。600884 新浪 120 根未复权日线与前复权扫描独立。编辑实读，查看未发私有请求。板块关联及决策链成功回包、日线实报真零仍缺，未签 C26、FD025。移动仅为浏览器触控。

## 2026-12-22 · C24 研究档案与第 46 批

回滚点 3a0f732c，前批 CI 14 通过、11 跳过。[第 46 批](fayo-1149-signoff-46.json)将 C24、FN076、FN077、RT089 从候选转正式。正式 697、候选 258、待集成 120、待开发 80、盘中待验 10、外部阻断 64，共 1229，自主余 200。累计 64/68 路、270/297 字段，本批未扩大单次覆盖。

冻结入口按当前证券读取 view=archive，并核对 evidence-gaps 的证券和封存版本。独立短线工作台分列，证据冲突不拼接。编辑点击进入同股档案柜，查看不发私有读取。[双宽操作](fayo-1149-archive-entry.json)由 verify-archive-entry.py 使用 FAYO_DATA_ROOT 及 V6_CLOSE_HISTORY_DIR（ths-close 在 tx 前）产生。600276 是实际空档，002077 非空为[既有原件](fayo-1149-workspace.json)投影回放。偏好保存以后端写入应答后的读取为准，重载核对版本 1 和 2，分别为 20 日和 5 日。错股、错版为拒绝测试。仅按授权免手机实机，预测封存不代表成绩，未发通知。下批继续处理采集工作台与跨来源实际数据缺口。

## 2026-12-22 · C03 收盘分页与第 45 批

回滚点 b0e5942b，上批 CI 14 通过、11 跳过。[第 45 批](fayo-1149-signoff-45.json)将 UI11、ACT05、C22、FN117 四项由待集成转正式，按授权仅免手机实机。正式 693、候选 262、待集成 120、待开发 80、盘中 10、外阻 64，共 1229，自主 200。没有将 C26 整卡、FN097 历史可成交、SYS42 全策略跨日或自然盘中时效一并签收。

收盘分页读取和个股跳转复核原批次、交易状态与下次开盘边界。冻结入口不再等待下一轮状态刷新才撤下收盘列表，切池取消定时器。跨开盘迟到响应修前复现，48 项增量测试通过。[双角色核对](fayo-1149-close-page-expiry.json)由 verify-close-page-expiry.py 读取 FAYO_DATA_ROOT 与 V6_CLOSE_HISTORY_DIR 下原腾讯日线，真实 13 行在 / 和 /m 核序，只控制浏览器时钟及响应送达。原 215 只分页、跳转返回、独立评分、双宽切表与异常格式证据各自留存，不合并分母。

## 2026-12-22 · C31 缓存成交额与第 44 批

回滚点 3ca5c450，上批 CI 14 通过、11 跳过。[第 44 批](fayo-1149-signoff-44.json)签收 MD20 同口径前收与 MD33 收盘日线来源、日期及缺值提示。正式 689、候选 262、待集成 124、待开发 80、盘中 10、外阻 64，共 1229，自主 204。

缓存研究沿用 dailyMeasureFields，保留原 amountUnit、amountMethod。cacheEvidence[].lastAmount 仅在实报时给出 yuan。旧磁盘版本仅允许同源、同刻、原行一致时补入缺失的口径，来源、时钟、已有数值冲突仍拒绝。未将估算写入策略。22 项相关测试通过。

* [双端内存及磁盘](fayo-1149-cache-amounts.json)用 verify-cache-workers.py 输出文件 腾讯目录 历史根目录复验。000586 估算未作实报，600884 同花顺 22578198 股、221017650 元。两宽各跑两只股票各五个策略，内存与磁盘结果核对一致。两条前复权账本均拒绝成交。
* [未复权原档](fayo-1149-cache-raw-check.json)由 verify-observation-cache.py 复核新浪 600884 共 120 根，缺原响应拒读。1 根当日、119 根后补。FN103、104、106、109 仍须连续当日证据和证券状态，未签可成交或收益。
* [前收复算](fayo-1149-daily-reference.json)由 verify-daily-reference.py 从保留的 tx、ths-close 目录对照原始行与 chartSeries，31 股 36 档 3951 组，36 个无相邻前收的首根保留未知。双角色原页面证据及跨日回看见签收附件。未上传原行情。

## 2026-12-22 · C26 冻结目录与第 43 批

回滚点 fe002cfd，前批 CI 14 通过、11 跳过。[第 43 批](fayo-1149-signoff-43.json)只签原文证据 FN084 和归档记忆 FN085 的编辑读取。正式 687、候选 264、待集成 124、待开发 80、盘中 10、外阻 64，共 1229，自主 204。

原 C26 → 数据采集 → 冻结板块关系实验增加读取冻结目录。编辑 POST /api/research/sector-capture-relations 仅传 directoryOnly=true 时只读日历末个交易日，复核原始市场快照、成员、派生档与身份凭据后返回目录名称、身份和版本，不返回成员或分析。原分析仍须单独明确选择 1–30 个 sectorIds。公共 BK 代码不猜配冻结 BS_ 行业。页面按交易日、时刻、分类版本和成员哈希核对所选目录，证据变化拒绝展示。共同有值天数不代表分类和成员始终可比。

66 项相关测试通过。[双宽工程验证](fayo-1149-sector-picker.json)由 verify-sector-picker.cjs 从 / 和 /m 实点，受控档案 24 日两组，核对选择、关系、权限和档案撤回。FN083 转待集成，RT082 继续待集成。当前可用档案缺原始同期成员、市场行情与对应归档，未用收盘摘录或公共目录补写。FN082 公共采集仍须有效目录与来源权限。

## 2026-12-22 · 洗盘板块证据与第 42 批

回滚点 46a1e38c，前批 CI 14 通过、11 跳过。[第 42 批](fayo-1149-signoff-42.json)签收 FN006 读取动作、FD253–258 编辑重算六项回执。正式 685、候选 266、待集成 123、待开发 81、盘中 10、外阻 64，共 1229，自主 204。

洗盘预筛、吸筹及深判共用归属与热度。涨停分组须同交易日且属于当前池。异步完成前、缓存复用和 GET 发布前重核涉及的板块，变化则撤下旧结果，GET 不触发扫描。收盘冻结逻辑保留。washCoverage.sectorGaps 按归属、热度、市场均幅细分，合计与 reasons.sector 一致时在原说明后另列。

修前复现旧分组和深判中换板两个问题。35 项相关测试通过。[隔离双宽](fayo-1149-wash-sectors.json)用 verify-wash-sectors.cjs 验证主动重算、冻结入口读取及归属变化后拒读。[原市场回执](fayo-1149-wash185.json)只记 128 只缺板块，无法还原细分。FD243、FD244、FD251、FD252 转待集成，下一步取同批行业成分、有效板块资金或涨停分组及真实深判入选行，核对名单和数量。缺证不作零命中。

## 2026-12-22 · 原生涨速时钟与第 41 批

回滚点 c32857d6，前批 CI 14 通过、11 跳过。[第 41 批](fayo-1149-signoff-41.json)仅签 FD236、FD237、FD239–242 的编辑重算回执。正式 678、候选 273、待集成 119、待开发 85、盘中 10、外阻 64，共 1229，自主 204。

原生 f22 同秒补齐不再受独立资金时间异常牵连。资金仍隔离。动量和大资金量价代理只接收在原行情发布时已到达的涨速凭据，基础研究和即时确认分别保留原时效。动量的 speedObservation 保留源值、独立接收时间、原始报价和涨速凭据编号，评分仍用原值。窗口未标定，不等同本地一分钟变化或 f11。

两个缺陷修前复现，105 项相关测试通过。[隔离双端](fayo-1149-momentum-speed.json)由 verify-momentum-speed.cjs 生成，使用受控输入和原扫描代码，直接零值、同秒补齐、迟到 1 毫秒与缺项分列。真实批次 [193](fayo-1149-momentum193.json) 与[原档回放](fayo-1149-momentum200.json) 仍有 164 只缺 f22。FD225、FD226、FD234、FD235 转待集成，须取得原生涨速的实际入选行和对应数量，不能以工程样本签收。

## 2026-12-22 · C03 三池原价与独立报价

回滚点 b356832b，前批 CI 14 通过、11 跳过。正式 672、候选 279、待集成 115、待开发 89、盘中 10、外阻 64，共 1229，自主 204。本批无签收。FD191、FD209 旧批真实重算分别有 403、16 只，但无有效独立即时价，转盘中待验。FD238 双宽已接，缺原生涨速与真实命中，待集成。

冻结入口原先把 currentCardObservation.quote 写成原记录价。现三池共用 independentCardQuote 与 projectCardPrices，单列观察价、出处与时点，失效不撤原价。[受控回归](fayo-1149-pool-price-split.json)由 verify-pool-price-split.cjs 生成，双宽编辑和移动查看三池分别核对，15 秒含边界，超 1 毫秒撤下。六次编辑 POST 分价通过，查看无重算。合成样本只验机制。verify-restored-matches.py 真实历史复跑与上批文件逐字节相同，test_1149_intraday.py 四项通过。

自然盘中在 V6_BO 内使用 python scripts/verify-1149-intraday.py 新证据路径 --live --pool-post。仅新隔离实例，每个新行情版本至多点一次，三池各两宽，不自动重发。双宽各自绑定原批，不混算。未取到同批报价、屏幕不匹配或缺行均保留待核。默认不启用重算，收盘不改时钟取证。

## 2026-12-22 · C03 六条件历史快照与第 40 批

回滚点 6cea71a4，前批 CI 14 通过、11 跳过。[签收原件](fayo-1149-signoff-40.json)覆盖 FN003、POOL02、POOL11。正式 672、候选 279、待集成 114、待开发 92、盘中 8、外阻 64，共 1229，自主 206。

[隔离回放](fayo-1149-restored-matches.json)由 verify-restored-matches.py 生成。修前旧档误标 ready · live，修后两端逐一核对 13 只实际收盘复算价格，旧格式缺分母明确提示。C03 命中依据和报价绑定原快照，翻页沿用原截止时间，跨快照从首页重读。另回放 quant186 同一 GET 保留字段，两端各核对 50 行并在到期后撤下。pool-expiry.test.mjs 新增边界测试通过。

目录与分页沿用原双角色证据。收盘 215 只、基础研究不同批次 403 和 429 只分别核对。不能据此签 FD176 范围完整、SYS42 全策略跨日或 MD30 全部时效。实体手机未验证。

## 2026-12-22 · C23 同日复盘与学习入口，第 39 批

基线与回滚点 1a629534，前批 CI 14 通过、11 跳过。[签收原件](fayo-1149-signoff-39.json)覆盖 FD152–154、RT012、RT026。正式 669、候选 282、待集成 114、待开发 92、盘中 8、外阻 64，共 1229，自主 206。

[双端记录](fayo-1149-learning-entry.json)由 verify-learning-entry.py 在隔离服务生成。C23 无冻结名单仍显示学习进度，进入 C37 沿用原交易日。两端均核对独立查阅时间、断线后恢复、取消不提交、确认仅一次。两项 C23/C37 定向测试通过。390 宽为触屏浏览器。FN099 转待集成，空库未补采、无新增成熟标签。下一步需原始事前信号和独立目标日行情，不能用历史副本代替。

## 2026-12-22 · C22 评分回执与第 38 批签收

基线及回滚点 fe7cbef2，前批 CI 14 通过、11 跳过。[第 38 批](fayo-1149-signoff-38.json) 签 FN019、RT079、UI08。正式 664、候选 287、待集成 113、待开发 93、盘中 8、外阻 64，共 1229，自主 206。

停止本页等待后保留已收到的任务编号。保存与恢复时校验四个评分段的分母、事件率及前 30 条样本归属、日期和重复。高分段明细截断后只核对可行范围，不据此推算缺失事件。9 项 HTTP 测试通过，新增异常保护修前复现。

verify-score-entry.py 对照[单股原档](fayo-1149-score-identity.json)与[九股收盘](fayo-1149-score-close-identity.json)。历史评分 39 样本 1 事件、351 样本 26 事件，分别核对 30 份明细。九股原档哈希和评分分段不变，新批次 709970ba46658b12f6a65b7a。均为历史频率，未验证可成交收益、全市场历史成分或手机实机。研究取消与账户权限按原范围复用已有证据。

## 2026-12-22 · MD07、MD12、MD21 模拟盘报价顺序与昨收

回滚点 c05f6d9d，前批 CI 14 通过、11 跳过。报价缓存、全市场及估值同刻比较与成交输入共用昨收解析。保留原始十进制文本，拒绝布尔、数组、十六进制等隐式转换。同刻同价兼容的缺项重试不挤掉完整原包，不拼接字段或刷新时间。更新时点仍取代旧包，冲突须更晚报价恢复。未改交易阈值、历史流水或 15 秒门禁。

[历史回放](fayo-1149-paper-quote-order.json) 用 node V6_BO/scripts/verify-paper-quote-order.cjs 指定 fayo-history/2026-12-21.json 和新输出路径。腾讯 5574 行原始昨收及成交量核对，4958 手单位、616 股单位，全数不可交易不可通知。冲突、迟到、稀疏和数字文本均为副本工程对照。三个新增用例修前失败，修后增量 137 项通过。待自然盘中切源及科创板逐笔原量，未将日终汇总认作逐笔。无新增签收，状态沿用第 37 批。

## 2026-12-22 · C03 两池时效与第 37 批签收

回滚点 591871ba。[正式批次](fayo-1149-signoff-37.json) FD227、228、230–233、245–250。正式 661、候选 290、待集成 113、待开发 93、盘中 8、外阻 64，共 1229，自主 206。

冻结双端及原入口共用服务端初筛有效期。动量混合命中和洗盘结果到期后清除整批，恢复可见时重查时效，冻结归档保留。动量逐股缺项在原回执展开，零新增请求。[双宽原件回放](fayo-1149-pool-expiry.json) 核对 164 只缺涨速及洗盘 128 只缺板块，过期重读拒绝。40 项增量测试通过，verify-mixed-expiry.py 隔离注入命中确认两个入口撤下旧卡，仅属工程验证。

本批只签 GET 元数据，未将历史重放、工程注入作为自然命中或即时核价。动量与洗盘均待真实正向候选、完整范围零命中、自然时段重算。未测实体手机。

## 2026-12-22 · C03 竞价开盘依据与第 36 批签收

回滚点 d870aba2。[第 36 批](fayo-1149-signoff-36.json) 正式签收 FD196、198、199、203。正式 649、候选 302、待集成 113、待开发 93、盘中 8、外阻 64，共 1229，自主 206。

冻结首页与 /m 在竞价回执内展示逐股原始开盘观察，观察与保存分列，不替换后续行情，不增加请求。跨日、冲突、错股、重复及超窗不显示为有效开盘依据。[双宽回放](fayo-1149-auction-readout.json) 逐行对照[原产品竞价实测](fayo-1149-pool183.json)，09:28:54 观察、09:30:48 原档保存，4605 只筛出 16 只。切池返回实读无档，撤旧并保持未判定。16 项增量检查通过。未用历史投影证明即时行情或自然重算，FD197 待真实零命中，FD200 待即时核价，未测实体手机。

## 2026-12-22 · 20.a 封板池题材成员变化

回滚点 b530ef0c。原复盘两日同花顺题材表新增成员进入和退出数量，按同股同题材去重。收盘接口 themeComparison.priorOnly 单列上日独有题材，旧档缺字段保留未知。既有权限、日期、批次及同源完整池约束不变。

[组件回放](fayo-1149-theme-turnover.json) 对照[原双日回执](fayo-1149-daily-themes.json)，12 月 17、18 日 47 和 50 只，1440 与 390 宽逐行核对当日 148 个题材，其中 106 个前日未出现。旧档不含前日独有清单，该分支仅工程验证。10 项短线检查通过。未完成新的全页同源连日验证，不推断资金迁移、持续缩短或策略滞后。20.a 仍待开发，状态总数沿用第 35 批。

FN038、FN039 仍缺真实异常模拟账本副本，不用构造流水代签。

## 2026-12-22 · C03 四池读取与第 35 批签收

基线及回滚点 fd0e29a0，远端 14 通过、11 跳过。[正式批次](fayo-1149-signoff-35.json) 签收 FD178、180、181、183–186。正式 645、候选 306、待集成 113、待开发 93、盘中 8、外阻 64，共 1229，自主 206。原始台账未改。

量化、竞价、动量、洗盘复用同一 GET 回执，原入口及 /、/m 共享范围、归档标志、数量和原文，不增加请求。[双宽实测](fayo-1149-pool-readout.json) 编辑四池及只读三池缺档均未判定。另用[原量化批](fayo-1149-quant186.json) 留存投影回放，逐行核对原页面。5582 行中实际判定 3007 只，样本命中 403 只，返回 50 行。不是新行情或实体手机实测。59 项增量检查通过。

FD179 待真实完整范围零命中，FD176 不能以翻页结束替代输入完整，FD182 和主动重算仍须满足原时效和交易时段条件。禁止以回放代替盘中确认。

## 2026-12-22 · C26 独立评分输入与冻结板块范围

基线及回滚点 a92fb40f，远端 14 通过、11 跳过。FN113、FN114、RT065、RT082 待开发转待集成。正式 638、候选 313、待集成 113、待开发 93、盘中 8、外阻 64，共 1229，自主 206。无新增签收。

[市场入口](fayo-1149-market-scope.json) 由 verify-market-scope.py 在 /lab/desk 实操。独立评分导入不再丢弃非契约字段后启动空请求。决策链和公开市场交集都在请求前拒绝三类无关资料，覆盖率越界返回 422，断线后重试主源失败分别为 503 与 HTTP 200 业务失败。只展示历史收盘宽度，未据此认定盘中交集或排名。待有效快照、原候选和同日独立评分。

[冻结板块](fayo-1149-sector-scope.json) 由 verify-sector-scope.cjs 从 / 和 /m 的 C26 实点到原工作台。明确选择、移除、损坏目录和恢复后核对同日覆盖，0/2 和 0/1 均不可导出关系。原权限和断线证据沿用 sector153。配对表按同日同来源核对成员、共同样本和相关系数。已用隔离工程数据验证部分覆盖、零重叠分支、样本不足和冲突拒绝。未取得真实同期冻结成员及行情档案，不能用当前目录回填。未测试实体手机。

## 2026-12-22 · C37 冻结门禁和排除后效

基线与回滚点 c0ae0f48，远端 14 通过、11 跳过。45.a 待开发转待集成。正式 638、候选 313、待集成 109、待开发 97、盘中 8、外阻 64，共 1229，自主 206。无新增签收。

原 / 与 /m 的 C37 复用 pick-review 回执与 reviewCaseLines。缺冻结、覆盖不足、风险阻断、筛选后零入选分别展示。对照按同一冻结版本、角色、证券及期限核对，逐股披露门禁、未复权毛变动和可核基准差，不计入入选分母。无事先声明的阈值不判漏选或正确拒绝，不改学习和生产规则。

[真实历史回放](fayo-1149-control-review.json) 由 verify-control-review.py 逐个校验 close-partial 的 27 份腾讯前复权日线。独立稳步上涨扫描排除 27 只，连续收涨不足 15、封板 4、涨幅区间 7、均线 1。双宽 12/21→12/18→12/21 中央名单均无冻结，未借用独立扫描结论。[工程边界](fayo-1149-control-boundaries.json) 由 verify-review-entry.cjs 在独立合成样本验证原价平盘、门禁对照及冲突撤回。未计真实漏选或拒绝样本。41.c、41.d、44.a、45.b 仍需事前分类依据、成熟原档与同起点基准。同期修复 C26 静态检查仍只识别旧调用的问题，检查实际按钮、marketRead 与原请求链。

## 2026-12-22 · 身份与版本字段第 34 批

基线与回滚点 6cb3ed42，远端 14 通过、11 跳过。[正式签收](fayo-1149-signoff-34.json) FD048、049、050、051、053。正式 638、候选 313、待集成 108、待开发 98、盘中 8、外阻 64，合计 1229，自主 206。

[两卡现场回执](fayo-1149-session-facts.json) 由 verify-session-facts.py 在断外网的临时服务执行，1440 桌面与 390 触控浏览器从 / 和 /m 进入。C13 移除固定编辑身份与受信提示，C33 只读不再请求编辑专用就绪诊断，显示受限范围。两卡同用 GET /api/lock/status 显示角色、两类口令配置、找回手机配置及服务版本。未配置、已配置与缺证分开，配置不证明号码归属。临时测试标识没有对外发送，不在回执中保存。未签两张整卡、真机或部署状态。身份切换与退出沿用原有证据，新增缺字段和矛盾回执测试。

## 2026-12-22 · C21 规则和因子共用所选股票

回滚基线 255f112d，远端 14 通过、11 跳过。FN093、FN115 从待开发进入待集成。正式 633、候选 318、待集成 108、待开发 98、盘中 8、外阻 64，共 1229，自主仍为 206。未增加正式签收。

[逐端回执](fayo-1149-shared-observation.json) 由 verify-shared-observation.py 在原 /nova/index.html#/lab/strategies 编辑页取得。首次权限及数据快照同步期间可能清除先发请求的结果，保留原失效保护，本次在同步后操作。1440 与 390 触控浏览器各取一次 automatic-evidence，选股绑定四体系、36 规则和公开因子，显示同一原档指纹，换股清除三处旧结果。独立导入按文件标的处理，跨日拒绝，不合并排名。观看会话不能计算因子。未验证实体手机。

600884 新浪 2026-12-21 未复权 120 根，与 C30 原始档案一致。十四条、八字、GPT、Python 可判分别 5/14、1/4、0/15、0/1，均无完整结论。公开因子 4 项未判，未用估算代替成交额。下一步接入同日完整独立规则证据和有有效时点的价格及量复权版本、实报成交额，再验证正向结果。

## 2026-12-22 · 研究工作台收盘观测与三入口降级

基线及回滚点 ea402aa9，远端 14 通过、11 跳过。FN111 待开发转待集成，正式 633、候选 318、待集成 106、待开发 100、盘中 8、外阻 64，共 1229，自主 206。未新增签收。

[原档与导入](fayo-1149-market-observation.json) 由 verify-market-observation.py 实操编辑桌面及 390 触控浏览器。POST /api/research/observed-regime 保留原导入契约，另支持仅传 closeReceipt（day、quoteAt、knownAt、total、observed、adv、dec、flat），由服务端按当前收盘交易日从同一档案复核。无需重新上传全部日线或报价。时点变化及混传拒绝，观看无权。5582 只名册中上涨 4713、下跌 776、平盘 85，未覆盖 8 与无效行 0 分列。历史资料不满足即时决策，判断合格 0，不生成市场状态和权重。

[三入口降级](fayo-1149-market-fallback.json) 由 verify-shared-market.py 加 --check-fallback 实测。主源不可用时仅在原收盘范围内给出同批历史宽度，决策链、市场交集保留未判定。此证据不计作主源恢复或请求次数证明。FN113、FN114、RT065 不提前转完成，后续仍需自然盘同名册、有效候选、独立评分及恢复验证。

## 2026-12-22 · C06 原生日线资格与游标，正式签收 33

基线及回滚点 deb96d02，远端 14 通过、11 跳过。[批次 33](fayo-1149-signoff-33.json) 仅签 FD030。正式 633、候选 318、待集成 105、待开发 101、盘中 8、外阻 64，共 1229，自主 206。

股票研究面板在日线来源栏区分资格、估算与实报，按服务端排他游标及连续性摘要读取更早记录。合并历史页不提升资格，未改变服务端训练规则。5 项增量测试通过。[双角色入口](fayo-1149-chart-learning.json) 经全局搜索实点，000586 原档 101 根符合数据门槛，600036 末根经收盘校正共 140 根不符合。两端逐根比对原始开高低收和日期，390 为触控浏览器。两股均在单页内，FD027、FD028、FD032 仍保留原缺口。

复核用 V6_BO/scripts/verify-chart-learning.py，参数为新输出文件与资料根目录。读取 tx/000586.json、fayo-history/2026-12-21.json、c06-54/600036.json。后者用 verify-close-cache-recovery.cjs 的第 4 个参数保存，原始同花顺日线及腾讯收盘档摘要见 settle-recovery。

## 2026-12-22 · C01、C12 共用诊断明细，正式签收 32

基线及回滚点 57c09f4b，远端 14 通过、11 跳过。[批次 32](fayo-1149-signoff-32.json) 签 FD001、FD002、FD004、FD005、FD006。正式 632、候选 319、待集成 105、待开发 101、盘中 8、外阻 64，共 1229，自主 206。

原刷新抽屉和检测中心复用同批 GET /api/diag。无额外轮询，展开明细逐值核对。编辑桌面 1440、只读触控浏览器 390 共六批。运行 V6_BO/scripts/verify-diag-fields.py 并传入新输出路径，验证[缺财报、断线清除、真实财报来源错误](fayo-1149-diag-fields.json)。追加第二参数 [东财五家公司披露页原采集档](fayo-1149-diag-financial-source.json) 可重放[财报有值](fayo-1149-diag-financial-page.json)。仅为同季样本，不作全市场财务覆盖。

FD003 已比对毫秒及 UTC，原任务仍待真机。ACT12 实机例外不扩大。FD007 仅核对固定 false，未授权发送真实通知，不签实收。

## 2026-12-22 · 导入、内存及磁盘回测限价，FN104、FN106、FN109、STR08

基线及回滚点 60910deb，远端 14 通过、11 跳过。正式 627、候选 324、待集成 105、待开发 101、盘中 8、外阻 64，共 1229，自主 206。

复现原档限价和参考价丢失导致错误模拟成交。三条路径保留逐日涨跌停价和参考价，校验开盘时点及同字段别名冲突。确认存在晚到限价或公司行为时，自动研究不传未来值，也不再默认为普通交易日。94 项增量测试通过。

[31 股双向拦截](fayo-1149-opening-receipts.json) 可用 V6_BO/scripts/verify-opening-receipts.cjs 依次传入腾讯 12/21 收盘档和东财当日上下文档复算，两份摘要分别对应 breadth-archive 和 context-isolation。31 股最高价与炸板池涨停价一致，002682、603069 开盘触板。池证据收盘后才取得，未回填至盘前。仍缺逐日开盘状态及当时可知限价齐全的真实成交正例，不作收益、实盘或正式签收依据。

## 2026-12-22 · C30 历史实验和预注册时点，SYS40、STR08 部分验证

基线及回滚点 adcf25e3，远端 14 通过、11 跳过。正式 627、候选 324、待集成 105、待开发 101、盘中 8、外阻 64，共 1229，自主 206。ACT12 已在签收 01 按用户授权豁免手机实机，范围不变。

[桌面和手机浏览器记录](fayo-1149-history-clock.json) 由 V6_BO/scripts/verify-history-clock.py 对照新浪 600884 原响应及 C31 同一观察档案。120 根中 1 根当日已知，119 根事后取得。点击完整实验未发起研究写请求。连续不足 32 日不回放，成交额修订不抹除已存价量时点，非法状态时点不进入实验。

普通及种子预注册的原生样本按逐条信号时间核验，留出信号须晚于登记封存且不迟于原队列冻结。因子首次观测、发布及获取等已声明时点须在截止前或恰好截止，冻结和复核均保留核查。研究代码指纹随版本变化，旧回执原样保留，禁止回填。因子 350、自动研究 13 项通过。缺真实预注册后成熟样本及独立复算，未签收相关任务。

## 2026-12-22 · C31 读取自动研究原档，FN105、FN108

基线 8bc9263d 远端 14 通过、11 跳过，含逐提交覆盖。[正式签收 31](fayo-1149-signoff-31.json) 后正式 627、候选 324、待集成 105、待开发 101、盘中 8、外阻 64，共 1229，自主 206。

桌面和手机浏览器从冻结 C31 进入，查看本期历史数据后在服务端历史库指定代码。仅缺图表内存时复用同日、同目录且未过期的自动研究结果，不自行取数或写入图表。后台对照原始响应和档案版本，缺失或冲突按证券隔离。保存仍需编辑确认，不覆盖其他口径。逐日首次观测和研究缓存时间分开。仅有原始股数并能精确换算的小数手可进入原形态库，无取整或阈值变更。原研究账本仍拒绝无成交条件的历史。

[两端实测](fayo-1149-observation-cache.json) 由 scripts/verify-observation-cache.py 接收新输出文件、私有 observations 目录。新浪杉杉股份 600884 不复权档案 120 根中 1 根当日收盘后首次观察、119 根补录。核对原始行情全段、末日 22578198 股、10 个计算值和 17 项判据。仅删除临时副本中的原始响应验证拒绝。关联测试 68 项通过。390 为浏览器触控模拟。回退到 8bc9263d 时保留原件，隔离新版 originalArchive 研究缓存，旧程序不识别其原件核对要求。

## 2026-12-22 · FN105、FN108、MD14 历史缓存证据一致性

基线 fed6f204 远端 13 通过、11 跳过。commit-status-coverage 在 197d04959e39 遇 GitHub 安装令牌限流，待新头复核。修复两个实测缺陷。同刻回执扩窗及补缺前检查共享日期的整行证据，不能覆盖首次观测或交易状态。磁盘保存前保留 provider、isST、suspended、tradable，禁止冲突或无效声明被投影丢弃，保持内存和磁盘风险判断一致。未修改行情原档或策略阈值。36 项定向测试通过。

[真实招商银行双端回放](fayo-1149-history-observation-conflict.json) 由 scripts/verify-history-window.py 读取同花顺 600036 的 140 根原档。仅临时副本注入冲突，390 和 1440 页面均拒绝覆盖，原 120、140 根内存与研究磁盘筛选结果保持一致，恢复原档后复用，不外采。逐日首次观测仍缺，未把接收时点补成逐日时间。FN105、FN108 缺带真实逐日时钟的成功样本，MD14 仍缺自然盘中补回。正式 625、候选 324、待集成 107、待开发 101、盘中 8、外阻 64。回退用 fed6f204 程序并保留原档。

## 2026-12-22 · SYS34 连续更新及回退

基线 fbb0478d 远端 14 通过、11 跳过。[签收 30](fayo-1149-signoff-30.json) 后正式 625、候选 324、待集成 107、待开发 101、盘中 8、外阻 64，共 1229，自主 208。旧外层更新器以 nova/index.html 核对当前双端入口，真实触发 candidate-home-wrong-content 并回退。按受验清单预选 nova/tianshu.html，保留老包兼容及字节校验。控制文件相对原 26 文件树仅 safe-updater.js 变化，冻结的旧前端未改。35 项定向测试通过。

[更新链](fayo-1149-update-chain.json) 用临时全新目录、真实本地启动器和隔离服务。scripts/verify-update-chain.py 接收候选下载目录和新证据路径，FAYO_DATA_ROOT 指向私有留档。先按 Git 逐文件验证三包及复用的回放，再注入指定候选和已核验包替代 dev 发现与远程构建。e744b15a → f40fbcdf → fbb0478d，最后一次切换验后注入失败恢复 f40fbcdf，再试成功。每步重新读版本、健康、双端入口、410 项资源及含 27 份真实日线的私有清单。未验生产或 Windows 自动更新。外层须用新控制文件，仅替换 app 无效。代码回退用 fbb0478d 整包，保留当前数据，旧外层不用于新首页更新。

## 2026-12-22 · MD14、MD18 日线补缺与双端复算

基线 f40fbcdf 远端 14 通过、11 跳过。prepare-scan-history.js 的 eligible 模式使用服务端 V6_CLOSE_HISTORY_DIR 顺序，--inspect 离线清点，--batch 限量补缺。第三目录补入腾讯前复权日线 11 + 38 只，第二批遇 restricted 已停，不绕行。已有 34 只不重采。首份错误不降级到另一目录蒙混通过。原档不入库，回退可从预览环境移除末尾 supplement 目录，保留原件。

[离线复核](fayo-1149-shared-intake.json) 用相同目录运行 scripts/verify-shared-backfill.cjs，参数为收盘名册目录和 2026-12-21。含临时副本错股隔离测试。[双端页面](fayo-1149-shared-history.json) 由 verify-two-scan-routes.py 实际展开 79 条评分和 40 只命中，评分加载第二页，逐行对比 5 条小页及原始回执标识。名册 5582，观测 5574，符合初筛范围 3031，可复算 83，缺日线 2948。仅盘后历史回读，不能用于盘中信号或证明当时已知。390 为触控模拟。FD176 完整范围等仍缺证，不变更签收。正式 624、候选 324、待集成 108、待开发 101、盘中 8、外阻 64。

## 2026-12-22 · C03、C20 同批命中与评分

前批 e744b15a 远端 14 通过、11 跳过。修复 /api/strategy/dashboard 错误范围静默回落到默认读取。与 /api/v6/matches 共用范围校验，保留实时命中分页、无参数仪表盘以及显式 scope=close 和 day 组合。测试内的 scenario 控制参数在注入点消费，不发送给真实接口。沿用公共只读入口 405 和 no-store。57 项关联测试通过。

[双端回执](fayo-1149-two-scan-routes.json) 由 V6_BO/scripts/verify-two-scan-routes.py 读取 FAYO_DATA_ROOT 原行情与 V6_CLOSE_HISTORY_DIR 同花顺及缓存日线。12 月 21 日行情 5574/5582，复算 34，缺日线 2997，16 只命中 16 次，30 只评分。两端用每页 5 条读完再与冻结页 C03、C20 对照。14 只共同证券的原报价编号一致。错批、跨路由游标、缺字段及未授权拒绝。另用 verify-close-zero-hits.py 限定 000521 原日线，[零已知命中](fayo-1149-close-zero-hits.json) 与无日线区分，不扩大至整个市场。

[签收 29](fayo-1149-signoff-29.json) 共 14 项，FN009、FN018、RT101、RT104、FD167 至 FD175 及 FD177。FD176、自然盘中、真机与整卡仍未签收。回退可反向提交本批，不迁移存储。正式 624、候选 324、待集成 108、待开发 101、盘中 8、外阻 64，共 1229，自主 209。

## 2026-12-22 · 相邻候选包升级回归 SYS32、SYS33

前批 d03a95e6 远端 14 通过、11 跳过。[相邻候选包回放](fayo-1149-upgrade-replay.json) 将 aceba6c3 与 d03a95e6 分别按 Git 原文件、清单、启动控制文件和摘要核验，再启动隔离服务。12 月 21 日行情 5574/5582、固定日线原档 27 份，26 只通过。编辑与查看在原生页面逐条核对 13 条命中和 25 条评分的代码、价格、报价与历史时间、原始日线、六条依据及得分。两包回放摘要和权限相同。四条重算只读均拒绝。缺 3005 只日线，未作全市场认证。未安装 Windows、未部署或使用实机。

候选升级时从仓库根目录执行 FAYO_DATA_ROOT=原数据根目录 python V6_BO/scripts/verify-upgrade-replay.py --build 上一提交包.zip 新候选包.zip 新回执.json。使用私有根目录下 fayo-history、tx、fayo-quotes 与 ob36/observations，强制核对 close-partial 存档摘要，缺原件即中断。新包先暂存，通过后才创建指定输出，不替换旧版。错用同版冒充上一包已验证中止且无输出。复查存档时以 --commit 加新版完整 SHA 替代 --build，提供两个原包。该脚本供本地候选升级使用，未改变生产更新通道。回退保留上次包和独立数据目录。

[签收 SYS33](fayo-1149-signoff-28.json)，SYS32 转候选，最终全套回归另计。正式 610、候选 338、待集成 108、待开发 101、盘中 8、外阻 64，共 1229，自主 209。

## 2026-12-22 · C30 原档扫描与 SYS07 版本复原

前批 aceba6c3 远端 14 通过、11 跳过。冻结 C30 调用自动研究原档时漏传 priceKnownAt 和 firstObservedAt，现逐根原样传入，回执按北京时间核对当日、后补、缺失，拒绝总数相同但分组被替换的结果。使用 V6_BO/scripts/verify-archive-observations.py 新文件路径，FAYO_DATA_ROOT 和 FAYO_OBSERVATIONS 指向原行情与观察档案。[杉杉股份 600884 双宽](fayo-1149-archive-observations.json) 逐根核对 120 日，12 月 21 日收盘 9.84，MA20 为 9.4645。当日观察 1 根、晚到 119 根。FN103 保留待集成，缺连续当日观察和逐日证券状态，不得回填历史买点。

[签收 SYS07](fayo-1149-signoff-27.json) 复用 600519 原版本扩展与页面回读。node V6_BO/scripts/verify-observation-replay.cjs 原始版本文件 新输出文件 在独立临时库使用真实写入时间，[同一 600884 原档](fayo-1149-observation-replay.json) 写入前一毫秒不可读，版本截点全量一致，重复写入新增零，拒绝覆盖。未改历史存储或正式数据，回退可反向提交本批。正式 609、候选 338、待集成 109、待开发 101、盘中 8、外阻 64，共 1229，自主 210。

## 2026-12-22 · C11 推送记录六项签收

[签收 26](fayo-1149-signoff-26.json) 覆盖 FN050、RT048、FD013 至 FD016。[双宽读取](fayo-1149-log-counts.json) 在 V6_BO 运行 python scripts/verify-log-counts.py 新文件路径。隔离配对产生四条未外发流水，冻结页对照原始标题、北京时间、总数、本次读取和今日外发。筛选后 4、0、0，回到全部 4、4、0。逐一移除四个字段均拒绝误报零。只读端未发请求，匿名及查看身份拒绝，错误方法 405、重复参数 400，恢复后流水未变，读取阶段无推送。复用此前断网重试与空目录恢复证据。

390 为触控模拟。未核真机、实际外发、设备实收和 FD017 原计划，不签整卡。只调整冻结页读数，回退本批无需迁移存储。正式 608、候选 339、待集成 109、待开发 101、盘中 8、外阻 64，总数 1229，自主 210。前批 28a8cebd 的 CI 截至复核时 13 通过、11 跳过、1 运行中。

## 2026-12-22 · STATE05 至 STATE08 市场刷新故障恢复

前批 d0726bdc 的 CI 14 通过、11 跳过。[600797 正式入口实测](fayo-1149-snapshot-interruption.json) 使用 12 月 21 日真实收盘归档和同批日线。隔离服务下运行 V6_BO/scripts/verify-snapshot-interruption.py，沿用 verify_pages85 的 FAYO_DATA_ROOT 和 V6_CLOSE_HISTORY_DIR。修复前浏览器断网刷新后仍展示旧分析。现在清空图表、分析、依据和在途结果，保留原证券与批次供显式重试。1440 编辑及 390 模拟查看分别在断网、注入 HTTP 503 后重读，原报价 ID、9.45 元、60 根均相同。移除两种鉴权头后清除选择。无通知，非实机、非盘中、非全系统验收。

恢复两页脚本一致，保留正式页的同批核价和研究证据，将候选页 15.a、18.a 分时证据接入正式页。verify-intraday-contract.py 输出文件 --live 的两宽十例与 [工程对照](fayo-1149-path-controls.json) 一致，不作真实分时签收。入口、壳和市场链共 9 项测试通过。STATE05 至 STATE08 转待集成，其他业务链仍待复核。正式 602、候选 345、待集成 109、待开发 101、盘中 8、外阻 64，共 1229，自主 210。回滚可反向提交本批，未改存储格式。

## 2026-12-22 · SYS21 通知流水空目录恢复

基线 1d4df83b 的 CI 14 通过、11 跳过。原定时加密备份漏掉 durable/pushlog-original-audit.json 及其分段，可能使可见列表裁剪后的当日防重失去依据。沿用原加密封装和容量限制，按原件索引采集，在原目录布局恢复，校验原件哈希、链头和已保留的历史前缀。索引与助理历史不一致、原件回退或分叉、分段损坏或超限时停止轮换并保留旧包。仅旧四文件包无法补回缺失原件。新包须连同本版 scripts/notification-backup.js 和 src 依赖使用，先解密到新目录，再用 disaster-recovery.js restore 恢复到空目录。回退应用前保留新版恢复工具和加密包，勿用旧工具将分段平铺到工作目录。

[实测原件](fayo-1149-notification-restore.json)来自隔离账号配对产生的 4 条未外发流水。三轮定时加密留二，空目录恢复后启动独立进程，390 和 1440 宽度在通知页逐条核对。原始 recordHash 与 occurrence 键集合在源端、恢复后和重复归档后三次摘要相同，新增 0 条，恢复阶段未调用通知。52 个相关测试通过，含分段回放、历史分叉、旧包兼容，以及隔离构造的受理、未知和撤销状态。实际样本助理派发索引为零，未核真实收件、实际非空助理派发和跨设备补偿。SYS21 从待集成转候选，SYS23 保留待集成。正式 602、候选 345、待集成 105、待开发 105、盘中 8、外阻 64，共 1229，自主 210。

## 2026-12-22 · C07 / C25 正式批次 25

基线 abecad60。此前 161e10cc 仅补跑限流失败的逐提交作业，第二次成功。abecad60 的 commit-status-coverage 已通过。修复写入回执缺字段仍可报告成功的问题。偏好与邮件路由核对本次写入和随后的读取，均须版本递增一、仍可写，并核所改偏好或邮件配置就绪标志。

[双宽实测](fayo-1149-config-roundtrip.json)在隔离临时目录完成 8 次提交。浏览器负向控制去掉 cfgSet、cfgRange 或 mailReady，提示待核对。重读后提交正常，重新加载核布尔值、数值与配置状态。旧版 409，越权与越界不改配置。仅使用 .invalid 地址，不验证送达，配对有两次本地通知函数调用，配置测试阶段零调用，无真实发送。14 项相关增量测试通过。[签收 FN062、RT009](fayo-1149-signoff-25.json)。未据此签五个独立字段、设备实机或整卡。正式 602、候选 344、待集成 106、待开发 105、盘中 8、外阻 64，共 1229，自主 211。

## 2026-12-22 · C15 正式批次 24

基线 161e10cc。[签收原件](fayo-1149-signoff-24.json)按原号核 FN047、FN055、FN056、RT029、RT032、RT033。复用已核设备表和审批实操，补验[在途申请权限](fayo-1149-pending-permissions.json)。同一申请在匿名、只读、过时及无效决定后均不变，编辑拒绝后申请端无授权，不能重复改判。

修复清理后断网仍显示成功。现核数量、保留设备身份和角色再提示，回读失败或缺清理数提示待核对，不自动重提。[原页实测](fayo-1149-device-prune.json)使用 390 触控和 1440 桌面，取消零提交，人工重试清理零条，两条有效授权保留。隔离设备配对触发本地通知函数，无外发。自然过期、非零清理、真机和整卡未签。正式 600、候选 346、待集成 106、待开发 105、盘中 8、外阻 64，共 1229，自主 211。

161e10cc 的 GitHub 逐提交检查 select 和 commit-status-coverage 因安装级 API 限流失败，需额度恢复后补核。未修改门禁或标通过。

## 2026-12-22 · C30 / C31 统一账本核对

基线 c6977d96，GitHub 逐提交审计 50856993095 因安装级 API 限流失败，未计通过。306c07ba 已核 14 通过、11 跳过。内存、磁盘和导入共用账本来源检查以及净值、订单、平仓、期末持仓与业绩核对。两条缓存路径从实际消费的末根日线取收盘价，按引擎固定区间与本金检查，拒绝混用复权价。ledger-receipt66、cache66、research-disk-worker-isolation 共 21 项通过，构造的正例仅用于引擎与展示契约。

390 触控视口与 1440 桌面从冻结菜单进入 [C30](fayo-1149-frozen-import-ledger.json) 与 [C31](fayo-1149-frozen-cache-ledger.json)。600884 缺 6 月 29 日历史证券状态，拒绝重建。000586 与 002045 各 101 根前复权日线，内存与磁盘扫描一致。写盘后按原件哈希回读，账本均拒绝以复权价成交。保留原批次回执，磁盘封装含写入时间，跨批对照来源文件摘要。配对仅在隔离服务，未外发。FN104、FN106、FN109 转待集成，仍缺未复权、首次可知与逐日状态齐全的正例，不签收。正式 594、候选 352、待集成 106、待开发 105、盘中 8、外阻 64，共 1229，自主 211。

## 2026-12-22 · FN103 历史实验导入扫描

基线 306c07ba。原页面遇到同股错日会隐藏形态解释，但仍展示错误来源日并允许导出。现在历史实验提交后先对照输入的来源、时间、首末日、价格口径与末日收盘，再展示扫描结果。双宽度[实测记录](fayo-1149-import-scan.json)含原始文件摘要。杉杉股份 600884 新浪未复权 120 根，2026-06-29 至 12-21，收盘 9.84、MA20 9.4645。隔离服务中 390 触控视口与 1440 桌面分别验证，负向控制仅改写测试响应的日期、收盘、接收时间、复权口径，均拒绝，重新请求正常。匿名与只读拒绝。隔离配对触发两次本地通知函数，扫描阶段零调用，无实际外发。

复验入口 V6_BO/scripts/verify-import-scan-receipt.py，参数为原始新浪记录文件和输出路径。120 根首次观测均缺失，下载时刻不替代交易日可知时间，不据此推断当时可成交。FN103 从待开发转待集成，仍需冻结入口、历史证券状态和逐日可知证据。正式 594、候选 352、待集成 103、待开发 108、盘中 8、外阻 64，共 1229，自主 211。

## 2026-12-22 · MD30 / POOL17 / POOL18 板块初筛

基线 4dcdc77e。启动前、补涨龙在截取前 6 / 10 名之前复用原报价同交易段 10 分钟初筛资格，失效报价计入未判定。启动前等待 K 线后再核原价，补涨龙等成分读取完成再统一核价。缓存及面板沿用标记跟随原报价失效，不续期。即时 15 秒要求不变，外围研究映射保留。

两组缺陷先复现再修复。recommendation-purpose-producers、signal-condition-producers、panel-collection-budget、phase4-external-market-evidence 共 48 项通过。用[归档趋势榜](fayo-1149-trend-boards.json)实际留存的 50 条记录作为输入，两个池均未把历史记录当作新候选，未触发 K 线读取。此为隔离验证，仍缺同轮真实正例与页面闭环，不变更签收。正式 594、候选 352、待集成 102、待开发 109、盘中 8、外阻 64，共 1229，自主 211。

## 2026-12-22 · C03 封板前哨与漏选学习

基线 27cb3c0f，验收包内 374 份 JSON 已逐件比对提交内容。追查单轮 FD214–FD220 时确认其缺同批归档，不用其他时刻的结果回填。修复哨兵撤回后仍计入首封前发现的问题，前哨和漏选学习共用事件身份、日期与冲突检查。学习主档和次强档共读一次竞价留档，保留旧档成员口径，含原始信号的记录另核撤回及归属。历史路径覆盖不代表提前发现或策略命中。

V6_BO/tests/assistant-research-producer.test.js 修复前撤回事件误计 1，修复后 33 项通过，含 [原哨兵时点](fayo-1149-preseal182.json) 与异常隔离。verify-preseal-fields.mjs 核实两批原回执展示未变，补验分子超分母、比例矛盾、假零等五种边界。未改签收。正式 594、候选 352、待集成 102、待开发 109、盘中 8、外阻 64，共 1229，自主 211。

## 2026-12-22 · REPORT03、REPORT04 卡片与字段验收清单接入

基线 777e174b 远端 14 成功、11 跳过。export-1149.py 归集任务嵌套证据、外部条件与签收原件，40 卡、68 接口和 297 个 GET 位置分别列互斥业务状态及单轮与累计结果。87 个 POST 原号对应 118 个位置，独立列入 post-fields.csv，不增加分母。evidence-index.csv 保留原件摘要和第一父链可追溯提交。verify-1149-export.py 接受候选证据 ZIP 路径，按原始清单、逐卡回执和 Git 对象反查。

[原基线核对](fayo-1149-export-reconciliation.json) 覆盖 373 份 JSON。累计 64/68、270/297。600884 历史单轮 59/68、224/297，差 5 路和 46 个位置，C03 占 18 个，优先核实 FD214–FD220。清单接入不认证卡片业务，REPORT03、REPORT04 从待开发转待集成，待最终回归对照。东方财富市场宽度原分页本轮 HTTP 502，未用收盘替代源签收 RT071。正式 594、候选 352、待集成 102、待开发 109、盘中 8、外阻 64，共 1229，自主 211。

## 2026-12-22 · C04 竞价复盘、FN017、REVIEW08、RT090

基线 03f015fd 远端 14 成功、11 跳过。C04 从待开发转待集成。冻结首页复用原分钟图与开盘后观察，竞价参考价来自冻结证据，次日变化统一按信号日收盘至下一交易日收盘计算，保留平盘。/api/review-detail 共用原竞价交易日历和日线定稿校验，不再把缺失后的第一根当次日。两份次日行情冲突不显示结果。信号身份不符或迟到不打开详情。

[两端主入口](fayo-1149-frozen-auction.json) 回放原 43 只中的 11 只，桌面编辑和 390 查看各核 106 个分钟点与一只缺档。[迟到及错股](fayo-1149-frozen-auction-switch.json) 只作拒绝验证。[独立次日行情](fayo-1149-auction-next-bar.json) 两角色读取 600036 前复权 12 月 18 日至 21 日，42.78 至 42.52 元，变化 −0.6078%。验证脚本 verify-frozen-auction.cjs 默认、--boundaries、--daily 加原始同花顺日线文件。30 项相关测试及 16 项同屏检查通过。没有将不同证券拼为成功案例，仍待同股成熟信号及真机。正式 594、候选 352、待集成 100、待开发 111、盘中 8、外阻 64，共 1229，自主 211。

## 2026-12-22 · C03 竞价归档字段正式签收

基线 2265cd66。[第 23 批正式验收](fayo-1149-signoff-23.json) 签收 FD201、FD202、FD204、FD210、FD211、FD213。复用 [自然盘中同批真实记录](fayo-1149-pool183.json)，核对冻结、缺档和交易日。当前 [闭市原入口](fayo-1149-auction-closed.json) 在 1440 和 390 宽度用编辑及查看身份比对状态归档与竞价 GET。编辑 POST 闭市缺档与只读结果一致，页面禁重算，查看 POST 被拒绝。[缺字段和数字零注入](fayo-1149-auction-boundaries.json) 仅验证显示拒绝。脚本 V6_BO/scripts/verify-auction-receipts.py，第二组加 --boundaries。

板块筛选在旧回执后有修改，不沿用旧数量签收新排序与评分。未签即时行情、整卡、实机或次日表现。正式 594、候选 352、待集成 99、待开发 112、盘中 8、外阻 64，共 1229，自主 211。未改原始任务清单。

## 2026-12-22 · FN105、FN108、MD14、MD21 内存与磁盘历史扫描

基线 6d461025 远端 14 成功、11 跳过。研究缓存投影保留单位，复用 dailyMeasureFields 在股口径核对原量，按策略原手单位传入未取整值，冲突或有原股数但无单位拒绝计算。旧缓存保留，不推测单位。同一来源同一时间仅允许完整保留原记录和元数据的前段扩展，拒绝缩短及改写。修复磁盘路由测试漏载范围校验函数。缓存相关 27 项通过，补测刷新与适配 14 项通过，分组有重叠。

[600036 真实缓存双端回放](fayo-1149-history-volume.json) 复用同花顺 12 月 21 日原档，1440→390→1440 依次读 120、140、140 日。内存与磁盘输入和筛选漏斗一致，末日 74,784,297 股，保留原图表 747,843 手，未重新下载。V6_BO/scripts/verify-history-window.py 使用隔离临时目录，不触动正式档案。历史缺逐日首次观测，不能证明当日可知。该股非科创板，不抵扣 MD21 逐笔原量。正式 588、候选 358、待集成 99、待开发 112、盘中 8、外阻 64，共 1229，自主 211。

## 2026-12-22 · STR02、C23、C37 五期限复盘

基线 175befa3 远端检查 14 成功、11 跳过。共用复盘窗口拒绝期内已撤回但未附替代日线的来源、未来价格时间及重复或倒序交易日。复盘行详情新增同日全部入选的五期限原价分布，按已成熟数计算上涨比例，平盘计入分母。未到期和待核验分列。相关服务端测试 152 通过，界面及复盘测试 53 通过，分组有重叠。

[主入口隔离验证](fayo-1149-review-entry.json) 用合成冻结记录核对 1440 和 390 视口的平盘与冲突切换，非手机实机。[真实历史窗口](fayo-1149-review-price-windows.json) 由 V6_BO/scripts/verify-review-price-windows.cjs 核对 10 股各 90 日、4110 窗口（含 104 平盘）。按实际收到时间读取，缺同期公司行为和冻结入选记录，不能归因为策略收益。STR02 仍需真实成熟入选、成本和失败案例。正式 588、候选 358、待集成 99、待开发 112、盘中 8、外阻 64，共 1229，自主 211。手机实机例外仅 ACT12。

## 2026-12-22 · POOL01、POOL10 收盘观察隔离

基线 ad71a594，远端检查 14 成功、11 跳过。冻结入口复用原研究页分组，收盘观察不登记为策略入选，保留研究原因、风险和个股入口。重点跟踪只接受真实布尔标识，保留有效风险观察，拒绝冲突、撤回和跨日数据。看板优先本身交易日，旧候选池日期不能覆盖更新后的看板。状态刷新跟踪两池原始报价及判据变化。

verify-ranked-observations.py 用 12 月 21 日原始复盘报告的 86 条封板记录与同日原因构建隔离恢复副本。见 [双端观察证据](fayo-1149-ranked-observations.json)。编辑和查看端各核对 002045、000573、002583，切至重点跟踪清除观察，未判定不报零。增量测试发现日期优先级问题后已修正并复测。仍缺两池原始盘中策略及非空重点跟踪回执。维持正式 588、候选 358、待集成 99、待开发 112、盘中 8、外阻 64，共 1229。

## 2026-12-22 · SITE05 私有候选入口

运行包 165e3820149877acedb0afb48b13a6391da6fbbd，远端 14 通过、11 跳过。云端私有端口 3000 收到真实门户 HTTPS Origin 时曾返回 403。通过 CODEX_PREVIEW_HOST 只设置精确的 QD_PUBLIC_URL，同时启用 QD_CLOUD 关闭回环免密。非回环核实首页、/m、登录页和命中组件字节，正确来源 200、异站 403、未登录状态锁定。未代替用户创建门户口令或访问其会话。

首次进入由所有者在登录门自行创建访问口令，当前隔离实例无额外初始化凭证。进入机会池、全量命中列表，展开 600797，再查看个股并返回。实际包独立解压两次，首次桌面创建临时口令，第二份移动视口正常登录。核对 12 月 21 日报价凭证、条件 2 命中、条件 5 未判定、风险、9.45 元及返回列表。见 [SITE05](fayo-1149-isolated-entry.json)。历史回放不代表实时成交。未通过用户云会话实测，保留候选。

运行指引：候选工作目录 current 指向解压目录，settings 目录权限 0700 独立于版本，preview.env 只提供四个本机行情目录 V6_KLINE_CACHE_DIR、V6_STOCK_OBSERVATIONS_DIR、V6_LOCAL_BREADTH_DIR、V6_CLOSE_HISTORY_DIR。云启动器已登记 Node 22.24 以 --env-file=preview.env 运行 V6_BO/scripts/start-isolated-preview.cjs，唤醒恢复。不要将私有地址、设置或行情入库。换包先验 SHA256SUMS，原子切换 current，再重启此预览。回滚指回前一已核包并保留 settings。云工作区销毁不保证保留目录。

verify-isolated-entry.py 使用可信本地 ZIP 和新输出路径，在临时副本验证。check-isolated-entry.mjs 传入证据文件、对应 manifest.json 和非回环地址，使用环境提供的 QD_PUBLIC_URL 校验运行端口及入口注册表。正式 588、候选 358、待集成 99、待开发 112、盘中 8、外阻 64，共 1229，自主 211。

## 2026-12-22 · ACT13 冻结个股页连续切换

冻结布局不变。新搜索清空旧结果，过期分析与搜索在写入共享证券表前退出。离开详情后未完成的分析不再拉回页面。换股或切周期时先撤下旧图、旧读数和元数据，再等待新结果，证券编号冲突拒绝显示。

保留 [600276→601777→600877 原抽屉证据](fayo-1149-switch-receipts.json)。[首页和移动入口实操](fayo-1149-frozen-switch.json) 用 12 月 21 日同一批收盘原件 600276→600410→600797，1440/390 × 编辑/查看，12 次清图。600410 迟到不覆盖 600797 的 9.45 元。[另行验证](fayo-1149-frozen-switch-boundaries.json) 迟到搜索、返回后迟到分析、错股拒绝和原入口重试。错股仅在浏览器内交换真实回执，未写入源档。使用 verify-frozen-switch.py 与 verify-frozen-switch-boundaries.py，沿用 verify_pages85 的 FAYO_DATA_ROOT，V6_CLOSE_HISTORY_DIR 依次为 ths-close、tx、tx-paging。tianshu-ui-integration 14 项通过。未实发。

ACT13 由待开发转待集成，仍缺真机及自然盘中持续操作。正式 588、候选 357、待集成 99、待开发 113、盘中 8、外阻 64，共 1229，自主仍为 212。

## 2026-12-22 · 正式验收 1149-22

基线 c9f7ee27 远端 14 成功、11 跳过。按批量签收授权完成 [FD052、FD066、FD071、FD072、FD078、FN074、FN075](fayo-1149-signoff-22.json)。复用临时账户、禁外连私密收件箱、登录门及绑定状态原件。V6_BO/scripts/verify-recovery-fields.py 在 1440 和 390 触屏视口各补 10 个浏览器拒绝分支，见 [缺值及用途核对](fayo-1149-recovery-fields.json)，均未发起重置。响应拦截仅覆盖拒绝分支，不证明外部投递。C16、FN061、FN073 保留候选，ACT12 的真机例外不外推。

正式 588、候选 357、待集成 98、待开发 114、盘中 8、外阻 64，共 1229，自主 212。产品代码与 c9f7ee27 一致。

## 2026-12-22 · 收盘扫描日线撤回与旧分页失效

SYS13、SYS42、ACT05 共用收盘扫描增加日线目录监听。收到原地改写事件后淘汰旧批次，复用已有后台重算并合并变更。监听不可用时由原五分钟轮询重读并重试监听。文件事件异步到达，无同步零延迟承诺。

V6_BO/scripts/verify-close-inplace.cjs 在私有副本回放 12 月 21 日收盘，见 fayo-1149-close-inplace.json。5582 只名册中实收 5574，只可判定 34 只，缺日线 2997 只。原地截断 600797 三份来源副本，目录时钟未变，评分 30→29，命中和量化 16→15，三种旧游标均拒绝。恢复后快照、图表读取和分页复原。local-close-review 12 项通过。此证据仅覆盖收盘六条件与评分运行时，未覆盖跨日全策略和真机。维持正式 581、候选 364、待集成 98、待开发 114、盘中 8、外阻 64。

## 2026-12-22 · 研究扫描逐日观测证据

FN105、FN108、C31、SYS38 共用逐日观测校验。内存、磁盘和上传按单股区分收盘当日、后补、缺失，拒绝与收盘或接收时点冲突的声明。缓存投影前拒绝撤回、冲突和未来证据。执行 V6_BO/scripts/verify-scan-observations.py，见 fayo-1149-scan-observations.json。390 触屏视口内存扫描和 1440 桌面磁盘扫描各显示 31 股，每股 101 根腾讯前复权日线截至 12 月 21 日，各 10 个输入独立核对。3131 根均无逐日首次观测声明，不能据此证明历史可交易性或真机表现。未补造历史时点。

前一提交 2fa8005e 远端检查 14 成功、11 跳过。旧恢复页校验单独锁定既有竞价过滤两处改动，其余字节沿用原指纹。正式 581、候选 364、待集成 98、待开发 114、盘中 8、外阻 64，共 1229，本批无新增签收。

## 2026-12-22 · 正式验收 1149-21

基线 6aef03ca。[签收 12 项](fayo-1149-signoff-21.json)为 FN005、FN007、FN016、POOL21、FD214–220、FD224。581 正式、364 候选、98 待集成、114 待开发、8 盘中、64 外阻，共 1229，自主 212。原任务及 453 项历史签收未变。

[封板前哨逐值对账](fayo-1149-preseal-fields.json) 复用原双宽产品实操。两次在池分母 11、36，提前发现 5、6，与可见 8、21 条分列。运行 node V6_BO/scripts/verify-preseal-fields.mjs 可直接核对，末三项为显示边界测试。保留来源待复核，未签实时或命中效果。竞价复盘只签流水列表，动量只签读取和未判展示。真实主源补齐及短线同批名单仍待验。

## 2026-12-22 · 短线池批次及收盘读取

基线 346d5702 远端 14 通过、11 跳过。[POOL22、FD116、RT095](fayo-1149-shortline-access.json) 隔夜从 12 月 21 日 5574 条原收盘观测进入 / 与 /m。修前观看普通 GET 能读空归档结构，显式归档已拒绝。按 FN008 和既有编辑专属池口径，在三条路径读档前统一检查。匿名及观看六次未返回池数据，观看三池无私有请求，编辑无原批次时未判定。原路由表 V 与功能 edit 的冲突仍按外阻记录，不扩大权限。

逐行绑定批次、原报价及时间，重复证券全部隔离，缺连板高度仅复用同一笔已核的 limitUpCount。原路径与计算时间随候选返回，screening 增加 submitted、qualified、truncated，区分排除、未判定和前十名以外的记录。30 项相关测试通过。待自然盘中原始名单与逐股页面复核，构造样本只验证边界。569 正式、376 候选、98 待集成、114 待开发、8 盘中、64 外阻，共 1229，自主 212。

## 2026-12-21 · 研究主链共享采样

基线 d234daf6 远端 14 通过、11 跳过。[MD11、FN112–114、RT065、RT071](fayo-1149-shared-market.json) 三个原工作台页面同时读取市场宽度、候选交集及决策链，原 fetch 只收到一次第一页 HTTP 502。两个业务入口未判定，宽度只作历史参考。没有取得真实成功分页，不签收。569 正式、376 候选、98 待集成、114 待开发、8 盘中、64 外阻，共 1229，自主 212。

仅同进程默认公开市场请求共用在途分页。每个调用独立取得原始时间戳与行副本，分别核验权限、候选、评分及决策时效。完成或失败立即释放。显式时钟、回放、含北交所等自定义范围不加入。55 项相关测试通过，含隔离传输成功、释放重试与消费者隔离。真实自然盘原候选、独立评分及跨设备回读仍待验。脚本 verify-shared-market.py 使用 FAYO_DATA_ROOT 下原 fayo-history，仅在原来源许可与共享限频允许时运行。

## 2026-12-21 · 正式验收 1149-20

基线 8745de18 远端 14 通过、11 跳过。[签收 RT002、RT004、RT008、RT011](fayo-1149-signoff-20.json)。原竞价流水、逐股复盘、公开收盘证据和编辑账户摘要权限及恢复。569 正式、376 候选、98 待集成、114 待开发、8 盘中、64 外阻，共 1229，自主 212。

[MD10 实操](fayo-1149-shared-wait.json) 在隔离临时目录设置超前预约，原检测页经 /api/diag 读取 backoff.marketRequests。共享时间超前时给出 sharedStartDeferredUntil 和 sharedStartWaitMs，到期省略，普通发起间隔不报警。零上游调用，到期后一次本地执行。65 项相关测试通过。既有[真实拒发](fayo-1149-close-supplier-budget.json)与[两池收盘回执](fayo-1149-pool-recovered.json)相隔的预约到期至接收时间为 8054 毫秒，非耗时测量，不能倒推实际发起时间。未核定逐源自动化许可和额度，MD10 待集成，不变更请求节奏。

## 2026-12-21 · 正式验收 1149-19

基线 d7707f9d 远端 14 通过、11 跳过。[签收 EV08](fayo-1149-signoff-19.json)。565 正式、380 候选、98 待集成、114 待开发、8 盘中、64 外阻，共 1229，自主 212。手机实机例外仍限 ACT12。

[空池三态](fayo-1149-daily-empty.json) 使用原 /api/steady-up、/api/state 和 /、/m，编辑与观看角色实操。本次服务未运行、六只日线有完整排除回执、复扫失去输入后保留旧榜转未判。dailyPoolRuns 只表明本进程任务与当前榜的关联，三池共享原日线回执，再核对日期、分母及排除明细。稳态上行模型仅用于入选后排序。无全市场或实机认证。27 项相关测试通过。复验用 FAYO_DAILY_DIR 指向同日腾讯前复权缓存副本目录，运行 V6_BO/scripts/verify-daily-empty.py 并传入新输出路径。原件另附同日收盘快照核对及末四日收盘复算。

## 2026-12-21 · 正式验收 1149-18

基线 e77cf4c4 远端 14 通过、11 跳过。[签收 RT051、RT058、RT064](fayo-1149-signoff-18.json)，仅原研究接口及异常恢复。564 正式、380 候选、99 待集成、114 待开发、8 盘中、64 外阻，共 1229，自主 213。

[51.a–d、FN096 实验覆盖](fayo-1149-comparison-coverage.json) 在原完整实验页展示数据指纹、历史窗口、共同完整评价日和逐策略判定。导入条件一致标记为 declaredBasisMatches，仅表示声明相同，不能据此开放排名。600884 新浪未复权日线 120 根，双宽核对 54 个策略和导出。无共同可判日，原件没有覆盖历史当时可知信息，全部保留未知。16 项相关测试通过。仍待具备原始时点、历史证券状态的共同样本和同基准、可成交输入。未签策略效果或整卡。

## 2026-12-21 · 正式验收 1149-17

基线 986bf0e6 远端 14 通过、11 跳过。[签收 FN081、FN090、FN091、FN094、RT080、RT081](fayo-1149-signoff-17.json)。正式 561、候选 383、待集成 99、待开发 114、盘中 8、外阻 64，合计 1229，自主 213。

[FN112、RT071 部分补证](fayo-1149-breadth-archive.json)。东方财富返回 HTTP 502，桌面原研究台读取腾讯收盘与新浪名册 5574/5582，逐条复算上涨 4713、平盘 85、下跌 776。390 模拟触控复用失败回包，两个入口断网后清空。未生成扫描编号，不可用于盘中。已有扫描或输入缺口与收盘统计冲突时拒绝展示。6 项测试通过。等待主源恢复及原候选、独立评分核验，不签这两项。

## 2026-12-21 · 正式验收 1149-16

基线 e92d35dd。[REVIEW03 历史炸板池签收](fayo-1149-signoff-16.json)，[REVIEW04 跌停分析](fayo-1149-down-archive.json) 从待集成转候选。555 正式、389 候选、99 待集成、114 待开发、8 盘中、64 外阻，共 1229，自主 213。

23:21:40 原限频到期后，按原渠道取得[同批封板 86、炸板 31](fayo-1149-pool-recovered.json)，[跌停 10、昨日表现 50](fayo-1149-continuation-recovered.json)。用腾讯 5574 条收盘观测逐股核对。昨日 3 板、2 板、1 板分别晋级 1/2、5/8、3/40，来自昨日表现池直接对照今日封板，未把缺失的前日整池请求记成功。原首页编辑与 /m 模拟触控观看核对四个入口并进入详情。补充池不再接受晚于原行情批次或次日的报价，3 项测试通过。跌停原因未核实，不以板块替代。保留来源摘要和逐股必要字段，不提交全市场行情。未签真机、盘中或整卡。

仅在指定候选分支继续。批次回退以本批父提交为参照，保留原始签收与证据，禁止重写历史。未执行最终整套回归。

## 2026-12-21 · 正式验收 1149-15

[FN035–037 模拟本金与重置](fayo-1149-signoff-15.json) 签收。554 正式、389 候选、100 待集成、114 待开发、8 盘中、64 外阻，共 1229，自主 214。基线 280713fe。

[本次回执](fayo-1149-principal.json) 使用独立空账本，桌面正常提交，390 模拟触控丢弃三次成功响应。原页现在统一重读，告知勿重复提交。B 盘版本 3、4、5 与指纹一致，过期请求拒绝，A 盘不变。5 项读回测试通过。未验证真机及 FN038–039 所需的实际异常流水。

## 2026-12-21 · 正式验收 1149-14

基线 24f589af 远端 14 通过、11 跳过。[SYS39 影子研究隔离](fayo-1149-signoff-14.json) 从待集成转正式，551 正式、392 候选、100 待集成、114 待开发、8 盘中、64 外阻，合计 1229，自主 214。

[原学习入口预检](fayo-1149-runtime-authority.json) 显式禁止自动晋升。首次负控发现旧结果残留，现清空后再读，C21/C32 与工作台共同拒绝本次及上次日志的矛盾权限。17 项测试通过，双宽真实预检、冲突隔离及恢复核对 23 份文件不变。历史核验复用原双样本和 62 条补录。缺当日输入、未启用模型，未签 FN099、FN101 或整卡。

## 2026-12-21 · 正式验收 1149-13

基线 8cf6243c 远端 14 通过、11 跳过。[新增签收 12 项](fayo-1149-signoff-13.json)，覆盖 FN021–028、FN030–031、RT017–018。正式 550、候选 392、待集成 101、待开发 114、盘中 8、外阻 64，共 1229，自主 215。

[资产簿双页面与独立启动](fayo-1149-book-restore.json) 使用隔离申报，600000 腾讯留存报价只作录入依据。历史页从 GET /api/holdings/ops 取得 declarationRevision，恢复须回传 expectedDeclaration，旧版或缺失返回 409，刷新后重新确认。恢复只替换持仓，核对新版本与条数。申报视图估值期间换仓只回当前未估值记录。13 项相关测试通过。清空触发原私密提醒入口一次，无投递通道。FN029 仍待盘中，未签实际券商账户、真机或整卡。

## 2026-12-21 · 正式验收 1149-12

基线 b9789bba 远端 14 通过、11 跳过。[签收 FN078、FN079、FN080、RT077、RT085、RT086](fayo-1149-signoff-12.json)。正式 538、候选 404、待集成 101、待开发 114、盘中 8、外阻 64，共 1229，自主 215。FN117 新接冻结入口，真机未验，移至待集成。保留 ACT12 单项真机豁免。

[C26 清单预览](fayo-1149-native-workbook.json) 从首页及 /m 进入，基于真实名册和腾讯收盘记录生成隔离输入。切表清旧、错表拒绝、研究抽屉核对完成。[独立导航](fayo-1149-c26-links.json) 未启动任务。[队列读回](fayo-1149-workload-recovery.json) 拒绝歧义查询，断线和计数冲突清空，完整视图和计数一致。采集成功证据来自留存真实响应回放，不认证在线供应商。相关测试 54 项首过，模拟 HTTP 用例受宿主退避影响，单独隔离测试目录后通过，真实供应商限制未变。

## 2026-12-21 · 研究缓存时点与逐股复算

基线 5fcab8c3 远端 14 通过、11 跳过。正式 532、候选 410、待集成 100、待开发 115、盘中 8、外阻 64，共 1229，自主仍为 215。FN105、FN108 从待开发转待集成，未签收。原日线文件接收时间不能证明每个历史交易日当时已知，FN106、FN109 仍待真实未复权价格与逐日状态。

[双股复算与原工作台](fayo-1149-scan-clocks.json) 关联第十批腾讯输入散列。390 触控模拟内存扫描与 1440 桌面磁盘扫描均核对每股 17 条形态判据、版本与来源时间，独立复算每股 10 个输入。仅在浏览器负控中更改接收时点或末日，旧结果清除，原响应恢复后重读通过。研究缓存缺原接收时点不能靠重载续期或覆盖有时点的磁盘原档，图表入口不变。新增用例先复现再修复，相关 21 项通过。

## 2026-12-21 · 正式验收 1149-10

基线 b42b9463 远端 14 通过、11 跳过。[签收 FN107、RT061、RT062、RT068、RT069、RT070](fayo-1149-signoff-10.json)。正式 532、候选 410、待集成 98、待开发 117、盘中 8、外阻 64，共 1229，自主 215。

[原工作台双宽验证](fayo-1149-cache-workers.json) 对照收盘存档 000586、002045 各 101 根腾讯前复权日线。内存与磁盘分别核对来源时间、策略、结果、拒绝及重试。研究范围以 JSON 正文为准，五路不再忽略未声明参数或混用查询条件。恢复页取消不提交。10 项相关测试通过。未以拒绝前复权回测代替成功回测，FN105、106、108、109 仍需对应时点的真实历史证据，390 仅模拟。

## 2026-12-21 · 正式验收 1149-09

基线 a970a408。[签收 FN098、FN100、FN102、RT025、RT063](fayo-1149-signoff-09.json)。正式 526、候选 416、待集成 98、待开发 117、盘中 8、外阻 64，共 1229，自主 215。保留 FN099 跨日原信号与独立目标日、FN101 原模型和推理验证缺口。优先核对研究限流工作进程变更后的内存和磁盘回测链路。

修正 C14、C33、C34 和 FN102 主证据指向，新增相邻任务错配检查，保留原始证据。基线提交覆盖曾报告 9bc9fc560c4d Server Error。仅对 GitHub 运行与任务元数据 500、502、503、504 同请求重读一次，持续故障及权限、限流仍不通过。验证器 15 项通过，远端结果另核。

## 2026-12-21 · 正式验收 1149-08

基线 73824deb 远端 CI 14 通过、11 跳过。[签收 SYS38](fayo-1149-signoff-08.json)。正式 521、候选 421、待集成 98、待开发 117、盘中 8、外阻 64，共 1229，自主 215。

[600036 异动回放](fayo-1149-move-pages.json) 使用同一份腾讯收盘参考和同花顺日线。内存到期及容量淘汰更新版本，实时状态和手机摘要隔离失效结果。异动页区分原命中零只与缺日线未判定，冻结快照保持原判。回放隔离注入扫描结果，不算实盘、真机或自动生产任务验证。8 项相关服务端与 3 项页面测试通过。回退可按批次逆序撤销，保留原始台账与原档。

## 2026-12-21 · 正式验收 1149-07

基线 2cba7afd 远端 CI 14 通过、11 跳过。[本批签收 FN092 与 RT059](fayo-1149-signoff-07.json)。正式 520、候选 421、待集成 99、待开发 117、盘中 8、外阻 64，共 1229，自主 216。

[C21 原入口](fayo-1149-native-factors.json) 复用 C32 预检与策略工作台，390 模拟与桌面均显式提交 600036、600410 的原档，八项缺失不补零，不计模型有效或真机签收。[代理权限隔离](fayo-1149-agent-authority.json) 覆盖原策略及学习页拒绝与恢复，未触发训练、晋级及通知。服务端 21 项和客户端相关 42 项通过。

## 2026-12-21 · 正式验收 1149-06

基线 `5fdc2ac5da647ac245d2437702734aabf41829cc` 与[本批变更和十项签收](fayo-1149-signoff-06.json)。正式 518、候选 422、待集成 100、待开发 117、盘中 8、外阻 64，共 1229。自主 217。C34、C35 仍缺真机，FN065、FN066 保留外阻。无真实发布、入队及通知。

[隔离保存与权限验证](fayo-1149-settings-recovery.json) 覆盖写入后丢失回执、旧版重试、备份与重新读取，发布接口拒绝混用会话与未声明参数。测试服务在隔离 PATH 仅放行系统 flock，恢复真实账户文件锁，不开放外部下载工具。C35 预检及八项受影响权限测试通过。基线 CI 13 通过、11 跳过、提交覆盖因安装令牌限流失败。

## 2026-12-21 · 正式验收 1149-05

基线 `0469e8199ee90dbccb16ee2150ded1294dce79bf` 及[本批运行代码与证据摘要](fayo-1149-signoff-05.json)。RT003、RT019、RT049、RT105 原权限与异常边界签收。股票池 POST 只接受无正文或空对象，范围仍用原查询参数。核验脚本 verify-pool-reconnect.py 默认和 wash 两种模式。正式 508、候选 432、待集成 100、待开发 117、盘中 8、外阻 64，共 1229。自主 217。盘中入池、字段和缺源未推定通过。

基线 GitHub 托管检查 156839564964 遇安装令牌限流。独立只读调用相同 audit，PR 基线 561e41218c28b1032d0705973b34793f8095f057，407/407 个提交完成状态、工作流和作业逐项核验，未写入 GitHub 状态。导出 per-commit-0469.json 摘要 `eed7d24243f064793fe27dca0db7c00135e0c352cbbba6be9ae965c90193e724`。仍须核对新头远端 CI。

## 2026-12-21 · 长 PR 提交覆盖核验

基线 62d15346ed53c9d5b22224df27006663ac3561ae。检查 156832817233 与 156837846793 均遇 GitHub 安装令牌 API 限流。超过 250 个提交时按 50 个完整 SHA 一次读取指定上下文当前状态，验证 Actions 机器人身份及目标地址，按工作流分页读取运行元数据。实际读取上列基线的 406 个提交，返回 406 个可信成功状态及 406 份运行元数据。仍须逐次核实对应运行尝试、每个 SHA 的作业和证据作业，并再次核对 PR 两端。额度耗尽停止继续请求且未核实不得通过。verify-pr-commit-statuses 和 verify-pr-long-coverage 共 21 个测试通过。未改工作流权限，不以本地读取代替远端 CI。

## 2026-12-21 · 盘中动量原入口与空池状态

基线 c882e092。正式 504、候选 436、待集成 100、待开发 117、盘中 8、外阻 64，共 1229。自主 217。FN005 原读取动作转候选。[原始双角色实读](fayo-1149-momentum193.json) 与 [归档明细](fayo-1149-momentum200.json) 由 verify-native-momentum.py 在隔离时钟下[回放至冻结入口与原详情页](fayo-1149-native-momentum.json)。桌面编辑、390 触控模拟观看均核对 164 条缺原生涨速，恢复可见时撤下过期结果，再读拒绝。无自然盘新增行情。POOL04 仍缺实际入池，EV08 不以空结果充当有效零命中。原批 CI #156832817233 因 GitHub 安装令牌读取提交状态限流失败，保留核验门槛，后续核实新批结果。

## 2026-12-21 · 正式验收 1149-04

基线 `3f4294328721a18401b8c562179be5902fef2d86`。[FN110 原动作及证据](fayo-1149-signoff-04.json)。正式 504、候选 435、待集成 101、待开发 117、盘中 8、外阻 64，共 1229。自主 218。保留 000586 旧档回源失败记录。

## 2026-12-21 · FN110 历史刷新接通不复权末日核对

从 6996e480 接续。[桌面和触控模拟回执](fayo-1149-history-original.json) 由 verify-history-original.py 复用同花顺原档、腾讯收盘快照和已存新浪独立原档。仅核同花顺闭市追加行的开高低收和实报股数。缺档显示未核实，冲突拒绝发布，不重写过去的前复权行，不将后到的核对时点回填给策略。刷新和内存扫描保留同一 141 根、原始采集时点。临时反例仅用于验证拒绝。候选增 1，待开发 117，自主余 218。

## 2026-12-21 · 正式验收 1149-03

基线 `6886cc61c56af92901c2498fb7237b7a946fb896`。[RT073 签收与证据摘要](fayo-1149-signoff-03.json)。正式 503、候选 435、待集成 101、待开发 118、盘中 8、外阻 64，共 1229。自主 219。FN110 仍需独立口径核对。历史 453 项原件不改。

## 2026-12-21 · 历史刷新及内存扫描

从 b47bf3d1 接续。RT073、FN110、MD14 复用同一刷新入口。同批同口径重叠一致才优先长窗，发布前保护更新的磁盘回执。实际研究页 [招商银行 120→140→140](fayo-1149-history-window.json) 与 [双股隔离恢复](fayo-1149-history-conflict.json) 由 verify-history-window.py、verify-history-conflict.py 留证。390 为触控模拟。后者仅在临时副本改变开盘价作反例，未修改原行情。未据此认定独立不复权对照、七周期或全市场补采完成。

## 2026-12-21 · 正式验收 1149-02

基线 `04c9d6583b3732b4a6c5c913061e151787919f6d`。[本批新增 8 项](fayo-1149-signoff-02.json)为 C14 的 FD054–058、C15 的 FD086、FD088、FD089。复用双角色改密和只读签码原件。[编辑授权实操](fayo-1149-editor-grant.json)由 verify-editor-grant.py 在临时服务签发、触控模拟兑换、撤销、独立回读。[20 个异常对照](fayo-1149-access-field-denials.json)由 verify-access-field-denials.py 在浏览器拦截，不作为真实成功证据。两个脚本均在 V6_BO/scripts 下，参数为新的输出文件路径。未留存口令、令牌或授权码。

正式签收 502，候选完成 436，待集成 101，待开发 118，盘中待验 8，外部阻断 64。原 1229 项，自主剩余 219。候选按上次首要缺口分组为实际页面 200、真实行情 124、集成或其他 112。只验所列 POST 字段，未更改 297 个读取字段的分母、接口统计或整卡状态。FN070、FN072 仍有独立的原权限、异常恢复和设备要求，ACT12 的例外不外推。

## 2026-12-21 · 正式验收 1149-01

用户授权按原标准自主批签，取代历史的等待用户确认要求。基线 `38768e4a9743c2ce9a3b88f45847180e6bc1cf26`。[签收原件](fayo-1149-signoff-01.json)逐项保存原对象、结论、证据及例外，24 份回执按 SHA256 绑定。后文数字为历史快照。原 1229 项不改号，保留历史 453 项，新增 41 项，合计正式 494、候选 444、待集成 101、待开发 118、盘中待验 8、外部阻断 64。自主剩余 219。

* A–F 原 36 项签收。ACT12 经用户明确允许缺实体手机实测，保留 Chromium 1440 及 390 触控模拟的实际操作边界。FD083 零小时自然到期未签。
* G 组 RT024、RT052、RT075、RT091 仅签路由权限和异常恢复，不认证风险安全、样本有效或模型可用。H 组 FD148 仅签原表 L151 要求的 null 语义，实值覆盖仍为 270/297。
* 运行 `python V6_BO/scripts/track-1149.py` 对账，按已提交版本用 `python V6_BO/scripts/export-1149.py <私有输出目录>` 导出。formal-signoffs.csv 为新增签收，candidate-review.csv 按模块列出余项、上次缺口及当前证据。原 acceptance-01 至 04 保留原评审时点。历史基线与签收文件不覆盖。后续每批新增独立文件和摘要，原件变化或状态冲突必须复查。

## 2026-12-21 · 收盘供数等待与测试时钟隔离

基线 `fef68064`。MD10、SYS38、REVIEW04 局部补证。工作台测试子进程的虚拟时钟曾与实际行情共用限频目录，现按临时实例隔离且不搜索外部命令。真实供应商记录不改写。持久化启动时间领先、请求不可能在排队期限内发出时，统一调度层立即按原超时拒绝，时钟追上后仍守最小间隔。收盘两池先于补充采集，原始配对时点不含后续等待。补充任务超时按缺失或部分证据处理，未结束不再重复派发，迟到席位不改旧结果。

[同一环境实测](fayo-1149-close-supplier-budget.json)中先调整顺序仍排队约 30 秒，加入未来启动时间识别后两池各用 11、12 毫秒在派发前拒绝。原东财预约最早时间为北京时间 23:21:40.240。腾讯指数独立取得，跌停数未取得。未验证当日两池，未解除同花顺限制，不得删除或重置限频记录。恢复后沿用原入口重读，需两池和独立收盘价逐股核对才可计入。无签收和状态变更。

## 2026-12-21 · 共享收盘校正快照

基线 `7f401796`。MD07、MD11、MD12、MD14、SYS38 共用 `closing-snapshot-reference.js`。当日行守卫和补行按文件版本共用一次筛选，不以文件时间代替快照时间。每次检查写入中断标记，版本变化重新校验摘要和时间。重复证券沿用成交量比较，整行选择，不拼接字段。未改变实时信号、学习或交易权限。

[回放凭据](fayo-1149-closing-reference.json)由 `verify-closing-reference.cjs` 在独立临时目录通过原行情写入入口生成。12 月 21 日腾讯留存 5574 条逐股查询与基线完全一致，1520 条保留，4054 条过期记录排除。最终版单次隔离查找 1423 → 155 毫秒，仅解析一次。仅计收盘校正查找，不计全市场实时扫描、策略、写盘总时长或长期性能。任务状态及签收不变。

## 2026-12-21 · 收盘校正、断点恢复与学习隔离

基线 `dffa0bea`。MD14、MD18、SYS10、SYS22、SYS38 追加局部证据，状态不变。收盘补行和重建经原子写入回读才计数和更新内存。原文件变动或存在更新的内存数据时拒绝覆盖，正常可锁日时只重试失败文件。保留原始行、参考报价、单位与已知时间。含校正行的日线窗口不授予原始学习资格。

* [600036 隔离回放](fayo-1149-settle-recovery.json)用 `verify-close-cache-recovery.cjs` 留出同花顺末根，腾讯 747843 手与同花顺 74784297 股差 3 股。模拟替换失败后原 139 根不变，重试补 1 根，与留出日线日期、开高低收和整数手一致，再读补 0 根。未用该结果认证即时报价。
* [独立进程回读](fayo-1149-settle-drawer.json)用 `verify-close-recovery-ui.py` 核对同一文件摘要、真实接口及挂载的股票研究面板。1440 和 390 宽度均显示校正提示。已冻结收盘批次仍走独立原始序列。本次不计整页搜索验收、全市场连续性、物理断电或盘中验证。原始行情文件留在仓库外。

## 2026-12-21 · FLOW03、C03、SYS42 扫描入池与冻结凭据

基线 `775f4efc`。量化选股返回本次全部命中的发布编号，保存成功才附原 v2 名单校验摘要，重启核验后复用原摘要，游标仍按新进程隔离。仅内存、旧版无摘要、保存失败均不得沿用上一批摘要。两池详情可核对，补齐窄屏换行及翻页摘要冲突拒绝。收盘命中列表不得混入独立综合评分。

* 原 [688049 六条件](fayo-1149-scan-reasons.json) 与 [两池回执](fayo-1149-pool-workspaces.json)同为 d16ddebc0da9cd5a4400d9cf，核对报价、时点、命中 3/4/6、未判定 5 和原分 63.18。保留收盘研究限制。
* [双宽度工程对照](fayo-1149-match-publication.json)由 `verify-match-publication.py` 生成。隔离时钟下的发布和重启核对不能计真实盘中，下一次自然采集按 `verify_matches187.py` 核对同批及各页。任务状态未上调。
* 基线的 GitHub 提交覆盖作业 156793537997 触发安装级 API 限流。长 PR 先等本次推送证据，再从头核对全范围和首尾引用，未减少通过所需的逐提交证据。394 项对照包含历史失败、头状态变化和超时。其余 CI 检查未调整。

## 2026-12-21 · RT065、C26 市场交集与决策链

基线 `be68f97f`。原两入口共享评分输入检查，先拒绝注入候选、历史、时钟、冲突身份、无效日期及覆盖率，再请求行情。新读取清空旧结果。供数失败只给安全原因，不透出内部异常。[原工作台复测](fayo-1149-decision-source.json)记录各 11 个无效输入及角色隔离，浏览器中断后手动重试，东方财富快照未取得，决策链返回本机 503，页面明确当前决策未判定。上游状态未知，不能认定上游返回 503。保留 RT065 缺口，待有效全市场快照下重试并核对候选、排名与门禁。未变更 1229 项状态及正式签收。

## 2026-12-21 · RT024、RT052、RT075、RT091 断网与恢复

基线 `70f6363e`。[G 组四项待确认](fayo-1149-acceptance-04.md)。原只读入口拒绝带正文 GET，405 明示可用方法。临时原服务五个方法按原授权、异常、浏览器断网恢复及文件比对核验。同步修正持仓展示读取、风险查看参数和私有禁缓存回归用例，保留撤权断言。累计已签 453、候选 485、待集成 101、待开发 118、盘中 8、外部 64，自主 219。业务回包原缺口保留，路由确认不增加 40 卡读取或实值统计。

## 2026-12-21 · STR02、STR03、STR07 原多期限回测

基线 `9061e2a9`。带日期的研究账本和模型原策略比较复用普通账本的北京时间收盘时钟，消除 2026 行情配 2020 时间导致的负行情年龄。无日期旧样本保留日序。多期限页分列扫描股日、质量拒绝、过期和入围，质量可用不保证全部因子齐全。回撤峰谷及首次收复仅取已核对净值和对应交易日，无日期退回日序。无买入不画曲线。

[原页面回放](fayo-1149-holding-history.json)取本地已校验的 FREE_DATA_v0。600008 在 1 月 9 日昨收不连续，十股共同窗口统一从 1 月 12 日开始，截至 5 月 29 日，未复权、非 ST、在交易，900 根日线。用带 DuckDB 的 Python 执行 `V6_BO/scripts/verify-holding-history.py --extract <库路径>`，标准输出重定向到仓外 JSON，再以 Playwright 环境执行同脚本加新证据路径和该 JSON。原产品导入后单次多期限运行，1440 和 390 两宽度。五期限各 62 个扫描日、620 股日，重复窗口不相加。零入围、零成交，不据此推算费用、胜率、回撤或策略有效性。仍缺真实成熟信号、失败归因和时点股票池，未改签收或状态。

## 2026-12-21 · 原任务 15.a、18.a 分时路径与信号状态

基线 8b896e34 的 14 项适用 CI 通过，11 项条件跳过。按[开发规范](../requirements/fayo-development.md)只修复具体误判。候选入口原先将三个范围各跌 0.01% 一概视为跳水，又能仅凭日线高低收推断信号翻转。现复用原分时研究判据，逐层按给定阈值计算，实际首尾时点须对齐，拒绝跨日、午休拼接和未来数据。触限方向按同股同日原价时序判断，不能用报价容差代替触板。原测试给定的 21:20 时间落在盘后，分时正例改用同日 10:00 并保留盘后决策时钟。

雷达原详情按同信号连续修订列出确认和失效间隔。18.a 仅在带有原始雷达行的代码、版本、证据、观测时点、history 且两端原报价与路径一致时核对确认转失效，不推断因果。缺失维持未知。无真实通知、交易或策略阈值变更。

[双宽手工样例](fayo-1149-path-controls.json)由 verify-intraday-contract.py 在候选页逐项入口验证，含重复范围、日线不足、反向声称等反例。72 项相关测试通过，包括原雷达临时日志重启回读。仍缺同窗指数、板块及当日成员原证，以及同股双向触限与同一信号修订的真实联证。两项保留待集成，不能凭工程样例结案。沿用 59/68、224/297 同轮证据，不改 1229 项分母及签收。回退用 git revert 撤销本批。

## 2026-12-21 · C38 雷达接收设置与行情快照

基线 95e043c6 的 14 项适用 CI 通过，11 项条件跳过。仅在字段核对时将原行情组合版本单列为 marketFrameKey。先复用 checkedRadarResult 验证交易日、版本串、逐项明细、关注与未读数，保留接收设置的原数值版本。未改服务端权限、通知和写入逻辑。回退用 git revert 撤销本批。

[原 40 卡单次读取](fayo-1149-radar-pass.json)为 59/68、224/297，新增 C38 接收接口与 FD124～FD127。累计仍为 64/68、270/297。[双角色隔离核对](fayo-1149-radar-settings.json)由 verify-radar-settings.py 生成。接收状态可用、设置版本 0、关注列表为空、最低优先级 3。尚无当日雷达扫描证据，不作零命中或送达推断。查看端诊断按原权限不请求此接口，非实体设备。沿用统一开发规范，原签收不变，余 101 待集成、122 待开发。

## 2026-12-21 · 模拟双账与执行日报同轮回读

基线 acff9a62 的 14 项适用 CI 成功，11 项条件跳过。继续执行[统一开发规范](../requirements/fayo-development.md)，原 1229 项与正式签收不变。回退本批可撤销本提交，或先关闭隔离候选的本地日报选项。

[单次 40 卡](fayo-1149-paper-pass.json)在相同收盘快照读取 58/68 路，精确字段 220/297。此前单次 56/68。新增模拟执行评分、执行日报。累计仍为 64/68、270/297，不能拼入本次。C10 和 C27 核对同一持久日报及两本账的修订号、指纹、原日明细。原拒单日志被通用校验误判为请求拒绝，现仅对核平的日志改投影键名，保留原记录，异常拒绝仍生效。5 个反例通过。隔离账户无冻结计划，评分为空，未产生交易，不能据此签收有计划成交表现。

复现时在上一节的原档环境增设 `V6_LOCAL_PAPER_REPORT_ONCE=1` 运行 verify-card-pass.py。仅隔离启动调用一次原本地日报任务，未开启采集、通知和交易调度。28 项日报和模拟计划接口测试通过。C03 缺失扫描输入、风险证据不完整、复盘两池缺同日成对归档等仍待补，禁止以空值替代。

## 2026-12-21 · 统一容差及 C26、C29 原档联读

后续遵守[统一开发规范](../requirements/fayo-development.md)及两级 AGENTS.md。普通 A 股成交量以股核对，差值最多 300 股，原则上不超过较小正值的 1%。小成交量不设固定门槛，超比例仅接受有证据的来源取整。此前 10 手或 10 万股门槛均不执行。价格、涨跌幅、换手、成交额、市值和估值按同口径与原报精度处理，参考范围限非决策场景。禁止改变策略、评分、风控、账户权限、真实性和报价时效。非关键微差不反复整改。

- 回退基线 `20c4c750b068fe5b7816f3166e2e5934997cd315`。保留 #1148 整合，回退用独立反向提交，不改历史。报价、导入核验、收盘扫描和研究复用统一层。收盘扫描对新增容差复算两端决策，36 规则分别检查三源原量对应的判断。重算不保存替代数据。196 项受影响用例通过，包括相对误差、300/301 股及缩量反转。边界用例是测试，不能算真实盘中事件。
- [C26 与 C29 双宽联读](fayo-1149-linked-observation.json)复用同一份已留存的 600884 新浪未复权 120 根日线，按原响应逐根核对日期、开高低收和股数。新浪只开放原档只读，未新增采集写入权限。原行情保留在独立目录，仓库只存精简证据。浏览器宽度 1440、390 不等同真机。
- [36 规则实测](fayo-1149-three-rules.json)中，新浪和同花顺均为 22,578,198 股，腾讯原报 225,782 手，相差 2 股。可判从 1 增至 11，研究候选 2、未命中 9、证据不足 25。只供历史研究，不是盘中确认或正式信号。
- [同轮 40 卡](fayo-1149-volume-pass.json)使用新收盘快照 `bec29fb45c21c39f33df5a02`，56/68 条接口读取，220/297 项字段精确，新增原档读取。累计 64/68、270/297 单独统计。C03 的 completeForScope 仍未满足。下一批优先补齐单次运行中缺少的接口原证据和扫描范围，保留 C26 真机、MD21 科创板逐笔原量等缺口。
- 任务编号 C26、C29、MD11、MD12、MD21、STR01、EV03 增补阶段证据，未改正式签收。仍为 453 已签、481 候选、101 待集成、122 待开发、8 盘中待验、64 外部阻断。默认独立开发，复用已验证成果，局部处理问题，不新增费用或任务。

## 2026-12-21 · 当天盘后 36 规则及同页换股

受测基线及回退点 db168ded。档案原先只接受次日以后取得的量价。当日收盘实报使用 same-day-close-archive，按腾讯原报价、当日实报日线复核，标明最晚可知时间，原跨日及实时入口不变。有换手冲突或缺少交易日凭据不得走此路径。个股研究时间戳须匹配证券、交易日、档案、只读权限及历史接收时间，收盘价不标作现价。切换同页链接立即清除旧结果。

[双宽编辑页与 C29](fayo-1149-session-rules.json)由 verify-session-rules.py 验证。600884 的 1.23% 换手率不满足 3% 至 15%，1 条未命中、35 条资料不足。不把前复权数据冒充原始未复权序列。切换 600036 遇到过期行情，页面拒绝并清除原证券的规则，查看身份不开放编辑入口。[单轮 40 卡](fayo-1149-session-pass.json)仅 36 规则从 422 恢复，55/68 路，220/297 实值。对累计仍差 9 路、50 处。STR01 等仍需全量独立证据，签收未改。前两次提交的 GitHub commit-status-coverage 遇到安装级 API 限流，未绕过检查。

## 2026-12-21 · C05、C06 与 40 卡同轮核对

基线及回退点 4440601c。新档案首次运行 [52 路、197 实值](fayo-1149-ths-pass.json)。分析和日线的 currentQuote.closeReview.levels 下技术理由 kind 位于第七层，因来源嵌套上限遭误拒。只对两路同证券同日期同报价记录、只读收盘复盘中的原生技术枚举作区分，来源字段、测试标志、其他路径及普通实时读取保持原拒绝逻辑。层级与来源保护增量测试 82 项通过。

[同批次修复后](fayo-1149-ths-level-pass.json) 40 卡、54/68 路、220/297 处实值。仅 C06 恢复 23 处实值，另 1 处为合规空值。全批仍有缺失 50、合规空值 18、过期 4、空集 4、无效 1。和累计 64 路、270 实值相比，差 10 路、50 处。不得把只读诊断计为逐卡双端验收。验证命令沿用 verify-card-pass.py，版本由基线和受测变更文件哈希共同标识。

## 2026-12-21 · 搜索个股、收盘扫描与 C22 共用档案

回退基线 e2508ba8。搜索结果原本丢失收盘身份，现按点击行传递，分析、标记、K 线共用原批次。原行情优先。独立私有目录按日保留，V6_CLOSE_HISTORY_DIR 按系统分隔符配置，和实时缓存分开。scripts/prepare-ths-close.js 接收名册目录、交易日、私有目录及明确证券清单。仅缺档采集，已有不符即拒绝。供应商日线优先，缺最后一日仅允许同花顺同日盘后取得的连续前复权历史加同源闭市累计快照，须前收一致并由腾讯收盘价格、金额、成交量、换手率核对。只供历史研究，不认证为交易所定稿，不用于盘中信号。

[原入口](fayo-1149-ths-integrated.json)及[拒绝用例](fayo-1149-ths-guards.json)由 verify-score-entry.py 与 verify-ths-close.js 读取 FAYO_DATA_ROOT、V6_CLOSE_HISTORY_DIR 生成。d5826a23dff4fa679b4b03e6 批次实报日线 9 只，其中 6 只末根来自盘后快照。两端浏览器搜索 600884，核对 9.84 元、22578198 股、221017650 元。C22 一次启动，两端同一任务，351 样本、26 事件，逐一核对 30 条展示明细。重复准备无下载，23 项拒绝。扫描可计算 34，只覆盖部分证券，仍有 2997 只缺历史。未取得物理设备证据，未变更签收。

## 2026-12-21 · 单批 40 卡核对与 RT008

受测及回退基线 42725066。原入口诊断面板，编辑身份，杉杉股份 600884，收盘批次 77ffbe63516d384061f9301d。用 verify-card-pass.py 及 verify-paired-read.py 复现，沿用 close-extended 的 FAYO_DATA_ROOT 与 31 份 V6_CLOSE_HISTORY_DIR 实际文件，传入未占用的输出文件。

[本轮完整位置](fayo-1149-card-pass.json)覆盖 68 路与 297 处，50 路读取、194 处实值。79 缺失、15 合规空值、4 过期、4 空集、1 无效。不同于 12 月 18 日 002077 的 56/213 正常启动基线。没有把两个环境相加。开发台账 latestArchivePass 列出累计曾验证、本批未取得的 14 路及 76 处。优先处理同日实报日线与分析 24 处、预封板和短线 12 处。未登录个人数据不补造。本轮是单次字段检查，不能代替逐卡验收。

C40 成对复盘漏传 retained=1，原服务器拒绝 400。诊断与业务页现共用归档查询构造器。[修复后定向核验](fayo-1149-paired-read.json)单次查询 503 无档案，不计成功。未修改上轮数据、计数及签收。

## 2026-12-21 · C22、FN019、FN020、RT006、RT007

基线 4ffba568。桌面和手机 C22 复用原研究工作台的回测组件。点击读取只查已存结果，启动独立，取消仅结束页面等待，切页和账户变动清理旧请求。服务端拒绝把旧 stop、cancel 或 URL 中的 action 当作新作业。查看身份不请求私有研究账户。

[原入口回执](fayo-1149-score-entry.json)由 verify-score-entry.py 在临时原服务生成。FAYO_SCORE_ROSTER 指向 12 月 21 日真实名册快照，仅用于证券身份；FAYO_SCORE_DAILY 指向同花顺杉杉股份截至 12 月 18 日的前复权原件。39 个观察窗口、1 个事件，逐条检查 30 条明细的次日涨幅。编辑启动一次后停止等待，两端读取同一任务。浏览器宽度验证，未代替实体设备。

当日 31 份腾讯日线成交额为估算值，原收盘检验拒绝入样，同花顺抽读仍止于 18 日，东财两笔 5xx。不能把历史单股结果当作本日全市场检验。C22 仍待集成，计数不变。回退本批可用 git revert，保留原账本。

## 2026-12-21 · FD142–148 双端四卡共享披露

基线与回退点 51b4ea2c。12 月 21 日原始披露取沪深同日 12 月 18 日，逐项复算融资、融券和合计金额。主入口 / 与 /m 的 C01、C02、C17、C38 复用同份 /api/state，在缺指数时仍能展开核对，不更新行情时钟。原字段检查入口同步显示披露与采集时间。

[真实双端记录](fayo-1149-margin-entry.json)由 V6_BO/scripts/verify-margin-entry.py 读取独立归档并通过临时原服务验证，含 9 种异常输入拒绝。FD148 原表 L151 明定 null，四处保留 ok-null，不计入 270/297 实值。仅 FD148 从待集成转为候选。正式 453，候选 481，待集成 101，待开发 122，盘中 8，外部 64。此前 36 项确认范围不变。单次整轮仍沿用原始 56/68、213/297，不与此次局部核验相加。

## 2026-12-21 · RT099、RT048 主入口权限切换

回滚基线 24240216。复用原会话客户端，/api/state 与 /api/lock/status 返回的有效角色发生变化时先注销旧页面请求、移除私有展示并拒绝后续操作，保留新凭证供主动重读。与行情是否完整无关，不自动重放写入。

[双端隔离验证](fayo-1149-session-transition.json)由 V6_BO/scripts/verify-session-transition.cjs 注入只含只读角色的状态和延迟流水。两端私有内容均清除，旧页申报未发出请求，使用临时只读凭证恢复。原会话 HTTP 测试 9 项通过。未使用真实账户，未更改正式签收。

## 2026-12-21 · C08、C09、RT091

回滚基线 14b72a62。主入口持仓缺价时禁止借用公共报价或成本价，单票限额缺失保持未知。申报估值不全不报零警告。跟单模拟盘提醒独立展示，静音前重新核对账户期间、修订号及提醒，写后核对版本、截止时间与 muted 布尔值。角色降级清空私有展示。

[隔离双端记录](fayo-1149-declared-entry.json)由 V6_BO/scripts/verify-declared-entry.cjs 生成。临时申报簿阻塞估值，模拟盘提醒在浏览器拦截，跨期零写入，桌面回读一致，手机注入回读冲突后未报成功。未触发真实通知，不能替代真实行情、持仓和通知链路验收，签收与状态不变。

## 2026-12-21 · C23、C37、C26 主入口

基线 a7af6f53。/ 和 /m 的复盘按原 days、日期、代码和冻结版本核对，复用原复盘档案冲突判定。T+1/3/5/10/20 独立显示缺价、待收盘或冲突。归档价与观察价分列。版本切换同时检查代码、身份和日期。个股面板故障不再遮断市场宽度、决策链和板块研究入口。回退用 git revert 撤销本批。

[双端复盘](fayo-1149-review-entry.json)采用合成冻结及日线，原服务计算和原页面，0% 保留，冲突后不计成熟，分母保持。FD155–158 仍缺真实入选档案。[C26 故障隔离](fayo-1149-c26-entry.json)只验证两个独立入口与导航不提交任务，未计实际执行。V6_BO 下 node scripts/verify-review-entry.cjs 及 node scripts/verify-c26-entry.cjs 可复现。更新三处旧静态断言以追踪委托模块和原动作调用，保留 105 路径约束。正式签收与现场验证数量未变。

## 2026-12-21 · MD11、MD14、SYS32、SYS34

[日线继承和 Windows 交付](fayo-1149-kline-windows.md)。基线 f3832349。31 只前复权日线通过两次冷启动，未拉取新行情。七档仍缺统一持久化，不混入研究库或变更签收。Windows 沿用现有 EXE，桌面控制面板、WSL 依赖和 dev 更新通道分开核对。回退时保留外置日线，撤销本批提交并切回原缓存配置。

## 2026-12-21 · C15 FD059–065 申请与审批

基线 06cf8e6d。原 pending-approve 增加可选成对字段 expectedTs、expectedName。原生页面提交所见申请的时间和设备名，同号重申请后过期确认拒绝写入。旧接口调用保持兼容。列表标识、时间、统计及处理记录缺损不显示零待办。回滚用 git revert 撤销本批。

[批次 03](fayo-1149-acceptance-03.md) 7 项提请确认。原页面两种宽度，原登录和审批回读，8 种响应异常，设备通知生命周期 16 项通过。三批合计 36 项待确认，无正式签收变动。未核验实体手机。复现用 V6_BO 下 python scripts/verify-pending-fields.py 新输出路径。

## 2026-12-21 · FN038、FN039 模拟盘维护回读

基线 0ede130a。回退用 git revert 撤销本批提交。原 POST /api/paper 的修复与归档共用原对账完整性判定，历史触顶或裁剪、费用缺失、成交方向不明确时拒绝。归档即使未找到候选也试算持仓及现金，不能核平返回 ok=false，不写账。维护回执新增 fingerprint，原页面按账户、版本及指纹核对，另核实变更持仓数和可见的最近 30 笔保留顺序。超出可见窗口的旧流水由权威账本核验。

fayo-1149-maintenance-guard.json 记录原服务隔离浏览器 1366、390 两宽共 28 条检查，含失败回执、两账与兼容文件字节核对、零变更、非空修复和归档、重启。增量单测 5 项及结算、存档和持仓集成 4 项通过。构造流水未替代实际异常历史副本，两项仍待集成，正式签收不变。

## 2026-12-21 · C03、C06、FN015、STR01 历史批次与六条件复算

基线 b50377c5b63a4a6b128ce646e41f97109e2fe78b，14 项适用 CI 通过，11 项条件跳过。回退可 git revert 本批提交。首两批 29 项提请确认未写入签收。

- kline-marks 和 strategy36 在指定收盘批次时只从该批对应个股的原报价和经哈希验证的日线读取量价，不借用当前 S.stocks、当前涨停池或另取的日线补充。缺证不发布补充测量。历史标记请求不触发副本模拟盘下拉，现有编辑可见的独立成交层仍按权限读取。前端校验时间和批次关联，保留腾讯整手与同花顺原始股数差异，半手向下取整需成交金额同时核验。113 项关联测试通过，含隔离故障样本。
- [独立复算及接口拒绝证据](fayo-1149-retained-rules.json)对照[双身份页面](fayo-1149-close-extended.json)。同一行情原件及 31 份日线，000586 按市值排除，30 只主板股逐股用 Decimal 计算，180 个判断中 14 命中、80 未命中、86 未判定。核对六项汇总、两身份命中名单及评分页与命中页合计覆盖的 29 个唯一代码。600884 仅在评估分母内。002045 的估算成交额不能冒充实报，双角色原接口均未取得不合格结果。待实报日线正向页面、不同板块、换手及行业证据，不能推断全市场准确率。
- 复现时沿用上批 FAYO_DATA_ROOT 和 V6_CLOSE_HISTORY_DIR 指向该 31 份私有原件，在 V6_BO 执行 python scripts/verify-retained-rules.py 新输出路径。原件哈希变化即停止。脚本仅核对该日样本，不用于实时策略。

## 2026-12-21 · C15 双宽度补证与候选确认 02

基线 cd58fd977423baf016ebe8e7a5cd1b1cf0361d7d 的 14 项适用检查全部通过，含逐提交覆盖，另 11 项跳过。可用 git revert 回滚本批。未变更签收或账户策略。

- [E 组 4 项确认清单](fayo-1149-acceptance-02.md)是 01 的增量，原评审与 CSV 保留。FD080、FD081、FD082、FD084 对照本批实际表格，FD083 待真实到期。累计 29 项提请确认，仍未签收。
- 授权设备表与字段校验共用 device-timing.mjs，以服务端 idleAsOf 验证 ts 与剩余时间，拒绝无效授权时点、缺值及冲突身份。原 24 小时策略未变，异常输入与真实页面回执分列。verify_access49.py 原流程和 --isolation 输出与原件一致。仅对临时账户做回归。

## 2026-12-21 盘后 · FN086 联网研究归档与多卡共享

从 f73f68f8a547e0fb302867f0b0c01cb66f2f3a6b 快进，回滚可单独 git revert 本批提交。0a08dd48 与 f73f68f8 的 GitHub 提交覆盖检查出现安装级 API 限流，前者单项重试仍受限。保持原门禁，后续以最新提交逐 SHA 覆盖检查为准。

- 复现旧研究任务异常污染新资料请求。新一代读取者仅等旧任务结束，重新校验时钟与输入，再合并同一代计算。原调用者仍收到原故障。并发故障注入中三位新读取者共享一次新计算，未增加历史适配器调用。
- 复现独占打开失败后清理掉其他写入者临时文件的问题。改用唯一私有暂存文件，仅成功创建后才清理，发布前核对完整内容。截断写入不得发布，失败后可重试。106 项关联测试通过，包含隔离故障注入。
- [杉杉股份并发请求](fayo-1149-public-archive.json)由 V6_BO 下的 `python scripts/verify_context229.py 新输出文件` 取得。编辑端两个真实请求共用同一份 0600 归档，读回和响应一致，观看端无结果，参数冲突返回 400。市场和个股资金请求均为 HTTP 错误，不能从报告日期推断资金已到。保留 FN086 缺口，本次没有模型推断或全卡签收。

## 2026-12-21 盘后 · SYS10、SYS11、SYS13 后台故障及续跑

基线 0a08dd4847107b708bdd77f927498a40517113a0。本批回滚用 git revert 本批提交，保留前批盘后回执。首批提请确认仍锁定 36fb97c7 产品，未改正式签收。

- 全市场、持仓、精选池和十四条件的受保护定时任务异常先记入调度诊断，再由计时器边界隔离。沿用手动和自动共用锁、原调用周期和下一轮恢复方式。持仓去重保存及回滚失败属于故障，时效拦截属于正常拒绝。异常可能发生在发送阶段，不据此推断发送次数或自动补发。仅回调结束不证明业务成功。
- 旧逻辑审计入口仍寻找已被共享写入器替代的局部 rename。现按两个真实调用点检查独占暂存、文件同步、临时读回、原子替换、目录同步、正式读回及失败回执，变异测试覆盖删步骤与绕过写入器。运行 node _test_logic_audit.js 得 104 通过，0 失败。调度和持仓故障注入只在隔离测试中执行。
- [后台研究回执](fayo-1149-detached-research.json)的复现命令为在 V6_BO 下执行 `FAYO_VERIFY_REAL_INTERVAL=1 CHROMIUM_PATH=/usr/bin/chromium node --test scripts/check-cloud-detached-background.js`。测试保留原研究注册和 Worker，隔离其他采集与推送，市场时钟及供应商是测试输入，定时器按真实间隔等待。浏览器只访问本机匿名入口。关闭 1440、390 两个浏览器上下文后 117338 毫秒内新增两份记录，进程终止再启动后保留三份原哈希且未重新请求，继续新增一份。此证据不用于实盘、真机、策略收益或后台扫描全部完成的判断。SYS10、SYS11 仍需实际交易窗口双端及存储复核，SYS13 仍需业务异常链路集成。

## 2026-12-21 盘后 · C03、FD176 限量补读及范围一致性

从 25b2f310e3106190f8283f6cf494fb11fc0e05dc 快进，回退可对本批提交执行 git revert。01 批仍以原产品提交为准，未签收。新页面代码触发 01 批复用保护，原清单须在 25b2f310 的独立检出核验，不能将其作为新版本自动签收依据。

- 在 V6_BO 下用 `node scripts/prepare-scan-history.js --inspect 目录 日期 私有目录 tx eligible` 离线清点。新增 `--batch 数量` 替换 `--inspect` 后，先校验全部留存文件，再单路限量请求，每次 1 至 256 个代码，失败计入上限。remaining 为未尝试，missing 为本次失败。原始文件只增不改。遇限制暂停，不改源绕过。
- 独立复制原 27 份回执，其中 26 份在范围内。限额 220，尝试 10 个代码，成功 4，服务端 5xx 共 5，受限 1 即停。未尝试 2995，含失败尚缺 3001。后续须待来源恢复。沿用下节脚本，将日线目录改为这批 31 份原件，输出至新文件。
- [页面证据](fayo-1149-close-extended.json)与上次使用同一收盘行情，原日线哈希全部保留。30 只参评、14 只命中、29 只评分。规则 3 和 4 全部未判定。编辑 1440、只读 390 两种浏览器实测页面分母、缺失和未认证文案，三层 completeForScope 和 fullMarketVerified 必须均为布尔 false，状态、回执、内层快照时点相同。57 项页面相关测试、2 项采集测试通过。仅为 close 历史范围，未覆盖原实时接口、跨页或实体设备，保留原状态。

## 2026-12-21 · 候选验收 01 与 C03 盘后同批复算

产品提交 36fb97c7e5b0b8d7c033e1451f68d6c47394f53c 的 14 项适用 CI 已通过，11 项跳过。Windows 本地候选包摘要 f95200af0dbbfe7a37b401a3bcd879200429ad643ecfbf49b83bd866ea5be3e6，2441 份清单校验通过，未签名。此批只增补评审与验证工具及证据，可按 git revert 回退，不涉及生产。

- [首批确认单](fayo-1149-acceptance-01.md)。未签收候选 480，按原编号 25 项提请用户确认、219 缺产品页、124 缺真实行情、112 缺集成等证据。没有改动签收，未确认不得结转。原 1229 项计 933 已验证（其中 453 正式签收）、102 集成、122 开发、8 盘中、64 外部。开发与补证继续并行推进。
- [C03、FD176 正向样本](fayo-1149-close-partial.json)。同一份 2026-12-21 收盘名册行情，补入 600884、600276、000586 与原预筛前24只腾讯前复权日线，保留原时钟，成交额估算不充当实报。同花顺三只日线仍停留在 12-18，未混用。实评 26、缺日线 3005、排除 2543、未观测 8。13只命中，条件2为5只、条件6为8只。独立评分25只，与命中数不相加。条件3和4各26只均未知。
- 在 FAYO_DATA_ROOT 指向原隔离根目录、V6_CLOSE_HISTORY_DIR 指向同日腾讯样本目录时执行 python scripts/verify-close-partial.py 新输出路径。编辑1440、查看390逐行展开命中与评分，逐条匹配六项判断、原行情、历史摘要、评分显示值及时间。双角色各核对38行，未发通知。不是盘中或全量通过。后续按原预筛和供应商限制补同批日线、资金及换手证据。

## 2026-12-21 盘后 · C03 全市场日线缺口

基线 879c86977f45da7899130598b8b9c193bc61ae19 远端 CI 14 通过、11 跳过。本批可 git revert 回退。933 验证、102 集成、122 开发、8 盘中、64 外部，正式签收 453 不变。

- [全市场盘后原行情与隔离空日线目录](fayo-1149-close-input-gap.json)。新浪名册 5582 只，腾讯有效观测 5574，未观测 8，按原策略排除 2543，剩余 3031 缺日线。只验证缺口，不能据此判断生产日线覆盖。编辑 1440、查看 390 的首页机会池、行情工作区和 Muse 均核对显示，未经真机验证。
- 输入可对平且无可判定样本时，工作线程单独返回诊断，避免连续快重试。/api/state 只在日历、名册和行情批次相符时携带 closeInputGap。策略、分页、学习、个股读不到该诊断作为结果。仍保留定时重读和目录变更触发。增量 30 项通过，临时测试目录补入合格样本后可恢复，未用测试样本充当业务命中。
- 使用 FAYO_DATA_ROOT 指向已有 fayo-history、fayo-quotes、ob36 的隔离根目录，执行 python scripts/verify-close-input-gap.py 新输出路径。在当日盘后运行，不改时钟。下一步仍需足量同日原始日线和正向策略验证。

## 2026-12-21 盘后 · C03 机会池回执及复盘来源隔离

基线 3207ab4838fb91c57ea9688d235fed6bed25e585 远端 CI 14 通过、11 跳过。回退用 git revert 本批提交。933 验证、102 集成、122 开发、8 盘中、64 外部，正式签收 453 不变。

- [C03 与 FD176、225、226、243、244](fayo-1149-pool-receipts.json)。使用前批原名册及北交所盘后样本，发现过时的 exchangeListing 导致整页状态被拒。现按已有独立数据块规则排除，保留身份和顶层拒绝。编辑 1440、查看 390 均加载 22 池。检查五条路径，缺档、未发布、无权不记零，查看者未请求洗盘。未认证真机或自然盘中正样本。
- 行情页与 Muse 归档、路由共用 pool-receipt.mjs 复核零命中、日期、覆盖和列表计数。旧测试把仅 candidates 空数组当真零，改为要求判定回执并保留可证明的零。独立浏览器复验用 python scripts/verify-c03-receipts.py 新输出路径 名册目录 腾讯原批次JSON 2026-12-21。首页和行情总览仍可单独查看 18 页历史换手证据。
- 统一原生回执布尔值检验，学习诊断不得用畸形 ok 当成功。REVIEW02–05 拒绝、残缺及零行涨停源池不能给非空梯队背书，畸形分档隔离。架构收敛与专项增量测试通过。后续仍需同一批次真实命中、截断与翻页、权限、盘中重算证据。
- 3207ab48 候选包进程间原档复用一致。600000 新浪和腾讯各 120 根历史回放，观测相隔 249436506 毫秒，禁止混用。原 11 月 28 日历史时钟下 /api/research/complete-run 的 89 个候选在四套比较中均未判定，模拟收益为空，查看者不可重算。

## 2026-12-21 盘后 · FN110 未复权历史与原件回放

基线 fe037379ced7ac48060db5505cc3e9fd94aabfee。回退用 git revert 本批提交。933 验证、102 集成、122 开发、8 盘中、64 外部，正式签收 453 不变。

- 历史研究采集拦截响应、数据块和腾讯证券块的失效状态。历史回执复核同时核验来源与原件封装，撤回数据不能通过回填、双源比较进入研究。四组增量 43 项通过。
- [独立未复权核验](fayo-1149-history-isolation.json)。000586 两源本次请求非 200，不替换前复权缓存。原新浪 600000 档从 06-04 至 11-27，按原字节哈希及 Decimal 逐条核对日期、开高低收、成交股数和可知时间，120 条相符。隔离回放得 25 完整周、4 完整月，成交额全部缺失。仍缺同股双源同窗有效观测、冲突和时效复核，不认定 FN110 已完成。

## 2026-12-21 盘后 · FN086 公共研究资金身份与故障隔离

基线 fa54fc4c5c0acf73142ad45983259db429e17f8b。回退用 git revert 本批提交。933 验证、102 集成、122 开发、8 盘中、64 外部，正式签收 453 不变。

- 公共研究与收盘复核共用资金解析。个股、板块须由响应明确给出对应代码和市场。拒绝数组隐式转换、缺失身份、撤回及冲突，保留原有大盘组合兼容。排队取消保留原错误码，统一中文提示。增量测试覆盖身份隔离、重复日期、研究闭环、收盘及排队取消。
- [600276 原采集器隔离记录](fayo-1149-context-isolation.json)。本次未指定板块。东方财富个股及大盘资金 HTTP 503，涨停和炸板池单独返回同日记录。不能用池日期认定资金有效。FN086 仍需同日真实个股资金行、完整板块来源及研究截点验证。

## 2026-12-21 盘后 · MD23 北交所股本与换手核对

基线 74c96965eacdf70e39e54241f5910df19cbdd4ba 的 CI 14 通过、11 跳过。恢复可在唯一开发分支 revert 本批提交。原始 1229 项仍为 933 验证、102 集成、122 开发、8 盘中、64 外部，正式签收 453。

- [C02 与 MD23 盘后证据](fayo-1149-bse-turnover.json)。原采集器校验沪深北 5582 只当日名册，本次腾讯样本只取北交所 360 只，报价时间早于批次完成约 4706 秒，不具实时性。按 18 页原始流通股本及每手 100 股，以 Python Decimal 逐股核对 JS 整数复算。350 只两位一致、10 只有异。未认定差异原因，不覆盖原报，不送策略、训练或交易。
- C02 复用 /api/state 原有 bseTurnover 及 szseTurnover，在首页与行情总览现有收盘区核对。同日原名册缺失、页摘要重复、时钟错位、样本不平不显示。1440 编辑与 390 查看分别展开首页、行情总览并对照全部 18 个原始页摘要，无通知。复核用 scripts/verify-exchange-turnover.py 新输出路径 私有名册根目录 腾讯原批次JSON 2026-12-21。
- C06 复用 /api/kline-marks 原 exchangeTurnover 计算，按证券代码区分北交所与深交所。检查原始股数、快照、日线版本和时点。增量测试 86 项通过。北交所 920000 至 920003 的腾讯日线网关 501，个股自然正样本未通过，未替换为其他来源。沪市股本、股本盘中变化以及同批同日 C06 实页仍待核，MD23 不转完成。

## 2026-12-21 盘后 · 复盘资金冲突隔离

基线 4494468d0f55746ce616468fa8c9627f75d6b570 已通过 14 项 CI、跳过 11 项。回退本批用 git revert 对应提交。原号与签收不变，933 验证、102 集成、122 开发、8 盘中、64 外部，正式签收仍 453。

- [FN086、MD08、MD12 分项证据](fayo-1149-close-flow-conflict.json)。600884 两次并发请求合并为一份归档。东财市场及个股资金均未取到。另测新浪超大单口径，响应行无代码，按固定 URL 请求，其价格 9.85、涨幅 2.60417%，与腾讯同日未复权收盘 9.84、2.5% 不符。无法据此判断哪个来源正确，未合并，不补东财缺项。此为独立比对，不表示该股入选涨停复盘池或具有同秒行情。
- close-stock-details 与 market-recovery 补读按原价核对，新浪无行内代码时额外要求已有独立价格。写入前再次比对，价格更正或重启读档时清除不匹配的资金字段，独立技术指标保留。仅有价格而没有资金参考价的旧记录需重新采集。59 项相关测试通过。
- 复核用 V6_BO/scripts/verify-close-flow-conflict.cjs 加私有宽度目录，仅在原始冲突仍存在时产出证据。接下来仍须同日东财原始行、自然盘中样本与完整归档，不调整验收标准。

## 2026-12-21 盘后 · RT071 市场宽度读取

基线 2f36e28202ec4db70c945548fd8e20dcd1769a1b 的 CI 为 14 通过、11 跳过。回滚本批用 git revert 对应提交。RT071 从开发转待集成，合计 1229，验证 933、集成 102、开发 122、盘中 8、外部 64，正式签收 453 不变。

- 仅固定市场范围的 POST /api/research/eastmoney-breadth 共享尚未完成的上游读取，不缓存结果。调用者仍分别鉴权、校验参数和响应前复查权限。与含北交所的研究、定时扫描及私人回执隔离。22 项相关增量测试通过。
- [RT071 回执](fayo-1149-breadth-retry.json)。隔离 HTTP 故障注入验证两个编辑并读、其中一个中途撤权收到 403、另一个收到来源失败并可重试。独立页面验证用 scripts/verify_breadth156.py 新输出路径 --standalone，首次注入浏览器断网，重试请求真实上游，未取得快照，页面清空旧结果。另一次直接适配器探测网关 502。不能以历史收盘替代或将 HTTP 200 计作业务通过。
- 待上游恢复核对原始分页、有效范围和结果展示。FN112、C26 及原交易时段要求不变。

## 2026-12-21 盘后 · 共享个股财报

基线 98406fa5a9c2ef33e8baf2ea1a32d69307885d04，远端 14 项通过、11 跳过。回滚本批可在唯一开发分支 revert 本批提交。开发验证 933、待集成 101、待开发 123、盘中 8、外部 64，合计 1229，签收 453 未变。

- [FN013、C06、C19、C40 真实实页证据](fayo-1149-issuer-period.json)。600884 在 1440 编辑与 390 查看页面读取相同版本，三卡在诊断展开逐段核对。一次公告任务，累计期财报适配器一次。东方财富 2026-09-30 三季报，毛利率同比增加 4.31 个百分点，每股经营现金流同比减少 0.3976 元。原件和模型推断未核，C19 继续外部阻断。
- 原 /api/analyze?view=issuer 的 issuer.financial 可缺省。复用公告队列的并发、过期、事件修订及来源限流。含报告期、披露日、修订日、收到时间、源摘要和人民币数值，只给当前研究使用。日期披露不能推定盘中首次可知时间，禁止倒填历史信号或重算原评分。无有效目录不启动此补充，F10 失败保留目录。仅支持通用企业口径。
- 176 项增量测试通过。一次在线读取未取得财报，保留公告，随后复测成功。复核脚本 V6_BO/scripts/verify-issuer-transcript.py 需传新输出文件与同股真实行情缓存。下一步仍需对照原始报表及有来源的候选、学习与风控资料，不能用当前公开数据替代历史可知凭证。

## 2026-12-21 盘后 · 跨账号接续批次

唯一开发分支 feat/muse-frontend-wiring-20261218。起点 7c0939384e3361c43900a336c5ac60633d89051f 已含交接提交及 #1148 的 561e4121。保留原历史，回退本批用 git revert 对应提交。只在本分支推进。默认主代理独立，受影响测试增量执行。

原号仍 1229，正式签收仍 453。开发验证 933（含签收），等待集成 101，待开发 123，盘中 8，外部 64。RT103 从开发转集成，未签收。证据见 [本批回执](fayo-1149-cross-session.json)，按以下范围解释。

- 600884 双角色实页见 issuer。原队列绑定同股同日期同标题转载段落，原件未核。C06、C19、C40 诊断展开共享一个版本，非全卡验收。历史研究只投影文字，不进入报价、策略、账户或学习。15:10 后当日日线仍提示未认证终值。设备建会话阶段两次通知入口，隔离无通道，研究阶段零次。无模型推断。复核用 V6_BO/scripts/verify-issuer-transcript.py 输出路径 同股原始日线缓存。
- C03 收盘复算与原榜分页隔离，同刻冲突和跨期失效。breadth 只有量价横截面，缺同期历史，不能声称全市场已评估。保留原停采状态。
- FN115、STR05 见 strategy。核对标的、日期和成本口径。12 股历史回放，411 次通过，H5 没有可判样本，缺公司行动声明不能推算收益。Radar 见 radar、sector，11 条原信号及部分路径，行业和概念探测 503。
- risk 用 603659、真实快讯与隔离模拟持仓，非真实账户。RT024、052、075 见 learning，空输入与权限拒绝不算学习成功。C23、C37 撤销证据后不再展示收益。
- RT103 见 privateProbe，隔离历史为构造样本。拒绝与互斥已实测，原始非空回执及恢复仍缺。不得为补证发送真实通知。

下一批先按原路由缺口和未判定字段推进。全量回归、盘中有效信号、财报与外部原件、长期稳定性仍待验证。禁止将候选进度写入正式签收。

## 2026-12-21 · #1149 换手率倍数统一

[STR01 原始条件核对](fayo-1149-turnover234.json)。实时扫描与收盘复盘复用原 quantHistoryConditions。条件 3、4 缺前五日任一有效换手率时不缩短分母。保留当日真实零换手和独立条件，未改阈值。12 月 18 日 5571 份完整同花顺日线前后结果相同。12 月 21 日 239 份腾讯日线缺证，条件 3、4 全部未判定。未改安装、认证、发布链或数据格式，未部署。回退使用独立工作区 54c6269dd4babbcebc2b1c8f22a1dda0e9f2264a，保留原始数据。

上批 54c6269d 的 Windows 安装与验证已通过。GitHub 安装账号 API 限流导致 [原提交覆盖检查](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/50753400728)失败。先核对最新头检查，不盲目重跑或手工改状态。前五日不足用定向 HTTP 测试核对，未取得自然盘中实证。600776 的同花顺单次样本仍止于 12 月 18 日，不重试暂停的腾讯批次。当前分类及正式签收无变化。

## 2026-12-21 · #1149 公司行为与复盘交接

[原始日线核验](fayo-1149-actions233.json)。C37、STR07 和 Radar 共用窗口，区分已声明发生公司行为、缺少声明和已声明无事件。已发生的窗口不再触发重复补价，缺证与受影响窗口不计算表现和止盈止损。真实 26 股 3120 根日线没有公司行为声明，已发生分支只有定向测试。未改安装、认证、权限或部署入口。未部署。回退至独立目录 336aa4938a7d249540eca63da682c16c0fcf6f9e，并保留配套原始档案。

### 接手时先核对这一节

本节优先于下文历史快照。上批 336aa493 的适用检查 15 项通过，11 项跳过。当前完整 SHA 从 PR 头和 git rev-parse HEAD 取得。正式签收 453，保持不变。原始台账仅 docs/validation/fayo-168-20261217/items.csv，候选状态见 fayo-1149-development.json。已验证 933、待集成 100、待开发 124、待盘中 8、外部阻断 64，合计 1229。自主 224。本次无新增候选完成。

1. 公共供数。保留原采集。交接检查时本机 PID 537057 存在，跨账号不可假定进程或目录仍在。腾讯日线批次自行暂停，原日志无法确定原因，不绕过限制。恢复前只运行下文 --inspect。已验证 239 份，符合评估范围还缺 2792 份。换手率条件 3、4 缺前五日口径，禁止估算或拼接。东财同口径资金缺证。
2. 统一接线。按 remainingByModule 消化待集成和开发项，先查 RT024 /api/learn-fused、RT052 /api/reference-strategy-stats、RT075 /api/research/learning-runtime、RT091 /api/risk-workbench 的真实业务输入。64/68 条通过。卡片字段 270/297，27 个缺口如下。正常空账户不报故障，空值不冒充已取得指标。
   - missing　C11/FD017、C23/FD155、C37/FD155、C23/FD156、C37/FD156、C23/FD157、C37/FD157、C23/FD158、C37/FD158、C03/FD182、C03/FD200、C03/FD226、C03/FD229、C03/FD244
   - ok-null　C06/FD031、C01/FD148、C02/FD148、C17/FD148、C38/FD148
   - ok-empty　C03/FD116、C03/FD225、C03/FD243
   - stale　C01/FD137、C02/FD137、C17/FD137、C38/FD137
   - invalid　C03/FD176
3. 研究及复盘。V6_BO/scripts/verify_action233.cjs 经原读取器和 reviewStored 处理 24 只腾讯股票的五个窗口，120 个窗口均缺公司行为声明。另两只新浪仅按公开研究读取。不得用公告目录没有事件代替无公司行为证明。src/core/daily-pick-review.js 和 public/nova/producer-review-contract.mjs 等已接入三态。核对后续同源声明、交易日历及公告正文。原价核对和异步多卡共享详见下文。外部 AI 综合推理仍缺完整实证。
4. 真实验收。FN029、FD137、FD182、FD200、FD229、MD15、MD16、MD36 等待自然盘中回执，先查既定安排，不重复排程。64 项外部条件见逐项台账，不重复探测。冻结 UI、40 卡、全部策略和长期稳定性未全量签收。只跑受影响验证，集中集成后再统一回归。沿用 #1148 已有整合历史，不重新合并。

## 2026-12-21 · #1149 独立发布同源原价

[C37、STR07 三路策略原价回读](fayo-1149-close232.json)。239 份日线隔离执行，趋势 30、连续收涨 2、涨停前 20，共 47 只证券。首次冻结保留独立原价及同源前复权核对，未改策略阈值、历史档案或正式决策。安装、认证、发布入口不变。未部署。回退至独立目录 189c41039f546936013df7f8e714598ff488b28b，保留数据副本。

上批 189c4103 的适用检查 15 通过，11 跳过。server.js 在原三路扫描发布时经 pick-producer-freeze.js 复用 closingBasisReview，仅将同批、同源、同证券、前收与收盘严格相等的独立报价凭据存入私有发布上下文。producer-review-readout.mjs 在原明细回显。scripts/verify_close232.py 使用原数据目录内的股票快照、settled-tx 日线与两份已保存模型，在临时目录执行三条接口并选择当日复盘页。仅核验原价及待收盘，旧档缺证不补写，收盘原报不作即时决策。后续需在自然到期后凭同源未复权日线、公司行为和交易日历回验，不移用本次隔离记录。C37 仍在开发，计数不变。

## 2026-12-21 · #1149 独立发布复盘窗口

[C37、STR07 真实归档双宽度验证](fayo-1149-windows231.json)。235 份发布记录中趋势扫描 275 行，去重后 221 个版本。1105 个窗口中原发布缺证 221，待收盘 442，日历未核实 442，已回验 0。未替代正式决策分母。变更限于回读投影、原页面及缓存版本，安装、认证和发布入口不变。未部署。回退至独立目录 29ab7b1479608bfca24b7797abd97d3042f5a4ff，保留原档。

上批 29ab7b14 适用检查 15 通过、11 跳过。用 FAYO_VERIFY_MATURE=1 与 FAYO_DATA_ROOT 指定原归档父目录执行 scripts/verify_producer139.py，读 12 月 18 日前 344 条原始事件，核对 12 月 21 日到期窗口。全部独立信号共 335 个 T+1 缺证。下一步从新发布时点留存同源原始价和标识，核对交易日历及公司行为证据。不得将原 tx、em 简码或前复权日线改写成未复权原始凭据，不回填旧信号。C37 保留开发状态。

## 2026-12-21 · #1149 收盘归档续采与同批核对

[收盘与页面实证](fayo-1149-close230.json)。MD02、MD18、STR01 复用上批独立运行包 2f13199a05611161da944d010d752a42f1f7700b。市场总览到六条件命中页同批，239 只评估，238 只有评分，97 只命中。尚缺 2792 只符合评估范围的历史。原采集已自行暂停，旧日志无法区分连续缺失与访问限制，不盲目重试。未修改运行服务、安装、认证或发布入口，未部署。回退使用上述独立包并保留原档。

从 V6_BO 执行 `node scripts/prepare-scan-history.js --inspect <收盘目录> 2026-12-21 <腾讯私有目录> tx all`，只核验不联网。5574 只有量，239 份有效，全部范围缺 5335，含规则排除的 2543。下一步确认来源恢复和交易日后再按 eligible 续采，保留各来源独立目录。新采集先检查全部已有档案，限制立即暂停，不绕过治理。新回执只记固定错误类别及有限证券样例。002212 同花顺仍止于 12 月 18 日，前五日换手率未齐，不把估算成交额当实报。候选和正式计数不变。

## 最新进展 · 同股同步、资金取证及收盘门槛

上批 de5a2b7ee8cd30ea10f21de8ad735abfb4a7cade 已推送，15 项适用检查通过，11 项跳过。[本批证据](fayo-1149-refresh229.json)按原编号关联，不改正式签收。

* C06、C19、C40、EV15。public/nova/news-risk-receipt.mjs 合并同一客户端与证券的读取。显示期每分钟向本地复核有效版本，重新可见时复核。已过期、错证券及失效版本不得沿用；原交易日、快照或报价编号不符时只展示目录。scripts/verify_issuer228.py 验证三卡首次和恢复可见各一次共用读取，保留展开状态。服务端对两股各一次目录读取。未验证自然事件发生与公告正文。
* FN086、FN087、RT060。scripts/capture-public-market-context.js 只合并完全相同的在途采集，server.js 拒绝歧义参数。src/research/automatic-research.js 及前端失效处理防止新证据复用旧研究时点。scripts/verify_context229.py 实取600884双请求单归档，两路东财资金源失败。不得混用其他定义资金或更改原历史决策时点。
* MD02、MD18、STR01。scripts/prepare-scan-history.js 复用原日线有效性检查，拒绝未完成、错时或异股档案。scripts/verify_market229.cjs 核对原始快照、三所证券分母和轻筛。核实日线前不得把轻筛计入策略完成。已有采集不重启，延用原来源及日期隔离目录。下一步按已核实收盘日线重放并登记实际评估、缺输入、排除及命中。
* 候选验证933、待集成100、待盘中8、开发124、外部64。接口64/68、字段270/297。正式签收453。外部推理、当日同口径资金与自然盘中核验仍保留缺口。

## 上批 · 联网目录、收盘证据与同版分发

先读[个股深度分析](../requirements/fayo-stock-deep-analysis.md)和[联网联合分析与分发](../requirements/fayo-online-ai-integration.md)。上批 e4ff853a6dd535fd8135c23193d97039d7f2833b 已推送，15 项适用检查通过，11 项跳过。规范随 scripts/export-1149.py 导出的证据包保存。以下为[双端实测](fayo-1149-joint228.json)，未新增任务或改签收。

* C06、FN013。server.js 的 analyzeStock 复用 src/core/stock-measurements.js 对同股连续已完成日线做5、20、60、120日计算，越过前20日上沿也只待确认。两个实测样本各100根，120日保留未判定。688049 同批六条件第3、4、6条命中，原财报四项可回查。600884 不从查看动作推导入选。
* C19、EV15、FN084、FN086。GET /api/analyze?view=issuer&code=600884 经原授权读门禁，src/server/issuer-research-queue.js 异步复用 src/research/issuer-public-facts.js。有效期内共享当前目录和原收盘批次的只读比较，披露日期、查询时间、行情时间分列。每只实测证券只进入一次适配器，最多15条，不证明全文及源覆盖。限并发2、总积压16。停用或失败不阻塞内部结果。临时隔离进程仅在 V6_PUBLIC_ISSUER_READ=1 时允许该项公开目录读取。
* C06、C19、C40。public/nova/news-risk-receipt.mjs 共用，muse-live.html、muse-live.js、market.js、research.js 与 card-audit.mjs 走原位置。scripts/verify_issuer228.py 在隔离副本回放休市显示会话，保留真实查询时间。1440 编辑端600884、390 查看端688049 各核对15条来源。600884 在三张核验卡复用同一版本。未校验所有原卡。RT060、FN087 另在002077自动研究页面核对同输入哈希。定向39项及发布兼容37项通过。
* 下一步优先消化待集成与开发共同缺口。补公告正文与修订、行业政策和主营、估值等证据，核对事件更新时已打开页面的失效、重点名单调度、跨批风险及同类去重，再按原字段核对其余业务位置。尚无合规零费外部模型推理实证，不把规则解释冒充模型。保留8项自然盘中验证，未运行的完整回归、未证明的1229项均不晋级。

## 上批规范基线 · 个股、联网与卡片联合研究

接手先读[完整个股要求与原号映射](../requirements/fayo-stock-deep-analysis.md)和[完整联合研究及分发要求](../requirements/fayo-online-ai-integration.md)。持续目标已更新。任何执行者不得删减、另起系统、重复蒸馏或扩大1229项。下文历史进度按最新小节优先。

* #226 基线 7cfd6a141734a1212d57bcd70ebde0ea5139451d 已推送，15 项适用检查通过，11 项跳过。正式签收453不动。开发验证933、待集成100、待盘中8、实际开发124、外部64。接口64/68、字段270/297，新增规范不作为验收证据。
* C19、FN084、EV15、FN086 已有 V6_BO/src/research/issuer-public-facts.js 和 src/server/issuer-research-queue.js。[实际目录证据](fayo-1149-issuer227.json)含上交所600884与新浪002077。仅确认目录、来源链接、披露日期和查询时间，未核实正文或精确发布时间。队列合并请求、限制积压、失效及失败退避单独验证。
* FN013、C06 的 src/core/stock-measurements.js 新增连续收盘位置与前20日箱体，RT060、FN087 的 src/research/automatic-research.js 和 public/nova/research.js 复用原体系和36规则。只读解释，不授予交易、通知或训练资格。
* 下一步先接共享研究数据到个股、自动研究与新闻原入口，再按原卡业务字段分发。验证同批真实个股、双端页面、切股、断网和修订。目录检索与规则解释不能计作外部AI模型推理。仓库运行边界见 AGENTS.md。未取得合规零费用模型、全部公告正文、行业政策归因及全卡端到端证据前均保留缺口。

## 最新进展 · 第五条归档板块证据

上批 a3fe50813dec14cbba4adcc18cd20f789ce0c1ad 已推送，15 项适用检查通过，11 项跳过。[本批](fayo-1149-groups226.json)沿用[上批](fayo-1149-inputs225.json)同一东财池文件、31 份逐股日线和 28 份缺口。未取得全部策略成熟结果，STR01 仍待集成。未新增签收或盘中回执。

* server.js 在启动恢复时登记涨停池原实例，src/core/live-fourteen-evidence.js 核对证券、板块、归档和接收时点、来源、交易日、同批数量及重复项。仅在原分组为空时为十四条件研究补充第 5 条。未修改 S.ztDayProbed、实时分组或账户，禁止交易、训练及通知。C20 与条件池同时显示原始时点和非实时标识。
* scripts/verify_inputs225.py 已加入逐股独立行业计数及双端归档提示核对。同一个 79 只证券的东财原池，原样本范围 59，评估 31，缺输入 28。按原阈值，24 只可由同板块数量支持，7 只第 5 条仍未判定。研究通过 11 只，未判定 20 只。不得与另一个时点的线上批次直接比较命中数。定向检查 46 项与放行兼容 37 项通过。

## 前批 · 十四条件输入与并发

上批 6e6c5b9895cecafd86480293177992b90f38cd26 已推送，15 项适用检查通过，11 项跳过。[离线原扫描和日线凭据](fayo-1149-inputs225.json)。本批独立回放，不能反推 13:59 批次的缺失原因，不算自然盘中或精选池归属，不改变 STR01、SYS06、RT052 状态。

* server.js 的 computeMyRules 及 src/core/live-fourteen-evidence.js 共用在途执行，拒绝缺失评估行。POST 结束复核编辑身份，未产出新批次不当作成功。保留 60 根门槛、原窗口和报价时效。C20 与十四条件池经 public/nova/fourteen-receipt.mjs 共用缺口校验，重复、重叠或不明原因不通过。旧批次无逐股原因时明确提示。
* scripts/verify_inputs225.py 传入新输出文件与含 readAt 毫秒时点、stocks_snapshot.json、ztPool_snapshot.json 及 .kline_cache 的获准公开行情目录。临时进程回放时钟，阻断 em.fetch 系列并让失败延迟 75 毫秒产生重叠，统计原扫描次数，不造行情。四个重叠编辑请求一次执行。59 只中 26 只仅有保留值、1 只无日线、1 只交易日不符。31 只各用 101 至 109 根腾讯日线，4 只研究通过，27 只未判定。编辑及查看双端逐条对照 434 项原判据。离线与原始盘中两批分开，不能合并样本或据此评价收益。

## 前批 · 十四条件判据与恢复

上批 3fc0f5539101fe1acb978a626dfc9007cbdfcde4 已推送，15 项适用检查通过，11 项跳过。[原始零通过批次](fayo-1149-rule224.json)与[早先的通过批次](fayo-1149-rule215.json)分开核对。SYS06、STR01、RT052 仍保留原状态。原候选池无独立来源标注，禁止按同股补归属。

* src/core/market-display-snapshot.js 接受旧 30 条和新 120 条的完整留存窗口。零通过批次核对原始分母和未判定数，变更后即时持久化。阻止乱序命中回写。42、120 条与重启用定向测试验证。
* src/ui/reference-strategy-stats.js 从原板读取留存未判定证券及缺数条件编号。public/nova/fourteen-receipt.mjs 为 C20 和条件池统一计数。scripts/verify_rule215.py 传入新输出路径与原快照目录，双身份从原卡实点进入条件池，核对 12 月 21 日 13:59:25 的 59 只候选。58 只缺输入，唯一评估的 002583 缺第 6、7、8、12、14 项。通过和排除均为 0，待核 59。原件未说明 58 只逐只缺失原因。未作盘中确认。

## 前批 · C26 已存板块档案与收盘摘录

上批 f27f94e9e16f7d0cc02a31357d7d0cd0e21043db 已推送，15 项适用检查通过，11 项跳过。[双宽实操回执](fayo-1149-sector223.json)承接[原目录回执](fayo-1149-sector153.json)与[权限及重试](fayo-1149-sector-reading.json)。仅 FN081 已存读取转候选。C26 整卡真机、FN082、FN083 与 RT082 保留原状态。

* public/nova/tianshu.html 的 C26 不再对仅 POST 的决策链、宽度和关联任务发送 GET。未选股只读 public-sectors 和 stock-observation-status，原工作台显式操作。public/nova/research.js 共用目录校验、失败原因和收盘行业面板。src/core/public-sector-research.js 从已核事件返回成员批次哈希、归档时刻，与后续目录版本分开。
* scripts/verify_sector223.py 使用 verify_refresh222 的历史目录配置，另需原 check/data/close-review-reports/2026-12-18.json 和 FAYO_SECTOR_ARCHIVE 指向的目录存档。隔离回放 12 月 21 日开盘前，查看端锁定。编辑端双宽实点 C26 及原 lab/sources，行业和概念原回执各 HTTP 503。两端另读 12 月 18 日封板与炸板行业摘录，逐条核对 67 只的代码、名称、行业。未将摘录归为全目录，未运行采集、通知或交易。

## 前批 · 双端行情刷新

上批 7340216b27ca7ff1d95e403985668a43c56a3372 已推送，15 项适用检查通过，11 项跳过。ACT03 转候选完成，[双端回执](fayo-1149-refresh222.json)。入口 public/nova/tianshu.html 的 fetchChan 读取 /api/state，板块和宽度刷新不写共享个股，重点刷新校验时点、来源和交易状态后才注册重点股及雷达。暂停时允许单次读后台，失败保留原时点，不显示自动重试倒计时。手动读取不强制供应商采集。

脚本 scripts/verify_refresh222.py 复用 verify_pages85 的 FAYO_DATA_ROOT 及 V6_CLOSE_HISTORY_DIR（ths1149 与 scan1149），传入不存在的 JSON 输出路径。隔离回放 12 月 18 日腾讯收盘行情与新浪名册，390 触控只读、1440 鼠标编辑，两端实操暂停、断一次请求、单次重读、恢复、详情刷新。宽度时点 16:15，指数时点未核实。暂存隔离另用两条原报价做映射对照，未发布信号。未验证真机及自然盘中，不替代 UI11 或 ACT05。23 项相关检查通过。

## 前批 · 盘中动量与每日选股复盘

上批 8716b7536a68f4cbf0d53737fd8027368c617505 已推送，14 项适用检查通过，逐提交核对受限流影响。本批[五次请求时点、原始名册和中央冻结缺口](fayo-1149-scope221.json)，沿用[上午原批](fayo-1149-momentum200.json)。冻结 UI 及阈值不变，未增加依赖。

* FN005、POOL04。server.js 的 intradayStrongScan 按原版本、名册、范围、时段与期限复用未判定结果，编辑重算重新取数，逐次附加哨兵，不修改共享结果。public/nova/market.js 单列名册缺报与缺原生涨速。13:40 快照 5582 只，范围内 4423，排除 4145，未判定 278。13:50 快照收到 1800，名册中未收到 3782，范围内 797，排除 738，未判定 59。两个原批均有两次主动重算，后续只读未重算。未断言缺报原因或零命中。混合命中和缺项仅定向测试，待合法同口径原始涨速、实际候选和即时核价。
* C23、REVIEW09。src/server/daily-pick-runtime.js 与 src/core/daily-pick-review.js 共用决策缺口去重，空名单新写版本 3。按原 days 核对五期限，重复、缺项不借用其他期限。原日 3 份中央冻结都未取得完整扫描依据，最后一次缺市场宽度、同口径涨跌停家数及封板率，且没有源端策略候选。public/nova/daily-pick-review.mjs 从原哈希回读原因。禁止用独立发布的 5 行替代中央名单。待真实中央入选及到期回执。
* 脚本 verify_momentum221.py 传入新输出路径和含原快照与 data/exchange-roster 的目录，临时进程回放原时间。verify_pick221.py 传入新输出路径及获准使用的 daily-pick-research 目录，仅复制 12 月 21 日前九条至隔离实例，原档不写。请勿重复跑同批历史数据。

## C16、FN061 冻结账户入口

上批 cfcf78524302503df05ad4521a85d749f6d97d73 已推送，14 项适用检查通过，逐提交核对受 GitHub 安装令牌限流。RT091 补充回执指向本次已验证的双账页面，旧档仍见下文。

首页 / 与移动入口 /m → 账户与安全 → C16 → openRecoveryPhone → /nova/ui.js 的 privateChallenge → 原有身份接口 → 换绑 → 重新读取脱敏标识。原相对路径在两个入口均不可靠。初次加载不展示演示号码，只读隐藏，无法核实先禁用。核对[双宽度回执](fayo-1149-phone220.json)、[原设置与登录门](fayo-1149-recovery-ui.json)及[原卡片权限](fayo-1149-masked-read.json)。脚本 scripts/verify_phone220.py 传入新输出文件，正向换绑追加 --change。仅临时身份、虚构号码与禁外连传输，禁止接入真实通知。仅浏览器计时过期，未证明真实设备、号码归属、外部投递。C16、FN061 转为候选完成，正式签收仍独立。继续消化未接线原号。

## RT091 双账恢复核价

上批 d3cf1ce6c371fe4d8816560ef0d397db8a6548af 已推送，GitHub 逐提交核对仍有安装令牌限流。保留[基础风险档案](fayo-1149-risk-archives.json)与[本批只读页面证据](fayo-1149-reader219.json)。scripts/verify_reader219.py 参数为新输出文件和授权快照 stocks_snapshot.json，按摘要核对。临时实例加载后研究风险中心读回 5582 条，全部过期。pool、pre 均无恢复时间，页面明确显示证据不足。未发送真实通知。

src/server/risk-workbench-runtime.js 与账户估值共用 freshMark。只取有效报价时间，发送前复核不接受时间倒退。混入冲突及未来报价、过期、故障与恢复属于定向测试，不能替代真实故障恢复。仍缺授权持仓、有效逐票行情与完整估值等证据，RT091 不升档。接续按台账的待集成组推进，避免重复回放同一快照。

## RT075、C32 研究预检

上批 5ee251210de1919468bad355b54d4cd675f6ae49 适用检查 14 项通过，逐提交覆盖核对遭遇 GitHub 安装令牌限流。待新头覆盖核验后再判断，未豁免。原采集实例不切版、不重启。

src/core/learning-runtime-preflight.js 对已冻结当日的重复计划只核对观察条件，防止当天采集就绪掩盖观察来源冲突。沿用原代理、冻结档案、工作进程准入及日志，不改变控制器指纹。public/nova/learning-readout.mjs 同时供给 C32 和研究页。冻结天数与来源日分开。模型清单摘要不能证明推理或策略有效。

[页面空档案回执](fayo-1149-runtime218.json)由 scripts/verify_runtime218.py 加新输出路径生成。临时配置只有目录定义，未导入个人资料。GET、POST 均需补数据，未写研究档案。匿名及只读均拒绝。[原有学习证据](fayo-1149-learn-workflow.json)继续保留。故障分支由隔离测试覆盖。RT075 仍需真实授权的当日历史、因果选股与因子证据及本地模型核对。禁止伪造输入或付费调用，优先继续 RT091 及待接线模块。

## RT024 融合统计与学习时点

上批 9d930bde782b995570211d4588fb84c39867619d 的适用检查已通过。src/core/learning-outcome-integrity.js 的 outcomeWindow 共用于原始回验、进度、质量审计、经验分档及融合报表。目标日 15:10 前或结果实际到达前不入样，时钟矛盾和错交易日单列。新标签记录原日线接收时间，老标签只有日历和原有证据，不能反推真实收件时间。竞价隔日上午补验走原日线，不借次日价格。保留原启动去重和冲突归档机制。

[实测回执](fayo-1149-fusion217.json)通过 scripts/verify_fusion217.py 在临时目录回放原始市场信号，仅需新输出文件名和授权的同批 signals 快照。编辑身份经学习页面读回，匿名和查看身份拒绝。125 条中历史 32、事后 66、竞价 27。竞价尚待回验且属于当日封板目标，绝不能作为次日最高涨幅至少 3% 的样本。此次该目标无有效样本，频率留空。保留[既有运行和权限证据](fayo-1149-learn-workflow.json)，不改正式签收。待实际产生有原始确认时间与完整结果的同目标记录后复验 RT024。继续处理 RT075 与 RT091 的业务证据，勿重复采集相同档案。

## C07、C25 首开与偏好保存

回滚锚点 f9504193281f7473c94ae181dc81f2f7ade4611e 的 GitHub 适用检查通过。public/nova/tianshu.html 的 bootstrap 先核对身份再调编辑接口，查看端保留公开诊断。配置未读不使用演示偏好。普通通知的开关与通道配置、平台受理、实际投递分开。表单只提交改动及原始版本，未确认、冲突均不自动重试。通知路由仍由原配置管理，表单不承诺切换通道。

[首开和冲突实证](fayo-1149-prefs216.json)由 scripts/verify_start216.py 在临时实例生成。查看端未发起所列 20 条私有请求，编辑端启动读配置一次，无启动写入。另在临时编辑账户提交零上限，独立请求修改上限后旧表单写入返回 409，核对最新配置和未改动项。推送自测只使用本地替代传输，未发送通知。未验实体设备、外部网关与接收端。C07 和 C25 继续待集成。后续沿学习样本和风险原始证据处理剩余接口，勿重复运行首开检查。

## RT052 十四条件原始归属

上批 b557b930db952f806dade5088eb48674bb989db9 已推送，适用检查通过。沿用[原始十四条件档案](fayo-1149-pool198.json)，[本批页面回执](fayo-1149-rule215.json)核对原快照摘要、计算时间、双角色和逐股判据。[原权限和空池回执](fayo-1149-learn-workflow.json)保留。运行 scripts/verify_rule215.py 时依次传入新输出路径及有权使用的三份公开快照所在目录。

marketDisplayState 选择原板 → src/ui/reference-strategy-stats.js 读取 myrules → 与原池共用 public/nova/fourteen-receipt.mjs → /api/reference-strategy-stats 的 rulePublication → C20 与策略研究页 → 十四条件原板。11:25:18 原始研究批次 58 只，缺输入 1，评估 57，未判定 40，原判通过 16，排除 1。留存 30 只明细，16 只通过股各 14 条逐项回读。历史回放不构成盘中实测。独立板通过与精选池来源不同，严禁按同股、八字评分或筛选门槛推断归属。RT052 仍需原精选池明确策略记录。上批运行包不含本次改动。后续推进学习样本与风险证据。

## C26 逐股档案核对

从 870aaf1d4211abdf6a715ebffab81a43433e2c2f 接续。旧运行包不含本批。原卡与诊断共用 public/nova/observation-archive.mjs，回读核对各根价格、量、时间、来源与口径。server.js 限定唯一参数和身份，src/core/stock-observation-research.js 返回空档归属。沿用 FN078 真实采集及 FN117 工作簿预览，未扩大导入权限。

[历史回放与失败对照](fayo-1149-archive214.json)用 scripts/verify_archive214.py 在隔离目录读 FAYO_DATA_ROOT 下 ob36/observations 的原始响应。600519 腾讯 120 根未复权日线，查看身份拒绝、6 种参数冲突拒绝、东方财富空档、混源对照拒绝、原档重读通过。后者只改动浏览器收到的副本。未实发，未验证实体手机。C26 从开发转待集成。后续按下方研究和风险缺口推进，保留盘中计划。

## C22 午休回测

整合后仅在 #1149 继续。整合交接提交 ea60b35c961689ed07af48f416c2e96e896a94e9 的 GitHub 适用检查通过，条件跳过不计实测。[C22 午休回执](fayo-1149-recess213.json)与[原收盘回执](fayo-1149-score-run.json)分开。收盘扫描、历史评分共用 server.js 的 requiredCloseScanDay。午休用启动时同一名册及当时已完成的日线，必须收盘核对的时段仍需同一有效批次。public/nova/research-extensions.js 分列运行和保存的编号、评分版本及失败状态。仅停止本地等待，不能声称后台已取消。

隔离回放原始 5582 股快照及同花顺历史，5563 只进入计算，216957 个样本。桌面停止等待、移动宽度接续，查看端读到同一运行编号，30 条明细对原始下一根日线，错配对照不显示结果，独立进程读回同一编号。未认证历史成分股，未模拟成交，不代表收益。复用 scripts/verify_score63.py，第三参数为自有隔离快照路径，仅在当前市场时段不启用收盘档案时使用。C22 从开发转待集成，尚需实体设备整卡核对。回退到 ea60b35c 可恢复整合后、午休修复前版本。继续研究及风险实证，保持原 1229 项。

## 开发分支统一 · 只在 #1149 继续

整合提交 [6ceda93d0739f6c7fca5789bb3528a0d6af97ae9](https://github.com/solviq87-cpu/v6-stock-system/commit/6ceda93d0739f6c7fca5789bb3528a0d6af97ae9) 在 GitHub 已核对双父，#1148 独有未纳入提交为 0。PR 仍为草稿，已解除原分支冲突。

本次授权仅为 #1148 → #1149 的开发历史及有效成果整合。#1149 是唯一后续候选。#1148 未写入，不另行开发，不关闭 PR，不向其提交，不在 GitHub 点击合并。dev、主分支、生产环境均未变更。无新增授权时禁止后续合并、部署、实发、实盘及新增费用。

[整合逐文件清单、冲突与回归](fayo-1149-integration211.json) · [R10 原行情双端回执](fayo-1149-privacy210.json) · [原仓蒸馏原件](fayo-168-20261217/reuse-20261219/README.md)。两个远端回滚点分别为 #1148 `561e41218c28b1032d0705973b34793f8095f057`、#1149 `8613eb8303f30121cfb0405609116a24facc76c1`。R10 独立提交 `ef7083c8ab840a6adbae6449572902c3603798ba` 为整合第一父提交，#1148 为第二父提交，原提交可从 Git 直接取回。原机另留三条 rollback 本地分支和已验证增量 bundle，跨机无需它们。

```sh
git log --first-parent --merges -1 --format='%H %P' --grep='Unify FAYO'
git merge-base --is-ancestor 561e41218c28b1032d0705973b34793f8095f057 HEAD
git merge-base --is-ancestor ef7083c8ab840a6adbae6449572902c3603798ba HEAD
# 如需回读整合前程序，在仓外独立空目录运行，保留现有分支和数据
git worktree add --detach ../fayo-before-integration ef7083c8ab840a6adbae6449572902c3603798ba
```

* 21 个 #1148 提交在同一历史链中保留。141 路径按最终结果分为 33 同内容、38 保留已融合的新实现、1 测试适配、2 交接重写、64 原件归档、3 原台账不替换。32 个 Git 冲突已消解。保留 #1149 全部现有运行逻辑，避免重复注册服务、任务、路由和重复计算。
* 行情使用 em.js 的核价与故障恢复、monitor-capacity 的派发凭证和二次核对、quote-observation-view 的统一时点、analysis.js 的流式 MACD。研究保留原 36 规则和交易所视图、K 线跨页连续性和历史身份核对。双账沿用 paper-unified-view 已核的冻结资金及账户分离，secure-backup 保留无写入校验与轮转，权限沿用 bindReadRole 的延迟重验。UI 使用当前 nova 控制器与缓存内容哈希。历史材料仅放在 docs 供复核。
* 复核发现旧比对中“用例已覆盖”不足，已在原分页测试补入查看者不得同步副本、会话过期拒绝、缺失日线不得借用报价日、重复和越界参数。Node 22.24.0 整合回归 29 文件 561 通过，发布兼容性 37 通过，其余四份测试复用同一运行源码的 R10 定向结果。开发整合不改变正式签收。原表编号相同，110 行内容不同，40 行状态变化在本候选均已完成。以来源 SHA 查询原表，保留正式记录，14 个仍需证据的差异编号见清单 requiresFurtherEvidence。
* R10 已接线。用 12 月 21 日腾讯原始收包按昨收设置隔离自选条件，603926 同时有公开和个人观察，603900 仅有个人观察。当前及历史双端页编辑 35、查看 34，查看端四个私密标识均不可见。个人条件优先于错误公开标签。属于隔离真实行情回放，不计八项盘中验证。
* 下一步按本页优先级推进。R16 已完成同族去重，跨族增益未验证，保留待集成。研究优先接入可追溯候选、观察成熟样本及风控原始输入。不要把八字排除门当作明确策略来源。

## 交接后增量 · MD07、MD12

首版交接 c754172964e0a685383a311dd19e5e8bcd83facf 之后，修复主源重复时仅保留空标记造成的冲突信息丢失。重复仍不得记为净救回，同时逐条约束较旧、同刻改价、稀疏字段和显式冲突。严格更新且合格的报价可恢复评估。源码和测试仍为下述 market-batch-evidence 两文件。运行 `node scripts/verify_duplicate208.cjs` 可从仓内脱敏数据复核。[14 组顺序、14 组逆序、28 组隔离改价](fayo-1149-duplicate208.json)全部符合预期。腾讯原收包仅注入消费角色测试，未冒充真实主源，保留待集成和五类数字。下一步查新到的真实异源同名册证据，无则直接转研究与风险同批供数。下文 5091de79 包已包含本段增量，提交后工作树干净，无待回收代码。

## 直接交给下一账号

> 请接续绯曜 FAYO #1149。仓库 solviq87-cpu/v6-stock-system，唯一开发分支 feat/muse-frontend-wiring-20261218。先核对远端 PR 头、分支和未提交内容，保留所有现有成果。必读 AGENTS.md、V6_BO/AGENTS.md、docs/validation/fayo-1149-handoff-latest.md、docs/requirements/fayo-stock-deep-analysis.md 和 docs/requirements/fayo-online-ai-integration.md。运行 python V6_BO/scripts/track-1149.py 核对最新台账。按原始编号批量打通真实供数、执行、页面和证据。优先处理待集成和共同根因，兼顾实际开发。不要重做已通过的工作。不得伪造数据、改统计口径、改正式签收、改冻结 UI 或策略规则。不得合并、部署、操作真实证券账户、发送真实通知、增加费用或传递凭证。每批结束更新交接、台账和提交，直到自主任务清零，外部条件逐项登记。

[草稿 PR](https://github.com/solviq87-cpu/v6-stock-system/pull/1149) · [代码与台账锚点 82eba211d1b5cdd8cdbbf8939c70af4a8204df03](https://github.com/solviq87-cpu/v6-stock-system/commit/82eba211d1b5cdd8cdbbf8939c70af4a8204df03) · [上批 f91c10887e05be32b93425b591891b435357466f](https://github.com/solviq87-cpu/v6-stock-system/commit/f91c10887e05be32b93425b591891b435357466f)。上次运行包锚点为 [5091de791c8adde79f4316ec35f054af505dd650](https://github.com/solviq87-cpu/v6-stock-system/commit/5091de791c8adde79f4316ec35f054af505dd650)。最新开发版以本分支第一父链和整合记录为准。完整分支头用下列命令读，避免自引用 SHA。82eba211 推送后工作区干净，之前未提交的行情源码、测试、核验器、回执和台账均已入库。无另存待打补丁。原机临时资料见后文。

已有副本先查状态，脏工作区原样保留。新账号需原仓合法读取与该分支推送权限，使用自身 GitHub 认证。若工作区不同，可在新目录执行下列命令。已有副本跳过前两行。

```sh
git clone --branch feat/muse-frontend-wiring-20261218 https://github.com/solviq87-cpu/v6-stock-system.git fayo1149
cd fayo1149
git status --short --branch
git fetch origin feat/muse-frontend-wiring-20261218
git rev-parse HEAD FETCH_HEAD
git log -1 --format=%H -- docs/validation/fayo-1149-handoff-latest.md
git merge-base --is-ancestor 5091de791c8adde79f4316ec35f054af505dd650 HEAD
cd V6_BO
python scripts/track-1149.py
python scripts/export-1149.py /tmp/fayo1149-export
```

本地版本落后时另建干净 worktree 指向核实过的远端头，先核对新提交，禁止强推、清空旧目录或覆盖他人改动。导出读取已提交树，保留 Git 历史。输出 FAYO-1149.csv 按候选状态筛选全部编号、原要求、证据、复核缺口、外部条件及提交。另有 68-routes、40-cards、297-fields、64-external、126-sources、168-references 各 CSV 及 FAYO-1149-evidence.zip。导出文件留在仓外。

## 进度与证据索引

[原始唯一范围](fayo-168-20261217/items.csv) · [逐项状态及证据](fayo-1149-development.json) · [外部条件和解除路径](fayo-1149-external-conditions.json) · [原始业务核对](fayo-1149-close-audit.json) · [批次记录](../../HANDOFF.md) · [部署边界与回退](../../DEPLOYMENT.md)。末尾列出全部原号。旧报告 307、交叉表和历史分母仅供追溯。测试、提交、字段、分支差异和整改子项不能充抵原号。

|互斥状态|数量|处理|
|---|---:|---|
|1 开发及验证完成|933|正式 453 加候选 480，未受影响不复测|
|2 已开发待集成|100|先接正式调用链和页面|
|3 等盘中验证|8|只认自然交易窗口的独立回执|
|4 仍需开发|124|与同依赖的状态 2 一起处理|
|5 外部条件|64|逐号按条件表解除|
|合计|1229|自主 224，全部未完成 296|

## 下一步，按共同依赖并批推进

1. **公共底层**。MD07、MD12 已修主源缺字段未进预计算时的旧备价误救回、异步字段凭据改写和同刻冲突。入口 `em.js` → `server.js` 的 createMarketBatchEvidence → `src/core/market-batch-evidence.js`，与 stock-measurements、quote-observation-view 协作。onPrimary 留首包，onBatch 复制字段凭据，finish 后 commit 绑定名册、报价和版本。量比 f10、五分钟涨幅 f11 及速度补齐须同刻同价、原价 ID 及双回执，超 15 秒只可进入合格基础池。见 [首次重复](fayo-1149-duplicates160.json)、[乱序](fayo-1149-index-order.json)、[本批](fayo-1149-batch206.json)。5582 条原始快照均进入批次评估，非全部可交易。8 股 14 组同刻多次接收。隔离改价和重复各一，剩 5580。尚缺真实主备切换、同批冲突隔离的最终链路实证。优先查现有同一名册主源与发布回执，确认主源重复时归因、切源不倒退、队列和界面未采纳冲突。无自然样本保留待验，不制造冲突冒充现场。定向测试 `tests/market-batch-evidence.test.js`，核验器 `scripts/verify_batch206.cjs` 依次接公开档案目录和行情目录，切勿反复跑旧对照。
2. **待集成**。按末尾模块号，行情 → 扫描与 Radar → 个股和股票池 → 模拟盘、双账与风控 → 复盘学习和卡片。相同批次、历史输入和账号权限合用一次实测。先处理下表跨卡缺口，验证生产入口、首次空账户、真实有记录两条路径。已完成的 R06、R09、R10、R14、R15 保留。
3. **开发**。124 项中模块 09 有 50 项，先沿研究样本、原发布冻结及合法历史数据解决三条研究接口，再复用同日快照和账户归属核验风险。模块 03 有 16 项、06 有 13 项、07 有 10 项。联动解决 22 池、六形态、十四条件、36 规则和 Radar 输入。检查七周期历史覆盖、同口径主力资金、深市两融原时点、板块、涨速原生值、复权、窗口成熟及样本外缺口。缺项明确返回原因和未判定。不把早期“22只异常”“36条不足”沿用为当前计数。见 [形态](fayo-1149-patterns195.json)、[条件](fayo-1149-fourteen-receipts.json)、[规则](fayo-1149-rule-criteria.json)、[池](fayo-1149-pool198.json)、[策略范围](fayo-1149-strategy-scope.json)、[涨速](fayo-1149-momentum200.json)。
4. **真实运行和验收**。最后集中核对模块 12 及稳定性。完整验收门槛见下文。单项有真实证据就及时转候选，修改 track-1149.py 对应原号的证据断言并用 --write 生成，再无参核对。不得手改通过数、原 CSV 或签收。每批简报增量、五类、接口及字段、公共修复和确切阻断。仅验证受影响路径，遵循仓库提交约定更新根目录两份记录。前端改动同步 `node scripts/sw-cache-version.js --write`，检查差异后集中推送本分支并核对远端 SHA 和 CI。

### 剩余接口与字段

累计读取 64/68，尚未通过下列四项。权限 E 编辑、V 查看依原契约。严禁将 200、空数组或无权限当业务成功。以导出中的原接口、补充证据和实际响应为准。

|原号|入口|接续定位|
|---|---|---|
|RT024|GET /api/learn-fused|[学习模型和成熟样本](fayo-1149-learning155.json)，核对融合分母及有效业务结果|
|RT052|GET /api/reference-strategy-stats|src/ui/reference-strategy-stats.js，原始档案、观察窗口及真实可确认时点|
|RT075|GET、POST /api/research/learning-runtime|src/server/learning-runtime-job.js，[学习流程](fayo-1149-learn-workflow.json)，核对隔离任务、权限、读回|
|RT091|GET /api/risk-workbench|src/server/risk-workbench-runtime.js，[风险原档](fayo-1149-risk-archives.json)，区分空户、持仓和证据缺口|

原卡逐项符合 270/297。下表 27 处，17 个不同原号，不能再次加到任务总数。逐卡原契约、实测及证据见 297-fields.csv。

|卡片|缺口|
|---|---|
|C01、C02、C17、C38|FD137 观察时点过期，FD148 两融原时点为空|
|C03|FD116、225、243 候选为空，FD176 范围完整性无效，FD182、200、229 当次报价缺失，FD226、244 计数缺失|
|C06、C11|分别为 FD031 数据质量报价时点为空、FD017 通知结果缺失，禁止实发|
|C23、C37|FD155–158 原发布证券、冻结哈希、原价、观察窗口缺失|

### 今日盘中及现场状态

2026-12-21 北京时间 12:19 查询“核验 #1149 盘中八项”。原定 10:30，状态 active，last_run_time 为空，可见历史为空，系统提示历史可能省略成功记录。本机 /tmp/1149-intraday-20261221.json 不存在。**可证通过 0/8，无法确认是否实际触发**。FN029 快捷锁仓，FD137 仪表盘，FD182 量化，FD200 竞价，FD229 盘中强势，MD15 同名册净救回，MD16 过期、名册外与冲突，MD36 重点刷新，逐项均无本次有效结果。保留 [原核验器](../../V6_BO/scripts/verify-1149-intraday.py)。原账号自动化不会随 Git 转移，先核对原任务会话和合法回执，禁止重排、重复运行或以历史代替。

原机 /workspace/rc1149/candidate，PID 537057，node ../launch.cjs，端口 3000，旧版 a1a4d6d6，午间仍在运行。保持采集，不重启、不试登录已锁实例，不触碰账户文件。PID 仅供原机定位。无活跃子代理，无待收的子代理分支。构建及隔离浏览器已结束。新账号不要假定继承进程、自动化、临时目录或密钥。原机 /workspace/scratch/real203/data/signal-evidence 为公开档案，real197 下 stocks_snapshot.json 与 data/exchange-roster 为 11:20 批次，早盘快照见 real182、184、184b、187、189、193、194、195 各 real 前缀目录。原始缓存未入 Git，跨机只继承去敏回执。缺原档时等合法采集或授权迁移公开子集，不上传整个运行目录。

## 继承边界和技术来源

* [逐文件裁决](fayo-1149-1148-comparison.json)。#1148 远端核到 [561e41218c28b1032d0705973b34793f8095f057](https://github.com/solviq87-cpu/v6-stock-system/commit/561e41218c28b1032d0705973b34793f8095f057)，共同基线 e9815c2d85f4ea8dd964feb727359515181d9d35。当时 128 独有、12 分歧、1 相同。按原裁决沿用模块差量 61、改写交接 2、适配双方 9、等价 1、用例覆盖 1、保留来源资料 67。12 处为根目录两份交接、V6_BO 的 em.js、server.js、public/nova/{operations,research}.js、public/sw.js、src/core/stock-observation-research.js、src/server/research-workspace-job.js、src/strategy/research36-observation.js、两个分页与研究 HTTP 测试。逐文件看 reviewStatus 与 blob，避免恢复旧文件覆盖后续修复。尚需最终业务等价验证，尤其研究输入、真实资金、风险与双端显示。[早期冲突材料](fayo-1149-conflict-resolution-20261220.md)只作历史索引，现按本页开发整合清单执行。
* [Muse 交接](fayo-muse-handoff-20261215/) · [独立整改](fayo-independent-branchB-reuse-20261219.md) · [盯盘接口](fayo-workbench-market-handoff-20261219.md) · [复用清单](fayo-reuse-inventory-20261219.md) · [专项蒸馏](fayo-open-source-distill-20261219.md) · [重复项裁决](fayo-distill-overlap-adjudication-20261219.md)。已适配正式 nova 与行情链路，接入状态以逐号台账为准。旧候选单测、审查结论不能替代产品验收。
* [原仓 50 文件](https://github.com/solviq87-cpu/v6-stock-system/tree/561e41218c28b1032d0705973b34793f8095f057/docs/validation/fayo-168-20261217/reuse-20261219) · [文件哈希、表格与基准](fayo-1149-reuse.json) · [126 路](fayo-1149-sources170.json)。原目录含 README、tsp-core、策略、新闻、Agent、通知、行情压测、审计及 remaining307 等，按清单取原件。14 表 Excel 为从原 CSV 重建、逐格核对的副本。另交 FAYO-1148-reuse-50.zip 和 FAYO-1148-reuse-14.xlsx。116 项审计和 307 历史余项不追加总数。MACD 原中位 36.693 → 17.608 ms，源码匹配。受控故障探测 8 → 1，128 股补全，20 并发 150 → 129 请求。历史 409 定向及四工作流须依原提交、运行记录引用，不能移作本次通过数。126 登记中原取样返回 14，失败或无返回 6，无匹配回执 100，部分 5，文档 1。非独立性、授权和时效分别核对。
* 直接复用现有成果。明确缺口才读对应源码和调用链。数据治理可参考 daily_stock_analysis、tick-stock-panel、AlphaSift、QUANTAXIS，执行参考 NautilusTrader、Hikyuu、vn.py、LEAN、RQAlpha，研究计算参考 Qlib、vectorbt、TA-Lib、Polars、DuckDB，调度与恢复参考 APScheduler、Tenacity。不能只读 README。其他组件同样先查许可证、版权和费用，已核 pandas BSD-3-Clause、d3-array ISC，保留声明。不得违规引入受非商用限制的 Tivelo。禁止重新蒸馏、推倒重建、双系统、盲增框架、微服务或数据库迁移。

## 总指令和十二层执行契约

以下是持续执行的约束及入口，尚未达标部分继续归原编号。代码均相对 V6_BO。Node 的 server.js 组合已有模块。public/nova 经鉴权 API 获取后端计算结果，不复制核心算法。读写分别追踪版本、账户、批次与时间。沿同一证券和原始记录核实源 → 缓存 → 计算 → 策略 → 证据 → 接口 → 双端 → 操作持久化与回读。

1. **行情**。em.js 与 src/server/market-snapshot-runtime.js 统一名册、主备探测、健康、限频、超时、熔断、退避、请求合并和恢复。腾讯、新浪、东方财富及其他有效源按权限、能力、可用、受限、暂故障、不可用区分。单源失败不拖垮整轮。限流先合法缓存、历史和同口径备用，不重复打源。
2. **数据契约**。src/core/quote-observation-view.js、stock-measurements.js 统一证券、市场、交易日历及 enriched。保留 code、tradeDate、quoteSource、quoteAt、receivedAt、price、priceBasis、volume、volumeUnit、amount、原记录及字段凭据。来源时间不被接收时间刷新。原生、厂商、自算、历史分开。不同主力资金定义不拼接，量额、复权、币种和周期核对后再用。
3. **缓存与持久化**。src/server/market-snapshot-commit.js 和 [缓存链](fayo-1149-cache-chain.json)。快照用 at、snapshotVersion、rows 与交易日名册哈希约束，版本、输入和失效键绑定。瘦存储、共享计算、增量更新、原档不可覆盖，防污染、重复读写和重启丢失。
4. **扫描调度事件**。market-batch-evidence → src/server/opportunity-radar.js → /api/opportunity-radar 与 /receiver → nova。全市场每 10 分钟，重点、持仓、自选、异动每 5–10 秒。变化提高优先级，榜单和异常事件捕捉名单外机会。发现与确认分离，确认重新取单条 15 秒内新报价，基础扫描不能授权即时决策。去重、幂等、限并发、防积压、任务隔离及恢复。见 [队列](fayo-1149-queue194.json)、[事件](fayo-1149-radar202.json)。
5. **指标**。analysis.js、src/strategy/historical-indicators.js、cached-kline-adapter.js 共享七档 K 线和全部原始指标。统一算法、单位、周期、版本、缓存，复用 MACD 优化，按需批量、向量化、增量。卡片、股票池、评分、复盘、回测相同输入同结果。
6. **策略**。src/strategy/strategy-service.js、a-share-patterns.js、research36-observation.js、src/core/radar-rule-execution.js。22 池、六大形态、十四条件、36 规则、Radar 均须真实输入、执行、判断、输出、异常和证据。不可只注册或独立运行。多策略只跨不同类型计票，[同类归并](fayo-1149-family203.json) 已验，同类多标签不增加独立票数。
7. **评分证据**。候选、独立综合评分、命中依据、样本量、成功率、窗口、时间和失效条件回链 src/core/signal-evidence-chain.js。突破压力先待确认，站稳上方或回踩守住再抬起才确认承接。历史收益从系统实际可确认并提示时起算。独立盘中快讯保留，禁止实发。
8. **业务状态**。待核实、未判定、未命中、有效、已失效和外部阻断互斥。缺数据不能判未命中。历史、模拟和自然交易明确隔离。空户、无持仓、无个人记录显示正常空态，不塞占位值，不把没有证据记作通过。
9. **账户风控**。src/server/risk-workbench-runtime.js、advanced-account-risk-job.js，参见[双账](fayo-1149-book-risk.json)、[风险](fayo-1149-risk-workflow.json)。账户归属、权限、持仓、自选、模拟盘、双账、T+1 和原风控规则统一。事务、版本冲突、幂等、审计、防重复记账、越权和重启丢失。只在隔离授权测试身份操作。
10. **回测、复盘与学习**。src/server/close-scan-runtime.js、research-workspace-job.js、learning-runtime-job.js 和 src/strategy 下历史适配。实时与回放同语义，冻结当时名册、可见数据、策略版本和原发布。任务隔离、样本外验证，禁止未来函数、事后选样、污染、重复投票和未成熟样本学习。保留原始阈值和业务定义。
11. **接口与产品**。完整冻结 UI、导航、40 卡、全部原始字段、指标、图表、证据及交互。public/nova/operations.js、research.js 等按原契约接线。逐卡核实真实结果、加载、错误、合法空态、操作与刷新恢复。防日期切换迟到响应和跨用户污染。
12. **日志监控恢复**。关联数据源、任务、模块、调用链、版本、操作日志和失败原因。可体检、定位、恢复，禁止吞错或静默降级。见[缓存恢复](fayo-1149-cache-recovery.json)、[权限](fayo-1149-recovery-access.json)、[离线](fayo-1149-offline-recovery.json)。验证断网、进程重启、损坏、任务续跑和关键状态回读。

主代理统一底层、数据契约、接口、架构与集成。用户允许按需 3–6 个子代理，最多 6 个，先锁原号与文件边界，禁止下级代理、重复领取、覆盖、额外审查层级和调研团队。普通工作用胜任的低成本模型，复杂算法、架构和安全由主代理把关，完成及时释放。一个底层问题一次解决，优先实际可用版本。所有能自主完成的持续推进，不把问题交给主工程。外部逐项尝试合法零额外费用方式，只在条件改变时重查，明确所需授权、数据或环境。

## 运行、验证与回滚

整合后候选包 FAYO-1149-6ceda93d.zip，SHA256 `402b4c4a1ee6869a10b0640411953ab9140a05d8bf328b6c442bcd6cf1ee6bd7`。[整合运行回执](fayo-1149-package211.json)、[前包](fayo-1149-package208.json)与[原源码隔离回执](fayo-1149-scope205.json)。Linux Node v24.22.3，Chromium 156.0.8078.79。2379 个运行文件和 26 个控制文件。跨机没有附件时在仓库 V6_BO 下执行第一行重建并核新摘要。已有附件从第二行起，核验下载包摘要。仅绑定回环，空闲端口，独立目录。

```sh
python scripts/build-windows-host-bundle.py --sha 6ceda93d0739f6c7fca5789bb3528a0d6af97ae9 --output /tmp/fayo-rebuilt.zip
sha256sum -c FAYO-1149-6ceda93d.sha256
unzip FAYO-1149-6ceda93d.zip -d fayo-6ceda93d
cd fayo-6ceda93d/tian-shu-windows-host/payload
TZ=Asia/Shanghai HOST=127.0.0.1 PORT=31149 V6_ISOLATED_BOOT_SMOKE=1 node server.js
```

打开 http://127.0.0.1:31149/nova/index.html 或根目录，按首次流程创建隔离身份。烟测模式不启动常驻采集。包不含市场原档、私有账户或口令。未签发，未做 Windows 安装或生产部署。回滚仅停止自己启动的隔离实例，保留配套数据副本，切回独立旧目录和对应数据。上一已核包 5091de791c8adde79f4316ec35f054af505dd650。禁止清库、覆盖在跑实例或重写历史。

* 测试索引见[整合检查](https://github.com/solviq87-cpu/v6-stock-system/commit/6ceda93d0739f6c7fca5789bb3528a0d6af97ae9/checks)、[前版检查](https://github.com/solviq87-cpu/v6-stock-system/commit/5091de791c8adde79f4316ec35f054af505dd650/checks)、[代码提交检查](https://github.com/solviq87-cpu/v6-stock-system/commit/82eba211d1b5cdd8cdbbf8939c70af4a8204df03/checks)、[历次提交](https://github.com/solviq87-cpu/v6-stock-system/pull/1149/commits)、[回执断言和原号映射](../../V6_BO/scripts/track-1149.py)。5091de79、82eba211 适用的逐提交证据、逐 SHA、静态门禁、quiescence 工作流、select、smoke 检查通过，merge-history 跳过。CI 条件项按实际执行范围，不能推定全天运行。已有本地测试按根记录及导出包索引继承，未存原始日志的项目不补造。
* [双端历史核验](fayo-1149-browser-review.md)、[行情覆盖](fayo-1149-rank197.json)、[竞价跟踪](fayo-1149-followup201.json)、[证据回读](fayo-1149-receiver196.json)。整合后解包再次核对 R10 双端权限、公开与个人档案隔离，见上方实证。此前 5091de79 解包编辑端 1440 和查看端 390，936 条公开原档、34 股、翻页 24 → 34、21 日查档、18 日空、19 日拒绝、迟到响应隔离。早期 check-close-workbench.py 的 measure_wash 在临时 server.js 插桩，版本 37191154dc76。原包未插桩，按 productionSignalVersion 用源码清单及 tick、logSignal、fusedProb 函数独立复算 142c47519ce2，两端一致。除运行版本外回执逐项一致。留档版本不同仅供查阅。
* 最后统一回归全市场读取、实际评估、正常排除、未判定，故障切源、乱序过期、并发和积压，CPU、内存、存储、网络、长稳、断网与重启、权限和资金安全。真实页面从首次安装、查股、行情、扫描、策略、异动、持仓自选、模拟盘和风控到研究、回测、学习，逐卡对齐指标、评分、证据及原号。最终交付运行包、架构与调用链、继承清单、逐项验收、性能稳定性证据、阻断解除条件、推送 SHA 和回滚记录。未满足前不宣称全绿。

## 五类完整原号索引

按整合时的原始顺序分组。括号内为该组条数。后续变更从最新已提交台账导出，保持正式签收独立。

### 1 · 已完成开发及验证（933）

* 原签收保留（401） 01.a、01.b、01.c、01.d、01.e、01.f、01.g、01.h、01.i、01.j、01.k、01.l、01.m、01.n、01.o、01.p、02.a、02.b、02.c、02.d、02.e、02.f、02.g、02.h、03.a、03.b、03.c、03.d、03.e、03.f、03.g、03.h、03.i、03.j、03.k、03.l、03.m、04.c、05.a、05.b、05.c、05.d、05.e、05.f、05.g、05.h、05.i、05.j、05.k、06.a、06.b、06.c、06.d、06.e、06.f、06.g、06.h、06.i、06.j、06.k、06.l、07.a、07.b、07.c、07.d、07.e、08.a、08.b、08.c、08.d、08.e、08.f、08.g、09.b、09.c、09.d、09.e、09.f、09.g、09.h、09.i、09.j、09.k、09.l、09.m、09.n、09.q、09.s、10.a、10.b、12.b、12.c、13.b、14.a、18.b、19.a、22.a、23.b、23.c、24.a、24.b、24.c、24.d、24.e、24.f、24.g、24.h、24.i、24.j、24.k、24.l、25.b、26.a、26.b、27.b、28.b、29.a、29.b、30.a、30.b、30.c、30.e、30.h、31.c、31.d、31.e、32.a、32.b、32.c、32.d、32.e、32.f、32.g、32.h、32.i、33.a、33.b、33.c、33.d、34.a、34.b、34.c、34.d、35.a、35.b、35.c、35.d、35.e、35.f、35.g、36.a、36.b、36.c、36.d、36.e、36.f、36.g、36.h、36.i、37.a、37.b、37.c、37.d、37.e、37.f、38.a、38.b、38.c、38.d、38.e、39.a、39.b、39.c、39.d、39.e、39.f、40.b、41.a、41.b、41.e、41.f、41.g、42.a、43.a、43.b、43.c、43.d、43.e、43.f、43.g、44.b、44.c、44.d、44.e、44.f、44.g、46.a、46.b、46.c、46.d、46.e、47.a、47.b、47.c、47.d、47.e、47.f、47.g、47.h、48.a、48.b、48.d、48.f、49.a、49.c、49.f、49.h、49.i、50.a、50.b、50.c、50.d、50.e、50.f、51.e、51.f、51.g、51.h、51.i、51.j、51.k、52.a、52.b、52.c、52.d、52.e、52.f、53.a、53.b、53.c、53.d、54.a、54.b、55.a、55.b、55.c、55.d、55.e、55.f、55.g、56.a、56.b、56.c、56.d、56.e、56.f、57.a、57.b、57.c、57.d、57.e、57.f、57.g、58.a、58.b、59.a、59.b、59.c、59.d、59.e、59.f、60.a、60.b、60.c、61.a、61.b、61.c、61.d、61.e、61.f、62.a、62.b、62.c、62.d、62.e、62.f、62.g、63.a、63.b、63.c、63.d、63.e、63.f、63.g、64.a、64.b、64.c、64.d、64.e、64.f、64.g、65.a、65.b、65.c、65.d、65.e、66.a、66.b、66.c、66.d、66.e、66.f、66.g、67.a、67.b、67.c、67.d、67.e、67.f、67.g、68.a、68.b、68.c、68.d、68.e、68.f、68.g、69.a、69.b、69.c、69.d、69.e、69.f、69.g、69.h、69.i、70.a、70.b、70.c、71.a、71.b、71.c、71.d、71.e、72.a、72.b、72.c、72.d、72.e、72.f、73.a、73.b、74.a、74.b、74.c、74.d、74.e、75.a、75.b、75.c、75.d、75.e、75.f、76.a、76.b、76.c、76.d、76.e、76.f、76.g、76.h、76.i、76.j、77.a、77.b、77.c、77.d、78.a、78.b、78.c、78.d、78.e、78.f、78.g、78.h、79.a、79.b、80.a、80.b、80.c、80.d、80.e、80.f、80.g、80.h、80.j、80.k、80.l、80.m、80.n、80.o

* 01 行情数据中心及多源治理（37） C01、C12、FN001、FD001、FD002、FD003、FD004、FD005、FD006、FD007、FD132、FD133、FD134、FD135、FD136、FD138、FD139、FD140、FD141、FD142、FD143、FD144、FD145、FD146、FD147、FD149、FD150、FD151、RT014、RT073、RT099、MD04、MD09、MD27、MD32、SYS01、SYS02

* 06 市场雷达、板块分析及涨停复盘（54） C02、C17、C38、FN002、FN010、FN016、FN081、FD096、FD097、FD098、FD099、FD100、FD124、FD125、FD126、FD127、FD128、FD129、FD130、FD131、RT002、RT004、RT008、RT010、RT013、RT040、RT041、RT042、RT050、RT067、RT081、RT090、R01、R02、R03、R04、R05、R06、R07、R08、R09、R10、R11、R12、R13、R14、R15、REVIEW02、REVIEW03、REVIEW05、REVIEW06、REVIEW07、MD28、MD31

* 05 个股分析、K线、量价及判断证据（68） C05、C06、C40、FN012、FN013、FN014、FN015、FN078、FN079、FN080、FN084、FN085、FN087、FD018、FD019、FD020、FD021、FD022、FD023、FD024、FD025、FD026、FD027、FD028、FD029、FD030、FD031、FD032、FD033、FD034、FD035、FD036、FD037、FD038、FD039、FD040、FD041、FD042、FD043、FD044、FD045、FD046、FD047、FD090、FD091、FD092、FD093、FD094、FD095、RT001、RT022、RT023、RT072、RT076、RT077、RT084、RT085、RT086、RT093、RT096、MD19、MD20、MD22、MD33、EV07、EV13、FLOW04、FLOW05

* 07 模拟盘、持仓管理及风险控制（58） C08、C09、C10、C27、C28、FN021、FN022、FN023、FN024、FN025、FN026、FN027、FN028、FN030、FN031、FN032、FN033、FN034、FN035、FN036、FN037、FN040、FN041、FN042、FN043、FN044、FN045、FN046、FN091、FN097、FD101、FD102、FD103、FD104、FD105、FD106、FD107、FD108、FD109、FD110、FD111、FD112、FD113、FD114、FD115、RT011、RT017、RT018、RT043、RT044、RT045、RT046、RT078、RT079、RT092、RT100、SYS29、FLOW06

* 11 系统稳定性、安全权限、备份恢复及部署（101） C13、C14、C16、C33、C34、C35、FD048、FD049、FD050、FD051、FD052、FD053、FD054、FD055、FD056、FD057、FD058、FD059、FD060、FD061、FD062、FD063、FD064、FD065、FD066、FD071、FD072、FD077、FD078、FD079、FD080、FD081、FD082、FD083、FD084、FD085、FD086、FD087、FD088、FD089、FD259、FD260、FD261、FD262、FD263、FD264、FD265、FD266、FD267、FD268、FN047、FN048、FN049、FN051、FN052、FN053、FN054、FN055、FN056、FN057、FN058、FN059、FN060、FN061、FN062、FN064、FN067、FN068、FN069、FN070、FN071、FN072、FN073、FN074、FN075、RT005、RT009、RT029、RT032、RT033、RT035、RT053、RT054、RT055、RT056、RT097、RT098、RT102、SYS07、SYS09、SYS15、SYS17、SYS18、SYS19、SYS20、SYS25、SYS26、SYS27、SYS33、SYS35、SYS36

* 04 技术指标、六大形态、十四条件及36规则（15） C20、C29、FN011、FN018、FN088、FN089、FN090、RT087、RT088、RT101、SYS05、EV01、EV02、EV03、FLOW02

* 09 自动复盘、策略研究及学习进化（43） C24、C30、C31、C32、C39、FN019、FN020、FN076、FN077、FN092、FN094、FN098、FN100、FN102、FN107、FD152、FD153、FD154、RT006、RT007、RT012、RT020、RT021、RT025、RT026、RT051、RT057、RT058、RT059、RT060、RT061、RT062、RT063、RT064、RT066、RT068、RT069、RT070、RT074、RT080、RT083、RT089、REVIEW01

* 10 Muse新版UI及双端交互（21） C36、EV14、UI01、UI02、UI05、UI07、UI08、UI09、UI10、UI14、ACT01、ACT02、ACT03、ACT04、ACT06、ACT07、ACT08、ACT09、ACT10、ACT12、ACT16

* 03 全市场扫描、策略筛选及22个股票池（114） FN003、FN004、FN006、FN007、FN008、FN009、FD117、FD118、FD119、FD120、FD121、FD122、FD123、FD167、FD168、FD169、FD170、FD171、FD172、FD173、FD174、FD175、FD177、FD178、FD179、FD180、FD181、FD183、FD184、FD185、FD186、FD187、FD188、FD189、FD190、FD192、FD193、FD194、FD195、FD196、FD197、FD198、FD199、FD201、FD202、FD203、FD204、FD205、FD206、FD207、FD208、FD210、FD211、FD212、FD213、FD214、FD215、FD216、FD217、FD218、FD219、FD220、FD221、FD222、FD223、FD224、FD227、FD228、FD230、FD231、FD232、FD233、FD236、FD237、FD239、FD240、FD241、FD242、FD245、FD246、FD247、FD248、FD249、FD250、FD253、FD254、FD255、FD256、FD257、FD258、RT003、RT019、RT047、RT049、RT104、RT105、POOL02、POOL03、POOL05、POOL06、POOL07、POOL08、POOL09、POOL11、POOL12、POOL13、POOL14、POOL15、POOL16、POOL19、POOL21、MD29、SYS37、FLOW01

* 08 通知、回执及持续跟踪（6） FN050、FD013、FD014、FD015、FD016、RT048

* 02 实时异动及重点股票监控（10） FD159、FD160、FD161、FD162、FD163、FD164、FD165、FD166、RT015、RT016

* 12 全系统真实业务验收与最终交付（5） OUT01、OUT02、OUT03、OUT04、OUT05

### 2 · 已完成开发、等待集成（100）

* 02 实时异动及重点股票监控（3） 15.a、18.a、EV11

* 08 通知、回执及持续跟踪（8） C07、C11、C25、SYS14、SYS23、SYS24、FLOW07、FLOW08

* 11 系统稳定性、安全权限、备份恢复及部署（11） SYS10、SYS12、SYS16、SYS21、SYS22、SYS28、SYS30、SYS32、SYS34、SYS44、SYS49

* 09 自动复盘、策略研究及学习进化（15） C21、C22、C23、REVIEW10、SYS39、SYS40、STR02、STR07、STR08、STR10、STR11、STR13、EV06、FLOW09、FLOW10

* 01 行情数据中心及多源治理（20） C26、FN112、FD148、MD01、MD02、MD03、MD05、MD06、MD07、MD08、MD10、MD11、MD12、MD13、MD14、MD18、MD26、SYS03、SYS13、SYS38

* 03 全市场扫描、策略筛选及22个股票池（14） FN005、POOL01、POOL04、POOL10、POOL17、POOL18、POOL20、POOL22、MD30、SYS08、SYS42、EV04、EV08、FLOW03

* 06 市场雷达、板块分析及涨停复盘（8） FN017、R16、R19、R23、REVIEW04、REVIEW08、MD25、EV15

* 07 模拟盘、持仓管理及风险控制（6） FN038、FN039、SYS41、STR03、STR06、EV05

* 12 全系统真实业务验收与最终交付（4） REPORT05、REPORT13、REPORT14、SYS50

* 05 个股分析、K线、量价及判断证据（3） MD21、MD23、MD24

* 04 技术指标、六大形态、十四条件及36规则（2） SYS06、STR01

* 10 Muse新版UI及双端交互（6） UI03、UI04、UI11、UI12、UI13、ACT05

### 3 · 已完成开发、等待交易时段验证（8）

* 07 模拟盘、持仓管理及风险控制（1） FN029

* 01 行情数据中心及多源治理（3） FD137、MD15、MD16

* 03 全市场扫描、策略筛选及22个股票池（3） FD182、FD200、FD229

* 02 实时异动及重点股票监控（1） MD36

### 4 · 仍需实际开发（124）

* 09 自动复盘、策略研究及学习进化（50） 09.a、09.o、09.p、09.r、41.c、41.d、42.b、44.a、45.a、45.b、48.c、48.e、49.b、49.e、49.g、51.a、51.b、51.c、51.d、53.e、C37、FN093、FN095、FN096、FN099、FN101、FN103、FN104、FN105、FN106、FN108、FN109、FN111、FN113、FN114、FN116、FN117、FD155、FD156、FD157、FD158、RT024、RT065、RT075、REVIEW09、REVIEW11、REVIEW12、REVIEW13、STR04、STR09

* 07 模拟盘、持仓管理及风险控制（10） 11.a、11.b、12.a、13.a、14.b、30.d、30.f、30.g、40.a、RT091

* 06 市场雷达、板块分析及涨停复盘（13） 16.a、16.b、20.a、21.a、21.b、22.b、25.a、C04、FN082、FN083、RT082、R18、R20

* 04 技术指标、六大形态、十四条件及36规则（9） 17.a、27.a、28.a、31.a、31.b、32.j、FN115、RT052、STR05

* 12 全系统真实业务验收与最终交付（18） 80.i、REPORT01、REPORT02、REPORT03、REPORT04、REPORT07、REPORT09、REPORT11、REPORT12、STATE01、STATE02、STATE03、STATE04、STATE05、STATE06、STATE07、STATE08、SITE05

* 03 全市场扫描、策略筛选及22个股票池（16） C03、FD116、FD176、FD191、FD209、FD225、FD226、FD234、FD235、FD238、FD243、FD244、FD251、FD252、EV09、EV10

* 11 系统稳定性、安全权限、备份恢复及部署（1） SYS11

* 05 个股分析、K线、量价及判断证据（1） FN086

* 01 行情数据中心及多源治理（3） FN110、RT071、MD17

* 08 通知、回执及持续跟踪（2） FD017、RT103

* 10 Muse新版UI及双端交互（1） ACT13

### 5 · 外部条件阻断（64）

* 01 行情数据中心及多源治理（3） 04.a、04.b、SYS04

* 02 实时异动及重点股票监控（3） 15.b、MD34、MD35

* 06 市场雷达、板块分析及涨停复盘（7） 23.a、C18、C19、R17、R21、R22、R24

* 09 自动复盘、策略研究及学习进化（2） 49.d、SYS46

* 12 全系统真实业务验收与最终交付（9） 80.p、REPORT06、REPORT08、REPORT10、SITE01、SITE02、SITE03、SITE04、OUT06

* 11 系统稳定性、安全权限、备份恢复及部署（23） C15、FN065、FN066、FD067、FD068、FD069、FD070、FD073、FD074、FD075、FD076、RT027、RT028、RT030、RT031、RT034、RT036、RT037、RT038、RT039、SYS31、SYS43、SYS45

* 08 通知、回执及持续跟踪（9） FN063、FD008、FD009、FD010、FD011、FD012、RT094、SYS48、STR12

* 03 全市场扫描、策略筛选及22个股票池（2） RT095、EV12

* 10 Muse新版UI及双端交互（6） SYS47、UI06、ACT11、ACT14、ACT15、ACT17
