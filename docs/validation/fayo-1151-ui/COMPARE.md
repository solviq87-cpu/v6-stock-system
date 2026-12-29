# 绯曜界面前后对照

[整改清单、验证边界与接入说明](README.md) · [天枢首页内部宽度](checks/tianshu-home.json) · [Nova 六格改前](checks/before.json) · [改后](checks/after.json)

以下图片来自原应用在隔离服务上的浏览器截图。对照使用相同宽度、主题和样本条件，倒计时等瞬时文字可能不同。图中行情与身份均为测试样本，手机为模拟视口。点击图片可看原图。

## 顶栏与工作区

375 宽时，原来的标题省略、收藏竖排、状态挤压同时存在。改后完整显示“决策首页”、读取时分秒和“收藏工作区”。点击状态查看读取详情。

| 改前 | 改后 |
|---|---|
| ![原 Nova 首页](screens/nova-home-before.png) | ![改后 Nova 首页](screens/nova-home-after.png) |

## 涨跌家数与成交额

375 视口内的六格实际可用宽度为 325。原来五格挤在首行，成交额落单。改后两列三行，重复说明归纳至下方，统计来源可展开。[含有效零值的合成样本](screens/breadth-values.png)同时检查长金额与单位。

| 改前 | 改后 |
|---|---|
| ![六格原布局](screens/breadth-before.png) | ![六格改后](screens/breadth-after.png) |

以下是两种不同的异常响应。WebKit 390 宽、深色。过期时保留原统计时点，来源冲突时保留待核验原因。

| 超过 15 分钟 | 涨跌统计来源冲突 |
|---|---|
| ![涨跌过期](screens/breadth-expired.png) | ![涨跌冲突](screens/breadth-conflict.png) |

## 后台正式决策与多策略共振

时间、入选数与标题各有空间。决策时点未核验时，入选数显示待核验。

| 改前 | 改后 |
|---|---|
| ![原决策卡](screens/nova-decision-before.png) | ![改后决策卡](screens/nova-decision-after.png) |

## 天枢首页

375 宽时，原深证成指数字只有 64 像素可用，需要 75 像素。修复后同组指数内部没有超宽。顶部把指数时点和页面倒计时分开。下方“涨停 0”与缺失成交额各自按回包展示。

| 改前 | 改后 |
|---|---|
| ![天枢原手机布局](screens/chromium-375-dark-before.png) | ![天枢改后手机布局](screens/chromium-375-dark-after.png) |
| ![WebKit 原手机布局](screens/webkit-390-light-before.png) | ![WebKit 改后手机布局](screens/webkit-390-light-after.png) |

## 雷达日期与股票池

日期有独立的可见标签，查询和返回当日并排呈现。股票池继续按原目录和名称筛选。

| 改前 | 改后 |
|---|---|
| ![原雷达日期](screens/nova-radar-before.png) | ![改后雷达日期](screens/nova-radar-after.png) |
| ![原股票池](screens/nova-switch-before.png) | ![改后股票池](screens/nova-switch-after.png) |

## 个股 K 线

左图为已修复键盘多余留白、尚未调整坐标轴字号的中间版本。右图按图表宽度绘制刻度。下方对照同一选股流程中缺少分钟区间和有完整合成分钟样本两种状态。测试点选了最后一根蜡烛，按原应用展示价格和成交股数。

| 轴字号调整前 | 调整后 |
|---|---|
| ![原日线坐标](screens/k-day-before.png) | ![改后日线坐标](screens/k-day.png) |
| 缺分时区间，清除旧图 | 有合成样本，点选 15:00 |
| ![缺分钟图](screens/k-5m.png) | ![5 分钟图表样本](screens/k-5m-sample.png) |

## 学习记录与失败提示

已有流水可按日期切换，缺少日期时说明无法按日回看。所用样本没有完整的按日日报归档。下方两种故障分别来自本地服务返回业务不可用和测试注入的 HTTP 503。

| 改前 | 改后 |
|---|---|
| ![原学习页](screens/learning-before.png) | ![改后学习页](screens/learning-after.png) |
| 有两天可选记录 | 没有有效日期 |
| ![切换后的一天](screens/learning-dates.png) | ![日期禁用与说明](screens/learning-empty.png) |
| 盘中强势未取得有效行情 | 连接中断，保留上一次读取时间 |
| ![隔离盘中强势回包](screens/http-chromium-intraday.png) | ![模拟连接中断](screens/nova-offline.png) |

## 桌面

天枢的候选股票数和策略命中分开标注。采集计划保留在指数详情里，指数与情绪时点相同的情况只写一次完整时间。Nova 沿用侧栏和工作区。

| 改前 | 改后 |
|---|---|
| ![天枢 1024 原布局](screens/chromium-1024-dark-before.png) | ![天枢 1024 改后](screens/chromium-1024-dark-after.png) |
| ![天枢 1440 原布局](screens/webkit-1440-light-before.png) | ![天枢 1440 改后](screens/webkit-1440-light-after.png) |
| ![Nova 1024 原布局](screens/nova-desktop-before.png) | ![Nova 1024 改后](screens/nova-desktop-after.png) |
