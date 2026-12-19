# 下一批后端样本材料11号（2026-12-20，剩余309，只#1149本地）

未推送/未合并/未部署、不介入#1148、零新增费用、工作台不写仓库。
后端样本根39号（309资产图 byRoot）：Q5已覆盖28号，本批为余下
11号，与Q5互斥、合计恰39。构成=B4后端真值组除FD105（持仓
登录回包另计）：FD006/149/150/092/096/126/013/157/158/262/263。
与已销账17号交集0。**销账0，剩余309不变，签收453/1229新增0。**

## 逐号索取口径（规格真源 muse-b4-market12-candidate）

| 号 | 路由 | 必含路径 | 真值 |
|---|---|---|---|
| FD006 | /api/diag | financial | 后端诊断 |
| FD149 | /api/state | closeSession | 收盘会话 |
| FD150 | /api/state | closeSession.cards | 会话卡 |
| FD092 | /api/research/evidence-workbench | result.templates[] | 研究模板归档 |
| FD096 | /api/research/deep/capital-policy | result | 政策结果 |
| FD126 | /api/opportunity-radar/receiver | result.receiver.focus | 关注配置 |
| FD013 | /api/push-log | log[] | 投递归档（空log不候选） |
| FD157 | /api/decision-center/pick-review | result.rows[].price | 复盘冻结价 |
| FD158 | /api/decision-center/pick-review | result.rows[].windows[] | 复盘窗口 |
| FD262 | /api/config | cfgSet | 后端配置 |
| FD263 | /api/config | cfgRange | 配置范围 |

每份样本须带 capturedAt/tradeDay；数组段须非空且逐行含子键。

## 落地与实跑

- `V6_BO/public/nova/muse-backend-next11-sample-pack.mjs`：
  `validateBackendNext11Pack(pack)` 核对器，判定真源拒绝信封/
  模拟标记整号 invalid，路径缺失/空数组/缺元数据 missing，
  齐备只 candidate。
- 明细 JSON：`fayo-backend-next11-sample-pack-20261220.json`
  （规格表+空包实跑：11/11 missing、候选0）。
- 专项合跑 8/8 pass（本批2+Q5 4+B4 2）：空包不假绿、
  齐备只candidate、模拟/空windows/空log/缺元数据全拦、
  与Q5互斥合39、FD105不在本批。

## 差最后一步/外部

11号全差后端真回包样本到账→整行子键核对→中央逐号裁决；
FD013另须投递归档行、FD157/158另须复盘归档行。公开行情
不冒充后端字段（B4裁决同口径）。样本一份到账同批逐号核，
不整包扣减、不重复开发判定器。未验：后端真回包、正式入口
集成、盘中、真机、飞书实发。

> 历史标注（2026-12-20 扫改）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307），不得以本文 308/309 作现行分母。
