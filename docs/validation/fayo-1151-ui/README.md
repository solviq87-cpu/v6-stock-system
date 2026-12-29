# 绯曜 FAYO 手机与桌面界面整改

对应 [#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168)，从 [#1151](https://github.com/solviq87-cpu/v6-stock-system/pull/1151) 的 `554b66550c9ab3e52bdbde89db7db4b74081f179` 分出。所有截图和响应来自隔离样本。未访问生产，未连接用户的 iPhone，未实发通知。图中日期、股票、价格和读取状态不能作为现网行情证据。

[并排查看前后对照](COMPARE.md) · [浏览器入口与返回](checks/routes.json) · [分项回归](checks/regression.json) · [失败与复验](checks/rechecks.json)

## 从入口复核

服务端 `V6_BO/server.js` 的 `fayoEntries` 将 `/`、`/m`、`/mobile.html` 等入口映射到 `public/nova/tianshu.html`，地址栏可保留原路径。天枢启动时若无法核验身份，会进入 `/nova/index.html?fayoReturn=tianshu` 处理登录。天枢的原业务跳转也会进入 Nova。工作区收藏、展示模式及“后台正式决策与多策略共振”属于 `/nova/index.html#/pulse/overview`。旧 `public/mobile.html` 未改动。

双引擎分别实测无登录态的 `/m`、`/mobile.html`、`/nova/tianshu.html` 和 `/`，都显示“欢迎来到绯曜。”。带隔离身份时，手机通过 `/m` 和 `/mobile.html` 进入天枢，电脑通过 `/` 进入天枢。单独进入 Nova 后，原工作区标签保留横向滑动。点击末项“板块强度与资金”后再返回，检查选中标签的内部文字宽度和可见区域。

## 界面变化与实测

| 位置 | 原问题 | 修改及复核 |
|---|---|---|
| 天枢首页与九窗口 | 手机指数相互覆盖，桌面风险标签断成单字，短屏抽屉容易挡住按钮 | 标题、状态、报价时点和读取倒计时分组。沿用顶部和底部安全区，抽屉按实际栏高定位。避免倒计时重绘打断按压。桌面按 `dashboard.counts.candidates` 标注“机会池候选”，另列信号数。保留警告，指数来源和读取周期按需展开 |
| Nova 全局框架 | 375 宽只有约 28 像素显示时间，标题与收藏抢占空间 | 读取时间明确标注“读取”。520 像素及以下将同一刷新倒计时放入状态详情。标题与模式、主题、收藏允许分行。保留全部导航和功能搜索 |
| 首页统计 | 375 宽出现五格加一格，五份缺失说明重复换行 | 按卡片可用宽度调整行列，375、390、402 宽改为两列三行，430 宽可排三列两行，数字与单位一起显示。统计范围、报价时点和缺项原因留在摘要，原始证据可展开。Chromium 浅色缺数样本中，375 宽六格从 308 降至 178 像素，1024 宽从 460 降至 178 像素。高度只计六格 |
| 正式决策 | 标题与时间挤在一起，决策时点待核验仍显示零入选 | 标题完整显示，时间可另起一行。计数复用原 `decisionSelectionSummary`，区分待核验、未运行、已休市、有效零入选 |
| 雷达与选股 | 历史日期缺少可见标签，扫描日志占据首页，跨池残留上一池的失败提示 | 日期、查档和返回当日分组。空日期提供选择提示。首页的扫描记录随专业模式展开。股票池失败保留本页原因和详情，离开时撤下旧池临时提示 |
| 个股与 K 线 | 搜索收起后仍可能预留键盘空间，固定图宽缩放使轴文字约 5 像素 | 失焦后清理占位，延迟滚动前核对焦点。按容器宽度绘制 12 像素坐标文字，日期按可用间距选取。窗口缩放仅重绘已有数据。分钟区间缺失可重试，无蜡烛时清除原图和复权标记 |
| 学习与复盘 | 学习流水缺日期时下拉框空白，容易误认为无学习 | 显示“暂无可选日期”并说明流水范围。保留已有复盘确认流程，测试只到取消 |

[天枢首页内部宽度](checks/tianshu-home.json)记录了 375 宽深色样本中深证成指数字需要 75 像素、原来仅有 64 像素的情况。外层页面滚动宽度当时仍然正常。改后这一组指数不再超出卡内宽度。

### 对照图

| 场景 | 整改前 | 整改后 |
|---|---|---|
| 天枢 375 · 历史快照 | [前](screens/chromium-375-dark-before.png) | [后](screens/chromium-375-dark-after.png) |
| 天枢 WebKit 390 | [前](screens/webkit-390-light-before.png) | [后](screens/webkit-390-light-after.png) |
| 天枢 1024 | [前](screens/chromium-1024-dark-before.png) | [后](screens/chromium-1024-dark-after.png) |
| 天枢 WebKit 1440 | [前](screens/webkit-1440-light-before.png) | [后](screens/webkit-1440-light-after.png) |
| Nova 375 · 顶栏与收藏 | [前](screens/nova-home-before.png) | [后](screens/nova-home-after.png) |
| Nova WebKit 390 · 选股 | [前](screens/nova-dark-before.png) | [后](screens/nova-dark-after.png) |
| Nova 1024 · 首页 | [前](screens/nova-desktop-before.png) | [后](screens/nova-desktop-after.png) |
| 六格缺数 | [前](screens/breadth-before.png) | [后](screens/breadth-after.png) · [零值与长金额样本](screens/breadth-values.png) |
| 决策与共振 | [前](screens/nova-decision-before.png) | [后](screens/nova-decision-after.png) |
| 雷达日期 | [前](screens/nova-radar-before.png) | [后](screens/nova-radar-after.png) |
| 股票池切换 | [前](screens/nova-switch-before.png) | [后](screens/nova-switch-after.png) |
| K 线刻度专项，前图为键盘修复后、轴字号调整前 | [前](screens/k-day-before.png) | [日线](screens/k-day.png) · [分钟缺数](screens/k-5m.png) · [合成分钟样本](screens/k-5m-sample.png) |
| 学习记录 | [前](screens/learning-before.png) | [后](screens/learning-after.png) · [切换日期](screens/learning-dates.png) · [缺少日期](screens/learning-empty.png) |
| 读取失败 | — | [HTTP 503 后保留上次成功读取时间](screens/nova-offline.png) |

## 北京时间 10:17 “行情未就绪”

用仓库自带 `tests/helpers/v6-studio-fixture.js` 固定隔离时钟为 2026-12-29 10:17，输入 0 行行情，读取原 HTTP 处理程序。两个接口均能产生同一提示。**没有用户当时的页面地址、请求记录和生产回包，无法判定当次原因。**

| Nova 路由 | GET 与服务端位置 | 隔离返回 |
|---|---|---|
| [盘中强势](screens/http-chromium-intraday.png) `#/opportunities/intraday` | `/api/intraday-strong?board=all&max=50` · server.js 第 31682 行路由、第 17274 行返回 | HTTP 200，`status=unavailable`，`completeForScope=false`，`items=[]`，`count=null`，`total=null`，`note=行情未就绪`。收到和可用记录均为 0，`zeroHitsVerified=false`，`stockSnapshotAt=0` |
| [竞价共振](screens/http-webkit-auction.png) `#/opportunities/auction` | `/api/auction-resonance?board=all&max=50` · server.js 第 31633 行路由、第 16644 行返回 | HTTP 200，`status=unavailable`，`completeForScope=false`，`items=[]`，`note=行情未就绪`。竞价观察与共振入选分开呈现 |
| 洗盘趋势 `#/opportunities/wash` | `/api/wash-trend?board=all&max=30&publishedOnly=1` · server.js 第 31699 行路由、第 31724–31736 行读取 | HTTP 200，`status=not-ready`，等待同批结果发布。第 18644 行属于计算分支，不能据此推定 GET 现场故障 |

[完整隔离响应](checks/isolated-http.json) · [双引擎展开、重读和切池记录](checks/http-browser.json)。前端位置为 `V6_BO/public/nova/market.js` 的 `renderOpportunities`，本分支第 2072 行开始，第 2464–2509 行处理失败和重读提示。主工程可按用户当时实际页面、请求时间、交易日和板块范围，对齐同批原始报价时标、可用条数、拒绝原因、发布状态和响应。不要用 HTTP 200、连接状态或页面读取时间证明报价实时。

## 接入

1. 独立分支为 `ui/fayo-responsive-1151`。复核时 #1151 的头提交仍为 `554b66550c9ab3e52bdbde89db7db4b74081f179`，远端 dev 为 `9afcee50a5de318aa48b6bfa10e152120ec534f1`。两者已有前端差异。接入时先更新引用，对比 #1151 最新提交与上述共同基线，按提交或差量审阅，避免整文件覆盖。
2. 天枢的布局、触摸、数据提示及图表改动位于 `V6_BO/public/nova/tianshu.html`。Nova 的框架在 `app.js` 和 `product-shell.css`，首页与决策在 `decision-brief.css`、`decision-view.mjs`、`home-layout.js`，股票池与统计在 `market.js`，雷达及学习分别在 `opportunity-radar.js`、`research.js`。主工程若已改动这些文件，保留新数据合同与权限，逐段接入显示逻辑和对应回归。
3. 接入后按下方命令检查入口、缺数、旧快照、切池、K 线与学习日期。按原流程核对静态资源、离线缓存和客户端版本。保留天枢和 Nova 的原相对路径。回退时只撤销本分支界面差量。本分支未更新服务端版本、Service Worker、策略、账户、权限、调度、发布配置或 #168 签收状态。

## 验证范围

使用仓库现有隔离服务和 Playwright。宽度取 375、390、402、430、1024、1280、1440 CSS 像素。Chromium 156 和 Playwright WebKit 26.5 各跑浅色、深色。安全区通过注入非零占位验证，不能替代实体设备、系统键盘或 Safari 应用实测。测试用的身份、价格、时钟和归档均隔离，未改生产数据。

- [Nova 原始记录](checks/nova.json)包括 28 组顶栏、搜索板块、返回、切换阅读模式、雷达日期、按名称查找和切换 22 池、个股、图表、板块、风险、持仓、新闻、学习、复盘及投递追踪。自动复盘只打开确认框再取消，测试拦截提交。
- [Nova 操作与失败恢复](checks/actions.json)另跑同一组 28 种组合。在临时测试实例打开并关闭个人中心，手机另测菜单。通过原 `/api/config` 收藏再撤销，模拟 HTTP 503 后确认上次完整读取时间未变，恢复后切换页面不残留成功提示。测试资讯筛选命中、无匹配、清空，进入投递记录再返回。学习流水用测试样本切换 2026-12-25 和 12-28，排除无效日期 02-30，刷新后缺日期显示“暂无可选日期”。没有验收完整日报归档。
- [天枢窗口与目录](checks/tianshu.json)记录原入口、九窗口、C01 至 C40 的跳转、各池返回状态及页面异常。部分池实际为未判定、未发布或未运行。打开入口不代表策略已运行、后台供数完整或交易条件成立。
- [K 线逐周期记录](checks/kline.json)检查搜索、选股、返回、坐标字号和边界、标签间重叠及清除键盘留白。日、周、月、年 K 线有隔离样本。每组先验证 5、15、30、60 分钟缺区间提示和清除上一周期画面，再用明确标注的合成样本验证 48、16、8、4 根蜡烛和点选读数。原响应检查记为 `reads`，合成图表检查记为 `replay`。未验收真实分钟行情。
- 首页六格[改前](checks/before.json)、[改后](checks/after.json)和[已知数值样本](checks/values.json)按卡内实际宽度计算。七档双主题、双引擎的 168 组数值和单位均为单行。原页面在部分宽度虽无水平滚动，仍出现说明逐字换行。
- [统计失效复验](checks/rechecks.json)的 `distributionExpiry` 记录 375 和 1280 宽双引擎模拟时间推进。行情统计满 15 分钟时仍能区分跌停 0 家，超过 1 毫秒时即使没有新响应也撤下失效数字，六格显示未判定并保留原时点。另见[过期状态](screens/breadth-expired.png)和[来源冲突](screens/breadth-conflict.png)。
- [定向与既有浏览器回归](checks/regression.json)包含 Node 22.23.4 定向测试 498/498，10 个既有 Nova 浏览器脚本及天枢静态检查、隔离浏览器脚本。综合脚本另测 320、390、402、768、1366、1920。页面文字对比度脚本 11 项通过，1 项在对应布局没有渲染。已有 C08 静态检查原来要求过时的“编辑身份／只读”提示，现同时检查当前所有者提示及 `editorMenu()` 拦截和确认时的二次核验。身份检查逻辑未动。
- [复验记录](checks/rechecks.json)包含独立发布兼容性检查 37/37、1280 宽 WebKit 的 40 次跨倒计时按压、首次失败与复验结果。各组有交集，不能累加为独立需求数或整仓回归结论。

### 整页重载另测

[双版本逐次记录](checks/reload.json)保留 375 宽学习页额外的浏览器整页重载。每个引擎分别在交接版与本分支立即重载两次、间隔两秒重载两次。WebKit 26.5 在两版都间歇记录 `/api/state` 和 `/api/config` 的 `due to access control checks`。浏览器收到的这两个接口响应均为 HTTP 200，学习日期可读，进入资讯、返回学习和进入首页均成功。Chromium 未记录相同错误。现有证据不足以认定生产权限故障。主工程可对照 Safari 的页面离开事件、取消请求和服务端同批响应核查。本分支未改会话、网络权限或接口。日常顶栏刷新和上述整页重载分别报告。

### 复跑

在 `V6_BO` 目录使用 Node 22、Playwright 和已安装的 Chromium、WebKit。Chromium 通过 `V6_UI_BROWSER` 指定可执行文件，WebKit 默认使用 Playwright 配套版本，也可用 `V6_UI_WEBKIT` 指定。两个响应式脚本调用仓库原 `tests/helpers/v6-studio-fixture.js`，不要指向生产。

```bash
export V6_UI_BROWSER=/usr/bin/chromium
node scripts/phoenix-tianshu-audit.mjs
node scripts/tianshu-live-browser-check.cjs
node scripts/tianshu-responsive-browser-check.cjs
node scripts/tianshu-responsive-browser-check.cjs --charts
node scripts/fayo-responsive-browser.cjs
node scripts/fayo-responsive-browser.cjs --actions
```

可用 `FAYO_TIANSHU_QA_DIR` 和 `FAYO_RESPONSIVE_DIR` 指定仓库外的测试输出目录。天枢脚本逐行输出 JSON。Nova 的 `--actions` 每组仅允许在脚本新建的临时服务上写入一次收藏并撤销，新闻、日期与 503 为浏览器内测试样本。发布兼容性使用仓库根目录的 `node scripts/ci/release-compatibility.cjs`。

`checks/regression.json` 的 `command` 保存定向测试指令，`browser` 列出的脚本在 `V6_BO/scripts` 下。审查时请分别记录界面测试、生产回包和真机结论，当前只完成隔离界面验证。
