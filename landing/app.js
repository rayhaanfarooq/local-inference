/* LocalInference Landing Page — Interactive Engine Simulator, Live Localhost Bridge & Code Tabs */

(() => {
  const CODE_SNIPPETS = {
    python: `from openai import OpenAI

# Point the official OpenAI SDK at your local daemon — zero API bills
client = OpenAI(
    base_url="http://localhost:8000/v1",
    api_key="local",  # any non-empty string
)

stream = client.chat.completions.create(
    model="Qwen/Qwen3-0.6B",
    messages=[
        {"role": "user", "content": "Write a binary search in Python."}
    ],
    temperature=0.7,
    stream=True,
    stream_options={"include_usage": True},
)

for chunk in stream:
    if chunk.choices and chunk.choices[0].delta.content:
        print(chunk.choices[0].delta.content, end="", flush=True)`,

    typescript: `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "http://localhost:8000/v1",
  apiKey: "local",
});

const stream = await client.chat.completions.create({
  model: "Qwen/Qwen3-0.6B",
  messages: [{ role: "user", content: "Summarize attention KV caching." }],
  stream: true,
});

for await (const chunk of stream) {
  process.stdout.write(chunk.choices[0]?.delta?.content ?? "");
}`,

    curl: `curl -N http://localhost:8000/v1/chat/completions \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "Qwen/Qwen3-0.6B",
    "messages": [
      {"role": "user", "content": "Give me 3 local LLM project ideas."}
    ],
    "temperature": 0.7,
    "max_tokens": 256,
    "stream": true
  }'`,

    lifecycle: `# 1. One-click deploy: load Qwen/Qwen3-0.6B (bfloat16) + 1-token warmup
curl -X POST http://localhost:8000/deploy \\
  -H "Content-Type: application/json" \\
  -d '{"model_id": "Qwen/Qwen3-0.6B"}'

# 2. Inspect live TTFT, TPOT, tok/s, and CUDA/MPS VRAM telemetry
curl -s http://localhost:8000/metrics | jq '{ttft_ms, tpot_ms, throughput, vram}'

# 3. Done coding? Free 100% of model VRAM immediately
curl -X POST http://localhost:8000/unload`,
  };

  const SIM_RESPONSES = [
    {
      match: "kv cach",
      tokens: [
        "• ", "Avoids ", "redundant ", "matrix ", "projections: ", "prior ", "token ",
        "Key ", "and ", "Value ", "tensors ", "stay ", "resident ", "in ", "GPU ",
        "memory ", "(past_key_values) ", "instead ", "of ", "recomputing ", "the ",
        "entire ", "prefix ", "at ", "every ", "step.\n",
        "• ", "Reduces ", "per-step ", "complexity: ", "each ", "decode ", "step ",
        "attends ", "with ", "a ", "single ", "1×d ", "query ", "vector, ", "turning ",
        "quadratic ", "O(T²) ", "re-evaluation ", "into ", "linear ", "O(T) ", "memory ",
        "reads.\n",
        "• ", "Unlocks ", "low ", "TPOT: ", "inside ", "LocalInference's ", "explicit ",
        "Engine.step() ", "loop, ", "KV ", "reuse ", "keeps ", "per-token ", "decode ",
        "latency ", "around ", "~6–7 ms ", "on ", "consumer ", "GPUs."
      ],
    },
    {
      match: "openai sdk",
      tokens: [
        "```python\n",
        "from ", "openai ", "import ", "OpenAI\n\n",
        "client ", "= ", "OpenAI(base_url=\"http://localhost:8000/v1\", ", "api_key=\"local\")\n",
        "for ", "chunk ", "in ", "client.chat.completions.create(\n",
        "    model=\"Qwen/Qwen3-0.6B\",\n",
        "    messages=[{\"role\": \"user\", \"content\": \"Hello!\"}],\n",
        "    stream=True,\n",
        "):\n",
        "    print(chunk.choices[0].delta.content ", "or ", "\"\", ", "end=\"\")\n",
        "```"
      ],
    },
    {
      match: "unload",
      tokens: [
        "When ", "POST ", "/unload ", "is ", "called:\n",
        "1. ", "Admissions ", "halt ", "immediately ", "(state → UNLOADED) ", "and ",
        "any ", "in-flight ", "or ", "queued ", "SSE ", "streams ", "receive ", "a ",
        "clean ", "cancellation ", "sentinel.\n",
        "2. ", "Teardown ", "is ", "enqueued ", "onto ", "the ", "same ", "1-thread ",
        "GPU ", "executor, ", "guaranteeing ", "active ", "forward ", "kernels ", "finish ",
        "before ", "weights ", "and ", "KV ", "tensors ", "are ", "deleted.\n",
        "3. ", "gc.collect() ", "and ", "torch.cuda.empty_cache() ", "/ ",
        "torch.mps.empty_cache() ", "flush ", "allocator ", "pools ", "so ", "VRAM ",
        "returns ", "to ", "0 MiB."
      ],
    },
  ];

  function buildFallbackTokens(prompt) {
    const clean = prompt.slice(0, 64);
    const text =
      `Streaming direct response (enable_thinking=False) from Qwen/Qwen3-0.6B for "${clean}":\n` +
      `• Request admitted via FastAPI -> asyncio.Queue -> PyTorchEngine.step().\n` +
      `• Prefill cached prompt K/V tensors; autoregressive decode running in native bfloat16.\n` +
      `• Zero external API calls — 100% local execution.`;
    return text.match(/\S+\s*/g) || [text];
  }

  // -------------------------------------------------------------------------
  // Code Tabs & Clipboard Helpers
  // -------------------------------------------------------------------------
  const codeContentEl = document.getElementById("code-tab-content");
  const codeTabs = document.querySelectorAll(".code-tab");
  const copyCodeTabBtn = document.getElementById("copy-code-tab-btn");
  let activeCodeTab = "python";

  function renderCodeTab(tabKey) {
    activeCodeTab = tabKey;
    if (codeContentEl) {
      codeContentEl.textContent = CODE_SNIPPETS[tabKey] || "";
    }
    codeTabs.forEach((btn) => {
      const isMatch = btn.dataset.tab === tabKey;
      btn.classList.toggle("active", isMatch);
      btn.setAttribute("aria-selected", String(isMatch));
    });
  }

  codeTabs.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.tab) renderCodeTab(btn.dataset.tab);
    });
  });
  renderCodeTab("python");

  async function copyWithFeedback(button, text) {
    try {
      await navigator.clipboard.writeText(text);
      const prev = button.textContent;
      button.textContent = "Copied ✓";
      setTimeout(() => {
        button.textContent = prev;
      }, 1500);
    } catch {
      button.textContent = "Press ⌘C";
    }
  }

  if (copyCodeTabBtn) {
    copyCodeTabBtn.addEventListener("click", () => {
      copyWithFeedback(copyCodeTabBtn, CODE_SNIPPETS[activeCodeTab] || "");
    });
  }

  document.querySelectorAll("[data-copy-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = document.getElementById(btn.getAttribute("data-copy-target"));
      if (target) copyWithFeedback(btn, target.textContent.trim());
    });
  });

  // -------------------------------------------------------------------------
  // Interactive Console (Sim + Live localhost:8000 Bridge)
  // -------------------------------------------------------------------------
  const els = {
    modeSimBtn: document.getElementById("mode-sim-btn"),
    modeLiveBtn: document.getElementById("mode-live-btn"),
    stateBadge: document.getElementById("sim-state-badge"),
    stateText: document.getElementById("sim-state-text"),
    deviceLabel: document.getElementById("sim-device-label"),
    timingChip: document.getElementById("sim-timing-chip"),
    deployBtn: document.getElementById("sim-deploy-btn"),
    banner: document.getElementById("sim-banner"),
    vramVal: document.getElementById("sim-vram-val"),
    vramFill: document.getElementById("sim-vram-fill"),
    vramSub: document.getElementById("sim-vram-sub"),
    ttftVal: document.getElementById("sim-ttft-val"),
    ttftSub: document.getElementById("sim-ttft-sub"),
    tpotVal: document.getElementById("sim-tpot-val"),
    tpotSub: document.getElementById("sim-tpot-sub"),
    tpsVal: document.getElementById("sim-tps-val"),
    tpsSub: document.getElementById("sim-tps-sub"),
    viewTextBtn: document.getElementById("view-text-btn"),
    viewSseBtn: document.getElementById("view-sse-btn"),
    promptInput: document.getElementById("sim-prompt-input"),
    streamBtn: document.getElementById("sim-stream-btn"),
    output: document.getElementById("sim-output"),
    stepCounter: document.getElementById("pipeline-step-counter"),
    stageHttp: document.getElementById("stage-http"),
    stageQueue: document.getElementById("stage-queue"),
    stageStep: document.getElementById("stage-step"),
    stageGpu: document.getElementById("stage-gpu"),
  };

  const LOCAL_API = "http://localhost:8000";

  const sim = {
    mode: "sim", // "sim" | "live"
    state: "UNLOADED", // "UNLOADED" | "LOADING" | "READY"
    streaming: false,
    viewMode: "text", // "text" | "sse"
    renderedBuffer: "",
    sseFrames: [],
    completedCount: 0,
    totalTokens: 0,
    abortToken: { cancelled: false },
    liveAbort: null,
  };

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function setBanner(msg, kind = "") {
    els.banner.textContent = msg;
    els.banner.className = kind ? `console-banner ${kind}` : "console-banner";
  }

  function setStages(activeIds = [], readyAll = false) {
    const map = {
      http: els.stageHttp,
      queue: els.stageQueue,
      step: els.stageStep,
      gpu: els.stageGpu,
    };
    Object.entries(map).forEach(([key, node]) => {
      node.classList.toggle("is-active", activeIds.includes(key));
      node.classList.toggle("is-ready", readyAll && !activeIds.includes(key));
    });
  }

  function syncStateUI() {
    els.stateText.textContent = sim.state;
    els.stateBadge.className = `state-pill state-${sim.state.toLowerCase()}`;

    if (sim.state === "READY") {
      els.deployBtn.textContent = "Unload Model";
      els.deployBtn.classList.add("is-unload");
      els.deployBtn.disabled = false;
      els.streamBtn.disabled = sim.streaming;
      els.streamBtn.textContent = sim.streaming ? "Streaming..." : "Stream";
    } else if (sim.state === "LOADING") {
      els.deployBtn.textContent = "Loading Weights...";
      els.deployBtn.classList.remove("is-unload");
      els.deployBtn.disabled = true;
      els.streamBtn.disabled = true;
    } else {
      els.deployBtn.textContent = "⚡ 1-Click Deploy";
      els.deployBtn.classList.remove("is-unload");
      els.deployBtn.disabled = false;
      els.streamBtn.disabled = true;
      els.streamBtn.textContent = "Stream";
    }
  }

  function renderOutputPane(showCursor = false) {
    if (!sim.renderedBuffer && sim.sseFrames.length === 0) {
      els.output.innerHTML =
        sim.state === "READY"
          ? '<span class="placeholder-text">// Engine READY. Click "Stream" to execute POST /v1/chat/completions through Engine.step().</span>'
          : '<span class="placeholder-text">// Deploy the model above, then click Stream to watch token-by-token generation and live telemetry.</span>';
      return;
    }

    const content =
      sim.viewMode === "sse"
        ? sim.sseFrames.slice(-14).join("\n")
        : sim.renderedBuffer;

    els.output.textContent = content;
    if (showCursor) {
      const cursor = document.createElement("span");
      cursor.className = "stream-cursor";
      els.output.appendChild(cursor);
    }
    els.output.scrollTop = els.output.scrollHeight;
  }

  function setVramReadout(allocMb, resMb, peakMb, totalMb = 8192) {
    els.vramVal.textContent = allocMb.toFixed(1);
    const pct = Math.min(100, Math.max(0, (allocMb / totalMb) * 100));
    els.vramFill.style.width = `${pct}%`;
    els.vramSub.textContent = `res: ${resMb.toFixed(1)} MiB · peak: ${peakMb.toFixed(1)} MiB`;
  }

  // -- Simulated Lifecycle & Step Loop -------------------------------------

  async function runSimulatedDeploy() {
    sim.state = "LOADING";
    syncStateUI();
    setStages(["gpu"]);
    els.stepCounter.textContent = "loading bfloat16 weights...";
    setBanner(
      "POST /deploy → Loading AutoModelForCausalLM('Qwen/Qwen3-0.6B', dtype=torch.bfloat16)...",
      "warn"
    );

    const steps = [240.0, 560.0, 910.0, 1184.4];
    for (const mb of steps) {
      await sleep(170);
      setVramReadout(mb, mb + 64.0, mb);
    }

    els.stepCounter.textContent = "1-token warmup pass...";
    setStages(["step", "gpu"]);
    setBanner("Running 1-token warmup forward pass + sync_device() to initialize GPU kernels...", "warn");
    await sleep(240);

    sim.state = "READY";
    els.timingChip.textContent = "load: 894 ms · warmup: 14.2 ms";
    els.stepCounter.textContent = "READY · queue_depth=0";
    setStages([], true);
    setBanner(
      "Model 'Qwen/Qwen3-0.6B' READY on accelerator (1,184.4 MiB bfloat16). Click Stream to run inference.",
      "ok"
    );
    syncStateUI();
    renderOutputPane(false);
  }

  async function runSimulatedUnload() {
    sim.abortToken.cancelled = true;
    sim.streaming = false;
    setStages(["gpu"]);
    els.stepCounter.textContent = "gc.collect() + empty_cache()";
    setBanner("POST /unload → Deleting model & KV references, running GC, and clearing GPU cache...", "warn");
    await sleep(220);

    sim.state = "UNLOADED";
    sim.renderedBuffer = "";
    sim.sseFrames = [];
    setVramReadout(0.0, 0.0, 0.0);
    els.timingChip.textContent = "load: — · warmup: —";
    els.stepCounter.textContent = "idle · 0.0 MiB";
    setStages([]);
    setBanner("Model unloaded and accelerator cache flushed — 0.0 MiB VRAM pinned.", "ok");
    syncStateUI();
    renderOutputPane(false);
  }

  async function runSimulatedStream() {
    const prompt = els.promptInput.value.trim();
    if (!prompt || sim.state !== "READY" || sim.streaming) return;

    const tokenGuard = { cancelled: false };
    sim.abortToken = tokenGuard;
    sim.streaming = true;
    sim.renderedBuffer = "";
    sim.sseFrames = [];
    syncStateUI();

    const lower = prompt.toLowerCase();
    const matched = SIM_RESPONSES.find((item) => lower.includes(item.match));
    const tokens = matched ? matched.tokens : buildFallbackTokens(prompt);

    const reqId = `chatcmpl-${Math.random().toString(16).slice(2, 14)}`;
    const created = Math.floor(Date.now() / 1000);

    // Stage 1 & 2: HTTP -> asyncio.Queue
    setStages(["http", "queue"], true);
    els.stepCounter.textContent = "enqueue EngineRequest";
    setBanner(`POST /v1/chat/completions (${reqId}) → queued into asyncio.Queue`, "");
    await sleep(85);
    if (tokenGuard.cancelled) return;

    // Stage 3 & 4: Prefill pass
    setStages(["step", "gpu"], true);
    els.stepCounter.textContent = "step() #1 · prefill";
    await sleep(110);
    if (tokenGuard.cancelled) return;

    const ttft = (17.4 + Math.random() * 4.8).toFixed(1);
    els.ttftVal.textContent = ttft;
    els.ttftSub.textContent = `req: ${reqId.slice(0, 13)}`;

    sim.sseFrames.push(
      `data: ${JSON.stringify({
        id: reqId,
        object: "chat.completion.chunk",
        created,
        model: "Qwen/Qwen3-0.6B",
        choices: [{ index: 0, delta: { role: "assistant", content: "" }, finish_reason: null }],
      })}`
    );

    const decodeStart = performance.now();

    for (let i = 0; i < tokens.length; i += 1) {
      if (tokenGuard.cancelled) return;
      const piece = tokens[i];
      sim.renderedBuffer += piece;
      sim.sseFrames.push(
        `data: ${JSON.stringify({
          id: reqId,
          object: "chat.completion.chunk",
          created,
          model: "Qwen/Qwen3-0.6B",
          choices: [{ index: 0, delta: { content: piece }, finish_reason: null }],
        })}`
      );

      // Alternate stage highlights to visualize step() -> SSE chunk emission
      setStages(i % 2 === 0 ? ["step", "gpu"] : ["http", "step"], true);
      els.stepCounter.textContent = `step() #${i + 1} · KV decode`;

      // KV cache slight growth during sequence generation
      const kvMb = 1184.4 + (i + 1) * 0.14;
      setVramReadout(kvMb, 1248.0, kvMb);

      if (i > 0) {
        const elapsedMs = Math.max(1, (i * 6.7) + (Math.random() * 0.8));
        const tpot = elapsedMs / i;
        const tps = 1000.0 / tpot;
        els.tpotVal.textContent = tpot.toFixed(2);
        els.tpsVal.textContent = tps.toFixed(1);
      }

      renderOutputPane(true);
      await sleep(28);
    }

    const wallDecodeS = Math.max(0.05, (performance.now() - decodeStart) / 1000);
    void wallDecodeS;

    sim.sseFrames.push(
      `data: ${JSON.stringify({
        id: reqId,
        object: "chat.completion.chunk",
        created,
        model: "Qwen/Qwen3-0.6B",
        choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
      })}`
    );
    sim.sseFrames.push("data: [DONE]");

    sim.completedCount += 1;
    sim.totalTokens += tokens.length;
    els.tpsSub.textContent = `completed: ${sim.completedCount} · tokens: ${sim.totalTokens}`;

    sim.streaming = false;
    setStages([], true);
    els.stepCounter.textContent = `done · ${tokens.length} tokens`;
    setBanner(
      `Completed ${reqId}: ${tokens.length} tokens streamed (TTFT ${ttft} ms, TPOT ${els.tpotVal.textContent} ms/tok).`,
      "ok"
    );
    syncStateUI();
    renderOutputPane(false);
  }

  // -- Live localhost:8000 Bridge ------------------------------------------

  async function refreshLiveDaemon() {
    try {
      const [stRes, mRes] = await Promise.all([
        fetch(`${LOCAL_API}/status`),
        fetch(`${LOCAL_API}/metrics`),
      ]);
      if (!stRes.ok || !mRes.ok) throw new Error("Non-200 status");
      const st = await stRes.json();
      const m = await mRes.json();

      sim.state = st.state;
      els.deviceLabel.textContent = `${st.device.device_name} · ${st.device.dtype} · ${st.model_id || "Qwen/Qwen3-0.6B"}`;
      els.timingChip.textContent =
        st.load_time_ms !== null
          ? `load: ${Math.round(st.load_time_ms)} ms · warmup: ${st.warmup_time_ms} ms`
          : "load: — · warmup: —";

      setVramReadout(
        m.vram.allocated_mb || 0,
        m.vram.reserved_mb || 0,
        m.vram.peak_allocated_mb || 0,
        m.vram.total_mb || 8192
      );
      els.ttftVal.textContent = m.ttft_ms.last_ms !== null ? m.ttft_ms.last_ms.toFixed(1) : "—";
      els.tpotVal.textContent = m.tpot_ms.last_ms !== null ? m.tpot_ms.last_ms.toFixed(2) : "—";
      els.tpsVal.textContent =
        m.throughput.last_tokens_per_sec !== null
          ? m.throughput.last_tokens_per_sec.toFixed(1)
          : "—";
      els.tpsSub.textContent = `completed: ${m.requests.completed_requests} · tokens: ${m.requests.total_generated_tokens}`;

      setStages([], st.state === "READY");
      syncStateUI();
      setBanner(`Connected to live LocalInference daemon at ${LOCAL_API} (${st.state}).`, "ok");
      return true;
    } catch {
      setBanner(
        "No live daemon detected on http://localhost:8000. Run `uvicorn server:app --port 8000` inside engine/, or use Interactive Sim.",
        "err"
      );
      return false;
    }
  }

  async function runLiveToggle() {
    if (sim.state === "UNLOADED") {
      sim.state = "LOADING";
      syncStateUI();
      setStages(["gpu"]);
      setBanner("Calling live POST http://localhost:8000/deploy ...", "warn");
      try {
        const res = await fetch(`${LOCAL_API}/deploy`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model_id: "Qwen/Qwen3-0.6B" }),
        });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error?.message || "Deploy failed");
        }
        await refreshLiveDaemon();
      } catch (err) {
        sim.state = "UNLOADED";
        syncStateUI();
        setBanner(`Live deploy failed: ${err.message}`, "err");
      }
    } else if (sim.state === "READY") {
      if (sim.liveAbort) sim.liveAbort.abort();
      setBanner("Calling live POST http://localhost:8000/unload ...", "warn");
      try {
        await fetch(`${LOCAL_API}/unload`, { method: "POST" });
        sim.renderedBuffer = "";
        sim.sseFrames = [];
        renderOutputPane(false);
        await refreshLiveDaemon();
      } catch (err) {
        setBanner(`Live unload failed: ${err.message}`, "err");
      }
    }
  }

  async function runLiveStream() {
    const prompt = els.promptInput.value.trim();
    if (!prompt || sim.state !== "READY" || sim.streaming) return;

    sim.streaming = true;
    sim.renderedBuffer = "";
    sim.sseFrames = [];
    sim.liveAbort = new AbortController();
    syncStateUI();
    setStages(["http", "queue", "step", "gpu"], true);

    try {
      const res = await fetch(`${LOCAL_API}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: sim.liveAbort.signal,
        body: JSON.stringify({
          model: "Qwen/Qwen3-0.6B",
          messages: [{ role: "user", content: prompt }],
          max_tokens: 256,
          temperature: 0.7,
          stream: true,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let tokIdx = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          sim.sseFrames.push(trimmed);
          const payload = trimmed.slice(5).trim();
          if (payload === "[DONE]") break;
          const parsed = JSON.parse(payload);
          const piece = parsed.choices?.[0]?.delta?.content;
          if (piece) {
            tokIdx += 1;
            sim.renderedBuffer += piece;
            els.stepCounter.textContent = `live step() #${tokIdx}`;
            renderOutputPane(true);
          }
        }
      }
    } catch (err) {
      if (err.name !== "AbortError") {
        setBanner(`Live stream error: ${err.message}`, "err");
      }
    } finally {
      sim.streaming = false;
      sim.liveAbort = null;
      syncStateUI();
      renderOutputPane(false);
      await refreshLiveDaemon();
    }
  }

  // -- Event Listeners -----------------------------------------------------

  els.deployBtn.addEventListener("click", () => {
    if (sim.mode === "live") {
      runLiveToggle();
      return;
    }
    if (sim.state === "UNLOADED") {
      runSimulatedDeploy();
    } else if (sim.state === "READY") {
      runSimulatedUnload();
    }
  });

  els.streamBtn.addEventListener("click", () => {
    if (sim.mode === "live") {
      runLiveStream();
    } else {
      runSimulatedStream();
    }
  });

  els.promptInput.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !els.streamBtn.disabled) {
      els.streamBtn.click();
    }
  });

  document.querySelectorAll(".preset-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.querySelectorAll(".preset-chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      els.promptInput.value = chip.dataset.prompt || "";
      if (sim.state === "READY" && !sim.streaming) {
        els.streamBtn.click();
      }
    });
  });

  els.viewTextBtn.addEventListener("click", () => {
    sim.viewMode = "text";
    els.viewTextBtn.classList.add("active");
    els.viewSseBtn.classList.remove("active");
    renderOutputPane(sim.streaming);
  });

  els.viewSseBtn.addEventListener("click", () => {
    sim.viewMode = "sse";
    els.viewSseBtn.classList.add("active");
    els.viewTextBtn.classList.remove("active");
    renderOutputPane(sim.streaming);
  });

  els.modeSimBtn.addEventListener("click", () => {
    sim.mode = "sim";
    els.modeSimBtn.classList.add("active");
    els.modeLiveBtn.classList.remove("active");
    els.deviceLabel.textContent = "Apple MPS / CUDA Auto · bfloat16 · Qwen/Qwen3-0.6B";
    setBanner(
      sim.state === "READY"
        ? "Interactive Simulation READY. Click Stream or Unload Model."
        : "Interactive Simulation mode active. Click “1-Click Deploy” to simulate the engine lifecycle.",
      ""
    );
    syncStateUI();
  });

  els.modeLiveBtn.addEventListener("click", async () => {
    sim.mode = "live";
    els.modeLiveBtn.classList.add("active");
    els.modeSimBtn.classList.remove("active");
    await refreshLiveDaemon();
  });
})();
