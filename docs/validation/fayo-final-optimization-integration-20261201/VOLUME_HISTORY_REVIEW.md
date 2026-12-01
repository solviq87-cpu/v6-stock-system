# 筹码与量能八项历史问题复核

参考15cbd518，接收#645/140dadf77最新原实现；使用真实原函数对照，并执行合并后的实际server评分分支。合成输入不作为真实市场样本。完整对照值见HISTORICAL_VOLUME_PROBE.json，检查为optimization-integration-contracts、volume-chip-contract及repair-pattern-server-wiring。

| 项 | 历史反例与当前结果 | 工程结论 |
|---|---|---|
| 1 样本与分母 | 原15根被算成5/20比1.33且healthy；当前available=15、v20=null、unknown，不填满20根 | 已修复并复核 |
| 2 缺失不正常化 | 原一根volume=null仍healthy；当前valid=19、invalid-evidence、usable=false，缺pct及零量也拒绝健康判断 | 已修复并复核 |
| 3 总量/日均量 | 9涨日各1000、1跌日2000：原4.5且healthy；当前总量比4.5、日均量比0.5，verdict=bad；两者字段及样本日数分别说明 | 已修复并复核 |
| 4 上方峰参照 | 现价12、历史峰11.03的旧函数仍返回abovePeak及-8.1%；当前abovePeak/Gap均null。外部参考价必须声明一致价基 | 已修复并复核 |
| 5 压力解释 | 原同反例称“上方套牢轻”；当前未检出桶也说明不等于无卖压。实际近上方峰进入原消费者时扣分并提示核查 | 已修复并复核 |
| 6 状态枚举 | 原producer返回healthy，旧消费者比较good而分支不可达；当前实际A.volTenOf→server消费者的healthy分支可达，+2分 | 已修复并复核 |
| 7 风险/分数/文本 | 原实际消费者对bad扣4、warn扣2、unknown不加分，压力扣4；新的反例分别执行这些真实分支，解释一致 | 已修复并复核 |
| 8 真正消费 | 执行原server中实际评分代码，A使用真实模块；完整原kline/研究草案联动测试同时保留，未以替身计算器或文件存在结项 | 已复核对应工程范围 |

这些是计算与接口正确性结论，不认证真实筹码、主力持仓、策略效益或上涨概率。日线按收盘价分桶只是历史成交分布近似， VWAP/OBV/CMF等也须保留单位、时点、价基和适用范围。真实样本持续观察由原专项负责。
