# P02 原持仓洗盘观察接线

状态：源码冻结；纯增量已由 root 集成。仅处理 `scanWashDistributeAlerts()` 的 `wash` 普通观察分支，`distribute` 风险分支保持原正文和发送选项。

## 行为

原 `klineRows()`、`klineFlowOf()`、`washVsDistribute()`、带日期观察审核和 `pushAll → FSQ` 私密队列继续使用。新边界以 `holding-wash-observation` 明确用途，不凭标题分类。保存的助理总开关、`stock` / `portfolio` 分类和监控开关均被消费；未保存配置和已启用 custom 保持原行为。holdings-only 必须仍在原 `heldCodes()` 范围内；其他无法由这条个人持仓正文证明的模式拒绝发送，不用形态分数生成机会等级。

保存配置是否存在，在两次原异步读取之前绑定；随后删除该配置不能回退为 legacy 允许。正文冻结原 30 根 K 线、来源/接收时点、资金流记录和原计算结果。原发送前复核当前原缓存对象、字段、持仓、交易/数据窗口、日期、时钟及保存偏好；拒绝 Promise 并吸收异步 rejection。

原每票/结论日内占位保持，包括初次偏好拒绝。接受或未知回执均保持原 1 条普通消息额度；未知不重试、不公开回退。缓存刷新周期不提升为通知 TTL。原 `PAPER` 持仓投影没有被此偏好接线认证为新的账户正本。

## 实际证据

| 项目 | 结果 | 文件 |
| --- | --- | --- |
| 基线 | ef7 加 root 当时现有运行变更，3579 文件清单；server 起点 `65f0179e748f49b8968f590909dd62fc60c5076a3f852005d51ee1c001c40bb3` | `baseline.json` |
| 修前实际入口 | 17 项，7 过、10 败 | `before.tap` |
| 修后新增用例 | 17/17 | `after-first.tap` |
| 原审核/偏好关联 | 17 新 + 35 原 = 52/52 | `related-final.tap` |
| 语法 | server、新 helper、新测试 3 文件通过 | `validation.json` |
| 独立只读复核 | recover_task_scope 未确认新阻塞，未重跑测试 | `../producer-review/wash-observation-review.json` |
| root 集成 | 沿已修正的 SSE/发送前审核顺序，P02 + P14/P15 共 40/40；语法通过 | root 回报，记于 `validation.json` |

定向命令：

```sh
node --test --test-reporter=tap tests/assistant-wash-producer.test.js
node --test --test-reporter=tap tests/assistant-wash-producer.test.js tests/recommendation-evidence-review.test.js tests/investment-assistant-preferences.test.js
```

最初两份 fixture 初始化/原额度校准日志另存，不计入最终修前/修后结果。最终反例均使用实际原 scan、缓存读取、形态计算和私密队列，只有输入、时钟与网关隔离；没有真实外发。

## 增量与集成

`wash-observation.patch` SHA256：`92073581a830a0bd1077afd72463bb5ad11e7fe88d267bf3874ebef04b827845`。

仅 3 文件：`V6_BO/server.js` 的 wash 两处 hunk、`V6_BO/src/server/assistant-wash-producer.js`、`V6_BO/tests/assistant-wash-producer.test.js`。基线中另 3578 文件原字节保持。补丁不包含 `pushAll`，不覆盖 root 已修正的 SSE 审核顺序；应用前 `git apply --check` 通过，集成后再次检查提示已存在是已应用状态。

本分支未全量、未跑浏览器、未部署、未发送真实消息。原日内集合仍为内存态；未增加持久化或宣称跨重启去重完成。没有创建规则批准、可信来源认证、机会等级、TTL、定时器、账本或账户写入。
