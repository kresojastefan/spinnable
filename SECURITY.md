# Security

## Report a problem

Please don't open a public issue. Report it privately through [this form](https://github.com/kresojastefan/spinnable/security/advisories/new) and say what you did, what happened and which version you used.

This is a spare-time project, so there's no promised response time. Fixes go into the latest version only.

## What to know when you use it

- **There is no login.** The website only listens on your own computer and refuses requests from other websites. Don't put it online without adding a login first.
- **Your keys stay in `.env.local`** on your computer, which git ignores. If one ever gets out, replace it in the Verda or Hugging Face console.
- **Some alerts are known.** The GPU image uses version 4 of the `transformers` library, because TRELLIS.2 was set up with it. It has open security alerts that need version 5.
