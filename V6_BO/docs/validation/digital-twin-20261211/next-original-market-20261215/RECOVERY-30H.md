# 原 30.h 恢复研究候选的必要修复

基线为 `c93c4788a05bf059f9c60af35d00c048c36a2e48`。本补充只处理原 30.h 的入口缺陷，不改变前一份复核的 20 句与候选计数。

原 [收盘私件读取](../../../../src/core/factor-daily-research-cycle.js) 已计算广度和成交量恢复，但只将资金结果交给 [候选函数](../../../../src/core/observed-market-regime.js)，后者也只接受资金。缺资金时，其他维度即使真实可检验也被一并阻断。

## 沿用原入口

- 同一私件内按已验收盘快照取得广度和成交量，仍分别要求完整同口径广度、同范围和单位的股数或手数，不用成交额。来源取已核非空的 source，版本取逐日声明的 receiptHash，整件原始字节另外绑定 inputSha256。它们保留来源声明和版本身份，不负责认证供应商。
- 板块、核心股、策略信号沿用原 projectRecoveryOrder 对应的 sector、coreStocks、strategySignals。快照可在 recoveryDimensions 下按原键提供对应的数值 value、来源 source、版本 version、范围 scope、单位 unit 和毫秒 knownAt。按所在交易日的收盘时点与原件记录时点核验，显式错日、晚到、冲突、撤回及混用口径不能支撑该维度。未提供则该维度未知。
- 原窗口与确认规则不变。按原方向和声明阈值，逐维绑定窗口中每个交易日的测量、来源和版本。已确认恢复及完整窗口内未恢复均可用于可证伪假设，未恢复不填日期。缺日、无定义及末日越线未确认不充作已恢复。资金仍只用独立同口径 CNY 净流序列与声明的累计阈值。
- 原 qs.recoveryDeclaration 的假设、目标、反证及试验预算继续核验。可选 dimensions 指明研究依赖的维度，资金对应 funds。指明的任何一维缺证就拒绝该声明，不自动换维。省略时取有据的维度，保留旧调用。候选仅待 QS 裁定。私件摘要返回实际维度与指纹，未开启晋级、交易或通知。
- [已有实档](README.md)中的 12 月 7 日沪深京含 ST 分布和 10 日沪深广度口径不同。成交额不能冒充成交量，14 日封板池净流只是一个交易日。两份派生归档未含原 QS 的 troughDate、恢复阈值与候选声明，不能拿测试数据填补。因此本次新增真实候选及签收均为 0。DAT/C 补同口径有时点和版本的实际测量，QS 提供对应原定义及可证伪声明后，按有据维度运行，不强求资金先齐。

## 必要验证

初始 [4 失败、1 通过](before-30h.tap)。追加子记录收到时间与原资金兼容检查时，[1 失败、1 通过](before-30h-clock.tap)，随后补核子记录的显式时钟。两份失败 TAP 清理了行尾空格。[修后 54 通过、0 跳过](after-30h.tap)。测试中的数值仅为控制用例，未设业务阈值。

在 V6_BO 运行以下命令。未跑全量门禁、浏览器或生产任务，未改共享账本。可独立撤销本次接线提交，保留之前的市场研究。

```sh
node --test --test-reporter=tap tests/dtl-recovery-candidate-dimensions.test.js tests/dtl-capital-evidence-boundaries.test.js tests/dtl-nextbatch4-consumers.test.js tests/dtl-nextbatch-consumers.test.js tests/dtl-close-market-evidence-reader.test.js tests/dtl-original-market-consumers.test.js
```
