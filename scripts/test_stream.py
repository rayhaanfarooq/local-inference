#!/usr/bin/env python3
"""OpenAI SDK streaming verification script for LocalInference.

Usage:
  1. Start the server:  uvicorn server:app --host 0.0.0.0 --port 8000
  2. Click Deploy in http://localhost:8000 (or pass --deploy)
  3. Run:               .venv/bin/python scripts/test_stream.py
"""

from __future__ import annotations

import argparse
import sys
import time

import httpx
from openai import OpenAI


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Test streaming /v1/chat/completions against a local LocalInference daemon."
    )
    parser.add_argument(
        "--base-url",
        default="http://localhost:8000",
        help="Server origin (default: http://localhost:8000)",
    )
    parser.add_argument(
        "--model",
        default="Qwen/Qwen3-0.6B",
        help="Model identifier (default: Qwen/Qwen3-0.6B)",
    )
    parser.add_argument(
        "--prompt",
        default="Explain why KV caching accelerates autoregressive LLM decoding in 3 short sentences.",
        help="User prompt to stream",
    )
    parser.add_argument(
        "--max-tokens",
        type=int,
        default=160,
        help="Maximum tokens to generate",
    )
    parser.add_argument(
        "--temperature",
        type=float,
        default=0.7,
        help="Sampling temperature (0.0 for greedy)",
    )
    parser.add_argument(
        "--deploy",
        action="store_true",
        help="Automatically call POST /deploy if engine is currently UNLOADED",
    )
    return parser.parse_args()


def ensure_ready(base_url: str, model: str, auto_deploy: bool) -> None:
    status = httpx.get(f"{base_url}/status", timeout=10.0)
    status.raise_for_status()
    payload = status.json()
    state = payload["state"]

    print(
        f"[status] state={state} device={payload['device']['device_type']} "
        f"({payload['device']['dtype']})"
    )

    if state == "READY":
        return

    if not auto_deploy:
        print(
            "Engine is not READY. Click Deploy in the dashboard or re-run with --deploy.",
            file=sys.stderr,
        )
        sys.exit(1)

    print(f"[deploy] Deploying {model} (loading weights + 1-token warmup)...")
    res = httpx.post(
        f"{base_url}/deploy",
        json={"model_id": model},
        timeout=600.0,
    )
    res.raise_for_status()
    dep = res.json()
    print(
        f"[deploy] {dep['state']} — load={dep.get('load_time_ms')}ms "
        f"warmup={dep.get('warmup_time_ms')}ms"
    )


def main() -> None:
    args = parse_args()
    base_url = args.base_url.rstrip("/")
    ensure_ready(base_url, args.model, args.deploy)

    client = OpenAI(base_url=f"{base_url}/v1", api_key="local-dev")

    print(f"\n[prompt] {args.prompt}\n")
    print("[stream] ", end="", flush=True)

    t0 = time.perf_counter()
    first_token_at: float | None = None
    usage = None

    stream = client.chat.completions.create(
        model=args.model,
        messages=[{"role": "user", "content": args.prompt}],
        max_tokens=args.max_tokens,
        temperature=args.temperature,
        stream=True,
        stream_options={"include_usage": True},
    )

    for chunk in stream:
        if chunk.usage is not None:
            usage = chunk.usage
        if not chunk.choices:
            continue
        delta = chunk.choices[0].delta
        if delta and delta.content:
            if first_token_at is None:
                first_token_at = time.perf_counter()
            print(delta.content, end="", flush=True)

    total_ms = (time.perf_counter() - t0) * 1000.0
    client_ttft_ms = (
        (first_token_at - t0) * 1000.0 if first_token_at is not None else float("nan")
    )

    print("\n")
    print(f"[client] TTFT={client_ttft_ms:.1f}ms | Total={total_ms:.1f}ms")
    if usage is not None:
        print(
            f"[usage]  prompt_tokens={usage.prompt_tokens} "
            f"completion_tokens={usage.completion_tokens} "
            f"total_tokens={usage.total_tokens}"
        )

    metrics = httpx.get(f"{base_url}/metrics", timeout=10.0).json()
    print(
        f"[server] TTFT={metrics['ttft_ms']['last_ms']}ms | "
        f"TPOT={metrics['tpot_ms']['last_ms']}ms/tok | "
        f"Throughput={metrics['throughput']['last_tokens_per_sec']} tok/s | "
        f"VRAM={metrics['vram']['allocated_mb']} MiB alloc / "
        f"{metrics['vram']['reserved_mb']} MiB res"
    )


if __name__ == "__main__":
    main()
