# 第十一批整改凭据（2026-12-18）

用户明确批准继续处理本地源码快照并修复推送。基线 af7d90c，同一分支 feat/muse-frontend-wiring-20261218 / PR #1149，不合并、不部署、不申请交付、不签收。

## 真正解决
1. 脱敏：独立邮箱、手机号变体（+86/0086 国家码、空格/连字符分隔）、PEM 私钥块（含残片）一律抹除（muse-wiring-sensitive.mjs）。
2. 拒绝语义变体：字符串 httpStatus/statusCode/errno/ret、数字 status>=400、code 数字非 0/200 或字符串错误词统一判 rejected；六位股票代码字符串不误伤（muse-wiring-state.mjs payloadRejection）。
3. 非法时刻：isStrictDateString 校验 HH<=23、MM/SS<=59，99:99:99 不再通过。
4. fetcher 超时：createCandidateChain 新增 timeoutMs（默认 8000），超时报 timeout 不永久 pending，定时器清理不拖进程。
5. 绑定卡字段语义：否定语字符串（无信号/未判定等）不算 present；date/asOf/recordedAt 严格日期、code/symbol 六位、offset/limit/skipped 非负、codes 六位数组，形态非法标 invalid 且整卡 invalid（muse-closure-batch4.mjs）。

## 跑通（分开统计）
- 专项测试：402/402（397+5 永久回归 muse-closure-batch11.test.mjs）。
- 实际功能：仍 partial 口径；真实回包逐卡、正式入口集成、真机、盘中、飞书、写闭环未验。
- 真实业务签收：453/1229，本批新增 0。

## 剩余 / 无法独立
- 红方独立复攻结论待回；本轮发现新高风险则干净轮次归零。
- partial 真实回包逐卡、6 卡字段契约、RT095、正式入口集成、真机、盘中/飞书/写闭环。
- D24、453 逐条清单不在本仓、真实凭据核查、自然盘中、真机、正式签收归主工程。

## 红方独立复攻（不复用蓝方测试）与再整改
红方发现 4 类新高风险，已全部修复并转永久回归（专项 403/403）：
1. PEM 在 JSON/key=value 形态漏密钥体（正则顺序）→ PEM 脱敏移至最先。
2. 手机号点/括号/下划线/全角分隔漏检 → 分隔符全集+全角归一+零宽剥离；cellphone/telephone/mail 入敏感键表。
3. payloadRejection 变体贯穿 partial/partial-ok（status fail/timeout/404、failed/isLocked 标志、errorCode/result/state、httpStatus 带文案、字符串 code、嵌套 data/result、全角零宽）→ 拒绝全集扩展。
4. validateBoundCard present 虚假（verifiedLive:'false'、分数分页、嵌套否定语、未来日期、剥离后空对象、action:false）→ 字段语义强化；旧测试 outcome pending present 期望同步修正为 3。
另修：被取代轮次超时覆盖（代次守卫）、timeoutMs 参数校验、ISO 分数秒/时区合法时刻不再误拒。
本轮发现新高风险，按收敛机制干净轮次归零（仍 0），连续两轮未达成。
