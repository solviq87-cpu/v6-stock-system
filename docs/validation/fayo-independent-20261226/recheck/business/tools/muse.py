#!/usr/bin/env python3
"""Replay the targeted Muse checks in disposable git archives, without modifying the checkout."""
from pathlib import Path
import argparse, hashlib, json, os, re, shutil, subprocess, tarfile, tempfile

if not __debug__:
    raise SystemExit("Run without optimization so assertions are enabled")
parser=argparse.ArgumentParser()
parser.add_argument("repo",type=Path)
parser.add_argument("results",type=Path,help="New empty output directory outside the source tree")
parser.add_argument("--node",default="node")
parser.add_argument("--baseline",type=Path,help="Existing unmodified Node 22 TAP, used only for hash and totals")
parser.add_argument("--browser",action="store_true",help="Also run Playwright using Chromium from /usr/bin/chromium")
args=parser.parse_args()
sha="3e29ad446a3b3f053d8090ed46a85015617723fe"
ids=[122,831,834,835,836,843,844,1241,1247,1251]
node=Path(shutil.which(args.node) or args.node).resolve(strict=True)
repo=args.repo.resolve(strict=True)
out=args.results.resolve()
assert not out.is_relative_to(repo)
out.mkdir(mode=0o700,parents=True,exist_ok=True)
assert not any(out.iterdir())
tools=Path(__file__).resolve().parent
patch=tools.parent/"patches"/"muse-contract.patch"
names=["116-fn072-fn048-wiring","candidate-entry-d2d6","candidate-f1-401-deeplink","candidate-gen-h345","candidate-overview-evidence",*[f"closure-batch{n}" for n in range(5,11)]]
pattern="^(页面接线：edit|D2 状态失败|D2/D3|D3/D5 静态|P2-A45 D2-D6|C06 selected stock|F1:|H7 basis|40卡总览证据缺口|双端模拟|双端min-width|双端小数px|第十批:双端模拟)"
def digest(b):return hashlib.sha256(b).hexdigest()
def counts(tap):
    return {k:int(n) for k,n in re.findall(r'^# (tests|pass|fail|skipped|cancelled|todo) (\d+)$',tap,re.M)}
def dump(name,data):
    (out/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
info={"sha":sha,"patchSHA256":digest(patch.read_bytes()),"historicalFailuresInScope":ids,
      "scope":"Original archived production sources. All test runtime changes live only in a disposable git archive. No transport, deployment, real device, user account or notification."}
if args.baseline:
    raw=args.baseline.read_bytes()
    tap=raw.decode()
    fail=[int(i) for i in re.findall(r'^not ok (\d+) - ',tap,re.M)]
    assert fail==[25,122,202,203,*ids[1:]]
    assert counts(tap)=={"tests":3140,"pass":3126,"fail":13,"skipped":1,"cancelled":0,"todo":0}
    info["original"]={"sha256":digest(raw),"counts":counts(tap),"failedOrdinals":fail}
with tempfile.TemporaryDirectory(prefix="muse-offline-") as tmp:
    temp=Path(tmp)
    for d in ["home","tmp","tree"]:(temp/d).mkdir()
    tree=temp/"tree";bo=tree/"V6_BO"
    env={"TZ":"UTC","LANG":"C.UTF-8","PATH":os.environ["PATH"],"HOME":str(temp/"home"),
         "TMPDIR":str(temp/"tmp"),"GIT_OPTIONAL_LOCKS":"0","AUDIT_SHA":sha}
    if "NODE_PATH" in os.environ:env["NODE_PATH"]=os.environ["NODE_PATH"]
    def run(cmd,where=bo,required=0,timeout=120):
        r=subprocess.run(cmd,cwd=where,env=env,capture_output=True,timeout=timeout)
        if r.returncode!=required:raise RuntimeError(f"Isolated step failed ({Path(cmd[0]).name}, code {r.returncode}). No raw failed payload retained.")
        return r.stdout
    version=run([node,"-v"],temp).decode().strip();assert version=="v22.23.4"
    info["node"]=version
    archive=temp/"source.tar"
    run(["git","archive","--format=tar","-o",str(archive),sha,"V6_BO"],repo)
    with tarfile.open(archive) as tar:tar.extractall(tree,filter="data")
    src=bo/"public"/"nova"
    pages=["muse-candidate.html","muse-live.html"]
    before={f:digest((src/f).read_bytes()) for f in pages}
    if args.browser:
        rendered=json.loads(run([node,tools/"muse-browser.cjs"]))
        assert len(rendered["pages"])==4 and all(r["sha256"]==before[r["file"]] for r in rendered["pages"])
        dump("browser.json",rendered)
    run(["git","apply","--check","--whitespace=error-all",str(patch)],tree)
    run(["git","apply","--whitespace=error-all",str(patch)],tree)
    guard=temp/"deny-network.cjs"
    guard.write_text("require('node:net').Socket.prototype.connect=function(){throw Error('offline only')};\n")
    env["NODE_OPTIONS"]="--require="+json.dumps(str(guard))
    info["pristinePagesSHA256"]=before
    def tests(filters,files,required=0):
        return run([node,"--test","--test-reporter=tap","--test-concurrency=1","--test-name-pattern="+filters,
                    *["test/muse-"+n+".test.mjs" for n in files]],required=required).decode()
    passed=tests(pattern,names)
    green=counts(passed)
    assert green=={"tests":16,"pass":16,"fail":0,"skipped":0,"cancelled":0,"todo":0}
    assert str(temp) not in passed and "/workspace/" not in passed and not re.search(r'https?://|^[^#].*password',passed,re.M)
    info["selected"]={"counts":green,"sha256":digest(passed.encode()),"historicalOrdinalToTargeted":{"122":1,"831":3,"834":6,"835":7,"836":8,"843":9,"844":10,"1241":12,"1247":13,"1251":14}}
    for old,new in info["selected"]["historicalOrdinalToTargeted"].items():
        if args.baseline and old!="122":
            prior=re.search(r"^not ok "+old+r" - (.+)$",tap,re.M)[1]
            assert f"ok {new} - {prior}\n" in passed
    (out/"targeted.tap").write_text(passed,encoding="utf8")
    layout=json.loads(run([node,tools/"muse-negative.mjs"]))
    assert set(layout)==set(pages)
    assert all(x["base"] and not x["realDeviceVerified"] and len(set(x["blocked"]))==24 for x in layout.values())
    dump("negative.json",layout)
    info["layoutFaultsRejected"]=sum(len(x["blocked"]) for x in layout.values())
    info["testControls"]=[]
    for id,file,matcher,unit,original,mutant in [
      (122,pages[1],"^页面接线：edit",names[0],"identity !== gen.identity || market !== gen.market || sessionRole !== 'edit'","identity !== gen.identity || sessionRole !== 'edit'"),
      (843,pages[0],"^H7 basis",names[3],"klineFresh = snapshot ? '收盘复盘' : freshness(klineLastDay)","klineFresh = freshness(klineLastDay)"),
    ]:
        p=src/file
        body=p.read_text()
        assert body.count(original)==1
        p.write_text(body.replace(original,mutant))
        try:
            rejected=tests(matcher,[unit],required=1)
            assert counts(rejected)=={"tests":1,"pass":0,"fail":1,"skipped":0,"cancelled":0,"todo":0}
            assert "ERR_ASSERTION" in rejected and re.search("^not ok 1 - "+matcher[1:],rejected,re.M)
            info["testControls"].append({"id":id,"mutation":f"{original} => {mutant}","rejected":True,"assertion":"ERR_ASSERTION"})
        finally:p.write_text(body)
    assert {f:digest((src/f).read_bytes()) for f in pages}==before
dump("summary.json",info)
print(json.dumps({"selected":green,"layoutFaultsRejected":info["layoutFaultsRejected"],"testControls":len(info["testControls"]),"browser":args.browser}))
