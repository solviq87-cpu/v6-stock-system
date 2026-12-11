# Native日线质量/修订时点：只复现，不修核心

接续原DTL03/05/31/60，[唯一共享#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7617225508)。基线dev1c4fc67c；只执行一次有界合成控制组，原策略、阈值、参数与核心源码均未修改。

## 原语义与复用范围

读取原phase4/native daily/D42/adaptive控制，原测试已覆盖isClosed、晚到receipt、gap恢复和独立GPT/Python通道，未定位本组complete/final/quality/revisedAt精确组合。当前#1009/#1018/#1022文件清单均未触目标native文件，复核记录保存在coordination JSON。

保留原当日23:59:59.999上海日线研究截点；20点基线、22点已收到修订及23点当天合法收件都不改成15点拒绝。dailyModelClock只作已有质量参照，比较同一个夜间截点。

40根合成自然日OHLCV来自原native测试构造，第32索引为受影响bar。fourteen/bazi不补资金、竞价或因子以制造正式pass；GPT/Python独立上下文严格标明原测试式合成回执，不是实际模型运行或市场因子。原入口内部会调用其原纸面replay，本审计不提取交易/收益指标。

|控制|共享质量参照|native价格路径|当日价格结果同基线|次日匹配共享gap suffix|独立GPT/Python同基线|
|---|---|---|---|---|---|
|baseline|True|price-factor-path-entered|True|True|True|
|closed-false-existing-rejection-control|False|explicit-current-bar-rejection|False|True|True|
|complete-false|False|price-factor-path-entered|True|False|True|
|final-false|False|price-factor-path-entered|True|False|True|
|quality-usable-false|False|price-factor-path-entered|True|False|True|
|quality-fresh-false|False|price-factor-path-entered|True|False|True|
|unreceived-revision-old-receipts|False|price-factor-path-entered|True|False|True|
|received-revision-legal-evening|True|price-factor-path-entered|True|True|True|
|legal-late-same-day-receipt|True|price-factor-path-entered|True|True|True|

实际child退出码=0；超时=False。所有接受、拒绝和比较字段保存在原始stdout及result，不以总体unknown冒价数据已正确拒绝。

## 可以和不可以得出的结论

本组实际反例：complete-false、final-false、quality-usable-false、quality-fresh-false、unreceived-revision-old-receipts。

若某case共享参照不可用，但native当日fourteen/bazi没有“收盘K线不可用”且来源指纹匹配完整真实prefix，即说明坏bar进入了价格因子路径；原策略整体仍可能unknown。这不是实际交易或收益。次日来源指纹进一步区分旧完整prefix与断点后的suffix，不靠修改expected制造绿灯。

具体接续owner为C原研究/native入口责任线，A保留生产安全责任，DTL只交隔离反例。最小建议是复用既有质量与修订时钟规则或等价门禁，仍以原23:59截点比较，保留当前gap suffix和GPT/Python独立通道；本阶段没有实施修复，更没有升级策略/权重/风险门禁。

如果缺口未由原owner修复，本包状态仅为“反例已保存/交接”，不能称数据门禁已修或31/60整项完成。

## 运行、保存与只读核验

一个child先经原kernel禁网负控制再exec Node，512MiB old-space、55秒外层、CPU45秒/core0，unset可选研究文件。每条控制只评估一次；没有新行情、正式账户、真实通知、交易、生产动作或新费用。

源码692文件身份、工具/wrapper、预声明、完整stdout/stderr、实际退出后wait4资源和所有观察均保存；run-id独占拒绝覆盖，不自动重试。

```sh
python3 V6_BO/docs/validation/digital-twin-20261211/native-clock-audit.py --check baseline
```

此--check只校验已存文件与固定Git源码，不重新运行native或任何故障。
