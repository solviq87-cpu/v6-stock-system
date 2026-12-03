# 原权威备份金额审计的同因消费者闭环

基线：#709 `d4512132da6ae45db51235a71a6e511b84c0d6ec`。交叉引用 AUD-ACCOUNT-P1-001/002、G08；不增加缺陷数或第四阶段完成项。仅修改原 `paper-audit.js` 的备份分支 3 行，复用既有只读对账，不递归审计、不新增服务、不修复/删除/回滚备份。

原最小反例：当前文件由原合法账户和原 configure 真实生成 revision 5，`.bak` 为原 b78 合成权益一分差档 revision 4。单独原 audit 审计备份已返回金额保护和 `ok:false`，但审计当前文件却将同一备份标为 `validated-authoritative-snapshot`、连续修订、`ok:true`，失败/警告均空；原 CLI 退出 0、原本地只读审计 HTTP 返回 200。原拒绝测试两项均实际失败。另对已确认旧半分本金备份复现同一遗漏。

原因是备份只通过允许保护档诊断读取的 `readAuthority`，未检查金额证据。修改在接受备份前调用同一 `reconcileAccountSnapshot`；仅 `corporateAmountEvidence/openingAmountEvidence.requiresProtection` 使该备份 invalid，失败原因保留精确代码。金额保护档可读不等于它是一份通过审计的备份。

原 CLI 对两类错误备份退出 1，原本地只读 `paper-service /api/paper/audit` 返回 503，当前账户和备份文件字节不变。缺备份、合法但非连续备份和仅普通费用证据不足的 restricted 备份保留原语义；普通风险/缺证没有被改称坏账，`canTrade:false` 不变。

Node 22.16 原 audit/只读 HTTP 14/14；最低 Node 22.6 加原实验兼容旗、CPU 0,1，原 5 文件（含 CLI、固定变异、幂等）26/26，失败/取消/跳过/TODO 均为 0；`npm run check` 通过。命令、原始日志与哈希见同名 JSON。本批不签收全仓、最终组合、真机、自然交易或生产恢复；当前/备份均为隔离合成档，没有生产读写和真实外发。

回滚仅撤回此代码/测试检查点，不改账户或备份。旧程序会失去备份金额保护检查，不能将回滚视作坏账恢复。最终组合准确 SHA 仍须由总管统一回归。
