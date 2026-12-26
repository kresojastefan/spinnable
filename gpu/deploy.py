#!/usr/bin/env python3
"""Manages the GPU deployment on Verda. Needs nothing installed.

  python3 gpu/deploy.py keys          enter your keys (hidden) and save them to .env.local
  python3 gpu/deploy.py check         test the keys, model access and GPU stock. Costs nothing
  python3 gpu/deploy.py up [IMAGE]    create the deployment, or update it. Remembers the last image
  python3 gpu/deploy.py idle SECONDS  0 shuts the GPU down after every run. 60 to 3600 keeps it
                                      on that long after its last photo starts, at the spot price
  python3 gpu/deploy.py status        show its state and your balance
  python3 gpu/deploy.py logs          show recent logs
  python3 gpu/deploy.py pause         stop it from running at all (resume undoes this)
  python3 gpu/deploy.py resume
"""
import getpass
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

API = "https://api.verda.com/v1"
GPU = "L40S"
SECRET = "spinnable-hf-token"
ENV = Path(__file__).resolve().parent.parent / ".env.local"
KEYS = {
    "VERDA_CLIENT_ID": "Verda client ID (console > Credentials > Cloud API credentials)",
    "VERDA_CLIENT_SECRET": "Verda client secret (shown once, same place)",
    "VERDA_INFERENCE_KEY": "Verda inference API key (console > Credentials > Inference API Keys)",
    "HF_TOKEN": "Hugging Face token with read access (huggingface.co/settings/tokens)",
}


def read_env():
    lines = ENV.read_text().splitlines() if ENV.exists() else []
    return dict(line.split("=", 1) for line in lines if "=" in line and not line.startswith("#"))


def write_env(values):
    lines = ENV.read_text().splitlines() if ENV.exists() else []
    for key, value in values.items():
        lines = [line for line in lines if not line.startswith(f"{key}=")] + [f"{key}={value}"]
    ENV.touch(mode=0o600)
    ENV.chmod(0o600)
    ENV.write_text("\n".join(lines) + "\n")


def call(method, path, body=None, token=None):
    headers = {"Content-Type": "application/json", "User-Agent": "spinnable-deploy"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = None if body is None else json.dumps(body).encode()
    request = urllib.request.Request(API + path, data, headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            text = response.read().decode()
    except urllib.error.HTTPError as error:
        raise ApiError(error.code, f"{method} {path}: {error.code} {error.read().decode()[:500]}") from None
    try:
        return json.loads(text) if text else None
    except ValueError:
        return text


class ApiError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def login(env):
    if not (env.get("VERDA_CLIENT_ID") and env.get("VERDA_CLIENT_SECRET")):
        sys.exit("No Verda keys yet. Run: python3 gpu/deploy.py keys")
    body = {"grant_type": "client_credentials", "client_id": env["VERDA_CLIENT_ID"], "client_secret": env["VERDA_CLIENT_SECRET"]}
    return call("POST", "/oauth2/token", body)["access_token"]


def keys():
    print("Paste each key and press Enter. Nothing shows as you type. Press Enter alone to keep what's saved.")
    entered = {key: getpass.getpass(f"{label}: ").strip() for key, label in KEYS.items()}
    write_env({key: value for key, value in entered.items() if value})
    print("Saved to .env.local, which stays on this computer.")


class Kind:
    """Verda has two kinds of deployment, and the idle time decides which one fits."""

    def __init__(self, idle):
        self.job = idle == 0  # one GPU start per photo, gone when it's done
        self.name = "spinnable-job" if self.job else "spinnable"
        self.base = "/job-deployments" if self.job else "/container-deployments"
        self.path = f"{self.base}/{self.name}"


def price(kind):
    # Batch jobs can't use spot GPUs. Charges can show up several minutes late,
    # so a balance read right after a run looks cheaper than it was.
    field = "serverless_price" if kind.job else "serverless_spot_price"
    types = call("GET", "/container-types")
    return min(float(t[field]) for t in types if t["model"] == GPU and t["gpu"]["number_of_gpus"] == 1)


def compute(token):
    """Verda's own name for a single GPU of the kind we want."""
    found = [r for r in call("GET", "/serverless-compute-resources", token=token) if GPU in r["name"] and r["size"] == 1]
    if not found:
        sys.exit(f"Verda doesn't list a single {GPU} for containers on this account.")
    return found[0]


def model_access(env):
    """DINOv3 needs approval from Meta. Reading one small file proves it was given."""
    url = "https://huggingface.co/facebook/dinov3-vitl16-pretrain-lvd1689m/resolve/main/config.json"
    request = urllib.request.Request(url, headers={"Authorization": f"Bearer {env.get('HF_TOKEN', '')}"})
    try:
        urllib.request.urlopen(request, timeout=30).close()
        return True
    except urllib.error.HTTPError:
        return False


def check(env, token):
    kind = Kind(idle_seconds(env))
    gpu = compute(token)
    access = model_access(env)
    balance = call("GET", "/balance", token=token)
    print(f"Verda login:      works, balance {balance['amount']} {balance['currency']}")
    print(f"{GPU}:             {'in stock' if gpu['is_available'] else 'none free right now'}, ${price(kind)}/hour{'' if kind.job else ' on spot'}")
    print(f"Inference key:    {'saved' if env.get('VERDA_INFERENCE_KEY') else 'missing'}")
    print(f"DINOv3 access:    {'works' if access else 'not yet. Request it on its Hugging Face page, or check the token'}")
    return access


def idle_seconds(env):
    value = env.get("GPU_IDLE_SECONDS") or "0"
    if not value.isdigit() or not (int(value) == 0 or 60 <= int(value) <= 3600):
        sys.exit("The idle time has to be 0, or between 60 and 3600 seconds.")
    return int(value)


def set_idle(env, value):
    before = Kind(idle_seconds(env))
    env["GPU_IDLE_SECONDS"] = value
    seconds = idle_seconds(env)
    kind = Kind(seconds)
    if 0 < seconds < 180:
        print("Careful: if a run takes longer than this, Verda can switch the GPU off halfway through.")
    write_env({"GPU_IDLE_SECONDS": seconds})
    if kind.job:
        print(f"The GPU will shut down after every run, at ${price(kind)} an hour.")
    else:
        print(f"The GPU will stay on for {seconds} seconds after its last photo starts, at ${price(kind)} an hour.")
    if not env.get("VERDA_ENDPOINT_URL"):
        return print("This will be used when the GPU is deployed.")
    token = login(env)
    if kind.job or before.job:  # a job's settings can only be changed all at once
        return up(env, token, env.get("GPU_IMAGE", ""))
    if not kind.job:
        call("PATCH", f"{kind.path}/scaling", scaling(seconds), token)
    print("The deployment is updated.")


def scaling(idle):
    if idle == 0:
        return {
            # Photos run side by side on their own GPUs. Each one needs its own
            # GPU start anyway, so this is faster without costing more.
            "max_replica_count": 3,
            "queue_message_ttl_seconds": 1800,
            # A safety net: a stuck job is stopped after 20 minutes. The first
            # run needs several of those to download the model.
            "deadline_seconds": 1200,
        }
    return {
        "min_replica_count": 0,
        "max_replica_count": 1,
        "scale_up_policy": {"delay_seconds": 0},
        # Counted from when the last photo leaves the queue, not from when it's
        # done. It has to outlast the longest run or the GPU goes away mid-run.
        "scale_down_policy": {"delay_seconds": idle},
        "queue_message_ttl_seconds": 1800,
        "concurrent_requests_per_replica": 1,
        "scaling_triggers": {"queue_load": {"threshold": 1}},
    }


def registry_login(image, token):
    """The saved login Verda needs to download a private image. None means it's public."""
    if not image.startswith("vccr.io/"):
        return None
    project = image.split("/")[1]
    names = [login["name"] for login in call("GET", "/container-registry-credentials", token=token)]
    match = [name for name in names if project in name] or names
    if len(match) != 1:
        sys.exit(f"Expected one registry login for this project in the Verda console, found {len(match)}.")
    return {"name": match[0]}


def settings(image, gpu, hourly, idle, registry=None):
    kind = Kind(idle)
    plain = lambda name, value: {"name": name, "value_or_reference_to_secret": value, "type": "plain"}
    return {
        "name": kind.name,
        # Jobs accept neither is_spot nor is_private
        **({} if kind.job else {"is_spot": True, "container_registry_settings": {"is_private": bool(registry), "credentials": registry}}),
        **({"container_registry_settings": {"credentials": registry}} if kind.job and registry else {}),
        "compute": {"name": gpu["name"], "size": 1},
        "containers": [{
            "image": image,
            "exposed_port": 8000,
            "healthcheck": {"enabled": True, "port": 8000, "path": "/health"},
            "env": [
                plain("GPU_PRICE_PER_HOUR", str(hourly)),
                plain("EXIT_AFTER_RUN", "1" if kind.job else "0"),
                {"name": "HF_TOKEN", "value_or_reference_to_secret": SECRET, "type": "secret"},
            ],
            "volume_mounts": [{"type": "scratch", "mount_path": "/data"}],
        }],
        "scaling": scaling(idle),
    }


def update_settings(body, existing, kind):
    """Updates name the container they change. Only jobs take scaling along with it."""
    container = {**body["containers"][0], "name": existing["containers"][0]["name"]}
    change = {key: value for key, value in body.items() if key != "name"}
    separate = None if kind.job else change.pop("scaling")
    return {**change, "containers": [container]}, separate


def up(env, token, image):
    if not re.fullmatch(r"[\w.\-/]+:[\w.\-]+", image) or image.endswith(":latest"):
        sys.exit("Give the full image name with a fixed tag, like vccr.io/PROJECT/spinnable-gpu:abc123")
    kind = Kind(idle_seconds(env))
    if not check(env, token):
        sys.exit("Stopped before spending anything: the model can't load without DINOv3 access.")
    try:
        call("DELETE", f"/secrets/{SECRET}?force=true", token=token)
    except ApiError as error:
        if error.code != 404:
            raise
    call("POST", "/secrets", {"name": SECRET, "value": env["HF_TOKEN"]}, token)
    body = settings(image, compute(token), price(kind), idle_seconds(env), registry_login(image, token))
    try:
        existing = call("GET", kind.path, token=token)
    except ApiError as error:
        if error.code != 404:
            raise
        existing = None
    if existing:
        change, separate = update_settings(body, existing, kind)
        deployment = call("PATCH", kind.path, change, token)
        if separate:
            call("PATCH", f"{kind.path}/scaling", separate, token)
        print("Updated the deployment.")
    else:
        deployment = call("POST", kind.base, body, token)
        print("Created the deployment.")
    write_env({"VERDA_ENDPOINT_URL": deployment["endpoint_base_url"], "GPU_IMAGE": image})
    print("Saved its address to .env.local. It costs nothing until the first photo arrives.")


def status(kind, token):
    balance = call("GET", "/balance", token=token)
    state = call("GET", f"{kind.path}/status", token=token)["status"]
    if not kind.job:
        replicas = call("GET", f"{kind.path}/replicas", token=token)["list"]
        state += f", GPUs on: {len(replicas)}"
    print(f"{time.strftime('%H:%M:%S')}  {state}, balance {balance['amount']} {balance['currency']}")


def main():
    command = sys.argv[1] if len(sys.argv) > 1 else ""
    if command == "keys":
        return keys()
    if command not in ("check", "up", "idle", "status", "logs", "pause", "resume"):
        sys.exit(__doc__)
    if command == "idle" and len(sys.argv) < 3:
        sys.exit("How long? For example: python3 gpu/deploy.py idle 240")
    env = {**read_env(), **{key: os.environ[key] for key in KEYS if os.environ.get(key)}}
    try:
        if command == "idle":
            return set_idle(env, sys.argv[2])
        token = login(env)
        kind = Kind(idle_seconds(env))
        if command == "check":
            check(env, token)
        elif command == "up":
            up(env, token, sys.argv[2] if len(sys.argv) > 2 else env.get("GPU_IMAGE", ""))
        elif command == "status":
            status(kind, token)
        elif command == "logs":
            print(json.dumps(call("GET", f"{kind.path}/logs", token=token), indent=1)[-8000:])
        else:
            call("POST", f"{kind.path}/{command}", token=token)
            print(f"{command.capitalize()}d.")
    except ApiError as error:
        sys.exit(str(error))


if __name__ == "__main__":
    main()
