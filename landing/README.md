# LocalInference — Landing Page

Landing page for **LocalInference**, a local LLM engine by **Rayhaan Farooq**. The page is a short product site: the interactive engine console sits in the hero, then a short note on why it was built, then a drop-in OpenAI API example.

## Interactive demo

The hero console can run **Simulated** (replays deploy, stream, and unload) or **Live** against a daemon on `localhost:8000`.

## Development

```bash
cd landing
npm install
npm run dev      # http://localhost:3000
npm run build
```

## Deployment

Import the repo, set **Root Directory** to `landing`. Build command `npm run build`, output directory `dist`.
