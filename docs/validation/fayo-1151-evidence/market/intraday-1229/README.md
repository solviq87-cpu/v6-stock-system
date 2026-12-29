# 2026 年 12 月 29 日上午与午休核验

本页只记录 #168 的原编号。接续点从 `554b66550` 前进到 `b9a46bf09`，分支为 `integration/fayo-1151-intraday-20261229`。原 #1151、dev 和 main 均未改动。沿用 12 月 28 日晚的执行范围。停止、暂缓和自然积累项目均未重开。没有新增正式签收。

[分段回执和文件摘要](morning.json)分别列出实收、临时安装、受控输入和拒绝记录。时间均按上海时区解读。测试集合有交集，不能相加。交易所原件、设备令牌、个人路径和模拟账本均不随本页上传。

## 当天实收与证据边界

| 原号 | 实际核验 | 仍缺的证据 |
| --- | --- | --- |
| MD01、REPORT02 | 沪深年历公告均返回 200。365 天的开休市安排与原日历一致，12 月 29 日为计划开市日 | 临时停市和实际成交不能由年历独立证明 |
| MD02、SYS04 | 深交所两个文件、北交所 18 页、上交所两个文件，合计 22 份。独立解析与原读取器核对了全部 5,584 只证券。提前读取和替换一页均被拒绝 | 名册只证明证券身份，不能证明有 5,584 只报价 |
| MD13、MD15、MD36 | 10:41:48 至 12:26:47 共 24 次只读核对。腾讯、东方财富和新浪仍待授权，合规可发起的实时请求数为零 | 没有实时原价、源时点或实收时间，不计算覆盖率、备用净救回和实盘时延 |
| MD23、FD139 | 深北 3,266 只具备流通股本，2,986 只与总股本不同。沪市 2,318 只本批缺独立分母 | 成交量和换手率使用受控输入。不得声称已核真实全市场换手率 |

上交所上午首次请求被拒绝。冷却后沿用原地址，在 11:18:27 和 11:18:30 分别收到主板和科创板文件。完整名册的本地接收时刻为 11:18:30.475。沪市主板 1,700 只、科创板 618 只、深市主板 1,493 只、创业板 1,413 只、北交所 360 只。另有一只存托凭证排除。核对沿用原名单资格和风险标记。

本人确定的 **50 至 300 亿元总市值仅为偏好**。以同一流通股本、受控成交量分别代入 29 亿、200 亿和 500 亿总市值，3,266 组共 9,798 次，分母和换手率均未被总市值替代。2,552 组若误用总股本将改变该受控结果。缺流通股本时独立复算保持未知。原七组入池、扫描、排序及流通口径检查共 57 项通过。独立运行 [capital_model.cjs](../../fields/capital_model.cjs) 交换三档市值，两轮都保留三只样本及 260 条训练行，价格模型和原策略回测汇总一致。价值因子保留原横截面对照。`total-market-cap-wiring.test.mjs` 另核市值字段接线及偏好标注。未改原流通市值条件、沪深主板偏好、证券资格、量价确认、绝对风险或历史记录。

已有 BaoStock 私人研究许可仅尝试原 SDK 匿名连接，登录返回 10002007，没有发出日历或行情请求。同花顺与 iFind 的免费授权、目标及额度条件未同时满足。AllTick 仍限最多 5 只待证补充。没有把其他候选当成有效来源。开盘窗口已过，本轮未补造早盘回包。原 `--day 2026-12-29`、防重、许可、时间、版本和原件绑定保持不变。回执中的 `27252ddc0` 是当时的中间快照，标为非当前祖先，未替换成后来的提交号。

## 双端和核心功能

- **C03、POOL01、POOL10、REPORT08、SITE02**。在 390 触控与 1440 桌面浏览器中，主状态读取失败时只接受经过本次所有者授权的摘要。明确拒绝或角色变化清除旧数据。名单、选股结果、当前报价和归档各用自己的日期、版本和有效期。五个板块的代表证券能搜索并进入详情。`b9a46bf09` 的直连和备用摘要各通过 90 个页面步骤及 28 个带指数的时段场景。没有报价时保留缺失说明，未把未知写成零命中。
- **STATE01、MD36**。在 `07bf8ea3e` 的两份隔离安装中分别观察主路径和仅手机主请求强制 503 的路径。每份记录 90 个浏览器画面、180 个状态或摘要回包、8 个失效授权拒绝。抽样时钟共 649 次。11:29:59.902 仍在上午时段，11:30:00.002 切入午休。两个页面先显示时段待核，收到下一份后台状态后显示午休。每份记录的 37 个重点回调仅说明调度发生。
- **MD36**。受控行情用原生定时器、隔离传输和偏移后的盘中时钟运行。两只对照以外，22 只同源样本四轮生成 88 条记录。66 对相邻实收间隔最短 5,092 毫秒、最长 5,106 毫秒，源时间每轮推进 5 秒。没有外部请求。主源明确无效、没有回包和次源恢复分开统计。
- **ACT15、EV05、REPORT09**。逐层检查新模拟成交的价格、成交量、昨收、涨跌停和接收上界，拒绝时逐字节比较临时账本。保留真实零值、等价手股和已经存在的历史凭据。没有退出计划的持仓同样拒绝早于买入的报价。无效测量不会因重点缓存、摘要、详情或重读变回实报。
- **C03、MD36**。同一指数、同源同刻的重复回包只能缩短有效期。撤回不能被旧回包覆盖。指数提前过期时，独立有效的重点股仍保留。离线时钟经过午休、午后恢复、收盘竞价和收盘，只有新的有效状态能够恢复当前标识。
- **R23 的定向复核**。联验 1,146 项中的唯一失败是 `server.js` 仍绑定前一版摘要。按[逐文件复核](../../ci/dual-version/review-0fb716dc3.json)迁移候选指纹，保留旧断言及历史回执。两次新隔离恢复见[设备](../../ci/04bb1261/devices.json)与[通知](../../ci/04bb1261/notifications.json)。严格校验 41 项通过，含原失败用例和总市值接线。没有重复全量回归。

## 离线复核

在没有外网、仅有回环的临时副本，使用项目 Node 22 环境。每次浏览器检查都创建全新的临时服务和设备。下列命令不连接真实行情或通知通道。

```sh
cd V6_BO
node ../docs/validation/fayo-1151-evidence/fields/capital_model.cjs
node --test tests/fayo-1151-p1a-scan-supply.test.mjs tests/fayo-1151-board-observations.test.js tests/fayo-1151-preseal-source.test.js tests/pool-trend-float-origin.test.js tests/workbuddy-selection-freshness.test.js tests/fayo-1151-shortline-receipt.test.js tests/fayo-1151-screening-publication.test.js
node --test tests/fayo-1151-measure-gates.test.js tests/fayo-1151-risk-action-binding.test.js tests/fayo-1151-live-view-clock.test.mjs
node --test tests/fayo-1151-focus-publication.test.js tests/fayo-1151-digest-session.test.js
FAYO_MD36_TIMERS=1 node --test tests/fayo-1151-focus-service.test.js
node --test tests/source-version-integrity.test.js tests/per-item-acceptance-1229.test.mjs tests/wb129-intraday-consumers.test.mjs tests/total-market-cap-wiring.test.mjs
cd ..
node docs/validation/fayo-1151-evidence/fields/c03_selection_browser.cjs V6_BO --index-clock
node docs/validation/fayo-1151-evidence/fields/c03_selection_browser.cjs V6_BO --index-clock --digest
```

重放名册需要获准保存的 22 份本日原件及其清单，使用原只读入口 `exchange-roster.py --verify-day` 和同目录上一级的 `current.cjs`。摘要可供持有原件者核对。不得下载其他日期文件填补本日，也不得用网页时间、定时回调、临时模拟数据或名册推定行情已收。
