# P3-A19 裁决：lock4 + query15 隔离闭环（2026-12-19）

本地源 `~/workspace/fayo-frontend-wiring-src`（#1149 独立分支口径）。
只新建本凭据，未改共享代码、未推送/合并/部署，零新增费用，API 消耗 0。
正式签收仍 453/1229，本裁决新增 0；全部结果封顶 `level:'partial'`、
`proof:'isolated'`、`countsAsReal:false`、`realPost:false`、
`acceptance:'not-formally-accepted'`。

## 裁决结论

- **隔离闭环：通过。** P3-A 中等 19 条与 lock4+query15 机器对账
  集合相等、唯一 19、零重叠零遗漏；19 条逐条经汇总层
  `dispatchP3aWriteIsolated` 验证（lock 4×10 场景=40 次、
  query 15×(ok+repeat+不支持场景守卫)=45 次），无一失败。
- **正式完成/签收：不通过。** lock 的 `done` 只是内存 mock 隔离
  闭环，query 永不报写 `done`；真实身份、真实 ack/回包、落库
  定性、正式入口均未验（见「保留项」），不得计入完成或签收。
- **零真实 POST：成立。** 验证时把全局 `fetch` 换成计数并抛错的
  桩，全程 `fetchCalls=0`；hub/lock/query 链路源码无
  `fetch`/`XMLHttpRequest`/外链调用，POST/GET 均为注入的内存
  mock client。同步 `dispatchIntegrated` 对 19 条逐条只贴
  `classified/ok:false` 不执行写，载荷串项（id 不符）与非 edit
  角色逐条 `rejected`（19×3=57 项核对全过）。

## lock4 逐条（FD064、FD065、FD085、FD086）

每条 10 场景结果一致（`ok:true` 指该场景预期终态成立，非写成功）：

| 场景 | 终态 | 证据 |
|---|---|---|
| ok | `done` | POST→GET 回读两调用，apply=1，回读绑定复核通过，幂等键 body/header 一致且带 confirm |
| replay | `done`，`replayed:true` | 同键同载荷重放，apply 仍 1 |
| unknown-retry | 首 `error-unknown`→重试 `done` | 落库后断链同键重试（`sameKey:true`），apply=1、replay=1 |
| readback-retry | 首 `readback-failed`→重试 `done` | 回读失败同键重试，apply=1 |
| conflict | `conflict` | 同键异载荷拒绝，apply=1（FD085 例外见保留项） |
| duplicate | `done+duplicate-in-flight` | 并发同写只 apply 一次 |
| mismatch | `postcondition-failed` | 回读目标残留不报 done，绑定复核判失败 |
| view / disabled / bad-key | `rejected-view` / `disabled` / `invalid` | 三者均零调用、apply=0 |

回读绑定按条核：FD064/FD065 ack 绑 req/allow 且回读待审批缺席；
FD085 prunedIds 回读缺席且 remainingCount 对行数；
FD086 ack 绑 id/removed 且回读设备缺席。

## query15 逐条

每条 ok 与 repeat 均 `isolated-query-ok`（永不 `done`）、
`bodyBound:true`（两次请求 route+正文与用例一致）、内部另以
漂移回包 `{ok:true}` 复核被判失败（不吃缓存假成功）；
不支持场景 `conflict` 逐条 `unsupported-scenario/ok:false` 零调用。

| 编号 | 路由 | 字段绑定 |
|---|---|---|
| FN055 | /api/lock/pending-list | stats.pending |
| FD059 | /api/lock/pending-list | list[].req |
| FD060 | /api/lock/pending-list | list[].name |
| FD061 | /api/lock/pending-list | list[].ts |
| FD062 | /api/lock/pending-list | stats.pending 且 =list 行数 |
| FD063 | /api/lock/pending-list | recent[].req |
| FN086 | /api/research/public-context | publicContext.sector，code 绑定 |
| FN087 | /api/research/linked-intelligence | linkedIntelligence[].code，code 绑定 |
| FD093 | /api/research/evidence-workbench | ok，result.templates 数组核 |
| FD094 | /api/research/evidence-workbench | result.templates[].id |
| FD095 | /api/research/evidence-workbench | result.templates[].id |
| FN093 | /api/research/public-factors | factors[].id，day 绑定 |
| FN108 | /api/research/disk-scan | scannedFiles ≤ totalFiles |
| FN101 | /api/research/learning-runtime | probeOk，modelId 绑定 |
| FN105 | /api/research/cache-scan | scannedEntries ≤ totalEntries |

## 保留项（如实登记，不因本裁决解除）

1. **字段级独立性不足**：FD064（state）与 FD065（name）共用同一
   路由/正文/ack/回读，hub 路径绑定复核只核 req/allow，不核
   name，FD064 的 state 证据是执行终态 `done` 而非 ack 字段；
   FD086 的 revoked 由 done+removed 推导（ack 带 `revoked:true`
   会被判定真源判 rejected 的碰撞仍在）；FD094/FD095 用例字段
   相同，FD094 未按其 result 字段独立核。19 条是「逐条派发
   闭环」，不是 19 份互相独立的字段语义证据。
2. **FD085 conflict 证据较弱**：prune 正文固定，冲突走隔离仓
   直测（calls=0），未经 `executeWrite` 全链；其余 lock 条为全链。
3. **query ok/repeat 非两份证据**：hub 两场景都路由同一
   `runQueryRepeatLoop`（返回 `scenario:'repeat'`），`calls:2`
   只计两次一致查询，漂移复核的第三次调用未计入 calls。
4. **待主工程/授权**：lock4 真实执行须后台真实身份+归属核定及
   ack/回读契约（FD064 state/stats.pending、FD086 revoked 两
   碰撞）；query15 落库定性与真实回包；真实 POST→GET 回读、
   正式入口集成、真机/盘中/飞书均未验。

## 回归

既有专项合跑 24/24 通过、fail/cancelled 0：
`muse-p3a-write-hub`、`muse-p3a77-write-loop`、
`muse-p3a-write-closeout`、`muse-p3a-write-classify`。
本裁决的逐条脚本为临时验证（未入库），结论以本文件登记为准。
