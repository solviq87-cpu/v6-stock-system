# 40卡本机记录喂入（2026-12-20）

本地源 `~/workspace/fayo-frontend-wiring-src`，只 #1149，
未推送、未合并、未部署、不签收，零新增费用。剩余 309
不变（本批转完整 0，签收 453/1229 新增 0）。

## 缺口与落地

此前正式页逐卡校验只给 `supplyCard18Expanded` 传
now/storage/selected，本机组（C10/C20/C22/C26 观察/
C27/C28/C29/C30/C31/C39）页面零喂入，扩供模块备好
也无真记录到达。本批新增
`V6_BO/public/nova/muse-card-local-records.mjs`
`collectCardLocalRecords(sources)`，正式页 btnCard
逐卡校验接线，证据行明示喂入/未喂逐组及原因。

页面真记录喂入（缺记录整组不喂、不填零）：
- C31.scan：coreScanBridge 真扫描轮次
  scanned/missing/expected + 观察池候选真代码；
- C30.completeRun：扫描轮次 progress=scanned/expected
  自算 + publishedAt 真时点；
- C26.observations/archiveCheck：观察池候选真行
  （signal=false 观察非信号）、选中股历史归档 query
  真存在性；
- C39.assistant/history：主题真偏好、飞书挂载真状态
  （恒 not_sent 不冒充已实发）、运行模式、历史归档
  分区真清单；
- C21/C32.agent：configured=false/oosValidated=false
  如实，capabilities 只列页面真挂载面，model 不喂。

不跨语义冒充：隔离模拟回放（假设账）不喂 paper 双账、
账本26 不喂 paper ledger、历史归档不冒充 disk-scan、
六形态目录不编 sampleSize/version/calibrated。
C10/C27/C28.paper、C20.strategy、C22.backtest、
C29.strategy36Catalog 页面无真源，只认宿主注入
`window.__FAYO_CARD_LOCAL_RECORDS__`（同 internal22/
direct11 口径），注入仍过扩供模拟标记/未来时点整组
拒绝；宿主 agent 只补声明字段，宿主 local 只补
memoryUpdatedAt，不覆盖页面真记录。

根因修复：扫描快照含 `complete:false` 合法状态字段，
整包过判定真源 `payloadRejection` 会误杀整组
（coverageComplete 前例）；收集器改为先抽计数/时点/
候选行逐项校验，history/feishu/ledger 摘要同理只读
标量字段。专项夹具含 complete:false 永久回归。

## 实跑证据

- 页面同款模块实例（liveEntry mount + 历史库 + 主题，
  无扫描轮次/无归档分区空态如实）：喂入 3 组
  （C26.archiveCheck、C39.assistant、C21/C32.agent），
  未喂 8 组逐组登记原因；99 字段 valued 5→11
  （C21 2/5、C26 3/12、C32 1/4、C36 2/2、C39 3/5），
  responseVerified=false。
- 专项合跑：card-local-records 4 + card18-public-expand
  3 + architecture-convergence 13 = 20/20 pass；
  live-formal-entry 2/2 pass。含真记录增益、无真源
  不跨喂、空页面不假绿、宿主注入喂入、模拟标记整组
  拒绝、拒绝信封宿主整体不喂。

## 差最后一步/外部

宿主注入真实 paper/strategy/backtest/strategy36 记录
或登录后端回包逐卡（C10/C20/C22/C27/C28/C29）；
扫描轮次/观察池须盘中或手动扫描真跑后喂入增益；
真机、盘中、中央裁决/攒批推送。喂入≠后端回包，
不计签收/销账，剩余 309 不变。

> 历史标注（2026-12-20 307口径防重门滚动复核）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307，307=ready100+blocked207），不得以本文 308/309 作现行分母/重复销账。
