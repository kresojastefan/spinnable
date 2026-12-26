"""Keeps GPU tuning between runs.

flex_gemm tries many settings for every new kind of step, and compiles each one.
That takes about a minute, and the results vanish with the container.
"""
import json
import logging
import os
import tarfile
import uuid
from pathlib import Path

log = logging.getLogger("tuning")
SAVED = Path(os.environ.get("TUNING_FILE", "/data/spinnable/tuning.tar"))
SETTINGS = ".flex_gemm/autotune_cache.json"
COMPILED = ".triton/cache"
SIMILAR = "NVIDIA A100 80GB PCIe"  # its settings come with the library and run on any recent NVIDIA GPU

before = None


def snapshot():
    home = Path.home()
    settings = home / SETTINGS
    compiled = sorted(str(p.relative_to(home)) for p in (home / COMPILED).rglob("*") if p.is_file())
    return settings.read_text() if settings.exists() else "", compiled


def restore(gpu):
    """Call before flex_gemm is imported, because it reads the settings as it loads."""
    global before
    try:
        if SAVED.exists():
            with tarfile.open(SAVED) as tar:
                tar.extractall(Path.home(), filter="data")
    except (OSError, tarfile.TarError) as problem:
        log.warning("Couldn't reuse the saved tuning: %s", problem)
    try:
        path = Path.home() / SETTINGS
        settings = json.loads(path.read_text())
        if gpu not in settings and SIMILAR in settings:
            settings[gpu] = settings[SIMILAR]
            path.write_text(json.dumps(settings))
    except (OSError, ValueError) as problem:
        log.warning("Couldn't prepare the tuning settings: %s", problem)
        (Path.home() / SETTINGS).unlink(missing_ok=True)  # a broken file would stop flex_gemm from loading
    before = snapshot()
    log.info("Tuning ready: %s, %d compiled files", "saved earlier" if SAVED.exists() else "starting fresh", len(before[1]))


def save():
    """Stores what this run added. The swap at the end means a half-written file is never used."""
    global before
    now = snapshot()
    if now == before:
        return
    SAVED.parent.mkdir(parents=True, exist_ok=True)
    draft = SAVED.with_name(f"{SAVED.name}.{uuid.uuid4().hex}.tmp")  # several GPUs can save at once
    with tarfile.open(draft, "w") as tar:
        for name in (SETTINGS, COMPILED):
            if (Path.home() / name).exists():
                tar.add(Path.home() / name, name)
    os.replace(draft, SAVED)
    before = now
    log.info("Saved the tuning: %d compiled files, %.1f MB", len(now[1]), SAVED.stat().st_size / 1e6)
