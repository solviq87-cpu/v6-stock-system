# 排序、四策略与成熟反馈的专项验证

代码分支提交为 `e39535931c9cc3f2e71a969b1a3050b60e9f7919`。E、N 和 P03–05 的 19 行来源、消费者、输入时点、运行证据和限制见 [ENP.tsv](ENP.tsv)。最终整机以集成分支的精确提交另行验收。

同一份浦发银行原始归档有 120 根日 K。119 个历史决策日结束时，这份数据尚未取得。原逐日回放会把尚未取得的日 K 交给十四条和八字计算，还会给缺少前收的首根 K 赋予零涨跌。当前回放从各决策日已经可见的连续 K 线取值，保留断档和缺前收。另修正单票 Python 三轮回执无效时中断全部策略的问题。严格的 Python 回执校验继续拒绝无效结果，同股其他三个策略返回其独立判断。回放 480 次，能核验共同可执行净收益的证券日仍为 0。[真实归档运行记录](model-real-replay.json)

在相同容器与真实归档交替启动六轮独立 Node 22.16 进程，各预热一次、运行五次。旧基线五次回放 CPU 中位数 487.96 毫秒，候选为 111.05 毫秒。进程峰值 RSS 中位数分别为 69,704 和 64,520 KiB。该输入有 119 天的事后行情。耗时缩短主要来自隔离这些输入；全市场正常报价的延迟不能用这组读数估计。[同输入比较程序](model-replay-benchmark.cjs) · [逐次成本和判定](model-replay-benchmark.json)

原影子三版本使用相同五日成熟毛价格结果。固定每日 1 位、3 位观察预算，分别记录精确率、召回率、NDCG、新增和移出的 Top-3 证券及毛回报。分数在截点相同的预算保留弃权；预算内并列用平均位置增益。概率档案另按预登记的二元目标计算 AP，比例分子、分母可读。62 组含并列的混合二元标签用独立 scikit-learn 1.8.0 对照。AP 最大绝对误差 1.12×10⁻¹⁶ 以内，六位小数 NDCG@3 最大绝对误差 4.04×10⁻⁷ 以内。没有正例时召回率、NDCG 与 AP 返回未知。Ridge、ExtraTrees、HistGradientBoosting 和 LightGBMRanker 另在原模型入口以 189 条合成训练记录和 133 条留出记录运行。工程测试及数学对照未提供任何正式权重变更或可成交收益证明。[数学对照](model-oracle.json) · [模型运行回执](model-protocol.json)

以下命令从工程根目录运行。模型参考脚本使用已安装 scikit-learn 的研究解释器，模型样例数据仅用于隔离研究。保留原研究输出和新旧报告，回退仅恢复程序文件。

```sh
node docs/real-world-quality/validation/strategies-real-replay.cjs
node docs/validation/fayo-stage3/model-oracle.cjs
node docs/validation/fayo-stage3/model-replay-benchmark.cjs .
node docs/validation/fayo-opensource-20261202/model-protocol.cjs
```

288 个定向用例和另外 97 个跨模块用例通过，零失败、零跳过和零取消。两组测试文件范围有所重叠。TAP 保留每个子项名、执行状态与耗时，SHA-256 清单覆盖两组压缩日志、原生回放、模型协议、数学对照与资源测试。[定向 TAP](model-regression.tap.gz) · [联动 TAP](model-linkages.tap.gz) · [SHA-256](model-checksums.json)

## 提醒后 T+1、T+3、T+5 日收盘读回

在仓库根目录运行 `node docs/validation/fayo-stage3/maturity-readback.cjs`。脚本以隔离选入样本触发原冻结流程，把新浪公开原价日线按归档真实接收时点写入隔离研究库，再调用原收盘复盘及授权 HTTP 接口。600000 在 11 月 23、25、27 日的开收盘已与源行核对。原始日线缺公司行为记录，三份期限结果的可归因收益均为未知。公开行情与初始的测试选入有不同证据来源，独立前向绩效样本数为 0。读者设备权限只能收到锁定状态。

定向运行发现，原收盘前回执会附在已变为「到期待复核」的读视图上。修复后，读视图在跨过交易日收盘、等待下一份事实提交期间返回空回执；原回执仍保存在日志，写入端核实归档后签发新的回执。见 `maturity-readback.json` 与 `maturity-regression.tap.gz`。
