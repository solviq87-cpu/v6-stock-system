"""Open the native radar against a disposable normal boot and retained historical data."""
import argparse
import json
import pathlib
import runpy
import secrets
import shutil
import socket
import tempfile
import time

from playwright.sync_api import expect, sync_playwright


def check(browser, base, password):
    editor = browser.new_page(viewport={"width": 1440, "height": 920}, service_workers="block")
    editor.set_default_timeout(20000)
    errors = []
    editor.on("pageerror", lambda error: errors.append(str(error)))
    radar_url = base + "/nova/index.html#/opportunities/intraday"
    receiver = base + "/api/opportunity-radar/receiver"
    editor.goto(radar_url, wait_until="domcontentloaded")
    editor.locator("input[name=password]").first.fill(password)
    with editor.expect_response(base + "/api/lock/setup") as response:
        editor.get_by_role("button", name="创建口令并进入绯曜", exact=True).click()
    assert response.value.json()["ok"]
    editor_id = editor.evaluate("async () => (await import('/nova/client.js')).deviceId()")
    token = editor.request.post(base + "/api/lock/unlock", data={
        "role": "edit", "password": password, "fp": editor_id,
    }).json()["token"]
    edit_headers = {"Authorization": "Bearer " + token, "Origin": base}
    for _ in range(35):
        state = editor.request.get(base + "/api/state", headers=edit_headers).json()
        breadth = state.get("localCloseBreadth")
        if breadth and breadth.get("observed", 0) > 0:
            break
        time.sleep(1)
    assert breadth and breadth["observed"] == sum(breadth[field] for field in ("adv", "dec", "flat")), (
        state.get("authenticated"), state.get("snapshotDay"), state.get("marketClock")
    )
    assert state["marketClock"]["trading"] is False
    day = breadth["day"]

    viewer = browser.new_page(viewport={"width": 390, "height": 900}, service_workers="block")
    viewer.set_default_timeout(20000)
    viewer.on("pageerror", lambda error: errors.append(str(error)))
    view_password = secrets.token_hex(18)
    assert editor.request.post(base + "/api/lock/setup", headers=edit_headers, data={
        "role": "view", "password": view_password, "currentPassword": password,
    }).json()["ok"]
    pending = viewer.request.post(base + "/api/lock/unlock", data={
        "role": "view", "password": view_password, "fp": "FAYO_QA_RADAR_ARCHIVE",
    }).json()
    assert editor.request.post(base + "/api/lock/pending-approve", headers=edit_headers, data={
        "req": pending["req"], "allow": True,
    }).json()["ok"]
    viewer_token = viewer.request.get(base + "/api/lock/pending-status", params={
        "req": pending["req"],
    }).json()["token"]
    viewer.add_init_script(
        "localStorage.setItem('qd_device'," + json.dumps(viewer_token) + ");"
        "localStorage.setItem('qd_role','view');"
    )
    viewer.goto(radar_url, wait_until="domcontentloaded")
    scopes = []
    for page, role in ((editor, "edit"), (viewer, "view")):
        panel = page.locator("[data-opportunity-radar]").first
        date = panel.get_by_label("雷达历史日期")
        expect(date).to_be_visible()
        date.fill(day)
        with page.expect_response(receiver + "?day=" + day) as result:
            panel.get_by_role("button", name="查询历史机会").click()
        reply = result.value.json()
        assert reply["ok"]
        radar = reply["result"]
        assert radar["day"] == day and radar["canTrade"] is False
        scan = radar["scanProgress"]
        assert scan["day"] == day and not scan["currentDay"]
        assert scan["work"]["pending"] is None and scan["publicationCoverage"] is None
        assert scan["fullMarketCertified"] is False and scan["progressPercent"] is None
        expect(panel.get_by_text("公开扫描 · 原公开队列状态未知", exact=True)).to_be_visible()
        expect(panel.locator("progress")).to_have_count(0)
        assert all(row["currentValid"] is False for row in radar["items"])
        assert radar["system"]["publicWork"] is None
        query = panel.get_by_role("button", name="查询历史机会")
        date.fill("2100-01-01")
        with page.expect_response(receiver + "?day=2100-01-01") as invalid:
            query.click()
        assert invalid.value.status == 400 and not invalid.value.json()["ok"]
        expect(date).to_have_value(day)
        expect(panel.get_by_text(day + " · 历史查档，不作实时判断", exact=False)).to_be_visible()
        panel.get_by_role("button", name="返回当日机会").click()
        expect(date).to_have_value("")
        panel.get_by_role("button", name="查看原行情总览").click()
        expect(page).to_have_url(base + "/nova/index.html#/pulse/market-overview")
        expect(page.locator(".fy-market-workspace")).to_be_visible()
        scopes.append({"role": role, "day": day, "width": page.viewport_size["width"],
                       "historyStatus": radar["status"], "archivedRows": len(radar["items"]),
                       "wrongDayStatus": invalid.value.status, "marketOverview": True,
                       "historicalQueue": scan["work"]["pending"],
                       "historicalProgress": scan["progressPercent"]})
    assert not errors, errors
    return {"day": day, "observed": breadth["observed"], "quoteAt": breadth["quoteAt"],
            "scopes": scopes}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for argument in ("quotes", "observations", "breadth", "report"):
        parser.add_argument(argument, type=pathlib.Path)
    args = parser.parse_args()
    if args.report.exists():
        parser.error("Please supply a new report path.")
    launch = runpy.run_path(pathlib.Path(__file__).with_name("check-close-workbench.py"))["launch"]
    with tempfile.TemporaryDirectory() as root:
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        process, password = launch(pathlib.Path(root), args.quotes, args.observations, args.breadth, port, integrated=True)
        base = f"http://127.0.0.1:{port}"
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=shutil.which("chromium"))
                context = browser.new_context()
                for _ in range(100):
                    try:
                        if context.request.get(base + "/api/lock/status").ok:
                            break
                    except Exception:
                        time.sleep(.1)
                context.close()
                receipt = check(browser, base, password)
                args.report.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        finally:
            process.terminate()
            process.wait(timeout=10)


if __name__ == "__main__":
    main()
