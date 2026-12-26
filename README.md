# LocalInference

A modular, local LLM inference engine and OpenAI-compatible serving daemon built from the ground up in Python (PyTorch + FastAPI), designed to evolve from a clean single-request V1 baseline to continuous batching, paged KV caching, and speculative decoding.

## Repository Structure

```text
local-inference/
├── engine/      # Core inference engine, FastAPI daemon, day-1 telemetry, tests & thin control UI
└── landing/     # Recruiter-facing portfolio landing page & interactive architecture showcase
```

> Keeping `engine/` and `landing/` cleanly separated at the repo root avoids redundant folder-name prefixes while letting `landing/` deploy independently (e.g., Vercel or GitHub Pages) and keeping all systems engineering isolated inside `engine/`.

## Quickstart (`engine/`)

```bash
cd engine
./engine env   # creates .venv if missing and installs requirements.txt
./engine run   # runs .venv/bin/uvicorn server:app --host 0.0.0.0 --port 8000
```

*(Tip: add `export PATH="$PWD/engine:$PATH"` to run bare `engine env` and `engine run` from anywhere.)*

Click **Deploy** in `http://localhost:8000` (loads `Qwen/Qwen3-0.6B` in native `bfloat16` + 1-token warmup), then run the OpenAI SDK streaming verification script:

```bash
cd engine
.venv/bin/python scripts/test_stream.py
```

See [engine/README.md](engine/README.md) for architecture details, API endpoints, telemetry definitions, and test instructions.

## Roadmap

- **V1 (Current):** Pluggable `InferenceEngine` ABC, `asyncio.Queue` + explicit prefill/decode `step()` loop, one-click `/deploy` & `/unload` lifecycle, OpenAI-compatible SSE `/v1/chat/completions`, and day-1 TTFT/TPOT/throughput/VRAM telemetry.
- **V2:** Continuous batching scheduler + manual KV cache management.
- **V3:** Paged KV cache (block tables + physical allocator) + tiered VRAM-to-Host-RAM offloading.
- **V4:** Adaptive speculative decoding (`Qwen3-0.6B` as draft model) / CUDA Graphs.
