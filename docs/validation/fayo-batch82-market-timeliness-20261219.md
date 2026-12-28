# batch82 行情接口/数据源/时效分类核查与接近完成项补强（2026-12-19）

只改独占新文件（模块+测试+本文），未改共享 semantics/runtime/takeover，
避开并行线。未合并、未部署、不签收、零新增费用；推送归统一代理串行。
核查时远端 #1149 head `ec5e3dd`（草稿，未合并）。

## 最新代码分类（C329 口径，semanticDistribution329 实测）
- 模块01 行情数据中心 30 条：full 12 / partial 18 / generic 0。
  - full（纯判定可完全决定）：MD04、MD05、MD06、MD07、MD08、MD09、
    MD10、MD12、MD14、MD26、SYS01、SYS02。
  - partial：04.a、04.b、FN110、FN112、RT071、RT073、MD01、MD02、
    MD03、MD11、MD13、MD17、MD18、MD27、SYS03、SYS04、SYS13、SYS38。
- 模块02 实时异动 4 条：partial 4（15.a、15.b、18.a、RT016）。
- 外部阻断（D 类，代码无法独立解决）：MD15、MD16（模块01）、
  MD34、MD35、MD36（模块02）、R24（生产行情验收）。
- 1229 分布 full37/partial715/missing477 不变；真实签收 453/1229
  新增 0；干净轮次仍 0。full 只指纯判定层，不等于正式签收。

## 补强（16 组，原反例旧 dispatchBinding 均 executed 假正常）
新独占模块 `muse-batch82-market-timeliness.mjs`
（`auditMarketTimeliness`，pass/rejected/incomplete/missing，
acceptance 恒 not-formally-accepted），测试逐组先复现旧假正常、
再断言新复核拒绝，合法载荷 pass 不误杀：
- MD01 额度超限/重复源/空白 id 此前判核清，现 rejected。
- MD02 空字符串覆盖此前 executed（screenSources accepted=0 仍通过），
  现四维（市场/交易所/字段/证券）非空才 pass。
- MD03 连续故障 999+成功率 100%、无样本分母此前 executed，
  现须样本分母、连续故障 ≥5（熔断阈值）rejected。
- MD04 单请求总耗时一年此前 executed，现 >10 分钟 rejected。
- MD06 重复源 id/样本 30.5 此前参与排序，现 rejected。
- MD07 主备同时点价差 10 vs 99 此前静默取主源，现冲突 rejected
  （>0.5% 与融合容差口径一致；是隔离判定非删数据，合 MD12 不平均）。
- MD10 attempt=-5 此前 executed（退避不可算），现 rejected。
- MD11 同键异价、quoteAt='x' 此前 executed，现异价/未来/上海日期
  与 day 不符 rejected。
- MD12 NaN/null 价格行此前 kept 去重，现 rejected 须隔离。
- MD13 上轮过期 1 天/未来时点满覆盖此前 executed，现 rejected；
  覆盖未满 incomplete（10 分钟一轮是台账判据本身，非删数据）。
- MD14 小数/负页码此前凑齐 complete，现 rejected；缺页 incomplete。
- MD17 docUrl=javascript: 此前 executed，现仅 http/https。
- MD18 重复交易日虚增分母此前 executed，现 rejected；缺口 incomplete
  不以连续率冒充补齐。
- MD27 自依赖/重复 id 此前 executed，现自依赖/成环/悬空 rejected。
- SYS01 minutes=9999 此前 executed，现 0..1439 整数。
- SYS02 dataDay=targetDay='x' 此前放行，现日期合法才 pass。
未动且探针确认扎实：MD08（过期/未来/串股融合均 rejected）；
MD05、MD09、MD26 本批未发现同类假正常，未扩充。

## 分开统计
- 本批专项测试 17/17；关联回归（batch82+takeover1+data-tiers+
  semantics）42/42，fail/cancelled 0。全量专项计数归统一代理汇总。
- API sol 控额度：首调用 945 tokens 空返回照计，复核 333，
  合计 1278；指出 MD07/MD13 阈值误杀风险，已按上文判据口径说明，
  未降门禁。
- 完成编号（离线判定补强，不计签收）：MD01、MD02、MD03、MD04、
  MD06、MD07、MD10、MD11、MD12、MD13、MD14、MD17、MD18、MD27、
  SYS01、SYS02 共 16。

## 剩余编号
- 模块01 partial 待真实证据/集成：04.a、04.b、FN110、FN112、RT071、
  RT073、SYS03、SYS04、SYS13、SYS38（本批未动）；MD01、MD02、MD03、
  MD11、MD13、MD17、MD18、MD27 已补严格复核，仍 partial，
  须主工程集成调用 + 真实源证据才可升级。
- 模块02 partial：15.a、15.b、18.a、RT016。
- 外部：MD15、MD16、MD34、MD35、MD36、R24（自然盘中/生产行情）。
- 正式入口集成、真实回包逐卡、盘中实收（全市场 10 分钟/重点
  5–10 秒/决策 15 秒）、飞书实发、真机、全量回归与正式签收
  归主工程/外部，未冒充。
