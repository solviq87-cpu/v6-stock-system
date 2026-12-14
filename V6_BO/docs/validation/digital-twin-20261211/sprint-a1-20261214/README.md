# Sprint A1（2026-12-14）：09.b 有限登记证据

基线 dev `cf82be8e`（43/80、361/452）。本目录只含真实运行证据，不改正式
策略/权重/阈值，不连生产，零费用，OpenAI 零依赖。

## 09.b 核查指数与个股表现（可立即登记，有限）

原句仅「核查指数与个股表现」，不叠加 09.a 的「2026年12月以来合法完整阶段」
前提（与 09.g 有限签认同标准：不加完整九日/全市场前提）。已有封存研究
`INDEX_DIVERGENCE.md` + `index-divergence-result.json`（E-INDEX-*）实际核查
2026-06-05~2026-11-30 上证/深证指数与 600000：120 共同日、119 相邻对。
本批 `run.cjs` 从封存 derivedPairs 独立复算：符号差异 0，方向摘要与封存
一致（沪深反向 18、双涨股跌 32、双跌股涨 35、股与上证反向 72、与深证
反向 80、三者同向 32）；窗内价格变化 600000 +9.5289%、上证 -8.7704%、
深证 -27.1697%（未复权报价变化，非可成交收益）；相关沪深 0.909、
600000-上证 -0.226、600000-深证 -0.467。结果见 `result.json`。

proofLimit：签有限后收件指数-单股核查；指数为 eastmoney 派生 context
（derived-context-not-raw-revalidated，独立响应正文未保留）、600000 未复权、
许可 pending、首知不回填历史当日、无 12 月指数观测（decemberObservations=0）、
不认证全市场广度/权重护盘/多数股涨跌/大小盘分化，不连带签 09.a/10.a/21。

## 同批门禁实测（不登记）

`run.cjs` 另实测：12-01 残缺派生回执喂原 `classifyObservedMarket` →
usable=false、regime=null（不预设行情）；四股喂原 `analyzeMarketBreadth`
（universeSize=3478）→ usable=false「市场覆盖率不足」。这是 09.c/d/e/k/s
仍阻塞的实测证据，不是准备层。相关回归 28/28（observed-market-regime +
dtl-nextbatch3-consumers + review-case-contract）。
