"""Generate the per-original-ID acceptance matrix from pinned source and this run's receipts."""
import csv
import hashlib
import json
import re
import sys
from pathlib import Path

root, receipts = (Path(p).resolve() for p in sys.argv[1:3])
load = lambda file: json.loads(file.read_text())
original = load(root / "V6_BO/docs/FAYO_FUNCTION_MIGRATION_20261115.json")["capabilities"]
prior = {c["id"]: c for c in load(root / "docs/validation/fayo-ux-depth-20261202/ROUTE_INVENTORY.json")["originalCapabilities"]}
contracts = {r["id"]: r for r in load(receipts / "api-contracts.json")["rows"]}
actions = load(receipts / "api-actions.json")["cases"]
behavior = load(receipts / "api-behavior.json")["cases"]
digest_receipt = receipts / "api-digest-native.json"
digest_native = load(digest_receipt) if digest_receipt.exists() else {}
digest_verified = all(
    digest_native.get("cases", {}).get(key, {}).get("passed") for key in
    ("discipline-edit", "discipline-view", "settings-digest-true", "settings-digest-false")
) and all(
    hashlib.sha256((root / file).read_bytes()).hexdigest() == digest_native["sha256"][file]
    for file in ("V6_BO/public/nova/market.js", "V6_BO/public/nova/operations.js", "V6_BO/server.js")
)
assert len(original) == len(prior) == len(contracts) == 117
assert {r["id"] for r in original} == set(prior) == set(contracts)
native = root / "V6_BO/public/nova"
files = {str(p.relative_to(root)): p.read_text().splitlines() for p in native.rglob("*") if p.suffix in (".js", ".mjs")}
tests = {str(p.relative_to(root)):p.read_text(errors="replace") for p in (root/"V6_BO/tests").glob("*test.*")}
source_ref = lambda name,n: f"{name}:{n}"
special = {
  "digest": ("market.js", "指数快照", "app.js", "incoming=await api('/api/state'"),
  "trust": ("app.js", "/api/lock/unlock", "app.js", "deviceToken"),
  "forgot": ("ui.js", "/api/lock/forgot", "app.js", "resetOtp=privateChallenge"),
  "verifyCode": ("ui.js", "/api/lock/verify-code", "app.js", "resetOtp=privateChallenge"),
}
for ident, suffix in [("cacheScan","cache-scan"),("cacheLedger","cache-ledger"),("diskScan","disk-scan"),("diskLedger","disk-ledger")]:
    special[ident] = ("research.js", "'"+suffix+"'", "research.js", "'/api/research/'+path")
ui_case = {"state":"digest-edit,digest-view","digest":"digest-edit,digest-view","trust":"legacy-trust-and-native-login-roles,native-login-persisted-device",
           "unlock":"native-login-persisted-device","forgot":"forgot-unconfigured-browser,native-forgot-and-verify-private-adapter",
           "verifyCode":"native-forgot-and-verify-private-adapter,otp-positive-original-adapter-private-sink",
           "pendingApprove":"legacy-trust-and-native-login-roles","pendingStatus":"legacy-trust-and-native-login-roles",
           "devices":"native-login-persisted-device","authStatus":"native-login-persisted-device","diskSave":"diskScan,diskLedger"}
for k in ("cacheScan","cacheLedger","diskScan","diskLedger"):ui_case[k]=k

ran_original = {
    "workspaceRead":"research-workspace-http", "workspaceWrite":"research-workspace-http",
    "password":"user-access-settings-http", "viewPassword":"user-access-settings-http", "bindPhone":"user-access-settings-http",
    "phone":"user-access-settings-http", "pendingApprove":"user-access-settings-http", "pendingStatus":"user-access-settings-http",
    "unlock":"user-access-settings-http", "scan":"research-route-authorization", "ledger":"research-route-authorization",
    "forgot":"otp-delivery-behavior", "capabilities":"research-route-authorization",
}

def matched(name,needle):
    for n,line in enumerate(files.get(name,[]),1):
        if needle in line:return source_ref(name,n)
    return ""

def native_ref(c,record):
    ident=c["id"];target=c["endpoint"];name=record["nativeFile"]
    if ident in special:
        f,t,g,u=special[ident]
        return ",".join(x for x in [matched("V6_BO/public/nova/"+f,t),matched("V6_BO/public/nova/"+g,u)] if x)
    # Require a delimiter after the route. /api/holdings/ops is a different contract.
    expr=re.compile(re.escape(target)+r"(?=['\"?`])")
    action=c["payload"].get("action","") if isinstance(c["payload"],dict) else ""
    actionable=action and "|" not in action
    hits=[]
    for file in dict.fromkeys([name]+list(files)):
        for n,line in enumerate(files.get(file,[]),1):
            if expr.search(line):hits.append((file,n,line))
        if hits:break
    if not hits:return ""
    same=[(f,n) for f,n,l in hits if not actionable or re.search(r"['\"]"+re.escape(action)+r"['\"]",l)]
    candidates=same or [(hits[0][0],hits[0][1])]
    # Overloaded route dispatch can pass the action separately, notably order-account.
    if actionable and not same:
        file=hits[0][0];picked=matched(file,"'"+action+"'")
        if picked:return source_ref(*candidates[0])+","+picked
    return source_ref(*candidates[0])

def test_refs(c):
    ident,ep=c["id"],c["endpoint"]
    action=c["payload"].get("action") if isinstance(c["payload"],dict) else ""
    candidates=[]
    for f,s in tests.items():
        pos=s.find(ep)
        if pos<0:continue
        if action and "|" not in action:
            pos_action=s.find("'"+action+"'")
            if pos_action<0:pos_action=s.find('"'+action+'"')
            if pos_action<0:continue
            pos=pos_action
        name=Path(f).name
        rank=0 if name.startswith("research-live-http-isolated") else 1 if "http" in name else 2
        candidates.append((rank,f,s.count("\n",0,pos)+1))
    return ",".join(source_ref(f,n) for _,f,n in sorted(candidates)[:2])

output=receipts/"api-capabilities.tsv"
with output.open("w") as fp:
    w=csv.writer(fp,delimiter="\t",lineterminator="\n")
    w.writerow(["original_id","method","contract","declared_role","original_ui_control","declared_native_route","source_binding_candidates","native_request_body_action","original_test_code_candidates_only","this_run_original_test_receipt","this_run_transport_result","this_run_native_or_service_behavior","scope_or_open_gap"])
    for c in original:
        ident=c["id"];old=prior[ident]; row=contracts[ident];notes=[]
        action=c["payload"].get("action","") if isinstance(c["payload"],dict) else ""
        strong=[]
        if ident in actions and actions[ident]["passed"]:strong.append("api-actions.json#"+ident)
        if ident in ui_case:
            for case in ui_case[ident].split(","):
                if behavior.get(case,{}).get("passed"):strong.append("api-behavior.json#"+case)
        src=native_ref(c,old)
        if ident=="digest" and digest_verified:
            src=matched("V6_BO/public/nova/market.js","await ctx.api('/api/mobile-digest'")
            notes.append("原行情详情按需读取原摘要，双视口日期/原点位/信号/静默消费")
            strong.extend("api-digest-native.json#"+k for k in ("discipline-edit","discipline-view","settings-digest-true","settings-digest-false"))
        elif ident=="digest":
            notes.append("原组合基线部分等价；当前行情 #/pulse/market-overview；idxDisc/digestSilent 完整回读待证")
        if ident=="config" and digest_verified:
            strong.extend("api-digest-native.json#"+k for k in ("settings-digest-true","settings-digest-false"))
            notes.append("仅静默布尔原控件实际双向保存、读回；其他配置须独立验证")
        if ident in ("verifyCode","forgot"):notes.append("成功为原VM私有接收器；无正式送达")
        if ident in ("paper.repairPositions","paper.archivePhantomTrades"):notes.append("已测有效零变更；异常账户正向修复待测")
        if ident in ("testPush","sourceSave","releasePublish","releaseUpdate"):notes.append("未执行正式发送、源码写入或发布")
        if not src:notes.append("未定位当前静态字符串绑定")
        if not strong and ident not in ran_original:notes.append("本轮未证明授权用户完整正向操作")
        if row.get("viewerResult")=="structured-response-only":notes.append("观看返回结构；需按字段角色契约解释")
        w.writerow([ident,c["method"],c["endpoint"],c["role"],c["native"]["control"],old["nativeRoute"],src,action,
            test_refs(c),ran_original.get(ident,""),row["observed"],",".join(strong),"; ".join(notes)])
