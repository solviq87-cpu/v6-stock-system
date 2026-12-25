# 绯曜 FAYO｜部署权限独立化 成果目录

本目录为「部署权限独立化」专项的完整成果，独立候选分支提交，供电脑版直接接手。

> 安全红线：本目录**不含任何密钥、Token、访问码、生产数据或真实凭据**（已逐文件核查）。
> 所有脚本未接入现网运行态；生产目录 `v6-fayo`（data/、access.json、audit.key 等）一律不在本目录内。

## 目录结构

```
deploy-authority-independent/
├── scripts/      # 源码 + 补丁 + 测试脚本（8 个 .cjs）
├── docs/         # 发布方案、操作手册、验收报告、回执、契约、交接卡
├── evidence/     # 脱敏证据 JSON（7 份，逐条可复核）
├── FAYO-部署权限独立化-总交付包-20261225.zip   # 最新完整交付包
└── README.md     # 本说明
```

## 脚本清单（scripts/）

| 文件 | 作用 |
|---|---|
| `fayo-operator-authority.cjs` | 所有者独立授权模块：封印 + 台账 + 票据 + 撤销墓碑 + 所有者恢复 |
| `fayo-secure-backup.cjs` | AES-256-GCM 加密备份：备份 / 校验 / 隔离恢复演练 |
| `fayo-dual-write-gate.cjs` | 动态防双写门禁：读台账识别任意已注册设备 |
| `fayo-gateway-authority-patch.cjs` | 网关源码接入补丁：验权 + 锁归属后台决定 + 权限范围 |
| `fayo-authority-isolation-test.cjs` | 网关源码隔离接入测试（含真实双进程并发争锁） |
| `fayo-backup-selftest.cjs` | 备份强化验收（清单必选 / 私有临时 / 含所有者资料） |
| `fayo-owner-os-isolation-test.cjs` | OS 账户隔离实测（低权限账户越权反例） |
| `fayo-independent-recovery-drill.cjs` | 真实系统独立恢复演练（全灭后仅凭备份恢复） |

## 文档清单（docs/）

- 发布方案（MD/TXT）：一次性受控发布方案
- 所有者独立授权操作手册（MD/TXT）：签发 / 撤销 / 重签 / 保管
- 脱敏验收报告、总交付、专项发布预检报告
- 交接回执、最终脱敏回执、双写门禁契约、跨设备交接卡

## 证据清单（evidence/）

| 证据 | 对应复验 |
|---|---|
| `FAYO-GCM备份认证加密验收证据` | 加密备份 9/9 |
| `FAYO-GCM备份强化验收证据` | 备份强化（清单必选 / 私有临时） |
| `FAYO-GCM-diffs-zero-反例证据` | `--restore-drill` 严格 `diffs.length===0` 反例 1/1 |
| `FAYO-加密备份与恢复演练证据` | 加密 / 校验 / 隔离恢复真实通过 |
| `FAYO-独立授权网关接入隔离测试证据` | 网关源码隔离接入（含并发争锁） |
| `FAYO-独立环境恢复演练证据` | 真实系统独立恢复演练 |
| `FAYO-所有者与AI账户OS隔离实测证据` | OS 账户隔离实测 14/14 |

## 当前状态

- 未停写、未重启、未发布、未撤销旧权限、现网零改动
- 等待所有者确认维护窗口后，才进入一次受控发布与实际接管验收
- 未经所有者确认：不停服、不部署、不修改生产、不撤销旧权限、不合并 dev
