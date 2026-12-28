# 17 再下一波：红队高 3 组 H1/H2/H3 整改（2026-12-19）

> 来源：`fayo-red17-latest-20261219.md` 高 3 组。成果只在 #1149
> 本地源 `~/workspace/fayo-frontend-wiring-src`，未推送、未合并、
> 未部署、零新增费用。326 转完整 0、还剩 326，签收 453/1229
> 新增 0，不虚报。

## H1 风控快照门绑定本股 + 时点不可回拨

文件：`V6_BO/public/nova/muse-distill15-backtest-risk.mjs`
`preTradeRiskCheck` 快照门。

- 绑定本股：`snapshot.code`（可带 sh/sz/bj 前缀）须与订单
  code 一致；无 code 未判定 `quote-snapshot-code-unbound`，
  串股拒绝 `quote-snapshot-cross-stock`（原反例：000001
  新鲜快照放行 600000 以 999 元买入，现拒绝）。
- 绑定本股价：`snapshot.price` 须正数，无价未判定；订单价
  偏离报价 >50% 未判定 `quote-price-deviation-unverified`
  （胖手指/串股证据不足，非策略阈值，不改正式策略参数）。
- 时点不可回拨：新鲜度只认宿主时钟 `Date.now()`；
  `ctx.nowMs` 与宿主差 >15 秒未判定 `risk-clock-rollback`
  （原反例：nowMs 回拨一天让旧快照放行，现未判定）；
  订单时点在宿主未来 >15 秒同样未判定。
- `ctx.maxAgeMs` 只能收紧、钳到定版 15 秒上限（原反例：
  `maxAgeMs=1e12` 放行一天前旧快照，现 `quote-not-fresh:stale`）；
  畸形 maxAgeMs 未判定。
- 历史回放不传 snapshot 不受影响（`replayPaperHistory` /
  无 riskCtx 的模拟闭环口径不变）。
- 契约变化：注入 snapshot 的调用方必须带本股 code+price，
  且以宿主时钟判新鲜；`muse-distill-risk-unification.test.mjs`
  已同步新口径（绑股+真实时钟）。

## H2 漏斗缓存 put 恒拒 + 参数键含红旗/stage

文件：`V6_BO/public/nova/muse-distill13-supply-scan.mjs`
`runSupplyScan`。

- put 修通：result 为本函数内部构造（行已逐行过判定真源；
  industryAudit/watchPool/funnel 拒绝态为内部登记形状，深扫
  `payloadRejection` 会误判整包拒绝致 put 恒拒、缓存假接线），
  改走 `MaterializedCache.put(..., {trusted:true})` 内部构造点，
  trusted 不由外部入参触达；拒绝态原样缓存不洗绿
  （funnel.ok:false 命中后仍 false、watchPool 仍
  funnel-rejected，回归已钉）。
- put 结果登记：`result.cache.putStatus`（失败带
  `putReason:'cache-put-not-stored'`），不再静默拒绝。
- 参数键补全：`redFlagsByCode` 全量指纹入键（同版本换红旗
  必重算，重大利空封顶不被缓存吞；回归：无红旗 score 80 →
  加 major 红旗 miss 重算封顶 10 capped）；stages 全描述入键
  （id+声明字段/参数等可枚举字段+test 源码指纹，同 id 换谓词
  不误命中；闭包捕获值不可见，声明式 stage 应把阈值放
  params/config 等可枚举字段）；industryMapping 非 ok 态
  status/reason 亦入键，不同未判定映射不碰撞。
- 指纹不可算（getter 抛错等）整轮绕过缓存并登记
  `cache.status:'bypass-unfingerprintable-params'`，
  不拿残缺键冒充同参命中。

## H3 历史库 restore 验 OHLC 域

文件：`V6_BO/public/nova/muse-storage-snapshot.mjs`
`ColumnarHistoryStore.restore`。

- restore 与 append 同域校验：OHLC 须有限正数、
  `low<=min(open,close)`、`high>=max(open,close)`、
  volume 有限 >=0、分区非空、code 六位；不合格分区隔离
  （quarantined 登记），好分区保留加载。
- 原反例复跑：自算校验和的
  `open:0,high:1,low:999,close:500` 分区现隔离，
  query 该股 missing；同档好分区 ok。变体 low>open、
  close>high、负量、空分区均隔离（回归已钉）。

## 验证（原反例复跑）

- 新增永久回归 `V6_BO/test/muse-red17-h123-remediation.test.mjs`
  5 项（H1 绑股/回拨/maxAge、H2 put/红旗/stage、H3 restore
  域）+ 更新 risk-unification 4 项：**9/9 pass**。
- 关联专项合跑（distill15 三文件、distill13 供数/筛选/真实
  快照、cache-unification、storage 三文件）：**48/48 pass**。
- 架构门禁复跑 12/13，唯一失败为并行线刚落盘的
  `muse-distill15-paper-closure.mjs` 弱 ok 判定，非本批文件，
  未擅改他人文件；攒批推送前须由其归属线修复后复跑全绿。

## 未验（如实）

- 正式入口真实注入 snapshot（code/price/asOf）走风控门的
  盘中闭环、真实后端回包、真机、飞书实发、真实写闭环未验。
- ScanExecutor 两处生产调用的缓存命中率/红旗注入真源未验
  （redFlagsByCode 生产注入面仍待中央接线）。
- 历史库真实落盘文档大规模 restore 性能未实测。
