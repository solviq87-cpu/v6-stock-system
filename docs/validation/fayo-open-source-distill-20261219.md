# 成熟开源深度蒸馏（2026-12-19，10路并行只读研究）

未下载/运行外部代码，未合并未部署，零新增费用。326仍326，转完整0，不虚报。
实际落地：`V6_BO/public/nova/muse-distill-core.mjs` 净室独立实现 +
`V6_BO/test/muse-distill-core.test.mjs` 8/8。hub/正式入口中央注册待统一
集成攒批（防并行冲突），未注册前不冒充已接正式业务。

| 项目 | 许可证 | 处置 | 蒸馏机制→326 |
|---|---|---|---|
| AlphaSift | Apache-2.0 | 适配 | 分层漏斗、YAML契约、source-health/stale语义→全市场扫描/22池/供数 |
| stock-data-hub | 无许可证 | 仅设计净室 | RouteKey信封、doctor探活、分级TTL→统一供数（禁抄代码） |
| Qlib | MIT | 适配思想 | 滚动样本外purge/embargo、PIT、因子注册去重自建→成功率/自动学习 |
| vn.py | MIT | 适配思想 | 事前风控链、总量/冻结/昨仓拆分；FIFO无优先级→异动调度自研 |
| RQAlpha | 非商用定制 | 仅设计 | A股撮合形状；产品化须授权，影子对照 |
| Backtrader | GPL-3.0 | 仅设计 | resample/replay形状；多周期聚合自研 |
| vectorbt | Apache+CommonsClause | 仅设计 | 唯一参数缓存、级联筛选、增量状态；禁复制/禁转售核心 |
| LEAN | Apache-2.0 | 适配思想 | 订阅注册表、时间前沿、虚拟时钟、风控只改目标；拒FillForward默认 |
| Freqtrade | GPL-3.0 | 仅设计 | 截断不变性+未来扰动、预热敏感性、运行台账单飞 |
| TA-Lib | BSD-3 | 影子对照 | 流式peek/预热丢弃/种子规格表；Node≥22.12待核 |
| Tulip/Tulipy | LGPL-3.0停维护 | 离线对照 | 第二把尺，不进生产 |
| Polars/DuckDB/Parquet | MIT/MIT/Apache | 适配 | 清单+水位+哈希+复权分离；JS内落地不引Python生产链 |
| mootdx/AkShare/efinance | MIT仅代码 | 仅设计 | 空结果分型、分页完整性证明；同上游不算备源，mootdx禁生产 |

已实现函数：validateSnapshot（stale/未来/缺失阻断）、cascadeScreen
（缺失=未判定保留）、createUniqueParamCache、ManifestWatermark+cacheKey、
truncationInvariance、rollingOosSplits、preTradeCheck（T+1/整手/现金/停牌）。
下一步：中央把 validateSnapshot/cascadeScreen 接供数与扫描、truncation
接复盘验证台、preTradeCheck 接模拟盘；TA-Lib影子对照须批准下载后另行。
