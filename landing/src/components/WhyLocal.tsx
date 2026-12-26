import { Bolt, Coin, Plug, Shield } from "./Icons";
import { Reveal } from "./Reveal";

const STATS = [
  { value: "$0", label: "per token, forever" },
  { value: "1 click", label: "to deploy or unload" },
  { value: "~1.2 GB", label: "VRAM for Qwen3-0.6B" },
  { value: "100%", label: "on your own machine" },
];

const FEATURES = [
  {
    icon: Coin,
    tone: "tone-violet",
    title: "Free for every project",
    body: "Prototype AI features, run agents and hammer integration tests against a real transformer. No metered keys and no rate limits.",
  },
  {
    icon: Bolt,
    tone: "tone-peach",
    title: "One-click deploy",
    body: "Deploy loads Qwen3-0.6B in bfloat16 and warms up the GPU kernels. Unload frees the VRAM straight away, so you can get back to gaming or training.",
  },
  {
    icon: Shield,
    tone: "tone-mint",
    title: "Private by default",
    body: "Prompts and completions never leave localhost. Once the weights are cached it works offline, so it's safe to use with sensitive code and data.",
  },
  {
    icon: Plug,
    tone: "tone-sky",
    title: "Drop-in OpenAI API",
    body: "Speaks the Chat Completions protocol with SSE streaming. Your existing OpenAI SDK, LangChain or Vercel AI SDK code just works.",
  },
];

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
            <h2 className="section-title">Every project should have a model that's always there.</h2>
            <p className="section-sub">
              Trying out an AI feature shouldn't mean signing up for a billing dashboard, or running a heavyweight
              cluster runtime that hogs your GPU long after you're done.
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
