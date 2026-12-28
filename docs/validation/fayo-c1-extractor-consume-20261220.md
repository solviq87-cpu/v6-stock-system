# C1提取器消费账本建设（2026-12-20，剩余309，只#1149本地）

中央复裁（fayo-central-c1-algo6-re-ruling-20261220.md）解除条件1：
owner提取器消费账本载荷，dispatchLive六号同日实测转ready/partial
如实，空账/串日反例仍missing，永久回归钉死。

## 根因
正式入口此前把账本原始样本直喂 supplyById，样本形状≠提取器
形状：C22缺claimedStopped、C39缺historyShownEmpty/
deliveredClaimed（生产者已算出未带入样本）、C31 cacheState='ok'
不在提取器枚举（MaterializedCache get status）、C37 arrived语义
冲突（账本=分母到账<=denominator，提取器=入选到账<=selected）、
生产者day=YYYYMMDD提取器不认。六号恒missing/conflict。

## 落地
- `muse-c1-extractor-consume.mjs`：`translateC1LedgerPayload`
  账本行经生产者判定翻译为提取器载荷（日期归一、C31 ok->hit
  仅回读成立否则unknown、C37 arrived隔离为ledgerArrived不冒充
  入选到账、负声称字段标注producer派生、拒绝信封不翻译）；
  `consumeC1Ledger` 同日逐号读账->翻译->dispatchP1a实派登记
  消费账（指纹/derivedFields/state/missing/conflicts）。
- `muse-live-entry.mjs`：dispatchLive C1六号改喂翻译载荷；
  新增只读面 `c1ExtractorConsume(day)`。
- `muse-c1-algo6-candidate.mjs`：runC31Local源头映射
  ok->hit/missing->miss。

## 实测（正式入口edit入账2026-12-18样本，dispatchLive同日）
- C22/C31/C39 提取器 ready（ok恒false，外部剩余未消）；
- C03 missing（七池denominator未供）、C04 missing
  （frozenSignal/nextTradingDay未供）、C37 missing（arrived
  入选到账未供，不再conflict假判）。
- 空账/串日 consumed=0 全missing不假绿。
- 验证：c1四专项+live-entry合跑21/21 pass。架构门禁本批
  模块已接判定真源；合跑时门禁红项为并行线新模块
  muse-industry-annual-segment-pilot 弱ok判定，非本批。

## 口径
countsAsReal=false、converted0、signoffDelta0，剩余309不变，
签收453/1229新增0。解除条件1已齐；条件2逐号真值（C03七池
成员分母分页/C04冻结档案/C22任务停止回读/C31六路由逐项/
C37首次提示凭据/C39 preferences-delivery-history）仍缺，
待齐备同包复裁，不自行销账。未推送/未合并/未部署，零新增费用。

> 历史标注（2026-12-20 扫改）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307），不得以本文 308/309 作现行分母。
