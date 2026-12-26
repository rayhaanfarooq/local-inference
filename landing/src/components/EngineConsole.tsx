import { useEffect, useRef, useState } from "react";
import { useEngineConsole, type StageId } from "../hooks/useEngineConsole";
import { PRESETS } from "../data/simulation";
import { Reveal } from "./Reveal";

const STAGES: { id: StageId; title: string; body: string }[] = [
  {
    id: "http",
    title: "HTTP door",
    body: "FastAPI checks the OpenAI request shape and streams each new word back. This layer never touches the model.",
  },
  {
    id: "queue",
    title: "Waiting line",
    body: "Requests sit in an asyncio.Queue. If you close the tab, the waiting request is cancelled right away.",
  },
  {
    id: "step",
    title: "One step at a time",
    body: "PyTorchEngine.step() reads the prompt once, then writes one new token using the notes it already stored.",
  },
  {
    id: "gpu",
    title: "Apple M worker",
    body: "A single worker thread keeps the chip context stable, times each step, and clears memory on unload.",
  },
];

const fmt = (v: number | null, d = 1) => (v == null ? "—" : v.toFixed(d));

export function EngineConsole() {
  const { state, toggleDeploy, stream, setMode } = useEngineConsole();
  const [prompt, setPrompt] = useState(PRESETS[0].prompt);
  const [view, setView] = useState<"text" | "sse">("text");
  const outRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (outRef.current) outRef.current.scrollTop = outRef.current.scrollHeight;
  }, [state.rendered, state.sseFrames.length, view]);

  const ready = state.engine === "READY";
  const memPct = Math.min(100, (state.vram.alloc / state.vram.total) * 100);
  const hasOutput = state.rendered || state.sseFrames.length > 0;

  const deployLabel =
    state.engine === "READY" ? "Unload model" : state.engine === "LOADING" ? "Loading…" : "Deploy model";

  return (
    <section className="section section-soft" id="demo">
      <div className="container">
        <Reveal>
          <div className="section-head">
            <span className="kicker">Interactive demo</span>
            <h2 className="section-title">Watch a request move through the engine.</h2>
            <p className="section-sub">
              Deploy the model, stream a reply, and see each stage light up. The numbers below are the same telemetry
              the daemon reports: first-word time, next-word time, speed, and unified memory. If the real server is
              already running on your Mac, switch to <strong>Live</strong>.
            </p>
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="console">
            <div className="console-top">
              <div className="console-left">
                <span className={`state state-${state.engine}`}>
                  <i />
                  {state.engine}
                </span>
                <span className="device">{state.deviceLabel}</span>
              </div>
              <div className="console-right">
                <span className="timing">{state.timing}</span>
                <div className="segmented" role="group" aria-label="Console mode">
                  <button className={state.mode === "sim" ? "active" : ""} onClick={() => setMode("sim")}>
                    Simulated
                  </button>
                  <button className={state.mode === "live" ? "active" : ""} onClick={() => setMode("live")}>
                    Live · localhost:8000
                  </button>
                </div>
                <button
                  className={`btn btn-sm ${ready ? "btn-danger" : "btn-primary"}`}
                  onClick={toggleDeploy}
                  disabled={state.engine === "LOADING"}
                >
                  {deployLabel}
                </button>
              </div>
            </div>

            <div className={`banner banner-${state.banner.kind}`} role="status">
              {state.banner.text}
            </div>

            <div className="metrics">
              <div className="metric">
                <div className="metric-label">Unified memory</div>
                <div className="metric-value">
                  {state.vram.alloc.toFixed(1)}
                  <small>MiB</small>
                </div>
                <div className="meter">
                  <span style={{ width: `${memPct}%` }} />
                </div>
              </div>
              <div className="metric">
                <div className="metric-label">Time to first word</div>
                <div className="metric-value">
                  {fmt(state.ttft)}
                  <small>ms</small>
                </div>
                <div className="metric-sub">TTFT · prompt read + chip sync</div>
              </div>
              <div className="metric">
                <div className="metric-label">Time per next word</div>
                <div className="metric-value">
                  {fmt(state.tpot, 2)}
                  <small>ms</small>
                </div>
                <div className="metric-sub">TPOT · one cached decode step</div>
              </div>
              <div className="metric">
                <div className="metric-label">Speed</div>
                <div className="metric-value">
                  {fmt(state.tps)}
                  <small>tok/s</small>
                </div>
                <div className="metric-sub">
                  {state.completed} requests · {state.totalTokens} tokens
                </div>
              </div>
            </div>

            <div className="console-body">
              <div className="stream-pane">
                <div className="pane-head">
                  <code>POST /v1/chat/completions</code>
                  <div className="segmented">
                    <button className={view === "text" ? "active" : ""} onClick={() => setView("text")}>
                      Rendered
                    </button>
                    <button className={view === "sse" ? "active" : ""} onClick={() => setView("sse")}>
                      Raw SSE
                    </button>
                  </div>
                </div>

                <div className="chips">
                  {PRESETS.map((p) => (
                    <button
                      key={p.label}
                      className={`chip ${prompt === p.prompt ? "active" : ""}`}
                      onClick={() => {
                        setPrompt(p.prompt);
                        stream(p.prompt);
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <form
                  className="prompt-row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    stream(prompt);
                  }}
                >
                  <input value={prompt} onChange={(e) => setPrompt(e.target.value)} aria-label="Prompt" />
                  <button type="submit" className="btn btn-primary btn-sm" disabled={!ready || state.streaming}>
                    {state.streaming ? "Streaming…" : "Stream"}
                  </button>
                </form>

                <div ref={outRef} className={`output ${view === "sse" ? "mono" : ""}`}>
                  {!hasOutput ? (
                    <span className="placeholder">
                      {ready
                        ? "Ready. Click Stream, or pick one of the prompts above."
                        : "Deploy the model to start streaming tokens."}
                    </span>
                  ) : view === "sse" ? (
                    state.sseFrames.slice(-16).join("\n\n")
                  ) : (
                    <>
                      {state.rendered}
                      {state.streaming && <span className="caret" />}
                    </>
                  )}
                </div>
              </div>

              <div className="pipeline-pane">
                <div className="pane-head">
                  <span>Request path</span>
                  <code>{state.stepLabel}</code>
                </div>
                <ol className="stages">
                  {STAGES.map((s, i) => {
                    const active = state.activeStages.includes(s.id);
                    return (
                      <li key={s.id} className={`stage ${active ? "active" : ready ? "ready" : ""}`}>
                        <span className="stage-num">{i + 1}</span>
                        <div>
                          <strong>{s.title}</strong>
                          <p>{s.body}</p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
