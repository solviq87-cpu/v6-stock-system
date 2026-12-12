# 原40.a接续：同一归档tick中的显式容量消费者

这批补齐实际源码caller，不代表已有后台部署。原`archive-monitor.cjs`现可显式传`capacityManifestFile`或CLI的`--capacity-input-manifest`；原唯一五分钟timer和cycle继续负责调用，没有新增watch、scheduler或插件加载器。f55运行树和进程均未修改/重启。

实际调用链为原`cycle`→原`runHistoryTick`→原`derive`→固定静态`consumeCapacity`→`makeCapacityOperations.runOnce`→原研究日志，再继续原四体系`ops.runOnce`。原数据尚待投影时，也会在相同tick检查已明确指定的feature输入；它的scope独立标记为“显式feature episode”，不能冒当前归档dataset的同一身份。

默认没有开关时不调用新消费者、返回值不添加capacity字段、不开容量workspace。暂停计划时跳过容量消费。新消费者缺数或失败单独呈现`lastCapacity`并沿原diagnostics留证；输入错误不替换四体系报告、不抹主流程状态。原sourceGuard前后仍执行，源码身份异常不得借失败隔离继续追认成功。`monitorFiles`固定绑定新consumer源码，CLI仍要求原干净固定Git及全部原校验；没有任意require路径或配置代码加载。

显式清单只允许`schemaVersion/mode/captureDir/signalDay/liquidityFile/settings`，mode固定`dtl40-capacity-monitor-input`，文件私有0600。journal固定写入当前隔离监控输出的`capacity-workspace`，不允许清单指定账户或生产存储。清单更换后新输入由原journal身份门禁决定补跑/复用；相同身份不重算。自动积累仍是原factor-eod-capture。**源码可以被原tick调用，不等于已经在长期主机、f55或生产启用。**

## 新增一次控制，实测6/6

这是另一组新hook控制，没有重复此前12个消费者控制、原528d标签组或任何旧容量/市场计算。实际1.203045726986602秒，business/effective退出0，未超时；257个固定公开依赖/候选helper及新工具/计划前后字节一致。wait4 maxRSS87832KiB、user0.773197秒、sys0.375865秒，口径为直接wrapper/Node子进程，不冒全机或所有并行进程合计峰值。

| 新hook控制 | 实际结果 |
|---|---|
| 默认不开容量开关 | 原history tick返回等待投影；无capacity属性，不建立容量journal |
| 显式开关 | 原history tick真实执行后调用真实容量消费者；四输入缺失，needs-data持久化 |
| 再次同tick | 复用原eventHash，journal仍只有1条 |
| 关闭并重建monitor | 原journal验证后恢复同eventHash，不重算 |
| 容量清单合同错误 | 原capacity诊断已保存，主tick继续等待投影且lastError为null |
| 原计划暂停 | 主流程返回paused，容量跳过，不新增事件 |

原`runHistoryTick`实际转发调用6次。主`makeOperations`使用真实构造器，runOnce仅加转发计数，本组从未调用：原native重算0、capacity调用0。输入是人工“一证券计划但没有交付供应商正文”，原冷启动/限额路径被真实执行；没有网络请求或行情送入，不把provider=tencent这一计划字段称作腾讯真实数据。未验证成功投影后的四体系计算吞吐或真实规模正向研究。

本组采用候选helper准确SHA的测试sourceGuard和外层257源字节守卫，**没有运行完整干净Git CLI validateMonitorSource**；该原CLI规则保留，未来正式组合按准确Git门禁核验。本组原始trace、6条件结果和完整stdout/stderr见[hook-publication.json](hook-publication.json)的原件gzip绑定，原始receipt SHA为`0cd528513131ad7e7e18d9c7c397006b9aaa9ec81be5c6bdbb5a482f49660c0a`。

源码caller和缺数接续工程已具备有限证据。合格同源/同日/PIT总市值与前日量额联合cohort仍未给到，正向容量分支尚未实跑；原40.a不签验收。原模型仍不消费size，外层分组是观察性、非因果研究，不据此推断真实大小盘无差异。费用、现金缓冲、未知及全部原策略/执行门禁保持原样。

原操作方未来明确启用隔离监控时，在原命令附加：

```text
--capacity-input-manifest <私有0600清单JSON>
```

本批没有实际执行上述后台CLI启动；控制直接调用原createArchiveMonitor.runOnce/drain，未listen、未创建timer或启动常驻服务。零新增费用、外部API零依赖。

只读原件复核：`python verify_hook.py`。旧12组原件独立保持，读取[README.md](README.md)与[publication.json](publication.json)；两组不是18个真实市场样本。

独审三类接续边界已另行修复及新增定向控制，见[BOUNDARY_REVIEW.md](BOUNDARY_REVIEW.md)。原v1源码/12与6组原件保留，未重跑。
