# LocalInference — Landing Page

Bright, interactive React + TypeScript + Vite showcase for **LocalInference**, an open-source local LLM inference engine built by **Rayhaan Farooq**.

## Interactive Features

- **Illustrated Hero & Live Typed Shell:** Highlights free, easy-to-setup local LLMs for projects with 1-click deploy, zero API bills, and full local privacy.
- **Interactive Engine Console (`Simulated` + `Live localhost:8000`):** Click **Deploy model**, watch `UNLOADED → LOADING (bfloat16 + 1-token warmup) → READY`, stream responses token-by-token (in Rendered or Raw OpenAI SSE view) while TTFT, TPOT, throughput, VRAM, and the 4-stage request path animate live — or switch to **Live** mode to control a running local daemon.
- **Interactive GPU VRAM & KV-Cache Planner:** Real memory math using `Qwen/Qwen3-0.6B`'s attention geometry (`28 layers × 8 KV heads × 128 head_dim × 2 B = 112 KiB/token`) across consumer GPUs, context windows, and concurrent sequences.
- **Drop-In OpenAI Code Tabs & Architecture Explorer:** Syntax-highlighted Python, TypeScript, cURL SSE, and Lifecycle REST snippets plus an interactive 5-node request-path inspector (`Client → FastAPI → asyncio.Queue → PyTorchEngine.step() → GPU Worker`).

## Development & Build

```bash
cd landing
npm install
npm run dev      # http://localhost:3000
npm run build    # Type-checks and outputs production bundle to landing/dist
```

## Deployment (Vercel / Netlify / Cloudflare Pages)

Import `rayhaanfarooq/local-inference`, set **Root Directory** to `landing` (Vite is auto-detected: build command `npm run build`, output directory `dist`).
