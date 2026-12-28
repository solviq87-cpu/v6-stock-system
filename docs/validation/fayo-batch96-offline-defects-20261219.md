# batch96 本地攒批统一收口（2026-12-19 深夜）

基线远端 head `71380a688c55d3a91f1ce89ef6f29d885fa4affa`
（分支 `feat/muse-frontend-wiring-20261218`，草稿 PR #1149，
台账 #168，正式签收 453/1229）。本地攒 14 组统一测试审查、
单次推送，禁止小批；未扩 research、未扩指标。对象为
batch88–95 未覆盖面红队探针实证缺陷，原反例复跑留永久
回归（muse-batch96-offline-defects）。

## 本批 14 组（15 模块 + 专项测试 + 本凭据）

1. 代码归一：opts=null 解构抛错 → 降空；
   hint='constructor' 原型链取继承函数冒充市场生成假 key
   → 别名只认自有键 invalid。
2. 日线：opts=null 抛错、期望日非法先发请求后判
   → 发前拒绝；除权标注克隆防篡改已验 bar。
3. 分时：opts=null 抛错、期望日畸形先发请求且对象
   期望日原样回显、text 正文无体积上限 → 发前拒绝、
   正文钳 1MiB。
4. 资金流：opts=null 抛错；opts.code 与 key 代码不
   一致按 key 取数却以另一代码报 ok（串股）→ 发前
   invalid；raw 附加字段对象/巨型字符串回显 → 钳制。
5. 分钟资金：opts=null 抛错、期望日非法先发请求、
   fetch 无超时信号可永久挂起 → 发前拒绝 + 8 秒超时。
6. 数据分层：巨型 id、对象 source/kind 原样回显
   放大输出 → id 钳 64、source/kind/date 只认短字符串。
7. 批量派发：ids 天文量整批派发结果放大 → 单批钳
   2000 并登记 overflow；batchOpts=null 抛错、
   chunkSize 天文值分片让出失效 → 降空/钳 512。
8. producers：rankRows 整行展开把 token 等敏感字段
   原样带出 → 剥离敏感键与非标量；normalizeRow
   kind='constructor' 迭代抛错 → 只认自有键；
   factorTotal 乘积溢出 Infinity 仍 produced、负
   权重照收 → 域校验；logSummary 天文量日志
   Math.max 展开爆栈 → 迭代求最大；
   normalizeObject requiredKeys 非数组逐字拆、
   __proto__ 键、嵌套敏感键回显 → 数组域校验 +
   递归脱敏。
9. 卡18契约：2026-02-30 不存在日、天文未来
   timestamp、负计数、巨型字符串/数组判 valued
   → 真日历日/时点域/计数域/体积域；supply/
   format/closeC06 null 入参抛错、负成交额计
   valued、广度天文计数供数 → 降空与域校验。
10. 卡层级：ctx=null 读 role 抛错 → 降空；
    extraRoutes 天文量键整表回显 → 钳 64 并登记
    extraRoutesTotal；summarize 畸形字段 join 抛错。
11. C1 证据：input=null 抛错；不存在日历日拼 URL
    真发请求 → 发前拒绝；池 total 负/小数/天文、
    天文日线数组进审计 → 域校验。
12. altdata：source='constructor' 原型链冒充已 vet
    源 usable=true → 只认自有键；buildGdeltUrl
    maxRecords=NaN 拼 maxrecords=NaN、经纬度越界、
    bbox 倒置、AIS mmsi 非数组、quota now=NaN
    抛错、fetchAltOfficial http 明文/带凭据 URL
    → 域校验、https 白名单、配额降级不抛。
13. wire08/09：summarizeWire08 null 行读 state
    抛错拖垮汇总 → 跳过计数；createGuardedWrite-
    Executor null 解构抛错 → 降空走 disabled。
14. 主备调度：plan/annotate/backoff/rateLimiter/
    scheduler/reportResult/enqueueFocus null opts
    解构抛错 → 降空；天文未来 quoteAt 毒化该股
    永不被新价替换、天文价格照收 → 时点/价格域；
    Retry-After 天文值退避近乎永不到期 → 钳 1 小时；
    限频天文容量/近零 refill 形同虚设 → 钳制；
    cycleStatus now=NaN 报 overdue=false 假正常
    → invalid-now。

## 三计数（分开，不混）

- 专项测试：本批新增原反例 14/14；本地全量
  3036 pass / 3037，fail 0、cancelled 0、skipped 1
  （LIVE 小量公开请求，离线跳过）。fail/cancelled
  为 0 才推送（首跑 2 fail 为本批口径过严：合成
  小时点夹具与空 invalid 项，修正后全量重跑通过）。
- 功能完成：本批为离线缺陷整改，不自报新增完成数，
  1229 分布不变（453+362+390+24）。
- 正式签收：453/1229，新增 0；未合并、未部署、
  不签收、不申请交付。

## API 小审查

整批单次 gpt-5.6-sol 小审查，消耗 599 tokens
（prompt 320 + completion 279）。结论：null opts
降空仅适用于可选参数、必填配置应明确报错；
敏感键递归覆盖；数值入口统一有限性与业务域、
非法值宜拒绝而非静默钳制。本地核对：本批
prototype 键与嵌套递归脱敏已覆盖；fetch 类
null opts 降空后无 fetchImpl 即 missing/invalid
不发默认请求（C1/altdata 默认 fetch 为既有
设计，登记待主工程集成评审）；容量类钳制与
日期/计数类拒绝已按此区分，Retry-After 钳
1 小时为本层口径待主工程确认。

## 未验

真实回包逐卡、正式入口实测、真机双端、自然盘中
实收、飞书实发、真实写闭环、CI 终态均未验，
待主工程集成审查与统一回归。
