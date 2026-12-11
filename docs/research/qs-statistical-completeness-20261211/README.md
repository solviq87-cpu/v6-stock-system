# QS-STAT-DENSE-01：研究统计样本完整性

唯一认领：[#168/7612981232](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7612981232)。基线437afa1546a85af6e246bbe8bef475115489d96b。对应QS44第13/14/37章，不是完整研究产品验收。

原数值校验使用some，跳过稀疏数组的缺项；均值reduce也跳过缺项而分母仍为length。原bootstrap对40位缺一观测给estimate=0.025且observations=40；PBO的32行缺一行仍给evaluated和observations=32，实际块大小不齐。现在DSR收益/披露试验、PBO行/列及bootstrap入口要求每个索引为自身提供的有限值；原算法、零值、阈值、独立性假设和只研究标志均不改变。不恢复缺值、不缩小分母、不自动插值。

验证为确定性合成准入控制，无市场数据、收益或因果结论。Node24.22.3，新6项在旧源5失败/1通过，修后与原evolution-statistics共45/45通过，无失败/跳过/取消。before.tap/after.tap保留原回执；npm run check通过。准确PR全量/浏览器/逐提交门禁另核，不能以此代替。旧研究消费者、原独立Python DSR oracle/PBO稳定赢家/反转/排列与bootstrap区块敏感性回归保留。

实际消费者为原buildEvolutionStatistics/overfittingStudy→原研究工作台统计读侧；本次不增加路由/调度/源/模型/前端。完整样本仍不证明独立性、市场有效性或因果识别。中文解释：缺一条收益记录就不能当作“完整样本”，必须补回原始证据后重新计算；真实零收益仍是有效观测。

回退仅本次数值准入/测试增量，保留失败/实验/合法历史；本线不部署、实发、操作账户或修改正式策略。QS总接续见[QS44永久索引](../QS44.md)，当前在途候选先收口，之后按已有数据与消费者核对；QS不接管旧Q已结束线。
