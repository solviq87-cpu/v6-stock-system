# 第 33 项：原定时器接通严格收盘观测生成与私密日报

## 当前交付

本轮修复已在独立工作区 `outcome-consumer-worktree` 冻结，交由 root 集成；本代理未修改 root 源码。最终补丁 [outcomes-consumer.patch](outcomes-consumer.patch) 相对于 `ef7cc41482107f4f7ff53a599a39fdba818db49f`，只涉及三个文件：

- `V6_BO/server.js`：原 `buildOutcomesReport`、`pushOutcomesReport` 及两条过期说明。原交易日 17:00–23:59、每 60 秒、`_outcomesBusy`、`sentToday` 调度保持。
- `V6_BO/scripts/pushed-outcome-review.js`：导出并实际复用原唯一 writer；CLI 仍调用同一个 writer，原 wrapper、schema、文件锁、临时文件、fsync 与 rename 保留。
- 新增 `V6_BO/tests/assistant-outcomes-report-consumer.test.js`：从实际 server 源码提取原函数与原定时块，配合真实临时文件、真实严格 writer，隔离原私密队列边界。

初始工作区 detached 于 `28abdbbc` 后补入 root 当时 9 个已跟踪和 9 个新增 runtime/tests 文件；与 root 原冻结清单 **3573/3573 逐字节匹配**，指纹 `8e4a506d0a1b3c2002cab0ea6de400cf1e941b194a69a902ec5c5097999a86d8`。最终该清单中只有上述 server 与 writer 两个既有文件变化，另增一个测试；原验证见 [ROOT_BASELINE_MATCH.json](ROOT_BASELINE_MATCH.json)。Root 已独立继续 P04/P11，因此不把这次范围证明写成当前 root 全树仍未变化。

最终补丁 SHA-256：`2629ac20949e6fb2714c4e52274f3ed60a9f1212412e318c6f382d97165a74f2`。在 root 当前工作树只读 `git apply --check` 已通过，具体合入/组合验收由 root 负责。

## 原断点与实际接线

原 `buildOutcomesReport` 只读取 `stock-dashboard-artifacts/daily-brief/_all_outcomes_report_<ds>.json`，直接相信 `summary.total`、`winRate`、`topDiffs` 等派生字段。既有严格 writer 的调用链只有 `_learn_pushed_outcomes.js -> scripts/pushed-outcome-review.js.main()`；检查 server、package、仓库 workflow 与 scripts，没有原正式调度调用该 writer。旧注释所称外部 16:43 automation 不能作为已经接通严格生成器的证据。

第一版仅换 reader，确实依赖人工产生 `learn_pushed_outcomes_review.json`，不能称第 33 项日常链路接通。本次补齐后的真实链路为：

`原每日 timer -> pushOutcomesReport -> 原主实例/privReady/sentToday 门禁 -> 读取有效当日 strict 档案；若缺少则原唯一 writer 读取现有 pushlog/.kline_cache -> 严格档案写后读回 -> 原 pushAll(msg, true, {private:true})`。

没有新增定时器、采集器、网络来源或外部 automation。`buildOutcomesReport` 保持只读，单独预览不会触发生成。已有有效当日报告直接复用；原私密队列返回 false 时不设已发标记，下一次原 tick 重试通知而不重写档案。

## 数据与报告口径

writer 仍只从原推送流水中取同日、盘中、无矛盾的网关受理记录，按原证券/日期身份去重。只使用已有 K 线缓存中同日唯一收盘观测及原 `receivedAt`；没有缓存、收盘前或未知时间、重复日期、错误证券等均不能制造结果。已有规范历史保留，冲突同日记录、损坏或不兼容历史阻止覆盖。没有回退旧 summary。

reader 与原 CLI 使用 `V6_PUSH_OUTCOME_ROOT || V6_BO` 的同一位置，校验原 schema、目标日、生成时间、全部 canonical samples；沿用常规文件、非符号链接、32 MiB、writer lock 约束，并核对 descriptor/文件名当前 inode、大小、时间。读取及 `closeSync` 异常返回 null。

正文从已验证 canonical samples 重新计算当日及最近 30 个有观测日期的描述统计，**不信任保存的 summary、coverage 或 titleStats**。明确区分：

- 观察的是当日收盘相对昨收的方向，不是推送后收益、净收益或策略效果。
- 涨停标签未知不填 0；按原消息标题分组可能重叠。
- 原网关受理不代表设备收到或阅读；研究 `runId` 反馈不当作 `messageId` 阅读率。
- 完整推送总体和未观测数量保持未知；截断的 pushlog 不能认证覆盖完整。
- 来源没有因此取得独立核验、训练、策略晋级或交易批准。

## 失败、重试与恢复

原定时窗口与一天一次发送语义保持。生成失败时，相同原文件状态只处理一次，避免每分钟反复读全部缓存、写锁或记录同一错误。进程内失败键包含原 pushlog、已识别证券缓存、strict 文件、原 lock 及目录身份；它只决定是否重试，**不是完整性、证据批准或 TTL**。目录 mtime 不参与键，避免自身 lock 创建/删除造成假变化；文件使用 inode、mode、大小和原纳秒时间。

原输入更新、缺失缓存出现、lock 释放、人工修复损坏档案、跨日或进程重启，均保留下一次原 tick 重试机会。临时 IO/权限错误不记为稳定失败。原 future receipt 到达自己的原始时点时允许重新验证；不改写时间，也不让收盘前缓存随着等待变成合格收盘证据。

零合格样本、缺缓存或 unknown 受理不会写空成功档案、不发消息、不设已发标记。原锁不删改，旧损坏文件不隔离/覆盖，恢复由原资料变化触发。重试记忆只在进程内，没有新账本。

## 证据与计数

| 阶段 | 精确结果 | 日志 |
|---|---:|---|
| 旧 reader 首次夹具 | 1/11，10 败 | [before-first.tap](before-first.tap) |
| 强化默认目录实际样本断言后的 reader 修前 | 0/11 | [before.tap](before.tap) |
| 第一版 reader 修后 | 11/11 | [after-first.tap](after-first.tap) |
| 第一版关联回归，尚未补自动生成 | 54/54 | [related-final.tap](related-final.tap) |
| 保留原 11 项，新增 12 项实际调度/生成/IO 检查的修前 | 12/23，11 败 | [generator-before.tap](generator-before.tap) |
| 生成接线与 IO 修复后 | 23/23 | [generator-after-first.tap](generator-after-first.tap) |
| 当前最终实际入口与原 CLI/receipt 关联 | **66/66**，失败/取消/跳过均 0 | [generator-related-final.tap](generator-related-final.tap) |

生成阶段新增 12 项中，原只读预览边界本已通过，另外 11 项失败后修复；不能把整个 23 项写成 0/23。旧 54 与现 66 重叠，不相加。最终关联还包含原 `_learn_pushed_outcomes.js` CLI 子进程案例，验证 wrapper、参数、合并、幂等、拒绝冲突与旧文件保留。

测试使用合成但契约真实的临时流水/缓存，实际调用原 writer 和原 timer，发送停在隔离 `pushAll` 边界；它证明接线行为，不是生产行情、真实网关或手机已读验收。

```bash
node --test --test-reporter=tap tests/assistant-outcomes-report-consumer.test.js tests/pushed-outcome-review.test.js tests/fayo-a-pushed-outcome-integrity.test.js tests/notification-delivery-view.test.js tests/fayo-a-notification-receipt-integrity.test.js tests/reference-review-followup.test.js
```

工作目录为独立工作区 `V6_BO`。`node --check server.js`、`node --check scripts/pushed-outcome-review.js`、`git diff --check` 通过。精确文件/补丁/日志摘要见 [validation.json](validation.json)。第一版补丁与说明分别保存在 [outcomes-consumer-first.patch](outcomes-consumer-first.patch)、[README-consumer-first.md](README-consumer-first.md)，仅作过程记录；旧“等待人工 CLI”依赖不代表本轮现状。

## 剩余真实依赖及回退

当前链路不再依赖未接通的外部生成 automation。运行仍需要：原主实例、原私密通道可用、原私有目录可写、有真实盘中受理流水和原收盘后缓存；这些现场条件尚未由本专项验证。原流水可能截断、来源完整性未独立验证、设备接收与阅读没有可靠回执，均继续未知。原统计只有描述性 close outcome，没有可证实的推送后净收益；不据此宣称第 33 项全部价值验收或原 36 项/H01 已完成。

原 writer 同步读取本地文件，首次有新输入会执行现有严格生成工作；没有新增后台 worker。原存储容量/完整性和日常缓存是否及时形成仍由原运行设施负责；本专项未做生产容量压测。日报发送沿原私密队列，配置偏好是否全部接入由后续原研究通知专项继续核对，不能据此称统一目录准入完成。

回退仅回代码，保留严格结果、旧文件、pushlog、K 线原证据及研究记录；不能删除新档案或替换数据卷来伪造兼容。退回旧 reader 会再次暴露未校验派生统计，部署方应停用该日报或保留兼容修复。此前 archive/index 同版完整绑定及私有卷约束继续有效。

未运行全量或浏览器，未访问凭据、生产私有数据或真实网关，未实际外发、提交或部署。Root 集成后统一验证。
