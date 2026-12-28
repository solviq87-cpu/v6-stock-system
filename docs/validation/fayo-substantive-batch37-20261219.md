# 第二十五轮凭据：主力资金净流入接核心链（2026-12-19）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不签收。
守卫面冻结未改，增量对抗新增接线，优先业务闭环。

## 本轮业务推进

主力资金净流入此前零真实来源（pipeline mainFundFlow 需逐笔 trades，
无路由）。腾讯 fundflow 控制器不存在、东财 push2 连接失败，均如实
放弃；新浪 MoneyFlow 免费接口隔离实测可用：

- 新增 muse-fund-flow.mjs（API sol 骨架，单位误乘万已修正：netamount
  为元）。回包无 code 字段，以请求 daima 为准，trade 收盘价与行情价
  核对防串股；日期严格/唯一/降序，数值严格正则，符号一致，
  |ratio|<=1，畸形整组 invalid 不填零。
- 成交额复算：netamount/ratioamount 反推 vs 腾讯 amountWan，2% 内
  amountOk=true；不一致整组 invalid（红方成立项修复）；无成交额
  证据 amountOk=null 如实未复算。
- 核心链注入 fundFetchImpl 才取数；ok 进 wired 与 pipeline
  fundNative 证据（与逐笔估算 fund 分开，异股/异日隔离不升级裁决）；
  stale 路径暴露供核对，裁决仍 blocked。候选页已注入。

真实隔离实测（周六）：600000 2026-12-18 主力净 25,520,048 元、
占比 4.94%、超大单净 42,711,126 元，closeOk/amountOk 均 true；
核心链 stale 正确 blocked，未冒充信号。

## 增量红方（API sol，仅攻新增）

6 项：成交额复算不一致仍报 ok 成立，已修复+永久回归；同价碰撞
为无 code 回包固有风险，靠收盘价+成交额双核对缓解，无成交额
证据时如实标未复算；零值 net/ratio 为合法原生值保留。
架构门禁两处（未接判定真源、弱 ok 判定）已根因修复。

## 闭环与剩余

- 核心链已接输入组 17：双源行情、五档盘口、分时 series、原生
  指标、主力资金、22池、日线、十四、形态(接通未判)、rules36
  (研究口径)、双账、雷达、通知回执、复盘证据、申报账户、
  自动学习、风控阈值。
- 仍缺：order（无委托意图不造）、peakEquity（无证据来源）、
  形态时点数值、rules36 正式口径、账户 verified。
- 1229 分布未变 full37/partial715/missing477；签收 453/1229 新增0。
- 已知未修登记 12 项同前，重大缺陷新增 0。
- 外部单独：正式入口/真实回包逐卡、真机、盘中、飞书、写闭环、
  6卡契约、RT095、453清单、D24、全量回归与签收归主工程。

## 可复用清单

- 直接复用：muse-fund-flow.mjs、muse-quote-backup.mjs、
  muse-minute-series.mjs。
- 修改后复用：muse-core-chain.mjs、muse-pipeline.mjs fundNative
  证据段、候选页核心链区。

## 分开统计

- 专项 742/742（738+4，fail/cancelled 0，全量复跑）。
- 实际功能 partial，核心链 17 组接通。签收 453/1229 新增 0。
- 干净轮次仍 0。API sol：骨架 2127+3203（两次空返回）+2599
  + 红方 910 = 8839 tokens。
