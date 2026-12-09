"""Offline candidate-source intake facts; no import or execution of upstream code."""
import importlib.util
from pathlib import Path
import unittest

FILE = Path(__file__).resolve().parents[1] / 'scripts/audit/astock-source-contracts.py'
spec = importlib.util.spec_from_file_location('astock_static_audit', FILE)
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)
REGISTRY = {'schemaVersion': 1, 'sources': [
    {'id': 'vendor-quote', 'upstreamGroup': 'vendor', 'evidenceUrl': 'https://www.finance.example'},
    {'id': 'vendor-sdk', 'upstreamGroup': 'vendor', 'evidenceUrl': 'https://finance.example'},
    {'id': 'code-wrapper', 'upstreamGroup': 'codehost', 'evidenceUrl': 'https://github.com/example/sdk'},
]}

def source(body):
    return '```python\n' + body + '\n```\n'

class StaticSourceAuditTests(unittest.TestCase):
    def test_possible_global_and_helper_calls_share_the_existing_publisher(self):
        data = audit.audit_source(source('BASE="https://finance.example/api"\ndef helper():\n return requests.get(BASE)\ndef quote():\n return helper()'), REGISTRY)
        row = next(r for r in data['functions'] if r['name'] == 'quote')
        self.assertEqual(row['candidatePublisherGroups'], ['vendor'])
        self.assertEqual(row['samePublisherRegistryRoutes'], ['vendor-quote', 'vendor-sdk'])
        self.assertFalse(row['upstreamIndependenceVerified'])
        self.assertEqual(row['permission'], 'unknown')
        self.assertEqual(row['admission'], 'not-admitted')

    def test_credential_defaults_url_userinfo_queries_and_fragments_are_redacted(self):
        body = 'def quote(token="fixture-secret-value"):\n """token=fixture-secret-value"""\n return requests.get("https://user:fixture-secret-value@finance.example/api?token=fixture-secret-value#fixture-secret-value")'
        data = audit.audit_source(source(body), REGISTRY)
        self.assertNotIn('fixture-secret-value', str(data))
        self.assertEqual(data['functions'][0]['redactedDefaults'], ['token'])

    def test_ambiguous_redefinitions_and_cycles_are_bounded_not_independent_evidence(self):
        text = source('def helper():\n return quote()\ndef quote():\n return helper()') + source('def helper():\n return requests.get("https://finance.example/api")')
        data = audit.audit_source(text, REGISTRY)
        self.assertEqual(data['uniqueFunctionNames'], 2)
        row = next(r for r in data['functions'] if r['name'] == 'quote')
        self.assertIn('function:helper', row['ambiguousBindings'])
        self.assertTrue(row['routeSelectionAmbiguous'])
        self.assertFalse(row['upstreamIndependenceVerified'])

    def test_url_and_nested_header_defaults_do_not_expose_credentials(self):
        text = source('def quote(url="https://finance.example/api?token=fixture-hidden-default", options={"headers":{"Authorization":"fixture-hidden-header"}}):\n return url')
        data = audit.audit_source(text, REGISTRY)
        self.assertNotIn('fixture-hidden-default', str(data))
        self.assertNotIn('fixture-hidden-header', str(data))
        self.assertIn('<redacted>', data['functions'][0]['signature'])

    def test_a_local_callback_or_code_host_is_not_a_verified_vendor_route(self):
        text = source('def helper():\n return requests.get("https://finance.example/api")\ndef quote(helper):\n return helper()\ndef reference():\n return "https://github.com/example/sdk"')
        rows = {r['name']: r for r in audit.audit_source(text, REGISTRY)['functions']}
        self.assertEqual(rows['quote']['candidatePublisherGroups'], [])
        self.assertEqual(rows['reference']['candidatePublisherGroups'], [])

    def test_malformed_blocks_never_report_complete_extraction_or_silent_success(self):
        data = audit.audit_source(source('def broken(:\n pass') + source('def valid():\n return 0'), REGISTRY)
        self.assertFalse(data['staticExtractionComplete'])
        self.assertEqual(len(data['unparsedBlocks']), 1)
        self.assertEqual([r['name'] for r in data['functions']], ['valid'])
        with self.assertRaises(ValueError):
            audit.audit_source('', {'schemaVersion': 2, 'sources': []})

if __name__ == '__main__':
    unittest.main()
