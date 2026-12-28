# 加速批-批量验收1/6：归档17+handler5 共22号（2026-12-20）

> 只 #1149 本地源，未推送/未合并/未部署、不介入 #1148、零新增费用，
> 工作台不写仓库。公共底层只读，本批只落本组凭据+明细 JSON，
> 未改中央台账（滚动批量裁决统一登记，避免并行冲突）。
> **本批新增验收转完整 0、销账 0，剩余 307 不变，
> 签收 453/1229 新增 0**，countsAsReal=false。

## 分组口径

ready101 现行口径已更新为 ready100（C31 已销，台账 §15：
307 = ready100 + blocked207；100 = 解锁78 + 归档17 + handler5）。
本组取 ready100 中非解锁78 的首组 22 号统一验收：
归档17（ACT01/02/03/06/07/08/09/10/12/13、UI07、80.i、OUT01、
REPORT01/02/07/12）+ handler5（C03/C04/C22/C37/C39）。
解锁78 由其余验收组覆盖，本组不重复计数。

## 同一次运行统一采集（实跑）

- `archive17Handler6Reconcile()`：ok=true，issues=[]，
  22 与解锁78 拼满 ready100 不重不漏，C31 已销不入包。
- `buildArchive17Handler6Pack({})` 无外部证据实跑：
  candidateFrozen=22、evidenceCompletePendingCentral=[]，
  逐号缺口见明细 JSON
  `fayo-batch-accept1-archive17-handler5-20261220.json`。
- 关联专项合跑 24/24 pass（archive17-handler6、local-next101、
  q3-archive-kit、c1-extractor-consume、c1-ledger-handler），
  含自报/fixture/本地隔离冒充原件拒绝、未知/已销号登记 issues
  等原反例。已实现直接验收，未重复开发。

## 逐号结论（差最后一步，均为外部条件）

| 组 | 号 | 缺什么 |
|---|---|---|
| ACT12 | ACT01/02/03/06/07/08/09/10/12/13、UI07、80.i | 原始记录归档注入（正式入口实跑/真实回包）→ 生产者复跑 |
| OUT01 | OUT01 | 包哈希绑定 + 回退实测记录 → 生产者复跑 |
| REPORT4 | REPORT01/02/07/12 | 原始归档行 → 复算复跑；REPORT01 另加底层体检真实回包（issues=40 未清） |
| handler5 | C03 | 后端七池成员+分母+分页回包入账（quant 无公开等价，公开六池替代须中央改名裁决）→ dispatchLive 复跑 |
| handler5 | C04 | 后端竞价冻结信号档案+下一交易日覆盖入账 → dispatchLive 复跑 |
| handler5 | C22 | 后端 backtest 启动/result/停止回读入账（本地引擎已实跑，任务归属须后端回包）→ dispatchLive 复跑 |
| handler5 | C37 | decision-center 首次提示凭据+分母/入选到账入账 → dispatchLive 复跑 |
| handler5 | C39 | preferences/delivery/history 后端回包入账（送达回执须真实通道）→ dispatchLive 复跑 |

缺口汇总：archive-original 12、producer-rerun 13、
report-archive-original 4、recompute-rerun 4、
dispatch-live-rerun 5，其余专属槽各 1。
本地预检/复算/提取器 ready/本地引擎执行均不替代原件与后端真值，
不虚假销账。handler5 本地组装面（muse-handler5-assembly）
逐号外部最后一步与上表一致，本地执行不消除。

## 条件到账后复跑顺序

原件/真值逐槽填入 `buildArchive17Handler6Pack`
（{condition,status:provided,source,at,ref,hash}，不含敏感值）
→ 齐备号 evidence-complete-pending-central 送中央滚动批量裁决
→ 销账逐号登记台账，不整包扣减。未验：归档原件、REPORT 原始行、
handler 后端回包、正式入口、盘中、真机、飞书实发。
