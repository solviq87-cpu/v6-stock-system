# 中央滚动批量裁决包汇总（2026-12-20，只 #1149 本地）

> 本地源 `~/workspace/fayo-frontend-wiring-src`，未推送/未合并/未部署、
> 不介入 #1148、零新增费用。**只汇总、不预设结论、不改台账、不销账。**
> 剩余 **307 不变**（ready100 + blocked207，台账 §16），签收 453/1229 新增 0，
> 本批新增验收转完整 0、销账 0，countsAsReal=false，API 消耗 0。
> 裁决方式按加速指令：逐项滚动拍板、一项一裁，不等齐、不作串行瓶颈；
> 每项拍板后仍须按其解除条件复跑，拍板本身不等于销账（下表逐项注明）。

## 防重复计数基线（凭据：fayo-307-accel-batch-queue-20261220.md）

307 = ready100（unlock78 + 归档17 + handler5）+ blocked207
（登录76 + 治理47 + 后端样本38 + 研究样本36 + 生产注入7 + 40卡回包1
+ 真机1 UI05 + 行业授权1 MD17）。116 线与 307 交集 0（其 C01 已中央
裁决转完整 14→15、EV14/C36 暂缓，见 fayo-central-116-view3-ruling，
不再列入待拍板）；POOL 分类选 C 已裁决落地，不再列入；
consumed 冻结 9 号在后端38 内不另计；下表同一业务多编号
（七池↔C03↔FD 段、触控44↔REPORT01、whitelist 63 行↔51 号）
只按编号计一次，行数/池数/卡数不冒充销账数。

## 一、可立即拍板（不依赖外部条件到账）

### 1. 七池公开口径三选一（凭据 fayo-seven-pool-public-adjudication-20261220.md）
现状：C03 机会池七池后端成员资格 ready 0/7；公开证据候选 4 池
（intraday QS 91/91、wash ZB 17/17、shortline ZT 50/50、matches 并集
67/67，2026-12-18 收盘实跑门全过）、证据 only 2 池（auction 首封子集 3、
preseal 价差全集 71，定义不完整）、无等价 1 池（quant）。
- A 改名替代：候选 4 池按公开定义改名展示，恒标 adapter-mapped、
  countsAsReal=false、公开网页接口非官方开放 API，每次运行门全过否则回落。
- B 不替代：七池维持后端成员资格，公开行只作证据，等后端回包逐池 ready。
- C 分拆：逐池选 A/B（auction/preseal/quant 无论如何不替代）。
影响/销账：选 A/C 只解除展示口径，**直接销账 0**；C03（handler5）仍差
后端七池成员+分母+分页回包，FD116-123/167-177/178-186/196-204/
214-224/225-233/243-250 等后端段编号与签收仍另计，不得按 4 池扣 307。

### 2. 双端触控 44px A/B（凭据 fayo-report01-touch44-adjudication-20261220.md
+ fayo-touch-override-fullscan-20261220.md）
现状：冻结壳两条覆盖 <44px（`.grp h4 button` 32px 仅桌面 8 键；
`.ma-legend button` 36px 双端 7 键、缩放三键零间距）；模拟器全扫描
假绿已修复（A1 只升一处不再假绿，43/43+102/102 pass），正式入口仍
pass=false。材料包建议 A，仅供参考、本汇总不预设。
- A 升至 44px：改冻结壳 CSS 两处数字；桌面侧栏 +96px（可选 margin
  回收至净 +32px，须一并批）、移动 K 线区 +16px；门禁无豁免。
- B 模拟器显式豁免：不改冻结壳，豁免注册表（精确选择器+下限+理由+
  范围+复审触发）+全扫描+显式展示「豁免 2 条」，三者缺一即静默放宽；
  共用模拟器影响面大、移动误触风险保留。
影响/销账：任一选只解除双端模拟一道门，**直接销账 0**；REPORT01
（归档17）仍差原始归档行+底层体检真实回包（issues=40），模块10
双端24号仍 missing 24/24，真机触控另计。

### 3. MD17 范围与入口注入（凭据 fayo-md17-inuse-adjudication-20261220.md
+ fayo-md17-entry-injection-adjudication-20261220.md）
现状：MD17 是 blocked207 行业授权 1 号；在用 7 源全登记（原 4 源
eastmoney-push2ex/tencent-qt/sina-hq/sse-official + 补登记
ashareapi-cloud-plugin/easytick-nokey/lianban-ccby），blockers 7，
合规子集 4 源（Wikidata/GLEIF/世界银行/SEC）pass 不销账；
coveredBy 为空四项（实时行情/涨跌停池/两融/全行业映射）无合规替代。
- 范围 A：一并纳入全登记（已本地落地，12 源/blockers 7，门槛变严但真实）。
- 范围 B：明确不属 MD17 范围（维持 9 源/blockers 4），须中央书面裁决+
  逐源停用/隔离证据+供数层同步下线或隔离标记，否则继续低估、判定无效。
- 入口注入六项（开关现默认关闭，逐源批、不整包默认开）：①逐源 scope
  是否批准；②CC BY 署名文案与展示位；③SEC User-Agent 身份声明与
  本地 ≤5 次/秒；④本地限频上限（Wikidata ≤1 次/秒且须合规
  User-Agent、GLEIF ≤0.5 次/秒、世界银行 ≤1 次/秒且源方数值
  unverified）；⑤coveredBy 空四项维持无替代登记是否确认；
  ⑥MD17 本体解除口径（explicit 授权或停用+真实替代后全登记复跑
  pass）是否确认。
影响/销账：范围/注入拍板**直接销账 0**；MD17 这 1 号仅在 7 在用源
逐源 explicit 证据齐备，或停用+合规源真实替代业务后全登记复跑 pass
时才可送裁销账。低影响三源先行停用/隔离只缩小阻断面，不销账。

### 4. 行业 300207 扩通用标签清单（凭据 fayo-industry-300207-p452-sparql-
20261220.md + fayo-industry-300207-label-qid-20261220.md）
现状：SPARQL+实体数据双源确认 300207 的 P452 值为 Q267298「电池」+
Q11379「能量」（物理概念，非能源行业）；快照内「能量」仅此一处；
批准前恒 undetermined，覆盖率 277/5582≈4.96%。
- A 批准扩清单：GENERIC_LABELS 加「能量」，300207 让位归电池新能源，
  覆盖 277→278/5582，改后复跑关联套件（现 39/39 pass 为批准前口径）。
- B 不批准：维持未判定，覆盖率不变。
影响/销账：**直接销账 0**（覆盖率 +1 只，不扣 307）；其余 11 只年报
分部、桶界 4 只粗分类 v2、全市场覆盖缺口不变。

## 二、须所有者/主工程定版（中央不能代定，材料已备齐）

### 5. 阈值 4 号定版（凭据 fayo-threshold4-gate-recheck-20261220.md
+ fayo-threshold-finalization4-r15-20261220.md）
共同项：configVersion/decidedBy/decidedAt/scope + 注入通道
（宿主配置/服务端，页面调用方自报不算定版；configVersion 变更须能
触发旧结论失效，现门不比对 payload 版本为已知缺口）。
- R15：threshold 数值/unit/direction（>= 与 > 边界）/strategyScope
  （全策略单值 vs 逐策略，后者须改 decision 结构）；unit/direction/
  scope 不在回读 payload，定版后须生产者回显或明示未验。
- REVIEW11：minSamples（门域 1..50000）/denominatorBasis
  （单日 strategyId|day vs 累计/滚动，改口径须改落账键与聚合）；
  门槛低则 1/1=100 成结论，高则长期未判定。
- R20：minSamplesPerStrategy/rankingKey（现仅 avgReturnPct 已实现，
  选其他键须新聚合、门 fail-closed）/tieBreak（现仅 strategyId-asc）/
  periodBasis；排行不冒充实盘表现。
- REVIEW12：scoreThreshold/direction/scoreUnit/emptyPlanRule；
  回读 score 已补、落账必填，定版后可逐行复核；计划不冒充正式信号。
影响/销账：定版后仍须中央把门挂正式派发与生产者面、页面消费
gatedConclusion、真实回包/全集样本复跑，**定版当下销账 0**；
4 号在 307 内逐号计，不按「一组」整包扣减。未定版期间结论门已封
（conclusionAllowed=false），但正式派发/生产者直调/页面三处绕门面
为已知未落实项，攒批统一挂门（live-entry 并行编辑中）。

### 6. whitelist 63 行定版（凭据 fayo-51-whitelist-finalization-20261220.md）
现状：51 号展开 63 行全未决（decision/roles/stepUpUpgrade/rationale
全 null，与定版全拒绝严格区分）；view 上限仅 3 行、edit 上限 60 行、
step-up 必需 12 号、碰撞 9 组 18 行、阻断 18（含 RT095）不入包。
- 逐行选项：decision allow/deny；allow 时 roles 为 maxRoles 非空子集，
  deny 必须 roles=[]+rationale；收窄/step-up 升级必须写 rationale；
  包头 version/decidedBy/decidedAt（带时区 ISO、不得未来）。
- 碰撞路由宿主派发 id 语义另须主工程定版（按路由猜 id 会绕 step-up）；
  RT095 维持 pending-ruling，不在本包放开。
影响/销账：定版齐备**不等于 51 号完成、直接销账 0**（63 行≠63 号，
不得按行扣 307）；deny/收窄行 completionReady=false 明示；定版后仍须
本人 edit/view 真实登录采集逐号裁决+真实 handlers/真源/持久 store+
正式入口集成。材料校验 83/83 pass（未决列明/全拒绝警告/扩权篡改
整包拒绝等原反例）。

## 三、非拍板项（条件到账才送裁，勿当裁决待办空转）

### 7. UI05（blocked207 真机 1 号；凭据 fayo-central-ui05-md17-ruling-
20261220.md + fayo-core-view36-locked-20261220.md）
已中央裁决销账 0，非待拍板：正式页已接线、空供数七步全 undecided
不假绿；差正式入口 22池/analyze/36 真实回包同股同日全链 ready
（36 规则为 edit-only 路由，view 注入不消费、内容解除须本人 edit
登录回包）+真机双端复跑归档+盘中。条件齐备同包复裁，届时才涉及
这 1 号销账。选项式放宽（入口接线即算完成/子集 pass 即算完整）
已被中央裁决否定，不再提请。

### 8. 其余候选/冻结包（条件型，滚动到账即裁）
- ready100：unlock78（next18 本地链 18/18 齐备、每号差 3 外部槽；
  余 60 批量组装中）、归档17+handler5 共 22 号候选冻结、
  evidenceCompletePendingCentral=[]（fayo-batch-accept1-archive17-
  handler5 / fayo-archive17-assembly-run），差原件/原始行/后端回包。
- blocked207 其余：登录76/治理47/后端38（b1 批 20 号组装齐备、
  候选 0）/研究样本36/生产注入7/40卡回包1，备料 kit 已齐，
  条件一次采集批量逐号裁决，不整包扣减。
- 116 线（交集 0）：EV14 差 missingItems 形状对齐+页面实呈现，
  C36 差真实页面 storage+双视口实测，硬化后复裁不重复开发。
- 40 卡 C04 candidate-public（真实实跑齐备）差登录回包逐字段核对+
  中央裁决，不单独减少 307。
- 蒸馏 13 件已接正式入口对应 12 号、scan44 批 44 号统一组装口：
  均为材料齐备待外部真值，编号已在 307 内，不新增计数。

## 关键阻塞（如实）
307 中 285 号（unlock78+blocked207）主阻断是外部真值/条件
（本人登录回包、后端样本、治理定版、合法样本、真实写回读、盘中、
真机、飞书实发、授权证据），本地组装层已大面积齐备；可立即拍板的
只有上表一、二两节的口径/定版项，且拍板当下销账均为 0——
销账须等各自解除条件复跑后逐号登记。不得为提速把本地组装/隔离
执行/公开证据/子集 pass 冒充真值销账。

## 本批改动与测试
- 改动文件：仅新增本汇总
  `docs/validation/fayo-central-rolling-adjudication-package-20261220.md`；
  未改台账、未改代码、未推送/合并/部署。
- 测试：本批为凭据汇总，无代码改动，未新跑测试；引用凭据内既有
  实跑结果（触控全扫描 43/43+102/102、whitelist 83/83、阈值门
  10/10+关联 25/25+31/31、七池专项 4/4、MD17 相关 53/53+15/15、
  300207 关联 39/39、116 view3 中央复跑 5/5），全量回归归统一
  代理静默窗口串行攒批。
- API 消耗：0（未调用付费 API）。零新增费用。
