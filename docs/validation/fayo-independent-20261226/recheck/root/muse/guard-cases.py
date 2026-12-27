"""Run regression controls in a throw-away copy of the combined proposal only.
Usage: unshare -Urn bash -c 'ip link set lo up && python3 -B guard-cases.py "$1"' bash PRIVATE_CLONE
Only named, isolated test files are loaded. No service is started.
"""
from pathlib import Path
import tempfile,sys,socket,subprocess,json,shutil,hashlib,re
assert __debug__ and socket.if_nameindex()==[(1,'lo')]
source=Path(sys.argv[1]).resolve()
revision=subprocess.check_output(['git','-C',source,'rev-parse','HEAD'],text=True).strip()
if revision!='3e29ad446a3b3f053d8090ed46a85015617723fe':
 parent,tree=subprocess.check_output(['git','-C',source,'rev-parse','HEAD^','HEAD^{tree}'],text=True).split()
 assert (parent,tree) in {('aa526144453b477752f72deb06c00f3418e3e3d7','a7fa45a35eda76ff2f29a17dcad0e7d3fd173a5b'),('649386b78cd12f41f0698da6368d01a2973d6f23','f3a77638ea9c7ce29f42dfc3316947534e49af79'),('19739e0ab5c7fef6c40ec41002877c2fe1c30e89','8b15f12de13aa2fe66edfc739b58fb5017068a67')}
 assert not subprocess.check_output(['git','-C',source,'status','--porcelain','--','V6_BO/public/nova','V6_BO/test'])
 revision=parent
node=subprocess.check_output(['node','-v'],text=True).strip()
assert node=='v22.23.4'
tests=['card-audit','muse-architecture-convergence']
app='app.js';client='client.js';session='tianshu-session.mjs';page='tianshu.html'
cases=[
 ('body/timeout confusion','card-audit.mjs','数据异常 · 已收到响应，内容与预期不符','请求失败或超时',25),
 ('body disclosed','card-audit.mjs','数据异常 · 已收到响应，内容与预期不符','数据异常 · PRIVATE',25),
 ('unguarded audit receipt','card-audit.mjs','receiptOk(body)!==false','body?.ok!==false',202),
 ('self-judged state','daily-pick-review.mjs','if(!readableSection(input))return null;', 'if(input?.ok===false)return null;',202),
 ('missing workspace read binding',app,'createWorkspaceReader(api);','createWorkspaceReader(null);',203),
 ('workspace cross-request signal',app,'options.signal===signal','options.signal!=null',203),
 ('workspace other endpoint',app,"path.startsWith('/api/research/')","path.startsWith('/api/')",203),
 ('workspace method changed',app,"toUpperCase()==='GET'","toUpperCase()==='POST'",203),
 ('workspace direct link',app,'signal,api:viewApi,workspaceNavigation:true','signal,api,workspaceNavigation:true',203),
 ('retry nonempty body',client,"opts.body==null&&!url.searchParams.has('export')","!url.searchParams.has('export')",203),
 ('retry unrelated status',client,"if(!eligible||e.body?.code!=='WORKSPACE_BUSY'||","if(!eligible||",203),
 ('retirement signal missing',session,'client.invalidate()','void 0',203),
 ('wrong role lifecycle',session,'if(role&&role!==next)','if(role&&role===next)',203),
 ('discard callback',session,'onUnauthorized:expire','onUnauthorized:retire',203),
 ('wrong session load',page,'return m.createTianshuSession()','return null',203),
 ('session response discarded',page,'return session.api((CFG.apiBase||"")+path,options)','return null',203),
 ('accidental second call',session,'return {api,end:expire};','void client.api();return {api,end:expire};',203),
]
if revision in ('19739e0ab5c7fef6c40ec41002877c2fe1c30e89','aa526144453b477752f72deb06c00f3418e3e3d7'):
 cases.append(('runtime own negative lost',page,'path===CFG.endpoints.learningRuntime&&receiptOk?.(body)===false&&','path===CFG.endpoints.learningRuntime&&body?.ok===false&&',202))
patterns={25:'distinguish rejected receiver',202:'全仓禁止 ok',203:'判定真源覆盖'}
def sha(b):return hashlib.sha256(b).hexdigest()
with tempfile.TemporaryDirectory() as tmp:
 dest=Path(tmp)/'V6_BO';root=dest/'public/nova'
 proof='docs/validation/fayo-1149-supply.json'
 (Path(tmp)/proof).parent.mkdir(parents=True)
 shutil.copyfile(source/proof,Path(tmp)/proof)
 shutil.copytree(source/'V6_BO/public/nova',root)
 (dest/'test').mkdir()
 files=['test/'+n+'.test.mjs' for n in tests]
 for key in files+['package.json']:shutil.copyfile(source/'V6_BO'/key,dest/key)
 def run():
  p=subprocess.run(['node','--test','--test-reporter=tap',*files],cwd=dest,capture_output=True,timeout=45)
  text=p.stdout.decode()
  assert not p.stderr and re.search('^# tests [0-9]+$',text,re.M)
  return p.returncode,[(k,v) for k,v in re.findall('^(ok|not ok) [0-9]+ - (.*)$',text,re.M)]
 status,base=run()
 assert status==0 and all(k=='ok' for k,v in base) and all(sum(v.startswith(p) for k,v in base)==1 for p in patterns.values())
 hashes={};summary=[]
 for label,file,before,after,expected in cases:
  path=root/file
  old=path.read_bytes()
  assert before in old.decode(),(file,before)
  hashes[file]=sha(old)
  try:
   path.write_bytes(old.replace(before.encode(),after.encode(),1))
   rc,rows=run()
   failed=[v for k,v in rows if k=='not ok']
   assert rc==1 and [v for k,v in rows]==[v for k,v in base], (label,failed)
   assert any(v.startswith(patterns[expected]) for v in failed),(label,failed)
   summary.append(dict(test=expected,case=label,file=file,rejectedBy=failed))
  finally:path.write_bytes(old)
 assert run()==(0,base)
 print(json.dumps(dict(base=revision,node=node,scope='temporary offline controls on receipt-views, contract-guards and muse-contract combined',tests=len(base),testHashes={key:sha((dest/key).read_bytes()) for key in files},fileHashes=hashes,detected=len(summary),cases=summary,restored=True),ensure_ascii=False,indent=1))
