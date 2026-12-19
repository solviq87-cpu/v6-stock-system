# 第十二批红蓝独立审查整改凭据（2026-12-18）

基线 4fd5d0691a9d205c07cea0131ceedda2679dcebe（第十一批），同一分支
feat/muse-frontend-wiring-20261218 / PR #1149，不合并、不部署、不申请交付、不签收。
两路独立红方（不复用蓝方测试）结论均不干净，本批整改后干净轮次归零（仍 0）。

## 真正解决
1. 拒绝语义：标志字段语义字符串（locked:'locked' 等）、status 变体
   （permission_denied/HTTP 500/account_locked 等）、嵌套/数组/包装层拒绝、
   code E_TIMEOUT、allowed 非真值统一 payloadRejection；各模块弱判定
   （registry/batch1/10/11/13/14/15/16/boards/module04/shell/stock/runtime）
   全部接入单一真源；候选页 businessRejected 同步。
2. 脱敏：敏感键表补验证码/TOTP/CVV/身份证/银行卡/签名/CSRF 等；
   Authorization/Cookie 整段、带空格口令、URL key/sign/code、PHPSESSID、
   主流密钥前缀、PEM PGP/小写、身份证/银行卡/座机/验证码/海外号；
   stripSensitive 防 toJSON/__proto__/Date 别名/数字证件；正则二次回溯
   32k 约 4.9s → 28ms。
3. 写闭环：隔离写并发同键只执行一次、body/outcome 克隆防篡改污染、
   subject 作用域、回读同对象核对禁止跨对象拼凑；服务端配置校验、
   store.set 失败内存兜底防重执行、未过期幂等记录不淘汰满额拒绝、
   canonicalJson BigInt/循环安全。
4. 服务端身份：authorize 校验会话记录（伪造 {role:'edit'} 拒绝）、
   secret 拷贝/全零拒绝、clockSkew 校验；handler getter 异常不崩、
   GET 非对象结果 502、写中吊销/降级复检。
5. 候选链：依据否定/拒绝对象与数组不冒充、个股/证据身份必填、
   证据 K 线与个股步全字段一致、零量停牌、重复日期归一、
   expectedDate null 不关时效、simulated 快照、市场零值不报正常；
   绑定卡嵌套拒绝 invalid、未来时刻 invalid；新浪 HTTP 矛盾与超时竞速；
   权限集合与绑定表不可变；候选页串身份/旧股清理、逐卡角色取会话。

## 跑通（分开统计）
- 专项测试：409/409（403 + 6 永久回归 muse-closure-batch12.test.mjs）。
- 实际功能：仍 partial 口径；真实回包逐卡、正式入口集成、真机、
  盘中、飞书、写闭环实调未验。
- 真实业务签收：453/1229，本批新增 0。

## 剩余 / 无法独立
- 连续两轮独立无新致命/高风险未达成（本轮发现新高风险，归零）。
- partial 真实回包逐卡、6 卡字段契约、RT095、正式入口集成、真机、
  盘中/飞书/写闭环实调。
- D24、453 逐条清单不在本仓、真实凭据核查、自然盘中、真机、
  正式签收与集成归主工程。
