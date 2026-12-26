import { useState } from "react";
import { Check } from "./Icons";
import { Reveal } from "./Reveal";
import { SNIPPETS, highlight, type SnippetKey } from "../data/snippets";

const TABS: { key: SnippetKey; label: string }[] = [
  { key: "python", label: "Python" },
  { key: "typescript", label: "TypeScript" },
  { key: "curl", label: "cURL · SSE" },
  { key: "lifecycle", label: "Lifecycle API" },
];

export function ApiSection() {
  const [tab, setTab] = useState<SnippetKey>("python");
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(SNIPPETS[tab]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <section className="section section-warm" id="api">
      <div className="container api-grid">
        <Reveal>
          <span className="kicker">Drop-in compatible</span>
          <h2 className="section-title">Change one line. Keep the rest of your code.</h2>
          <p className="section-sub">
            LocalInference speaks the OpenAI Chat Completions protocol. That includes streaming, usage counts, stop
            sequences, nucleus sampling, and <code>/v1/models</code>.
          </p>
          <ul className="checks">
            {[
              [
                "Works with the SDKs you already use",
                "Python and Node openai, LangChain, and the Vercel AI SDK all work with a new base URL.",
              ],
              [
                "Direct answers by default",
                "Qwen3 runs with enable_thinking=False, so you get the reply without a long hidden reasoning pass.",
              ],
              [
                "Scriptable load and unload",
                "Call /deploy and /unload from a script, a test, or the built-in dashboard.",
              ],
            ].map(([title, body]) => (
              <li key={title}>
                <span className="check">
                  <Check width={14} height={14} />
                </span>
                <div>
                  <strong>{title}.</strong> {body}
                </div>
              </li>
            ))}
          </ul>
        </Reveal>

        <Reveal delay={120}>
          <div className="code-card">
            <div className="tabs" role="tablist">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  role="tab"
                  aria-selected={tab === t.key}
                  className={`tab ${tab === t.key ? "active" : ""}`}
                  onClick={() => setTab(t.key)}
                >
                  {t.label}
                </button>
              ))}
              <button className="copy" onClick={copy}>
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="code">
              <code>{highlight(SNIPPETS[tab])}</code>
            </pre>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
