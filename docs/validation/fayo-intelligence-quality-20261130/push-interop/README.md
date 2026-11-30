# 日常研究结论与两份推送专项：只读组合验证交接

本页保留初次组合的历史回执（包含未提交的preferences依赖）。后续已从两份精确提交重建13个依赖文件并以相同断言20/20复验通过，见 [固定依赖复验](../continuation/push-interop/README.md)。生产摘要接线仍未完成。

## 结果

真实模块组合断言 **20/20 通过**，失败、跳过、取消均为 0。

本次加载本专项的日常结论生成/渲染模块、第一推送专项的真实 A/B/C 规则模块，以及第二推送专项的真实研究日报 `beforeSend` 守卫。没有修改两处依赖工程，没有调用生产解析器、生产发送器、原队列写入、网络或接收设备。

正对照仅使用第一推送专项已有 `tests/helpers/push-rule-fixture.js` 的 `fixtureOnly: true` 内存事实与审核回执；自定义 resolver 逐条断言该标记。测试中的 fixture 消息、用户和审核身份不代表生产身份，不进入生产存储。本专项日常结论自身 `delivery.messageId` 始终为 null，`delivery.status` 为 report-only，`canNotify` 与 `canTrade` 均为 false。

**本次检查的开发分支没有接入这份新摘要的通知生产调用。** 这些结果证明所测模块的组合阻断关系，不是上线、真实发送或设备收取验证。

## 可复现脚本与证据

```sh
FAYO_RULES_ROOT=/path/to/authorized/rules-checkout \
FAYO_ASSISTANT_ROOT=/path/to/authorized/assistant-checkout \
node --test --test-reporter=tap \
  docs/validation/fayo-intelligence-quality-20261130/push-interop/verify.cjs \
  > /path/to/review-output/push-interop.tap 2>&1
```

在本仓库根目录运行，先将示例路径替换为已授权的工程及已有的输出目录。`FAYO_RULES_ROOT`、`FAYO_ASSISTANT_ROOT` 必填；未提供时脚本直接报出缺少的变量，不搜索或猜测其他工作区。`FAYO_REPO_ROOT` 可选，未提供时通过脚本所在位置向上定位本仓库，和启动时的当前目录无关。三个变量均指向包含 `V6_BO/` 的工程根目录。合并后可以明确将三个变量设为同一份最终工程，再复跑；此时整个目标工程都会受到只读保护。

脚本自身不写文件，不复制依赖，不调用发送入口。测试日志由调用者重定向保存；完整结果从标准输出的 `FAYO_PUSH_INTEROP_RESULT ` 行提取。确认 Node 测试退出码为 0 后，可这样另存 JSON：

```sh
python3 - /path/to/review-output/push-interop.tap /path/to/review-output/results.json <<'PY'
import json, pathlib, sys
prefix = 'FAYO_PUSH_INTEROP_RESULT '
lines = pathlib.Path(sys.argv[1]).read_text(encoding='utf-8').splitlines()
reports = [json.loads(line.split(prefix, 1)[1]) for line in lines if prefix in line]
assert len(reports) == 1
report = reports[0]
assert report['caseCount'] == 20
assert all(case['status'] == 'passed' for case in report['cases'])
pathlib.Path(sys.argv[2]).write_text(
    json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
PY
```

- `verify.cjs`：完整断言；阻止依赖工作区写入与网络调用。
- `verification.tap`：本轮真实 Node 测试日志。
- `results.json`：20 项实际结果、阻断原因、依赖 HEAD、每个加载文件的 SHA256、与 HEAD 的差异，以及运行期间文件不变核对。
- `missing-dependency-env.tap`：特意清除两个外部依赖变量后的负对照，预期退出码 1，明确报出 `FAYO_RULES_ROOT is required`。这证明脚本不会回退到本机地址；它不是功能回归失败。

上述验证实际使用本仓库的相对默认根目录，两个外部依赖均由环境变量显式提供。结果文件仅记录变量名和仓库内相对文件名；原始错误日志可能保留运行时调用栈路径，这些路径不是默认配置。

## 总管需要处理的依赖版本

| 依赖 | 根目录来源 | 实际 HEAD | 本轮源码状态 |
|---|---|---|---|
| 第一推送专项，A/B/C 规则 | `FAYO_RULES_ROOT` | `8a54454bb86aa60c4bcf77c4a4dca9ca9ceb30fb` | 所加载 10 个文件均与此提交一致；规则集 `2026-11-30.2` |
| 第二推送专项，原研究日报守卫 | `FAYO_ASSISTANT_ROOT` | `3eb96d9a3e055deaf7b224cd3afa825f64fb1aab` | producer 文件与该提交一致；其 preferences 依赖含未提交修改，必须按该专项最终冻结提交合并并重跑 |
| 本专项，日常结论 | `FAYO_REPO_ROOT`，本次使用脚本相对默认值 | 基线 `15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb` | 新 renderer 及本轮相关文件待本专项统一提交，不能把基线 SHA 当成实现提交 |

关键文件本次 SHA256：

| 文件 | SHA256 |
|---|---|
| 规则 `V6_BO/src/core/push-rules/index.js` | `0ffc6827eb226fcdb676c2f0de0391f02ba1ec09d5e6d02d7fd6f5fc08dab7a4` |
| 工程 `V6_BO/src/server/assistant-research-producer.js` | `40ef1687415de626736a222c9109f9b020272dbc9a94e07d922f9f7dce2c2a1e` |
| 工程 `V6_BO/src/core/investment-assistant-preferences.js`，工作区实际加载版 | `ac335314a0e3051db47635bb8c983081ee90a22a8763a280a83c589a6a44ebe7` |
| 工程 `V6_BO/src/core/investment-assistant-preferences.js`，上述 HEAD 原版 | `7bbee1fe2b8dca43be9268230172a276fda2db1adab3fdf603e2617e8cc497be` |
| 本专项 `V6_BO/src/core/research-daily-conclusion.js` | `113baf152166aa0902543d83af3d888634b6206efe0980c2a5f52c8a54437209` |

应以 `results.json` 的完整依赖清单复核后续变化，清单同时记录 `sha256`、`headSha256`、`workingTreeMatchesHead` 和 `unchangedDuringVerification`。两处依赖实际加载的 13 个文件在验证期间均未变化；第二专项 preferences 的 HEAD 字节与已加载字节不同，本次结果不能仅归属 `3eb96d9a…` 一个提交。该清单是已加载依赖的字节审计，不宣称审计了外部工程所有未加载文件。不要覆盖该工作区修改，也不要从本交接反向代替该专项的最终提交。

## 已核验的业务边界

| 检查 | 真实组合结果 |
|---|---|
| 日常结论渲染 | 输出研究正文，保留 report-only、空生产消息 ID 和无发送/交易授权 |
| 三个既有日报 producer purpose | `learning-daily`、`missed-seals-review`、`pushed-close-outcomes` 的 guard 只返回 `beforeSend`；不产生 catalog admission |
| 未登记的新 purpose | 在完整、其余有效的 guard 参数下仍返回 null，不自动借用旧 purpose |
| B 类完整隔离正对照 | 仍为 B / P3；`force=true`、score=100、请求 P0 不升级优先级 |
| 新正文借用旧正文审核 | payload digest 不同，`SOURCE_REVIEW_REQUIRED`，不能发 |
| 缺少独立审核 | `SOURCE_REVIEW_REQUIRED`；producer guard 通过也不填补审核 |
| 缺少触发事实 | `TRIGGER_EVIDENCE_REQUIRED` |
| A04 机会条件 | 正对照需原九项事实齐备；缺一项仍 `OPPORTUNITY_CONDITIONS_INCOMPLETE`，高分与 force 无效 |
| C 类明确禁止 | 全局 `PROHIBITED_RULE_MATCH`，scope C / deny |
| 用户关闭助理或研究类别 | 原 producer 拒绝；规则侧允许的隔离正对照也不能绕过 |
| 仅持仓、仅市场订阅 | 普通研究摘要按原订阅范围被拒绝 |
| 规则类别关闭 | `USER_CATEGORY_DISABLED` |
| 原 source fingerprint 变化 | `original-research-source-changed`；恢复旧 source 也不会复活已失效 guard |
| 排队期间设置撤回或关闭 | `saved-settings-removed` / `assistant-disabled` |
| 读取 source 的回调改变设置 | 第二次 preferences 复核仍拒绝 |
| 跨日 | `original-report-day-changed` |
| 消息到期 | `MESSAGE_EXPIRED`；原截止时点不因 force 或重试延长 |
| 原数据过期、原报告窗口结束 | 分别 `SOURCE_EVENT_EXPIRED`、`SCHEDULE_WINDOW_EXPIRED` |
| 主实例、私密通道丢失 | 原 producer 拒绝；规则侧公共路由也返回 `PRIVATE_CONTENT_PUBLIC_ROUTE` |
| 更正缺少原消息关联 | `ORIGINAL_MESSAGE_LINK_REQUIRED`，不创建替代生产消息 ID |

隔离正对照中使用 B01.01 是为了测试已有 B 类报告门禁，不是给这份新日常研究结论指定生产规则。实际生产映射必须符合当前阶段和原触发事实：例如 B01.04 的原合同是用户开启、当日收盘数据及报告范围已核对的收盘复盘；不能只按标题选择任何 B 规则，也不能把普通研究提升成 A04 机会。

## 建议的最小接入合同

1. **继续从原研究档案读取。** 输入保留 `sourceScreenId`、`sourceRunId`、原数据时点、原信号 ID、策略版本、证据与限制；`renderDailyConclusion` 只负责生成正文。缺数据仍输出未知或无合格机会，不产生审核回执。
2. **由既有 producer 确定用途。** 新摘要若成为既有报告的一部分，应将原报告数据和新研究来源一并纳入 `source` 的指纹，并针对完整正文重新取得原审核。若成为独立报告，需总管在已有 producer/guard 的受控职责内明确用途和对应订阅，不能悄悄冒用已有 purpose。本次没有修改这个白名单。
3. **保留独立 A/B/C 规则判定。** 真实的 `resolveEvidence` 只能读取已存在的权威事实、来源/策略/独立风险审核及原状态；不得将生产器请求、高分、force、`canNotify` 标记或这里的 fixture 记录变成批准。普通研究应保持适用的 B 类用途和原时效/定时窗口。
4. **复用原消息和队列身份。** 生产消息 ID、事件 ID/版本、用户、账户、订阅、私密接收人、前次投递状态均由现有 producer/账本提供；原始信号 ID 仅作关联。不能把 `sourceScreenId` 当作已经发送过的消息编号，也不能把 null 补成“已送达”。
5. **原队列执行最后复核。** 组合保存原 producer `beforeSend` 与原规则最终复核，在已有发送入口重复检查角色、订阅、source fingerprint、时效、规则和私密通道。纯规则结果仍将 D10 最后复核、D11 原传输回执列为 pending-integration；它不是发送函数。
6. **更正使用原台账。** 实质变化必须找到同一事件旧版本及真实原消息 ID、说明原判断/变化/原因，再走原更正/撤销职责。无原消息关系保持未完成，不新建平行更正队列。

## 尚未完成的合并和现场事项

- 三个专项仍未在同一个最终提交中组合；上表含明确的未提交依赖。
- 新研究摘要当前只进入既有研究报告/工作区输出，没有安装到生产通知调用入口。
- 未取得生产来源审核、规则批准、消息 ID、原台账和真实发送回执；本次没有尝试发送。
- 原队列最终复核、持久化重启、真实身份/接收人、飞书网关、设备收取及生产更正送达需要合并后按两份推送专项职责验证。
- 本测试没有更改订阅、发送权限、真实交易权限、生产数据或任一依赖工程文件。
