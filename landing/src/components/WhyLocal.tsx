import { Bolt, Coin, Plug, Shield } from "./Icons";
import { Reveal } from "./Reveal";

const STEPS = [
  {
    n: "01",
    title: "Load the model",
    body: "Click Deploy. The engine copies Qwen3-0.6B into unified memory on your Apple M chip and runs a one-token warmup so the first real request is ready.",
  },
  {
    n: "02",
    title: "Point your SDK at localhost",
    body: "Keep the OpenAI client you already use. Change the base URL to localhost:8000/v1. Any string works as the API key.",
  },
  {
    n: "03",
    title: "Stream the answer",
    body: "Tokens come back over Server-Sent Events, the same streaming format OpenAI uses. When you are done, Unload frees the memory.",
  },
];

const GLOSSARY = [
  {
    title: "First word",
    term: "TTFT",
    body: "Time to first token. How long you wait before the model starts answering.",
  },
  {
    title: "Each next word",
    term: "TPOT",
    body: "Time per output token. How quickly the rest of the answer keeps arriving.",
  },
  {
    title: "Short-term notes",
    term: "KV cache",
    body: "The model stores what it already read, so each new word does not reread the whole prompt.",
  },
  {
    title: "Shared RAM",
    term: "Unified memory",
    body: "On Apple M chips, the CPU, GPU, and Neural Engine all use one memory pool.",
  },
];

const STATS = [
  { value: "$0", label: "per token, forever" },
  { value: "1 click", label: "to load or unload" },
  { value: "~1.2 GB", label: "unified memory for Qwen3-0.6B" },
  { value: "M-series", label: "Apple chips first" },
];

const FEATURES = [
  {
    icon: Coin,
    tone: "tone-lilac",
    title: "Free for every project",
    body: "Prototype features, run agents, and hammer tests against a real transformer. There is no metered key and no rate limit.",
  },
  {
    icon: Bolt,
    tone: "tone-peach",
    title: "One-click load and unload",
    body: "Deploy puts the model on your Apple M chip. Unload drops it and clears the memory pool, so the Mac is free for everything else.",
  },
  {
    icon: Shield,
    tone: "tone-mint",
    title: "Private by default",
    body: "Prompts and answers stay on localhost. After the weights are cached, it works offline, including with sensitive code and data.",
  },
  {
    icon: Plug,
    tone: "tone-sun",
    title: "Drop-in OpenAI API",
    body: "It speaks Chat Completions with streaming. Existing OpenAI SDK, LangChain, or Vercel AI SDK code keeps working.",
  },
];

export function HowItStarts() {
  return (
    <section className="band">
      <div className="container">
        <Reveal>
          <div className="steps">
            {STEPS.map((s, i) => (
              <article className={`step step-${i + 1}`} key={s.n}>
                <b>{s.n}</b>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </article>
            ))}
          </div>
          <div className="glossary">
            {GLOSSARY.map((g, i) => (
              <article className={`gloss gloss-${i + 1}`} key={g.term}>
                <strong>{g.title}</strong>
                <span>{g.term}</span>
                <p>{g.body}</p>
              </article>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function Stats() {
  return (
    <section className="stats">
      <div className="container">
        <Reveal>
          <div className="stats-grid">
            {STATS.map((s) => (
              <div className="stat" key={s.label}>
                <b>{s.value}</b>
                <span>{s.label}</span>
              </div>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function WhyLocal() {
  return (
    <section className="section" id="why">
      <div className="container">
        <Reveal>
          <div className="section-head">
            <span className="kicker">Why local</span>
            <h2 className="section-title">Every project should have a model that is always there.</h2>
            <p className="section-sub">
              Trying an AI feature should not mean opening a billing dashboard or leaving a heavy runtime sitting on
              your Mac after you are done.
            </p>
          </div>
        </Reveal>

        <div className="feature-grid">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} delay={i * 80}>
              <article className="feature">
                <div className={`feature-icon ${f.tone}`}>
                  <f.icon />
                </div>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
