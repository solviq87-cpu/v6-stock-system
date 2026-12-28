# WB-125 · 四项原范围技术验收正式签收登记（提交阿音，不擅自正式签收）

**提交对象**：阿音（技术裁决与验收）　**日期**：2026-12-26
**继承基线**：`9f8154b65b1bc9c02946e3c9b8f32f073580c45a`（WB-125 批次 B）
**依据**：阿音已初步认可 `C16`、`RT013`、`RT015`、`REPORT12` 四项原范围技术验收依据；本轮按指令提交**正式签收登记**，等待阿音裁定。

## 一、四项登记（按各自原始验收条件，不附加其他任务条件）

| 编号 | 原编号验收对象 | 原范围技术验收依据 | 原证据文件 | 登记状态 |
|---|---|---|---|---|
| C16 | 找回手机 · 校验绑定状态与脱敏展示，隔离验证取消、过期和错码，禁止实发 | 冻结首页与移动入口均走临时账户原换绑服务，核对取消、错码、浏览器过期、正确核验、换绑和重载脱敏读回；禁外连，未验真实设备、号码归属或实际投递 | `fayo-1149-masked-read.json`、`fayo-1149-phone220.json` | formal-signoff-registration-submitted |
| RT013 | `/api/decision-sector-context` 路由权限及异常边界 GET V | 只读路由原角色、匿名、错误方法、重复参数及恢复回包已核，未配置和收盘降级不作业务成功 | `fayo-1149-read-roles.json` | formal-signoff-registration-submitted |
| RT015 | `/api/fast-stock-moves` 路由权限及异常边界 GET M | 原 GET 匿名、观看、编辑、错误方法与重复参数已核；12 月 23 日 13 次真实盘中页面读取，390 中断后 4987 毫秒恢复，46 只观察、44 待核 | `fayo-1149-read-roles.json` | formal-signoff-registration-submitted |
| REPORT12 | 问题、根因、修复及验证 | 本轮 37 条修复按原号、问题、根因、修复、提交、源文件和验证结果逐条映射，仅记录提复核 | `fayo-1149-fixes216.json` | formal-signoff-registration-submitted |

## 二、登记边界

1. `formalSignoff=false`、`selfSignoff=false`；正式签收状态由阿音裁定，本文件与配套证据均不构成正式签收。
2. 不改写 `docs/validation/fayo-168-20261217/items.csv` 唯一台账，不改六类分母 `949/62/121/47/8/42`，不重复计数、不重复开发。
3. 原范围限制与真实外部条件单独保留，不附加为本次技术验收条件，也不据此否定原范围内证据。
4. 零新增费用、不合并 dev、不部署、不实发、不实盘、不放宽验收标准。

**证据索引**：`fayo-wb125-formal-signoff-registration-20261226.json`、`fayo-wb124-per-number-acceptance-closure-20261225.json`（`formalSignoffConfirmation` 节）、`fayo-wb124-formal-signoff-confirmation-20261225.md`。
