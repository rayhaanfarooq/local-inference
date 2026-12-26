import { Nav } from "./components/Nav";
import { Hero } from "./components/Hero";
import { ApiSection } from "./components/ApiSection";
import { AUTHOR_NAME, AUTHOR_URL, REPO_URL } from "./data/links";
import { Logo } from "./components/Icons";

const FACTS = [
  { title: "On this machine", body: "Prompts and replies stay on localhost." },
  { title: "Drop-in API", body: "Any OpenAI SDK works with a new base URL." },
  { title: "Load and unload", body: "One click puts the model on the chip, then frees the memory." },
];

export default function App() {
  return (
    <>
      <Nav />
      <main>
        <Hero />

        <section className="why" id="why">
          <div className="container why-grid">
            <div>
              <p className="kicker">Why</p>
              <h2>A model that stays on the machine.</h2>
              <p>
                I built LocalInference so a real transformer could run on a Mac without a billing
                account or a prompt leaving the laptop. Load it, call it like OpenAI, unload it when
                the work is done.
              </p>
              <p>
                The engine is small on purpose: one queue, one step loop, one worker thread. That
                keeps the request path readable, and it leaves a clear place for batching and paged
                memory later.
              </p>
            </div>
            <div className="why-points">
              {FACTS.map((f) => (
                <article key={f.title}>
                  <h3>{f.title}</h3>
                  <p>{f.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <ApiSection />
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <div className="footer-brand">
            <Logo width={22} height={22} />
            <span>
              Open source, built by{" "}
              <a href={AUTHOR_URL} target="_blank" rel="noopener noreferrer">
                {AUTHOR_NAME}
              </a>
            </span>
          </div>
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
        </div>
      </footer>
    </>
  );
}
