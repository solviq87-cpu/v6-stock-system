import hashlib,json,sys
from pathlib import Path
base=Path(sys.argv[1])/'docs/validation/digital-twin-20261211'
scope='original-rerun-gap-continuation-20261215'
inputs={}
def load(name):
 b=(base/name).read_bytes()
 inputs[name]=hashlib.sha256(b).hexdigest()
 return json.loads(b)
ledger=load('acceptance-80.json')
rows={r['id']:r for x in ledger['items'] for r in x['acceptanceConditions']}
ids=load(scope+'/TWO_BATCH_EXECUTION.json')['groups'][0]['ids']
existing={r['id']:r for r in load(scope+'/SUGGESTIONS.json')['rows']}
assert len(rows)==452 and len(set(ids))==len(ids)==29
# The source document of the earlier 54-item audit predates the PR's final integrations.
groups={
 'original-followup-learning-market-20261215/09j-independent/REVIEW-09j-and-exclusions.md':{
 '09.o':'原拒绝表为空。已登记者未封 50 次，不能代替真实门禁拒绝和原目标后效。',
 '09.r':'需同股当时异常行情、实际扫描决定和因果链。28 次晚登记只说明时钟晚。',
 '41.c':'原 194 个证券日中有 187 个封住，39 个次日晋级。新增留存路径仍无法证明历史未选决定。',
 '41.d':'旧市场未匹配和入选后收跌都不能作排除组。需原排除身份和同期限后效。',
 '44.a':'此前已有原因分类。新增记录区分发现途径，未取得当时明确未选的具体分支及原因。',
 '45.a':'缺真实风险或策略排除与同股实际结果的关联。原方法验证继承。',
 '45.b':'缺实际过滤组、同窗可比范围和后效，两日评分排序不代表过滤效果。',
 '80.i':'成功和失败的留存登记可继承，未选、正确拒绝缺关联身份。旧批次历史标注以当前原表为准。'},
 'next-original-relay-20261215/README.md':{
 '09.p':'75 条次日结果可核。7 对复登全跨版，缺同版、同目标、可比环境的退化证据。',
 '14.b':'同类同股可比复登 0 对，长期序列不能由跨版样本拼成。',
 '53.e':'缺可区分版本、输入、执行及环境变化的连续原策略结果。12 月 16 日仅影响三条接力。'},
 'original-research-paths-20261215/README.md':{
 '27.a':'既有 54 叶及附加规则身份已分列。原两环境 108 格 6 可见、102 未知，缺其余实际环境及同窗后效。',
 '28.a':'原 12 日供应商标签分层不能替代系统策略。需极端环境中的原决定、版本和可比结果。',
 '31.a':'原 4 体系各 2,500 条历史行均为未知。缺原指标、竞价、资金、行业、快照及 Python 日轮次。',
 '31.b':'46 项研究规则与附加路径已辨明，仍缺所需资金、财务、分钟、板块或评分的时点原件。',
 '51.a':'各叶缺共同截点下的单位、复权、版本及真实特征绑定。已有身份与指纹继承。',
 '51.b':'供数区间与实际可评区间须分开。各叶成熟日期、持有和估值期限没有足够共同交集。',
 '51.c':'已有基准字段，缺逐会话取值、版本、复权与各叶实际绑定。42.b 的市场涨停率不适用于全策略。',
 '51.d':'原共用执行模型可用。逐叶真实信号、证券状态、双边量价及费用约束不齐。'},
 'original-rerun-gap-continuation-20261215/README.md':{
 '32.j':'原 9,844 个价格标签仅属事后变动，缺信号日期、双边交易约束和费用冲击证据。',
 '40.a':'原 1,071 容量情景继承。缺同源同证券流通规模、前日量额、市场流动性与决策身份的实际联结。',
 '80.p':'候选已注册全部 17 个补跑键，保留消费和撤回。原 a–o 为 15 个产物，缺部分实际运行及可追溯原件。'},
 'volume-reference-replacement-20261213/independent-result.json':{
 '48.c':'三项有限替换继承。600050/432 的距离门槛独验差异仍在，仓库未含原 144,444 字节输入，无法断言浮点根因或有效性。',
 '48.e':'原单目标日三组配对均值下降，缺独立时期和同口径的无效或负贡献检验。未检出并不说明无效。'},
 'original-rerun-gap-continuation-20261215/fund-contract/REVIEW.md':{
 '49.b':'50 股资金方向可见，金额单位和原模型输入不齐。原概率公式不使用该字段，不能据此填零。'},
 'next-original-factor-20261215/README.md':{
 '49.d':'缺可用新闻正文、首次发布与实收、修订撤回及实际消费者有无新闻的两侧结果。',
 '49.e':'缺同股披露、实际取得、修订时钟和固定模型的有无报告对照。',
 '49.g':'缺当时适用知识快照及失效、撤回版本，未取得同消费者的有无经验对照。'},
 'next-original-relay-20261215/result.json':{
 '42.b':'新核算 33 条配对、5 个结果日。对同期市场差异可描述，缺同板型匹配基准和独立检验期。'}}
notes={k:(file,v) for file,group in groups.items() for k,v in group.items()}
assert set(notes)==set(ids)
out=[]
for k in ids:
 c=rows[k]
 assert c['requirement']==existing[k]['originalRequirement'] and c['verification']==('局部条件实验已实证；整条件未验收' if k=='40.a' else '未逐条件验收')
 file,note=notes[k]
 assert (base/file).is_file(),file
 out.append({**c,'originalOwner':existing[k]['originalOwnerUnchanged'],'reference':file,'finding':note})
print('|原编号|原句|现有证据和未满足部分|\n|---|---|---|')
for r in out: print('|{id}|{requirement}|{finding}|'.format(**r))
Path(__file__).with_name('conditions.json').write_text(json.dumps({'inputs':inputs,'count':len(out),'newlyAccepted':0,'conditions':out},ensure_ascii=False,indent=2)+'\n')
