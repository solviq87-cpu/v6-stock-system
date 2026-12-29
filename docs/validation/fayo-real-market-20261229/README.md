# FAYO｜个人策略选股工作台 · 核心行情交付（12月29日）

## 12月29日 19:06 核对：以 #168 最新所有者裁定为准（覆盖下方16:12旧说明）

- [唯一正式台账 #168](https://github.com/solviq87-cpu/v6-stock-system/issues/168) 18:11、18:19、18:47、18:48 节已明确：个人策略选股工作台保留全部22池、原有效策略/因子/命中理由、后台自动找票、重点跟踪、复盘学习、个股和大盘风险、唯一私密飞书。旧40卡为11保留/18合并/11退出；原1229仅历史存档，不作为精简版完成率。精简的是非选股业务及界面，不是策略能力。
- 工作台股票行保留最新有效价、当日涨跌幅、入选时点及理由风险，当前与入选报价严格区分；独立看盘、K线图表和交易在同花顺完成，**不重建独立K线页面**。后台真实日线/分钟/量价仍按原策略依赖保留，不把展示补丁直接移作正式信号依据。
- 当前唯一精简开发分支：[integration/fayo-1151-personal-governance-20261229](https://github.com/solviq87-cpu/v6-stock-system/tree/integration/fayo-1151-personal-governance-20261229)，本次核得 [b13e4d3f](https://github.com/solviq87-cpu/v6-stock-system/commit/b13e4d3f24557a894e712d15c09202dd024c0896) 两项 push 检查成功；原完整版 f70ee237 保存回退。不得从旧基线再开新精简分支。下面两补丁是固定基线历史证据，最新代码已有重叠修改，**禁止整包重复应用**；只保留核心选股所需且尚未解决的差异。核验当前候选与本人实际运行，不以旧测试认证新版本。
- [personal.5 试用包](https://github.com/solviq87-cpu/v6-stock-system/blob/b13e4d3f24557a894e712d15c09202dd024c0896/docs/validation/fayo-1151-personal-governance/personal5/README.md) 源固定 722ce318，仅 Linux/WSL 隔离试用，非当前 personal.6、非 Windows 原生 EXE。未证实新自然日真实供数、正式新信号、本人设备或真实飞书实收。
- 最小真实日用验收：合法新收盘批次 → 页面关闭时后台原策略筛选 → 同信号ID、实际理由/风险及列表报价 → 私密离线待审核通知队列 → 重新打开工作台、复制代码到同花顺 → 后续跟踪复盘。即时行情仅在获准且符合原要求时启用。实际飞书试发另需明确授权；无证不发、不补造。12月30日09:40及另一个既有约10:25任务不得重复拉取，未获跨账号独占证明只读核对。零新增费用、不新建仓库、不改生产、不写正式签收。

以下16:12及补丁记录保留为历史工程证据，不作为最新范围或无条件应用指令。

本次目标是本人每天使用的策略选股工作台，不扩大为商业交易平台。优先让已有一条日线策略在新的真实收盘日完成“合法行情 → 筛选 → 入选理由及触发数值 → 同股K线/量价 → 观察跟踪 → 收盘复盘”手机可操作闭环。盘中策略、瞬时信号仍受原有时效和来源权限保护。不删除既有功能，不重做已成UI，不把其他功能、长期研究或已暂缓任务变成第一段可用体验的前置条件。唯一正式台账仍为 #168；不改变任何原编号、签收或策略。

## 2026-12-29 16:12 产品范围旧稿（历史，以上方最新裁定为准）

**唯一目标：个人策略选股工作台。停止任何功能扩张。** 不再按商业级行情终端、交易平台、研究院、运营管理平台的方向扩建。不新开专项、不新设验收项、不因技术上可以实现就添加新功能。原项目能力保留，但非核心功能一律不作为首用门槛，不主动重构、扩容或反复验收；仅因会破坏核心选股、安全或原数据而必须修复时处理。

核心工作台只围绕五件事：
1. 真实、合法且标明来源和交易日期的行情；日线先稳定，盘中数据获准并达标才显示为实时。
2. 复用已有策略和股票池进行筛选，列出符合条件的股票，不改变策略门槛、不凑名单、无证据显示未判定。
3. 每一只入选股票可以打开同股K线、价格、成交量和明确的入选理由/触发数值。
4. 个人观察跟踪、自选、失效条件；不扩展自动下单、资金交易或商业多用户功能。
5. 收盘复盘，清楚看到当天发生什么、原策略是否有效，不追求复杂研究报告或为了全台账签收而等待。

验收优先级：先把一条已有日线策略在一个**新的真实收盘交易日**跑通，从筛选结果到同股K线、理由、观察、复盘；再复用其他已完成的原策略。盘中策略仅在实际实时行情证据达标后启用。禁止把历史回放、隔离测试或HTTP成功冒充本人手机实际可用。保持账户、权限、真实数据、风险与回滚底线，零新增费用，不写生产、不改正式策略。原任务分母和正式签收不因本纠偏自动变化；非核心任务冻结扩展与非必要复验，既有成果后置保留。

## 已交付的实际代码差量（非方案）
固定工作基线：`bc27f41915c0f505ea23e495727110668c99cb18`，`integration/fayo-1151-intraday-20261229`。PR #1151 冻结绿基线仍为 `554b66550c9ab3e52bdbde89db7db4b74081f179`，两个版本不同。如下补丁已在独立副本逐项应用并联合验证，不写主工程或生产。

1. [基础市场行情显示差量](quote-base-breadth.patch)，SHA256 `072a1eaaa2c7a4eaeaf1891c4bb3b8a44493e558ffb5f24133adb2efa6104a8a`。三运行文件和新增测试：市场基础观察与即时风险独立；基础报价16秒不再消失，原15秒即时信号不放宽。只发布同交易时段、已认证原回包、合法源时、未撤回且不超10分钟的样本，未完整覆盖不认证全市场。不送交易、通知、训练或正式决策。受控入口 marketMood→dashboardView→pulseBreadth 新增3/3、关联63/64；唯一既有错误 withdrawnCardQuote is not defined 在原基线独立复现。现有 fast-stock-moves 已做同股同来源同交易日及连续时段精确60/300秒自算，标 computed、不可交易/通知，不冒充原生f22/f11。原同花顺适配、预算、自算涨速46/46，不重复建引擎。
2. [盘中已闭合分钟K差量](minute-bc27f419-display-only.patch)，SHA256 `b2830697a3f0e2f726d6eb39be3869af707c4fc603128135ca5abacf2fd84882`。四层根因：drawer-minutes.js 将日K 15:10 finality套到分时；shortline-quote-fallback.js 重复日终门槛并强制240/48条；Nova market.js 15:00前直接return；stock-chart-periods.mjs 要求完整收盘/收到时点。修复仅独立展示分支，保留日K、研究、归档与风险门禁。严格授权、主实例与统一市场请求治理；同股/来源/日/连续会话，已闭合真原1m/5m窗口，午休不重采，缺档不伪造量额，不训练、不成交、不通知、不落盘。受控10:32样本62根1m，聚合5/15/30/60分为12/4/2/1根。Nova与天枢共同入口，/api/kline 路由片段+回环HTTP；7文件59/59，原50新增9。第一次午休重复请求失败，修复复测通过。不是生产实际回包。

**联合验证**：将两补丁应用到同一基线隔离副本，重新计算SW缓存指纹 `a6e6419b1f6b`（`--check`通过），联合8文件 **62/62**（含两补丁新测试及分钟原回归，与上面结果有重叠，不累计）。实际Node v24.24.0，主工程正式Node22/同版完整CI仍需重跑。验证未访问任何行情供应商或产生费用。无生产部署、正式签收、用户真机认证。

## 原固定基线复现命令（仅供历史独立验证，不适用当前精简分支）
先读取当前真实工作分支HEAD及 #168，确认与固定基线相关文件差异，保留其他已修复成果（独立审计cd3c8792，次日计划错股/倒置日期仍需复验，旧切股补丁不覆盖较新修复）。用独立工作树，不直接对 dev/main 执行：
```bash
git fetch origin handoff/fayo-market-data-20261229
d=docs/validation/fayo-real-market-20261229
git show origin/handoff/fayo-market-data-20261229:"$d/quote-base-breadth.patch" > /tmp/fayo-base.patch
git show origin/handoff/fayo-market-data-20261229:"$d/minute-bc27f419-display-only.patch" > /tmp/fayo-minute.patch
git apply --check /tmp/fayo-base.patch /tmp/fayo-minute.patch
git apply /tmp/fayo-base.patch /tmp/fayo-minute.patch
cd V6_BO
node scripts/sw-cache-version.js --write && node scripts/sw-cache-version.js --check
node --test tests/base-breadth-display.test.mjs tests/fayo-live-drawer-minutes.test.js tests/shortline-quote-fallback.test.js tests/fayo-d-minute-cache-evidence.test.js tests/fayo-minute-period-integrity.test.js tests/daily-workflow-evidence.test.js tests/shortline-minute-archive.test.js tests/sw-cache-version.test.js
```
最新HEAD不同或apply-check失败时逐块对照，不强覆盖；用原流程记录实际部署兼容性和回退（仅撤销候选代码，保留全部私有数据）。不要把补丁分支本身当整版安装包，也不合并dev/main、不部署。

## 原取数及验收记录（最新日用链见顶部）
[来源核验与实测矩阵](sources.md)。复用现有同花顺候选与合法已有券商终端，已核主要来源边界，发现新免费小额候选也不能满足长期全市场/高频要求。当前未确认逐股原始报价源时/免费长期额度，三个原实时来源未获许可。12/29原24次只读核对零授权行情请求；5584是名册身份而非覆盖。次日只允许单一已授权采集者按真实额度小样本，另一账号同份原件，不能重复或付费。

每日工作台先使用已有 close-review 附加路径（`V6_BO/scripts/attach-close-review.py`、`V6_BO/config/close-membership-receipts.json`）。原封存配置只含12月25日与20股历史，可作有日期的历史演示，不证明当天更新或市场覆盖。优先取得一个新的合法真实收盘批次，原策略跑出能解释的筛选结果，明示有效覆盖及未判定范围。在手机进入一只候选核同股K线、入选条件与原始数值，观察后复盘；隔离通过、历史演示、实际新日收盘及实时状态分开。任何未授权或未验证数据保留明确状态，不影响独立可靠功能。

## 联合实际测试日志（受控数据，非真实行情）

```text
✔ actual homepage pipeline keeps a separate complete 10-minute observation at 16 seconds with no independent distribution (30.804081ms)
✔ only current original same-session evidence is accepted; sample does not confer source/decision/notify access (2.356439ms)
✔ client rejects stale aggregate, invalid publication, forged coverage, cross-session and retained state without changing independent distribution priority (3.050472ms)
✔ minute reads share source jobs, reject unreached closes and isolate symbols, dates and future receipts (13.815963ms)
✔ quote trails keep true minutes, separate providers and clear between sessions (11.909655ms)
✔ abnormal movement alerts require a configured private channel, a primary trading session and reviewed same-day observations (26.159353ms)
✔ L01 abnormal movement cache does not publish a superseded stock batch (16.649034ms)
✔ the shared simulated execution clock stops at lunch and the start of the closing auction (7.912355ms)
✔ MD12 withdrawn minute cannot be restored from the shared trail by replay or reopening (0.615785ms)
✔ mutating the returned cache object cannot alter later observations (4.218878ms)
✔ reader cannot mutate the retained cache input (0.833913ms)
✔ numeric security must not dispatch a source request (0.206581ms)
✔ throwing clock fails closed without source request (0.181863ms)
✔ explicit packet identity period and adjustment contradictions block all rows (0.422435ms)
✔ packet source and original receivedAt bind per-row evidence (0.357167ms)
✔ malformed explicit OHLC, fractional shares and negative amount cannot display (0.303856ms)
✔ availability cannot postdate its receipt or masquerade as an earlier minute (0.358098ms)
✔ legacy close-only display and true distinct periods remain supported (11.786334ms)
✔ partial HTTP response cannot generate minutes (7.214947ms)
✔ explicit redirected response and non-UTF8 raw body remain rejected (4.765348ms)
✔ decimal lot conversion preserves exact whole shares (14.537116ms)
✔ noninteger shares cannot become a valid minute (2.3303ms)
✔ observed rollback aborts remaining fallback attempts (0.617457ms)
✔ same-day unfinished reference cannot certify collected minutes (5.533121ms)
✔ valid original 1-minute sequence remains independent of 5-minute fallback (9.438528ms)
✔ minute drawer checks the trading calendar before both supplier dispatch and cache reuse (0.476015ms)
✔ rejected and conflicting minutes do not masquerade as a confirmed empty series (1.114604ms)
✔ minute receipts are shared only while their independent close reference is unchanged (0.609856ms)
✔ a complete minute archive survives restart, but damaged files and corrected references are isolated (24.935976ms)
✔ partial or mixed minutes do not become durable and cannot recreate a removed volume (18.603264ms)
✔ the complete research read remains closed before 15:10; missing permission/session/owner never dispatches (8.237284ms)
✔ 10:32 closed native minutes produce 5/15/30/60m candles without a future bar, archive write, trade or learning (47.681711ms)
✔ lunch uses only the completed morning; no extra dispatch until an actual new afternoon minute (23.692168ms)
✔ stale tail, interior gap, other security/day, duplicated minute and lunch row are rejected, never synthetic (21.382468ms)
✔ authorized native 5m fallback remains native; no synthetic 1m or amount (7.482509ms)
✔ same closed-minute demand is coalesced; permission revocation rejects reuse and in-flight publication (14.5932ms)
✔ closed bars before 15:10 remain display only; the original settled path uses a distinct receipt (32.094288ms)
✔ front-end refuses forged/early endpoint, missing prefix, wrong identity and mixed receipt (9.581107ms)
✔ exact app /api/kline minute route over loopback; auth/replica gate is injected, not full production session test (64.456955ms)
✔ minute end boundaries preserve actual A-share 1m and 5m sessions (2.349759ms)
✔ archive rejects wrong interval, identity, unit, adjustment and conflicting duplicate before any write (23.643704ms)
✔ drawer refuses wrong period and duplicates with conflicting values, preserving authentic separate series (3.34897ms)
✔ drawer receipt clock rollback fences pending jobs and clears cached observations (0.761554ms)
✔ historical chart never overlays wrong interval or conflicting duplicate on a valid series (6.552573ms)
✔ one-session compressed shards preserve first price/receipt and share the sector file across equities (79.228773ms)
✔ period keys are distinct, unsafe paths, incomplete clocks and corrupt files fail closed (11.56384ms)
✔ normal authenticated research sync projects current minutes and reopens older target/day without a provider minute feed (297.212091ms)
✔ three indices are keyed by market and verified provider name; preserve first receipt rather than exchange close (12.112583ms)
✔ wrong Shanghai equity, absence of quote identity, adjusted-only and stale Tencent windows trigger a verified unadjusted Eastmoney retry (5.458689ms)
✔ daily input excludes future market rows; daily close unfinished in Beijing never calls the provider (3.30199ms)
✔ actual 1m OHLC retained, auction excluded, stock lots converted to shares; availability is receipt time (8.050222ms)
✔ Tencent supplies fallback real 1-minute stock and index OHLCV without mislabelling volume units (11.439142ms)
✔ broken one-minute feed uses actual Tencent 5-minute bars; no fabricated one-minute bars/amount (6.787055ms)
✔ Sina request-bound JSONP is admitted only with independent raw same-date OHLC corroboration (8.40863ms)
✔ board uses only its own dated market/name; vendor aggregate volume does not become share volume (3.612236ms)
✔ wrong stock identity, bad share/amount scale, missing interval, duplicate, future-only and fabricated flat-close rows are unavailable (24.794854ms)
✔ withdrawn, conflicting and simulated daily references cannot admit request-bound Sina or other minute series (10.833553ms)
✔ committed sw.js hash matches precache content (stale-hash gate) (41.89522ms)
✔ CLI --check passes on the committed tree and writes nothing (157.332787ms)
✔ changing a precached asset changes the cache hash; unchanged tree is deterministic (8.28177ms)
✔ missing precache asset fails closed instead of hashing air (3.324554ms)
✔ assetPathFor maps entry aliases and strips cache-busting queries (0.365649ms)
ℹ tests 62
ℹ suites 0
ℹ pass 62
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 712.031929
```
