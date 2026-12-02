# 第三组统一交接核对（开发软件→原部署软件）

本清单关联原07–12章，不替换或重编号173项总任务；以下是具体可执行交付物及验证边界。继承根目录 DEPLOYMENT.md 与原发布门禁。禁止自行部署、创建第二主实例、恢复旧卷、发送通知或执行交易。

| 交付/核对项 | 入口或证据 | 当前边界 |
|---|---|---|
| API静态依赖候选 | cd V6_BO && node scripts/fayo-api-inventory.cjs | 仅读取本地已提交源文件；JSON stdout，失败退出非零；动态调用、权限与数据契约仍待逐一核对 |
| 本机传输诊断 | 中枢→运行状态 | 仅管理者、当前会话、最近64条；不含URL参数、凭据、业务载荷、错误原文 |
| 前后端版本标签 | 运行状态及原锁状态/HTML meta | 标签一致不代表源文件、SW缓存或部署完整性 |
| 发布来源与依赖完整性 | 原 src/core/release-provenance.js 的 sourceVersions/inspectReleaseProvenance | 沿用原机制，不以开发态等同正式部署 |
| 语法与依赖门禁 | npm ci（V6_BO、V6_WEB按原要求）、npm run check | 使用原锁文件，不升级依赖或放宽门禁 |
| 原生全量及浏览器 | 原 V6 CI、V6 UI Browser Geometry、V6 PR Commit Coverage | 绑定最终精确SHA，原工作流仍启用 |
| 静态发布容量、资源及凭据 | 原 build-fayo-static.js、build-workbuddy-static.js | 2MiB和1024字节预留不改 |
| 两端部署交接 | 根 DEPLOYMENT.md 原正式Node后台、WorkBuddy静态前端 | 原部署软件只更新原实例，现场签收另行执行 |
| 数据保全 | 原私有卷、配置/身份/授权、账户/订单/研究与通知archive/index | 不新建卷，不覆盖最新状态，不清除unknown |
| 失败与回退 | 先记录最终SHA、原健康/配置版本和备份代次 | 先停新写入，保全数据，再按原部署软件回退代码并核查兼容 |

验收记录必须包含：最终SHA、原始回执链接、验证环境（隔离/正式）、预期和实测、失败/未知、下一步与实际签收者；不得以本清单或接口HTTP200替代验收。

### 原API候选清单的版本间差异

在各自精确已提交检出、使用原 V6_WEB 锁定依赖环境运行 `node V6_BO/scripts/fayo-api-inventory.cjs > /隔离目录/对应SHA.json`，两份完整报告用 `node V6_BO/scripts/fayo-api-inventory.cjs --compare before.json after.json` 对照。对新增/删除/修改候选及方法、未知方法、未关联调用逐项审查；未发现差异也不代表实际数据结构、权限、业务行为或部署兼容。原部署软件签收时保留双方原报告、最终SHA和现场核验记录。中枢运行状态复用原私有systemReadiness及缺口账本；回执无效或缺失显示待核验，不能自动执行建议动作。

### 身份恢复与双端接口回归

原生隔离入口 `cd V6_BO && node --test tests/fayo-realtime-coordination.test.mjs tests/fayo-shared-authority-http.test.js`。新增 sessionRole 是本次请求的权限投影标签，不是业务版本或新增授权机制。旧服务缺字段仍可用；新服务明确角色变化时前端必须退出并清理旧私有状态。升级现场需核验同一合法编辑身份/观察身份、匿名拒绝、切换身份/撤权、网络中断期间手工登录和恢复；不得为验证在生产修改口令、授权、通知、持仓或账本。

### 性能对照与版本交接机器回执

在精确检出、安装原锁定 V6_WEB 构建依赖后：

```sh
node V6_BO/scripts/fayo-coordination-benchmark.cjs
node V6_BO/scripts/fayo-release-handoff.cjs
node V6_BO/scripts/fayo-release-handoff.cjs --compare before.json after.json
```

原CI verify-web 归档 `fayo-coordination-benchmark.json`、`fayo-release-handoff.json` 与原源码/API审计。报告的SHA须绑定最终接收提交；性能为同输入合成控制组对照，并非实际历史生产版本；发布回执仅证明指定源文件、构建来源与静态产物绑定，不代替实际部署、权限、备份恢复、生产配置继承及真机验收。若标签未变而源文件或产物变化，列入发布前人工核对，不自动升级或回退。

### 状态协议与网络恢复

新 `snapshotSchemaVersion:1` 与 `sessionRole` 为原快照的附加契约；旧客户端忽略新增字段，旧服务缺版本字段时沿用旧契约。新端拒绝无效版本/日期/角色投影；失败不刷新原读取时间。网络恢复验收须覆盖断网期间退出/登录、快速离线上线重复事件、单物理连接、旧请求释放后重连，以及恢复权威状态，不以浏览器联网提示证明服务恢复。原生定向入口：`node --test tests/fayo-network-stream-lifecycle.test.mjs tests/fayo-client.test.js tests/fayo-realtime-coordination.test.mjs tests/fayo-shared-authority-http.test.js`（V6_BO内）。

### 配置修订与草稿恢复

后台原保存入口成功后发私有 config 失效；编辑端普通快照附带 configRevisionHint，观察端不提供。提示不是权威配置、不直接改表单或写盘；必须经原配置读取与 CAS。联动验收需覆盖丢事件、修订回退、失败重试、脏表单、焦点离开、取消/保存后补读、会话撤销及旧端缺字段。
