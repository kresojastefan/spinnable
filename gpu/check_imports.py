"""Finds missing libraries while the image is built, for free, instead of on a paid GPU."""
import importlib
import sys
import traceback

NEEDED = {
    "torch": [], "torchvision": [], "flash_attn": [], "flex_gemm": [], "cumesh": [], "nvdiffrast.torch": [],
    "o_voxel": [], "o_voxel.postprocess": [], "timm": [], "kornia": [], "scipy": [], "cv2": [], "trimesh": [],
    "prefetch": ["Prefetch"], "tuning": ["restore", "save"],
    "transformers": ["AutoModelForImageSegmentation", "DINOv3ViTModel"],
    "trellis2.pipelines": ["Trellis2ImageTo3DPipeline", "rembg"],
    "trellis2.models": ["SLatFlowModel", "SparseStructureFlowModel", "SparseStructureDecoder"],
}

def pretend_gpu():
    """flex_gemm asks for the GPU's name and a speed tester as it loads. Only this check fakes them."""
    import torch
    from triton.runtime import driver

    if torch.cuda.is_available():
        return
    torch.cuda.is_available = lambda: True
    torch.cuda.get_device_name = lambda *_: "NVIDIA L40S"
    driver.set_active(type("NoGpu", (), {"get_benchmarker": lambda self: None})())


pretend_gpu()
failed = []
for module, names in NEEDED.items():
    try:
        loaded = importlib.import_module(module)
        for name in names:
            getattr(loaded, name)
        print("ok     ", module)
    except Exception:
        failed.append(module)
        print("FAILED ", module)
        traceback.print_exc(limit=-3, file=sys.stdout)
sys.exit(f"Not working: {', '.join(failed)}" if failed else 0)
