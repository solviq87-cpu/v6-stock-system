# #1126 首个提交的失败归档

[原始门禁](https://github.com/solviq87-cpu/v6-stock-system/actions/runs/49554069020/job/152576503349)检测 c92c9cf771487e6ab1dc3c3d8b64daabd7381eeb 对应的合成提交 94c7049a1c3e7192c9424c72e61e9121fcb6fe98。主套件 16,488 条，通过 16,483，失败 5，跳过 0。未将此前单独的台账投影或其他门禁结果用作替代。

- 32、33、37、38 为 acceptance-ledger-validator.test.js。清单保留 26.a 和 30.a，产生 53 与 51 的差异。
- 2952 为 dtl-evidence-integrity.test.js。原签审计绑定的 learning-outcome-integrity.js 与本轮修复后的源码不再相同。先前独立回执只说明当时原件和投影，不能证明业务变更后仍可核验。

修复提交 a1a3dcafc260cd1c9d6f4973c68f0247fdba24cf 同步了剩余句、原责任及整项，保留旧审核和旧源码，并按已有规则绑定唯一原审核摘要、压缩原件和当前源码字节。没有删除原断言。见[八条定向检查](../acceptance/binding-repair.tap)。正式门禁以新头为准。
