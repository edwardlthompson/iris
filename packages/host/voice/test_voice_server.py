"""Tests for the local speech server's browser access. Run: python3 -m unittest packages/host/voice/test_voice_server.py

The model and audio libraries are stubbed, so these run without Kokoro installed.
"""

import json
import sys
import threading
import types
import unittest
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))


def _stub_modules():
    sf = types.ModuleType("soundfile")

    def write(buf, samples, rate, format="WAV"):
        buf.write(b"RIFF" + b"\x00" * 8 + b"WAVE")

    sf.write = write
    kokoro_onnx = types.ModuleType("kokoro_onnx")

    class Kokoro:  # never constructed by these tests
        def __init__(self, *a, **k):
            pass

    kokoro_onnx.Kokoro = Kokoro
    sys.modules.setdefault("soundfile", sf)
    sys.modules.setdefault("kokoro_onnx", kokoro_onnx)


_stub_modules()
import voice_server  # noqa: E402


class FakeKokoro:
    def __init__(self):
        self.calls = []

    def create(self, text, voice, speed, lang):
        self.calls.append((text, voice))
        return [0.0], 24000


class SpeechServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.kokoro = FakeKokoro()
        handler = voice_server.make_handler(cls.kokoro, threading.Lock())
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def url(self, path):
        return f"http://127.0.0.1:{self.port}{path}"

    def test_allowed_origin_only_loopback(self):
        self.assertEqual(voice_server.allowed_origin("http://localhost:8787"), "http://localhost:8787")
        self.assertEqual(voice_server.allowed_origin("http://127.0.0.1:8880"), "http://127.0.0.1:8880")
        self.assertEqual(voice_server.allowed_origin("https://localhost"), "https://localhost")
        self.assertEqual(voice_server.allowed_origin("https://evil.example"), "")
        self.assertEqual(voice_server.allowed_origin("http://192.168.1.5:8787"), "")
        self.assertEqual(voice_server.allowed_origin(""), "")
        self.assertEqual(voice_server.allowed_origin(None), "")

    def test_allowed_origin_includes_desktop_app(self):
        # The desktop app's pages are served from tauri.localhost on Windows, so its speech requests need the same echo.
        self.assertEqual(voice_server.allowed_origin("http://tauri.localhost"), "http://tauri.localhost")
        self.assertEqual(voice_server.allowed_origin("https://tauri.localhost"), "https://tauri.localhost")
        self.assertEqual(voice_server.allowed_origin("http://tauri.localhost.evil.example"), "")

    def test_preflight_answers_with_cors_headers(self):
        req = urllib.request.Request(self.url("/v1/audio/speech"), method="OPTIONS")
        req.add_header("Origin", "http://localhost:8787")
        req.add_header("Access-Control-Request-Method", "POST")
        req.add_header("Access-Control-Request-Headers", "content-type")
        with urllib.request.urlopen(req) as res:
            self.assertEqual(res.status, 204)
            self.assertEqual(res.headers["Access-Control-Allow-Origin"], "http://localhost:8787")
            self.assertIn("POST", res.headers["Access-Control-Allow-Methods"])
            self.assertIn("Content-Type", res.headers["Access-Control-Allow-Headers"])

    def test_speech_post_echoes_local_origin_and_returns_wav(self):
        body = json.dumps({"input": "Hello there", "voice": "af_heart"}).encode("utf-8")
        req = urllib.request.Request(self.url("/v1/audio/speech"), data=body, method="POST")
        req.add_header("Content-Type", "application/json")
        req.add_header("Origin", "http://127.0.0.1:8787")
        with urllib.request.urlopen(req) as res:
            self.assertEqual(res.status, 200)
            self.assertEqual(res.headers["Content-Type"], "audio/wav")
            self.assertEqual(res.headers["Access-Control-Allow-Origin"], "http://127.0.0.1:8787")
            self.assertTrue(res.read().startswith(b"RIFF"))
        self.assertEqual(self.kokoro.calls[-1], ("Hello there", "af_heart"))

    def test_foreign_origin_gets_no_allow_origin_header(self):
        body = json.dumps({"input": "Hi"}).encode("utf-8")
        req = urllib.request.Request(self.url("/v1/audio/speech"), data=body, method="POST")
        req.add_header("Content-Type", "application/json")
        req.add_header("Origin", "https://evil.example")
        with urllib.request.urlopen(req) as res:
            self.assertIsNone(res.headers.get("Access-Control-Allow-Origin"))

    def test_health_still_answers(self):
        with urllib.request.urlopen(self.url("/health")) as res:
            self.assertEqual(json.loads(res.read()), {"ok": True, "engine": "kokoro"})


if __name__ == "__main__":
    unittest.main()
