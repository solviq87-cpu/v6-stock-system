#!/usr/bin/env python3
"""One bounded two-API child; public cash/order projection, full reports private."""
import argparse,datetime,gzip,hashlib,json,os,resource,signal,subprocess,sys,time
from pathlib import Path
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[3]
BASE='fdf0ee3bd6cd9575ab8a0b7f371a976729226d1d';PRIVATE=Path('/workspace/scratch/fayo-dtl-fee-cash-boundary')
sha=lambda b:hashlib.sha256(b).hexdigest()
def ident(p):
 b=p.read_bytes();return {'path':str(p.relative_to(ROOT)),'bytes':len(b),'sha256':sha(b)}
def dump(p,v):
 with p.open('x',encoding='utf8') as f:json.dump(v,f,ensure_ascii=False,indent=2);f.write('\n')
def git(*args):return subprocess.check_output(['git',*args],cwd=ROOT)
def snap():
 names=git('ls-files','--','V6_BO/src','V6_BO/strategies','V6_BO/analysis.js','V6_BO/myrules.js','V6_BO/bazi.js').decode().splitlines()
 rows=[{'path':p,'sha256':sha((ROOT/p).read_bytes())} for p in names];return {'files':len(rows),'sha256':sha(json.dumps(rows,separators=(',',':')).encode())}
def limits():resource.setrlimit(resource.RLIMIT_CPU,(5,5));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
def projection(raw):
 rows=[]
 for c in raw['cases']:
  if not c['returned']:rows.append({'id':c['id'],'returned':False,'error':c['error']});continue
  p=c['full']['systems']['fourteen'] if c['id']=='native' else c['full'];orders=[]
  for o in p['orders']:
   row={k:o[k] for k in ['side','status','reason','price'] if k in o};row['date']=o.get('date') or raw['input']['dates'][o['day']]
   if 'qty' in o or 'shares' in o:row['quantity']=o.get('qty',o.get('shares'))
   if o['status']=='filled':row['fee']=o.get('fees',o.get('feeEvidence',{}).get('total'));row['gross']=row['price']*row['quantity']
   orders.append(row)
  filled=[o for o in orders if o['status']=='filled'];cash=3000+sum((1 if o['side']=='sell' else -1)*o['gross']-o['fee'] for o in filled)
  positions=p['positions'] if c['id']=='native' else p['openPositions']
  final=p['equity'][-1]['cash'] if c['id']=='native' else p['cash']
  rows.append({'id':c['id'],'returned':True,'orders':orders,'filledOrders':len(filled),'feesPaid':sum(o['fee'] for o in filled),'finalCash':final,'negativeCashObserved':final<0,
   'positions':[{'symbol':x['symbol'],'quantity':x.get('qty',x.get('shares')),'costBasis':x.get('cost',x.get('costBasis'))} for x in positions],
   'cashRows':[{'date':x.get('date') or raw['input']['dates'][x['day']],'cash':x['cash']} for x in p['equity']],
   'cashReconstructedFromFilledGrossAndFees':cash,'cashConservationMatches':cash==final,'fullReportSha256':sha(json.dumps(c['full'],ensure_ascii=False,separators=(',',':')).encode()),
   'fullReportStoredPrivately':True,'returnsAndPnlPublished':False})
 return {'schemaVersion':1,'classification':raw['classification'],'calls':raw['calls'],'admission':raw['admission'],'input':raw['input'],'mapping':raw['mapping'],'cases':rows,
 'loadedSources':raw['loadedSources'],'inputUnchanged':raw['inputUnchanged'],'canTrade':False,'canNotify':False,'realMarketOrRateCertified':False,'coreFixed':False,'noAutomaticRetry':True}
def run(name):
 assert git('rev-parse','HEAD').decode().strip()==BASE
 prefix='fee-cash-boundary-'+name;assert not list(HERE.glob(prefix+'*')),'run identity already exists'
 PRIVATE.mkdir(mode=0o700,exist_ok=True);os.chmod(PRIVATE,0o700);private=PRIVATE/name;private.mkdir(mode=0o700)
 driver=HERE/'fee-cash-boundary.cjs';wrapper=ROOT/'V6_BO/tests/helpers/deny-network-connect.py'
 before=snap();plan={'schemaVersion':1,'runId':name,'sourceCommit':BASE,'originalItems':[36,39],'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),
 'predeclared':'one group, native replayStrategyPortfolios once + original position-ledger-backtest.ledgerBacktest once; no normal-fee repeat',
 'hypothesis':'an admitted extraordinary minimum fee may overdraw the old position ledger on exit; native has explicit no-overdraft guard; retain rejection or contrary debt semantics',
 'fixture':'all simulated 600001 identity/status/OHLCV,44 open-date labels from original research calendar; not that security historical observations',
 'mapping':'same3000 cash,price10,100share lot,single index31 intent,0commission bps/tax/slippage,feeSchedules.minFee2000; native allocationPct1 is fraction,ledger one equal budget slot',
 'feeMeaning':'extraordinary admitted synthetic minimum, not real broker/statutory fee; minCommission default5 is not replaced by2000',
 'limits':{'nodeOldSpaceMiB':256,'cpuSeconds':5,'outerSeconds':15,'coreBytes':0},'network':'original kernel deny-network-connect wrapper plus negative control; clean environment; optional research file unset',
 'beforeSourceSnapshot':before,'tools':[ident(Path(__file__)),ident(driver),ident(wrapper)],'calendar':ident(ROOT/'V6_BO/config/research-calendar-2026.json'),
 'privateFullOriginalOutputs':True,'publicProjectionExcludes':['returnPct','netPnl','realizedPnl','unrealizedPnl','winRate','equityMetrics'],'configRefusalPreserved':True,'noRetry':True,'noCoreEdits':True}
 dump(HERE/(prefix+'-plan.json'),plan)
 out=private/'original.stdout.json';err=private/'original.stderr.log';start=time.monotonic();timeout=False
 env={k:os.environ[k] for k in ['PATH','LANG','LC_ALL','TZ'] if k in os.environ}
 with out.open('xb') as stdout,err.open('xb') as stderr:
  p=subprocess.Popen([sys.executable,str(wrapper),'node','--max-old-space-size=256',str(driver)],cwd=ROOT,env=env,stdout=stdout,stderr=stderr,start_new_session=True,preexec_fn=limits)
  while True:
   pid,status,usage=os.wait4(p.pid,os.WNOHANG)
   if pid:p.returncode=os.waitstatus_to_exitcode(status);break
   if time.monotonic()-start>=15:
    timeout=True;os.killpg(p.pid,signal.SIGKILL);_,status,usage=os.wait4(p.pid,0);p.returncode=os.waitstatus_to_exitcode(status);break
   time.sleep(.01)
 raw=None;parse_error=None
 try:raw=json.loads(out.read_text())
 except (ValueError,UnicodeError) as e:parse_error=str(e)
 for path in [out,err]:
  with (private/(path.name+'.gz')).open('xb') as f:f.write(gzip.compress(path.read_bytes(),mtime=0))
 result={'schemaVersion':1,'sourceCommit':BASE,'exitCode':p.returncode,'timedOut':timeout,'elapsedSecondsWholeChild':time.monotonic()-start,
 'postExitRusage':{'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime},'parseError':parse_error,
 'privateOriginalOutputs':[{'role':x.name,'bytes':x.stat().st_size,'sha256':sha(x.read_bytes()),'gzipSha256':sha((private/(x.name+'.gz')).read_bytes())} for x in [out,err]],
 'actual':projection(raw) if raw else None,'afterSourceSnapshot':snap(),'sourceFilesUnchanged':before==snap(),'newRealAccountWrites':0,'productionChanged':False,'coreFixed':False}
 if raw:
  for x in raw['loadedSources']:
   original=git('show',BASE+':'+x['path']);assert sha(original)==x['sha256'] and len(original)==x['bytes'],x['path']
 dump(HERE/(prefix+'-result.json'),result)
 dump(HERE/(prefix+'-run-receipt.json'),{'schemaVersion':1,'sourceCommit':BASE,'artifacts':[ident(HERE/(prefix+'-'+s+'.json')) for s in ['plan','result']]+[ident(Path(__file__)),ident(driver)],'exitCode':p.returncode,'privateOriginalReportsRetained':True,'newNodeChildren':1,'maximumOriginalApiInvocations':2,'normalControlRuns':0,'coreFixed':False,'canTrade':False,'canNotify':False})
 print(json.dumps({'exitCode':p.returncode,'timedOut':timeout,'parseError':parse_error,'calls':raw['calls'] if raw else None,'sourceFilesUnchanged':result['sourceFilesUnchanged'],'cases':[{k:c[k] for k in ['id','returned','finalCash','negativeCashObserved','positions','feesPaid'] if k in c} for c in (result['actual'] or {}).get('cases',[])],'privateRoot':str(private)},ensure_ascii=False))
def check(name):
 prefix='fee-cash-boundary-'+name;plan=json.loads((HERE/(prefix+'-plan.json')).read_text());result=json.loads((HERE/(prefix+'-result.json')).read_text());receipt=json.loads((HERE/(prefix+'-run-receipt.json')).read_text())
 for x in receipt['artifacts']:
  b=(ROOT/x['path']).read_bytes();assert sha(b)==x['sha256'] and len(b)==x['bytes']
 if result['actual']:
  for x in result['actual']['loadedSources']:assert sha(git('show',plan['sourceCommit']+':'+x['path']))==x['sha256']
 private=PRIVATE/name
 if private.exists():
  for x in result['privateOriginalOutputs']:assert sha((private/x['role']).read_bytes())==x['sha256'] and sha((private/(x['role']+'.gz')).read_bytes())==x['gzipSha256']
  raw=json.loads((private/'original.stdout.json').read_text());assert projection(raw)==result['actual']
 print(json.dumps({'status':'saved-identities-and-projection-matched','privateRawAvailable':private.exists(),'newNodeRuns':0,'newOriginalApiCalls':0,'originalExitCode':result['exitCode']}))
if __name__=='__main__':
 p=argparse.ArgumentParser();g=p.add_mutually_exclusive_group(required=True);g.add_argument('--run-id');g.add_argument('--check');a=p.parse_args();name=a.run_id or a.check;assert name and len(name)<=40 and name.isascii() and name.replace('-','').isalnum();run(name) if a.run_id else check(name)
