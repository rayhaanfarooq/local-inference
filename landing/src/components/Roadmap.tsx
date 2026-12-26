import { GitHub, Logo } from "./Icons";
import { Reveal } from "./Reveal";
import { AUTHOR_NAME, AUTHOR_URL, ENGINE_URL, REPO_URL } from "../data/links";

const MILESTONES = [
  {
    v: "V1",
    status: "SHIPPED",
    title: "Daemon, API, and telemetry",
    body: "A waiting queue, an explicit step loop, one-click load and unload, an OpenAI streaming API, and live first-word, next-word, speed, and memory metrics on Apple M.",
    shipped: true,
  },
  {
    v: "V2",
    status: "NEXT UP",
    title: "Continuous batching",
    body: "New prompts can start while other chats are still writing, with the short-term notes managed by hand.",
  },
  {
    v: "V3",
    status: "PLANNED",
    title: "Paged memory for notes",
    body: "A block table stores the KV cache in pieces, which cuts waste. Tight memory can spill notes from the chip pool to host RAM.",
  },
  {
    v: "V4",
    status: "RESEARCH",
    title: "Faster decoding",
    body: "Qwen3-0.6B can draft tokens for a larger model, and compiled decode graphs can cut Python overhead on each step.",
  },
];

export function Roadmap() {
  return (
    <section className="section" id="roadmap">
      <div className="container">
        <Reveal>
          <div className="section-head">
            <span className="kicker">Roadmap</span>
            <h2 className="section-title">Where it is headed.</h2>
            <p className="section-sub">
              V1&apos;s step loop is the scheduling seam every later milestone builds on. Hardware support starts with
              Apple M chips.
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

        <Reveal>
          <p className="hardware-note">
            <strong>Hardware.</strong> Apple M-series is the current target. NVIDIA and other GPU support is rolling
            out, and the same engine boundaries are meant to carry that work.
          </p>
        </Reveal>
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
            <h2>Your next project&apos;s model can live on your Mac.</h2>
            <p>
              Clone the repo, start the daemon, click Deploy, and point your OpenAI client at{" "}
              <strong>localhost:8000/v1</strong>. Stars, issues, and pull requests are welcome.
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
