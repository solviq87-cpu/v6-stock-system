"""Record the #1149 external rows and run their disposable access-route checks."""
import argparse
import csv
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from http.client import HTTPConnection
import json
from pathlib import Path
import os
import re
import secrets
import shutil
import socket
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
VALIDATION = ROOT.parent / "docs" / "validation"
PHONE = "12025550123"  # fictional NANP number, never dialed
MASK = "120******23"
HOOK_ID = "local-fixture-private"
LOCK = "/api/lock/"

# Intercept the exact synthetic Feishu destination before opening any socket.
# Other outbound connections fail. The original route and its queue run unchanged.
TRANSPORT = r"""
const fs = require('node:fs');
const https = require('node:https');
const { EventEmitter } = require('node:events');
const { Readable } = require('node:stream');
const dir = process.env.FAYO_FIXTURE_DIR;
const target = '/open-apis/bot/v2/hook/local-fixture-private';
const rename = fs.renameSync;
fs.renameSync = function (source, destination) {
  if (require('node:path').basename(destination) === 'access.json' &&
      fs.existsSync(dir + '/fixture-access-write-failure')) {
    throw new Error('Injected access persistence failure');
  }
  return rename(source, destination);
};
require('node:net').Socket.prototype.connect = function () {
  throw new Error('Outbound sockets disabled in disposable verification');
};
https.request = function (options, callback) {
  if (options.hostname !== 'open.feishu.cn' || options.path !== target || options.method !== 'POST') {
    throw new Error('Outbound HTTPS disabled in disposable verification');
  }
  const request = new EventEmitter();
  request.destroy = () => {};
  request.end = payload => {
    const text = JSON.parse(String(payload)).content.text;
    fs.appendFileSync(dir + '/fixture-inbox', JSON.stringify(text) + '\n', {mode:0o600});
    const mode = fs.readFileSync(dir + '/fixture-mode', 'utf8');
    setImmediate(() => {
      if (mode === 'disconnect') return request.emit('error', new Error('fixture disconnect'));
      const response = Readable.from([Buffer.from(JSON.stringify(mode === 'accept' ? {code:0} : {code:9499}))]);
      response.statusCode = 200;
      callback(response);
    });
  };
  return request;
};
"""


def request(port, path, method="GET", body=None, token=None, cookie=None):
    conn = HTTPConnection("127.0.0.1", port, timeout=12)
    headers = {"Origin": f"http://127.0.0.1:{port}"}
    if body is not None:
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = "Bearer " + token
    if cookie:
        headers["Cookie"] = cookie
    try:
        payload = json.dumps(body) if isinstance(body, dict) else body
        conn.request(method, path, body=payload, headers=headers)
        response = conn.getresponse()
        data = response.read()
        try:
            result = json.loads(data)
        except ValueError:
            result = {}
        return response.status, result, dict(response.getheaders())
    finally:
        conn.close()


@contextmanager
def server(directory, setup_key, private=False):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    env = dict(PATH=os.environ["PATH"], HOME=str(directory), HOST="127.0.0.1", PORT=str(port),
               QD_CLOUD="1", V6_ISOLATED_BOOT_SMOKE="1", QD_REQUIRE_SETUP_TOKEN="1",
               QD_SETUP_TOKEN=setup_key, FAYO_FIXTURE_DIR=str(directory), TZ="Asia/Shanghai",
               RELEASE_BOX=str(directory / "release-box"), RELEASE_LIST_DIR=str(directory / "release-list"),
               CHANGES_STATE_FILE=str(directory / "fixture-changes.json"))
    if private:
        env["V6_FEISHU_PRIVATE_WEBHOOK"] = "https://open.feishu.cn/open-apis/bot/v2/hook/" + HOOK_ID
    with (directory / "server.log").open("wb") as log:
        proc = subprocess.Popen(["node", "--require", "./fixture.cjs", "server.js"], cwd=directory,
                                env=env, stdout=log, stderr=log)
        try:
            for _ in range(100):
                if proc.poll() is not None:
                    raise RuntimeError(f"Disposable server exited ({proc.returncode})")
                try:
                    request(port, LOCK + "status")
                    break
                except (ConnectionError, OSError):
                    time.sleep(0.1)
            else:
                raise RuntimeError("Disposable server did not listen")
            yield port
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()


def read_rows(validation):
    with (validation / "fayo-1149-development.json").open(encoding="utf-8") as source:
        tasks = [task for task in json.load(source)["tasks"] if task["state"] == 5]
    with (validation / "fayo-168-20261217/items.csv").open(encoding="utf-8-sig", newline="") as source:
        rows = {row["编号"]: row for row in csv.DictReader(source)}
    if len(tasks) != 64 or len({task["id"] for task in tasks}) != 64:
        raise ValueError("Expected 64 distinct original state=5 rows")
    return [(task, rows[task["id"]]) for task in tasks]


def inbox(directory):
    path = directory / "fixture-inbox"
    return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []


def verify(directory):
    for name in ("public", "src", "config", "scripts", "strategies", "server"):
        shutil.copytree(ROOT / name, directory / name)
    for source in (*ROOT.glob("*.js"), ROOT / "package.json"):
        shutil.copyfile(source, directory / source.name)
    (directory / "fixture.cjs").write_text(TRANSPORT)
    mode = directory / "fixture-mode"
    mode.write_text("accept")
    setup, password, viewer_pwd = (secrets.token_hex(18) for _ in range(3))
    edit_fp, view_fp, fresh_fp = (secrets.token_hex(12) for _ in range(3))
    proof = {}

    def call(path, body=None, token=None, cookie=None):
        return request(port, path, "GET" if body is None else "POST", body, token, cookie)[1]

    def locked(path, body=None, token=None, cookie=None):
        return call(LOCK + path, body, token, cookie)

    def denied(result):
        assert result.get("ok") is False or result.get("locked") is True, result.keys()
        assert not ({"token", "deviceToken", "otpToken", "resetToken"} & result.keys())

    with server(directory, setup) as port:
        initial = locked("status")
        assert initial["role"] is None and initial["hasPassword"] is False
        assert locked("setup", dict(role="edit", password=password, setupToken=setup))["ok"]
        editor = locked("unlock", dict(role="edit", password=password, fp=edit_fp))["deviceToken"]
        assert locked("change", dict(password=password, newPassword=viewer_pwd, role="view"), editor)["ok"]
        pending = locked("trust", dict(password=viewer_pwd, role="view", fp=view_fp, name="Disposable viewer"))
        assert pending["pending"] and "token" not in pending
        assert locked("pending-approve", dict(req=pending["req"], allow=True), editor)["ok"]
        view = locked("pending-status?req=" + pending["req"])["token"]
        assert locked("status", token=view)["role"] == "view"
        alternate = locked("unlock", dict(role="view", password=viewer_pwd, fp=fresh_fp, name="Disposable denied device"))
        assert alternate["pending"]
        assert locked("pending-approve", dict(req=alternate["req"], allow=False), editor)["ok"]
        assert locked("pending-status?req=" + alternate["req"])["state"] == "denied"
        proof["C15"] = {"approved": True, "denied": True, "scope": "临时 HTTP 设备"}
        change = dict(password=password, newPassword=viewer_pwd, role="view")
        denied(locked("change", change))
        denied(locked("change", change, view))
        denied(locked("change", {**change, "password": "wrong"}, editor))
        assert locked("change", change, editor)["unchanged"] is True
        assert locked("status", token=view)["role"] == "view"
        denied(locked("change", {**change, "role": "other"}, editor))
        bind = dict(currentPassword=password, phone=PHONE)
        denied(locked("bind-phone", bind))
        denied(locked("bind-phone", bind, view))
        denied(locked("bind-phone", {**bind, "phone": "invalid"}, editor))
        assert locked("phone", token=editor)["bound"] is False
        bound = locked("bind-phone", bind, editor)
        assert bound["ok"] and bound["bound"] is True and bound["masked"] == MASK
        assert bound["ownershipVerified"] is False
        for token in (None, view, editor):
            phone = locked("phone", token=token)
            status = locked("status", token=token)
            expected = MASK if token == editor else None
            assert phone == dict(ok=True, bound=True, masked=expected, ownershipVerified=False)
            assert status["boundPhone"] == expected and status["local"] is False
            assert ("gen" in status) == (token == editor)
            assert PHONE not in json.dumps(status)
        for key in ("bound", "masked", "ownershipVerified"):
            proof[{"bound":"FD074", "masked":"FD075", "ownershipVerified":"FD076"}[key]] = {
                "field": key, "write": bound[key], "read": locked("phone", token=editor)[key]}
        unavailable = locked("forgot", dict(phone=PHONE))
        assert unavailable.get("code") == "OTP_CHANNEL_UNAVAILABLE"
        denied(locked("trust", dict(role="edit", password=viewer_pwd, fp=fresh_fp)))
        denied(locked("unlock", dict(role="edit", password=viewer_pwd, fp=fresh_fp)))
        denied(locked("unlock", "{", editor))
        relogin = locked("unlock", dict(role="auto", password=password, fp=edit_fp))
        assert relogin["role"] == "edit"
        editor = relogin["deviceToken"]
        proof["RT028"] = {"rejectsAnonymousViewerWrongPasswordAndRole": True, "unchangedPreservesViewer": True}
        proof["RT034"] = {"privateMaskOnlyEditor": True, "boundFlagPublic": True}
        status_result = request(port, LOCK + "status", "POST", {}, editor)
        assert status_result[0] == 405 and status_result[1].get("role") is None
        assert "no-store" in request(port, LOCK + "status", token=editor)[2]["Cache-Control"]
        proof["RT036"] = {"threeRoles": True, "getNoStore": True, "postStatus": status_result[0],
                          "postReturnedRole": status_result[1].get("role")}
        proof["RT037"] = {"viewerCannotSelectEditor": True, "viewerPendingApproval": True}
        proof["RT038"] = {"viewerCannotSelectEditor": True, "malformedJsonDenied": True, "validRetry": True}
        release_action = dict(files=[])
        denied(call("/api/release/publish", release_action, editor))
        denied(call("/api/release/update", dict(file="", stage=""), editor))
        assert not (directory / "release_command.d").exists()
        release_file = "disposable-request.md"
        release_box = directory / "release-box"
        release_box.mkdir()
        release_request = release_box / release_file
        release_request.write_text("- 状态：pending\n", encoding="utf-8")
        (directory / "release_box_sync.json").write_text(json.dumps({
            "requests": [{"file": release_file, "status": "pending"}]}))
        payload = dict(files=[release_file])
        denied(call("/api/release/publish", payload, view))
        queued = call("/api/release/publish", payload, editor)
        assert queued["ok"] and queued["queued"] and queued["count"] == 1
        assert call("/api/release/publish", payload, editor)["dedup"]
        stored_commands = list((directory / "release_command.d").glob("*.json"))
        assert len(stored_commands) == 1 and json.loads(stored_commands[0].read_text())["files"] == [release_file]
        proof["FN065"] = {"emptySelectionAndViewerRejected": True, "localQueueCount": 1,
                          "duplicateDeduped": True, "released": False}
        review = dict(file=release_file, stage="verified", detail="isolated fixture review")
        denied(call("/api/release/update", review, view))
        updated = call("/api/release/update", review, editor)
        assert updated["ok"] and updated["stage"] == "verified"
        assert "verified（isolated fixture review）" in release_request.read_text(encoding="utf-8")
        proof["FN066"] = {"invalidReviewAndViewerRejected": True, "localFileStage": updated["stage"],
                          "released": False}
        shortline_path = "/api/shortline?archiveOnly=1"
        denied(call(shortline_path))
        denied(call(shortline_path, token=view))
        shortline_archive = call(shortline_path, token=editor)
        assert shortline_archive and not shortline_archive.get("locked")
        shortline_live = call("/api/shortline", token=view)
        shortline_post = request(port, "/api/shortline", "POST", {}, view)
        assert shortline_post[0] == 405
        assert "no-store" in request(port, shortline_path, token=editor)[2]["Cache-Control"]
        proof["RT095"] = {"anonymousDenied": True, "viewerArchiveDenied": True,
                          "getNoStore": True, "postStatus": shortline_post[0],
                          "viewerOrdinaryLocked": shortline_live.get("locked", False),
                          "viewerOrdinaryKeys": sorted(shortline_live.keys()),
                          "editorArchiveKeys": sorted(shortline_archive.keys())}

    with server(directory, setup, private=True) as port:
        assert locked("status", token=editor)["role"] == "edit"
        denied(locked("bind-phone", bind, view))
        assert locked("bind-phone", bind, editor).get("code") == "OTP_REQUIRED"
        assert locked("change", change, editor).get("code") == "OTP_REQUIRED"
        assert locked("trust", dict(role="edit", password=password, fp=fresh_fp)).get("code") == "OTP_REQUIRED"
        assert locked("unlock", dict(role="edit", password=password, fp=fresh_fp)).get("code") == "OTP_REQUIRED"
        trusted = locked("trust", dict(role="edit", password=password, fp=edit_fp), editor)
        assert trusted["ok"]
        unlocked = locked("unlock", dict(role="edit", password=password, fp=edit_fp), trusted["deviceToken"])
        assert unlocked["ok"]
        editor = unlocked["deviceToken"]

        def await_inbox(count):
            for _ in range(120):
                messages = inbox(directory)
                if len(messages) >= count:
                    return messages[-1]
                time.sleep(0.1)
            raise RuntimeError("No synthetic channel receipt")

        def issue(purpose, token=None):
            before = len(inbox(directory))
            body = dict(purpose=purpose)
            if purpose == "reset-password":
                body["phone"] = PHONE
            _, receipt, headers = request(port, LOCK + "forgot", "POST", body, token)
            assert receipt["ok"], receipt.get("code") or receipt.get("error")
            match = re.search(r"本次验证码：([0-9]{6})", await_inbox(before + 1))
            assert match
            cookie = headers.get("Set-Cookie", "").split(";", maxsplit=1)[0]
            return receipt, match[1], cookie

        denied(locked("forgot", dict(phone="invalid")))
        denied(locked("forgot", dict(purpose="bind-phone"), view))
        challenge, code, cookie = issue("reset-password")
        ticket_body = dict(purpose="reset-password", ticket=challenge["ticket"])
        denied(locked("otp-delivery", ticket_body))
        denied(locked("otp-delivery", ticket_body, cookie="fayo_otp_origin=" + secrets.token_hex(24)))
        denied(locked("otp-delivery", {**ticket_body, "purpose": "bind-phone"}, editor))
        for _ in range(100):
            delivery = locked("otp-delivery", ticket_body, cookie=cookie)
            if delivery.get("deliveryStatus") == "accepted":
                break
            time.sleep(0.05)
        else:
            raise RuntimeError("Synthetic accepted receipt did not reach original queue")
        verify_body = {**ticket_body, "code": code}
        denied(locked("verify-code", verify_body))
        denied(locked("verify-code", verify_body, cookie="fayo_otp_origin=" + secrets.token_hex(24)))
        denied(locked("verify-code", {**verify_body, "code": "invalid"}, cookie=cookie))
        with ThreadPoolExecutor(max_workers=2) as workers:
            verification = list(workers.map(lambda _: locked("verify-code", verify_body, cookie=cookie), range(2)))
        accepted = [result for result in verification if result["ok"]]
        assert len(accepted) == 1 and 0 < accepted[0]["expiresIn"] <= challenge["expiresIn"] <= 300
        denied(locked("otp-delivery", ticket_body, cookie=cookie))
        assert 0 < challenge["resendAfter"] <= 60 and challenge["deliveryChannel"] == "private-feishu"
        for item, field in zip(("FD067","FD068","FD069","FD070"), ("expiresIn","resendAfter","deliveryStatus","deliveryChannel")):
            proof[item] = {"field": field, "value": challenge[field], "transport":"local simulation"}
        proof["FD073"] = {"field":"expiresIn", "value":accepted[0]["expiresIn"], "transport":"local simulation"}
        proof["RT030"] = {"invalidPhoneAndViewerDenied": True, "unconfiguredThenLocalIssued": True}
        proof["RT031"] = {"noCookieWrongCookieAndPurposeDenied": True, "localAcceptedThenConsumed": True}
        proof["RT039"] = {"wrongDeviceAndCodeDenied": True, "concurrentValidVerificationSuccesses": len(accepted)}

        binding, binding_code, _ = issue("bind-phone", editor)
        bind_request = dict(purpose="bind-phone", ticket=binding["ticket"], code=binding_code)
        denied(locked("verify-code", bind_request, view))
        grant = locked("verify-code", bind_request, editor)
        assert grant["ok"]
        denied(locked("bind-phone", {**bind, "otpToken":grant["otpToken"]}, view))
        fail_writes = directory / "fixture-access-write-failure"
        bind_with_grant = {**bind, "otpToken": grant["otpToken"]}
        fail_writes.touch()
        try:
            failed = locked("bind-phone", {**bind_with_grant, "phone": "12025550124"}, editor)
            denied(failed)
            assert "保存失败" in failed["error"]
            assert locked("phone", token=editor)["masked"] == MASK
        finally:
            fail_writes.unlink()
        with ThreadPoolExecutor(max_workers=2) as workers:
            binds = list(workers.map(lambda _: locked("bind-phone", bind_with_grant, editor), range(2)))
        assert sum(result["ok"] for result in binds) == 1
        assert any(result.get("code") == "OTP_REQUIRED" for result in binds)
        assert locked("bind-phone", bind_with_grant, editor).get("code") == "OTP_REQUIRED"
        proof["RT027"] = {"anonymousViewerWrongPhoneDenied": True, "requiredProof": True,
                          "failedWritePreservesPriorBindingAndGrant": True, "concurrentSaves": 1,
                          "otherRoleAndReplayDenied": True, "editorReadback": locked("phone", token=editor)["masked"]}
        proof["RT028"]["configuredPrivateChannelRequiresProof"] = True
        proof["RT037"]["newDeviceRequiresProofAndKnownDeviceSucceeds"] = True
        proof["RT038"]["newDeviceRequiresProofAndKnownDeviceSucceeds"] = True
        proof["UI06"] = {"localIssueVerifyAndBind": True, "realDelivery": False, "passwordResetRun": False}

        for token in (None, view):
            denied(call("/api/settings/feishu", token=token))
            denied(call("/api/settings/feishu", dict(action="unknown"), token))
        settings = call("/api/settings/feishu", token=editor)
        assert settings["ok"] and HOOK_ID not in json.dumps(settings)
        refused = call("/api/settings/feishu", dict(action="unknown"), editor)
        assert refused["ok"] is False
        proof["RT094"] = {"anonymousAndViewerDenied": True, "editorReadRedacted": True, "invalidWriteDenied": True}
        denied(call("/api/test-push", {}, view))
        results = {}
        for fixture_mode, expected in (("accept","accepted"), ("reject","rejected"), ("disconnect","unknown")):
            mode.write_text(fixture_mode)
            receipt = call("/api/test-push", {}, editor)
            assert receipt["gatewayStatus"] == expected
            assert receipt["ok"] is (expected == "accepted")
            results[expected] = receipt
        proof["FN063"] = {"syntheticGatewayOutcomes": list(results), "externalDelivery":False}
        for item, field in zip(("FD008","FD009","FD010","FD011","FD012"), ("ok","gatewayStatus","channel","mask","tip")):
            proof[item] = {"field":field, "values": {key: receipt[field] for key, receipt in results.items()}}
    return proof


# Each original row keeps its own external prerequisite and minimum permission.
REQUIREMENTS = {
    "04.a": ("逐日合法历史全市场名册及同日行情", "授权读取、存储并用历史名册运行隔离全市场扫描"),
    "04.b": ("含新股、停复牌、ST 和退市有效区间的历史名册", "授权历史状态档逐日读取及离线研究"),
    "15.b": ("原跳水分钟行情、策略触发及推送各端时间戳", "批准只读原回执及指定私密接收端现场实测"),
    "23.a": ("原公告或政策原文、发布时间、首次可知时和更正轨迹", "确认具体历史来源允许离线研究"),
    "49.d": ("独立股票与日期段及五期限成熟新闻对照样本", "批准合法新闻时点和历史行情用于对照回放"),
    "80.p": ("所有尚未签收原项各自的执行证据", "由各项所有者分别批准和签收"),
    "C15": ("真实编辑设备和独立观看设备全流程", "所有者用专用测试身份现场允许、拒绝、撤销并核对"),
    "C18": ("ETF 及资金逐条带口径、来源和时点的原样本", "批准读取原始数据并在现场双端查看"),
    "C19": ("带首次可知时点且有更正或失效样本的原事件", "批准读取事件原档和现场双端核对"),
    "FN063": ("指定私密收件端、原网关回执及设备实收", "所有者明确批准单次测试消息和接收目标"),
    "FN065": ("独立待发布请求及经授权的收箱/发布端", "所有者明确批准选择的请求及投放前验收"),
    "FN066": ("受控发布状态转换及独立复核记录", "所有者明确批准对指定试验请求记录复核结果"),
    "FD008": ("真实原界面测试推送的 ok 字段", "批准向指定私密收件端测试一次并核对"),
    "FD009": ("真实网关受理、拒绝或未知结果原回包", "批准只读该次指定私密测试回执"),
    "FD010": ("真实原界面显示所选私密通道", "批准核对指定测试通道"),
    "FD011": ("实际私密通道脱敏标识核对", "管理端仅核对脱敏值，不导出地址或密钥"),
    "FD012": ("真实测试反馈中空值、拒绝与未知提示", "批准对指定测试回执作只读展示核对"),
    "FD067": ("真实找回签发回执及秒数显示", "所有者批准专用测试身份的一次私密验证码请求"),
    "FD068": ("真实找回界面重发倒计时及限流回执", "所有者批准专用测试身份的限次重试窗口"),
    "FD069": ("真实私密投递原回执和设备确认", "批准专用私密测试收件端与原结果读取"),
    "FD070": ("实际账户私密验证码通道显示", "批准只读核对原身份私密通道"),
    "FD073": ("实际设备验证结果和有效期", "所有者在专用测试身份上完成一次验证码验证"),
    "FD074": ("实际设备合法绑定与回读", "所有者批准专用测试身份和找回标识的绑定"),
    "FD075": ("实际设备合法绑定的脱敏回读", "所有者批准并只展示脱敏的测试找回标识"),
    "FD076": ("实际操作仍明确未证明归属", "所有者批准使用其指定测试标识和实机"),
    "RT027": ("绑定授权矩阵仍缺异会话、设备撤权与真实现场", "本地扩展可直接执行，现场仅测试身份须所有者允许"),
    "RT028": ("改密保存中断、重试及原私密确认成功路径", "本地扩展可直接执行，现场改密须独立测试身份"),
    "RT030": ("原私密通道不可达和异会话重试、限流恢复", "本地故障扩展可直接执行，现场验证码须指定收件授权"),
    "RT031": ("原网关失败及未知状态与恢复的完整分支", "本地故障可直接执行，原回执读取需私密管理员批准"),
    "RT034": ("公开状态和脱敏字段的断线、异常方法及重启回读", "隔离补证无需额外授权，现场只读核验须所有者同意"),
    "RT036": ("现场身份、网关层与真实隔离代理后的状态回读", "现场仅允许授权身份及只读状态检查"),
    "RT037": ("新设备合法完成私密验证后重试、跨设备及过期", "本地扩展可直接执行，现场须所有者明确批准新测试设备"),
    "RT038": ("合法新设备校验、撤权后重连及限流恢复", "本地扩展可直接执行，现场须批准专用身份与设备"),
    "RT039": ("过期或真实网关异常之后的安全重新签发", "本地故障可直接执行，现场须指定私密收件授权"),
    "RT094": ("可信编辑者授权配置更新、并发修订及失败恢复", "本地使用临时机器人；现场改配置须原管理者批准"),
    "RT095": ("实际原短线结果及授权恢复回读", "批准读取对应行情和现场只读业务，不触发发送"),
    "R17": ("带正式候选信号和因子分解的盘中原档", "批准读取原信号和指定时段现场回放"),
    "R21": ("实际雷达触发、两通道回执和实收", "批准特定雷达触发与每个接收端测试消息"),
    "R22": ("实际桌面手机同源页面及动作回执", "允许专用双端账号、真实设备及只读检查"),
    "R24": ("生产交易时段行情身份、原始时间及路由回执", "批准生产只读核对和供应商许可的样本检查"),
    "REPORT06": ("提前冻结规则、首次可知数据、成本及独立样本外收益", "批准原数据的离线回测与费用模型取值"),
    "REPORT08": ("iOS 和电脑实机实操及同源回执", "指定实机和现场测试身份，授权其登录"),
    "REPORT10": ("跨时段长跑、资源增长及故障恢复记录", "批准在专用环境长期运行及读取指标"),
    "SYS04": ("证券状态历史有效区间、退市与退市前停牌样本", "授权合法状态档及离线研究"),
    "SYS31": ("网络、数据库、缓存、队列及历史增量的长稳观测", "批准在隔离环境长跑和记录容量，无需生产写权限"),
    "SYS43": ("所有者 Ubuntu/WSL 与自启、升级、重启全量回归", "所有者批准指定环境和自启配置变更"),
    "SYS45": ("指定国内镜像、同步规则和实测网络", "仓库所有者批准 Gitee 目标及最小同步凭据"),
    "SYS46": ("自然形成的 60 交易日原始因子和升级复核", "指定只读采样、存储与升级守门审批人"),
    "SYS47": ("现行零费用远程 HTTPS 地址和手机真机", "所有者批准通过原网关和专用身份访问"),
    "SYS48": ("已授权管理端发现服务与实际版本、行情及回执", "批准工作台发现入口与限定只读核对"),
    "STR12": ("原信号达到 T+1/3/5/10/20 并含缺价、停牌、未运行记录", "批准按自然交易日读取已成熟回执"),
    "EV12": ("接力 05、06、07 同日真实封单及各阶段晋级证据", "批准合法盘口数据与现场独立复核"),
    "UI06": ("真实账户与指定实机签发、验证、换绑及恢复", "所有者批准独立测试账号和私密收件端"),
    "ACT11": ("iOS 横屏原生 K 线交互和桌面对应状态", "批准测试设备、登录及只读行情"),
    "ACT14": ("实际历史信号和周六清除结果的双端实机", "批准读取原档和实机只读检查"),
    "ACT15": ("A/B 原委托、部分成交、撤单、限价及拒绝记录", "授权脱敏原证据和专用实机，不发真实委托"),
    "ACT17": ("实际 iOS 原生日期控件、错股和缺档反馈", "批准已有测试数据、设备及只读登录"),
    "SITE01": ("iOS 和电脑实机、同账户原页面结果", "批准指定的现场专用登录和设备访问"),
    "SITE02": ("所有者确认真实身份及可读写边界", "所有者提供受控的两类测试身份及现场访问"),
    "SITE03": ("两通道实际发送、设备收件及回执", "所有者明确批准各通道、收件人和次数"),
    "SITE04": ("授权生产安装后身份、版本与回退验证", "所有者指定版本和发布窗口并明确批准安装或回退"),
    "OUT06": ("逐任务实际合并、运行回执和签收归档", "合并者、环境所有者和验收人分别记录授权事实"),
    "MD34": ("有原事件编号和时点的证券盘口逐事件流", "原数据提供者确认免新增费的自动读取、保存和验收用途"),
    "MD35": ("板块逐事件原文、事件时钟和当日生效成分", "原数据提供者确认免新增费的读取和成分交叉核验用途"),
}


def report(validation, proof):
    rows = []
    for task, raw in read_rows(validation):
        item = task["id"]
        prerequisite, authority = REQUIREMENTS[item]
        evidence = proof.get(item)
        rows.append({
            "id": item,
            "originalTask": raw["独立验收对象"],
            "originalState": task["state"],
            "basis": task["basis"],
            "sourceEntry": raw["代码或证据入口"],
            "zeroCostActions": (["重新核对原编号、历史证据和独立条件", "执行隔离原接口并保留实测回执"]
                                if evidence is not None else ["重新核对原编号、历史证据和独立条件"]),
            "outstanding": prerequisite,
            "requiredAuthorization": authority,
            "evidence": {"original": raw["证据或现状"], "localRun": evidence},
        })
    return {"rows": rows, "total": len(rows), "localEvidenceRows": len(proof),
            "scope": "新临时账号、临时磁盘、回环 HTTP、Feishu 传输在进程内模拟，未部署或外发"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    options = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="fayo-external-check-") as temp:
        result = report(VALIDATION, verify(Path(temp)))
    options.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
