# 交给WorkBuddy的完整执行文本

仅在用户明确授权此固定发布包后执行。当前资料交付不代表已授权或已经安装。

任务为FAYO 1.6.8管理引擎兼容修复。沿原F07授权平台管理维护流程执行，只有deploy-gateway/self-upgrade.js一个生产载荷。原SHA为458163ce34e87fc763e1653fbc5a693bd28583dba989b94399385c177e60c125，目标为e4f42cf7ef7f57531f824fd20100aafe6891e0869e4b6a25bd1f2456fdf9ad7d。由22288字节变为22297字节，只补1.6.8兼容项。

一、准备

继承原独立维护身份、原备份/审计/密钥上下文与已完成版本核查，不再采集writer-inventory，不重复全仓审计。取得GPT提供的固定提交、ZIP及ZIP SHA256，先核验ZIP原始字节，再解压到生产根外0700新目录。不得解压覆盖/workspace/v6-fayo。不要执行reference目录内的Guardian，它仅为隔离测试原件。

确认用户已授权本包，release.json SHA必须为
5a102637c8189851ef147f36411f4676842d933517af3fe9295bbc7056d1069d

二、执行

在解压后的包根目录运行以下完整命令。该参数只绑定授权摘要，不能把自行填写参数当作用户已经授权。

```bash
bash workbuddy-run.sh 5a102637c8189851ef147f36411f4676842d933517af3fe9295bbc7056d1069d
```

脚本核验SHA256SUMS，使用原Node22.13.1及原现场私钥/公钥、审计模块，先prepare完成程序专属备份、隔离恢复及签名，再apply/verify。备份、授权签名、消费标记、恢复日志位于/workspace/fayo-gateway-baseline-evidence，均在生产根之外。脱敏运行回执位于/workspace/fayo-baseline-run.*，路径由实际运行输出确定。

执行器只原子更换唯一引擎文件，不改真实1.6.8登记，不改白名单，不替换MCP或Guardian程序，不改启动参数，不调用freeze/restart/recover/kill，不新增HTTP端点。它使用的签名用途为管理基线修复授权，不能伪装成原自升级通道接受了引擎自身。

任一门禁失败即停止，不改版本文件、不放宽检查、不重新采集旧清单、不自行改补丁。原件不匹配时回传脱敏错误及实际SHA，不能强行安装。

三、回滚与中断

同一授权包括必要的本次单文件撤回。只有实际需要时才使用prepare返回的真实ID，以下占位符必须替换为该ID。

```bash
node maintenance.cjs rollback ACTUAL_CAPSULE_ID 5a102637c8189851ef147f36411f4676842d933517af3fe9295bbc7056d1069d
```

执行器意外中断且锁残留时，使用同一已签名ID进行恢复。recover会核对原执行者已退出，绝不为处理锁而停止进程。

```bash
node maintenance.cjs recover ACTUAL_CAPSULE_ID 5a102637c8189851ef147f36411f4676842d933517af3fe9295bbc7056d1069d
```

若拒绝恢复，保留原回执及锁，不手动删锁或覆盖程序。后续真实网关升级改变版本状态后，本次旧回滚应拒绝，不覆盖新登记或新增事实。

四、现场验收与脱敏回执

回传prepared.json、applied.json、verified.json原始字节及各自SHA256；回传签名验过、原引擎备份摘要、程序隔离恢复结果、实际安装源摘要、登记快照前后摘要、原审计是否有效，以及是否回滚/恢复及真实结果。只含时间、状态、枚举、计数和摘要，不含token、口令、私钥、Webhook、账户正文或股票私档。

program_installed表示本次单文件已安装。supports168来自独立新Node上下文的真实新引擎；onlineMcpCacheVerified=false必须保留，不能写成业务MCP已经重载。业务/Guardian没有被本包请求重启，外部平台事件未知就保留未知，不能仅凭脚本限制预填全局“无重启”证明。

原Guardian验签合同与新准备器兼容已在原版真实进程隔离测过。后续有确切、另获授权的网关包时，原独立维护端可从修复后的原引擎fresh create开始，沿原begin/chunk/preview签名，再交原Guardian commit/rollback。本包不要创建无实际变化的1.6.9任务冒充升级。

五、范围

本包不解决或代签MARKET_ARCHIVE_MEMORY_PRESSURE、九字段及BACKUP_SOURCE_CHANGED。现场基线修复通过后由GPT继续原两阻塞；原三文件诊断仍必须先满足真实停写、当次一致性业务备份及全根隔离恢复，程序专属备份不替代这些门禁。

保留#1125及定版设计，不切UI、不正式发布。51条延期条件保留，零新增费用。GPT核验真实回执前不签后台首发完成、不交MUSE承担未完成后台任务。
