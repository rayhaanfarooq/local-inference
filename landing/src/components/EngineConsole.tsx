import { useEffect, useRef, useState } from "react";
import { useEngineConsole } from "../hooks/useEngineConsole";
import { PRESETS } from "../data/simulation";

const fmt = (v: number | null, d = 1) => (v == null ? "—" : v.toFixed(d));

export function EngineConsole() {
  const { state, toggleDeploy, stream, setMode } = useEngineConsole();
  const [prompt, setPrompt] = useState(PRESETS[0].prompt);
  const outRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (outRef.current) outRef.current.scrollTop = outRef.current.scrollHeight;
  }, [state.rendered]);

  const ready = state.engine === "READY";
  const memPct = Math.min(100, (state.vram.alloc / state.vram.total) * 100);
  const deployLabel =
    state.engine === "READY" ? "Unload" : state.engine === "LOADING" ? "Loading…" : "Deploy";

  return (
    <div className="console" aria-label="Interactive engine demo">
      <div className="console-top">
        <div className="console-left">
          <span className={`state state-${state.engine}`}>
            <i />
            {state.engine}
          </span>
          <span className="device">{state.deviceLabel}</span>
        </div>
        <div className="console-right">
          <div className="segmented" role="group" aria-label="Console mode">
            <button className={state.mode === "sim" ? "active" : ""} onClick={() => setMode("sim")}>
              Simulated
            </button>
            <button className={state.mode === "live" ? "active" : ""} onClick={() => setMode("live")}>
              Live
            </button>
          </div>
          <button
            className={`btn btn-sm ${ready ? "btn-ghost" : "btn-signal"}`}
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
          <div className="metric-label">Memory</div>
          <div className="metric-value">
            {state.vram.alloc.toFixed(0)}
            <small>MiB</small>
          </div>
          <div className="meter">
            <span style={{ width: `${memPct}%` }} />
          </div>
        </div>
        <div className="metric">
          <div className="metric-label">First token</div>
          <div className="metric-value">
            {fmt(state.ttft)}
            <small>ms</small>
          </div>
        </div>
        <div className="metric">
          <div className="metric-label">Per token</div>
          <div className="metric-value">
            {fmt(state.tpot, 2)}
            <small>ms</small>
          </div>
        </div>
        <div className="metric">
          <div className="metric-label">Speed</div>
          <div className="metric-value">
            {fmt(state.tps)}
            <small>tok/s</small>
          </div>
        </div>
      </div>

      <div className="stream-pane">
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
          <button type="submit" className="btn btn-signal btn-sm" disabled={!ready || state.streaming}>
            {state.streaming ? "Streaming…" : "Stream"}
          </button>
        </form>

        <div ref={outRef} className="output">
          {!state.rendered ? (
            <span className="placeholder">
              {ready ? "Ready. Stream a prompt." : "Deploy the model, then stream a reply."}
            </span>
          ) : (
            <>
              {state.rendered}
              {state.streaming && <span className="caret" />}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
