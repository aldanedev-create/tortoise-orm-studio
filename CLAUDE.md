# CLAUDE.md

See [AGENTS.md](AGENTS.md) for the canonical project guide — repo layout, dev
server, CI gates, the frozen public API, CSP rules and safe defaults.

Claude-specific notes:

- Prefer reading `AGENTS.md` and the source over guessing; this repo pins a
  frozen 1.0.0 API and a failing `tests/test_api_freeze.py` means a breaking
  change, not a docs tweak.
- The docs site `docs/` is static and separate from the app. Never add docs
  files to the Python wheel or to `core/manifest.py`.
- When changing docs, regenerate with `python scripts/build_llms.py` and run
  `pytest -q tests/test_docs.py`.
