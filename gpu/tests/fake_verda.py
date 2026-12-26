"""Imitates Verda's async queue: PORT TARGET KEY.

TARGET is the address of a running server.py, or "job:PORT" to start a fresh one
for every request, the way batch jobs do.
"""
import os
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json

port, target, key = int(sys.argv[1]), sys.argv[2], sys.argv[3]
jobs = {}
one_at_a_time = threading.Lock()


def run_job(job, body, kind):
    with one_at_a_time:
        address = f"http://127.0.0.1:{target[4:]}"
        env = {**os.environ, "EXIT_AFTER_RUN": "1", "PORT": target[4:]}
        server = subprocess.Popen([sys.executable, "gpu/server.py"], env=env, stderr=subprocess.DEVNULL)
        try:
            while True:
                try:
                    urllib.request.urlopen(f"{address}/health", timeout=5).close()
                    break
                except OSError:
                    time.sleep(0.05)
            run(job, body, kind, address)
            answered = time.monotonic()
            code = server.wait(timeout=10)
            print(f"GPU off {time.monotonic() - answered:.2f}s after the answer, exit code {code}", flush=True)
        finally:
            server.kill()


def run(job, body, kind, address=target):
    job["status"] = "Inference"
    request = urllib.request.Request(f"{address}/generate", body, {"Content-Type": kind}, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=60) as r:
            job.update(code=200, body=r.read(), kind=r.headers["Content-Type"], status="Completed")
    except urllib.error.HTTPError as e:
        job.update(code=e.code, body=e.read(), kind="application/json", status="Error")


class Handler(BaseHTTPRequestHandler):
    def reply(self, code, body, kind="application/json"):
        body = json.dumps(body).encode() if isinstance(body, dict) else body
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def allowed(self):
        if self.headers.get("Authorization") == f"Bearer {key}":
            return True
        self.reply(401, {"message": "Unauthorized"})

    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        if not self.allowed():
            return
        if self.path != "/spinnable/generate" or self.headers.get("Prefer") != "respond-async":
            return self.reply(400, {"message": f"unexpected {self.path}"})
        job = jobs[self.headers["X-Inference-Id"]] = {"status": "Queue"}
        threading.Timer(1, run_job if target.startswith("job:") else run, (job, body, self.headers["Content-Type"])).start()
        self.reply(202, {"Id": self.headers["X-Inference-Id"], "StatusPath": "/status/spinnable", "ResultPath": "/result/spinnable"})

    def do_GET(self):
        if not self.allowed():
            return
        job = jobs.get(self.headers.get("X-Inference-Id"))
        if not job:
            return self.reply(404, {"message": "unknown job"})
        if self.path == "/status/spinnable":
            return self.reply(200, {"Id": "x", "Status": job["status"]})
        if self.path == "/result/spinnable" and "code" in job:
            return self.reply(job["code"], job["body"], job["kind"])
        self.reply(404, {"message": "no"})

    def log_message(self, *_):
        pass


ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
