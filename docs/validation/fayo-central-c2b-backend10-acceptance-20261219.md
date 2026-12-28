# 中央验收 C2b backend10 整组纯开发接线复跑（2026-12-19 23:11）

范围 R01/02/03/10/11/13/16/19/23/SYS50。本地源 #1149，
未推送/合并/部署。依据 autonomous-screen：唯一整组纯开发、
不依赖外部真值可推进至销账候选；候选≠销账，中央主裁决
统一口径后计入，另计验收（真实回包/盘中/真机/签收）不解除。

## 本批补齐的纯开发缺口
1. hub 此前内嵌 partial 翻译（R11/R16/R23/SYS50 无供数面、
   R02/R03/R10 空供数假绿），owner 完整供数层
   `dispatchBackend10Supply` 无中央调用方。现 hub 路由表/空载荷
   统一走完整供数层（10/10 契约），删除内嵌翻译，单一实现；
   结果带 supplyContract。空载荷被入口注入 role 时亦走供数层
   （此前绕过致 R02 空注册表假绿，探针复现后修复）。
2. live-entry 透传宿主 `ctx.backend10Supply` 结构化供数
   （R11 request/R16 runId+outcomeRows/R23 claimed*/SYS50
   modules 白名单），载荷自报不采。
3. central-shared 旧断言「空 R02 isolated-ok」同步 wave11
   语义为 missing（收紧非放宽）。

## 复跑证据（正式入口全链）
新增 `muse-central-c2b-backend10-acceptance.test.mjs`：
mount（config 全供给+account ctx+backend10Supply）→
dispatchLive 路由表供数，**10/10 isolated-ok、executed=true**，
含 R11 真调用回读 sampleId、R13 runId→R16 共振 true、
R10 私密封存公开投影；countsAsReal 恒 false、ok 恒 false
（隔离不假绿）、signoffDelta 0。空供数 mount 10 条 0 假绿。
合跑 acceptance+live-entry+backend10专项+central-shared+
dispatch-truth+hub-shape+candidate-entry **55/55 pass**，
fail/cancelled/skipped 0。未跑全量（并行同树，统一攒批）。

## 逐号销账候选裁决（纯开发口径）
| 编号 | 接线复跑 | 候选 | 另计/外部最后一步 |
|---|---|---|---|
| R01 | 池quote seed回读 ok | 是 | 真实回包逐项核、服务端原中心 |
| R02 | 雷达事件seed复用 ok | 是 | 真实items带id核、服务端注册表 |
| R03 | 入队+状态复算 ok | 是 | 权威名册、后端逐股进度、盘中 |
| R10 | 封存+公开投影 ok | 是 | accountId/server派发、服务端存储 |
| R11 | request真调用回读 ok | 是 | 原handler服务端注入真实回读 |
| R13 | kline供数+六策略 ok | 是 | 主工程evaluator/阈值、真实bars |
| R16 | 账本ingest+共振 ok | 是 | R13真实run+真实账本样本 |
| R19 | 信号日排期 ok | 是 | 可信日历、自然次日触发 |
| R23 | 套件真执行对账 ok | 是 | CI/主工程套件真实全量 |
| SYS50 | modules verdict导出 ok | 是 | 生产证据清单供数 |

**结论：销账候选 10/10，本批销账 0**（待中央主裁决统一
口径计入 326 减少；不得与 consumed16 的 310/326 冲突口径
混算）。签收 453/1229 新增 0。
