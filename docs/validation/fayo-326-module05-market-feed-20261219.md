# 326 模块5：B4 字段供数·行情类（2026-12-19）

> 本地源 #1149，未推送、未合并、未部署、不签收，零新增费用。
> 只改 owner 文件 `muse-p2a-producer-feed.mjs` + 其专项测试，
> 未改中央串行文件（live-entry/hub/dispatch-truth/live.html）。

## 根因与修复

`feedP2A52FromProducers` 此前只有测试调用：工作台/统一供数层
真实行情对象与 B4 45 项判定之间无生产适配，真实历史批次靠
手工拼路由表。新增：

- `marketSupplyToP2A52Sources(market, extra)`：工作台供数
  （quote/indices/kline.byScale[240]）翻译为 producer sources；
  observations 带 price/priceType/at/source/tradeDay 与量单位
  （股）；日K volumeShares→volume+shares。
- `injectMarketSupplyIntoLiveEntry(mount, market, extra)`：
  producer 组装→深消费判定→只注入真正 supplied 的路由到
  正式入口 `injectRealPayloads`；既有后端路由表逐路由浅合并
  且既有键优先，行情不覆盖后端真值。
- 不造池成员资格：pools/watch/radar/shortline/matches 须调用方
  以真实归档显式供给；新浪日K无成交额，FD025 amount 保持
  缺失，不用 volume×close 估算冒充 reported。
- adapter-mapped 标注，countsAsReal/responseVerified/success
  恒 false，consumed≠转完整。

## 真实历史验证（2026-12-18 收盘公开值）

600000 收 10.41、三指数（上证 3619.74 等）、日K量
3,347,004 股经适配注入正式入口：

- B4 supplied/consumed：FD138、FD024（2/45）
- FD025 如实 missing（amount/amountMethod 缺）
- 池类 FD116/140/141/173/178/196/225/243 无真实归档
  全部不 supplied，不冒充池资格
- 其余 43 条逐条 missingInputs 已登记（后端 diag/lock/config/
  holdings/push-log/pick-review/evidence 等路由无真实回包，
  行情喂不到，归模块6/后端回包）
- 空行情 supplied=[]；既有后端 `/api/state` 不被行情覆盖

## 实测

- 专项 `muse-p2a-producer-feed` 10/10（新增模块5 两条）。
- 关联三文件联跑曾 26/27，失败为并行线同目录改动期间的
  旧行情用例，单跑该用例与本专项复跑均通过；全量待中央
  攒批统一跑。

## 口径

- 本路转完整 **0**，326 还剩 **326**，正式签收 453/1229 新增 0。
- 价值：行情供数→B4 判定→正式入口生产链打通，宿主取得
  真实行情/归档后可直接调用，不再手工拼表；FD138/FD024
  候选证据链补齐，待中央裁决。
- 未验：盘中新鲜度、真实后端回包逐卡、真机、飞书、写闭环。
