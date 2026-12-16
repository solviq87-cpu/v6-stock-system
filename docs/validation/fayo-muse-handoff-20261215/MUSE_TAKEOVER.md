# MUSE正式接管指令：先完成代码集成与工程验收

交付状态：允许MUSE立即接续PR #1125。此为开发交付，不是生产首发通过或发布授权。用户最新指令覆盖原资料中“必须先完成生产现场验收才交MUSE”的顺序；历史正文、失败、编号和计数保留。

后台源码基线 `d4300fc7eadb4b5065aab0a9ab23c1dadfd876fa`；归集仓库基线 `a94b2cc78f263b177b88fc70558b9e0fda70b5f4`；本说明最终合入dev的提交为交付版，准确最终SHA以本次交接PR实际merge记录和交付消息固定。V6_BO子树 `85224ec0ae5ac3b7144ba872e8caae44dfd116e8` 在本轮仅文档归集中保持不变。

MUSE从交付消息给出的最终dev SHA建立或同步原#1125工作分支，保留原PR，不重建定版设计。原冻结头 `307e20869d2543eb124ac34bd2fd1348731975c0` 和设计原件只作追溯；保留dev已有client.js/app.js的会话、刷新和错误语义，不用旧客户端覆盖新后台。

## 开始工作所需材料

| 材料 | 仓库入口 |
|---|---|
| 完整当前API与机器合同 | [API_CURRENT.md](API_CURRENT.md)、[原机器接口索引API.json](API.json)；原完整路由说明[API.md](API.md) |
| 268条原字段记录 | [integration/fields.csv](integration/fields.csv)，保持原字节 |
| 40卡原验收表 | [integration/cards.csv](integration/cards.csv)，按原C01–C40逐项续填，不预填通过 |
| 角色、参数、UI误报、字体门禁 | [integration/README.md](integration/README.md)及其原回执；接口范围以[SCOPE_CLARIFICATION.md](SCOPE_CLARIFICATION.md)为准 |
| 生产后置事项 | [PRODUCTION_PENDING.md](PRODUCTION_PENDING.md) |
| 原51条未验条件 | [acceptance/stage.csv](acceptance/stage.csv)和范围更正；仍为18条跨期研究、33条纯二期，不改原编号或计数 |
| 后台版本与继承证据 | [CURRENT_DELIVERY.md](CURRENT_DELIVERY.md)、[原合并记录](git/merges.md)、#1129/#1130/#1131实际merge记录 |

## 本轮实际集成及修复

1. 按40卡表接真实后台HTTP路由，复用原会话、角色、权限和客户端；不能只完成静态页面或前端mock。隔离服务可用已标明合成/历史来源的数据做工程验证，记录其来源；不把隔离通过写成生产实测。
2. 修复已复现的三处锁页成功误报：GET /api/quant-picks、GET /api/push-log、POST /api/fast-stock-moves/watch。HTTP200但locked/needPassword为真不是成功。取消失效身份的在途操作、清私人视图，失败写入不显示已保存。
3. 修复自定义apiBase切换残留演示数据、真实设备操作却标“原型只模拟”、错字段/不受支持规则仍提示保存等原清单问题。持仓muted/mute/locked按当前合同；写后核响应、版本冲突和重新读取。
4. 解决#1125原Google Fonts外部资源门禁：使用许可允许的本地字形或原有系统回退，不新增外部依赖/费用，保留已定版视觉并验证字形、行高、卡片截断和双端布局。保留原门禁，不删除检查。
5. 核真实空、无权限、未就绪、过期、计算中、历史快照、错误、超时、冲突和真零。原9个行情缺项及生产故障在隔离工程中验证对应状态处理，不伪造实时行情或把它们交给MUSE修后台。

## 工程验收要求

每卡记录后台准确SHA、#1125准确新头、角色、客户端/视口或设备、数据来源与交易日、响应版本、成功/失败结果及脱敏回执。电脑和手机工程验证逐项完成；真实设备或生产证明未做就继续标未验。原表“电脑/手机/联合验收”不得仅凭viewport截图全部签收。

复用现有隔离夹具（如V6_BO/tests/helpers/v6-studio-fixture及full-server-isolated-smoke），遵守其外发和私有数据隔离规则。用真实本地HTTP后端验证，不连生产，不实发飞书/短信/验证码，不操作真实账户，不装定时器。仅运行此次修改实际影响的原门禁和必要用例，继承已完成的后台审计/专项证据。

40卡完成工程接线不等于生产数据/终端送达/安全恢复已通过。不能以浏览器取消请求冒充后台强停、局部开关冒充全通道开关，或新造未在原范围中的接口。若发现可复现的新后台代码缺陷，用原卡号、请求/响应和隔离复现交GPT原后台责任线修复，不让前端掩盖。

本轮MUSE完成后交联合工程验收；当前不合并UI、不切入口、不部署、不现场签名、不申请生产授权。其后再按用户指令统一处理生产维护和现场验收，最终仍由WorkBuddy正式部署。51条延期条件、历史失败和原后台责任保持，零新增费用。
