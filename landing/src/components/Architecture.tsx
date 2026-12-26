import { useState, type ComponentType, type SVGProps } from "react";
import { Chip, Globe, Layers, Laptop, Loop } from "./Icons";
import { Reveal } from "./Reveal";
import { highlight } from "../data/snippets";

interface Node {
  id: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  title: string;
  file: string;
  heading: string;
  plain: string;
  body: string;
  points: string[];
  code: string;
}

const NODES: Node[] = [
  {
    id: "client",
    icon: Laptop,
    title: "Your project",
    file: "any OpenAI SDK",
    heading: "Your code stays the same",
    plain: "This is the app, script, or notebook that wants an answer.",
    body: "Any client that speaks the OpenAI protocol can call LocalInference. Point the base URL at localhost and keep everything else.",
    points: ["Python, Node, LangChain, Vercel AI SDK", "Streaming or a single JSON reply", "No real API key is needed"],
    code: `client = OpenAI(base_url="http://localhost:8000/v1", api_key="local")
stream = client.chat.completions.create(model="Qwen/Qwen3-0.6B", messages=msgs, stream=True)`,
  },
  {
    id: "http",
    icon: Globe,
    title: "HTTP layer",
    file: "engine/server.py",
    heading: "A thin FastAPI door",
    plain: "This is the front desk. It checks the request and streams words back.",
    body: "Routes validate the request, hand it to the engine, and stream results as Server-Sent Events. They never touch a tensor.",
    points: ["create_app(engine) so engines can be swapped", "OpenAI-shaped errors", "Stops generation if the client disconnects"],
    code: `stream = await active_engine.submit(
    messages=messages, sampling=sampling, request_id=request_id,
)
return StreamingResponse(event_generator(), media_type="text/event-stream")`,
  },
  {
    id: "queue",
    icon: Layers,
    title: "Request queue",
    file: "asyncio.Queue",
    heading: "A waiting line for requests",
    plain: "The web server stays free while the chip works.",
    body: "Requests go into an asyncio.Queue and come back as a GenerationStream. That keeps HTTP traffic separate from chip scheduling.",
    points: ["Bounded queue with backpressure", "Per-request cancel events", "Unload drains the queue with clean errors"],
    code: `self._metrics.record_submitted()
await self._request_queue.put(request)
self._work_available.set()
return GenerationStream(request)`,
  },
  {
    id: "step",
    icon: Loop,
    title: "Engine loop",
    file: "PyTorchEngine.step()",
    heading: "Read once, then write one word",
    plain: "The first step reads the prompt. Every later step writes one new token.",
    body: "There is no black-box model.generate(). Each step() either prefills a new request or decodes one token from the KV cache. That is the seam continuous batching will plug into.",
    points: ["Pluggable InferenceEngine interface", "UTF-8-safe streaming text", "Stop sequences, max tokens, and end-of-text"],
    code: `async def step(self) -> int:
    if self._active is None:
        return await self._step_prefill()
    return await self._step_decode()`,
  },
  {
    id: "gpu",
    icon: Chip,
    title: "Apple M worker",
    file: "MPS · Apple Silicon",
    heading: "One thread owns the chip",
    plain: "Loading, generating, and unloading all happen on a single worker so the chip stays in a known state.",
    body: "Forward passes and teardown run on one dedicated thread. That keeps the Apple MPS context stable, and memory is released only after in-flight work finishes. NVIDIA support will use the same worker shape later.",
    points: ["Native bfloat16 on Apple M", "Chip-synced timers for TTFT and TPOT", "Memory is cleared on unload"],
    code: `with torch.inference_mode():
    outputs = self._model(input_ids=input_ids,
                          past_key_values=active.past_key_values, use_cache=True)
sync_device(self._device)
active.request.timer.mark_token()`,
  },
];

export function Architecture() {
  const [activeId, setActiveId] = useState("step");
  const active = NODES.find((n) => n.id === activeId) ?? NODES[0];

  return (
    <section className="section section-soft" id="architecture">
      <div className="container">
        <Reveal>
          <div className="section-head">
            <span className="kicker">Under the hood</span>
            <h2 className="section-title">Built like a real inference server.</h2>
            <p className="section-sub">
              Click a stage to see the plain version, the engineering version, and the code. Each boundary is drawn
              where production serving systems draw theirs, so later versions can replace one layer without rewriting
              the others.
            </p>
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="flow" role="tablist" aria-label="Request path">
            {NODES.map((n) => (
              <div key={n.id} className={`flow-node ${n.id === activeId ? "active" : ""}`}>
                <button
                  className="flow-btn"
                  role="tab"
                  aria-selected={n.id === activeId}
                  aria-label={n.title}
                  onClick={() => setActiveId(n.id)}
                >
                  <n.icon />
                </button>
                <strong>{n.title}</strong>
                <span>{n.file}</span>
              </div>
            ))}
          </div>

          <div className="flow-detail">
            <div className="flow-detail-copy">
              <span className="file">{active.file}</span>
              <h3>{active.heading}</h3>
              <p className="plain-line">{active.plain}</p>
              <p>{active.body}</p>
              <ul>
                {active.points.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
            <pre>
              <code>{highlight(active.code)}</code>
            </pre>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
