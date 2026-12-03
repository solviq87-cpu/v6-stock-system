# Q05、Q08、R04、R05 冻结输入联测

## 如何复跑

准备三个干净的 Git 工作树，依次指向此次任务指定的 dev 起点、前序组合基线和最终候选提交。运行下列命令。把工作树位置及 Node 路径替换为本机实际值。

```sh
python3 docs/validation/fayo-stage3/joint/compare-joint.py \
  /path/to/dev-baseline /path/to/combined-baseline /path/to/candidate \
  --node /path/to/node22 --rounds 6 --output /tmp/fayo-joint-final.json
```

单次定位可运行 `node docs/validation/fayo-stage3/joint/joint-replay.cjs /path/to/candidate`。对照器复用本目录的同一份测试驱动，每版读取对应工作树的实际产品模块、原测试服务和历史输入。输出绑定三个完整提交号、工具指纹、逐轮运行顺序、各版第一次的业务回执和全部原始测量。传播断言失败、跨版本业务值变化、重复运行改变业务结果或被测分支移动时返回非零。对照只读工作树，每轮新建隔离账号、证据目录和服务器，并在退出时删除。项目外发保护由原测试服务提供，HTTP 和 fetch 仅允许回环地址。

## 输入与消费者

| 场景 | 原始输入与时点 | 业务路径 | 可核验结果 |
| --- | --- | --- | --- |
| 已归档上市公司日线 | 仓库固化的新浪 600000 共 120 条未复权交易日日线，截至 2026-11-27。回执包含历史文件及其记录的原响应摘要 | `V6_BO/src/core/native-strategy-daily-runner.js` → 各日十四条、八字、GPT、Python 原判断 → 内含的研究回放 → `strategy-paper-intent-plan.js` → `paper-intent-simulator.js` | 对比每个交易日、策略、结论的摘要，附四套策略覆盖计数。冻结样本缺少同日所需字段时保留未知。零意图、零成交、未连接券商及隔离账户前后摘要一致均有断言 |
| 独立盘中夹具 | 证券 600000，2026-12-02 10:30（上海）。东方财富字段格式的测试数据经 `V6_BO/src/core/public-market.js` 原解析器处理；资金、换手、新闻传输均为隔离输入 | `V6_BO/server.js` 的 `tick`、`refreshNews`、原日志及监测 → `src/core/production-signal-journal.js` 落盘 → `/api/state` 的盘中新发现及独立雷达 → P03 原缓冲队列 | 盘前池为空。新闻风险资料缺失时信号数为 0；测试新闻清单按原入口更新后，同股同一信号在原内存记录、私有冻结档案、读写账户和只读账户公开雷达、P03 缓冲四处匹配。只读端无系统维护私有字段、纸面账户前后摘要相同、冻结记录带有禁交易状态 |

盘中临时服务器在原始服务文件的内存副本加一道一次性观测入口，驱动两个原始 tick 并读取原缓冲区。它不发布 HTTP 业务命令，不改变生产文件。信号 ID 是含来源、版本和证据的内容地址。原来源清单会哈希临时服务器副本，回执中的具体 ID 仅能在同版夹具及同输入下复现。每次执行都核验同一实例内身份贯通，对照器同时列出各版及重复轮次中发生变化的归档字段。两个场景的观察日期、证据和业务身份各自独立，同一证券代码不足以将日线决策归入这条盘中提醒。

## 指标口径与边界

- 三个版本在同一环境顺序运行。六轮覆盖全部六种顺序。每次启动新的 Node 进程、原 HTTP 服务和私有目录，操作系统的文件缓存由宿主管理。
- `bootMs` 包含原夹具的复制、准备、子进程启动和就绪等待。`tickWallMs`、`tickCpuMs`、`eventLoopActiveMs` 覆盖两次 tick、中间的本地新闻读取和冻结操作。`confirmedVisibleHttpMs` 从测试输入提交到两种权限均完成 HTTP 权威读取，包含轮询及两次请求。`quoteToDiscoveryMarketMs` 是冻结源行情时间与记录发现时间之差。
- `journalFiles`、`journalBytes` 是私有信号档案目录前后的实际增量。`queueDepth` 是盘中事件进入 P03 缓冲后的条数。Linux 子进程报告峰值常驻内存（KiB）。原始采样与中位数均保留；共享宿主抖动及本地磁盘缓存会影响时间和内存。
- 此样本不覆盖供应商网络往返、全市场股票数量下的吞吐、排队到外发耗时、自然交易日、手机设备送达或盈利效果。供应商受理和设备送达字段保留空值；完整实盘、模拟成交成功路径、双通道权限及去重用其他专门回执核验。

回滚时移除此目录的验证驱动和对应回执即可。

## 双权限 SSE 的改进对照

可在同一驱动上另开两个已授权的原 `/api/stream` 连接。此探针独立于资源采样，分别读取 viewer 与 editor 实际收到的公开发现帧，忽略仅通知卡片刷新、不含股票明细的帧。对最终版强制核对业务 ID、证券、交易日、源行情时间、接收时间、发现时点、公开范围及独立传输游标。历史版本允许报告原来缺少的业务 ID。

```sh
node docs/validation/fayo-stage3/joint/stream-replay.cjs /path/to/combined-baseline --legacy > /tmp/fayo-stream-before.json
node docs/validation/fayo-stage3/joint/stream-replay.cjs /path/to/candidate > /tmp/fayo-stream-final.json
```
