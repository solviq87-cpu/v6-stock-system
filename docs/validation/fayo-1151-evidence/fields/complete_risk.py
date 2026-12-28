"""FN096/STR06 control: the original form, worker and append-only research API.
The 40 dated simulated bars and one opt-in GPT snapshot are isolated arithmetic
controls. No live provider, real-account order, delivery or return is assessed.
"""
from pair import *

source_files=['server.js','public/nova/research.js','src/server/research-worker.js',
 'src/core/complete-workbench.js','src/core/historical-validation.js','src/core/paper-session.js',
 'src/core/paper-replay.js','src/core/strategy-portfolio-lab.js','src/core/research-validation-suite.js',
 'src/strategy/cost-stress.js','src/core/common-entry-risk.js','tests/workbench-cost-stress-fixture.mjs']
generator="""
import {factorHistory,require} from './tests/workbench-cost-stress-fixture.mjs';
const history=factorHistory(),stock=history.stocks[0],date=stock.bars[31].date;
const fields=new Set(require('../strategies/a-share-strategy-pack.json').strategies.flatMap(s=>s.rules.map(x=>x.field)));
const gptSnapshot=Object.fromEntries([...fields].map(x=>[x,x==='riskScore'?0:95]));
const market={breadthScore:95,indexTrendScore:95,marketVolumeScore:95,riskScore:0,volatilityScore:5,sentimentScore:90};
const snapshots={['000001/'+date]:{symbol:'000001',observedThrough:date,gptSnapshotObservedThrough:date,gptSnapshot,marketObservedThrough:date,market}};
const p={history,snapshots,includeStrategyComparison:true,includeCostStress:true};
p.includeMultiWindowValidation=true;p.multiWindowOptions={windows:1,testDays:9,gapDays:1};
console.log(JSON.stringify({p,extra:factorHistory(.4,41)}));
"""
fixture=json.loads(subprocess.check_output(['node','--input-type=module','-e',generator],cwd=ROOT))
template=fixture['p']
history=template['history']
policy={'version':'single-1-percent','maxPositionPct':1}
fees=[dict(version='first',effectiveFrom=history['stocks'][0]['bars'][0]['date'],
 knownAt='2024-12-01T00:00:00Z',source='isolated-research-fixture',feeBps=18,minFee=88,sellTaxBps=5,transferBps=1)]
cases=dict(baseline={},policy=dict(riskPolicy=policy),turnover=dict(minPriorTurnover=10000000000),
 participation=dict(maxParticipationPct=0.001),fees=dict(feeSchedules=fees),sizing=dict(maxPositionPct=1))
out=dict(sha=sha,source=instrument(source_files),scope='Isolated FN096/STR06. Existing simulated 40-bar fixture, one synthetic GPT snapshot. No live execution.',views=[],issues=[])
endpoint=base+'/api/research/complete-run'
account=base+'/api/research/paper-account'
def row(item):
 return {k:v for k,v in item.items() if k in ('side','reason','date','day','status','qty','price','amount','fees','entryRisk')}
def condensed(r):
 paper=r['paper']
 native=r['strategyComparison'].get('executionEvidence',{}).get('systems',{}).get('gpt',{})
 stress=r['costStress']
 multi=r['multiWindowValidation']
 return dict(backtestClosed=r['backtest']['metrics']['closedTrades'],backtestFirst=row(r['backtest']['orders'][0]) if r['backtest']['orders'] else None,
  stressClosed=[s['metrics']['closedTrades'] for s in stress.get('scenarios',[])],
  windowClosed=[f['baseline']['closedTrades'] for f in multi.get('folds',[])],
  paperFirst=row(paper['orders'][0]) if paper.get('orders') else None,
  paperBuys=[row(x) for x in paper['orders'] if x['side']=='buy' and x['status']=='filled'],
  nativeFirst=row(native['orders'][0]) if native.get('orders') else None,
  nativeBuys=[row(x) for x in native.get('fills',[]) if x['side']=='buy'],
  comparisonStatus=r['strategyComparison'].get('status'),stressStatus=stress.get('status'),windowStatus=multi.get('status'),
  nativeVerdict=r['strategies']['details'][31]['results']['gpt']['verdict'],
  paperRisk=paper['config'].get('riskPolicy'),
  nativeRisk=r['strategyComparison'].get('executionEvidence',{}).get('config',{}).get('riskPolicy'))
def issue(label,problem):out['issues'].append([label,problem])
def check(label,s):
 assert s['nativeVerdict']=='pass'
 if label=='baseline':
  assert s['paperBuys'] and s['nativeBuys'] and s['backtestClosed']>0 and all(s['stressClosed']) and all(s['windowClosed'])
 elif label=='fees':
  for key in ['paperBuys','nativeBuys']:
   if not s[key] or s[key][0]['fees']<88:issue(label,key+' missing dated minimum commission')
 else:
  for key in ['backtestClosed','paperBuys','nativeBuys']:
   if s[key]:issue(label,key+' not blocked')
  for key in ['stressClosed','windowClosed']:
   if any(s[key]):issue(label,key+' not blocked')
def save():
 record('fn096-risk-'+sha[:8]+'.json',out)
with pair() as (pc,phone,w,restart,retired):
 for page in (pc,phone):
  width=page.viewport_size['width']
  view={'width':width,'cases':[]}
  out['views'].append(view)
  page.emulate_media(reduced_motion='reduce')
  visit(page)
  expect(page.locator('#bootStatus')).to_have_count(0,timeout=25000)
  menu(page,'[data-go=more]')
  click(page,page.locator('[data-catalog=C30]'))
  link=page.locator('[href="/nova/index.html#/lab/backtest"]:visible').first
  click(page,link)
  bench=page.locator('.fy-signal-research-bench').filter(has=page.get_by_role('heading',name='历史实验',exact=True))
  action=bench.get_by_role('button',name='运行完整实验',exact=True)
  expect(action).to_be_enabled(timeout=25000)
  click(page,bench.get_by_text('补充自己的历史资料（可选）',exact=True))
  click(page,bench.get_by_text('或粘贴完整证据',exact=True))
  def consent(dialog):
   if dialog.type=='confirm' and dialog.message=='确认启动完整实验任务？仅执行研究，不触发交易或通知。':
    dialog.accept()
   else:
    dialog.dismiss()
    raise AssertionError('unexpected dialog')
  page.on('dialog',consent)
  upload=bench.locator('textarea')
  output=bench.locator('.fy-signal-research-output')
  for label,overrides in cases.items():
   if width==390 and label not in ('baseline','policy'):continue
   payload=dict(template,history=dict(history,**overrides))
   upload.fill(json.dumps(payload,ensure_ascii=False,separators=(',',':')))
   with page.expect_response(lambda r:r.url==endpoint and r.request.method=='POST',timeout=40000) as reply:click(page,action)
   http=reply.value
   assert http.request.post_data_json['history']==payload['history'] and http.request.post_data_json['snapshots']==payload['snapshots']
   assert 'no-store' in http.headers.get('cache-control','')
   body=http.json()
   assert http.status==200 and body.get('ok') is True,(http.status,body.get('error'))
   result=body['result']
   assert result['paper']['canTrade'] is result['paper']['verifiedLive'] is False
   s=condensed(result)
   expect(action).to_be_enabled(timeout=16000)
   expect(output).to_contain_text('历史研究指标',timeout=16000)
   view['cases'].append(dict(name=label,http=http.status,submitted=overrides,
    inputSha256=hashlib.sha256(http.request.post_data.encode()).hexdigest(),**s))
   check(label,s)
   print(width,label,s['backtestClosed'],len(s['paperBuys']),len(s['nativeBuys']),s['stressClosed'],s['windowClosed'],flush=True)
   save()
 # Use the same disposable user's research API for an append of one additional
 # day. A changed risk contract may not retroactively rewrite the first 40.
 def post(payload):
  return pc.evaluate("""async ([url,data])=>{
   const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+localStorage.getItem('qd_device')},body:JSON.stringify(data)});
   const b=await r.json();
   return {http:r.status,ok:b.ok,updated:b.updated,revision:b.account?.revision,error:b.error,historyHash:b.report?.fingerprint,
     buyFills:b.report?.orders.filter(x=>x.side==='buy'&&x.status==='filled').length};
  }""",[account,payload])
 key='isolated_policy'
 rows=out['append']=[]
 for step,h in [('create',dict(history,riskPolicy=policy)),('drop-original-policy',fixture['extra']),
                 ('read-back',None),('retain-original-policy',dict(fixture['extra'],riskPolicy=policy)),('final-read',None)]:
  r=post(dict(action='read',accountId=key) if not h else dict(action='append',accountId=key,history=h))
  rows.append(dict(step=step,**r));print(step,r,flush=True);save()
 assert rows[0]['ok'] and rows[2]['ok']
 if rows[1]['ok'] or rows[2]['historyHash']!=rows[0]['historyHash']:issue('append','original policy removable on extension')
 if not rows[3]['ok'] or rows[3].get('historyHash')!=rows[4].get('historyHash'):issue('append','original policy extension failed')
 if any(r.get('buyFills') for r in rows):issue('append','paper fills over policy limit')
 save()
if out['issues']:
 print(out['issues'])
 raise SystemExit(1)
