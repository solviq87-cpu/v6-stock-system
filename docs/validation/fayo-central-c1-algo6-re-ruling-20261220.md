# 中央复裁 C1算法6号（2026-12-20，剩余309，只#1149本地）

复裁对象：账本handler建设（fayo-c1-ledger-handler-20261220.md）+
真实样本入账+正式入口实测（fayo-c1-real-sample-20261220.md/.json），
对照首裁解除条件（fayo-central-c1-algo6-ruling-20261220.md：
#1149内建账本存储+handler供数、真实样本写入→回读一致、
串日/旧日期反例拒绝、空账如实缺失、正式入口同日实测）。

六号 C03/C04/C22/C31/C37/C39 均在309内（台账C1-P1A17已接可达层），
未销账过，无重复计数。独立复跑专项10/10 pass（real-sample 3 +
ledger-handler 4 + algo6候选 3）。

## 已满足（机制层）
- 账本存储+handler供数已建：append-only、指纹校验、写入→回读
  一致、同日供数、串日supplied 0、空账supplied0/missing6不假绿。
- 正式入口同日实测：edit会话入账6/6 ok+readbackOk、view会话
  入账拒绝零落账、同日供数5/6（C04 partial）。
- 公开三池50/17/12、新浪600000日线、80日交易日历真实取数，
  授权未明示恒标注，countsAsReal=false。

## 逐号裁决：销账0
机制通 ≠ 语义真值到账。入账样本逐号核对（JSON明细）：
- C03机会池七池：七池全部unpublished、codes空、denominator 0、
  paging null，membershipSource=backend-only-unsupplied。空池
  入账回读一致只证明账本机制，后端七池成员资格+分母+分页
  回包仍缺，外部三池仅证据字段不替代。
- C04竞价复盘：archiveState=missing、frozenSignal null、下一
  交易日未覆盖，producer undetermined/partial。竞价冻结信号
  逐股回包仍缺，不以日线OHLC冒充。
- C22历史回测：taskId为本地生成、status=completed-local-replay，
  非后端backtest启动/result回包，任务归属/停止回读仍缺。
- C31缓存磁盘：本地缓存真实写→回读执行成立，是六号中最接近者；
  但样本仅scanState/cacheState/persisted/writeConfirmed/readbackOk
  汇总字段，cache-scan/ledger、disk-save/scan/ledger、
  history-refresh六路由逐路由写入确认+回读证据未逐项入账，
  且dispatch owner未消费（见下）。差最后一步，不销账。
- C37决策中心：selected50/rejected12/pending17/denominator79
  系公开三池计数改名，decisionId/batchId本地生成，非
  decision-center+pick-review首次提示凭据/分母到账账本。
- C39投资助手：mode=preview、historyAvailable=false、
  historyCount null，preferences/delivery/history回包仍缺。

## 共同阻断（决定性）
dispatchLive六号owner（p1a-dispatch）仍missing/conflict：
账本供数面已通，但owner提取器未消费账本载荷。按五条件
「接线可达、标题语义逐项实现」与backend10先例（入口可达+
调度干跑留痕+原反例复跑），派发面未通不销账；供数supplied
5/6是账本层状态，不等于编号判定通过。

## 解除条件（逐号，不推主工程）
1. owner提取器消费账本载荷，dispatchLive六号同日实测转
   ready/partial如实（空账/串日反例仍missing），永久回归钉死。
2. C03七池真实成员+分母+分页入账（后端供数或#1149内生产者
   真实产出，unpublished空池不算）；C04冻结信号档案入账；
   C22任务启动/result/停止回读入账；C31六路由逐路由写入
   确认+回读逐项入账；C37首次提示凭据+分母到账入账；
   C39 preferences/delivery/history入账。
3. 齐备后同包复裁；公开池授权未明示恒标注，countsAsReal=false。

## 结论
销账0，剩余309不变，签收453/1229新增0。未推送/未合并/未部署，
零新增费用。C31列差最后一步（六路由逐项证据+提取器消费），
其余五号候选冻结待真值入账。

> 历史标注（2026-12-20 307口径防重门滚动复核）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307，307=ready100+blocked207），不得以本文 308/309 作现行分母/重复销账。
