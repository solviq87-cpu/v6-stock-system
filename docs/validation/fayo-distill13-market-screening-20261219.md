# 13号蒸馏：行情选股（AlphaSift / stock-data-hub / daily_stock_analysis）

日期：2026-12-19。范围：#1149 本地源，待统一攒批推送，未合并、
未部署、不签收、零新增费用。326 还剩 326，转完整 0，不虚报。
方法：只读公开仓库/README/既有两项目对比清单，未下载、未运行
外部代码；绯曜侧实查供数层与调度凭据后独立实现。

## 1. 项目与许可证

| 项目 | 身份 | 许可证 | 复用方式 |
|---|---|---|---|
| AlphaSift | ZhuLinsen/alphasift，全市场量化选股与公开验真，A股快照链 em_datacenter→sina→efinance→akshare_em（Tushare 需 token 优先） | Apache-2.0（DSA screening 衍生部分同） | 只借鉴设计，独立实现；不引入其策略阈值/LLM 排名 |
| daily_stock_analysis | ZhuLinsen/daily_stock_analysis，`bc82188` | MIT；screening Apache-2.0 | 只借鉴降级/超时语义，独立实现 |
| stock-data-hub | 同名仓库身份未核实（搜索无唯一对应） | 未核 | 不引入代码；仅用通用统一供数模式（信封/溯源/主备/缓存质量） |

数据授权不随代码许可证转移：AlphaSift 的东财/新浪/efinance/AkShare
链与绯曜既有免费链同上游，不新增独立源；Tushare token、LLM Key
均不采用（零费用红线）。

## 2. 蒸馏成果（实际可用，非只报告）

新增独占文件（不改共享入口，避免并行冲突；中央集成时接 hub）：

- `V6_BO/public/nova/muse-distill13-screening.mjs`
- `V6_BO/test/muse-distill13-screening.test.mjs`（8/8 通过）

| 蒸馏点 | 来源 | 绯曜原状态 | 落地实现 | 对应原编号（代表） |
|---|---|---|---|---|
| 声明式策略配置（YAML 思想） | AlphaSift | 规则散在代码/判定层 | `validateScreenProfile`：硬过滤/因子曲线/行业桶/红旗封顶/TopN 全由调用方注入，模块零内置阈值 | POOL14、MD13 |
| L1 硬过滤+多因子评分漏斗 | AlphaSift/DSA screening | 22池判定有、无统一漏斗编排 | `runScreeningFunnel`：universe→硬过滤→评分→封顶→分散→TopN，漏斗计数全披露 | POOL14、FN105/FN108 |
| 缺字段三态 | 绯曜红线改造 | 供数缺失易误判未命中 | 硬过滤缺字段=未判定单列；必填因子缺失不评分；可选因子重归一化显式披露 weightCoverage | MD20、C26 |
| 行业桶硬上限分散 | AlphaSift 8桶 | 无 | `applySectorCap`：超限进 overflow 带原因；行业缺失不猜桶 | POOL08、待中央绑定 |
| 重大利空代码级硬封顶 | AlphaSift ≤35 机制 | 无 | `applyRedFlagCap`：封顶值调用方定；无 source/asOf 证据的红旗不封顶也不放行、标注未判定 | FN084、C40 |
| provider 链三态+能力探测 | DSA/TickHub 类模式 | field-router 已有分字段路由 | `runProviderChain`：未声明字段跳过、timeout/failure/empty 分离、空行不算成功、合规拦截不 fallback、全挂返 null 不冒充 | MD13、SYS08、SYS38 |
| 快照溯源/缓存质量 | stock-data-hub 模式 | supply 信封已有 | `snapshotMeta`：snapshotId/asOf/fetchedAt/coverage/independence/cache，无时点不编造 | MD11、REPORT04 |
| 跨策略共识同族1票 | AlphaSift 多策略共识+绯曜防重复计票 | 无统一共识层 | `consensusByFamily` | C20/C21、FN011 |
| 运行账本 T+N 验真 | AlphaSift track-record | 复盘判定有、无入选账本 | `createRunLedgerEntry`（不可变、confirmedAt）+`evaluateRunLedger`（next_open 入场、一字涨停披露不计、缺价 pending、扣成本、超额收益） | REVIEW 系列、C22、FN019 |

红线守卫：输出恒 `signal:false`（入选=观察池候选≠买入信号）；
不替代六形态/十四/36/22池；15秒新鲜报价与突破站稳/回踩确认
仍走原机制；LLM 排名/评分不引入。

## 3. 验证

`node --test test/muse-distill13-screening.test.mjs`：8/8 pass。
覆盖：配置校验、缺字段未判定、行业桶溢出、红旗封顶、无证据红旗、
可选因子重归一化披露、provider 链四态、合规不 fallback、
同族1票、账本不可变/next_open/涨停披露/pending。

未验：真实全市场快照注入漏斗（须交易日/真实回包）、正式入口
接线（待中央统一集成改 hub/入口，本批独占文件不碰共享面）、
性能对比（未运行外部代码）、逐号全集绑定（待中央 ledger）。
