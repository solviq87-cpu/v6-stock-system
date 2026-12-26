# SYS16 独立剖析与模拟计划归档反例

提请阿音和有权负责人仅按“数据库结构、索引与慢查询剖析”裁定 SYS16。完整性、长稳和送达各按原标准待核。与上批 archive-regression 互补。使用 #1151 固定提交 4d7a387a9fa76e75e3db928502c10f621be779c9，树 62afd95f4041e095c790e551f01f8660d2d2006f。上批 33e7d725 到本批下列 9 个 store 文件无修改。只读代码，写入一次性目录。无真实账户、市场事件、消息发送或交易。

## 最小复现和预期

1. 在独立工作树的 V6_BO 目录中，Node 22.23.4，Linux x64，D 指向本证据目录的绝对路径。以下脚本只应用于注明提交的现有测试样本构造函数。用本地用户命名空间和私有目录隔离。subset.json 记录了同隔离下的原 11 个测试文件、完整命令、源码摘要和实际执行的 149 项名称，149 通过、跳过 0。
   
```sh
export AUDIT_SHA=$(git rev-parse HEAD)
export HOME=$(mktemp -d)
export TMPDIR="$HOME" V6_ORDER_ACCOUNTS_DIR="$HOME/accounts" V6_MARKET_REQUEST_STATE_DIR="$HOME/market" TZ=Asia/Shanghai
for f in runtime-plan plan history
do
  unshare -Urn bash -ec 'ip link set lo up; exec node "$1"' bash "$D/$f.cjs"
done
```

2. runtime-plan.cjs 预置两次相隔 5 秒的同计划观测，复制至五个临时目录，分别保留、移走末批、移走首批、只移走 manifest.json、还原合法旧清单。另有坏清单对照。调用原 src/server/decision-evidence-runtime.js 计划观察回调再写一批，重开原存储独立读。健康目录显示 3 批，无新提醒。末批或清单损坏会停止。缺首批时完整读取拒绝，但回调仍报告 observing 并更新 lastSuccessAt。缺清单时首次读误报 missing，磁盘 3 批序号 1、1、2，最终只见 1 批，原提醒 ID 再次到达计数回调。合法旧清单下序号 1、2、2，只见 2 批。保留的原目录字节未更改。
3. **范围** 为存储和观察回调。计数回调仅存在于内存且始终返回 false。未执行 risk-workbench-runtime.js 后续发送流程，不能据此断定外部重复收到提醒。计划样本、容量压力均为合成。原 server.js 和 src/server/decision-evidence-runtime.js 的调用路径可回查。重点看 src/core/paper-plan-observation-store.js 第 108–181 行。建议保留原锁及写授权校验，初始化时区分真空目录与已存在的更早版本。检查连续性与分叉，异常暂停新增、保留旧件。维持 paper-plan-observer.test.js 中撤权留下未提交批次后安全重试的正例。避免每个行情回调无界扫描。复验完整 3 批读回且原提醒只出现一次，缺件时无新成功回执，受控恢复后幂等。
4. plan.cjs 放大到 320 批。重启重放正常不新增，移走清单后新增一批，321 个文件仅见一批，原提醒 ID 再现。健康全读各取 11 次，1、32、128、320 批的中位耗时为 1.278、11.087、26.534、56.031 毫秒。320 批 P95 为 87.497 毫秒。P99 按最近秩，11 次 P95/P99 均为最大值。首轮工具将写入最大值称为 P99，已纠正并重测，故障输出逐字段相同。

## 原存储与代价

下表路径均相对 src/core。具体时延样本和恢复摘要在同名 JSON，数字仅反映隔离机当次负载。

| 文件 | 原查找方式与消费者 | 实际范围 |
| --- | --- | --- |
| paper-plan-observation-store.js | 按日期清单指向末批，整日回查串联不可变批次 | 上述运行回调及容量前后对照 |
| forward-tracking-store.js | 当前快照、待提交指针及逐次冻结历史 | history.cjs 用原研究日历逐日生成 237 个受控版本。末版读取中位 0.186 毫秒，全 237 版逐件读回 49.445 毫秒。截短第二件时完整回查失败，单读末版不能发现，恢复后子进程逐版核对。旧输入拒绝，另一进程占锁拒绝 |
| cloud-records-cas-store.js | 按序追加事件，整链校验及期望版本 | 离线 237 版全读，41 次 P50 / P95 / P99 为 4.553 / 9.234 / 25.102 毫秒。旧版冲突拒绝，子进程回读相符 |
| research-workspace-store.js | 提交文件序列与快照一致性校验 | 上批 170 事件，竞争写拒绝后可恢复，并发回查 65 次成功、6 次检测到快照变化，成功读无倒退 |
| stock-observation-store.js | 证券目录及来源与价基摘要分桶，按版本读链 | 上批 128 版并发读与重开摘要 |
| paper-order-store.js | 按订单 ID 定位，回读验账 | 上批两次模拟成交、重放与跨进程回读 |
| segmented-audit-store.js | 分段文件与当前段共同验链 | 上批 4093–4096 边界，4094 下预留后末回执无法持久化，分段仍受累计预算约束 |
| probability-reliability-store.js | 按 scope 隔离，读研究工作区事件再投影 | 原专项及共享存储压力，未另行推断真实概率样本增长率 |
| paper-execution-report-store.js | 按日分开 days、runs 及版本，保留调度运行记录 | 原报告与任务恢复测试，不推断生产长期容量 |

补充原候选 docs/validation/fayo-1151-browser/review-33e7d725/mixed-read.json 的新闻和信号混合读取。独立同机双长请求期间，bd15844e 与 33e7d725 的诊断实取 5、18 次，最大 3942.6、4.17 毫秒，4d7a387a 实取 17 次最大 47.49 毫秒。仅对照已测样本，无生产服务水平或全库健康推断。SYS10、SYS23、SYS31、EV05 等仍各有独立条件。以上不更改 #168。
