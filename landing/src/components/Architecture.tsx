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
    heading: "Your code doesn't change",
    body: "Any client that speaks the OpenAI protocol can call LocalInference. Point base_url at localhost and keep everything else.",
    points: ["Python, Node, LangChain, Vercel AI SDK", "SSE streaming or plain JSON responses", "No API key is needed. Any string works."],
    code: `client = OpenAI(base_url="http://localhost:8000/v1", api_key="local")
stream = client.chat.completions.create(model="Qwen/Qwen3-0.6B", messages=msgs, stream=True)`,
  },
  {
    id: "http",
    icon: Globe,
    title: "HTTP layer",
    file: "engine/server.py",
    heading: "A thin FastAPI boundary",
    body: "Routes validate the request, hand it to the engine through a narrow interface and stream the results back as SSE. They never touch a tensor.",
    points: ["create_app(engine) factory, so engines can be swapped", "OpenAI-shaped errors (409, 503)", "Stops generation when the client disconnects"],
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
    heading: "Decoupled ingress",
    body: "Requests go into an asyncio.Queue and come back as a GenerationStream. That keeps HTTP concurrency separate from GPU scheduling.",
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
    heading: "Explicit prefill and decode",
    body: "There's no black-box model.generate(). Each step() either prefills a new request or decodes one token from the KV cache. That's the exact seam continuous batching will plug into.",
    points: ["Pluggable InferenceEngine ABC", "UTF-8-safe incremental detokenizer", "Stop sequences, max_tokens and EOS handling"],
    code: `async def step(self) -> int:
    if self._active is None:
        return await self._step_prefill()
    return await self._step_decode()`,
  },
  {
    id: "gpu",
    icon: Chip,
    title: "GPU worker",
    file: "CUDA · MPS · CPU",
    heading: "Thread-affine accelerator work",
    body: "Loading, warmup, forward passes and teardown all run on one dedicated worker thread. That keeps the CUDA/MPS context stable, and teardown runs only after any in-flight kernels finish.",
    points: ["Native bfloat16 with auto device detection", "Device-synced timers for accurate TTFT/TPOT", "gc + empty_cache() on unload"],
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
              Click any stage to see what it does and the code behind it. Each boundary is drawn where production
              serving systems draw theirs, so later versions can replace a layer without touching the others.
            </p>
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="flow" role="tablist" aria-label="Request path">
            {NODES.map((n, i) => (
              <div key={n.id} className={`flow-node ${n.id === activeId ? "active" : ""}`}>
                <span className="flow-dot" style={{ animationDelay: `${i * 0.45}s` }} />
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
