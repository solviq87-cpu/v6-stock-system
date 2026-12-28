"""Verify the original access controls on one disposable local instance."""
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ENTRY = "/nova/index.html"
STATUS = "/api/lock/status"


def launch(directory, port, setup_key):
    for name in ("public", "src", "config", "scripts", "strategies", "server"):
        shutil.copytree(ROOT / name, directory / name)
    for source in (*ROOT.glob("*.js"), ROOT / "package.json"):
        shutil.copy(source, directory)
    env = dict(PATH=os.environ["PATH"], HOME=str(directory), HOST="127.0.0.1", PORT=str(port),
               QD_CLOUD="1", V6_ISOLATED_BOOT_SMOKE="1", QD_REQUIRE_SETUP_TOKEN="1",
               QD_SETUP_TOKEN=setup_key, TZ="Asia/Shanghai")
    return subprocess.Popen(["node", "server.js"], cwd=directory, env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def verify(browser, base, setup_key, isolation=False):
    def page_at(width):
        page = browser.new_page(viewport=dict(width=width, height=900), service_workers="block")
        page.context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base + "/") else route.abort())
        page.set_default_timeout(10000)
        return page

    def call(path, body=None, token=None):
        headers = {"Origin": base}
        if token:
            headers["Authorization"] = "Bearer " + token
        return editor.request.fetch(base + path, method="GET" if body is None else "POST",
                                    headers=headers, data=body).json()

    def button(page, name):
        return page.get_by_role("button", name=name, exact=True)

    def capture(page, path, action, method="POST"):
        with page.expect_response(lambda r: urlsplit(r.url).path == path and r.request.method == method) as result:
            action()
        return result.value.json()

    def gate(page, password, name="隔离编辑设备", role="edit"):
        page.get_by_label("访问口令", exact=True).fill(password)
        page.get_by_label("这台设备的名称").fill(name)
        page.get_by_label("登录身份").select_option(role)

    def password_change(role, current, new):
        label = "编辑" if role == "edit" else "只读"
        form = editor.locator("form").filter(has=editor.get_by_role("heading", name="更换" + label + "口令"))
        fields = form.locator('input[type="password"]')
        for index, value in enumerate((current, new, new)):
            fields.nth(index).fill(value)
        button(form, "保存").click()
        return capture(editor, "/api/lock/change", lambda: button(form, "确认保存").click())

    editor, viewer, redeemed = (page_at(width) for width in (1440, 390, 390))
    original, viewing, replacement = (secrets.token_hex(18) for _ in range(3))
    initial = call(STATUS)
    assert initial["role"] is None and initial["hasPassword"] is False and not initial["feishuReady"]
    assert call("/api/lock/setup", dict(role="edit", password=original))["ok"] is False
    editor.goto(base + ENTRY + "#/settings/security")
    gate(editor, original)
    editor.get_by_label("初始化凭证（按部署要求填写）").fill(setup_key)
    setup = capture(editor, "/api/lock/setup", lambda: button(editor, "创建口令并进入绯曜").click())
    assert setup["ok"] and setup["role"] == "edit" and call(STATUS, token=setup["token"])["hasPassword"]
    expect(button(editor, "账户与授权")).to_be_visible()
    button(editor, "账户与授权").click()
    button(editor, "退出当前会话").click()
    gate(editor, original)
    login = capture(editor, "/api/lock/unlock", lambda: button(editor, "进入绯曜").click())
    editor_token = login["deviceToken"]
    expect(button(editor, "账户与授权")).to_be_visible()
    changed = password_change("view", original, viewing)
    assert changed["ok"] and changed["role"] == "view" and changed["unchanged"] is False
    assert changed["purpose"] == "change-password" and "token" not in changed
    expect(editor.get_by_text("只读口令已更新。", exact=True)).to_be_visible()
    assert call(STATUS, token=editor_token)["hasViewPassword"]
    unchanged = password_change("view", original, viewing)
    assert unchanged["unchanged"] is True and "token" not in unchanged
    expect(editor.get_by_text("只读口令与已保存值一致。", exact=True)).to_be_visible()
    viewer.goto(base + ENTRY + "#/settings/security")
    gate(viewer, viewing, "隔离观察审批", "view")
    pending = capture(viewer, "/api/lock/unlock", lambda: button(viewer, "进入绯曜").click())
    assert pending["ok"] and pending["pending"] and "token" not in pending
    pending_path = "/api/lock/pending-status?req=" + pending["req"]
    assert call(pending_path) == {"ok": True, "state": "pending"}
    expect(viewer.get_by_text("申请已提交，等待开发者批准此设备。", exact=True)).to_be_visible()
    if isolation:
        gate_name="同网独立观察"
        redeemed.goto(base + ENTRY + "#/settings/security")
        gate(redeemed, viewing, gate_name, "view")
        other=capture(redeemed, "/api/lock/unlock", lambda: button(redeemed, "进入绯曜").click())
        assert other["pending"] and other["req"]!=pending["req"]
        pending_list=call("/api/lock/pending-list",token=editor_token)["list"]
        assert len(pending_list)==2 and len({x["ip"] for x in pending_list if x["ip"]})==1
        for change in [{},dict(allow="false"),dict(allow=1)]:
            denied_request=call("/api/lock/pending-approve",dict(req=pending["req"],**change),editor_token)
            assert denied_request["ok"] is False and call(pending_path)["state"]=="pending"
    editor.goto(base + ENTRY + "#/settings/devices")
    button(editor, "读取访问申请").click()
    button(editor.locator("article").filter(has_text="隔离观察审批"), "允许").click()
    button(editor.get_by_role("alertdialog"), "确认执行").click()
    expect(button(viewer, "账户与授权")).to_be_visible()
    viewer_token = viewer.evaluate("localStorage.getItem('qd_device')")
    assert call(STATUS, token=viewer_token)["role"] == "view" and call(pending_path)["state"] == "gone"
    denied = ["/api/auth/code", "/api/lock/revoke", "/api/lock/change"]
    for path, body in zip(denied, (dict(role="view"), dict(id="a" * 8), dict(role="edit", password=original, newPassword=replacement))):
        assert call(path, body, viewer_token).get("ok") is False
    if isolation:
        other_path="/api/lock/pending-status?req="+other["req"]
        assert call(other_path)==dict(ok=True,state="pending")
        assert not redeemed.evaluate("localStorage.getItem('qd_device')")
        button(editor, "读取访问申请").click()
        button(editor.locator("article").filter(has_text=gate_name), "允许").click()
        button(editor.get_by_role("alertdialog"), "确认执行").click()
        expect(button(redeemed,"账户与授权")).to_be_visible()
        other_token=redeemed.evaluate("localStorage.getItem('qd_device')")
        assert other_token and other_token!=viewer_token and call(STATUS,token=other_token)["role"]=="view"
        devices=call("/api/lock/devices",token=editor_token)["items"]
        identifier=next(v["id"] for v in devices if "隔离观察审批" in v["name"])
        for size in (0,1,7):
            assert call("/api/lock/revoke",dict(id=identifier[:size]),editor_token)["ok"] is False
        for invalid in [None,"admin",1]:
            reply=call("/api/auth/code",dict(role=invalid),editor_token)
            assert reply["ok"] is False and "code" not in reply
        assert call(STATUS,token=viewer_token)["role"]=="view"
    row = editor.locator("tr").filter(has_text="隔离观察审批")
    button(row, "撤销").click()
    rev = capture(editor, "/api/lock/revoke", lambda: button(editor.get_by_role("alertdialog"), "确认执行").click())
    assert rev["ok"] and rev["revoked"] == 1
    assert not any("隔离观察审批" in item["name"] for item in call("/api/lock/devices", token=editor_token)["items"])
    expect(viewer.get_by_role("heading", name="欢迎来到绯曜。")).to_be_visible(timeout=20000)
    assert viewer.evaluate("!localStorage.getItem('qd_device') && !localStorage.getItem('qd_role')")
    if isolation:
        assert call(STATUS,token=viewer_token).get("role") is None
        assert not call("/api/lock/devices",token=viewer_token).get("items")
        assert call(STATUS,token=editor_token)["role"]=="edit"
        redeemed.reload()
        expect(button(redeemed,"账户与授权")).to_be_visible()
        assert call(STATUS,token=other_token)["role"]=="view"
        return dict(scope="three Chromium contexts on one isolated loopback server",widths=[1440,390,390],
                    SYS25=dict(denied=denied,revokedSessionCleared=True,otherSessions=["edit","view"]),
                    SYS26=dict(sameExit=True,simultaneousPending=2,invalidDecisionsDenied=3,independentGrants=2),
                    SYS27=dict(invalidRolesDenied=3,rejectedPrefixLengths=[0,1,7],revoked=rev["revoked"]),
                    externalDeliveryConfigured=False)
    editor.goto(base + ENTRY + "#/settings/security")
    button(editor, "生成一次性授权码").click()
    code = capture(editor, "/api/auth/code", lambda: button(editor.get_by_role("alertdialog"), "确认执行").click())
    assert code["ok"] and code["role"] == "view" and code["expMin"] == 5
    redeemed.goto(base + ENTRY + "#/settings/security")
    redeemed.get_by_text("使用设备授权码", exact=True).click()
    redeemed.get_by_label("设备授权码", exact=True).fill(code["code"])
    receipt = capture(redeemed, "/api/auth/redeem", lambda: button(redeemed, "兑换并登录").click())
    assert receipt["ok"] and call(STATUS, token=receipt["deviceToken"])["role"] == "view"
    assert call("/api/auth/redeem", dict(code=code["code"]))["ok"] is False
    expect(button(redeemed, "账户与授权")).to_be_visible()
    button(redeemed, "账户与授权").click()
    expect(redeemed.get_by_role("dialog")).to_contain_text("当前身份：只读观察者")
    button(redeemed, "退出当前会话").click()
    expect(redeemed.get_by_role("heading", name="欢迎来到绯曜。")).to_be_visible()
    assert redeemed.evaluate("!localStorage.getItem('qd_device') && !localStorage.getItem('qd_role') && !document.querySelector('.fy-main')")
    updated = password_change("edit", original, replacement)
    assert updated["ok"] and updated["role"] == "edit" and updated["unchanged"] is False
    assert updated["purpose"] == "change-password" and call(STATUS, token=updated["token"])["role"] == "edit"
    assert call(STATUS, token=editor_token)["role"] is None
    assert call("/api/lock/unlock", dict(role="edit", password=original))["ok"] is False
    expect(editor.get_by_role("heading", name="欢迎来到绯曜。")).to_be_visible()
    gate(editor, replacement)
    trusted = capture(editor, "/api/lock/trust", lambda: button(editor, "信任本设备并登录").click())
    assert trusted["ok"] and call(STATUS, token=trusted["deviceToken"])["role"] == "edit"
    expect(button(editor, "账户与授权")).to_be_visible()
    editor.reload()
    expect(button(editor, "账户与授权")).to_be_visible()
    return {
        "C13": {"roleRestore": True, "revokedBrowserCleared": True, "logoutCleared": True, "widths": [1440, 390]},
        "C14": {"bothOriginalForms": True, "viewerStatusReadback": True, "oldEditorRejected": True, "newEditorRestored": True},
        "FN057": "browser revoke and HTTP absence", "FN058": "browser issued and redeemed",
        "FN059": "browser editor change and new login", "FN060": "browser viewer change and unchanged",
        "FN067": "anonymous/editor/viewer status", "FN068": "browser viewer password login",
        "FN069": "browser trust and reload", "FN070": "browser authorized setup and HTTP denial",
        "FN071": "browser redemption and HTTP replay denied", "FN072": "pending, approved, consumed",
        "FD054": True, "FD055": ["view", "edit"], "FD056": [False, True],
        "FD057": "editor receipt authorized an independent status read, viewer receipt omitted credential",
        "FD058": "change-password", "FD086": 1, "FD088": "view", "FD089": 5,
        "viewerWriteDenials": denied, "externalDeliveryConfigured": False,
        "scope": "disposable loopback server, empty initial account",
    }


def main(output, isolation=False):
    with tempfile.TemporaryDirectory(prefix="fayo-access-") as temp, sync_playwright() as playwright:
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        setup_key = secrets.token_hex(24)
        process = launch(Path(temp), port, setup_key)
        try:
            for _ in range(100):
                if process.poll() is not None:
                    raise RuntimeError("Disposable server exited before listening")
                try:
                    with socket.create_connection(("127.0.0.1", port), timeout=0.2):
                        break
                except OSError:
                    time.sleep(0.1)
            browser = playwright.chromium.launch(executable_path=shutil.which("chromium"))
            try:
                result = verify(browser, f"http://127.0.0.1:{port}", setup_key, isolation)
            finally:
                browser.close()
        finally:
            process.terminate()
            process.wait(timeout=10)
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main(Path(sys.argv[1]), "--isolation" in sys.argv[2:])
