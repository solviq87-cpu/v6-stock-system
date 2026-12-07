# 原141 L23：四个共享股票池发布出口的观察补缺

本批沿用完整验收报告中 L23 的失败反例，范围固定为原 `refreshStrategyCards` 的一进二/连板两张卡，以及 `rebuildPool` 的精选/趋势两个共享发布点。原编号、原队列、原监控器与原显式启用状态保持；没有新定时器、采集服务或推送通道。

## 实际改变与边界

原队列过去只由推送尝试入队；现在四个原共享发布点也可提交独立 `stock-pool-publication` 研究意图。只有既有 `V6_AUTO_STOCK_OBSERVATIONS=1` 且实际主实例时才工作，推送强制开关不改变此权限。每次延迟入队及唤醒前重核权限代次，角色撤销或 ABA 后的旧任务不再发布。

共同的在途入口按证券/原来源日去重，最多保留原队列已有的 1000 个意图，重复两池刷新不并行扫描相同意图。它复用现有事件循环，每票让出执行；没有新周期调度。达到原磁盘队列容量时停止该批的重复全队列扫描并保留明确失败原因，未放大容量或清理原档案。

`publication.tradeDate` 是原发布池的来源日期，`publishedAt` 是实际发布时点；后续 `history.observedAt` 仍是实际采集时点。旧来源池发起的研究采集不是旧日价格补写或当天行情认证，不会改变模拟成交或通知资格。一进二/连板使用原 `S.ztDay`，无原日期时拒绝入队，不用卡片显示回退的“今天”补日期。

原自选配置完全不写。viewer GET、原扫描缓存读回和状态读取未增加采集入口；原允许的 viewer POST `/api/refresh`（pool/yier/lianban/all）也只更新公开行情，私有观察入口独立复核原请求编辑权限。本地测试端点只存在于隔离临时服务副本，不进入产品。

## 本批四个发布点与证据

| 原发布点 | 原持有位置 | 本批证据 |
|---|---|---|
| `rebuildPool` 精选发布 | `S.candidatePool` / `scanReceipt.day` | 原代码发布后调用同一 intake；该真实函数的原单飞/时点退化测试保留；四池共同 intake 动态回归 |
| `rebuildPool` 趋势发布 | `S.trendPool` / 原 `tradeKey` | 原赋值后调用同一 intake；四池共同 intake 动态回归；未另称整套趋势筛选HTTP重跑 |
| `refreshStrategyCards` 一进二 | `S.yierList` / 原 `S.ztDay` | 原真实临时HTTP发布→原私有队列→原HTTP状态，原失败0→0修为0→1 |
| `refreshStrategyCards` 连板接力 | `S.lianbanList` / 原 `S.ztDay` | 同一真实HTTP原发布函数；反复/跨池同股同日仍只一份意图 |

## 其他现有出口的定位结果

下表保留原链，不因本次四出口修复宣称其全部观察覆盖或自然日验收完成。

| 现有路径 | 本批处理及剩余 |
|---|---|
| 原 `pushAll` → `queuePushedStockObservations` | 原推送意图保持独立；原角色、去重、分类与通知门禁回归；不把未推送池冒写为已推送 |
| `scanTrendUniverse` / `scanSteadyUp` / `scanZtPre` | 原形态三池、启动/计划/手动扫描及推送路径保留；本批没有增加无推送观察入口，需单独核对完整消费者 |
| `computeMyRules` | 原自定义规则筛选及日期投影保留；未新增观察触发 |
| `quantPicksScan` / `auctionResonanceScan` | 存在只读HTTP计算/缓存路径；未在 `rememberMarketScan` 或viewer GET里新增观察任务，原竞价只读隔离测试通过 |
| `intradayStrongScan` / `scanAbnormalMove` | 保留原查看、缓存和服务器通知边界；未把浏览器读取变成外部采集授权 |
| `washTrendScan` / 修复模式原生产者 | 保留原修复状态、实际授权与冻结日语义；未扩展本批观察入口 |
| `scanPreBreakout` / `scanBigMoney` | 原预选/资金扫描及其既有推送链保留；无推送全入口覆盖仍待独立核查 |
| `nextplan` / 原竞价 / 涨停与收盘池 | 属于原计划、盘面或上游证据；未将全市场原始证券行当新研究候选任务批量入队 |
| `saveWorkspaceScan` / 原研究工作区上传与扫描 | 原用户研究入口保持，不因用户查看或上传自动改变原观察授权 |
| 原自选/账户/成交/通知接收 | 本批不写、不发送、不交易；真实接收和自然交易日观察结果不由合成数据认证 |

因此 **L23 仅本批四共享发布点及队列机制修复，仍不登记全项结案**。剩余全出口逐入口动态覆盖及真实自然日回执保留在原 L23。

## 失败与复验保存

- `baseline-http.log.gz`：本轮准确基线 `67939da5313f03c91a70044294d6a92fc459a33a`，实际原无推送发布产生1行，队列0→0；1 fail，0 skip。
- `targeted-first.log.gz`：首轮四文件41/41，属于初版同步入口，非最终候选。
- `targeted-final.tap.gz`：扩展边界初轮64/65；失败是测试误把原编辑鉴权JSON拒绝的HTTP 200写为403。原权限代码未改，后改为验证拒绝正文和零队列；失败保留。
- `http-boundaries-final.tap`：随后6/6的真实HTTP/权限/日期复验；在途合并容量改进后另有最终日志，不借此覆盖新源码。
- `targeted-after-intake.tap`：最终组合相关回归，实际结果见 `receipt.json`。全仓CI和原浏览器由总集成分支按准确新头验证。

## 发布与回退约束

本批未部署、重启、真实外发、交易或新增费用。原队列旧 `push-attempt` 档案逐字节保留且新reader兼容。新增意图是同一原私有队列的类型扩展；未来若生产已写出新类型，旧严格reader不能识别它，回退业务触发器时必须保留本批兼容reader/监控来源映射，或先按原停用门禁暂停采集。不得删除、改写原队列或运行新增合法档案以迁就旧reader。当前尚未发生生产格式迁移。

## 原产品刷新权限复审追加

独立审查发现上一修复候选的原 viewer `/api/refresh` 仍能从共享发布派生观察；完整反例保留在 `independent-readonly-refresh-baseline.json`。这项问题已作为阻塞处理，而非把专用夹具的 editor 门禁当作产品验证。

本追加在原刷新路由的 `_g` 调用链保存原 `isEditorReq` 复核函数，私有入队前重核来源授权；scheduler 继续使用原主实例/显式启用权限，原公开行情只读刷新保持可用。`rebuildPool` 在原 single-flight 排队前捕获来源闭包，不能借用上一请求的授权上下文。没有变更 RO_MODS、原行情预算、采集计时器或账户/推送门禁。

真实产品路由8个场景：viewer/editor分别刷新yier、lianban、all、pool，全部保持正常公开刷新；viewer私有队列/尝试均0且monitor未启动，editor分别1/1/2/1。前三种用原 `refreshStrategyCards`；pool用受控昂贵扫描器边界，原实际路由/原鉴权/私有副作用保留。独立同场景复验见 `independent-readonly-refresh-fixed.json`（其源码身份为观察hook顺序微调前的8bd42e9f，非冒称最终源码）。

额外原 `paper-coherent-row` 顺序断言揭示观察hook不能插在candidate.publish与follow门禁之间；未改旧测试，仅把观察hook放在原follow门禁之后。原失败保存为 `authorization-order-first-fail.tap.gz`。最终准确源码 `ec4500fa5b66e052619d60200c17eba71449d3c5828907f4a72d84f4474a8f38` 的 `authorization-final.tap` 实际40/40，0失败/取消/跳过/TODO，含上述真实路由8场景和原bootstrap/模拟账务/单飞。之前68项属于在途队列修复阶段，两次数字不相加。root仍须准确整合源码完整CI与原浏览器门禁。
