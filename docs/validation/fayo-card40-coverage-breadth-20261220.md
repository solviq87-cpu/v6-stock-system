# 40卡下一批 coverage/广度口径修复（2026-12-20）

本地源只 #1149，未推送/未合并/未部署。剩余307不变，转完整0，签收453/1229新增0，responseVerified 0/40。

## 根因
- `enrichRouteTableC` 把 `completeForScope` 硬编码 false（腾讯 aStock 窄范围假设）。runBatchD 扫描已切新浪 hs_a 全册兜底（5582/5582 含科创/北交），仍供 false，被字段语义「布尔（恒 true 契约）」判 invalid，C03 白丢 1 字段且 coverage 声明与实际 scope 自相矛盾。
- `summarizeScan` 广度分母只剔 changePct 空行，零价停牌行计入平盘稀释 upRatio，与 C 组名册广度（价>0 才计）口径不一致：1631/5582=29.2189，剔 1 只零价后 1631/5581=29.2242。

## 修复
- `completeForScope` 按扫描范围派生：仅 `fullScope=true`（新浪全册）且 scanned=total 且池行全在名册内才 true（同 `enrichCoverageD` 既有口径，指 adapter 名册扫描完整）；腾讯窄范围恒 false，池行出册回落 false。`liveCertified` 恒 false，`coverageSegments` 随供。runBatchD 全册兜底传 `fullScope/segments`。
- `summarizeScan` 广度只数价>0 且涨跌幅有限行，新增 `excludedNoPrice` 明示剔除数；breadth 与 runBatchD 回执透传 `sampleSize/excludedNoPrice`。

## 新鲜复跑（2026-12-20 01:1x CST，tradeDay 2026-12-18）
- valued 111→**112**/missing 179/undecided 7→6，真达8卡，全指标仅C05；C03 21→**22/65**（completeForScope 转 valued，nextCursor ok-null 如实未判定）。
- 广度 5582 全册：涨1631/跌3725/平225，有效样本5581、剔零价1，upRatio 29.2242；腾讯榜单仍 TimeoutError 如实登记。
- C06 23/25（amount 补59行）、两融沪市真实深市未出不借旧日、bSupplyGaps=[]。裁决真正完整0、离线组装1、组装中7、外部登录14、待供数18。

## 验证
real-batch-c + real-cards-d + cards-c-group 合跑20/20 pass（新增：零价剔分母、全册 true、池行出册 false、窄范围 false）；架构门禁13/13。

## 差最后一步/外部
C03 余缺 quant/auction/intraday/preseal 池成员资格后端真源、matches hit id/text 后端规则命中、shortline timing/cycle 形状未定；C01/C02/C17/C38 余缺 snapshotSchemaVersion/sessionRole/closeSession/configRevisionHint 后端快照真值；登录真实回包逐卡、深市两融同日、盘中、真机。候选0新增，不自报销账。
