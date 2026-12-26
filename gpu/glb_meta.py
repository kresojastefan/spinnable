"""Stores run details inside a GLB file, in the spot the format reserves for extras.

That way one binary response carries both the model and its stats.
"""
import json
import struct

JSON_CHUNK = 0x4E4F534A


def add_extras(glb: bytes, extras: dict) -> bytes:
    magic, version, _ = struct.unpack_from("<4sII", glb)
    length, kind = struct.unpack_from("<II", glb, 12)
    if magic != b"glTF" or kind != JSON_CHUNK:
        raise ValueError("Not a GLB file")
    scene = json.loads(glb[20 : 20 + length])
    scene["asset"].setdefault("extras", {}).update(extras)
    text = json.dumps(scene, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)  # chunks are aligned to 4 bytes
    rest = glb[20 + length :]
    header = struct.pack("<4sII", magic, version, 20 + len(text) + len(rest))
    return header + struct.pack("<II", len(text), JSON_CHUNK) + text + rest
