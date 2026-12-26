# batch73 信封重名共享 gate 集成（2026-12-19）

控额度方式：本地实施 + API sol 单次小审查（385 tokens），单次攒批推送
草稿 PR #1149 同一分支。未合并 dev、未部署、不签收。

## 修复（编号/业务）
- 21 编号信封重名豁免表迁叶子模块 `muse-envelope-collision-table.mjs`
  单一真源，`semanticsEntryGate` 开头统一应用
  `stripValidatedCollisions`：编号+顶层精确字段+值域合法才剔除，
  值域外/嵌套同名/变体键/其他编号不豁免，原载荷不修改。
- EV10 invalidatedCount、FN080 failed 计数、FN094 status=failed、
  SYS24 回执枚举等不再被共享 gate 误杀（原反例复跑 partial/判定层
  executed，acceptance 仍 not-formally-accepted）。
- dispatch423 删除局部无条件剔除，改 gate 内值域校验；
  UI08/C22/C30 空 taskId 保持 missing 分类。
- 旧模块 `muse-batch71-envelope-collision.mjs` 兼容 re-export。

## 分开统计
- 专项测试：1134/1134（batch72 1131 + 新增 3，fail/cancelled 0；
  3 处旧测试「待集成被堵」断言更新为已集成状态，未降标准）。
- 1229 分布 full37/partial715/missing477 不变；真实签收 453/1229 新增 0。
- API sol：385 tokens（单次审查）。

## 剩余
hub 接正式入口共享派发、真实回包逐卡、契约词表、RT095、真机、盘中、
飞书实发、写实调、全量回归与正式签收归主工程/外部。
