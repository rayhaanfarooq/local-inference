import { useEffect, useState } from "react";
import { Check } from "./Icons";
import { AUTHOR_NAME, AUTHOR_URL, REPO_URL } from "../data/links";

type TermLine = { kind: "cmd" | "ok" | "dim"; text: string };

const TERMINAL_SCRIPT: TermLine[] = [
  { kind: "cmd", text: "git clone github.com/rayhaanfarooq/local-inference" },
  { kind: "cmd", text: "cd local-inference/engine && pip install -r requirements.txt" },
  { kind: "cmd", text: "uvicorn server:app --port 8000" },
  { kind: "dim", text: "LocalInference started on Apple M-series (MPS, bfloat16)" },
  { kind: "cmd", text: "curl -X POST localhost:8000/deploy" },
  { kind: "ok", text: "Qwen/Qwen3-0.6B READY · load 894 ms · warmup 14 ms" },
];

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
    <svg className="hero-art" viewBox="0 0 560 420" role="img" aria-label="An Apple M chip sitting on a small colorful hill, sharing unified memory">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c9d8ff" />
          <stop offset="0.55" stopColor="#e7f3ff" />
          <stop offset="1" stopColor="#ffe8d8" />
        </linearGradient>
      </defs>
      <rect width="560" height="420" rx="28" fill="url(#sky)" />

      <circle cx="468" cy="78" r="34" fill="#ffd36a" />
      <circle cx="468" cy="78" r="52" fill="#ffd36a" opacity="0.28" />

      <g className="cloud cloud-a" fill="#fff">
        <ellipse cx="92" cy="78" rx="46" ry="18" />
        <ellipse cx="118" cy="66" rx="28" ry="18" />
        <ellipse cx="70" cy="70" rx="22" ry="14" />
      </g>
      <g className="cloud cloud-b" fill="#fff" opacity="0.92">
        <ellipse cx="390" cy="128" rx="42" ry="16" />
        <ellipse cx="414" cy="118" rx="24" ry="16" />
      </g>

      <g fontFamily="Lexend, sans-serif" fontSize="12" fontWeight="600">
        {[
          { x: 78, y: 168, t: "TTFT", c: "#5b6cff", d: "0s" },
          { x: 430, y: 188, t: "KV cache", c: "#ff6a4a", d: "1.1s" },
          { x: 96, y: 248, t: "tok/s", c: "#1aa37a", d: "2.1s" },
        ].map((k) => (
          <g key={k.t} className="float-token" style={{ animationDelay: k.d }}>
            <rect x={k.x} y={k.y - 16} width={k.t.length * 8 + 18} height="24" rx="12" fill="#fff" />
            <text x={k.x + 10} y={k.y} fill={k.c}>
              {k.t}
            </text>
          </g>
        ))}
      </g>

      <path d="M0 300c90-46 170-28 250-8s170 8 310-28v156H0Z" fill="#8fd9c4" />
      <path d="M0 338c120-28 210-8 310 10s160-8 250-18v90H0Z" fill="#5ec4ea" />

      <g className="chip-core">
        <rect x="214" y="168" width="132" height="118" rx="26" fill="#5b6cff" />
        <rect x="234" y="188" width="92" height="78" rx="16" fill="#fff" />
        <rect x="252" y="206" width="56" height="42" rx="10" fill="#5b6cff" />
        <text x="280" y="234" textAnchor="middle" fontFamily="Lexend, sans-serif" fontSize="20" fontWeight="700" fill="#fff">
          M
        </text>
        {[198, 226, 254].map((y) => (
          <g key={y}>
            <rect x="198" y={y} width="16" height="8" rx="2" fill="#ff8a6a" />
            <rect x="346" y={y} width="16" height="8" rx="2" fill="#ff8a6a" />
          </g>
        ))}
      </g>

      <g transform="translate(188 318)">
        <rect width="184" height="32" rx="16" fill="#fff" />
        <circle cx="18" cy="16" r="5" fill="#1aa37a" />
        <text x="32" y="21" fontFamily="IBM Plex Mono, monospace" fontSize="12" fontWeight="600" fill="#1d2433">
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
          <span className="eyebrow">
            <b>Apple M first</b>
            Made by{" "}
            <a href={AUTHOR_URL} target="_blank" rel="noopener noreferrer">
              {AUTHOR_NAME}
            </a>
          </span>

          <h1>
            A real model, <span>on the chip in your Mac.</span>
          </h1>

          <p className="hero-lead">
            LocalInference loads Qwen3 onto Apple M-series silicon and serves it as a private OpenAI-style API at{" "}
            <code>localhost:8000/v1</code>. You click Deploy, point your existing SDK at that address, and start
            building. There are no API keys, no per-token bills, and prompts stay on your machine.
          </p>

          <p className="hero-note">NVIDIA and other GPU support is rolling out.</p>

          <div className="hero-ctas">
            <a href="#demo" className="btn btn-primary">
              Try the live demo
            </a>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="btn btn-outline">
              Read the source
            </a>
          </div>

          <div className="hero-proof">
            {["Apple M-series today", "Streams word by word", "MIT licensed"].map((t) => (
              <span key={t}>
                <Check width={16} height={16} />
                {t}
              </span>
            ))}
          </div>
        </div>

        <div className="hero-visual">
          <div className="chip-stage">
            <HeroArt />
          </div>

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
