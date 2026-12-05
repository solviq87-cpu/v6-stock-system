"""Regression cases for independent operation and legitimate evidence links."""
import runpy
import subprocess
import sys
import tempfile
import shutil
import unittest
from pathlib import Path

audit = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts/audit-no-openai-runtime.py"))
assets = audit["remote_page_assets"]
patterns = audit["FORBIDDEN_PATTERNS"]
PAGE = "V6_BO/public/nova/index.html"


class RuntimeNetworkTest(unittest.TestCase):
    def test_original_sources_and_embedded_local_assets(self):
        markup = """<a href="https://official.example/source">政策原文</a>
        <link rel="canonical" href="https://example.com/page">
        <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'%3E">
        <script src="/assets/chart.js"></script><style>/* url(https://unused.example) */
        @font-face{src:url('./type.woff2')}</style>"""
        self.assertEqual(assets(PAGE, markup), [])

    def test_remote_fonts_charts_scripts_and_responsive_images(self):
        markup = """<link rel="PRECONNECT" href="//fonts.example"><script src="https://cdn.example/chart.js"></script>
        <img srcset="/local.png 1x, https://cdn.example/retina.png 2x">
        <style>@import "https://font.example/type.css";</style>"""
        self.assertEqual(assets(PAGE, markup), ["//fonts.example", "https://cdn.example/chart.js",
                                                "https://cdn.example/retina.png", "https://font.example/type.css"])
        self.assertEqual(assets("V6_WEB/dist/chart.css", "@font-face{src:url( //cdn.example/font.woff2 )}"),
                         ["//cdn.example/font.woff2"])

    def test_hosted_sdk_and_key_literals(self):
        for value in ["api.deepseek.com", "ANTHROPIC_API_KEY", "import '@google/genai'",
                      "from google import generativeai", '"node_modules/@anthropic-ai/sdk": {',
                      "generativelanguage.googleapis.com", "api.openai.com"]:
            with self.subTest(value=value):
                self.assertTrue(any(rx.search(value) for rx, _ in patterns))
        for value in ["weights/local-deepseek", "const modelVersion = 'local-v2';"]:
            self.assertFalse(any(rx.search(value) for rx, _ in patterns))


class RuntimeAuditReceiptTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        subprocess.run(["git", "init", "-q", str(self.root)], check=True)
        self.script = self.root / "scripts/audit-no-openai-runtime.py"
        self.script.parent.mkdir()
        shutil.copyfile(Path(__file__).resolve().parents[1] / "scripts/audit-no-openai-runtime.py", self.script)

    def track(self, path, data):
        target = self.root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data.encode("utf-8") if isinstance(data, str) else data)
        subprocess.run(["git", "-C", str(self.root), "add", "-f", "--", path], check=True)
        return target

    def run_audit(self):
        return subprocess.run([sys.executable, str(self.script)], capture_output=True, text=True)

    def assert_rejected(self, result):
        self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertNotIn("PASS:", result.stdout)

    def test_missing_or_undecodable_tracked_runtime_file_is_not_success(self):
        target = self.track("V6_BO/src/safe.js", "const local = 1;")
        self.track("package.json", "{}")
        target.unlink()
        self.assert_rejected(self.run_audit())
        target.write_bytes(b"\xff\xfe")
        self.assert_rejected(self.run_audit())

    def test_symlink_cannot_replace_tracked_runtime_file(self):
        target = self.track("V6_BO/src/safe.js", "const local = 1;")
        self.track("package.json", "{}")
        target.unlink()
        target.symlink_to(self.root / "package.json")
        self.assert_rejected(self.run_audit())

    def test_empty_runtime_scope_cannot_issue_a_green_receipt(self):
        self.track("docs/notes.md", "historical notes")
        self.assert_rejected(self.run_audit())

    def test_project_inside_an_unrelated_repository_is_rejected(self):
        self.track("package.json", "{}")
        nested = self.root / "nested/scripts/audit-no-openai-runtime.py"
        nested.parent.mkdir(parents=True)
        shutil.copyfile(self.script, nested)
        result = subprocess.run([sys.executable, str(nested)], capture_output=True, text=True)
        self.assert_rejected(result)

    def test_dotenv_and_windows_launcher_are_scanned_without_echoing_values(self):
        self.track("package.json", "{}")
        secret = "fixture-private-value-never-print"
        self.track("V6_BO/.env.production", "OPENAI_API_KEY=" + secret)
        self.track("V6_BO/deploy/start.ps1", "Invoke-WebRequest https://api.deepseek.com")
        result = self.run_audit()
        self.assert_rejected(result)
        self.assertIn("V6_BO/.env.production", result.stderr)
        self.assertIn("V6_BO/deploy/start.ps1", result.stderr)
        self.assertNotIn(secret, result.stdout + result.stderr)

    def test_sdk_aliases_subpaths_and_normalized_python_names_are_scanned(self):
        self.track("package.json", "{}")
        for content in ["import 'openai';", "import('openai/resources');", '"node_modules/openai": {}', '"alias": "npm:openai@1.0.0"']:
            with self.subTest(content=content):
                self.track("V6_BO/src/module.js", content)
                self.assert_rejected(self.run_audit())
        self.track("V6_BO/src/module.js", "const local = 1;")
        self.track("V6_BO/requirements.txt", "Google_GenAI==1.0.0\n")
        self.assert_rejected(self.run_audit())

    def test_local_models_legal_citations_and_offline_config_remain_valid(self):
        self.track("package.json", "{}")
        self.track("V6_BO/.env.example", "MODEL_PATH=weights/local-deepseek")
        self.track("V6_BO/requirements.txt", "scikit-learn==1.8.0\n-r requirements-local.txt\n")
        self.track("V6_BO/requirements-local.txt", "# local model dependencies\n")
        self.track("V6_BO/public/nova/index.html", '<a href="https://official.example/source">source</a><script src="/assets/local.js"></script>')
        self.track("docs/historical.md", "historical reference api.openai.com")
        result = self.run_audit()
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_inherited_git_index_cannot_hide_tracked_runtime(self):
        self.track("package.json", "{}")
        self.track("V6_BO/src/cloud.js", "import 'openai';")
        import os
        alternate = self.root / "alternate-index"
        env = dict(os.environ, GIT_INDEX_FILE=str(alternate))
        subprocess.run(["git", "-C", str(self.root), "add", "package.json"], env=env, check=True)
        result = subprocess.run([sys.executable, str(self.script)], env=env, capture_output=True, text=True)
        self.assert_rejected(result)
        self.assertIn("V6_BO/src/cloud.js", result.stderr)

    def test_dependency_aliases_normalization_and_extra_launchers(self):
        self.track("package.json", "{}")
        for name, content in [
            ("V6_BO/package.json", '{"dependencies":{"alias":"npm:posthog-js@1.0.0"}}'),
            ("V6_BO/requirements.txt", "Google..GenAI==1.0.0\n"),
            ("V6_BO/requirements.txt", "Sentry.SDK==1.0.0\n"),
            ("Dockerfile.production", "ENV OPENAI_API_KEY=fixture-secret"),
            ("V6_BO/Procfile.worker", "worker: curl https://api.deepseek.com")]:
            with self.subTest(name=name):
                self.track(name, content)
                result = self.run_audit()
                self.assert_rejected(result)
                self.assertIn(name, result.stderr)
                self.assertNotIn("fixture-secret", result.stdout + result.stderr)
                self.track(name, "{}" if name.endswith(".json") else "# local only\n")

    def test_exact_reviewed_dev_tools_allowed_and_all_pins_bound(self):
        self.track("package.json", "{}")
        root = Path(__file__).resolve().parents[1]
        pins = audit["APPROVED_DEVELOPMENT_MODEL_FILES"]
        self.assertEqual(set(pins), {
            ".github/workflows/fayo-api-code-assistant.yml",
            ".github/workflows/fayo-ai-developer-v2.yml",
            "scripts/fayo-ai-v2/runner.py",
            ".github/workflows/fayo-ai-developer-v3.yml",
            ".github/workflows/fayo-ai-developer-v3-batch.yml",
            "scripts/fayo-ai-v2/orchestrator.py",
        })
        import hashlib
        originals = {}
        for path, expected in pins.items():
            raw = (root / path).read_bytes()
            self.assertEqual(hashlib.sha256(raw).hexdigest(), expected, path)
            originals[path] = raw
            self.track(path, raw)
        passed = self.run_audit()
        self.assertEqual(passed.returncode, 0, passed.stderr)
        self.assertIn("6 exact reviewed development file(s)", passed.stdout)
        for path, raw in originals.items():
            with self.subTest(path=path):
                self.track(path, raw + b"\n# changed after review\n")
                result = self.run_audit()
                self.assert_rejected(result)
                self.assertIn(path + ": approved development file changed", result.stderr)
                self.track(path, raw)
        self.assertEqual(self.run_audit().returncode, 0)

    def test_dev_approval_does_not_follow_file_content_to_other_paths(self):
        self.track("package.json", "{}")
        root = Path(__file__).resolve().parents[1]
        workflow = (root / ".github/workflows/fayo-api-code-assistant.yml").read_bytes()
        runner = (root / "scripts/fayo-ai-v2/runner.py").read_bytes()
        for path, raw in [
            (".github/workflows/copied.yml", workflow),
            ("V6_BO/src/accidental-ai-runner.py", runner),
            ("scripts/fayo-ai-v2/unapproved-helper.py", runner),
        ]:
            with self.subTest(path=path):
                self.track(path, raw)
                result = self.run_audit()
                self.assert_rejected(result)
                self.assertIn(path + ": OpenAI API host", result.stderr)
                self.track(path, "# offline only\n")

    def test_production_cannot_reference_dev_entrypoint(self):
        self.track("package.json", "{}")
        path = "V6_BO/src/accidental-dev-link.js"
        for code in [
            "const runner = '../../scripts/fayo-ai-v2/runner.py';",
            "const workflow = '.github/workflows/fayo-ai-developer-v2.yml';",
            "const legacy = '.github/workflows/fayo-api-code-assistant.yml';",
            "const campaign = '.github/workflows/fayo-ai-developer-v3.yml';",
            "const campaignBatch = '.github/workflows/fayo-ai-developer-v3-batch.yml';",
        ]:
            with self.subTest(code=code):
                self.track(path, code)
                result = self.run_audit()
                self.assert_rejected(result)
                self.assertIn(path + ": production runtime references independent AI development tooling", result.stderr)
        self.track(path, "const local = 1;")
        self.assertEqual(self.run_audit().returncode, 0)

    def test_unapproved_provider_and_telemetry_rules_remain_active(self):
        self.track("package.json", "{}")
        path = ".github/workflows/unreviewed.yml"
        for content in ["OPENAI_API_KEY: fixture", "https://api.anthropic.com", "https://www.google-analytics.com"]:
            with self.subTest(content=content):
                self.track(path, content)
                result = self.run_audit()
                self.assert_rejected(result)
                self.assertIn(path, result.stderr)
