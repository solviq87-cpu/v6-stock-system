# WorkBuddy 原独立维护端执行文本（R2）

当前只执行下述“授权前准备”。生产安装命令仅作为后续可审查方案，未经针对R2固定包的最终授权禁止执行。继承已有MCP版本核查、writer-inventory及原13项有效验证；不再重复采集。

## 一、原独立主体核包，授权前准备

GPT将提供准确提交、ZIP和release.json的外部可信摘要，见同一固定提交的 `bundle/ARTIFACT.json`。禁止使用撤回的R1包。使用原可信下载/摘要工具取得该提交包，先对原始ZIP字节核验，后解压到生产根外新0700目录；不可先执行包内程序再信任它自己打印的摘要。

固定R2 ZIP：`fayo-gateway-168-r2.zip`。
固定ZIP SHA256：以同一固定提交中ZIP外的 `bundle/ARTIFACT.json.sha256` 为准；必须由原可信工具在执行包内脚本前核验。
固定release.json SHA256：`d5b560c82593dceee232c148992421fbd882daa7476a8949d6ac1dd82c677339`。
准确40位提交由GPT最终链接提供，不能把dev SHA或生产APP_VER混填为本包身份。
原生产公钥Ed25519 SPKI DER SHA256：`bf82395a2f775e7a51d9e037942c47073f6e7a35fcdda3a5d2ca1a7a9c9d6316`。

完成外部核包后，切到解压目录，用现有Node v22.13.1运行：

```bash
bash workbuddy-run.sh preflight
```

此动作不需要生产安装授权，不停服务、不覆盖、不重启、不改配置、不生成部署授权、不追加生产审计。它在原独立端内部用原私钥对单独随机挑战签名并验原公钥，密钥及签名值均不回传；原公钥、原Guardian/audit/引擎、1.6.8登记、非空审计链、原目录不匹配即停止。生产根外临时程序恢复探针只证明当次读写/恢复能力，不证明平台持久性。

回传实际输出指向的 `preflight.json` 及其SHA256、运行最终JSON/退出码。不得把随机挑战写为“部署已签名”，不得把 `platformPersistenceVerified:null` 改成true。

同时由原管理所有者提供已有机制的脱敏证据：管理事务是否空闲、其他管理写者能否协调暂停、原独立Node恢复主体与原审计密钥/证据盘的访问条件、证据盘原挂载或恢复机制以及覆盖回退窗口的保留期限。用 `site-readiness.receipt.template.json` 填真实值及依据引用/摘要。未知填null；不得靠路径/容量/权限/fsync推定跨容器保留，不新增服务或费用。若原机制不能证明，返回blocked，不进行生产写入，不设计替代权限绕过。

原#1125和入口不动，未进入业务停写或三文件诊断窗口。

## 二、最终授权之后才可进入安装窗口

只有GPT核验上节现场证据并向用户提交最终生产申请、取得固定包授权后，原WorkBuddy主体才创建生产根外0600的 `approval.json` 和 `window.json`。下面是字段结构，不是现成授权，也不得把所有true照抄成现场证明。

`approval.json` 必填：

```json
{
  "releaseSha256": "d5b560c82593dceee232c148992421fbd882daa7476a8949d6ac1dd82c677339",
  "zipSha256": "复制固定提交ZIP外ARTIFACT.json中经外部核验的64位sha256",
  "commitSha": "从GPT固定链接取得的真实40位提交",
  "userAuthorizationRef": "本次实际用户授权的可追溯引用"
}
```

`window.json` 必填与上文完全一致的releaseSha256、zipSha256、commitSha、userAuthorizationRef，另填：

```json
{
  "owner": "WorkBuddy-independent",
  "originalPublisherIdle": true,
  "otherManagementWritesPaused": true,
  "exclusiveWindowConfirmedByOriginalOwner": true,
  "evidenceRetentionVerified": true,
  "independentRecoveryContextVerified": true,
  "retentionEvidenceRef": "原保留及恢复机制真实依据引用",
  "retentionEvidenceSha256": "脱敏依据原始字节64位SHA256",
  "evidenceRetainedUntil": 0,
  "observedAt": 0,
  "expiresAt": 0,
  "auditAnchor": {"count": 0, "lastHash": "原所有者现场当前非空可信链尾SHA"}
}
```

时间均为真实Unix毫秒；窗口最长30分钟，保留期限覆盖窗口及原回退要求。count必须真实正整数，不能填0；链锚从原审计机制现场只读取得，不能沿用过时链尾。原所有者先实际协调停止其他管理发布和审计写入，保留业务原运行；如做不到即停止，不调用freeze冒充真正排空，不强制kill/restart。

原始ZIP必须仍在，可复制以下命令，将路径替换为实际绝对路径：

```bash
bash workbuddy-run.sh execute /ABS/approval.json /ABS/window.json /ABS/fayo-gateway-168-r2.zip
```

脚本先核ZIP/清单/授权绑定，再prepare专属完整程序备份、登记快照、隔离恢复、原键签署、两份签名及保留恢复副本实读，全部通过才apply唯一生产文件，最后严格verify。原引擎SHA `458163ce34e87fc763e1653fbc5a693bd28583dba989b94399385c177e60c125`，新SHA `e4f42cf7ef7f57531f824fd20100aafe6891e0869e4b6a25bd1f2456fdf9ad7d`。

首行会输出运行目录；签意图后立即输出ID/专属证据路径。shell可捕获的退出会输出完成或失败、阶段、退出码和恢复位置；SIGKILL、主机中断等不可捕获停止不保证生成EXIT回执，使用先前打印的ID/位置及保留材料由原主体对账。保留 stderr 的 events.jsonl；发生中断先记录实际状态，不重跑execute消费同一授权、不手删锁、不修改登记或补丁。

## 三、必要时回滚/中断恢复的独立入口

授权应明确包括本次同范围撤回。正常撤回用 rollback，执行器意外退出且需对账用 recover；必须使用实际ID。先由原所有者在原范围重建真实短窗口及当前审计锚，外部批准提交/ZIP/清单/授权引用保持不变，将实际新窗口写到0600文件。不得复用过期窗口或旧审计尾。

从生产根外保留的精确恢复副本直接运行，不需要交付目录、原ZIP、新payload或现行Guardian源码。命令中ACTUAL_CAPSULE_ID及文件路径替换为现场真实值：

```bash
node /workspace/fayo-gateway-baseline-evidence/ACTUAL_CAPSULE_ID/recovery/maintenance.cjs rollback ACTUAL_CAPSULE_ID /ABS/approval.json /ABS/current-window.json
```

```bash
node /workspace/fayo-gateway-baseline-evidence/ACTUAL_CAPSULE_ID/recovery/maintenance.cjs recover ACTUAL_CAPSULE_ID /ABS/approval.json /ABS/current-window.json
```

使用原Node v22.13.1和原独立维护上下文。恢复仍要求原公钥、签名意图/授权、保留程序、登记字节、目录身份、原HMAC上下文及本次源/暂存身份吻合；备份损坏、陌生同字节文件、无法认领临时物、执行器仍活着或跨boot/namespace状态均拒绝自动恢复。遇拒绝保留现场，由原管理所有者对账，不杀进程、不删陌生文件、不扩大权限或放宽校验。

本次恢复只还原受影响完整旧管理引擎，登记、配置和后来私有数据不回写。若后续另一次有效网关升级已变登记，本次旧回滚应拒绝。

## 四、现场验收和脱敏回执

回传prepared.json/applied.json/verified.json（若失败则现存阶段文件、events和失败JSON）原始字节及各自SHA256。正常完成须verified.status=installation_verified、原键验签true、专属备份/隔离恢复true、目标SHA精确一致、登记前后字节摘要一致及原审计锚到本次连续成功事件验过。回退/恢复回传真实restored结果和审计尾；未执行字段null，不能预填成功。

程序安装验证不等于在线MCP缓存刷新，必须保留onlineMcpCacheVerified=false。脚本未请求业务/Guardian重启不等于证明外部平台从未重启，外部未知保留未知。

不得回传token、口令、私钥/审计密钥、Webhook、账户正文或股票私档。prepare保留的授权材料只交原合法维护主体，公开仓库仅归档脱敏摘要。

原三文件诊断仍需真实停写、当次全业务一致性备份与全根隔离恢复；本包不代签该门禁，不签两个业务阻塞已解除。51条延期保持，#1125冻结、不切入口、不正式发布、零新增费用。
