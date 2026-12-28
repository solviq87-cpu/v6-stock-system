# 40卡组 18卡待补契约逐卡补契约供数页面证据 + C06差3项（2026-12-19）

本地源 `~/workspace/fayo-frontend-wiring-src`，只 #1149，
未推送、未合并、未部署、不签收，零新增费用。

## 18卡契约（新建 muse-card-contract18.mjs）

C04/C10/C14/C19/C20/C21/C22/C26/C27/C28/C29/C30/C31/C32/
C34/C35/C36/C39 逐卡契约 99 字段，由各卡 criteria/note 原文
派生：路由/字段/类型/权限/供数来源（public 公开真实 /
backend 登录后端真值 / local 本机 / explicit-write 显式写
不自动执行）。路由与 CARD_REGISTRY 注册表逐项核对一致
（专项断言）。契约存在≠供数已到，不冒充主工程定版：
主工程回包形状不同时以真实回包为准修订。

- validator 逐字段 valued/missing/invalid/undecided；
  拒绝信封经判定真源 payloadRejection 整路由 rejected 不计；
  敏感字段（C14 ticket/otpToken）只记名不回显值；
  写路由（改密/回测启动/导入/发布等）永不由本模块触发。
- 公开/本机供数 6/99：C36 theme+syncClaim=false 本机
  localStorage 真读（2/2 契约全见，不声称云同步）；
  C19 publishedAt/knownAt 巨潮公告行（riskLevel 后端判定
  不自产，null 未判定）；C26 up/down 真实扫描广度计数。
  其余 93 字段 backend/explicit-write，逐项列缺失+来源，
  登录回包/显式动作到达即逐字段判定，不伪造。
- 页面证据：muse-live.html 逐卡详情行追加
  formatCard18Evidence（已见 x/y、缺失逐项带来源、异常、
  未判定），本机主题供数合并 payload，真实回包未验明示。

## C06 差3项闭环裁决（closeC06Gaps）

- quoteAt：契约类型即 `null`（后端声明无源报价时点），
  供 null 是契约满足非缺失；真实报价时点以 sourceQuoteAt
  证据呈现，不改契约冒充 valued。**契约内闭合。**
- amount：腾讯/新浪日K均无成交额（2026-12-19 实测新浪
  getKLineData 仅 OHLCV；腾讯 fqkline 行 6 字段无额，
  本日另被 WAF 拦）。仅同日报价额 reported 挂末行，
  历史行 null 如实未判定，不以 close×volume 估算冒充
  reported。差历史成交额后端/授权源（外部）。
- paperHidden：后端配置真值，公开源无，不伪造；
  登录 /api/analyze 回包到达即闭（外部）。
- C06 不自报转完整：离线 22/25 + quoteAt 契约闭合，
  差后端 1 项 + 历史额外部 1 项。

## 口径与验证

- 真正完整 0 卡新增，326 转完整 0、还剩 326，签收
  453/1229 新增 0。18卡由「无契约不可判定」变为
  「契约 99 字段逐项可判定、公开已见 6、后端/显式写
  93 逐项列明」。
- 专项 muse-card-contract18 5/5；关联 real-cards-d 合跑
  10/10；正式入口 live-formal-entry 2/2。
- 架构门禁 12/13：唯一红为并行线新模块
  muse-cards-c1-public-evidence.mjs 未接判定真源，非本批
  文件，未擅改，攒批前须其归属线修复。
- 未验：真实后端回包逐卡、真机、盘中、飞书实发；
  待中央攒批推送 #1149。
