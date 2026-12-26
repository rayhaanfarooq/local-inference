"""FastAPI HTTP daemon for LocalInference.

Enforces a strict architectural boundary: HTTP routes never touch PyTorch
tensors or call model.generate() directly. All model lifecycle transitions and
generation requests go through the injected InferenceEngine interface.
"""

from __future__ import annotations

from contextlib import asynccontextmanager
import json
import logging
import os
from pathlib import Path
import time
from typing import AsyncIterator, Optional
import uuid

from fastapi import Body, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
import uvicorn

from engine import (
    DEFAULT_MODEL_ID,
    EngineError,
    EngineNotReadyError,
    EngineStateError,
    InferenceEngine,
    PyTorchEngine,
    SamplingParams,
)
from schemas import (
    ChatCompletionChoice,
    ChatCompletionChunk,
    ChatCompletionChunkChoice,
    ChatCompletionRequest,
    ChatCompletionResponse,
    ChatMessage,
    DeltaMessage,
    DeployRequest,
    EngineState,
    LifecycleResponse,
    MetricsResponse,
    ModelCard,
    ModelListResponse,
    StatusResponse,
    UsageInfo,
)

logging.basicConfig(
    level=os.getenv("LOCAL_INFERENCE_LOG_LEVEL", "INFO"),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("localinference.server")

STATIC_DIR = Path(__file__).resolve().parent / "static"


def _openai_error(
    status_code: int,
    message: str,
    error_type: str,
    code: Optional[str] = None,
) -> JSONResponse:
    """Return an OpenAI SDK-compatible error response payload."""
    return JSONResponse(
        status_code=status_code,
        content={
            "error": {
                "message": message,
                "type": error_type,
                "param": None,
                "code": code,
            }
        },
    )


def _format_sse(chunk: ChatCompletionChunk) -> str:
    payload = chunk.model_dump_json(exclude_none=True)
    return f"data: {payload}\n\n"


def create_app(engine: Optional[InferenceEngine] = None) -> FastAPI:
    """Application factory enabling clean engine swapping and isolated tests."""
    active_engine = engine or PyTorchEngine(
        default_model_id=os.getenv("LOCAL_INFERENCE_MODEL", DEFAULT_MODEL_ID),
        preferred_device=os.getenv("LOCAL_INFERENCE_DEVICE", "auto"),
    )

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        application.state.engine = active_engine
        await active_engine.start()
        logger.info(
            "LocalInference daemon started (device=%s, dtype=%s, state=%s)",
            active_engine.device_info.device_type,
            active_engine.device_info.dtype,
            active_engine.state.value,
        )
        try:
            yield
        finally:
            logger.info("Shutting down LocalInference daemon...")
            await active_engine.shutdown()

    application = FastAPI(
        title="LocalInference",
        version="0.1.0",
        description="Modular local LLM inference daemon with OpenAI-compatible SSE API and day-1 telemetry.",
        lifespan=lifespan,
    )
    application.state.engine = active_engine

    application.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    if STATIC_DIR.is_dir():
        application.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

    # -----------------------------------------------------------------------
    # Thin Telemetry Dashboard
    # -----------------------------------------------------------------------

    @application.get("/", include_in_schema=False)
    async def serve_dashboard() -> FileResponse:
        return FileResponse(STATIC_DIR / "index.html")

    # -----------------------------------------------------------------------
    # Lifecycle Endpoints
    # -----------------------------------------------------------------------

    @application.post("/deploy", response_model=LifecycleResponse)
    async def deploy_model(
        payload: Optional[DeployRequest] = Body(default=None),
    ) -> LifecycleResponse | JSONResponse:
        model_id = payload.model_id if payload is not None else None
        try:
            return await active_engine.deploy(model_id=model_id)
        except EngineStateError as exc:
            return _openai_error(409, str(exc), "conflict_error", code="invalid_engine_state")
        except Exception as exc:
            logger.exception("POST /deploy failed")
            return _openai_error(500, f"Model deployment failed: {exc}", "server_error")

    @application.post("/unload", response_model=LifecycleResponse)
    async def unload_model() -> LifecycleResponse:
        return await active_engine.unload()

    @application.get("/status", response_model=StatusResponse)
    async def get_status() -> StatusResponse:
        return active_engine.get_status()

    # -----------------------------------------------------------------------
    # Day-1 Telemetry Endpoint
    # -----------------------------------------------------------------------

    @application.get("/metrics", response_model=MetricsResponse)
    async def get_metrics() -> MetricsResponse:
        return active_engine.get_metrics()

    # -----------------------------------------------------------------------
    # OpenAI-Compatible Inference Endpoints
    # -----------------------------------------------------------------------

    @application.get("/v1/models", response_model=ModelListResponse)
    async def list_models() -> ModelListResponse:
        models: list[ModelCard] = []
        if active_engine.state == EngineState.READY and active_engine.model_id:
            models.append(
                ModelCard(
                    id=active_engine.model_id,
                    created=int(time.time()),
                )
            )
        return ModelListResponse(data=models)

    @application.post("/v1/chat/completions", response_model=None)
    async def create_chat_completion(
        req: ChatCompletionRequest,
        raw_request: Request,
    ) -> ChatCompletionResponse | StreamingResponse | JSONResponse:
        request_id = f"chatcmpl-{uuid.uuid4().hex[:24]}"
        created = int(time.time())
        model_name = active_engine.model_id or req.model or DEFAULT_MODEL_ID

        sampling = SamplingParams(
            temperature=req.temperature,
            top_p=req.top_p,
            max_tokens=req.effective_max_tokens(default=512),
            stop_sequences=tuple(req.stop_sequences()),
        )
        messages = [{"role": m.role, "content": m.content} for m in req.messages]

        try:
            stream = await active_engine.submit(
                messages=messages,
                sampling=sampling,
                request_id=request_id,
            )
        except EngineNotReadyError as exc:
            return _openai_error(
                503,
                str(exc),
                "service_unavailable_error",
                code="engine_not_ready",
            )

        if req.stream:
            include_usage = bool(req.stream_options and req.stream_options.include_usage)

            async def event_generator() -> AsyncIterator[str]:
                prompt_tokens = 0
                completion_tokens = 0
                try:
                    # Initial role announcement chunk (OpenAI SSE convention).
                    first_chunk = ChatCompletionChunk(
                        id=request_id,
                        created=created,
                        model=model_name,
                        choices=[
                            ChatCompletionChunkChoice(
                                index=0,
                                delta=DeltaMessage(role="assistant", content=""),
                                finish_reason=None,
                            )
                        ],
                    )
                    yield _format_sse(first_chunk)

                    async for delta in stream:
                        if await raw_request.is_disconnected():
                            stream.cancel()
                            return

                        prompt_tokens = delta.prompt_tokens
                        completion_tokens = delta.completion_tokens

                        if delta.text:
                            content_chunk = ChatCompletionChunk(
                                id=request_id,
                                created=created,
                                model=model_name,
                                choices=[
                                    ChatCompletionChunkChoice(
                                        index=0,
                                        delta=DeltaMessage(content=delta.text),
                                        finish_reason=None,
                                    )
                                ],
                            )
                            yield _format_sse(content_chunk)

                        if delta.finish_reason is not None:
                            final_chunk = ChatCompletionChunk(
                                id=request_id,
                                created=created,
                                model=model_name,
                                choices=[
                                    ChatCompletionChunkChoice(
                                        index=0,
                                        delta=DeltaMessage(),
                                        finish_reason=delta.finish_reason,
                                    )
                                ],
                            )
                            yield _format_sse(final_chunk)

                    if include_usage:
                        usage_chunk = ChatCompletionChunk(
                            id=request_id,
                            created=created,
                            model=model_name,
                            choices=[],
                            usage=UsageInfo(
                                prompt_tokens=prompt_tokens,
                                completion_tokens=completion_tokens,
                                total_tokens=prompt_tokens + completion_tokens,
                            ),
                        )
                        yield _format_sse(usage_chunk)

                    yield "data: [DONE]\n\n"
                except EngineError as exc:
                    error_payload = {
                        "error": {
                            "message": str(exc),
                            "type": "server_error",
                            "code": "generation_interrupted",
                        }
                    }
                    yield f"data: {json.dumps(error_payload)}\n\n"
                    yield "data: [DONE]\n\n"
                finally:
                    stream.cancel()

            return StreamingResponse(
                event_generator(),
                media_type="text/event-stream",
                headers={
                    "Cache-Control": "no-cache",
                    "Connection": "keep-alive",
                    "X-Accel-Buffering": "no",
                },
            )

        # Non-streaming completion path
        content_parts: list[str] = []
        finish_reason: Optional[str] = None
        prompt_tokens = 0
        completion_tokens = 0

        try:
            async for delta in stream:
                if delta.text:
                    content_parts.append(delta.text)
                prompt_tokens = delta.prompt_tokens
                completion_tokens = delta.completion_tokens
                if delta.finish_reason is not None:
                    finish_reason = delta.finish_reason
        except EngineError as exc:
            return _openai_error(500, str(exc), "server_error", code="generation_failed")
        finally:
            stream.cancel()

        return ChatCompletionResponse(
            id=request_id,
            created=created,
            model=model_name,
            choices=[
                ChatCompletionChoice(
                    index=0,
                    message=ChatMessage(role="assistant", content="".join(content_parts)),
                    finish_reason=finish_reason or "stop",
                )
            ],
            usage=UsageInfo(
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                total_tokens=prompt_tokens + completion_tokens,
            ),
        )

    return application


app = create_app()


if __name__ == "__main__":
    uvicorn.run(
        "server:app",
        host=os.getenv("LOCAL_INFERENCE_HOST", "0.0.0.0"),
        port=int(os.getenv("LOCAL_INFERENCE_PORT", "8000")),
        reload=False,
    )
