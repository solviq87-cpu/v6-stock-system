# 架构收敛第四轮凭据（2026-12-18）

基线 batch14 443/443，同一分支 feat/muse-frontend-wiring-20261218 /
PR #1149，不合并、不部署、不申请交付、不签收。
两路红方独立复攻（不复用蓝方测试）发现致命 6 类、高 11 类、中 15 类，
本轮逐条改代码 + 永久回归；发现新高风险，干净轮次归零（仍 0），
连续两轮独立无新致命/高风险未达成。

## 红A 整改
1. 致命 ack/gate 任意嵌套：validateEnvelope 模拟标记任意层拒绝；
ack 扫描全部嵌套节点（detail/info 等），applied 变体
（'0.0'/'尚未生效'/数组/深层）收敛 isExplicitFalseFlag。
semanticsEntryGate 任意嵌套对象层扫描身份/拒绝/模拟
（业务数组行不深扫，避免误杀行数据）。
2. 致命敏感整类：passcode/verification/accountNumber/iban/seed/mfa/sms/
keyFile/decryptionKey/magicLink/fullName/dateOfBirth/taxId 及
账号/账户号码/联系方式/微信号/支付宝/短信码/密保/出生日期/户名/开户行
入敏感真源；redactText 补标签/空格//密码是整段/seed phrase 整段/
reset-password·verify·magic-link·invite 路径/查询参数。
3. 高拒绝变体：标志键后缀归一（lockedFlag/isAccountLocked/dataStale/
authDenied/freshness）、驼峰状态拆词、中文拒绝语扩表、code 变体
（FAIL/500.0/HTTP_500）、httpStatus 字符串、ret 字符串；
数组行豁免不传染行内嵌套信封；ok/success/allowed 严格类型；
Error/Map/bigint 拒绝有意义。
4. 高候选链：simulatedMarker 单一真源（isSimulated/模拟数据/mock/深层）、
池身份必填、市场 note 不算数据、bar symbol 串股、嵌套 code 串股、
依据否定语扩表、嵌套 verdict/recommendation 负面扫描。
5. 高 423：zeroConsistent 优先级修复；必填字段类型域；
EV02/EV03 verdict 枚举+证据+全 fail 不判通过；
distribution423 如实（partial383/missing40/total423）。
studyCheck 来源字符串/决策时点未来/extra 类型日期校验。
6. 中：信封嵌套集合/日期/total 类型校验（members/bars/asOf/updatedAt）；
idempotencyScope 元组编码防分隔碰撞、NaN/undefined 区分；
幂等键保留不淘汰未过期；会话 sid 快照精确核对（补 sid 拒绝）。

## 红B 整改
1. 致命权限门面 forEach 泄漏真实 Set：回调第三参改门面本身，
delete/add 永久失效路径堵住。
2. 致命模拟回读 verified：simulatedMarker 进 validateEnvelope 全模式，
回读/handler GET 模拟数据一律 invalid，不 verified/不 200 透传。
3. 致命 executor 无 sessionAuthority fail-open：无权威一律 401
（工厂可注入 sessionAuthority，handler 路径不变）。
4. 高降级快照失效：setSessionRole/pruneExpired 同步注销已签发快照；
authorize sid 不当 bearer（会话对象须本实例签发）；
低熵/周期密钥拒绝（distinct<16 或周期串）。
5. 高 ack 身份绑定：holdings/alerts ack id 必须在回读权威集合，
无 ack/账户绑定旧行不证明本次写入（bindingRequired）；
echo 加 ts 不再冒充。
6. 高 pipeline 证据完整性：证据须带目标 code、id 唯一、时点 1 天内；
子对象模拟标记上限 candidate-simulated；入池须 22 池内；
雷达陈旧 degraded 进 incomplete 判定。
7. 高原子占键：meta 自带 ttlMs 校验 saneExpiry（异口径不偷活锁）；
gen 耗尽 fail-closed 不回退；过期 renew 不复活。
8. 中：done-unverified ok:false + trusted 标记；错误消息空格形态脱敏
（refresh_token/signing key/client secret/private key）；
memFallback 影子过期后保留期清理；store.entries 抛错不穿透。

## 自查发现
- 新浪未来行情字符串时刻比较跨午夜误判（23:55 后当日 15:00 报 invalid，
基线复跑 441/443）：改 epoch 比较修复，永久回归锁定。

## 旧夹具调整（语义收紧，改真实内容）
- 候选链池回包补 poolId 身份；holdings 写入补 accountId 绑定；
executor 夹具注入 sessionAuthority；distribution423 期望改如实口径。

## 跑通（分开统计）
- 专项测试：447/447（443 + 4 永久回归 muse-closure-batch15.test.mjs）。
- 实际功能：仍 partial 口径；真实回包逐卡、正式入口集成、真机、
盘中、飞书、写闭环实调未验。
- 真实业务签收：453/1229，本批新增 0。

## 剩余 / 无法独立
- 红方中风险未全清：planWrite 嵌套 prefs 白名单/跨账户归属（集成义务）、
apply 超时迟到落库、前端信任自铸（代码层无法区分集成方权威）、
幂等存储故障面细节、跨进程原子占键未接线 executor。
- partial 真实回包逐卡、6 卡字段契约、RT095、正式入口集成、真机、
盘中/飞书/写闭环实调；D24、453 逐条清单、真实凭据核查、
自然盘中、真机、正式签收与集成归主工程。
