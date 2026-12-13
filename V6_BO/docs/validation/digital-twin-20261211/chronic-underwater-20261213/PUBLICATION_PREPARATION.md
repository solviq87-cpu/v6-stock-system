# 原14实际聚合的四股30字段出版准备（尚未执行）

只准备`publish.py`与`publication-plan.json`，不执行，不提交，不改原e3冻结四文件、audit33、canonical、双索引、现有12正文/回执/registry、原READOUT/readout或生成器。复用既有risk/volume出版的读取上限、SHA、权限/反symlink、O_EXCL及30字段合同，不导入那些顶层脚本，不再研究或诊断。

## 已有实际身份

原计算sourceCommit为`e3f574f93d89daac4e6b1b5c36caf055364fb58e`，计划SHA `9bf0d7daa1bb3dd49ab7c73c91768644c77f534ad7772a100dffb1f70a004249`。原result 1,602,868B/SHA `85c718934b438453dad31fda9cdc07a03f6d1ab22920eb1039b7cdeb3001b24a`；independent 1,072B/SHA `01dd47a438a7eaaa4825c5914655c2acfb516a89a692cae13e254aab4c17a1c6`；实际receipt 2,744B/SHA `6e1796d78b702e8e1caf5b7ca0e4cad07c0fdc6ce650de17667e990351b04686`。四股整体37,296次比较、0差异，源/输入不变。原primary写成independentVerified=false只是主阶段当时状态，**不回写原件**；新正文/回执另引用独验actual SHA表示限定数值核对一致。

实际计算只继承原组区间 `2026-12-13T07:41:27.006144+00:00` → `2026-12-13T07:41:29.267504+00:00`（含主与独验）。不推算逐股精确时刻，calculatedAt=null、单股比较次数=null；publishedAt由唯一实际出版调用取得真实UTC，不回填firstKnownAt。publisher自身源码HEAD由root另行clean commit后，批准文件精确绑定并写入新回执，不冒e3包含本出版器。

## 四股只复制的内容

600050、600276、600519、601012分别生成一个正文与matched回执，共8个目标；只有根与独审按准确source/writer/plan/run-id另批后才可一次写出。matched只指该四股固定资料的整体数值/状态核对及投影身份，不认证来源、PIT、公司行为、日历、净收益、正式推荐/市场效果。

公开内容限原13组×H1/3/5/10/20全部分布、路径pathSummary、窗口左右边界、标签复用计数、近期9条组计数与一个去量引用的末状态。只选择已存在字段，不求均值、重分组、重算标签或重跑API。不会导出rows、episodes、recentRows、原OHLCV、绝对volumeReference/meanPriorShares/totalPriorShares或私有路径。完整原轨迹仍在原私有result按SHA保留，原READOUT/readout另保，不能据公开投影称所有明细已发布。

## 原30字段映射

|字段|原值/解释来源|
|---|---|
|1–3 名称/目的/对象|本固定四股、报价水下与前20量共观察，非新策略|
|4 来源|case.source原身份/firstKnownAt；observed-unverified、用途pending、认证false|
|5 期间|case.source.from/through、recentSlice实际起止/提供条数|
|6 更新时间|实际receipt组区间＋真实publishedAt；逐股计算时刻null|
|7–10 范围/应有/实际/有效|500原提供观察；交易所应有数unknown；labelReuse原2500槽/2461可供/39超窗及原分组计数|
|11–12 排除/缺项|资格不足/等量/平价独立保留；CA/PIT/日历/历史锚/成本等仍缺|
|13–15 方法/口径/对照|前缀分类先冻结、严格前20不含当前；旧标签后join；13组全保|
|16 版本|原e3/plan/result、独验/receipt SHA、publisher实际source/writer分层；原primary flag false|
|17 当前结果|原路径summary、组数、近期聚合、标签复用及整体数值核对scope|
|18 分布|原全部13组×5H、原null/0/负值；不导出逐行或绝对量|
|19 不确定性|四股便利、数据已见、窗口重叠、不复权/CA未知；非OOS/因果|
|20 支持|global37296/0、四股整体scope、单股比较次数null及实际独验SHA|
|21 反对|本组一致不认证经济含义；原178/1差异及所有旧失败不改绿|
|22 未知|真实慢性风险/推荐退化/全市场效果/用途与净收益仍未证明|
|23–24 成败|窗口恢复/未恢复仅报价路径，不定义交易成功/真实亏损|
|25 通俗结论|原末状态、水下观察条、近期条数和量关系，不将CA价差当经济亏损|
|26–29 适用/不适用/局限/后验|复盘解释；不交易/调权/训练；新合格输入沿原隔离机制补验|
|30 修订|copy-only、原3件/原12份不改、出版source/writer/plan身份|

## 保留、不升级、失败处理

新正文sourceAuthenticated/PIT/CA/calendar/execution、canTrain/canTrade/canNotify、autoPromotion/productionApproved等全false。原flags先逐项检查为false才允许出版，不用投影把意外true抹掉。14.a/b均未验；未复权窗口锚水下只是报价关系，不能叫经济亏损、真实缓跌或策略退化。

工具不写registry/消费者或旧正文；冻结现有12份正文/回执以及registry模块/原contract的全部字节pin，出版前后均核，等于比“前缀不变”更窄的保护。后续由原追加生成器接16/480，一次统一QA，旧12前缀仍须原机制核；本工具不生成新UI/调度器。

只有一次`--publish`，须准确root+独审批准planSHA/writerSHA/sourceExecutionHead/run-id/maximumGroups=1，clean HEAD且是e3后继。无默认写入、无自动重试；先构造四股完整正文/回执再写O_EXCL文件，权限0600。若身份、合同、大小、隐私或复制校验失败，保claim/已写文件/非零出版回执，不删除或重写原结果；原主/独验数值失败不被出版重跑掩盖。公开异常只保类型/固定说明，私有路径不进入public receipt。输入三件上限8MiB/普通文件/反symlink，实际统计/标签/谓词/研究API/模型/网络/测试调用均0。

原下一READOUT/readout/generate-readout三个文件由其唯一作者生成并冻结，不由本工具再调用或改写。本准备只AST/hash，不执行出版；准确冻结/审批后由root唯一实际copy，后续实际资产统一维护索引/必要门禁，不逐项开PR，不新增费用。

## 与既有浏览器下载字节相同的原生序列化

新正文/回执在实际唯一copy内，使用与原研究相同SHA/大小的Node22，仅执行固定`JSON.parse(stdin)`→`JSON.stringify(value,null,2)`并追加一个实际换行（LF），不自行实现浮点formatter，不调用原研究模块。四正文/四回执成功时8个短序列化进程，各老生代128MiB/3秒timeout、清洁env；Node实际私有路径经CLI提供，公有plan只存binary角色/大小/SHA。准备期没有执行这些进程。每个序列化前后数据JSON等值，原native数值0/null/1e-05等以浏览器同一规范输出，正文SHA才能对应用户下载。输入/输出仅JSON和stdio，无网络/模型/统计/价格算子，原12字节不改；claim/执行回执仅元数据不是旧研究正文。新receipt如实记录serializationOnlyNodeInvocations，不将其叫Node研究重跑。

实际copy外层不得先给Python施AS256MiB再派生Node；V8需虚拟预留，Node128MiB只指old-space，不是总RSS/AS硬限。本出版器不改原已完成science的Python AS256 launcher/审批；root另审本次copy CPU/墙时/FSIZE/单CPU/nice10/core0预算，不能借旧实验资源口径。每次纯序列化stdin固定≤2MiB，清洁env、原生固定程序，无研究模块、外网或价格算子。
