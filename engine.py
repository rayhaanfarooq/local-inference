"""Pluggable InferenceEngine interface and V1 PyTorch step-loop engine.

Architecture boundary:
  HTTP Layer (server.py)
       │  submit(messages, SamplingParams) -> GenerationStream
       ▼
  asyncio.Queue[EngineRequest]
       │
       ▼
  InferenceEngine.step()  (single-request prefill/decode in V1;
       │                   swappable for continuous batching in V2,
       │                   paged KV cache in V3, speculative decoding in V4)
       ▼
  Single-thread GPU Executor (CUDA / MPS / CPU)
"""

from __future__ import annotations

from abc import ABC, abstractmethod
import asyncio
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
import gc
import inspect
import logging
import platform
import time
from typing import Any, AsyncIterator, Callable, Optional
import uuid

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

from metrics import MetricsCollector, RequestTimer
from schemas import (
    DeviceInfo,
    EngineState,
    LifecycleResponse,
    MetricsResponse,
    StatusResponse,
)

logger = logging.getLogger("localinference.engine")

DEFAULT_MODEL_ID = "Qwen/Qwen3-0.6B"
BYTES_PER_MIB = 1024.0 * 1024.0


# ---------------------------------------------------------------------------
# Engine Exceptions
# ---------------------------------------------------------------------------


class EngineError(Exception):
    """Base exception for inference engine failures."""


class EngineNotReadyError(EngineError):
    """Raised when inference is requested while the engine is not READY."""


class EngineStateError(EngineError):
    """Raised on invalid lifecycle transitions (e.g. deploying while LOADING)."""


# ---------------------------------------------------------------------------
# Hardware & Precision Helpers
# ---------------------------------------------------------------------------


def detect_device(
    preferred_device: Optional[str] = None,
) -> tuple[torch.device, torch.dtype, DeviceInfo]:
    """Auto-detect CUDA -> MPS -> CPU and select native bfloat16 where supported."""
    choice = (preferred_device or "auto").lower()

    if choice in ("auto", "cuda") and torch.cuda.is_available():
        device = torch.device("cuda")
        props = torch.cuda.get_device_properties(0)
        bf16_ok = hasattr(torch.cuda, "is_bf16_supported") and torch.cuda.is_bf16_supported()
        dtype = torch.bfloat16 if bf16_ok else torch.float16
        info = DeviceInfo(
            device_type="cuda",
            device_name=props.name,
            dtype=str(dtype).replace("torch.", ""),
            total_memory_mb=round(props.total_memory / BYTES_PER_MIB, 2),
        )
        return device, dtype, info

    if choice in ("auto", "mps") and torch.backends.mps.is_available():
        device = torch.device("mps")
        dtype = torch.bfloat16
        total_mb: Optional[float] = None
        if hasattr(torch.mps, "recommended_max_memory"):
            total_mb = round(torch.mps.recommended_max_memory() / BYTES_PER_MIB, 2)
        chip = platform.processor() or platform.machine() or "Apple Silicon"
        info = DeviceInfo(
            device_type="mps",
            device_name=f"Apple MPS ({chip})",
            dtype=str(dtype).replace("torch.", ""),
            total_memory_mb=total_mb,
        )
        return device, dtype, info

    device = torch.device("cpu")
    dtype = torch.bfloat16
    cpu_name = platform.processor() or platform.machine() or "CPU"
    info = DeviceInfo(
        device_type="cpu",
        device_name=f"CPU ({cpu_name})",
        dtype=str(dtype).replace("torch.", ""),
        total_memory_mb=None,
    )
    return device, dtype, info


def sync_device(device: torch.device) -> None:
    """Block until queued accelerator kernels complete so latency telemetry is accurate."""
    if device.type == "cuda" and torch.cuda.is_available():
        torch.cuda.synchronize()
    elif device.type == "mps" and torch.backends.mps.is_available():
        torch.mps.synchronize()


def release_device_memory(device: torch.device) -> None:
    """Run garbage collection and flush allocator caches back to the driver."""
    gc.collect()
    if device.type == "cuda" and torch.cuda.is_available():
        torch.cuda.empty_cache()
        if hasattr(torch.cuda, "ipc_collect"):
            torch.cuda.ipc_collect()
    elif device.type == "mps" and torch.backends.mps.is_available():
        if hasattr(torch.mps, "empty_cache"):
            torch.mps.empty_cache()


# ---------------------------------------------------------------------------
# Request / Output Data Structures
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class SamplingParams:
    """Per-request decoding parameters."""

    temperature: float = 0.7
    top_p: float = 0.9
    max_tokens: int = 512
    stop_sequences: tuple[str, ...] = ()


@dataclass(frozen=True)
class GenerationDelta:
    """Incremental unit pushed from Engine.step() to the HTTP streaming layer."""

    text: str = ""
    token_id: Optional[int] = None
    finish_reason: Optional[str] = None
    prompt_tokens: int = 0
    completion_tokens: int = 0
    error: Optional[str] = None


@dataclass
class EngineRequest:
    """Internal queued request managed by the inference engine."""

    request_id: str
    messages: list[dict[str, str]]
    sampling: SamplingParams
    output_queue: asyncio.Queue[Optional[GenerationDelta]] = field(
        default_factory=asyncio.Queue
    )
    timer: RequestTimer = field(init=False)
    cancel_event: asyncio.Event = field(default_factory=asyncio.Event)
    created_at: float = field(default_factory=time.time)

    def __post_init__(self) -> None:
        self.timer = RequestTimer(request_id=self.request_id)

    def cancel(self) -> None:
        self.cancel_event.set()

    @property
    def is_cancelled(self) -> bool:
        return self.cancel_event.is_set()


class GenerationStream:
    """Async iterator for consuming token deltas from a submitted EngineRequest.

    Cancels the underlying request automatically if the consumer disconnects or
    exits early (e.g., SSE client abort).
    """

    def __init__(self, request: EngineRequest) -> None:
        self._request = request
        self._finished = False

    @property
    def request_id(self) -> str:
        return self._request.request_id

    def cancel(self) -> None:
        if not self._finished:
            self._request.cancel()

    def __aiter__(self) -> AsyncIterator[GenerationDelta]:
        return self._iterate()

    async def _iterate(self) -> AsyncIterator[GenerationDelta]:
        try:
            while True:
                delta = await self._request.output_queue.get()
                if delta is None:
                    self._finished = True
                    break
                if delta.error is not None:
                    self._finished = True
                    raise EngineError(delta.error)
                yield delta
                if delta.finish_reason is not None:
                    self._finished = True
        finally:
            if not self._finished:
                self._request.cancel()


# ---------------------------------------------------------------------------
# Token Sampling & Incremental Detokenization
# ---------------------------------------------------------------------------


def sample_next_token(
    logits: torch.Tensor,
    temperature: float,
    top_p: float,
) -> int:
    """Sample a single token ID from next-token logits [batch=1, vocab]."""
    step_logits = logits[0].float()

    if temperature <= 1e-5:
        return int(torch.argmax(step_logits, dim=-1).item())

    scaled = step_logits / temperature

    if 0.0 < top_p < 1.0:
        sorted_logits, sorted_indices = torch.sort(scaled, descending=True)
        sorted_probs = torch.softmax(sorted_logits, dim=-1)
        cumulative_probs = torch.cumsum(sorted_probs, dim=-1)

        # Keep the first token that pushes cumulative mass past top_p.
        remove_mask = cumulative_probs > top_p
        remove_mask[1:] = remove_mask[:-1].clone()
        remove_mask[0] = False

        filtered_logits = sorted_logits.masked_fill(remove_mask, float("-inf"))
        probs = torch.softmax(filtered_logits, dim=-1)
        sampled_sorted_idx = torch.multinomial(probs, num_samples=1)
        return int(sorted_indices[sampled_sorted_idx].item())

    probs = torch.softmax(scaled, dim=-1)
    return int(torch.multinomial(probs, num_samples=1).item())


class IncrementalDetokenizer:
    """UTF-8 safe, stop-sequence-aware incremental detokenizer for BPE models.

    Decodes the full generated token list rather than isolated single tokens so
    byte-level BPE spaces and multi-byte UTF-8 characters (e.g., emojis) never
    corrupt across chunk boundaries.
    """

    def __init__(
        self,
        tokenizer: Any,
        stop_sequences: tuple[str, ...] = (),
    ) -> None:
        self._tokenizer = tokenizer
        self._stop_sequences = tuple(s for s in stop_sequences if s)
        self._max_stop_len = max((len(s) for s in self._stop_sequences), default=0)
        self._token_ids: list[int] = []
        self._emitted_len: int = 0
        self._stopped: bool = False

    def append(self, token_id: int) -> tuple[str, bool]:
        """Append a token and return (safe_text_delta, hit_stop_sequence)."""
        self._token_ids.append(token_id)
        decoded: str = self._tokenizer.decode(self._token_ids, skip_special_tokens=True)

        # Defer emission if the trailing byte sequence is an incomplete UTF-8 rune.
        if decoded.endswith("\ufffd"):
            return "", False

        if self._stop_sequences:
            earliest_idx: Optional[int] = None
            search_start = max(0, self._emitted_len - self._max_stop_len)
            for stop in self._stop_sequences:
                idx = decoded.find(stop, search_start)
                if idx != -1 and (earliest_idx is None or idx < earliest_idx):
                    earliest_idx = idx
            if earliest_idx is not None:
                delta = decoded[self._emitted_len : earliest_idx]
                self._emitted_len = earliest_idx
                self._stopped = True
                return delta, True

            # Hold back up to (max_stop_len - 1) chars in case a stop sequence spans tokens.
            safe_end = max(self._emitted_len, len(decoded) - (self._max_stop_len - 1))
            delta = decoded[self._emitted_len : safe_end]
            self._emitted_len = safe_end
            return delta, False

        delta = decoded[self._emitted_len :]
        self._emitted_len = len(decoded)
        return delta, False

    def flush(self) -> str:
        """Flush any remaining buffered characters at end of generation."""
        if self._stopped or not self._token_ids:
            return ""
        decoded: str = self._tokenizer.decode(self._token_ids, skip_special_tokens=True)
        delta = decoded[self._emitted_len :]
        self._emitted_len = len(decoded)
        return delta


# ---------------------------------------------------------------------------
# Pluggable InferenceEngine Interface
# ---------------------------------------------------------------------------


class InferenceEngine(ABC):
    """Abstract interface separating the HTTP serving layer from model execution.

    Future engine implementations (V2 continuous batching, V3 paged KV cache,
    V4 speculative decoding) subclass this interface without changing server.py.
    """

    @property
    @abstractmethod
    def state(self) -> EngineState:
        """Current lifecycle state (UNLOADED, LOADING, READY)."""

    @property
    @abstractmethod
    def model_id(self) -> Optional[str]:
        """Currently loaded or loading model identifier."""

    @property
    @abstractmethod
    def device_info(self) -> DeviceInfo:
        """Hardware device and precision metadata."""

    @property
    @abstractmethod
    def queue_depth(self) -> int:
        """Number of requests waiting in the ingress queue."""

    @property
    @abstractmethod
    def active_requests(self) -> int:
        """Number of requests currently executing in the engine."""

    @abstractmethod
    async def start(self) -> None:
        """Start background scheduling loop."""

    @abstractmethod
    async def shutdown(self) -> None:
        """Stop background loop and release hardware resources."""

    @abstractmethod
    async def deploy(self, model_id: Optional[str] = None) -> LifecycleResponse:
        """Load model onto accelerator, run warmup pass, and transition to READY."""

    @abstractmethod
    async def unload(self) -> LifecycleResponse:
        """Cancel active work, delete model references, GC, and empty GPU cache."""

    @abstractmethod
    async def submit(
        self,
        messages: list[dict[str, str]],
        sampling: SamplingParams,
        request_id: Optional[str] = None,
    ) -> GenerationStream:
        """Enqueue a generation request and return an async token stream."""

    @abstractmethod
    async def step(self) -> int:
        """Advance engine execution by one scheduling/decode step.

        Returns:
            Number of tokens produced in this step (0 if idle).
        """

    @abstractmethod
    def get_status(self) -> StatusResponse:
        """Return current lifecycle state, model, device, and queue depth."""

    @abstractmethod
    def get_metrics(self) -> MetricsResponse:
        """Return current TTFT, TPOT, throughput, and live VRAM telemetry."""


# ---------------------------------------------------------------------------
# V1 PyTorch Single-Request Step-Loop Engine
# ---------------------------------------------------------------------------


@dataclass
class _ActiveSequence:
    """Mutable per-request KV-cache & decoding state (generalizes to a batch in V2)."""

    request: EngineRequest
    detokenizer: IncrementalDetokenizer
    past_key_values: Any
    last_token_id: int
    prompt_tokens: int
    completion_tokens: int = 0


ModelLoaderFn = Callable[[str, torch.device, torch.dtype], tuple[Any, Any]]


def _default_model_loader(
    model_id: str,
    device: torch.device,
    dtype: torch.dtype,
) -> tuple[Any, Any]:
    """Load tokenizer and AutoModelForCausalLM in native precision onto target device."""
    tokenizer = AutoTokenizer.from_pretrained(model_id)

    # Support transformers >= 4.56 (`dtype=`) as well as 4.51-4.55 (`torch_dtype=`).
    from_pretrained_params = inspect.signature(AutoModelForCausalLM.from_pretrained).parameters
    dtype_kwarg = "dtype" if "dtype" in from_pretrained_params else "torch_dtype"
    model = AutoModelForCausalLM.from_pretrained(
        model_id,
        **{dtype_kwarg: dtype},
    )
    model.to(device)
    model.eval()
    return model, tokenizer


class PyTorchEngine(InferenceEngine):
    """V1 local inference engine with an asyncio.Queue frontend and step() loop.

    All PyTorch/GPU work runs on a dedicated single-thread executor so CUDA/MPS
    context affinity is preserved while FastAPI's event loop stays responsive
    for live /status, /metrics, SSE streaming, and /unload cancellation.
    """

    def __init__(
        self,
        default_model_id: str = DEFAULT_MODEL_ID,
        preferred_device: Optional[str] = None,
        metrics_collector: Optional[MetricsCollector] = None,
        model_loader: Optional[ModelLoaderFn] = None,
        max_queue_size: int = 64,
    ) -> None:
        self._default_model_id = default_model_id
        self._device, self._dtype, self._device_info = detect_device(preferred_device)
        self._metrics = metrics_collector or MetricsCollector()
        self._model_loader = model_loader or _default_model_loader

        self._state: EngineState = EngineState.UNLOADED
        self._model_id: Optional[str] = None
        self._model: Any = None
        self._tokenizer: Any = None
        self._eos_token_ids: set[int] = set()

        self._started_at: float = time.monotonic()
        self._load_time_ms: Optional[float] = None
        self._warmup_time_ms: Optional[float] = None

        self._request_queue: asyncio.Queue[EngineRequest] = asyncio.Queue(
            maxsize=max_queue_size
        )
        self._active: Optional[_ActiveSequence] = None
        self._work_available = asyncio.Event()
        self._lifecycle_lock = asyncio.Lock()
        self._stop_loop = False
        self._loop_task: Optional[asyncio.Task[None]] = None

        # Single-threaded worker preserves CUDA/MPS context affinity and FIFO teardown.
        self._executor = ThreadPoolExecutor(
            max_workers=1,
            thread_name_prefix="inference-worker",
        )

    # -- Properties ---------------------------------------------------------

    @property
    def state(self) -> EngineState:
        return self._state

    @property
    def model_id(self) -> Optional[str]:
        return self._model_id

    @property
    def device_info(self) -> DeviceInfo:
        return self._device_info

    @property
    def queue_depth(self) -> int:
        return self._request_queue.qsize()

    @property
    def active_requests(self) -> int:
        return 1 if self._active is not None else 0

    # -- Lifecycle Management -----------------------------------------------

    async def start(self) -> None:
        """Start the background step() scheduler loop."""
        if self._loop_task is not None and not self._loop_task.done():
            return
        self._stop_loop = False
        self._loop_task = asyncio.create_task(
            self._run_step_loop(),
            name="inference-engine-loop",
        )

    async def shutdown(self) -> None:
        """Unload model, stop the step() loop, and shut down the worker thread."""
        await self.unload()
        self._stop_loop = True
        self._work_available.set()
        if self._loop_task is not None:
            try:
                await asyncio.wait_for(self._loop_task, timeout=5.0)
            except asyncio.TimeoutError:
                self._loop_task.cancel()
            self._loop_task = None
        self._executor.shutdown(wait=True, cancel_futures=False)

    async def deploy(self, model_id: Optional[str] = None) -> LifecycleResponse:
        """Load model onto accelerator, execute 1-token warmup, and mark READY."""
        target_model = model_id or self._default_model_id

        async with self._lifecycle_lock:
            if self._state == EngineState.LOADING:
                raise EngineStateError("Engine is already loading a model.")
            if self._state == EngineState.READY:
                raise EngineStateError(
                    f"Engine is already READY with '{self._model_id}'. Call POST /unload first."
                )

            self._state = EngineState.LOADING
            self._model_id = target_model
            self._load_time_ms = None
            self._warmup_time_ms = None

            logger.info(
                "Deploying model '%s' on %s (%s)",
                target_model,
                self._device,
                self._device_info.dtype,
            )

            loop = asyncio.get_running_loop()
            try:
                load_ms, warmup_ms = await loop.run_in_executor(
                    self._executor,
                    self._load_and_warmup_sync,
                    target_model,
                )
            except Exception:
                logger.exception("Failed to deploy model '%s'", target_model)
                await loop.run_in_executor(self._executor, self._unload_sync)
                self._state = EngineState.UNLOADED
                self._model_id = None
                self._load_time_ms = None
                self._warmup_time_ms = None
                raise

            self._load_time_ms = round(load_ms, 2)
            self._warmup_time_ms = round(warmup_ms, 2)
            self._state = EngineState.READY

            await self.start()
            self._work_available.set()

            logger.info(
                "Model '%s' READY (load=%.1fms, warmup=%.1fms)",
                target_model,
                self._load_time_ms,
                self._warmup_time_ms,
            )

            return LifecycleResponse(
                state=self._state,
                model_id=self._model_id,
                message=f"Model '{self._model_id}' deployed and warmed up on {self._device_info.device_type}.",
                load_time_ms=self._load_time_ms,
                warmup_time_ms=self._warmup_time_ms,
            )

    async def unload(self) -> LifecycleResponse:
        """Abort in-flight work, delete model references, run GC, and empty GPU cache."""
        async with self._lifecycle_lock:
            if self._state == EngineState.UNLOADED and self._model is None:
                return LifecycleResponse(
                    state=EngineState.UNLOADED,
                    model_id=None,
                    message="Engine is already unloaded.",
                )

            previous_model = self._model_id
            logger.info("Unloading model '%s'", previous_model)

            # Immediately stop admitting new requests.
            self._state = EngineState.UNLOADED
            self._model_id = None
            self._load_time_ms = None
            self._warmup_time_ms = None

            # Abort active request and drain queued requests so SSE streams terminate cleanly.
            active_request = self._active.request if self._active is not None else None
            if active_request is not None:
                active_request.cancel()
            self._drain_queue_with_error("Engine unloaded before request could complete.")

            # Enqueue teardown on the same single-thread executor so any in-flight
            # forward pass completes cleanly before model weights are deleted.
            loop = asyncio.get_running_loop()
            await loop.run_in_executor(self._executor, self._unload_sync)
            if active_request is not None:
                active_request.output_queue.put_nowait(None)
            self._metrics.reset_peak_memory(self._device_info.device_type)

            logger.info("Model '%s' unloaded and device cache cleared.", previous_model)
            return LifecycleResponse(
                state=EngineState.UNLOADED,
                model_id=None,
                message=f"Model '{previous_model}' unloaded and memory freed.",
            )

    def _load_and_warmup_sync(self, model_id: str) -> tuple[float, float]:
        """Runs on the dedicated GPU worker thread."""
        t0 = time.perf_counter()
        model, tokenizer = self._model_loader(model_id, self._device, self._dtype)
        sync_device(self._device)
        load_ms = (time.perf_counter() - t0) * 1000.0

        eos_ids = self._extract_eos_token_ids(model, tokenizer)

        # 1-token warmup pass to initialize CUDA/MPS contexts and JIT kernels.
        warmup_token_id = (
            tokenizer.bos_token_id
            if getattr(tokenizer, "bos_token_id", None) is not None
            else (
                tokenizer.eos_token_id
                if getattr(tokenizer, "eos_token_id", None) is not None
                else 0
            )
        )
        t_warm = time.perf_counter()
        warmup_ids = torch.tensor(
            [[int(warmup_token_id)]],
            dtype=torch.long,
            device=self._device,
        )
        with torch.inference_mode():
            warmup_out = model(input_ids=warmup_ids, use_cache=True)
        sync_device(self._device)
        warmup_ms = (time.perf_counter() - t_warm) * 1000.0

        del warmup_out
        del warmup_ids

        self._model = model
        self._tokenizer = tokenizer
        self._eos_token_ids = eos_ids
        return load_ms, warmup_ms

    def _unload_sync(self) -> None:
        """Runs on the dedicated GPU worker thread to guarantee no concurrent forward pass."""
        if self._active is not None:
            self._active.past_key_values = None
            self._active = None
        if self._model is not None:
            del self._model
            self._model = None
        if self._tokenizer is not None:
            del self._tokenizer
            self._tokenizer = None
        self._eos_token_ids.clear()
        release_device_memory(self._device)

    @staticmethod
    def _extract_eos_token_ids(model: Any, tokenizer: Any) -> set[int]:
        eos_ids: set[int] = set()
        for source in (
            getattr(tokenizer, "eos_token_id", None),
            getattr(getattr(model, "generation_config", None), "eos_token_id", None),
            getattr(getattr(model, "config", None), "eos_token_id", None),
        ):
            if isinstance(source, int):
                eos_ids.add(source)
            elif isinstance(source, (list, tuple, set)):
                eos_ids.update(int(x) for x in source if x is not None)
        return eos_ids

    # -- Request Ingress ----------------------------------------------------

    async def submit(
        self,
        messages: list[dict[str, str]],
        sampling: SamplingParams,
        request_id: Optional[str] = None,
    ) -> GenerationStream:
        """Push a generation request onto the asyncio.Queue and return its stream."""
        if self._state != EngineState.READY:
            raise EngineNotReadyError(
                f"Engine is {self._state.value}. Deploy a model via POST /deploy first."
            )

        req_id = request_id or f"chatcmpl-{uuid.uuid4().hex[:24]}"
        request = EngineRequest(
            request_id=req_id,
            messages=messages,
            sampling=sampling,
        )

        self._metrics.record_submitted()
        await self._request_queue.put(request)
        self._work_available.set()
        return GenerationStream(request)

    # -- Core Scheduling / Step Loop ----------------------------------------

    async def _run_step_loop(self) -> None:
        """Background task driving Engine.step() whenever queued or active work exists."""
        while not self._stop_loop:
            if self._active is None and self._request_queue.empty():
                self._work_available.clear()
                if self._active is None and self._request_queue.empty() and not self._stop_loop:
                    await self._work_available.wait()
                continue

            try:
                progressed = await self.step()
            except asyncio.CancelledError:
                raise
            except Exception:
                logger.exception("Unhandled error inside inference engine step()")
                await asyncio.sleep(0.01)
                continue

            # Yield to the event loop between steps so SSE flushes and /metrics stay low-latency.
            if progressed > 0:
                await asyncio.sleep(0)

    async def step(self) -> int:
        """Execute one engine step: either prefill a queued request or decode 1 token."""
        if self._active is None:
            return await self._step_prefill()
        return await self._step_decode()

    async def _step_prefill(self) -> int:
        try:
            request = self._request_queue.get_nowait()
        except asyncio.QueueEmpty:
            return 0

        if request.is_cancelled or self._state != EngineState.READY or self._model is None:
            self._metrics.record_cancelled()
            if not request.is_cancelled:
                request.output_queue.put_nowait(
                    GenerationDelta(error="Engine unloaded before request started.")
                )
            request.output_queue.put_nowait(None)
            return 0

        loop = asyncio.get_running_loop()
        try:
            active, first_token_id = await loop.run_in_executor(
                self._executor,
                self._prefill_sync,
                request,
            )
        except Exception as exc:
            logger.exception("Prefill failed for request %s", request.request_id)
            self._metrics.record_failed()
            request.output_queue.put_nowait(GenerationDelta(error=str(exc)))
            request.output_queue.put_nowait(None)
            return 0

        self._active = active
        self._emit_token_and_maybe_finish(active, first_token_id)
        return 1

    async def _step_decode(self) -> int:
        active = self._active
        if active is None:
            return 0

        request = active.request
        if request.is_cancelled or self._state != EngineState.READY or self._model is None:
            partial = request.timer.finalize(finish_reason="cancelled")
            self._metrics.record_cancelled(partial)
            if not request.is_cancelled:
                request.output_queue.put_nowait(
                    GenerationDelta(error="Engine unloaded during generation.")
                )
            request.output_queue.put_nowait(None)
            active.past_key_values = None
            self._active = None
            return 0

        loop = asyncio.get_running_loop()
        try:
            next_token_id = await loop.run_in_executor(
                self._executor,
                self._decode_step_sync,
                active,
            )
        except Exception as exc:
            logger.exception("Decode step failed for request %s", request.request_id)
            self._metrics.record_failed()
            request.output_queue.put_nowait(GenerationDelta(error=str(exc)))
            request.output_queue.put_nowait(None)
            active.past_key_values = None
            self._active = None
            return 0

        self._emit_token_and_maybe_finish(active, next_token_id)
        return 1

    def _format_prompt(self, messages: list[dict[str, str]]) -> str:
        """Render chat messages with Qwen3 enable_thinking=False for direct V1 outputs."""
        if hasattr(self._tokenizer, "apply_chat_template") and getattr(
            self._tokenizer, "chat_template", None
        ):
            try:
                return str(
                    self._tokenizer.apply_chat_template(
                        messages,
                        tokenize=False,
                        add_generation_prompt=True,
                        enable_thinking=False,
                    )
                )
            except TypeError:
                return str(
                    self._tokenizer.apply_chat_template(
                        messages,
                        tokenize=False,
                        add_generation_prompt=True,
                    )
                )

        # Fallback for minimal tokenizers without a chat template (e.g. unit tests).
        lines = [f"{msg['role']}: {msg['content']}" for msg in messages]
        lines.append("assistant:")
        return "\n".join(lines)

    def _prefill_sync(self, request: EngineRequest) -> tuple[_ActiveSequence, int]:
        """Run full-prompt prefill forward pass on the GPU worker thread."""
        prompt_text = self._format_prompt(request.messages)
        encoded = self._tokenizer(prompt_text, return_tensors="pt")
        input_ids = encoded["input_ids"].to(self._device)
        prompt_tokens = int(input_ids.shape[1])

        request.timer.mark_started(prompt_tokens=prompt_tokens)

        with torch.inference_mode():
            outputs = self._model(input_ids=input_ids, use_cache=True)
            next_token_id = sample_next_token(
                outputs.logits[:, -1, :],
                temperature=request.sampling.temperature,
                top_p=request.sampling.top_p,
            )

        sync_device(self._device)
        request.timer.mark_token()

        active = _ActiveSequence(
            request=request,
            detokenizer=IncrementalDetokenizer(
                self._tokenizer,
                stop_sequences=request.sampling.stop_sequences,
            ),
            past_key_values=outputs.past_key_values,
            last_token_id=next_token_id,
            prompt_tokens=prompt_tokens,
            completion_tokens=1,
        )
        return active, next_token_id

    def _decode_step_sync(self, active: _ActiveSequence) -> int:
        """Run a single autoregressive decode step using cached KV tensors."""
        input_ids = torch.tensor(
            [[active.last_token_id]],
            dtype=torch.long,
            device=self._device,
        )

        with torch.inference_mode():
            outputs = self._model(
                input_ids=input_ids,
                past_key_values=active.past_key_values,
                use_cache=True,
            )
            next_token_id = sample_next_token(
                outputs.logits[:, -1, :],
                temperature=active.request.sampling.temperature,
                top_p=active.request.sampling.top_p,
            )

        sync_device(self._device)
        active.request.timer.mark_token()

        active.past_key_values = outputs.past_key_values
        active.last_token_id = next_token_id
        active.completion_tokens += 1
        return next_token_id

    def _emit_token_and_maybe_finish(
        self,
        active: _ActiveSequence,
        token_id: int,
    ) -> None:
        """Push incremental text delta and finalize sequence on EOS / stop / max_tokens."""
        request = active.request
        if request.is_cancelled or self._state != EngineState.READY:
            partial = request.timer.finalize(finish_reason="cancelled")
            self._metrics.record_cancelled(partial)
            request.output_queue.put_nowait(None)
            active.past_key_values = None
            self._active = None
            return

        is_eos = token_id in self._eos_token_ids

        finish_reason: Optional[str] = None
        delta_text = ""

        if is_eos:
            delta_text = active.detokenizer.flush()
            finish_reason = "stop"
        else:
            delta_text, hit_stop = active.detokenizer.append(token_id)
            if hit_stop:
                finish_reason = "stop"
            elif active.completion_tokens >= request.sampling.max_tokens:
                delta_text += active.detokenizer.flush()
                finish_reason = "length"

        request.output_queue.put_nowait(
            GenerationDelta(
                text=delta_text,
                token_id=token_id,
                finish_reason=finish_reason,
                prompt_tokens=active.prompt_tokens,
                completion_tokens=active.completion_tokens,
            )
        )

        if finish_reason is not None:
            record = request.timer.finalize(finish_reason=finish_reason)
            self._metrics.record_completed(record)
            request.output_queue.put_nowait(None)
            active.past_key_values = None
            self._active = None

    def _drain_queue_with_error(self, message: str) -> None:
        while True:
            try:
                queued = self._request_queue.get_nowait()
            except asyncio.QueueEmpty:
                break
            self._metrics.record_cancelled()
            queued.output_queue.put_nowait(GenerationDelta(error=message))
            queued.output_queue.put_nowait(None)

    # -- Inspection & Telemetry ---------------------------------------------

    def get_status(self) -> StatusResponse:
        return StatusResponse(
            state=self._state,
            model_id=self._model_id,
            device=self._device_info,
            queue_depth=self.queue_depth,
            active_requests=self.active_requests,
            uptime_seconds=round(time.monotonic() - self._started_at, 2),
            load_time_ms=self._load_time_ms,
            warmup_time_ms=self._warmup_time_ms,
        )

    def get_metrics(self) -> MetricsResponse:
        return self._metrics.snapshot(
            device_type=self._device_info.device_type,
            queue_depth=self.queue_depth,
            active_requests=self.active_requests,
        )
