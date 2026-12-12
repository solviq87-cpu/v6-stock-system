import asyncio
import concurrent.futures
import datetime as dt
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import subprocess

import httpx2
from openai import AsyncOpenAI
from agents import Agent, ModelSettings, OpenAIResponsesModel, RunConfig, Runner, set_tracing_disabled

from guard import Blocked, Budget, CAP_NUSD, MODEL, initialize, save, utcnow
from worker import fingerprint, inherited, safe_path, sandbox
import worker


class WorkerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name) / "private"
        initialize(self.root)
        self.budget = Budget(self.root)

    def tearDown(self):
        self.temp.cleanup()

    def enable(self):
        p = json.loads((self.root / "policy.json").read_text())
        now = utcnow()
        p.update(enabled=True, expires_at=(now + dt.timedelta(days=1)).isoformat(),
            billing_verified_at=now.isoformat(),
            verification_expires_at=(now + dt.timedelta(hours=1)).isoformat(),
            gift_only_no_paid_fallback=True, auto_recharge_disabled=True,
            account_remaining_gift_nusd=CAP_NUSD, billing_evidence="offline-test-only",
            project_id="proj_test", pricing_verified_at=now.isoformat())
        save(self.root / "policy.json", p)

    def request(self, **changes):
        body = dict(model=MODEL, input="hello", max_output_tokens=32,
                    store=False, service_tier="default")
        body.update(changes)
        return httpx2.Request("POST", "https://api.openai.com/v1/responses",
                             headers={"OpenAI-Project": "proj_test"}, json=body)

    def test_disabled_and_missing_billing_never_reach_network(self):
        for enable in (False, True):
            p = json.loads((self.root / "policy.json").read_text())
            p["enabled"] = enable
            save(self.root / "policy.json", p)
            with self.assertRaises(Blocked):
                asyncio.run(self.budget.request(self.request()))
        self.assertEqual(json.loads((self.root / "ledger.json").read_text())["requests"], 0)

    def test_last_reservation_is_atomic_across_contenders(self):
        self.enable()
        p = json.loads((self.root / "policy.json").read_text())
        p["cap_nusd"] = 1000
        save(self.root / "policy.json", p)
        def reserve(_):
            try:
                self.budget.reserve(700)
                return True
            except Blocked:
                return False
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            self.assertEqual(sum(pool.map(reserve, range(8))), 1)
        ledger = json.loads((self.root / "ledger.json").read_text())
        self.assertEqual(ledger["reserved_nusd"], 700)
        self.assertEqual(ledger["stopped"], "cumulative_cap")

    def test_crash_debit_is_not_refunded_or_reinitialized(self):
        self.enable()
        self.budget.reserve(123)
        self.assertEqual(json.loads((self.root / "ledger.json").read_text())["reserved_nusd"], 123)
        with self.assertRaises(FileExistsError):
            initialize(self.root)
        (self.root / "ledger.json").unlink()
        with self.assertRaises(FileNotFoundError):
            self.budget.reserve(123)

    def test_expiry_and_paid_fallback_close_gate(self):
        for field, value in [("expires_at", (utcnow()-dt.timedelta(seconds=1)).isoformat()),
            ("auto_recharge_disabled", False), ("gift_only_no_paid_fallback", False),
            ("verification_expires_at", (utcnow()+dt.timedelta(days=2)).isoformat()),
            ("cap_nusd", CAP_NUSD+1), ("account_remaining_gift_nusd", 0)]:
            self.enable()
            p = json.loads((self.root / "policy.json").read_text())
            p[field] = value
            save(self.root / "policy.json", p)
            with self.assertRaises(Blocked, msg=field):
                self.budget.reserve(1)

    def test_paid_features_and_unbounded_payloads_rejected(self):
        self.enable()
        for changes in [dict(model="gpt-5.4-pro"), dict(stream=True), dict(store=True),
            dict(service_tier="priority"), dict(max_output_tokens=100000),
            dict(tools=[{"type":"web_search"}]), dict(previous_response_id="resp_old"),
            dict(input="a"*260000), dict(input=[{"type":"input_image","image_url":"x"}])]:
            with self.assertRaises(Blocked):
                asyncio.run(self.budget.request(self.request(**changes)))

    def test_quota_error_stops_sdk_without_retries_or_second_network_call(self):
        self.enable()
        calls = []
        async def answer(request):
            calls.append(request)
            return httpx2.Response(429, json={"error": {"message":"test quota",
                "type":"insufficient_quota", "code":"insufficient_quota"}})
        async def run():
            async with AsyncOpenAI(api_key="sk-offline-fake", project="proj_test", max_retries=0,
                http_client=httpx2.AsyncClient(transport=httpx2.MockTransport(answer),
                    event_hooks={"request":[self.budget.request],"response":[self.budget.response]})) as api:
                for _ in range(2):
                    try:
                        await api.responses.create(model=MODEL, input="OK", max_output_tokens=32,
                                                   store=False, service_tier="default")
                    except Exception:
                        pass
        asyncio.run(run())
        self.assertEqual(len(calls), 1)
        self.assertEqual(json.loads((self.root / "ledger.json").read_text())["stopped"], "http_429")

    def test_real_agents_sdk_uses_guarded_responses_transport_offline(self):
        self.enable()
        calls = []
        async def answer(request):
            data = json.loads(request.content)
            calls.append(data)
            return httpx2.Response(200, json={"id":"resp_mock", "object":"response",
                "created_at":0, "model":MODEL, "status":"completed",
                "output":[{"type":"message", "id":"msg_mock", "role":"assistant",
                    "status":"completed", "content":[{"type":"output_text", "text":"OK",
                        "annotations":[]}]}],
                "usage":{"input_tokens":10,"output_tokens":1,"total_tokens":11}})
        async def run():
            set_tracing_disabled(True)
            async with AsyncOpenAI(api_key="sk-offline-fake", project="proj_test", max_retries=0,
                http_client=httpx2.AsyncClient(transport=httpx2.MockTransport(answer),
                    event_hooks={"request":[self.budget.request],"response":[self.budget.response]})) as api:
                a = Agent(name="offline", model=OpenAIResponsesModel(MODEL, api),
                          model_settings=ModelSettings(max_tokens=32, store=False,
                              extra_body={"service_tier": "default"}))
                result = await Runner.run(a, "OK", run_config=RunConfig(tracing_disabled=True))
                self.assertEqual(result.final_output, "OK")
        asyncio.run(run())
        self.assertEqual(len(calls), 1)
        self.assertEqual(json.loads((self.root / "ledger.json").read_text())["requests"], 1)

    def test_secret_state_permissions_and_path_escape(self):
        self.enable()
        os.chmod(self.root / "ledger.json", 0o644)
        with self.assertRaises(Blocked):
            self.budget.reserve(1)
        for name in ("../secret", "/etc/passwd", ".git/config", "a/../b"):
            with self.assertRaises(Blocked):
                safe_path(self.root, name)
        (self.root / "alias").symlink_to("/etc")
        with self.assertRaises(Blocked):
            safe_path(self.root, "alias/passwd")
        (self.root / "alias").unlink()
        os.mkfifo(self.root / "fifo")
        with self.assertRaises(Blocked):
            fingerprint(self.root)

    def test_actual_sandbox_has_no_key_host_home_or_network(self):
        work = Path(self.temp.name) / "work"
        work.mkdir()
        code = ("import os,socket,pathlib\n"
                "assert 'OPENAI_API_KEY' not in os.environ\n"
                "assert not pathlib.Path('/home/agent').exists()\n"
                "assert not pathlib.Path('/workspace').exists()\n"
                "s=socket.socket()\n"
                "try: s.connect(('1.1.1.1',443))\n"
                "except OSError: pass\n"
                "else: raise AssertionError('network escaped')\n"
                "print('isolated')\n")
        (work / "probe.py").write_text(code)
        result = sandbox(work, ["python3", "probe.py"])
        self.assertEqual(result["exit_code"], 0, result["output"])
        result = sandbox(work, ["node", "-e", "console.log('node isolated')"])
        self.assertEqual(result["exit_code"], 0, result["output"])

    def test_original_80_452_sources_are_inherited(self):
        self.assertEqual(len(inherited()), 6)

    def test_agent_develops_and_tests_a_patch_without_real_api_or_credentials(self):
        self.enable()
        repo = Path(self.temp.name) / "repo"
        repo.mkdir()
        subprocess.run(["git", "init", "-q", str(repo)], check=True)
        (repo / "README.md").write_text("Public sample\n")
        subprocess.run(["git", "-C", str(repo), "add", "."], check=True)
        subprocess.run(["git", "-C", str(repo), "-c", "user.name=Offline", "-c",
                        "user.email=offline@example.invalid", "commit", "-qm", "baseline"], check=True)
        name = "V6_BO/tests/dtl-sample.test.js"
        plan = {"base_sha": "offline-only", "objective":"offline mock",
                "write_paths":[name], "tests":[["node", "--test", name]]}
        actions = [("write_file", {"path":name,"content":"require('node:test')('sample',()=>{});\n"}),
                   ("run_tests", {})]
        calls = []
        async def answer(request):
            index = len(calls)
            calls.append(json.loads(request.content))
            if index < len(actions):
                tool, args = actions[index]
                output = [{"type":"function_call", "id":"fc_"+str(index),
                    "call_id":"call_"+str(index), "name":tool, "arguments":json.dumps(args)}]
            else:
                output = [{"type":"message", "id":"msg_final", "role":"assistant",
                    "status":"completed", "content":[{"type":"output_text", "text":"离线模拟完成",
                                                          "annotations":[]}]}]
            return httpx2.Response(200, json={"id":"resp_"+str(index), "object":"response",
                "created_at":0,"model":MODEL,"status":"completed","output":output,
                "usage":{"input_tokens":10,"output_tokens":1,"total_tokens":11}})
        def fake_client(_):
            return AsyncOpenAI(api_key="sk-offline-fake", project="proj_test", max_retries=0,
                http_client=httpx2.AsyncClient(transport=httpx2.MockTransport(answer),
                    event_hooks={"request":[self.budget.request],"response":[self.budget.response]}))
        with patch.object(worker, "REPO", repo), patch.object(worker, "STATE", self.root), \
             patch.object(worker, "load_plan", return_value=plan), patch.object(worker, "client", fake_client):
            asyncio.run(worker.develop(self.budget))
        runs = list(self.root.glob("run-*"))
        self.assertEqual(len(runs), 1)
        delivery = json.loads((runs[0] / "delivery.json").read_text())
        self.assertEqual(delivery["changed_paths"], [name])
        self.assertEqual(delivery["checks"][0]["exit_code"], 0)
        self.assertEqual(len(calls), 3)
        self.assertIn(name, (runs[0] / "change.patch").read_text())


if __name__ == "__main__":
    unittest.main()
