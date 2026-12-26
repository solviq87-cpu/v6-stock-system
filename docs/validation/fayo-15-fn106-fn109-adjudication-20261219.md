# FN106 / FN109 裁决材料（15号，2026-12-19 23:03）

## 结论先行
- 真正完整：**0 号**。FN106、FN109 本地链已闭环到可裁决状态，
  但真实后端回包未到，**不申请转完整**，326 剩余仍 **326 项**，
  待中央 19 裁决口径后才更新台账。
- 差最后一步（外部）：主工程/宿主提供真实回包字段核对——
  FN106 `POST /api/research/cache-ledger`、FN109
  `POST /api/research/disk-ledger` 的 fetched 回包（本人登录、
  edit 权限），与本地账目逐字段对账。

## 台账现状
- 中央台账 `fayo-326-central-ledger-20261219.md`：FN106/FN109
  均登记「隔离层 / integrated/p1b82-isolation /
  classified-isolated-contract / proof:isolated」。
- 规格真源：`muse-semantics-mod0912.mjs`
  - FN106 cacheLedger 内存回测：入参 cacheId/from/to/maxRows
    （maxRows 1–1000000 内存预算）。
  - FN109 diskLedger 磁盘回测：入参 ledgerId/from/to/rows
    （rows 正整数）。
- 隔离执行器 `muse-p1b82-isolation.mjs`：两号权益勾稽
  equity=cash+marketValue（容差 0.01），storage 分别标
  memory-isolated / disk-isolated，不冒充真实后端。

## 本地闭环证据（组装，非贴标）
- `V6_BO/public/nova/muse-distill15-paper-closure.mjs`
  `runPaperClosure15`：真实新浪日K 60 根（2026-09-18→12-18，
  样本 `fayo-distill15-sina-daily60-sample-20261219.json`）
  回放 2 笔成交，FN106 权益勾稽 equity=100015.08
  （cash/holdings/lastClose 逐项登记，逐笔 cashConserved /
  amountConserved / sellableWithinHoldings 全真）；
  FN109 注入 storage 落盘后读回逐字相等且可解析、equity 与
  entries 字段一致。
- 弱 ok 架构门整改（本批）：顶层 ok 在外部未清时恒 false
  （localOk 单列、verdict=local-closed-external-remaining、
  externalRemaining 七号全列）；SYS29 可卖零卖出拒绝改走判定
  真源 payloadRejection；FN106 空 entries 不再空真勾稽；
  FN109 读回加解析+字段一致校验。
- 验证：paper-closure 专项 2 项（含弱判定反例：空 intents
  FN106/FN109/SYS29 均不闭环、拒绝信封整单未判定）+
  architecture-convergence 13 项 + batch83 架构接线，
  合跑 **25/25 pass**。

## 解锁条件（满足即逐号转候选，同一运行器复跑）
1. 宿主以本人登录 edit 会话取 cache-ledger / disk-ledger
   真实回包（fetched 来源标注，不接受 manual/injected 升级）。
2. 回包字段与本地账目对账：equity/cash/marketValue 勾稽
   容差 0.01 内，rows/cacheId/ledgerId 与请求一致，
   时间窗 from/to 不串日、不串账户。
3. FN109 另须后端重启后读回一致（磁盘持久证据），
   FN106 另须内存预算 maxRows 边界回包不超限。
4. 对账通过后由中央 19 裁决转完整并更新 326 台账；
   本号不自报转完整、不计签收。

## 外部单独记录（不阻塞其他编号）
真实双账 `/api/paper`+`/api/paper/ledger`、backtest 启动回包、
盘中落账回读、真机——均属外部条件，未伪造通过。
