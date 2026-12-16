# 当前开发交付版本与保留证据

状态：MUSE可立即进行代码层集成；生产首发验收未通过，当前没有生产操作授权，不再请求WorkBuddy核查。原验收仍为49/80整项、401/452条件；51条原条件不改编号、不补签，研究分期为18条跨期、33条纯二期。

| 项目 | 固定身份或状态 |
|---|---|
| 后台源码基线 | `d4300fc7eadb4b5065aab0a9ab23c1dadfd876fa` |
| 归集仓库代码头 | `a94b2cc78f263b177b88fc70558b9e0fda70b5f4` |
| V6_BO完整子树 | `85224ec0ae5ac3b7144ba872e8caae44dfd116e8` |
| MUSE原PR | `#1125，未合并；定版设计不改` |
| MUSE原冻结头 | `307e20869d2543eb124ac34bd2fd1348731975c0` |
| 接口与字段 | `162路径、195方法路径组合、117功能映射；268条原字段记录；40卡` |
| 当前API | `API_CURRENT.md补充合同；原API.json/CSV索引及原件不变` |
| 最终dev SHA | `以本交接PR实际merge记录及最终交付消息固定，不作为生产部署身份` |

#1124/#1126/#1127/#1129/#1130已合入原后台基线；#1131为已审维护候选，验收及实际合并见GitHub记录。原后台专项、主测试、审计与交接成果直接继承，本轮不重复全仓审计或运行已完成的业务研究。当前仅补交接文档，不变更运行源码、UI、配置或CI规则。

## 当前后台源码SHA256

- `V6_BO/server.js`：`58da88076e79f58ee37ba967a4d78ee27a2e15dd6e1b796f78408df7e0f5b028`
- `V6_BO/src/research/market-recovery.js`：`fa24bc500af03a10d6da0178c33587d4f24175f11b4c43332ab3445c126f1666`
- `V6_BO/src/research/shortline-archive-capacity.js`：`e59d35ce3a1450dd24a711f3b2892c81e6e76b70407795ef73dfb763f4e985bf`
- `V6_BO/src/server/research-workspace-job.js`：`8d5c3d797ad9c579521efe81239d254b584a5b05a2c9dfc231dcccbb36387662`

## 保留原资料SHA256

原完整SHA256SUMS继续校验原快照。本次只增加现行说明，以下原件保持原字节，不复制或重新生成原报告。

- `API.md`：`166ee7e0b0a6bcf2854a30640c3840c7fd5c2e33a0e9fe2564fbbad0b6044db7`
- `API.json`：`982227acf8e167864bf6688fdd438daf7c7a2bc5ea7f4cb9faa1d6ba8ea32637`
- `integration/fields.csv`：`36d75c97aacb2d60755dc2bf2d06b9f749758e7e56f50b0b1a469da3dfa6e6cf`
- `integration/cards.csv`：`407a2f2deddbf9f5959c476a570e765de7767dd49f2d568c5c9ba2a520b66c39`
- `acceptance/stage.csv`：`c1a9d85318b75421aa2b7b888d3d09ac53a5c8eaaedbd1237281cf4891d48540`
- `acceptance/phase2.csv`：`abee540a2342068547bf0f2b432b0fbbc7bbf25f723b4d6a367ef28e02585aef`
- `SHA256SUMS`：`e94badc558d49320365fde2f67977c0974e91f5ce869d5b1eb59dae9dbbb9b93`
- `FAYO.xlsx`：`a6bf340cdad7476413fe5639ef7c4a37e7aff6a297daa028daae8032e21edb06`
- `downloads/FAYO.zip`：`9dbee5a4c2e47e12ebc34a4781418b87699f9e28f0b750933ad1d28c43a8e503`

当前接管指令见 [MUSE_TAKEOVER.md](MUSE_TAKEOVER.md)，生产待解决事项见 [PRODUCTION_PENDING.md](PRODUCTION_PENDING.md)。源代码、隔离工程、真机及生产实测分别登记，不将任何未知提升为通过。
