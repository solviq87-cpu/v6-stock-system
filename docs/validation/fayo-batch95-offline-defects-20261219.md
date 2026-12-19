# batch95 本地攒批统一收口（2026-12-19 晚）

基线远端 head `087b54d7a7f73e5cf0c3003264bb280e82d4378c`
（分支 `feat/muse-frontend-wiring-20261218`，草稿 PR #1149，
台账 #168，正式签收 453/1229）。本地攒 14 组统一测试审查、
单次推送，禁止小批；未扩 research、未扩指标。含并行未推
文件：MD18 缺口归因模块+专项测试、中央终裁、shard 审计
续跑至 5582/5582 明细（final2482）与审计凭据更新。
对象为 batch88–94 未覆盖面红队探针实证缺陷，原反例复跑
留永久回归（muse-batch95-offline-defects）。不自报转完整、
不改分布。推送前远端已由并行线推进至
`25ee989499a93c866de94ce9e282c04cb717d30c`（8 文件），
与本批 22 文件零交集，不覆盖；其中 wiring-state 变更
未纳入本地全量，待主工程统一回归。

## 本批 14 组（14 模块 + 专项测试 + 本凭据 + 并行文件）

1. md18 缺口归因（并行）：attribute/aggregate null 与畸形
   抛错 → undecided/failed 计数；坏代码/年份/fetchFn 此前
   拼 URL 真发请求 → 发前拒绝；20260230 不存在日历日照收
   → 拒绝；负成交额/小数成交量整份拒绝。
2. focus 名单：derive(null) 抛错 → 降空；对象账户标识
   String() 同为 [object Object] 可绕串户核对 → 明确
   account-cross；同股多行 codes 重复计数 → 去重。
3. m03 审计：auditM03(null) 抛错 → 降空；样本行天文量
   逐池 find 放大 → 超上限降 null 如实 gap。
4. scan 桥：create/fetchBatch/start/snapshot null 解构抛
   TypeError → 明确拒绝/降空；名册标签非字符串原样透传
   → 回退；超量名册整份不认（oversize 登记）。
5. 新浪名册：gapMs/maxPages 天文值分页近乎永不结束 →
   钳 5 秒/200 页；merge 畸形行抛错 → 跳过计数且不完整；
   fd173 字符串分母算出 200% 覆盖 → 分母须正整数、
   实扫超分母覆盖率 null。
6. 腾讯名册：boards 字符串逐字迭代、gapMs/maxPages 天文
   → boards 只认字符串数组去重限量、钳 5 秒/100 页；
   对象 toString 冒充代码判号段 → invalid；parse opts
   null 抛错 → 降默认；total 天文值拒绝。
7. boardShell：未知 kind 抛错崩前端 → error 空板不显正常。
8. hub 归一：normalizeHubResult opts=null 抛错 → 降空
   不全绿。
9. market 证据：SYS01 minutes 字符串/天文值原样组装 →
   只认 0–1439 整数否则用 now 推导/未判定；sources/
   snapshots/rows/pages/bars/indicators 大数组上限。
10. closure4：cardId='constructor' 原型链误入契约 →
    只认自有键 no-contract；fetchSinaQuotes opts=null
    抛错、重复/超量代码拼超长 URL → 明确拒绝；parse
    天文文本不全扫。
11. storage：fingerprint 循环引用爆栈 → 标记混入不抛；
    create/verify/params/cache null 入参抛错 → 降空/
    invalid；maxEntries 天文值 LRU 失效 → 钳十万；
    schema 列数上限。
12. p3a idem：id='constructor' 原型链读 .field 抛错 →
    明确非 simple12；items 非数组不 filter 抛错。
13. p2a 报价：ctx 非对象/now 天文未来值传进年龄判定
    → ctx 降空、now 须合理时点。
14. listView：size 天文值整表返回分页失效 → 钳 500。

附带：batch84/hub-shape 三处夹具写死 2026-12-19 时点、
跨日后正确判 stale 致全量 3 fail（batch94 快照同现，
非本批引入）；改相对时点，不放宽新鲜度判定。

## 三计数（分开，不混）

- 专项测试：本批新增原反例 14/14；本地全量
  3022 pass / 3023，fail 0、cancelled 0、skipped 1
  （LIVE 小量公开请求，离线跳过）。fail/cancelled
  为 0 才推送（首跑 3 fail 为上述日期时炸，修复后
  全量重跑通过）。
- 功能完成：本批为离线缺陷整改 + 并行 MD18 归因文件
  收口，不自报新增完成数，1229 分布不变
  （453+362+390+24）；MD18 中央终裁销账 0、剩余
  310 不变。
- 正式签收：453/1229，新增 0；未合并、未部署、
  不签收、不申请交付。

## API 小审查

整批单次 gpt-5.6-sol 小审查，消耗 651 tokens
（prompt 251 + completion 400，completion 全为
reasoning、正文为空），按指令失败不重试，审查结论
未取得，如实登记不冒充已审查。本地自查风险登记：
上限钳制（名册页数/间隔、listView 500、缓存十万、
大数组上限）为本层口径，主工程集成若需放宽须正式
评审；null/畸形降级只覆盖本批探针面，getter 抛错/
Proxy 等异常面未全覆盖；skipped 1 仍为未验证盲区。

## 未验

真实回包逐卡、正式入口实测、真机双端、自然盘中实收、
飞书实发、真实写闭环、CI 终态均未验，待主工程集成
审查与统一回归。
