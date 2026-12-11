# 同一组日线，为何有不同的波动估计？

同一封存窗口的五种估计为21.88%至23.51%。它们采用不同价格范围与假设；数值高低不能证明谁更会预测，也不表示可以赚取这些收益。

![五种实际估计的同窗对照](real-ohlc-estimators.png)

原研究对象为600000，腾讯未复权日线。首根仅作前收参考，119个相邻观测，价格区间为2026-06-05至2026-11-30。原研究截点为2026-11-30；本次2026-12-11事后重算，没有增加或回填任何12月行情。119个日线变化不是119个独立前向策略样本；独立成熟效果样本为0。

|方法|年化波动估计|原方法假设|
|---|---:|---|
|Parkinson|22.1751%|日内连续价格、零漂移近似；不计隔夜跳空|
|Garman-Klass|22.0329%|日内连续价格、零漂移近似；不计隔夜跳空|
|Rogers-Satchell|21.8756%|允许日内漂移；不计隔夜跳空，仍依赖连续价格假设|
|Yang-Zhang|23.5113%|结合隔夜、开收及RS窗口估计；有限样本、价格限制和微观结构仍有偏差|
|收盘到收盘|23.4611%|日收盘对数收益的样本方差，不是逐笔实现波动|

年化只把每日方差按252日约定缩放，不是未来一年的波动预测。比较基准为同窗收盘到收盘估计；无指数相对收益或策略排名。最高与最低差约1.64个百分点，单股单窗不能判定普遍差异。此前收盘峰值到后续低点的最大回撤为10.9617%，未计费用、滑点和成交约束，不是账户亏损。

支持证据是同一119个窗口及原公式对账；反对外推的证据是单股、单来源和单时期。供应商定稿、完整交易日覆盖、公司行为及历史修订仍未独立认证。没有逐笔或盘口，不能推断订单流、机构身份或买卖队列。没有策略收益和因果结论。

原始档案的压缩及正文SHA已核对，原取得时点保留，未联网、未执行策略回放、未外发消息。只保存派生汇总，不复制原行情行。Python标准库独立算术复核五种方差最大绝对差小于3e-19、回撤差0；该复核验证给定原行的算式，不认证供应商事实。回执见[独立算术复核](real-ohlc-independent.json)。结构化结果见[real-ohlc-result.json](real-ohlc-result.json)，原始证据沿该文件的archivePath及SHA查询；完整源回执见[原采集归档](../../validation/fayo-intelligence-quality-20261130/live-intake/README.md)。

复现（仓库根目录）：

计算器使用Node内置库，独立算术复核仅用Python标准库；绘图使用本环境已有matplotlib与Noto中文字体，不自动安装依赖。缺绘图工具时仍可复核结构化数值，已提交图表保留原证据身份。

```sh
node docs/research/qs-statistical-completeness-20261211/real-ohlc-study.cjs
python3 docs/research/qs-statistical-completeness-20261211/verify-real-ohlc.py
python3 docs/research/qs-statistical-completeness-20261211/render-real-ohlc.py
```

复用现有`ohlcVolatilityResearch`，同一合同原已有`runEvolutionDiagnostics.volatilityResearch`和`nova/evolution-view.js`消费者。本页是离线中文实例，不能代替正式页面部署或持续运行验收；不修改D的UI文件。后续需合法同口径多证券、独立时期、修订版本及外部复核，方可评价稳定性。来源/许可/样本未齐的条件保持未知，不做当前市场结论或正式策略升级。历史修订由Git版本及结果implementationSha256/formulaFingerprint追踪，不覆盖原归档。
