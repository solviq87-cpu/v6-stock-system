# 根因 A：backend10 十项接 dispatch-truth/hub/live-entry 真实调用链（2026-12-19）

范围：R01 R02 R03 R10 R11 R13 R16 R19 R23 SYS50。本地源 #1149，
无 git、不推送、不合并、不部署、不签收。复用
`muse-p1b-backend10-isolation.mjs` 既有实现，未新增独立模块。

## 根因（实测，非登记口径）

接手时 owner 登记已由中央共享接线完成（dispatch-truth
integrated 唯一 owner/分支 `p1b-backend10-isolation`，union
741、integrated 692），但执行链仍断三处，10 条实际只是隔离登记：

1. hub 同步派发恒 `classified-isolated-contract` 不执行；隔离
   执行入口 `dispatchP1bBackend10Isolated` 无任何调用方供给
   单实例+ctx（全仓零调用供给）。
2. live-entry `dispatchLive` 只透传 now/tradeDay/roster，
   backend10 实例/身份到不了 hub；候选页无实例、无供数翻译，
   已取回包路由表喂不进 backend10。
3. 隔离模块内 `OWNER_NULL_GAP` 登记与实测漂移（仍写 owner
   null/hub undecided），专项漂移测试失败（81≠71）。

另：hub 原串项守卫套 p3a 写链 edit-only 口径，view 会话读
R01/R02 也被拒；真实 quote observation 无 pct 字段，R01
seed 恒缺 pct 被拒；候选页 `/api/state` 只给 sessionRole、
无 accountId，严格 account 身份下候选页一条都执行不了。

## 本批改动（只改相关文件+测试+本凭据）

- `V6_BO/public/nova/muse-integration-hub.mjs`：backend10 分支
  宿主供给 `opts.backend10` 单实例时真执行（顶层串项 id 拒绝，
  身份一致性由隔离层判定，view 读合法）；无供给只贴契约并
  明示 `supplyMissing`。路由表载荷供数翻译（已证形状才供）：
  R01 池 `items[].currentCardObservation.quote` seed 原中心后
  回读（target 宿主指定或首个 seed 样本并标注 basis）、R02
  `/api/state opportunityRadar.items`（须 id+code+type+at，
  无 id 跳过计数）seed 后复用读、R03 roster（ctx，标注非权威
  全名册）+`/api/v6/matches` 入队（仅 edit）后状态复算
  （不拿 totalScanned 冒充逐股完成）、R13 `/api/kline rows`
  作 input.bars、R19 `marketClock.day` 作信号日、R11 以已证
  receiver 路由核 handler 注册（快照不冒充 handler）。手动
  粘贴路由表（supplySource=manual）不 seed，防自贴自证。
  结果带 `executed/supply/identityTier`，countsAsReal 恒 false。
- `V6_BO/public/nova/muse-live-entry.mjs`：mount 持有单实例
  （宿主 `backend10` 实例或 `backend10Config` 自建一份，状态
  跨 dispatchLive 保留，R13 run 供 R16）；`dispatchLive` 经
  dispatchByTruth 透传实例+可信 ctx（`getBackend10Ctx` 或
  ctx.accountId/sessionRole，载荷自报不采）+supplySource；
  `clearRealPayloads` 重置自建实例（旧身份队列/证据/run 不
  串新会话，宿主实例如实标 hostOwned 不冒充已清）；
  `backend10Summary()` 只报供给面/计数。
- `V6_BO/public/nova/muse-p1b-backend10-isolation.mjs`：中央
  接线登记更新（owner=integrated、hub 执行口径、remainingSupply
  清单，旧导出名保留防断裂）；身份两层级如实分列并在结果标
  `identityTier`：account（accountId+role）/session-role
  （宿主服务端 sessionRole，仅非私密条目，R10 恒须 account，
  不合并多账号证据，role 与 sessionRole 不符拒绝）；R01 pct
  可缺记 null 不填零，原中心缺 pct 时声称 pct 拒绝。
- `V6_BO/public/nova/muse-candidate.html`：mount 供
  `backend10Config:{}`+sessionRole 身份（无策略/日历/handler/
  套件供数如实 missing，不在本页编造）；结果区展示
  执行/身份层级/供数 seeded/缺供数。
- 测试：`muse-p1b-backend10-isolation.test.mjs`（漂移分布
  81/20/0、身份层级/pct）、`muse-live-entry.test.mjs`
  （候选供数全链、手动不 seed、view 口径、无供给 classified、
  全供给 10 条闭环）。

## 证据（合成回包/config 只证调用链，不计真实）

- 候选供数链（sessionRole+已取路由表，config 空）：
  R01/R02/R03 `isolated-ok` 且 executed=true、seeded=1、
  identityTier=session-role、live ok=false（隔离不假绿）；
  R10 rejected（无 accountId）、R11/R13/R16/R19/R23/SYS50
  missing 并给出确切缺供数原因——真执行到 handler 后如实
  缺失，不再是 classified 贴标。
- 全供给链（宿主 config：交易日历/六 evaluator/原雷达
  handler/回归套件 + account ctx，均为合成）：10/10
  `isolated-ok` 闭环，含 R13 runId→R16 共振复算、R10
  put/read、R11 实际调用回读 sampleId、R19 排期+tick、
  R23 实际执行套件、SYS50 逐模块 verdict 导出。
- 反例保留：手动粘贴路由表 seeded=0→missing；view 不入队
  R03、view 写动作拒绝；R10 session-role 全拒；无 mount
  供给 classified+supplyMissing；串项 id 拒绝；旧报价回写/
  串股/进度虚报等原反例专项全过。
- 测试：backend10 专项+live-entry+dispatch-truth+central-
  shared 33/33；hub-shape+central7+wave20+candidate-entry+
  hub-p2b 32/32。未跑全量（并行线同树改动中，全量由统一
  代理攒批）。

## 哪些可转完整、仍缺什么（不虚报）

**本批转完整：0/10。** 全部 countsAsReal=false、isolated、
signoffDelta=0；真实回包逐项核、正式入口/server 注册、自然
盘中/触发、中央裁决均未发生，执行链通≠转完整。

| 条目 | 现链状态 | 转完整仍缺 |
| --- | --- | --- |
| R01 | 候选供数可执行回读 | 真实回包 quote observation 逐项核（行存在性/pct 缺失口径裁决）、原行情中心服务端真源而非页内 seed 中心 |
| R02 | 候选供数可执行复用 | 真实 opportunityRadar.items 带 id 的逐项核（无 id 行现跳过）、原雷达服务端注册表 |
| R03 | 入队+状态复算可执行 | 权威全名册供数、后端扫描逐股 start/finish 真进度（现 progress 恒按入队复算、done 无供数）、自然盘中扫描证据 |
| R10 | 链通但候选恒拒绝 | `/api/state` 暴露会话 accountId 或 server 侧派发、服务端证据存储（现页内内存） |
| R11 | 核注册可执行 | 原雷达后台 handler 服务端注入/真实调用回读 |
| R13 | 链通、evaluator 缺 | 六大策略 evaluator+阈值（主工程策略层供数）、真实 bars 输入逐项核 |
| R16 | 同实例 run 链通 | R13 真实 run+真实结果账本样本（单/共振 outcome） |
| R19 | 信号日供数通 | 交易日历可信供数、自然次日触发（现 dry-run tick 不冒充） |
| R23 | 执行器链通 | CI/主工程回归套件供数与真实全量结果 |
| SYS50 | verdict 导出链通 | 逐模块历史/原实现/调用路径/测试证据清单生产供数 |

最近候选（真实回包+裁决齐备后）：R01/R02；R03 次之（卡
权威名册与后端进度）。其余卡宿主/主工程供数，非前端可自解。
