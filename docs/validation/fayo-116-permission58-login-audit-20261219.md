# 116攻坚：权限58号登录态/测试环境/权限配置排查（2026-12-19，#1149本地源，未推送/未合并/未部署）

范围：326内权限58号（B2-P2B51契约51+C4-P2B7预认证7）+FN072/FN048登录回包。
口径：不虚假验收；隔离测试会话≠真实登录；真正完整0，326剩余326。

## 一、现有登录态（实查代码）

- 正式页 `muse-live.html`：同源 `fetch(credentials:'same-origin')` 或宿主
  `clientApi`；角色只认 `GET /api/state` 回包 `sessionRole`（edit/view），
  未知角色只探 `/api/state`，401清全部状态。本页无登录表单、无自报角色。
- `authenticated` 无服务端字段：现以 `sessionRole==='edit'` 推断 true，
  view恒null。后果：view+authenticated的3条partial在正式页不可达，
  58号view会话整表missing。这是内部契约缺口：`/api/state` 应下发
  服务端核定的 `authenticated` 布尔（及accountId供R10），前端只透传不推断。
- 本地源无生产后端、无监听端口、无`.env`/测试账号配置（根目录与V6_BO
  均无package.json/.env）；`V6_BO/server/`全部为候选模块，只被测试导入，
  未挂任何HTTP框架。现有登录态只能来自主工程正式入口宿主。

## 二、内部缺口（非外部阻塞，须先修）

1. **FN072/FN048路由未登记权限白名单**：`permissionFor`实测
   `GET /api/lock/pending-status`、`GET /api/devices` 对edit/view均
   `unknown-route`拒绝。即使本人登录edit，正式页`apiGet`也发不出请求。
   且正式页从未调用这两条路由（只等宿主注入fetched路由表）。
   修复：主工程裁定角色（建议与`/api/lock/devices`同为edit-only，
   待批准/在线设备属敏感信息）后登记`READ_ONLY_SET`+`EDIT_ONLY_SET`，
   正式页edit会话新鲜取数喂`deriveP1aLiveSupply`，view/未知不发请求。
2. `/api/state`缺`authenticated`（及accountId）服务端字段，见上。
3. 服务端承接面未挂载：`createP2bServerEntry`（51 authorize/step-up+
   预认证7签会话）、`createModule11ReadHandlers`（lock/status|phone|
   devices、config只读19项）均只有隔离测试，无宿主注册、无真实
   loadSecurity/loadConfig/accountResolver注入。
4. 白名单未定版：`whitelistTemplate()`为全拒绝骨架，51条roles真值
   待主工程逐条定版注入；未注入恒501。RT095不放开（既定）。

## 三、合法测试会话能力（能做什么/不能证明什么）

- 能：`createServerAuth({secret:随机>=32字节, sessionStore:内存})`
  隔离签发edit/view会话（token只含sub/sid/iat/exp，角色服务端真源），
  配合注入handler跑通58号authorize/step-up/预认证承接与反例。
  本批实跑：05权限闭环+server-auth+server-p2b-entry **37/37 pass**。
- 不能：隔离会话`countsAsReal=false`，不证明生产登录、真实身份、
  真实回包、权限生效；不得据此销账任何一号。无合法途径在本地
  伪造生产登录态，也不得索取/使用本人密码、验证码、Cookie、Token。

## 四、58号分组与解除条件

| 组 | 号数 | 已备 | 差最后一步 |
|---|---:|---|---|
| route | 29 | 入口组装+edit partial+view拒绝证据 | 真实edit/view会话逐路由回包+服务端身份回执 |
| special/action/custom | 16 | 形状与fail-closed | 服务端签发step-up票/confirm+真实业务字段 |
| evidence | 6 | 判定形状 | 真实双会话/双设备/四域实操证据 |
| preauth | 7 | 窄入口承接（限速/一次性票） | 真实预认证handler（口令/验证码真源）+roles定版 |
| FN072/FN048（116侧） | 2 | 提取器+fetched契约核验 | 先修白名单登记+页面取数（内部），再登录回包 |

## 五、外部人工授权清单（须本人/主工程，逐项）

本人（不交密码/验证码/Cookie，只在正式入口操作）：
1. 在正式入口以edit身份登录，确认身份 pill 显示编辑，触发取数后
   由宿主以fetched路由表供给`/api/lock/pending-status`、`/api/devices`
   及51条route组回包（脱敏后），供中央逐号裁决。
2. 以view身份登录复跑同一组，验证edit-only拒绝、view可读3条partial。
3. 双设备/双会话实操（SYS25/SYS26/SYS27）：第二设备登录、吊销/降级
   后下一请求生效的真实证据。
4. 预认证7与step-up：本人完成口令/验证码/确认操作（OTP只在正式
   通道输入，不经聊天），验证票据单次消费与过期拒绝。

主工程（集成方）：
1. 裁定并登记pending-status/devices角色白名单；`/api/state`下发
   `authenticated`+accountId。
2. 定版51条whitelist roles+version注入；RT095单独裁决不混入。
3. 挂载p2bEntry/module11处理器，注入真实handlers、loadSecurity/
   loadConfig、accountResolver、stepUpProofVerifier、preauth handlers。
4. 注入密钥（FAYO_SESSION_SECRET/RECORD/STEPUP/PREAUTH，>=32字节，
   只存服务端私有配置）与持久化session/step-up/preauth store
   （原子compareAndSet），框架层限流/TLS/CSRF按部署形态定。
5. 碰撞路由9组宿主id注册语义定版（禁止客户端自报id派发）。

解除后验收：同一正式入口fetched实跑58+2号，逐号核对回包/拒绝/
证据，符合原始标准即销账；隔离结果只作预验不计入。
