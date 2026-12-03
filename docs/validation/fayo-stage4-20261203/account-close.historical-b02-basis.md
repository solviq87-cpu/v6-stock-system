# B02 组合回归修复：数学研究与真实价格口径

缺陷 `S4-B02-HIST-002`，是此前 `S4-B02-HIST-001` 接入原历史消费者后发现的适用范围回归，仍归 B02，不另增任务。基线 `1c60492d67ecdb6bdda62a8d82553eb34d10b9ff`。总管在联合全量发现原 model/learning/registry/publication/manual/market-shock 多处 closedTrades=0，并要求保留原断言/夹具，不能靠给模拟价格放松真实门禁取得绿灯。

独立核对：联合工作区与本分支 `historical-session.js` 字节相同，失败源码 SHA-256 `9a3193ffb11b376a585a71d8fd867e6a8277aed6ef584197cdcd8eda0c39e184`。原 `model-selection-conditions.test.js` 的 sin/cos 数学序列明确 `source: simulated`，未声明 priceBasis；既有 `historical-execution-price-basis` 合同允许它作为 **legacy-undeclared-unverified** 研究。无条件整数分前提却将其全部拒绝。最小原反例 prior.close=10.012345、open=11、2025-04-01 的旧数学近似上界 11.01，原应作为未认证研究继续，现错误拒绝；实际 Node exit 1，日志已保存。

## 修复范围与口径

- **明确声明**：原 dataset/stock/current bar/prior bar 任一声明 qfq/hfq/unknown/null、冲突或既有 guard 识别的非原价供应商参数，均拒绝模拟执行。显式 unadjusted 仍严格核验整数分，不把分币原价/实际限价门禁放宽。
- **完全缺省**：只有缺少所有这些原口径声明的旧数学研究，且本次使用非分币数学价时，保留旧近似公式；明确标记 `limitEvidenceStatus: legacy-undeclared-approximation`、`executionCertified: false`。这不是行情认证或可实现成交。
- **正常整数分**：继续此前已修正的原整数分、最小一 tick、原 caller 比例和明确边界；正常路径 metrics 原字段形状不变，绝不输出 executionCertified:true。ST/BSE/15秒/四连板/正式授权不改。
- **因果范围**：复用原 `historical-execution-price-basis`，只投影当前 dataset/stock/bar/prior 的 priceBasis/priceAdjustment/provider，不将完整 stock.bars 交给 guard；未来行的口径声明不能改变较早开盘。provider 的模拟名称不授予原价身份。

两份 `historical-session` 字节同步，Web 新增原 strict helper 的字节镜像，并由既有 parity 检查覆盖。原 helper 本身未修改。第五上下文参数仅透传真实原 dataset 声明，保留 stock/bar/prior 的独立检查，外层原价不能覆盖内层复权。

已真正接入消费者：两套原 `position-ledger-backtest`、Web `strategy-research` 的实际 modeled orders、往返记录、未平仓及报告携带近似标签。原 `model-experiment` 只保存 ledger.metrics，故只在实际出现近似订单时，在 metrics 同时追加这两个可选证据字段，使原 model summaries 不吞掉语义。模型源码、原模型夹具、阈值和全部原断言均未修改。

此前本线新增的 B02 严格非法原价反例补上其本应声明的 `priceBasis: unadjusted`，断言仍要求拒绝；新增独立用例同时覆盖缺省研究兼容与明确原价/复权拒绝，没有删除或降低原模型断言。实际 paper authority、server、费用/成本算法和任何交易权限均不在本批改动内。

## 精确验证

Node 22.16.0、原 Python `/tmp/fayo-stage2/ml/bin/python`，并发限制 2：

```sh
V6_MODEL_PYTHON=/tmp/fayo-stage2/ml/bin/python node --test --test-concurrency=2 tests/model-selection-conditions.test.js tests/learning-profile.test.js tests/fayo-a-learning-registry-history.test.js tests/fayo-a-learning-registry-publication.test.js tests/manual-decision-loop.test.js tests/manual-decision-loop-http.test.js tests/market-shock-learning-gate.test.js tests/market-shock-promotion-guard.test.js tests/stage4-historical-price-basis.test.js tests/phase4-execution-limit-integrity.test.js
```

十文件 **111/111**，fail/cancelled/skipped/TODO 均 0，约 50 秒。原 expected.closedTrades>0 恢复，原 model expected 与 actual **完整 metrics 深比较仍通过**；learning/registry/history/publication/manual/market-shock 原严格门禁相邻反例也通过，可选字符串字段没有被这些实际消费者当数值相加。

最低 Node **22.6.0** 加原 `--experimental-require-module` 兼容旗，运行新 basis、原 phase4 execution-limit、a-share-price-limit-b、parallel-market-risk、ashare-t1-backtest、historical-instant-integrity 与原 Web strategy 文件：七文件 **104/104**，各异常计数 0。两组有重叠，不相加当完成率。

新六条原消费者测试核对：两个 ledger 实际排队/买入/退出且标签一直保留；dataset/stock/bar/prior 明确复权、未知、null及原价非分币均不成交；正常分币 metrics 不增加标签；未来声明不影响过去；Web 原策略也执行同一分栏。

原 `V6_WEB/scripts/build.mjs` 在 Node 22.6 实际 exit 0。真实 Chromium 156 执行新束：原两分/三分路径依然净-1、最终9（纯模拟语义）；新增缺省数学价路径真实产生 modeled orders/trades/report/metrics 的 legacy/false 标签；显式 unadjusted（非分币）、qfq、hfq、unknown、null 五种输入各 0 成交，0 网络请求/页面错误。重放脚本 `account-close.historical-browser.cjs` 同步保留这两类验证，不冒充页面操作或真实价格/收益。

本轮 Web 束 **97,844 字节**，SHA-256 `f68182eb813a2c5419a4b8403daa2349e84164c944e0ca166700c372be0e888b`；比此前 B02 中间束增加 2,992 字节。原 build/Chromium 完成后，核哈希复制至外部证据，只恢复本轮生成的单个 tracked 束及移除本轮依赖 symlink；最终 dist、WorkBuddy 2 MiB 与准确组合 SHA 全量由总管统一生成。没有新增依赖、数据采集、网络请求、常驻任务或实际账户读写，未声称长期 CPU/内存证明。

原始失败、十文件模型组、最低运行组、build、Chromium 日志均压缩在本目录；源码与日志哈希详见 `account-close.historical-b02-basis.json`。这批定向结果不能替代联合最终 SHA 的完整回归。回滚仅撤销此缺省研究兼容/标注补丁，保留显式真实价格的原精确 tick 和合法新增档案，不回滚用户数据。
