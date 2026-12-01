# 已批准的推送用途有效期接线
基线：995633f0d17568d1b26f6f6e0b9c1a06c2cb9926

生产桥的 timingPolicies 现在通过原 userConfigStore.readVerifiedField 读取私有配置的 investmentAssistantTimingApprovals。配置不从 HTTP 请求、生成器或当前内存任意字段获取。每次规则评价读取当前已验证配置，绑定稳定 principalId/systemId/identityRevision、精确规则指纹与版本；批准记录到期、撤销、错位、格式损坏、配置冲突均不提供许可。只把当前已批准用途的 maxAgeMs 交给原目录，不传批准详情、其他私有设置或凭据。

该字段只允许真正的策略审批权威在已有私有配置管理流程中提供，不由本专项伪造。现有通用设置接口未增加任意审批写入能力。原持久配置的真实性仍依赖原私有卷与授权操作；本读取器不证明审批文件摘要所指原始批准真实存在，也不代替独立来源、策略和风险审核。

记录结构（仅字段说明，不是可运行生产配置）：schemaVersion=1、ruleVersion=sha256:<精确规则指纹>、ruleSetVersion、principalId、systemId、identityRevision、policies；每个用途记录 status=approved 或 revoked、approvalRef=sha256:<原审批记录摘要>、approvedAt、validUntil、maxAgeMs。合法用途：report、news_digest、risk_alert、security_notice、system_alert。即时执行的15秒报价门禁及验证码原期限保留原规则，不在这里设置。历史研究使用原时点。不存在默认TTL或自动批准。缺批准记录则保持未批准。

验证：新增4个原生测试；包含原子持久化后的撤销/重启、选择性读取、外部修改冲突、实际 server 回调、身份和规则版本、非法及过期记录。未读取正式私有配置、未配置生产批准值，未正式部署，未真实外发。当前候选须取得自身正式 CI 结果。
