# 第十三轮红蓝对抗 batch25 凭据（2026-12-19）

基线：batch24 629/629，提交 1e976762be01e000983843f641365deca6db3d17（第十二轮14文件已推送核对）。分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不申请交付、不签收。
两路红方独立审查（API sol 反例 + 探针实测，不复用蓝方测试）确认新高风险，干净轮次归零仍 0。

## 红 A 清项（高 5、中 4）
- H1 标志值域：locked/denied/stale/revoked:"enabled" 等不拒绝，反向 available/ready/valid 等:"disabled/invalid" 放行；FLAG_FALSEY 移除 enabled/available/live/valid，isExplicitFalseFlag 补反义值。
- H2 Map/Set 载荷绕过 payloadRejection；补同口径。
- H3 模拟来源漏判 useMockData/devMode/shadowMode、source:cache/archive/snapshot/llm/缓存/预测；补前缀归一与强来源。
- H4 凭据键/脱敏漏 keytab/kubeconfig/wpaKey 等、AWS ASIA、敏感 URL 尾段、(at)/(dot) 邮箱；补齐。
- H5 fuseQuotes 空白/数字 source 计独立源、mainFundFlow/radarEvents 数字 code、screenSources 空白/数字 id；严格字符串。
- 中：dedupeMoves/uiState/moveFreshness、rateLimit/failover/canCall/scheduleDue 非法状态、sectorMove 重复计权/orderBook 畸形档、写后置 qty:true/watch enabled:'true'/幂等 scope 碰撞。

## 红 B 清项（8 组）
- 回读核对 BigInt/循环抛穿透、NaN 与 null 误判相等；安全 eq + 全包裹不抛，executor 收敛终态，executeWrite 保留幂等键。
- 超时 2^31 溢出、maxRetries=Infinity 无限重试；钳制与有限校验。
- 调用方 abort 不取消；abort 竞速拒绝。
- auth 稀疏数组 DoS、毒化 getter、prune 抛穿、token 缺 acct 跳过绑定；fail-closed。
- handler POST 畸形 outcome 裸 500；形状校验 502 state:unknown 禁换键。
- server-write prune 抛穿、canonicalJson 碰撞；503 与裸标签。
- atomic-claim 墓碑缺 epoch 毒化、gen+epoch 双耗尽 fencing 碰撞；补 epoch:0、拒绝回收。

## 测试与统计（分开计）
- 专项测试：新增 batch25a 10 条 + batch25b 11 条；全量 `node --test V6_BO/test/muse-*.test.mjs` **650/650 通过**（629+21，fail/cancelled 0），父级复跑确认。
- 实际功能：仍 partial 联调预览口径，不新增功能完成声称。
- 真实业务签收：453/1229，本批新增 0。
- 干净轮次：仍 0，待下一轮红方独立复攻。

## sol API 消耗
红 A：4531 空返回 + 1516 = 6047 tokens。红 B：6868 空返回 + 4024 = 10892 tokens。本轮合计 16939 tokens。

## 剩余/无法独立验证
真实回包逐卡、正式入口集成、iOS 真机、盘中、飞书实发、写闭环实调、D24、453 逐条清单未验。strictReadbackMatch null 标量不核对留口径决策；前端 readback 内存对象可能含 BigInt；缺 acct 旧 token 须重新登录。
