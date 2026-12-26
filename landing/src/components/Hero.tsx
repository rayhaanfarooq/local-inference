import { useEffect, useState } from "react";
import { Check } from "./Icons";
import { AUTHOR_NAME, AUTHOR_URL, REPO_URL } from "../data/links";

type TermLine = { kind: "cmd" | "ok" | "dim"; text: string };

const TERMINAL_SCRIPT: TermLine[] = [
  { kind: "cmd", text: "git clone github.com/rayhaanfarooq/local-inference" },
  { kind: "cmd", text: "cd local-inference/engine && pip install -r requirements.txt" },
  { kind: "cmd", text: "uvicorn server:app --port 8000" },
  { kind: "dim", text: "LocalInference daemon started (device=cuda, dtype=bfloat16)" },
  { kind: "cmd", text: "curl -X POST localhost:8000/deploy" },
  { kind: "ok", text: "✓ Qwen/Qwen3-0.6B READY · load 894 ms · warmup 14 ms" },
];

/** Types the quickstart script out line-by-line, like a real shell session. */
function useTypedScript(script: TermLine[]) {
  const [lineIdx, setLineIdx] = useState(0);
  const [charIdx, setCharIdx] = useState(0);

  useEffect(() => {
    if (lineIdx >= script.length) return;
    const line = script[lineIdx];
    const isCmd = line.kind === "cmd";

    if (!isCmd) {
      const t = setTimeout(() => {
        setLineIdx((i) => i + 1);
        setCharIdx(0);
      }, 420);
      return () => clearTimeout(t);
    }

    if (charIdx < line.text.length) {
      const t = setTimeout(() => setCharIdx((c) => c + 1), 22);
      return () => clearTimeout(t);
    }

    const t = setTimeout(() => {
      setLineIdx((i) => i + 1);
      setCharIdx(0);
    }, 360);
    return () => clearTimeout(t);
  }, [lineIdx, charIdx, script]);

  return { lineIdx, charIdx };
}

function HeroArt() {
  return (
    <svg className="hero-art" viewBox="0 0 560 470" role="img" aria-label="A hot air balloon carrying a GPU chip above the clouds">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ece6ff" />
          <stop offset="0.6" stopColor="#f7f2ff" />
          <stop offset="1" stopColor="#fff1e6" />
        </linearGradient>
        <linearGradient id="env" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8a6bff" />
          <stop offset="1" stopColor="#5a37f0" />
        </linearGradient>
      </defs>

      <rect width="560" height="470" fill="url(#sky)" />
      <circle cx="455" cy="92" r="40" fill="#ffd46b" opacity="0.9" />
      <circle cx="455" cy="92" r="58" fill="#ffd46b" opacity="0.22" />

      <g className="cloud-a" fill="#fff">
        <ellipse cx="110" cy="110" rx="54" ry="20" />
        <ellipse cx="140" cy="96" rx="34" ry="22" />
        <ellipse cx="86" cy="100" rx="26" ry="16" />
      </g>
      <g className="cloud-b" fill="#fff" opacity="0.95">
        <ellipse cx="430" cy="250" rx="62" ry="20" />
        <ellipse cx="458" cy="236" rx="36" ry="22" />
        <ellipse cx="404" cy="240" rx="26" ry="15" />
      </g>

      {/* Floating tokens rising from the balloon */}
      <g fontFamily="JetBrains Mono, monospace" fontSize="12" fontWeight="600">
        {[
          { x: 150, y: 250, t: "tok/s", d: "0s", c: "#3a8dff" },
          { x: 372, y: 170, t: "TTFT", d: "1.6s", c: "#1fb67f" },
          { x: 120, y: 330, t: "KV cache", d: "3.1s", c: "#f07a42" },
          { x: 388, y: 330, t: "bf16", d: "2.3s", c: "#6d4aff" },
        ].map((k) => (
          <g key={k.t} className="float-token" style={{ animationDelay: k.d }}>
            <rect x={k.x - 8} y={k.y - 15} width={k.t.length * 8 + 16} height="22" rx="11" fill="#fff" />
            <text x={k.x} y={k.y} fill={k.c}>
              {k.t}
            </text>
          </g>
        ))}
      </g>

      {/* Balloon */}
      <g className="balloon">
        <path d="M280 52c-66 0-108 48-108 104 0 58 52 98 84 136h48c32-38 84-78 84-136 0-56-42-104-108-104Z" fill="url(#env)" />
        <path d="M280 52c-26 0-44 48-44 104 0 58 22 98 34 136h20c12-38 34-78 34-136 0-56-18-104-44-104Z" fill="#ff9b6b" />
        <path d="M280 52c-10 0-16 48-16 104 0 58 8 98 12 136h8c4-38 12-78 12-136 0-56-6-104-16-104Z" fill="#fff" opacity="0.9" />
        <path d="M287 120 268 150h14l-4 26 22-33h-15l2-23Z" fill="#6d4aff" />
        <path d="M258 292 266 324M302 292 294 324" stroke="#47426a" strokeWidth="2" />
        <rect x="256" y="324" width="48" height="36" rx="8" fill="#1b1638" />
        <rect x="266" y="333" width="28" height="18" rx="3" fill="#6d4aff" />
        {[0, 1, 2].map((i) => (
          <g key={i} fill="#9b97b3">
            <rect x={250} y={331 + i * 9} width="6" height="3" rx="1" />
            <rect x={304} y={331 + i * 9} width="6" height="3" rx="1" />
          </g>
        ))}
      </g>

      {/* Ground hills */}
      <path d="M0 420c80-40 170-44 260-20s180 30 300-10v80H0Z" fill="#dcd2ff" />
      <path d="M0 440c110-30 220-20 320 0s170 10 240-10v40H0Z" fill="#c9bbff" />

      <g transform="translate(372 392)">
        <rect width="166" height="30" rx="15" fill="#fff" />
        <circle cx="18" cy="15" r="5" fill="#1fb67f" />
        <text x="32" y="19.5" fontFamily="JetBrains Mono, monospace" fontSize="11.5" fontWeight="600" fill="#1b1638">
          localhost:8000/v1
        </text>
      </g>
    </svg>
  );
}

export function Hero() {
  const { lineIdx, charIdx } = useTypedScript(TERMINAL_SCRIPT);

  return (
    <section className="hero" id="top">
      <div className="container hero-grid">
        <div>
          <span className="pill">
            <span className="pill-tag">Open source</span>
            Made by{" "}
            <a href={AUTHOR_URL} target="_blank" rel="noopener noreferrer">
              {AUTHOR_NAME}
            </a>
          </span>

          <h1>
            Free local LLMs for your projects, <em>one click</em> away.
          </h1>

          <p className="hero-lead">
            LocalInference turns your own GPU into an OpenAI-compatible API. Click Deploy, point your SDK at{" "}
            <code>localhost:8000/v1</code>, and build. You don't need API keys, you don't pay per token, and your data
            never leaves your machine.
          </p>

          <div className="hero-ctas">
            <a href="#demo" className="btn btn-primary">
              Try the live demo
            </a>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="btn btn-outline">
              Read the source →
            </a>
          </div>

          <div className="hero-proof">
            {["CUDA · Apple MPS · CPU", "Streams over SSE", "MIT licensed"].map((t) => (
              <span key={t}>
                <Check width={16} height={16} />
                {t}
              </span>
            ))}
          </div>
        </div>

        <div className="hero-visual">
          <HeroArt />

          <div className="hero-terminal" aria-label="Quickstart terminal session">
            <div className="term-bar">
              <i />
              <i />
              <i />
              <span>~/projects — zsh</span>
            </div>
            <div className="term-body">
              {TERMINAL_SCRIPT.slice(0, lineIdx + 1).map((line, i) => {
                if (i > lineIdx) return null;
                const isCurrent = i === lineIdx;
                const text = isCurrent && line.kind === "cmd" ? line.text.slice(0, charIdx) : line.text;
                if (isCurrent && line.kind !== "cmd") return null;
                return (
                  <div key={i} className="term-line">
                    {line.kind === "cmd" && <span className="term-prompt">$ </span>}
                    <span className={line.kind === "ok" ? "term-ok" : line.kind === "dim" ? "term-dim" : ""}>
                      {text}
                    </span>
                    {isCurrent && <span className="caret" />}
                  </div>
                );
              })}
              {lineIdx >= TERMINAL_SCRIPT.length && (
                <div className="term-line">
                  <span className="term-prompt">$ </span>
                  <span className="caret" />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
