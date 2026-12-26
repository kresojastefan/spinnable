"""Stands in for engine.py so the server can be tested without a GPU."""
import os
import time
from pathlib import Path

from glb_meta import add_extras
from server import BadPhoto

SAMPLE = Path(__file__).resolve().parents[2] / "public" / "sample.glb"


class Engine:
    def __init__(self):
        if os.environ.get("FAKE_LOAD_ERROR"):
            raise RuntimeError("no access to the model")

    def make(self, photo):
        started = time.time()
        if len(photo) < 200:
            raise BadPhoto("We couldn't find an object in that photo. Try a plainer background.")
        time.sleep(3)
        return add_extras(SAMPLE.read_bytes(), {"spinnable": {
            "version": 1, "startedAt": int(started * 1000), "totalSeconds": 3.21,
            "steps": {"cutout": 0.3, "look": 0.1, "rough": 0.5, "shape": 1.2, "paint": 0.7, "decode": 0.2, "finish": 0.21},
            "loadSeconds": 101.4,
            "gpu": {"name": "TEST GPU", "memoryGb": 48.0, "peakGb": 21.5, "pricePerHour": 1.08},
            "model": {"id": "microsoft/TRELLIS.2-4B", "resolution": 1024, "samplingSteps": 12, "seed": 42},
            "mesh": {"voxels": 1234567, "rawTriangles": 3456789, "triangles": 199998, "vertices": 110123, "textureSize": 2048},
            "photo": {"width": 1200, "height": 900},
        }})
