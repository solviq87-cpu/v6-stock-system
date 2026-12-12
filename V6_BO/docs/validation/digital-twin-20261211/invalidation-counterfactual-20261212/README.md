# 原39.a：显式失效观察的隔离反事实工具（尚未执行）

本目录仅接续原80项中的 **39.a 研究信号失效退出**，唯一认领见[#168](https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7655003740)。基线为 `b2e70b6cf60238a38cba906934ea1597dc237860`，不新增专项、账户、撮合器、正式接口或前端。当前只有工具实现、O_EXCL计划草稿及静态语法/身份检查，**实验组尚未执行，没有退出统计、收益结论或条件签认**。

原 `participation-plan-replay.js` 已具备 pendingExit、费用、T+1、涨跌停、停牌、流动性及后续开盘重试。它没有外部“信号已明确失效”观察入口。本工具不改原磁盘代码，只在独立子进程加载原源码时，于 `if(entry&&pendingExit){` 的唯一静态位置前增加一段研究代码；后续卖出路径完全沿用原实现。两个源码快照及SHA在 `plan-draft.json`，任何 anchor 数量变化会拒绝准备。候选明确标为 `dtl39-explicit-invalidation-counterfactual/non-adopted-v1`，原输出内部旧schema保持原样，wrapper另外标明原模块版本、派生研究版本和原/实际加载双SHA，不能把派生结果冒充正式原版本。

## 观察时点与成交边界

观察必须明确标记人工来源，匹配冻结计划的股票、planId、termsHash、signalId/signalVersion、strategyId/strategyVersion。只接受 `status=invalidated`；unknown、一般fail及不匹配身份不转为失效，也不宣称策略判断失败。时点要求 `plan.createdAt <= invalidAt <= knownAt <= asOf`，并且 **knownAt严格早于本开盘**；同一开盘刚知道的信息不假定能以该开盘价瞬时卖出。

合法晚到观察仍可在后续首次可知开盘生效。分别保留 `invalidAt`（失效指向时间）、`knownAt`（首次可知）、`triggerDecisionAt`（实际虚拟开盘决策），不把退出倒填到早期K线。字段不合法的拒绝记录是带 `offlineInputAudit=true` 的整个输入审计，使用 `auditAsOf`，不是宣称旧时刻已收到未来资料的历史信号。

研究扩展只在已存在模拟持仓且没有 pendingExit 时设置新的研究退出；不建立持仓，不取消已有风险/目标退出。原后续止损优先级仍保留。触发不是成交：同日T+1、跌停、停牌、低成交量继续由原门禁阻断，后续有效开盘才按原费用和滑点模拟成交。原 completed-bar-volume 流动性是假设性、事后完整K线量，不认证开盘真实可成交量。

不扩展成完整信号状态机，也不认证入场前失效、重新有效、冲突观察或全状态转换。原C正式失效API/生产caller接入缺口仍由原owner接续；即使本研究以后成功，也不等于正式接口修复。

## 冻结的最小控制组

计划共一个组、16个有限控制。完整预期已在计划中事先写明：

1. 空观察原/派生完整payload一致；身份仅由外层wrapper区分。
2. 同日明确失效触发但T+1阻断，下一开盘再卖，并保留原费用。
3. 跌停、停牌、低量连续阻断，后续开盘再退出。
4. knownAt恰等于开盘时保守等待。
5. 合法晚知只在后续首次可知开盘处理，绝不回填。
6. unknown及一般fail均不当明确失效。
7. 异股、异计划、异信号、异版本分别拒绝。
8. 晚于asOf的未来knownAt、invalidAt晚于knownAt分别拒绝。
9. 已有风险退出不被新观察降级；原simulated负面bar标记不清除，原/派生均应拒绝。
10. 原涨停入场受阻时观察不能凭空造持仓/退出。

人工输入沿用原 `tests/helpers/participation-plan-fixture.js` 的策略版本、参数、费用、counterEvidence及风险文字，不删除原负面字段。原fixture中的供应商标签、quote.canTrade等是既有人工测试字段，外层明确人工、provider未认证、生产/实盘/通知均false，不能把标签解释为合法供应商原始历史包。额外负面bar控制保留 `simulated:true`，明确验证不能为通过门禁清掉该标记。合成开市日答案只用于有限门禁方法研究，不冒充真实交易日历/分钟路径或历史实战。

## 静态复核与尚未执行的入口

```sh
node --check V6_BO/docs/validation/digital-twin-20261211/invalidation-counterfactual-20261212/study.cjs
python3 V6_BO/docs/validation/digital-twin-20261211/invalidation-counterfactual-20261212/study.py --static-check
```

以上只解析语法或检查静态源码/计划hash，不调用策略或回放。`--prepare` 只生成计划和源码快照，O_EXCL禁止覆盖；当前已完成，不能重复prepare覆盖原草稿。`original-source.js.txt`/`candidate-source.js.txt` 为源码静态审阅文本，不是运行结果。

后续必须由root和lab先完成静态复核，形成另一个绑定计划、child、launcher、candidate摘要的review receipt，才可显式调用 `--run <新run-id> --review-approval <receipt>`。该技术门禁仅用于防止本阶段误执行，不是生产权限或用户二次授权。现在没有review receipt，也没有运行实验。之后如获执行指令，每组最多30秒、CPU5秒、Node22 old-space256MiB、core0、单个可用CPU；原kernel wrapper在exec前实际做ENETUNREACH负控。仅使用新0700私有目录、全新环境白名单、无供应商/飞书/账户/交易/外部模型/训练/新增费用。

原始每个输入、原/派生结果、完整stdout/stderr及失败将O_EXCL保存。首个非预期错误或断言差异停止后续依赖控制，不重试、改阈值或改expected求通过。退出后记录精确child wait4资源；它包括包装器与Node全程，不是整个主机或单算法峰值。源码绑定范围为公开字面relative-require闭包及kernel wrapper，运行时另记实际require.cache文件前后SHA，不能冒全仓/所有动态分支/全过程防篡改认证。`--check <run-id>` 只读已有原件与摘要，不重跑业务。

本目录未改原core、正式策略、权限、受检#1056、登记树、f55运行源或任何原表/根交接文件。回退仅移除本目录独立工具；不迁移、删除或改写原账户/历史。
