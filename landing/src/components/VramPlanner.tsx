import { useMemo, useState } from "react";
import { Reveal } from "./Reveal";

/**
 * Qwen3-0.6B geometry: 28 layers, 8 KV heads (GQA), head_dim 128, bfloat16.
 * KV bytes / token = 2 (K,V) × 28 × 8 × 128 × 2 B = 114,688 B = 112 KiB.
 */
const KV_MIB_PER_TOKEN = (2 * 28 * 8 * 128 * 2) / (1024 * 1024);
const WEIGHTS_MIB = 1137; // ~0.596B params × 2 bytes
const OVERHEAD_MIB = 420; // CUDA context, activations, allocator slack (estimate)

const GPUS = [
  { name: "Laptop GPU", detail: "4 GB", mib: 4096 },
  { name: "RTX 4060", detail: "8 GB", mib: 8192 },
  { name: "RTX 3060 / 4070", detail: "12 GB", mib: 12288 },
  { name: "RTX 4080 / 5070 Ti", detail: "16 GB", mib: 16384 },
  { name: "RTX 3090 / 4090", detail: "24 GB", mib: 24576 },
  { name: "Apple M-series", detail: "16 GB unified", mib: 10923 },
];

const CONTEXTS = [512, 1024, 2048, 4096, 8192, 16384, 32768];
const fmtGiB = (mib: number) => `${(mib / 1024).toFixed(2)} GiB`;

export function VramPlanner() {
  const [gpuIdx, setGpuIdx] = useState(1);
  const [ctxIdx, setCtxIdx] = useState(3);
  const [seqs, setSeqs] = useState(1);

  const gpu = GPUS[gpuIdx];
  const ctx = CONTEXTS[ctxIdx];

  const r = useMemo(() => {
    const kv = ctx * seqs * KV_MIB_PER_TOKEN;
    const used = WEIGHTS_MIB + OVERHEAD_MIB + kv;
    const free = Math.max(0, gpu.mib - WEIGHTS_MIB - OVERHEAD_MIB);
    const maxTokens = Math.floor(free / KV_MIB_PER_TOKEN);
    return {
      kv,
      used,
      fits: used <= gpu.mib,
      maxCtxPerSeq: Math.floor(maxTokens / seqs),
      pct: (v: number) => `${Math.min(100, (v / gpu.mib) * 100)}%`,
    };
  }, [ctx, seqs, gpu.mib]);

  return (
    <section className="section" id="planner">
      <div className="container">
        <Reveal>
          <div className="section-head">
            <span className="kicker">VRAM planner</span>
            <h2 className="section-title">Will it fit on your GPU?</h2>
            <p className="section-sub">
              Most of an inference server's memory goes to the KV cache. Pick your hardware, context length and number
              of concurrent sequences to see where every MiB goes. The math uses Qwen3-0.6B's real attention geometry.
            </p>
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="planner">
            <div className="card">
              <div className="field">
                <div className="field-label">Your hardware</div>
                <div className="gpu-options">
                  {GPUS.map((g, i) => (
                    <button key={g.name} className={`gpu-option ${i === gpuIdx ? "active" : ""}`} onClick={() => setGpuIdx(i)}>
                      <b>{g.detail}</b>
                      <span>{g.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="field">
                <div className="field-label">
                  Context length <span>{ctx.toLocaleString()} tokens</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={CONTEXTS.length - 1}
                  value={ctxIdx}
                  onChange={(e) => setCtxIdx(+e.target.value)}
                  aria-label="Context length"
                />
              </div>

              <div className="field">
                <div className="field-label">
                  Concurrent sequences <span>{seqs}</span>
                </div>
                <input type="range" min={1} max={32} value={seqs} onChange={(e) => setSeqs(+e.target.value)} aria-label="Concurrent sequences" />
                <p className="field-hint">
                  V1 serves one sequence at a time. More than one shows the headroom that V2's continuous batching will
                  use.
                </p>
              </div>
            </div>

            <div className="card">
              <div className="result-head">
                <h3>
                  {fmtGiB(r.used)} <span style={{ color: "var(--muted)", fontSize: "1rem" }}>of {fmtGiB(gpu.mib)}</span>
                </h3>
                <span className={`verdict ${r.fits ? "ok" : "bad"}`}>{r.fits ? "Fits comfortably" : "Out of memory"}</span>
              </div>

              <div className="stack" aria-label="VRAM breakdown">
                <div className="seg-weights" style={{ width: r.pct(WEIGHTS_MIB) }} />
                <div className="seg-overhead" style={{ width: r.pct(OVERHEAD_MIB) }} />
                <div className="seg-kv" style={{ width: r.pct(r.kv) }} />
              </div>

              <div className="legend">
                <div className="legend-item">
                  <i className="seg-weights" />
                  <div>
                    <b>{fmtGiB(WEIGHTS_MIB)}</b>
                    <span>Model weights (bfloat16)</span>
                  </div>
                </div>
                <div className="legend-item">
                  <i className="seg-overhead" />
                  <div>
                    <b>{fmtGiB(OVERHEAD_MIB)}</b>
                    <span>Runtime overhead (est.)</span>
                  </div>
                </div>
                <div className="legend-item">
                  <i className="seg-kv" />
                  <div>
                    <b>{fmtGiB(r.kv)}</b>
                    <span>KV cache · {(ctx * seqs).toLocaleString()} tokens</span>
                  </div>
                </div>
                <div className="legend-item">
                  <i style={{ background: "#f1f0f6" }} />
                  <div>
                    <b>{r.maxCtxPerSeq.toLocaleString()} tokens</b>
                    <span>Max context per sequence</span>
                  </div>
                </div>
              </div>

              <div className="formula">
                KV/token = 2 (K,V) × 28 layers × 8 kv_heads × 128 head_dim × 2 B = <b>112 KiB</b>
                <br />
                KV total = {ctx.toLocaleString()} ctx × {seqs} seq × 112 KiB = <b>{r.kv.toFixed(0)} MiB</b>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
