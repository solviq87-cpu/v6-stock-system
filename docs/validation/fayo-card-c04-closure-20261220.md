# 40卡下一卡 C04 竞价复盘闭环（2026-12-20）

本地源只 #1149，未推送/未合并/未部署，**剩余307不变**，
转完整0，签收453/1229新增0，零新增费用，工作台未写仓库。

## 选卡依据
组装中7卡（C01/C02/C03/C06/C07/C17/C38）均已有卡级
闭环/裁决材料；待供数18卡中 C04 此前公开证据
null/missing，原始规格（semantics-423 C04）：
code/auctionDay/frozenSignal/nextTradingDay 必填，
checks=codeMatch、dateOrder:auctionDay<nextTradingDay，
标题「同代码与竞价日核对冻结信号、日线字段和下个
交易日，缺档显示原因」。contract18 6字段全 backend。

## 落地
- 新模块 `muse-card-c04-closure.mjs`：
  `adjudicateC04` 冻结信号须首封<=09:25:00 竞价时段、
  auctionSealed 严格 true、fromPool zt/zb、代码与复盘
  代码一致（codeMatch）、竞价日<下个交易日（严格真实
  日期）；同代码日线须含竞价日 bar 与下个交易日 bar
  且为序列紧邻两根（中间有 bar 即非下个交易日），
  冻结行价与竞价日收盘交叉（容差0.005）、竞价日最高
  不超涨停价；outcome 只作本地派生（次日开盘跳空/
  收盘相对竞价日收盘，derived=true），不冒充后端
  outcome。缺档（无冻结信号/无日线）必须显式
  missingReason 且只判 last-step，无原因缺档整包拒，
  齐备却带缺档原因判自相矛盾。齐备只判
  candidate-public，complete 恒 false。
- `runC04Closure` 真实取数：竞价日七池证据 auction
  成员（源 complete 才供冻结信号），首只成员同代码
  日线腾讯主/新浪兜底，来源如实标注。

## 真实实跑（2026-12-20 01:24 CST）
- 候选日：auctionDay=2026-12-15 竞价成员4只
  （002467/000715/605580/600396，源完整），首只
  002467 二六三首封92500、fromPool=zb、冻结价6.15、
  涨停价6.37；腾讯日线竞价日 bar 开/高6.37、低5.93、
  收6.15（与冻结价交叉一致），下个交易日
  2026-12-16 紧邻 bar 开6.06、收6.77，派生
  outcome 次日跳空-1.4634%、次日收盘+10.0813%，
  status=candidate-public，missing=[]，poolErrors=[]。
- 缺档日：auctionDay=2026-12-16 竞价成员0只，
  missingReason=「2026-12-16 无首封<=09:25:00
  竞价封板成员，冻结信号缺档」，status=last-step，
  不填零不候选。

## 验证
C04专项4 + C38 4 + C01 3 + C02 2 合跑13/13 pass，
含串码/时序倒置/首封超竞价时段/模拟/缺档无原因/
缺档有原因/齐备带原因矛盾/非紧邻 bar/价交叉不一致/
超涨停/串股 bar/假日期原反例。架构门禁13/13 pass。

## 差最后一步/外部
/api/auction-log items、/api/auction-review
code/date/signal/outcome、/api/review-detail
missingReason 登录真实回包逐字段核对；竞价共振口径
与竞价量未知（首封证据不冒充共振资格）；中央裁决；
盘中、真机未验。C04 不单独减少307，销账以中央台账为准。
