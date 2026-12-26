import { useState } from "react";
import { SNIPPETS, highlight, type SnippetKey } from "../data/snippets";

const TABS: { key: SnippetKey; label: string }[] = [
  { key: "python", label: "Python" },
  { key: "typescript", label: "TypeScript" },
  { key: "curl", label: "cURL" },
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
    <section className="section" id="api">
      <div className="container api-grid">
        <div>
          <p className="kicker">API</p>
          <h2>Change the base URL.</h2>
          <p className="section-sub">
            Keep the OpenAI SDK you already use. Point it at this machine and stream as usual.
          </p>
        </div>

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
      </div>
    </section>
  );
}
