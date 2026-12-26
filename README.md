# Spinnable

Turn a photo of any object into a 3D model you can spin, using open models on a GPU you only pay for while it works.

[![Dragging in a picture of a steam train, waiting for the GPU, then turning the finished 3D model](docs/demo.gif)](docs/demo.mp4)

*A real run, with the wait sped up. It took 1 min 42 s and cost about 4 cents, before the GPU got cheaper. Click for the [sharper video](docs/demo.mp4).*

You drop in photos, each one gets its own GPU run, and a few minutes later there is a textured 3D file (GLB) to look at or download. The dashboard sorts what you make into projects you can drag models between, and pointing at a tile spins its model.

![The dashboard: projects on the left, models on coloured backdrops on the right](docs/dashboard.jpg)

Open a model to spin it, download it, and see how long it took and what it cost, down to each step on the GPU.

![A model page: the steam train in front of its own name, with its time and cost on the right](docs/model.jpg)

Every model shown here was made with Spinnable. The [source pictures](examples) are samples from Microsoft's [TRELLIS](https://github.com/microsoft/TRELLIS) (MIT), and the donut is a public domain photo by [Evan-Amos](https://commons.wikimedia.org/wiki/User:Evan-Amos).

## What a run costs

Measured on an NVIDIA L40S from [Verda](https://verda.com) in December 2026, at its current price of $1.49 per hour:

| | |
|---|---|
| Photo to finished model | 2 to 4 minutes, longer when more than three are in line |
| Of that, waiting for a GPU to start | 20 seconds to a few minutes |
| Loading the model | 20 to 30 seconds |
| Making the 3D file | about 1 minute |
| Cost per model | about 3 to 5 cents |
| Cost while idle | GPU time: nothing, it shuts down after every run |

The very first run takes longer because it downloads about 14 GB of model files.

## Where it runs

| | |
|---|---|
| [Verda](https://verda.com) | **Works today** |
| [Modal](https://modal.com) | Coming soon |
| Your own NVIDIA GPU | Coming soon. It will need Linux and a card with at least 24 GB of memory |

Can't wait? [Here is what to change](#how-it-works) to connect another GPU host yourself.

## Set it up

At the end you'll have a 3D model of your own photo. You need Node.js 22 or newer, Python 3, a [GitHub](https://github.com) account, a [Verda](https://verda.com) account with some credit, and a [Hugging Face](https://huggingface.co) account.

### 1. Ask for access to DINOv3

TRELLIS.2 uses Meta's DINOv3 to look at your photo. Request it on [its model page](https://huggingface.co/facebook/dinov3-vitl16-pretrain-lvd1689m) while signed in to Hugging Face. Meta approves requests by hand, so do this first.

### 2. Fork and download this repository

Fork it on GitHub, then:

```bash
git clone https://github.com/YOUR-NAME/spinnable.git
cd spinnable
npm install
```

### 3. Build the GPU image

GitHub builds it for you, so you don't need Docker.

1. In the Verda console, create a private container registry and a login for it.
2. In your fork, open **Settings > Secrets and variables > Actions** and save that login as `VERDA_REGISTRY_USERNAME` and `VERDA_REGISTRY_SECRET`.
3. Open the **Actions** tab and turn workflows on. Forks start with them off.
4. Run the **GPU image** workflow. The first build can take half an hour.
5. Copy the full image name from the step called "Choose where the image goes". It looks like `vccr.io/PROJECT/spinnable-gpu:abc123`.

### 4. Enter your keys

```bash
python3 gpu/deploy.py keys
```

It asks for four keys. They stay hidden while you type and are saved in `.env.local` on your computer.

| Key | Where to get it |
|---|---|
| Verda client ID and secret | Verda console, **Credentials > Cloud API credentials** |
| Verda inference key | Verda console, **Credentials > Inference API Keys** |
| Hugging Face token | [Your token settings](https://huggingface.co/settings/tokens), with read access |

### 5. Connect the GPU

```bash
python3 gpu/deploy.py check      # tests your keys and DINOv3 access, costs nothing
python3 gpu/deploy.py up IMAGE   # sets up the GPU service, with the image name from step 3
```

Nothing is charged for GPU time until your first photo.

### 6. Make your first model

```bash
npm run dev
```

Open http://localhost:3217, drop in a photo and press **Make 3D model**. The [example pictures](examples) are good ones to start with. If the site was already running, restart it first so it picks up the GPU.

`python3 gpu/deploy.py status` shows your balance, and `pause` stops new runs.

### If something goes wrong

| What you see | What to do |
|---|---|
| `DINOv3 access: not yet` | Wait for Meta to approve your request, and check that the token belongs to the account that asked |
| `L40S: none free right now` | Your photos wait in line until a GPU is free. Try again later if it takes too long |
| `Expected one registry login` | Create a login for your registry in the Verda console, or remove the extra ones |
| The result is always a wind-up robot | No GPU is connected, so you're seeing the stand-in. Do step 5, then restart the site |
| A model fails | `python3 gpu/deploy.py logs` shows what the GPU reported |

## Before you put it online

**There is no login.** The website only listens on your own computer and refuses requests from other websites, because anyone who can use it can spend your GPU credit. If you host it, add a login first, then set `SITE_HOST` in `.env.local` to its domain. Models are saved as files on disk, so serverless hosts such as Vercel also need a different `lib/store.ts`.

There is no cap on how many models you can start, so keep an eye on your Verda balance.

## How it works

```mermaid
flowchart LR
  A[Dashboard] -->|photo| B[Next.js server]
  B -->|adds a job| C[Verda queue]
  C -->|starts a GPU| D[GPU service]
  D -->|GLB with timings inside| C
  C --> B
  B --> E[(Files on disk)]
```

On the GPU, each photo goes through these steps:

1. **Cut out:** BiRefNet removes the background.
2. **Look:** DINOv3 turns the photo into numbers that describe it.
3. **Shape and paint:** TRELLIS.2 works out a rough shape, refines it, then adds colour and material.
4. **Finish:** the mesh is simplified and its texture is baked into a GLB.

| Where | What |
|---|---|
| `app/`, `components/` | Pages, API and dashboard |
| `proxy.ts` | Keeps other websites out |
| `lib/store.ts` | Where models are saved |
| `lib/verda.ts` | The only website code that talks to Verda |
| `gpu/server.py`, `gpu/engine.py` | The GPU service: a photo goes in, a GLB comes out |
| `gpu/deploy.py` | Sets up and controls the Verda deployment |

**Using another GPU host:** the image is an ordinary HTTP server with `GET /health` and `POST /generate`. Replace `lib/verda.ts` with calls to your host, and `gpu/deploy.py` with its own tools.

## What works well

Use one object per photo, on a plain background, with all of it in frame. Characters with a 3D look come out solid. Flat drawings and posters can come out as flat cards.

## Development

```bash
npm run build && npm run typecheck && npm test
```

`npm test` runs the real website against a stand-in GPU, so it needs no keys and costs nothing.

## Contributing

Help is welcome, especially with Modal and your own NVIDIA GPU. Start with the [contributing guide](CONTRIBUTING.md). Found a security problem? [Report it privately](SECURITY.md).

## Licenses

The code in this repository is under the [MIT license](LICENSE). The [example pictures](examples) are MIT and public domain. The models and libraries it downloads have their own terms:

- [TRELLIS.2](https://github.com/microsoft/TRELLIS.2) and [BiRefNet](https://huggingface.co/ZhengPeng7/BiRefNet): MIT.
- [DINOv3](https://huggingface.co/facebook/dinov3-vitl16-pretrain-lvd1689m): Meta's own license.
- [nvdiffrast](https://github.com/NVlabs/nvdiffrast/blob/main/LICENSE.txt), part of the GPU image: **research and evaluation only, not commercial use.**
