# P28 普通网页复盘通知：冻结补丁与验收范围

## 归档后的当前状态说明

作者清单及下方原记录保留冻结时的状态和SHA；其中“正在全量”“独立审查正在进行”是历史状态。当前独立复核2/2通过，见[独立报告](../web-notices-independent-review.json)；集成后的全量结果为10275项：10271通过、0失败、0取消、4条件跳过，静态和两种后台启动通过。原scratch证据位置到仓内原字节副本的映射见[EVIDENCE_LOCATIONS.json](../EVIDENCE_LOCATIONS.json)。精确远端CI/UI仍按原PR最新回执分别判断。

本补丁只让原 `review` 网页通知消费已保存的助理总开关、研究分类和模式；风险通知仍由原有因子风险路径处理。原私有收件箱继续生成并可读取。本次没有真实外发，没有增加新闻或行情来源、批准、时效或交易权限。

基线为 `ef7cc41482107f4f7ff53a599a39fdba818db49f`，树 `84867535d533f93808808ecd7dc3e389f605dbe4`。工作树是 `/workspace/scratch/0b55d9319a70/review-notice-worktree`。纯增量补丁为 `p28-web-notices.patch`，SHA256：`8db881f5ee92e5f4f042d4ab267877db808105996757a7ae725d8950278d8408`。

## 实际验证

| 范围 | 修前 | 修后 | 原日志 |
| --- | --- | --- | --- |
| 最终同一组 34 项实际接口、调度、持久通知、worker、HTTP 和原前台轮询 | 7 通过、27 失败 | 34 通过、0 失败 | `before-final.tap`、`after-http.tap` |
| 新 34 项及原配置提交、双端 CAS、主副权限、短线设置与通知关联 | — | 102 通过、0 失败/取消/跳过 | `related-final.tap` |

修前 27 项全部是 `ERR_ASSERTION`，没有依赖缺失、启动故障或测试超时。未修改的精确基线在独立 `review-notice-baseline` 工作树运行了相同测试及隔离传输工具。早期 `before.tap` 是 31 项的 spec 格式历史输出，最终比较以上述 34 项 TAP 为准。

真实 worker 验证经过原 `runWorkspaceJob` → `runBookNotices` → `tickWebNotices`，测试专用 preload 截住 HTTPS 请求，控制组记录到工作线程的原 `POST`、`Content-Length: 0` 和零字节正文。真实 HTTP 验证运行原后台、编辑者登录、原工作线程收件投影及 `/api/config` 保存；前台验证执行未修改的 `startNoticePolling` 和前台通知代码。没有将字段检查当成实际消费证明。

## 撤销与旧档兼容

普通通知使用独立共享 `reviewFlag`，保存含 `investmentAssistant` 的配置成功后同步撤销。原 `primaryFlag`、研究权限 epoch、账户档案时点、订阅、通知日锁、重试次数与时间上限均保留。原 250 ms 检查器同时核验普通资格，任意拒绝不能在同次任务中重新开放。

新普通 inbox 和 pending 使用可选 `reviewAuthority: {allowed, configured, revision}`，其中 revision 只取原 `userConfigStore.verify()`。已保存助理的旧 pending 或 inbox 若缺少修订绑定，普通通知保守取消/静音；从未保存助理的 legacy 旧记录保持原行为。其他配置保存也会改变原全局 revision，因此已配置用户的旧普通通知可能被保守取消，这是明确保留的语义。只取消普通类型，不清空 inbox，也不删除混合 pending 内的风险类型。

关闭时生成的 inbox 保留 `allowed: false`；关闭后开启的旧记录仍受原生成修订限制。原 HTTP 回包在 worker 完成后重新读当前配置并核对编辑权限，只调整普通 `review` 的 `muted`。原前台界面无需修改，风险提醒和收件正文照常显示。

## 文件及交接

共 8 个文件，精确 SHA256、测试命令和日志摘要见 `p28-verification.json`：修改原 server、scheduler、store、web-notices、shortline-http；新增窄化 policy、专项测试及测试专用传输隔离工具。未改任何浏览器脚本、页面或 CI 时限。

主线程已报告应用本补丁后联合专项 280/280 通过，正在对独立集成源做全量。该结果和源指纹单独记在 metadata，不能替代本补丁基线，也不能预先宣称全量或远端 UI 成功。独立只读审查正在进行，后续只处理确证问题。
