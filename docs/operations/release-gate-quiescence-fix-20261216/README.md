# 发布门禁修复：内置真实停写探针（release-gate-quiescence-fix-20261216）

## 1. 背景与根因

路线 A 已把安全依据从「在线逐写者 fence（测试夹具才有）」改为「停机窗口 + 真实停写 + 专属备份 + 数据零差异」，并补上了 `prewriteRecoveryReadiness`、解除了 `fullAcceptance` 硬编码 `ok:false`、把验收端口改为可注入。但**最后一个悬空点**仍在：

- `prewriteRecoveryReadiness` 产出的 `authoritativeWriterQuiescenceCertified` **只能**由外部注入的 `deps.writerQuiescence` 探针给出；
- 现网从无主体注入该探针，`gateway.js` 里甚至写死 `writerQuiescenceCertified:false`；
- 结果：`release-gates.js` 的写前门禁（要求四项认证全 true）**永远无法通过** → 天枢首发包即使完整也无法按正规流程发布。

这是「门禁设计悬空」，不是权限问题，也不是安全保护本身有问题。

## 2. 本次修复（改门禁实现，非豁免）

在 `deploy-gateway/release-tx.js` 内**内置真实停写探针** `probeWriterQuiescence`，三方交叉取证，任一项不满足即 fail-closed：

1. **freeze 窗口**：`freezeStatus()` 必须 valid、active，且 owner 精确等于 `release:<taskId>`（Guardian watchdog 已被挡，不会拉起旧进程）；
2. **写者进程**：扫描 `/proc/<pid>/cmdline` + `/proc/<pid>/cwd`，目标目录内不得存在运行 `server.js` 的 node 写者进程（仅 node 系、cwd 精确等于 targetDir、argv 解析后精确等于 targetDir/server.js，排除 ssh/supervisord/探针自身）；
3. **业务端口**：读 `/proc/net/tcp` + `tcp6`，业务端口（可注入，默认 3000）不得处于 LISTEN(0A)。

`prewriteRecoveryReadiness` 改为：

- **内置探针是唯一权威判据**——`authoritativeWriterQuiescenceCertified` 只能由本机真实取证产出；
- 外部 `deps.writerQuiescence` 若存在，**降级为附加 AND 证据**：它报 false 会否决，但报 true **不能替代或覆盖**内置探针；
- 因此产出 true 的唯一途径是「真实停写」本身，保护能力不减反增。

**没有删除任何硬门禁**：freeze 所有权、专属备份+SHA、回滚计划校验、独立回滚引擎（字节未改）、9 文件权威基线、审计链、备份可恢复、数据零差异，全部保留。

## 3. 保护能力等效验证（15/15 PASS）

`tests/regression-gate.cjs` 用**真实子进程 + 真实端口监听**构造正反夹具（非伪造布尔值），且不注入外部探针（模拟现网）：

- 写者存活 + 端口监听 → 内置探针精确识别 PID 与 LISTEN，写前就绪 fail-closed 拒绝；
- **外部假探针报 `allWritersStopped:true` 也无法覆盖内置拒绝**（防伪造关键项）；
- 真实停写（子进程退出 + 端口释放）→ 才放行，四项认证齐备；
- freeze owner 不匹配 → 拒绝（防他人窗口冒充）。

结果见 `tests/regression-gate-result.json`：pass=15 fail=0，engineSha=`fbdc28a94dee100303edf1464736fe5405d0f33f34b92ff3a14ec423eaa4cf3c`。

## 4. 防复发规范（评审红线）

1. **认证布尔值不得来源于外部可注入对象**：凡 `authoritativeWriterQuiescenceCertified` 之类的安全认证，必须来自本机不可伪造的实测（/proc、端口、文件身份、审计链），不得仅凭注入探针或调用方参数。
2. **外部证据只能做 AND 附加，不能做 OR 替代**：任何「外部说 OK 就放行」的写法都视为退化。
3. **端口/验收地址不得硬编码**：沿用路线 A 的可注入改造，隔离验证用高位端口，绝不占生产 3000。
4. **写前门禁四项认证缺一不可**：真实停写 / 备份可恢复 / 回滚计划绑定 / 权威基线捕获，缺一 fail-closed。
5. **CI 必须覆盖正反两面**：既测「未停写被拒」，也测「假探针不能覆盖」，只测放行不算数。

## 5. 复现步骤（需网关运行时环境）

网关运行时文件（`release-tx.js`/`policy.js`/`sessions.js`/`mcp.js`）按既定边界不在本仓库，仅在部署环境。复现时：

```bash
# 1) 在工作目录放置修复产物与依赖
#    <GATE_FIX_DIR>/fixed/release-tx.js  = 本目录 patch 应用后的产物（SHA 见 README 第3节）
#    <GATEWAY_DEPS_DIR>/{policy.js,sessions.js,mcp.js}
export GATE_FIX_DIR=/path/to/gate-fix
export GATEWAY_DEPS_DIR=/path/to/deploy-gateway
node tests/regression-gate.cjs     # 期望 exit 0，15/15 PASS
```

补丁 `patch/release-tx-quiescence.patch` 可干净应用到原件 `release-tx.js`（SHA `0506ff0a92a6e0238aedd45113639162d45278860678923812d32bbe012be964`），应用后产物 SHA `fbdc28a94dee100303edf1464736fe5405d0f33f34b92ff3a14ec423eaa4cf3c`。

## 6. 关联

- 路线 A 根因与修复：`../fayo-release-gates-20261216/`（PR #1136/#1137 交接）
- 前置死锁修复：路线 A（prewriteRecoveryReadiness / fullAcceptance / 端口注入），本修复是其收口环节。
