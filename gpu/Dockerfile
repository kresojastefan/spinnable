# Stage 1 compiles the CUDA parts. Stage 2 ships only the results.
FROM nvidia/cuda:12.4.1-devel-ubuntu22.04 AS build
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential ca-certificates curl git ninja-build python3.11-dev python3.11-venv
# The same Python version as stage 2, or the compiled parts won't load there
RUN python3.11 -m venv /venv
ENV PATH=/venv/bin:$PATH
# Older versions reject packages whose file name uses _ where the request uses -
RUN python3 -m pip install --no-cache-dir pip==24.3.1
# The setuptools that comes along is too old to read the names of these packages
RUN pip install --no-cache-dir --upgrade "setuptools>=77,<81" wheel ninja "numpy==1.26.4" \
 && pip install --no-cache-dir torch==2.6.0 torchvision==0.21.0 --index-url https://download.pytorch.org/whl/cu124

# 8.9 = L40S and other RTX 40 series, 9.0 = H100 and H200
ENV CUDA_HOME=/usr/local/cuda TORCH_CUDA_ARCH_LIST="8.9;9.0" BUILD_TARGET=cuda MAX_JOBS=2
WORKDIR /src
RUN printf '%s\n' '#!/bin/sh -e' \
      'git init -q "$1" && cd "$1" && git remote add origin "$2"' \
      'git fetch -q --depth 1 origin "$3" && git checkout -q FETCH_HEAD' \
      'git submodule update --init --recursive --depth 1' > /usr/local/bin/fetch && chmod +x /usr/local/bin/fetch

RUN fetch nvdiffrast https://github.com/NVlabs/nvdiffrast.git 253ac4fcea7de5f396371124af597e6cc957bfae \
 && pip wheel --no-build-isolation --no-deps -w /wheels ./nvdiffrast
RUN fetch CuMesh https://github.com/JeffreyXiang/CuMesh.git 12289e1062f0603f2f0d0771b02e1395d247f26f \
 && pip wheel --no-build-isolation --no-deps -w /wheels ./CuMesh
# Its setup also writes tuned GPU settings to /root/.flex_gemm, which stage 2 copies.
RUN fetch FlexGEMM https://github.com/JeffreyXiang/FlexGEMM.git 6dd94a859c26ee8246888502eada3dd8ad85532e \
 && pip wheel --no-build-isolation --no-deps -w /wheels ./FlexGEMM
RUN GIT_LFS_SKIP_SMUDGE=1 fetch TRELLIS.2 https://github.com/microsoft/TRELLIS.2.git 75fbf0183001ed9876c8dbb35de6b68552ee08bd \
 && pip wheel --no-build-isolation --no-deps -w /wheels ./TRELLIS.2/o-voxel
# The prebuilt flash-attn file has to match how torch was compiled.
RUN ABI=$(python3 -c 'import torch; print(str(torch.compiled_with_cxx11_abi()).upper())') \
 && curl -fsSL --output-dir /wheels -O "https://github.com/Dao-AILab/flash-attention/releases/download/v2.7.3/flash_attn-2.7.3+cu12torch2.6cxx11abi${ABI}-cp311-cp311-linux_x86_64.whl"

# Only the results, so they can be cached on their own
FROM scratch AS parts
COPY --from=build /wheels /wheels
COPY --from=build /root/.flex_gemm /flex_gemm
COPY --from=build /src/TRELLIS.2/trellis2 /trellis2
COPY --from=build /src/TRELLIS.2/LICENSE /trellis2/LICENSE

FROM python:3.11-slim-bookworm
# gcc: one library compiles a small launcher the first time it runs
RUN apt-get update && apt-get install -y --no-install-recommends gcc libc6-dev libgomp1 && rm -rf /var/lib/apt/lists/*
RUN python3 -m pip install --no-cache-dir pip==24.3.1
RUN pip install --no-cache-dir torch==2.6.0 torchvision==0.21.0 --index-url https://download.pytorch.org/whl/cu124
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY --from=parts /wheels /wheels
RUN pip install --no-cache-dir --no-deps /wheels/*.whl && rm -rf /wheels
COPY --from=parts /flex_gemm /root/.flex_gemm
COPY --from=parts /trellis2 ./trellis2
COPY server.py engine.py prefetch.py tuning.py glb_meta.py check_imports.py ./
# Model files are cached on the disk that survives scaling to zero
# TRITON_PRINT_AUTOTUNING logs each time a setting had to be tuned
ENV HF_HOME=/data/huggingface PYTHONUNBUFFERED=1 TRITON_PRINT_AUTOTUNING=1
# Catches missing libraries here, for free, instead of on a paid GPU
RUN FLEX_GEMM_USE_AUTOTUNE_CACHE=0 python check_imports.py
EXPOSE 8000
CMD ["python", "server.py"]
