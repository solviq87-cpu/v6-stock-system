# 01闭环中央裁决材料：EV14/EV08 + FN072/FN048外部清单

> 2026-12-19 23:00，本地源 #1149，未推送/未合并/未部署。
> 机制：fayo-326-closeout-mechanism-20261219.md。

## 正式入口 fetched 实跑（页面同路）

挂载同 muse-live.html：executionSupply 只在 fetched 且
非 stale 时供 deriveP1aLiveSupply(fetched)，dispatchLive
逐号派发。实跑结果：

| 场景 | EV14 | EV08 | FN072 | FN048 |
|---|---|---|---|---|
| 仅 /api/state 已取 | ok=true ready | ok=false（not-run 影子拒绝） | missing | missing |
| 池 ran+judged 有行（隔离夹具） | ok=true ready | ok=true ready | missing | missing |
| 池 ran+judged 零行（隔离夹具） | ok=true ready | ok=true ready | missing | missing |

汇总（池运行场景，expectedTotal=4）：ok2/undecided2，
verdict=undecided，signoffDelta=0。

## 本批根因修复（最后一步）

此前 EV14/EV08 shape ready/ok 但入口 ok=false：影子补充
证据（dispatch423/batch72）未收到 supplyById 直供，
恒 missing 降级。修复 muse-live-entry 影子与 owner
同供 supplyById（双跑取严、SUPPLEMENTARY_REJECT 不变），
produceEV08 携带 ran/judged 实际证据。永久回归
muse-01-closeout4.test.mjs 新增正式入口实跑项，
与 muse-live-entry 合跑 12/12 pass。

## 逐号裁决建议（中央19定版）

- **EV14 真正完整候选（强）**：缺项五要素由页面已取
  回包实际缺失派生，正式入口 live.ok=true，不依赖
  登录真值；建议计入转完整，326 减少 1。
- **EV08 差最后一步**：组装链已通（ran+judged 时
  live.ok=true，not-run 如实不通过），但真实池运行
  回包（宿主池路由 ran/judged/items）未 fetched
  实跑，本批池回包为隔离夹具。宿主真实池回包一到
  即闭环；在此之前不建议计转完整。
- FN072/FN048 外部（下表），不阻塞其余。

## FN072/FN048 外部清单

| 编号 | 缺什么 | 解除条件 | 到达后 |
|---|---|---|---|
| FN072 | 本人登录宿主 GET /api/lock/pending-status 真实回包（pendingCount/oldestPendingAt/nowAt） | 本人登录正式入口，宿主供给 fetched 回包 | assessLoginTruth fetched ready/ok，逐号复跑 |
| FN048 | 本人登录宿主 GET /api/devices 真实回包（count/devices，敏感标识脱敏） | 同上 | 同上 |

manual/injected 不升级已钉回归；无公开替代源。

## 口径

本批自报转完整 0；若中央采纳 EV14，326→325。
EV08/FN072/FN048 未转。签收 453/1229 新增 0。
未验：真实池运行回包、登录回包、真机、盘中；
全量回归与攒批推送归中央。
