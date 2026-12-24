# 账本26 direct11 宿主直供清单 + 阈值定版材料 + C26 授权清单（2026-12-19）

> 范围：本地源草稿 PR #1149，未推送、未合并、未部署、零新增费用。
> 机器可读版：`fayo-ledger26-direct11-supply-threshold-c26auth-20261219.json`
> （由 `direct11Shapes()` 生成，防与形状真源漂移）。
> 口径：清单/材料≠已供数、≠阈值已定版、≠C26 已授权。
> 转完整 0，326 还剩 326，签收新增 0。

## 一、宿主直供清单（11条）

供给通道（已接正式入口）：宿主注入
`window.__FAYO_LEDGER26_DIRECT11__ = { EV09:{...}, ... }`
→ `getLedger26Direct11` → `supplyLedger26Direct11(host?)`，
仅 edit 门控 c1 落账，view/未知零落账；路由表键
（`/api/...`）对这 11 条无效，不冒充直供。逐条必填/可选/
分母/落账入口见 JSON `items[]`（真源
`muse-ledger26-direct11-08.mjs` DIRECT11_SHAPES），要点：

| 编号 | 宿主须直供（必填要点） | 落账入口 | 现状 |
|---|---|---|---|
| EV09 | poolId(13\|14), day, modelVersion, learningProfileDay<=day | recordLedger7 | 缺真实学习档案 |
| EV10 | day, inputCodes/keptCodes/invalidatedCodes 全集对账 | recordLedger7 | 缺真实代码集 |
| R14 | runId, startedAt, `lines[]`（at单调/level/text），通知日志不冒充 | recordLedger7 | 缺真实运行日志 |
| R15 | strategyId, params{}, scanning, lastScanAt, scannedCount<=denominator | recordLedger7 | 缺真实扫描状态+阈值定版 |
| R18 | day, `signals[]`（id/code/hit三态，空集须明示零信号日） | recordLedger7 | 缺真实信号账本 |
| REVIEW09 | day, batchId, `rows[]`（code/selected/hit仅selected） | recordReview09 | 缺真实选股复盘批次 |
| REVIEW11 | day, strategyId, `rows[]`（id, win\|returnPct符号一致） | recordReview11 | 缺真实胜率样本+样本门槛 |
| REVIEW13 | day, archiveDay<=day, source, archiveId, `rows[]`（id/code） | recordReview13 | 缺真实历史档案 |
| R20 | `rows[]`（id/strategyId/returnPct/day） | recordR20 | 缺真实策略样本+排行门槛 |
| REVIEW12 | day<planDay, planSource, `rows[]`（code/watch, watch行score必填）, noWatch明示 | recordReview12 | 缺真实明日计划+score门槛 |
| C26 | code, provider, `rows[]`（id/day/close>0） | archiveC26 | 公开样本已ready，真实档案+授权待 |

通用要求：全集导出不静默缩分母；敏感键/模拟标记/信封拒绝
整条不落账；缺字段逐项 missing、形状错 invalid，均不造数。

## 二、阈值定版材料（待主工程/所有者定版，本层不自定）

| 编号 | 待定字段 | 须拍板内容 | 未定版时行为 | 定版后落点 |
|---|---|---|---|---|
| R15 | params.threshold | 数值、单位、比较方向、适用 strategyId 范围 | 仅 warning，未供给不判绿 | 校验直供 params.threshold 与定版值一致，不一致 invalid |
| REVIEW11 | 样本量门槛 | minSamples 数值、分母口径（strategyId\|day） | 形状只登记样本，不产胜率结论 | 样本<门槛标未判定，不报胜率 |
| R20 | 排行/样本量门槛 | 排序键、并列处理、每 strategy 最小样本 | 只登记样本，不产正式排行 | 按定版口径派生排行，样本不足 strategy 标未判定 |
| REVIEW12 | watch score 门槛 | 数值、方向、与 noWatch 的关系 | score 必填但不按门槛筛除 | watch 行 score 与门槛比对，低于门槛不得标 watch |

定版回填方式：主工程在台账/契约中给出定版值后，更新
`LEDGER26_HANDOFF` 对应 threshold 口径与 direct11 warning
为硬校验，并补原反例回归；定版前任何默认值都不得冒充正式阈值。

## 三、C26 授权清单（capture/import）

现状：`archiveC26` 只读档案落账已通（真实新浪日K公开样本
经正式入口落账 ready，ok=false）；写动作
`requestC26Write({mode:'capture'|'import'})` 恒 `blocked`、
`writeExecuted=false`，本层不执行采集/导入。

解除授权须逐项齐备（缺一仍 blocked）：

1. 所有者显式触发：`explicitTrigger=true`（单次、指明范围，
   非页面注入/合成样本/公开样本落账自动推定）。
2. 所有者授权：`authorized=true`，且指明 mode
   （capture 采集 / import 导入）二选一或分别授权。
3. 数据权利：provider 名称与授权/权利来源确认（公开可看
   ≠授权可采集入库，沿行业源裁决口径）。
4. 采集范围：code 集、日期窗、字段集、频率/批量上限，
   零新增费用边界内。
5. 执行通道：外部授权通道执行写动作，本层只接收结果行集
   经 `archiveC26` 落账；落账后 manifest 指纹复核 +
   `readC26` 回读 `impactChecked` 才算闭环。
6. 失败/回滚：provider 不一致、串股、close<=0、未来日
   整批拒绝不落账（既有校验），授权不放宽校验。

## 如实剩余

11条真实直供（C26 除公开样本外）、4项阈值定版、C26
capture/import 授权、登录逐卡、真机/盘中、中央裁决、
全量回归+CI。待中央统一攒批推送 #1149。
