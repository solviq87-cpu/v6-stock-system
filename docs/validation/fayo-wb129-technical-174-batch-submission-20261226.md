# WB-129 · 174 项技术通过清单逐项核证与集中批量提交（2026-12-26）

**提交对象**：阿音（逐项技术裁定）与所有者（正式签收）；一次性集中批量提交，不要求用户逐编号反复发「继续」；执行者不擅自签收。
**依据**：《绯曜 FAYO｜麒麟·原1229项与长版总任务书统一最终执行书》第五节第1项与第6项、第一节；附录A 原 280 项逐号条件（SHA256 `5ef25d74ebe3202136c18529d9fc2eea76b122d1bc190dedb7ce101cc6d65b91）；`fayo-wb125-arbiter-ruling-submission-20261226.json`、`fayo-wb126-signoff-submission-20261226.json`、`fayo-wb123-per-item-acceptance-20261225.json`、`fayo-wb123-gap-closure-20261225.json`、`fayo-wb126-lineage-acceptance-1229.json`。

## 一、核证口径与禁则

1. 逐号取原具体原件、原测试、原字段/行为、实际消费或原范围隔离结果；原验收对象与附录A、items.csv 口径一致，不叠加其他原编号条件。
2. 严禁证据文件为空、仅有哈希/文件存在、或把其他编号结果套用到本号却标 `pass`；本文件一律使用 `submitted-for-per-number-ruling`，**不自行标 pass、不改正式台账状态**。
3. 174 项中 4 项（C16/RT013/RT015/REPORT12）已按所有者第一节原范围正式登记，含在 174 内；不重复登记、不重复计数，详见 `fayo-wb129-formal-signoff-readback-20261226.md`。
4. 174+106=280，不是 174+4+106；1229 分母不变，953 正式签收 + 170 待正式签收且技术已通过 + 106 未满足原验收条件 = 1229。
5. 不合并 dev、不部署生产、不实盘、不实发通知、零新增费用、不改正式策略权重/阈值、不削弱门禁、不降低标准、不重复开发。

## 二、批量核证汇总

| 核证项 | 数量 | 说明 |
|---|---|---|
| 逐号提交裁定 | 174 | 47 候选复核 + 39 B补证 + 46 A继承 + 42 C已处置 |
| 显式 proofs 且文件存在/SHA256 已核 | 47 | WB-125 提交清单 47 项逐文件路径 |
| WB-123 逐号汇总核证（evidenceCount/bytes/sha>0） | 85 | WB-125 清单未列逐文件路径，本次以附录A 原证据路径补足，逐号核证 |
| 逐号原范围处置事实 | 42 | 每号 dispositionFacts 含原字段/来源/事实，处置事实不等于正式签收 |
| 证据路径（文件/commit 引用）不可核 | 0 | 全部附录A 原证据路径已核：文件存在或 `git cat-file` 可解析 |
| 无具体依据而标 pass | 0 | 174 项均有附录A 原证据路径与逐号具体依据；本文件一律不标 `pass`，只用 `submitted-for-per-number-ruling` |
| 已有成果文字简略、需逐值复核提示 | 3 | R16, R23, REVIEW12 |
| 本轮新增正式签收 | 0 | 全部 `formalSignoff=false`，交阿音与所有者裁定 |

## 三、174 项逐号核证（按原组顺序）


### 候选复核47

001. **C12** ｜ 原验收：检测中心 · 采集退避、行情覆盖、归档状态及上次成功时点与原始应答一致
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：双身份原检测中心每批5个接口各一次。逐源核对冷却、排队、近期传输与连续失败，同批收盘5577/5582及通知归档成功时点逐值核对。断开诊断后清除旧覆盖，原位恢复。归档不证明送达。；原验收边界：沿原守候在实际交易窗口采集，限同版本原始响应、时钟和产品页面。；WB-123 逐号核证 evidenceCount=8，bytes=499239，sha256VerifiedFiles=8，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-transport-clocks.json；docs/validation/fayo-1149-diagnostics-batch.json；docs/validation/fayo-1149-diag-fields.json；docs/validation/fayo-1149-diag-financial-page.json；docs/validation/fayo-1149-diag-financial-source.json；docs/validation/fayo-1149-pool-session.json；docs/validation/fayo-1149-focus-afternoon.json；docs/validation/fayo-1149-history-circuit.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
002. **C16** ｜ 原验收：找回手机 · 校验绑定状态与脱敏展示。隔离验证取消、过期和错码，禁止实发
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：冻结首页与移动入口均走临时账户原换绑服务，核对取消、错码、浏览器过期、正确核验、换绑和重载脱敏读回。复用原设置页和只读证据。禁外连，未验真实设备、号码归属或实际投递。；原验收边界：核原验收对象，登记技术裁定；不等待其他无关任务；WB-123 逐号核证 evidenceCount=2，bytes=1755，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-masked-read.json；docs/validation/fayo-1149-phone220.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
003. **C20** ｜ 原验收：策略竞争 · 按策略版本和样本量展示竞争结果，未校准分值不称为胜率
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：双端C20显示同版收盘评分510只，首位002077为76分，报价与36规则一致。拒绝跨版本追加，恢复至100只。实时六项市场输入缺失，未排名或冒充胜率。；原验收边界：缺四套策略同期原始标注与竞赛样本，不按当前策略倒算。；WB-123 逐号核证 evidenceCount=7，bytes=31775，sha256VerifiedFiles=7，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-attribution-readback.json；docs/validation/fayo-1149-strategy-comparison.json；docs/validation/fayo-1149-shared-intake.json；docs/validation/fayo-1149-shared-history.json；docs/validation/fayo-1149-native-entry.json；docs/validation/fayo-1149-turnover-roster.json；docs/validation/fayo-1149-history-precedence.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
004. **C32** ｜ 原验收：模型运行与容量检测 · 资源不足时展示拒绝原因和上次成功，实验可用性与生产就绪分列
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：双端原菜单分列试验、推理与生产状态。未配置与后台暂停分别实测，503保留拒绝原因、上次通过记录为空及研究容量。没有运行推理或认证主机容量。；原验收边界：需要原私有环境与获授权输入，隔离替身不能证明实际结果。；WB-123 逐号核证 evidenceCount=3，bytes=12057，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-learn-workflow.json；docs/validation/fayo-1149-runtime-capacity.json；docs/validation/fayo-1149-agent-authority.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
005. **FN011** ｜ 原验收：strategyStats · 原策略比较统计 GET /api/reference-strategy-stats
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原策略统计与历史复核分开。四套无原始标注，计数均为空。编辑读取25条复核，观看隔离。断线后独立评分仍可读，重试恢复，不触发研究。结合原工作台510只复核与个股回读。；原验收边界：缺四套策略同期原始标注与竞赛样本，不按当前策略倒算。；原验收对象所指原接口/字段/行为：strategyStats · 原策略比较统计 GET /api/reference-strategy-stats；WB-123 逐号核证 evidenceCount=2，bytes=13887，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-attribution-readback.json；docs/validation/fayo-1149-strategy-comparison.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
006. **FN043** ｜ 原验收：authority.settle · 导入权益结算 POST /api/research/order-account
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：临时模拟账户结算。损坏回读不报成功，重复提交仍一笔，分红与成交分列，现金、已实现收益、数量差异为零。Muse 账本进入原工作台复核，未认证外部权益凭据。；原验收边界：需要原私有环境与获授权输入，隔离替身不能证明实际结果。；原验收对象所指原接口/字段/行为：authority.settle · 导入权益结算 POST /api/research/order-account；WB-123 逐号核证 evidenceCount=2，bytes=11889，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-paper-maintenance.json；docs/validation/fayo-1149-authority-menus.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
007. **FN061** ｜ 原验收：bindPhone · 绑定找回手机 POST /api/lock/bind-phone
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：冻结首页与移动入口均走临时账户原换绑服务，核对取消、错码、浏览器过期、正确核验、换绑和重载脱敏读回。复用原设置页和只读证据。禁外连，未验真实设备、号码归属或实际投递。；原验收边界：需要原私有环境与获授权输入，隔离替身不能证明实际结果。；原验收对象所指原接口/字段/行为：bindPhone · 绑定找回手机 POST /api/lock/bind-phone；WB-123 逐号核证 evidenceCount=2，bytes=2019，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-recovery-ui.json；docs/validation/fayo-1149-phone220.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
008. **FN073** ｜ 原验收：forgot · 发送找回验证码 POST /api/lock/forgot
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：双宽登录门实际请求找回、核验和改密，临时实例原后台签发，本地截收且禁外连。核对票据、一次性凭证和重置凭证，拒绝错码及重复消费。换绑凭证无重置用途。未验证真实送达或号码归属。；原验收边界：需要原私有环境与获授权输入，隔离替身不能证明实际结果。；原验收对象所指原接口/字段/行为：forgot · 发送找回验证码 POST /api/lock/forgot；WB-123 逐号核证 evidenceCount=1，bytes=1371，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-recovery-ui.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
009. **FD007** ｜ 原验收：C01、C12 GET /api/diag notificationArchive.receiverDeliveryCertified
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：两角色1440/390、初始/来源错误/财报三场景，C01和C12每批共享一次GET，原布尔false与可见值一致。；原验收边界：C01/C12 共用诊断原值 false，两身份及三场景逐值核对。只提请复核布尔字段，不代表通知送达。；原验收对象所指原接口/字段/行为：C01、C12 GET /api/diag notificationArchive.receiverDeliveryCertified；WB-123 逐号核证 evidenceCount=4，bytes=98096，sha256VerifiedFiles=4，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-financial.json；docs/validation/fayo-1149-diag-fields.json；docs/validation/fayo-1149-diag-financial-page.json；docs/validation/fayo-1149-diag-financial-source.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
010. **FD139** ｜ 原验收：C01、C02、C17、C38 GET /api/state dashboard.mood.upRatio
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：同一收盘批次四卡双角色按1080/5574显示19.38%，缺值保留未提供。尚无真实零上涨样本。；原验收边界：沿原守候在实际交易窗口采集，限同版本原始响应、时钟和产品页面。；原验收对象所指原接口/字段/行为：C01、C02、C17、C38 GET /api/state dashboard.mood.upRatio；WB-123 逐号核证 evidenceCount=1，bytes=12536，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-market-close.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
011. **FD179** ｜ 原验收：C03 GET /api/quant-picks count
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：全部关联卡片字段严格符合；原验收边界：沿原守候在实际交易窗口采集，限同版本原始响应、时钟和产品页面。；原验收对象所指原接口/字段/行为：C03 GET /api/quant-picks count；WB-123 逐号核证 evidenceCount=3，bytes=106541，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-close-audit.json；docs/validation/fayo-1149-quant186.json；docs/validation/fayo-1149-pool-readout.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
012. **FD187** ｜ 原验收：C03 POST /api/quant-picks items[]
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：12月23日午后三批量化主动重算，390视口共150行来源、报价时刻、记录价、原因及七字段与同批原件相符。仅基础研究。；原验收边界：沿原守候在实际交易窗口采集，限同版本原始响应、时钟和产品页面。；原验收对象所指原接口/字段/行为：C03 POST /api/quant-picks items[]；WB-123 逐号核证 evidenceCount=2，bytes=44454，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-pool-actions.json；docs/validation/fayo-1149-quant184.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
013. **FD188** ｜ 原验收：C03 POST /api/quant-picks count
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：12月23日午后三批量化主动重算，390视口共150行来源、报价时刻、记录价、原因及七字段与同批原件相符。仅基础研究。；原验收边界：沿原守候在实际交易窗口采集，限同版本原始响应、时钟和产品页面。；原验收对象所指原接口/字段/行为：C03 POST /api/quant-picks count；WB-123 逐号核证 evidenceCount=2，bytes=44454，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-pool-actions.json；docs/validation/fayo-1149-quant184.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
014. **FD189** ｜ 原验收：C03 POST /api/quant-picks boardFallback
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：12月23日午后三批量化主动重算，390视口共150行来源、报价时刻、记录价、原因及七字段与同批原件相符。仅基础研究。；原验收边界：沿原守候在实际交易窗口采集，限同版本原始响应、时钟和产品页面。；原验收对象所指原接口/字段/行为：C03 POST /api/quant-picks boardFallback；WB-123 逐号核证 evidenceCount=2，bytes=44454，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-pool-actions.json；docs/validation/fayo-1149-quant184.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
015. **FD190** ｜ 原验收：C03 POST /api/quant-picks note
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：12月23日午后三批量化主动重算，390视口共150行来源、报价时刻、记录价、原因及七字段与同批原件相符。仅基础研究。；原验收边界：沿原守候在实际交易窗口采集，限同版本原始响应、时钟和产品页面。；原验收对象所指原接口/字段/行为：C03 POST /api/quant-picks note；WB-123 逐号核证 evidenceCount=2，bytes=44454，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-pool-actions.json；docs/validation/fayo-1149-quant184.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
016. **FD192** ｜ 原验收：C03 POST /api/quant-picks marketFrozen
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：12月23日午后三批量化主动重算，390视口共150行来源、报价时刻、记录价、原因及七字段与同批原件相符。仅基础研究。；原验收边界：沿原守候在实际交易窗口采集，限同版本原始响应、时钟和产品页面。；原验收对象所指原接口/字段/行为：C03 POST /api/quant-picks marketFrozen；WB-123 逐号核证 evidenceCount=2，bytes=44454，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-pool-actions.json；docs/validation/fayo-1149-quant184.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
017. **FD193** ｜ 原验收：C03 POST /api/quant-picks freezeUnavailable
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：12月23日午后三批量化主动重算，390视口共150行来源、报价时刻、记录价、原因及七字段与同批原件相符。仅基础研究。；原验收边界：沿原守候在实际交易窗口采集，限同版本原始响应、时钟和产品页面。；原验收对象所指原接口/字段/行为：C03 POST /api/quant-picks freezeUnavailable；WB-123 逐号核证 evidenceCount=2，bytes=44454，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-pool-actions.json；docs/validation/fayo-1149-quant184.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
018. **FD194** ｜ 原验收：C03 POST /api/quant-picks snapshotRetained
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：12月23日午后三批量化主动重算，390视口共150行来源、报价时刻、记录价、原因及七字段与同批原件相符。仅基础研究。；原验收边界：沿原守候在实际交易窗口采集，限同版本原始响应、时钟和产品页面。；原验收对象所指原接口/字段/行为：C03 POST /api/quant-picks snapshotRetained；WB-123 逐号核证 evidenceCount=2，bytes=44454，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-pool-actions.json；docs/validation/fayo-1149-quant184.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
019. **FD195** ｜ 原验收：C03 POST /api/quant-picks snapshotDay
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：12月23日午后三批量化主动重算，390视口共150行来源、报价时刻、记录价、原因及七字段与同批原件相符。仅基础研究。；原验收边界：沿原守候在实际交易窗口采集，限同版本原始响应、时钟和产品页面。；原验收对象所指原接口/字段/行为：C03 POST /api/quant-picks snapshotDay；WB-123 逐号核证 evidenceCount=2，bytes=44454，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-pool-actions.json；docs/validation/fayo-1149-quant184.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
020. **FD205** ｜ 原验收：C03 POST /api/auction-resonance items[]
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原竞价观察 09:28:54 与跨段保存分列。自然时段同批真实快照恢复，编辑双宽重算与查看读取核对 16 项开盘依据、数量、说明和状态。仅供研究，未认证即时核价。；原验收边界：下一真实竞价窗口保存开盘证据，连续交易时核同批竞价重算逐字段展示。；原验收对象所指原接口/字段/行为：C03 POST /api/auction-resonance items[]；WB-123 逐号核证 evidenceCount=2，bytes=25314，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-pool-actions.json；docs/validation/fayo-1149-pool183.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
021. **FD206** ｜ 原验收：C03 POST /api/auction-resonance count
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原竞价观察 09:28:54 与跨段保存分列。自然时段同批真实快照恢复，编辑双宽重算与查看读取核对 16 项开盘依据、数量、说明和状态。仅供研究，未认证即时核价。；原验收边界：下一真实竞价窗口保存开盘证据，连续交易时核同批竞价重算逐字段展示。；原验收对象所指原接口/字段/行为：C03 POST /api/auction-resonance count；WB-123 逐号核证 evidenceCount=2，bytes=25314，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-pool-actions.json；docs/validation/fayo-1149-pool183.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
022. **FD207** ｜ 原验收：C03 POST /api/auction-resonance boardFallback
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原竞价观察 09:28:54 与跨段保存分列。自然时段同批真实快照恢复，编辑双宽重算与查看读取核对 16 项开盘依据、数量、说明和状态。仅供研究，未认证即时核价。；原验收边界：下一真实竞价窗口保存开盘证据，连续交易时核同批竞价重算逐字段展示。；原验收对象所指原接口/字段/行为：C03 POST /api/auction-resonance boardFallback；WB-123 逐号核证 evidenceCount=2，bytes=25314，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-pool-actions.json；docs/validation/fayo-1149-pool183.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
023. **FD208** ｜ 原验收：C03 POST /api/auction-resonance note
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原竞价观察 09:28:54 与跨段保存分列。自然时段同批真实快照恢复，编辑双宽重算与查看读取核对 16 项开盘依据、数量、说明和状态。仅供研究，未认证即时核价。；原验收边界：下一真实竞价窗口保存开盘证据，连续交易时核同批竞价重算逐字段展示。；原验收对象所指原接口/字段/行为：C03 POST /api/auction-resonance note；WB-123 逐号核证 evidenceCount=2，bytes=25314，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-pool-actions.json；docs/validation/fayo-1149-pool183.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
024. **FD212** ｜ 原验收：C03 POST /api/auction-resonance snapshotRetained
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原竞价观察 09:28:54 与跨段保存分列。自然时段同批真实快照恢复，编辑双宽重算与查看读取核对 16 项开盘依据、数量、说明和状态。仅供研究，未认证即时核价。；原验收边界：下一真实竞价窗口保存开盘证据，连续交易时核同批竞价重算逐字段展示。；原验收对象所指原接口/字段/行为：C03 POST /api/auction-resonance snapshotRetained；WB-123 逐号核证 evidenceCount=2，bytes=25314，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-pool-actions.json；docs/validation/fayo-1149-pool183.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
025. **RT013** ｜ 原验收：/api/decision-sector-context 路由权限及异常边界 GET V
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：只读路由原角色、匿名、错误方法、重复参数及恢复回包已核，未配置和收盘降级不作业务成功；原验收边界：核原验收对象，登记技术裁定；不等待其他无关任务；原验收对象所指原接口/字段/行为：/api/decision-sector-context 路由权限及异常边界 GET V；WB-123 逐号核证 evidenceCount=1，bytes=9632，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-read-roles.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
026. **RT015** ｜ 原验收：/api/fast-stock-moves 路由权限及异常边界 GET M
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原GET匿名、观看、编辑、错误方法与重复参数已核。12月23日13次真实盘中页面读取，390中断后4987毫秒恢复，46只观察、44待核。；原验收边界：核原验收对象，登记技术裁定；不等待其他无关任务；原验收对象所指原接口/字段/行为：/api/fast-stock-moves 路由权限及异常边界 GET M；WB-123 逐号核证 evidenceCount=1，bytes=9632，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-read-roles.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
027. **R01** ｜ 原验收：R01 原行情中心复用 · Radar→原24项对应（高级/详情按需展开）
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：12月23日14:30:35原件同批回放。编辑与观看均从雷达进入原行情总览，5583只名册版本一致。返回8只原信号无重复、无丢失，全部保持非当前。；原验收边界：按原迁移对象核对两宽雷达与行情总览往返、公开名册批次和历史信号隔离。无实时命中结论。；WB-123 逐号核证 evidenceCount=1，bytes=639，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-radar-native.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
028. **R02** ｜ 原验收：R02 原机会雷达复用 · Radar→原24项对应（高级/详情按需展开）
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：12月23日14:30:35原件同批回放。编辑与观看均从雷达进入原行情总览，5583只名册版本一致。返回8只原信号无重复、无丢失，全部保持非当前。；原验收边界：按原迁移对象核对两宽雷达与行情总览往返、公开名册批次和历史信号隔离。无实时命中结论。；WB-123 逐号核证 evidenceCount=1，bytes=639，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-radar-native.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
029. **R03** ｜ 原验收：R03 真实扫描队列 · Radar→原24项对应（高级/详情按需展开）
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：真实同日名册及含信号原档，保留时点重读 5582 行，原队列与双端公开统计核对。129 只至少检查一条，32 只有匹配，未计即时确认。 12月23日13:50:30原件，空信号库回放5583只。两宽同批处理中至清空，核七只股票的页面规则和版本，其中六只与历史同批首见，000573原先已出现。；原验收边界：先按12月23日雷达原档核版本和事件身份，未保留的同批页面与队列日志需后续实测。；WB-123 逐号核证 evidenceCount=1，bytes=65252，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-queue194.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
030. **R04** ｜ 原验收：R04 公开扫描批次统计 · Radar→原24项对应（高级/详情按需展开）
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：真实同日名册及含信号原档，保留时点重读 5582 行，原队列与双端公开统计核对。129 只至少检查一条，32 只有匹配，未计即时确认。 12月23日13:50:30原件，空信号库回放5583只。两宽同批处理中至清空，核七只股票的页面规则和版本，其中六只与历史同批首见，000573原先已出现。；原验收边界：先按12月23日雷达原档核版本和事件身份，未保留的同批页面与队列日志需后续实测。；WB-123 逐号核证 evidenceCount=1，bytes=65252，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-queue194.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
031. **R06** ｜ 原验收：R06 跨交易日数据隔离 · Radar→原24项对应（高级/详情按需展开）
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：双身份读取原公开档案 936 条、34 只，分页核对留档和运行策略版本不同，旧版不作当前确认。交易日切换、周末拒绝、返回原页和迟到回包隔离实测。未计盘中八项。；原验收边界：先按12月23日雷达原档核版本和事件身份，未保留的同批页面与队列日志需后续实测。；WB-123 逐号核证 evidenceCount=1，bytes=11854，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-scope205.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
032. **R07** ｜ 原验收：R07 进度真实性门禁 · Radar→原24项对应（高级/详情按需展开）
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：12月23日原名册5583只，双宽同批队列从处理中到清空，8条原档案根标识不变。 12月23日13:50:30原件，空信号库回放5583只。两宽同批处理中至清空，核七只股票的页面规则和版本，其中六只与历史同批首见，000573原先已出现。；原验收边界：核原行情与雷达队列、非空信号及双宽动态进度的同一版本联动。历史回放，非盘中验收。；WB-123 逐号核证 evidenceCount=1，bytes=639，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-radar-native.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
033. **R08** ｜ 原验收：R08 策略命中去重 · Radar→原24项对应（高级/详情按需展开）
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：按两个真实原档截面恢复，编辑及查看核对过期与失效、策略明细去重。688023 和 688489 各两规则共用单条报价，未计独立验证。未发送通知。 17股694条雷达历史原件，两进程并写，新增与复用各694，逐条一致。 12月23日13:50:30原件，空信号库回放5583只。两宽同批处理中至清空，核七只股票的页面规则和版本，其中六只与历史同批首见，000573原先已出现。；原验收边界：先按12月23日雷达原档核版本和事件身份，未保留的同批页面与队列日志需后续实测。；WB-123 逐号核证 evidenceCount=1，bytes=77026，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-radar191.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
034. **R09** ｜ 原验收：R09 策略版本区分 · Radar→原24项对应（高级/详情按需展开）
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：双身份读取原公开档案 936 条、34 只，分页核对留档和运行策略版本不同，旧版不作当前确认。交易日切换、周末拒绝、返回原页和迟到回包隔离实测。未计盘中八项。 12月23日13:50:30原件，空信号库回放5583只。两宽同批处理中至清空，核七只股票的页面规则和版本，其中六只与历史同批首见，000573原先已出现。；原验收边界：先按12月23日雷达原档核版本和事件身份，未保留的同批页面与队列日志需后续实测。；WB-123 逐号核证 evidenceCount=1，bytes=11854，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-scope205.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
035. **R13** ｜ 原验收：R13 六大策略完整识别 · Radar→原24项对应（高级/详情按需展开）
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：同批 5582 只雷达原队列及 13 只公开信号原档，双端独立核对六形态与量化六条件。143 只有日线，短窗分列。量化 366 只、367 条，条件5未判，不计即时信号。；原验收边界：先按12月23日雷达原档核版本和事件身份，未保留的同批页面与队列日志需后续实测。；WB-123 逐号核证 evidenceCount=1，bytes=60678，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-patterns195.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
036. **R14** ｜ 原验收：R14 实时运行日志 · Radar→原24项对应（高级/详情按需展开）
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：12月23日原名册5583只，双宽同批队列从处理中到清空，8条原档案根标识不变。 12月23日13:50:30原件，空信号库回放5583只。两宽同批处理中至清空，核七只股票的页面规则和版本，其中六只与历史同批首见，000573原先已出现。；原验收边界：先按12月23日雷达原档核版本和事件身份，未保留的同批页面与队列日志需后续实测。；WB-123 逐号核证 evidenceCount=1，bytes=8785，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-radar202.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
037. **R15** ｜ 原验收：R15 动态策略扫描界面 · Radar→原24项对应（高级/详情按需展开）
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：12月23日原名册5583只，双宽同批队列从处理中到清空，8条原档案根标识不变。 12月23日13:50:30原件，空信号库回放5583只。两宽同批处理中至清空，核七只股票的页面规则和版本，其中六只与历史同批首见，000573原先已出现。；原验收边界：先按12月23日雷达原档核版本和事件身份，未保留的同批页面与队列日志需后续实测。；WB-123 逐号核证 evidenceCount=1，bytes=8785，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-radar202.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
038. **REVIEW04** ｜ 原验收：04 跌停分析 · 复盘绩效→13项目录→跌停分析
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：两日归档分别 12、10 只。原复盘双入口逐股核对跌停天数、行业、收盘价与开板记录。来源未给出已核实的跌停原因，保留待核，未签收。；原验收边界：缺逐股有据的跌停成因，不能用推断填充。；WB-123 逐号核证 evidenceCount=5，bytes=54337，sha256VerifiedFiles=5，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-pool-recovered.json；docs/validation/fayo-1149-continuation-recovered.json；docs/validation/fayo-1149-closing-continuation.json；docs/validation/fayo-1149-down-archive.json；docs/validation/fayo-1149-close-supplier-budget.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
039. **REPORT03** ｜ 原验收：全部卡片逐项验收清单
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：逐卡清单对齐40个原要求与558行历史页面记录，单轮、累计、无GET契约和写入未签收编号分列。只复核清单。；原验收边界：复核逐卡清单的原要求、历史页面行、单轮与累计缺口、写入状态。原卡片结果独立保留。；WB-123 逐号核证 evidenceCount=3，bytes=56154，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-close-audit.json；docs/validation/fayo-1149-export-integrity.json；docs/validation/fayo-1149-export-reconciliation.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
040. **REPORT12** ｜ 原验收：问题、根因、修复及验证
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：本轮37条修复按原号、问题、根因、修复、提交、源文件和验证结果逐条映射。仅记录提复核。；原验收边界：核原验收对象，登记技术裁定；不等待其他无关任务；WB-123 逐号核证 evidenceCount=1，bytes=26878，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-fixes216.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
041. **REPORT13** ｜ 原验收：未通过与未完成及解决方案
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：92040233 原包逐项核验280个未签收原号、状态、依据和复验条件，659份原件摘要与 Git 对齐。已提交候选复核。；原验收边界：已逐行核对全部未签收编号、解除条件和依据。每次提交按受测 SHA 再生成原件索引。；WB-123 逐号核证 evidenceCount=2，bytes=1732，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-export-integrity.json；docs/validation/fayo-1149-remaining195.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
042. **SYS01** ｜ 原验收：交易日历、盘前中后及节假日切换
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：受控时钟重放交易日、午休、收盘、跨周末和国庆前后，覆盖外的五条历史记录保留。非实时；原验收边界：仅按真实跨日、休市或周末窗口取证，保留原验证起点，不用模拟时钟替代。；WB-123 逐号核证 evidenceCount=1，bytes=5698，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-calendar-boundaries.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
043. **SYS02** ｜ 原验收：禁止跨日污染、休市误扫与旧值回写
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：启动、定时及手动重建统一限制交接时段，旧日回执、延迟探测及排队结果不能写回，休市按原批次读回。真实历史加受控边界，盘中另验。；原验收边界：仅按真实跨日、休市或周末窗口取证，保留原验证起点，不用模拟时钟替代。；WB-123 逐号核证 evidenceCount=1，bytes=1359，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-candidate-window.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
044. **SYS32** ｜ 原验收：升级时自动回归功能、字段、策略及接口
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：0bb477d3 到 8ad99488 隔离升级回放，双角色13命中25评分，原样本缺数据，未证明全量覆盖。 55faece9 相邻升级双角色原样本13命中25评分，CI 14通过、11跳过，未代替全量回归。 df83537e 14项通过，10项L4和1项合并历史跳过，保留安装包和一键包原件索引。 e52be678 的25项远端检查14成功、11按条件跳过。此前13项逐提交冒烟因安装限流失败，重试成功。；原验收边界：按本提交核原型哈希、版本升级与CI明细，跳过项逐条保留。；WB-123 逐号核证 evidenceCount=1，bytes=4571，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-upgrade-replay.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
045. **UI02** ｜ 原验收：核仓库原型字节及预览哈希、PR最终检查
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：12月24日重新核对#1146原件，17检查及1状态成功。公开内页前476513字节相符，尾部新增680字节跨域点击脚本，整页哈希不同。；原验收边界：原共享预览注入680字节脚本，需预览方确认或提供字节相符的版本。；WB-123 逐号核证 evidenceCount=1，bytes=1339，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-prototype-identity.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
046. **UI12** ｜ 原验收：C07到C11、C25设置及风险巡检写入回执迁移
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：冻结双端进入原双通道设置并重读版本，取消、503 清旧及观看 403 已验。写入回执仅隔离传输对照，待获授权的真实通道验证。 本地禁外连实例双宽各测写入回执丢失和读回中断，清除敏感草稿，单次写入，重启保留。未验证真实送达。 C07/C11两宽临时设备流水更新后切回全部、断网清旧、恢复逐行核对，外发0。未验证真实送达。 C07/C25 双宽隔离设置写前中断、丢回执、回读失败重载，版本与双卡核对，409保留并发值。；原验收边界：只核设置和巡检写入回执迁移。按原件复核 C07/C25 双宽中断与版本，C08/C09 静音和巡检，C10 双盘隔离，C11 日志读回。真实通道与终端送达另列。；WB-123 逐号核证 evidenceCount=11，bytes=26748，sha256VerifiedFiles=11，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-channel-entry.json；docs/validation/fayo-1149-channel217.json；docs/validation/fayo-1149-declaration-terms.json；docs/validation/fayo-1149-detail-inspection.json；docs/validation/fayo-1149-frozen-inspection.json；docs/validation/fayo-1149-holding-mute.json；docs/validation/fayo-1149-logs239.json；docs/validation/fayo-1149-paper-revisions-193.json；docs/validation/fayo-1149-policy-start.json；docs/validation/fayo-1149-policy247.json；docs/validation/fayo-1149-push-policy.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
047. **MD36** ｜ 原验收：重点股票5–10秒实收、延迟和同股同源更新时间实测
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：104 个重叠窗口内腾讯最长相邻实收 9822 毫秒，存在重复源时钟，双宽检测页超时，待完整验证。；原验收边界：沿原守候在实际交易窗口采集，限同版本原始响应、时钟和产品页面。；WB-123 逐号核证 evidenceCount=10，bytes=1091136，sha256VerifiedFiles=10，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-history-circuit.json；docs/validation/fayo-1149-closing-window.json；docs/validation/fayo-1149-final-hour.json；docs/validation/fayo-1149-intraday-108.json；docs/validation/fayo-1149-scan-storage.json；docs/validation/fayo-1149-pool-session.json；docs/validation/fayo-1149-live-pressure.json；docs/validation/fayo-1149-afternoon-base.json；docs/validation/fayo-1149-focus-afternoon.json；docs/validation/fayo-1149-focus-order.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用

### B补证39

048. **C23** ｜ 原验收：复盘进化与学习 · 按原交易日和 days 键核对五期限，未到期、无法估值与已观察零变化分列
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原档双端各核 27 个独立策略信号、135 个期限，五次决策中心冻结覆盖不完整，尚无可判定入选及到期结果。；原验收边界：核空值、冻结、撤回、非空逐值和角色隔离，真实入选与后效仍须同批原件。；WB-123 逐号核证 evidenceCount=5，bytes=274324，sha256VerifiedFiles=5，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-scope221.json；docs/validation/fayo-1149-review-entry.json；docs/validation/fayo-1149-matrix207.json；docs/validation/fayo-1149-matrix211.json；V6_BO/public/nova/muse-live.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
049. **FN093** ｜ 原验收：publicFactors · 因子计算 POST /api/research/public-factors
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：战法台同股原档双宽实算，四项因子未证实调整版本，不能以估算替代实报成交额。待带时点的价格与量复权版本、实报成交额同日集成及真机。；原验收边界：先核档案字段与编辑入口，按原条件补齐时点或跨日样本后再评估，空库不计成功。；原验收对象所指原接口/字段/行为：publicFactors · 因子计算 POST /api/research/public-factors；WB-123 逐号核证 evidenceCount=3，bytes=2354343，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-factors-scope.json；docs/validation/fayo-1149-shared-observation.json；V6_BO/server.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
050. **FN099** ｜ 原验收：learnRun · 更新学习 POST /api/learn-status
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：冻结双端已接确认处理和回执。原历史副本仅核补齐机制，待事前真实信号和独立目标日证据，不以空库或历史回测代签。；原验收边界：先核档案字段与编辑入口，按原条件补齐时点或跨日样本后再评估，空库不计成功。；原验收对象所指原接口/字段/行为：learnRun · 更新学习 POST /api/learn-status；WB-123 逐号核证 evidenceCount=3，bytes=2353194，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-learn-cache.json；docs/validation/fayo-1149-learning-entry.json；V6_BO/server.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
051. **FN103** ｜ 原验收：scan · 导入历史扫描 POST /api/research/scan
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：C30 双宽导入 600884 未复权 120 根，扫描核价、四类错配拦截和重试。原档首次观测当日 1 根、后补 119 根，待连续当日证据及证券状态，不外推历史可成交。；原验收边界：先核档案字段与编辑入口，按原条件补齐时点或跨日样本后再评估，空库不计成功。；原验收对象所指原接口/字段/行为：scan · 导入历史扫描 POST /api/research/scan；WB-123 逐号核证 evidenceCount=3，bytes=2365755，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-history-observation.json；docs/validation/fayo-1149-frozen-import-ledger.json；V6_BO/server.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
052. **FN104** ｜ 原验收：ledger · 导入历史账本 POST /api/research/ledger
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：C30 双宽导入账本已接逐日净值、订单、持仓与统计核对。600884 缺历史证券状态拒绝且清空旧结果。待具备原始逐日状态和可知时间的真实回测正例。；原验收边界：先核档案字段与编辑入口，按原条件补齐时点或跨日样本后再评估，空库不计成功。；原验收对象所指原接口/字段/行为：ledger · 导入历史账本 POST /api/research/ledger；WB-123 逐号核证 evidenceCount=3，bytes=2365755，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-history-observation.json；docs/validation/fayo-1149-frozen-import-ledger.json；V6_BO/server.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
053. **FN106** ｜ 原验收：cacheLedger · 内存回测 POST /api/research/cache-ledger
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：C31 内存与磁盘复用账本明细及期末原价对账。双宽双股前复权样本拒绝成交，断网后重试。待未复权、历史状态和首次可知时间齐全的真实账本正例。；原验收边界：先核档案字段与编辑入口，按原条件补齐时点或跨日样本后再评估，空库不计成功。；原验收对象所指原接口/字段/行为：cacheLedger · 内存回测 POST /api/research/cache-ledger；WB-123 逐号核证 evidenceCount=3，bytes=2360550，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-cache-startup.json；docs/validation/fayo-1149-cache-chain.json；V6_BO/server.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
054. **FN109** ｜ 原验收：diskLedger · 磁盘回测 POST /api/research/disk-ledger
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：C31 内存与磁盘复用账本明细及期末原价对账。双宽双股前复权样本拒绝成交，断网后重试。待未复权、历史状态和首次可知时间齐全的真实账本正例。；原验收边界：先核档案字段与编辑入口，按原条件补齐时点或跨日样本后再评估，空库不计成功。；原验收对象所指原接口/字段/行为：diskLedger · 磁盘回测 POST /api/research/disk-ledger；WB-123 逐号核证 evidenceCount=3，bytes=2360550，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-cache-startup.json；docs/validation/fayo-1149-cache-chain.json；V6_BO/server.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
055. **FN116** ｜ 原验收：nativeDaily · 原生四体系逐日研究 POST /api/reference-strategy-research
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：C20 编辑双宽实入原生回放，900 根未复权日线核交易及 ST 状态，四体系 3600 条逐页查看与导出。均未判定，待首次可知时点、同日因子和 Python 原生证据正向集成。；原验收边界：先核档案字段与编辑入口，按原条件补齐时点或跨日样本后再评估，空库不计成功。；原验收对象所指原接口/字段/行为：nativeDaily · 原生四体系逐日研究 POST /api/reference-strategy-research；WB-123 逐号核证 evidenceCount=2，bytes=2352843，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-native-entry.json；V6_BO/server.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
056. **SYS40** ｜ 原验收：预注册与历史样本首次可知时间独立审计
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原台账留证（待集成复核） · 隔离工程证据 · red83/84 复现收盘后才公开的因子仍在嵌套日线，green83 43/44 服务与浏览器修复，green84 严格研究分支修复。sys81tap 58/65 预注册封存。；原验收边界：先核原档时钟、版本和跨日归属，缺失的真实版本切换继续采集。；WB-123 逐号核证 evidenceCount=3，bytes=30685，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-shadow-scope.json；docs/validation/fayo-1149-native-entry.json；V6_BO/src/core/factor-candidate-prereg.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
057. **STR07** ｜ 原验收：统计可靠性 · 样本量、缺失、重复、相关性与不确定性独立报告。
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原台账留证（待集成复核） · 腾讯前复权 ind53log，156对仅39个信号日，4次达标全属000586，不能假设独立或外推。待扩大样本及分组估计。；原验收边界：可直接核原冻结输入、费用或评估逻辑。全量结论仍依赖当时可知的独立原件。；WB-123 逐号核证 evidenceCount=3，bytes=33086，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-sample154.json；docs/validation/fayo-1149-pick-journal.json；V6_BO/src/core/sample-quality.mjs
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
058. **STR11** ｜ 原验收：样本外验证 · 按时间隔离训练与验证，防持有窗口重叠泄漏。
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原策略回放双端独立核对 10 股 90 日四体系共 3600 条，80 条跨界剔除。全部未判定，缺成熟命中、实际成本与亏损案例复算，未签。；原验收边界：可直接核原冻结输入、费用或评估逻辑。全量结论仍依赖当时可知的独立原件。；WB-123 逐号核证 evidenceCount=2，bytes=2933，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-split-review.json；V6_BO/src/strategy/holdout-backtest.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
059. **EV06** ｜ 原验收：复盘结论和图表逐值回查当时原始记录
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：双端同批 3 股各 60 日 OHLC、82 个做T区间已逐值复核。未覆盖全部复盘结论与图表。；原验收边界：核原始时钟、行情和复盘截点，原分母或同轮证据不全时保留未知。；WB-123 逐号核证 evidenceCount=3，bytes=84126，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-chart-marks.json；docs/validation/fayo-1149-chart-retry.json；V6_BO/src/core/daily-pick-review.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
060. **R16** ｜ 原验收：R16 多策略共振增强 · Radar→原24项对应（高级/详情按需展开）
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：滚动转出待集成；原验收边界：从原信号标识反查观察、策略版本和触发时点，补同源真实触发和回读。；WB-123 逐号核证 evidenceCount=2，bytes=24569，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-family203.json；V6_BO/src/core/multi-strategy-engine.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用；注意：本号附录A「已有成果」文字简略，裁定须以原验收对象与所列原件/源码入口逐值核对，不以文件存在、哈希或他项结果套用
061. **R23** ｜ 原验收：R23 全系统回归 · Radar→原24项对应（高级/详情按需展开）
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：滚动转出待集成；原验收边界：从原信号标识反查观察、策略版本和触发时点，补同源真实触发和回读。；WB-123 逐号核证 evidenceCount=2，bytes=8418，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-transition221.json；V6_BO/src/core/radar-scan-readout.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用；注意：本号附录A「已有成果」文字简略，裁定须以原验收对象与所列原件/源码入口逐值核对，不以文件存在、哈希或他项结果套用
062. **FN115** ｜ 原验收：ruleComparison · 四体系对照 POST /api/research/rule-comparison
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：双宽实际切股及独立导入，跨日拒绝，来源不齐不作完整对照。待同股同日完整十四条件、八字、GPT与Python独立输入及真机。；原验收边界：先核档案字段与编辑入口，按原条件补齐时点或跨日样本后再评估，空库不计成功。；原验收对象所指原接口/字段/行为：ruleComparison · 四体系对照 POST /api/research/rule-comparison；WB-123 逐号核证 evidenceCount=2，bytes=2353240，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-shared-observation.json；V6_BO/server.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
063. **SYS06** ｜ 原验收：逐次冻结信号命中、排除、风险及通知原始判据
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原代码完整待集成 17股694条雷达历史原件，两进程并写，新增与复用各694，逐条一致。；原验收边界：从原信号标识反查观察、策略版本和触发时点，补同源真实触发和回读。；WB-123 逐号核证 evidenceCount=3，bytes=10598，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-rule224.json；docs/validation/fayo-1149-transition221.json；V6_BO/src/core/forward-signal-observer.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
064. **REPORT10** ｜ 原验收：长期运行与性能
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：复用两小时实测，补真实网络负载、队列、缓存和历史增长及异常恢复。无需生产或付费。；原验收边界：保留资源与队列实测，持续稳定性需连续跨窗口原始记录。；WB-123 逐号核证 evidenceCount=2，bytes=2375443，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-external-review.json；V6_BO/server.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
065. **FD243** ｜ 原验收：C03 GET /api/wash-trend items[]
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：洗盘读取与重算已接同批板块校验、候选行及未判定数量。12/21 全批 5574 只回放，量价初选 574 只，按原值剔除市值不足 75 只，499 只缺板块归属。待同日热度和真实入选行、数量逐值集成。；原验收边界：查洗盘观察历史输入、返回行与计数，盘中重算仍需自然窗口。；原验收对象所指原接口/字段/行为：C03 GET /api/wash-trend items[]；WB-123 逐号核证 evidenceCount=3，bytes=2362581，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-wash185.json；docs/validation/fayo-1149-read-delta.json；V6_BO/server.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
066. **FD244** ｜ 原验收：C03 GET /api/wash-trend count
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：洗盘读取与重算已接同批板块校验、候选行及未判定数量。12/21 全批 5574 只回放，量价初选 574 只，按原值剔除市值不足 75 只，499 只缺板块归属。待同日热度和真实入选行、数量逐值集成。；原验收边界：查洗盘观察历史输入、返回行与计数，盘中重算仍需自然窗口。；原验收对象所指原接口/字段/行为：C03 GET /api/wash-trend count；WB-123 逐号核证 evidenceCount=3，bytes=2362581，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-wash185.json；docs/validation/fayo-1149-read-delta.json；V6_BO/server.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
067. **POOL10** ｜ 原验收：10 重点跟踪 · 智能选股→22池目录→重点跟踪详情（七大聚合亦可达）
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：真实收盘行受控入池、单股撤回与恢复双端核对。仍需自然盘中同批入池、排除与风险原证据。；原验收边界：先复核跨池归属与清旧，非空入选、排除和风险需同批原件。；WB-123 逐号核证 evidenceCount=3，bytes=306693，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-ranked-observations.json；docs/validation/fayo-1149-pool-withdrawal.json；V6_BO/public/nova/market.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
068. **POOL17** ｜ 原验收：17 蓄势池 · 智能选股→22池目录→蓄势池详情（七大聚合亦可达）
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：上轮名单隔离、未判定与恢复已核。待真实同批候选及排除、风险依据，未以空档或负控签收。；原验收边界：先复核跨池归属与清旧，非空入选、排除和风险需同批原件。；WB-123 逐号核证 evidenceCount=2，bytes=304869，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-board-hold.json；V6_BO/public/nova/market.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
069. **POOL18** ｜ 原验收：18 补涨链 · 智能选股→22池目录→补涨链详情（七大聚合亦可达）
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：上轮名单隔离、未判定与恢复已核。待真实同批候选及排除、风险依据，未以空档或负控签收。；原验收边界：先复核跨池归属与清旧，非空入选、排除和风险需同批原件。；WB-123 逐号核证 evidenceCount=2，bytes=304869，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-board-hold.json；V6_BO/public/nova/market.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
070. **POOL20** ｜ 原验收：20 洗盘观察 · 智能选股→22池目录→洗盘观察详情（七大聚合亦可达）
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原台账留证（待集成复核） · Muse冻结迁移 63 行 · 池已切换，只有涨停复盘返回可展示记录；22池实点 21 行；原验收边界：查洗盘观察历史输入、返回行与计数，盘中重算仍需自然窗口。；WB-123 逐号核证 evidenceCount=3，bytes=314369，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-wash185.json；docs/validation/fayo-1149-pool-expiry.json；V6_BO/public/nova/market.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
071. **EV04** ｜ 原验收：全策略选股清单独立重算，抽核遗漏及排除
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：2652股按归档口径独立复算六条件，逐股命中名单与三态合计相符。双宽各核282个排名区间并修正6处同值偏移。；原验收边界：先核档案字段与编辑入口，按原条件补齐时点或跨日样本后再评估，空库不计成功。；WB-123 逐号核证 evidenceCount=3，bytes=10375，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-turnover-roster.json；docs/validation/fayo-1149-decimal209.json；V6_BO/src/core/strategy-engine.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
072. **MD03** ｜ 原验收：逐源频率、成功率及连续故障
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原台账留证（待集成复核） · 本批不增签，保留原判据。；原验收边界：复用实收批次逐来源追踪，缺失的单位、授权、独立性或自然回退不得推断。；WB-123 逐号核证 evidenceCount=3，bytes=227032，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-transport-clocks.json；docs/validation/fayo-1149-history-circuit.json；V6_BO/src/core/market-request-governor.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
073. **MD06** ｜ 原验收：按滚动质量动态调整优先级并留痕
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：调序依据和样本已接入冻结检测中心，实测未满三批，待连续同样本接管与回退。；原验收边界：复用实收批次逐来源追踪，缺失的单位、授权、独立性或自然回退不得推断。；WB-123 逐号核证 evidenceCount=3，bytes=23904，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-focus-route.json；docs/validation/fayo-1149-focus-comparison.json；V6_BO/src/core/quote-source-window-quality.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
074. **MD08** ｜ 原验收：独立校验源确认价格，隔离同上游
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：600519 腾讯和新浪同刻同价，东财 302 已拒。上游独立性未认证，不放行策略。；原验收边界：复用实收批次逐来源追踪，缺失的单位、授权、独立性或自然回退不得推断。；WB-123 逐号核证 evidenceCount=4，bytes=14403，sha256VerifiedFiles=4，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-focus-comparison.json；docs/validation/fayo-1149-close-flow-conflict.json；docs/validation/workbuddy-md08-session-evidence-hardening-20261223.json；V6_BO/src/core/data-source-lineage.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
075. **MD10** ｜ 原验收：依照额度限频及退避，禁止重复撞源
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：共享预约拒发与到期恢复已核。真实两池回执在预约时间后收到，无法据接收时间倒推发起时间。待逐源许可与额度核实。；原验收边界：复用实收批次逐来源追踪，缺失的单位、授权、独立性或自然回退不得推断。；WB-123 逐号核证 evidenceCount=3，bytes=48830，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-start176.json；docs/validation/fayo-1149-shared-wait.json；V6_BO/src/core/market-request-governor.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
076. **MD13** ｜ 原验收：全市场每10分钟完成一轮采集及扫描，同轮名册逐股核验原报价10分钟覆盖、字段完整性与时效
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：下午 7 批发布各 5583 只满足基础时效，均缺原生涨速。另 2 批仅服务端快照，不代替发布。；原验收边界：复用实收批次逐来源追踪，缺失的单位、授权、独立性或自然回退不得推断。；WB-123 逐号核证 evidenceCount=3，bytes=105196，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-queue194.json；docs/validation/fayo-1149-turnover-roster.json；V6_BO/src/core/market-batch-evidence.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
077. **MD21** ｜ 原验收：股手单位及科创板原始成交量精度
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：统一股数已接入冻结图表和个股摘要，三股双端核对原始股数与整手差。待带证券标识和单位的科创板逐笔原量。；原验收边界：复用实收批次逐来源追踪，缺失的单位、授权、独立性或自然回退不得推断。；WB-123 逐号核证 evidenceCount=3，bytes=37676，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-volume-units.json；docs/validation/fayo-1149-history-volume.json；V6_BO/src/core/stock-measurements.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
078. **MD23** ｜ 原验收：流通盘时点与换手率独立复算
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：北交所 360 只独立复算，350 相符、10 差异保留。盘前双端与市场总览一致。沪市名册无流通股本，盘中分母变化待核。 12月23日午后7批深北22841条可复算，1408条微差无绝对阈值跨界，另40条跨界待核。；原验收边界：复用实收批次逐来源追踪，缺失的单位、授权、独立性或自然回退不得推断。；WB-123 逐号核证 evidenceCount=3，bytes=41401，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-bse-turnover.json；docs/validation/fayo-1149-turnover-rollover.json；V6_BO/src/core/stock-measurements.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
079. **SYS10** ｜ 原验收：中断断点续跑及状态一致性
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：隔离副本中两个 600884 研究任务各 120 根原档，第二个尝试提交前强停。新实例保留待办，仅恢复 1 笔，再读未重复。双宽核对完成 2。待真实任务触发及跨队列恢复。；原验收边界：保留已核600884中断续跑，转查其他队列中断一致性及真实任务触发。；WB-123 逐号核证 evidenceCount=3，bytes=34551，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-queue168.json；docs/validation/fayo-1149-detached-research.json；V6_BO/src/server/research-workspace-job.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
080. **SYS31** ｜ 原验收：长稳网络、数据库、缓存、队列及历史增长
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：复用两小时实测，补真实网络负载、队列、缓存和历史增长及异常恢复。无需生产或付费。；原验收边界：保留资源与队列实测，持续稳定性需连续跨窗口原始记录。；WB-123 逐号核证 evidenceCount=3，bytes=77065，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-external-review.json；docs/validation/fayo-1149-shared-circuit.json；V6_BO/src/core/market-request-governor.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
081. **51.a** ｜ 原验收：公平策略排名 · 全部策略同数据口径
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原完整实验双宽逐项展示 54 个策略。600884 新浪未复权 120 日均为后取，缺共同可判窗口、历史状态、同基准及可成交依据，禁止用自报条件排名。；原验收边界：核原注册表到评估器的冻结准入及遗漏，公平比较只取同日同股票同成本样本。；WB-123 逐号核证 evidenceCount=2，bytes=22571，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-public-comparisons.json；V6_BO/src/core/native-strategy-experiment.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
082. **51.b** ｜ 原验收：公平策略排名 · 全部策略同时间范围
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原完整实验双宽逐项展示 54 个策略。600884 新浪未复权 120 日均为后取，缺共同可判窗口、历史状态、同基准及可成交依据，禁止用自报条件排名。；原验收边界：核原注册表到评估器的冻结准入及遗漏，公平比较只取同日同股票同成本样本。；WB-123 逐号核证 evidenceCount=2，bytes=22571，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-public-comparisons.json；V6_BO/src/core/native-strategy-experiment.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
083. **51.c** ｜ 原验收：公平策略排名 · 全部策略同基准
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原完整实验双宽逐项展示 54 个策略。600884 新浪未复权 120 日均为后取，缺共同可判窗口、历史状态、同基准及可成交依据，禁止用自报条件排名。；原验收边界：核原注册表到评估器的冻结准入及遗漏，公平比较只取同日同股票同成本样本。；WB-123 逐号核证 evidenceCount=2，bytes=22571，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-public-comparisons.json；V6_BO/src/core/native-strategy-experiment.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
084. **51.d** ｜ 原验收：公平策略排名 · 全部策略同可成交条件
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原完整实验双宽逐项展示 54 个策略。600884 新浪未复权 120 日均为后取，缺共同可判窗口、历史状态、同基准及可成交依据，禁止用自报条件排名。；原验收边界：核原注册表到评估器的冻结准入及遗漏，公平比较只取同日同股票同成本样本。；WB-123 逐号核证 evidenceCount=2，bytes=22571，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-public-comparisons.json；V6_BO/src/core/native-strategy-experiment.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
085. **FN096** ｜ 原验收：complete · 完整历史研究 POST /api/research/complete-run
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原完整实验双宽逐项展示 54 个策略。600884 新浪未复权 120 日均为后取，缺共同可判窗口、历史状态、同基准及可成交依据，禁止用自报条件排名。；原验收边界：先核档案字段与编辑入口，按原条件补齐时点或跨日样本后再评估，空库不计成功。；原验收对象所指原接口/字段/行为：complete · 完整历史研究 POST /api/research/complete-run；WB-123 逐号核证 evidenceCount=2，bytes=2350761，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-public-comparisons.json；V6_BO/server.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
086. **20.a** ｜ 原验收：热点快速轮动 · 研究板块频繁切换、资金迁移、热点持续缩短和策略滞后
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：同花顺同窗封板题材逐组新增、退出、延续已接复盘。旧档未列前日独有。待连续多日同源成员、真实资金迁移及策略滞后研究。；原验收边界：先核同窗、归属和来源；完整对照依赖当期成分、权重和事件原件。；WB-123 逐号核证 evidenceCount=3，bytes=76304，sha256VerifiedFiles=3，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；docs/validation/fayo-1149-daily-themes.json；docs/validation/fayo-1149-theme-turnover.json；V6_BO/src/core/market-sector-stock-linkage.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用

### A继承46

087. **C37** ｜ 原验收：决策中心与每日选股复盘 · 按决策、批次和版本追踪入选、拒绝、待回验及实际到账结果，保留分母
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：首页及复盘五入口已接原档，双宽独立发布27版，切日清旧。五份中心档不可用，未计正式入选，待完整冻结与到期证据。 目录实点1440编辑40项、390查看39项及C37仅编辑限制。仅核入口，未推定数据或写链通过。；原验收边界：核空值、冻结、撤回、非空逐值和角色隔离，真实入选与后效仍须同批原件。；WB-123 逐号核证 evidenceCount=3，bytes=7643，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:f54b06fd；docs/validation/fayo-1149-catalog260.json；docs/validation/fayo-1149-upgrade260.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
088. **RT065** ｜ 原验收：/api/research/decision-pipeline 路由权限及异常边界 POST E
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：决策链匿名和观看锁定，原工作台错误输入、断线、重试与历史降级已核。待真实主源恢复后核对同批原候选与独立评分。；原验收边界：东财早前502，本次并发首屏传输失败，三入口已显示来源错误并清旧。恢复后须取得同一完整原始批次。；原验收对象所指原接口/字段/行为：/api/research/decision-pipeline 路由权限及异常边界 POST E；WB-123 逐号核证 evidenceCount=3，bytes=2259，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:59425412；commit:55faece9；docs/validation/fayo-1149-provider215.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
089. **STR08** ｜ 原验收：未来数据泄漏 · 只用当时可得的行情、财报、公告及版本。
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原代码完整待集成 新闻末批写入期间跨进程拒读拒写，雷达694条摘要未变。双宽000560遇422清旧，原截点恢复。；原验收边界：可直接核原冻结输入、费用或评估逻辑。全量结论仍依赖当时可知的独立原件。；WB-123 逐号核证 evidenceCount=3，bytes=4721，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:b3587828；docs/validation/fayo-1149-mix208.json；V6_BO/scripts/verify-1149-archive-mix.cjs
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
090. **FN038** ｜ 原验收：paper.repairPositions · 修复持仓账实 POST /api/paper
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：已接原模拟盘，非空故障注入及重启核对完成，待集成实际异常历史副本复核，不以构造流水计完成 双宽观看无维护控件或私账请求，双盘两个动作共8次拒权，版本与指纹未变。；原验收边界：非空隔离故障、重启、双盘维护拒权及副本保护已核。需真实异常模拟账原流水核对，不能用人工故障替代。；原验收对象所指原接口/字段/行为：paper.repairPositions · 修复持仓账实 POST /api/paper；WB-123 逐号核证 evidenceCount=3，bytes=17439，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:275f75a4；docs/validation/fayo-1149-paper-day.json；docs/validation/fayo-1149-maintenance-guard.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
091. **FN039** ｜ 原验收：paper.archivePhantomTrades · 归档虚假交易 POST /api/paper
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：已接原模拟盘，非空故障注入及重启核对完成，待集成实际异常历史副本复核，不以构造流水计完成 双宽观看无维护控件或私账请求，双盘两个动作共8次拒权，版本与指纹未变。；原验收边界：非空隔离故障、重启、双盘维护拒权及副本保护已核。需真实异常模拟账原流水核对，不能用人工故障替代。；原验收对象所指原接口/字段/行为：paper.archivePhantomTrades · 归档虚假交易 POST /api/paper；WB-123 逐号核证 evidenceCount=3，bytes=17439，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:275f75a4；docs/validation/fayo-1149-paper-day.json；docs/validation/fayo-1149-maintenance-guard.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
092. **15.a** ｜ 原验收：盘中突然跳水 · 研究指数、板块、个股快速下跌
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原台账留证（待集成复核） · 未逐条件验收 · 603960 两日共 288 根原生分钟记录。补同期同周期指数、板块和成员时效。五分钟记录不拆成一分钟。；原验收边界：双宽阈值复算已核。补跨层同步原生行情与实际检测、排队回执。；WB-123 逐号核证 evidenceCount=3，bytes=18179，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:d1daa440；docs/validation/fayo-1149-threshold220.json；V6_BO/public/nova/takeover-03.mjs
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
093. **18.a** ｜ 原验收：天地板与地天板 · 研究极端日内反转、信号状态快速变化
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：12月23日215份公开原件9股，4股7次同信号相邻确认至失效，双宽已核各股最近一组间隔。；原验收边界：已核手工双向触限与4股7组原信号变化，缺同笔双向触限时序及价格对应。；WB-123 逐号核证 evidenceCount=3，bytes=18044，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:f32f938c；docs/validation/fayo-1149-transition221.json；V6_BO/src/core/daily-market-path-review.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
094. **EV11** ｜ 原验收：异动3006候选的批次与汇总时效核对
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原代码完整待集成 异动轨迹同日名单变化、报价到期和原件保留已隔离核对，未作盘中验收。；原验收边界：核原始时钟、行情和复盘截点，原分母或同轮证据不全时保留未知。；WB-123 逐号核证 evidenceCount=3，bytes=757，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:0b6d4486；commit:a42772ed；docs/validation/fayo-1149-move257.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
095. **STR01** ｜ 原验收：命中准确性 · 按原条件独立复算命中及排除，核对误判漏判。
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原台账留证（待集成复核） · 12/18 行业批次。000586 原 14 条收盘复算可判 8 条独算一致，未判 6 条，无历史命中推断。腾讯前复权 ind53log，独立Decimal复核次根收盘涨幅≥5%标签，156对中分歧0。尚未覆盖全部规则筛选。；原验收边界：可直接核原冻结输入、费用或评估逻辑。全量结论仍依赖当时可知的独立原件。；WB-123 逐号核证 evidenceCount=3，bytes=8277，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:5cf7209a；docs/validation/fayo-1149-decimal209.json；V6_BO/scripts/verify-1149-scan-decimal.py
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
096. **REPORT04** ｜ 原验收：全部应展示指标与证据核对
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：7df006ce，600884 同一历史批次40卡实测。读取59/68、严格符合230/297。C18原月报5字段，非盘中资金证明。；原验收边界：按同一候选提交对照原件、调用入口及未覆盖路径，逐项列出失败和跳过，不套用累计通过数。；WB-123 逐号核证 evidenceCount=3，bytes=0，sha256VerifiedFiles=0，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:8728b420；commit:370da1e9；commit:5efcf515
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
097. **REPORT14** ｜ 原验收：受测版本、提交记录和测试证据
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：逐提交重建并比对全部包内文件，已拒绝错版、等总数换项、改签收依据、重复与缺件。待最终候选全回归、CI 和产品证据统一归档。 55faece9 相邻升级双角色原样本13命中25评分，CI 14通过、11跳过，未代替全量回归。 df83537e 14项通过，10项L4和1项合并历史跳过，保留安装包和一键包原件索引。 e52be678 的25项远端检查14成功、11按条件跳过。此前13项逐提交冒烟因安装限流失败，重试成功。；原验收边界：按同一候选提交对照原件、调用入口及未覆盖路径，逐项列出失败和跳过，不套用累计通过数。；WB-123 逐号核证 evidenceCount=3，bytes=4617，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:009b0d91；commit:84f6017d；docs/validation/fayo-1149-upgrade215.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
098. **STATE03** ｜ 原验收：过期 · 全链路异常传播与恢复验证
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：四卡原始批次遇旧版、同时异版、未来时点、503撤回并恢复。待其他业务链实证。 双宽隔离核板块日期，旧日、缺日及模拟行不回填，同日涨跌幅与资金缺项分开处理。 首页异动逐行跨15秒、断网、失败轮与恢复已隔离核对，未作盘中验收。 异动轨迹同日名单变化、报价到期和原件保留已隔离核对，未作盘中验收。；原验收边界：在隔离副本沿原业务标识覆盖缺失、版本、权限及恢复，复用原卡已核步骤。；WB-123 逐号核证 evidenceCount=3，bytes=0，sha256VerifiedFiles=0，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:b8c2aefa；commit:3a4e93e8；commit:c4ccd7f8
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
099. **STATE04** ｜ 原验收：冲突 · 全链路异常传播与恢复验证
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：四卡原始批次遇旧版、同时异版、未来时点、503撤回并恢复。待其他业务链实证。 17股694条雷达历史原件，两进程并写，新增与复用各694，逐条一致。 双宽隔离核板块日期，旧日、缺日及模拟行不回填，同日涨跌幅与资金缺项分开处理。；原验收边界：在隔离副本沿原业务标识覆盖缺失、版本、权限及恢复，复用原卡已核步骤。；WB-123 逐号核证 evidenceCount=3，bytes=8277，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:5cf7209a；docs/validation/fayo-1149-decimal209.json；V6_BO/scripts/verify-1149-scan-decimal.py
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
100. **STATE05** ｜ 原验收：断网 · 全链路异常传播与恢复验证
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：Muse 双宽真实收盘选股→分析及日线，断网、503 清旧，重新读取同一报价，撤去请求凭证清除选择。待其余业务链集成复核，不签全系统。 量化池历史回放双宽断网禁重算，重连状态200，自动0次、手动各1次。未替代自然盘中验证。 C07/C11两宽临时设备流水更新后切回全部、断网清旧、恢复逐行核对，外发0。未验证真实送达。 C07/C25 双宽隔离设置写前中断、丢回执、回读失败重载，版本与双卡核对，409保留并发值。 设备页两宽断开待批或设备读取后标明未确认，恢复回读核对批准、撤销及拒绝。 首页异动逐行跨15秒、断网、失败轮与恢复已隔离核对，未作盘中验收。；原验收边界：在隔离副本沿原业务标识覆盖缺失、版本、权限及恢复，复用原卡已核步骤。；WB-123 逐号核证 evidenceCount=3，bytes=77423，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:43345ace；docs/validation/fayo-1149-offline202.json；V6_BO/public/nova/app.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
101. **STATE06** ｜ 原验收：接口异常 · 全链路异常传播与恢复验证
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：Muse 双宽真实收盘选股→分析及日线，断网、503 清旧，重新读取同一报价，撤去请求凭证清除选择。待其余业务链集成复核，不签全系统。 本地禁外连实例双宽各测写入回执丢失和读回中断，清除敏感草稿，单次写入，重启保留。未验证真实送达。 新闻末批写入期间跨进程拒读拒写，雷达694条摘要未变。双宽000560遇422清旧，原截点恢复。 C15临时设备取消无写，审批列表中断后恢复，390批准和单台撤销后会话失效，1440拒绝。 C07/C25 双宽隔离设置写前中断、丢回执、回读失败重载，版本与双卡核对，409保留并发值。 首页异动逐行跨15秒、断网、失败轮与恢复已隔离核对，未作盘中验收。；原验收边界：在隔离副本沿原业务标识覆盖缺失、版本、权限及恢复，复用原卡已核步骤。；WB-123 逐号核证 evidenceCount=3，bytes=33400，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:c65d61e2；commit:5efcf515；docs/validation/fayo-1149-matrix207.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
102. **STATE07** ｜ 原验收：权限受限 · 全链路异常传播与恢复验证
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：Muse 双宽真实收盘选股→分析及日线，断网、503 清旧，重新读取同一报价，撤去请求凭证清除选择。待其余业务链集成复核，不签全系统。 双入口跨页只读转编辑、清凭证回安全入口、恢复只读，页面写入0。复用降权清持仓、迟到历史和研究回包隔离证据。 双宽隔离自选写入各一次，模拟同会话不同视图及撤权，原页手动重新读取、刷新与雷达读回一致。 双宽观看无维护控件或私账请求，双盘两个动作共8次拒权，版本与指纹未变。 C14两宽隔离服务实测只读口令变更、编辑口令保留与只读身份禁用。未验证真实验证码送达。 C15临时设备取消无写，审批列表中断后恢复，390批准和单台撤销后会话失效，1440拒绝。 C15修复只读误发编辑请求，两宽临时授权码签发、兑换、会话角色一致，重复兑换拒绝。；原验收边界：在隔离副本沿原业务标识覆盖缺失、版本、权限及恢复，复用原卡已核步骤。；WB-123 逐号核证 evidenceCount=3，bytes=0，sha256VerifiedFiles=0，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:cbcff8da；commit:c0f7dd63；commit:2dbaa0c9
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
103. **STATE08** ｜ 原验收：恢复 · 全链路异常传播与恢复验证
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：Muse 双宽真实收盘选股→分析及日线，断网、503 清旧，重新读取同一报价，撤去请求凭证清除选择。待其余业务链集成复核，不签全系统。 量化池历史回放双宽断网禁重算，重连状态200，自动0次、手动各1次。未替代自然盘中验证。 双入口跨页只读转编辑、清凭证回安全入口、恢复只读，页面写入0。复用降权清持仓、迟到历史和研究回包隔离证据。 本地禁外连实例双宽各测写入回执丢失和读回中断，清除敏感草稿，单次写入，重启保留。未验证真实送达。 双宽隔离自选写入各一次，模拟同会话不同视图及撤权，原页手动重新读取、刷新与雷达读回一致。 新闻末批写入期间跨进程拒读拒写，雷达694条摘要未变。双宽000560遇422清旧，原截点恢复。 C15临时设备取消无写，审批列表中断后恢复，390批准和单台撤销后会话失效，1440拒绝。 C07/C11两宽临时设备流水更新后切回全部、断网清旧、恢复逐行核对，外发0。未验证真实送达。 C07/C25 双宽隔离设置写前中断、丢回执、回读失败重载，版本与双卡核对，409保留并发值。 600276 双宽日周月年及四档分钟周期刻度、量价、月线重试和分钟恢复已核。并发查询一次超时原因待核。 六条件归档12月21和22日共370只，分37页核对，跨进程首次写入互斥，跨日及重启旧游标拒绝。 设备页两宽断开待批或设备读取后标明未确认，恢复回读核对批准、撤销及拒绝。 首页异动逐行跨15秒、断网、失败轮与恢复已隔离核对，未作盘中验收。 异动轨迹同日名单变化、报价到期和原件保留已隔离核对，未作盘中验收。 同日机会池撤回及恢复已隔离验证编辑10池、查看7池，未作真实入选或信号验收。；原验收边界：在隔离副本沿原业务标识覆盖缺失、版本、权限及恢复，复用原卡已核步骤。；WB-123 逐号核证 evidenceCount=3，bytes=3333，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:c65d61e2；commit:43345ace；docs/validation/fayo-1149-offline202.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
104. **SYS50** ｜ 原验收：逐模块核对历史、原实现、调用路径和测试，判别复用、接线、缺陷、重复及确缺
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：#1148 保留141路径，22模块138导出和156个显式路由判断静态可追踪。未推断业务等价。；原验收边界：按同一候选提交对照原件、调用入口及未覆盖路径，逐项列出失败和跳过，不套用累计通过数。；WB-123 逐号核证 evidenceCount=3，bytes=62329，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:090cef53；docs/validation/fayo-1149-retention223.json；docs/validation/fayo-168-20261217/reuse.csv
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
105. **C03** ｜ 原验收：机会池（七池） · 七池分别核日期、状态、分母、分页与去重。锁页、未发布、快照和零命中可区分
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：七池双宽点击，66条同批分页去重，观看不发三条私池请求。部分覆盖，缺同批短线候选及完整零命中。 同日机会池撤回及恢复已隔离验证编辑10池、查看7池，未作真实入选或信号验收。；原验收边界：核空值、冻结、撤回、非空逐值和角色隔离，真实入选与后效仍须同批原件。；WB-123 逐号核证 evidenceCount=3，bytes=0，sha256VerifiedFiles=0，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:185eb918；commit:7b18cebf；commit:6cee552b
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
106. **FD251** ｜ 原验收：C03 POST /api/wash-trend items[]
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：洗盘读取与重算已接同批板块校验、候选行及未判定数量。12/21 全批 5574 只回放，量价初选 574 只，按原值剔除市值不足 75 只，499 只缺板块归属。待同日热度和真实入选行、数量逐值集成。；原验收边界：查洗盘观察历史输入、返回行与计数，盘中重算仍需自然窗口。；原验收对象所指原接口/字段/行为：C03 POST /api/wash-trend items[]；WB-123 逐号核证 evidenceCount=3，bytes=11492，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:12436906；docs/validation/fayo-1149-wash185.json；docs/validation/fayo-1149-cap-boundaries.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
107. **FD252** ｜ 原验收：C03 POST /api/wash-trend count
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：洗盘读取与重算已接同批板块校验、候选行及未判定数量。12/21 全批 5574 只回放，量价初选 574 只，按原值剔除市值不足 75 只，499 只缺板块归属。待同日热度和真实入选行、数量逐值集成。；原验收边界：查洗盘观察历史输入、返回行与计数，盘中重算仍需自然窗口。；原验收对象所指原接口/字段/行为：C03 POST /api/wash-trend count；WB-123 逐号核证 evidenceCount=3，bytes=11492，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:12436906；docs/validation/fayo-1149-wash185.json；docs/validation/fayo-1149-cap-boundaries.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
108. **MD30** ｜ 原验收：排名及基础初筛缓存从原报价起10分钟且同交易段。即时信号定向复取，发布前重核15秒及时段
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：沿用排名过期与跨段拒绝实证。自然盘中双宽 17 轮提名共1360股次定向复取，时点前进但缺原生涨速，全部待核。待即时信号准入正例。；原验收边界：复用实收批次逐来源追踪，缺失的单位、授权、独立性或自然回退不得推断。；WB-123 逐号核证 evidenceCount=3，bytes=78759，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:741c98f0；docs/validation/fayo-1149-rank210.json；docs/validation/fayo-1149-matrix211.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
109. **SYS42** ｜ 原验收：统一命中库跨日全策略游标与跨快照拒绝
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原代码完整待集成 六条件归档12月21和22日共370只，分37页核对，跨进程首次写入互斥，跨日及重启旧游标拒绝。；原验收边界：先核原档时钟、版本和跨日归属，缺失的真实版本切换继续采集。；WB-123 逐号核证 evidenceCount=3，bytes=12402，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:d1911b96；commit:0d9f124f；docs/validation/fayo-1149-match249.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
110. **C07** ｜ 原验收：自动推送偏好与实发 · 按通道和规则展示实际范围，配置版本冲突须重读，未经确认不得外发
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：双端取消不写，60/0/5 分钟冷却只变更原字段，C07/C25 与服务端逐版一致。实际外发未授权，未签收。 C07/C11两宽临时设备流水更新后切回全部、断网清旧、恢复逐行核对，外发0。未验证真实送达。 C07/C25 双宽隔离设置写前中断、丢回执、回读失败重载，版本与双卡核对，409保留并发值。；原验收边界：逐操作核对权限、版本与失败恢复，外发和实收须另获授权。；WB-123 逐号核证 evidenceCount=3，bytes=0，sha256VerifiedFiles=0，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:d91e21a9；commit:490ef649；commit:6c4f400e
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
111. **C11** ｜ 原验收：推送记录与回执 · 以 log 和单条真实回执为准。受理、拒绝、超时、未知与终端确认分列
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：冻结页双宽已接服务端先核受理再分页。隔离样本区分拒绝、失败、超时与受理。无真实单条计划通知或设备实收凭据，未签。 C07/C11两宽临时设备流水更新后切回全部、断网清旧、恢复逐行核对，外发0。未验证真实送达。；原验收边界：逐操作核对权限、版本与失败恢复，外发和实收须另获授权。；WB-123 逐号核证 evidenceCount=3，bytes=1985，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:490ef649；commit:6c4f400e；docs/validation/fayo-1149-logs239.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
112. **C25** ｜ 原验收：通知路由与通道 · 公共与私密通道独立。编辑需版本和验证，失败与超时不得自动重发或换通道
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：冻结双端进入原双通道设置并重读版本，取消、503 清旧及观看 403 已验。写入回执仅隔离传输对照，待获授权的真实通道验证。 本地禁外连实例双宽各测写入回执丢失和读回中断，清除敏感草稿，单次写入，重启保留。未验证真实送达。 C07/C25 双宽隔离设置写前中断、丢回执、回读失败重载，版本与双卡核对，409保留并发值。；原验收边界：逐操作核对权限、版本与失败恢复，外发和实收须另获授权。；WB-123 逐号核证 evidenceCount=3，bytes=1391，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:d91e21a9；commit:7df006ce；docs/validation/fayo-1149-channel217.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
113. **C26** ｜ 原验收：数据采集与研究证据 · 股票代码与 provider 同时提供。区分已有档案读取和主动采集、导入，核实影响
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原卡采集和只读回读已核，切换来源空档、混源拒绝、查看身份隔离通过。复用 FN078 及 FN117 导入预览证据，已按授权免手机实机，双宽核对 600884 新浪原档及记忆错股恢复。板块关联和决策链尚缺真实成功回包，保留待集成。 两宽40编号比对、17个研究和高级卡片目录落点与C26菜单实点已核，未替代字段或采集验收。；原验收边界：核只读档案和主动采集隔离，标明供应商权限与采集影响。；WB-123 逐号核证 evidenceCount=3，bytes=8726，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:523c731f；docs/validation/fayo-1149-links259.json；docs/validation/fayo-1149-upgrade259.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
114. **RT071** ｜ 原验收：/api/research/eastmoney-breadth 路由权限及异常边界 POST E
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：固定范围并发读合并、撤权隔离、断网清旧与重试已核。真实源未取得，待集成复验有效原始分页。；原验收边界：东财早前502，本次并发首屏传输失败，三入口已显示来源错误并清旧。恢复后须取得同一完整原始批次。；原验收对象所指原接口/字段/行为：/api/research/eastmoney-breadth 路由权限及异常边界 POST E；WB-123 逐号核证 evidenceCount=3，bytes=2259，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:59425412；commit:55faece9；docs/validation/fayo-1149-provider215.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
115. **MD18** ｜ 原验收：全市场历史日线补齐及交易日连续性
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：601988半档核验后，当晚原件复算2653，次日增量库独立复算2659。两批均保留原取证时点。；原验收边界：按 history242 缺口补327只合格历史或停牌依据。301661上市不足21根，保留缺口，不重复补采。；WB-123 逐号核证 evidenceCount=3，bytes=0，sha256VerifiedFiles=0，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:8728b420；commit:f2e3b7ea；commit:742b7358
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
116. **SYS16** ｜ 原验收：数据库结构、索引与慢查询剖析
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：原代码完整待集成 另核486条新闻和17股694条雷达，按时间截点保留483条，五类查询完整回包摘要一致。未证长期并发。 新闻末批写入期间跨进程拒读拒写，雷达694条摘要未变。双宽000560遇422清旧，原截点恢复。 17股694条雷达历史原件，两进程并写，新增与复用各694，逐条一致。 六条件归档12月21和22日共370只，分37页核对，跨进程首次写入互斥，跨日及重启旧游标拒绝。；原验收边界：保留资源与队列实测，持续稳定性需连续跨窗口原始记录。；WB-123 逐号核证 evidenceCount=3，bytes=0，sha256VerifiedFiles=0，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:d1911b96；commit:0d9f124f；commit:b3587828
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
117. **SYS49** ｜ 原验收：完整回归隔离重跑与超时归因
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：59425412 CI 14通过、11条件跳过。保留92040233并发取代取消及PR头变化失败，不代表精确候选完整回归。 6cee552b 覆盖检查159493902061触发GitHub安装限流，未计通过。 8ad99488 检查14通过，10项L4验收及1项合并历史跳过，非全量回归。 55faece9 相邻升级双角色原样本13命中25评分，CI 14通过、11跳过，未代替全量回归。 df83537e 14项通过，10项L4和1项合并历史跳过，保留安装包和一键包原件索引。 e52be678 的25项远端检查14成功、11按条件跳过。此前13项逐提交冒烟因安装限流失败，重试成功。 两个隔离进程双宽12次搜索600276均取得行情分析与K线，原超时未归因。；原验收边界：按同一候选提交对照原件、调用入口及未覆盖路径，逐项列出失败和跳过，不套用累计通过数。；WB-123 逐号核证 evidenceCount=3，bytes=8726，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:271010b7；docs/validation/fayo-1149-upgrade215.json；docs/validation/fayo-1149-ci215.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
118. **UI03** ｜ 原验收：保持Muse结构、交互、图表与自适应，逐页比对
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：空目录编辑1440、观看390各12页实点，默认live，指定演示标记未出现，隐藏菜单焦点数均为0。未代替逐卡字段核对。 600276 双宽日周月年及四档分钟周期刻度、量价、月线重试和分钟恢复已核。并发查询一次超时原因待核。 两个隔离进程双宽12次搜索600276均取得行情分析与K线，原超时未归因。 两宽各12页无整页横溢，移动抽屉七次返回。C38修复桌面隐藏，切宽保留同一读取区及部分缺项提示。 两宽40编号比对、17个研究和高级卡片目录落点与C26菜单实点已核，未替代字段或采集验收。 目录实点1440编辑40项、390查看39项及C37仅编辑限制。仅核入口，未推定数据或写链通过。；原验收边界：在隔离副本沿原业务标识覆盖缺失、版本、权限及恢复，复用原卡已核步骤。；WB-123 逐号核证 evidenceCount=3，bytes=0，sha256VerifiedFiles=0，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:4baad166；commit:f54b06fd；commit:162d864b
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
119. **UI04** ｜ 原验收：逐模块退出演示数据，缺项不回填
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：空目录编辑1440、观看390各12页实点，默认live，指定演示标记未出现，隐藏菜单焦点数均为0。未代替逐卡字段核对。 C14两宽隔离服务实测只读口令变更、编辑口令保留与只读身份禁用。未验证真实验证码送达。 C15修复只读误发编辑请求，两宽临时授权码签发、兑换、会话角色一致，重复兑换拒绝。 设备页两宽断开待批或设备读取后标明未确认，恢复回读核对批准、撤销及拒绝。 两宽各12页无整页横溢，移动抽屉七次返回。C38修复桌面隐藏，切宽保留同一读取区及部分缺项提示。 双宽隔离核板块日期，旧日、缺日及模拟行不回填，同日涨跌幅与资金缺项分开处理。；原验收边界：在隔离副本沿原业务标识覆盖缺失、版本、权限及恢复，复用原卡已核步骤。；WB-123 逐号核证 evidenceCount=3，bytes=0，sha256VerifiedFiles=0，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:40615af2；commit:c4ccd7f8；commit:162d864b
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
120. **UI13** ｜ 原验收：剩余编辑写链逐项迁移及幂等核验
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：量化池历史回放双宽断网禁重算，重连状态200，自动0次、手动各1次。未替代自然盘中验证。 双宽隔离自选写入各一次，模拟同会话不同视图及撤权，原页手动重新读取、刷新与雷达读回一致。 双宽观看无维护控件或私账请求，双盘两个动作共8次拒权，版本与指纹未变。 C14两宽隔离服务实测只读口令变更、编辑口令保留与只读身份禁用。未验证真实验证码送达。 C15临时设备取消无写，审批列表中断后恢复，390批准和单台撤销后会话失效，1440拒绝。 C15修复只读误发编辑请求，两宽临时授权码签发、兑换、会话角色一致，重复兑换拒绝。 设备页两宽断开待批或设备读取后标明未确认，恢复回读核对批准、撤销及拒绝。 模拟盘本金调整、重置、改本金并清空已核对连续版本、双账隔离、旧请求拒绝及390丢失回执回读。其余写入按原清单继续。；原验收边界：在隔离副本沿原业务标识覆盖缺失、版本、权限及恢复，复用原卡已核步骤。；WB-123 逐号核证 evidenceCount=3，bytes=0，sha256VerifiedFiles=0，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:680523ff；commit:50fb3910；commit:6cee552b
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
121. **REVIEW12** ｜ 原验收：12 明日观察计划 · 复盘绩效→13项目录→明日观察计划
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：307 原号；原验收边界：缺同日正式冻结与后效原档。在两张原卡按日期、批次及期限核对，观察不替代正式计划。；WB-123 逐号核证 evidenceCount=3，bytes=60939，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:2003e62c；docs/validation/fayo-1149-review-core.json；V6_BO/src/core/daily-pick-review.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用；注意：本号附录A「已有成果」文字简略，裁定须以原验收对象与所列原件/源码入口逐值核对，不以文件存在、哈希或他项结果套用
122. **11.a** ｜ 原验收：全市场大面积下跌 · 研究普跌、恐慌抛售、风险扩散、策略集体退化
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：12月22日下跌4404/5574，扩大历史复算下跌1930/2652。两宽原页面与六条件分母一致。；原验收边界：下跌样本已核，补同日策略及风险暴露对照，不根据跌幅推断恐慌成交。；WB-123 逐号核证 evidenceCount=3，bytes=8886，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:4b235242；docs/validation/fayo-1149-decline-entry.json；docs/validation/fayo-1149-receipt-distribution.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
123. **11.b** ｜ 原验收：全市场大面积下跌 · 分析不同策略风险暴露、错误入选比例、风险过滤价值
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：历史双宽各7页330只命中代码与涨跌逐一核对。六条件逐项区分无样本、真零与未判定。；原验收边界：下跌样本已核，补同日策略及风险暴露对照，不根据跌幅推断恐慌成交。；WB-123 逐号核证 evidenceCount=3，bytes=5916，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:4b235242；docs/validation/fayo-1149-close-declines.json；docs/validation/fayo-1149-decline219.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
124. **12.a** ｜ 原验收：千股跌停及流动性枯竭 · 研究大量跌停、连续跌停、成交不足、无法合理退出
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：307 原号 人工压力核对千笔触限拦截、参与量、滑点、剩余现金与续跑不重复。无真实排队依据。；原验收边界：人工压力与续跑隔离已核。待同期真实封板、解锁、可成交量和委托顺序原件，核对当时信号与可买卖约束。；WB-123 逐号核证 evidenceCount=3，bytes=0，sha256VerifiedFiles=0，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:df83537e；commit:7979c9cf；commit:121186d2
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
125. **13.a** ｜ 原验收：千股涨停及极端普涨 · 研究普涨、大量同时命中、涨停排队和买不进
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：307 原号 人工压力核对千笔触限拦截、参与量、滑点、剩余现金与续跑不重复。无真实排队依据。；原验收边界：人工压力与续跑隔离已核。待同期真实封板、解锁、可成交量和委托顺序原件，核对当时信号与可买卖约束。；WB-123 逐号核证 evidenceCount=3，bytes=0，sha256VerifiedFiles=0，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:df83537e；commit:7979c9cf；commit:121186d2
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
126. **16.a** ｜ 原验收：高开低走与竞价失效 · 研究强竞价后开盘快速转弱
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：研究谓词边界已修复，114个截点双谓词独立分数复核一致。307 原号；原验收边界：浮点边界已独立复算。保留旧39差异记录，按原号补真实竞价、资金、分钟或独立后效。；WB-123 逐号核证 evidenceCount=3，bytes=4158，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:c49af2f8；docs/validation/fayo-1149-wick198.json；V6_BO/scripts/verify-1149-wick-boundaries.py
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
127. **16.b** ｜ 原验收：高开低走与竞价失效 · 分析竞价信号有效窗口和失败特征
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：研究谓词边界已修复，114个截点双谓词独立分数复核一致。307 原号；原验收边界：浮点边界已独立复算。保留旧39差异记录，按原号补真实竞价、资金、分钟或独立后效。；WB-123 逐号核证 evidenceCount=3，bytes=4158，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:c49af2f8；docs/validation/fayo-1149-wick198.json；V6_BO/scripts/verify-1149-wick-boundaries.py
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
128. **22.b** ｜ 原验收：缩量反弹与放量暴跌 · 区分弱反弹、趋势修复、风险释放和真实反转
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：研究谓词边界已修复，114个截点双谓词独立分数复核一致。307 原号；原验收边界：浮点边界已独立复算。保留旧39差异记录，按原号补真实竞价、资金、分钟或独立后效。；WB-123 逐号核证 evidenceCount=3，bytes=4158，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:c49af2f8；docs/validation/fayo-1149-wick198.json；V6_BO/scripts/verify-1149-wick-boundaries.py
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
129. **17.a** ｜ 原验收：冲高回落与突破失败 · 研究放量冲高回落、假突破、诱多、价格资金背离
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：研究谓词边界已修复，114个截点双谓词独立分数复核一致。307 原号；原验收边界：浮点边界已独立复算。保留旧39差异记录，按原号补真实竞价、资金、分钟或独立后效。；WB-123 逐号核证 evidenceCount=3，bytes=4158，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:c49af2f8；docs/validation/fayo-1149-wick198.json；V6_BO/scripts/verify-1149-wick-boundaries.py
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
130. **80.i** ｜ 原验收：全系统最终实验评价 · 形成四类样本研究
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：同批复核时间与归档转交已修。12月22日5批中央覆盖不全，23日15批中央均无选中及对照行，独立策略不能替代。；原验收边界：同批研究证据转交已修。按预先声明的成功、漏选阈值及期限核对完整中央冻结和同期限真实后效，禁止回填事后名单。；WB-123 逐号核证 evidenceCount=3，bytes=4266，sha256VerifiedFiles=1，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:8c03bdfc；commit:d61fbd1c；docs/validation/fayo-1149-case252.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
131. **REPORT11** ｜ 原验收：原有功能保留与迁移
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：#1148 保留141路径，22模块138导出和156个显式路由判断静态可追踪。未推断业务等价。；原验收边界：按同一候选提交对照原件、调用入口及未覆盖路径，逐项列出失败和跳过，不套用累计通过数。；WB-123 逐号核证 evidenceCount=3，bytes=218458，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:090cef53；docs/validation/fayo-1149-retention223.json；V6_BO/public/nova/muse-live.js
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
132. **STATE02** ｜ 原验收：缺失 · 全链路异常传播与恢复验证
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原已有成果/原测试/原字段行为/实际消费：307 原号 设备页两宽断开待批或设备读取后标明未确认，恢复回读核对批准、撤销及拒绝。 双宽隔离核板块日期，旧日、缺日及模拟行不回填，同日涨跌幅与资金缺项分开处理。 同日机会池撤回及恢复已隔离验证编辑10池、查看7池，未作真实入选或信号验收。；原验收边界：在隔离副本沿原业务标识覆盖缺失、版本、权限及恢复，复用原卡已核步骤。；WB-123 逐号核证 evidenceCount=3，bytes=5627，sha256VerifiedFiles=2，wb123EvidenceVerified=True
    - 原证据路径：docs/validation/fayo-wb123-per-item-acceptance-20261225.json；commit:60545e7b；docs/validation/fayo-1149-device251.json；docs/validation/fayo-1149-upgrade251.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用

### C缺口已处置42

133. **09.a** ｜ 原验收：近期A股真实行情专项 · 纳入2026年12月以来已发生且有合法完整数据支持的阶段
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[data-condition-relieved-partially]：合法免费真实日线归档（10 标的 × 90 根）与 400 根 × 6 标的历史输入已取得（批次1-恢复原档）；原范围处置事实[data-acquired-and-executed]：24 只合法免费真实日线 × 389 共同交易日已取得并落盘，4 个既有 CLI 真实执行（批次2-真实数据）；解除办法/仍保留原条件：沿原500只研究核对样本取得时点、分母及失败组，扩大覆盖须有原日序列。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
134. **09.o** ｜ 原验收：近期A股真实行情专项 · 研究正确拒绝的股票
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[data-acquired-and-executed]：正确拒绝样本的日线口径已可核；scan 24/24 在质量门真实拒绝（批次2-真实数据）；解除办法/仍保留原条件：沿原500只研究核对样本取得时点、分母及失败组，扩大覆盖须有原日序列。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
135. **09.p** ｜ 原验收：近期A股真实行情专项 · 研究明显退化策略
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[data-acquired-and-executed]：walk-forward-v2 与 holdout 真实执行，status=descriptive-only、零成交（批次2-真实数据）；解除办法/仍保留原条件：沿原500只研究核对样本取得时点、分母及失败组，扩大覆盖须有原日序列。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
136. **09.r** ｜ 原验收：近期A股真实行情专项 · 研究行情异常导致漏选
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[data-acquired-and-executed]：真实共同交易日对齐（389 日，2 只标的起始日不同如实保留）（批次2-真实数据）；解除办法/仍保留原条件：沿原500只研究核对样本取得时点、分母及失败组，扩大覆盖须有原日序列。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
137. **21.a** ｜ 原验收：大小盘严重分化 · 研究权重、小盘、成长、价值分化
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-execution-descriptive]：24 只跨主板/中小/创业/科创的真实日线已取得（批次2-真实数据）；解除办法/仍保留原条件：先核同窗、归属和来源；完整对照依赖当期成分、权重和事件原件。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
138. **21.b** ｜ 原验收：大小盘严重分化 · 评价各策略适配范围
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-execution-descriptive]：walk-forward-v2 真实执行、零成交、无自动晋级（批次2-真实数据）；解除办法/仍保留原条件：先核同窗、归属和来源；完整对照依赖当期成分、权重和事件原件。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
139. **25.a** ｜ 原验收：市场状态分类 · 研究牛、熊、震荡、弱修复、强加速、退潮、流动收缩及其他适用状态
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-execution-descriptive]：389 日真实共同交易日序列已取得（批次2-真实数据）；解除办法/仍保留原条件：先核同窗、归属和来源；完整对照依赖当期成分、权重和事件原件。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
140. **27.a** ｜ 原验收：全策略市场适配矩阵 · 全部现有策略按环境建立历史表现矩阵
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-execution-descriptive]：既有回测引擎真实执行并保留 statistics/metrics（批次2-真实数据）；解除办法/仍保留原条件：核原注册表到评估器的冻结准入及遗漏，公平比较只取同日同股票同成本样本。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
141. **28.a** ｜ 原验收：策略生存能力 · 研究极端下仍有统计优势和明显退化的策略
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-execution-descriptive]：零成交、returnPct=0 如实记录，不宣称统计优势（批次2-真实数据）；解除办法/仍保留原条件：核原注册表到评估器的冻结准入及遗漏，公平比较只取同日同股票同成本样本。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
142. **31.a** ｜ 原验收：全策略独立实验 · 全部现有正式策略独立历史验证
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-execution-descriptive]：holdout 样本内外分段真实执行（批次2-真实数据）；解除办法/仍保留原条件：核原注册表到评估器的冻结准入及遗漏，公平比较只取同日同股票同成本样本。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
143. **31.b** ｜ 原验收：全策略独立实验 · 全部现有研究策略独立历史验证
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-execution-descriptive]：walk-forward-v2 181 段净值、361 日逐日净值真实产出（批次2-真实数据）；解除办法/仍保留原条件：核原注册表到评估器的冻结准入及遗漏，公平比较只取同日同股票同成本样本。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
144. **32.j** ｜ 原验收：六大形态专项验证 · 分析实际可成交表现
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-execution-descriptive]：scan 形态池 0、lifecycle canTrade=false 如实记录（批次2-真实数据）；解除办法/仍保留原条件：未匹配形态缺真实连续事件，保留已观察形态，不以其他形态代入。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
145. **40.a** ｜ 原验收：机会容量与可成交性 · 研究不同成交量、股票规模和市场流动性下的策略可执行程度
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-execution-descriptive]：真实成交量字段 389 日 × 24 只已取得（批次2-真实数据）；解除办法/仍保留原条件：缺当时可知的同源市值、成交量额联合样本。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
146. **41.c** ｜ 原验收：四类样本体系 · 研究未选中但后来表现突出的股票
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[data-condition-relieved-partially]：真实未选中/排除样本的日线口径已可核（批次1-恢复原档）；原范围处置事实[data-acquired-partial]：未选中样本真实日线已取得，可与恢复档案 10 只标的交叉核对（批次2-真实数据）；解除办法/仍保留原条件：等事前冻结的未选、排除与入选分母和目标日成熟后按原基准归因。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
147. **41.d** ｜ 原验收：四类样本体系 · 研究被排除且后来表现不佳的股票
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[data-acquired-partial]：被排除样本真实日线已取得（批次2-真实数据）；解除办法/仍保留原条件：等事前冻结的未选、排除与入选分母和目标日成熟后按原基准归因。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
148. **42.b** ｜ 原验收：成功案例研究 · 区分统计优势和偶然市场上涨
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-execution-descriptive]：holdout 样本内外各 253/109 观察、returnPct=0、零成交（批次2-真实数据）；解除办法/仍保留原条件：等事前冻结的未选、排除与入选分母和目标日成熟后按原基准归因。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
149. **44.a** ｜ 原验收：漏选案例研究 · 分析明显上涨股票未选原因
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-execution-descriptive]：scan 筛选漏斗 24→0 各步真实记录（批次2-真实数据）；解除办法/仍保留原条件：等事前冻结的未选、排除与入选分母和目标日成熟后按原基准归因。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
150. **45.a** ｜ 原验收：正确拒绝研究 · 观察风险条件/策略门禁排除后的后效
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-execution-descriptive]：真实日线与既有回测引擎已可执行（批次2-真实数据）；解除办法/仍保留原条件：等事前冻结的未选、排除与入选分母和目标日成熟后按原基准归因。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
151. **45.b** ｜ 原验收：正确拒绝研究 · 验证过滤条件真实价值
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-execution-descriptive]：质量门/风险门真实拒绝链已记录（批次2-真实数据）；解除办法/仍保留原条件：等事前冻结的未选、排除与入选分母和目标日成熟后按原基准归因。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
152. **48.c** ｜ 原验收：因子消融实验 · 识别有效因子
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-gate-rejection]：public-factors 4 因子目录真实执行；24 只全部 unavailable(SOURCE_METADATA_REQUIRED)（批次2-真实数据）；解除办法/仍保留原条件：先复核已存分组、失败和样本量；因子结论缺独立完整样本与同口径五期结果。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
153. **48.e** ｜ 原验收：因子消融实验 · 识别无效因子
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-gate-rejection]：因子消融的无效因子口径同受该元数据门约束（批次2-真实数据）；解除办法/仍保留原条件：先复核已存分组、失败和样本量；因子结论缺独立完整样本与同口径五期结果。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
154. **49.b** ｜ 原验收：数据增量价值实验 · 研究资金独立贡献
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-gate-rejection]：资金独立贡献的公开因子入口真实执行并核到真实拒绝原因（批次2-真实数据）；解除办法/仍保留原条件：先复核已存分组、失败和样本量；因子结论缺独立完整样本与同口径五期结果。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
155. **49.e** ｜ 原验收：数据增量价值实验 · 研究基本面独立贡献
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-gate-rejection]：基本面独立贡献的公开因子入口真实执行（批次2-真实数据）；解除办法/仍保留原条件：先复核已存分组、失败和样本量；因子结论缺独立完整样本与同口径五期结果。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
156. **49.g** ｜ 原验收：数据增量价值实验 · 研究历史经验独立贡献
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-gate-rejection]：历史经验独立贡献的公开因子入口真实执行（批次2-真实数据）；解除办法/仍保留原条件：先复核已存分组、失败和样本量；因子结论缺独立完整样本与同口径五期结果。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
157. **FD155** ｜ 原验收：C23、C37 GET /api/decision-center/pick-review result.rows[].code
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[restored-real-value，字段 code]：真实 6 位证券代码已从冻结档案恢复（批次1-恢复原档）；解除办法/仍保留原条件：缺同日正式冻结与后效原档。在两张原卡按日期、批次及期限核对，观察不替代正式计划。；原验收对象所指原接口/字段/行为：C23、C37 GET /api/decision-center/pick-review result.rows[].code
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
158. **FD156** ｜ 原验收：C23、C37 GET /api/decision-center/pick-review result.rows[].freezeHash
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[restored-real-value，字段 freezeHash]：5 个 centralFreezes 与冻结路由/生产者的 64 位哈希已恢复并去重核对（批次1-恢复原档）；解除办法/仍保留原条件：缺同日正式冻结与后效原档。在两张原卡按日期、批次及期限核对，观察不替代正式计划。；原验收对象所指原接口/字段/行为：C23、C37 GET /api/decision-center/pick-review result.rows[].freezeHash
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
159. **FD157** ｜ 原验收：C23、C37 GET /api/decision-center/pick-review result.rows[].price
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[restored-real-value，字段 price]：冻结档 price=11.61 与 quoteAt/receivedAt 时点、浏览器档收盘价已恢复，均为正数真值（批次1-恢复原档）；解除办法/仍保留原条件：缺同日正式冻结与后效原档。在两张原卡按日期、批次及期限核对，观察不替代正式计划。；原验收对象所指原接口/字段/行为：C23、C37 GET /api/decision-center/pick-review result.rows[].price
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
160. **FD158** ｜ 原验收：C23、C37 GET /api/decision-center/pick-review result.rows[].windows[]
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-integration-completed，字段 windows[]]：T+1/3/5 与档案一致；T+10/T+20 由既有日历模块真实计算解除 calendar-unknown（批次1-恢复原档）；解除办法/仍保留原条件：缺同日正式冻结与后效原档。在两张原卡按日期、批次及期限核对，观察不替代正式计划。；原验收对象所指原接口/字段/行为：C23、C37 GET /api/decision-center/pick-review result.rows[].windows[]
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
161. **FN083** ｜ 原验收：sectorRelations · 板块关联采集 POST /api/research/sector-capture-relations
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[retained-external-condition]：原有同日冻结目录/手动选择/重叠相关读回证据仍存在（批次1-恢复原档）；解除办法/仍保留原条件：缺同日同刻成员、资金及消息原件与首次可知时间，不能事后补做首次观察。；原验收对象所指原接口/字段/行为：sectorRelations · 板块关联采集 POST /api/research/sector-capture-relations
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
162. **REVIEW09** ｜ 原验收：09 每日选股复盘 · 复盘绩效→13项目录→每日选股复盘
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[evidence-restored]：复盘目录 C23/C37 27 版本、双宽 135 窗口已恢复（批次1-恢复原档）；解除办法/仍保留原条件：缺同日正式冻结与后效原档。在两张原卡按日期、批次及期限核对，观察不替代正式计划。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
163. **REVIEW10** ｜ 原验收：10 持续性复盘 · 复盘绩效→13项目录→持续性复盘
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[evidence-restored]：持续性复盘的 5 期限登记与到期时点已恢复（批次1-恢复原档）；解除办法/仍保留原条件：缺同日正式冻结与后效原档。在两张原卡按日期、批次及期限核对，观察不替代正式计划。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
164. **REVIEW11** ｜ 原验收：11 策略复盘 · 复盘绩效→13项目录→策略复盘
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[evidence-restored]：独立策略 27 版本与 5 期限读窗已恢复（批次1-恢复原档）；解除办法/仍保留原条件：缺同日正式冻结与后效原档。在两张原卡按日期、批次及期限核对，观察不替代正式计划。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
165. **REVIEW13** ｜ 原验收：13 历史复盘 · 复盘绩效→13项目录→历史复盘
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[evidence-restored]：历史复盘的 2026-12-22 冻结日与双宽读屏已恢复（批次1-恢复原档）；解除办法/仍保留原条件：缺同日正式冻结与后效原档。在两张原卡按日期、批次及期限核对，观察不替代正式计划。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
166. **RT082** ｜ 原验收：/api/research/sector-capture-relations 路由权限及异常边界 POST E
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[retained-external-condition]：锁定、参数、断线、目录异常恢复既有证据仍存在（批次1-恢复原档）；解除办法/仍保留原条件：缺同期冻结板块成员与行情。原目录失败，24期受控样例不作实证。；原验收对象所指原接口/字段/行为：/api/research/sector-capture-relations 路由权限及异常边界 POST E
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
167. **STR02** ｜ 原验收：后续上涨概率与收益分布 · 按持有期统计完整分母、上涨比例、收益分位数及未成熟样本。
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[evidence-restored]：10 标的 × 5 期限真实收益分位摘要已恢复（含真零与缺值）（批次1-恢复原档）；解除办法/仍保留原条件：缺按当期名册和策略版本事前冻结并成熟的比较组。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
168. **STR03** ｜ 原验收：最大回撤及失败案例 · 重建净值路径、峰谷及失败原因。
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-execution-descriptive]：holdout/walk-forward 真实 maxDrawdownPct=0（零成交）（批次2-真实数据）；解除办法/仍保留原条件：缺按当期名册和策略版本事前冻结并成熟的比较组。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
169. **STR04** ｜ 原验收：市场分层 · 分别核对不同市场环境的样本、收益及风险。
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-execution-descriptive]：24 只真实日线分层输入已取得（批次2-真实数据）；解除办法/仍保留原条件：缺按当期名册和策略版本事前冻结并成熟的比较组。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
170. **STR05** ｜ 原验收：多策略共振 · 用同一可比样本对照单策略，共振是否带来真实增益。
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-execution-descriptive]：既有引擎零成交、无共振增益宣称（批次2-真实数据）；解除办法/仍保留原条件：缺按当期名册和策略版本事前冻结并成熟的比较组。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
171. **STR06** ｜ 原验收：交易成本与限制 · 扣除适用费用和滑点，核实停牌、涨跌停、流动性、T+1 等可成交约束。
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[real-execution-descriptive]：既有引擎 cost 口径未触发成交（批次2-真实数据）；解除办法/仍保留原条件：可直接核原冻结输入、费用或评估逻辑。全量结论仍依赖当时可知的独立原件。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
172. **STR09** ｜ 原验收：幸存者偏差 · 使用当时真实名册，包含后来退市、停牌证券。
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[retained-external-condition]：真实当时名册的合法免费来源已核实（批次1-恢复原档）；原范围处置事实[retained-external-condition]：真实当时名册的合法免费来源已核实（批次2-真实数据）；解除办法/仍保留原条件：缺按当期名册和策略版本事前冻结并成熟的比较组。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
173. **STR10** ｜ 原验收：参数过拟合 · 冻结参数版本，记录试验与选择过程，禁止为历史成绩改阈值。
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[unchanged-boundary]：productionWeightsChanged=false、autoPromotion=false 真实核实（批次2-真实数据）；解除办法/仍保留原条件：可直接核原冻结输入、费用或评估逻辑。全量结论仍依赖当时可知的独立原件。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用
174. **STR13** ｜ 原验收：失效与预警 · 检验绩效衰减和风险预警，真实历史独立验证前不得自动晋级或改策略。
    - 原具体原件/原测试/原字段行为/实际消费或原范围隔离结果：原范围处置事实[unchanged-boundary]：canTrade=false、未自动晋级真实核实（批次2-真实数据）；解除办法/仍保留原条件：可直接核原冻结输入、费用或评估逻辑。全量结论仍依赖当时可知的独立原件。
    - 原证据路径：docs/validation/fayo-wb123-gap-closure-20261225.json
    - 核证结论：`submitted-for-per-number-ruling`；证据路径可核=True；`formalSignoff=false`；无空证据、无仅哈希通过、无他项结果套用

## 四、WB-128 新增 19 号验证提交逐条核证结论（不能直接签收）

| 编号 | 附录A 原验收对象 | WB-128 本轮提交结果 | 是否命中原验收对象 | 结论 |
|---|---|---|---|---|
| C23 | 复盘进化与学习 · 按原交易日和 days 键核对五期限，未到期、无法估值与已观察零变化分列 | dailyReportDays=109，逐日真实健康结果 109 份互不相同，版本链完整 | 不命中 | 原验收要求按原交易日和 days 键核对五期限、未到期/无法估值/已观察零变化分列；WB128 提交 109 份日报与版本链完整，不是 days 键五期限逐项核对。多期限观察 132/128/126/120/108 可作部分真实证据交裁定，不得直接签收。 |
| C37 | 决策中心与每日选股复盘 · 按决策、批次和版本追踪入选、拒绝、待回验及实际到账结果，保留分母 | 原复盘引擎逐笔次日核对 135 笔模拟买入，observed=132、unavailable=3、算术不一致=0 | 部分命中 | 原验收按决策、批次和版本追踪入选/拒绝/待回验/实际到账并保留分母；135 笔模拟买入五期限 observed=132/unavailable=3 仅覆盖后效与分母一侧，未覆盖决策/批次/版本追踪，不得直接签收。 |
| C20 | 策略竞争 · 按策略版本和样本量展示竞争结果，未校准分值不称为胜率 | 5 个独立公式、去冗余 0 对、样本外 IC 描述性、晋级 0 | 不命中 | 原验收为按策略版本和样本量展示策略竞争结果、未校准分值不称胜率；5 个独立公式/去冗余 0 对/样本外 IC 描述性/晋级 0 属因子研究，不是策略竞争，不得直接签收。 |
| REVIEW04 | 04 跌停分析 · 复盘绩效→13项目录→跌停分析 | 涨跌停/停牌/整手/资金约束逐笔登记 957 条，未成交不记为成交 | 不命中 | 原验收是「04 跌停分析 · 复盘绩效→13项目录→跌停分析」，需逐股有据跌停成因；957 条涨跌停/停牌/整手/资金约束逐笔登记是普通账本约束计数，不是原跌停分析，不得直接签收。 |
| REVIEW09 | 09 每日选股复盘 · 复盘绩效→13项目录→每日选股复盘 | 132 笔平仓仅账本结果，不冒充次日复盘；真实次日收盘后效逐笔核对 | 部分命中 | 原验收为 09 每日选股复盘目录；WB128 自述「132 笔平仓仅账本结果，不冒充次日复盘」，真实次日收盘后效逐笔核对可作部分证据，明确保留待裁定。 |
| REVIEW10 | 10 持续性复盘 · 复盘绩效→13项目录→持续性复盘 | 109 天逐日学习、无未来数据污染、每日版本留痕 | 不命中 | 原验收为 10 持续性复盘目录；109 天逐日学习、无未来数据污染、每日版本留痕属自主学习链，不是持续性复盘，不得直接签收。 |
| REVIEW11 | 11 策略复盘 · 复盘绩效→13项目录→策略复盘 | 独立公式去冗余 Spearman 0.07~0.54，样本外增益未证实不晋级 | 不命中 | 原验收为 11 策略复盘目录；独立公式去冗余 Spearman 0.07~0.54、样本外增益未证实属因子研究，不得直接签收。 |
| REVIEW12 | 12 明日观察计划 · 复盘绩效→13项目录→明日观察计划 | 当日可知 21 根前缀逐日断言，futureLeakDays=0 | 不命中 | 原验收为 12 明日观察计划目录；当日可知 21 根前缀逐日断言、futureLeakDays=0 属可知时点门，不是明日观察计划，不得直接签收。 |
| REVIEW13 | 13 历史复盘 · 复盘绩效→13项目录→历史复盘 | 267 笔全部标记 paper-simulated，auditOk=true，非真实成交 | 部分命中 | 原验收为 13 历史复盘目录；267 笔全部标记 paper-simulated、auditOk=true、非真实成交与历史复盘有交集，但只是标记与对账，提交裁定不签收。 |
| FD155 | C23、C37 GET /api/decision-center/pick-review result.rows[].code | 模拟买入逐笔带 code 与真实历史次日 targetDay | 部分命中 | 原验收为 result.rows[].code 原字段；模拟买入逐笔带 code 与真实历史次日 targetDay 命中 code 与逐笔行，仍须核对原接口回包与真零/缺值边界，提交裁定。 |
| FD157 | C23、C37 GET /api/decision-center/pick-review result.rows[].price | 逐笔费用 27388.74 与账本对账一致 | 不命中 | 原验收为 C23、C37 GET /api/decision-center/pick-review result.rows[].price 原接口 price 字段（原恢复值 price=11.61、quoteAt/receivedAt 时点）；WB128 提交「逐笔费用 27388.74 与账本对账一致」是总体费用，不是 price 字段，不得按原号签收。 |
| FD158 | C23、C37 GET /api/decision-center/pick-review result.rows[].windows[] | reviewOriginalPriceWindow 返回 complete-original-window-v1 与真实 changePct | 部分命中 | 原验收为 result.rows[].windows[]；reviewOriginalPriceWindow 返回 complete-original-window-v1 与真实 changePct 与窗口语义相邻，仍须逐值核 windows[] 原回包，提交裁定。 |
| EV06 | 复盘结论和图表逐值回查当时原始记录 | performanceStatistics 真实执行，T+1 强制、风险门 paused=false | 部分命中 | 原验收为复盘结论和图表逐值回查当时原始记录；performanceStatistics 真实执行、T+1 强制、风险门 paused=false 只证明执行与门，不含逐值回查原始记录，提交裁定。 |
| FN093 | publicFactors · 因子计算 POST /api/research/public-factors | 5 个公开因子独立公式、值向量哈希互不相同、无序号注入 | 部分命中 | 原验收为 publicFactors · 因子计算 POST /api/research/public-factors；5 个公开因子独立公式、值向量哈希互不相同、无序号注入属因子计算实证，但须核原接口真实回包/字段与消费者，提交裁定。 |
| FN099 | learnRun · 更新学习 POST /api/learn-status | 逐日影子试验 109 天、正式因子退役 0、正式权重未改 | 不命中 | 原验收为 learnRun · 更新学习 POST /api/learn-status；正文第二节第3项已明确 109 天健康诊断不是 109 天影子试验，且 proposals=0/promoted=0/forwardLabelsMatured=0，不得以「逐日影子试验 109 天」签收。 |
| STATE07 | 权限受限 · 全链路异常传播与恢复验证 | 正式只读入口复用主链同一 token/只读/requireEditor 门禁 | 不命中 | 原验收为权限受限 · 全链路异常传播与恢复验证；正式只读入口复用主链同一 token/只读/requireEditor 门禁只证明门禁复用，不证明全链路异常传播与恢复，不得直接签收。 |
| C16 | 找回手机 · 校验绑定状态与脱敏展示。隔离验证取消、过期和错码，禁止实发 | 保持原技术通过/正式登记待确认状态，不擅自签收 | 不重复计数 | 已在第一节四项原范围正式登记内（含在 174 内），WB128 本号提交为状态说明，不产生新签收、不重复登记、不重复计数。 |
| REPORT12 | 问题、根因、修复及验证 | 本轮四处缺陷根因与真实业务修复、24 核验点逐项验收已落证据 | 不重复计数 | 已在第一节四项原范围正式登记内（含在 174 内），WB128 根因修复与 24 核验点证据按原范围继承，不另计数量、不扩张范围。 |
| R19 | R19 次日自动复盘 · Radar→原24项对应（高级/详情按需展开） | 按唯一台账 retained-owner-action-required 保留，不以 R01–R24 冒充 24 核验点 | 保留条件项 | R19 属 106 条件项（外部授权/现场回执），需下一交易日未复权终值、实收时点与授权现场回执；不得以 Radar R01–R24 或 24 核验点自报结果冒充，继续保留。 |

**19 号统一结论**：全部不直接签收；符合或部分符合原验收对象的证据提交阿音按原条件裁定，已在 4 项授权中的 C16/REPORT12 不重复计数，R19 继续留在 106 条件项；不为纠错重复开发、不另计数量。

## 五、集中提交与最少必要操作

- 本文件即一次性集中批量提交清单：174 项逐号核证结论交阿音技术裁定，正式签收由所有者掌握；不要求用户逐编号反复发继续指令。
- 真正无法自主完成的操作集中列于 `fayo-wb129-external-authorization-seven-elements-20261226.json`（69 个 ownerOnly 编号、11 个同批验收批次、每号证据分开）；106 项逐号纠正见 `fayo-wb129-remaining-106-corrected-20261226.json` 与 `fayo-wb129-remaining-106-corrected-list-20261226.txt`。
- 未发任何网络写操作；Issue #168 与 PR #1150 仅作口径参考。

**文件内统计一致性**：174 项 + 19 号逐条核证；`formalSignoff=false` 全量；无 `pass` 标注、无证据空项、无哈希存在即通过、无他项结果套用。
