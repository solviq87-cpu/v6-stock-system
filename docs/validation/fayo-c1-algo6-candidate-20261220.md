# C1算法6号候选包（2026-12-20）

本地源 #1149，未推送/未合并/未部署，零新增费用。剩余以中央
台账为准 **309**，本包转完整 0、签收新增 0，待中央逐号裁决。

## 六号状态（真实实取 2026-12-18 收盘池）
东财 push2ex 三池 HTTP200：涨停50/50、炸板17/17、跌停12/12
complete=true（adapter-mapped，授权未明示，不冒充后端七池）。

|编号|名称|状态|差最后一步|
|---|---|---|---|
|C03|机会池七池|public-partial|后端七池成员资格+分母+分页回包|
|C04|竞价复盘|missing|后端竞价冻结信号逐股回包|
|C22|历史回测|public-partial|后端 backtest 启动+result 回包/任务归属|
|C31|缓存磁盘实验|public-partial+本地回读执行|后端 cache/disk 回包与写入回读|
|C37|决策中心|public-partial|后端 decision-center+pick-review 凭据|
|C39|投资助手|missing|后端 preferences/delivery/history 回包|

## 落地
- `V6_BO/public/nova/muse-c1-algo6-candidate.mjs`：六号候选组装，
  C31 MaterializedCache 真实写入→回读执行，生产者缺真值如实
  missing，空供数反例 C03/C37 不假绿。
- 测试 `muse-c1-algo6-candidate.test.mjs` 3项；与 C1公开证据、
  p1a内部闭环合跑 18/18 pass。

## 口径
countsAsReal=false、signoffDelta=0。候选≠销账；解除须后端
真回包逐号核对后中央裁决，公开池/本地执行不替代后端真值。
