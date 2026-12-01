# E1 原来源调度冷却与健康回执

父提交 8149eba2a7242eab6b4b3aba257de10490391c9b。不新建调度器，修复既有 createMarketSourceCadence 中多个消费者请求同一 source key/session 时，较短 minIntervalMs 可绕开原冷却；并行合并时原实现也丢失更严格的等待要求。新实现同一 session 使用已见最大 interval，收盘/交易日换档仍保留原语义。不改变原 wire governor、调用者业务门禁、网络来源、发布或交易。不同 session 及不同 key 必须由原业务定义统一规范，本补丁不声称全局供应商限流或跨进程锁。

新增 read.health(key) 只读内部投影：queued/collecting/callback-fulfilled/callback-rejected/clock-unverified，实际 dispatch、完成回执、当前 cooldown。无原始值、错误字符串、URL、凭据，evidenceVerified=false。不能把回调成功作为真实证据、接口持续可用或独立认证；尚未公开 HTTP。

## 验证
实际本地 Node v22.16.0：
- 原 module Git blob 1c01c1d1c54b75a6f3874838dce1902cab4bae84 与 dev 精确一致。
- 新 module blob 54b139cc6da3d34e44ea7ee961bbc2173ce78d0f；新增测试 blob fdef3234fa1047289cd6201c0855887b4a5df965。
- 命令 node --test V6_BO/tests/e1-market-source-cadence.test.js，修复前 1/5（4失败），修复后 5/5（0失败）。node --check 新模块成功。为局部目录定向执行，非完整仓库回归。
- 实际原测试源码与新增测试通过隔离 V8 运行 15/15，仅 node:test/断言为替身。原测试未删改。
- 修复前较短周期在 1000ms 时提前第二次调用；修复后保留60000ms冷却，到边界才第二次调用。模拟时钟的请求计数对比不是网络吞吐或实际市场性能基准。

## 并行边界
#660、#661、#662 当时活动 PR 的文件清单已核对，原 cadence 模块/新增测试路径无重叠；共享 HANDOFF 与 DEPLOYMENT 仅追加，合并保留所有组。#662 的市场数据路径不改动。E1 任务13、16局部推进；真实接口健康、原预算/任务调度接入、跨进程恢复、全量 CI 及效能验收仍待。无数据迁移，回退仅撤销本提交；禁止回退后以更高频访问供数端。
