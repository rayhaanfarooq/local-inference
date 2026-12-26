import { useMemo, useState } from "react";
import { Reveal } from "./Reveal";

/**
 * Qwen3-0.6B geometry: 28 layers, 8 KV heads (GQA), head_dim 128, bfloat16.
 * KV bytes / token = 2 (K,V) × 28 × 8 × 128 × 2 B = 114,688 B = 112 KiB.
 */
const KV_MIB_PER_TOKEN = (2 * 28 * 8 * 128 * 2) / (1024 * 1024);
const WEIGHTS_MIB = 1137; // ~0.596B params × 2 bytes
const OVERHEAD_MIB = 420; // activations, allocator slack, runtime estimate
const USABLE_FRACTION = 2 / 3; // typical MPS recommended working set

const CHIPS = [
  { name: "MacBook Air", chip: "M2 · 8 GB", gb: 8 },
  { name: "MacBook Air", chip: "M3 · 16 GB", gb: 16 },
  { name: "MacBook Pro", chip: "M3 Pro · 18 GB", gb: 18 },
  { name: "MacBook Pro", chip: "M4 · 24 GB", gb: 24 },
  { name: "MacBook Pro", chip: "M4 Pro · 24 GB", gb: 24 },
  { name: "MacBook Pro", chip: "M4 Max · 36 GB", gb: 36 },
];

const CONTEXTS = [512, 1024, 2048, 4096, 8192, 16384, 32768];
const fmtGiB = (mib: number) => `${(mib / 1024).toFixed(2)} GiB`;
const usableMib = (gb: number) => Math.round(gb * 1024 * USABLE_FRACTION);

export function VramPlanner() {
  const [chipIdx, setChipIdx] = useState(1);
  const [ctxIdx, setCtxIdx] = useState(3);
  const [seqs, setSeqs] = useState(1);

  const chip = CHIPS[chipIdx];
  const ctx = CONTEXTS[ctxIdx];
  const budget = usableMib(chip.gb);

  const r = useMemo(() => {
    const kv = ctx * seqs * KV_MIB_PER_TOKEN;
    const used = WEIGHTS_MIB + OVERHEAD_MIB + kv;
    const free = Math.max(0, budget - WEIGHTS_MIB - OVERHEAD_MIB);
    const maxTokens = Math.floor(free / KV_MIB_PER_TOKEN);
    return {
      kv,
      used,
      fits: used <= budget,
      maxCtxPerSeq: Math.floor(maxTokens / seqs),
      pct: (v: number) => `${Math.min(100, (v / budget) * 100)}%`,
    };
  }, [ctx, seqs, budget]);

  return (
    <section className="section" id="planner">
      <div className="container">
        <Reveal>
          <div className="section-head">
            <span className="kicker">Memory planner</span>
            <h2 className="section-title">Will it fit in unified memory?</h2>
            <p className="section-sub">
              On an Apple M chip, the model, its working space, and its short-term notes all share one pool. Pick a
              Mac, a conversation length, and how many chats you want at once. The math uses Qwen3-0.6B&apos;s real
              attention layout.
            </p>
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="planner">
            <div className="card">
              <div className="field">
                <div className="field-label">Your Mac</div>
                <div className="chip-options">
                  {CHIPS.map((c, i) => (
                    <button
                      key={c.chip}
                      className={`chip-option ${i === chipIdx ? "active" : ""}`}
                      onClick={() => setChipIdx(i)}
                    >
                      <b>{c.chip}</b>
                      <span>
                        {c.name} · about {fmtGiB(usableMib(c.gb))} usable
                      </span>
                    </button>
                  ))}
                </div>
                <p className="coming-row">NVIDIA and other GPU memory planners are rolling out with that hardware support.</p>
              </div>

              <div className="field">
                <div className="field-label">
                  Conversation length <span>{ctx.toLocaleString()} tokens</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={CONTEXTS.length - 1}
                  value={ctxIdx}
                  onChange={(e) => setCtxIdx(+e.target.value)}
                  aria-label="Context length"
                />
                <p className="field-hint">A token is a small piece of text. Longer chats keep more notes in memory.</p>
              </div>

              <div className="field">
                <div className="field-label">
                  Chats at once <span>{seqs}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={32}
                  value={seqs}
                  onChange={(e) => setSeqs(+e.target.value)}
                  aria-label="Concurrent sequences"
                />
                <p className="field-hint">
                  V1 serves one chat at a time. Raising this number shows the headroom that continuous batching will
                  use in V2.
                </p>
              </div>
            </div>

            <div className="card">
              <div className="result-head">
                <h3>
                  {fmtGiB(r.used)}{" "}
                  <span style={{ color: "var(--muted)", fontSize: "1rem", fontWeight: 500 }}>
                    of {fmtGiB(budget)} usable
                  </span>
                </h3>
                <span className={`verdict ${r.fits ? "ok" : "bad"}`}>{r.fits ? "Fits comfortably" : "Out of memory"}</span>
              </div>

              <div className="stack" aria-label="Unified memory breakdown">
                <div className="seg-weights" style={{ width: r.pct(WEIGHTS_MIB) }} />
                <div className="seg-overhead" style={{ width: r.pct(OVERHEAD_MIB) }} />
                <div className="seg-kv" style={{ width: r.pct(r.kv) }} />
              </div>

              <div className="legend">
                <div className="legend-item">
                  <i className="seg-weights" />
                  <div>
                    <b>{fmtGiB(WEIGHTS_MIB)}</b>
                    <span>Model weights in bfloat16</span>
                  </div>
                </div>
                <div className="legend-item">
                  <i className="seg-overhead" />
                  <div>
                    <b>{fmtGiB(OVERHEAD_MIB)}</b>
                    <span>Runtime workspace, estimated</span>
                  </div>
                </div>
                <div className="legend-item">
                  <i className="seg-kv" />
                  <div>
                    <b>{fmtGiB(r.kv)}</b>
                    <span>Short-term notes · {(ctx * seqs).toLocaleString()} tokens</span>
                  </div>
                </div>
                <div className="legend-item">
                  <i style={{ background: "var(--bg-2)" }} />
                  <div>
                    <b>{r.maxCtxPerSeq.toLocaleString()} tokens</b>
                    <span>Longest chat that still fits</span>
                  </div>
                </div>
              </div>

              <div className="formula">
                Notes per token = 2 (K and V) × 28 layers × 8 KV heads × 128 values × 2 bytes = <b>112 KiB</b>
                <br />
                Notes total = {ctx.toLocaleString()} tokens × {seqs} chat{seqs === 1 ? "" : "s"} × 112 KiB ={" "}
                <b>{r.kv.toFixed(0)} MiB</b>
              </div>
              <p className="explain">
                Apple shares {chip.gb} GB between the whole Mac. PyTorch usually lets a model use about two-thirds of
                that pool, which is the budget shown here.
              </p>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
