# 架构收敛第三轮凭据（2026-12-18）

基线 batch13 425/425，同一分支 feat/muse-frontend-wiring-20261218 /
PR #1149，不合并、不部署、不申请交付、不签收、不推送（由主线推送）。
两路红方独立发现致命 3 类、高 11 类，本轮逐条改代码 + 永久回归；
连续两轮独立无新致命/高风险仍未达成（须下一轮红方复攻后计数）。

## 红A 整改
1. 致命中文敏感：isSensitiveKey 中文子串（密码/验证码/密钥/令牌/身份证/
   银行卡/社保/护照/手机号/邮箱/住址/实名等）；redactText 中文标签
   （密码:/验证码是/密钥=/令牌 空格等）整值抹除。
2. truthy 收敛单一真源 isTruthyFlag/isExplicitFalseFlag（state）：负向标志
   存在且非明确否定值即成立（locked:2/-1、blocked:'blocked!'），
   unlocked/fresh/expired 未来日期不误伤。
3. payloadRejection fail-closed：归一化重复键值矛盾任一顺序拒绝
   （view 改 null-proto，constructor 键不误判）；深嵌 >12 返回 error
   不再 null 放行（57 处直调同口径）。
4. ack 变体：包装层（root/data/result/meta）逐层核 simulated/dryRun/noop
   truthy、applied/changed 明确 false；status 非成功终态（in_progress/
   处理中/waiting 等）一律 invalid；正向证据须显式（data 非空不再算）。
5. semantics gate：包装层 data/result/meta 深层逐层信封校验
   （status/denied/locked/code/meta:{ok:false}/data.meta）；身份键归一化
   全集（ID/task_id/全角/data.id）；ENV_KEYS 补 errorFlag/isFailed 等；
   dispatchBinding/dispatch423 数组载荷同样过 gate；模拟载荷拒绝。
6. 脱敏缺口：ssn/passport/homeAddress/realName/openid/unionid/address
   键；同形字 tοken（键判定 + 文本拉丁语境归一）；verification code
   空格形态；银行卡连字符分组；token 逗号后整值抹除；/hook/ 路径；pass=。
7. 会话信任：registerTrustedSession 公开自登记废弃（调用即抛错）；
   登记权收归 createSessionTrustAuthority 闭包快照，登记后改
   role/sub/sid 视为篡改拒绝，revoke 注销快照；server-auth 内部持有
   权威并登记其签发会话，handler 透传 executor 核验。
8. isNegativeBasisText 补没有证据/缺乏依据/待确认/未确认/无法核实/
   insufficient-evidence/no-evidence 等。

## 红B 整改
1. 致命F1 服务端执行器：apply 结果必过 ack 信封（simulated/undefined/
   数组/queued/重复键矛盾/深嵌 ok:false 均 invalid-ack/rejected 入幂等
   终态）；回读必过信封 + writePostcondition，verify 不能覆盖后置条件
   失败/空回读，echo/pending echo 不 verified；handler GET 结果过
   validateEnvelope（畸形 502、业务拒绝 422）。
2. 致命F2 前端后置条件权威集合口径：仅顶层集合键/data·result 包装集合/
   顶层实体，ops/history 不冒充；holdings 核 qty/price/name/date/id/
   accountId 全字段、remove 按 id；alerts ack 无 id 拒绝、create 核
   权威集合行；paper 本账户实体严格绑定（无账户实体串账拒绝）；
   receiver prefs 逐项核对；backtest 指标须权威实体 + ack 运行标识
   绑定（旧 metrics 不绑定拒绝）；echo 实体（字段全为写入字段）不证明生效。
3. planWrite 必填：alerts create 须 code+level、ack/update 须 id、
   receiver preferences 须非空 prefs、holdings add 须数量、update 须
   变更字段、qty 0 拒绝、code 须字符串、date 须合法日历日。
4. executeWrite/writeReadback 无服务端会话不执行（自报 role 零调用）；
   预览须显式 allowUntrusted 且结果 trusted:false；/local/ 本地偏好除外。
   服务端 executor 缺 sid/role/expiresAt 或已吊销一律 401。
5. 前端幂等键保留：同意图（actor+route+canonical body）失败/未知重试
   复用同一键，成功终态释放，保留 30 分钟。
6. memFallback 影子记录过期重放只回放/冲突，永不重执行。
7. 权限集不可变门面：不导出真实 Set，Set.prototype.delete.call 直接
   抛错；内部判定用私有 Set；shell 路由表兼容可迭代门面。
8. 候选链：回包 simulated/dryRun/provenance=simulated 如实报 simulated
   不报 partial-ok 且 simulated:true；成员 poolId 串池拒绝；负面
   recommendation（不推荐/回避/卖出/avoid 等）不放行。
9. 原子占键：claim/reclaim/release/renew 全进 per-key mkdir 互斥临界区
   （消除 check-then-act）；renew() 续租推进 fencing gen，回收 gen+1，
   旧持有人 release/renew 无效。

## 旧夹具调整（语义收紧，改真实内容）
- batch13：registerTrustedSession 改 createSessionTrustAuthority；
  executeWrite 预览显式 allowUntrusted；空数组 gate 改 empty 语义并补
  [{ok:false}] 拒绝断言。
- wiring-write：holdings add 补 qty；paper toggle 回读补 state；
  executeWrite 显式 allowUntrusted。
- five-level：executeWrite 显式 allowUntrusted；paper mismatch 改
  start vs stopped 真实后置条件失败。
- regression-l6/architecture：executeWrite 显式 allowUntrusted 使原意路径
  真正被测（不再靠 unauthorized 蒙混 ok:false）。

## 跑通（分开统计）
- 专项测试：443/443（425 + 18 永久回归 muse-closure-batch14.test.mjs）。
- 实际功能：仍 partial 口径；真实回包逐卡、正式入口集成、真机、
  盘中、飞书、写闭环实调未验。
- 真实业务签收：453/1229，本批新增 0。

## 剩余 / 无法独立
- 原子占键仍未接线到 executeWrite/服务端 executor（集成时由主工程注入）；
  互斥陈旧锁回收阈值 10s，临界区异常停滞超阈值理论上仍有双持窗口。
- 会话权威须集成方注入（auth.sessionAuthority）；前端 allowUntrusted
  仅预览，正式入口不得开启。
- backtest ack 无运行标识时后置条件 sufficient=false，空 body 严格
  回读不通过即不 verified（fail-closed，待主工程回包带 runId）。
- getter 翻转类非 JSON 威胁未全防；D24、453 逐条清单、真实凭据核查、
  自然盘中、真机、正式签收与集成归主工程。
