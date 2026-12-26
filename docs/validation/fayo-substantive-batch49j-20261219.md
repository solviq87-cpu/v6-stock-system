# batch49j 并行线J 模拟盘双账净值历史派生 peakEquity（2026-12-19 周六离线）

分支 `feat/muse-frontend-wiring-20261218` / PR #1149，未合并、未部署、不签收。
十线并行防冲突：本批只新增独立模块+测试+凭据 3 文件，
不改 core-chain/pipeline/candidate 等共享文件，集成接线留主工程/后续统一批。

## 本轮业务推进

此前 peakEquity 无证据来源，pipeline drawdown 回撤判定一直缺位
（核心链明示「回撤判定待 peakEquity」）。新增
`muse-paper-equity.mjs`（API sol 骨架）：双侧净值历史
（/api/paper 与 /api/paper/ledger 提取侧 equityHistory/history）
逐日对账一致才派生 peakEquity/peakDate/currentEquity/
drawdownPct/maxDrawdownPct（负值口径同 pipeline drawdown）。
单侧缺日 missing 不补点不插值不沿用前值；同日金额整数分
不一致 conflict 整组停显；串户 conflict；未来日/乱序/重复/
非正/模拟 invalid；并列峰值取首次日期；侧带当前净值须与
历史末点一致，防陈旧末点冒充当前。kind=calculated。

离线验证为构造双账历史夹具（真实回包须正式入口登录后取，
不冒充真实回包验收）：100000→110000→99000→104500，
峰值 110000、当前回撤 -5%、最大回撤 -10% 复算一致。

## 增量红方（API sol，仅攻新增）

3 项：双账户对敲合并峰值、陈旧报价延迟入账、换账户标识断链。
均为账户身份/估值来源边界：本模块只判单 accountId 双侧对账，
不声称跨账户合并峰值；陈旧末点已加当前净值交叉核对堵一类；
估值时点与账户承接关系须主工程服务端证据，登记不循环。
红方首呼空返回 773 tokens 照计。

## 闭环/剩余/缺陷/可复用

- 双账闭环补一块：对账（已有）+ 峰值净值派生（本批），
  drawdown 判定待集成接线后可用；仍缺 order、形态时点、
  rules36 正式口径、账户 verified。
- 1229 分布 full37/partial715/missing477 未变；已知登记
  缺陷 12 项，重大新增 0。
- 直接复用：muse-paper-equity.mjs。修改后复用：集成时在
  core-chain 双账段调用并把 peakEquity 传入 pipeline。
- 外部单独：正式入口真实双账回包逐卡、真机、自然盘中、
  飞书、写闭环、全量回归与签收归主工程。

## 分开统计

- 本批专项 3/3（fail/cancelled 0）。全量专项在十线并行
  改共享文件期间跑出 batch23a 一处断言（empty vs error，
  非本批文件），不冒充全量全绿，待并行收口后统一复跑。
- 实际功能 partial；真实签收 453/1229 新增 0；干净轮次仍 0。
- API sol：骨架 895 + 红方 773（空返回）+ 373 = 2,041 tokens。
