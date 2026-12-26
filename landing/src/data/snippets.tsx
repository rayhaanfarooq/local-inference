import type { ReactNode } from "react";

export const SNIPPETS = {
  python: `from openai import OpenAI

# Point the official SDK at your own machine
client = OpenAI(base_url="http://localhost:8000/v1", api_key="local")

stream = client.chat.completions.create(
    model="Qwen/Qwen3-0.6B",
    messages=[{"role": "user", "content": "Write a binary search in Python."}],
    stream=True,
)

for chunk in stream:
    print(chunk.choices[0].delta.content or "", end="", flush=True)`,

  typescript: `import OpenAI from "openai";

// Same SDK, new base URL
const client = new OpenAI({ baseURL: "http://localhost:8000/v1", apiKey: "local" });

const stream = await client.chat.completions.create({
  model: "Qwen/Qwen3-0.6B",
  messages: [{ role: "user", content: "Summarize KV caching." }],
  stream: true,
});

for await (const chunk of stream) {
  process.stdout.write(chunk.choices[0]?.delta?.content ?? "");
}`,

  curl: `# Raw Server-Sent Events, straight from the engine
curl -N http://localhost:8000/v1/chat/completions \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "Qwen/Qwen3-0.6B",
    "messages": [{"role": "user", "content": "3 local LLM project ideas"}],
    "max_tokens": 256,
    "stream": true
  }'`,

  lifecycle: `# 1. Load Qwen3-0.6B in bfloat16 + 1-token warmup
curl -X POST http://localhost:8000/deploy

# 2. Live TTFT, TPOT, throughput and unified memory
curl -s http://localhost:8000/metrics | jq '{ttft_ms, tpot_ms, vram}'

# 3. Done for the day? Free the unified memory straight away
curl -X POST http://localhost:8000/unload`,
} as const;

export type SnippetKey = keyof typeof SNIPPETS;

const TOKEN_RE =
  /((?:^|\s)(?:#|\/\/).*$)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\]|\\.)*')|\b(from|import|for|in|const|await|of|new|async)\b/gm;

/** Tiny dependency-free highlighter for comments, strings and a few keywords. */
export function highlight(code: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const m of code.matchAll(TOKEN_RE)) {
    const start = m.index ?? 0;
    if (start > last) out.push(code.slice(last, start));
    const cls = m[1] ? "tok-comment" : m[2] ? "tok-string" : "tok-keyword";
    out.push(
      <span key={key++} className={cls}>
        {m[0]}
      </span>,
    );
    last = start + m[0].length;
  }
  if (last < code.length) out.push(code.slice(last));
  return out;
}
