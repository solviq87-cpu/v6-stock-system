"""Run original Linux selection from repo root with the original fixture and stdin isolation."""
import pathlib as p,json,re,sys,subprocess,os,time
out=p.Path(sys.argv[1]).absolute()
out.mkdir(parents=True,exist_ok=False)
names=sorted(str(n) for n in p.Path('V6_BO/tests').iterdir() if re.match(r'^(wb129-.*|wb12[678]-.*)\.test\.(mjs|js)$',n.name))
assert names and p.Path('/usr/bin/flock').is_file()
files=names+['V6_BO/tests/fayo-integration-http-1229.test.js']
(out/'head').write_bytes(subprocess.check_output(['git','rev-parse','HEAD']))
rc=0
for f in files:
 env=os.environ.copy()
 if f==files[-1]:env.update(V6_FAYO_HTTP_FIXTURE='1')
 start=time.monotonic()
 log=out/(p.Path(f).name+'.tap.txt')
 with log.open('xb') as fd:
  res=subprocess.run(['node','--test','--test-reporter=tap','--test-timeout=180000',f],stdin=subprocess.DEVNULL,stdout=fd,stderr=subprocess.STDOUT,env=env)
 with (out/'results.tsv').open('a') as fd: print(f,res.returncode,round((time.monotonic()-start)*1e3),log.name,sep='\t',file=fd)
 if res.returncode:rc=1
sys.exit(rc)
