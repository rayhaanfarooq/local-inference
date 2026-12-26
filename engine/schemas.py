"""Pydantic schemas for lifecycle control, telemetry, and OpenAI-compatible APIs."""

from __future__ import annotations

from enum import Enum
from typing import Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field


class EngineState(str, Enum):
    """Lifecycle states of the local inference engine."""

    UNLOADED = "UNLOADED"
    LOADING = "LOADING"
    READY = "READY"


class DeviceInfo(BaseModel):
    """Hardware accelerator and precision metadata."""

    device_type: Literal["cuda", "mps", "cpu"]
    device_name: str
    dtype: str
    total_memory_mb: Optional[float] = None


class DeployRequest(BaseModel):
    """Optional configuration payload for POST /deploy."""

    model_id: Optional[str] = Field(
        default=None,
        description="Hugging Face model identifier. Defaults to the engine default (Qwen/Qwen3-0.6B).",
    )


class LifecycleResponse(BaseModel):
    """Response returned by POST /deploy and POST /unload."""

    state: EngineState
    model_id: Optional[str] = None
    message: str
    load_time_ms: Optional[float] = None
    warmup_time_ms: Optional[float] = None


class StatusResponse(BaseModel):
    """Engine runtime status returned by GET /status."""

    state: EngineState
    model_id: Optional[str] = None
    device: DeviceInfo
    queue_depth: int = 0
    active_requests: int = 0
    uptime_seconds: float = 0.0
    load_time_ms: Optional[float] = None
    warmup_time_ms: Optional[float] = None


# ---------------------------------------------------------------------------
# Telemetry Schemas (GET /metrics)
# ---------------------------------------------------------------------------


class VRAMSnapshot(BaseModel):
    """Live GPU memory utilization snapshot."""

    device_type: str
    allocated_bytes: int = 0
    reserved_bytes: int = 0
    peak_allocated_bytes: int = 0
    total_bytes: Optional[int] = None
    allocated_mb: float = 0.0
    reserved_mb: float = 0.0
    peak_allocated_mb: float = 0.0
    total_mb: Optional[float] = None
    utilization_pct: Optional[float] = None


class LatencyStats(BaseModel):
    """Rolling latency summary statistics in milliseconds."""

    last_ms: Optional[float] = None
    avg_ms: Optional[float] = None
    p50_ms: Optional[float] = None
    p95_ms: Optional[float] = None


class ThroughputStats(BaseModel):
    """Rolling decode throughput statistics in tokens per second."""

    last_tokens_per_sec: Optional[float] = None
    avg_tokens_per_sec: Optional[float] = None
    peak_tokens_per_sec: Optional[float] = None


class RequestCounters(BaseModel):
    """Aggregate request and token counters since server start."""

    total_requests: int = 0
    completed_requests: int = 0
    failed_requests: int = 0
    cancelled_requests: int = 0
    active_requests: int = 0
    queue_depth: int = 0
    total_prompt_tokens: int = 0
    total_generated_tokens: int = 0


class RequestMetricRecord(BaseModel):
    """Per-request telemetry summary retained in the rolling history buffer."""

    request_id: str
    prompt_tokens: int
    completion_tokens: int
    ttft_ms: float
    tpot_ms: Optional[float] = None
    total_latency_ms: float
    tokens_per_sec: float
    finish_reason: str
    timestamp: float


class MetricsResponse(BaseModel):
    """Full day-1 telemetry payload returned by GET /metrics."""

    ttft_ms: LatencyStats
    tpot_ms: LatencyStats
    throughput: ThroughputStats
    vram: VRAMSnapshot
    requests: RequestCounters
    recent_requests: list[RequestMetricRecord] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# OpenAI-Compatible API Schemas (/v1/chat/completions, /v1/models)
# ---------------------------------------------------------------------------


class ChatMessage(BaseModel):
    """Single message in an OpenAI chat conversation."""

    model_config = ConfigDict(extra="ignore")

    role: Literal["system", "user", "assistant", "developer"]
    content: str


class StreamOptions(BaseModel):
    """OpenAI stream_options configuration."""

    model_config = ConfigDict(extra="ignore")

    include_usage: bool = False


class ChatCompletionRequest(BaseModel):
    """OpenAI-compatible POST /v1/chat/completions request body."""

    model_config = ConfigDict(extra="ignore")

    model: Optional[str] = None
    messages: list[ChatMessage] = Field(..., min_length=1)
    temperature: float = Field(default=0.7, ge=0.0, le=2.0)
    top_p: float = Field(default=0.9, gt=0.0, le=1.0)
    max_tokens: Optional[int] = Field(default=None, ge=1, le=8192)
    max_completion_tokens: Optional[int] = Field(default=None, ge=1, le=8192)
    stream: bool = False
    stream_options: Optional[StreamOptions] = None
    stop: Optional[Union[str, list[str]]] = None

    def effective_max_tokens(self, default: int = 512) -> int:
        """Resolve max_completion_tokens / max_tokens with a sensible default."""
        if self.max_completion_tokens is not None:
            return self.max_completion_tokens
        if self.max_tokens is not None:
            return self.max_tokens
        return default

    def stop_sequences(self) -> list[str]:
        """Normalize stop parameter into a list of non-empty stop strings."""
        if self.stop is None:
            return []
        if isinstance(self.stop, str):
            return [self.stop] if self.stop else []
        return [s for s in self.stop if s]


class UsageInfo(BaseModel):
    """OpenAI-compatible token usage accounting."""

    prompt_tokens: int
    completion_tokens: int
    total_tokens: int


class ChatCompletionChoice(BaseModel):
    """Non-streaming completion choice."""

    index: int = 0
    message: ChatMessage
    finish_reason: Optional[str] = None


class ChatCompletionResponse(BaseModel):
    """OpenAI-compatible non-streaming chat completion response."""

    id: str
    object: Literal["chat.completion"] = "chat.completion"
    created: int
    model: str
    choices: list[ChatCompletionChoice]
    usage: UsageInfo


class DeltaMessage(BaseModel):
    """Incremental delta payload for SSE streaming chunks."""

    role: Optional[str] = None
    content: Optional[str] = None


class ChatCompletionChunkChoice(BaseModel):
    """Streaming completion choice chunk."""

    index: int = 0
    delta: DeltaMessage
    finish_reason: Optional[str] = None


class ChatCompletionChunk(BaseModel):
    """OpenAI-compatible SSE chunk payload."""

    id: str
    object: Literal["chat.completion.chunk"] = "chat.completion.chunk"
    created: int
    model: str
    choices: list[ChatCompletionChunkChoice]
    usage: Optional[UsageInfo] = None


class ModelCard(BaseModel):
    """OpenAI-compatible model metadata entry."""

    id: str
    object: Literal["model"] = "model"
    created: int
    owned_by: str = "local-inference"


class ModelListResponse(BaseModel):
    """OpenAI-compatible GET /v1/models response."""

    object: Literal["list"] = "list"
    data: list[ModelCard]
