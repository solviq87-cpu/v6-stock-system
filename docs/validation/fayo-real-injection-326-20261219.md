# 真实数据注入正式入口逐项验证 326（2026-12-19）

## 方法（不停合成候选）

- 真实取数：新浪免费报价（浦发银行 600000 现价 10.41、平安银行
  000001 现价 11.70、宁德时代 300750 现价 205.30；上证指数
  3619.74、深证成指 10722.548、创业板指 2338.389，均为
  2026-12-18 收盘，周六取数）+ 新浪日K/5分钟K（600000，
  末根 2026-12-18 收 10.41、量 49,476,486 股）。
- 正式入口路径：`createLiveEntryMount`（muse-live.html 同单链）
  → `injectRealPayloads`（5 路由，tradeDay=2026-12-18，来源标注
  sina-free adapter-mapped，不冒充后端回包）→ `dispatchLive`
  逐项跑 326 编号（台账 fayo-326-central-ledger 解析，唯一 326）。
- 适配映射按契约补齐真实字段：key/name/priceType=close/at/
  tradeDay/volumeUnit=shares/amountUnit=CNY。首轮缺这些字段时
  FD138/182/200/229 invalid、FD024 missing，修正映射后 consumed，
  证明此前是供数形状问题不是判定问题。

## 结果（如实，转完整 0）

- `ok:true` **0/326**；consumed **9**：FD138、FD140、FD178、
  FD182、FD196、FD200、FD225、FD229、FD024（均为 B4 字段消费）。
- 其余：missing 121、rejected 49、incomplete-denominator 30、
  classified 69、classified-isolated-contract 48。
- consumed ≠ 转完整：池 items 为真实报价映射，池成员资格未经
  后端候选真源核验；success/responseVerified 恒 false，
  acceptance 恒 not-formally-accepted，签收新增 0。
- FD025 仍 missing：新浪 K 线无成交额，amountMethod 无真源，
  不估算冒充（东财/腾讯日K带额待盘中或归档补）。

## 逐组阻断（真实行情喂不到的部分）

| 组 | n | 结果 | 还缺的真实供数 |
|---|---:|---|---|
| A18+B3 P3-BC | 21 | missing/rejected | 证据原件/权威分母，非行情 |
| B1 对账9 | 9 | incomplete-denominator | 真实全集行+分母指纹 |
| B2+C4 权限58 | 58 | missing/rejected | 服务端 session/权限真值（view 会话） |
| B4 字段45 | 45 | consumed 9 / missing 36 | 其余 36 路由真实后端回包（lock/config/holdings 等） |
| B5+C5 写链69 | 69 | classified | 真实后端写+回读（隔离不计真实） |
| C1 P1-A17 | 17 | missing | 账本供数输入 |
| C2 研究/后台82 | 82 | incomplete/classified/rejected | 研究样本全集/后端执行供数 |
| C3 内键7 | 7 | missing | 内键真值 |
| C6 STATE8 | 8 | missing/rejected | 生产注入 |

## 发现的真实缺陷（待修，未在本批改生产代码）

1. `parseSinaQuote` 丢弃名称字段（p[0]），FD138/roster 需 name
   时只能外部补；指数行被个股均价一致性检查判 invalid
   （指数 volume 单位与个股不同），三指数 status=invalid
   但数值真实。
2. 326 逐项派发约 14–87 秒（P2-A52 聚合重复计算），正式入口
   逐项全量验证需批量入口或缓存，否则真机不可用。

## 结论

真实行情注入正式入口已真达判定层，9 项字段真实 consumed；
326 转完整仍 **0**，剩余阻断不在行情，而在后端回包/证据/
权限真值/写回读/账本供数。下一批应以真实后端回包（登录
会话 20 条喂数路由）注入，而非继续扩行情源。
