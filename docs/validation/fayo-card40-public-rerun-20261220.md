# 40卡公开源复跑验收（2026-12-20）

本地源只 #1149，未推送/未合并/未部署，剩余309不变，转完整0，签收453/1229新增0。

## 根因与修复
- 首跑整批 TimeoutError。逐端点探针：新浪报价/K/板块/MoneyFlow、东财涨停池、腾讯K、上交所两融均200；腾讯 `qt.gtimg.cn` 报价与 `proxy.finance.qq.com` 榜单均15s超时。
- 根因：`fetchSupply` Promise.all 无隔离、cards-B 腾讯逐码无超时、runBatchD 扫描失败整批抛错，单源故障拖死40卡验收。
- 修复：fetchSupply 单源 allSettled 隔离+`sourceErrors`登记（缺失空供不填零）；cards-B 三处加超时隔离；runBatchD 扫描降级 scan=null 如实登记，广度/search缺失不冒充，焦点股价格不一致仍停供。

## 新鲜复跑（2026-12-20 00:32 CST，tradeDay 2026-12-18）
- 成功完成：valued 100 / missing 191 / undecided 6（297实例），真达8卡 C01/C02/C03/C05/C06/C07/C17/C38，全指标仅C05，responseVerified 0/40。
- 降级如实：sourceErrors=[tencent-quote TimeoutError]，scan total=null TimeoutError；较基线110有值少10（upRatio等扫描/腾讯交叉字段），未用旧数据补。
- 裁决不变：真正完整0、离线组装完成1（C05差登录`/api/search`回包）、组装中7（C01 13/27、C02 13/20、C03 17/65、C06 20/25、C07 3/21、C17 13/20、C38 16/28）、外部登录14、待补契约18。
- 两融沪市2026-12-18真实（融资余额1152846083868），深市null不借旧日；searchItems 4（扫描降级）。

## 验证
real-cards-d+real-batch-a 专项合跑 pass（6 tests + batch-a all passed）。

## 差最后一步/外部
腾讯源恢复后同命令复跑回110基线；登录真实回包逐卡、18卡字段真值、深市两融同日、盘中、真机。候选0新增。

## 腾讯源恢复复跑（2026-12-20 00:43 CST）
- 腾讯裸域 qt.gtimg.cn / proxy.finance.qq.com 本机仍超时；报价改走 UTF-8 镜像 web.sqt.gtimg.cn/utf8（实测200/1.3s，字段同构）：batch-a fetchSupply、cards-b（逐码串行改单请求批量拆行）、quote-backup 三处切换，sourceErrors=[]。
- 腾讯榜单无镜像仍 TimeoutError；广度改新浪 hs_a 全册名册兜底（5582/5582，涨1631/跌3725/平226，upRatio 29.2189），来源/范围如实标注 sina-hs_a，不冒充腾讯扫描；search 载荷5581行（1只零价停牌行剔除登记 excludedZeroPrice，不填价）。
- 复跑回基线：valued 110 / missing 179 / undecided 8，真达8卡 C01 14/27、C02 14/20、C03 21/65、C05 5/5、C06 22/25、C07 3/21、C17 14/20、C38 17/28；真正完整0、离线组装完成1（C05差登录回包）、组装中7、外部登录14、待补契约18，responseVerified 0/40。
- 验证：real-cards-d/b + real-batch-a/c 专项合跑14/14 pass。剩余309不变，转完整0，签收453/1229新增0。差最后一步不变：登录真实回包逐卡、18卡契约、深市两融同日、盘中、真机。

> 历史标注（2026-12-20 扫改）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307），不得以本文 308/309 作现行分母。
