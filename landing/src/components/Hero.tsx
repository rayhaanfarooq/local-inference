import { EngineConsole } from "./EngineConsole";

export function Hero() {
  return (
    <section className="hero" id="top">
      <div className="container hero-grid">
        <div className="hero-copy">
          <p className="hero-kicker">Apple silicon · OpenAI-compatible</p>
          <h1>
            Run a model
            <br />
            <em>on this Mac.</em>
          </h1>
          <p className="hero-lead">
            LocalInference loads Qwen3 onto Apple M-series chips and serves it at{" "}
            <code>localhost:8000/v1</code>. No API keys. Prompts stay here.
          </p>
        </div>
        <div id="demo">
          <EngineConsole />
        </div>
      </div>
    </section>
  );
}
