# STR06 · WB122 除息日前收的隔离重放

`c798e631498099f33a2faf57b07aea29a4b24df7` 的满期复盘已使用核验过的归属，限价仍按前一日收盘价计算。继承[独审原建议](https://github.com/solviq87-cpu/v6-stock-system/blob/c1a8e6f30d5e2db1e97f2d66f22c84accaa29c52/docs/validation/fayo-independent-20261226/recheck/business/head-aa52/limit-reference.patch)，[本次补丁](../../../../scripts/fayo-c/limits/limit-reference.patch)只在显式传入事后复核原件时启用。默认路径未接入补丁，未修改共享核心文件。主工程可在仓库根用 `git apply --check scripts/fayo-c/limits/limit-reference.patch` 核对，已应用的副本可用反向补丁撤销。

[execution.json](execution.json) 与[独审 Git 原件](https://github.com/solviq87-cpu/v6-stock-system/blob/c1a8e6f30d5e2db1e97f2d66f22c84accaa29c52/docs/validation/fayo-independent-20261226/recheck/business/raw/3e29ad44/execution.json)字节一致。仅两条可定位反例有逐笔参考价，来源为独审留存的深交所对账摘要。私有提取明细不入库，本次没有重取 23 份工作簿或重核原 654 行。程序必须同时匹配原件摘要和 WB122 原始字节。比较截止早于相应工作簿收件时间时拒绝，未匹配的证券日仍记昨收代理。原收件于 12 月 26 日，不能推定开盘已知、证券身份或真实可成交。

| 证券及模拟方向 | 日期 | 昨收 → 适用前收（元） | 原上下限 → 事后上下限（元） | 原模拟价（元） |
| --- | --- | --- | --- | ---: |
| 002594 卖出 | 2026-07-31 | 96.20 → 95.84 | 105.82 / 86.58 → 105.42 / 86.26 | 93.72 |
| 300750 买入 | 2026-08-10 | 388.07 → 386.67 | 465.68 / 310.46 → 464.00 / 309.34 | 385.61 |

两笔都在修正后区间内。原档候选、原档基准、满期候选、满期基准分别 267、213、261、209 笔模拟成交。对照启用与未启用事后参考价的四组，逐笔、费用及净值全部相同。满期候选仍有 290 次限价查询使用昨收代理，未认证全部交易限制、权益结算、排队、滑点或收益。

在仓库根运行 `bash scripts/fayo-c/limits/verify.sh`。脚本对临时副本应用补丁，执行新增 3 项和原 `fayo-recheck-selection`、`wb129-research-evidence` 专项。保留首次临时原档缺日线复盘模块的[失败](missing-native.tap.gz)及补齐后用 `node --test --test-reporter=tap scripts/fayo-c/limits/control.cjs` 运行的[基线 3 项失败](before.tap.gz)。见[隔离补丁复验](after.tap)的四组价格和异常边界。
