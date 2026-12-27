# R16、R18 至 R20 的 649386b7 增量核验

#1151 的 `649386b78cd12f41f0698da6368d01a2973d6f23` 调整了 `public/nova/radar-card-check.mjs`、`opportunity-radar.js` 和 `tianshu.html`。原判据见 [522f 复核](radar-timing.md)。原来七个文件未改，按原方法重跑 [6493 服务及详情](radar-clock-6493.json)，除提交号外与 [522f](radar-clock-current.json) 一致。以下观察来自原记录器、临时所有者、受控时钟和本地显示函数。没有触发通知，也不证明曾在自然盘收到错误记录。

1. **首页时钟已改善。** [原层级结果](radar-layer-6493.json) 的 reverse 里，10 点 30 分 10 秒之前 200 毫秒、1 毫秒的同一服务回包在 `src/server/opportunity-radar.js` 第 483 至 491 行顶层仍给 currentValid 和“原条件确认”。`radarRowClock`、`checkedRadarResult` 已拒绝，`tianshu.html` 第 3296 至 3324 行原 mapRadar 和原 renderRadar 均无绿点且不登记现价。正常时点与报价满 15 秒仍允许，超出 1 毫秒及跨日均失效。原帧在显示时倒钟同样无绿点。merged 四例分别为同刻、另一来源较早、另一来源越界 1 毫秒、兼容缺嵌套时钟，只有越界项被拒绝。
2. **详情的规则证据仍分开。** 在原生回包上逐项制造 16 组缓存变化，13 组仍过外层。其中一组是兼容档缺内层 observedAt，另一组显式置空而详情已拒。其余 11 组能经过 `opportunity-radar.js` 第 333 至 335、386 行的原前置条件并在 `radar-receipt-view.mjs` 的实际 strategyReadout 文本中显示两条共振。例子包括一条规则错证券、次日报价、另一版本、顶层现价被换为 999。逐项见 [清单](radar-layer-summary.json)。页面的时效标识只说明按报价判断的状态，不能当作逐条规则验证或实际下单。
3. **次日和样本组未改。** 原版把周五的下一交易日改成周六或周日仍显示收盘价。样本组把 asOf 压到信号日或首笔收到前 1 毫秒仍见一笔。原记录器未提前读到未来结果，后两项是对回执的受控破坏。保留原 [六处建议](radar-timing.patch)。本次没有另改新页面逻辑，隔离副本仅叠加这份原建议。复跑后顶层提前确认消失，11 组详情冲突均不再显示两条共振，旧档兼容保持。对矛盾规则的首页时间标识和共享登记层未作额外变更。见 [复核后结果](radar-layer-isolated.json)。原版和叠加版的七文件输出分别与 522f 对应结果一致。新增 C38 六条定向测试全过。

按 [基础复算步骤](reproduce.md) 备好私有隔离目录。程序使用既有测试中的函数切片与登记钩子，直接执行 C38 原函数。详情只核原函数输出及其前置条件，没有把这组控制写入实际档案。

```bash
p=649386b78cd12f41f0698da6368d01a2973d6f23
R="$T/radar6493"
F="$T/radar6493fix"
extractFayo "$p" "$R"
cp -a "$R" "$F"
patchFayo "$F" radar-timing
inFayo "$R" "$S/radar-clock-check.cjs" "$p" "$L/clock.json"
inFayo "$R" "$S/radar-layer.cjs" "$p" "$L/layer.json"
inFayo "$F" "$S/radar-clock-check.cjs" "$p" "$L/clock-fixed.json"
inFayo "$F" "$S/radar-layer.cjs" "$p" "$L/layer-fixed.json"
inFayo "$F" --test tests/fayo-quant-radar-clock.test.mjs
```
