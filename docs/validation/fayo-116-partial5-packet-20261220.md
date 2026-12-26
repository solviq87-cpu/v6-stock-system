# 116下一批 partial5中央裁决材料包（2026-12-20）

本地 #1149，未推送/未合并/未部署，零新增费用。
116与309交集0：转完整0，剩余309不变，签收新增0。

## 背景
116 complete现9（C02/FN084/REVIEW01/02/03/04/05/06/07）。
公开14新鲜实取14/14源失败0，审计ready5/partial9/
missing102（空routeTable口径）；partial9中REVIEW02-05
已中央裁决，剩余公开partial5=C05/C06/EV13/R04/R05，
字段齐missing/conflicts空，唯一阻断规格封顶partial。

## 材料包
- 新模块 `muse-116-partial5-packet.mjs`
  `adjudicatePartial5(supply,cross)`：逐号语义校验+
  第二源交叉，产candidate-public-caliber待中央裁决，
  不自行转完整。
- 实跑（目标日2026-12-18，第二源新浪报价新鲜实取
  浦发银行10.41@12-18 15:34:58）：**候选5/5**
  - C05 搜索命中600000名称与第二源一致、代际一致
  - C06 日K30根OHLCV合法递增、末根12-18收10.41=
    第二源
  - EV13 分时48点递增、末点12-18价10.41=第二源
  - R04 scanned=total=5582全A含科创/北交、批次日一致
  - R05 claimedStale实算一致、生成日=目标日
- 空供数反例候选0；串日/交叉不一致/假新鲜逐号不候选。
- 明细 `fayo-116-partial5-packet-20261220.json`。

## 同类根因修复
- 并行线 `muse-c1-extractor-consume.mjs` 重复import
  payloadRejection致116审计链文件级崩溃，已删重复行。
- R05 claimedStale/staleThresholdSec规格字段被判定
  真源stale词表误杀，窄豁免两键（本模块实算复核），
  其余键照常；模拟标记补simulatedMarker双门
  （单门不拒{simulated:true}实测）。

## 验证
专项 partial5 4+closure116 4+public31 6+
internal-truth-unlock 2 = 16/16 pass。

## 中央二选一
A 裁决公开口径可替代（同REVIEW02-05先例，恒标
adapter-mapped/countsAsReal=false，每次运行候选门+
第二源交叉全过否则回落）→116 complete 9→14；
B 不裁决→后端同形状供给过同门后转完整。
未验：中央裁决、盘中、真机、CORS实点。

> 历史标注（2026-12-20 扫改）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307），不得以本文 308/309 作现行分母。
