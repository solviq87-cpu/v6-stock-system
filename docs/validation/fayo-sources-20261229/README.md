# 绯曜行情源补丁交接 · 2026-12-29 盘后

**今天可以接入匿名补充源的只读核对、历史涨幅复算和获准分钟原包的显示。全市场、重点股及盘中分钟线的持续实采仍待证明。** 免费源不直接写入 22 池、正式报价缓存、信号及通知。仓库没有提供这台工作机的富途、迅投或付费终端权益。没有修改生产、策略、主工程分支或 Issue #168。

## 主工程先接这两份差异

交接分支 `audit/fayo-source-handoff-20261229` 只放差异和证据。代码实验分支为 `audit/fayo-sources-20261229`，两份补丁由它的两个提交导出。与先前 8 份验收补丁分开处理。当前主线基线 `integration/fayo-1151-intraday-20261229` 在核查时为 `bc27f41915c0f505ea23e495727110668c99cb18`。

|顺序|补丁与生成提交|影响|
|---|---|---|
|1|[01-free-quotes.patch](patches/01-free-quotes.patch) · `db4b949bc0843252cf4dd3342b8b56c12238f805`|新增独立采样、解析、回放及测试。复用原适配器、供应商请求调度和 fast-stock-moves。不会启动后台任务|
|2|[02-closed-minutes.patch](patches/02-closed-minutes.patch) · `20773d2847abf71121c710b265370b45caebb1ad`|补充可选的盘中分钟读取，原 /api/kline、天枢、Nova 图表和缓存。默认不连供应商，启用前应由主工程确认当前数据许可、采集主实例及适用账户|

已在干净的基线索引先后应用两份补丁，得到完全相同的代码树 `fcd2a9fb0fb526c57d4c977557e8dbddc0fb2d4c`。V6_BO 子树为 `79c0f8ab982c51b17db6cc9b536d91210e3a8758`。仅在独立工作树核验。若主工程已前进，保留新时钟、选股和权限处理，逐块移植发生冲突的共享文件，按最终资产重算缓存。不要回退主线或整体覆盖 tianshu.html。撤回时先移除可选分钟目录配置，再逆序撤销 02、01。

```bash
git fetch origin refs/heads/audit/fayo-source-handoff-20261229
git worktree add --detach ../fayo-source-check FETCH_HEAD
cd ../fayo-source-check
D=docs/validation/fayo-sources-20261229
git apply --check "$D"/patches/0*.patch
git apply "$D"/patches/0*.patch
unshare -rn bash "$D/check.sh"
node "$D/trace/chart-replay.mjs" /已有私有逐笔复核目录
```

最后一条只在已有私有历史样本时执行，见 [逐笔复跑](trace/README.md)。生产无需 PyArrow。以上命令不请求供应商。若只需代码，在主工程独立工作树用 `git apply --check` 和 `git apply` 指向下载的两份差异即可。

## 真实回包和边界

以下时间均为上海时间。接口请求、HTTP 回执、原包 SHA256、字段时间及比对结果见 [个股](observations.json)、[市场和拒绝回执](other-observations.json)。保留原始响应在本次隔离工作区的私有目录 `/workspace/feed-evidence/provider/`，未向 GitHub 或第三方分发原始行情。延迟是单次客户端观测，不能算长期 P95。

|入口|实际返回|适用范围|
|---|---|---|
|[A股数据 API](https://ashareapi.com/docs/endpoints/quote/) `GET /v1/quote?code=sh600000`|1,502 ms，30 条，最近 12 月 29 日。没有回显证券代码|仅对账。页面接入使用有 symbol 的批量响应，不能按数组位置猜证券|
|同入口 `code=sh600519,sz000001`|1,620 ms，两股各 30 条，有市场前缀。价、量、额、换手等可解析。volume 为手，amount 为元|只有日期，匿名约 5 分钟更新，不具备报价事件时钟。三股与已留存新浪未复权日线各有 28 个重叠日，开高低收一致分别为 600000 的 28 天、600519 的 6 天和 000001 的 28 天。600519 的另外 22 天收盘低 25.60 元，原因未定，不覆盖原价。三股量差最大 49 股|
|[马上雷达](https://www.npmjs.com/package/a-share-radar-mcp) 官方 GUEST `GET https://www.mashangoffer.com/api/open/v1/a-share/stocks/quotes?codes=600519%2C000001`|1,288 ms。快照总数 2,832，命中 600519，000001 未命中。个股 15:00:01，网关 15:00:33，状态 CLOSED。资金流的更新日期是 12 月 22 日|只作分钟级旁证。使用 tradeDate + items[].quoteTime，资金流独立隔离。price、previousClose、changePercent、amountYi 可核。volume 单位未认证。免费访客 15 次/日，10 次/分，最多 5 股，本次实际剩余 14 次。免费注册额度在 README 与回包提示中不一致，不按注册额度安排|
|ashareapi `/v1/changedist` 和 `/v1/hot?type=sector&limit=3`|977 ms 取得涨跌分布但无交易日。1,145 ms 取得 3 个板块，排名时间 16:10，含行业与概念标识|前者不标实时。后者仅为关注度，不能用于判定主线、龙头或异动|
|TickFlow 免费未复权日 K|558 ms，HTTP 403，1010|停止，无重试、无改头绕限。上一轮 BaoStock SDK 登录接收错误 10002007 也未重试|
|[公开历史成交样本](trace/README.md)|000651.XSHE 于 2026-05-06 的 144,733 笔正价成交，另剔除 32,290 条零价事件。5/15/30/60 分钟 OHLC 按当日交易时段对齐后逐根一致|仅历史复算。无当时收包时刻，不证实时供应。逐笔价与盘口不可互代|

更多最新授权和接法见 [官方接口](official.md)、[其他开放方案](open.md)。旧目录中 ashareapi 可商用、已证实独立上游等描述不能作授权依据。按[当前条款](https://ashareapi.com/terms/)仅限本人非商业研究。按更保守的匿名脚本每分钟 2 次、每日 2,000 行规划，不以免费密钥的额度替代访客权益。未触碰需要购买或实名新开通的服务。

## 盘中分钟线根因与最小接法

在基线的手机 `/m` 搜索个股后依次点 5、15、30、60 分钟。原 `V6_BO/public/nova/tianshu.html:4399–4426,8535–8542` 会等待日 K 日期，可能沿用上一交易日，且仅接纳 observed。另一工作台 `market.js:4114–4125` 在 15:00 前直接返回。`server.js:16024,28283` 交给 `src/research/drawer-minutes.js:36–43`，后者沿用 `src/core/a-share-calendar.js:65–94` 的 15:10 日线确认条件。`shortline-quote-fallback.js:97–116,168` 再要求完整 240/48 根及已收盘。`stock-chart-periods.mjs:71–94` 和 `stock-timeline.js:47–58` 会忽略收盘前的记录。只改一个时间常量不能解决。

02 保留原盘后归档和权限。新的已闭合时段只读文件来自**获准的唯一采集端**。选定本机受信私有绝对路径，主工程显式设置 `V6_APPROVED_MINUTES_DIR`。每只股票一个 `YYYY-MM-DD-600000.json`，权限 0600，单写入者用临时文件原子替换，不能放公共目录或使用符号链接。启用配置之前须核实展示范围，目录中仅放已授权给该应用用户的数据。服务进程不会登录行情商或订阅。文件缺失、未来时点、错股、同刻冲突和倒退记录均不补零。重启后采集端仍须自己保证单调写入。

- 腾讯或东财原包只复用已有合法采集。结构和 URL 构造见 `V6_BO/tests/completed-minute-view.test.js` 的 original。需保存原样 UTF-8 raw、rawHash、实际 requestUrl、httpStatus、redirected、startedAt、receivedAt、source、code、secid、tradeDate、period、priceBasis。仅接受原腾讯 mkline 的 m1/m5 和东财 kline/get 的 klt=1、fqt=0 请求，核对原生身份和交易时段，排除请求开始时未闭合的柱。腾讯科创板和北交所单位未核，不接入该路径。新浪匿名分钟行缺可信证券身份，不自动拼接。
- 富途由本人既有本机 OpenD 行情上下文调用 `V6_BO/scripts/futu-minute-read.py` 的 read_minutes。需已具备免费资格且已订阅 K_1M。脚本不新建连接、不发起订阅，显式 NONE，丢弃未闭合行。量额不能证实的行不用于聚合。价格成交量单位分开处理，量单位未验时显示未知。
- 原生 1 分钟的完整窗口可聚合到 5/15/30/60 分钟。不能跨午休、跨包或补缺。在天枢用现有刷新读数推进已选周期，同一分钟内切换周期共用回包。仅对当日 09:31 至 15:10 前使用当日文件。15:10 后继续使用原归档。本补丁未安装终端或启用目录，没有把任何供应商标记为已实时验证。

## 12 月 30 日早盘分工及未解决问题

- 本线只负责马上雷达 GUEST 与 ashareapi 匿名个人小样本。已约上海时间上午一次检查，先看主工程交接并复用已有回包，避免两账号同时请求。以给定采集目录中的独占文件限制本次调用，无法跨机器加锁。冲突、权限或额度不清就跳过。主工程不要为这份交接另起同源采集。
- 脚本入口 `V6_BO/scripts/free-feed-sample.mjs`。唯一调度实例传入 `--private-single-owner <源名> YYYY-MM-DD <私有绝对路径>`，源名为 radar 或 ashareapi。访客采样两只沪深股，最多 3 批，相隔 65 秒。ashareapi 一批。仅自然交易时段有效。不要手工反复运行。未确认秒级刷新前，保持新源为补充核对。
- 主工程继续负责既有全市场 10 分钟分批和重点股 5 秒调度。复用原始重点股 JSONL，在 V6_BO 执行 `node scripts/replay-focus-speed.cjs /私有目录/FOCUS.jsonl`，输入与 verify-focus-order.cjs 同格式。核时以原始 quoteAt、receivedAt 和批次 startedAt 为准。精确 60/300 秒收益与 f22、f11 分列。没有合规配对时不给涨速，不能凭短间隔放大。原来 605318 四条留存只覆盖 18 秒，不能据此证明刷新长期达标。全市场展示不套用即时信号 15 秒条件。
- P0 防误用仍需保持。日级价格不可写回即时信号，过期资金流和疑似复权数据隔离。P1 仍缺全市场持续覆盖、重点股最大间隔、个股源龄、正式 22 池原始证据及盘中已授权分钟采集端。没有买新权限、修改正式策略或重开 74 项。8 份补丁接入后的统一复验仍由原自动化独立执行。

## 本轮实测

[97 项 Node 测试及离线 SDK 合同](check.tap) 全部通过，原服务缓存 `6239cbd03b26` 校验通过。[浏览器记录](browser.jsonl) 用隔离原服务、合成分钟输入和 10:17 模拟市场时钟。Chromium 手机 375/390、桌面 1024/1280，WebKit 手机 402/430、桌面 1440。每个视口对 600000→600001→600000 做 15 次周期选择，再快速点 4 次并核对最终代码、收盘价与根数。每个视口只读 3 次分钟接口，47 条已闭合记录得到 9/3/1/0 根，最后一个周期尚未闭合。未做 iPhone 真机验收，没有用模拟结果证明实盘。首次浏览器定位误用了 Nova 另一入口的选择器，已改为天枢 #kTabs 并据此定位天枢自己的日期和状态判断。首次 WebKit 缺少系统运行库，补用已有运行库后通过。

复跑使用 Linux、Node 22、Playwright、Chromium 和 WebKit。浏览器夹具由之前固定验收提交取得，原 blob 为 `12647cde8e9de1b73f10ca71c15eb723cbd356e5`。在独立检出且已应用两份补丁后执行。

```bash
D=docs/validation/fayo-sources-20261229
git fetch origin refs/heads/audit/fayo-1151-business-20261229
git show cd3c8792a2beb284c03661e7d2dcb4d15d9d10db:docs/validation/fayo-1151-acceptance/app.cjs > "$D/app.local.cjs"
test "$(git hash-object "$D/app.local.cjs")" = 12647cde8e9de1b73f10ca71c15eb723cbd356e5
unshare -rn bash -c 'ip link set lo up && node "$1/browser.cjs" chromium/375 chromium/390 webkit/402 webkit/430 chromium/1024 chromium/1280 webkit/1440' _ "$D"
```

两家个股接口实采来自各自的免费档，不能凭两个品牌名认定独立上游。若有本人既有授权的终端，首选复用既有订阅。全市场扫完一轮、判断 22 池选中条件、分时成交量、端到端延迟以及真实手机体验，均须由实际盘中证据确认。通过这两份差异不能直接宣布已具备正式上线路径。
