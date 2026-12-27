# 行情、历史样本和来源独立核查

`rows.csv` 按原始未结号给出 **50 项、建议技术通过 15 项、保留 35 项**。这些判定只提请 #168 裁定，正式签收增量为零。已签收的 C38 因候选改动另做差异检查，不并入 50 项。

主索引固定 #1151 的 `3e29ad446a3b3f053d8090ed46a85015617723fe`。随后单列 `522f98cebfd7adff52c422fb73255dfe01823e55` 的 [增量证据](head522f/README.md)。新头的 open.csv 改动 C23、R16、R18、R19、R20、REPORT01、SYS41，本组 50 条原文未变。原实测保留各自运行版本和收件时间。早期双身份记录属于旧范围，目前只核本人。全程无通知、资金、实盘、合并或部署操作。未修改总市值 50–300 亿元偏好与独立流通盘规则。

## 关键证据

| 范围 | 可复核事实 | 入口 |
|---|---|---|
| 雷达、原批及请求 | E001、E002、E004、E062、E063、E065、E066 保留原路径和摘要。12 月 23 日 14:30:35 的同批 5583 只，涨 688、跌 4831、平 55、未知 9。两个进度批次分别留中间值。七次实发与原进程记录相差至多 1 毫秒。 | [inherited.json](inherited.json)、[gov.json](gov.json) |
| 日历和基础行情 | 比对两年 730 日的 19 个时点，交易日分别 242、243。四个原时钟按源时间加十分钟或本交易段截止取先到者。归档晚到资料不回填。 | [clock.json](clock.json)、[head522f/quote-clock.json](head522f/quote-clock.json) |
| 历史盘中 | 12 月 22、23 日 14 份记录去重得 33 批，分别按同一试验窗口计算。12 月 25 日上午可核 11 批，另两批缺快照。下午 12 批各 5584 条，汇总时效合格 67008 条，原生涨速 0，雷达实算 0。两段各自相邻发布间隔共 21 个，11 个超 600 秒，最长 615388 毫秒。 | [prior-batches.csv](prior-batches.csv)、[prior-clocks.json](prior-clocks.json)、[intraday-batches.csv](intraday-batches.csv)、[intraday.json](intraday.json) |
| 重点股与即时信号 | 12 月 22 日 19 轮实际请求 1590 股次、返回 1589，第 16 个调度位少 1。1504 对相邻实收有 840 对在 5–10 秒，其中 827 对源钟前进。历史窗口有 12850、12454 毫秒超时。两版尾盘共 131 个逐股首份合时回执，第二版 63 个中只有 11 个源钟晚于本版基础发布时间。12 月 25 日 002235、002212 的报价至读回为 7496、6393 毫秒。 | [first-on-time.csv](first-on-time.csv)、[focus.json](focus.json)、[focus-route.json](focus-route.json)、[price-check.json](price-check.json) |
| C12 读数 | 旧采集函数的 SHA 与两段记录匹配。早午、两宽、两源共 8 份，原诊断结构与浏览器文本各核 30 个字段。屏内请求分项只有文本加总。新版采集器能额外取最后成功与归档字段，不能补回旧日缺项。 | [focus.py](focus.py)、[intraday.json](intraday.json) |
| 日线、名册和极端行情 | 深市 8 月 24 日至 12 月 25 日 84 日，243905 个 A 股股日。13 只新上市，4 只后来退市仍保留 206 个股日。314 零量日，551 处参考价变化。后取原档的 487810 个开收盘输入不能倒用于当时的名册。另核 15 个历史极端交易日。 | [panel.json](panel.json)、[daily.csv](daily.csv)、[halts.csv](halts.csv)、[renames.csv](renames.csv)、[panel-native.json](panel-native.json)、[extreme.json](extreme.json) |
| 行情来源与单位 | 登记、台账对应 126 个唯一 ID，另列 14 个服务配置。逐笔手数、分时股数、交易所万股、整元分别验证。深市 28 份换手复算 25 同，3 份差异可由半年报口径解释。七个原批中有 13 只、40 股次发生换手区间判别变化。 | [catalog.csv](catalog.csv)、[units.json](units.json)、[issuer.json](issuer.json)、[opening-units.json](opening-units.json)、[head522f/turnover.json](head522f/turnover.json) |
| 板块及资金 | 东财同日封板 24、炸板 15，39 只与腾讯收盘一致，24 只关联深市。另有 9 只触过上限未列入这两池。行业和概念原目录失败，资金原行未得。14 个指数 84 日 91 对相关另列，399106 当日行业分类不倒推历史成员。 | [links.json](links.json)、[industry.json](industry.json)、[relations.json](relations.json)、[relations-native.json](relations-native.json)、[public-context.json](public-context.json)、[public-board.json](public-board.json) |
| 风格和事件 | 84 日深证 100 与 700、成长与价值反向日 15、32。5 主体 7 个披露版本，28 个后效窗口中 22 个可比，6 个跨权益断点留空。没有用公告后表现断言因果。 | [styles.json](styles.json)、[event-prices.csv](event-prices.csv)、[events.json](events.json)、[events-native.json](events-native.json) |
| C19、EV15 | 两份 8 月 17 日带秒公告和 300756 三版回函，双本正文分别核验。原始发布时间与本次 12 月 26 日收件分列。三版核 12 个截点与本人 390、1440 两宽 6 次读回。EV15 的 97 条关联只证实原摘要绑定和抑制，仍缺资金行。 | [notices.json](notices.json)、[timed.json](timed.json)、[revised.json](revised.json)、[head522f/news.json](head522f/news.json) |

**三种时钟不可互换。** 全市每十分钟采集及扫描须看本轮完成、逐股字段与报价时限。重点股按五秒目标另核五至十秒实际间隔、同源源钟推进、短缺和轮转。即时用途从原时钟起十五秒内再查，时间合规仍须满足各自业务输入。12 月 21 日 108 个真实历史观察点全部在十五秒内收到，发布时只有 43 个仍在十五秒内。66 个到十分钟后第 1 毫秒失效，42 个先遇午间休市。原观察资格始终保留历史限制。

12 月 23 日七批中三批保留主备对比，十分钟基础补回 16749 股次，十五秒时限下补回 5215 股次。其余四批主源本地拦截，不计零补回。12 月 22 日 `final-hour.remaining` 中的 14:20 和 14:30 描述对应 `closing-window/baseline`。尾盘文件本身两版发布时间为 14:43 和 14:50。原归档的尝试状态无法替代独立传输记录。不同软件版本和试验窗口不拼接。

## 恢复研究

30.d 原号要求分析板块恢复顺序。旧九题材按打板客连板复盘原名称、活动数与总数追踪，108 个位置只有 17 个实值，原题材结果保留未知。单列的新研究固定 11 月 20 日当日实际发布的 399231–399249 范围内全部 14 个深证行业指数。五个未出现代码为 399238、399245、399246、399247、399249。84 日共 1176 个指数点，14 个身份未更名、无缺口。原 12 日窗口先跌破首日收盘，再以连续两日回到首日水平确认。11 个并列于 11 月 27 日恢复、11 月 30 日确认。农林与运输在原窗未恢复，文化未跌破。延至 12 月 25 日后，农林和运输分别在 12 月 8 日、10 日恢复，均次日确认。文化最后一日才下穿。19 行业成交额和指数成交额的比较另列，没有把成交额当净流入。方法在计算排名前固定，此前已了解部分原资料，属于回顾研究。

30.f 用原首日最高 3 进 4 梯队的完整三股作为研究代理。原 9 条观测与独立日线差均小于 0.005 个百分点。12 日中有 33 根实价，603030 停牌三日留空。12 月 4 日起至 12 月 7 日原窗均无连续确认，延长后只有 002771 在 12 月 10 日回升，11 日确认。研究不主张这三只事前已由正式策略认定为核心。

查看 [sector-contract.json](sector-contract.json)、[sector-legacy.json](sector-legacy.json)、[sector-series.json](sector-series.json)、[sector-order.json](sector-order.json)、[recovery.csv](recovery.csv) 与 [recovery-order.json](recovery-order.json)。103 个独立分组中 97 个进入原恢复函数，6 个未下穿不调用。96 个可校验案例分别拒绝晚取倒填与当日缺口。

## 现场及原档边界

`intraday.py` 只解析已归档原件和采集器源代码。`V6_BO/scripts/verify-1149-next-session.py` 第 157–275 行包含同目录锁及交易窗口。锁的效力限于原目录。这里未运行采集器，也未另建 12 月 28 日任务。

[steady-summary.json](steady-summary.json) 和 [steady-series.csv](steady-series.csv) 是早期 `40186199` 周六隔离实测。关端后得到 91 点，至第 90 分钟记录中断，14 次诊断、77 点无 HTTP。全市、持仓、复盘回调 9、180、360 次。没有复开或正常结束证据，回调数不能证明业务落盘成功。没有拼入其他时段或重跑旧身份。

[sources.csv](sources.csv) 留 241 份公开请求记录，234 份原字节摘要核对，7 次失败原样列出。12 月 27 日增量仅 12 份深交所行业日报。交易所、供应商全文和原始工作簿留在私有缓存，衍生表与来源摘要可核。注册、可访问、获得持续使用许可与独立上游分开记录。接口单独的限频、失败和实收记录见各专项 JSON。已收到的文件晚于历史交易日，不回填作前向表现。

## 复核

从本目录运行。变量分别指向两个只读检出版本。Python 3.12、GNU patch 与 Node 22.23.4 可重放下列检查。

```sh
python3 -B verify.py "$BASE3E29"
unshare -Urn python3 -B head522f/check.py "$HEAD522F" "$BASE3E29"
unshare -Urn node sector-study.cjs "$BASE3E29" | cmp - sector-order.json
unshare -Urn node recovery.cjs "$BASE3E29" | cmp - recovery-order.json
```

[checks.json](checks.json) 和 [sha256.csv](sha256.csv) 记录逐号、跨表与文件校验。补丁顺序、位置、失败原断言及联合测试见 [fixes/README.md](fixes/README.md)。测试组相互重叠，不加总通过数。上面命令不重抓外部数据。需要重算历史表时，先在独立临时目录复制本包，保留原索引及 `sector-contract.json`，用有权读取的私有缓存运行下列离线流程。

```sh
python3 -B sources.py "$RAW" "$DEST"
python3 -B convert.py "$RAW" "$LOCAL"
python3 -B panel.py "$LOCAL" "$RAW" "$DEST"
python3 -B style.py "$LOCAL" "$RAW" "$DEST"
python3 -B recovery.py "$LOCAL" "$RAW" "$DEST"
python3 -B sector-study.py "$BASE3E29" "$LOCAL" "$RAW" "$DEST"
python3 -B intraday.py "$BASE3E29" "$DEST"
python3 -B prior-clocks.py "$BASE3E29" "$DEST"
```

`regime.py` 的 12 月 28 日未来日对照以 12 月 26 日运行时钟为准。`steady.py` 为原过程存档。`fetch.py`、`sector-window.py`、`public.cjs`、`history.cjs`、`prints.cjs` 等属既往网络取样方法，不在离线复核命令中。此包没有启动、守候或发送步骤。
