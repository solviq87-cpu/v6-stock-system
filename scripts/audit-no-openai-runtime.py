#!/usr/bin/env python3
"""Read-only guard against known external cloud-model runtime dependency indicators."""

from __future__ import annotations

import ast
import hashlib
import os
import re
import stat
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

TEXT_SUFFIXES = {
    ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx",
    ".py", ".json", ".yml", ".yaml", ".sh", ".bash",
    ".env", ".toml", ".html", ".htm", ".ps1", ".cmd", ".bat", ".css",
}

EXPLICIT_FILES = {
    "package.json",
    "V6_BO/package.json",
    "V6_WEB/package.json",
    "ashare-strategy-lab/package.json",
}

SKIP_PREFIXES = (
    "V6_BO/docs/",
    "V6_BO/integration/",
    "V6_BO/history/",
    "V6_BO/tests/",
    "V6_WEB/docs/",
    "V6_WEB/tests/",
    "ashare-strategy-lab/tests/",
    "ashare-strategy-lab/docs/",
    "streamlit_readonly/tests/",
    "streamlit_readonly/docs/",
    "docs/",
    "tests/",
)

APP_PREFIXES = ("V6_BO/", "V6_WEB/", "ashare-strategy-lab/", "streamlit_readonly/")

# Owner-approved, independent development tools only. No blanket exemption by
# directory, filename, workflow event or provider. Every approval binds the
# exact reviewed bytes and only the two named OpenAI indicators. A changed
# approved file requires explicit re-review and a new pin; all other rules
# remain active even for an approved file. Production runtime is never exempt.
APPROVED_DEVELOPMENT_MODEL_FILES = {
    ".github/workflows/fayo-api-code-assistant.yml":
        "20c7f78726d5eb3181ed2d93b864e2a9a3397d420639dcc83c5076b5fdc522c0",
    ".github/workflows/fayo-ai-developer-v2.yml":
        "a94427530d3d16d163baaad89bedb782d3a8cbb28bc6f5dd670e1f474b91689e",
    "scripts/fayo-ai-v2/runner.py":
        "1bac07f3942379c3c9e459e99a1e170295a408fd3b204cbf511930f53d329236",
    ".github/workflows/fayo-ai-developer-v3.yml":
        "da1a968c3b735c917c4bf2acc482c2affbb45cc0d5df893ab364abf9261b0f08",
    ".github/workflows/fayo-ai-developer-v3-batch.yml":
        "55d5145349f28bbd4b019f3f672f22a7ba6f8eb0ef83537948523a21a731e403",
    "scripts/fayo-ai-v2/orchestrator.py":
        "302f7c78ddc3a55bd7134d07ce65959a95fb9b6ece65675e72358c602e919bc4",
}
APPROVED_DEVELOPMENT_MODEL_INDICATORS = frozenset({
    "OpenAI API host", "OpenAI API key variable",
})
# Detect accidental coupling of the shipped application to either developer
# tool even when the import/launcher does not itself name a hosted provider.
DEVELOPMENT_ENTRYPOINT = re.compile(
    r"fayo-ai-v2[/\\]|fayo-ai-developer-v2\.yml|fayo-ai-developer-v3(?:-batch)?\.yml|fayo-api-code-assistant\.yml",
    re.I,
)


FORBIDDEN_PATH_PARTS = (
    "/.openai/",
    ".openai/",
)

FORBIDDEN_PATTERNS = [
    (re.compile(r"api\.openai\.com", re.I), "OpenAI API host"),
    (re.compile(r"\bOPENAI_API_KEY\b"), "OpenAI API key variable"),
    (re.compile(r"\bOPENAI_(?:ORG(?:ANIZATION)?|PROJECT)(?:_ID)?\b"), "OpenAI account variable"),
    (re.compile(r"chat\.openai\.com/backend-api", re.I), "ChatGPT private API host"),
    (re.compile(r"chatgpt\.com/backend-api", re.I), "ChatGPT private API host"),
    (re.compile(r"(^|\n)\s*(?:from\s+openai\s+import|import\s+openai\b)", re.I), "Python OpenAI SDK import"),
    (re.compile(r"(?:from\s+|require\s*\(|import\s*\()\s*['\"](?:@openai/|openai['\"])", re.I), "OpenAI SDK/module import"),
    (re.compile(r"['\"]@openai/[^'\"]+['\"]\s*:", re.I), "OpenAI package dependency"),
    (re.compile(r"['\"]openai['\"]\s*:", re.I), "OpenAI package dependency"),
    (re.compile(r"\bnew\s+OpenAI\s*\(", re.I), "OpenAI client construction"),
]


# Only explicit hosted-model endpoints, credentials and SDKs; local weights,
# model names and lawful market-data interfaces are not forbidden by this rule.
CLOUD_SDK = (
    r"(?:openai|anthropic|google[-_]generativeai|google[-_]genai|dashscope|zhipuai|"
    r"@openai/[^'\"\s]+|@anthropic-ai/sdk|@google/generative-ai|@google/genai)"
)
FORBIDDEN_PATTERNS.extend([
    (re.compile(r"(?:api\.deepseek\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com|"
                r"[a-z0-9-]+\.openai\.azure\.com|openrouter\.ai/api|dashscope(?:-intl)?\.aliyuncs\.com|"
                r"api\.moonshot\.(?:cn|ai)|open\.bigmodel\.cn/api)", re.I), "hosted model API host"),
    (re.compile(r"\b(?:DEEPSEEK|ANTHROPIC|GEMINI|AZURE_OPENAI|OPENROUTER|DASHSCOPE|MOONSHOT|ZHIPUAI)_API_KEY\b"),
     "hosted model credential variable"),
    (re.compile(r"\bAZURE_OPENAI_ENDPOINT\b"), "hosted model endpoint variable"),
    (re.compile(r"(?:from\s+|import\s*|require\s*\(\s*|import\s*\(\s*)['\"]" + CLOUD_SDK + r"(?:/[^'\"]*)?['\"]", re.I),
     "hosted model SDK/module import"),
    (re.compile(r"['\"](?:(?:node_modules/(?:@[\w.-]+/)?[\w.-]+/)*node_modules/)?" + CLOUD_SDK + r"['\"]\s*:", re.I), "hosted model package dependency"),
    (re.compile(r"(?:^|\n)\s*(?:from\s+|import\s+)(?:anthropic|dashscope|zhipuai|google\.(?:generativeai|genai))\b", re.I),
     "Python hosted model SDK import"),
    (re.compile(r"(?:^|\n)\s*from\s+google\s+import\s+(?:generativeai|genai)\b", re.I), "Python hosted model SDK import"),
])
# Reject explicit third-party tracking integrations, not local health metrics,
# ordinary financial feeds, or the existing explicitly configured backup SDK.
TELEMETRY_SDK = (
    r"(?:@sentry/[\w.-]+|@segment/analytics[\w.-]*|@amplitude/analytics[\w.-]*|"
    r"posthog-js|posthog-node|mixpanel-browser|mixpanel|sentry[-_]sdk|posthog|"
    r"amplitude[-_]analytics|analytics[-_]python|rollbar)"
)
FORBIDDEN_PATTERNS.extend([
    (re.compile(r"(?<![\w.-])(?:(?:[a-z0-9-]+\.)*ingest(?:\.[a-z0-9-]+)?\.sentry\.io|"
                r"(?:[a-z0-9-]+\.)*google-analytics\.com|(?:[a-z0-9-]+\.)*googletagmanager\.com|"
                r"(?:[a-z0-9-]+\.)*i\.posthog\.com|app\.posthog\.com|api(?:-eu)?\.mixpanel\.com|"
                r"api\.segment\.io|cdn\.segment\.com|api2\.amplitude\.com|api\.eu\.amplitude\.com|"
                r"api\.rollbar\.com)(?![\w.-])", re.I), "third-party telemetry host"),
    (re.compile(r"(?:from\s+|import\s*|require\s*\(\s*|import\s*\(\s*)['\"]" + TELEMETRY_SDK + r"(?:/[^'\"]*)?['\"]", re.I),
     "third-party telemetry SDK/module import"),
    (re.compile(r"['\"](?:(?:node_modules/(?:@[\w.-]+/)?[\w.-]+/)*node_modules/)?" + TELEMETRY_SDK + r"['\"]\s*:", re.I),
     "third-party telemetry package dependency"),
    (re.compile(r"\bsendBeacon\s*\(\s*['\"`](?:https?:)?//", re.I), "unreviewed absolute browser beacon"),
])
FORBIDDEN_PATTERNS.extend([
    (re.compile(r"['\"]npm:" + CLOUD_SDK + r"@", re.I), "hosted model npm alias"),
    (re.compile(r"['\"]npm:" + TELEMETRY_SDK + r"@", re.I), "third-party telemetry npm alias"),
])
TELEMETRY_REQUIREMENT = re.compile(r"^\s*" + TELEMETRY_SDK + r"(?=\s*(?:\[|[<>=!~;@#]|$))", re.I)
TELEMETRY_TOML = re.compile(r"['\"]" + TELEMETRY_SDK + r"(?=\s*(?:\[|[<>=!~;@]|['\"]))|^\s*" + TELEMETRY_SDK + r"\s*=", re.I | re.M)
REQUIREMENTS_NAME = re.compile(r"(?:requirements|constraints)(?:[-_.][\w.-]+)?\.txt", re.I)
REQUIREMENT_SDK = re.compile(r"^\s*" + CLOUD_SDK + r"(?=\s*(?:\[|[<>=!~;@#]|$))", re.I)
TOML_SDK = re.compile(r"['\"]" + CLOUD_SDK + r"(?=\s*(?:\[|[<>=!~;@]|['\"]))|^\s*" + CLOUD_SDK + r"\s*=", re.I | re.M)


def manifest_indicators(path: str, text: str) -> list[str]:
    name = Path(path).name.lower()
    findings = []
    if REQUIREMENTS_NAME.fullmatch(name):
        # Python distribution names treat runs of dot, underscore and hyphen alike.
        requirements = [re.sub(r"[-_.]+", "-", m.group(1).lower()) + m.group(2)
                        for line in text.splitlines()
                        if (m := re.match(r"^\s*([a-zA-Z0-9_.-]+)(.*)$", line))]
        if any(REQUIREMENT_SDK.match(line) for line in requirements):
            findings.append("hosted model Python requirement")
        if any(TELEMETRY_REQUIREMENT.match(line) for line in requirements):
            findings.append("third-party telemetry Python requirement")
    if name in {"pyproject.toml", "pipfile", "poetry.lock", "uv.lock"}:
        if TOML_SDK.search(text):
            findings.append("hosted model Python manifest dependency")
        if TELEMETRY_TOML.search(text):
            findings.append("third-party telemetry Python manifest dependency")
    return findings


def python_import_indicators(path: str, text: str) -> list[str]:
    """Catch valid grouped, multiline and aliased imports without executing source."""
    if Path(path).suffix.lower() != ".py":
        return []
    try:
        tree = ast.parse(text, filename=path)
    except (SyntaxError, ValueError, RecursionError):
        # The existing textual rules remain active; syntax checks belong to CI.
        return []
    def hosted(module: str) -> bool:
        return (module.split(".")[0] in {"openai", "anthropic", "dashscope", "zhipuai"}
                or module == "google.genai" or module.startswith("google.genai.")
                or module == "google.generativeai" or module.startswith("google.generativeai."))
    modules = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            modules.update(alias.name for alias in node.names)
        if isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            modules.add(node.module)
            modules.update(node.module + "." + alias.name for alias in node.names)
    findings = []
    if any(hosted(module) for module in modules):
        findings.append("Python hosted model SDK import")
    if any(module.split(".")[0] in {"sentry_sdk", "posthog", "mixpanel", "amplitude", "rollbar"} for module in modules):
        findings.append("third-party telemetry Python SDK import")
    return findings


NETWORK_URL = re.compile(r"^(?:https?:)?//", re.I)
CSS_RESOURCE = re.compile(r"""(?:url\(\s*|@import\s+)['"]?((?:https?:)?//[^)\s'"]+)""", re.I)
FETCH_LINKS = {"stylesheet", "manifest", "icon", "apple-touch-icon", "preload", "prefetch",
               "modulepreload", "preconnect", "dns-prefetch", "prerender"}


def css_assets(text):
    return CSS_RESOURCE.findall(re.sub(r"/\*.*?\*/", "", text, flags=re.S))


class PageAssets(HTMLParser):
    """Top-level resources requested by markup. Ordinary source citations are links."""
    def __init__(self):
        super().__init__()
        self.external = []
        self.in_style = False

    def handle_starttag(self, tag, attrs):
        a = {k: (v or "").strip() for k, v in attrs}
        if tag == "style":
            self.in_style = True
        if tag == "link" and FETCH_LINKS.intersection(a.get("rel", "").lower().split()):
            keys = ("href",)
        elif tag in {"img", "input", "script", "source", "video", "audio", "track", "iframe", "embed"}:
            keys = ("src", "poster")
        elif tag in {"use", "image"}:
            keys = ("href", "xlink:href")
        elif tag == "object":
            keys = ("data",)
        elif tag == "base":
            keys = ("href",)
        else:
            keys = ()
        self.external.extend(a[key] for key in keys if NETWORK_URL.match(a.get(key, "")))
        for key in ("srcset", "imagesrcset"):
            candidates = re.findall(r"(?:^|,)\s*((?:https?:)?//[^\s,]+)", a.get(key, ""), re.I)
            self.external.extend(candidates)
        self.external.extend(css_assets(a.get("style", "")))

    def handle_endtag(self, tag):
        if tag == "style":
            self.in_style = False

    def handle_data(self, data):
        if self.in_style:
            self.external.extend(css_assets(data))


def remote_page_assets(path, text):
    if not path.startswith(("V6_BO/public/", "V6_WEB/dist/", "V6_WEB/workbuddy/", "ashare-strategy-lab/public/")):
        return []
    if path.lower().endswith(".css"):
        return css_assets(text)
    if path.lower().endswith((".html", ".htm")):
        page = PageAssets()
        page.feed(text)
        page.close()
        return page.external
    return []


def tracked_files() -> list[str]:
    # Bind the checked file set to this physical repository, not inherited Git overrides.
    env = {key: value for key, value in os.environ.items() if not key.startswith("GIT_")}
    env.update(GIT_NO_REPLACE_OBJECTS="1", GIT_NO_LAZY_FETCH="1")
    git_root = subprocess.check_output(
        ["git", "rev-parse", "--show-toplevel"], cwd=ROOT, env=env, text=True,
        stderr=subprocess.DEVNULL, timeout=30,
    ).rstrip("\r\n")
    if Path(git_root).resolve() != ROOT:
        raise ValueError("audit must run against its actual Git root")
    output = subprocess.check_output(
        ["git", "ls-files", "-z"], cwd=ROOT, env=env, timeout=30,
    )
    return [item.decode("utf-8") for item in output.split(b"\0") if item]


def is_runtime_scope(path: str) -> bool:
    if path in EXPLICIT_FILES:
        return True
    if path.startswith(SKIP_PREFIXES):
        return False
    if path.startswith(".github/"):
        return True
    # Independently scan developer tool source as well; unknown helpers are
    # subject to the same prohibitions, not an implicit exemption.
    if path.startswith("scripts/fayo-ai-v2/"):
        return Path(path).suffix.lower() in TEXT_SUFFIXES or path in APPROVED_DEVELOPMENT_MODEL_FILES
    name = Path(path).name.lower()
    configuration = (name in {"dockerfile", "procfile", ".env", "package-lock.json", "npm-shrinkwrap.json",
                              "pyproject.toml", "pipfile", "pipfile.lock", "poetry.lock", "uv.lock"}
                     or name.startswith((".env.", "dockerfile.", "procfile.")) or REQUIREMENTS_NAME.fullmatch(name) is not None)
    if "/" not in path and configuration:
        return True
    if path.startswith(APP_PREFIXES) or path in {"scripts/resume-context.js", "scripts/check-github-workflows.sh"}:
        return Path(path).suffix.lower() in TEXT_SUFFIXES or configuration
    return False


def main() -> int:
    violations: list[str] = []
    try:
        files = tracked_files()
    except (OSError, UnicodeError, ValueError, subprocess.SubprocessError):
        print("Runtime audit cannot establish the tracked Git file set.", file=sys.stderr)
        return 1
    checked = 0
    approved_count = 0

    for path in files:
        lowered = path.lower()
        if any(part in lowered for part in FORBIDDEN_PATH_PARTS):
            violations.append(f"{path}: provider-specific .openai path is forbidden")

        if not is_runtime_scope(path):
            continue

        full = ROOT / path
        try:
            if (not stat.S_ISREG(full.lstat().st_mode)
                    or any(parent.is_symlink() for parent in full.parents if parent != ROOT and parent.is_relative_to(ROOT))
                    or not full.resolve().is_relative_to(ROOT)):
                raise OSError("runtime path is not a regular in-repository file")
            raw = full.read_bytes()
            text = raw.decode("utf-8").replace("\r\n", "\n").replace("\r", "\n")
        except (UnicodeDecodeError, OSError, RuntimeError):
            violations.append(f"{path}: runtime file could not be safely inspected")
            continue

        checked += 1
        pin = APPROVED_DEVELOPMENT_MODEL_FILES.get(path)
        approved_dev = pin is not None and hashlib.sha256(raw).hexdigest() == pin
        if approved_dev:
            approved_count += 1
        if pin is not None and not approved_dev:
            violations.append(f"{path}: approved development file changed; explicit review required")
        if remote_page_assets(path, text):
            violations.append(f"{path}: external page resource")
        if path.startswith(APP_PREFIXES) and DEVELOPMENT_ENTRYPOINT.search(text):
            violations.append(f"{path}: production runtime references independent AI development tooling")
        for pattern, label in FORBIDDEN_PATTERNS:
            if pattern.search(text) and not (approved_dev and label in APPROVED_DEVELOPMENT_MODEL_INDICATORS):
                violations.append(f"{path}: {label}")
        for label in manifest_indicators(path, text) + python_import_indicators(path, text):
            violations.append(f"{path}: {label}")

    if not checked:
        violations.append("no tracked runtime files were successfully checked")
    if violations:
        print("Forbidden hosted-model/third-party telemetry runtime indicator, external page resource or unreadable runtime file detected:", file=sys.stderr)
        for item in sorted(set(violations)):
            print(f" - {item}", file=sys.stderr)
        return 1

    print(
        f"PASS: checked {checked} tracked runtime/development files; {approved_count} exact reviewed development file(s); "
        "no unapproved hosted-model/third-party telemetry indicators or external page resources found. "
        "Static scan only; not proof of all runtime network behavior."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
