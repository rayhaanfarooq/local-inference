# LocalInference — Landing Page

Open-source showcase and interactive telemetry simulator for **LocalInference**, created by **Rayhaan Farooq**.

## Highlights

- **Clear Value Proposition:** Showcases free, easy-to-setup local LLM models for projects with **1-click deploy** and instant VRAM reclaim.
- **Interactive 1-Click Engine Simulator:** Visitors can click **1-Click Deploy**, watch `UNLOADED → LOADING (bfloat16 + 1-token warmup) → READY`, stream tokens through the animated 4-stage execution pipeline (`FastAPI` → `asyncio.Queue` → `PyTorchEngine.step()` → `GPU Worker`), inspect live TTFT / TPOT / tok/s / VRAM readouts, toggle between rendered output and raw OpenAI SSE frames, and click **Unload** to reclaim VRAM.
- **Live `localhost:8000` Bridge:** Flip the console toggle to **Live localhost:8000** when running `engine/server.py` locally to drive real GPU deployments directly from the landing page.
- **Zero-Build Static Architecture:** Pure semantic HTML, custom Obsidian Telemetry CSS, and vanilla JS — zero build latency, deploys instantly anywhere.

## Preview Locally

```bash
python3 -m http.server 3000 --directory landing
```

Then visit `http://localhost:3000`.

## Deploy (Vercel / Cloudflare Pages / GitHub Pages)

- **Vercel:** Import `rayhaanfarooq/local-inference`, set **Root Directory** to `landing` (Framework Preset: `Other`), and click **Deploy**.
- **GitHub Pages / Netlify:** Point the publish directory at `landing/`.
