# 同花顺 Financial-API 候选观察

## 适用范围

原主实例的 decision-cross-check 每 30 秒检查一次，不新增定时器。使用共用 market-source-cadence 和 ths 熔断器。Windows 管理副本、非主角色和未启用的研究中心不采集。行情仍以原系统为准。主源同一交易时段内有效的 10 分钟基础报价不补查，短时重复请求保护照旧。排队期间若主源恢复覆盖，取消该批请求。09:25 至 09:30 前仅取一次竞价终态，连续竞价 09:30–11:30、13:00–14:57 按获准缺口至多每分钟一批，最多两只。均按中国交易日及左闭右开窗口。未覆盖 live 集合竞价、全市场轮转和 10 秒重点股刷新。日 K 继续遵守原独立开关与凭据边界。

[行情契约](https://fuyao.aicubes.cn/docs/api-reference/prices/)的 volume 是股，timestamp 是批次最新有效时间。[竞价契约](https://fuyao.aicubes.cn/docs/api-reference/auction/)未明确 auction_volume 的单位，timestamp 为响应组装时间。实测 closed/final 和文档示例 final/ready 只允许终态观察。成交额除以价量乘积仅供核对，未确认单位不得换算。未有逐股时间，所有行 eligible15s=false，不能替代正式报价、计作独立救回、用于交易、推送或学习。返回字段仅含当前进程的最近检查摘要，不向 HTTP 调用者返回凭据、原始供应商正文或 URL。读取不会安排请求。

## 收盘日 K 备用入口

原收盘研究先读既有来源。只有在原结果缺少日 K 且无冲突、主实例明确设置 `HITHINK_FINANCE_ENABLED=1`、同一授权文件列有 `history` 和目标证券时，才可使用对应免费次数。原有 `prices` 和 `auction` 授权不授予日 K。缺少日 K 授权就保留原缺口。启用研究不能把快照或竞价明细变成可交易的实时价格。

三个入口用同一套私有扣减和停用机制。排队后核对身份、配置、密钥，扣减后再次核对文件、余额、时钟和停用状态。取消或失败不自动返还次数。授权拒绝或限流后先停用该来源，核实原因和新的免费条件后才能由本人更新授权。不要删除停用标记来重试。

## 私有配置

- 一次性凭据只在运行原主实例的 Linux/WSL 账户设置。优先使用服务密钥管理中已有的 HITHINK_FINANCE_API_KEY。变量存在但为空时不回退。未绑定变量时可由该用户在 V6_BO 用 python3 -I scripts/configure-hithink-key.py 交互录入，禁止在命令行、仓库或日志放入原值。只读 XDG_CONFIG_HOME（默认 ~/.config）下 hithink-finance/credentials.env，目录 0700、文件 0600。是操作系统权限保护的明文文件，非加密保险库。配置程序不覆盖已有文件。手机直连核验不回传密钥。
- 必须先从供应商确认授权覆盖后台自动访问、相应接口、标的和频率，并有独占免付费请求额度及不可超额计费保障，才能设置 FAYO_HITHINK_BUDGET_FILE 和 FAYO_HITHINK_CODES。无此证明保持未设置。公开文档的限频响应无法证明具体账户的余额。不得向其他服务或未获授权的接口重复分配同一份额度。只有供应商明确允许统一计次时，才能把多个接口放在同一余额下。
- FAYO_HITHINK_CODES 为一至两个英文逗号分隔的六位代码。FAYO_HITHINK_BUDGET_FILE 指向仓库、程序和静态目录外的独占绝对路径，0700 目录下的 0600 JSON。字段严格限定为 schemaVersion 数字 1，zeroCostOnly 布尔 true，validFrom 和 validUntil 为授权起止 Unix 毫秒（截止不含），maxRequests 和 remainingRequests 为已核准并单独预留的请求数，scopes 是获准接口的字符串数组，可选 prices、auction 和 history，codes 为获准代码字符串数组，last 初始为空对象。首配时两计数相等，此后仅由程序在请求前加锁预扣，失败不退。按真实免费配额周期截断有效期，不能以永久预算替代日限额，不自动重置。若供应商按行或字段扣量，先按最坏消耗折算安全的请求上限，无依据不启用。
- 通过原服务管理器重启后，仅所有者读取 /api/system/readiness 的 hithinkCandidate。日历不符、缺少凭据或额度不足拒发。授权拒绝、限流等会停源并在原授权文件旁写 .stopped。重启后也不继续使用已停用的授权。重新确认授权后使用新预留文件，保留旧记录和原请求治理器的冷却。禁止手工抹除限流记录。
- 回退先撤销两个 FAYO_HITHINK_* 绑定，按原管理流程重启主实例。保留额度、限流、密钥和业务数据，核对原来源恢复。程序回退使用已核验版本与匹配备份，先在隔离副本核对。副本保持只读，不得自动升主。
