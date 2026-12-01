# 首页并发读档与收盘复盘等待

初始组装版逐卡采样记录了 4 次 HTTP 503。它们都出现在编辑角色的首页 `pulse/overview`，桌面与手机视口各两次。原采样器记录响应路径和状态，未记录响应体。定向复核沿用原隔离服务、编辑身份、原 Nova 界面和真实归档工作器。桌面由 `/`、手机由 `/m` 冷启动，待主标题出现后立即定位首页路由。复核只记录这两条只读 API 的状态、错误和成功字段名。[原逐卡回执](validation/handoff22/inventory.json.gz) · [可复跑的双视口脚本](validation/home-read-browser.cjs)

| 首页报文及业务含义 | 原1440 / 390视口 | 修复后1440 / 390视口 |
|---|---|---|
| GET /api/research/evolution，首页优先信息 | 503 / 503 | 200 / 200（918 / 898 毫秒） |
| GET /api/research/shortline，`X-V6-Research-View=notices`，main 账本站内提醒投影 | 503 / 503 | 200 / 200（880 / 1,315 毫秒） |

第二候选净树 `da9326d346d867d5494fa69299be2b55c13f48ed` 又由独立回归执行同一脚本。编辑身份下两视口各两条首次有效重装读口均返回200，四次错峰顺序请求也返回200。原导航因重装被取消的初次请求照实保留。[第二候选净树浏览器回执](validation/candidate-da9326d/final-home-read.json)

`056336a1c3ef86fe2a937220a14644a1474df7ce` 的同一脚本再次运行，两视口重装后的四条原路由及四个错峰对照均返回 200。该次只读回执独立于人工成交目录同步修复的并发测试。[056336a 本机视口回执](validation/final-home-read.json)

原四个响应体均为 `{"ok":false,"code":"WORKSPACE_BUSY","error":"研究档案任务正在运行，请稍后重试"}`。两个版本各做四次错峰顺序对照，均返回 HTTP 200。首页初次加载与紧接着的同路由重装会使数种私有读工作同时到达；旧会话的请求可以在取消后释放工作器。原容量限额只允许两个不同的读任务排队，超出直接拒绝。两种首页读取之前没有使用原有的忙态读回机制。基线中可复现的失败属于内部调度与调用接线；此处无需外部行情、真实持仓或账号通知网关。[基线双视口响应](validation/home-read-browser-before.json) · [修复后双视口响应](validation/home-read-browser-after.json)

修复只给带首页标志且无查询参数的优先信息 GET，以及已有 notices 标志的短线提醒 GET 接上 `readWorkspaceReceipt`。原方法只在 `WORKSPACE_BUSY` 时按 0、150、350、700、1200 毫秒的既有间隔、最多五次尝试读取同一不可变输入。每次读取前后仍校验设备权限代次与连接。不同查询、导出、短线绩效视图及所有 POST 保留原路径。代码继续执行摘要/通知配置版本复核；没有注册设备、外发消息或调高队列容量。持续失败仍由原 API 返回错误，Nova 客户端对 HTTP 503 抛出原异常，首页优先信息显示原有的工作台重读入口。站内提醒保留原有定时读取和去重。[研究工作器](../../V6_BO/src/server/research-workspace-job.js) · [进化报告入口](../../V6_BO/src/server/evolution-http.js) · [短线读口](../../V6_BO/src/server/shortline-http.js) · [客户端错误合同](../../V6_BO/public/nova/client.js)

原代码下两个新增反例均失败。修复后的七文件组合 45 项全部通过，包含真实原生服务器、发布后重复写入约束、读后撤权、连接断开、非忙态错误与对应客户端/站内提醒行为。有界忙态断言通过受控工作器返回验证，浏览器另行使用实际工作器、原 HTTP 和临时空库。浏览器结果只证明本次本地视口的功能结果。[原反例](validation/home-read-before.tap.gz) · [修后组合](validation/home-read-after.tap.gz)

逐卡原报告中另外两处在途记录均位于桌面的 `pulse/review`，编辑和查看角色各一次。原工具只等待最多 1.8 秒再截取界面。定向用相同空档案重现时，`GET /api/close-review-evidence?list=1` 在 19 毫秒返回 200；指定日期的 `GET /api/close-review-evidence?date=2026-12-01` 在 1.8 秒仍在采集，页面展示“正在读取该交易日的公开复盘”。同一次请求在 14,741 毫秒返回 200，原界面随后退出加载。隔离环境拦下外部请求，该 200 不代表当日完整真实收盘数据。这里观察到的是采样窗口内的待完成状态，未发现请求失联。初始报告未保留每一条在途请求的标识，不能逐字节还原原来的两个等待事件。[请求时间与收盘界面回执](validation/review-pending.json)
