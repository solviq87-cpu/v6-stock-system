# 原61/67/76：单次9000股合成负载边界

冻结#1016源码`ff0cf4b33c2ff7279821694e2d90ab623d9d20a6`上，只运行一个比旧5000股更大的有限样本。复用原scan-pressure导出的stocksFor/project/implementation与真实scanUniverse，未stub策略、调整因子或降低条件；原8个压力case没有重跑。

| 实测项 | 本次结果 |
|---|---:|
| 合成证券/每股bar/独立bar对象 | 9000 / 61 / 549000 |
| 跨股共享bar | 否 |
| 质量可用/新鲜/合成 | 9000 / 9000 / 9000 |
| 原扫描eligible/质量拒绝 | 0 / 0 |
| 五个原策略各自通过 | 均0 |
| platform_breakout候选 / momentum20_above_ma50形态 | 9000 / 9000 |
| 原patternPoolCount | 0 |
| 原扫描耗时 | 15705.448 ms |
| 整个测量child墙钟耗时 | 17.219181 s |
| CPU增量：用户态/内核态 | 16.768771 / 1.701791 s |
| Linux退出后maxRSS | 400196 KiB（390.816 MiB） |
| child退出/超时/stderr字节 | 0 / 否 / 0 |

600000..608999全部是明确合成编号，不代表真实历史证券名册；source=simulated、虚拟时间固定2026-11-04 15:00（上海）。61根沿原自然日构造，不冒真实交易日；最后一根约+9%与合成放量。eligible只指该原扫描入口，不认证全部正式策略或全市场合法零入选；形态/战法候选不能升为正式信号、成交或收益。

预声明约束固定V8 old-space 512MiB、外层35秒、CPU软/硬30秒、RLIMIT_CORE=0。执行前MemAvailable=18032832512字节，超过2GiB条件；结束为17911750656字节。512MiB不是整个进程RSS承诺。原kernel seccomp包装器先做禁网负例再exec Node，禁止connect/sendto/sendmsg/sendmmsg/io_uring_setup；可选研究文件变量删除。没有OS全局设置、采集、通知、账户、生产、新依赖或费用。

Python父进程只启动这一个测量child。Linux RUSAGE_CHILDREN在wait返回后读取，覆盖包装器exec、输入构造/摘要、scan、投影/hash、最终输出及退出的完整子进程生命周期，不是scanner单独内存，也不同于旧压力脚本的提前RSS采样。起始累计maxRSS=26956KiB（可随exec继承此前已回收子进程计数），结束400196KiB，本次结束值更大，故可归属唯一测量child。CPU以前后累计差值报告，多线程累计CPU可能大于墙钟。未来复用若结束累计RSS未高于起始值，只能作上界，不能当该child独立峰值；case保留前后原计数供核对。

9000股成功，按规则**不运行100股恢复probe**。没有timeout、SIGABRT、OOM或崩溃/重启恢复证据；不冒真实生产根因、真实最大承载、通知洪峰、完整61或完整67。没有耗时硬性通过线、自动搜索、重试或升档。

输入hash `9ded5a69f7cbd248ef587890ebfbe198dc05f280fdab66dfd35f7357e3540f03`；投影hash `e7dfa81996b3f614837eb04fea3089934c5a64edbf6e545ea0524170c96b5cc3`。原JS实现聚合hash `2c40738515ceb8ecf06f08a72fbccf06f49dedaf5074c74e5846a21ad28740cb`在child前后相同，独立Python按字符串排序复核相同；父工具自己的Path分段排序摘要`e8b20df5c35527d83a6d467c93f8760538611faae569c30a598b4aa0d9c8d53d`前后相同。二者涵盖相同692文件与7727872字节，但排序口径不同，不混认聚合hash。首次附加核验误将两种聚合摘要直接比较而AssertionError，原因和复核保留在receipt；不是扫描失败，未重跑测量。scanner/策略包单文件hash一致。旧up/down5000、up100、summary及原driver逐hash前后相同，plan/result原字节不改。

完整六阶段stdout和完整stderr（本次为空）独立保存，无截断。O_EXCL run-id保护已用原exclusive函数对现存plan验证拒绝、原字节不变，未为此启动child。seed不适用：原确定性构造，无拟合或随机抽样。

复用：仓库根运行`python3 V6_BO/tests/helpers/deny-network-connect.py python3 V6_BO/docs/validation/digital-twin-20261211/scan-limit.py --run-id 唯一英文编号`。仅新run-id可写；内存不足2GiB记录未运行，只有9000失败才追加一个up100并对账旧输入/投影及counts。恢复probe的RSS只保父进程累计值，不分配成独立峰值。新复现仍是一份合成证据，不应无故重复本有效测量。

预声明、结果、实际回执分别见scan-limit-baseline-plan.json、scan-limit-baseline-result.json、scan-limit-baseline-receipt.json。未修改原driver、冻结成果、核心、registry、rootdocs或正式UI/策略；未push/PR。
