import os
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from event_extraction.client.cloudru_client import ask_cloudru, _strict_schema


def response(content, finish="stop"):
    return SimpleNamespace(choices=[SimpleNamespace(
        message=SimpleNamespace(content=content), finish_reason=finish)],
        usage=SimpleNamespace(prompt_tokens=7, completion_tokens=3, total_tokens=10))


class FakeHttpError(Exception):
    def __init__(self,status):
        self.status_code=status


class CloudruTests(unittest.TestCase):
    def setUp(self):
        self.patch_env = patch.dict(os.environ, {"CLOUDRU_API_KEY":"test-only"}, clear=True)
        self.patch_env.start()
        self.addCleanup(self.patch_env.stop)
        self.patch_client = patch("event_extraction.client.cloudru_client._new_client")
        self.factory = self.patch_client.start()
        self.addCleanup(self.patch_client.stop)
        self.client = self.factory.return_value.__enter__.return_value
        self.create = self.client.chat.completions.create

    def test_strict_nested_schema_without_mutating(self):
        schema = {"type":"object","properties":{"a":{"type":"array","items":{"type":["object","null"],"properties":{"x":{"type":"string"}}}}}}
        result = _strict_schema(schema)
        self.assertFalse(result["additionalProperties"])
        self.assertFalse(result["properties"]["a"]["items"]["additionalProperties"])
        self.assertNotIn("additionalProperties",schema)

    def test_cloud_payload(self):
        self.create.return_value = response('{"events":[]}')
        self.assertEqual(ask_cloudru("system","source",{"type":"object"}),{"events":[]})
        kwargs = self.create.call_args.kwargs
        self.assertEqual(kwargs["model"],"GigaChat/GigaChat-4-708B-A41")
        self.assertEqual(kwargs["response_format"]["type"],"json_schema")
        self.assertFalse(kwargs["response_format"]["json_schema"]["schema"]["additionalProperties"])
        self.factory.assert_called_once_with("test-only","https://foundation-models.api.cloud.ru/v1",240)

    def test_separate_models(self):
        from event_extraction.client.gigachat_client import ask_gigachat
        from event_extraction.router import select_extractor
        with patch.dict(os.environ, {"LLM_ROUTER_MODEL":"router-small", "LLM_EXTRACTOR_MODEL":"extractor-large"}):
            self.create.return_value = response('{"extractor":"standard"}')
            self.assertEqual(select_extractor("document"), "standard")
            self.assertEqual(self.create.call_args.kwargs["model"],"router-small")
            self.create.return_value = response('{"events":[]}')
            ask_gigachat("system","source",{"type":"object"})
            self.assertEqual(self.create.call_args.kwargs["model"],"extractor-large")

    def test_original_parser_accepts_markdown_wrapped_json(self):
        self.create.return_value = response('Результат:\n```json\n{"events":[]}\n```')
        self.assertEqual(ask_cloudru("system","source",{"type":"object"}),{"events":[]})
        self.assertEqual(self.create.call_count,1)

    @patch("event_extraction.client.cloudru_client.time.sleep")
    def test_retry_429(self, sleep):
        self.create.side_effect = [FakeHttpError(429), response('{"ok":true}')]
        self.assertEqual(ask_cloudru("s","u",{"type":"object"}),{"ok":True})
        self.assertEqual(self.create.call_count,2)

    def test_no_retry_auth_or_schema_errors(self):
        for status in (401,403,400):
            self.create.reset_mock()
            self.create.side_effect = FakeHttpError(status)
            with self.assertRaisesRegex(RuntimeError,str(status)):
                ask_cloudru("s","u",{"type":"object"})
            self.assertEqual(self.create.call_count,1)

    @patch("event_extraction.client.cloudru_client.time.sleep")
    def test_invalid_json_retried(self,sleep):
        self.create.side_effect = [response("not json"), response('{"ok":true}')]
        self.assertEqual(ask_cloudru("s","u",{"type":"object"}),{"ok":True})

    def test_truncation_not_retried(self):
        self.create.return_value = response('{"x":',finish="length")
        with self.assertRaisesRegex(RuntimeError,"усечён"):
            ask_cloudru("s","u",{"type":"object"})
        self.assertEqual(self.create.call_count,1)

    def test_missing_key_and_wrong_host(self):
        with patch.dict(os.environ,{"CLOUDRU_API_KEY":""}):
            with self.assertRaisesRegex(RuntimeError,"CLOUDRU_API_KEY"):
                ask_cloudru("s","u",{"type":"object"})
        with patch.dict(os.environ,{"CLOUDRU_BASE_URL":"https://example.com/v1"}):
            with self.assertRaisesRegex(RuntimeError,"CLOUDRU_BASE_URL"):
                ask_cloudru("s","u",{"type":"object"})
        self.factory.assert_not_called()


if __name__ == "__main__":
    unittest.main()
