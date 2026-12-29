# 绯曜独立业务验收与主工程交接

**暂不建议用于盘中决策。** 两个 P0 展示错误可在隔离输入复现。主工程应先核对次日计划的证券身份、日期，以及快速换股时的报价时点。尚未证实生产报错、实发信号或资金损失。首测发现的另外一项三卡错价已由主工程修复。

本次只交证据、测试和分离的差异文件。主工程代码、正式数据、生产、通知和权限未变。没有开启 [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168) 已停 35 项、暂缓 39 项，也未把前向研究设为交付前提。

| 核对对象 | 固定提交 |
|---|---|
| 独立复核的统一候选 `integration/fayo-1151-intraday-20261229` | `b2704df11009c71d2f2a99e7f50339cf87352e5b` |
| 界面实际接入提交 | `29b5ca18`，来源 `f9761245db85ce0c1e768acb6c8510c262c35987` |
| [PR #1151](https://github.com/solviq87-cpu/v6-stock-system/pull/1151) 远端头及升级起点 | `554b66550c9ab3e52bdbde89db7db4b74081f179`，与集成分支不同 |
| 开始测试时集成分支 | `62173e76e5444f167160ac534e5da738b634b6b8`，只沿用未变链路的测试及前后对照 |

行号相对统一候选 `V6_BO/`，下文天枢指 `public/nova/tianshu.html`。通过隔离原服务访问 `/m`、`/mobile.html`、`/`，均在原地址呈现天枢，另核对 `/nova/index.html#/pulse/overview`。固定候选之外的数字单独标明。没有使用生产凭据或再次请求行情商。

## 优先处理

| 级别 | 实际入口和重现结果 | 期望与交接 |
|---|---|---|
| P0 条件性错股 | `/m` 首页，给 `/api/state` 的次日计划设置 code 600000、symbol 与子计划 600001，或适用日早于生成日。仍显示绿色主推和价位，Nova 摘要也计入，详情拒绝。天枢 10852–10860、`public/nova/market.js:1054–1071` | 摘要与详情共用身份、日期核验。冲突即停显名称、数量和价位。[复现与补丁](review/README.md) |
| P0 短时串股 | `/m` 搜索，暂停自动读取并交替点 600000、600001。两股报价相差 6 秒。首股先显示未知，此后三次新代码、新价格还带着上一股时点，下一帧均可读到，97、106、201 毫秒后纠正。天枢 7089–7101、7359–7373、8467–8498 | 切股时同步渲染原报价时钟，继续保留每 250 毫秒的过期核验。只发现时间串股，未见旧价压新价。[四次前后](timings/stock-clock.json)及 [stock-clock.patch](stock-clock.patch) |
| P1 误报零命中 | 机会 → 竞价共振，5 行全部未判定仍写候选 0。首页缺计划名单也会报 0，`/api/nextplan` 空库会归因于评分。天枢 10852–10860、`server.js:16892–16901,14589–14602,27855–27863` | 仅在完整回执证实后展示 0。见[逐池证据](pools/README.md)、[复盘与计划](review/README.md)。空库原因还需后台改 |
| P1 行情可见性 | 独立分布缺失时，2 行基础样本在第 16 秒都消失，仍符合十分钟基础观察。首批有评估，`market` 事件等整轮发布。`src/core/market-breadth.js:275–279,317–319` 和 `server.js:4930–4933,4958–4973` | 在现有观察层按证券发布已校验行，标出覆盖与未完成。保留即时信号 15 秒上限，不能拿局部宽度推断市场风险。[行情链路与位置](quotes/README.md) |
| P1 盘中分钟图 | 个股 600001 → 5/15/30/60 分。10:17 只有 `no-closed-session`，切换无柱。`server.js:28176–28178`、`public/nova/stock-chart-periods.mjs:71–85` | [提示补丁](pools/readouts.patch)只纠正重试说明。盘中已闭合分钟和分时需主工程给出有效真实链路。10:17 尚无完整 60 分钟本属正常 |
| P1 角色与缓存 | 机会 → 一进二、连板接力。4 只同板高且缺成交额，反转顺序使 600000 局部分 84→79。同日换批 5 秒后仍取旧角色。`server.js:22664–22677,7310–7340` | [独立复现](pools/README.md)。证据不能唯一排序时待核，缓存随分组更新。涉及筛选与跟风拦截，须主工程评估，未证实正式名单已变 |
| P1 首屏被诊断拖住 | `/m` 冷开，单独延迟 `/api/diag` 16 秒，Chromium 的 `/api/state` 读完后再等 15,056 毫秒才见指数。天枢 2656、4009–4029、4944–4966、6417、11459 | [diagnostics.patch](diagnostics.patch)让同一次授权诊断异步完成，超时仍明示部分不可用。临时版该次只再等 1,786 毫秒。其余并行请求仍须等最慢一路，WebKit 短延时未见稳定改善 |
| P1 重点股刷新 | `/m` 保持同次选股，后台写入 10 个新价，8 次到手机卡片超过一秒。天枢 2206、6964、7238–7248、7342–7373 | 先消除等待下一轮页面请求的时间。用现有已授权更新触发合并读取，按代际和原时点拒旧，保留失败退避。避免把页面轮询直接改成一秒全量重读 |
| P1 业务卡相互牵连 | C23 的 pick-review 返回 503，其余学习资料跟着消失。没有行情也会丢独立计划与学习。天枢 3620–3682、4537–4553、5932–5977 | [readout.patch](review/readout.patch)保留合法独立资料，403 仍拒绝展示。慢学习接口仍影响其余读取 |
| P1 入口断开 | 搜索 → 自选监控、资产 → 持仓表，点击名称停在原页。天枢 8847–8856、10346–10356 | [已有证券的详情链接](accounts/README.md)临时副本可进入 600001 并回原页。未匹配代码保持普通文字 |
| P1 示例日期残留 | 机会 → 竞价复盘 → 重读，在空记录仍出现 2026-12-11 和“2026-次日收盘价”。天枢 1362、11169–11171、11249–11258 先替换短串破坏长句匹配 | [原文](timings/readers.json)与[修正后](timings/auction-date.json)。[auction-date.patch](auction-date.patch)先运行原长句替换，日期仍以 auction-log 为准 |

**非阻断项**　P2 持仓已知价有一次首读未知、重读恢复，未确证原因。C23 单路慢时仍等待。详见[账户实测](accounts/README.md)和[学习实测](review/README.md)。天枢 2529–2551 顺序加载模块，冷开有 29–30 次 API 读取。Chromium 手机一次巡检记录 11 个长任务，最长 407 毫秒，未将这些时间直接归因到某一模块。内部结构整理不阻挡交付。

## 真实数据与 10:17 的范围

沿用主工程的[上午原始核验清单](../fayo-1151-evidence/market/intraday-1229/morning.json)与[采集说明](../fayo-1151-evidence/market/intraday-1229/README.md)。截至上海时间 11:18:30.475，22 份交易所名册核对了 5,584 个证券身份。已核查的腾讯、东方财富、新浪等通道缺获准的实时回包。本线没有本人 10:17 的设备请求、行情源原包或生产日志。无法确认当时故障原因、实际源龄、盘中第一笔有效行情到达时间，亦不能逐只认证当天全部真实入选股票。保留这一证据缺口，不建议以名册、历史日线或模拟延迟签收。

同为上海时间 10:17，在原隔离服务清空股票、指数和快照时点。三个 GET 全部 HTTP 200。[回包摘录](timings/http.json)在 `noQuotes`，只保留核查字段。请求均带 `?board=all&max=50`。

| 接口 | 实际结果 | 固定位置 |
|---|---|---|
| `/api/auction-resonance` | unavailable、completeForScope=false、items=[]、行情未就绪 | `server.js:16650,31656` |
| `/api/intraday-strong` | unavailable、completeForScope=false、count=null、total=null、stockSnapshotAt=0、行情未就绪 | `server.js:17280,31705` |
| `/api/quant-picks` | unavailable、ok=false、completeForScope=false、count=null、收到 0 行，未能判定命中数量 | `server.js:31639` |

主工程可在已有授权留档中按设备请求时间，对照同批 `/api/state` 或 `/api/mobile-digest` 的交易日、行情源时间、批次、缺失原因与上述池回执。无行与 5 行未判定是两组独立输入。另用有完整覆盖的 100 行空命中验证了真正零值，撤回完整回执后变为未判定。

## 已验证的范围

- [九窗口与 40 卡](CARDS.md)均在 Chromium 390 触屏与 WebKit 1280 桌面实际点击，两个环境均逐池三轮切换。[22 池单项](pools/README.md)另用非空控制输入，6 池有合成行，11 池未判定，3 池未运行，2 池不可用。600000–600004 在量化与全部命中逐股重算条件 3、价格、换手和均线。总市值 45、501 亿元且流通 40 亿的对照均未被总市值偏好排除，流通 29 亿被原规则排除。不能外推到未经核实的池。
- [账户核算](accounts/README.md)验证 1,000 股成本 10 元、价格 10.20 元时盈亏 200 元，另一行缺价时组合仓位未知。重点跟踪与首页持仓都可进详情并返回。无凭据的三条账户 GET 未见受控证券标识。
- [复盘、学习、新闻和私密飞书](review/README.md)验证隔离冻结档案、资讯按接收及更正时间关联、私有设置和队列、拦截、网关受理状态。旧角色访问私密接口 403，身份降级清空私人 DOM。无真实通知送达证明。公告和政策全量覆盖、真实因子变化、策略成熟表现尚无充分原始材料。
- [跨卡价格](quotes/README.md)在主工程合入后重新核对 36 个对照，覆盖同股新价、旧卡、撤回冲突和非所有者，均符合预期。`quotes/historical-62173e76.patch` 已失效，勿套用。新调度原计时器按 22 股、6 轮模拟，5 个实际收包间隔 P50/P95 为 5.117/6.212 秒，模拟源龄 1.391/1.686 秒。在受控边界 15,000 毫秒仍有即时资格，15,001 毫秒只保留基础观察，基础十分钟与交易时段独立核验。
- [首测三轮](quotes/perf.json)只归 `62173e76`。每轮 5,584 行、56 批，整轮中位 71.682 秒。168 批收到至首次评估 P50/P95 为 16/53 毫秒，批内处理 31/90 毫秒，至市场广播 37.687/69.485 秒。历史基线不足未完成正式评分。十分钟是轮转计划，未观测连续生产轮次。
- [手机、电脑和接口实测](PERFORMANCE.md)列出冷开、重点股、换池、搜索、详情、日周月、分钟失败、HTTP、缓存与诊断超时。390 宽首次可操作和可见受控指数中位为 Chromium 2.232 秒、WebKit 2.042 秒。重点股录入到手机卡片中位 2.372 秒，P95 为 4.727 秒。页面等待下一次请求中位 1.999 秒，HTTP 中位 59 毫秒，读完至下一帧中位 37 毫秒。

## 合入与异常复核

正式入口的 375、390、402、430、1024、1280、1440 宽各查明暗两种主题、两种引擎，共 28 组。检查可见标题、状态、收藏、六格、顶栏及底栏命中、搜索返回、键盘占位和图轴。390 另加上下安全区占位。28 组刷新详情均打开，抽查元素无内部横向裁切、页面无横溢。375 宽图轴由 5.48 变为约 12 CSS 像素，收藏按钮由 93 变为 44 像素高。浏览器触屏和占位模拟不能替代本人 iPhone、系统键盘或 Safari 真机。

| 375 宽 | 合入前 | 统一候选 |
|---|---|---|
| 天枢深色 | [Chromium](preintegration/chromium-375-home.png) · [WebKit](preintegration/webkit-375-home.png) | [Chromium](timings/chromium-375-home.png) · [WebKit](timings/webkit-375-home.png) |
| Nova 浅色 | [Chromium](preintegration/chromium-375-nova.png) · [WebKit](preintegration/webkit-375-nova.png) | [Chromium](timings/chromium-375-nova.png) · [WebKit](timings/webkit-375-nova.png) |

- [原 UI 对照](../fayo-1151-ui/COMPARE.md)继续保留。界面分支的 9 个页面文件中 7 个与集成版逐字节相同。`market.js` 的 UI 增量在原基线与接入前后 stable patch-id 均为 `eff4a44130b2e5715aff38f44b932bea7c37c1b1`。天枢 6990–7015、7112–7119、7754–7759 保留 5 处重叠逻辑所需的交易时段、缺口、到期、历史时点和可访问标签。
- [Chromium](timings/upgrade-chromium.json)和 [WebKit](timings/upgrade-webkit.json)从 PR 缓存 `cb97452c7e11` 实际升级到 `9dcc8aad57bb`。重载天枢及 17 个变更资源均与候选一致，旧缓存已退场，API 未进入缓存。离线读失败，网络恢复后入口可用。前一版 `69cab5d5aa69` 只属于合入前。
- [时段切换](timings/session.jsonl)覆盖断连跨午休、13:00、尾盘、收盘、重读快照及 HTTP 200 权限降级，390 和 1440 共 28 个观察。并发首跑一次等待 8 秒超时，原命令不变重跑通过。另有[开盘和休市边界](timings/clock.tap) 80 项及[集成单测](timings/integrated.tap) 101 项。
- [Chromium](timings/race-chromium.json)与 [WebKit](timings/race-webkit.json)均实测慢 A 晚于 B 返回、分钟晚于月线、离开个股、连续读取、429、503、断网、恢复。旧响应未抢回当前视图，三连调用原刷新按钮只触发一次 state，失败时保留值标过期。请求发出之后才录入的新价要等下一读。故障注入通过本地路由拦截，未发送外部请求。

## 主工程接入和复跑

1. 优先审查 `review/readout.patch` 与 `stock-clock.patch`。其次按需审查 `pools/readouts.patch`、`auction-date.patch`、`accounts/detail.patch`、`diagnostics.patch`。`pools/role-cache.patch` 和 `pools/ambiguity.patch` 涉及后台判断，仅作待审差异。尤其要核对未知角色不会绕开通知拦截。没有把补丁写进正式源文件。
2. [联合检查](check-patches.sh)只在临时导出中依次应用 8 份差异，[186 项通过](timings/combined.tap)。各套测试有交集，不累计成通过总数。每份差异的浏览器或函数对照按单项执行，未对联合版做整机验收。正式采纳前根据最新基线复核上下文，并按仓库流程更新 SW 指纹及重跑受影响场景。
3. 下列命令从独立验收分支根目录运行。Node 22、Playwright、Chromium、WebKit、git、patch 和 Linux 回环网络命名空间。默认只复算已存结果。实测会在当前目录刷新同名的验收 JSON 与截图，建议在临时工作树执行。`V6_UI_BROWSER` 默认为 `/usr/bin/chromium`，`V6_UI_WEBKIT` 可选，未设置时使用 Playwright 的 WebKit。

```bash
D=docs/validation/fayo-1151-acceptance
node "$D/summarize.cjs"
bash "$D/check-patches.sh"
(cd V6_BO && node scripts/sw-cache-version.js --check)
bash "$D/quotes/replay.sh" --integrated
unshare -rn bash -ec '
  ip link set lo up
  cd "$1"
  node http.cjs
  node focus.cjs chromium
  node stock-clock.cjs
  node readers.cjs
  node readers.cjs --patch
  for engine in chromium webkit
  do
    node timing.cjs "$engine" cold
    node timing.cjs "$engine" updates
    node layout.cjs "$engine"
    node race.cjs "$engine"
    node upgrade.cjs "$engine"
    node diagnostics.cjs "$engine"
  done
  node journey.cjs chromium 390
  node journey.cjs webkit 1280
  node ../fayo-1151-evidence/fields/c03_selection_browser.cjs ../../../V6_BO --index-clock
' _ "$D"
```

逐股、角色、账户与复盘的独立复跑命令见 [pools](pools/README.md)、[accounts](accounts/README.md)、[review](review/README.md) 及 [quotes](quotes/README.md)。
