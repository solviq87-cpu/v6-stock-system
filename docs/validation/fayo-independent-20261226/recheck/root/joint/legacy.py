"""Preserve the negative control, identifying the previous assertions and no service addresses."""
import json,re,sys,hashlib
from pathlib import Path
assert __debug__
d=Path(sys.argv[1]).resolve()/'raw-rules'
buf=(d/'results.tap').read_bytes();s=buf.decode()
assert int((d/'exit').read_text())==1
status={k:int(re.findall('^# '+k+r' (\d+)$',s,re.M)[0]) for k in ('tests','pass','fail','cancelled','skipped','todo')}
assert list(status.values())==[101,91,10,0,0,0]
allFailed={}
for n,name,details in re.findall(r'(?ms)^not ok (\d+) - ([^\n]+)\n(.*?)^  \.\.\.$',s):
 file,=re.findall(r"(?m)^  location: '[^'\n]+/V6_BO/(tests?/[^'/\n]+:\d+:\d+)'",details)
 assert "failureType: 'testCodeFailure'" in details
 kind,=re.findall(r"(?m)^  code: '(ERR_[A-Z_]+)'" ,details)
 assert kind==('ERR_TEST_FAILURE' if n in ('93','94','95') else 'ERR_ASSERTION')
 assert all(x not in details for x in ('ENOENT','MODULE_NOT_FOUND','timeout','SIGKILL'))
 concern='receipt-clock' if file.startswith('tests/shadow-rollback-') else 'fund-flow'
 if concern=='receipt-clock':assert '影子审阅缺少可核的输入、审阅时钟或回退建议' in details
 allFailed[int(n)]=dict(location=file,title=name,group=concern,errorCode=kind)
assert sorted(allFailed)==[36,42,69,75,84,91,93,94,95,101]
print(json.dumps(dict(head='aa526144453b477752f72deb06c00f3418e3e3d7',scope='Unmodified four original test files, isolated proposed code. Separate run from the revised fixture checks.',node='v22.23.4',tapSha256=hashlib.sha256(buf).hexdigest(),exit=1,status=status,failed=allFailed),ensure_ascii=False,indent=1))
