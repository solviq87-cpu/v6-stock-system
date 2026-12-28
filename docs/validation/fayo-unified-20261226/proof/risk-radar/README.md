# 持仓、异动、雷达与学习命中率

对照为 #1151 的 3e29ad446a3b3f053d8090ed46a85015617723fe。after、joined 等系在该基准上的候选工作树观测，未推断生产状态。归档版本的重跑另随交付包。所有页面为隔离 Chromium 视口，控制时钟和输入，无实发或真实资金。下表中路径相对于 V6_BO。

|入口和原号|最小可核对事实|变更、边界与证据|
|---|---|---|
|C23，learnall.js:485 → server.js:28315 → GET /api/learnall-status|500 条中命中 300 和 3 次，源已给出百分数，原摘要再次乘百|phoenix-business-readouts.mjs 显示 60.0% 与 0.6%，标明两个不同目标及基准倍数。近涨停含盘中，不能当收盘封板或可成交收益。详见 rate 的前后页面。五期限成熟仍另核。|
|C38，异动轨迹 → phoenix-card-readouts.mjs|5 只候选，缺日线 1 只。过去把本页 2 条与 2 条命中相除|显示 2/4 命中及 4/5 覆盖。3 日累计 21% 和当日 6.14% 各用其字段，过期仅移除这组明细。见 move。|
|C07、C08、C09，tianshu.html 申报持仓|单股真实止损触发可能被缺本金或第二只股票缺价掩盖，过期又可能留在摘要|分离逐股证据与组合估值。行情投影尚未载入时，持仓读取曾抛出 TypeError，改为保留原账、估值与警告待定，加载后重新核算。过期、跨日、版本矛盾撤下旧合计，另一只缺报价时保留有效个股风险。见 risk/fresh.json、joined.json。|
|C09、SYS41，GET /api/risk-workbench?account=pool|原集中度只带最大单股关联，不能据此判断全部持仓公告|复用模拟盘 A 原读数。现金 96990 加市值 3120，最大单股 2080 占权益 2.08%。关联两条原档，仅一条有可排序凭证。避险权重无审批源，保持未知。见 risk/simulated-views.json。|
|量化首页、C38 详情，R16、R18–20|新修订时间比重放时钟晚 1 毫秒，旧报价仍新鲜。旧策略投影确认两条|radar-public-strategy-review.js 与两处页面读数核对时点、价格、版本和分母。无证据不亮灯。见 radar，原冻结生产者仍可能给出 currentValid=true，不据此判定整个链路正确。未补造历史收益。|
|REPORT01|arch 下按层定位到 40 处函数入口和 12 个冷启动读取窗口|基准的 V8 计数仅证明执行过。字面依赖最短路径用于定位，不证明调用因果，也不证明全仓已逐行审核。|

在候选 V6_BO 目录使用 Node 22 复现重点边界。页面复放脚本和未压缩原档的校验值随交付包提供。

```sh
node --test tests/tianshu-session-http.test.js tests/fayo-c23-rule-rates.test.mjs tests/fayo-c38-move-coverage.test.mjs tests/fayo-declared-risk-clocks.test.mjs tests/fayo-risk-position-evidence.test.mjs tests/fayo-quant-radar-clock.test.mjs tests/radar-public-review-clock.test.js
node scripts/sw-cache-version.js --check
```

只改候选业务投影和原入口。专线仍独占所有者、账户权限及通知改造，tianshu.html 仅按业务区块合并。回退用本次变更的反向差异，同时回退静态缓存版本，保留原账本和历史。无迁移。未修改权重、阈值、正式台账或闭包指纹。

## 从首页进入旧版雷达详情

在 522f98cebfd7adff52c422fb73255dfe01823e55 的原 createOpportunityRadar 中，第二次确认后把查询时间回拨 1 毫秒。报价仍处于 15 秒有效期，但修订在查询之后。原生详情组件仍显示当前有效 1。另作同股合并来源的单独未来时间反例。见 radar/detail-before.json 与 detail-after.json，均为原组件在隔离 Chromium 视口的结果，未模拟成交或发信。

在 radar-card-check.mjs 把每个已给出的时间与原帧 asOf 比较，首页和详情共用这一判据。可疑修订的详情不再展示为有效，归档计数保留。合法确认仍为 1，过期后为 0。回退仅此增量可检出 522f98ce 对照。该版构建因隔离页面凭证与受保护账本同名被拒，后续明确为 simulated-views.json，内容为合成视口读数，未更改打包保护。冻结生产者的独立差异仍在交付包待审。
