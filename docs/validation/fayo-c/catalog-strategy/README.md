# 27.a/b、28.a、31.a/b、51.a–d 与 STR05 研究证据

基线为 #1151 的 `2b9e069e71df9ab99d6e3fa38ac9049999db8186`。按《统一优化总任务书》第四章逐项核 S-A 至 S-P。菜单字母只用来查找来源。以上原编号按原注册表关联，保留 #168 结论。

## 同源命中与成本

[复核结果](review.json) 的 10 条可计算 research36 公式有 899 次命中，分布在 534 个股日。按原配置的 family 和股日去重剩 621 组。其中 222 个股日有同一家族内重复命中，75 个股日有至少两个原家族命中，二者可重叠。前次[同日对照](../strategy/README.md)的 43 个可配对日另有后效可估和单家族对照要求，不能用 75 个股日替代。

| 原口径 | 命中 | 可估 | 原费后净负 | 再加每边 5 基点由正转负 | 25 基点 | 50 基点 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| research36 可算 10 条 | 899 | 739 | 409 | 6 | 52 | 91 |
| 其中平台突破 | 30 | 25 | 13 | 0 | 2 | 4 |

平台突破另有 1 次后效窗跨权益事件、3 次不足一手、1 次未成熟。2026-07-30 的 000002 是该公式档内首个净负反例，按 7 月 31 日开至 8 月 6 日收估算，净损益占预算 −111.915 基点。原公式检查收盘超过此前 20 日高点及量比至少 1.5。平台宽度、收盘回落、近涨停执行空间和当时实收时钟仍应各自核证，不能由公式命中认定 S-E 成立。

[复核脚本](../../../../scripts/fayo-c/catalog-strategy/review.cjs)只读上一轮 [109 日逐股记录](../strategy/daily.json.gz)、[汇总](../strategy/summary.json)、WB122 原档及原口径。核对输入摘要、列顺序、当日 61 根前缀、同股及日期，原 2,616 股日中 1,216 个可估逐个核次日开、第五日收、原数量及 `tradingFees` 双边计费。预算 10 万元，佣金各 8 基点且最低 5 元，过户费各 0.1 基点，卖税 5 基点，四档保持数量及分母固定。每条可算来源列出全部排除原因、四档净负次数和首个净负反例。一个股日可对应多条公式。持有窗会重叠，次数不能当作独立样本或实盘成交。未打开新留出、未计新增试验、未训练或改变权重。

## 接线边界

[独立补丁](../../../../scripts/fayo-c/catalog-strategy/strategy-menu.patch)在原 `distillationLoop` 的每个 family 增添 research，原 32 条模块档案与摘要保持原状。复用 WB129 的 `loadStrategyCatalog`、原注册与旁路、Radar 形态版本，检索六形态、十四条件、36 规则及其判据和失效条件、22 池、[QS44 章节](../../../research/QS44.md)与 DTL 原编号。条件 3 兼有均线多头和粘合突破，因此 S-C、S-D 引用同一条件。S-O 与 S-P 保留组合及研究验证口径，无独立个股规则。菜单归属为相关来源索引，不构造新选股逻辑，不按菜单票数叠加置信度。缺原目录或规则配置不一致时返回 unknown。运行时无需读取本批证据。

原注册 54 项中的 13 条及 13 项旁路中的 12 条可作公式复核，其余 42 项未知。54 项最终范围仍待原责任方裁定。历史公式反例只能核对已披露研究，不能确认完整家族、当期市场准入、独立收益或未来效果。

## 复验

新增检查在[原基线](before.tap)为 0/7，原返回未含 research。首次检查[6/7](intermediate.tap)，检查把条件 3 的两处引用误作两个编号。修正为逐项比对原文、保留两处引用且只计一次，独立补丁[7/7](after.tap)。按因子在先、策略在后的顺序合用，含原 WB127 检查共 [15/15](combined.tap)，复核结果逐字节一致。

在含本批代码与历史证据的隔离副本根目录运行。仅验证策略时略去第一条命令。

```sh
git apply scripts/fayo-c/catalog-factor/factor-menu.patch
git apply --check scripts/fayo-c/catalog-strategy/strategy-menu.patch
git apply scripts/fayo-c/catalog-strategy/strategy-menu.patch
node --test scripts/fayo-c/catalog-strategy/menu.test.cjs V6_BO/tests/wb127-total-taskbook-closure.test.mjs
node scripts/fayo-c/catalog-strategy/review.cjs | cmp docs/validation/fayo-c/catalog-strategy/review.json -
```
