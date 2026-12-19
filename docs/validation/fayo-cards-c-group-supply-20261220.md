# 模块5/20 40卡C组逐指标真实供数（2026-12-20）

本地源只 #1149（`feat/muse-frontend-wiring-20261218` 快照），未推送/未合并/未部署，剩余309不变，签收新增0，responseVerified 0/40。交易日 2026-12-18 收盘，取数 2026-12-19T16:48:59.075Z。

## 本模块新增真实供数（`muse-cards-c-group-supply.mjs`）
- 新浪 hs_a 全A名册实扫 5582/5582 对账（主板3193/创业1412/科创617/北交360），焦点股与新浪报价同价同名门禁通过才供：`dashboard.mood.upRatio=29.2242`（涨1631/跌3725/平225，有效样本5581，停牌价0剔除1明示）、`/api/search` 全册 5581 行（停牌1剔除明示 `excludedNoPrice`）、matches coverage 分母 totalScanned=totalStocks=5582/completeForScope=true（adapter 名册 scope）/liveCertified=false。
- analyze 新浪日K兜底（本跑腾讯日K超时、B路 analyze 缺失时触发）：code/name/price/pct/asOf/ma5/10/20 真实收盘 computed + MoneyFlow 日级 flowWhy；paperHidden 会话真值不供。部分缺失逐字段补、不覆盖已有真值。
- kline `n`=实际行数计数；priceBasis 新浪口径未核实不猜。
- 禁模拟/占位/填零：七池成员资格、身份/配置/持仓/推送、研究账本、后端快照一律不伪造；样本股不冒充池成员（cardPayload 剔除口径不变）。

## 实跑结果（同跑对比，源波动如实）
- 同跑 cards-D 基线 valued 89/missing 202/undecided 6 → 本模块 valued 108/missing 182/undecided 7（297 逐卡指标实例，唯一有值绑定 63），真达 8 卡 C01,C02,C03,C05,C06,C07,C17,C38。
- 完整卡：真正完整 0；离线全指标 1（C05 5/5，差登录 `/api/search` 真实回包）；组装中 7；外部登录真值 14；待补契约 18（note 字段缺失 31）。
- 降级如实：腾讯 aStock 扫描 TimeoutError（广度已由新浪全册替代、范围更全）；两融仅沪市官方日频（融资余额 1152846083868，深市同日未出不拼异日，partial）；kline hasMore 探针本跑未供（腾讯超时）。

## 逐卡（差什么按 gapOwners 归属）
| 卡 | 类别 | 有值/总 | 缺失 | 未判定 | note缺 | 差什么归属 |
|---|---|---|---|---|---|---|
| C01 刷新与时点状态胶囊 | assembling | 14/27 | 12 | 1 | 0 | backend-snapshot×12 |
| C02 市场脉冲 | assembling | 14/20 | 5 | 1 | 0 | backend-snapshot×5 |
| C03 机会池（七池） | assembling | 22/65 | 42 | 1 | 0 | pool-membership-backend×38; contract-or-source×4 |
| C04 竞价复盘 | blocked-no-contract | 0/0 | 0 | 0 | 4 | contract-missing×4 |
| C05 全局搜索 | complete-offline | 5/5 | 0 | 0 | 0 | — |
| C06 个股详情 | assembling | 19/25 | 4 | 2 | 0 | contract-or-source×4 |
| C07 自动推送偏好与实发 | assembling | 3/21 | 18 | 0 | 0 | session-config-holdings-push-backend×17; contract-or-source×1 |
| C08 持仓资产簿 | external-login | 0/12 | 12 | 0 | 0 | session-config-holdings-push-backend×12 |
| C09 风控巡检 | external-login | 0/12 | 12 | 0 | 0 | session-config-holdings-push-backend×12 |
| C10 模拟盘 | blocked-no-contract | 0/0 | 0 | 0 | 3 | contract-missing×3 |
| C11 推送记录与回执 | external-login | 0/5 | 5 | 0 | 0 | session-config-holdings-push-backend×5 |
| C12 检测中心 | external-login | 0/7 | 7 | 0 | 0 | backend-snapshot×7 |
| C13 身份与访问 | external-login | 0/6 | 6 | 0 | 0 | session-config-holdings-push-backend×6 |
| C14 口令安全（修改密码） | blocked-no-contract | 0/0 | 0 | 0 | 2 | contract-missing×2 |
| C15 设备授权与管理 | external-login | 0/5 | 5 | 0 | 0 | session-config-holdings-push-backend×5 |
| C16 找回手机 | external-login | 0/3 | 3 | 0 | 0 | session-config-holdings-push-backend×3 |
| C17 板块主线与指数 | assembling | 14/20 | 5 | 1 | 0 | backend-snapshot×5 |
| C18 ETF 及大资金 | external-login | 0/5 | 5 | 0 | 0 | research-ledger-backend×5 |
| C19 政策事件与新闻公告 | blocked-no-contract | 0/0 | 0 | 0 | 5 | contract-missing×5 |
| C20 策略竞争 | blocked-no-contract | 0/0 | 0 | 0 | 0 | contract-missing×1 |
| C21 AI 研究与因子 | blocked-no-contract | 0/0 | 0 | 0 | 0 | contract-missing×1 |
| C22 历史回测 | blocked-no-contract | 0/0 | 0 | 0 | 4 | contract-missing×4 |
| C23 复盘进化与学习 | external-login | 0/7 | 7 | 0 | 0 | research-ledger-backend×7 |
| C24 研究档案 | external-login | 0/3 | 3 | 0 | 0 | research-ledger-backend×3 |
| C25 通知路由与通道 | external-login | 0/5 | 5 | 0 | 0 | session-config-holdings-push-backend×5 |
| C26 数据采集与研究证据 | blocked-no-contract | 0/0 | 0 | 0 | 0 | contract-missing×1 |
| C27 权威账本 | blocked-no-contract | 0/0 | 0 | 0 | 1 | contract-missing×1 |
| C28 风险证据导入 | blocked-no-contract | 0/0 | 0 | 0 | 1 | contract-missing×1 |
| C29 36 规则 | blocked-no-contract | 0/0 | 0 | 0 | 1 | contract-missing×1 |
| C30 自适应与完整实验 | blocked-no-contract | 0/0 | 0 | 0 | 1 | contract-missing×1 |
| C31 缓存磁盘实验 | blocked-no-contract | 0/0 | 0 | 0 | 4 | contract-missing×4 |
| C32 模型运行与容量检测 | blocked-no-contract | 0/0 | 0 | 0 | 1 | contract-missing×1 |
| C33 系统就绪与版本 | external-login | 0/6 | 6 | 0 | 0 | session-config-holdings-push-backend×6 |
| C34 受控源码 | blocked-no-contract | 0/0 | 0 | 0 | 0 | contract-missing×1 |
| C35 发布收件箱 | blocked-no-contract | 0/0 | 0 | 0 | 0 | contract-missing×1 |
| C36 外观与本机偏好 | blocked-no-contract | 0/0 | 0 | 0 | 0 | contract-missing×1 |
| C37 决策中心与每日选股复盘 | external-login | 0/7 | 7 | 0 | 0 | research-ledger-backend×7 |
| C38 机会雷达与异动盯盘 | assembling | 17/28 | 10 | 1 | 0 | backend-snapshot×5; session-config-holdings-push-backend×4; contract-or-source×1 |
| C39 投资助手 | blocked-no-contract | 0/0 | 0 | 0 | 4 | contract-missing×4 |
| C40 证据工作台与深度研究 | external-login | 0/3 | 3 | 0 | 0 | research-ledger-backend×3 |

## 差最后一步/外部
登录真实回包逐卡核对（C05 先行）；七池 quant/auction/intraday/preseal 成员资格+shortline timing/cycle 形状+matches hit 规则文本须后端；state 会话/收盘/配置版本与 diag 须后端快照；18 卡补契约/note 真值；深市两融同日披露后复跑；盘中与真机未验。候选/转完整 0 新增。

## 验证
`node --test V6_BO/test/muse-cards-c-group-supply.test.mjs` 5/5 pass；关联 real-cards-b/d 合跑 15/15 pass；终跑命令 `node V6_BO/public/nova/muse-cards-c-group-supply.mjs` exit 0。

> 历史标注（2026-12-20 307口径防重门滚动复核）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307，307=ready100+blocked207），不得以本文 308/309 作现行分母/重复销账。
