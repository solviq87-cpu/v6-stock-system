# 40卡组 MD18 独立交易日历+全市场分母组装 / C03 七池契约（2026-12-19）

本地源只 #1149，未推送/未合并/未部署，零新增费用。
新增 `V6_BO/public/nova/muse-md18-calendar-c03.mjs` +
`V6_BO/test/muse-md18-calendar-c03.test.mjs`。

## MD18 独立交易日历（不再样本自证）
- 上证指数 sh000001 + 深证成指 sz399001 日K日期集双源逐日
  对账，一致才建历；不一致/畸形/重复/乱序未判定列差异。
- 实跑 fetchedAt 2026-12-19T15:20:38Z：日历 ready，
  2026-09-04→2026-12-18 共 70 交易日，双源逐日一致。
- 北交所日历未单独取源，bj 样本 bar 对历校验登记（明示）。

## 全市场分母组装
- 合并名册实取 rosterComplete=true，分母 5582
  （沪主板1700/深主板1493/创业板1412/科创617/北交360）。
- 期望 bar 槽位上限 5582×70=390,740（上市前/停牌未扣，
  上限口径明示；逐股真实分母须上市日+停牌日历后端真值）。
- 五号段样本逐股对独立日历审计 5/5 continuous
  （sh600000/sz000001/sz300750/sh688981/bj920002，
  各70根、缺口0、非交易日混入0），审计覆盖 0.09% 如实。
- 差最后一步：全市场5582只逐股日线分片批量补齐审计+
  上市/停牌逐日归因。分母组装≠全市场已补齐，不冒充。

## C03 七池契约
- 七池登记：quant /api/quant-picks、auction
  /api/auction-resonance、intraday /api/intraday-strong、
  wash /api/wash-trend、preseal /api/preseal、shortline
  /api/shortline、matches /api/v6/matches；必填 items/count/
  marketFrozen(布尔,行情冻结≠账户锁定)/snapshotDay，
  成员资格 backend-only。
- validateC03SevenPools 逐池 missing/invalid/ready：
  判定真源拒绝/模拟回包不 ready、count 与 items 不一致
  且无分页 invalid、坏代码计数。外部涨停/炸板/跌停三池
  只作证据登记，不冒充后端七池成员资格。
- 实跑空回包：七池全 missing。差最后一步：后端七池
  成员资格回包（quant/auction/intraday/preseal 全缺，
  wash/shortline/matches 现适配器元数据），回包齐备逐池 ready。

## 验证
- 专项+cards-c1 合跑 9/9；sina-roster-07 4/4。
- real-cards-d 同跑 1 红为并行线 TRADE_DAY TDZ 中间态，
  非本批文件，未擅改，攒批前复跑。
- 口径：countsAsReal=false、signoffDelta=0、转完整 0，
  剩余以中央台账为准（本批开始 320），不虚报。
- 未验：全市场逐股补齐、后端七池回包、真机、盘中。
