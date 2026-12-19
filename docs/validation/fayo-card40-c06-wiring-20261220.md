# 40卡下一批 C06 amount接线（2026-12-20）

本地源只 #1149，未推送/未合并/未部署。剩余308不变，转完整0，签收453/1229新增0，responseVerified 0/40。

## 落地
- `muse-card-c06-amount.mjs` 此前已建未进整批，现接线 `runBatchD`：同花顺公开日线单源隔离取数（失败登记 `c06AmountError` 不崩整批），`enrichRouteTableD` 逐行双源交叉补历史成交额，回执透传 `c06Amount{filled,skipped,countsAsReal:false}`。
- 根因修复：整批 K 线量来自腾讯手×100，与真实股数差≤100股（1手舍入，600000末行差14股），原精确相等把59行全误杀 volume-mismatch；容差改1手，超容差仍不补（反例量差200股仍拒）。
- `dataQuality.quoteAt` 契约类型为 null，原供毫秒被判 invalid；改供契约 null（ok-null），真实报价时点另以 provenance 呈现，不冒充 valued。

## 新鲜复跑（2026-12-20 01:00 CST，tradeDay 2026-12-18）
- valued 111/missing 179/undecided 7（297实例），较110基线+1；真达8卡 C01/C02/C03/C05/C06/C07/C17/C38，全指标仅C05。
- C06 22/25→23/25：amount 59行补齐 skipped 0（末行原有 reported 不覆盖），仅差 paperHidden 登录回包 + quoteAt 契约null。
- 两融沪市真实（融资余额1152846083868），深市12-18仍未出（subname空、recordcount 0，实探非参数问题）不借旧日，errors=[szse:empty-or-date-mismatch]；sourceErrors=[]，广度5582/5582。
- 裁决：真正完整0、离线组装完成1、组装中7、外部登录14、待供数18。

## 验证
real-cards-d + card-c06-amount 合跑12/12 pass（含新增接线回归：交叉补额、量不一致行不补、quoteAt null、入参不改）。

## 差最后一步/外部
C06 paperHidden 登录 `/api/analyze` 回包；同花顺公开接口授权未明示 countsAsReal=false 另计；登录真实回包逐卡、18卡真值、深市两融同日、盘中、真机。候选0新增，不自报销账。

> 历史标注（2026-12-20 307口径防重门滚动复核）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307，307=ready100+blocked207），不得以本文 308/309 作现行分母/重复销账。
