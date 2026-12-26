# 绯曜 FAYO 独立运维维护手册

**2026-12-26 · 第三执行线 · FAYO-OPS-DR-20261226 · 生产暂缓**

本轮只在独立候选目录内修改。候选分支为 `candidate/fayo-ops-dr-third-20261226`。本手册覆盖本目录 12 月 25 日文档中与现版不同的操作。旧压缩包未更新，请使用当前分支的脚本。完整发布仍走原业主授权、签名、唯一任务和路线 A。未合并、未切生产权限、未部署、未实盘、未外发通知。

## 1. 可以确认的范围

| 核对项 | 结论与证据 |
|---|---|
| 继承点 | `464507439b5ab7f1cebd55fc1fb35b7af557c7f7`。与本次读取的 dev `9afcee50a5de318aa48b6bfa10e152120ec534f1` 相差独立目录 30 个文件，业务树一致 |
| 历史发布 | 12 月 25 日交接记录中的 `d6b9211a` 解析为 `d6b9211a62ee1adc145f79b592a3efe3508f7364`。归档 server.js 共 2,090,936 字节，SHA256 为 `f6f8540ec638461bf2cc4011f520420b2159fb98cbd8915285ef2f2e1f322d96`，与记录前缀匹配 |
| 本轮业务对照 | 历史 `20261212am` 和候选 `20261217ao` 的 V6_BO 相差 44 文件，含业务和策略代码。权限专项禁止把候选业务树整体覆盖到生产 |
| 现网 | 7 项只读接口在 MCP 发现阶段均返回 UNAVAILABLE。未取得当前部署身份、实际备份、账户卷、持仓、策略运行态、调度心跳、平台恢复保障或通知回执。详见 evidence/third-production.json |
| 历史备份与演练 | 旧材料列出的 12 月 11 日包早于上述发布，不能作为本次专属回退包。继承证据记录 68,208 个文件和 18 项通过，日期为 12 月 25 日，原卷不在本工作区 |
| 本轮重新恢复 | 运行 Git 原始 V6_BO，省略 docs/tests。从系统自身接口创建隔离账户和配置，保留仓库已有历史及实际生成的账户文件。AES-256-GCM 加密、删除演练源、解密并校验认证标签、逐文件内容与模式比对，历史版 2,196 个、候选版 2,200 个均零差异。分别用原密码登录并比较策略。未复核任何生产用户数据 |
| 私有网关 | Guardian 原始参考源码与交接哈希前缀相符。已应用候选补丁并实际启动。其余私有文件和现场 release-tx 未获得，完整 8 文件变更与 1 个新增模块须在受控副本上再验 |
| 管理边界 | 最高权限根是所有者控制的系统账户、独立封印、密钥、持久卷和原签名材料。聊天账号、AI 与业务编辑密码均不能替代。单机 flock 无法隔离两台同时可写的主机，切主前先隔离旧写端 |

## 2. 离线复跑

使用专用 Linux 工作区，Node 22、Python 3.12、Git、GNU tar、sha256sum、util-linux flock、libseccomp.so.2。保留可写私有 /workspace。本次用 Node 22.24.0。脚本不调用模型、不安装服务、不创建云资源。仅在有权限的私有仓库中操作。先从仓库根执行以下命令，在独立工作树中复验。

```bash
set -eu
B=candidate/fayo-ops-dr-third-20261226
git fetch origin "$B:refs/remotes/origin/$B" dev:refs/remotes/origin/dev
test "$(git rev-parse "origin/$B")" = "$(git ls-remote origin "refs/heads/$B" | cut -f1)"
git worktree add --detach /workspace/fayo-dr-review "origin/$B"
cd /workspace/fayo-dr-review
git diff --exit-code 464507439b5ab7f1cebd55fc1fb35b7af557c7f7 HEAD -- V6_BO V6_WEB
git diff --stat d6b9211a62ee1adc145f79b592a3efe3508f7364 HEAD -- V6_BO
bash deploy-authority-independent/scripts/run-third.sh
```

浅克隆缺对象时先在有权连接的开发机获取完整历史。脚本打印新建的私有回执目录，查看 summary.json、compat.tap 及各分项 JSON。启动进程使用回环监听并由 seccomp 拒绝出站连接。应用自身的隔离开关禁止正式后台调度。调度链另跑仓库内 12 个测试文件，116 项通过。断网实测为拒绝出站连接及离线启动恢复，未验证真实外网重连或生产告警送达。

整机重启单独运行以下命令。使用已有 Debian x86_64 环境中的 QEMU、静态 BusyBox、cpio、e2fsprogs、xz、gzip、匹配的 cloud 内核及 virtio_blk 模块。脚本只格式化 mktemp 内的新镜像。来宾无网卡、无宿主目录挂载。实测为 Debian 6.12.117 cloud、QEMU 10.0.13 TCG，未使用付费资源。

```bash
export DR_KERNEL=/boot/vmlinuz-6.12.117+deb13-cloud-amd64
export DR_DRIVER=/usr/lib/modules/6.12.117+deb13-cloud-amd64/kernel/drivers/block/virtio_blk.ko.xz
export DR_BUSYBOX=/usr/bin/busybox
bash deploy-authority-independent/vm/reboot.sh
```

核对两个不同 BOOT ID、14 项权限检查、FULL_VOLUME ENOSPC、两次 NATIVE_APP 和 GUEST_VERIFIED。来宾 UID 65534 仅能读台账，UID 65533 读写均拒绝。来宾独立 512 KiB 卷写满时原台账保持，释放后重试成功。重启测试为同步落盘后内核重启。另有 SIGKILL 进程中断测试，未进行物理主机掉电测试。

## 3. 所有者私有终端和设备接管

以下命令默认新建演练目录。真实节点只允许所有者在批准的窗口使用既有受控路径，由节点本地输入。禁用录屏、命令回显和终端日志。密钥与备份口令分别使用密码管理器生成的高熵随机值，至少 32 个随机字节，分开保管。密钥不交给 AI。把 scripts 目录中的管理脚本放在 AI 和服务账户不可修改的位置。

```bash
set -eu
set +x
umask 077
cd /workspace/fayo-dr-review/deploy-authority-independent/scripts
unset FAYO_ADMIN_KEY FAYO_BACKUP_PASS NODE_OPTIONS
OWNER=$(mktemp -d /workspace/owner-practice.XXXXXXXX)
mkdir -m 700 "$OWNER/private" "$OWNER/authority"
export FAYO_OWNER_SEAL="$OWNER/private/owner-authority-seal.json"
export FAYO_AUTHORITY_STORE="$OWNER/authority/operator-authority.json"
auth() { node ./fayo-operator-authority.cjs "$@"; }
auth --init-seal
auth --admin register --operatorId=desk-new --taskPrefix=desknew --capabilities=read,deploy,rollback
auth --admin issue --operatorId=desk-new --deviceLabel=desk-main --ttlHours=8 --graceHours=0
auth --admin register --operatorId=review-ai --taskPrefix=reviewai --capabilities=read
auth --admin issue --operatorId=review-ai --deviceLabel=review-once --ttlHours=1 --graceHours=0
auth --admin list
```

- 新设备单独注册，任务 ID 使用对应前缀加连字符，例如 `desknew-20261226a`。禁止共享身份、复制旧机全套凭据或使用重叠前缀。设备标签用于管理，票据为持有者凭证，无硬件绑定。限制有效时间，遗失立即撤销。
- 默认 CLI 注册只读，回滚需同时有 deploy 与 rollback。旧模块 API 保留兼容默认值，调用者应显式传 capabilities。同一身份同一标签重签默认立即撤旧。显式正宽限仍为历史兼容能力，接管时只用零宽限。不同标签必须另撤旧票。撤权在下次验权处生效，已经进入临界区的操作须先对账。
- 在正式批准后的节点，所有者独占封印目录 0700 和封印文件 0600。台账、同名 .revoked.json 放在业务发布目录及 tx 之外的持久路径。目录 owner:网关只读组 0750，两文件 0640，父路径允许该组遍历。普通 AI 不入该组。网关可写 tx 和日志，但不可写台账目录、私有根和签名材料。服务仅取得必要文件与 FAYO_AUTHORITY_STORE 路径，不注入管理员密钥。Linux 本地文件系统必须支持 flock、原子改名、目录 fsync。其他系统并发能力待验。
- 接管次序为旧写端停写并排空任务、核对冻结 owner、签发新设备、验证新设备只读查询、撤旧、再以旧票验证拒绝。撤销旧设备时还须清点网关、Guardian、签名和平台层凭证，按批准方案轮换。业务网页已有设备登录令牌属于另一层，本专项没有变更其宽限或撤销策略。

```bash
auth --admin revoke --operatorId=review-ai --deviceLabel=review-once
auth --admin disable --operatorId=review-ai
auth --admin enable --operatorId=review-ai
auth --admin list
```

重启或再启用不恢复旧票。仅在所有者灾难接管、已隔离旧写端及确认撤销全部旧票时执行下列命令。遗失封印或密钥时停止，走离线托管资料恢复。新建封印不能证明旧系统所有权。

```bash
auth --admin owner-recovery --operatorId=rescue-desk --taskPrefix=rescue --deviceLabel=owner-recovery
```

若台账与墓碑同时恢复到历史快照，旧授权可能复活。恢复环境保持离线，优先保全外部最新墓碑，隔离旧凭据，验证封印并完成所有者重建后再接入。墓碑损坏或缺失时先恢复可信副本，禁止手工置空。全套信任根都丢失时本候选不提供绕过入口。

## 4. 备份和真实原卷验收

批准停写并确认业务、任务及后台写者排空后，在专属私有目录内生成新包。下例需要预先设置 COPY 为受控副本绝对路径，末级目录名为 v6-fayo。设置 OWNER_PRIVATE 指向专用封印资料目录，避免把无关凭据混入。外置配置卷、外置台账和墓碑、审计密钥、签名密钥、私有令牌、部署配置及平台恢复资料需分别保管并验证。每项记录对应任务、时间、全长 SHA256、字节数、权限及所有者。不可把明文或生产包上传仓库。

```bash
: "${COPY:?approved detached copy required}" "${OWNER_PRIVATE:?dedicated owner directory required}"
export FAYO_BACKUP_ROOT="$COPY" FAYO_OWNER_PRIVATE_DIR="$OWNER_PRIVATE"
VAULT=$(mktemp -d /workspace/owner-backup.XXXXXXXX)
BUNDLE="$VAULT/system.enc"
node fayo-secure-backup.cjs --backup --out "$BUNDLE"
node fayo-secure-backup.cjs --verify --in "$BUNDLE"
(cd "$VAULT" && sha256sum -c system.enc.SHA256SUMS)
node fayo-secure-backup.cjs --restore-drill --in "$BUNDLE" > "$VAULT/drill.json"
node -e 'const r=require(process.argv[1]); if (!r.ok || r.missing.length || r.diffCount || !r.productionUntouched) process.exit(1)' "$VAULT/drill.json"
```

完整网关基线演练必须检查 JSON 内的 ok。旧 CLI 的退出码不能单独代表成功。备份文件、SHA256SUMS、manifest.json 三件齐全且管理员核对明密文摘要，另存所有者控制的独立介质。中断残件隔离，换新文件名重做。备份目录需支持硬链接。检查工作盘可用空间和 inode，预留未压缩副本、临时包和恢复空间。明文演练仅在加密隔离盘运行，进程被强杀后清点临时目录。

在无生产写通道的独立环境挂载批准的只读副本。外部设置需按原路径一起核对，本脚本处理设置已随副本归集的情形。仅允许已经审核的源码。输入目录不得含符号链接、套接字或打包排除项。以下命令需要当前原系统口令，只允许所有者本地执行。用真实历史文件的相对路径替换 HISTORY，可多次指定 --history 覆盖策略、持仓和审计。不得使用仓库样本补缺。

```bash
: "${HISTORY:?required history file relative to the copy}"
python3 snapshot_receipt.py --copy "$COPY" --history "$HISTORY" --history deploy-gateway/logs/audit.jsonl
```

工具核验原树全部常规文件 SHA 和权限，对两份隔离恢复分别启动原 server.js 并登录，核对原设备、配置修订、策略、账户池和所指定历史。输入树前后必须一致。登录会新增恢复环境设备记录。还须用现场原审计密钥验证链、独立核对证券账户与持仓明细、首尾历史记录和最新修订。无法确认来源或外部卷完整时保持暂停。当前仅通过 --selftest。

## 5. 仅一次的受控发布顺序

1. 先取得所有者窗口授权和当前唯一任务 ID。只读查 production_status、deploy_identity、runtime_identity、guardian_status、data_continuity、verify_backup_any 和 feishu_send_receipts。保存脱敏证据，逐项比对当前版本、全长程序摘要、进程、启动参数、卷、账户、审计尾、冻结归属、最近调度成功时间、告警积压及真实回执时间。工具握手失败、未知活跃写者、签名无法验证或未证实独立恢复入口时停止。不得在聊天中传递带凭据的连接 URL。
2. 在批准副本上运行以下命令。仅生成隔离待审目录。before 为八个原网关文件，after 包含八项变更和 operator-authority.cjs。逐项比对上一步取得的**全长** SHA 与 manifest.before，校验完整差量、补丁锚点及签名，绑定原任务。脚本内历史前缀只作预筛。若版本已前进、模块已安装或源文件缺失，重新取证和审查，禁止强行套用。

```bash
STAGE=$(mktemp -d /workspace/fayo-window.XXXXXXXX)
node authority-stage.cjs "$COPY" "$STAGE/review"
(cd "$STAGE/review" && sha256sum before/* after/* manifest.json)
```

3. 在私有隔离副本上补验 MCP 真实调用、签名转发、Gateway 二次验权、Guardian、原 release-tx、并发冻结及专属回滚。保留原应用、数据和策略。仅有 Guardian 参考源码时不能确认全链。确认现场原引擎对正常解冻保留可读布尔状态。旧现场曾无 freeze.flag，候选对缺失或损坏拒绝。若引擎解冻会删文件，必须先适配并重跑，禁止手写假空闲状态。
4. 由唯一发布者使用既有路线 A。先独占并冻结，核验 `release:<taskId>`、watchdog 暂停和写者排空，生成**本任务**最新加密备份及独立回退材料。确认静态包与运行版本匹配、备份已验真、所有者可从业务外恢复。保留人工恢复入口。只在原签名门禁通过后安装已审核的网关差量，不执行整树同步。
5. 按原受控顺序重启，先核实进程身份和版本，再验新票 200、旧票 401、无票 401、跨身份与越权拒绝、仅单写者、审计验链、业务双端、原数据与新增记录、通知去重及回执。确认无第二调度源且冻结仍属于本任务，最后按原界面解冻并复查下一次正常调度。无实发授权时只查历史回执。已受理不能证明手机送达。
6. 异常立即停写，保留日志并查询原任务状态。只允许使用任务绑定、哈希匹配的程序回退包。以 manifest.after 核对当前文件后才还原 before。新增文件只在身份匹配且有审批时撤回。旧授权实现可能接受静态凭据，保持外部入口隔离直至重建等效授权。禁止用旧数据覆盖新数据，禁止因锁超时自行抢占。程序身份混杂、账户损坏或审计断链进入 RECOVERY_REQUIRED，先隔离坏副本，再验备份、审核新增记录和修复方案。恢复后执行第 5 步。

## 6. 故障与证据位置

所有路径相对本目录。结果为本次独立复跑，测试集存在交叉，勿相加作为独立覆盖数。

| 文件 | 复核重点 |
|---|---|
| evidence/third-before.json、third-after.json | 同一 Node 22 新增 20 项，原版 14 项失败，修复后全部通过。含并发 20 次、错误到期、嵌套前缀、停用后重启用、撤权后只回退台账 |
| evidence/third-terminal.json、third-vm.txt | 延时终端输入、中文密钥不回显、错误密钥拒绝、三种 OS 身份、重启、真实满盘 |
| evidence/third-writer.json、third-guardian.json、third-watchdog.json | 内核锁、冻结归属、并发拒绝、重签、重启、授权追踪、26 条审计验链、原后台被强杀后拉起。加速看门狗间隔 250 ms，仅演练使用 |
| evidence/third-restore-*.json、third-snapshot-selftest.json | 版本、全树比对、原密码、配置与策略回读。演练临时包销毁，只保留脱敏摘要 |
| evidence/third-release.json | 两次 SIGKILL 和一次 rename ENOSPC 注入后自动对账。历史版 → 00f819a → 候选 → 历史版，回退后保留第 2 版新配置。另有 access.json 实际损坏拒启和原灾备模块隔离恢复。仅本地演练控制器处理已知故障 |
| evidence/third-scheduler.json、third-summary.json | 通知与调度 116 项、发布兼容 37 项、授权 66 项、双写 9 项、原专项 33 项、备份 12 项 |

本轮代码批次依次为 d318a37、4515bb0、498d30d、67aae46、b952b16、b84c039、7fa16fb。均在同一独立候选依次提交并核对远端。未修改共享根 DEPLOYMENT.md，正式集成方在受控合并时再同步本页和原发布兼容记录。
