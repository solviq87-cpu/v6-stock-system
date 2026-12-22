"""Compare two local candidate packages on the same pinned, partial market sample."""
import argparse,hashlib,json,os,runpy,tempfile
from pathlib import Path
from verify_bundle164 import builder,check,extract,git,smoke,REPO,HERE

exercise=runpy.run_path(str(HERE/'verify-close-partial.py'))['verify']
baseline=REPO/'docs/validation/fayo-1149-close-partial.json'

def digest(raw):
    return hashlib.sha256(raw).hexdigest()

def run(previous,current,output,revision,replay_at=None):
    check(__debug__,'assertions required')
    assets=Path(os.environ['FAYO_DATA_ROOT']).resolve()
    prior=json.loads(baseline.read_bytes())
    day=prior['day']
    check(digest((assets/'fayo-history'/(day+'.json')).read_bytes())==prior['rawHash'],'breadth mismatch')
    checks=[]
    with tempfile.TemporaryDirectory() as temp:
        root=Path(temp)
        histories=root/'daily'
        histories.mkdir()
        for code,sha in prior['historyFiles'].items():
            check(len(code)==6 and code.isdigit(),'bad symbol')
            name=code+'.json'
            raw=(assets/'tx'/name).read_bytes()
            check(digest(raw)==sha,'daily mismatch '+code)
            (histories/name).write_bytes(raw)
        def replay(browser,base,password,breadth,role_check):
            return exercise(browser,base,password,None,role_check=role_check,history_dir=histories)
        for archive,ref in [(previous,revision+'^'),(current,revision)]:
            app=root/ref/'app'
            proof=extract(archive,app,revision=ref)
            result,roles=smoke(app,assets,replay=replay,histories=histories,replay_at=replay_at)
            for key in ('day','historyFiles','rawHash','counts','rules','historicalOnly','completeForScope'):
                check(result[key]==prior[key],'historical mismatch in '+key)
            check(len(result['views'])==4,'missing view')
            for view,original in zip(result['views'],prior['views']):
                check(all(view[k]==v for k,v in original.items()),'page regression '+view['role']+'/'+view['kind'])
            checks.append(dict(proof,permissions=roles,snapshot=result['snapshot'],
                               replaySha256=digest(json.dumps(result,sort_keys=True,allow_nan=False).encode())))
        if checks[0]['sha']=='d4f346c13eafd0fbc8d6289da5ce32b27cad6814':
            # This release corrects only the label in the pinned sample (zero rank inputs).
            # Require exact prior replay after reversing that single display change.
            expected=json.loads(json.dumps(result))
            c=expected['counts']
            check(c['marketTurnoverInputs']==0 and c['roster']==5582 and c['observed']==5574,'wrong rank sample')
            for view in expected['views']:
                old='全市场两日换手输入 0/5574 ·'
                new='全市场两日换手输入 0/5582 ·'
                check(view['scopeText'].count(new)==1,'wrong turnover denominator')
                view['scopeText']=view['scopeText'].replace(new,old)
            check(checks[0]['replaySha256']==digest(json.dumps(expected,sort_keys=True,allow_nan=False).encode()),
                  'upgrade changed more than the turnover denominator')
        else:
            check(checks[0]['replaySha256']==checks[1]['replaySha256'],'upgrade changed replay')
        check(checks[0]['permissions']==checks[1]['permissions'],'upgrade changed permissions')
        with output.open('x') as out:
            json.dump(dict(replayClock=replay_at,packages=checks,baseline=baseline.name,baselineHash=digest(baseline.read_bytes()),
                           day=day,counts=result['counts'],rules=result['rules'],views=[
                               dict(role=v['role'],width=v['width'],kind=v['kind'],checked=len(v['rows']),scope=v['scopeText'])
                               for v in result['views']],physicalDevice=False,completeForScope=False,
                           scope='isolated local payloads, no Windows installation, immutable historical inputs'),
                      out,ensure_ascii=False,indent=2)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('previous',type=Path)
    parser.add_argument('current',type=Path)
    parser.add_argument('receipt',type=Path)
    parser.add_argument('--preopen-replay',action='store_const',const='2026-12-22T09:05:00+08:00',
                        help='Replay the 12/21 close under an isolated preopen clock, not a live run')
    parser.add_argument('--build',action='store_true',help='Build HEAD and expose the new file only after both replays pass')
    parser.add_argument('--commit',help='Replay an archived candidate by its full Git hash')
    args=parser.parse_args()
    check(__debug__,'assertions required')
    head=git('rev-parse','HEAD').decode().strip()
    sha=args.commit or head
    check(len(sha)==40 and all(c in '0123456789abcdef' for c in sha),'invalid commit')
    check(args.current.resolve()!=args.receipt.resolve() and not args.receipt.exists(),'receipt must be new')
    if not args.build:
        return run(args.previous,args.current,args.receipt,sha,args.preopen_replay)
    check(sha==head and not args.current.exists(),'build requires HEAD and a new output path')
    with tempfile.TemporaryDirectory(dir=args.current.parent) as tmp:
        staged=Path(tmp)/'candidate.zip'
        builder['build_bundle'](REPO,sha,REPO/'V6_BO/deploy/windows-host',str(staged))
        run(args.previous,staged,args.receipt,sha,args.preopen_replay)
        check(git('rev-parse','HEAD').decode().strip()==sha,'HEAD advanced during verification')
        os.link(staged,args.current)

if __name__=='__main__':
    main()
