"""Day-1 inference telemetry: TTFT, TPOT, decode throughput, and live VRAM probes."""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
import math
import threading
import time
from typing import Optional

import torch

from schemas import (
    LatencyStats,
    MetricsResponse,
    RequestCounters,
    RequestMetricRecord,
    ThroughputStats,
    VRAMSnapshot,
)

BYTES_PER_MIB = 1024.0 * 1024.0


def _bytes_to_mb(num_bytes: int) -> float:
    return round(num_bytes / BYTES_PER_MIB, 2)


def _percentile(sorted_values: list[float], pct: float) -> Optional[float]:
    """Compute linear-interpolated percentile without external dependencies."""
    if not sorted_values:
        return None
    if len(sorted_values) == 1:
        return round(sorted_values[0], 3)
    rank = (pct / 100.0) * (len(sorted_values) - 1)
    lower = math.floor(rank)
    upper = math.ceil(rank)
    if lower == upper:
        return round(sorted_values[lower], 3)
    weight = rank - lower
    interpolated = sorted_values[lower] * (1.0 - weight) + sorted_values[upper] * weight
    return round(interpolated, 3)


def _summarize_latency(values: list[float]) -> LatencyStats:
    if not values:
        return LatencyStats()
    ordered = sorted(values)
    return LatencyStats(
        last_ms=round(values[-1], 3),
        avg_ms=round(sum(values) / len(values), 3),
        p50_ms=_percentile(ordered, 50.0),
        p95_ms=_percentile(ordered, 95.0),
    )


def _summarize_throughput(values: list[float]) -> ThroughputStats:
    if not values:
        return ThroughputStats()
    return ThroughputStats(
        last_tokens_per_sec=round(values[-1], 2),
        avg_tokens_per_sec=round(sum(values) / len(values), 2),
        peak_tokens_per_sec=round(max(values), 2),
    )


@dataclass
class RequestTimer:
    """High-resolution lifecycle timer for a single inference request.

    Metric definitions follow serving-system conventions:
      - TTFT: wall time from request submission until first generated token is emitted.
      - TPOT: mean inter-token latency across the decode phase
              (last_token_at - first_token_at) / (completion_tokens - 1).
      - Decode throughput: (completion_tokens - 1) / decode_duration_s when >1 token
        is generated (matches 1000 / TPOT), falling back to completion_tokens / total_s
        for single-token outputs.
    """

    request_id: str
    submitted_at: float = field(default_factory=time.perf_counter)
    started_at: Optional[float] = None
    first_token_at: Optional[float] = None
    last_token_at: Optional[float] = None
    prompt_tokens: int = 0
    completion_tokens: int = 0

    def mark_started(self, prompt_tokens: int) -> None:
        self.started_at = time.perf_counter()
        self.prompt_tokens = prompt_tokens

    def mark_token(self) -> None:
        now = time.perf_counter()
        if self.first_token_at is None:
            self.first_token_at = now
        self.last_token_at = now
        self.completion_tokens += 1

    def finalize(self, finish_reason: str) -> Optional[RequestMetricRecord]:
        """Build a completed metric record if at least one token was generated."""
        if self.first_token_at is None or self.completion_tokens == 0:
            return None

        end_time = self.last_token_at or time.perf_counter()
        ttft_s = max(self.first_token_at - self.submitted_at, 1e-9)
        total_s = max(end_time - self.submitted_at, 1e-9)

        tpot_ms: Optional[float] = None
        if self.completion_tokens > 1:
            decode_s = max(end_time - self.first_token_at, 1e-9)
            tpot_ms = round((decode_s * 1000.0) / (self.completion_tokens - 1), 3)
            tokens_per_sec = round((self.completion_tokens - 1) / decode_s, 2)
        else:
            tokens_per_sec = round(self.completion_tokens / total_s, 2)

        return RequestMetricRecord(
            request_id=self.request_id,
            prompt_tokens=self.prompt_tokens,
            completion_tokens=self.completion_tokens,
            ttft_ms=round(ttft_s * 1000.0, 3),
            tpot_ms=tpot_ms,
            total_latency_ms=round(total_s * 1000.0, 3),
            tokens_per_sec=tokens_per_sec,
            finish_reason=finish_reason,
            timestamp=time.time(),
        )


class MetricsCollector:
    """Thread-safe inference telemetry aggregator and live GPU VRAM probe."""

    def __init__(self, window_size: int = 100, recent_limit: int = 20) -> None:
        self._lock = threading.Lock()
        self._records: deque[RequestMetricRecord] = deque(maxlen=window_size)
        self._recent_limit = recent_limit

        self._total_requests = 0
        self._completed_requests = 0
        self._failed_requests = 0
        self._cancelled_requests = 0
        self._total_prompt_tokens = 0
        self._total_generated_tokens = 0

        # Software peak tracker for MPS (where PyTorch has no max_memory_allocated API).
        self._mps_peak_allocated_bytes = 0

    def record_submitted(self) -> None:
        with self._lock:
            self._total_requests += 1

    def record_completed(self, record: Optional[RequestMetricRecord]) -> None:
        with self._lock:
            self._completed_requests += 1
            if record is not None:
                self._records.append(record)
                self._total_prompt_tokens += record.prompt_tokens
                self._total_generated_tokens += record.completion_tokens

    def record_cancelled(self, partial_record: Optional[RequestMetricRecord] = None) -> None:
        with self._lock:
            self._cancelled_requests += 1
            if partial_record is not None:
                self._records.append(partial_record)
                self._total_prompt_tokens += partial_record.prompt_tokens
                self._total_generated_tokens += partial_record.completion_tokens

    def record_failed(self) -> None:
        with self._lock:
            self._failed_requests += 1

    def reset_peak_memory(self, device_type: str) -> None:
        """Reset peak VRAM watermark (e.g. after unloading a model)."""
        if device_type == "cuda" and torch.cuda.is_available():
            torch.cuda.reset_peak_memory_stats()
        elif device_type == "mps":
            with self._lock:
                self._mps_peak_allocated_bytes = 0

    def sample_vram(self, device_type: str) -> VRAMSnapshot:
        """Read live accelerator memory stats for CUDA, MPS, or CPU."""
        if device_type == "cuda" and torch.cuda.is_available():
            allocated = int(torch.cuda.memory_allocated())
            reserved = int(torch.cuda.memory_reserved())
            peak = int(torch.cuda.max_memory_allocated())
            total = int(torch.cuda.get_device_properties(0).total_memory)
            util = round((allocated / total) * 100.0, 2) if total > 0 else None
            return VRAMSnapshot(
                device_type="cuda",
                allocated_bytes=allocated,
                reserved_bytes=reserved,
                peak_allocated_bytes=peak,
                total_bytes=total,
                allocated_mb=_bytes_to_mb(allocated),
                reserved_mb=_bytes_to_mb(reserved),
                peak_allocated_mb=_bytes_to_mb(peak),
                total_mb=_bytes_to_mb(total),
                utilization_pct=util,
            )

        if device_type == "mps" and torch.backends.mps.is_available():
            allocated = (
                int(torch.mps.current_allocated_memory())
                if hasattr(torch.mps, "current_allocated_memory")
                else 0
            )
            reserved = (
                int(torch.mps.driver_allocated_memory())
                if hasattr(torch.mps, "driver_allocated_memory")
                else allocated
            )
            total: Optional[int] = (
                int(torch.mps.recommended_max_memory())
                if hasattr(torch.mps, "recommended_max_memory")
                else None
            )
            with self._lock:
                if allocated > self._mps_peak_allocated_bytes:
                    self._mps_peak_allocated_bytes = allocated
                peak = self._mps_peak_allocated_bytes
            util = round((allocated / total) * 100.0, 2) if (total and total > 0) else None
            return VRAMSnapshot(
                device_type="mps",
                allocated_bytes=allocated,
                reserved_bytes=reserved,
                peak_allocated_bytes=peak,
                total_bytes=total,
                allocated_mb=_bytes_to_mb(allocated),
                reserved_mb=_bytes_to_mb(reserved),
                peak_allocated_mb=_bytes_to_mb(peak),
                total_mb=_bytes_to_mb(total) if total is not None else None,
                utilization_pct=util,
            )

        return VRAMSnapshot(device_type=device_type)

    def snapshot(
        self,
        device_type: str,
        queue_depth: int = 0,
        active_requests: int = 0,
    ) -> MetricsResponse:
        """Produce a consistent telemetry snapshot for GET /metrics."""
        with self._lock:
            records = list(self._records)
            counters = RequestCounters(
                total_requests=self._total_requests,
                completed_requests=self._completed_requests,
                failed_requests=self._failed_requests,
                cancelled_requests=self._cancelled_requests,
                active_requests=active_requests,
                queue_depth=queue_depth,
                total_prompt_tokens=self._total_prompt_tokens,
                total_generated_tokens=self._total_generated_tokens,
            )

        ttft_values = [r.ttft_ms for r in records]
        tpot_values = [r.tpot_ms for r in records if r.tpot_ms is not None]
        tps_values = [r.tokens_per_sec for r in records]
        recent = list(reversed(records[-self._recent_limit :]))

        return MetricsResponse(
            ttft_ms=_summarize_latency(ttft_values),
            tpot_ms=_summarize_latency(tpot_values),
            throughput=_summarize_throughput(tps_values),
            vram=self.sample_vram(device_type),
            requests=counters,
            recent_requests=recent,
        )
