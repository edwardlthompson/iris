#!/usr/bin/env python3
"""Local neural text-to-speech server for Iris (Live view read-aloud and bots).

Serves an OpenAI-style route: POST /v1/audio/speech with JSON {"input", "voice", "speed"} returns WAV audio.
GET /health returns {"ok": true}. It listens on 127.0.0.1 only, so nothing leaves the computer.

Run by the Iris host with the venv Python the host created:
  python voice_server.py --models <dir with kokoro-v1.0.onnx and voices-v1.0.bin> --port 8880
"""

import argparse
import io
import json
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

import soundfile as sf
from kokoro_onnx import Kokoro

MAX_BODY = 64 * 1024
MAX_CHARS = 2000
DEFAULT_VOICE = "af_heart"
VOICE_RE = re.compile(r"^[a-z]{2}_[a-z]+$")


def language_for(voice):
    # Kokoro voice ids start with the language and gender: a* is American English, b* is British English.
    return "en-gb" if voice.startswith("b") else "en-us"


# Pages the Iris UI is opened from are on this computer, so only these origins may call the server from a browser.
# tauri.localhost is the desktop app's own page origin on Windows (Tauri serves its bundle from it); without it the
# desktop app's speech requests were blocked by the browser and the voice fell back to the Windows device voice.
LOCAL_HOSTS = ("localhost", "127.0.0.1", "tauri.localhost")


def allowed_origin(origin):
    """The Origin to echo back in Access-Control-Allow-Origin, or "" when the origin is not on this computer."""
    try:
        host = urlsplit(origin or "").hostname
    except ValueError:
        return ""
    return origin if host in LOCAL_HOSTS else ""


def clamp_speed(value):
    try:
        speed = float(value)
    except (TypeError, ValueError):
        return 1.0
    return min(1.5, max(0.5, speed))


def make_handler(kokoro, lock):
    """The request handler for a loaded model. `lock` keeps one sentence on the model at a time."""

    class Handler(BaseHTTPRequestHandler):
        server_version = "IrisVoice/1"

        def log_message(self, fmt, *values):
            return

        def cors_headers(self):
            origin = allowed_origin(self.headers.get("Origin"))
            if origin:
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")

        def send_json(self, code, obj):
            body = json.dumps(obj).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.cors_headers()
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self):
            # The browser asks before a POST with a JSON body. Answer it, or every request from the UI is blocked.
            self.send_response(204)
            self.cors_headers()
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self):
            if self.path.split("?")[0] == "/health":
                return self.send_json(200, {"ok": True, "engine": "kokoro"})
            return self.send_json(404, {"error": "not found"})

        def do_POST(self):
            if self.path.split("?")[0] != "/v1/audio/speech":
                return self.send_json(404, {"error": "not found"})
            length = int(self.headers.get("Content-Length") or 0)
            if length <= 0 or length > MAX_BODY:
                return self.send_json(400, {"error": "bad body size"})
            try:
                body = json.loads(self.rfile.read(length).decode("utf-8"))
            except (ValueError, UnicodeDecodeError):
                return self.send_json(400, {"error": "body is not JSON"})
            text = str(body.get("input") or "").strip()[:MAX_CHARS]
            if not text:
                return self.send_json(400, {"error": "no text"})
            voice = str(body.get("voice") or DEFAULT_VOICE)
            if not VOICE_RE.match(voice):
                voice = DEFAULT_VOICE
            speed = clamp_speed(body.get("speed", 1.0))
            try:
                with lock:
                    samples, rate = kokoro.create(
                        text, voice=voice, speed=speed, lang=language_for(voice)
                    )
            except Exception as err:  # an unknown voice or a model fault: say so, do not crash the server
                return self.send_json(500, {"error": str(err)[:200]})
            buf = io.BytesIO()
            sf.write(buf, samples, rate, format="WAV")
            data = buf.getvalue()
            self.send_response(200)
            self.send_header("Content-Type", "audio/wav")
            self.send_header("Content-Length", str(len(data)))
            self.cors_headers()
            self.end_headers()
            self.wfile.write(data)

    return Handler


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--models", required=True)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8880)
    args = parser.parse_args()

    kokoro = Kokoro(f"{args.models}/kokoro-v1.0.onnx", f"{args.models}/voices-v1.0.bin")
    # The model runs one sentence at a time; a lock keeps two requests from fighting over the CPU.
    lock = threading.Lock()
    server = ThreadingHTTPServer((args.host, args.port), make_handler(kokoro, lock))
    print(f"iris voice listening on http://{args.host}:{args.port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
