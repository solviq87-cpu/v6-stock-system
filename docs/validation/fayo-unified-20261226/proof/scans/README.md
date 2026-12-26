# C03 日线扫描状态与板块证据更正

基准 b530f8bff3eb035a2b66cfce49c9f37b3671746a。对应工作包 04、05、06、07、20、30、31。沿用 #168 的 C03 和 FN082，未变更签收。

## 三池的结果数与展示数

原 server.js 18976–19010 分别把趋势、连续收涨、涨停前形态的展示列表截为 30、12、20 项，完整本轮统计和留存列表有不同含义。public/nova/phoenix-card-readouts.mjs 原第 356 行只读数组长度，失败或未运行也会留有数字，连续收涨没有对应的 steadyUpProg。public/nova/tianshu.html 原第 9899–9924 行延时重画旧值，回读行情后状态可能未同步。

继续用原 /api/state 正常读取周期与手动刷新。没有新增轮询，没有新增触发扫描权限。显示总数需有本期的任务与输出统计、日期、发布和个股时点等证据。未运行、扫描中、失败、沿用、陈旧、未知、确证零、部分判定分别显示。受理后等待更新的任务记录。未观察到更新前，保留列表和上次数字都不算本次成功。三类任务仍缺跨端共享的单次请求标识，无法仅靠相同日期和数量证明两次扫描属于同一个请求。不把新任务记录标为这个请求的唯一结果。老任务接口失败时原始 n 仍可能保有上一次的数值，页面优先处理失败状态。

- replay.json 由原扫描及投影模块在隔离输入下生成。同批 66 只通过，展示数分别为 30、12、20。测试回放使用受控 K 线和模型，无法据此认定真实信号质量。
- red.json 与 assessed.json 使用真实隔离服务、原页面和临时会话。将原状态回包的任务组和日期替换为可重复条件，按真实刷新按钮观察状态，包含 503。对照页在无行情时始终未判定。受测页的独立例子使用 2289、66、4612 三个总数。浏览器拦截全部扫描 POST，模拟受理和同步回执，未向服务提交扫描或触发通知。两个文件均记录起始 SHA 和各自实际受测页面、投影的文件摘要。手机是 Chromium 触控模拟。
- 原 tests/phoenix-round2-fix.test.mjs 的成功断言保留，补齐当时点同批回执。原仅有一行列表的输入另测不可确证总数。tests/fayo-pulse-clocks.test.mjs 在隔离时钟中补充观察扫描回调，保留原宽度退回保护和所有断言。初次运行缺少此回调，导致宽度回归失败，原日志在交接包保留。

从 V6_BO 运行，使用 Node 22、Python 3、Playwright 与 Chromium。

    P=../docs/validation/fayo-unified-20261226/proof/scans
    node --test tests/phoenix-daily-scan-counts.test.mjs tests/phoenix-round2-fix.test.mjs tests/fayo-pulse-clocks.test.mjs
    env -i PATH="$PATH" HOME="$HOME" LANG=C.UTF-8 node "$P/service.cjs" current
    python3 "$P/verify.py" current

## FN082 的口径

fn082.json 的原研究入口是东财 POST /api/research/public-sectors。七组离线输入走原路由、工作线程、归档及读回，HTTP 200 不等于成员覆盖完整。历史问题还涉及新浪行业补录，这是另一条数据链。原说明中的新浪目录及单股数字不能用作东财研究接口的真实证据。原始上游同批资料、数据许可和历史有效日期仍须分别证明。行业补录的 em.js 和 server.js 成对评审差异单列，未进入本次业务提交。
