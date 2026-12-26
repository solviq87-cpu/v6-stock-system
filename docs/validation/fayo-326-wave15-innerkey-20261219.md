# 326 第15路 C3 内键真值 7 项（2026-12-19）

范围：只改 `muse-p2a-complex52` 内键面 + 自己测试 + 本凭据；
未改中央文件（entry/hub/dispatch-truth/live.html）、未改
`muse-backend-producers` 契约本体、未推送/未合并/未部署/不签收。
转完整 0/326 不变，正式签收 453/1229 新增 0。

## 逐条核对（契约 vs 仓内既有形状）

C3 7 条 = FD004/005/017/091/118/119/261，隔离契约
`muse-isolated-v1`（`muse-backend-producers` P2A7_CONTRACTS）是
#1149 新定内键，非生产后端真值。逐条与仓内旧形状/语义表核对，
冲突登记已机器化为 complex52 导出 `P2A7_INNERKEY_CONFLICTS`
（route/path/contractKeys 派生自 P2A7_CONTRACTS 防漂移，冻结）：

| 编号 | 路由/路径 | 冲突/旧形状 | 处置 |
|---|---|---|---|
| FD004 | /api/diag backoff | 语义表称含退避原因/下次重试（reason/nextRetryAt），契约无 reason 键 | reason 只登记 unknownKeys，不作退避原因消费；旧形 needs-backend |
| FD005 | /api/diag dayGuard | 旧夹具仅 {tradingDay:YYYY-MM-DD} 单键，diagView 通用展开无内键依据；契约 7 键 yyyymmdd | 单键形 needs-backend+missingFields 明示；reader 容忍带横线日期归一，生产者产 yyyymmdd |
| FD017 | /api/push-log result | 行形 {id,status,channel,ts} 与 deliveryStatus/receiverConfirmed 语义 ≠ 详情契约 {kind,noticeId,receiptState,deliveredClaimed} | id/status 登记 unknownKeys；列表行不冒充单条回执，受理≠实收 |
| FD091 | /api/research/evidence-workbench result | 旧形 {mode:templates,templates[]} 无 templateCount（FD092 行形）；mode 枚举与 evidenceUrl 一致 | 缺 templateCount needs-backend；gaps 形须 code/gaps/gapCount/gapsComplete 齐备 |
| FD118 | /api/shortline timing | 旧夹具 timing{generatedAt}、语义表称含生成/扫描时点；契约认 observedAt/phase/sessionOpen | generatedAt 不别名映射为 observedAt，登记 unknownKeys 后 needs-backend |
| FD119 | /api/shortline cycle | 旧夹具 cycle{round}、语义表称含周期/轮次；契约认 stage/breadthUpRatio/sampleSize 等 | round 不映射为 stage，登记 unknownKeys 后 needs-backend |
| FD261 | /api/config investmentAssistant | p3a58 提议内键/p3a69 本地后端仅 {enabled:boolean}，configView 原值透传无内键校验；契约 5 键 | 单键形 needs-backend+missingFields 明示 |

统一处置：旧形状一律 needs-backend 不消费、不别名映射；
生产真值与隔离契约冲突则 7 条整组移 E3 重算（协调表口径），
确认前不转完整、不计签收、countsAsReal 恒 false。

## 本路修复（内键面三处假正常/证据不一致）

1. needs-backend 行 issue 此前原样用双读 note，无契约外键时为
   「内键合契约」，与状态矛盾冒充已合契约。现 issue = 缺键清单
   （problems）+ 契约外键冲突登记 + 待真回包样本/整组移 E3 口径；
   证据新增 `missingFields` 明示缺哪些契约内键。
2. 旧形状早退路径证据缺 dated/tradeDay 键（FD118/FD119），
   现统一 `dated:false/tradeDay:null`，不让缺键被读成已判定；
   全部 7 条证据统一带 `truthStatus:
   isolated-contract-unconfirmed`。
3. FD004/FD005 的 null 此前走通用对象分支：证据 {} 无契约标注
   且绕过 snapshot 守卫（旧快照 backoff=null 仍 ok-null）。现
   7 条 null/非对象全走契约面：ok-null 带契约/null 语义/生产
   真值待确认标注，旧快照记 stale，非 null 契约 5 条 null 记
   invalid 且不回显原值。

未改判定口径：契约全形仍只记隔离 consumed
（success/responseVerified 恒 false）；FD005/118/119 无可信
tradeDay 仍 undetermined；敏感键在场整条 invalid、值不回显。

## 测试

- 自己测试 `muse-p2a-complex52.test.mjs` 新增 4 条（冲突登记
  同源不漂移、旧形状逐条 needs-backend、null 契约面/旧快照、
  敏感值不回显）：11/11 通过。
- 关联回归（internal7-date-coverage、p2a45-date-coverage、
  p2a52-card-candidate、64-adjudication、backend-producers
  + 本测试）：50/50 通过，fail/cancelled 0。
- `muse-p2a-producer-feed.test.mjs` 同期 2 条失败（FD182 旧
  quote deepState、FD138/FD024 模块5 供数），属并行路正在改
  `muse-p2a-producer-feed.mjs`（文件 mtime 与失败同期），非
  C3 内键面，未越界改动，待该路收口后中央复跑。
- 未跑全量，待中央攒批统一全量+CI（串行推送防限流）。

## 剩余/阻断

- 真值型阻断（开发侧不可自产）：7 条生产内键真值未确认，
  须主工程/后端真回包样本逐条核对；冲突整组移 E3。
- 旧形状样本（generatedAt/round/reason/{enabled} 等）若确为
  生产真形，须中央裁决改契约，不得前端别名映射洗白。
- 登录真实回包逐卡、正式入口集成、盘中、真机、签收归中央/
  主工程；本路不自报转完整（326 仍 0 转、剩余 326）。
