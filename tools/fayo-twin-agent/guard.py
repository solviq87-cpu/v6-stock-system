"""Gift-credit-only supervisor. Never imported into production or the test sandbox."""
import contextlib
import datetime as dt
import fcntl
import json
import os
from pathlib import Path
import runpy
import tempfile

MODEL = "gpt-5.4-mini"
# Conservative ceiling: twice standard text pricing observed 2026-12-12.
# https://developers.openai.com/api/docs/pricing ($0.75/$4.50 per 1M tokens).
# No cached-input discounts, refunds, streaming, hosted tools, priority or retries.
INPUT_NUSD = 1500
OUTPUT_NUSD = 9000
# Even the byte-level token upper bound stays below a 272K context tier.
MAX_BODY = 250000
MAX_OUTPUT = 4096
CAP_NUSD = 93_000_000_000  # $93, isolated worker only; not an account-wide cap.
STATE = Path.home() / ".local/state/fayo-twin"
# Reuse the already reviewed developer's credential detector; do not fork policy.
EXISTING = runpy.run_path(str(Path(__file__).resolve().parents[2] / "scripts/fayo-ai-v2/runner.py"))
SECRET = EXISTING["SECRET"]


class Blocked(RuntimeError):
    pass


def utcnow():
    return dt.datetime.now(dt.timezone.utc)


def private(path, directory=False):
    s = path.lstat()
    if path.is_symlink() or s.st_uid != os.getuid() or s.st_mode & 0o077:
        raise Blocked("Private state permissions invalid")
    if directory != path.is_dir():
        raise Blocked("Private state type invalid")


def save(path, value):
    fd, name = tempfile.mkstemp(dir=path.parent, prefix=".write-")
    try:
        with os.fdopen(fd, "w") as f:
            json.dump(value, f, ensure_ascii=False, indent=2)
            f.flush()
            os.fsync(f.fileno())
        os.replace(name, path)
        dfd = os.open(path.parent, os.O_DIRECTORY)
        try:
            os.fsync(dfd)
        finally:
            os.close(dfd)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def initialize(root=STATE):
    # Never recreate a lost ledger under an existing installation.
    root.mkdir(parents=True, mode=0o700, exist_ok=False)
    save(root / "policy.json", {
        "enabled": False,
        "reported_gift_usd": 93,
        "cap_nusd": CAP_NUSD,
        "expires_at": None,
        "billing_verified_at": None,
        "verification_expires_at": None,
        "gift_only_no_paid_fallback": False,
        "auto_recharge_disabled": False,
        "account_remaining_gift_nusd": None,
        "reserved_at_verification_nusd": 0,
        "billing_evidence": None,
        "project_id": None,
        "pricing_verified_at": None,
    })
    save(root / "ledger.json", {"reserved_nusd": 0, "requests": 0, "stopped": None})
    (root / "lock").touch(mode=0o600)


class Budget:
    def __init__(self, root=STATE):
        self.root = root

    @contextlib.contextmanager
    def locked(self):
        private(self.root, directory=True)
        for name in ("policy.json", "ledger.json", "lock"):
            private(self.root / name)
        with (self.root / "lock").open("r+") as f:
            fcntl.flock(f, fcntl.LOCK_EX)
            yield

    def policy(self):
        p = json.loads((self.root / "policy.json").read_text())
        if not (p["enabled"] is True and p["gift_only_no_paid_fallback"] is True
                and p["auto_recharge_disabled"] is True and p["billing_evidence"]
                and p["project_id"] and p["pricing_verified_at"]):
            raise Blocked("Billing/project/pricing unverified or API disabled")
        now = utcnow()
        for k in ("expires_at", "verification_expires_at"):
            if not p[k] or dt.datetime.fromisoformat(p[k]) <= now:
                raise Blocked("Gift credit or billing verification expired")
        verified = dt.datetime.fromisoformat(p["billing_verified_at"])
        pricing = dt.datetime.fromisoformat(p["pricing_verified_at"])
        until = dt.datetime.fromisoformat(p["verification_expires_at"])
        if not (verified <= now <= until <= verified + dt.timedelta(hours=24)):
            raise Blocked("Billing evidence must be refreshed within 24h")
        if not (pricing <= now <= pricing + dt.timedelta(days=7)):
            raise Blocked("Pricing evidence expired")
        cap = p["cap_nusd"]
        remaining = p["account_remaining_gift_nusd"]
        prior = p["reserved_at_verification_nusd"]
        if type(cap) is not int or not 0 < cap <= CAP_NUSD:
            raise Blocked("Invalid cumulative cap")
        if type(prior) is not int or not 0 <= prior <= cap:
            raise Blocked("Invalid verified ledger checkpoint")
        if type(remaining) is not int or remaining < cap - prior:
            raise Blocked("Observed gift balance cannot cover cumulative cap")
        return p

    def reserve(self, amount):
        with self.locked():
            p = self.policy()
            path = self.root / "ledger.json"
            ledger = json.loads(path.read_text())
            spent = ledger["reserved_nusd"]
            if type(spent) is not int or spent < 0 or type(ledger["requests"]) is not int:
                raise Blocked("Invalid ledger; never reset automatically")
            if spent < p["reserved_at_verification_nusd"]:
                raise Blocked("Ledger predates verified checkpoint")
            if ledger["stopped"]:
                raise Blocked("API stopped: " + ledger["stopped"])
            if type(amount) is not int or amount <= 0 or spent + amount > p["cap_nusd"]:
                ledger["stopped"] = "cumulative_cap"
                save(path, ledger)
                raise Blocked("Cumulative cap reached")
            ledger["reserved_nusd"] += amount
            ledger["requests"] += 1
            save(path, ledger)  # Debit before network; never refund uncertain calls.
            return p

    def stop(self, reason):
        with self.locked():
            path = self.root / "ledger.json"
            ledger = json.loads(path.read_text())
            ledger["stopped"] = reason
            save(path, ledger)

    async def request(self, request):
        body = await request.aread()
        if (request.method != "POST" or str(request.url) != "https://api.openai.com/v1/responses"
                or len(body) > MAX_BODY):
            raise Blocked("Only bounded official Responses requests allowed")
        data = json.loads(body)
        if (data.get("model") != MODEL or data.get("stream", False) is not False
                or data.get("store") is not False
                or data.get("service_tier") != "default"
                or type(data.get("max_output_tokens")) is not int
                or not 1 <= data["max_output_tokens"] <= MAX_OUTPUT):
            raise Blocked("Unsupported model/request limits")
        if set(data) - {"model", "input", "instructions", "max_output_tokens", "store",
                        "stream", "service_tier", "tools", "tool_choice", "parallel_tool_calls",
                        "text", "reasoning", "include", "prompt_cache_key"}:
            raise Blocked("Unsupported request field")
        for tool in data.get("tools", []):
            if tool.get("type") != "function" or tool.get("name") not in {
                    "read_file", "write_file", "run_tests"}:
                raise Blocked("Hosted/unknown tools forbidden")
        def text_only(value):
            if isinstance(value, dict):
                if value.get("type", "") in {"input_image", "input_audio", "input_file"}:
                    raise Blocked("Only inline text allowed")
                for item in value.values():
                    text_only(item)
            elif isinstance(value, list):
                for item in value:
                    text_only(item)
        text_only(data)
        try:
            bearer = request.headers.get("Authorization", "").removeprefix("Bearer ")
            EXISTING["check_model_data"](data, [bearer], "Credential in model payload")
        except EXISTING["Stop"]:
            raise Blocked("Credential in model payload") from None
        # UTF-8 byte upper bound plus tool/message overhead, at 2x text price.
        p = self.reserve((len(body) + 4096) * INPUT_NUSD
                         + data["max_output_tokens"] * OUTPUT_NUSD)
        if request.headers.get("OpenAI-Project") != p["project_id"]:
            self.stop("project_mismatch")
            raise Blocked("Project binding mismatch")

    async def response(self, response):
        if response.status_code >= 300:
            # All errors (including rate limits/insufficient_quota) latch stop.
            # Do not log response body, headers or key. SDK retries are also off.
            self.stop("http_" + str(response.status_code))
