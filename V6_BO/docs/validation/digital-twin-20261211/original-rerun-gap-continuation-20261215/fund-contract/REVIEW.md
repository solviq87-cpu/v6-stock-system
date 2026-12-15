# 49.b 资金独立贡献的现有入口与资料核查

**结论**　暂不运行这组配对。14 日 50 股有新浪超大单净额方向，但本批缺少能在原模型上保持其余输入不变、只移除资金的同证券两侧结果。原资金配对还需要明确的单位依据。当前贡献未知，不能将模型未使用该字段解释为贡献为零或资金无效。只影响原 49.b，不改变 49.a/c/f/h 的既有成果。

本次只读源码和已获准的公开市场研究原件。源码位置相对 V6_BO，核查基线为 `2d7bdab13e5f7920ff8bc6ec1d75c94ee526ed9b`，原 49 配对实现及报告沿 `86e56fc2f07a2a741b80665a2b5c518a71a17a1d`。原报告在 `docs/validation/digital-twin-20261211/next-original-factor-20261215/`。证据身份、文件长度和完整哈希见 [REVIEW.json](REVIEW.json)。

## 三个分母

| 原件 | 内容和时点 | 本次作用 |
|---|---|---|
| `/workspace/private-prod-evidence/market-recovery-public.json` 的 `state.closeWatch.items` | 2026-12-14 东财封板统计池 50 股。新浪超大单净额方向 47 正、3 负。按整包声明最晚于北京时间 12-15 13:32:04.717 收齐 | 沿用原 09.h 和 49 配对已核资料。研究分母是 50 股。无 14 日当时已知或 15 日盘前已知主张 |
| `original-factor/sealed.raw` 与 `sealed.meta.json` | qdate 20261215，tc 与 pool 长度均 40。meta 的请求日期为 12-15、类别 sealed、HTTP 200、fetched=total=40，收到于 16:00:19.291 | 原标签是 14 日每只股票是否仍在 15 日同源收盘池。交集 6 只沿用旧结果，不能只留交集或改用 40 作配对分母 |
| `original-factor/cross-check.raw` | qdate 20261215，tc 与 pool 长度均 51。另一次返回，未据此确认请求参数或可比范围 | 不替代 14 日 50 股或既定 15 日 40 股。不合并、不重算标签 |

后两组文件也位于 `/workspace/private-prod-evidence/` 下。两份 raw 都是东财池式 JSON，含 data.qdate、tc、pool，行中有 c、amount、fund、lbc、fbt、lbt 等。原 `src/core/public-market-context.js:51` 对 sealed 将 fund 映为 sealedFundsCny，即封单额。两份池数据均不能提供 14 日的新浪 r0_net。独立 50 股原件与三份指定文件的身份分开保留。

## 真实消费及限制

- **来源与单位**　`src/research/close-stock-details.js:11–28` 的 fetchCloseFlow 对日期、证券匹配后，将新浪 r0_net 解析为 mainInflow，并带 flowSource、flowKnownAt。`src/research/market-recovery.js:203,217` 接入原收盘观察。该链未独立保留新浪原字段单位。项目中以元展示或分析的做法不能认证原始金额单位。正单位倍数不改变符号，不能由这一点给金额补单位，或替换为东财主力、成交额、封单额或龙虎榜。
- **原概率配对**　`analysis.js:1034 nextDayLimitProb` 及原 49 的 `compare.cjs` 只使用原行情、板块、技术与日期等输入，不读 mainInflow。把有无资金两侧都喂入这个公式，只会机械不变。原二元目标是 15 日收盘留池，按原 Brier 质量分计算，仅作事后描述，不能把任意排序分当作概率。
- **实际方向评分**　`bazi.js:95–118 dimFund` 先取三日主力，缺该窗口时才用当日 mainInflow，正加 16、负减 18，先要求至少 10 根日 K，另有近期形态和量价条件。`nextplan.js:105–108 fundOf` 无多日资料时可取当日净额，`evaluate:125–173` 此时正加 8、负减 12、未知不计；默认先排封板，接力路径仍须 `techOf:89–90` 至少 25 根 K 线。原封板档中的技术布尔标志不能复原这些日线，两者也没有本批原封板留池概率映射。单取加减分拼入原概率模型会改变算法。
- **其他原入口**　`server.js:928–954 analyzePreBuy` 虽有净流为正加 3，但在此之前已排除封板。`analysis.js:522–551 trendPoolCheck` 要求至少 25 根日 K 及价格，缺资金时可能启用量价代理。`src/core/linked-market-intelligence.js:173–174` 对同日正流条件指定东财订单规模估算。`src/strategy/research36-observation.js:61–70` 要求连续 5 日同证券东财人民币资金记录、原始哈希和可知时刻。现有单日新浪方向不足以替代这些输入。
- **配对入口**　原 49 分支 `src/core/factor-shadow-evolution.js:814 projectDataKindContribution` 调用 `src/core/data-kind-paired-evidence.js:18–22,42–78`。资金臂核 scope=stock、unit=CNY、有限 net 与别名一致、来源身份、版本、记录时点和截止时间。还要同一模型、共同输入、目标及两侧真实百分比输出。该入口核验已有配对，不生成缺失预测。

## 可解除条件

C、DAT 只需补相关原件的单位、版本、身份和原评分确实所需的同证券时点输入。C、QS 可在原授权内固定可比研究方法，采用实际使用该资金来源的现有模型，对同 50 股、同形成截止、同目标和成本口径生成两侧原结果，原有字段和参数保持一致。缺失不能当零，不另设第三方先批条件。若改用不同目标或其他模型，不能沿称为先前那组配对。本次未获取新行情、K 线或混合运行档，未执行消融、测试、门禁、生产操作、代码变更或验收。
