# 14 闭环机制：飞书五类 8 编号绑定（2026-12-19）

范围：只 #1149 本地源，未推送、未合并、未部署；不实发，恒
`not_sent`。绑定编号不换任务：R21 / REPORT04 / EV07 / FLOW07 /
FLOW08 / C25 / SYS14 / SYS23。

## 此前断点

建卡、通知链、队列持久化、hub 注册、正式入口挂载已齐，但
`pageUiWired:false`、业务信号→自动入队无调用方、逐号证据无
闭环判定，局部成果未组装成完整业务链。

## 本波组装（补最后缺失环节）

1. **闭环模块** `muse-feishu14-closure.mjs`：
   - `FEISHU14_BINDINGS` 8 编号逐号绑定角色与外部最后一步。
   - `signalToCardInput`：业务信号（radar/策略确认、选股结果、
     市场/持仓风险、每日复盘）→五类卡；缺全链 id/必填、
     证据 code/day/scene 不匹配（EV07）一律 undetermined 列名
     不入队；拒绝信封经判定真源拒绝。
   - `autoEnqueueSignals`：默认自动入队调用方，dedupeKey=
     信号id+卡型（FLOW07/08 全链标识、SYS23 防重）；偏好只做
     例外管理（链内 muted/minSeverity）；未供给不造内存队列。
   - `feishu14Evidence`：逐号 verdict（internal-closed 只差
     外部 / missing 内部缺口列名）+ 队列报警面（SYS14）。
2. **页面 UI 区** `secFeishu`（二级目录「飞书五类」直达）：
   通道/队列计数、逐号内部闭环或缺口、外部最后一步、报警；
   只读刷新按钮；入队/list 经 liveEntry edit 门。
3. **自动入队钩子**：核心链完成时消费 `r.notifySignals` +
   宿主 `__FAYO_BUSINESS_SIGNALS__` 队列，默认自动入队；
   `__FAYO_FEISHU_AUTO_ENQUEUE__` 供宿主信号源调用。
4. hub `FEISHU_NOTIFY_WIRING.pageUiWired:true` +
   `autoEnqueueCaller:true` + `closureIds` 8 编号。

## 验证

- 新增永久回归 `muse-feishu14-closure.test.mjs` 3 项：信号
  自动入队+跨重启 duplicate+8 编号 internal-closed、串股/
  缺必填 undetermined 不入队、页面 UI 区与钩子在位。
- 飞书六文件合跑 21/21；架构+hub 注册 15/15；live-entry/
  formal-entry/ui-restore/batch83 关联复跑（ui-restore 二级
  目录断言同步新增「飞书五类」后 5/5 含闭环专项）。

## 逐号状态（如实）

真正完整（可签收）：**0/8**。内部闭环、只差外部最后一步：
8/8 在有业务信号入队记录时成立（专项实证）；页面无信号时
逐号如实显内部缺口，不冒充。

| 编号 | 内部 | 差最后一步（外部） |
|---|---|---|
| R21 | radar 确认信号自动入队策略卡 | 真实通道发送+回执（待本人服务端配置） |
| REPORT04 | 五类卡指标证据核对、缺段列名 | 后端真实回包喂卡 |
| EV07 | 证据 code/day/scene 匹配才入队 | 真实策略证据回包 |
| FLOW07 | 信号 id 贯穿 dedupeKey/回执 | 真实样本+真实回执同 id 核对 |
| FLOW08 | 队列条目保留信号 id 读回 | 真实发送后跟踪回填 |
| C25 | 未配置恒 not_sent、不重发不换通道 | 本人配置公共/私密通道后路由验证 |
| SYS14 | held/suppressed/corrupt 报警面 | 真实通道失败报警实测 |
| SYS23 | 跨重启 duplicate 防重 | 真实发送后重启防重实测 |

转完整 **0**，326 还剩 **326 项**，签收 453/1229 新增 0，
不虚报。未验：真实发送/回执、盘中业务信号自然触发、真机。

## 续波：页面真实展示逐项核对+信号证据组装（23:05）

核对发现页面断点：队列条目不留存卡标题/证据，`secFeishu`
只能显逐号判定文字、看不到信号证据；且飞书区初始不渲染
（须手动刷新/核心链后才显）。

组装补齐（恒 not_sent、不实发）：
1. `muse-distill14-feishu-notify.mjs` 条目新增 `display`
   白名单留存（标题/严重度/证据 label·value·source·asOf·
   code·day·scene/关键数，标量截断，敏感键仍整单拒绝），
   随哈希链日志落盘、跨重启恢复；恢复校验验 display 形，
   旧条目无 display 仍合法。
2. `muse-feishu14-closure.mjs` 新增 `assembleSignalEvidence`
   并入 `feishu14Evidence.signalEvidence`：逐条信号 id/卡型/
   标题/代码/证据/缺失/未判定段/恒 not_sent，无证据如实
   `evidenceMissing` 不造。
3. `muse-live.html` 飞书区初始即 `renderFeishu()`，逐号
   判定下逐条展示信号证据组装（带证据 x/y、证据来源时点、
   缺失/未判定段列名）；队列为空如实未判定不造演示信号。

验证：飞书六文件合跑 22/22（含新增组装/跨重启留存专项），
live-entry+formal-entry 9/9。逐号状态不变：真正完整 0/8，
内部闭环只差外部 8/8（有信号入队时）；真实发送/回执、
盘中自然触发、真机列外部。转完整 0，326 还剩 326。
