# 14号蒸馏:策略计算(Qlib/vectorbt/TA-Lib) 2026-12-19

未下载/未运行外部代码;独立实现,未复制外部源码。成果在#1149本地源待中央攒批推送,未合并未部署。326转完整0,不虚报。

## 许可证
- Qlib(microsoft/qlib):MIT。Alpha158/360在`qlib/contrib/data/handler.py`、`loader.py`;标签`Ref($close,-2)/Ref($close,-1)-1`时滞防泄漏。注意其ZScoreNorm须限定fit窗,官方数据集已停用,数据授权不随代码。
- vectorbt(polakowo/vectorbt):Apache-2.0+Commons Clause,非OSI开源,禁出售以其为核心的产品/服务。**只借鉴原理不引入依赖**。其`Portfolio.from_signals`默认同根close成交是未来偏差陷阱,本实现强制次根执行。
- TA-Lib(TA-Lib/ta-lib):BSD-3-Clause。200+指标、lookback/unstable period元数据。绯曜已有指标治理冻结research扩充,故不引入新指标,只借lookback就绪判定。

## 对比绯曜
- 已有:`muse-technical`(MA/量比)、`muse-patterns6`、指标治理、research38样本复算。
- 缺口:统一因子IC/RankIC/ICIR、相关因子去重、purged walk-forward、向量化参数扫描、指标lookback就绪元数据。
- 不引入:Qlib Python全栈/模型zoo、vectorbt依赖、TA-Lib新指标扩充、LLM因子挖掘。

## 落地
- `V6_BO/public/nova/muse-distill14-strategy-calc.mjs`:`evaluateFactors`(标签严格晚于因子日,同日标签拒绝计数)、`dedupeFactors`(|corr|≥0.8只留|ICIR|最高,防同类重复计票)、`walkForwardSplits`(purge+embargo)、`vectorSweep`(参数列向量化,信号t于t+1执行价成交,费用滑点按换手)、`indicatorReadiness`(lookback+unstable,不足undetermined不填零)。
- 因子证据`mayUpgradeVerdict:false`,不升级正式信号;不挂新任务编号(指标治理口径),服务research/Radar样本、自动学习样本外验证与策略健康。
- 测试`V6_BO/test/muse-distill14-strategy-calc.test.mjs` 5/5,关联指标治理合计8/8。
- 待中央:hub/正式入口注册与真实样本注入(真实研究样本真源仍缺),不得以合成样本冒充转完整。
