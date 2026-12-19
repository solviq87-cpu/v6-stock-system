# 并行线I 雷达离线自算事件（2026-12-19 周六离线）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不签收。
守卫面冻结未改。为降并行冲突，本线只新增独立模块+测试+本凭据，
未改 muse-core-chain/muse-pipeline 共享文件；接入点见下。

## 本轮业务推进

雷达此前仅接 /api/state opportunityRadar 本股事件，无自算来源。
新增 `muse-radar-offline.mjs`（API sol 骨架要点：3分钟涨速/量能
放大/突破前20日高/距涨停，跨股跨日清窗，禁用未来数据）：
分钟事件 speed-up/down-3m（>=1%）、intraday-drawdown/rebound
（>=2%）、volume-burst-5m（>=3倍）、near-limit-up/down（<=0.5%）；
日级事件 breakout/breakdown-20d、daily-volume-surge（>=2倍）。
严格分层 tier=minute/daily，severity=research，kind=calculated，
不冒充15秒实时、不升级信号裁决；无事件不等于雷达正常。
串股/模拟/跨日/未来时点/畸形量价整组 invalid，样本不足不造事件。
MoneyFlow 日级研究口径不变。

真实隔离实测（周六）：腾讯分钟 600000 267点 + 日线120根至
2026-12-18，当日最大3分钟涨速绝对值0.386%，无事件触发如实，
expectedDate=12-19 正确判 stale，不冒充信号。

## 增量红方（API sol，仅攻新增）

5项：串股污染、未来穿越、跨日拼接、畸形量价、离线冒充实时。
串股/跨日/畸形/模拟已被逐点校验挡住；成立并修复2处：
分钟与日线异日混拼未拒、日线晚于expectedDate未判invalid，
已加整组拒绝+永久回归。值域内伪造为证据层固有边界登记不循环。

## 接入点（主工程/后续轮次）

core-chain 已有 series(腾讯分钟) 与 bars(日线) 时调用
computeRadarOffline({code,series,bars,expectedDate:raw.date,
limitUp,limitDown})，events 作 radarOffline 证据进 pipeline
radar 阶段 detail 与 dataTiers（minute/daily 分层），不替代
/api/state 雷达事件、不进 intradayReady。

## 分开统计

- 专项：新增 muse-radar-offline.test.mjs 3条全过；全量复跑见汇报。
- 实际功能 partial；真实签收 453/1229 新增0；干净轮次仍0。
- API sol：骨架748(空返回)+670，红方667，合计2085 tokens。
- 直接复用：muse-radar-offline.mjs。外部单独：正式入口集成、
  自然盘中雷达时效、真机、飞书、全量回归与签收归主工程。
