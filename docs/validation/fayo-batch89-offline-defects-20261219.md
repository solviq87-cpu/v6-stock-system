# batch89 本地攒批统一收口（2026-12-19 晚）

基线远端 head `d814847a710b4585e95f0bddc1fa00de49afb960`
（分支 `feat/muse-frontend-wiring-20261218`，草稿 PR #1149，
台账 #168）。本地攒 16 组离线缺陷统一测试审查、单次推送，
禁止小批；未扩 research。不自报转完整、不改分布。
并行线在写文件（wave16-23、rootcause A-H、326 等）未纳入
本批推送，不覆盖并行。

## 本批 16 组离线缺陷（原反例复跑，muse-batch89-offline-defects）

1. 源排序（takeover-01 rankSources）：缺 id/重复 id/小数
   样本此前照常打分排序 → 不打分。
2. 批次去重（dedupeBatch）：String 强转使 1/'1'/异对象
   同值去重 → 类型敏感判定、非标量值整组隔离
   （undefined 仍可去重，池行无 price 不误杀）。
3. 分页缺口（pageGaps）：小数页/小数总页 floor 后报
   complete、天文总页循环失控 → 整数域 + 总页上限。
4. 交易阶段/跨日（sessionPhase/crossDayGuard）：分钟
   9999/-5 猜阶段、2026-02-30 两边相等放行 → 域外
   unknown、非法日期拒绝。
5. 异动去重/时效（takeover-02）：now 非法时未来异动
   保留、at=0 保留、2026-02-30 滚动判 fresh → 剔除/
   unknown。
6. 池状态（poolState）：同 code 重复行 count=3 而
   codes 仅 1 → count 与 codes 一致。
7. 源标识（takeover-03 normalizeSourceId）：
   'constructor' 取原型链函数、非字符串强转造 id →
   自有属性判定、非字符串返空。
8. 涨速（calcSpeed）：相邻跳变 >50%/同刻冲突产出
   涨速 → 整组 missing（与雷达离线同口径）。
9. 盘口（orderBook）：买卖价差超涨跌停带宽、小数
   档量照常 calculated → missing。
10. 可卖量（takeover-04 sellableQty）：null 抛错、
    qty/quantity 与 date/buyDate 别名冲突静默取一 →
    返 null。
11. 交易费用（tradeCost）：500% 佣金照算、null 费率
    抛错 → 费率域校验 missing。
12. 复盘收益（takeover-05）：域外收益（<-100）计
    命中/盈亏比、无效样本占多数仍 healthy → 域过滤、
    invalid-majority unknown。
13. 时间切分（timeSplit）：ratios 非三段照切、非法
    purge 静默回退 20 → missing 不猜。
14. 会话（takeover-06 sessionExpired）：null 抛错、
    未来活跃时点/负空闲超时判 active → expired。
15. 输入校验（validateInput）：数字代码强转 ok、
    天文金额 ok → 严格类型与金额域。
16. 后端契约（muse-backend-contract）：畸形 list
    validate/render/contractForId 抛错 → 不抛、
    不报 ok、不渲染冒充清单。

附带：batch82 MD06/MD14 前提更新——源头修复后旧判定
不再 executed，断言改为源头+复核双拒绝（原前提失效，
非放宽）。

## 三计数（分开，不混）

- 专项测试：本批新增原反例 16/16；受影响复跑
  （batch89+core-chain+batch82）95/95。本地全量分段：
  首段 1840 pass（5 fail 中 MD06/MD14 前提与
  core-chain 为本批引起、已修并复跑过；late-settle
  时序抖动复跑过；1 fail 为并行未推
  muse-p1b82-execution 未接判定真源，非本批文件、
  不在推送集），余段 504 pass/505、fail 0、
  cancelled 0、skipped 1。推送集为基线 d814847 +
  本批 10 文件，基线全量 2245 pass/2246。
- 1229 分布：已签 453 + 代码完整等集成 362 + 还需
  继续开发 390 + 外部阻断 24 = 1229，本批不改桶、
  不自报转完整。
- 正式签收：453/1229，本批新增 0。

## 审查与未验

- API `gpt-5.6-sol` 整批单次小审查 697 tokens
  （prompt 297 + completion 400）：空返回，按口径
  不重试，如实登记。
- 未合并、未部署、不签收。真实回包逐卡、正式入口
  集成、真机双端、自然盘中、飞书实发、真实写闭环、
  干净环境 CI 仍未验，外部项不冒充。并行线全量
  收口（p1b82 判定真源等）归中央集成，不在本批。
