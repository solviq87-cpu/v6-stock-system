# 显式虚拟时间与环境时钟：四个合成小样本

接续原DTL03/08/69，[唯一共享#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7616821358)。不是新专项、历史行情或形态研究；未改核心、策略、账户、正式UI及OS/父进程时钟。

## 查重与预声明

在固定dev1c4fc67c的1673个测试/helper文件中定向查重；原北京时间标签/注入分页时钟与原扫描golden已有，未发现本次“同一显式NOW和输入，跨2015/2035无参Date及UTC/上海时区”的精确四组合。查重范围、5个文字交集及原源码身份保存在plan，不宣称已穷尽一切间接调用。

只运行原up-100的4个组合，复用stocksFor/project和真实scanUniverse。显式NOW固定2026-11-04 15:00+08，100只×61根全部合成。旧up100输入、业务投影、counts和独立bar身份是固定预期，未按新输出更新expected；未重跑5000/9000。

|组合|ambient Date/Date.now|TZ|真实退出码|对旧golden的输入/投影/counts/bar身份|wholechild秒|退出后RSS KiB|
|---|---|---|---|---|---|---|
|past-utc|2015-01-01T00:00:00Z|UTC|0|matched|0.478758|61480|
|past-shanghai|2015-01-01T00:00:00Z|Asia/Shanghai|0|matched|0.402288|60936|
|future-utc|2035-01-01T00:00:00Z|UTC|0|matched|0.375142|64052|
|future-shanghai|2035-01-01T00:00:00Z|Asia/Shanghai|0|matched|0.397672|63856|

实际4/4组合与旧golden一致。若有difference-or-failure-preserved，按原始stdout/stderr和比较字段定位，不能改预期迁就结果。

## 方法与边界

每个child在原kernel禁网及负控制成功后exec Node；256MiB old-space、10秒外层、CPU5秒、core0，删除可选研究文件变量。仅child global Date的无参构造、Date.now与无new调用变为指定ambient；Date.UTC、Date.parse和显式构造保持原语义并实际检查。父时钟与OS不变，真实诊断时间使用保留的NativeDate，耗时使用单调计时。

资源来自os.wait4对每个实际child退出后的独立rusage，不借前一子进程累计maxRSS；包含包装器exec及Node完整生命周期，不是scanner单独峰值或整个主机上限。

业务比较仅旧输入/投影/counts/bar身份；环境诊断时间、耗时、RSS不作为golden预期。明确列出的两个时区和两个ambient时刻、一个小样本只能证明这个原入口的对应时间参数隔离，不签全系统虚拟时间、盘中/分钟回放、全部时区或真实市场判断。原eligible=0也不是市场合法零机会。

全部失败和原始stdout/stderr保留；O_EXCL run-id拒绝覆盖。源码/wrapper/tool/golden摘要、源文件前后身份与每次真实退出在plan/result/receipt保存，不自动重试或添加probe。

## 只读核验与接续

```sh
python3 V6_BO/docs/validation/digital-twin-20261211/ambient-clock.py --check baseline
```

该--check只读取已保存文件与固定Git对象，不运行Node或扫描；新实验仅显式--run-id一个新身份才执行四个声明case。结果不混入市场样本、收益、真实战绩或新形态研究。没有行情采集、真实通知、交易、生产操作或新增费用。
