# 第三组实时联动与原业务消费验收

组合基于 `bf538773d161aa2f5879466e927bc902c9808644`，其中第三组固定为 `76194aeab214137531666104074325916d8f62ef`。本次验证沿用一个会话、一条原 SSE 流和原权威回读。始终由后端决定证券、日期、配置版本和权限。用户补交原任务书后已恢复全部 173 项，包含 96 项核心要求、12 项业务联动、30 项异常、15 项指标和 20 项交付。旧仓能独立定位其中 42 个编号。下表从这些旧编号中抽取 20 个定向核对。原专项完整验收仍为 0/173，项目原文恢复、编号关联和本地工程测试分别记录。[原编号及证据位置](original-items.tsv) · [固定输入、文件清单与运行哈希](validation/coord-runs.json)

## 两个确定性双端挑战

1. **错误确认码与乱序回读。** 真实 Chromium 1440 与 390 像素窗口使用原 Nova、原 Node HTTP 和一次性本地邮箱。先挂住断线恢复发出的旧通道 GET，再提交错误码。两端均收到 `422 FEISHU_CONFIRMATION_FAILED`。放回旧读后，另一个编辑身份按原配置版本成功写入本地偏好，服务器发出原 `config` SSE，页面重新读取权威配置。电脑窗口本次记录 7 个通道 GET，窄屏 5 个。两端仍显示原拒绝，候选私密通道均未启用。相同实验中先推进配置版本再用旧版本提交，实际返回 409 配置冲突，保留此区别。再在 1440 与 390 窗口分别让明确 422 后的下一次回读返回本地注入的 503，二者保留原拒绝提示，候选均未生效。两种结果均不会外发正式消息。[随后读取失败的回执](validation/coord-stack-failed-readback.json) · [组合回执](validation/coord-stack-settings-crossing.json) · [跨版冲突观测](validation/coord-671-stale-revision.log.gz) · [独立脚本](validation/coord-settings-crossing.cjs)
2. **身份变化与历史快照。** 在临时编辑态权威响应的 `myrules`、`signals`、`nextplan`、`yierList`、`lianbanList`、`systemReadiness`、`dashboard.pushes` 中分别放入测试标记。两端原应用均实际收到标记。在同一页面换入测试观察者凭据并点击原“刷新云端数据”，真实服务端返回 `sessionRole=view`，编辑会话因身份变化进入登录门，内存状态和被观察的缓存清空。再用观察者恢复，两端原七处与缓存均无旧标记，管理者收藏控件不出现。每种宽度取得一个编辑及两个观察者状态响应。脚本在隔离加载的模块末尾加只读观察器，业务登录、状态接收和注销仍使用原函数。[组合回执](validation/coord-stack-role-projection.json) · [浏览器脚本](validation/coord-role-restore.cjs)

历史浏览器坏例不能代表最新头。独立运行 #671 的 `00f20eb` 时原生 123/123 及原双端设置流程通过；`76194ae` 的手动回读代次、锁释放及被撤页面保护加入后，原生 143/143 及原双端设置流程通过。组合的完整设置流程在进入本组错误码挑战前还曾因“另一通道未保存的安全输入已清除”未展示而失败，交由通道专项修复。单枝或本组隔离挑战不能代替该整条入口。[早期单枝浏览器](validation/coord-671-before-browser.log.gz) · [后续单枝浏览器](validation/coord-671-browser.log.gz) · [组合入口原失败](validation/coord-combined-settings-original-failure.log.gz)

## 八项自动化能力

|能力|原生产/消费路径|本次可复核的结果|
|---|---|---|
|感知|原配置保存→`sseSendEdit('config')`，原 `holding`、`close-snapshot`、`signal` 等事件→SSE 会话检查→事件解析|真实第二编辑写入触发前台回读。心跳、重复帧、异常标识有专测；事件载荷不能改写行情或设置。|
|同步|原事件门→`refreshQueue`→`/api/state` 与授权 `/api/config`、通道 GET→原工作区|刷新中 20 次失效在控制实验产生一次补读，最后观察版本 21，峰值并发 1。身份切换与乱序读取的真实 Chromium 结果见上。|
|补证|原 `evidence-followup-executor`→归档读取→独立证据组→原决策后台及 `/api/decision-center`|已有证据优先；无授权、未来回执或无归档变更不触发重算。原定时任务使用隔离财务输入采集、落原始档、经过原读取器后，HTTP 消费得到分数 100、缺字段 0。|
|纠错|原研究引用→生命周期/版本复核→原引用规则；原新闻日志→推送派发前再次核验|撤回精确旧引用、同名标题新修订使旧队列不能通过；其他证券、旧版本和不可信对照不能抹除原始依据。|
|诊断|后台归档原回执→`systemReadinessFor`→现有只读 readiness、`readiness-diagnostics.mjs` 与编辑态状态|同一采集流程的原始财报受损后，健康状态为 failed，理由 `FINANCIAL_ARCHIVE_REJECTED`，决策 HTTP 返回空分数。角色、时点、组件与版本不匹配时诊断保留未知。|
|恢复|SSE断开→原完整读取、失败回退→原采集器→重试冷却→主源恢复|恢复重建单连接；本地断线/在线操作触发权威 GET。原主备源专测保留首次提供方记录，失败缓存改时间不能变为新采集；时钟倒退不能跳过冷却。|
|自检|原 `system-readiness` 组件/依赖→业务自检→对内 HTTP 及编辑视图；原发布交接读取器→源文件或构建摘要|过期任务、互相矛盾的风险检查或缺回执不得显示正常；静态源契约、不兼容版本与运行时权威数据分别校验。观察者访问私有 readiness 受限。|
|归档|原研究工作区 append→版本链及原始响应指纹→历史 as-of 回放→证据核验及反馈|未来截点、损坏原始字节、处理中并发修改和伪造摘要被拒绝；正常追加、指定历史时点与旧版本可回放，原反馈保留授权上下文。|

33 个文件的定向组合在隔离工作树运行，锁定依赖齐备后共 335 项全部通过。首次因临时工作树缺少 V6_WEB 锁文件对应的 TypeScript，API 静态清单文件加载失败。接入原锁定版本后复跑了整组。测试用有界本地样本，没有调用实盘账户或正式通知渠道。这些原消费者和断言验证的是表中具体边，尚无一条同时具备自然成熟标签、真实外部送达和两台物理设备的全流程实证。[第一次组合](validation/coord-stack-initial.tap.gz) · [完整组合](validation/coord-stack-focused.tap.gz)

## 原编号与统一任务

|本轮定位的原编号（合计20）|统一项|当前证据及待核条件|
|---|---|---|
|01.1、01.2、01.3、01.4|21|原清单脚本对 579 个文件解析得 177 个候选路由、113 个动态调用点、0 个解析问题。补证到决策、设置到双端等已验证的调用见八条原消费路径。动态分派及其余运行时消费者仍需按真实操作覆盖。|
|02.1、02.2、02.3、02.4、02.5、02.6、02.7、02.8|22|原生产者、角色投影、事件名称/标识、合并队列和真实配置消费者均有证据；02.7 仅在受控事件突发中观测到合并。02.8 仍缺闭市后各业务事件的连续观察。|
|03.1、03.2、03.3、03.4|23|PC 与窄屏使用相同的原授权状态接口。实测身份变化时历史字段清理，实际记录配置版本。全站各业务的更新时间及有效期仍未逐一覆盖。|
|04.1、04.2、04.3、04.4|24|原配置读合并的同输入控制：12 批×20 调用，控制组 240 次读和解析，原合并机制 12 次，为模拟请求减少 95%。04.4 另有下方真实 HTTP 观测。04.3 现有实现通过事件通知后重新读取，逐字段差异传输仍缺验证。|

另在相同的本地 Node 服务配置、浏览器和原 API 上比较真实 HTTP。dev `36f9daa` 与组合 `bf53877` 各运行 4 批，每批 20 个并发配置读取。抓取的 GET 是 80 次与 4 次，响应体合计 112240 与 5612 字节，均减少 95%。每批业务内容完全相同，配置版本始终为 0。两次都使用实际网络栈和可控突发，不能由此推出自然并发频率或线上节流率。[原版本 HTTP](validation/coord-baseline-config-http.json) · [组合 HTTP](validation/coord-stack-config-http.json) · [同输入脚本](validation/coord-config-burst.cjs)

25–30、33 的定向结果分别来自断线恢复及手动离线重连、两编辑配置版本保护、静态清单与权威读、原健康诊断、上表八能力、原来源/交接校验、原财务→决策→风险/推送与归档消费。全部 173 项的原文、边界及逐项状态见统一台账。两台物理设备、连接长稳、历史前后端版本组合和正式部署仍需各自的验收回执。[控制实验输入和资源记录](validation/coord-stack-benchmark.json) · [40 项原要求与边界](tasks.tsv)

## 合并中的视口与恢复

前序两支均曾注册软键盘视口处理。合并保持单例时，第一次把调用留在模块开头，原“视口初始化紧邻首次会话恢复”的契约失败。候选将唯一注册移回首启前，并让恢复专测只提取真实恢复函数体。原视口契约未改，新增精确单例断言。原 4 项中的 1 项失败，候选合并视口/软键盘/会话测试 95/95。物理软键盘、刘海屏和系统级缩放仍需现场确认。[合并前失败](validation/coord-viewport-before.tap.gz) · [修复后专项](validation/coord-viewport-after.tap.gz)

## 与并行分支的注销交叉核对

对照 #679 提交 `cb97861c0cfde20aae760964e583e730a61d4fab` 后，新增了一次注销瞬间的观察。先前的双端检查在注销结束后读取状态，未覆盖原通道读取器同步通知订阅者的瞬间。在 `ff0ffd09840e060f8b6c04ad13a359bc99736c21` 的实际 Chromium 进入登录门之前，订阅回调仍见到编辑身份及非空快照。现采用该分支的顺序修正，先清空身份和状态，再使通道快照失效。测试仅记录是否仍有状态。原设置 SSE 的立即权威回读及重复读取合并沿用现有实现。原状态读取测试还显式声明空通道读取器，校验这种情形不会误报消费者故障。[原始失败](validation/coord-logout-subscriber-before.log.gz) · [双端回放脚本](validation/coord-role-restore.cjs)

## 复跑

从检出的工程根执行；浏览器验收依赖 Linux Chromium 和 Playwright，原 API 清单需要 V6_WEB 锁定的 TypeScript。浏览器脚本读取临时原服务，截图与日志不得携带设备凭据。回退只影响客户端初始化、读取与显示；保留原服务器配置、通知记录、研究归档、设备注册和私有卷。

```bash
bundle=docs/validation/fayo-unified-acceptance-20261202/validation
node "$bundle/coord-role-restore.cjs"
node "$bundle/coord-settings-crossing.cjs"
node "$bundle/coord-settings-crossing.cjs" --failed-read
node "$bundle/coord-config-burst.cjs"
python3 - "$bundle/coord-runs.json" <<'PY'
import json, subprocess, sys
tests = json.load(open(sys.argv[1]))['testFiles']
subprocess.run(['node', '--test', '--test-concurrency=2', '--test-reporter=tap', *tests], check=True)
PY
```
