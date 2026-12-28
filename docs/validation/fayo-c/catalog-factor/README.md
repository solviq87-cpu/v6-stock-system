# 第四章因子与状态候选目录核对

基线为 #1151 的 `2b9e069e71df9ab99d6e3fa38ac9049999db8186`，Node v24.22.3。共享代码只提供独立补丁 `scripts/fayo-c/catalog-factor/factor-menu.patch`。原实现将 15 个扩展因子每三个切片，A 组错领板块、龙头、竞价，F 到 H 三组空缺。改后保持 WB127 与 WB129 的原字段，用八组内的原顺序和语义关联实际包。没有对应项时保留空数组，避免将近义词充当计算成果。

`menu.json` 的 records 可按原组与序位检索。64 条记录对应 34 个可定位导出，其中 13 条对照已有公式，51 条仅对照可复用构件，缺口逐项见 scope。source 是文件路径和导出名，sources 将导出关联到仓库原测试，files 提供单独应用本补丁后相应文件的 SHA256。methodNamedInTest 仅表明原测试文本是否提到该导出，间接覆盖保守标记。所有行均未在目录请求中计算或晋级。公式与原测试不证明真实数据充足、已运行研究、具备增益或达到上线标准。

在独立副本中从仓库根目录复核，保留 docs 真实目录以满足 PIT 证据路径校验。初次用目录符号链接执行时该校验明确拒绝，复制原档后重跑全部 31 个原测试文件，未改校验。

```bash
d=scripts/fayo-c/catalog-factor
node --test --test-reporter=tap "$d/menu.test.cjs"   # 旧版 1 过 3 失败，before.tap.gz
git apply "$d/factor-menu.patch"
node "$d/review.cjs"                               # menu.json
node --test --test-reporter=tap "$d/menu.test.cjs"   # 4/4，menu.tap
node --test --test-reporter=tap --test-concurrency=3 $(node "$d/review.cjs" --tests)  # 351/351，solo.tap.gz
git apply scripts/fayo-c/limits/limit-reference.patch
git apply scripts/fayo-c/catalog-strategy/strategy-menu.patch
git apply --reverse --check "$d/factor-menu.patch"
node --test --test-reporter=tap scripts/fayo-c/{catalog-factor/menu.test,catalog-strategy/menu.test,limits/control}.cjs
```

最后一组 `combined.tap` 为 14/14，含前述 4 条目录回归、7 条原策略菜单核对和 3 条除息参考价对账，不重复累计。未改正式权重、阈值、交易权限、验收分母或试验预算。
