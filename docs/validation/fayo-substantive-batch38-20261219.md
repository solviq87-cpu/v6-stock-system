# 第二十六轮凭据：板块异动接核心链（2026-12-19）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不签收。
守卫面冻结未改，增量对抗新增接线，优先业务闭环。

## 本轮业务推进

板块异动此前零真实来源。东财 push2 连接 502、新浪概念板块 404，
均如实放弃；新浪行业板块免费接口隔离实测可用：

- 新增 muse-sector-board.mjs（API sol 骨架，判定真源/严格数值修正）。
  49 行业字段 key,name,count,avgPrice,avgChange,changePct,volume,
  amountYuan,leaderKey,leaderChangePct,leaderPrice,leaderChange,
  leaderName；GBK arrayBuffer 解码；key 一致、13 字段、涨跌幅与
  领涨股涨跌幅复算（容差 0.01/0.02），畸形整组 invalid 不挑行。
- 回包无日期字段：date=null 如实标无时点，只作板块异动证据进
  pipeline sectorNative，不升级裁决；pipeline 记 sector-undated
  degraded，不冒充当日数据。stale 路径暴露供核对，裁决仍 blocked。
- 核心链注入 sectorFetchImpl 才取数；候选页已注入。

真实隔离实测（周六）：49 行业涨 22/跌 27，领涨造纸行业 +1.61%
（领涨股顺灏股份 +10.047%），领跌次新股 -2.33%；核心链 stale
正确 blocked，未冒充信号。

## 增量红方（API sol，仅攻新增）

6 项：无时点旧数据冒充当日成立（已标 date=null + degraded reason，
不进信号）；超大回包成立（响应体 1MB 上限、行数 200 上限、数值
上限，已修复+永久回归）；家数一致性已加 pipeline 校验；同形伪造
为调用方信任边界（模拟标记扫描已含 sectorNative），超长数字已由
isFinite 拦截，不成立。

## 闭环与剩余

- 核心链已接输入组 18：双源行情、五档盘口、分时 series、原生
  指标、主力资金、板块异动、22池、日线、十四、形态(接通未判)、
  rules36(研究口径)、双账、雷达、通知回执、复盘证据、申报账户、
  自动学习、风控阈值。
- 仍缺：order（无委托意图不造）、peakEquity（无证据来源）、
  形态时点数值、rules36 正式口径、账户 verified、板块个股归属
  与板块日期（源无此字段）。
- 1229 分布未变 full37/partial715/missing477；签收 453/1229 新增0。
- 已知未修登记 12 项同前，重大缺陷新增 0。
- 外部单独：正式入口/真实回包逐卡、真机、盘中、飞书、写闭环、
  6卡契约、RT095、453清单、D24、全量回归与签收归主工程。

## 可复用清单

- 直接复用：muse-sector-board.mjs、muse-fund-flow.mjs、
  muse-quote-backup.mjs、muse-minute-series.mjs。
- 修改后复用：muse-core-chain.mjs、muse-pipeline.mjs sectorNative
  证据段、候选页核心链区。

## 分开统计

- 专项 746/746（742+4，fail/cancelled 0，全量复跑）。
- 实际功能 partial，核心链 18 组接通。签收 453/1229 新增 0。
- 干净轮次仍 0。API sol：骨架 2843（空返回）+2702 + 红方 913
  = 6458 tokens。
