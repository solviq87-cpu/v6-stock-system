# 执行证据时钟独立复查与修复

2026-11-30；继续使用原 `work/fayo-intelligence-quality-20261130` 工作区和原未提交成果，不改动原归档或生产配置。

## 发现与最小修复

独立检查实际 `buildWorkspaceDecision → scorecards` 消费路径发现：停牌/交易状态、公司行为、涨跌停规则的可知时点只要求整数并早于开盘，导致 `statusKnownAt`、`corporateActionKnownAt` 或 `limitKnownAt` 为 0、−1 时仍产生 `paper-estimate`。原输入中这些值是无效时间，不能证明具备参与条件。

在原 `research-workspace-analytics.js` 执行门禁复用一条有效时间检查：必须为正安全整数且不晚于对应交易日 09:30。该检查同时用于入场、退出及持有窗口内公司行为证据。不改变原价格、费用、信号、日历或报价权限；原无效记录及选中的价格来源仍可追溯，收益保持未知，不回退到较好旧值。

## 验证

- 新独立反例：11 项，修前 **1 通过、10 失败**；其中合法正控制已通过，失败均为无效执行时钟误纳入。
- 修后新反例和原五份相关消费者测试：**90/90 通过**，0 失败、0 跳过、0 取消。
- 新反例覆盖实际 builder 到 scorecard，合法开盘前及恰好开盘时间、0、负数、缺失、null、非整数、字符串、开盘后/回执后时点、持有期中间一天、最新无效证据不能借用旧证据。原协议主评价和旧档案合法正控制均保持原 −0.3162% 纸面估计。
- 源文件及新增测试 `node --check`、`git diff --check` 通过。全量最终门禁由总管统一运行，不能把本次 90 项与既有重叠回归相加。

复现命令（仓库根目录）：

```sh
TZ=Asia/Shanghai node --test --test-concurrency=2 --test-reporter=tap \
  V6_BO/tests/research-execution-clock-integrity.test.js \
  V6_BO/tests/research-scorecard-receipt-integrity.test.js \
  V6_BO/tests/research-scorecard-evaluation-causality.test.js \
  V6_BO/tests/research-evaluation-protocol.test.js \
  V6_BO/tests/research-review-metrics.test.js \
  V6_BO/tests/research-workspace-analytics.test.js
```

`execution-clock-before.tap` 保存原失败，`execution-clock-after.tap` 保存修后原始输出。`manifest.json` 记录本次源/测试及证据 SHA256。全部输入为隔离合成夹具；这项修复证明无效时间不会产生可参与估计，不证明新增真实样本、真实成交或策略收益提高。未提交、未合并、未部署、未发消息。

## 其余评估与研究检查范围

已核对原事前协议在原 analysis 写入时固定、原信号日历与成本隔离、全部 attempts 分母、同成本基准、原首回执选择、旧档案读取门禁、原生命周期截止时点和保存协议并发回归。已有记录中的 `effectVerified:false`、`trainingEligible:false`、`autoPromotion:false` 继续保留。原自然成熟样本、独立留出验证及生产模型批准仍不能由软件测试代替。
