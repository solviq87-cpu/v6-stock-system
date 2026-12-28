# 17 再下一波红队：最新落盘增量审查（2026-12-19）

口径：只审不改（未改共享代码）。范围：风控统一
（distill15 preTradeRiskCheck+ctx）、存储接线
（storage-snapshot/KlineCache/供数日级缓存）、回放入口
（hub runPaperReplayIsolated+live-entry paperReplay）、
雷达24（muse-live.html secRadar）、漏斗真实注入
（distill13 supply-scan+screening）。探针实跑构造反例，
相关专项基线 19/19 pass（risk-unification/storage-history/
replay-hub-entry/real-snapshot/live-ui-restore）。
裁决：**不通过**。326 转完整 0、剩余 326，签收新增 0。

## 高（3 组）

- **H1 风控快照门无绑定、时钟/容忍度调用方自报**：
  `preTradeRiskCheck` 的 `ctx.snapshot` 只验
  source/asOfMs 新鲜，不绑订单 code/price/at——别股
  （000001）新鲜快照放行 600000 以 999 元买入
  `allowed`；`ctx.nowMs` 回拨一天、或 `ctx.maxAgeMs=1e12`，
  一天前旧快照同样 `allowed`。正式入口接线时若照此
  透传调用方 ctx，15 秒门形同虚设。须快照 code/price
  与订单逐项对账、nowMs 取宿主时钟、maxAgeMs 按场景
  定版不接受调用方放大。
- **H2 漏斗版本键缓存实际从未生效（假接线）**：
  `runSupplyScan` 结果含 `industryAudit/watchPool`，
  `payloadRejection(result)` 恒 rejected，
  `MaterializedCache.put` 静默拒绝、cache.size 恒 0，
  每轮 `cache:{status:'miss'}` 永不命中——凭据宣称的
  「版本键缓存/旧结果永不命中」在生产链（ScanExecutor
  两处真调用）实际是无缓存全量重算，且 put 失败不登记。
  另潜伏：缓存参数键只含 scenario/profile 指纹/stage id，
  不含 `redFlagsByCode` 与 stage 谓词/字段——一旦 put
  修通（或改 trusted），同版本换红旗/换谓词将误命中
  旧漏斗结果（重大利空封顶被缓存吞掉）。修 put 时必须
  同步补全参数键并登记 put 失败。
- **H3 历史库 restore 不验 OHLC 域**：
  `ColumnarHistoryStore.restore` 只验类型≥0+校验和，
  自算校验和的 `open:0,high:1,low:999,close:500` 分区
  `status:'ok'` 全量加载、query 正常读回。append 路径
  逐项验域（正数/low≤open,close≤high），restore 路径
  不对齐——落盘文档损坏/被改后只要校验和对得上，
  不可能 K 线进历史供数。须 restore 与 append 同域校验，
  不合格分区隔离。

## 中（6 组）

- **M1 风控 limits 畸形/缺失静默失效**：`maxOrderQty:'1'`
  （字符串）、`maxOrdersPerMinute:0` 但不给
  `ordersLastMinute`，10 万股单 `allowed`——流量/单量
  上限给了却不生效且不报未判定，与「给了但畸形一律
  未判定」口径不一致（ctx 标记已做到，limits 没做到）。
  订单 code 不验格式（`XYZ!!`、未来 at、亚分价均放行）。
- **M2 物化缓存键分隔符碰撞**：key=`dataset@version#fp`，
  put('a@b','c') 后 get('a','b@c') 命中同一条目跨数据集
  串值。dataset/version 含 `@/#` 时须转义或结构化键。
- **M3 缓存 get 不传 nowMs 时远古条目报 ok**：
  atMs=0 条目无 nowMs 查询 `status:'ok',ageMs:null`，
  调用方漏传时钟即把陈旧当新鲜（注释称 15 秒门由调用方
  按 age 判，age 为 null 时无从判）。应缺 nowMs 降
  stale/undetermined。`trusted:true` put 可存
  `{ok:false}` 拒绝信封并正常读回，trusted 面须限内部
  构造点清单、不可由外部入参触达（现供数/计划两处）。
- **M4 回放入口嵌套声明不拒、来源标签可冒充**：顶层
  真实账户声明已拒，但 `bars[0].countsAsReal=true`+
  `intents[0].accountId` 嵌套声明照跑 `replayed`
  （结果隔离标注恒定、不回显，故中危）；`barsSource`
  自由文本原样透传，填「交易所官方真实账户回放已签收」
  照显——来源标签须加「调用方申报」前缀或白名单，
  防展示层冒充官方/签收。嵌套 getter 经 structuredClone
  只触发一次、结果安全；负费率被 tradeCost 忽略回默认，
  此两项已关闭不计。
- **M5 漏斗同刻冲突行后行静默胜出**：同 code 同时点
  price 10 与 999 两行，999 进 fresh、10 只登记
  duplicate-superseded——同刻冲突应整股未判定（调度层
  duplicate-conflict 已隔离，buildSupplySnapshot 直调
  路径没有）。`coverage` 可 >1（requested=1 实到 2 股
  coverage=2 不封顶不登记）；行无 source 时借
  `batch.source` 自报（如 'exchange-official'）进
  sourceIds，来源自报不核实。
- **M6 createSnapshot 冻结调用方对象**：schema 含嵌套
  对象时 freezeDeep 连调用方原对象一并冻结（副作用
  外溢）；应先克隆再冻结。

## 雷达24（本波无假绿）

R01–R24 全集恰一次、逐项恒「未判定」、R24 无带入校验、
区头只报 opportunityRadar 条数且 401/失败清空同步
重渲染、esc 转义在位——未发现冒充通过。剩余如实：
逐项真实证据、异动订阅、独立页、真机/飞书/盘中未验，
不计完成。

## 已关闭/如实项（不计缺陷）

appendBars 跨日 partial 明示不连坐；回放嵌套 getter/
负费率安全；漏斗红旗封顶本体有效（critical 证据齐
score 50→10 capped）；同股不同时点只留最新登记在位。

## 裁决

高 3 / 中 6，增量审查**不通过**，干净轮次 0。
H1/H2 须在正式入口接风控、修缓存 put 前先整改，
否则接线即带病。转完整 0/326、剩余 326、签收
453/1229 新增 0，未推送/未合并/未部署。
