#!/usr/bin/env python3
"""Read-only guard against known external cloud-model runtime dependency indicators."""

from __future__ import annotations

import re
import stat
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

TEXT_SUFFIXES = {
    ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx",
    ".py", ".json", ".yml", ".yaml", ".sh", ".bash",
    ".env", ".toml", ".html", ".htm", ".ps1", ".cmd", ".bat",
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
    (re.compile(r"['\"](?:node_modules/)?" + CLOUD_SDK + r"['\"]\s*:", re.I), "hosted model package dependency"),
    (re.compile(r"(?:^|\n)\s*(?:from\s+|import\s+)(?:anthropic|dashscope|zhipuai|google\.(?:generativeai|genai))\b", re.I),
     "Python hosted model SDK import"),
    (re.compile(r"(?:^|\n)\s*from\s+google\s+import\s+(?:generativeai|genai)\b", re.I), "Python hosted model SDK import"),
])
REQUIREMENTS_NAME = re.compile(r"(?:requirements|constraints)(?:[-_.][\w.-]+)?\.txt", re.I)
REQUIREMENT_SDK = re.compile(r"^\s*" + CLOUD_SDK + r"(?=\s*(?:\[|[<>=!~;@#]|$))", re.I)
TOML_SDK = re.compile(r"['\"]" + CLOUD_SDK + r"(?=\s*(?:\[|[<>=!~;@]|['\"]))|^\s*" + CLOUD_SDK + r"\s*=", re.I | re.M)


def manifest_indicators(path: str, text: str) -> list[str]:
    name = Path(path).name.lower()
    if REQUIREMENTS_NAME.fullmatch(name):
        if any(REQUIREMENT_SDK.match(line) for line in text.splitlines()):
            return ["hosted model Python requirement"]
    if name == "pyproject.toml" and TOML_SDK.search(text):
        return ["hosted model Python manifest dependency"]
    return []


def tracked_files() -> list[str]:
    output = subprocess.check_output(
        ["git", "ls-files", "-z"],
        cwd=ROOT,
    )
    return [item.decode("utf-8") for item in output.split(b"\0") if item]


def is_runtime_scope(path: str) -> bool:
    if path in EXPLICIT_FILES:
        return True
    if path.startswith(SKIP_PREFIXES):
        return False
    if path.startswith(".github/"):
        return True
    if path.startswith(APP_PREFIXES) or path in {"scripts/resume-context.js", "scripts/check-github-workflows.sh"}:
        suffix = Path(path).suffix.lower()
        name = Path(path).name.lower()
        return (suffix in TEXT_SUFFIXES or name in {"dockerfile", "procfile"}
                or name.startswith(".env.") or REQUIREMENTS_NAME.fullmatch(name) is not None)
    return False


def main() -> int:
    violations: list[str] = []
    files = tracked_files()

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
            text = full.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            violations.append(f"{path}: runtime file could not be safely inspected")
            continue

        for pattern, label in FORBIDDEN_PATTERNS:
            if pattern.search(text):
                violations.append(f"{path}: {label}")
        for label in manifest_indicators(path, text):
            violations.append(f"{path}: {label}")

    if violations:
        print("Forbidden hosted-model runtime indicator or unreadable runtime file detected:", file=sys.stderr)
        for item in sorted(set(violations)):
            print(f" - {item}", file=sys.stderr)
        return 1

    print(
        "PASS: no configured hosted-model runtime indicators found in inspected files. "
        "Static scan only; not proof of all runtime network behavior."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
