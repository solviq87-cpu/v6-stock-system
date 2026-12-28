"""Trace existing C evidence without writing to #168 or grading other lines."""
import csv, json, re
from pathlib import Path
from hashlib import sha256

root = Path(__file__).resolve().parents[3]
archive = root / 'docs/validation'
evidence = archive / 'fayo-c'
source = archive / 'fayo-1151-open-214.md'
index = archive / 'fayo-1151-evidence/index.json'
# Only the dated snapshot. Do not infer that later ledger changes are absent.
removed = 'SYS49 UI04 41.c 41.d 44.a 45.a C12 UI13 SYS50 42.b 80.i UI03 FD187 FD205'.split()
ledger = 'https://github.com/solviq87-cpu/v6-stock-system/issues/168'
with (archive / 'fayo-168-20261217/items.csv').open(encoding='utf-8-sig', newline='') as f:
    items = {row['编号']:row['独立验收对象'] for row in csv.DictReader(f)}
original = re.findall(r'^\| `([^`]+)` \|', source.read_text(), flags=re.MULTILINE)
assert len(items)==1229 and len(original)==len(set(original))==214 and set(original)<=items.keys()
assert len(removed)==len(set(removed))==14 and set(removed)<=set(original)
outstanding = set(original)-set(removed)
inherited = json.loads(index.read_bytes())['items']
rows = {}
def bind(ids, paths, limit):
    for key in ids.split():
        assert key in outstanding and key not in rows, key
        refs = paths.split()
        for ref in refs:
            assert (evidence / ref).is_file(), ref
        rows[key] = dict(original=items[key], priorEvidenceKey=key if key in inherited else None,
                         evidence=refs, missing=limit)
bind('14.b 30.g','strategy/continuity.md','实际跨日推荐和失效身份、同版原信号与完整恢复窗口')
bind('30.d 30.f','strategy/continuity.md inherited.md','逐日板块归属、核心股名单和当时策略版本，不能用当前归属反推')
bind('53.e 09.p STR13','shadow/README.md cooldown/README.md vertical/README.md','独立样本与同版真实衰减、冷却、恢复。输入漂移及历史模拟不足以判定')
bind('EV09 EV10 FN101','inherited.md','原池训练档、历史批次差集和可核的模型环境')
bind('FN095','adaptive/README.md http/README.md','原时点行业、指数、权重与学习回执。纯股票行情不能补充缺失上下文')
bind('09.r STR01 EV04 FN103','inherited.md integration/README.md','原时点全量条件、遗漏和排除记录。单次原榜无法证明长期命中准确性')
bind('11.b 28.a 40.a 45.b','strategy/exposure.md catalog-strategy/README.md','同版真实信号、原市场广度与独立对照，单条件反例不外推')
bind('21.b 25.a STR04','strategy/README.md catalog-strategy/README.md shadow/README.md','同窗指数、真实分层和市场状态。样本池涨跌分层仅用于敏感性检查')
bind('22.b','catalog-factor/README.md inherited.md','原弱反弹等分类的 QS 定义、冻结基线和独立条件，不能自定阈值')
bind('27.a 31.a 31.b 51.a 51.b 51.c 51.d STR05 C20 FN011 FN115 FN116','catalog-strategy/README.md strategy/README.md','相同可成交截面、原家族与独立窗口。仅能比较可估子集，缺失来源不补分')
bind('STR06 FN104 FN106 FN109 32.j','cost/README.md limits/README.md strategy/README.md','历史证券身份与完整公司行动、可成交正例和真实盘口，原价回放不能代签')
bind('STR08','adaptive/README.md pairs/README.md shadow/README.md factors/training.md cooldown/README.md','当时实际收件、来源版本与完整时钟')
bind('STR10','cost/README.md trials/README.md cooldown/README.md','完整事前冻结、全部试验与选择记录和独立未查看样本')
bind('48.c 48.e FN093','catalog-factor/README.md catalog-factor/training.md factors/ablation.md vertical/README.md','合规元数据、独立证券与时期、足量净成本增益和稳定性')
bind('49.b 49.d 49.e 49.g','pairs/README.md','原时点授权来源和当时可知的同一对预测、后效与版本')
bind('FN096 REPORT06','cost/README.md http/README.md','适用真实成本、数据使用口径及原日程下的成交证据')
bind('C23 FN099','shadow/README.md trials/README.md purification/README.md vertical/README.md','真实冻结、独立目标日、持久化档案和审批。历史回放非真实训练')
bind('C37 STR12 FLOW09 FLOW10 REVIEW09 REVIEW10 REVIEW11','shadow/README.md vertical/README.md inherited.md','实际跨日同一决策标识、各期限自然成熟与到账，研究队列不能补原始发布链')
bind('SYS46','cooldown/README.md trials/README.md vertical/README.md','前向 60 个真实交易日、完整事前档案、独立试验及审批')
print(json.dumps(dict(ledger=ledger, ledgerReadVersion='2026-12-28T04:56:03Z', ledgerTotal=len(items),
                      repositorySnapshot=sha256(source.read_bytes()).hexdigest(),
                      priorIndex=sha256(index.read_bytes()).hexdigest(), removedAfter214=removed,
                      openAtRead=len(outstanding), scope='仅作 C 线证据关联，不签收，不改总账。原证据键对应 fayo-1151-evidence/index.json 的 items。',
                      linked=len(rows), rows={k:rows[k] for k in original if k in rows}),ensure_ascii=False,indent=2))
