# 03号下一波：17红队 N3 ScanExecutor 假完整整改（2026-12-19）

> 范围：本地源 `~/workspace/fayo-frontend-wiring-src`，草稿 PR #1149，
> 未推送/未合并/未部署。原反例见
> `fayo-red17-next-20261219.md` N3。

## 原反例复跑（整改前复现 → 整改后）

- 同批重复 `600000` 价 10 与 99 + `000001`：整改前
  `scanned:2/complete:true` 且后行 99 覆盖；整改后
  `scanned:1/complete:false`，`600000` 整码隔离，
  `missing:[{code:600000,reason:duplicate-conflict,prices:[10,99]}]`，
  `conflictCodes:[600000]`，99 不入 rows/onShard。
- `quoteAt` 早约 2.7 小时单码：整改前 `scanned:1/complete:true`；
  整改后 `scanned:0/complete:false`，
  `missing:[{code:600000,reason:stale-quote,ageMs:9720000+}]`，
  `staleCodes:[600000]`，逐码 `ages` 登记 sourceAt/receivedAt/ageMs。

## 整改（`V6_BO/public/nova/muse-market-scheduling.mjs` ScanExecutor）

- 新增 `#classifyRows` 逐码分组分类，只有合格行才报
  `reportOutcome` 计覆盖：陈旧/冲突码进 missing，空批/低覆盖按
  既有路径只补缺码切备源（主源陈旧、备源新鲜实测可补缺转完整）。
- 重复口径：最新源时点多行异价 = `duplicate-conflict` 整码隔离；
  同价重复只留一行；新时点行 supersede 旧时点行（旧行后到不覆盖）；
  跨批/跨轮同时点异价、源时点倒退（`source-at-regressed`）同样
  隔离，不覆盖已接受行（`lastAccepted` 记已接受时点+价）。
- 时效口径按场景分档、逐码登记年龄：全市场 10 分钟
  （`fullCycleMs`，年龄恰 600 秒合格、600 秒+1 毫秒陈旧）、
  重点 10 秒、异动 15 秒；无时点/时点冲突（quoteAt≠at）/未来时点
  （超 2 秒时钟偏差）/无正价一律不计实扫，原因逐码登记。
  额外代码丢弃、负价不计实收（红队守住项保持）。
- 轮次记录：`scanned` 只计冲突隔离且时效合格行；新增
  `received`（含被拒码，不冒充实扫）、`rejectedRows`、
  `conflictCodes`、`staleCodes`、`ages`（逐码
  state/sourceAt/receivedAt/ageMs）；`missing` 带
  sourceAt/ageMs/prices。分片记录与重点/异动轮次同样带
  `rejectedRows/conflictCodes/staleCodes`。
- 附带修复：报覆盖时剥离 `staleRepeat` 键——该键含 `stale`
  会被判定真源误读为过期标志，致同戳行被调度器判空行重试
  （关联回归实测复现后修复）。

## 验证

- 新增永久回归 `V6_BO/test/muse-03-scan-executor-n3.test.mjs`
  8/8：N3 两原反例、600 秒边界、同价重复/新时点 supersede/
  额外码/负价、无时点/时点冲突/未来/无价、主源陈旧备源补缺、
  跨轮同时点异价、重点 10 秒/异动 15 秒口径。
- 关联：`muse-market-scheduling` 15/15、
  `muse-distill13-supply-scan` 7/7。
- 并行线在改文件致两处非本批失败，如实登记不冒充全绿：
  `muse-06-quotebatch-wiring` 因
  `muse-flow-market-pool-stock.mjs` 并行编辑中语法错误无法加载；
  `muse-scan-core-bridge` 正式入口断言因并行线改
  `muse-live.html` 的 startFullRound 调用形态不匹配。
  两者均非本批文件，待中央攒批时复跑。

## 如实口径

- 转完整 0，326 还剩 326 项，签收 453/1229 新增 0，不虚报。
- 未验：自然盘中连续两轮/异动插队真实时延、真实回包逐码年龄
  分布、真机。周末/盘后旧时点轮次将如实 `complete:false`
  （陈旧逐码登记），不冒充完整；库存证据口径归中央集成裁决。
