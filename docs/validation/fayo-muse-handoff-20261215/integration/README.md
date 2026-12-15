# MUSE 联调材料 · 待后台首发核验

本目录只供核对。#1125 原稿为 `307e20869d2543eb124ac34bd2fd1348731975c0`。未改 UI、设计、入口或正式运行配置。后台业务和恢复证据仍有缺口，未启动 MUSE 正式接续，不能据此发版。最终 dev 与检查状态见上级交付说明。

## 交接边界

1. GPT 先解决首发后台问题，以最终 dev、分期判定、完整的实际接口及缺口和下列误报清单统一签交。已知业务缺口由后台处理。在此之前，卡片的电脑、手机及联合验收三列均保留未验。
2. 签交后，MUSE 仅在原 #1125 上接入并修复 40 卡，不改已定版设计。使用[逐卡验收表](cards.csv)、[接口与字段](../API.md)、[机器清单](../API.json)和[当前页面声明的字段](fields.csv)。C36 仅本机偏好，无服务端路由。路径声明不等于已接入，页内本地演示状态不计联验。
3. 每卡保留准确后台 SHA、#1125 新头、角色、客户端、交易日、业务时点、响应版本、真实结果、异常结果及脱敏回执。电脑核键盘、刷新、分页和缩放。手机真机核窄屏、触控、安全区、键盘和后台恢复。核对两端同一数据截点，证明本端独立刷新。无数据、未就绪、过期、只读、登录失效、错误、超时和真零分别验证。变更类操作核对权限、确认、冲突、服务端确认和重新读取，拒绝或断网不得产生成功提示。
4. 双端和后台统一联合验收后才合并 UI。由 WorkBuddy 按最终联合版本执行原发布及恢复门禁。严禁先发旧页面。凭据、个人记录和设备标识不进入截图、URL、导出或诊断日志。

## 已复现和待核误报

|涉及卡片|证据及风险|验收要求|
|---|---|---|
|C03、C11、C38|[原页适配器隔离复现](contract.json)中 GET /api/quant-picks、GET /api/push-log、POST /api/fast-stock-moves/watch 三个锁页均返回 200，locked 和 needPassword 为真，UI 均报 ok。|同源复用 Nova 会话。认证失效立即取消在途操作并清空私人视图。禁止给失败的写请求显示已保存。|
|C01、C02、C03|原稿 4073–4082 行自定义地址逻辑可能保留演示内容。行情有未发布、计算中、保留快照及缺交易日分支。|禁止用演示记录、刷新时间和旧卡补真实空缺。七池按各自原日、状态、范围及分母核对。|
|C07、C09、C11、C25、C39|静音字段为 muted。日志列表为 log。助理预览 readOnly=true，仅说明视图属性。飞书网关受理与终端收到独立。|不能用局部开关表示停用全部渠道。冲突重新拉取，切勿覆盖其他端设置或自动重发。|
|C13–C16|原稿 3594 行提示“原型只模拟”，live 分支实际会请求撤销。这里只核代码，没有执行撤销。|真实影响明确标示，使用服务器返回的完整唯一目标，二次确认、检查结果和设备列表。不得用真实用户试错。|
|C23、C24、C37、C40|复盘字段 result.rows 和 windows，工作台缺 mode 返回 422。研究任务可能超时。|依 days 或 horizonDays 定位 1、3、5、10、20 交易日。缺档、未到期保留原状态，不能转换为零收益或空历史。|

## 后台接口边界

当前服务没有证明具备四种通用能力。回测或实验的服务端停止、全部通道总开关、自选量比或证据分变化触发器、自选逐项发送前预览均需后台按原范围定责。现有价格提醒、局部偏好、助理预览与取消网页等待不可替代这些操作。不得据接口声明推定已完成，不允许由 MUSE 模拟后补签。发布队列、授权、实发、导入和实验变更在真实环境未执行。

## 角色和参数核对

[初始 134 个角色记录](reads.csv)来自 67 条不同 GET 路径，各用查看与编辑两种隔离身份。前 22 路由沿用 #1124 的原始[记录](contract.json)，后 45 条使用 #1126 修复后[记录](remaining-reads.json)。这两组均使用仓库的合成云端测试服务，禁止外部供数和真实账户操作。生产取证单列在[运维记录](../ops/prod.md)。返回字段仅为当次分支。未测试的角色、写操作、实时数据和生产参数未获签收。

|参数或状态|本轮实测及处理|
|---|---|
|股票观察和信号证据|观察仅给 symbol 返回 400，加 provider=eastmoney 可读。证据仅给 code 返回 422，加 date=YYYY-MM-DD 可读。成功应答不证明已有该股的真实档案。|
|K 线标注|首次 5 秒请求未完成。原生客户端在隔离服务上首次 7.739 秒返回，第二次 8 毫秒，均无资金流。查看角色 canSeePaper=false，编辑角色为 true。见[参数复核](read-parameters.json)。|
|板块与模拟研究账户|板块传唯一 date=YYYY-MM-DD，研究账户提供独立 accountId 后可读。空的研究账户未产生收益。|
|自动研究|5 秒读取未完成，原生 15 秒调用超时。按原 Nova 的 55 秒上限另一次请求在 11.845 秒返回 422。不得据此推定成功，未取得真实供数。见[原消费者配置](consumer-options.json)。|
|业务拒绝|隔离服务无竞价信号、完整市场输入或合格指数，HTTP 200 仍可为业务失败。助理历史无法核验返回 503，保留历史不可用。|
|权限|源码与发布操作、飞书设置等敏感页面未在本组主动读取。编辑身份也不能替代受信设备和敏感验证。未发送测试推送、短信或授权码。|

## 可选适配样例

[bridge.mjs](bridge.mjs) 是独立参考模块，未装入页面。下列示意代码供正式接续后使用，onUnauthorized 由原应用提供，负责清理个人视图并交还登录入口。

```js
import {createClient, assertAuthoritySnapshot} from '/nova/client.js'
import {projectPushLogReadout} from '/nova/push-log-readout.mjs'
import {createBridge} from './bridge.mjs'

export function connect(onUnauthorized) {
  return createBridge({
    ...createClient({onUnauthorized}),
    assertAuthoritySnapshot,
    projectPushLogReadout
  })
}
```

market、pool、risk、review、pushLog、templates、assistant 为读取方法。消费方捕获 ApiError、TimeoutError 和 AbortError。status 可为 ok、snapshot、stale、computing、unavailable 或 empty。sourceAt 缺失保留为空，receivedAt 仅为收件时间。saveAssistant 只在编辑用户明确确认后调用，传入编辑前 revision，成功后按原配置再读。409 重新拉取并提示冲突。参考模块不自动写入、发送或轮询。角色、冲突及回读验证见[隔离回执](bridge.tap)与[新增用例](bridge-increment.tap)。

## 冻结 PR 的原门禁与基线

[原 #1125 verify](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/49543960366/job/152540793250) 的失败发生在页面外部资源检查。原始回执指出 tianshu.html 存在 external page resource，见[日志摘录](../git/pr1125-verify.txt)和[冻结状态](../git/pr1125-frozen.json)。冻结页面第 8–9 行使用 Google Fonts 外部预连接和样式表，第 29–30 行的字体为 Noto Serif SC、Noto Sans SC、IBM Plex Mono 及其回退。样式表属于实际外部资源，与三处锁页误报独立。接续后须在不增加外部依赖或费用的条件下保留定版字形与布局。采用许可允许的本地字形或原有系统回退后，核对中英文、数值、行高、卡片截断、桌面和手机真实渲染，原检查照常保留。

冻结头与最终后台共同祖先为 3618cbcc7d2f9659c49c8a9c2c26ac7fe3d36916。此后 dev 的 public/nova/app.js 和 client.js 已有变化。后续集成应保留最新会话和刷新语义。读取快照的默认间隔为交易中 5 秒、休市 10 秒，与行情生产时点分别显示。禁止以冻结页的历史客户端覆盖 dev。此处只核对源码，未变更 #1125 的任何文件。
