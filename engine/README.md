# LocalInference (V1 MVP)

A modular local LLM inference daemon written in Python (FastAPI + PyTorch) with a strict boundary between the HTTP serving layer and the inference execution engine, an OpenAI-compatible SSE streaming API, one-click model lifecycle management, and day-1 performance telemetry.

## Architecture

```text
OpenAI SDK / HTTP Clients / Dashboard
                 │
                 ▼
       server.py (FastAPI)
  /deploy  /unload  /status  /metrics  /v1/chat/completions
                 │   submit() -> GenerationStream
                 ▼
      asyncio.Queue[EngineRequest]
                 │
                 ▼
   InferenceEngine.step()  (engine.py)
  ├─ V1: Single-request prefill + autoregressive KV-cache decode loop
  └─ Dedicated single-thread GPU worker (CUDA / MPS / CPU, native bfloat16)
                 │
                 ▼
       MetricsCollector (metrics.py)
  TTFT · TPOT · Decode tok/s · Live VRAM probe
```

### Key Engineering Decisions

- **Pluggable `InferenceEngine` ABC**: `server.py` never imports `torch` or invokes `model.generate()`. Requests enter an `asyncio.Queue` and are advanced token-by-token by `InferenceEngine.step()`, isolating HTTP I/O from scheduling and model execution.
- **Explicit Prefill + Decode Loop**: Rather than hiding execution inside `model.generate()`, V1 executes an explicit prefill forward pass followed by single-token KV-cached decode steps (`past_key_values`) inside `torch.inference_mode()`. This provides exact device-synchronized TTFT/TPOT measurements, clean mid-stream cancellation, and a direct upgrade path to continuous batching.
- **Single-Thread Accelerator Affinity**: Model loading, warmup, prefill, decode, and teardown all execute on a dedicated single-thread `ThreadPoolExecutor`, keeping CUDA/MPS contexts thread-affine and FIFO-safe while leaving the `asyncio` event loop non-blocking for `/status`, `/metrics`, and SSE flushes.
- **Qwen3 Direct Mode**: Uses `Qwen/Qwen3-0.6B` in native `bfloat16` with `enable_thinking=False` in `apply_chat_template`.

## Repository Layout

| File | Responsibility |
| --- | --- |
| `engine` | Thin CLI wrapper (`./engine env`, `./engine run`, `./engine test`) |
| `engine.py` | `InferenceEngine` interface, `PyTorchEngine` queue + `step()` loop, sampling, UTF-8 safe incremental detokenizer |
| `server.py` | FastAPI daemon: lifecycle endpoints, `/metrics`, `/v1/chat/completions` (SSE + non-streaming), `/v1/models` |
| `schemas.py` | Pydantic models for lifecycle control, telemetry snapshots, and OpenAI-compatible requests/chunks |
| `metrics.py` | Thread-safe TTFT, TPOT, decode throughput, percentile summaries, and live CUDA/MPS VRAM probes |
| `static/index.html` | Minimal single-file control and live telemetry dashboard |
| `scripts/test_stream.py` | End-to-end streaming test client using the official `openai` Python SDK |
| `tests/test_engine_and_server.py` | Fast offline unit and integration tests for lifecycle, KV-cache `step()` loop, metrics, and SSE |

## Quickstart

```bash
# 1. Create .venv (if missing) and install dependencies
./engine env

# 2. Launch the inference daemon at http://localhost:8000
./engine run
```

*(Tip: add `engine/` to your `PATH` or symlink `engine/engine` into `~/.local/bin/engine` to run bare `engine env` and `engine run` from anywhere.)*

Open `http://localhost:8000` in your browser and click **Deploy** (loads `Qwen/Qwen3-0.6B` in `bfloat16`, runs a 1-token warmup pass, and marks the engine `READY`).

Then run the OpenAI SDK streaming test script:

```bash
.venv/bin/python scripts/test_stream.py
# Or auto-deploy from the CLI if currently UNLOADED:
.venv/bin/python scripts/test_stream.py --deploy
```

Or point any OpenAI-compatible client directly at the daemon:

```python
from openai import OpenAI

client = OpenAI(base_url="http://localhost:8000/v1", api_key="local")
stream = client.chat.completions.create(
    model="Qwen/Qwen3-0.6B",
    messages=[{"role": "user", "content": "Hello!"}],
    stream=True,
)
for chunk in stream:
    print(chunk.choices[0].delta.content or "", end="", flush=True)
```

## Endpoints

- `GET /` — Thin telemetry & lifecycle dashboard
- `POST /deploy` — Load `Qwen/Qwen3-0.6B` (or custom `{"model_id": "..."}`), run 1-token warmup, set state to `READY`
- `POST /unload` — Cancel in-flight generation, delete model weights, run `gc.collect()`, and clear GPU cache (`torch.cuda.empty_cache()` / `torch.mps.empty_cache()`)
- `GET /status` — Engine state (`UNLOADED`, `LOADING`, `READY`), active model, device & dtype metadata, queue depth
- `GET /metrics` — Live VRAM usage plus last/avg/p50/p95 TTFT, TPOT, throughput (tok/s), and recent request records
- `POST /v1/chat/completions` — OpenAI-compatible chat completions (`stream=true` SSE and `stream=false`)
- `GET /v1/models` — Active served model listing

## Running Tests

```bash
./engine test -v
```

## Roadmap

- **V2**: Continuous batching scheduler + manual KV cache management inside `InferenceEngine.step()`
- **V3**: Paged KV cache (block tables + physical KV block allocator) + tiered VRAM-to-Host-RAM offloading
- **V4**: Adaptive speculative decoding (using `Qwen3-0.6B` as draft model) / CUDA Graphs for decode steps
