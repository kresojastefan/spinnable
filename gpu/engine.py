"""Runs TRELLIS.2 and times each stage."""
import io
import json
import logging
import os
import time
from contextlib import contextmanager

os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

STARTED = time.perf_counter()

from prefetch import Prefetch  # noqa: E402

# The 512 paint network is only for low-detail models, which we don't make.
UNUSED = "tex_slat_flow_model_512"
saved_files = Prefetch(
    os.environ.get("HF_HOME", "/data/huggingface"),
    order=("ss_dec", "ss_flow", "shape_dec", "img2shape", "tex_dec", "imgshape2tex"),
    skip=("imgshape2tex_dit_1_3B_512",),
)

import torch  # noqa: E402  (must come before the compiled extensions)

import tuning  # noqa: E402

tuning.restore(torch.cuda.get_device_name())  # before anything that imports flex_gemm

import o_voxel  # noqa: E402
from huggingface_hub import hf_hub_download  # noqa: E402
from PIL import Image, UnidentifiedImageError  # noqa: E402
from safetensors.torch import load_file  # noqa: E402
from trellis2 import models  # noqa: E402
from trellis2.pipelines import Trellis2ImageTo3DPipeline, rembg  # noqa: E402

from glb_meta import add_extras  # noqa: E402
from server import BadPhoto  # noqa: E402

log = logging.getLogger("engine")

MODEL = "microsoft/TRELLIS.2-4B"
CUTOUT_MODEL = "ZhengPeng7/BiRefNet"  # open licence; the default, RMBG-2.0, is gated
SEED = 42
TRIANGLES = int(os.environ.get("TRIANGLES", 200_000))
TEXTURE = int(os.environ.get("TEXTURE_SIZE", 2048))
# Off keeps every stage on the GPU, which is faster and should fit in 48 GB.
LOW_VRAM = os.environ.get("LOW_VRAM", "0") == "1"

# Pipeline method -> the stage it counts towards
STAGES = {
    "get_cond": "look",
    "sample_sparse_structure": "rough",
    "sample_shape_slat": "shape",
    "sample_shape_slat_cascade": "shape",
    "sample_tex_slat": "paint",
    "decode_latent": "decode",
}


def load_network(path):
    """Replaces trellis2's loader, which fills each network with random numbers on
    the CPU before reading the real ones. On the GPU that takes no time."""
    owner, repo, name = path.split("/", 2)
    with open(hf_hub_download(f"{owner}/{repo}", f"{name}.json")) as file:
        config = json.load(file)
    weights = hf_hub_download(f"{owner}/{repo}", f"{name}.safetensors")
    saved_files.wait(weights)
    started = time.perf_counter()
    device = "cpu" if LOW_VRAM else "cuda"
    with torch.device(device):
        network = getattr(models, config["name"])(**config["args"])
    missing = network.load_state_dict(load_file(weights, device=device), strict=False).missing_keys
    missing = [key for key in missing if key != "rope_phases"]  # calculated, never saved
    if missing:
        log.warning("%s has no saved values for %s", name, missing[:5])
    log.info("Loaded %s in %.1fs", name, time.perf_counter() - started)
    return network


class Engine:
    def __init__(self):
        log.info("Libraries ready after %.1fs", time.perf_counter() - STARTED)
        models.from_pretrained = load_network
        Trellis2ImageTo3DPipeline.model_names_to_load = [
            name for name in Trellis2ImageTo3DPipeline.model_names_to_load if name != UNUSED
        ]
        original = rembg.BiRefNet
        rembg.BiRefNet = lambda model_name: original(CUTOUT_MODEL)
        self.pipeline = Trellis2ImageTo3DPipeline.from_pretrained(MODEL)
        self.pipeline.low_vram = LOW_VRAM
        self.pipeline.cuda()
        self.load_seconds = time.perf_counter() - STARTED
        self.seconds = {}
        for method, stage in STAGES.items():
            setattr(self.pipeline, method, self._timed(getattr(self.pipeline, method), stage))
        log.info("Loaded in %.1fs on %s", self.load_seconds, torch.cuda.get_device_name())

    @contextmanager
    def _clock(self, stage):
        # GPU work is queued, so wait for it to finish before reading the clock.
        torch.cuda.synchronize()
        started = time.perf_counter()
        yield
        torch.cuda.synchronize()
        self.seconds[stage] = self.seconds.get(stage, 0) + time.perf_counter() - started

    def _timed(self, method, stage):
        def wrapper(*args, **kwargs):
            with self._clock(stage):
                return method(*args, **kwargs)

        return wrapper

    def after_run(self):
        tuning.save()

    def make(self, photo: bytes) -> bytes:
        try:
            image = Image.open(io.BytesIO(photo), formats=("JPEG", "PNG"))  # the rarer formats have had more security bugs
            image.load()
        except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
            raise BadPhoto("That file isn't a photo we can read. Use a JPG or PNG.")
        size = image.size
        if image.mode != "RGBA":
            image = image.convert("RGB")

        self.seconds = {}
        torch.cuda.reset_peak_memory_stats()
        started_at, started = time.time(), time.perf_counter()
        try:
            with self._clock("cutout"):
                try:
                    cutout = self.pipeline.preprocess_image(image)
                except ValueError:  # the mask came back empty
                    raise BadPhoto("We couldn't find an object in that photo. Try a plainer background.")
            mesh = self.pipeline.run(cutout, seed=SEED, preprocess_image=False)[0]
            raw_triangles, voxels = len(mesh.faces), len(mesh.coords)
            with self._clock("finish"):
                mesh.simplify(16_777_216)  # the most the texture baker can handle
                result = o_voxel.postprocess.to_glb(
                    vertices=mesh.vertices,
                    faces=mesh.faces,
                    attr_volume=mesh.attrs,
                    coords=mesh.coords,
                    attr_layout=mesh.layout,
                    voxel_size=mesh.voxel_size,
                    aabb=[[-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]],
                    decimation_target=TRIANGLES,
                    texture_size=TEXTURE,
                    remesh=True,
                    remesh_band=1,
                    remesh_project=0,
                )
                glb = result.export(file_type="glb", extension_webp=True)
            total = time.perf_counter() - started
            stats = {
                "version": 1,
                "startedAt": int(started_at * 1000),
                "totalSeconds": round(total, 2),
                "steps": {stage: round(seconds, 2) for stage, seconds in self.seconds.items()},
                # Only the first run after waking had to wait for this.
                "loadSeconds": self.load_seconds and round(self.load_seconds, 1),
                "gpu": {
                    "name": torch.cuda.get_device_name(),
                    "memoryGb": round(torch.cuda.get_device_properties(0).total_memory / 1e9, 1),
                    "peakGb": round(torch.cuda.max_memory_allocated() / 1e9, 1),
                    "pricePerHour": float(os.environ.get("GPU_PRICE_PER_HOUR", 0)) or None,
                },
                "model": {
                    "id": MODEL,
                    "resolution": round(1 / float(mesh.voxel_size)),
                    "samplingSteps": self.pipeline.shape_slat_sampler_params["steps"],
                    "seed": SEED,
                },
                "mesh": {
                    "voxels": voxels,
                    "rawTriangles": raw_triangles,
                    "triangles": len(result.faces),
                    "vertices": len(result.vertices),
                    "textureSize": TEXTURE,
                },
                "photo": {"width": size[0], "height": size[1]},
            }
            self.load_seconds = None
        finally:
            torch.cuda.empty_cache()
        log.info("Done in %.1fs: %s", total, stats["steps"])
        return add_extras(glb, {"spinnable": stats})
