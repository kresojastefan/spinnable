"""HTTP front for the 3D engine. One photo in, one GLB out.

GET  /health    200 when requests can be handled
POST /generate  body: a JPG or PNG, response: model/gltf-binary

With EXIT_AFTER_RUN=1 the program ends after one request. Verda then removes the
GPU straight away, and billing stops.
"""
import importlib
import json
import logging
import os
import signal
import socket
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("server")

MAX_PHOTO_BYTES = 20_000_000
EXIT_AFTER_RUN = os.environ.get("EXIT_AFTER_RUN") == "1"


class BadPhoto(Exception):
    """The photo can't be turned into a model. The message is shown to the person."""


class State:
    engine = None
    load_failed = False
    busy = threading.Lock()
    loaded = threading.Event()  # set when loading ends, well or badly


def load():
    try:
        State.engine = importlib.import_module(os.environ.get("ENGINE", "engine")).Engine()
        log.info("Engine ready")
    except Exception:
        # Keep serving so waiting requests get an answer and the GPU can scale
        # back to zero. Crashing would restart the container, and bill, in a loop.
        State.load_failed = True
        log.exception("The engine failed to load")
    finally:
        State.loaded.set()


def after_run():
    """Housekeeping that nobody should have to wait for."""
    try:
        getattr(State.engine, "after_run", lambda: None)()
    except Exception:
        log.exception("Couldn't tidy up after the run")


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def reply(self, status, body, content_type="application/json"):
        if isinstance(body, dict):
            body = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        last = EXIT_AFTER_RUN and self.path != "/health"
        if last:
            self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(body)
        if last:
            self.finish_job()

    def finish_job(self):
        """Ends the program once the other side has received the whole answer."""
        self.close_connection = True
        try:
            self.wfile.flush()
            self.connection.shutdown(socket.SHUT_WR)
            self.connection.settimeout(60)
            while self.connection.recv(4096):
                pass
        except OSError:
            log.warning("The connection dropped before the answer was fully received")
        after_run()
        log.info("Job finished, shutting down")
        self.server.shutdown()

    def do_GET(self):
        if self.path != "/health":
            return self.reply(404, {"error": "Not found"})
        ready = State.engine is not None or State.load_failed
        self.reply(200 if ready else 503, {"status": "ok" if ready else "unhealthy"})

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        if not 0 < length <= MAX_PHOTO_BYTES:
            self.close_connection = True
            return self.reply(413 if length else 400, {"error": "Send one photo, up to 20 MB."})
        photo = self.rfile.read(length)
        if self.path.split("?")[0] != "/generate":
            return self.reply(404, {"error": "Not found"})
        if EXIT_AFTER_RUN:
            State.loaded.wait()
        if State.load_failed:
            return self.reply(500, {"error": "The 3D model software didn't start on the GPU."})
        if State.engine is None:
            return self.reply(503, {"error": "Still starting up."})
        try:
            with State.busy:
                glb = State.engine.make(photo)
        except BadPhoto as problem:
            return self.reply(422, {"error": str(problem)})
        except Exception:
            log.exception("Run failed")
            return self.reply(500, {"error": "The GPU hit a problem while building this model."})
        self.reply(200, glb, "model/gltf-binary")
        if not EXIT_AFTER_RUN:
            with State.busy:
                after_run()

    def log_message(self, format, *args):
        if self.path != "/health":
            log.info(format, *args)


def main():
    server = ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", 8000))), Handler)

    def stop(*_):
        # Finish the current run if it fits in the grace period, then leave.
        threading.Thread(target=lambda: (State.busy.acquire(timeout=25), server.shutdown())).start()

    signal.signal(signal.SIGTERM, stop)
    threading.Thread(target=load, daemon=True).start()
    server.serve_forever()


if __name__ == "__main__":
    import sys

    sys.modules["server"] = sys.modules["__main__"]  # so the engine raises the same BadPhoto
    main()
