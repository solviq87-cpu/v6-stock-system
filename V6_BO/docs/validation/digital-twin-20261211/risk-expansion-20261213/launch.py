#!/usr/bin/env python3
"""Static preparation only by default; one reviewed group requires --run and a new approval."""
from pathlib import Path
import argparse,datetime,hashlib,json,os,resource,signal,stat,subprocess,time
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[4]
BASE='a5f3dbe2d95dc6267fb2af265c7d7649745e7e8d'
LABEL_SOURCE='93bb569c64319265bb8d5d9d9bae6c44892d5704'
CODES=['600050','600276','600519','601012']
PLAN=HERE/'plan.json'
CHILD=HERE/'study.cjs'
WRAPPER=ROOT/'V6_BO/tests/helpers/deny-network-connect.py'
RUN_ID='reviewed-once-risk-four-stock-20261213'
SOURCES=['V6_BO/docs/validation/digital-twin-20261211/risk-pattern-window.cjs','V6_BO/docs/validation/digital-twin-20261211/daily-archive-study.cjs','V6_BO/analysis.js','V6_BO/src/strategy/a-share-patterns.js','V6_BO/src/strategy/feed-quality.js','V6_BO/src/strategy/kline-bar-validation.js','V6_BO/src/strategy/historical-indicators.js','V6_BO/src/core/history-receipt-projection.js','V6_BO/src/core/public-stock-history.js','V6_BO/src/core/bounded-evidence-json.js','V6_BO/src/core/native-strategy-experiment.js','V6_BO/tests/helpers/deny-network-connect.py','V6_BO/config/data-source-catalog.json']
sha=lambda b:hashlib.sha256(b).hexdigest()
def file_sha(p):
 h=hashlib.sha256()
 with p.open('rb') as f:
  for block in iter(lambda:f.read(1024*1024),b''):h.update(block)
 return h.hexdigest()
def identity(p):
 b=p.read_bytes();return {'path':str(p.relative_to(ROOT)),'bytes':len(b),'sha256':sha(b)}
def save(path,value):
 with path.open('x',encoding='utf-8') as f:json.dump(value,f,ensure_ascii=False,indent=2);f.write('\n')
 os.chmod(path,0o600)
def private_file(p,maximum):
 assert p.is_absolute()
 st=p.lstat();assert stat.S_ISREG(st.st_mode) and not stat.S_ISLNK(st.st_mode) and st.st_mode&0o777==0o600 and 0<st.st_size<=maximum
 raw=p.read_bytes();assert len(raw)<=maximum;return raw
def prepare(args):
 assert not PLAN.exists(),'O_EXCL: static plan already frozen'
 assert args.node and args.input_root and args.label_root and args.arithmetic_root
 sources=[]
 for path in SOURCES:
  fixed=subprocess.check_output(['git','show',BASE+':'+path],cwd=ROOT);actual=(ROOT/path).read_bytes();assert fixed==actual,path
  sources.append({**identity(ROOT/path),'gitBase':BASE,'gitBlob':subprocess.check_output(['git','rev-parse',BASE+':'+path],cwd=ROOT,text=True).strip()})
 inputs=[]
 for code in CODES:
  ib=private_file(args.input_root/(code+'.json'),30*1024*1024);lb=private_file(args.label_root/code/'result.json',30*1024*1024);ab=private_file(args.arithmetic_root/(code+'-receipt.json'),1024*1024)
  d=json.loads(ib);l=json.loads(lb);a=json.loads(ab)
  assert d['stock']['symbol']==l['plan']['symbol']==code and l['plan']['sourceCommit']==LABEL_SOURCE and a['symbol']==code
  assert l['plan']['inputReceiptSha256']==sha(ib)==a['inputReceiptSha256'] and l['plan']['providerRawSha256']==d['rawHash']==a['inputRawSha256'] and sha(lb)==a['originalPrivateResultSha256']
  assert a['status']=='matched' and a['mismatchCount']==0 and a['independentPredicateVerification'] is False
  assert len(d['stock']['bars'])==len(l['rows'])==500 and l['plan']['firstKnownAt']==d['retrievedAt']
  assert l['aggregate']['availableLabels']==a['checkedPriceLabels']==2461 and l['aggregate']['beyondProvidedLabels']==a['checkedBeyondProvidedNulls']==39
  inputs.append({'symbol':code,'inputRole':'owner-calendar500-runtime/'+code+'.json','inputBytes':len(ib),'inputReceiptSha256':sha(ib),'rawSha256':d['rawHash'],'firstKnownAt':d['retrievedAt'],'labelRole':'owner-four-new-patterns/'+code+'/result.json','labelResultBytes':len(lb),'labelResultSha256':sha(lb),'labelArithmeticReceiptSha256':sha(ab),'providedRows':500,'reusedAvailableLabels':2461,'reusedBeyondNulls':39})
 assert args.node.is_absolute() and args.node.is_file()
 actual=json.loads(private_file(args.label_root/'execution-receipt.json',1024*1024));assert actual['sourceCommit']==LABEL_SOURCE and actual['retryCount']==0 and actual['original600000Recomputed'] is False
 plan={'schemaVersion':1,'phase':'static-only-awaiting-root-and-independent-review-not-authorized','runId':RUN_ID,'preparedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sourceBase':BASE,'actualHeadAtPreparation':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),'labelSourceCommit':LABEL_SOURCE,'inputs':inputs,'sources':sources,'tools':[identity(CHILD),identity(Path(__file__))],
  'runtime':{'nodeVersionFromPreviousActualGroup':actual['nodeVersion'],'nodeBinaryBytes':args.node.stat().st_size,'nodeBinarySha256':file_sha(args.node),'nodeInvocationsDuringPreparation':0,'kernelWrapper':identity(WRAPPER),'notCompleteBinaryDependencyClosure':True},
  'originalDefinitions':[['candle/dark-cloud',5,'bearish'],['pattern/shooting-star',7,'bearish'],['volume/upper-shadow',20,'bearish'],['pattern/breakdown20-volume',21,'bearish'],['pattern/heavy-distribution',21,'bearish'],['pattern/support-stabilization',21,'bullish']],
  'functions':'per provided prefix, analysis.candlePatternOf, analysis.volPricePattern and strategy/a-share-patterns.detectPatterns are each called once; only six original outputs consumed. Original detectPatterns internal other checks/shared calculations still run unchanged. Neither old risk nor old five-pattern study driver is run; no extra calls to old five target functions',
  'inputGate':'same positive-share/valid-OHLC qualification as the already computed five-pattern label source plus original verifyHistoryReceipt local raw normalization replay; zero volume/invalid OHLC blocks case, never becomes not_matched',
  'functionGates':'original min history/validateHistoricalBars/usable/requiredBars remain; missing P check/global rejection and original A null remain insufficient_data with original reason, not fail/not_matched',
  'labelContract':'read exact existing result bytes and prior.rows[i].labels; date/knownAt/input/raw hash match; current available-provided-observation/beyond-provided-window states retained; hashes/index selection only, no price-change formula or new target date',
  'hypotheses':'six fixed definitions, all three states and horizons1/3/5/10/20; no result-based selection/threshold tuning; first at most3 opposite-direction H5 observations per definition retained and labeled noncausal',
  'resourceLimits':{'perCaseWallSeconds':15,'perCaseCpuSeconds':10,'nodeOldSpaceMiB':256,'singleInheritedCpu':True,'niceDelta':10,'coreBytes':0,'caseCount':4,'totalWallBudgetSeconds':60,'groupOutputBudgetBytes':32*1024*1024,'noRssMaximumClaim':True},
  'sourceGuard':'at runtime separate approved executionSourceCommit must equal HEAD and contain exact new driver/tools; reuse original daily full public-corpus guard before/after each case plus all pinned sources/tools, original input/label hash after. This static BASE is not the future executed commit.',
  'authorization':'new root+independent approval binds planSha256/driverSha256/launcherSha256/runtimeNodeSha256/kernelWrapperSha256 and executionSourceCommit; owner CLI supplies original private paths; O_EXCL outputRoot and case directories prevent retry',
  'executionPolicy':'four predeclared sequential cases once each; any failed case preserves full stdout/stderr/exit; no retry. Source/tool drift or group output budget stops remaining unstarted cases. No environment credentials or optional research file inherited.',
  'knownLimits':['post-receipt mathematical descriptions; firstKnown remains actual Dec12 receipt','500 provided daily rows are not a verified 500-session calendar; labels are H subsequent provided observations, not formal T+H','daily OHLC lacks minute ordering/auction/funds; no ST/limit/company action/name backfill','private-research permission-pending unchanged; no raw redistribution or source activation','same labels reused by six definitions, not new independent samples or formal four classes','binaryfloat boundary/future oracle differences must be preserved; no silent predicate correction','new aggregates describe stored labels by new risk states; do not label matched as executed trade or net return'],
  'canTrade':False,'canNotify':False,'canTrain':False,'newPriceLabelCalculations':0,'oldFivePatternStudyDriverCalls':0,'oldFivePatternTargetFunctionsAdditionallyCalled':0,'old600000Calls':0,'newNetworkAcquisitions':0,'formalStrategyParametersChanged':False,'marketOrFunctionExecutionsDuringPreparation':0}
 save(PLAN,plan);print(json.dumps({'staticPreparationOnly':True,'planSha256':sha(PLAN.read_bytes()),'driverSha256':sha(CHILD.read_bytes()),'launcherSha256':sha(Path(__file__).read_bytes()),'nodeInvocations':0,'originalFunctionCalls':0,'cases':4}))
def checked(args):
 p=json.loads(PLAN.read_bytes());assert p['runId']==RUN_ID
 for x in p['sources']+p['tools']:assert identity(ROOT/x['path'])=={k:x[k] for k in ['path','bytes','sha256']},x['path']
 assert args.node and args.node.is_absolute() and file_sha(args.node)==p['runtime']['nodeBinarySha256']
 return p
def limits():
 resource.setrlimit(resource.RLIMIT_CPU,(10,10));resource.setrlimit(resource.RLIMIT_CORE,(0,0));os.sched_setaffinity(0,{min(os.sched_getaffinity(0))});os.nice(10)
def run(args):
 assert args.review_approval and args.source_commit and args.input_root and args.label_root and args.output_root
 p=checked(args);a=json.loads(args.review_approval.read_bytes());assert a['approvedByRoot'] is True and a['approvedByIndependentReviewer'] is True
 for k,v in {'planSha256':sha(PLAN.read_bytes()),'driverSha256':sha(CHILD.read_bytes()),'launcherSha256':sha(Path(__file__).read_bytes()),'runtimeNodeSha256':p['runtime']['nodeBinarySha256'],'kernelWrapperSha256':sha(WRAPPER.read_bytes()),'executionSourceCommit':args.source_commit}.items():assert a[k]==v,k
 assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()==args.source_commit
 assert args.output_root.is_absolute();args.output_root.mkdir(mode=0o700);os.chmod(args.output_root,0o700)
 save(args.output_root/'private-reviewed-plan.json',p);save(args.output_root/'private-review-approval.json',a)
 begun=time.monotonic();records=[];stopped=None
 for pin in p['inputs']:
  code=pin['symbol'];inp=args.input_root/(code+'.json');labels=args.label_root/code/'result.json';out=args.output_root/code
  try:
   assert sha(PLAN.read_bytes())==a['planSha256'];checked(args)
   assert sha(private_file(inp,30*1024*1024))==pin['inputReceiptSha256'] and sha(private_file(labels,30*1024*1024))==pin['labelResultSha256']
  except Exception as exc:stopped={'reason':'source-tool-plan-or-input-drift','message':str(exc),'symbol':code};break
  cmd=['/usr/bin/python3',str(WRAPPER),str(args.node),'--max-old-space-size=256',str(CHILD),code,str(inp),str(labels),str(out),args.source_commit,a['planSha256']]
  before=time.monotonic();timeout=False;error=None;exitcode=None;usage=None
  try:
   with (args.output_root/(code+'.stdout.raw')).open('xb') as stdout,(args.output_root/(code+'.stderr.raw')).open('xb') as stderr:
    os.chmod(args.output_root/(code+'.stdout.raw'),0o600);os.chmod(args.output_root/(code+'.stderr.raw'),0o600)
    child=subprocess.Popen(cmd,cwd=ROOT,stdout=stdout,stderr=stderr,start_new_session=True,preexec_fn=limits,env={'PATH':'/usr/bin:/bin','LANG':'C.UTF-8','TZ':'UTC'})
    while True:
     pid,status,u=os.wait4(child.pid,os.WNOHANG)
     if pid:usage=u;exitcode=os.waitstatus_to_exitcode(status);child.returncode=exitcode;break
     if time.monotonic()-before>=15:
      timeout=True;os.killpg(child.pid,signal.SIGKILL);_,status,usage=os.wait4(child.pid,0);exitcode=os.waitstatus_to_exitcode(status);child.returncode=exitcode;break
     time.sleep(.01)
  except Exception as exc:error={'type':type(exc).__name__,'message':str(exc)}
  guard_error=None
  try:assert sha(PLAN.read_bytes())==a['planSha256'];checked(args);assert sha(private_file(inp,30*1024*1024))==pin['inputReceiptSha256'] and sha(private_file(labels,30*1024*1024))==pin['labelResultSha256']
  except Exception as exc:guard_error=str(exc)
  result=out/'result.json';record={'symbol':code,'sourceCommit':args.source_commit,'exitCode':exitcode,'timedOut':timeout,'error':error,'finalGuardError':guard_error,'elapsedSeconds':time.monotonic()-before,'postExitWait4':None if usage is None else {'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime},'inputReceiptSha256':pin['inputReceiptSha256'],'reusedLabelResultSha256':pin['labelResultSha256'],'resultSha256':file_sha(result) if result.is_file() else None,'stdoutSha256':file_sha(args.output_root/(code+'.stdout.raw')),'stderrSha256':file_sha(args.output_root/(code+'.stderr.raw')),'automaticRetries':0};records.append(record);save(args.output_root/(code+'-receipt.json'),record)
  size=sum(f.stat().st_size for f in args.output_root.rglob('*') if f.is_file())
  if guard_error or size>p['resourceLimits']['groupOutputBudgetBytes'] or time.monotonic()-begun>=60:stopped={'reason':'source-drift-or-group-budget','outputBytes':size};break
 total={'schemaVersion':1,'runId':RUN_ID,'sourceCommit':args.source_commit,'preparedPlanSha256':sha(PLAN.read_bytes()),'runs':records,'remainingNotAttempted':[x for x in CODES if x not in [r['symbol'] for r in records]],'stopped':stopped,'elapsedSeconds':time.monotonic()-begun,'newPriceLabelCalculations':0,'oldFivePatternStudyDriverCalls':0,'oldFivePatternTargetFunctionsAdditionallyCalled':0,'old600000Calls':0,'newNetworkAcquisitions':0,'automaticRetries':0,'canTrade':False,'canNotify':False}
 save(args.output_root/'execution-receipt.json',total);print(json.dumps(total));return 0 if len(records)==4 and not stopped and all(x['exitCode']==0 and not x['timedOut'] and not x['error'] and not x['finalGuardError'] for x in records) else 1
if __name__=='__main__':
 parser=argparse.ArgumentParser();m=parser.add_mutually_exclusive_group();m.add_argument('--prepare',action='store_true');m.add_argument('--run',action='store_true');parser.add_argument('--node',type=Path);parser.add_argument('--input-root',type=Path);parser.add_argument('--label-root',type=Path);parser.add_argument('--arithmetic-root',type=Path);parser.add_argument('--output-root',type=Path);parser.add_argument('--review-approval',type=Path);parser.add_argument('--source-commit');args=parser.parse_args()
 if args.run:raise SystemExit(run(args))
 if args.prepare:prepare(args)
 else:print('Static tool only. --prepare freezes identities; --run needs NEW independent/root review. No action executed.')
