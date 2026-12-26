import { GitHub, Logo } from "./Icons";
import { Reveal } from "./Reveal";
import { AUTHOR_NAME, AUTHOR_URL, ENGINE_URL, REPO_URL } from "../data/links";

const MILESTONES = [
  {
    v: "V1",
    status: "SHIPPED",
    title: "Decoupled daemon & telemetry",
    body: "asyncio.Queue plus an explicit step() loop, 1-click /deploy and /unload, an OpenAI SSE API and live TTFT/TPOT/VRAM metrics.",
    shipped: true,
  },
  {
    v: "V2",
    status: "NEXT UP",
    title: "Continuous batching",
    body: "Iteration-level scheduling that admits new prefills alongside active decodes, with KV slots managed by hand.",
  },
  {
    v: "V3",
    status: "PLANNED",
    title: "Paged KV cache",
    body: "A block-table KV allocator that removes fragmentation, with tiered VRAM → host-RAM offloading when memory gets tight.",
  },
  {
    v: "V4",
    status: "RESEARCH",
    title: "Speculative decoding",
    body: "Qwen3-0.6B as an adaptive draft model, plus CUDA Graphs to remove Python dispatch overhead from decode.",
  },
];

export function Roadmap() {
  return (
    <section className="section" id="roadmap">
      <div className="container">
        <Reveal>
          <div className="section-head">
            <span className="kicker">Roadmap</span>
            <h2 className="section-title">Where it's headed.</h2>
            <p className="section-sub">
              V1's <code>InferenceEngine.step()</code> interface is the scheduling seam that every later milestone builds
              on.
            </p>
          </div>
        </Reveal>

        <div className="timeline">
          {MILESTONES.map((m, i) => (
            <Reveal key={m.v} delay={i * 90}>
              <div className={`milestone ${m.shipped ? "shipped" : ""}`}>
                <div className="milestone-dot">{m.v}</div>
                <div className="card">
                  <div className="milestone-status">{m.status}</div>
                  <h3>{m.title}</h3>
                  <p>{m.body}</p>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

export function CallToAction() {
  return (
    <section className="container">
      <Reveal>
        <div className="cta">
          <div>
            <span className="cta-badge">Open source · MIT · Made by {AUTHOR_NAME}</span>
            <h2>Your next project's LLM is already on your machine.</h2>
            <p>
              Clone the repo, start the daemon, click Deploy and point your OpenAI client at{" "}
              <strong>localhost:8000/v1</strong>. Stars, issues and PRs are all welcome.
            </p>
          </div>
          <div className="cta-actions">
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="btn btn-white">
              <GitHub className="gh-icon" /> Star on GitHub
            </a>
            <a href={ENGINE_URL} target="_blank" rel="noopener noreferrer" className="btn btn-ghost-white">
              Browse the engine source
            </a>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Logo width={24} height={24} />
          <span>
            <strong>LocalInference</strong> is open source, built by{" "}
            <a href={AUTHOR_URL} target="_blank" rel="noopener noreferrer">
              <strong>{AUTHOR_NAME}</strong>
            </a>
            .
          </span>
        </div>
        <div className="footer-links">
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
          <a href={ENGINE_URL} target="_blank" rel="noopener noreferrer">
            Engine
          </a>
          <a href="#demo">Demo</a>
          <a href={AUTHOR_URL} target="_blank" rel="noopener noreferrer">
            @rayhaanfarooq
          </a>
        </div>
      </div>
    </footer>
  );
}
