"""SYS34. Exercise only temporary local payloads. No dev discovery or publication."""
import json,os,subprocess,sys,tempfile,zipfile
from pathlib import Path
from verify_bundle164 import HERE,REPO,extract,git,check

def run(downloads,output):
    os.umask(0o077)
    baseline=json.loads((REPO/'docs/validation/fayo-1149-close-partial.json').read_bytes())
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp)
        releases=[]
        for batch,tag in [('46','f40fbcdf'),('47','fbb0478d')]:
            prior=json.loads((downloads/('1149-'+batch)/('upgrade-'+tag+'.json')).read_bytes())
            pair=prior['packages']
            check(len(pair)==2 and pair[0]['replaySha256']==pair[1]['replaySha256'],'missing prior replay')
            if releases:
                check(releases[-1]['sha256']==pair[0]['sha256'],'broken chain')
            for row in pair[1 if releases else 0:]:
                sha=row['sha']
                check(len(sha)==40 and git('rev-parse',sha).decode().strip()==sha,'wrong source')
                package=downloads/('FAYO-1149-'+sha[:8]+'.zip')
                bundle=root/sha
                proof=extract(package,bundle/'payload',revision=sha)
                check(proof['sha256']==row['sha256'],'archive changed')
                with zipfile.ZipFile(package) as z:
                    (bundle/'manifest.json').write_bytes(z.read('tian-shu-windows-host/manifest.json'))
                if releases:
                    check({(v['role'],v['kind'],v['checked']) for v in prior['views']}==
                          {(r,k,n) for r in ('view','edit') for k,n in [('matches',13),('scores',25)]},'unverified views')
                    proof['checkedViews']=len(prior['views'])
                    old=releases[-1]['sha']
                    check(git('rev-parse',sha+'^').decode().strip()==old,'not consecutive')
                    proof['filesChanged']=git('diff','--name-only',old,sha).decode().splitlines()
                    jobs=json.loads(subprocess.check_output(['gh','api','repos/solviq87-cpu/v6-stock-system/commits/'+sha+'/check-runs']))['check_runs']
                    urls={j['name']:j['html_url'] for j in jobs if j['head_sha']==sha and j['conclusion']=='success'}
                    proof['ciUrls']=[urls[k] for k in ('verify','verify-web','per-commit-evidence')]
                releases.append(proof)
        check(len({p['controlsTree'] for p in releases})==1,'different controllers')
        spec=dict(releases=releases,history=baseline['historyFiles'],day=baseline['day'])
        result=subprocess.run(['node',str(HERE/'verify-update-chain.cjs')],input=json.dumps(spec),cwd=root,
                              text=True,stdout=subprocess.PIPE,check=True,env={'PATH':os.environ['PATH'],'HOME':tmp,
                              'FAYO_DATA_ROOT':str(Path(os.environ['FAYO_DATA_ROOT']).resolve())})
        with output.open('x') as f:
            json.dump(json.loads(result.stdout),f,ensure_ascii=False,indent=2)
            f.write('\n')

if __name__=='__main__':run(*map(Path,sys.argv[1:]))
