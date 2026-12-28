# batch86 本地攒批统一收口（2026-12-19 晚）

基线远端 head `7e04716ae018c3b03ac7b0c3dbc318b5754dfcba`
（分支 `feat/muse-frontend-wiring-20261218`，草稿 PR #1149，
台账 #168）。本地攒 14 组真实业务闭环/离线缺陷统一测试审查、
单次推送，禁止小批；未扩 research。不自报转完整、不改分布。

## 本批 14 组离线缺陷（原反例复跑，muse-batch86-offline-defects）

1. 主力资金（`muse-fund-flow`）：raw 涨跌幅/换手超域、期望
   收盘/成交额畸形静默关闭防串股复算 → 整组 invalid
   （null 才算未提供）。
2. 主力资金：超大单反推成交额与期望成交额差 >5%（字段
   错位/拼包）此前只核主力一路仍 ok → invalid。
3. 日线（`muse-daily-bars`）：零量却有价格区间、开盘跳变
   >50%、高低比 >2、空/巨型除权标注 → invalid；
   停牌四价一致零量仍放行。
4. 分时（`muse-minute-series`）：零量零额绕过均价自洽、
   1 分钟价格翻 10 倍报 ok → 相邻跳变 >50% invalid；
   stale 不再暴露 points 防下游忽略 status 误用旧分时。
5. 大盘指数（`muse-index-quote`）：夜盘时刻、量额均价
   天文数字 → invalid（时刻限 09:00–15:30，均价万倍域）。
6. 腾讯行情（`muse-quote-backup`）：现价/开盘相对昨收
   跳变 >50%、高低缺失、同股重复行拼包、超大文本 → invalid。
7. 主备交叉：双侧都无 code 此前 verified=true → 无身份
   不算双源，须双侧 6 位 code 一致。
8. 复盘（`muse-review-prices`）：`toReviewInput` 只认
   buildReviewPrices 的 ok/stale 产物形状，手造
   `{reviewPrices:[...]}` 不再冒充复盘输入。
9. 模拟盘净值（`muse-paper-equity`）：equityHistory 与
   history 双字段冲突静默取一、currentEquity 别名不核 →
   conflict 停显。
10. 新鲜度（`muse-core-freshness`）：期望交易日非法被吞
    后仍判 fresh、数据日垃圾后缀截断冒充 → rejected。
11. 行业板块（`muse-sector-board`）：量额均价天文数字、
    巨型板块/领涨名 → invalid。
12. 基本面（`muse-fundamentals`）：无 asOf 旧财报直接
    ok → 如实 stale；每股净资产超域 → invalid。
13. 分钟资金（`muse-minute-fund-flow`）：垃圾尾巴字段
    被忽略 → 只认 6 字段或 6+占比数值，余者 invalid。
14. 卡片样本（`muse-card-evidence`）：期望 code/date 已给
    而样本缺字段跳过核对仍计 sample-present → rejected。

## 三计数（分开，不混）

- 专项测试：本批新增原反例 14/14；受影响专项
  （batch77/86、mainflow、data-tiers、paper-equity、
  review-prices、core-freshness）66/66，核心链 62/62。
  本地快照全量（含并行线未推送文件）tests 2151、
  pass 2145、fail 5、cancelled 0、skipped 1；5 个失败
  均为并行线在写文件（弱 ok 门禁 muse-task12、判定
  真源 muse-live-entry、complex52 needs-backend×3），
  非本批文件，本批不覆盖并行。基线 1838 pass/1839。
- 1229 分布：已签 453 + 代码完整等集成 362 + 还需继续
  开发 390 + 外部阻断 24 = 1229，本批不改桶、不自报
  转完整。
- 正式签收：453/1229，本批新增 0。

## 审查与未验

- API `gpt-5.6-sol` 整批单次小审查 464 tokens
  （prompt 299 + completion 165）：未见明显漏网，提示
  固定阈值/缺字段即拒有过度拦截风险；阈值均沿既有
  50% 跳变等存量口径，正常形状回归全过，如实登记。
- 未合并、未部署、不签收。真实回包逐卡、正式入口集成、
  真机双端、自然盘中、飞书实发、真实写闭环、干净环境
  CI 仍未验，外部项不冒充。
