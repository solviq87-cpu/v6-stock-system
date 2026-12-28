# 任务A：扩真实历史供数批量验证 326（2026-12-19）

## 方法

- 脚本：`V6_BO/public/nova/muse-real-batch-a.mjs`（新建，含对应
  `muse-real-batch-a.test.mjs`，已跑通）；未改其他路文件。
- 真实取数（周六，2026-12-18 收盘，零费用免费接口）：
  - 新浪报价 17 行：12 股（600000/000001/300750/600519/601318/
    002594/600036/000858/601899/002415/688981/300059，含五档
    bid5/ask5、量股/额元）+ 5 指数（上证/深成/创业板/沪深300/
    科创50）。
  - 腾讯报价同 17 行交叉核对：12 股现价差全 0；量（手×100）与
    额（万×10000）与新浪一致（科创板 688981 腾讯量字段本身为
    股，例外已处理并标注）。
  - 新浪 K 线 600000：5 分钟 60 根（末根 12-18 15:00 收 10.41）、
    日 K 30 根（末根收 10.41、量 49,476,486 股）、周 K 12 根
    （末根收 10.41、量 286,875,701）、月 K 12 根（末根收 10.41、
    量 850,613,262），四周期末收一致。
  - 东财 push2ex 池（2026-12-18）：涨停 50、炸板 17、跌停 12。
  - 新浪行业板块 49 个（涨幅前三：造纸 +1.61%、酒店旅游
    +1.45%、酿酒 +1.39%）；新浪主力日级 MoneyFlow 3 股
    （600000 净额 +25,520,048 元、300750 +85,036,849 元、
    600519 +760,850,940 元）。板块/主力无对应 326 路由契约，
    只作供数证据，未硬塞路由。
  - 东财 push2/push2his 本机 502/空响应（板块 clist、K 线成交
    额、fflow 主力均取不到），已用新浪替代；K 线成交额因此
    仅末行有新浪报价真实额。
- 正式入口：`createLiveEntryMount`（view 会话、ctx tradeDay=
  2026-12-18、roster 由真实报价/池行构建）→
  `injectRealPayloads` 9 路由（/api/state、quant-picks、
  auction-resonance、intraday-strong、shortline、v6/matches、
  wash-trend、fast-stock-moves/watch、kline；来源标注
  sina/tencent/eastmoney-free adapter-mapped，不冒充后端回包）
  → `dispatchLive` 逐项跑台账唯一 326。映射按契约补齐
  key/name/priceType=close/at/tradeDay/date/volumeUnit=shares/
  amountUnit=CNY/amountMethod=reported；缺失不填零（K 线额
  前 29 行 null、仅末行真实额，不估算）。

## 结果（如实，转完整 0）

- `ok:true` **0/326**；consumed **15**（上批 9 → 本批 +6）：
  FD138、FD140、FD141、FD160、FD161、FD116、FD178、FD182、
  FD196、FD200、FD225、FD229、FD243、FD024、FD025。
  新增 6：FD141（雷达 signal，涨停池首封时刻真实）、FD160/
  FD161（fast-watch name/condition，涨停早封 10 只真实行）、
  FD116（shortline candidates，涨停池 50 行）、FD243
  （wash-trend items，炸板池 17 行）、FD025（K 线 amount，
  末行真实 reported 额 + 其余 null 合契约，上批卡点已解）。
- FD173 undetermined：items 67 行（涨停+炸板）与 totalSignals
  行数派生已供，totalScanned/totalStocks/completeForScope 是
  后端全市场扫描真值，池数据无从得知，不臆造。
- 其余：missing 79、rejected 84、incomplete-denominator 30、
  classified 69、classified-isolated-contract 48、invalid 0。
  rejected 较上批 49 增、missing 较 121 减：注入路由由 5 扩
  到 9 后，部分 owner 从「路由缺失 missing」变为「见载荷但
  缺后端字段 rejected」（ACT/RT/FN 等证据/权限类），非退化，
  是供数面扩大后判定更严的如实结果。
- consumed ≠ 转完整：池成员资格（shortline/wash/fast-watch/
  雷达/三池）未经后端候选真源核验，severity 由连板数派生；
  success/responseVerified 恒 false，acceptance 恒
  not-formally-accepted，正式签收新增 0，326 剩余 326。
- 逐项派发约 25–80 秒（两轮实测），批量入口/缓存问题仍在。

## 本批发现并已在脚本内修正的映射缺陷（未改生产代码）

1. roster 裸代码撞键：上证指数 000001 覆盖平安银行 000001，
   致 FD140/178/182 等串股误判 invalid；roster 只入个股/池行
   后恢复。生产 roster 若同以裸代码为键有同类风险，待主工程
   核（指数应以 sh000001 区分）。
2. 深市报价时刻 16:30 晚于 ctx now=当日 16:00 致 quote.at
   未来 invalid；ctx now 用真实当前时刻后恢复（at 仍在
   tradeDay 内）。
3. observation 缺 `date` 字段致 FD138 invalid，补齐后 consumed
   （与上批 key/name/priceType 同类供数形状问题）。

## 卡点分类（326 剩余）

| 类 | n | 说明 |
|---|---:|---|
| 已 consumed（未转完整） | 15 | 字段真实消费，待后端候选真源/正式入口集成 |
| undetermined | 1 | FD173 后端扫描 coverage 真值 |
| missing | 79 | 后端回包/账本/内键/权限真值未供（lock/config/holdings/push-log/research 等行情喂不到） |
| rejected | 84 | 证据原件/权限 session/权威分母类，见载荷仍拒 |
| incomplete-denominator | 30 | 真实全集行+分母指纹 |
| classified(+isolated) | 117 | 写链隔离/研究后台契约，真实写+回读未验 |

结论：行情类真实供数已扩到当前免费源可达上限（多股五档、
四周期 K、指数、板块、主力日级、三池），B4 行情可喂字段
基本吃满；326 剩余阻断仍在后端回包/证据/权限/写回读，
下一批应以登录会话真实后端回包注入。零新增费用，未合并、
未部署、不签收。
