# 历史日线小文件读取对照

**MD11、MD18、MD19、SYS17、SYS36、SYS38**。TSP `1b4514013aa0769b1cd07800998a5a170b8e90e3` 的 `backend/app/repository/duckdb_mixin.py:latest_minute_date` 先探分区再回退 SQL。此处只测 FAYO 单个真实 JSON 归档的读取成本。没有复现上游全库 Parquet 扫描。DuckDB 2.0.1 仅在隔离基准使用，未增加产品依赖、收费或网络请求。

输入固定为 #1148 `ac685781c4f1c67c087f2943fe204d590b40b07f` 的 `docs/validation/fayo-strategy-comparison-20261128/source-receipt.json`，32,907 字节。新浪 600000 的 120 根未复权日线覆盖 2026-06-04 至 11-27。Node 22.24.0 通过 `V6_BO/src/core/bounded-evidence-json.js:readBoundedEvidenceBytes` 和 `history-receipt-projection.js:verifyHistoryReceipt` 核原件及回执摘要。价格单位元，量为股，成交额缺失。源时间戳为空，全部行首次可知时间为北京时间 11 月 27 日 23:48:01.090。不得把早期交易日当作当时已掌握这份归档。

| 操作 | 31 轮中位耗时 ms |
|---|---:|
| Node 每次有界读取、复核原件、投影 | 2.076 |
| Node 每次有界读取、JSON 解析、投影 | 0.468 |
| Node 同进程复用已核快照、投影 | 0.012 |
| DuckDB 每次新建连接并读取 JSON | 51.469 |
| DuckDB 同连接重读 JSON | 12.943 |
| DuckDB 同连接查内存临时表 | 2.552 |

各路径均完整输出日期、开高低收、成交股数和 knownAt，逐行校验 7 列，验证开销不计入结果比对计时。仅第一行在每次读取内包含原件复核，其余只适用于一次验明、运行期固定不变的文件。Node 初次验读 19.511 ms。DuckDB 新进程内首次连接并查询 84.217 ms，已有连接建表 37.409 ms。未计包导入、进程启动、IPC、关闭连接，未清系统页缓存。每类预热 3 轮，组内交替顺序，Node 和 Python 分组运行。云端并发回归等背景负荷未隔离，新连接耗时实测 31.387–178.531 ms。首次连接不等于物理冷盘。

将研究时点提前至首次可知前 1 ms、或将口径切换为前复权，Node 和两种 SQL 路径分别返回 0 行。原 `V6_BO/src/strategy/cached-kline-adapter.js:adaptCachedKline` 的前复权入口也拒绝这组未复权数据。篡改回执复权方式或取得时间被原验证器拒绝。未改写原件、未将该归档送入前复权缓存。**按本样本保留原生文件路径**，进程内复用仅适合绑定已验原件版本且每次重核用途及时点的查询。未实测全市场、并发写入、真实磁盘缓存失效或多标的聚合，正式验收增量 0。

在本目录用 Node 22、Python 3.12 和独立 DuckDB 2.0.1 环境执行 `python -B duck.py`，标准输出为 JSON。脚本也接受仓库根路径作为第一个参数。`duck.json` 保存本次原始耗时和摘要。
