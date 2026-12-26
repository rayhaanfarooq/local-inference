"""Unit and integration tests for LocalInference V1 engine, metrics, and HTTP API."""

from __future__ import annotations

import asyncio
import json
from types import SimpleNamespace
from typing import Any
import time

import httpx
import pytest
import torch

from engine import (
    EngineNotReadyError,
    EngineStateError,
    IncrementalDetokenizer,
    PyTorchEngine,
    SamplingParams,
    sample_next_token,
)
from metrics import MetricsCollector, RequestTimer
from schemas import EngineState
from server import create_app


# ---------------------------------------------------------------------------
# Deterministic Fake Causal LM & Tokenizer for Fast Offline Tests
# ---------------------------------------------------------------------------


class FakeTokenizer:
    """Minimal BPE-like tokenizer recording chat_template kwargs (incl. enable_thinking)."""

    bos_token_id = 1
    eos_token_id = 2
    chat_template = "fake-qwen3-template"

    def __init__(self, id_to_piece: dict[int, str]) -> None:
        self._id_to_piece = id_to_piece
        self.template_calls: list[dict[str, Any]] = []

    def apply_chat_template(
        self,
        messages: list[dict[str, str]],
        tokenize: bool = False,
        add_generation_prompt: bool = True,
        enable_thinking: bool = True,
    ) -> str:
        self.template_calls.append(
            {
                "messages": messages,
                "tokenize": tokenize,
                "add_generation_prompt": add_generation_prompt,
                "enable_thinking": enable_thinking,
            }
        )
        return " | ".join(f"{m['role']}:{m['content']}" for m in messages)

    def __call__(self, text: str, return_tensors: str = "pt") -> dict[str, torch.Tensor]:
        # Deterministic prompt length >= 2 so prefill differs from 1-token decode.
        num_tokens = max(2, len(text.split()))
        return {"input_ids": torch.full((1, num_tokens), 3, dtype=torch.long)}

    def decode(self, token_ids: list[int], skip_special_tokens: bool = True) -> str:
        pieces: list[str] = []
        for tid in token_ids:
            if skip_special_tokens and tid in (self.bos_token_id, self.eos_token_id):
                continue
            pieces.append(self._id_to_piece.get(tid, ""))
        return "".join(pieces)


class FakeCausalLM:
    """Deterministic stub CausalLM that emits a scripted token sequence and checks KV cache."""

    def __init__(self, scripted_tokens: list[int], vocab_size: int = 32, step_delay_s: float = 0.0) -> None:
        self._scripted_tokens = scripted_tokens
        self._vocab_size = vocab_size
        self._step_delay_s = step_delay_s
        self.config = SimpleNamespace(eos_token_id=2)
        self.generation_config = SimpleNamespace(eos_token_id=2)
        self.warmup_calls = 0
        self.prefill_calls = 0
        self.decode_calls = 0
        self.saw_kv_cache_on_decode = False

    def __call__(
        self,
        input_ids: torch.Tensor,
        past_key_values: Any = None,
        use_cache: bool = True,
    ) -> SimpleNamespace:
        if self._step_delay_s > 0:
            time.sleep(self._step_delay_s)

        seq_len = int(input_ids.shape[1])
        if past_key_values is None:
            if seq_len == 1:
                # 1-token warmup pass
                self.warmup_calls += 1
                step_idx = 0
            else:
                self.prefill_calls += 1
                step_idx = 0
            next_cache = {"step": 1}
        else:
            self.decode_calls += 1
            self.saw_kv_cache_on_decode = True
            step_idx = int(past_key_values["step"])
            next_cache = {"step": step_idx + 1}

        target_token = (
            self._scripted_tokens[step_idx]
            if step_idx < len(self._scripted_tokens)
            else 2  # EOS
        )
        logits = torch.full((1, seq_len, self._vocab_size), -10.0, device=input_ids.device)
        logits[0, -1, target_token] = 10.0
        return SimpleNamespace(logits=logits, past_key_values=next_cache)


def make_fake_loader(
    scripted_tokens: list[int],
    id_to_piece: dict[int, str],
    step_delay_s: float = 0.0,
) -> tuple[Any, dict[str, Any]]:
    state: dict[str, Any] = {}

    def loader(model_id: str, device: torch.device, dtype: torch.dtype) -> tuple[Any, Any]:
        model = FakeCausalLM(scripted_tokens=scripted_tokens, step_delay_s=step_delay_s)
        tokenizer = FakeTokenizer(id_to_piece=id_to_piece)
        state["model"] = model
        state["tokenizer"] = tokenizer
        state["loaded_model_id"] = model_id
        return model, tokenizer

    return loader, state


# ---------------------------------------------------------------------------
# Metrics & Sampling Unit Tests
# ---------------------------------------------------------------------------


def test_metrics_collector_ttft_tpot_and_percentiles() -> None:
    collector = MetricsCollector()
    collector.record_submitted()

    timer = RequestTimer(request_id="req-1")
    timer.mark_started(prompt_tokens=12)
    time.sleep(0.01)
    timer.mark_token()
    time.sleep(0.01)
    timer.mark_token()
    time.sleep(0.01)
    timer.mark_token()

    record = timer.finalize(finish_reason="stop")
    assert record is not None
    assert record.prompt_tokens == 12
    assert record.completion_tokens == 3
    assert record.ttft_ms > 0
    assert record.tpot_ms is not None and record.tpot_ms > 0
    assert record.tokens_per_sec > 0

    collector.record_completed(record)
    snap = collector.snapshot(device_type="cpu", queue_depth=0, active_requests=0)
    assert snap.requests.total_requests == 1
    assert snap.requests.completed_requests == 1
    assert snap.requests.total_prompt_tokens == 12
    assert snap.requests.total_generated_tokens == 3
    assert snap.ttft_ms.last_ms == record.ttft_ms
    assert snap.tpot_ms.last_ms == record.tpot_ms
    assert snap.throughput.last_tokens_per_sec == record.tokens_per_sec
    assert len(snap.recent_requests) == 1


def test_incremental_detokenizer_stop_sequences() -> None:
    tok = FakeTokenizer({4: "Hello", 5: " world", 6: "!", 7: " END", 8: " trailing"})
    detok = IncrementalDetokenizer(tok, stop_sequences=("END",))

    emitted: list[str] = []
    hit_stop = False
    for tid in (4, 5, 6, 7, 8):
        piece, hit_stop = detok.append(tid)
        emitted.append(piece)
        if hit_stop:
            break

    assert hit_stop is True
    assert "".join(emitted) == "Hello world! "
    assert detok.flush() == ""


def test_sample_next_token_greedy_and_nucleus() -> None:
    logits = torch.tensor([[-5.0, 2.0, 9.5, -1.0]])
    assert sample_next_token(logits, temperature=0.0, top_p=0.9) == 2

    sampled = sample_next_token(logits, temperature=0.8, top_p=0.5)
    assert 0 <= sampled < 4


# ---------------------------------------------------------------------------
# Engine Lifecycle & Step-Loop Tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_engine_lifecycle_warmup_and_enable_thinking_false() -> None:
    pieces = {4: "Hello", 5: " local", 6: " world", 2: ""}
    loader, refs = make_fake_loader([4, 5, 6, 2], pieces)

    engine = PyTorchEngine(preferred_device="cpu", model_loader=loader)
    await engine.start()
    try:
        assert engine.state == EngineState.UNLOADED

        with pytest.raises(EngineNotReadyError):
            await engine.submit([{"role": "user", "content": "hi"}], SamplingParams())

        deploy_res = await engine.deploy("Qwen/Qwen3-0.6B")
        assert deploy_res.state == EngineState.READY
        assert deploy_res.load_time_ms is not None
        assert deploy_res.warmup_time_ms is not None
        assert refs["model"].warmup_calls == 1

        with pytest.raises(EngineStateError):
            await engine.deploy("Qwen/Qwen3-0.6B")

        stream = await engine.submit(
            [{"role": "user", "content": "Say hello"}],
            SamplingParams(temperature=0.0, max_tokens=16),
        )
        chunks = [delta async for delta in stream]

        assert "".join(c.text for c in chunks) == "Hello local world"
        assert chunks[-1].finish_reason == "stop"
        assert refs["model"].prefill_calls == 1
        assert refs["model"].decode_calls == 3
        assert refs["model"].saw_kv_cache_on_decode is True
        assert refs["tokenizer"].template_calls[-1]["enable_thinking"] is False

        unload_res = await engine.unload()
        assert unload_res.state == EngineState.UNLOADED
        assert engine.model_id is None

        # Idempotent second unload
        unload_again = await engine.unload()
        assert unload_again.state == EngineState.UNLOADED
    finally:
        await engine.shutdown()


@pytest.mark.asyncio
async def test_engine_max_tokens_and_unload_cancels_inflight() -> None:
    pieces = {4: "a", 5: "b", 6: "c", 7: "d", 8: "e"}
    loader, _ = make_fake_loader([4, 5, 6, 7, 8], pieces, step_delay_s=0.03)

    engine = PyTorchEngine(preferred_device="cpu", model_loader=loader)
    await engine.start()
    try:
        await engine.deploy("Qwen/Qwen3-0.6B")

        # 1. Verify max_tokens length stop
        stream = await engine.submit(
            [{"role": "user", "content": "count"}],
            SamplingParams(temperature=0.0, max_tokens=3),
        )
        deltas = [d async for d in stream]
        assert "".join(d.text for d in deltas) == "abc"
        assert deltas[-1].finish_reason == "length"

        # 2. Verify /unload cancels an active in-flight stream cleanly without hanging
        stream2 = await engine.submit(
            [{"role": "user", "content": "long"}],
            SamplingParams(temperature=0.0, max_tokens=5),
        )
        received: list[str] = []
        async for d in stream2:
            received.append(d.text)
            if len(received) == 1:
                await engine.unload()
        assert engine.state == EngineState.UNLOADED
        assert len(received) < 5
    finally:
        await engine.shutdown()


# ---------------------------------------------------------------------------
# FastAPI HTTP & OpenAI SSE Integration Tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_fastapi_lifecycle_metrics_and_openai_sse() -> None:
    pieces = {4: "KV", 5: " cache", 6: " rocks", 2: ""}
    loader, _ = make_fake_loader([4, 5, 6, 2], pieces)
    engine = PyTorchEngine(preferred_device="cpu", model_loader=loader)
    app = create_app(engine=engine)

    await engine.start()
    transport = httpx.ASGITransport(app=app)
    try:
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            # Dashboard HTML served at /
            dash = await client.get("/")
            assert dash.status_code == 200
            assert "LocalInference" in dash.text

            # Initial status UNLOADED
            st = (await client.get("/status")).json()
            assert st["state"] == "UNLOADED"

            # Chat completion rejected with 503 before deploy
            unready = await client.post(
                "/v1/chat/completions",
                json={
                    "model": "Qwen/Qwen3-0.6B",
                    "messages": [{"role": "user", "content": "hello"}],
                },
            )
            assert unready.status_code == 503

            # Deploy
            dep = await client.post("/deploy", json={"model_id": "Qwen/Qwen3-0.6B"})
            assert dep.status_code == 200
            assert dep.json()["state"] == "READY"

            # Duplicate deploy returns 409 Conflict
            dup = await client.post("/deploy")
            assert dup.status_code == 409

            # OpenAI /v1/models lists active model
            models = (await client.get("/v1/models")).json()
            assert len(models["data"]) == 1
            assert models["data"][0]["id"] == "Qwen/Qwen3-0.6B"

            # Non-streaming completion
            non_stream = await client.post(
                "/v1/chat/completions",
                json={
                    "model": "Qwen/Qwen3-0.6B",
                    "messages": [{"role": "user", "content": "explain kv cache"}],
                    "temperature": 0.0,
                    "stream": False,
                },
            )
            assert non_stream.status_code == 200
            body = non_stream.json()
            assert body["object"] == "chat.completion"
            assert body["choices"][0]["message"]["content"] == "KV cache rocks"
            assert body["choices"][0]["finish_reason"] == "stop"
            assert body["usage"]["completion_tokens"] == 4

            # Streaming SSE completion with include_usage=True
            sse_chunks: list[dict[str, Any]] = []
            saw_done = False
            async with client.stream(
                "POST",
                "/v1/chat/completions",
                json={
                    "model": "Qwen/Qwen3-0.6B",
                    "messages": [{"role": "user", "content": "stream test"}],
                    "temperature": 0.0,
                    "stream": True,
                    "stream_options": {"include_usage": True},
                },
            ) as resp:
                assert resp.status_code == 200
                assert "text/event-stream" in resp.headers["content-type"]
                async for line in resp.aiter_lines():
                    if not line.startswith("data: "):
                        continue
                    raw = line[len("data: ") :]
                    if raw == "[DONE]":
                        saw_done = True
                        break
                    sse_chunks.append(json.loads(raw))

            assert saw_done is True
            assert sse_chunks[0]["choices"][0]["delta"]["role"] == "assistant"
            assembled = "".join(
                c["choices"][0]["delta"].get("content", "")
                for c in sse_chunks
                if c.get("choices")
            )
            assert assembled == "KV cache rocks"
            assert sse_chunks[-1]["usage"]["completion_tokens"] == 4

            # Telemetry endpoint reflects both completed requests
            metrics = (await client.get("/metrics")).json()
            assert metrics["requests"]["completed_requests"] == 2
            assert metrics["ttft_ms"]["last_ms"] is not None
            assert metrics["tpot_ms"]["last_ms"] is not None
            assert metrics["throughput"]["last_tokens_per_sec"] is not None

            # Unload frees model and returns UNLOADED
            unloaded = await client.post("/unload")
            assert unloaded.status_code == 200
            assert unloaded.json()["state"] == "UNLOADED"
    finally:
        await engine.shutdown()
