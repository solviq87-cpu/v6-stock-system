# P12 原新闻 producer 发送前封存与订阅接线

基线：`28abdbbc67ba9909dab8ef5317f8ad2eac3d41f2`。本次负责 `refreshNews` 即时正向新闻消息；不代表每日/周末/假期新闻或全部 producer 已迁移。第一份规则未修改，未产生 source-review、独立审批或批准 TTL，未绕过 H01。

## 实际修复

原消息仅在入队前调用 `newsDecisionAllowsItem`。`privateNewsRelevance().prepare(list)` 没有自选关联时返回 `beforeSend:null`，使等待后的撤回、修订和原期限变化缺少复查。现在由被实际 producer 消费的 `news-producer-send-guard.js` 封存本次最多八条原记录，原正文从封存对象生成；每次入队/出队/限流重试均复用 `newsDecisionAllowsItem`，并与原 `personal.beforeSend`、原来源覆盖状态及当前私密发送资格合取。未复制原新闻判定，也未延长原新闻时效。

已保存的助理订阅通过原 `assistantSubscription` 解析和核验，覆盖 enabled、news 分类、mode、当前原持仓/自选和 industries。未曾保存配置时保留原偏好行为；显式 disabled 阻断。一条等待中的消息一旦见过已保存配置，后续记录消失不能退回 legacy 允许。拒绝在本次 guard 中保持，不因稍后配置恢复而复活。

正文范围封存包括原直接证券、实际显示的板块间接证券，以及原 `extractStockCodes` 识别的正文额外证券；明确行业复用 `explicitNewsSectorMatch`，覆盖原两行业预览之外仍实际写在正文里的行业。混合正文必须整条符合当前订阅，不能只选择其中命中的部分批准。原自选装饰、普通额度、私密队列、跨刷新去重、共享出站调度与未知回执占位保持。

私密复查仍是同步合同；意外返回 Promise（含伪造 ok 字段或 rejected Promise）会同步拒绝并吸收 rejection。没有新后台任务或自动外发。

## 修改文件

| 文件 | 范围 |
| --- | --- |
| `V6_BO/server.js` | 仅本代理拥有的 `refreshNews` 段；完整工作树另有 root/P03 修改 |
| `V6_BO/src/server/news-producer-send-guard.js` | 被 `refreshNews` 直接消费的封存、原 gate 合取和订阅核验 |
| `V6_BO/tests/news-producer-dispatch-recheck.test.js` | 31 项实际 producer/原 journal/原私密队列和异步边界用例 |
| `V6_BO/tests/fayo-f493-private-news-context.test.js` | 原抽取夹具载入实际 `extractStockCodes`，原断言不变 |
| `V6_BO/tests/fayo-evidence-continuation-authority.test.js` | 同上，仅一处真实函数装载 |

## 修前与修后结果

| 记录 | 实际结果 |
| --- | --- |
| `before-original-27-filtered.tap` | 在固定基线 server 上运行最初 27 个有效用例：5 过、22 败 |
| `boundaries-before.tap` | 已保存配置消失及 Promise 回调四边界，在初版 guard 上 0 过、4 败 |
| `after-final.tap` | 31 新增 + 112 原关联 = 143 过、0 败、0 跳过 |
| 语法及 diff 检查 | server、guard、新测试 `node --check` 通过；独占路径 `git diff --check` 通过 |

最终关联命令：

```sh
node --test --test-reporter=tap tests/news-producer-dispatch-recheck.test.js tests/fayo-f493-private-news-context.test.js tests/fayo-evidence-continuation-authority.test.js tests/news-current-projection.test.js tests/news-final-recommendation-gate.test.js tests/investment-assistant-news-recheck.test.js tests/investment-assistant-preferences.test.js tests/investment-assistant-settings.test.js
```

首轮原关联 9 败均因两个旧抽取夹具没有加载新的实际依赖 `extractStockCodes`；只补装载，不删断言。新增多事件用例曾假定 journal 排序，现按明确原 eventId 选择撤回对象并保留“另一原事件仍可用”前置。首次失败日志均保留。`before-original-27.tap` 是过滤正则未排除新增四项的诊断运行；正式原 27 项对照只用带 `filtered` 的日志。

测试实际运行原 server 函数、私有临时 append-only journal、原私密队列和原订阅解析。数据为明确隔离合成数据，供应源、时间和网关是受控测试替身；没有真实飞书、用户资料或设备接收回执。配置/持仓变化用例操纵隔离的原状态投影，未声称本组执行了 HTTP 配置写入。Promise 用例用严格 rejection 模式的独立进程验证，没有放宽测试进程的拒绝策略。

## 后续边界

此修复完成 P12 原即时新闻 producer 的生产事实封存与当前订阅限制；它是原路径增加的限制，没有把该 producer 登记为已通过第一份目录审核。正式目录桥的精确 source-review、批准 TTL、稳定所有者和 H01 活动预留合同尚未接通，不能由本 guard 补成批准。未跑全量、未提交、未合并、未部署，root 将在全组源码冻结后执行统一门禁。原新闻 journal、goodPushed 与私有配置格式均未更改。

精确独占文件和 `refreshNews` 段指纹见 `validation.json`。
