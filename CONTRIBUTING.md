# Contributing

Thanks for helping. Bug reports, ideas and pull requests are all welcome.

## Good places to start

- Running it on [Modal](https://modal.com)
- Running it on your own NVIDIA GPU, with at least 24 GB of memory
- Anything in the [open issues](https://github.com/kresojastefan/spinnable/issues)

For something big, open an issue first, so we can agree on the approach before you put time into it.

## Work on the website

You need Node.js 22 or newer and Python 3. You don't need a GPU or any keys.

```bash
npm install
npm run dev
```

Without a GPU connected, every photo turns into the same wind-up robot. That's enough to work on everything except the models themselves.

Before you open a pull request:

```bash
npm run build && npm run typecheck && npm test
```

GitHub runs the same checks on your pull request.

## Work on the GPU part

Those checks don't build the GPU image. If you change anything in `gpu/`, build the image in your own fork and make at least one real model with it, then say so in the pull request. Library versions there have to match each other closely, so update one only when there's a reason to.

## Pull requests

- Keep each one to a single change.
- Say what changes for the person using it. Add a picture if it's something you can see.
- Never include keys, your `.env.local` or photos of people who haven't agreed to it.

By contributing, you agree that your work is shared under the [MIT license](LICENSE). Please also follow the [code of conduct](CODE_OF_CONDUCT.md).
