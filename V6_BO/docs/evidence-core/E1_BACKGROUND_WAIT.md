# E1 第七轮：补证等待与公平边界

父 e265043134697179d1fa6e6629a2dd9a7d0966df。读回核查发现原缓存 TTL 30秒而原背景 tick 60秒；只同步 read 会在每轮触发原 worker 后返回 pending，可能长期不进入补证。新增仅原自动任务使用的 readReady：普通请求仍只读内存、不等待；自动任务加入最多一个已调度 worker 批次，保留55秒原超时与现有共享 worker admission，不创建新 worker/服务/网络请求。实际完成后用真实时点读取原校验回执，不用本次读取冒充首次已知时间。角色、交易日、时段和时钟在等待完成后重检；恢复为原角色也不能复活旧授权。按最多10只轮转，防止首批有完整证据时后续候选永远没有补证机会。原历史优先、原收盘约束、预算和退避保持。无新采集适配器。

新增3项 Node 测试覆盖真实缓存入口（注入明确合成 readAsync）、轮转、跨授权等待。实际隔离 V8 3/3，运行精确 cache 与 background 实现，worker_threads、trace、AbortController、时钟调度包装及断言为替身，非真实 Node worker 或供应商测试。首次隔离执行因缺失 AbortController 中断，加入明确测试替身后重跑。精确全量 CI 仍待。server.js 仅 read→readReady 锚点变动；保留总管及 E2/E3 其他路径。无部署。
