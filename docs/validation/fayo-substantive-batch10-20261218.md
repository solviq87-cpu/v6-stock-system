# 实质开发整改第十批（红蓝第六轮，2026-12-18 晚）

口径：不申请交付、不正式签收。统计分开：测试 397/397；功能签收
453/1229 不变，本批新增签收 0。
收敛机制：本轮红方发现新高风险并已修复，干净轮次归零；
连续两轮独立无新致命/高风险仍未达成，需下一轮红方零新发现
才算第一轮干净、再下一轮才算第二轮干净。

## 架构根因（反复虚假正常）
各模块自写 truthiness/meaningful/拒绝判定 → 收敛为单一真源
muse-wiring-state.mjs（isMeaningfulValue 递归、isRejectedOk、
payloadRejection 拒绝语义全集、isNegativeBasisText、isStrictDateString、
todayShanghai），batch4/batch5 共用，禁止再各写一份。

## 红方发现与修复（永久回归 muse-closure-batch10）
蓝方自查：新浪空/异股回包顶层 ok、无证据卡 {} partial、嵌套空
items、empty 矛盾、中文否定依据、日期垃圾后缀、双端模拟
空格/大小写/vw/%/calc 绕过、未来行情日 ok。
红方独立审查（不复用蓝方测试）F1–F3/H4–H8：
1. F1 新浪顶层 ok 与单股 stale/halted/invalid 脱钩、HTTP ok:'false'
   → 顶层聚合，单股非 ok 顶层 partial；HTTP 严格判定；重复行
   invalid；当日未来时刻 invalid。
2. F2 拒绝换字段名（status/success/denied/httpStatus/errno/ret）
   全链放行 → payloadRejection 单一真源三处共用。
3. F3 脱敏漏 JSON/复合键/Basic/URL 凭据/bearer/jwt/signingKey/
   token2/key → redactText 全形态 + isSensitiveKey 补全。
4. H4 矛盾字段只查首个（symbol 异股、tradeDate 旧、pool 异池、
   成员锁定、code 数组包裹）→ 全字段全查、类型严格。
5. H5 否定依据变体与无证据卡否定 items → 否定词表扩充并进
   items 判定，标点串不算依据，verdict 否定对象不算依据。
6. H6 双端模拟死 CSS/template/覆盖/1200px → template 剔除、
   meta 严格、overflow-x:visible 判 fail、固定宽 >640 拦截
   （静态模拟仍非真机，pass 不代表真机）。
7. H7 getter 重入绕代次 → 校验后与返回前复查代次。
8. H8 无 expectedDate 旧/未来全链正常、空市场、跨步收盘矛盾
   → 默认期望日=上海当日、市场须有数据、跨步收盘一致性。

## 实际跑通
全专项 397/397（391+6 永久回归）；红方原探针复跑 F1–H8
主体拦截；候选页脚本语法通过。未做真实回包逐卡、真机、
盘中、飞书、后端写实调、正式入口集成。

## 剩余重大缺陷
连续两轮独立无新高风险未达成（本轮先发现后修复，归零）；
partial 真实回包逐卡验收、6 卡字段契约、RT095 裁决、正式
入口集成、真机双端、盘中/飞书/写闭环实调；链 fetcher
无超时（永久 pending）未修；绑定卡字段语义（signal 无信号
仍 present）未查。

## 无法独立解决
D24、453 逐条清单不在本仓、真实凭据核查、自然盘中、真机、
正式签收。
