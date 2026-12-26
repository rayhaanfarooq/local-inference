import { useCallback, useEffect, useRef, useState } from "react";
import { LOCAL_API } from "../data/links";
import { SIM_RESPONSES, fallbackTokens } from "../data/simulation";

export type EngineState = "UNLOADED" | "LOADING" | "READY";
export type StageId = "http" | "queue" | "step" | "gpu";
export type BannerKind = "info" | "ok" | "warn" | "err";
export type Mode = "sim" | "live";

export interface ConsoleState {
  mode: Mode;
  engine: EngineState;
  streaming: boolean;
  rendered: string;
  sseFrames: string[];
  banner: { text: string; kind: BannerKind };
  activeStages: StageId[];
  stepLabel: string;
  deviceLabel: string;
  timing: string;
  vram: { alloc: number; reserved: number; peak: number; total: number };
  ttft: number | null;
  tpot: number | null;
  tps: number | null;
  completed: number;
  totalTokens: number;
}

const SIM_DEVICE = "Apple M-series · MPS · bfloat16";
const WEIGHTS_MIB = 1184.4;
const SIM_MEMORY_MIB = 10923;

const INITIAL: ConsoleState = {
  mode: "sim",
  engine: "UNLOADED",
  streaming: false,
  rendered: "",
  sseFrames: [],
  banner: {
    text: "The engine is unloaded and is not holding unified memory. Hit Deploy to load Qwen/Qwen3-0.6B on Apple M.",
    kind: "info",
  },
  activeStages: [],
  stepLabel: "idle",
  deviceLabel: SIM_DEVICE,
  timing: "load — · warmup —",
  vram: { alloc: 0, reserved: 0, peak: 0, total: SIM_MEMORY_MIB },
  ttft: null,
  tpot: null,
  tps: null,
  completed: 0,
  totalTokens: 0,
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function chunkFrame(id: string, created: number, delta: Record<string, string>, finish: string | null = null) {
  return `data: ${JSON.stringify({
    id,
    object: "chat.completion.chunk",
    created,
    model: "Qwen/Qwen3-0.6B",
    choices: [{ index: 0, delta, finish_reason: finish }],
  })}`;
}

/**
 * Drives the interactive console. In "sim" mode it replays the real engine lifecycle
 * (deploy → warmup → prefill → KV decode → unload) with representative timings; in
 * "live" mode it talks to a LocalInference daemon running on localhost:8000.
 */
export function useEngineConsole() {
  const [state, setState] = useState<ConsoleState>(INITIAL);
  const stateRef = useRef(state);
  stateRef.current = state;

  const runId = useRef(0);
  const liveAbort = useRef<AbortController | null>(null);

  const patch = useCallback((p: Partial<ConsoleState> | ((s: ConsoleState) => Partial<ConsoleState>)) => {
    setState((prev) => ({ ...prev, ...(typeof p === "function" ? p(prev) : p) }));
  }, []);

  const banner = useCallback((text: string, kind: BannerKind = "info") => patch({ banner: { text, kind } }), [patch]);

  useEffect(() => () => liveAbort.current?.abort(), []);

  // ---------------------------------------------------------------- simulation

  const simDeploy = useCallback(async () => {
    const id = ++runId.current;
    patch({ engine: "LOADING", activeStages: ["gpu"], stepLabel: "loading weights…" });
    banner("POST /deploy → AutoModelForCausalLM.from_pretrained('Qwen/Qwen3-0.6B', dtype=bfloat16)", "warn");

    for (const mb of [260, 610, 940, WEIGHTS_MIB]) {
      await sleep(180);
      if (id !== runId.current) return;
      patch({ vram: { alloc: mb, reserved: mb + 64, peak: mb, total: SIM_MEMORY_MIB } });
    }

    patch({ activeStages: ["step", "gpu"], stepLabel: "1-token warmup…" });
    banner("Running a 1-token warmup pass and sync_device() so the Apple M kernels are ready…", "warn");
    await sleep(320);
    if (id !== runId.current) return;

    patch({
      engine: "READY",
      activeStages: [],
      stepLabel: "ready · queue_depth=0",
      timing: "load 894 ms · warmup 14.2 ms",
    });
    banner("Qwen/Qwen3-0.6B is ready (1,184 MiB in bfloat16). Pick a prompt and hit Stream.", "ok");
  }, [banner, patch]);

  const simUnload = useCallback(async () => {
    const id = ++runId.current;
    patch({ streaming: false, activeStages: ["gpu"], stepLabel: "gc.collect() + empty_cache()" });
    banner("POST /unload → dropping model and KV references, running GC and clearing the chip cache…", "warn");
    await sleep(260);
    if (id !== runId.current) return;
    patch({
      engine: "UNLOADED",
      rendered: "",
      sseFrames: [],
      activeStages: [],
      stepLabel: "idle",
      timing: "load — · warmup —",
      vram: { alloc: 0, reserved: 0, peak: 0, total: SIM_MEMORY_MIB },
    });
    banner("Model unloaded and unified memory is free again. 0 MiB is pinned.", "ok");
  }, [banner, patch]);

  const simStream = useCallback(
    async (prompt: string) => {
      const id = ++runId.current;
      const lower = prompt.toLowerCase();
      const tokens = SIM_RESPONSES.find((r) => lower.includes(r.match))?.tokens ?? fallbackTokens(prompt);
      const reqId = `chatcmpl-${Math.random().toString(16).slice(2, 14)}`;
      const created = Math.floor(Date.now() / 1000);

      patch({ streaming: true, rendered: "", sseFrames: [], activeStages: ["http", "queue"], stepLabel: "enqueue" });
      banner(`POST /v1/chat/completions (${reqId}) → queued on asyncio.Queue`);
      await sleep(110);
      if (id !== runId.current) return;

      patch({ activeStages: ["step", "gpu"], stepLabel: "step #1 · prefill" });
      await sleep(140);
      if (id !== runId.current) return;

      const ttft = +(17.5 + Math.random() * 5).toFixed(1);
      const baseTpot = 6.4 + Math.random() * 0.7;
      patch({ ttft, sseFrames: [chunkFrame(reqId, created, { role: "assistant", content: "" })] });

      for (let i = 0; i < tokens.length; i++) {
        if (id !== runId.current) return;
        const piece = tokens[i];
        const tpot = baseTpot + (Math.random() - 0.5) * 0.3;
        patch((s) => ({
          rendered: s.rendered + piece,
          sseFrames: [...s.sseFrames, chunkFrame(reqId, created, { content: piece })],
          activeStages: i % 2 === 0 ? ["step", "gpu"] : ["http", "step"],
          stepLabel: `step #${i + 2} · KV decode`,
          vram: { ...s.vram, alloc: WEIGHTS_MIB + (i + 1) * 0.11, peak: WEIGHTS_MIB + (i + 1) * 0.11 },
          tpot: i > 0 ? +tpot.toFixed(2) : s.tpot,
          tps: i > 0 ? +(1000 / tpot).toFixed(1) : s.tps,
        }));
        await sleep(32);
      }

      if (id !== runId.current) return;
      patch((s) => ({
        streaming: false,
        sseFrames: [...s.sseFrames, chunkFrame(reqId, created, {}, "stop"), "data: [DONE]"],
        activeStages: [],
        stepLabel: `done · ${tokens.length} tokens`,
        completed: s.completed + 1,
        totalTokens: s.totalTokens + tokens.length,
      }));
      banner(`Done: streamed ${tokens.length} tokens with TTFT ${ttft} ms. finish_reason="stop"`, "ok");
    },
    [banner, patch],
  );

  // ---------------------------------------------------------------- live daemon

  const refreshLive = useCallback(async (): Promise<boolean> => {
    try {
      const [st, m] = await Promise.all([
        fetch(`${LOCAL_API}/status`).then((r) => (r.ok ? r.json() : Promise.reject())),
        fetch(`${LOCAL_API}/metrics`).then((r) => (r.ok ? r.json() : Promise.reject())),
      ]);
      patch({
        engine: st.state,
        deviceLabel: `${st.device.device_name} · ${st.device.dtype}`,
        timing:
          st.load_time_ms != null ? `load ${Math.round(st.load_time_ms)} ms · warmup ${st.warmup_time_ms} ms` : "load — · warmup —",
        vram: {
          alloc: m.vram.allocated_mb ?? 0,
          reserved: m.vram.reserved_mb ?? 0,
          peak: m.vram.peak_allocated_mb ?? 0,
          total: m.vram.total_mb ?? SIM_MEMORY_MIB,
        },
        ttft: m.ttft_ms.last_ms,
        tpot: m.tpot_ms.last_ms,
        tps: m.throughput.last_tokens_per_sec,
        completed: m.requests.completed_requests,
        totalTokens: m.requests.total_generated_tokens,
      });
      banner(`Connected to your LocalInference daemon at ${LOCAL_API} (${st.state}).`, "ok");
      return true;
    } catch {
      banner("Couldn't find a daemon on localhost:8000. Run `uvicorn server:app --port 8000` in engine/, or switch back to Simulated.", "err");
      return false;
    }
  }, [banner, patch]);

  const liveToggle = useCallback(async () => {
    const { engine } = stateRef.current;
    if (engine === "UNLOADED") {
      patch({ engine: "LOADING", activeStages: ["gpu"] });
      banner("POST localhost:8000/deploy → loading weights on your Apple M chip…", "warn");
      try {
        const res = await fetch(`${LOCAL_API}/deploy`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model_id: "Qwen/Qwen3-0.6B" }),
        });
        if (!res.ok) throw new Error((await res.json()).error?.message ?? `HTTP ${res.status}`);
        patch({ activeStages: [] });
        await refreshLive();
      } catch (err) {
        patch({ engine: "UNLOADED", activeStages: [] });
        banner(`Deploy failed: ${(err as Error).message}`, "err");
      }
    } else if (engine === "READY") {
      liveAbort.current?.abort();
      banner("POST localhost:8000/unload…", "warn");
      try {
        await fetch(`${LOCAL_API}/unload`, { method: "POST" });
        patch({ rendered: "", sseFrames: [] });
        await refreshLive();
      } catch (err) {
        banner(`Unload failed: ${(err as Error).message}`, "err");
      }
    }
  }, [banner, patch, refreshLive]);

  const liveStream = useCallback(
    async (prompt: string) => {
      const controller = new AbortController();
      liveAbort.current = controller;
      patch({ streaming: true, rendered: "", sseFrames: [], activeStages: ["http", "queue", "step", "gpu"] });

      try {
        const res = await fetch(`${LOCAL_API}/v1/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            model: "Qwen/Qwen3-0.6B",
            messages: [{ role: "user", content: prompt }],
            max_tokens: 256,
            stream: true,
          }),
        });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let n = 0;

        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const raw of lines) {
            const line = raw.trim();
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            const piece = payload === "[DONE]" ? "" : JSON.parse(payload).choices?.[0]?.delta?.content ?? "";
            if (piece) n++;
            patch((s) => ({
              rendered: s.rendered + piece,
              sseFrames: [...s.sseFrames, line],
              stepLabel: `live step #${n}`,
            }));
          }
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") banner(`Stream error: ${(err as Error).message}`, "err");
      } finally {
        liveAbort.current = null;
        patch({ streaming: false, activeStages: [] });
        await refreshLive();
      }
    },
    [banner, patch, refreshLive],
  );

  // ---------------------------------------------------------------- public API

  const toggleDeploy = useCallback(() => {
    const s = stateRef.current;
    if (s.mode === "live") return void liveToggle();
    if (s.engine === "UNLOADED") void simDeploy();
    else if (s.engine === "READY") void simUnload();
  }, [liveToggle, simDeploy, simUnload]);

  const stream = useCallback(
    (prompt: string) => {
      const s = stateRef.current;
      if (!prompt.trim() || s.engine !== "READY" || s.streaming) return;
      if (s.mode === "live") void liveStream(prompt);
      else void simStream(prompt);
    },
    [liveStream, simStream],
  );

  const setMode = useCallback(
    (mode: Mode) => {
      runId.current++;
      liveAbort.current?.abort();
      if (mode === "live") {
        patch({ ...INITIAL, mode: "live", deviceLabel: "localhost:8000" });
        void refreshLive();
      } else {
        setState({ ...INITIAL });
      }
    },
    [patch, refreshLive],
  );

  return { state, toggleDeploy, stream, setMode };
}
