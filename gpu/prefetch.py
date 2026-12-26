"""Reads the saved model files into memory early, with many readers at once.

They sit on a network disk. Loading them normally is one slow read after another.
"""
import logging
import os
import queue
import threading
import time
from pathlib import Path

log = logging.getLogger("prefetch")
CHUNK = 32 * 1024 * 1024
READERS = 16


class Prefetch:
    def __init__(self, folder, order=(), skip=()):
        """order: parts of file names, most urgent first. skip: parts of names to leave out."""
        self.started = time.perf_counter()
        rank = lambda name: next((i for i, part in enumerate(order) if part in name), len(order))
        files = [p for p in Path(folder).glob("hub/models--*/snapshots/**/*.safetensors") if not any(part in p.name for part in skip)]
        files.sort(key=lambda p: (rank(p.name), str(p)))
        sizes = {os.path.realpath(p): p.stat().st_size for p in files}  # also drops duplicates
        self.total = sum(sizes.values())
        self.done = {path: threading.Event() for path in sizes}
        self.left = {path: -(-size // CHUNK) for path, size in sizes.items()}
        self.lock = threading.Lock()
        self.chunks = queue.SimpleQueue()
        for path, size in sizes.items():
            if not size:
                self.done[path].set()
            for offset in range(0, size, CHUNK):
                self.chunks.put((path, offset))
        for _ in range(READERS if sizes else 0):
            threading.Thread(target=self._read, daemon=True).start()

    def _read(self):
        buffer = bytearray(CHUNK)  # the bytes are thrown away: the system keeps its own copy in memory
        while True:
            try:
                path, offset = self.chunks.get_nowait()
            except queue.Empty:
                return
            try:
                with open(path, "rb", buffering=0) as file:
                    file.seek(offset)
                    view = memoryview(buffer)
                    while view and (count := file.readinto(view)):
                        view = view[count:]
            except OSError as problem:  # the normal load will read it, or explain what's wrong
                log.warning("Couldn't read ahead: %s", problem)
            with self.lock:
                self.left[path] -= 1
                if not self.left[path]:
                    self.done[path].set()
                    if not any(self.left.values()):
                        seconds = time.perf_counter() - self.started
                        log.info("Read %.1f GB in %.1fs (%.0f MB/s)", self.total / 1e9, seconds, self.total / 1e6 / seconds)

    def wait(self, path):
        """Returns once this file is in memory, or at once if it wasn't saved yet."""
        if event := self.done.get(os.path.realpath(path)):
            event.wait()
