# 深层市场 48 个补充验收点

沿用原 16 个模块，每模块 3 项。01—08 为第一批，09—16 为第二批。原负责人的交接结论是全部部分实现、完整验收 0/48。表内源码链接是复核入口。研究价值须以独立历史与成熟前向证据签收。

| 模块 | 原验收点（依原顺序） | 候选源码入口 | 状态 |
|---|---|---|---|
| 01 市场内部结构与指数背离 | 市场宽度与指数贡献；市场内部健康程度；背离与结构恶化识别 | [recent-market-expansion](../../../V6_BO/src/core/recent-market-expansion.js) | 🟠 局部 |
| 02 资金活动与价格背离 | 资金数据真实性及统计口径；价格推进与承接效率；量价背离及反例验证 | [daily-market-path-review](../../../V6_BO/src/core/daily-market-path-review.js) | 🟠 局部 |
| 03 龙头、板块与风险传导 | 板块内部梯队与龙头识别；领先滞后与扩散关系；龙头更替与退潮预警 | [sector-breadth-market-bridge](../../../V6_BO/src/core/sector-breadth-market-bridge.js) | 🟠 局部 |
| 04 市场拥挤、情绪与反身性 | 交易拥挤及集中度；情绪极端与反馈机制；一致预期兑现及补跌风险 | [turnover-crowding](../../../V6_BO/src/core/turnover-crowding.js) | 🟠 局部 |
| 05 多周期趋势冲突 | 多周期数据与时点对齐；趋势冲突及共振识别；趋势破坏与反转验证 | [adjacent-market-path-review](../../../V6_BO/src/core/adjacent-market-path-review.js) | 🟠 局部 |
| 06 利好提前定价与预期兑现 | 事件前中后研究档案；预期差及提前定价；替代解释与历史反例 | [event-prewindow-research](../../../V6_BO/src/core/event-prewindow-research.js) | 🟠 局部 |
| 07 金融记忆与深层现象研究库 | 真实历史时点重建；完整现象证据档案；未知问题与数据缺口管理 | [market-mechanism-journal](../../../V6_BO/src/core/market-mechanism-journal.js) | 🟠 局部 |
| 08 未知规律自主发现机制 | 异常发现与多假设生成；历史对照与独立验证；优化提案、审批及持续纠偏 | [market-phenomenon-review](../../../V6_BO/src/core/market-phenomenon-review.js) | 🟠 局部 |
| 09 跨市场联动与风险传导 | 全球市场数据及时点对齐；跨市场领先滞后研究；相关性变化及风险传导 | [cross-market-lead-review](../../../V6_BO/src/core/cross-market-lead-review.js) | 🟠 局部 |
| 10 隔夜风险与日内价格路径 | 开盘缺口与隔夜风险；日内价格路径及上涨质量；承接效率与持续性验证 | [daily-market-path-review](../../../V6_BO/src/core/daily-market-path-review.js) | 🟠 局部 |
| 11 市场状态转换与规律失效 | 变点检测与市场状态识别；趋势转换及非对称规律；策略失效检测与受控切换 | [research-state-review](../../../V6_BO/src/core/research-state-review.js) | 🟠 局部 |
| 12 真实流动性与价格冲击 | 真实盘口与代理指标区分；流动性及价格冲击研究；跳空、涨跌停与成交风险 | [microstructure-evidence-review](../../../V6_BO/src/core/microstructure-evidence-review.js) | 🟠 局部 |
| 13 隐性风险与关联风险 | 持仓共同风险暴露；关联风险与跨板块传染；组合压力测试及极端风险 | [market-mechanism-risk](../../../V6_BO/src/core/market-mechanism-risk.js) | 🟠 局部 |
| 14 机会密度与市场参与价值 | 有效机会数量及质量；风险收益与机会重叠；观察、等待及现金价值 | [research-opportunity-review](../../../V6_BO/src/core/research-opportunity-review.js) | 🟠 局部 |
| 15 五层智能架构与实际业务联动 | 五层数据、认知及推理闭环；选股、策略、持仓及独立风控；推送、复盘及自主学习调用链 | [decision-research-pipeline](../../../V6_BO/src/core/decision-research-pipeline.js) | 🟠 局部 |
| 16 独立效果验证与最终交付 | 样本外、滚动及公平对照验证；十四项效果与边际价值评价；全量回归、提交及合并交接 | [market-mechanism-journal](../../../V6_BO/src/core/market-mechanism-journal.js) | 🟠 局部 |

## 实际效果验证

基于第八专项原归档运行 live-intake/replay.cjs，以原接收截点复算 120 根日线；四体系四期限合计 16 次评价尝试，已建模结果 0，独立成熟效果样本 0。原数据文件及档案哈希验证通过。没有符合协议的分母，因而无法给出可靠胜率、投资收益、策略边际价值或受控进化效果。源回执保留在[原始行情与消费者证据](../fayo-intelligence-quality-20261130/live-intake/README.md)。

十四项指标由原后台 marketMechanismEffectCoverage 投影。第 1 项可返回本次观察数；第 14 项可返回单次报告耗时。独立效果、长期资源增长需对应记录。其余 12 项缺少独立对照或成熟样本时显示待验证。该状态可在“深度研究主题 → 市场现象与研究效果”查看；历史现象由原私有档案读取，编辑者可归档新版本。回滚必须保留已有事件链。
