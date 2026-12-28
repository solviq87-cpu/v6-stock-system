# 40卡组 C1 公开供数逐卡证据（2026-12-19 23:13）

本地源只 #1149，未推送/未合并/未部署。新增
`V6_BO/public/nova/muse-cards-c1-public-evidence.mjs` +
`V6_BO/test/muse-cards-c1-public-evidence.test.mjs`（3/3，关联 real-cards-d 合跑 8/8）。

## 实跑（2026-12-18 收盘，fetchedAt 2026-12-19T15:13:27Z）
东财 push2ex 三池真取：涨停 50/50、炸板 17/17、跌停 12/12，complete 全 true，errors 空。

## 逐卡（public-partial 6 / missing 3 / 转完整 0）
| 编号 | 状态 | 公开证据 | 差最后一步 |
|---|---|---|---|
| C03 机会池七池 | public-partial | 外部三池 50/17/12 | 后端七池成员资格+分母+分页；marketFrozen 判定真源修复 |
| C04 竞价复盘 | missing | 无（不以开盘价冒充冻结信号） | 后端 auction-log/review/detail 逐股回包 |
| C22 历史回测 | public-partial | distill15 真实60根K隔离回放 | 后端 backtest 启动+result 回包 |
| C31 缓存磁盘 | public-partial | 正式入口共享缓存三面同实例 | 后端 cache/disk 回包+写入回读 |
| C37 决策中心 | public-partial | 公开复盘池计数 | 后端 decision-center+pick-review 首次提示凭据 |
| C39 投资助手 | missing | 无 | 后端 preferences/delivery/history 回包 |
| UI05 流程 | missing | 离线复跑未齐备（produceC6Item） | 正式入口真实回包+真机复跑 |
| MD17 数据源授权 | public-partial | 4源登记，授权全 unverified 如实 | explicit 授权证据/所有者权利确认 |
| MD18 日线连续性 | public-partial | 600000 真实60根 2026-09-18→12-18 audit pass（交易日集取自 bar 日期集，仅证无重复/自洽，独立交易日历未接） | 独立交易日历+全市场逐股分母 |

口径：countsAsReal=false、signoffDelta=0、326 转完整 0、剩余 326，不虚报。
外部阻塞：C04/C39/UI05 需后端/真机；MD17 需授权；其余差后端回包。
