# 既有通知目录的源码续接绑定（2026-12-14）

准确候选 `975d225466218eee364b72ba1a0d97dd36ecaf56` 的完整主测试为 16,132 项：16,128 通过、4 失败、0 取消/跳过。原 Actions run `49319051505`、verify job `151757619035` 的失败记录保留。四项均由同一必要修复的源码身份未续接触发：`content-safety.js` 已把凭据检测与日志空白格式化分开，目录五文件指纹改变；旧已审 H01 能力精确 pin 正确退为 unverified。原历史字节测试还绑定原 content-safety 测试文件，两个变更文件均须可恢复。

## 本次补齐

- 原 `.3` 规则目录、强制/禁止/优先级三份配置及 H01 预约续发算法字节保持；语义规则版本仍为 `2026-11-30.3`，实际实现版本继续由原 SHA-256 指纹区分。
- 原 `IMPORT_PROVENANCE_20261130.json`、`fayo-push-integration-final-20261130/original-rules/manifest.json` 和其中旧压缩原件全部不改。新增本目录 `manifest.json` 与两份 gzip，保留原源文件 9,180 字节及原测试 10,473 字节，严格匹配原导入 SHA。全部 19 份原交付文件可逐字节恢复。
- 新 manifest 固定原目录指纹 `c65e696f3a0036148e2c1704c32eb202a47ad0fb85459b6f382efe7b0e337e76` 到当前 `8c9968db386779975aab3775d886c5060ee427a32150f88b854b90732f44ace8`，列五个实际运行文件的 bytes/SHA。
- 原 bridge 仅允许这份精确当前实现继承已复核的 H01 能力。复制版本号或不同字节仍 unverified，status 不运行生产者/审批回调；真实消息原审查、授权时效、私密及实际送达仍不由该标志认证。
- 原测试继续核旧完整字节及准确新目录指纹；未移除任何原条件或把 unknown 期待改为通过。

## 验证与边界

集中执行全部 `push-rules-*`、`assistant-installed-catalog`、`assistant-active-reservation`、`assistant-catalog-rule-adapter`、`investment-assistant-http`、`investment-assistant-policy`、`notify-review-loop`：**328/328，0 失败/取消/跳过**。涵盖原真实 runtime 预约→重核、未知模块、跨设备配置、消息秘密/URL/OTP/私密边界，最终供应商 I/O 保持隔离，无实发。首次专项发现原测试历史字节也需保全，失败日志保留后补齐，不覆写原失败。

本修复不增加验收或更改策略、阈值、交易规则。独立审查与准确完整候选 CI 另核，通过前不合并。部署与回退沿同一完整受检版本，保留原私有预约、配额、journal、证据与账户；没有部署、重启、timer、交易、通知或新增费用。
