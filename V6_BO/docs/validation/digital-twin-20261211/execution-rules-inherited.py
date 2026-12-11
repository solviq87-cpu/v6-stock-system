#!/usr/bin/env python3
"""Inherited execution-rule evidence only: read Git and saved exact pass lines.
No JavaScript, account, market, network or experiment invocation.
"""
import argparse,ast,datetime,hashlib,json,re,subprocess
from pathlib import Path
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[3]
BASE='e10ffff165ddfa5db4e9c57930ea8613c149f957'
FF='ff0cf4b33c2ff7279821694e2d90ab623d9d20a6'
PASSED=Path('/workspace/scratch/e10-main-passed-lines.txt')
OUT=HERE/'execution-rules-inherited.json';MD=HERE/'execution-rules-inherited.md'
TESTS=['strategy-portfolio-lab','strategy-portfolio-daily-state','strategy-portfolio-opening-limits','strategy-portfolio-liquidity',
 'paper-application-service','paper-account-ledger','dated-fees-common-risk','ledger-opening-limit-causality',
 'phase4-execution-limit-integrity','a-share-price-limit-b','daily-execution-bounds','corporate-settlements',
 'portfolio-risk-linkage','calendar-contract-reuse','historical-execution-price-basis','stage4-paper-account-http','stage4-account-g08-recovery-http','fayo-a-trading-fee-integrity']
SOURCES=['core/strategy-portfolio-lab','core/unified-strategy-project','core/paper-replay','core/paper-session','core/execution-risk',
 'core/trading-calendar','core/paper-application-service','core/paper-account-ledger','core/trading-fees','strategy/historical-session',
 'strategy/position-ledger-backtest','strategy/research-v2-position-ledger-backtest','core/a-share-price-limit','core/corporate-settlements',
 'core/common-entry-risk','core/portfolio-risk-gate','core/paper-order-state-machine','core/paper-fill-evidence']
def sha(b):return hashlib.sha256(b).hexdigest()
def git(*args):return subprocess.check_output(['git',*args],cwd=ROOT)
def body(commit,path):return git('show',commit+':'+path)
def bind(commit,path):
 b=body(commit,path);return {'commit':commit,'path':path,'bytes':len(b),'sha256':sha(b),'gitBlob':git('rev-parse',commit+':'+path).decode().strip()}
CONTROLS=[
 {'id':'t-plus-one','items':['36.a','39'],'sources':['core/strategy-portfolio-lab','core/paper-account-ledger','core/paper-application-service'],
  'tests':['strategy-portfolio-lab','paper-account-ledger','paper-application-service','stage4-paper-account-http'],
  'verifiedAssertion':'原14452：31日收盘pass→32日开盘买→33日卖，unknown不交易；9218/9246：同日卖拒绝且文件不变，次日卖账实守恒；14081：原HTTP多日批次/冻结可卖数量。',
  'reusable':'t收盘→下一所给session开盘、普通购买批次T+1与卖出预留为已有控制。',
  'notCovered':'fixture自然日期不是认证交易日历；不是全证券T+0/T+1制度表；没有真实券商撮合。'},
 {'id':'limit-nonfill','items':['36.b','12','13'], 'sources':['strategy/historical-session','core/strategy-portfolio-lab','core/paper-application-service'],
  'tests':['strategy-portfolio-opening-limits','ledger-opening-limit-causality','phase4-execution-limit-integrity','stage4-paper-account-http'],
  'verifiedAssertion':'14472/14473及原ledger opening测试：买入开盘触上限、卖出开盘触下限即阻止，盘中后来解锁不补造开盘成交；9876–79：无效相反侧/矛盾限价和越界开盘拒绝；14081真实HTTP拒绝上界quote且文件不变。',
  'reusable':'已有严格的不可成交拒绝路径，低于/高于相应界内的纸面委托仍走原模型。',
  'notCovered':'现代手工fill对两个边界均拒绝，是保守限制；日线模型只限对应买/卖方向。都没有盘口队列、排队份额/撤单和千股涨跌停真实覆盖。'},
 {'id':'historical-status','items':['36.c','39'], 'sources':['strategy/historical-session','core/strategy-portfolio-lab'],
  'tests':['strategy-portfolio-daily-state','strategy-portfolio-lab','daily-execution-bounds'],
  'verifiedAssertion':'14448–51：逐日ST/停牌状态优先，显式null不借当前宽松值；历史停牌阻止退出，原持仓保留至下一可交易session；2172/14454保留受阻头寸。',
  'reusable':'历史状态拒绝/受阻续持，不把无法卖出变成已退出。',
  'notCovered':'缺省旧状态仍有未认证stock级fallback；不能拿今天ST、停牌或名称认证过去，也不能凭零量自行认定真实停牌。'},
 {'id':'security-and-special-session','items':['36.d','36.h'], 'sources':['strategy/historical-session','core/a-share-price-limit','core/trading-fees','core/paper-application-service'],
  'tests':['strategy-portfolio-opening-limits','phase4-execution-limit-integrity','a-share-price-limit-b'],
  'verifiedAssertion':'14475/9886：noPriceLimit或ipoNoLimit明确unsupported；17–20：B02整数分/制度日期/板块边界测试；historical-session只导入roundToTickCents/minimumChangeApplies，并保留caller百分比。',
  'reusable':'明确特殊无涨跌幅日不能进入有限限价模型；实际给定日期/证券制度和分价可复用原边界函数。',
  'notCovered':'B02率表测试不是回放完整消费证明；历史默认main10/chinext20/star20/bse30与ST5并非完整逐时期规则。现代服务仅原100/科创最小200股范围，native全局lotSize默认100；不认证基金、ETF、转债、所有证券或IPO特殊撮合。'},
 {'id':'fees','items':['36.e'], 'sources':['core/trading-fees','core/paper-application-service','core/strategy-portfolio-lab'],
  'tests':['dated-fees-common-risk','fayo-a-trading-fee-integrity','strategy-portfolio-lab','stage4-account-g08-recovery-http'],
  'verifiedAssertion':'2337/2340/2343：生效边界、最低佣金、转让费、版本证据与原研究ledger实际接线；14460：佣金进入可买数量；14027：重启/跨日按原费率版本累计，旧事件不改；原fee完整性测试拒绝虚假先前费用抵扣。',
  'reusable':'tradingFees/maxAffordableQuantity、现代权威服务配置和历史版本冻结可直接复用，费率knownAt晚于当日开盘会拒绝。',
  'notCovered':'测试费率为fixture，不是已认证券商/历史法定完整费率；无schedule仍用明确默认。参数存在不等于合法费率已取得。'},
 {'id':'slippage','items':['36.f'], 'sources':['core/strategy-portfolio-lab','strategy/position-ledger-backtest','core/paper-replay'],
  'tests':['strategy-portfolio-opening-limits','daily-execution-bounds'],
  'verifiedAssertion':'14476/2171：原开盘价±slippageBps后夹到已给涨跌停边界，保存executionCertified=false；非观测到的逐单滑点。',
  'reusable':'可做预声明费用/滑点参数敏感性，保原不可成交开盘拒绝。',
  'notCovered':'夹到边界价格不证明可排队成交；没有盘口冲击/实际成交校准；现代手工服务按核验quote成交而不是另估一套slippage模型。'},
 {'id':'capacity','items':['36.g','12','13'], 'sources':['core/execution-risk','core/strategy-portfolio-lab','core/paper-application-service'],
  'tests':['strategy-portfolio-liquidity','phase4-execution-limit-integrity','paper-application-service'],
  'verifiedAssertion':'14461–71：前日股数参与率、显式unknown单位拒绝、小于一手拒绝、部分退出成本/现金守恒、按成交片段收最低佣金及费用不得透支；9244：同日容量已用量不能再次fill。',
  'reusable':'日线executionCapacity为逐委托前日近似；现代服务按当前quote股数量及本账户同日同证券已成交累计量限制部分fill。原CAPACITY研究1071行已完成，只引用不重算。',
  'notCovered':'未配置参与率时日线原数量保持，不代表实际足量；无amount的成交额门禁是未知/不足。前日量不保证次日成交，现代quote也非订单簿或全市场容量。'},
 {'id':'risk-exit','items':['39','36.a','36.b','36.c'], 'sources':['core/strategy-portfolio-lab','core/paper-replay','core/portfolio-risk-gate','core/common-entry-risk'],
  'tests':['portfolio-risk-linkage','strategy-portfolio-daily-state','strategy-portfolio-liquidity','dated-fees-common-risk'],
  'verifiedAssertion':'原风险链接测试修改同日未来价格不改先前订单，回撤/日亏暂停仅读前收；2338/2341/2342包含pending、缺估值拒绝、fill重核和前日风险时点；原停牌/限价/容量受阻不删除持仓。',
  'reusable':'native固定一session持有，前收触止损只改变退出reason，仍须下一开盘通过成交约束；legacy另有前收止损或不在picks的再平衡；现代卖出保T+1且不被新增买入门禁阻断。',
  'notCovered':'native不是可配置全套持有期/技术/板块退出策略；停止新买不等于已清仓；分钟突然跳水/通知延迟、真实强平、实际退出效果未证明。'},
 {'id':'calendar-and-basis','items':['36','39'], 'sources':['core/trading-calendar','strategy/position-ledger-backtest','core/paper-application-service'],
  'tests':['calendar-contract-reuse','historical-execution-price-basis','paper-application-service'],
  'verifiedAssertion':'createTradingCalendar严格覆盖每个自然日并assertDates校验连续open sessions；calendar-contract-reuse测试拒绝非法日期；9247原服务缺日历或过期quote无写入；原price-basis测试禁止复权价进入成交/权益。',
  'reusable':'明确日历+未复权执行价+状态占位可准备日线规则输入；现代服务必须calendar.isOpen，日线ledger可声明tradingDates。',
  'notCovered':'calendar元数据verifiedExternal=false；assertDates逻辑存在并非本包已额外实跑所有日历条件。native仅validateDataset日期同形，不自动接入完整交易所日历；fixture自然日期不可认证交易日。'},
 {'id':'settlements-and-http','items':['36','39'], 'sources':['core/corporate-settlements','core/paper-application-service','core/paper-account-ledger','core/strategy-portfolio-lab'],
  'tests':['corporate-settlements','stage4-paper-account-http','stage4-account-g08-recovery-http'],
  'verifiedAssertion':'2094–97/2100：现金/送股不同到期、FIFO成本、配股/退市、已授权送股可卖日、零股必须清全仓且不绕T+1；14081真实原HTTP跨日多批费用/预留/权益/零股守恒；14027原full server重启保旧事件与仅到账权益。',
  'reusable':'现代createPaperApplicationService与applyResearchSettlements可直接接原证据；native要求四体系分别结算数组，不能把共享结算借给独立账户。',
  'notCovered':'imported/fixture是测试输入标签，不等于外部已认证公司行为；有接线不代表已有合法完整历史事件及实际到账凭据。'}]

def render(d):
 out=['# 原36/39及12/13：继承已有成交规则证据','',
 '本包只读固定e10源码和原准确CI通过行，没有运行JS、账户、市场、交易或新实验。现有日线规则控制可直接继承，不因千股/分钟数据不足而停掉其工程验收；本包不签真实成交、全证券类型或千股极端行情。','',
 '|规则|已有实际断言/可复用位置|未覆盖边界|','|---|---|---|']
 for c in d['controls']:out.append('|'+c['id']+'|'+c['verifiedAssertion']+' '+c['reusable']+'|'+c['notCovered']+'|')
 out+=['','三条原入口必须分开：','',
 '- `core/unified-strategy-project.runUnifiedStrategyProject(history,options)`原生信号→`strategy-portfolio-lab.replayStrategyPortfolios(history,signals,{config})`四隔离账户；正式pass才做下一所给session开盘纸面委托，版本与输入冻结原合同保持。',
 '- `core/paper-application-service.createPaperApplicationService({file,clock,calendar,...})`原现代权威服务，submit/fill/settle/configure/reconcile复用原订单状态机、ledger、费用与结算。真正业务调用需保原权限、私有文件、日历、时钟和证据合同，本材料不授权真实账户或生产操作。',
 '- `core/paper-replay.replayPaperAccount(history,settings)`和`core/paper-session`是legacy日线有限模型。session会冻结feeSchedules/settlements上下文，但replay核心实际仍用固定feeBps/sellTaxBps、简化corporateAction，不完整消费逐日feeSchedules/settlements；不能据字段存在签真实费用/权益。原position-ledger/research-v2 ledger已可消费显式feeSchedules/settlements，不需重造引擎。','',
 '历史状态、逐日限价、当时可知时间、未复权执行价、交易日历、金额/股数单位与合法来源仍须独立备齐。已有120根600000归档可复用既有容量/价格研究，不具有当日排队、历史状态、完整日历或成熟真实成交样本。没有数据不等于规则工程控制不存在，也不允许用当前名称/名册或未来状态补回历史。','',
 '核查采用18份测试和18份源码身份及选中literal通过行；不是运行依赖闭包或所有动态/嵌套测试的穷举。B02制度表单元测试与historical-session实际接线分开记录，不能把其10/20/30或日期测试当所有证券规则均被回放消费。旧position-ledger脚本断言未另冒成新增测试；所有本包通过行均原CI身份。','',
 '原CI为e10后端15331/15331、0失败/取消/跳过，证据引用ff0固定integration-1010-merged.json；这里只继承选中准确行，不独立认证远端完整日志或冒成新跑。源/测试Git blob与SHA、原行号/正文、ff0回执均见JSON；最新工作树可合法推进，不要求它永远与旧源码相同。','',
 '原12/13尚缺千股同时涨跌停/连续锁定/排队、全市场历史身份与成交条件；原36尚缺全证券及特殊规则、真实费用和执行校准；原39尚缺多数退出假设的独立成熟历史效果。只能登记已有局部规则控制与有限案例，不能认定全部条款完成。正式策略、费用、风险门禁、API/UI及生产接线仍归原C/A/D/OPS owner。','',
 '`python3 V6_BO/docs/validation/digital-twin-20261211/execution-rules-inherited.py --check`只核保存JSON/MD、固定Git与已保存原通过行，不运行JS或账户；若scratch原摘录不存在，只报告其不可重读，保存的选中原文仍保留。缺Git对象即失败，不改旧SHA。未新增费用、网络、模型、平台、registry/rootdocs或生产更改。','']
 return '\n'.join(out)

def write():
 assert not OUT.exists() and not MD.exists(),'evidence cannot be overwritten'
 raw=PASSED.read_bytes();lines=raw.decode().splitlines();passed={}
 for n,line in enumerate(lines,1):
  if line.startswith('ok ') and ' - ' in line:passed.setdefault(line.split(' - ',1)[1],[]).append({'extractLine':n,'verbatim':line})
 tests=[]
 for name in TESTS:
  path='V6_BO/tests/'+name+'.test.js';row=bind(BASE,path);text=body(BASE,path).decode();titles=[]
  for m in re.finditer(r'''\btest\(\s*('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")\s*,''',text):
   title=ast.literal_eval(m.group(1));assert title in passed,(path,title);titles.append({'title':title,'exactPassLines':passed[title]})
  assert titles;row['literalTestBindings']=titles;row['limits']='literal declarations only; no new test execution or dynamic/nested exhaustive claim';tests.append(row)
 reference=bind(FF,'V6_BO/docs/validation/digital-twin-20261211/integration-1010-merged.json')
 original_backend=json.loads(body(reference['commit'],reference['path']))['backend']
 assert original_backend['tests']==original_backend['passed']==15331 and original_backend['failed']==original_backend['cancelled']==original_backend['skipped']==0
 capacity_refs=[bind('38b8ec13883fd9f8df035f564a47698254d2c050','V6_BO/docs/validation/digital-twin-20261211/'+p) for p in ['CAPACITY.md','capacity-result.json','capacity-independent.json']]
 d={'schemaVersion':1,'kind':'inherited-execution-rules-source-and-original-CI-no-new-experiment','createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),
 'originalItems':[36,39,12,13],'testedCommit':BASE,'canonicalLedger':'https://github.com/solviq87-cpu/v6-stock-system/issues/168',
 'testBindings':tests,'sourceBindings':[bind(BASE,'V6_BO/src/'+p+'.js') for p in SOURCES],'referenceBindings':[reference,*capacity_refs],
 'ci':{'jobUrl':'https://github.com/solviq87-cpu/v6-stock-system/actions/runs/48746821447/job/149852928363','originalTests':15331,'originalPassed':15331,'failed':0,'cancelled':0,'skipped':0,
 'originalBackendTotals':original_backend,'passedExtractPath':str(PASSED),'passedExtractSha256':sha(raw),'selectedLiteralTitles':sum(len(x['literalTestBindings']) for x in tests),
 'limitations':'selected original literal pass lines plus fixed ff0 receipt; not fresh CI or independent authentication of full remote log'},
 'controls':CONTROLS,'binderPreflight':{'exitCode':1,'evidenceFilesCreated':False,'newNodeOrMarketRuns':0,
  'cause':'literal title extractor also consumed a dynamic test title prefix; exact pass lookup rejected G08 original HTTP reads before writing evidence',
  'errorRecording':'transcribed tool-return AssertionError, not captured raw stderr',
  'oldToolSha256':'b7f7d7cbbd8ecbf49931aa13fe7c83052cfc64853776483ee5d98d385aa3f979',
  'oldToolPrivateGzipSha256':'54a95ae9b5f4db797a46a5af55b1f3cb0df1a65d6d6024dee88f2278f1cf2f35',
  'repair':'only bind a literal followed by comma; dynamic cases remain uncounted, not fabricated pass lines'},
 'coreRulesChanged':False,'parametersChanged':False,'newNodeRuns':0,'newMarketCalculations':0,'newAccountOrTradingRuns':0,
 'realFillCertified':False,'fullSecuritiesCoverageCertified':False,'thousandLimitScenarioCertified':False,'newMatureEffectSamples':0,'canTrade':False,'canNotify':False,
 'checkerSha256':sha(Path(__file__).read_bytes())}
 markdown=render(d);d['markdownSha256']=sha(markdown.encode())
 with OUT.open('x',encoding='utf8') as f:json.dump(d,f,ensure_ascii=False,indent=2);f.write('\n')
 with MD.open('x',encoding='utf8') as f:f.write(markdown)
 print(json.dumps({'operation':'saved-inherited-identities-only','testFiles':len(tests),'sourceFiles':len(SOURCES),'literalTitles':d['ci']['selectedLiteralTitles'],'newNodeRuns':0,'newExperiments':0}))

def check():
 d=json.loads(OUT.read_text());assert d['checkerSha256']==sha(Path(__file__).read_bytes())
 for row in d['testBindings']+d['sourceBindings']+d['referenceBindings']:assert {k:row[k] for k in ['commit','path','bytes','sha256','gitBlob']}==bind(row['commit'],row['path'])
 for row in d['testBindings']:
  text=body(row['commit'],row['path']).decode()
  for item in row['literalTestBindings']:assert item['title'] in text or item['title'].replace("'","\\'") in text
 assert MD.read_text()==render(d) and sha(MD.read_bytes())==d['markdownSha256']
 available=PASSED.exists()
 if available:
  raw=PASSED.read_bytes();assert sha(raw)==d['ci']['passedExtractSha256'];lines=raw.decode().splitlines()
  for row in d['testBindings']:
   for item in row['literalTestBindings']:
    for x in item['exactPassLines']:assert lines[x['extractLine']-1]==x['verbatim'] and x['verbatim'].split(' - ',1)[1]==item['title']
 print(json.dumps({'status':'fixed-Git-and-saved-CI-bindings-matched','originalPassedExtractAvailable':available,'newNodeRuns':0,'newAccountOrTradingRuns':0,'newExperiments':0}))
if __name__=='__main__':
 p=argparse.ArgumentParser();g=p.add_mutually_exclusive_group(required=True);g.add_argument('--write',action='store_true');g.add_argument('--check',action='store_true');a=p.parse_args();write() if a.write else check()
