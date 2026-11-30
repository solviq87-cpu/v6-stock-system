# H01 原发送授权器续审接线补充（独立候选）

固定集成基线：19eb5cdc6748eea224c536a7de3537da35e23dc0。此前独立规则候选 #647 / 3a9776fd 已获得原六工作流及两套 9944/9944；本候选不改变其历史回执，也不替代集成 .3 的验证。

实际缺口：集成运行器在原 durable queued/sending 后能通过 verifyReservationContinuation 复审，但 server.js 的 investmentAssistantSendAuthority.issue -> claim -> current 又独立调用 reviewInvestmentAssistantEvent，未携带运行器本次可信闭包。真实 catalog 在完整占位台账下返回 DUPLICATE_EVENT_VERSION。原 assistant-active-reservation.test.js 的 deps.send 为隔离替身；原 assistant-send-authority.test.js 的审核为受控固定策略，二者未连起来。

本补丁只新增 runtime 内部 WeakMap，将已确认原发送闭包绑定到本次原续审函数，交由原发送授权器一次性领取。未注册的调用/包装函数/客户端 options 中的标记不能得到证明；同一闭包不能再次签发，跨授权器也不能重复签发。原授权器仍独立审核当前完整规则和策略，保持一次性 token、权限、有效期、正文、原台账复核及原队列。保留旧策略路径，未修改 catalog 157 条内容、.3 指纹、传输、回执、额度或账户。

同一新增4个测试在修前全部失败、修后通过；原7个 H01 运行器测试修前修后均通过。此次执行使用隔离 V8 兼容测试器（真实仓库模块，Node crypto/assert/util/structuredClone/异步边界由测试器实现），不是原生 Node 全量 CI。完整工程与实际正式源输入、生产事实、TTL 审批、真实网关、设备及主实例均仍独立待验。原生复验：cd V6_BO && node --test tests/assistant-active-reservation.test.js tests/assistant-send-authority.test.js。保持原 CI 不变，交总管按固定增量接收，禁止以此替代生产验收。

修前与修后兼容执行记录见同目录 H01_SEND_AUTHORITY_CROSS_REVIEW.json。
