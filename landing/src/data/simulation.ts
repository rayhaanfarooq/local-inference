export interface SimResponse {
  match: string;
  tokens: string[];
}

const words = (text: string): string[] => text.match(/\S+\s*/g) ?? [text];

export const SIM_RESPONSES: SimResponse[] = [
  {
    match: "binary search",
    tokens: words(
      "def binary_search(items, target):\n" +
        "    lo, hi = 0, len(items) - 1\n" +
        "    while lo <= hi:\n" +
        "        mid = (lo + hi) // 2\n" +
        "        if items[mid] == target:\n" +
        "            return mid\n" +
        "        if items[mid] < target:\n" +
        "            lo = mid + 1\n" +
        "        else:\n" +
        "            hi = mid - 1\n" +
        "    return -1",
    ),
  },
  {
    match: "localhost",
    tokens: words(
      "Point the OpenAI client at this machine:\n\n" +
        'client = OpenAI(base_url="http://localhost:8000/v1", api_key="local")\n\n' +
        "Then call chat.completions.create as usual. The model is already running here.",
    ),
  },
  {
    match: "private",
    tokens: words(
      "Yes. The prompt stays on this Mac. LocalInference loads the weights into unified memory, generates the reply locally, and never sends the text to a remote API.",
    ),
  },
];

export function fallbackTokens(prompt: string): string[] {
  return words(
    `A local reply from Qwen3-0.6B to “${prompt.slice(0, 72)}”. Nothing left this machine.`,
  );
}

export const PRESETS = [
  { label: "Binary search", prompt: "Write a binary search in Python." },
  { label: "Use localhost", prompt: "How do I point the OpenAI SDK at localhost?" },
  { label: "Is this private?", prompt: "Does this prompt stay private on my Mac?" },
];
