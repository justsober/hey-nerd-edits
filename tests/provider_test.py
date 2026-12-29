"""Offline connector checks. No requests, external processes or user keys."""
import contextlib
import json
import os
from pathlib import Path
import runpy
import unittest
from unittest.mock import patch

BRIDGE = Path(__file__).resolve().parents[1] / 'src-tauri/src/media/providers.py'
send = runpy.run_path(str(BRIDGE))['send']


def request(provider):
    return dict(provider=provider, prompt='A test hook', model='sample-model',
                key='', frames=[], effort='medium')


class ProviderTests(unittest.TestCase):
    def setUp(self):
        stack = contextlib.ExitStack()
        self.addCleanup(stack.close)
        self.http = stack.enter_context(patch('http.client.HTTPConnection'))
        self.https = stack.enter_context(patch('http.client.HTTPSConnection'))
        self.run = stack.enter_context(patch('subprocess.run'))

    def response(self, cls, payload, status=200):
        resp = cls.return_value.getresponse.return_value
        resp.status = status
        resp.read.return_value = json.dumps(payload).encode()

    def test_ollama_stays_on_loopback(self):
        self.response(self.http, {'message': {'content': 'Draft'}})
        self.assertEqual(send(request('ollama')), {'value': 'Draft'})
        self.http.assert_called_once_with('127.0.0.1', 11434, timeout=100)
        self.https.assert_not_called()
        self.run.assert_not_called()

    def test_gemini_keeps_key_out_of_body_and_url(self):
        parts = [{'text': 'hidden', 'thought': True}, {'text': 'Visible draft'}]
        self.response(self.https, {'candidates': [{'content': {'parts': parts}}]})
        q = dict(request('gemini'), key='stub-key')
        self.assertEqual(send(q), {'value': 'Visible draft'})
        method, url, body, headers = self.https.return_value.request.call_args.args
        self.assertEqual((method,url), ('POST','/v1beta/models/sample-model:generateContent'))
        self.assertNotIn(q['key'], body.decode())
        self.assertEqual(headers['x-goog-api-key'], q['key'])
        self.assertEqual(json.loads(body)['contents'][0]['parts'], [{'text': q['prompt']}])

    def test_portrait_order_and_response(self):
        image = {'inlineData': {'mimeType': 'image/png', 'data': 'YWJj'}}
        self.response(self.https, {'candidates': [{'content': {'parts': [image]}}]})
        frames = ['data:image/jpeg;base64,' + s for s in ('YQ==', 'Yg==')]
        q = dict(request('portrait'), key='stub-key', frames=frames)
        self.assertEqual(send(q), {'value': 'data:image/png;base64,YWJj'})
        body = json.loads(self.https.return_value.request.call_args.args[2])
        parts = body['contents'][0]['parts']
        self.assertEqual([p['inlineData']['data'] for p in parts[1:]], ['YQ==','Yg=='])

    def test_no_retry_or_fallback_after_error(self):
        self.response(self.https, {}, 429)
        self.assertIn('429', send(request('gemini'))['error'])
        self.https.return_value.request.assert_called_once()
        self.http.assert_not_called()
        self.run.assert_not_called()

    def test_agent_prompt_on_stdin(self):
        self.run.return_value.returncode = 0
        self.run.return_value.stdout = b'{"event":"result","result":{"response":"Plan"}}'
        with patch.dict(os.environ, LOCALAPPDATA='test'), patch.object(Path, 'is_file', return_value=True):
            q = request('antigravity')
            self.assertEqual(send(q), {'value': 'Plan'})
        args, kwargs = self.run.call_args
        self.assertNotIn(q['prompt'], args[0])
        self.assertIn('plan', args[0])
        self.assertEqual(json.loads(kwargs['input'])['message']['content'], q['prompt'])
        self.http.assert_not_called()
        self.https.assert_not_called()


if __name__ == '__main__':
    unittest.main()
