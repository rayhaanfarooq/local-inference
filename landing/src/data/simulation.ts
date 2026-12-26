export interface SimResponse {
  match: string;
  tokens: string[];
}

const words = (text: string): string[] => text.match(/\S+\s*/g) ?? [text];

export const SIM_RESPONSES: SimResponse[] = [
  {
    match: "kv cach",
    tokens: words(
      "• It skips redundant work: the Key and Value tensors for earlier tokens stay in GPU memory (past_key_values) instead of being recomputed for the whole prefix at every step.\n" +
        "• Each step gets cheaper: a decode step only projects one new query, so attention reads the cached prefix in O(T) rather than redoing O(T²) work.\n" +
        "• TPOT stays low: inside LocalInference's explicit Engine.step() loop, reusing the KV cache keeps per-token latency at a few milliseconds on consumer GPUs.",
    ),
  },
  {
    match: "openai sdk",
    tokens: words(
      "from openai import OpenAI\n\n" +
        'client = OpenAI(base_url="http://localhost:8000/v1", api_key="local")\n' +
        "for chunk in client.chat.completions.create(\n" +
        '    model="Qwen/Qwen3-0.6B",\n' +
        '    messages=[{"role": "user", "content": "Hello!"}],\n' +
        "    stream=True,\n" +
        "):\n" +
        '    print(chunk.choices[0].delta.content or "", end="")',
    ),
  },
  {
    match: "unload",
    tokens: words(
      "When POST /unload is called:\n" +
        "1. The engine stops admitting requests (state → UNLOADED). Any in-flight or queued SSE streams get a clean cancellation.\n" +
        "2. Teardown is queued on the same single-thread GPU worker, so any forward pass that's already running finishes before the weights and KV tensors are deleted.\n" +
        "3. gc.collect() and torch.cuda.empty_cache() (or torch.mps.empty_cache()) flush the allocator pools, and VRAM drops back to 0 MiB.",
    ),
  },
];

export function fallbackTokens(prompt: string): string[] {
  return words(
    `Here's a direct answer (enable_thinking=False) from Qwen/Qwen3-0.6B to "${prompt.slice(0, 60)}":\n` +
      "• Your request went FastAPI → asyncio.Queue → PyTorchEngine.step().\n" +
      "• The prompt was prefilled once, then decoded token by token in bfloat16, reusing the KV cache.\n" +
      "• No external API calls were made. Everything ran locally.",
  );
}

export const PRESETS = [
  { label: "Explain KV caching", prompt: "Explain why KV caching speeds up transformer decoding in 3 short bullets." },
  { label: "OpenAI SDK snippet", prompt: "Show a Python snippet pointing the OpenAI SDK at localhost:8000/v1." },
  { label: "How /unload frees VRAM", prompt: "What happens inside LocalInference when POST /unload is called?" },
];
