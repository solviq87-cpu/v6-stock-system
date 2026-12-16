# 原研究规则在工作台的覆盖范围

本次核对原 27.a、31.b、51.a–d 的身份接线。以 `e679f283742ad29217e9d859071502b79d498408` 为修前版本。原条件初次登记于 `3aa83231e91f747cfb5d57521b18e229425cad90`。截至该登记，以下入口、规则及别名已经存在。原 54 叶及 4 个账户体系维持各自范围。没有增加策略、验收条文、账户或市场实验。

## 原入口与身份

工作台的 `validatePublicRules` 调用 [公开战法历史审计](../../../../src/strategy/public-rule-forward-audit.js)，只在启用时逐条保留原报告。前八条在 [研究解释](../../../../src/core/research-explanation-projection.js) 中的前缀为别名。另两条确认信号只走可选审计。历史审计的四个规则目录、审计器、自适应研究模块及反转适配器从原条件登记到本次基线的 Git 文件对象相同。

|原审计 ID|解释别名前缀|主开关之外的原条件|历史接线提交|
|---|---|---|---|
|`vnpy_boll_cci_atr`、`vnpy_atr_rsi`|`opensource:`|无|`c7e429de`|
|`donchian20_liquidity`、`narrow_range_expansion`、`sector_market_relative20`|`linked:`|`includeLinkedRules`|`48b2803e`|
|`linear_trend_quality20`、`obv_volume_accumulation20`、`rsv14_reversal_confirmation`|`quality:`|`includeQualityRules`|`b231eeda`|
|`sma15_30_aroon25`、`macd12_26_9_sma30`|无|`includeSignalConfirmation`|`339955eb`|

[RSV14 的独立账本入口](../../../../src/strategy/research36-family-comparison.js) 从 `14ec08aa` 起用已有别名 `quality:rsv14_reversal_confirmation` 调用同一规则，在同一行标出账本条件。它要求至少 45 根同源未复权终值日线和截至 15 时的原时钟，比较基准为同池等额定期持有。原研究 36 中 `oversold` 用回撤、RSI 和日涨幅，RSV14 用区间位置恢复、收涨与放量，二者条件不同。此工作台调用未运行独立账本。

[自适应研究](../../../../src/core/adaptive-market-lab.js) 在 `2c3f0f63` 已分别按 `ma_cross`、`donchian_breakout`、`bollinger_reentry` 累积学习标签，次日到再下一日开盘价变扣除配置成本，模拟账本按融合排名运行。四个原生输入仅复用原体系。工作台只读取规则目录，不运行自适应研究，不更新权重。

## 原产物和限制

新增的 `finalEvaluation80.existingResearchPaths` 与 54 叶结果分列。只有本次调用的原审计和本次历史输入指纹一致时才引用逐规则的期限、环境、阻断及原输入诊断。未启用或审计不可用单列。审计完成只表示运行过，有可建模结果的期限仍以原 `byHorizon` 为准，未知环境保留。原默认持有 1、5、20、60 日，可按原配置变化。公开审计及自适应标签缺共同基准。不向原 H5 收盘价变矩阵写入模型收益，不作全部研究已验证或可公平比较的认定。

[旧三规则观察](../LINKED_THREE_20261212.md) 的 9、22、0 仅属于上表联动三条，第三条 500 行全部资料不足。联动唐奇安还要求成交量达到此前均量 1.4 倍，自适应突破仅比较前 20 日最高价。原成功研究未复跑，未复制其计数到工作台。

## 修前失败和专项

在 V6_BO 下用原工作台和合成控制核验，未调用生产服务。新增两例在修前源码上均失败，[修前输出](before.txt) 记录原审计实际返回的 10 个 ID 和工作台缺口。以下专项修后 [17/17 通过](after.txt)。

```sh
node --test tests/dtl-final-evaluation-consumer.test.js tests/strategy-registry-coverage.test.js
```

[修前字节数和 SHA-256](baseline-digests.txt) 取第一条新增测试中相同的 65 根合成输入，按文件顺序分别对 `strategies.strategyRegistry`、`finalEvaluation80.environmentMatrix80d`、`finalEvaluation80.historicalEvaluation80e`、`publicRuleForwardAudit` 做 UTF-8 JSON.stringify。修后四项逐字节摘要对照一致。主线负责源码身份续接与集成门禁。
