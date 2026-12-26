# LocalInference — Landing Page

Readable React + TypeScript + Vite showcase for **LocalInference**, an open-source local LLM inference engine built by **Rayhaan Farooq**. The current hardware emphasis is Apple M-series chips. NVIDIA and other GPU support is rolling out.

## Interactive Features

- **Illustrated Hero & Live Typed Shell:** Apple M unified memory, one-click deploy, zero API bills, and local privacy.
- **Interactive Engine Console (`Simulated` + `Live localhost:8000`):** Click **Deploy model**, watch `UNLOADED → LOADING → READY`, stream responses token-by-token, and follow TTFT, TPOT, throughput, unified memory, and the 4-stage request path.
- **Unified Memory Planner:** Real memory math using `Qwen/Qwen3-0.6B`'s attention geometry (`28 layers × 8 KV heads × 128 head_dim × 2 B = 112 KiB/token`) across Apple M unified-memory sizes, context windows, and concurrent sequences.
- **Drop-In OpenAI Code Tabs & Architecture Explorer:** Syntax-highlighted Python, TypeScript, cURL SSE, and Lifecycle REST snippets plus an interactive 5-node request-path inspector.

## Development & Build

```bash
cd landing
npm install
npm run dev      # http://localhost:3000
npm run build    # Type-checks and outputs production bundle to landing/dist
```

## Deployment (Vercel / Netlify / Cloudflare Pages)

Import `rayhaanfarooq/local-inference`, set **Root Directory** to `landing` (Vite is auto-detected: build command `npm run build`, output directory `dist`).
