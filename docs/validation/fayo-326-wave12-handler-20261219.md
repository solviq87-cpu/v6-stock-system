# 326 波次 12 路 · C2c research handler16 真执行+回读（2026-12-19）

本地源 `~/workspace/fayo-frontend-wiring-src`，草稿 PR #1149 口径：
未合并、未部署、零新增费用、不签收、不申请交付、不推送。
转完整仍 0/326，正式签收 453/1229 新增 0；本路只补执行证据，
`countsAsReal:false`、`proof:'local-persisted-isolated'`、
`signoffDelta:0`，合成载荷只到候选。

## 范围与文件边界（与 13 路零冲突声明）

C2c 16 = FN095 FN096 FN099 FN103 FN104 FN106 FN109 FN111 FN113
FN116 FN117 FN090 FN115 FN110 FN114 FN107（`RESEARCH16_IDS`）。

- **未改** `muse-p1b82-execution.mjs`（13 路账本面同文件；本路
  执行期间该文件确有并行落地 18850→21859 字节，复跑全绿，
  本路零触碰，无合并冲突面）。
- 改 `V6_BO/public/nova/muse-p1b82-isolation.mjs` **仅
  `validateResearch` handler 段**（含新增 `dateOk`/`ROW_RULES`）；
  样本38、账本、权威、RT 段未动。FN097（权威面）不在行规则表，
  保持原通用口径。
- 改测试 handler 段：`muse-p1b82-isolation.test.mjs`（FN114 字段名、
  导入行载荷）、`muse-p1b-research16-idem-readback.test.mjs`
  （FN115 双体系载荷）。
- 新增自有专项 `V6_BO/test/muse-p1b82-handler16-execution.test.mjs`
  + 本凭据。中央文件（hub/dispatch-truth/live-entry/live.html）未改。

## 实测发现的真缺陷（原反例复跑已修）

执行层此前只测过 FN113 一条 handler。16 条逐条经
`createP1b82Execution.dispatch` 实测发现：

1. **FN114 部分阶段必拒且毒化日志**：`result.complete=false` 被
   中央信封真源 `payloadRejection` 判不完整信封，执行层报
   `delegate-envelope-rejected:rejected`，但委托层已执行并推进
   research16 序号/收据却不入日志；后续条目入日志后，重启重放
   序号不一致 → `status:corrupt`，16 条回读全拒。修复：结果字段
   改名 `stagesComplete`（+`stageCount`），业务语义不变。复跑：
   FN114 真执行落盘、重启 `ready`、回读全等。
   同类风险提示（非本路范围，未改）：权威面 FN046/RT065 结果亦有
   `complete:false`，经执行层同样可能被信封真源拒绝并毒化日志，
   归 14 路/中央裁决；执行层「委托已执行但信封拒绝不入日志」
   的通用一致性问题归中央/13 路评估，本路只消除 handler 面触发源。
2. **导入/对照类通用放行**：FN103/104/111/116/117/090/115
   `rows:[{}]` 任意对象行即 executed。修复：逐 handler 行规则
   （逐股 code6、FN104 权益有限数、FN111 regime+真实日期、
   FN116 tradeDate 真实日期、FN090 rule、FN115 system+score 且
   至少两个不同体系才构成对照），违例 `rows-invalid:<id>` /
   `comparison-systems-required`。
3. **日期不校验**：FN095/096/099 窗口、FN110 区间接受
   `not-a-date`/`zzz`/`2026-02-30`。修复：真实日历日期校验。
4. **空集冒充执行**：FN113 空市场/空候选、FN114 空 stages
   此前 executed。修复：空集拒绝。FN107 增 volume 有限非负校验。

未改口径（如实）：FN106/109 负 cash（融资语义可能）仍放行，
只验有限数+权益勾稽；行规则为标题语义最小身份字段，不冒充
后端真实契约，真实字段集须后端回包核对。

## 真执行+回读证据（非贴标）

新增专项 5 项全过，覆盖 16 条逐条：

- dispatch → `executed-isolated`、`ok:true`、`persisted:true`、
  `group:'handler16'`、journalSeq 1–16、route 与契约一致；
- readback（V 权限）result/receiptId/receiptHash 与执行收据全等；
- 同键同载荷重放 `replayed:true` 不追加日志，同键异载荷冲突拒绝；
- 重启（同 storage 新实例）`ready`、16 条重放重建、回读/幂等延续、
  跨账号 `receipt-not-found`；
- 16 条逐条语义反例拒绝、不入日志、不占键，修正后同键执行成功；
- V 权限/缺幂等键/空载荷逐条拒绝，日志零追加。

## 测试

- 本路专项 + research16 + p1b82-isolation + p1b82-execution：
  34/34 pass，fail/cancelled 0（并行落地瞬间 execution 文件曾
  瞬态失败，落地完成后复跑全绿，非本路改动所致）。
- 关联回归 central7-hub / p1b-dispatch-wiring / dispatch-truth /
  ledger-isolation / authority-route-contract：50/50 pass。
- 未跑全量（中央攒批统一跑）；未推送。

## 剩余/阻断

- 16 条仍隔离本地执行：真实后端执行供数、研究样本真源、真实
  回包、正式入口挂载、主工程签收均为外部/中央项，本路不转完整。
- FN046/RT065 `complete:false` 同类信封误判 + 执行层信封拒绝
  日志一致性，待 14 路/中央处理（见上）。
- 行规则/日期口径为开发侧最小语义，待真实后端契约核对后定版。
